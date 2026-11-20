import { app, BrowserWindow, ipcMain, net } from 'electron';
import { autoUpdater } from 'electron-updater';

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

interface InitAutoUpdaterOptions {
  getMainWindow: () => BrowserWindow | null;
  log: (level: 'INFO' | 'WARN' | 'ERROR', message: string, detail?: unknown) => void;
}

const INITIAL_CHECK_DELAY_MS = 10_000;
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export function initAutoUpdater({ getMainWindow, log }: InitAutoUpdaterOptions): void {
  let currentState: DesktopUpdateState = { status: 'idle' };
  let isManualCheck = false;

  const broadcastState = (next: DesktopUpdateState): void => {
    currentState = next;
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('updater:status-changed', currentState);
    }
  };

  ipcMain.handle('updater:get-status', () => currentState);

  if (!app.isPackaged || Boolean(process.env.CANTALICE_SMOKE_TEST)) {
    ipcMain.handle('updater:check', async () => ({
      ok: false,
      reason: 'unavailable-in-dev'
    }));
    ipcMain.handle('updater:install', () => false);
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = {
    info: (message?: unknown) => log('INFO', `[Updater] ${String(message ?? '')}`),
    warn: (message?: unknown) => log('WARN', `[Updater] ${String(message ?? '')}`),
    error: (message?: unknown) => log('ERROR', `[Updater] ${String(message ?? '')}`),
    debug: () => {}
  };

  autoUpdater.on('checking-for-update', () => {
    broadcastState({ status: 'checking', manual: isManualCheck });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastState({
      status: 'available',
      version: info.version,
      manual: isManualCheck
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    const manual = isManualCheck;
    isManualCheck = false;
    broadcastState({
      status: 'not-available',
      version: info.version,
      manual
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastState({
      status: 'downloading',
      version: currentState.version,
      percent: Math.round(progress.percent || 0),
      manual: isManualCheck
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const manual = isManualCheck;
    isManualCheck = false;
    broadcastState({
      status: 'downloaded',
      version: info.version,
      percent: 100,
      manual
    });
  });

  autoUpdater.on('error', (err) => {
    log('WARN', 'Falha ao verificar/baixar atualização (provavelmente offline)', err);
    if (isManualCheck) {
      isManualCheck = false;
      broadcastState({
        status: 'error',
        message: 'Não foi possível verificar atualizações (verifique a conexão com a internet).',
        manual: true
      });
    } else if (currentState.status !== 'downloaded') {
      broadcastState({ status: 'idle', manual: false });
    }
  });

  ipcMain.handle('updater:check', async () => {
    if (currentState.status === 'downloaded') {
      broadcastState({ ...currentState, manual: true });
      return { ok: true };
    }
    if (currentState.status === 'checking' || currentState.status === 'downloading') {
      broadcastState({ ...currentState, manual: true });
      return { ok: true };
    }
    if (!net.isOnline()) {
      broadcastState({
        status: 'error',
        message: 'Sem conexão com a internet no momento. O sistema continua operando normalmente offline.',
        manual: true
      });
      return { ok: false, reason: 'offline' };
    }

    isManualCheck = true;
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      log('WARN', 'Erro na verificação manual de atualização', err);
      if (isManualCheck) {
        isManualCheck = false;
        broadcastState({
          status: 'error',
          message: 'Não foi possível verificar atualizações (verifique a conexão com a internet).',
          manual: true
        });
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao verificar atualizações.'
      };
    }
  });

  ipcMain.handle('updater:install', () => {
    if (currentState.status === 'downloaded') {
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
      return true;
    }
    return false;
  });

  const initialTimer = setTimeout(() => {
    if (net.isOnline()) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, INITIAL_CHECK_DELAY_MS);

  const periodicTimer = setInterval(() => {
    if (
      net.isOnline() &&
      currentState.status !== 'downloaded' &&
      currentState.status !== 'downloading'
    ) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, PERIODIC_CHECK_INTERVAL_MS);

  app.on('before-quit', () => {
    clearTimeout(initialTimer);
    clearInterval(periodicTimer);
  });
}
