import { getPersistentItem, setPersistentItem } from '../services/persistentStorage';

export const PDV_STORAGE_KEY = 'cantalice_pdv_storage';
export const SHEETS_QUEUE_STORAGE_KEY = 'cantalice_sheets_sync_queue';

export interface StorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => boolean | void;
}

const defaultAdapter: StorageAdapter = {
  getItem: getPersistentItem,
  setItem: setPersistentItem
};

export interface ValidatedBackup {
  pdvStorageRaw: string;
  sheetsSyncQueueRaw?: string;
  ordersCount: number;
  productsCount: number;
}

function safeParseJson(raw: string, errorMessage: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(errorMessage);
  }
}

export function buildBackupJson(
  fallbackState?: Record<string, unknown>,
  adapter: StorageAdapter = defaultAdapter
): string {
  const pdvRaw = adapter.getItem(PDV_STORAGE_KEY);
  const queueRaw = adapter.getItem(SHEETS_QUEUE_STORAGE_KEY);

  let pdvStorage: unknown;
  if (pdvRaw) {
    pdvStorage = safeParseJson(pdvRaw, 'Os dados atuais do PDV estão em formato inválido.');
  } else if (fallbackState) {
    pdvStorage = { state: fallbackState, version: 0 };
  } else {
    throw new Error('Não há dados salvos para exportar no momento.');
  }

  let sheetsSyncQueue: unknown = [];
  if (queueRaw) {
    const parsedQueue = safeParseJson(queueRaw, 'Fila de sincronização em formato inválido.');
    if (Array.isArray(parsedQueue)) {
      sheetsSyncQueue = parsedQueue;
    }
  }

  return JSON.stringify(
    {
      app: 'cantalice-pdv',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        pdvStorage,
        sheetsSyncQueue
      }
    },
    null,
    2
  );
}

export function parseAndValidateBackup(raw: string): ValidatedBackup {
  const root = safeParseJson(raw, 'O arquivo selecionado não é um JSON válido.') as Record<
    string,
    unknown
  >;

  if (!root || typeof root !== 'object') {
    throw new Error('Formato de arquivo de backup inválido.');
  }

  const data = root.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object' || !data.pdvStorage) {
    throw new Error('O arquivo de backup não contém os dados do PDV (data.pdvStorage).');
  }

  const pdvObj =
    typeof data.pdvStorage === 'string'
      ? (safeParseJson(data.pdvStorage, 'Dados do PDV corrompidos no backup.') as Record<
          string,
          unknown
        >)
      : (data.pdvStorage as Record<string, unknown>);

  if (!pdvObj || typeof pdvObj !== 'object' || !pdvObj.state || typeof pdvObj.state !== 'object') {
    throw new Error('Estrutura interna do backup inválida (state ausente).');
  }

  const state = pdvObj.state as Record<string, unknown>;
  if (!Array.isArray(state.orders)) {
    throw new Error('Backup inválido: lista de pedidos ausente ou corrompida.');
  }
  if (!Array.isArray(state.products)) {
    throw new Error('Backup inválido: lista de produtos do cardápio ausente ou corrompida.');
  }
  if (
    typeof state.currentPricePerKg !== 'number' ||
    !Number.isFinite(state.currentPricePerKg) ||
    state.currentPricePerKg <= 0
  ) {
    throw new Error('Backup inválido: preço do quilo inválido.');
  }
  if (
    typeof state.nextOrderSequence !== 'number' ||
    !Number.isInteger(state.nextOrderSequence) ||
    state.nextOrderSequence < 1
  ) {
    throw new Error('Backup inválido: contador sequencial de pedidos inválido.');
  }

  let sheetsSyncQueueRaw: string | undefined;
  if (data.sheetsSyncQueue !== undefined) {
    if (typeof data.sheetsSyncQueue === 'string') {
      const parsedQ = safeParseJson(
        data.sheetsSyncQueue,
        'Backup inválido: fila do Google Sheets corrompida.'
      );
      if (!Array.isArray(parsedQ)) {
        throw new Error('Backup inválido: fila do Google Sheets precisa ser uma lista.');
      }
      sheetsSyncQueueRaw = JSON.stringify(parsedQ);
    } else if (Array.isArray(data.sheetsSyncQueue)) {
      sheetsSyncQueueRaw = JSON.stringify(data.sheetsSyncQueue);
    } else {
      throw new Error('Backup inválido: fila do Google Sheets em formato incorreto.');
    }
  }

  return {
    pdvStorageRaw: JSON.stringify(pdvObj),
    sheetsSyncQueueRaw,
    ordersCount: state.orders.length,
    productsCount: state.products.length
  };
}

export function restoreBackupFromJson(
  raw: string,
  adapter: StorageAdapter = defaultAdapter
): ValidatedBackup {
  const validated = parseAndValidateBackup(raw);
  const pdvSaved = adapter.setItem(PDV_STORAGE_KEY, validated.pdvStorageRaw);
  if (pdvSaved === false) {
    throw new Error(
      'Não foi possível salvar os dados restaurados no disco. Verifique as permissões da pasta de dados.'
    );
  }
  if (validated.sheetsSyncQueueRaw !== undefined) {
    const queueSaved = adapter.setItem(SHEETS_QUEUE_STORAGE_KEY, validated.sheetsSyncQueueRaw);
    if (queueSaved === false) {
      throw new Error(
        'Não foi possível salvar a fila de sincronização restaurada no disco. Verifique as permissões da pasta de dados.'
      );
    }
  }
  return validated;
}
