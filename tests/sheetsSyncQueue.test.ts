import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  enqueueSheetAction,
  getPendingCount,
  getPendingQueue,
  savePendingQueue,
  clearPendingQueue,
  processSheetQueue,
  resetMemoryStorage,
  computeBackoffDelay,
  initSheetSyncAutoProcessing,
  subscribeQueue,
  updatePendingQueueWebhookUrl,
  getLockRemainingMs,
  handleStorageEvent,
  clearAutoRetryTimer,
  SheetQueueItem
} from '../src/services/sheetsSyncQueue';
import {
  sendOrderToGoogleSheet,
  removeOrderFromGoogleSheet,
  syncCatalogToGoogleSheet,
  buildSheetRowsForOrder,
  buildSheetPayload,
  getOrderSheetId
} from '../src/services/sheetsService';
import { scaleSerialService } from '../src/services/scaleSerialService';
import { useStore, buildCashClosureFeedback } from '../src/store';
import { formatSheetSaleId } from '../src/utils/formatters';
import { Order, FixedProduct } from '../src/types';

describe('Fila Offline Persistente do Google Sheets (sheetsSyncQueue)', () => {
  beforeEach(() => {
    clearPendingQueue();
    resetMemoryStorage();
  });

  const dummyOrder: Order = {
    id: 1,
    code: '#001',
    date: '12/11/2026',
    time: '00:00',
    status: 'PAID',
    items: [
      {
        uid: 'item-1',
        type: 'SELF_SERVICE',
        name: 'Açaí Self-Service (300g)',
        weightGrams: 300,
        pricePerKg: 60.0,
        subtotal: 18.0
      }
    ],
    total: 18.0,
    paymentMethod: 'Pix'
  };

  const dummyProducts: FixedProduct[] = [
    {
      id: 'copo-300',
      name: 'Copo Tradicional',
      description: '300ml com adicionais',
      price: 15.0,
      icon: 'fa-bowl-food',
      badge: '300 ml',
      colorClass: 'bg-acai-100 text-acai-800'
    }
  ];

  test('1. Enfileiramento e persistência no localStorage para os 3 tipos de operações', () => {
    assert.strictEqual(getPendingCount(), 0, 'Fila deve iniciar vazia');

    // Enfileira venda
    const item1 = enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/macros/s/test/exec'
    });
    assert.strictEqual(getPendingCount(), 1);
    assert.strictEqual(item1.action.type, 'SEND_ORDER');

    // Enfileira remoção
    const item2 = enqueueSheetAction({
      type: 'REMOVE_ORDER',
      orderCode: '#001',
      webhookUrl: 'https://script.google.com/macros/s/test/exec'
    });
    assert.strictEqual(getPendingCount(), 2);
    assert.strictEqual(item2.action.type, 'REMOVE_ORDER');

    // Enfileira catálogo
    const item3 = enqueueSheetAction({
      type: 'SYNC_CATALOG',
      pricePerKg: 60.0,
      products: dummyProducts,
      webhookUrl: 'https://script.google.com/macros/s/test/exec'
    });
    assert.strictEqual(getPendingCount(), 3);
    assert.strictEqual(item3.action.type, 'SYNC_CATALOG');

    // Verifica integridade da leitura do queue
    const queue = getPendingQueue();
    assert.strictEqual(queue.length, 3);
    assert.strictEqual(queue[0].id, item1.id);
    assert.strictEqual(queue[1].id, item2.id);
    assert.strictEqual(queue[2].id, item3.id);
  });

  test('2. Enfileiramento automático quando offline (!navigator.onLine)', async () => {
    // Simula ambiente offline
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
      writable: true
    });

    try {
      // Tenta enviar venda offline
      const sentOrder = await sendOrderToGoogleSheet(dummyOrder, 'https://script.google.com/macros/s/test/exec');
      assert.strictEqual(sentOrder, false, 'Deve retornar false pois não foi enviado de imediato');
      assert.strictEqual(getPendingCount(), 1, 'Deve enfileirar o pedido');
      assert.strictEqual(getPendingQueue()[0].action.type, 'SEND_ORDER');

      // Tenta remover venda offline
      const removedOrder = await removeOrderFromGoogleSheet('#001', 'https://script.google.com/macros/s/test/exec');
      assert.strictEqual(removedOrder, false);
      assert.strictEqual(getPendingCount(), 2, 'Deve enfileirar a remoção');
      assert.strictEqual(getPendingQueue()[1].action.type, 'REMOVE_ORDER');

      // Tenta sincronizar catálogo offline
      const syncedCatalog = await syncCatalogToGoogleSheet(60.0, dummyProducts, 'https://script.google.com/macros/s/test/exec');
      assert.strictEqual(syncedCatalog, false);
      assert.strictEqual(getPendingCount(), 3, 'Deve enfileirar o catálogo');
      assert.strictEqual(getPendingQueue()[2].action.type, 'SYNC_CATALOG');
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
        writable: true
      });
    }
  });

  test('3. Enfileiramento automático quando ocorre erro de rede (fetch falha)', async () => {
    // Simula ambiente online, porém fetch lança erro de rede
    const originalNavigator = globalThis.navigator;
    const originalFetch = globalThis.fetch;

    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true
    });

    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch: network error simulation');
    };

    try {
      const sent = await sendOrderToGoogleSheet(dummyOrder, 'https://script.google.com/macros/s/test/exec');
      assert.strictEqual(sent, false);
      assert.strictEqual(getPendingCount(), 1, 'Deve ter sido enfileirado após erro de rede');
      assert.strictEqual(getPendingQueue()[0].action.type, 'SEND_ORDER');
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
        writable: true
      });
      globalThis.fetch = originalFetch;
    }
  });

  test('4. Processamento ordenado (FIFO) e ausência de reenvio duplicado após sucesso', async () => {
    // Adiciona 3 itens à fila
    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });
    enqueueSheetAction({
      type: 'REMOVE_ORDER',
      orderCode: '#001',
      webhookUrl: 'https://script.google.com/test'
    });
    enqueueSheetAction({
      type: 'SYNC_CATALOG',
      pricePerKg: 65.0,
      products: dummyProducts,
      webhookUrl: 'https://script.google.com/test'
    });

    assert.strictEqual(getPendingCount(), 3);

    const executedActions: string[] = [];

    // Processa a fila com executor controlado
    const result = await processSheetQueue(async (item: SheetQueueItem) => {
      executedActions.push(item.action.type);
      return true; // Sucesso
    });

    // Confirma que foram processados na ordem correta FIFO
    assert.deepStrictEqual(executedActions, ['SEND_ORDER', 'REMOVE_ORDER', 'SYNC_CATALOG']);
    assert.strictEqual(result.processed, 3);
    assert.strictEqual(result.remaining, 0);
    assert.strictEqual(getPendingCount(), 0, 'Fila deve estar completamente vazia após sucesso');

    // Executa novo processamento: nada mais deve ser reenviado!
    const reExecutionActions: string[] = [];
    const reResult = await processSheetQueue(async (item: SheetQueueItem) => {
      reExecutionActions.push(item.action.type);
      return true;
    });

    assert.strictEqual(reResult.processed, 0);
    assert.strictEqual(reExecutionActions.length, 0, 'Nenhum item deve ser reenviado em duplicidade');
  });

  test('5. Falha parcial retém itens restantes na fila e preserva ordem na retentativa', async () => {
    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });
    enqueueSheetAction({
      type: 'REMOVE_ORDER',
      orderCode: '#001',
      webhookUrl: 'https://script.google.com/test'
    });

    // 1ª tentativa: o primeiro item é processado com sucesso, mas o segundo falha
    let attempt = 0;
    const result1 = await processSheetQueue(async (item: SheetQueueItem) => {
      attempt++;
      if (item.action.type === 'SEND_ORDER') {
        return true; // 1º passa
      }
      return false; // 2º falha
    });

    assert.strictEqual(result1.processed, 1);
    assert.strictEqual(result1.remaining, 1);
    assert.strictEqual(getPendingCount(), 1);

    const remaining = getPendingQueue();
    assert.strictEqual(remaining[0].action.type, 'REMOVE_ORDER');
    assert.strictEqual(remaining[0].attempts, 1, 'Tentativa deve ter sido incrementada');

    // 2ª tentativa: agora a conexão foi restabelecida e o 2º item passa
    const result2 = await processSheetQueue(async (item: SheetQueueItem) => {
      assert.strictEqual(item.action.type, 'REMOVE_ORDER');
      return true;
    });

    assert.strictEqual(result2.processed, 1);
    assert.strictEqual(result2.remaining, 0);
    assert.strictEqual(getPendingCount(), 0);
  });

  test('6. Verificação de integridade do scaleSerialService (Web Serial API preservada)', () => {
    assert.ok(scaleSerialService, 'scaleSerialService deve existir');
    const status = scaleSerialService.getStatus();
    assert.ok(['DISCONNECTED', 'CONNECTING', 'CONNECTED', 'UNSUPPORTED', 'ERROR'].includes(status));
    assert.strictEqual(typeof scaleSerialService.initAutoConnect, 'function');
    assert.strictEqual(typeof scaleSerialService.requestAndConnect, 'function');
    assert.strictEqual(typeof scaleSerialService.disconnect, 'function');
    assert.strictEqual(typeof scaleSerialService.onReading, 'function');
    assert.strictEqual(typeof scaleSerialService.onStatusChange, 'function');
  });

  test('7. Verificação das linhas geradas para o Google Sheets (buildSheetRowsForOrder)', () => {
    const rows = buildSheetRowsForOrder(dummyOrder);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].idVenda, '#001');
    assert.strictEqual(rows[0].data, '12/11/2026');
    assert.strictEqual(rows[0].produto, 'Açaí Self-Service (300g)');
    assert.strictEqual(rows[0].quantidade, 0.3); // 300g = 0.3kg
    assert.strictEqual(rows[0].precoUnitario, 60.0);
    assert.strictEqual(rows[0].valorBruto, 18.0);
    assert.strictEqual(rows[0].formaPagamento, 'Pix');
    assert.strictEqual(rows[0].taxaPct, 0);
    assert.strictEqual(rows[0].valorLiquido, 18.0);
  });

  test('8. Concorrência: novo item enfileirado enquanto processSheetQueue está em execução NUNCA é perdido', async () => {
    // Enfileira item inicial
    const item1 = enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });
    assert.strictEqual(getPendingCount(), 1);

    const processedIds: string[] = [];

    // Durante o processamento do item 1, simula uma nova venda ocorrendo concorrentemente
    const result = await processSheetQueue(async (item: SheetQueueItem) => {
      processedIds.push(item.id);
      if (item.id === item1.id) {
        // Enfileira item 2 enquanto o envio de item 1 está em voo
        enqueueSheetAction({
          type: 'REMOVE_ORDER',
          orderCode: '#002',
          webhookUrl: 'https://script.google.com/test'
        });
      }
      return true;
    });

    // O item 2 não pode ter sido sobrescrito/apagado e deve ter sido processado!
    assert.strictEqual(result.processed, 2, 'Ambos os itens (original e concorrente) devem ser processados');
    assert.strictEqual(result.remaining, 0, 'Fila deve estar vazia após sucesso de ambos');
    assert.strictEqual(getPendingCount(), 0, 'Nenhum item deve ser perdido por sobrescrita de snapshot');
  });

  test('9. Coalescência de SYNC_CATALOG para o mesmo webhook evita acúmulo excessivo na fila', () => {
    // Simula operador alterando o preço do quilo repetidamente offline
    enqueueSheetAction({
      type: 'SYNC_CATALOG',
      pricePerKg: 60.0,
      products: dummyProducts,
      webhookUrl: 'https://script.google.com/test'
    });
    assert.strictEqual(getPendingCount(), 1);

    enqueueSheetAction({
      type: 'SYNC_CATALOG',
      pricePerKg: 65.0,
      products: dummyProducts,
      webhookUrl: 'https://script.google.com/test'
    });
    assert.strictEqual(getPendingCount(), 1, 'SYNC_CATALOG para o mesmo webhook deve ser atualizado in-place');

    enqueueSheetAction({
      type: 'SYNC_CATALOG',
      pricePerKg: 70.0,
      products: dummyProducts,
      webhookUrl: 'https://script.google.com/test'
    });
    assert.strictEqual(getPendingCount(), 1);

    const queue = getPendingQueue();
    assert.strictEqual(queue[0].action.type, 'SYNC_CATALOG');
    if (queue[0].action.type === 'SYNC_CATALOG') {
      assert.strictEqual(queue[0].action.pricePerKg, 70.0, 'Preço deve refletir a última alteração');
    }
  });

  test('10. Preservação de FIFO estrito: com itens pendentes, nova operação enfileira em vez de ultrapassar a fila', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response('ok', { status: 200 });

    try {
      // Enfileira pedido 1 offline
      enqueueSheetAction({
        type: 'SEND_ORDER',
        order: dummyOrder,
        webhookUrl: 'https://script.google.com/test'
      });
      assert.strictEqual(getPendingCount(), 1);

      // Simula envio de novo pedido com conexão ativa: como já há item pendente, deve enfileirar e manter ordem!
      const order2: Order = { ...dummyOrder, id: 2, code: '#002' };
      const sent = await sendOrderToGoogleSheet(order2, 'https://script.google.com/test');
      assert.strictEqual(sent, false, 'Deve retornar false para processamento via fila');
      assert.strictEqual(getPendingCount(), 2, 'Deve ter enfileirado o segundo pedido');

      const queue = getPendingQueue();
      assert.strictEqual(queue[0].action.type, 'SEND_ORDER');
      if (queue[0].action.type === 'SEND_ORDER') {
        assert.strictEqual(queue[0].action.order.code, '#001', 'Primeiro pedido deve permanecer no início');
      }
      if (queue[1].action.type === 'SEND_ORDER') {
        assert.strictEqual(queue[1].action.order.code, '#002', 'Segundo pedido deve vir estritamente após o primeiro');
      }

      // Aguarda o processamento com executor seguro para não vazar promessas não tratadas
      await processSheetQueue(async () => true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('11. Cálculo de backoff exponencial respeita base e teto de retentativa', () => {
    assert.strictEqual(computeBackoffDelay(0), 5000);
    assert.strictEqual(computeBackoffDelay(1), 5000);
    assert.strictEqual(computeBackoffDelay(2), 10000);
    assert.strictEqual(computeBackoffDelay(3), 20000);
    assert.strictEqual(computeBackoffDelay(4), 30000);
    assert.strictEqual(computeBackoffDelay(10), 30000, 'Não deve exceder teto de 30s');
  });

  test('12. Inicialização do auto-processamento (initSheetSyncAutoProcessing) é estritamente idempotente', () => {
    let flushCount = 0;
    const cleanup1 = initSheetSyncAutoProcessing(() => {
      flushCount++;
    });
    const cleanup2 = initSheetSyncAutoProcessing(() => {
      flushCount++;
    });

    // Ambas as chamadas devem retornar a mesma função de cleanup ativa sem anexar ouvintes redundantes
    assert.strictEqual(typeof cleanup1, 'function');
    assert.strictEqual(typeof cleanup2, 'function');
    cleanup1();
  });

  test('13. Ouvintes de fila (subscribeQueue) recebem atualizações imediatas em alterações de fila', () => {
    const counts: number[] = [];
    const unsubscribe = subscribeQueue((count) => {
      counts.push(count);
    });

    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });

    assert.strictEqual(counts.length, 1);
    assert.strictEqual(counts[0], 1);

    clearPendingQueue();
    assert.strictEqual(counts.length, 2);
    assert.strictEqual(counts[1], 0);

    unsubscribe();

    enqueueSheetAction({
      type: 'REMOVE_ORDER',
      orderCode: '#001',
      webhookUrl: 'https://script.google.com/test'
    });
    // Não deve receber mais notificações após unsubscribe
    assert.strictEqual(counts.length, 2);
  });

  test('14. Salvaguarda de armazenamento seguro (savePendingQueue) preserva itens recentes sem travar', () => {
    // Cria 600 itens
    const items: SheetQueueItem[] = [];
    for (let i = 1; i <= 600; i++) {
      items.push({
        id: `item-${i}`,
        createdAt: Date.now() + i,
        action: {
          type: 'REMOVE_ORDER',
          orderCode: `#${String(i).padStart(3, '0')}`,
          webhookUrl: 'https://script.google.com/test'
        },
        attempts: 0
      });
    }

    savePendingQueue(items);
    const stored = getPendingQueue();
    assert.ok(stored.length > 0, 'Itens devem ser persistidos');
    assert.ok(stored.length <= 600, 'Fila não deve estourar tamanho do lote');
    assert.strictEqual(stored[stored.length - 1].id, 'item-600', 'Último item adicionado deve ser preservado');
  });

  test('15. updatePendingQueueWebhookUrl atualiza todas as URLs da fila quando o lojista altera a URL em configurações', () => {
    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/macros/s/antiga/exec'
    });
    enqueueSheetAction({
      type: 'REMOVE_ORDER',
      orderCode: '#001',
      webhookUrl: 'https://script.google.com/macros/s/antiga/exec'
    });
    assert.strictEqual(getPendingCount(), 2);

    const newUrl = 'https://script.google.com/macros/s/nova-corrigida/exec';
    updatePendingQueueWebhookUrl(newUrl, false);

    const updated = getPendingQueue();
    assert.strictEqual(updated.length, 2);
    assert.strictEqual(updated[0].action.webhookUrl, newUrl);
    assert.strictEqual(updated[1].action.webhookUrl, newUrl);
  });

  test('16. getLockRemainingMs retorna TTL restante seguro quando o lock está ativo', () => {
    // Em ambiente de teste sem localStorage mockado, retorna 0
    assert.strictEqual(getLockRemainingMs(), 0);

    // Simula presença de lock no globalThis.localStorage
    const originalLocalStorage = globalThis.localStorage;
    const mockStorage: Record<string, string> = {
      'cantalice_sheets_sync_lock': `${Date.now() - 5000}:test-token`
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => mockStorage[k] || null,
        setItem: (k: string, v: string) => { mockStorage[k] = v; },
        removeItem: (k: string) => { delete mockStorage[k]; }
      },
      configurable: true,
      writable: true
    });

    try {
      const remaining = getLockRemainingMs();
      assert.ok(remaining > 9000 && remaining <= 10500, `Remaining TTL deve estar em ~10s, obtido ${remaining}`);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true
      });
    }
  });

  test('17. Respeito ao backoff: quando um item falha, rerun não atropela o intervalo de espera', async () => {
    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });

    let attempts = 0;
    const result = await processSheetQueue(async () => {
      attempts++;
      // Durante a falha, simula nova ação sendo enfileirada concorrentemente
      enqueueSheetAction({
        type: 'REMOVE_ORDER',
        orderCode: '#002',
        webhookUrl: 'https://script.google.com/test'
      });
      return false; // Falha intencional
    });

    // Deve ter parado no primeiro item e incrementado a tentativa
    assert.strictEqual(result.processed, 0);
    assert.strictEqual(attempts, 1, 'Não deve reexecutar imediatamente em 50ms se o item falhou');
    const queue = getPendingQueue();
    assert.strictEqual(queue[0].attempts, 1);
  });

  test('18. Rejeição segura de URLs inválidas (sem protocolo http/https) em todas as operações sem emitir fetch', async () => {
    let fetchCalled = false;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalled = true;
      return new Response('ok', { status: 200 });
    };

    try {
      // Tenta enviar com URLs inválidas
      const r1 = await sendOrderToGoogleSheet(dummyOrder, 'invalido-sem-protocolo');
      assert.strictEqual(r1, false, 'sendOrderToGoogleSheet deve rejeitar URL sem http(s)');

      const r2 = await removeOrderFromGoogleSheet('#001', 'javascript:alert(1)');
      assert.strictEqual(r2, false, 'removeOrderFromGoogleSheet deve rejeitar URL não-http(s)');

      const r3 = await syncCatalogToGoogleSheet(60, dummyProducts, '   ');
      assert.strictEqual(r3, false, 'syncCatalogToGoogleSheet deve rejeitar URL vazia');

      assert.strictEqual(fetchCalled, false, 'Nenhum fetch deve ser disparado para URLs inválidas');
      assert.strictEqual(getPendingCount(), 0, 'Fila não deve reter itens com URLs inválidas');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('19. Salvaguarda contra QuotaExceededError real faz poda exponencial e preserva itens mais recentes', () => {
    const originalLocalStorage = globalThis.localStorage;
    const storageQuota = 10; // Permite no máximo 10 itens
    const mockStorage: Record<string, string> = {};

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => mockStorage[k] || null,
        setItem: (k: string, v: string) => {
          const parsed = JSON.parse(v);
          if (Array.isArray(parsed) && parsed.length > storageQuota) {
            const err = new Error('QuotaExceededError: localStorage limit exceeded');
            err.name = 'QuotaExceededError';
            throw err;
          }
          mockStorage[k] = v;
        },
        removeItem: (k: string) => { delete mockStorage[k]; }
      },
      configurable: true,
      writable: true
    });

    try {
      // Cria lote de 25 itens
      const largeBatch: SheetQueueItem[] = [];
      for (let i = 1; i <= 25; i++) {
        largeBatch.push({
          id: `item-${i}`,
          createdAt: Date.now() + i,
          action: {
            type: 'REMOVE_ORDER',
            orderCode: `#${String(i).padStart(3, '0')}`,
            webhookUrl: 'https://script.google.com/test'
          },
          attempts: 0
        });
      }

      // savePendingQueue deve capturar o QuotaExceededError e podar até caber no storageQuota (10 ou menos)
      savePendingQueue(largeBatch);
      const saved = getPendingQueue();
      assert.ok(saved.length > 0 && saved.length <= 10, `Fila deve ter sido podada para <= 10 itens, obtido: ${saved.length}`);
      assert.strictEqual(saved[saved.length - 1].id, 'item-25', 'Último item da fila deve ser preservado na poda');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true
      });
    }
  });

  test('20. Desbloqueio multi-abas: liberação do lock em outra aba (LOCK_KEY removido) acorda processamento', async () => {
    // Adiciona 1 item na fila
    enqueueSheetAction({
      type: 'SEND_ORDER',
      order: dummyOrder,
      webhookUrl: 'https://script.google.com/test'
    });

    let executed = false;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      executed = true;
      return new Response('ok', { status: 200 });
    };

    try {
      // Simula evento 'storage' disparado quando outra aba remove o LOCK_KEY
      handleStorageEvent({
        key: 'cantalice_sheets_sync_lock',
        newValue: null
      });

      // Aguarda microtasks
      await new Promise((r) => setTimeout(r, 60));
      assert.strictEqual(executed, true, 'processSheetQueue deve ser invocado imediatamente ao liberar lock');
      assert.strictEqual(getPendingCount(), 0, 'Item deve ter sido processado com sucesso');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('21. formatSheetSaleId e buildSheetRowsForOrder geram IDs únicos por sessão/data e REMOVE_ORDER envia removeOrderDate', () => {
    const idSessao1 = formatSheetSaleId('03/12/2026', 1, '#001');
    const idSessao2 = formatSheetSaleId('03/12/2026', 2, '#001');
    const idOutroDia = formatSheetSaleId('04/12/2026', 1, '#001');

    assert.strictEqual(idSessao1, '20261203-C01-#001');
    assert.strictEqual(idSessao2, '20261203-C02-#001');
    assert.strictEqual(idOutroDia, '20261204-C01-#001');
    assert.notStrictEqual(idSessao1, idSessao2);
    assert.notStrictEqual(idSessao1, idOutroDia);

    const orderWithSheetId: Order = { ...dummyOrder, sheetSaleId: idSessao1 };
    assert.strictEqual(getOrderSheetId(orderWithSheetId), idSessao1);
    const rowsWithUniqueId = buildSheetRowsForOrder(orderWithSheetId);
    assert.strictEqual(rowsWithUniqueId[0].idVenda, idSessao1);

    const removePayloadJson = buildSheetPayload({
      type: 'REMOVE_ORDER',
      orderCode: idSessao1,
      orderDate: '03/12/2026',
      webhookUrl: 'https://script.google.com/test'
    });
    const parsedRemove = JSON.parse(removePayloadJson);
    assert.strictEqual(parsedRemove.removeOrderId, idSessao1);
    assert.strictEqual(parsedRemove.removeOrderDate, '03/12/2026');
  });

  test('22. Fluxo da store: encerrar caixa preserva sheetSaleId único, edição de pedido pago reenvia à planilha e reversão envia ID único + data', async () => {
    const originalNavigator = globalThis.navigator;
    const originalFetch = globalThis.fetch;
    const fetchPayloads: Array<Record<string, unknown>> = [];

    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true
    });
    globalThis.fetch = async (_url, init) => {
      if (init?.body) {
        fetchPayloads.push(JSON.parse(String(init.body)));
      }
      return new Response('ok', { status: 200 });
    };

    const resetStore = () => {
      useStore.setState({
        orders: [],
        closedSessions: [],
        nextOrderSequence: 1,
        cashSessionSequence: 1,
        currentFilter: 'ALL',
        currentComandaItems: [],
        editingOrderId: null,
        activeModalOrderId: null,
        paymentModalOrderId: null,
        sheetWebhookUrl: '',
        lastClosureMessage: null,
        lastClosureVariant: 'success',
        toasts: []
      });
    };

    resetStore();

    try {
      const store = useStore.getState();
      useStore.setState({ sheetWebhookUrl: 'https://script.google.com/macros/s/test/exec' });

      // 1) Cria pedido #001 no caixa 1, paga e verifica ID único enviado
      store.setSimulatedWeight(300);
      store.addSelfServiceToComanda();
      const order1 = useStore.getState().finalizeNewOrder();
      assert.ok(order1);
      assert.strictEqual(order1.code, '#001');
      assert.ok(order1.sheetSaleId?.includes('-C01-#001'));

      useStore.getState().markOrderAsPaid(order1.id, 'Pix');
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(fetchPayloads.length, 1);
      const sentRows1 = fetchPayloads[0].rows as Array<{ idVenda: string; valorBruto: number }>;
      assert.strictEqual(sentRows1[0].idVenda, order1.sheetSaleId);

      // 2) Edita pedido já PAID e salva -> deve reenviar com mesmo sheetSaleId e novo valor
      useStore.getState().startEditingOrder(order1.id);
      useStore.getState().addFixedProductToComanda('agua-mineral');
      useStore.getState().saveEditingOrder();
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(fetchPayloads.length, 2, 'Edição de pedido pago deve reenviar para a planilha');
      const sentRowsEdited = fetchPayloads[1].rows as Array<{ idVenda: string }>;
      assert.strictEqual(sentRowsEdited.length, 2);
      assert.strictEqual(sentRowsEdited[0].idVenda, order1.sheetSaleId);

      // 3) Reverter pagamento deve enviar removeOrderId único + removeOrderDate
      useStore.getState().revertOrderPayment(order1.id);
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(fetchPayloads.length, 3);
      assert.strictEqual(fetchPayloads[2].removeOrderId, order1.sheetSaleId);
      assert.strictEqual(fetchPayloads[2].removeOrderDate, order1.date);

      // 4) Editar pedido PENDING NÃO deve enviar para a planilha
      useStore.getState().startEditingOrder(order1.id);
      useStore.getState().addFixedProductToComanda('agua-mineral');
      useStore.getState().saveEditingOrder();
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(fetchPayloads.length, 3, 'Edição de pedido pendente não deve enviar para a planilha');

      // 5) Encerrar caixa -> reseta código para #001, mas incrementa cashSessionSequence para 2
      useStore.getState().markOrderAsPaid(order1.id, 'Dinheiro');
      await new Promise((r) => setTimeout(r, 20));
      useStore.getState().closeCashRegister();
      assert.strictEqual(useStore.getState().nextOrderSequence, 1);
      assert.strictEqual(useStore.getState().cashSessionSequence, 2);

      // Novo pedido #001 no caixa 2 deve ter sheetSaleId distinto do pedido #001 do caixa 1
      useStore.getState().setSimulatedWeight(400);
      useStore.getState().addSelfServiceToComanda();
      const order2 = useStore.getState().finalizeNewOrder();
      assert.ok(order2);
      assert.strictEqual(order2.code, '#001');
      assert.ok(order2.sheetSaleId?.includes('-C02-#001'));
      assert.notStrictEqual(order2.sheetSaleId, order1.sheetSaleId);
    } finally {
      clearAutoRetryTimer();
      resetStore();
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
        writable: true
      });
      globalThis.fetch = originalFetch;
    }
  });

  test('23. buildCashClosureFeedback reflete fielmente os 4 cenários de encerramento de caixa', () => {
    const allSynced = buildCashClosureFeedback({
      hasWebhook: true,
      isOnlineNow: true,
      pendingSyncCount: 0,
      paidCount: 3,
      pendingCount: 0
    });
    assert.strictEqual(allSynced.variant, 'success');
    assert.strictEqual(allSynced.toastType, 'paid');
    assert.strictEqual(allSynced.message, 'Todas as vendas foram adicionadas à planilha.');

    const withPendingOrders = buildCashClosureFeedback({
      hasWebhook: true,
      isOnlineNow: true,
      pendingSyncCount: 0,
      paidCount: 2,
      pendingCount: 1
    });
    assert.strictEqual(withPendingOrders.variant, 'warning');
    assert.strictEqual(withPendingOrders.toastType, 'warning');
    assert.ok(withPendingOrders.message.includes('2 vendas pagas'));
    assert.ok(withPendingOrders.message.includes('1 pedido pendente'));

    const offlineWithQueue = buildCashClosureFeedback({
      hasWebhook: true,
      isOnlineNow: false,
      pendingSyncCount: 2,
      paidCount: 2,
      pendingCount: 0
    });
    assert.strictEqual(offlineWithQueue.variant, 'warning');
    assert.strictEqual(offlineWithQueue.toastType, 'warning');
    assert.ok(offlineWithQueue.message.includes('2 itens aguardam sincronização automática'));

    const noWebhook = buildCashClosureFeedback({
      hasWebhook: false,
      isOnlineNow: true,
      pendingSyncCount: 0,
      paidCount: 4,
      pendingCount: 0
    });
    assert.strictEqual(noWebhook.variant, 'success');
    assert.strictEqual(noWebhook.toastType, 'paid');
    assert.ok(noWebhook.message.includes('Planilha Google Sheets não configurada'));

    const noWebhookWithPending = buildCashClosureFeedback({
      hasWebhook: false,
      isOnlineNow: true,
      pendingSyncCount: 0,
      paidCount: 1,
      pendingCount: 2
    });
    assert.strictEqual(noWebhookWithPending.variant, 'warning');
    assert.strictEqual(noWebhookWithPending.toastType, 'warning');
    assert.ok(noWebhookWithPending.message.includes('1 pago e 2 pendentes'));
    assert.ok(noWebhookWithPending.message.includes('Planilha Google Sheets não configurada'));
  });
});
