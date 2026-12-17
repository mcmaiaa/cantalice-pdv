import {
  InstalledPrinterInfo,
  OrderReceiptPayload,
  PrinterPaperWidth,
  PrinterSettings,
  PrintResult,
  WeightTicketPayload
} from '../types';
import { getCurrentBRDateTime } from '../utils/formatters';
import {
  buildOrderReceiptEscPos,
  buildOrderReceiptHtml,
  buildTestReceiptEscPos,
  buildTestReceiptHtml,
  buildWeightTicketEscPos,
  buildWeightTicketHtml,
  bytesToBase64,
  normalizePrinterSettings
} from '../utils/thermalReceiptFormatter';

export interface PrinterTransport {
  isDesktop: boolean;
  listPrinters: () => Promise<{ ok: boolean; printers: InstalledPrinterInfo[]; error?: string }>;
  printRaw: (payload: {
    printerName: string;
    base64Data: string;
    jobName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  printHtml: (payload: {
    printerName: string;
    html: string;
    paperWidth: PrinterPaperWidth;
    jobName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  printWebHtml?: (html: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface PrintDispatchOptions {
  allowWebFallback?: boolean;
  dateTime?: { date: string; time: string };
}

let testPrinterTransportOverride: PrinterTransport | null = null;

/** Permite injetar um transporte falso em testes unitários da store/serviço. */
export function setPrinterTransportForTesting(transport: PrinterTransport | null): void {
  testPrinterTransportOverride = transport;
}

function printHtmlViaBrowserIframe(html: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return Promise.resolve({
      ok: false,
      error: 'Impressão via navegador indisponível neste ambiente.'
    });
  }

  return new Promise((resolve) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const cleanup = () => {
        setTimeout(() => {
          try {
            iframe.remove();
          } catch {
            // ignora
          }
        }, 500);
      };

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        cleanup();
        resolve({ ok: false, error: 'Não foi possível preparar a impressão no navegador.' });
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          cleanup();
          resolve({ ok: true });
        } catch (err) {
          cleanup();
          resolve({
            ok: false,
            error: err instanceof Error ? err.message : 'Falha ao abrir diálogo de impressão.'
          });
        }
      }, 60);
    } catch (err) {
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao imprimir no navegador.'
      });
    }
  });
}

export function getDefaultPrinterTransport(): PrinterTransport {
  if (testPrinterTransportOverride) {
    return testPrinterTransportOverride;
  }

  const desktopPrinter =
    typeof window !== 'undefined' ? window.cantaliceDesktop?.printer : undefined;

  if (desktopPrinter) {
    return {
      isDesktop: true,
      listPrinters: () => desktopPrinter.listPrinters(),
      printRaw: (payload) => desktopPrinter.printRaw(payload),
      printHtml: (payload) => desktopPrinter.printHtml(payload),
      printWebHtml: printHtmlViaBrowserIframe
    };
  }

  return {
    isDesktop: false,
    listPrinters: async () => ({
      ok: false,
      printers: [],
      error: 'Listagem de impressoras disponível apenas no aplicativo Desktop.'
    }),
    printRaw: async () => ({
      ok: false,
      error: 'Impressão ESC/POS direta disponível apenas no aplicativo Desktop.'
    }),
    printHtml: async () => ({
      ok: false,
      error: 'Impressão silenciosa disponível apenas no aplicativo Desktop.'
    }),
    printWebHtml: printHtmlViaBrowserIframe
  };
}

export async function listInstalledPrinters(
  transport: PrinterTransport = getDefaultPrinterTransport()
): Promise<{ ok: boolean; printers: InstalledPrinterInfo[]; error?: string }> {
  try {
    return await transport.listPrinters();
  } catch (err) {
    return {
      ok: false,
      printers: [],
      error: err instanceof Error ? err.message : 'Falha ao consultar impressoras instaladas.'
    };
  }
}

async function dispatchPrintJob(
  params: {
    settings: PrinterSettings;
    jobName: string;
    buildEscPos: () => Uint8Array;
    buildHtml: () => string;
  },
  options: PrintDispatchOptions = {},
  transport: PrinterTransport = getDefaultPrinterTransport()
): Promise<PrintResult> {
  const settings = normalizePrinterSettings(params.settings);
  const allowWebFallback = options.allowWebFallback ?? false;

  if (!transport.isDesktop) {
    if (!allowWebFallback || !transport.printWebHtml) {
      return {
        ok: false,
        error: 'Nenhuma impressora configurada para impressão automática fora do Desktop.'
      };
    }
    const webRes = await transport.printWebHtml(params.buildHtml());
    return { ...webRes, mode: 'web' };
  }

  if (!settings.printerName) {
    return {
      ok: false,
      error: 'Nenhuma impressora configurada. Selecione uma impressora nas Configurações.'
    };
  }

  if (settings.mode === 'html') {
    const res = await transport.printHtml({
      printerName: settings.printerName,
      html: params.buildHtml(),
      paperWidth: settings.paperWidth,
      jobName: params.jobName
    });
    return { ...res, mode: 'html' };
  }

  const rawBytes = params.buildEscPos();
  const res = await transport.printRaw({
    printerName: settings.printerName,
    base64Data: bytesToBase64(rawBytes),
    jobName: params.jobName
  });
  return { ...res, mode: 'escpos' };
}

export async function printWeightTicket(
  payload: WeightTicketPayload,
  rawSettings: PrinterSettings,
  options: PrintDispatchOptions = {},
  transport: PrinterTransport = getDefaultPrinterTransport()
): Promise<PrintResult> {
  const settings = normalizePrinterSettings(rawSettings);
  return dispatchPrintJob(
    {
      settings,
      jobName: `Pesagem ${payload.orderCode}`,
      buildEscPos: () => buildWeightTicketEscPos(payload, settings),
      buildHtml: () => buildWeightTicketHtml(payload, settings)
    },
    options,
    transport
  );
}

export async function printOrderReceipt(
  payload: OrderReceiptPayload,
  rawSettings: PrinterSettings,
  options: PrintDispatchOptions = {},
  transport: PrinterTransport = getDefaultPrinterTransport()
): Promise<PrintResult> {
  const settings = normalizePrinterSettings(rawSettings);
  return dispatchPrintJob(
    {
      settings,
      jobName: `Comanda ${payload.code}`,
      buildEscPos: () => buildOrderReceiptEscPos(payload, settings),
      buildHtml: () => buildOrderReceiptHtml(payload, settings)
    },
    options,
    transport
  );
}

export async function printTestReceipt(
  rawSettings: PrinterSettings,
  options: PrintDispatchOptions = {},
  transport: PrinterTransport = getDefaultPrinterTransport()
): Promise<PrintResult> {
  const settings = normalizePrinterSettings(rawSettings);
  const dateTime = options.dateTime ?? getCurrentBRDateTime();
  return dispatchPrintJob(
    {
      settings,
      jobName: 'Teste Impressora Cantalice PDV',
      buildEscPos: () => buildTestReceiptEscPos(settings, dateTime),
      buildHtml: () => buildTestReceiptHtml(settings, dateTime)
    },
    options,
    transport
  );
}
