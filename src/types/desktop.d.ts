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
  updater: {
    getStatus(): Promise<DesktopUpdateState>;
    checkForUpdates(): Promise<{ ok: boolean; reason?: string; error?: string }>;
    installUpdateNow(): Promise<boolean>;
    onStatusChange(callback: (state: DesktopUpdateState) => void): () => void;
  };
}

declare global {
  interface Window {
    cantaliceDesktop?: CantaliceDesktopAPI;
  }
}

export {};
