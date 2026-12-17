import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow as ElectronBrowserWindow } from 'electron';

export interface BridgeInstalledPrinterInfo {
  name: string;
  displayName: string;
  isDefault: boolean;
  status?: number;
  description?: string;
}

export interface PrinterListResult {
  ok: boolean;
  printers: BridgeInstalledPrinterInfo[];
  error?: string;
}

export interface PrintExecutionResult {
  ok: boolean;
  error?: string;
}

export interface PrinterCapableWebContents {
  getPrintersAsync: () => Promise<
    Array<{
      name: string;
      displayName?: string;
      description?: string;
      status?: number;
      isDefault?: boolean;
      options?: object;
    }>
  >;
}

export interface PrinterListWindow {
  isDestroyed?: () => boolean;
  webContents: PrinterCapableWebContents;
}

export type RawPrintExecutor = (params: {
  printerName: string;
  buffer: Buffer;
  jobName: string;
}) => Promise<PrintExecutionResult>;

export type HtmlPrintExecutor = (params: {
  printerName: string;
  html: string;
  paperWidth: '80mm' | '58mm';
  jobName: string;
}) => Promise<PrintExecutionResult>;

interface ThermalPrinterBridgeOptions {
  log?: (level: 'INFO' | 'WARN' | 'ERROR', message: string, detail?: unknown) => void;
  platform?: NodeJS.Platform;
  rawExecutor?: RawPrintExecutor;
  htmlExecutor?: HtmlPrintExecutor;
  createHiddenWindow?: () => ElectronBrowserWindow;
}

const PRINT_TIMEOUT_MS = 15000;

function encodePsCommand(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export function translatePrinterError(rawMessage: string, printerName: string): string {
  const clean = (rawMessage || '').trim();
  const lower = clean.toLowerCase();
  const target = printerName ? `"${printerName}"` : 'selecionada';

  if (
    lower.includes('invalid printer name') ||
    lower.includes('nome da impressora é inválido') ||
    lower.includes('nome da impressora e invalido') ||
    lower.includes('win32error: 1801') ||
    lower.includes('openprinter failed (1801)')
  ) {
    return `Impressora ${target} não encontrada no Windows. Verifique se ela está instalada e selecionada corretamente.`;
  }

  if (
    lower.includes('access is denied') ||
    lower.includes('acesso negado') ||
    lower.includes('win32error: 5')
  ) {
    return `Sem permissão para enviar impressão para ${target} no Windows.`;
  }

  if (
    lower.includes('paper out') ||
    lower.includes('out of paper') ||
    lower.includes('sem papel') ||
    lower.includes('win32error: 28')
  ) {
    return `A impressora ${target} está sem papel ou com a tampa aberta.`;
  }

  if (
    lower.includes('offline') ||
    lower.includes('not ready') ||
    lower.includes('desligada') ||
    lower.includes('spooler')
  ) {
    return `A impressora ${target} está offline ou o Spooler do Windows não respondeu.`;
  }

  if (lower.includes('timeout') || lower.includes('tempo limite')) {
    return `Tempo limite esgotado ao enviar impressão para ${target}.`;
  }

  return clean
    ? `Falha ao imprimir em ${target}: ${clean}`
    : `Falha ao imprimir em ${target}.`;
}

function defaultWindowsRawExecutor(
  log?: ThermalPrinterBridgeOptions['log']
): RawPrintExecutor {
  return async ({ printerName, buffer, jobName }) => {
    const tempFilePath = path.join(
      os.tmpdir(),
      `cantalice-print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.bin`
    );

    fs.writeFileSync(tempFilePath, buffer);

    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$printerName = $env:CANTALICE_PRINTER_NAME
$filePath = $env:CANTALICE_PRINT_FILE
$jobName = $env:CANTALICE_PRINT_JOB

if ([string]::IsNullOrWhiteSpace($printerName)) {
  throw 'Nome da impressora vazio.'
}
if (-not (Test-Path -LiteralPath $filePath)) {
  throw 'Arquivo temporário de impressão não encontrado.'
}

$csSource = @'
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class CantaliceWinSpool {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)]
    public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)]
    public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)]
    public string pDataType;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);

  [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern int StartDocPrinter(IntPtr hPrinter, int level, [In] DOCINFOW di);

  [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int dwCount, out int dwWritten);

  public static void SendFile(string printerName, string filePath, string docName) {
    byte[] bytes = File.ReadAllBytes(filePath);
    IntPtr hPrinter = IntPtr.Zero;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      int err = Marshal.GetLastWin32Error();
      throw new Exception("OpenPrinter failed (" + err + ")");
    }
    try {
      DOCINFOW di = new DOCINFOW();
      di.pDocName = string.IsNullOrEmpty(docName) ? "Cantalice PDV" : docName;
      di.pDataType = "RAW";
      int docId = StartDocPrinter(hPrinter, 1, di);
      if (docId == 0) {
        int err = Marshal.GetLastWin32Error();
        throw new Exception("StartDocPrinter failed (" + err + ")");
      }
      try {
        if (!StartPagePrinter(hPrinter)) {
          int err = Marshal.GetLastWin32Error();
          throw new Exception("StartPagePrinter failed (" + err + ")");
        }
        try {
          int written = 0;
          if (!WritePrinter(hPrinter, bytes, bytes.Length, out written) || written != bytes.Length) {
            int err = Marshal.GetLastWin32Error();
            throw new Exception("WritePrinter failed (" + err + ")");
          }
        } finally {
          EndPagePrinter(hPrinter);
        }
      } finally {
        EndDocPrinter(hPrinter);
      }
    } finally {
      ClosePrinter(hPrinter);
    }
  }
}
'@

