import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesktopStorage } from '../electron/storage';
import { NativeSerialBridge } from '../electron/nativeSerial';
import {
  appStateStorage,
  resetPersistentStorageCache,
  resumeAppStatePersistence,
  suspendAppStatePersistence
} from '../src/services/persistentStorage';
import {
  buildBackupJson,
  parseAndValidateBackup,
  restoreBackupFromJson,
  PDV_STORAGE_KEY,
  SHEETS_QUEUE_STORAGE_KEY,
  StorageAdapter
} from '../src/utils/backup';

describe('Persistência Atômica Desktop (DesktopStorage) e Backup (.json)', () => {
  let tempDir: string;
  let storage: DesktopStorage;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cantalice-storage-test-'));
    storage = new DesktopStorage(tempDir);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('1. Grava e lê JSON atomicamente, gerando backup .bak na atualização', () => {
    const v1 = JSON.stringify({ state: { currentPricePerKg: 60 }, version: 0 });
    const v2 = JSON.stringify({ state: { currentPricePerKg: 65.5 }, version: 0 });

    assert.strictEqual(storage.getItem(PDV_STORAGE_KEY), null);
    assert.strictEqual(storage.setItem(PDV_STORAGE_KEY, v1), true);
    assert.strictEqual(storage.getItem(PDV_STORAGE_KEY), v1);

    assert.strictEqual(storage.setItem(PDV_STORAGE_KEY, v2), true);
    assert.strictEqual(storage.getItem(PDV_STORAGE_KEY), v2);

    const bakPath = path.join(tempDir, `${PDV_STORAGE_KEY}.json.bak`);
    assert.strictEqual(fs.existsSync(bakPath), true);
    assert.strictEqual(fs.readFileSync(bakPath, 'utf8'), v1);
  });

  test('2. Recupera automaticamente do .bak quando o arquivo principal está corrompido', () => {
    const valid = JSON.stringify({ state: { currentPricePerKg: 70, orders: [] }, version: 0 });
    const next = JSON.stringify({ state: { currentPricePerKg: 75, orders: [] }, version: 0 });

    storage.setItem(PDV_STORAGE_KEY, valid);
    storage.setItem(PDV_STORAGE_KEY, next);

    // Corrompe o arquivo principal simulando queda de energia durante edição externa
    const mainPath = path.join(tempDir, `${PDV_STORAGE_KEY}.json`);
    fs.writeFileSync(mainPath, '{CORRUPTED_JSON', 'utf8');

    const recovered = storage.getItem(PDV_STORAGE_KEY);
    assert.strictEqual(recovered, valid, 'Deve recuperar o último estado íntegro do .bak');
    assert.strictEqual(
      fs.readFileSync(mainPath, 'utf8'),
      valid,
      'Deve restaurar o arquivo principal a partir do .bak'
    );
  });

  test('3. Gera snapshot diário em backups/ e limpa snapshots com mais de 30 dias', () => {
    const backupsDir = storage.getBackupsDir();
    fs.mkdirSync(backupsDir, { recursive: true });
    const oldSnapshot = path.join(backupsDir, `${PDV_STORAGE_KEY}-2020-01-01.json`);
    fs.writeFileSync(oldSnapshot, '{}', 'utf8');

    const payload = JSON.stringify({ state: { currentPricePerKg: 60 }, version: 0 });
    storage.setItem(PDV_STORAGE_KEY, payload);

    assert.strictEqual(fs.existsSync(oldSnapshot), false, 'Snapshot antigo (>30 dias) deve ser podado');

    const today = new Date();
    const todayStamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const todaySnapshot = path.join(backupsDir, `${PDV_STORAGE_KEY}-${todayStamp}.json`);
    assert.strictEqual(fs.existsSync(todaySnapshot), true, 'Snapshot diário deve ser criado');
  });

  test('4. Rejeita chaves inseguras (path traversal) e JSON inválido', () => {
    assert.throws(() => storage.setItem('../fora', '{}'));
    assert.throws(() => storage.getItem('sub/chave'));
    assert.throws(() => storage.setItem(PDV_STORAGE_KEY, 'nao-eh-json'));
  });

  test('5. removeItem limpa arquivo principal e backup .bak', () => {
    storage.setItem(PDV_STORAGE_KEY, '{"a":1}');
    storage.setItem(PDV_STORAGE_KEY, '{"a":2}');
    assert.strictEqual(storage.removeItem(PDV_STORAGE_KEY), true);
    assert.strictEqual(storage.getItem(PDV_STORAGE_KEY), null);
    assert.strictEqual(fs.existsSync(path.join(tempDir, `${PDV_STORAGE_KEY}.json`)), false);
    assert.strictEqual(fs.existsSync(path.join(tempDir, `${PDV_STORAGE_KEY}.json.bak`)), false);
  });

  test('6. Exportação, validação e restauração completa de backup .json', () => {
    const adapter: StorageAdapter = {
      getItem: (k) => storage.getItem(k),
      setItem: (k, v) => {
        storage.setItem(k, v);
      }
    };

    const initialPdv = {
      state: {
        orders: [{ id: 1, code: '#001', date: '19/11/2026', time: '19:45', status: 'PENDING', items: [], total: 20 }],
        closedSessions: [
          {
            id: 'caixa-prev-1',
            closedAt: 1700000000000,
            closedDate: '18/11/2026',
            closedTime: '22:00',
            ordersCount: 1,
            paidCount: 1,
            pendingCount: 0,
            totalAmount: 25,
            paidAmount: 25,
            orders: [{ id: 1, code: '#001', date: '18/11/2026', time: '21:10', status: 'PAID', paymentMethod: 'Pix', items: [], total: 25 }]
          }
        ],
        nextOrderSequence: 2,
        currentPricePerKg: 64.9,
        products: [{ id: 'p1', name: 'Copo 500ml', description: 'Completo', price: 22, icon: 'fa-glass-water', badge: '500 ml', colorClass: 'bg-purple-100 text-purple-800' }],
        sheetWebhookUrl: 'https://script.google.com/macros/s/abc/exec',
        sheetViewUrl: 'https://docs.google.com/spreadsheets/d/abc/edit'
      },
      version: 0
    };
    const initialQueue = [{ id: 'q1', createdAt: 1, attempts: 0, action: { type: 'REMOVE_ORDER', orderCode: '#001', webhookUrl: 'https://script.google.com/macros/s/abc/exec' } }];

    storage.setItem(PDV_STORAGE_KEY, JSON.stringify(initialPdv));
    storage.setItem(SHEETS_QUEUE_STORAGE_KEY, JSON.stringify(initialQueue));

    const exportedJson = buildBackupJson(undefined, adapter);
    const parsedCheck = parseAndValidateBackup(exportedJson);
    assert.strictEqual(parsedCheck.ordersCount, 1);
    assert.strictEqual(parsedCheck.productsCount, 1);

    // Simula restauração em um diretório completamente limpo
    const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cantalice-restore-test-'));
    try {
      const cleanStorage = new DesktopStorage(cleanDir);
      const cleanAdapter: StorageAdapter = {
        getItem: (k) => cleanStorage.getItem(k),
        setItem: (k, v) => {
          cleanStorage.setItem(k, v);
        }
      };

      restoreBackupFromJson(exportedJson, cleanAdapter);
      const restoredPdv = JSON.parse(cleanStorage.getItem(PDV_STORAGE_KEY) || '{}');
      const restoredQueue = JSON.parse(cleanStorage.getItem(SHEETS_QUEUE_STORAGE_KEY) || '[]');

      assert.strictEqual(restoredPdv.state.currentPricePerKg, 64.9);
      assert.strictEqual(restoredPdv.state.orders[0].code, '#001');
      assert.strictEqual(restoredPdv.state.closedSessions.length, 1);
      assert.strictEqual(restoredPdv.state.closedSessions[0].id, 'caixa-prev-1');
      assert.strictEqual(restoredPdv.state.products[0].name, 'Copo 500ml');
      assert.strictEqual(restoredPdv.state.sheetViewUrl, 'https://docs.google.com/spreadsheets/d/abc/edit');
      assert.strictEqual(restoredQueue.length, 1);
    } finally {
      fs.rmSync(cleanDir, { recursive: true, force: true });
    }

    assert.throws(() => parseAndValidateBackup('{"invalid":true}'));
    assert.throws(() => parseAndValidateBackup('not json'));
  });

  test('7. Chamadas repetidas a setItem com o mesmo payload não sobrescrevem o .bak nem reescrevem o arquivo principal', async () => {
    const v1 = JSON.stringify({ state: { currentPricePerKg: 60 }, version: 0 });
    const v2 = JSON.stringify({ state: { currentPricePerKg: 65 }, version: 0 });

    storage.setItem(PDV_STORAGE_KEY, v1);
    storage.setItem(PDV_STORAGE_KEY, v2);

    const mainPath = path.join(tempDir, `${PDV_STORAGE_KEY}.json`);
    const bakPath = path.join(tempDir, `${PDV_STORAGE_KEY}.json.bak`);
    const mtimeBefore = fs.statSync(mainPath).mtimeMs;

    await new Promise((resolve) => setTimeout(resolve, 25));

    assert.strictEqual(storage.setItem(PDV_STORAGE_KEY, v2), true);
    assert.strictEqual(fs.readFileSync(bakPath, 'utf8'), v1, 'Backup .bak deve continuar preservando v1');
    assert.strictEqual(fs.statSync(mainPath).mtimeMs, mtimeBefore, 'Arquivo principal não deve ser reescrito com conteúdo idêntico');

    // Simula nova instância (ex: após reabrir) recebendo exatamente o mesmo JSON já salvo em disco
    const freshStorage = new DesktopStorage(tempDir);
    assert.strictEqual(freshStorage.setItem(PDV_STORAGE_KEY, v2), true);
    assert.strictEqual(fs.readFileSync(bakPath, 'utf8'), v1, 'Backup .bak deve continuar preservando v1 entre instâncias');
    assert.strictEqual(fs.statSync(mainPath).mtimeMs, mtimeBefore, 'Arquivo principal não deve ser reescrito quando conteúdo em disco já é idêntico');
  });

  test('8. suspendAppStatePersistence impede que Zustand sobrescreva backup restaurado até resumeAppStatePersistence', () => {
    const prevLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
    const fakeLocalStorage = {
      getItem: (k: string) => storage.getItem(k),
      setItem: (k: string, v: string) => {
        storage.setItem(k, v);
      },
      removeItem: (k: string) => {
        storage.removeItem(k);
      },
      clear: () => {},
      key: () => null,
      length: 0
    } as Storage;

    (globalThis as { localStorage?: Storage }).localStorage = fakeLocalStorage;
    resetPersistentStorageCache();

    try {
      const oldStateJson = JSON.stringify({
        state: {
          orders: [],
          nextOrderSequence: 1,
          currentPricePerKg: 99.9,
          products: [],
          sheetWebhookUrl: ''
        },
        version: 0
      });
      appStateStorage.setItem(PDV_STORAGE_KEY, oldStateJson);

      const backupJson = JSON.stringify({
        app: 'cantalice-pdv',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        data: {
          pdvStorage: {
            state: {
              orders: [{ id: 1, code: '#001', date: '19/11/2026', time: '20:00', status: 'PENDING', items: [], total: 20 }],
              nextOrderSequence: 2,
              currentPricePerKg: 58.9,
              products: [{ id: 'p1', name: 'Açaí Restaurado', description: 'Teste', price: 20, icon: 'fa-bowl-food', badge: '500 ml', colorClass: 'bg-purple-100 text-purple-800' }],
              sheetWebhookUrl: ''
            },
            version: 0
          },
          sheetsSyncQueue: []
        }
      });

      suspendAppStatePersistence();
      restoreBackupFromJson(backupJson);

      // Simula set() residual do Zustand (ex: closeConfirmModal()) tentando gravar estado antigo em memória
      appStateStorage.setItem(PDV_STORAGE_KEY, oldStateJson);
      const onDiskAfterModalClose = JSON.parse(storage.getItem(PDV_STORAGE_KEY) || '{}');
      assert.strictEqual(onDiskAfterModalClose.state.currentPricePerKg, 58.9, 'Estado restaurado não pode ser sobrescrito enquanto suspenso');
      assert.strictEqual(onDiskAfterModalClose.state.orders.length, 1);

      resumeAppStatePersistence();
      const postResumeJson = JSON.stringify({
        state: {
          orders: [],
          nextOrderSequence: 2,
          currentPricePerKg: 61.5,
          products: [],
          sheetWebhookUrl: ''
        },
        version: 0
      });
      appStateStorage.setItem(PDV_STORAGE_KEY, postResumeJson);
      const onDiskAfterResume = JSON.parse(storage.getItem(PDV_STORAGE_KEY) || '{}');
      assert.strictEqual(onDiskAfterResume.state.currentPricePerKg, 61.5, 'Persistência deve voltar a gravar após resumeAppStatePersistence');
    } finally {
      resetPersistentStorageCache();
      if (prevLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage?: Storage }).localStorage = prevLocalStorage;
      }
    }
  });

  test('9. NativeSerialBridge lista portas, rejeita entrada insegura e trata porta inexistente sem travar', async () => {
    const bridge = new NativeSerialBridge();

    const ports = await bridge.listPorts();
    assert.strictEqual(Array.isArray(ports), true, 'listPorts deve retornar um array');

    const invalidResult = await bridge.connect('COM3; calc', 2400);
    assert.strictEqual(invalidResult.ok, false, 'Nome de porta malicioso deve ser rejeitado');
    assert.ok(invalidResult.error && invalidResult.error.length > 0);
    assert.strictEqual(bridge.isConnected(), false);

    const missingResult = await bridge.connect('COM255', 2400);
    assert.strictEqual(missingResult.ok, false, 'Porta COM255 inexistente deve retornar falha controlada');
    assert.ok(missingResult.error && missingResult.error.length > 0);
    assert.strictEqual(bridge.isConnected(), false);

    await bridge.disconnect();
  });
});
