import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_PRINTER_SETTINGS,
  GS_CUT_PARTIAL,
  buildOrderReceiptEscPos,
  buildOrderReceiptHtml,
  buildOrderReceiptLines,
  buildTestReceiptEscPos,
  buildTestReceiptHtml,
  buildTestReceiptLines,
  buildWeightTicketEscPos,
  buildWeightTicketHtml,
  buildWeightTicketLines,
  normalizePrinterSettings,
  sanitizeEscPosText
} from '../src/utils/thermalReceiptFormatter';
import {
  PrinterTransport,
  printOrderReceipt,
  printTestReceipt,
  printWeightTicket,
  setPrinterTransportForTesting
} from '../src/services/printerService';
import { useStore } from '../src/store';
import {
  resetPersistentStorageCache,
  resumeAppStatePersistence,
  suspendAppStatePersistence
} from '../src/services/persistentStorage';
import {
  PDV_STORAGE_KEY,
  buildBackupJson,
  restoreBackupFromJson,
  StorageAdapter
} from '../src/utils/backup';
import { ThermalPrinterBridge, translatePrinterError } from '../electron/thermalPrinter';
import { SettingsModal } from '../src/components/SettingsModal';
import { ScaleSimulator } from '../src/components/ScaleSimulator';
import { ReceiptCart } from '../src/components/ReceiptCart';
import { OrderCard } from '../src/components/OrderCard';
import { OrderDetailsModal } from '../src/components/OrderDetailsModal';
import { Order, PrinterSettings, SelfServiceItem } from '../src/types';

function createMemoryLocalStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, String(value));
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
    key: (idx: number) => Array.from(data.keys())[idx] ?? null,
    get length() {
      return data.size;
    },
    _dump: data
  };
}

function createFakeTransport(overrides: Partial<PrinterTransport> = {}): {
  transport: PrinterTransport;
  rawCalls: Array<{ printerName: string; base64Data: string; jobName?: string; bytes: Buffer }>;
  htmlCalls: Array<{ printerName: string; html: string; paperWidth: '80mm' | '58mm'; jobName?: string }>;
  webCalls: string[];
} {
  const rawCalls: Array<{ printerName: string; base64Data: string; jobName?: string; bytes: Buffer }> = [];
  const htmlCalls: Array<{
    printerName: string;
    html: string;
    paperWidth: '80mm' | '58mm';
    jobName?: string;
  }> = [];
  const webCalls: string[] = [];

  const transport: PrinterTransport = {
    isDesktop: true,
    listPrinters: async () => ({
      ok: true,
      printers: [
        { name: 'EPSON TM-T20X', displayName: 'EPSON TM-T20X', isDefault: true },
        { name: 'Microsoft Print to PDF', displayName: 'Microsoft Print to PDF', isDefault: false }
      ]
    }),
    printRaw: async (payload) => {
      rawCalls.push({
        ...payload,
        bytes: Buffer.from(payload.base64Data, 'base64')
      });
      return { ok: true };
    },
    printHtml: async (payload) => {
      htmlCalls.push(payload);
      return { ok: true };
    },
    printWebHtml: async (html) => {
      webCalls.push(html);
      return { ok: true };
    },
    ...overrides
  };

  return { transport, rawCalls, htmlCalls, webCalls };
}

function countOccurrences(haystack: Uint8Array, needle: readonly number[]): number {
  let count = 0;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let matched = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      count += 1;
      i += needle.length - 1;
    }
  }
  return count;
}

function extractPrintableAsciiLines(bytes: Uint8Array): string[] {
  const chars: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0x1b) {
      const next = bytes[i + 1];
      // ESC @ (2 bytes) vs ESC a n / ESC E n (3 bytes)
      i += next === 0x40 ? 1 : 2;
      continue;
    }
    if (b === 0x1d) {
      const next = bytes[i + 1];
      // GS V m n (4 bytes) vs GS ! n (3 bytes)
      i += next === 0x56 ? 3 : 2;
      continue;
    }
    if (b === 0x0a || (b >= 0x20 && b <= 0x7e)) {
      chars.push(String.fromCharCode(b));
    }
  }
  return chars.join('').split('\n').filter((line) => line.length > 0);
}

