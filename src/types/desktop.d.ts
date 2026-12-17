import type { InstalledPrinterInfo, PrinterPaperWidth } from '../types';

export interface SerialPortChoice {
  portId: string;
  portName: string;
  displayName: string;
  vendorId?: string;
  productId?: string;
  serialNumber?: string;
}

export type DesktopUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error';

export interface DesktopUpdateState {
  status: DesktopUpdateStatus;
  version?: string;
  percent?: number;
  message?: string;
  manual?: boolean;
}

export interface CantaliceDesktopAPI {
  isDesktop: true;
  appVersion: string;
  dataDir: string;
  openExternalUrl(url: string): Promise<{ ok: boolean; error?: string }>;
  storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): boolean;
    removeItem(key: string): boolean;
  };
  data: {
    openDataFolder(): Promise<string>;
    exportBackup(
      jsonContent: string,
      suggestedFilename: string
    ): Promise<{ canceled: boolean; filePath?: string; error?: string }>;
    importBackup(): Promise<{
      canceled: boolean;
      content?: string;
      filePath?: string;
      error?: string;
    }>;
  };
  serial: {
    onSelectPortRequest(callback: (ports: SerialPortChoice[]) => void): () => void;
    respondSelectPort(portId: string): void;
  };
  nativeSerial?: {
    isAvailable: boolean;
    listPorts(): Promise<SerialPortChoice[]>;
    getSavedPort(): Promise<{ portName: string; baudRate?: number } | null>;
    connect(
      portName: string,
      baudRate: number
    ): Promise<{ ok: boolean; portName?: string; error?: string }>;
    disconnect(): Promise<void>;
    sendEnq(): Promise<boolean>;
    onData(callback: (base64Chunk: string) => void): () => void;
    onDisconnected(callback: (reason: string) => void): () => void;
  };
  updater: {
    getStatus(): Promise<DesktopUpdateState>;
    checkForUpdates(): Promise<{ ok: boolean; reason?: string; error?: string }>;
    installUpdateNow(): Promise<boolean>;
    onStatusChange(callback: (state: DesktopUpdateState) => void): () => void;
  };
  printer?: {
    listPrinters(): Promise<{ ok: boolean; printers: InstalledPrinterInfo[]; error?: string }>;
    printRaw(payload: {
      printerName: string;
      base64Data: string;
      jobName?: string;
    }): Promise<{ ok: boolean; error?: string }>;
    printHtml(payload: {
      printerName: string;
      html: string;
      paperWidth: PrinterPaperWidth;
      jobName?: string;
    }): Promise<{ ok: boolean; error?: string }>;
  };
}

declare global {
  interface Window {
    cantaliceDesktop?: CantaliceDesktopAPI;
  }
}

export {};
