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
  }
};

contextBridge.exposeInMainWorld('cantaliceDesktop', desktopApi);
