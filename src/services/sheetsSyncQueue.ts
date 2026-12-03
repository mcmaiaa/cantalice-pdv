import { FixedProduct, Order } from '../types';
import { buildSheetPayload, isValidWebhookUrl, postToWebhook } from './sheetsService';
import { getPersistentItem, removePersistentItem, setPersistentItem } from './persistentStorage';

export type SheetQueueAction =
  | { type: 'SEND_ORDER'; order: Order; webhookUrl: string }
  | { type: 'REMOVE_ORDER'; orderCode: string; orderDate?: string; webhookUrl: string }
  | { type: 'SYNC_CATALOG'; pricePerKg: number; products: FixedProduct[]; webhookUrl: string };

export interface SheetQueueItem {
  id: string;
  createdAt: number;
  action: SheetQueueAction;
  attempts: number;
}

const STORAGE_KEY = 'cantalice_sheets_sync_queue';
const LOCK_KEY = 'cantalice_sheets_sync_lock';
const LOCK_TTL_MS = 15000;

type QueueListener = (count: number) => void;
const listeners = new Set<QueueListener>();

// Fallback em memória para ambientes sem localStorage (ex: testes em Node)
let memoryStore: Record<string, string> = {};
let isProcessing = false;
let rerunRequested = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let currentLockToken: string | null = null;
let isAutoProcessingInitialized = false;
let autoProcessingCleanup: (() => void) | null = null;

function getStorage() {
  if (typeof window !== 'undefined' && window.cantaliceDesktop?.isDesktop) {
    return {
      getItem: (k: string) => getPersistentItem(k),
      setItem: (k: string, v: string) => {
        setPersistentItem(k, v);
      },
      removeItem: (k: string) => {
        removePersistentItem(k);
      }
    };
  }
  if (typeof localStorage !== 'undefined') return localStorage;
  return {
    getItem: (k: string) => (k in memoryStore ? memoryStore[k] : null),
    setItem: (k: string, v: string) => {
      memoryStore[k] = String(v);
    },
    removeItem: (k: string) => {
      delete memoryStore[k];
    }
  };
}

export function isOnline(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
    ? navigator.onLine
    : true;
}

function notifyListeners(count: number) {
  [...listeners].forEach((fn) => {
    try {
      fn(count);
    } catch (err) {
      console.error('Erro no listener da fila do Sheets:', err);
    }
  });
}

export function subscribeQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPendingQueue(): SheetQueueItem[] {
  try {
    const raw = getStorage().getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Erro ao ler fila do Sheets do localStorage:', err);
    return [];
  }
}

export function getPendingCount(): number {
  return getPendingQueue().length;
}

export function savePendingQueue(items: SheetQueueItem[]): void {
  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(items));
    notifyListeners(items.length);
  } catch (err) {
    console.error('Erro ao salvar fila do Sheets no localStorage:', err);
    // Se exceder a cota do localStorage, poda mantendo os itens mais recentes
    let keep = Math.min(items.length > 1 ? items.length - 1 : items.length, 500);
    while (keep > 0) {
      try {
        const trimmed = items.slice(-keep);
        getStorage().setItem(STORAGE_KEY, JSON.stringify(trimmed));
        notifyListeners(trimmed.length);
        console.warn(`[SyncQueue] Fila podada para os ${keep} itens mais recentes devido à cota de armazenamento.`);
        return;
      } catch {
        keep = Math.floor(keep / 2);
      }
    }
    if (items.length > 0) {
      console.error('[SyncQueue] Cota de armazenamento completamente esgotada. Não foi possível persistir itens.');
    }
  }
}

export function clearPendingQueue(): void {
  try {
    getStorage().removeItem(STORAGE_KEY);
    notifyListeners(0);
  } catch (err) {
    console.error('Erro ao limpar fila do Sheets:', err);
  }
}

export function resetMemoryStorage(): void {
  memoryStore = {};
  isProcessing = false;
  rerunRequested = false;
  clearAutoRetryTimer();
  currentLockToken = null;
}

export function enqueueSheetAction(action: SheetQueueAction): SheetQueueItem {
  const current = getPendingQueue();

  // Coalesce atualizações repetidas de catálogo para o mesmo webhook
  if (action.type === 'SYNC_CATALOG') {
    const existingIdx = current.findIndex(
      (item) => item.action.type === 'SYNC_CATALOG' && item.action.webhookUrl === action.webhookUrl
    );
    if (existingIdx !== -1) {
      current[existingIdx] = { ...current[existingIdx], createdAt: Date.now(), action };
      savePendingQueue(current);
      return current[existingIdx];
    }
  }

  const newItem: SheetQueueItem = {
    id: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    action,
    attempts: 0
  };

  savePendingQueue([...current, newItem]);
  return newItem;
}

export function updatePendingQueueWebhookUrl(newWebhookUrl: string, autoFlush = true): void {
  const cleanUrl = newWebhookUrl.trim();
  if (!isValidWebhookUrl(cleanUrl)) return;

  let changed = false;
  const updated = getPendingQueue().map((item) => {
    if (item.action.webhookUrl === cleanUrl) return item;
    changed = true;
    return { ...item, action: { ...item.action, webhookUrl: cleanUrl } };
  });

  if (changed) {
    savePendingQueue(updated);
    if (autoFlush && isOnline()) {
      processSheetQueue();
    }
  }
}

// --- Controle de Lock Multi-abas ---

function readLockTimestamp(): number | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return null;
    const lockTime = Number(raw.split(':')[0]);
    return Number.isNaN(lockTime) ? null : lockTime;
  } catch {
    return null;
  }
}

