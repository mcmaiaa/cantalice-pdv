import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopUpdateState } from './updater';

export interface SerialPortChoice {
  portId: string;
  portName: string;
  displayName: string;
  vendorId?: string;
  productId?: string;
  serialNumber?: string;
}

interface AppMetaSync {
  appVersion: string;
  dataDir: string;
}

const meta: AppMetaSync = ipcRenderer.sendSync('app:get-meta-sync') ?? {
  appVersion: '1.0.0',
  dataDir: ''
};

const desktopApi = {
  isDesktop: true as const,
  appVersion: meta.appVersion,
  dataDir: meta.dataDir,
  openExternalUrl(url: string): Promise<{ ok: boolean; error?: string }> {
    return ipcRenderer.invoke('shell:open-external', url);
  },
  storage: {
    getItem(key: string): string | null {
      return ipcRenderer.sendSync('storage:get-sync', key);
    },
    setItem(key: string, value: string): boolean {
      return Boolean(ipcRenderer.sendSync('storage:set-sync', key, value));
    },
    removeItem(key: string): boolean {
      return Boolean(ipcRenderer.sendSync('storage:remove-sync', key));
    }
  },
  data: {
    openDataFolder(): Promise<string> {
      return ipcRenderer.invoke('data:open-folder');
    },
    exportBackup(
      jsonContent: string,
      suggestedFilename: string
    ): Promise<{ canceled: boolean; filePath?: string; error?: string }> {
      return ipcRenderer.invoke('data:export-backup', jsonContent, suggestedFilename);
    },
    importBackup(): Promise<{ canceled: boolean; content?: string; filePath?: string; error?: string }> {
      return ipcRenderer.invoke('data:import-backup');
    }
  },
  serial: {
    onSelectPortRequest(callback: (ports: SerialPortChoice[]) => void): () => void {
      const listener = (_event: Electron.IpcRendererEvent, ports: SerialPortChoice[]) => {
        callback(ports);
      };
      ipcRenderer.on('serial:select-port-request', listener);
      return () => {
        ipcRenderer.removeListener('serial:select-port-request', listener);
      };
    },
    respondSelectPort(portId: string): void {
      ipcRenderer.send('serial:select-port-response', portId);
    }
  },
  nativeSerial: {
    isAvailable: process.platform === 'win32',
    listPorts(): Promise<SerialPortChoice[]> {
      return ipcRenderer.invoke('native-serial:list-ports');
    },
    getSavedPort(): Promise<{ portName: string; baudRate?: number } | null> {
      return ipcRenderer.invoke('native-serial:get-saved-port');
    },
    connect(
      portName: string,
      baudRate: number
    ): Promise<{ ok: boolean; portName?: string; error?: string }> {
      return ipcRenderer.invoke('native-serial:connect', portName, baudRate);
    },
    disconnect(): Promise<void> {
      return ipcRenderer.invoke('native-serial:disconnect');
    },
    sendEnq(): Promise<boolean> {
      return ipcRenderer.invoke('native-serial:send-enq');
    },
    onData(callback: (base64Chunk: string) => void): () => void {
      const listener = (_event: Electron.IpcRendererEvent, base64Chunk: string) => {
        callback(base64Chunk);
      };
      ipcRenderer.on('native-serial:data', listener);
      return () => {
        ipcRenderer.removeListener('native-serial:data', listener);
      };
    },
    onDisconnected(callback: (reason: string) => void): () => void {
      const listener = (_event: Electron.IpcRendererEvent, reason: string) => {
        callback(reason);
      };
      ipcRenderer.on('native-serial:disconnected', listener);
      return () => {
        ipcRenderer.removeListener('native-serial:disconnected', listener);
      };
    }
  },
  updater: {
    getStatus(): Promise<DesktopUpdateState> {
      return ipcRenderer.invoke('updater:get-status');
    },
    checkForUpdates(): Promise<{ ok: boolean; reason?: string; error?: string }> {
      return ipcRenderer.invoke('updater:check');
    },
    installUpdateNow(): Promise<boolean> {
      return ipcRenderer.invoke('updater:install');
    },
    onStatusChange(callback: (state: DesktopUpdateState) => void): () => void {
      const listener = (_event: Electron.IpcRendererEvent, state: DesktopUpdateState) => {
        callback(state);
      };
      ipcRenderer.on('updater:status-changed', listener);
      return () => {
        ipcRenderer.removeListener('updater:status-changed', listener);
      };
    }
  },
  printer: {
    listPrinters(): Promise<{
      ok: boolean;
      printers: Array<{
        name: string;
        displayName: string;
        isDefault: boolean;
        status?: number;
        description?: string;
      }>;
      error?: string;
    }> {
      return ipcRenderer.invoke('printer:list');
    },
    printRaw(payload: {
      printerName: string;
      base64Data: string;
      jobName?: string;
    }): Promise<{ ok: boolean; error?: string }> {
      return ipcRenderer.invoke('printer:print-raw', payload);
    },
    printHtml(payload: {
      printerName: string;
      html: string;
      paperWidth: '80mm' | '58mm';
      jobName?: string;
    }): Promise<{ ok: boolean; error?: string }> {
      return ipcRenderer.invoke('printer:print-html', payload);
    }
  }
};

contextBridge.exposeInMainWorld('cantaliceDesktop', desktopApi);
