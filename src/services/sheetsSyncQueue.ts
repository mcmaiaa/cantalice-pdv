import { FixedProduct, Order } from '../types';
import { buildSheetRowsForOrder } from './sheetsService';
import { getCurrentBRDateTime, roundCurrency } from '../utils/formatters';

export type SheetQueueAction =
  | { type: 'SEND_ORDER'; order: Order; webhookUrl: string }
  | { type: 'REMOVE_ORDER'; orderCode: string; webhookUrl: string }
  | { type: 'SYNC_CATALOG'; pricePerKg: number; products: FixedProduct[]; webhookUrl: string };

export interface SheetQueueItem {
  id: string;
  createdAt: number;
  action: SheetQueueAction;
  attempts: number;
}

const STORAGE_KEY = 'cantalice_sheets_sync_queue';

// Simple in-memory fallback for environments without localStorage (e.g. node CLI tests)
let memoryStore: Record<string, string> = {};

function getStorage(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void } {
  if (typeof localStorage !== 'undefined') {
    return localStorage;
  }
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
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

type QueueListener = (count: number) => void;
const listeners = new Set<QueueListener>();

function notifyListeners(count: number) {
  [...listeners].forEach((fn) => {
    try {
      fn(count);
    } catch (err) {
      console.error('Erro no listener da fila do Sheets:', err);
    }
  });
}

// Sincronização multi-abas em tempo real via storage event
export function handleStorageEvent(e: { key: string | null; newValue?: string | null }): void {
  if (e.key === STORAGE_KEY) {
    notifyListeners(getPendingCount());
  }
  // Quando outra aba libera o lock, acorda imediatamente para processar pendências
  if (e.key === LOCK_KEY && !e.newValue && isOnline() && getPendingCount() > 0) {
    clearAutoRetryTimer();
    processSheetQueue();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleStorageEvent);
}

export function subscribeQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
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
    // Em caso de cota de armazenamento excedida (QuotaExceededError), preserva a maior fatia viável
    let keep = Math.min(items.length > 1 ? items.length - 1 : items.length, 500);
    let saved = false;
    while (keep > 0) {
      try {
        const trimmed = items.slice(-keep);
        getStorage().setItem(STORAGE_KEY, JSON.stringify(trimmed));
        notifyListeners(trimmed.length);
        console.warn(`[SyncQueue] Fila podada para os ${keep} itens mais recentes devido à cota de armazenamento.`);
        saved = true;
        break;
      } catch (_) {
        keep = Math.floor(keep / 2);
      }
    }
    if (!saved && items.length > 0) {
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

  // Se for SYNC_CATALOG para o mesmo webhook, atualiza o item existente na fila para evitar bloat acumulado
  if (action.type === 'SYNC_CATALOG') {
    const existingIdx = current.findIndex(
      (item) => item.action.type === 'SYNC_CATALOG' && item.action.webhookUrl === action.webhookUrl
    );
    if (existingIdx !== -1) {
      current[existingIdx] = {
        ...current[existingIdx],
        createdAt: Date.now(),
        action
      };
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

  const updated = [...current, newItem];
  savePendingQueue(updated);
  return newItem;
}

let isProcessing = false;
let rerunRequested = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export function clearAutoRetryTimer(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export function computeBackoffDelay(attempts: number): number {
  return Math.min(30000, 5000 * Math.pow(2, Math.max(0, attempts - 1)));
}

const LOCK_KEY = 'cantalice_sheets_sync_lock';
const LOCK_TTL_MS = 15000;
let currentLockToken: string | null = null;

export function getLockRemainingMs(): number {
  if (typeof localStorage === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return 0;
    const parts = raw.split(':');
    const lockTime = Number(parts[0]);
    if (isNaN(lockTime)) return 0;
    const elapsed = Date.now() - lockTime;
    return Math.max(0, LOCK_TTL_MS - elapsed);
  } catch (_) {
    return 0;
  }
}

function acquireLock(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    const now = Date.now();
    if (raw) {
      const parts = raw.split(':');
      const lockTime = Number(parts[0]);
      if (!isNaN(lockTime) && now - lockTime < LOCK_TTL_MS) {
        return false;
      }
    }
    const token = `${now}:${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(LOCK_KEY, token);
    currentLockToken = token;
    return true;
  } catch (_) {
    return true;
  }
}

function renewLock(): void {
  if (typeof localStorage === 'undefined' || !currentLockToken) return;
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (raw && raw === currentLockToken) {
      const now = Date.now();
      const token = `${now}:${currentLockToken.split(':')[1] || ''}`;
      localStorage.setItem(LOCK_KEY, token);
      currentLockToken = token;
    }
  } catch (_) {}
}

function releaseLock(): void {
  if (typeof localStorage === 'undefined' || !currentLockToken) return;
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (raw === currentLockToken) {
      localStorage.removeItem(LOCK_KEY);
    }
  } catch (_) {} finally {
    currentLockToken = null;
  }
}

export function updatePendingQueueWebhookUrl(newWebhookUrl: string, autoFlush = true): void {
  const cleanUrl = newWebhookUrl.trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;

  const current = getPendingQueue();
  let changed = false;

  const updated = current.map((item) => {
    if (item.action.webhookUrl !== cleanUrl) {
      changed = true;
      return {
        ...item,
        action: {
          ...item.action,
          webhookUrl: cleanUrl
        }
      };
    }
    return item;
  });

  if (changed) {
    savePendingQueue(updated);
    if (autoFlush && isOnline()) {
      processSheetQueue();
    }
  }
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

/**
 * Processa a fila em ordem FIFO rigorosa.
 * Se executor for fornecido, usa-o para executar cada item (útil em testes unitários).
 * Remove o item pelo ID diretamente no snapshot mais recente para NUNCA perder itens enfileirados concorrentemente.
 * Se falhar, interrompe o loop para preservar a ordem e agenda retentativa se online com backoff exponencial.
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
    // Se o lock está retido por outra aba/sessão, agenda auto-retentativa logo após a expiração do TTL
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
        if (executor) {
          success = await executor(item);
        } else {
          success = await executeDefaultAction(item.action);
        }
      } catch (err) {
        console.warn(`[SyncQueue] Falha ao processar item ${item.id}:`, err);
        success = false;
      }

      if (success) {
        // Remove pelo ID no snapshot mais recente para preservar operações enfileiradas concorrentemente
        const latestQueue = getPendingQueue();
        const updated = latestQueue.filter((q) => q.id !== item.id);
        savePendingQueue(updated);
        processedCount++;
      } else {
        // Falha no envio — incrementa tentativas e interrompe processamento para manter ordem FIFO
        lastAttemptFailed = true;
        const latestQueue = getPendingQueue();
        const idx = latestQueue.findIndex((q) => q.id === item.id);
        let nextAttempts = 1;
        if (idx !== -1) {
          latestQueue[idx].attempts += 1;
          nextAttempts = latestQueue[idx].attempts;
          savePendingQueue(latestQueue);
        }
        // Agenda retentativa se a conexão ainda estiver disponível com backoff exponencial
        scheduleAutoRetry(computeBackoffDelay(nextAttempts));
        break;
      }
    }

    return { processed: processedCount, remaining: getPendingCount() };
  } finally {
    releaseLock();
    isProcessing = false;
    // Se novas requisições chegaram enquanto estava ocupado, a conexão ainda está ativa e o último item não falhou, drena novamente
    if (rerunRequested && !lastAttemptFailed && getPendingCount() > 0 && isOnline()) {
      rerunRequested = false;
      setTimeout(() => {
        processSheetQueue(executor);
      }, 50);
    }
  }
}

async function executeDefaultAction(action: SheetQueueAction): Promise<boolean> {
  const cleanUrl = action.webhookUrl.trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;

  let body: string;
  if (action.type === 'SEND_ORDER') {
    const rows = buildSheetRowsForOrder(action.order);
    body = JSON.stringify({ rows });
  } else if (action.type === 'REMOVE_ORDER') {
    body = JSON.stringify({ removeOrderId: action.orderCode });
  } else if (action.type === 'SYNC_CATALOG') {
    const { date, time } = getCurrentBRDateTime();
    const catalog = {
      pricePerKg: roundCurrency(action.pricePerKg),
      updatedAt: `${date} ${time}`,
      products: action.products.map((p) => ({
        id: p.id,
        name: p.name,
        badge: p.badge,
        description: p.description,
        price: roundCurrency(p.price)
      }))
    };
    body = JSON.stringify({ catalog });
  } else {
    return false;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      signal: controller.signal
    });
    return true;
  } catch (err) {
    console.error('[SyncQueue] Erro de rede no fetch padrão:', err);
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

let isAutoProcessingInitialized = false;
let autoProcessingCleanup: (() => void) | null = null;

/**
 * Inicializa os ouvintes de rede ('online' e 'offline') e processa a fila caso esteja online.
 * Idempotente: chamadas subsequentes reutilizam a instância ativa.
 */
export function initSheetSyncAutoProcessing(
  onSuccessFlush?: (count: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  if (isAutoProcessingInitialized && autoProcessingCleanup) {
    return autoProcessingCleanup;
  }
  isAutoProcessingInitialized = true;

  const handleOnline = async () => {
    console.log('[SyncQueue] Conexão restabelecida. Processando pendências...');
    clearAutoRetryTimer();
    const result = await processSheetQueue();
    if (result.processed > 0 && onSuccessFlush) {
      onSuccessFlush(result.processed);
    }
  };

  const handleOffline = () => {
    clearAutoRetryTimer();
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  // Se já estiver online na montagem, tenta processar eventuais itens persistidos anteriormente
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