describe('Impressora Térmica Epson / Spooler Windows', () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;

  let memStorage: ReturnType<typeof createMemoryLocalStorage>;

  beforeEach(() => {
    memStorage = createMemoryLocalStorage();
    (globalThis as Record<string, unknown>).localStorage = memStorage;
    (globalThis as Record<string, unknown>).window = {
      localStorage: memStorage
    };
    resetPersistentStorageCache();
    setPrinterTransportForTesting(null);
    useStore.setState({
      activeView: 'ORDERS_BOARD',
      toasts: [],
      isPasswordGateOpen: false,
      isSettingsOpen: false,
      orders: [],
      closedSessions: [],
      nextOrderSequence: 1,
      cashSessionSequence: 1,
      editingOrderId: null,
      currentComandaItems: [],
      simulatedWeightGrams: 0,
      currentPricePerKg: 60,
      activeModalOrderId: null,
      isPrinting: false,
      printerSettings: { ...DEFAULT_PRINTER_SETTINGS }
    });
  });

  afterEach(() => {
    setPrinterTransportForTesting(null);
    (globalThis as Record<string, unknown>).window = originalWindow;
    (globalThis as Record<string, unknown>).localStorage = originalLocalStorage;
    resetPersistentStorageCache();
  });

  test('C1. listPrinters ordena padrao primeiro e SettingsModal renderiza controles da impressora', async () => {
    const bridge = new ThermalPrinterBridge();
    const listRes = await bridge.listPrinters({
      isDestroyed: () => false,
      webContents: {
        getPrintersAsync: async () => [
          { name: 'Zebra ZD220', displayName: 'Zebra ZD220', options: { 'printer-is-default': 'false' } },
          { name: 'EPSON TM-T20X', displayName: 'EPSON TM-T20X', options: { 'printer-is-default': 'true' } },
          { name: 'Brother QL', displayName: 'Brother QL', options: {} }
        ]
      }
    });

    assert.strictEqual(listRes.ok, true);
    assert.strictEqual(listRes.printers.length, 3);
    assert.strictEqual(listRes.printers[0].name, 'EPSON TM-T20X');
    assert.strictEqual(listRes.printers[0].isDefault, true);
    assert.strictEqual(listRes.printers[1].name, 'Brother QL');
    assert.strictEqual(listRes.printers[2].name, 'Zebra ZD220');

    // Simula ambiente Desktop para SettingsModal renderizar todos os controles da impressora
    (globalThis as Record<string, unknown>).window = {
      localStorage: memStorage,
      cantaliceDesktop: {
        isDesktop: true,
        appVersion: '1.0.1',
        dataDir: 'C:\\CantalicePDV',
        storage: {
          getItem: (k: string) => memStorage.getItem(k),
          setItem: (k: string, v: string) => {
            memStorage.setItem(k, v);
            return true;
          },
          removeItem: (k: string) => {
            memStorage.removeItem(k);
            return true;
          }
        }
      }
    };

    useStore.setState({
      isSettingsOpen: true,
      isPasswordGateOpen: false,
      printerSettings: {
        ...DEFAULT_PRINTER_SETTINGS,
        printerName: 'EPSON TM-T20X'
      }
    });

    const html = renderToStaticMarkup(React.createElement(SettingsModal));
    assert.ok(html.includes('Impressora Térmica (Epson / Cupom)'));
    assert.ok(html.includes('id="printer-select"'));
    assert.ok(html.includes('id="printer-paper-width"'));
    assert.ok(html.includes('id="printer-weight-copies"'));
    assert.ok(html.includes('id="printer-mode"'));
    assert.ok(html.includes('Imprimir automaticamente ao pesar'));
    assert.ok(html.includes('Corte automático de papel (guilhotina)'));
    assert.ok(html.includes('Imprimir teste'));
    assert.ok(html.includes('Atualizar lista'));
  });

  test('C2. updatePrinterSettings persiste em cantalice_pdv_storage e restaura apos reidratacao', async () => {
    useStore.getState().updatePrinterSettings({
      printerName: 'EPSON TM-T20X Receipt',
      paperWidth: '58mm',
      mode: 'html',
      autoPrintWeight: false,
      weightCopies: 2,
      autoCut: false
    });

    const raw = memStorage.getItem(PDV_STORAGE_KEY);
    assert.ok(raw, 'cantalice_pdv_storage deve estar gravado');
    const parsed = JSON.parse(raw!);
    assert.deepStrictEqual(parsed.state.printerSettings, {
      printerName: 'EPSON TM-T20X Receipt',
      paperWidth: '58mm',
      mode: 'html',
      autoPrintWeight: false,
      weightCopies: 2,
      autoCut: false
    });

    // Simula recarregamento reidratando a store a partir do storage gravado (sem sobrescrever o disco)
    suspendAppStatePersistence();
    useStore.setState({ printerSettings: { ...DEFAULT_PRINTER_SETTINGS } });
    resumeAppStatePersistence();
    resetPersistentStorageCache();
    await useStore.persist.rehydrate();
    assert.deepStrictEqual(useStore.getState().printerSettings, {
      printerName: 'EPSON TM-T20X Receipt',
      paperWidth: '58mm',
      mode: 'html',
      autoPrintWeight: false,
      weightCopies: 2,
      autoCut: false
    });
  });

  test('C3. onRehydrateStorage preenche PrinterSettings padrao quando ausente no storage legado', async () => {
    const legacyPayload = JSON.stringify({
      state: {
        orders: [],
        closedSessions: [],
        nextOrderSequence: 4,
        cashSessionSequence: 2,
        currentPricePerKg: 64.9,
        products: useStore.getState().products,
        sheetWebhookUrl: '',
        sheetViewUrl: ''
      },
      version: 0
    });
    memStorage.setItem(PDV_STORAGE_KEY, legacyPayload);
    resetPersistentStorageCache();

    await useStore.persist.rehydrate();
    assert.deepStrictEqual(useStore.getState().printerSettings, {
      printerName: '',
      paperWidth: '80mm',
      mode: 'escpos',
      autoPrintWeight: true,
      weightCopies: 1,
      autoCut: true
    });
  });

  test('C4. printPrinterTest gera cupom com regua exata de 48 e 32 colunas e exibe toast', async () => {
    const settings80: PrinterSettings = {
      printerName: 'EPSON TM-T20X',
      paperWidth: '80mm',
      mode: 'escpos',
      autoPrintWeight: true,
      weightCopies: 1,
      autoCut: true
    };
    const dateTime = { date: '13/12/2026', time: '11:30' };

    const lines80 = buildTestReceiptLines(settings80, dateTime);
    assert.ok(lines80.includes('ACAITERIA CANTALICE'));
    assert.ok(lines80.includes('TESTE DE IMPRESSORA'));
    assert.ok(lines80.some((l) => l.includes('EPSON TM-T20X')));
    assert.ok(lines80.some((l) => l.includes('80mm (48 cols)')));
    assert.ok(lines80.some((l) => l.includes('ESC/POS Direto')));
    assert.ok(lines80.some((l) => l.includes('13/12/2026 11:30')));
    const ruler80 = lines80.find((l) => l.startsWith('1234567890'));
    assert.strictEqual(ruler80?.length, 48);
    assert.ok(lines80.every((l) => l.length <= 48));

    const settings58: PrinterSettings = { ...settings80, paperWidth: '58mm', mode: 'html' };
    const lines58 = buildTestReceiptLines(settings58, dateTime);
    const ruler58 = lines58.find((l) => l.startsWith('1234567890'));
    assert.strictEqual(ruler58?.length, 32);
    assert.ok(lines58.every((l) => l.length <= 32));
    assert.ok(buildTestReceiptHtml(settings58, dateTime).includes(ruler58!));
    assert.ok(buildTestReceiptEscPos(settings80, dateTime).length > 20);

    const { transport, rawCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);
    useStore.setState({ printerSettings: settings80 });

    const res = await useStore.getState().printPrinterTest();
    assert.strictEqual(res.ok, true);
    assert.strictEqual(rawCalls.length, 1);
    assert.strictEqual(rawCalls[0].printerName, 'EPSON TM-T20X');
    assert.ok(useStore.getState().toasts.some((t) => t.type === 'success' && t.message.includes('teste')));

    // Erro na impressora gera toast warning
    const failing = createFakeTransport({
      printRaw: async () => ({ ok: false, error: 'Impressora offline' })
    });
    setPrinterTransportForTesting(failing.transport);
    const failRes = await useStore.getState().printPrinterTest();
    assert.strictEqual(failRes.ok, false);
    assert.ok(useStore.getState().toasts.some((t) => t.type === 'warning' && t.message.includes('offline')));
  });

  test('C5. Sem impressora configurada no desktop botao de teste desabilita e ScaleSimulator mostra Impressora nao configurada', () => {
    (globalThis as Record<string, unknown>).window = {
      localStorage: memStorage,
      cantaliceDesktop: {
        isDesktop: true,
        appVersion: '1.0.1',
        dataDir: 'C:\\CantalicePDV',
        storage: {
          getItem: (k: string) => memStorage.getItem(k),
          setItem: (k: string, v: string) => {
            memStorage.setItem(k, v);
            return true;
          },
          removeItem: (k: string) => {
            memStorage.removeItem(k);
            return true;
          }
        }
      }
    };

    useStore.setState({
      isSettingsOpen: true,
      printerSettings: { ...DEFAULT_PRINTER_SETTINGS, printerName: '' }
    });

    const settingsHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    assert.match(settingsHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*?Imprimir teste[\s\S]*?<\/button>/);

    const scaleHtml = renderToStaticMarkup(React.createElement(ScaleSimulator));
    assert.ok(scaleHtml.includes('Impressora não configurada'));
  });

  test('C6. addSelfServiceToComanda imprime ticket de pesagem dentro dos limites 80mm e 58mm com ASCII 7-bit', async () => {
    const { transport, rawCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    useStore.setState({
      nextOrderSequence: 1,
      simulatedWeightGrams: 450,
      currentPricePerKg: 60,
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: true,
        weightCopies: 1,
        autoCut: true
      }
    });

    useStore.getState().addSelfServiceToComanda();
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(useStore.getState().currentComandaItems.length, 1);
    assert.strictEqual(rawCalls.length, 1);

    const rawBytes80 = rawCalls[0].bytes;
    const textLines80 = extractPrintableAsciiLines(rawBytes80);
    assert.ok(textLines80.some((l) => l.includes('ACAITERIA CANTALICE')));
    assert.ok(textLines80.some((l) => l.includes('COMPROVANTE DE PESAGEM')));
    assert.ok(textLines80.some((l) => l.includes('Comanda: #001')));
    assert.ok(textLines80.some((l) => l.includes('Self-service de acai')));
    assert.ok(textLines80.some((l) => l.includes('450 g (0,450 kg)')));
    assert.ok(textLines80.some((l) => l.includes('R$ 60,00/kg')));
    assert.ok(textLines80.some((l) => l.includes('VALOR: R$ 27,00')));
    assert.ok(textLines80.some((l) => l.includes('NAO E DOCUMENTO FISCAL')));
    assert.ok(textLines80.every((l) => l.length <= 48));

    // Valida também 58mm (32 colunas) e sanitização de texto acentuado
    const longAccentedItem: SelfServiceItem = {
      uid: 'ss-58',
      type: 'SELF_SERVICE',
      name: 'Self-service de Açaí Premium Especialização Completa',
      weightGrams: 450,
      pricePerKg: 60,
      subtotal: 27
    };
    const lines58 = buildWeightTicketLines(
      { orderCode: '#001', date: '13/12/2026', time: '11:40', item: longAccentedItem },
      { paperWidth: '58mm', weightCopies: 1 }
    );
    assert.ok(lines58.every((l) => l.length <= 32));
    assert.strictEqual(sanitizeEscPosText('Açaí • 450g × R$ 60,00 — São Paulo'), 'Acai - 450g x R$ 60,00 - Sao Paulo');

    const escpos58 = buildWeightTicketEscPos(
      { orderCode: '#001', date: '13/12/2026', time: '11:40', item: longAccentedItem },
      { paperWidth: '58mm', weightCopies: 1, autoCut: true }
    );
    const printable58 = extractPrintableAsciiLines(escpos58);
    assert.ok(printable58.every((l) => l.length <= 32));
    assert.ok(
      Array.from(escpos58).every((b) => b < 0x80),
      'Payload ESC/POS não deve conter bytes >= 0x80'
    );
  });

  test('C7. weightCopies=2 gera VIA CLIENTE e VIA CONTROLE com ou sem corte automatico GS V 66 0', () => {
    const item: SelfServiceItem = {
      uid: 'ss-2',
      type: 'SELF_SERVICE',
      name: 'Self-service de açaí',
      weightGrams: 350,
      pricePerKg: 60,
      subtotal: 21
    };
    const payload = { orderCode: '#002', date: '13/12/2026', time: '12:00', item };

    const bytesWithCut = buildWeightTicketEscPos(payload, {
      paperWidth: '80mm',
      weightCopies: 2,
      autoCut: true
    });
    const textWithCut = extractPrintableAsciiLines(bytesWithCut).join('\n');
    assert.ok(textWithCut.includes('VIA CLIENTE'));
    assert.ok(textWithCut.includes('VIA CONTROLE'));
    assert.strictEqual(countOccurrences(bytesWithCut, GS_CUT_PARTIAL), 2);

    const bytesNoCut = buildWeightTicketEscPos(payload, {
      paperWidth: '80mm',
      weightCopies: 2,
      autoCut: false
    });
    const textNoCut = extractPrintableAsciiLines(bytesNoCut).join('\n');
    assert.ok(textNoCut.includes('VIA CLIENTE'));
    assert.ok(textNoCut.includes('VIA CONTROLE'));
    assert.ok(textNoCut.includes('================================================'));
    assert.strictEqual(countOccurrences(bytesNoCut, GS_CUT_PARTIAL), 0);

    const html2 = buildWeightTicketHtml(payload, { paperWidth: '80mm', weightCopies: 2 });
    assert.ok(html2.includes('VIA CLIENTE'));
    assert.ok(html2.includes('VIA CONTROLE'));
  });

  test('C8. weightCopies=1 gera via unica sem rotulo extra e aplica autoCut apenas quando ativo', () => {
    const item: SelfServiceItem = {
      uid: 'ss-1',
      type: 'SELF_SERVICE',
      name: 'Self-service de açaí',
      weightGrams: 250,
      pricePerKg: 60,
      subtotal: 15
    };
    const payload = { orderCode: '#003', date: '13/12/2026', time: '12:05', item };

    const bytesCutOn = buildWeightTicketEscPos(payload, {
      paperWidth: '80mm',
      weightCopies: 1,
      autoCut: true
    });
    const textCutOn = extractPrintableAsciiLines(bytesCutOn).join('\n');
    assert.strictEqual(textCutOn.includes('VIA CLIENTE'), false);
    assert.strictEqual(textCutOn.includes('VIA CONTROLE'), false);
    assert.strictEqual(countOccurrences(bytesCutOn, GS_CUT_PARTIAL), 1);

    const bytesCutOff = buildWeightTicketEscPos(payload, {
      paperWidth: '80mm',
      weightCopies: 1,
      autoCut: false
    });
    assert.strictEqual(countOccurrences(bytesCutOff, GS_CUT_PARTIAL), 0);
  });

  test('C9. autoPrintWeight=false adiciona pesagem sem enviar nenhum job a impressora', async () => {
    const { transport, rawCalls, htmlCalls, webCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    useStore.setState({
      simulatedWeightGrams: 300,
      currentPricePerKg: 60,
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: false,
        weightCopies: 1,
        autoCut: true
      }
    });

    useStore.getState().addSelfServiceToComanda();
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(useStore.getState().currentComandaItems.length, 1);
    assert.strictEqual(rawCalls.length, 0);
    assert.strictEqual(htmlCalls.length, 0);
    assert.strictEqual(webCalls.length, 0);
  });

  test('C10. Falha de impressao na pesagem preserva item na comanda e exibe toast warning sem bloquear', async () => {
    const { transport, webCalls } = createFakeTransport({
      printRaw: async () => ({ ok: false, error: 'A impressora "EPSON TM-T20X" está sem papel.' })
    });
    setPrinterTransportForTesting(transport);

    useStore.setState({
      simulatedWeightGrams: 500,
      currentPricePerKg: 60,
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: true,
        weightCopies: 1,
        autoCut: true
      }
    });

    useStore.getState().addSelfServiceToComanda();
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(useStore.getState().currentComandaItems.length, 1);
    assert.strictEqual(useStore.getState().currentComandaItems[0].subtotal, 30);
    assert.strictEqual(webCalls.length, 0);
    assert.ok(
      useStore.getState().toasts.some((t) => t.type === 'warning' && t.message.includes('sem papel'))
    );

    // Também garante que fora do Desktop com printerName vazio não tenta abrir window.print()
    const nonDesktop = createFakeTransport({ isDesktop: false });
    const autoNonDesktopRes = await printWeightTicket(
      {
        orderCode: '#001',
        date: '13/12/2026',
        time: '12:10',
        item: useStore.getState().currentComandaItems[0] as SelfServiceItem
      },
      { ...DEFAULT_PRINTER_SETTINGS, printerName: '' },
      { allowWebFallback: false },
      nonDesktop.transport
    );
    assert.strictEqual(autoNonDesktopRes.ok, false);
    assert.strictEqual(nonDesktop.webCalls.length, 0);
  });

  test('C11. printWeightItem reimprime ticket individual e ReceiptCart/OrderDetailsModal expoem acao de reimpressao', async () => {
    const { transport, rawCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    const ssItem: SelfServiceItem = {
      uid: 'ss-reprint',
      type: 'SELF_SERVICE',
      name: 'Self-service de açaí',
      weightGrams: 400,
      pricePerKg: 60,
      subtotal: 24
    };
    const savedOrder: Order = {
      id: 7,
      code: '#007',
      date: '13/12/2026',
      time: '12:15',
      status: 'PENDING',
      items: [ssItem],
      total: 24
    };

    useStore.setState({
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: true,
        weightCopies: 1,
        autoCut: true
      },
      currentComandaItems: [ssItem],
      orders: [savedOrder],
      activeModalOrderId: 7
    });

    const res = await useStore.getState().printWeightItem(ssItem, '#007');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(rawCalls.length, 1);
    const text = extractPrintableAsciiLines(rawCalls[0].bytes).join('\n');
    assert.ok(text.includes('Comanda: #007'));
    assert.ok(text.includes('400 g (0,400 kg)'));

    const cartHtml = renderToStaticMarkup(React.createElement(ReceiptCart));
    assert.ok(cartHtml.includes('Reimprimir ticket de peso'));

    const modalHtml = renderToStaticMarkup(React.createElement(OrderDetailsModal));
    assert.ok(modalHtml.includes('Reimprimir ticket de peso'));
  });

  test('C12. finalizeNewOrder saveEditingOrder e markOrderAsPaid nao disparam impressao automatica', async () => {
    const { transport, rawCalls, htmlCalls, webCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    useStore.setState({
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: true,
        weightCopies: 1,
        autoCut: true
      },
      currentComandaItems: [
        {
          uid: 'fx-1',
          type: 'FIXED',
          productId: 'copo-300',
          name: 'Copo 300ml',
          quantity: 1,
          unitPrice: 15,
          subtotal: 15
        }
      ]
    });

    const created = useStore.getState().finalizeNewOrder();
    assert.ok(created);
    useStore.getState().startEditingOrder(created!.id);
    useStore.getState().addFixedProductToComanda('copo-300');
    useStore.getState().saveEditingOrder();
    useStore.getState().markOrderAsPaid(created!.id, 'Pix');
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(rawCalls.length, 0);
    assert.strictEqual(htmlCalls.length, 0);
    assert.strictEqual(webCalls.length, 0);
  });

  test('C13. printOrderReceipt e store imprimem comanda completa pendente e paga com itens peso e fixo dentro de 48 e 32 cols', async () => {
    const { transport, rawCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    const paidOrder: Order = {
      id: 1,
      code: '#001',
      date: '13/12/2026',
      time: '12:20',
      status: 'PAID',
      paymentMethod: 'Pix',
      items: [
        {
          uid: 'i-1',
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: 450,
          pricePerKg: 60,
          subtotal: 27
        },
        {
          uid: 'i-2',
          type: 'FIXED',
          productId: 'copo-300',
          name: 'Copo 300ml',
          quantity: 2,
          unitPrice: 15,
          subtotal: 30
        }
      ],
      total: 57
    };
    const pendingOrder: Order = {
      ...paidOrder,
      id: 2,
      code: '#002',
      status: 'PENDING',
      paymentMethod: undefined
    };

    const lines80 = buildOrderReceiptLines(paidOrder, { paperWidth: '80mm' });
    assert.ok(lines80.includes('ACAITERIA CANTALICE'));
    assert.ok(lines80.includes('COMANDA DO PEDIDO'));
    assert.ok(lines80.some((l) => l.includes('Pedido: #001')));
    assert.ok(lines80.some((l) => l.includes('Status: PAGO (Pix)')));
    assert.ok(lines80.some((l) => l.includes('450g x R$ 60,00/kg')));
    assert.ok(lines80.some((l) => l.includes('2x Copo 300ml')));
    assert.ok(lines80.some((l) => l.includes('TOTAL:') && l.includes('R$ 57,00')));
    assert.ok(lines80.includes('NAO E DOCUMENTO FISCAL'));
    assert.ok(lines80.every((l) => l.length <= 48));

    const lines58 = buildOrderReceiptLines(pendingOrder, { paperWidth: '58mm' });
    assert.ok(lines58.some((l) => l.includes('Status: PENDENTE')));
    assert.ok(lines58.every((l) => l.length <= 32));

    const escpos58 = buildOrderReceiptEscPos(paidOrder, { paperWidth: '58mm', autoCut: true });
    assert.ok(extractPrintableAsciiLines(escpos58).every((l) => l.length <= 32));
    assert.ok(buildOrderReceiptHtml(paidOrder, { paperWidth: '80mm' }).includes('Status: PAGO (Pix)'));

    useStore.setState({
      printerSettings: {
        printerName: 'EPSON TM-T20X',
        paperWidth: '80mm',
        mode: 'escpos',
        autoPrintWeight: true,
        weightCopies: 1,
        autoCut: true
      },
      orders: [paidOrder, pendingOrder],
      currentComandaItems: paidOrder.items,
      activeModalOrderId: 1
    });

    const savedRes = await useStore.getState().printSavedOrder(1);
    assert.strictEqual(savedRes.ok, true);
    const currentRes = await useStore.getState().printCurrentComanda();
    assert.strictEqual(currentRes.ok, true);
    assert.strictEqual(rawCalls.length, 2);

    const cardPendingHtml = renderToStaticMarkup(React.createElement(OrderCard, { order: pendingOrder }));
    const cardPaidHtml = renderToStaticMarkup(React.createElement(OrderCard, { order: paidOrder }));
    const cartHtml = renderToStaticMarkup(React.createElement(ReceiptCart));
    const modalHtml = renderToStaticMarkup(React.createElement(OrderDetailsModal));
    assert.ok(cardPendingHtml.includes('Imprimir comanda'));
    assert.ok(cardPaidHtml.includes('Imprimir comanda'));
    assert.ok(cartHtml.includes('Imprimir comanda'));
    assert.ok(modalHtml.includes('Imprimir comanda'));
  });

  test('C14. Comanda vazia desabilita botao Imprimir comanda em ReceiptCart e bloqueia impressao', async () => {
    const { transport, rawCalls } = createFakeTransport();
    setPrinterTransportForTesting(transport);

    useStore.setState({
      currentComandaItems: [],
      printerSettings: { ...DEFAULT_PRINTER_SETTINGS, printerName: 'EPSON TM-T20X' }
    });

    const cartHtml = renderToStaticMarkup(React.createElement(ReceiptCart));
    assert.match(cartHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*?Imprimir comanda[\s\S]*?<\/button>/);

    const res = await useStore.getState().printCurrentComanda();
    assert.strictEqual(res.ok, false);
    assert.strictEqual(rawCalls.length, 0);
  });

  test('C15. Falha ao imprimir comanda exibe toast warning e preserva pedido intacto', async () => {
    const { transport } = createFakeTransport({
      printRaw: async () => ({ ok: false, error: 'Impressora desligada ou sem conexão.' })
    });
    setPrinterTransportForTesting(transport);

    const order: Order = {
      id: 9,
      code: '#009',
      date: '13/12/2026',
      time: '12:30',
      status: 'PENDING',
      items: [
        {
          uid: 'fx-9',
          type: 'FIXED',
          productId: 'copo-300',
          name: 'Copo 300ml',
          quantity: 1,
          unitPrice: 15,
          subtotal: 15
        }
      ],
      total: 15
    };

    useStore.setState({
      orders: [order],
      printerSettings: { ...DEFAULT_PRINTER_SETTINGS, printerName: 'EPSON TM-T20X' }
    });

    const res = await useStore.getState().printSavedOrder(9);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(useStore.getState().orders[0].status, 'PENDING');
    assert.strictEqual(useStore.getState().orders[0].total, 15);
    assert.ok(
      useStore.getState().toasts.some((t) => t.type === 'warning' && t.message.includes('desligada'))
    );
  });

  test('C16. ThermalPrinterBridge listPrinters retorna ok true com lista ordenada ou ok false em erro', async () => {
    const bridge = new ThermalPrinterBridge();

    const errNoWindow = await bridge.listPrinters(null);
    assert.strictEqual(errNoWindow.ok, false);
    assert.strictEqual(errNoWindow.printers.length, 0);

    const errDriver = await bridge.listPrinters({
      isDestroyed: () => false,
      webContents: {
        getPrintersAsync: async () => {
          throw new Error('Spooler indisponivel');
        }
      }
    });
    assert.strictEqual(errDriver.ok, false);
    assert.ok(errDriver.error?.includes('Spooler indisponivel'));

    const okList = await bridge.listPrinters({
      isDestroyed: () => false,
      webContents: {
        getPrintersAsync: async () => [
          { name: 'Beta', displayName: 'Beta' },
          { name: 'Alpha', displayName: 'Alpha', isDefault: true }
        ]
      }
    });
    assert.strictEqual(okList.ok, true);
    assert.strictEqual(okList.printers[0].name, 'Alpha');
  });

  test('C17. ThermalPrinterBridge printRaw valida entradas traduz erros do spooler e suporta transporte RAW', async () => {
    let capturedJob: { printerName: string; buffer: Buffer; jobName: string } | null = null;
    const bridgeWin = new ThermalPrinterBridge({
      platform: 'win32',
      rawExecutor: async (params) => {
        capturedJob = params;
        return { ok: true };
      }
    });

    // Validação 400: campos inválidos
    const emptyPrinter = await bridgeWin.printRaw('', 'SGVsbG8=');
    assert.strictEqual(emptyPrinter.ok, false);
    assert.ok(emptyPrinter.error?.includes('Nenhuma impressora'));

    const invalidBase64 = await bridgeWin.printRaw('EPSON TM-T20X', '$$invalid$$');
    assert.strictEqual(invalidBase64.ok, false);

    // Sucesso 200 no Windows
    const okRes = await bridgeWin.printRaw('EPSON TM-T20X', Buffer.from([0x1b, 0x40]).toString('base64'), 'Pesagem #001');
    assert.strictEqual(okRes.ok, true);
    assert.strictEqual(capturedJob?.printerName, 'EPSON TM-T20X');
    assert.strictEqual(capturedJob?.jobName, 'Pesagem #001');
    assert.deepStrictEqual(Array.from(capturedJob!.buffer), [0x1b, 0x40]);

    // Erro 500 fora do Windows
    const bridgeLinux = new ThermalPrinterBridge({ platform: 'linux' });
    const nonWin = await bridgeLinux.printRaw('EPSON', Buffer.from([0x1b]).toString('base64'));
    assert.strictEqual(nonWin.ok, false);
    assert.ok(nonWin.error?.includes('Windows'));

    // Tradução de erros comuns do Win32 Spooler
    assert.ok(translatePrinterError('OpenPrinter failed (1801)', 'EPSON').includes('não encontrada'));
    assert.ok(translatePrinterError('Paper out error', 'EPSON').includes('sem papel'));
    assert.ok(translatePrinterError('Printer offline', 'EPSON').includes('offline'));
  });

  test('C18. ThermalPrinterBridge printHtml valida entradas e propaga sucesso ou falha do driver', async () => {
    const seen: Array<{ printerName: string; paperWidth: string }> = [];
    const bridge = new ThermalPrinterBridge({
      htmlExecutor: async ({ printerName, paperWidth }) => {
        seen.push({ printerName, paperWidth });
        if (printerName === 'OFFLINE') {
          return { ok: false, error: 'Falha driver' };
        }
        return { ok: true };
      }
    });

    const emptyName = await bridge.printHtml('', '<html></html>', '80mm');
    assert.strictEqual(emptyName.ok, false);

    const emptyHtml = await bridge.printHtml('EPSON', '   ', '58mm');
    assert.strictEqual(emptyHtml.ok, false);

    const okRes = await bridge.printHtml('EPSON TM-T20X', '<html><body>Cupom</body></html>', '58mm', 'Comanda #001');
    assert.strictEqual(okRes.ok, true);
    assert.deepStrictEqual(seen[0], { printerName: 'EPSON TM-T20X', paperWidth: '58mm' });

    const failRes = await bridge.printHtml('OFFLINE', '<html><body>Cupom</body></html>', '80mm');
    assert.strictEqual(failRes.ok, false);
    assert.strictEqual(failRes.error, 'Falha driver');
  });

  test('C19. Backup JSON preserva printerSettings e restaura backups antigos com defaults', async () => {
    const storeMap = new Map<string, string>();
    const adapter: StorageAdapter = {
      getItem: (k) => storeMap.get(k) ?? null,
      setItem: (k, v) => {
        storeMap.set(k, v);
      }
    };

    const customSettings: PrinterSettings = {
      printerName: 'EPSON TM-T88V',
      paperWidth: '58mm',
      mode: 'html',
      autoPrintWeight: false,
      weightCopies: 2,
      autoCut: false
    };

    storeMap.set(
      PDV_STORAGE_KEY,
      JSON.stringify({
        state: {
          orders: [],
          closedSessions: [],
          nextOrderSequence: 1,
          cashSessionSequence: 1,
          currentPricePerKg: 60,
          products: useStore.getState().products,
          printerSettings: customSettings
        },
        version: 0
      })
    );

    const exportedJson = buildBackupJson(undefined, adapter);
    assert.ok(exportedJson.includes('EPSON TM-T88V'));

    storeMap.clear();
    restoreBackupFromJson(exportedJson, adapter);
    const restoredRaw = storeMap.get(PDV_STORAGE_KEY);
    assert.ok(restoredRaw);
    assert.deepStrictEqual(JSON.parse(restoredRaw!).state.printerSettings, customSettings);

    // Backup antigo sem printerSettings restaura e normaliza na reidratação
    const legacyBackup = JSON.stringify({
      app: 'cantalice-pdv',
      schemaVersion: 1,
      data: {
        pdvStorage: {
          state: {
            orders: [],
            products: useStore.getState().products,
            currentPricePerKg: 62,
            nextOrderSequence: 2
          },
          version: 0
        }
      }
    });
    restoreBackupFromJson(legacyBackup, adapter);
    const parsedLegacy = JSON.parse(storeMap.get(PDV_STORAGE_KEY)!);
    assert.deepStrictEqual(normalizePrinterSettings(parsedLegacy.state.printerSettings), DEFAULT_PRINTER_SETTINGS);

    // Garante cobertura direta de printOrderReceipt/printTestReceipt no modo HTML
    const { transport, htmlCalls } = createFakeTransport();
    const orderRes = await printOrderReceipt(
      {
        code: '#010',
        date: '13/12/2026',
        time: '12:45',
        status: 'PENDING',
        items: [
          {
            uid: 'u1',
            type: 'FIXED',
            productId: 'copo-300',
            name: 'Copo 300ml',
            quantity: 1,
            unitPrice: 15,
            subtotal: 15
          }
        ],
        total: 15
      },
      customSettings,
      {},
      transport
    );
    assert.strictEqual(orderRes.ok, true);
    assert.strictEqual(orderRes.mode, 'html');
    assert.strictEqual(htmlCalls[0].paperWidth, '58mm');

    const testHtmlRes = await printTestReceipt(customSettings, { dateTime: { date: '13/12/2026', time: '12:45' } }, transport);
    assert.strictEqual(testHtmlRes.ok, true);
    assert.strictEqual(testHtmlRes.mode, 'html');
  });
});