Add-Type -TypeDefinition $csSource -Language CSharp
[CantaliceWinSpool]::SendFile($printerName, $filePath, $jobName)
Write-Output 'OK'
`;

    try {
      return await new Promise<PrintExecutionResult>((resolve) => {
        const child = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-EncodedCommand',
            encodePsCommand(psScript)
          ],
          {
            windowsHide: true,
            env: {
              ...process.env,
              CANTALICE_PRINTER_NAME: printerName,
              CANTALICE_PRINT_FILE: tempFilePath,
              CANTALICE_PRINT_JOB: jobName
            },
            stdio: ['ignore', 'pipe', 'pipe']
          }
        );

        let stdout = '';
        let stderr = '';
        let settled = false;

        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try {
            child.kill();
          } catch {
            // ignora
          }
          resolve({
            ok: false,
            error: translatePrinterError('timeout', printerName)
          });
        }, PRINT_TIMEOUT_MS);

        child.stdout.on('data', (chunk) => {
          stdout += chunk.toString();
        });
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('error', (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            ok: false,
            error: translatePrinterError(err.message, printerName)
          });
        });
        child.on('close', (code) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (code === 0 && stdout.includes('OK')) {
            log?.('INFO', `Impressão RAW enviada para "${printerName}" (${jobName})`);
            resolve({ ok: true });
          } else {
            const rawErr = stderr.trim() || stdout.trim() || `Exit code ${code}`;
            log?.('WARN', `Erro na impressão RAW (${printerName})`, rawErr);
            resolve({
              ok: false,
              error: translatePrinterError(rawErr, printerName)
            });
          }
        });
      });
    } finally {
      try {
        if (fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
        }
      } catch {
        // ignora erro de remoção temporária
      }
    }
  };
}

function defaultElectronHtmlExecutor(
  createHiddenWindow?: () => ElectronBrowserWindow,
  log?: ThermalPrinterBridgeOptions['log']
): HtmlPrintExecutor {
  return async ({ printerName, html, paperWidth, jobName }) => {
    if (!createHiddenWindow) {
      return {
        ok: false,
        error: 'Impressão HTML silenciosa indisponível fora do processo Electron.'
      };
    }

    const printWin = createHiddenWindow();
    const widthMicrons = paperWidth === '58mm' ? 58000 : 80000;

    return await new Promise<PrintExecutionResult>((resolve) => {
      let settled = false;
      const cleanup = () => {
        try {
          if (!printWin.isDestroyed()) {
            printWin.destroy();
          }
        } catch {
          // ignora
        }
      };

      const finish = (result: PrintExecutionResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish({
          ok: false,
          error: translatePrinterError('timeout', printerName)
        });
      }, PRINT_TIMEOUT_MS);

      printWin.webContents.once('did-fail-load', (_event, _code, desc) => {
        finish({
          ok: false,
          error: translatePrinterError(desc || 'Falha ao carregar layout de impressão', printerName)
        });
      });

      printWin.webContents.once('did-finish-load', () => {
        try {
          printWin.webContents.print(
            {
              silent: true,
              printBackground: true,
              deviceName: printerName,
              margins: { marginType: 'none' },
              pageSize: {
                width: widthMicrons,
                height: 297000
              }
            },
            (success, failureReason) => {
              if (success) {
                log?.('INFO', `Impressão HTML enviada para "${printerName}" (${jobName})`);
                finish({ ok: true });
              } else {
                const msg = translatePrinterError(failureReason || 'Impressão cancelada', printerName);
                log?.('WARN', `Erro na impressão HTML (${printerName})`, failureReason);
                finish({ ok: false, error: msg });
              }
            }
          );
        } catch (err) {
          finish({
            ok: false,
            error: translatePrinterError(
              err instanceof Error ? err.message : String(err),
              printerName
            )
          });
        }
      });

      const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      printWin.loadURL(dataUrl).catch((err) => {
        finish({
          ok: false,
          error: translatePrinterError(
            err instanceof Error ? err.message : String(err),
            printerName
          )
        });
      });
    });
  };
}

export class ThermalPrinterBridge {
  private readonly log?: ThermalPrinterBridgeOptions['log'];
  private readonly platform: NodeJS.Platform;
  private readonly rawExecutor: RawPrintExecutor;
  private readonly htmlExecutor: HtmlPrintExecutor;

  constructor(options: ThermalPrinterBridgeOptions = {}) {
    this.log = options.log;
    this.platform = options.platform ?? process.platform;
    this.rawExecutor = options.rawExecutor ?? defaultWindowsRawExecutor(options.log);
    this.htmlExecutor =
      options.htmlExecutor ?? defaultElectronHtmlExecutor(options.createHiddenWindow, options.log);
  }

  public async listPrinters(win: PrinterListWindow | null): Promise<PrinterListResult> {
    if (!win || win.isDestroyed?.()) {
      return {
        ok: false,
        printers: [],
        error: 'Janela principal indisponível para consultar impressoras.'
      };
    }

    try {
      const rawPrinters = await win.webContents.getPrintersAsync();
      const mapped: BridgeInstalledPrinterInfo[] = rawPrinters
        .filter((p) => p && typeof p.name === 'string' && p.name.trim().length > 0)
        .map((p) => {
          const opts = (p.options || {}) as Record<string, unknown>;
          const isDefault = Boolean(
            p.isDefault ||
              opts['printer-is-default'] === 'true' ||
              opts['printer-is-default'] === true ||
              opts.isDefault === 'true' ||
              opts.isDefault === true
          );
          const status =
            typeof p.status === 'number'
              ? p.status
              : opts['printer-state'] !== undefined && Number.isFinite(Number(opts['printer-state']))
              ? Number(opts['printer-state'])
              : undefined;

          return {
            name: p.name.trim(),
            displayName: (p.displayName || p.name).trim(),
            isDefault,
            status,
            description: p.description || undefined
          };
        })
        .sort((a, b) => {
          if (a.isDefault !== b.isDefault) {
            return a.isDefault ? -1 : 1;
          }
          return a.displayName.localeCompare(b.displayName, 'pt-BR');
        });

      return { ok: true, printers: mapped };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Falha ao consultar impressoras instaladas.';
      this.log?.('ERROR', 'Erro ao listar impressoras do sistema', err);
      return {
        ok: false,
        printers: [],
        error: message
      };
    }
  }

  public async printRaw(
    printerName: string,
    base64Data: string,
    jobName = 'Cantalice PDV'
  ): Promise<PrintExecutionResult> {
    const cleanName = typeof printerName === 'string' ? printerName.trim() : '';
    if (!cleanName) {
      return { ok: false, error: 'Nenhuma impressora selecionada para impressão.' };
    }

    const cleanBase64 = typeof base64Data === 'string' ? base64Data.trim() : '';
    if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      return { ok: false, error: 'Dados de impressão ESC/POS inválidos.' };
    }

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return { ok: false, error: 'Buffer de impressão ESC/POS vazio.' };
    }

    if (this.platform !== 'win32') {
      return {
        ok: false,
        error: 'Impressão ESC/POS nativa disponível apenas no Windows.'
      };
    }

    try {
      return await this.rawExecutor({
        printerName: cleanName,
        buffer,
        jobName: (jobName || 'Cantalice PDV').trim()
      });
    } catch (err) {
      return {
        ok: false,
        error: translatePrinterError(
          err instanceof Error ? err.message : String(err),
          cleanName
        )
      };
    }
  }

  public async printHtml(
    printerName: string,
    html: string,
    paperWidth: '80mm' | '58mm' = '80mm',
    jobName = 'Cantalice PDV'
  ): Promise<PrintExecutionResult> {
    const cleanName = typeof printerName === 'string' ? printerName.trim() : '';
    if (!cleanName) {
      return { ok: false, error: 'Nenhuma impressora selecionada para impressão.' };
    }

    const cleanHtml = typeof html === 'string' ? html.trim() : '';
    if (!cleanHtml) {
      return { ok: false, error: 'Conteúdo HTML de impressão vazio.' };
    }

    try {
      return await this.htmlExecutor({
        printerName: cleanName,
        html: cleanHtml,
        paperWidth: paperWidth === '58mm' ? '58mm' : '80mm',
        jobName: (jobName || 'Cantalice PDV').trim()
      });
    } catch (err) {
      return {
        ok: false,
        error: translatePrinterError(
          err instanceof Error ? err.message : String(err),
          cleanName
        )
      };
    }
  }
}