export function getLockRemainingMs(): number {
  const lockTime = readLockTimestamp();
  if (lockTime === null) return 0;
  return Math.max(0, LOCK_TTL_MS - (Date.now() - lockTime));
}

function acquireLock(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    if (getLockRemainingMs() > 0) return false;
    const token = `${Date.now()}:${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(LOCK_KEY, token);
    currentLockToken = token;
    return true;
  } catch {
    return true;
  }
}

function renewLock(): void {
  if (typeof localStorage === 'undefined' || !currentLockToken) return;
  try {
    if (localStorage.getItem(LOCK_KEY) === currentLockToken) {
      const token = `${Date.now()}:${currentLockToken.split(':')[1] || ''}`;
      localStorage.setItem(LOCK_KEY, token);
      currentLockToken = token;
    }
  } catch {}
}

function releaseLock(): void {
  if (typeof localStorage === 'undefined' || !currentLockToken) return;
  try {
    if (localStorage.getItem(LOCK_KEY) === currentLockToken) {
      localStorage.removeItem(LOCK_KEY);
    }
  } catch {} finally {
    currentLockToken = null;
  }
}

// --- Agendamento, Backoff e Processamento FIFO ---

export function clearAutoRetryTimer(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export function computeBackoffDelay(attempts: number): number {
  return Math.min(30000, 5000 * Math.pow(2, Math.max(0, attempts - 1)));
}

export function scheduleAutoRetry(delayMs = 5000): void {
  clearAutoRetryTimer();
  if (typeof window !== 'undefined' && isOnline() && getPendingCount() > 0) {
    retryTimer = setTimeout(() => {
      retryTimer = null;
      processSheetQueue();
    }, delayMs);
  }
}

async function executeDefaultAction(action: SheetQueueAction): Promise<boolean> {
  const cleanUrl = action.webhookUrl.trim();
  if (!isValidWebhookUrl(cleanUrl)) return false;

  try {
    await postToWebhook(cleanUrl, buildSheetPayload(action));
    return true;
  } catch (err) {
    console.error('[SyncQueue] Erro de rede no fetch padrão:', err);
    return false;
  }
}

/**
 * Processa a fila em ordem FIFO rigorosa.
 * Remove o item pelo ID no snapshot mais recente para não perder itens enfileirados concorrentemente.
 */
export async function processSheetQueue(
  executor?: (item: SheetQueueItem) => Promise<boolean>
): Promise<{ processed: number; remaining: number }> {
  if (isProcessing) {
    rerunRequested = true;
    return { processed: 0, remaining: getPendingCount() };
  }

  if (!acquireLock()) {
    rerunRequested = true;
    const remainingMs = getLockRemainingMs();
    if (remainingMs > 0) {
      scheduleAutoRetry(remainingMs + 200);
    }
    return { processed: 0, remaining: getPendingCount() };
  }

  isProcessing = true;
  rerunRequested = false;
  clearAutoRetryTimer();
  let processedCount = 0;
  let lastAttemptFailed = false;

  try {
    while (isOnline()) {
      const currentQueue = getPendingQueue();
      if (currentQueue.length === 0) break;

      renewLock();
      const item = currentQueue[0];

      let success = false;
      try {
        success = executor ? await executor(item) : await executeDefaultAction(item.action);
      } catch (err) {
        console.warn(`[SyncQueue] Falha ao processar item ${item.id}:`, err);
      }

      if (success) {
        savePendingQueue(getPendingQueue().filter((q) => q.id !== item.id));
        processedCount++;
      } else {
        lastAttemptFailed = true;
        const latestQueue = getPendingQueue();
        const target = latestQueue.find((q) => q.id === item.id);
        let nextAttempts = 1;
        if (target) {
          target.attempts += 1;
          nextAttempts = target.attempts;
          savePendingQueue(latestQueue);
        }
        scheduleAutoRetry(computeBackoffDelay(nextAttempts));
        break;
      }
    }

    return { processed: processedCount, remaining: getPendingCount() };
  } finally {
    releaseLock();
    isProcessing = false;
    if (rerunRequested && !lastAttemptFailed && getPendingCount() > 0 && isOnline()) {
      rerunRequested = false;
      setTimeout(() => processSheetQueue(executor), 50);
    }
  }
}

export function handleStorageEvent(e: { key: string | null; newValue?: string | null }): void {
  if (e.key === STORAGE_KEY) {
    notifyListeners(getPendingCount());
  }
  if (e.key === LOCK_KEY && !e.newValue && isOnline() && getPendingCount() > 0) {
    clearAutoRetryTimer();
    processSheetQueue();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleStorageEvent);
}

/**
 * Inicializa os ouvintes de rede ('online' e 'offline') de forma idempotente.
 */
export function initSheetSyncAutoProcessing(
  onSuccessFlush?: (count: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  if (isAutoProcessingInitialized && autoProcessingCleanup) return autoProcessingCleanup;

  isAutoProcessingInitialized = true;

  const handleOnline = async () => {
    clearAutoRetryTimer();
    const result = await processSheetQueue();
    if (result.processed > 0 && onSuccessFlush) {
      onSuccessFlush(result.processed);
    }
  };

  const handleOffline = () => clearAutoRetryTimer();

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  if (isOnline() && getPendingCount() > 0) {
    handleOnline();
  }

  autoProcessingCleanup = () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    clearAutoRetryTimer();
    isAutoProcessingInitialized = false;
    autoProcessingCleanup = null;
  };

  return autoProcessingCleanup;
}
