import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DesktopStorage } from './storage';
import { NativeSerialBridge } from './nativeSerial';
import { ThermalPrinterBridge } from './thermalPrinter';
import { initAutoUpdater } from './updater';

interface SavedSerialPort {
  portId: string;
  portName: string;
  deviceInstanceId?: string;
  vendorId?: string;
  productId?: string;
}

const SERIAL_PORTS_KEY = 'cantalice_serial_ports';
const NATIVE_SERIAL_KEY = 'cantalice_native_serial_port';
const SMOKE_MODE = !app.isPackaged ? process.env.CANTALICE_SMOKE_TEST : undefined;

const userDataDir = process.env.CANTALICE_USER_DATA_DIR
  ? path.resolve(process.env.CANTALICE_USER_DATA_DIR)
  : path.join(app.getPath('appData'), 'Cantalice PDV');

app.setPath('userData', userDataDir);
app.setAppUserModelId('br.com.cantalice.pdv');
app.commandLine.appendSwitch('disable-serial-blocklist');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

const storage = new DesktopStorage(path.join(userDataDir, 'data'));
const logFilePath = path.join(userDataDir, 'logs', 'main.log');
const nativeSerial = new NativeSerialBridge({ log: logMain });
const thermalPrinter = new ThermalPrinterBridge({
  log: logMain,
  createHiddenWindow: () =>
    new BrowserWindow({
      show: false,
      width: 380,
      height: 800,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
});

function logMain(level: 'INFO' | 'WARN' | 'ERROR', message: string, detail?: unknown): void {
  try {
    fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
    const extra =
      detail instanceof Error
        ? ` | ${detail.stack || detail.message}`
        : detail !== undefined
        ? ` | ${String(detail)}`
        : '';
    const line = `[${new Date().toISOString()}] [${level}] ${message}${extra}\n`;
    fs.appendFileSync(logFilePath, line, 'utf8');
  } catch {
    // Nunca quebra a aplicação por falha ao gravar log
  }
}

function showFatalDialog(title: string, message: string, exitApp = true): void {
  if (SMOKE_MODE) {
    console.log(`SMOKE_RESULT:${JSON.stringify({ ok: false, error: `${title}: ${message}` })}`);
    app.exit(1);
    return;
  }
  dialog.showErrorBox(
    title,
    `${message}\n\nSe o problema persistir, verifique o arquivo de log em:\n${logFilePath}`
  );
  if (exitApp) {
    app.exit(1);
  }
}

process.on('uncaughtException', (err) => {
  logMain('ERROR', 'Exceção não tratada no processo principal', err);
  showFatalDialog('Erro ao iniciar o Açaíteria Cantalice PDV', err.message || 'Erro interno inesperado.');
});

process.on('unhandledRejection', (reason) => {
  logMain('ERROR', 'Promise rejeitada não tratada no processo principal', reason);
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let pendingSerialCallback: ((portId: string) => void) | null = null;
let lastSerialPortList: Electron.SerialPort[] = [];

function cancelPendingSerialSelection(): void {
  if (pendingSerialCallback) {
    try {
      pendingSerialCallback('');
    } catch {
      // ignora
    }
    pendingSerialCallback = null;
  }
  lastSerialPortList = [];
}

function readSavedSerialPorts(): SavedSerialPort[] {
  try {
    const raw = storage.getItem(SERIAL_PORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAuthorizedSerialPort(port: Electron.SerialPort): void {
  try {
    const current = readSavedSerialPorts();
    const entry: SavedSerialPort = {
      portId: port.portId,
      portName: port.portName,
      deviceInstanceId: port.deviceInstanceId,
      vendorId: port.vendorId,
      productId: port.productId
    };
    const filtered = current.filter(
      (item) =>
        item.portId !== entry.portId &&
        !(entry.deviceInstanceId && item.deviceInstanceId === entry.deviceInstanceId)
    );
    storage.setItem(SERIAL_PORTS_KEY, JSON.stringify([entry, ...filtered].slice(0, 10)));
  } catch (err) {
    logMain('WARN', 'Falha ao persistir porta serial autorizada', err);
  }
}

function resolveIconPath(): string | undefined {
  const candidate = path.resolve(__dirname, '..', 'electron', 'resources', 'icon.png');
  return fs.existsSync(candidate) ? candidate : undefined;
}

function registerAppProtocol(): void {
  const distDir = path.resolve(__dirname, '..', 'dist');
  protocol.handle('app', (request) => {
    try {
      const reqUrl = new URL(request.url);
      let relPath = decodeURIComponent(reqUrl.pathname || '/');
      if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
      }

      const normalizedRel = relPath.replace(/^\/+/, '');
      const candidatePath = path.resolve(distDir, normalizedRel);
      const isInsideDist =
        candidatePath === distDir || candidatePath.startsWith(distDir + path.sep);

      let filePath = isInsideDist ? candidatePath : path.join(distDir, 'index.html');
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      return net.fetch(pathToFileURL(filePath).toString());
    } catch (err) {
      logMain('ERROR', `Erro ao servir URL do app: ${request.url}`, err);
      return new Response('Arquivo não encontrado', { status: 404 });
    }
  });
}

function configureSerialPermissions(): void {
  const ses = session.defaultSession;

  ses.setPermissionCheckHandler((_webContents, permission) => {
    return (
      permission === 'serial' ||
      permission === 'clipboard-read' ||
      permission === 'clipboard-sanitized-write'
    );
  });

  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(
      permission === 'serial' ||
        permission === 'clipboard-read' ||
        permission === 'clipboard-sanitized-write'
    );
  });

  ses.setDevicePermissionHandler((details) => {
    return details.deviceType === 'serial';
  });

  ses.on('select-serial-port', (event, portList, webContents, callback) => {
    event.preventDefault();
    cancelPendingSerialSelection();

    if (!portList || portList.length === 0) {
      callback('');
      return;
    }

    pendingSerialCallback = callback;
    lastSerialPortList = portList;

    const mapped = portList.map((p) => ({
      portId: p.portId,
      portName: p.portName,
      displayName: p.displayName || p.portName || 'Porta Serial USB',
      vendorId: p.vendorId,
      productId: p.productId,
      serialNumber: p.serialNumber
    }));

    webContents.send('serial:select-port-request', mapped);
  });

  ses.on('serial-port-revoked', (_event, details) => {
    try {
      const revoked = details.port;
      const updated = readSavedSerialPorts().filter((item) => {
        if (revoked.deviceInstanceId && item.deviceInstanceId) {
          return item.deviceInstanceId !== revoked.deviceInstanceId;
        }
        return item.portId !== revoked.portId;
      });
      storage.setItem(SERIAL_PORTS_KEY, JSON.stringify(updated));
    } catch (err) {
      logMain('WARN', 'Erro ao atualizar lista após revogação de porta serial', err);
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.on('app:get-meta-sync', (event) => {
    event.returnValue = {
      appVersion: app.getVersion(),
      dataDir: storage.getDataDir()
    };
  });

  ipcMain.on('storage:get-sync', (event, key: string) => {
    try {
      event.returnValue = storage.getItem(String(key));
    } catch (err) {
      logMain('ERROR', `Erro ao ler chave "${key}"`, err);
      event.returnValue = null;
    }
  });

  ipcMain.on('storage:set-sync', (event, key: string, value: string) => {
    try {
      event.returnValue = storage.setItem(String(key), String(value));
    } catch (err) {
      logMain('ERROR', `Erro ao salvar chave "${key}"`, err);
      event.returnValue = false;
    }
  });

  ipcMain.on('storage:remove-sync', (event, key: string) => {
    try {
      event.returnValue = storage.removeItem(String(key));
    } catch (err) {
      logMain('ERROR', `Erro ao remover chave "${key}"`, err);
      event.returnValue = false;
    }
  });

  ipcMain.handle('data:open-folder', async () => {
    fs.mkdirSync(storage.getDataDir(), { recursive: true });
    return await shell.openPath(storage.getDataDir());
  });

  ipcMain.handle('shell:open-external', async (_event, rawUrl: string) => {
    try {
      const parsed = new URL(String(rawUrl || '').trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return {
          ok: false,
          error: 'Apenas links iniciando com http:// ou https:// podem ser abertos.'
        };
      }
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch (err) {
      logMain('ERROR', `Erro ao abrir link externo: ${rawUrl}`, err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Não foi possível abrir o link no navegador.'
      };
    }
  });

  ipcMain.handle(
    'data:export-backup',
    async (_event, jsonContent: string, suggestedFilename: string) => {
      try {
        const parentWindow = mainWindow ?? undefined;
        const defaultName = suggestedFilename || 'cantalice-pdv-backup.json';
        const result = parentWindow
          ? await dialog.showSaveDialog(parentWindow, {
              title: 'Exportar Backup do Sistema',
              defaultPath: path.join(app.getPath('documents'), defaultName),
              filters: [{ name: 'Arquivo de Backup JSON', extensions: ['json'] }]
            })
          : await dialog.showSaveDialog({
              title: 'Exportar Backup do Sistema',
              defaultPath: path.join(app.getPath('documents'), defaultName),
              filters: [{ name: 'Arquivo de Backup JSON', extensions: ['json'] }]
            });

        if (result.canceled || !result.filePath) {
          return { canceled: true };
        }

        fs.writeFileSync(result.filePath, jsonContent, 'utf8');
        return { canceled: false, filePath: result.filePath };
      } catch (err) {
        logMain('ERROR', 'Erro ao exportar backup', err);
        return {
          canceled: false,
          error: err instanceof Error ? err.message : 'Falha ao salvar arquivo de backup.'
        };
      }
    }
  );

  ipcMain.handle('data:import-backup', async () => {
    try {
      const parentWindow = mainWindow ?? undefined;
      const result = parentWindow
        ? await dialog.showOpenDialog(parentWindow, {
            title: 'Restaurar Backup do Sistema',
            defaultPath: app.getPath('documents'),
            properties: ['openFile'],
            filters: [{ name: 'Arquivo de Backup JSON', extensions: ['json'] }]
          })
        : await dialog.showOpenDialog({
            title: 'Restaurar Backup do Sistema',
            defaultPath: app.getPath('documents'),
            properties: ['openFile'],
            filters: [{ name: 'Arquivo de Backup JSON', extensions: ['json'] }]
          });

      if (result.canceled || result.filePaths.length === 0) {
        return { canceled: true };
      }

      const filePath = result.filePaths[0];
      const content = fs.readFileSync(filePath, 'utf8');
      return { canceled: false, content, filePath };
    } catch (err) {
      logMain('ERROR', 'Erro ao importar backup', err);
      return {
        canceled: false,
        error: err instanceof Error ? err.message : 'Falha ao ler arquivo de backup.'
      };
    }
  });

  ipcMain.on('serial:select-port-response', (_event, portId: string) => {
    const callback = pendingSerialCallback;
    const ports = lastSerialPortList;
    pendingSerialCallback = null;
    lastSerialPortList = [];

    if (!callback) return;

    if (!portId) {
      callback('');
      return;
    }

    const chosen = ports.find((p) => p.portId === portId);
    if (chosen) {
      saveAuthorizedSerialPort(chosen);
      callback(chosen.portId);
    } else {
      callback('');
    }
  });

  nativeSerial.onData((base64Chunk) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-serial:data', base64Chunk);
    }
  });

  nativeSerial.onDisconnected((reason) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-serial:disconnected', reason);
    }
  });

  ipcMain.handle('native-serial:list-ports', async () => {
    return await nativeSerial.listPorts();
  });

  ipcMain.handle('native-serial:get-saved-port', () => {
    try {
      const raw = storage.getItem(NATIVE_SERIAL_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { portName?: unknown; baudRate?: unknown };
      if (parsed && typeof parsed.portName === 'string' && parsed.portName.trim()) {
        return {
          portName: parsed.portName.trim().toUpperCase(),
          baudRate: typeof parsed.baudRate === 'number' ? parsed.baudRate : undefined
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  ipcMain.handle('native-serial:connect', async (_event, portName: string, baudRate = 2400) => {
    const res = await nativeSerial.connect(portName, baudRate);
    if (res.ok && res.portName) {
      try {
        storage.setItem(
          NATIVE_SERIAL_KEY,
          JSON.stringify({ portName: res.portName, baudRate: Math.trunc(Number(baudRate)) || 2400 })
        );
      } catch (err) {
        logMain('WARN', 'Falha ao salvar porta serial nativa', err);
      }
    }
    return res;
  });

  ipcMain.handle('native-serial:disconnect', async () => {
    await nativeSerial.disconnect();
  });

  ipcMain.handle('native-serial:send-enq', () => {
    return nativeSerial.sendEnq();
  });

  ipcMain.handle('printer:list', async () => {
    return await thermalPrinter.listPrinters(mainWindow);
  });

  ipcMain.handle(
    'printer:print-raw',
    async (_event, payload: { printerName?: string; base64Data?: string; jobName?: string }) => {
      return await thermalPrinter.printRaw(
        payload?.printerName || '',
        payload?.base64Data || '',
        payload?.jobName
      );
    }
  );

  ipcMain.handle(
    'printer:print-html',
    async (
      _event,
      payload: {
        printerName?: string;
        html?: string;
        paperWidth?: '80mm' | '58mm';
        jobName?: string;
      }
    ) => {
      return await thermalPrinter.printHtml(
        payload?.printerName || '',
        payload?.html || '',
        payload?.paperWidth === '58mm' ? '58mm' : '80mm',
        payload?.jobName
      );
    }
  );
}

async function runSmokeTest(win: BrowserWindow, mode: string): Promise<void> {
  try {
    if (mode === 'write') {
      const result = await win.webContents.executeJavaScript(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 50 && !window.__CANTALICE_STORE__; i++) {
            await sleep(100);
          }
          const store = window.__CANTALICE_STORE__;
          if (!store) {
            return { ok: false, error: 'Store não inicializada' };
          }

          const state = store.getState();
          state.setPricePerKg(72.5);
          state.addProduct({
            name: 'Açaí Teste Desktop',
            description: 'Produto de teste persistência',
            price: 29.9,
            icon: 'fa-bowl-food',
            badge: '500 ml',
            colorClass: 'bg-purple-100 text-purple-800'
          });
          state.setSimulatedWeight(400);
          state.addSelfServiceToComanda();
          const addedProduct = store.getState().products.find((p) => p.name === 'Açaí Teste Desktop');
          if (addedProduct) {
            state.addFixedProductToComanda(addedProduct.id);
          }
          const createdOrder = state.finalizeNewOrder();
          if (createdOrder) {
            store.getState().markOrderAsPaid(createdOrder.id, 'Pix');
            store.setState((prev) => ({
              orders: prev.orders.map((o) =>
                o.id === createdOrder.id ? { ...o, paidAt: Date.now() - 3 * 60 * 60 * 1000 } : o
              )
            }));
          }
          state.setSheetWebhookUrl('https://script.google.com/macros/s/test-smoke/exec');
          state.setSheetViewUrl('https://docs.google.com/spreadsheets/d/test-smoke/edit');

          state.setSimulatedWeight(350);
          state.setSimulatedWeight(420);
          state.setActiveView('NEW_ORDER');
          state.setActiveView('ORDERS_BOARD');

          await sleep(150);

          const after = store.getState();
          return {
            ok:
              window.isSecureContext === true &&
              'serial' in navigator &&
              Boolean(window.cantaliceDesktop?.isDesktop) &&
              typeof window.cantaliceDesktop?.openExternalUrl === 'function' &&
              after.currentPricePerKg === 72.5 &&
              after.products.some((p) => p.name === 'Açaí Teste Desktop') &&
              Boolean(createdOrder && createdOrder.code === '#001') &&
              after.orders.some((o) => o.code === '#001') &&
              after.sheetViewUrl === 'https://docs.google.com/spreadsheets/d/test-smoke/edit',
            isSecureContext: window.isSecureContext,
            hasSerial: 'serial' in navigator,
            isDesktop: Boolean(window.cantaliceDesktop?.isDesktop),
            hasNativeSerial: Boolean(window.cantaliceDesktop?.nativeSerial?.isAvailable),
            hasOpenExternal: typeof window.cantaliceDesktop?.openExternalUrl === 'function',
            hasUpdater: Boolean(window.cantaliceDesktop?.updater?.checkForUpdates),
            dataDir: window.cantaliceDesktop?.dataDir,
            pricePerKg: after.currentPricePerKg,
            ordersCount: after.orders.length,
            productsCount: after.products.length
          };
        })()
      `);
      console.log(`SMOKE_RESULT:${JSON.stringify(result)}`);
      app.exit(result?.ok ? 0 : 1);
      return;
    }

    if (mode === 'verify') {
      const result = await win.webContents.executeJavaScript(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 50; i++) {
            if (window.__CANTALICE_STORE__ && document.body.innerText.includes('#001')) {
              break;
            }
            await sleep(100);
          }
          const store = window.__CANTALICE_STORE__;
          if (!store) {
            return { ok: false, error: 'Store não inicializada na verificação' };
          }
          const state = store.getState();
          const hasOrder = state.orders.some((o) => o.code === '#001');
          const hasProduct = state.products.some((p) => p.name === 'Açaí Teste Desktop');
          const hasPrice = state.currentPricePerKg === 72.5;
          const hasWebhook = state.sheetWebhookUrl === 'https://script.google.com/macros/s/test-smoke/exec';
          const hasSheetViewUrl = state.sheetViewUrl === 'https://docs.google.com/spreadsheets/d/test-smoke/edit';
          const domShowsOrder = document.body.innerText.includes('#001');

          const closeBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
            btn.textContent?.includes('Encerrar caixa')
          );
          if (!closeBtn) {
            return { ok: false, error: 'Botão Encerrar caixa não encontrado' };
          }

          // 1) Testa cancelamento do encerramento de caixa
          closeBtn.click();
          await sleep(100);
          const hasConfirmPromptText = document.body.innerText.includes(
            'Tem certeza que deseja encerrar o caixa? Após o encerramento, as vendas serão removidas da tela para iniciar um novo caixa.'
          );
          const cancelBtn = Array.from(document.querySelectorAll('button')).find(
            (btn) => btn.textContent?.trim() === 'Cancelar'
          );
          if (!cancelBtn) {
            return { ok: false, error: 'Botão Cancelar do modal de encerramento não encontrado' };
          }
          cancelBtn.click();
          await sleep(100);
          const keptOrderAfterCancel =
            store.getState().orders.length === 1 && document.body.innerText.includes('#001');

          // 2) Testa confirmação do encerramento de caixa
          const closeBtnAgain = Array.from(document.querySelectorAll('button')).find((btn) =>
            btn.textContent?.includes('Encerrar caixa')
          );
          if (!closeBtnAgain) {
            return { ok: false, error: 'Botão Encerrar caixa não encontrado após cancelar' };
          }
          closeBtnAgain.click();
          await sleep(100);
          const confirmCloseBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
            btn.textContent?.includes('Sim, encerrar caixa')
          );
          if (!confirmCloseBtn) {
            return { ok: false, error: 'Botão Sim, encerrar caixa não encontrado' };
          }
          confirmCloseBtn.click();
          await sleep(150);

          const afterClose = store.getState();
          const closedCleanly =
            afterClose.orders.length === 0 &&
            afterClose.nextOrderSequence === 1 &&
            afterClose.cashSessionSequence === 2 &&
            afterClose.closedSessions.length === 1 &&
            afterClose.closedSessions[0].orders.some((o) => o.code === '#001') &&
            afterClose.currentPricePerKg === 72.5 &&
            afterClose.products.some((p) => p.name === 'Açaí Teste Desktop') &&
            Boolean(afterClose.lastClosureMessage) &&
            document.body.innerText.includes(afterClose.lastClosureMessage);

          return {
            ok:
              hasOrder &&
              hasProduct &&
              hasPrice &&
              hasWebhook &&
              hasSheetViewUrl &&
              domShowsOrder &&
              hasConfirmPromptText &&
              keptOrderAfterCancel &&
              closedCleanly,
            hasOrder,
            hasProduct,
            hasPrice,
            hasWebhook,
            hasSheetViewUrl,
            domShowsOrder,
            hasConfirmPromptText,
            keptOrderAfterCancel,
            closedCleanly,
            pricePerKg: afterClose.currentPricePerKg,
            ordersCount: afterClose.orders.length,
            closedSessionsCount: afterClose.closedSessions.length,
            productsCount: afterClose.products.length
          };
        })()
      `);
      console.log(`SMOKE_RESULT:${JSON.stringify(result)}`);
      app.exit(result?.ok ? 0 : 1);
      return;
    }

    if (mode === 'verify-closed') {
      const result = await win.webContents.executeJavaScript(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 50; i++) {
            if (window.__CANTALICE_STORE__ && document.body.innerText.includes('Nenhum pedido no caixa atual.')) {
              break;
            }
            await sleep(100);
          }
          const store = window.__CANTALICE_STORE__;
          if (!store) {
            return { ok: false, error: 'Store não inicializada em verify-closed' };
          }
          const state = store.getState();
          const emptyCurrentBox = state.orders.length === 0 && state.nextOrderSequence === 1;
          const hasHistory =
            state.closedSessions.length === 1 &&
            state.closedSessions[0].orders.some((o) => o.code === '#001');
          const keptCatalogAndSettings =
            state.currentPricePerKg === 72.5 &&
            state.products.some((p) => p.name === 'Açaí Teste Desktop') &&
            state.sheetWebhookUrl === 'https://script.google.com/macros/s/test-smoke/exec' &&
            state.sheetViewUrl === 'https://docs.google.com/spreadsheets/d/test-smoke/edit';
          const domShowsEmptyBox = document.body.innerText.includes('Nenhum pedido no caixa atual.');

          return {
            ok: emptyCurrentBox && hasHistory && keptCatalogAndSettings && domShowsEmptyBox,
            emptyCurrentBox,
            hasHistory,
            keptCatalogAndSettings,
            domShowsEmptyBox
          };
        })()
      `);
      console.log(`SMOKE_RESULT:${JSON.stringify(result)}`);
      app.exit(result?.ok ? 0 : 1);
      return;
    }

    if (mode === 'backup-restore') {
      const result = await win.webContents.executeJavaScript(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 50 && (!window.__CANTALICE_STORE__ || !window.__CANTALICE_BACKUP_TOOLS__); i++) {
            await sleep(100);
          }
          const store = window.__CANTALICE_STORE__;
          const backupTools = window.__CANTALICE_BACKUP_TOOLS__;
          if (!store || !backupTools) {
            return { ok: false, error: 'Store ou ferramentas de backup não inicializadas' };
          }

          const rawCurrent = window.cantaliceDesktop?.storage.getItem('cantalice_pdv_storage');
          if (!rawCurrent) {
            return { ok: false, error: 'Estado inicial ausente no storage' };
          }
          const parsedCurrent = JSON.parse(rawCurrent);
          const currentState = parsedCurrent.state || {};
          const backupJson = JSON.stringify({
            app: 'cantalice-pdv',
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            data: {
              pdvStorage: {
                version: parsedCurrent.version ?? 0,
                state: {
                  ...currentState,
                  currentPricePerKg: 58.9,
                  nextOrderSequence: 3,
                  products: [
                    ...(Array.isArray(currentState.products) ? currentState.products : []),
                    {
                      id: 'prod-backup-e2e',
                      name: 'Açaí Restaurado Backup',
                      description: 'Produto restaurado via backup E2E',
                      price: 25.0,
                      icon: 'fa-bowl-food',
                      badge: '500 ml',
                      colorClass: 'bg-purple-100 text-purple-800'
                    }
                  ],
                  orders: [
                    {
                      id: 2,
                      code: '#002',
                      date: '19/11/2026',
                      time: '20:00',
                      status: 'PENDING',
                      items: [],
                      total: 25.0
                    }
                  ]
                }
              },
              sheetsSyncQueue: []
            }
          });

          const state = store.getState();
          state.setPricePerKg(99.9);
          state.openConfirmModal({
            title: 'Restaurar backup?',
            message: 'Confirmação E2E de restauração de backup',
            confirmText: 'Sim, restaurar e reiniciar',
            cancelText: 'Cancelar',
            variant: 'warning',
            onConfirm: () => {
              backupTools.suspendAppStatePersistence();
              backupTools.restoreBackupFromJson(backupJson);
            }
          });

          await sleep(100);
          const confirmBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
            btn.textContent?.includes('Sim, restaurar e reiniciar')
          );
          if (!confirmBtn) {
            return { ok: false, error: 'Botão de confirmação do modal não encontrado' };
          }
          confirmBtn.click();
          store.getState().closeConfirmModal();

          await sleep(150);

          const rawAfter = window.cantaliceDesktop?.storage.getItem('cantalice_pdv_storage');
          const parsedAfter = rawAfter ? JSON.parse(rawAfter) : null;
          const afterState = parsedAfter?.state;

          return {
            ok:
              afterState?.currentPricePerKg === 58.9 &&
              Array.isArray(afterState?.products) &&
              afterState.products.some((p) => p.name === 'Açaí Restaurado Backup') &&
              Array.isArray(afterState?.orders) &&
              afterState.orders.some((o) => o.code === '#002'),
            priceAfterOnDisk: afterState?.currentPricePerKg
          };
        })()
      `);
      console.log(`SMOKE_RESULT:${JSON.stringify(result)}`);
      app.exit(result?.ok ? 0 : 1);
      return;
    }

    if (mode === 'verify-restored') {
      const result = await win.webContents.executeJavaScript(`
        (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let i = 0; i < 50; i++) {
            if (window.__CANTALICE_STORE__ && document.body.innerText.includes('#002')) {
              break;
            }
            await sleep(100);
          }
          const store = window.__CANTALICE_STORE__;
          if (!store) {
            return { ok: false, error: 'Store não inicializada na verificação de restauração' };
          }
          const state = store.getState();
          const hasPrice = state.currentPricePerKg === 58.9;
          const hasProduct = state.products.some((p) => p.name === 'Açaí Restaurado Backup');
          const hasOrder = state.orders.some((o) => o.code === '#002');
          const domShowsOrder = document.body.innerText.includes('#002');

          return {
            ok: hasPrice && hasProduct && hasOrder && domShowsOrder,
            hasPrice,
            hasProduct,
            hasOrder,
            domShowsOrder,
            pricePerKg: state.currentPricePerKg
          };
        })()
      `);
      console.log(`SMOKE_RESULT:${JSON.stringify(result)}`);
      app.exit(result?.ok ? 0 : 1);
      return;
    }

    console.log(`SMOKE_RESULT:${JSON.stringify({ ok: false, error: `Modo desconhecido: ${mode}` })}`);
    app.exit(1);
  } catch (err) {
    console.log(
      `SMOKE_RESULT:${JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      })}`
    );
    app.exit(1);
  }
}

function createMainWindow(): void {
  const isDevRenderer = Boolean(process.env.ELECTRON_RENDERER_URL);

  if (!isDevRenderer) {
    const indexHtmlPath = path.resolve(__dirname, '..', 'dist', 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      logMain('ERROR', `Arquivo de interface não encontrado: ${indexHtmlPath}`);
      showFatalDialog(
        'Arquivos do sistema não encontrados',
        'Os arquivos da interface do PDV não foram encontrados. Reinstale o aplicativo ou execute o build antes de iniciar.',
        true
      );
      return;
    }
  }

  const win = new BrowserWindow({
    title: 'Açaíteria Cantalice — PDV',
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#1e013a',
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow = win;

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (isDevRenderer) {
    win.webContents.on('before-input-event', (event, input) => {
      if (
        input.key === 'F12' ||
        ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i')
      ) {
        event.preventDefault();
        win.webContents.toggleDevTools();
      }
    });
  }

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) {
      return;
    }
    logMain('ERROR', `Falha ao carregar interface (${errorCode}): ${errorDescription} [${validatedURL}]`);
    showFatalDialog(
      'Não foi possível abrir o Açaíteria Cantalice PDV',
      `Erro ao carregar a interface do sistema (${errorDescription}).`
    );
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    logMain('ERROR', `Processo de renderização encerrado inesperadamente: ${details.reason}`);
    showFatalDialog(
      'O sistema encontrou um erro inesperado',
      'A tela do sistema foi encerrada de forma inesperada. Feche e abra o aplicativo novamente.'
    );
  });

  win.webContents.on('did-start-navigation', () => {
    cancelPendingSerialSelection();
  });

  win.on('closed', () => {
    cancelPendingSerialSelection();
    void nativeSerial.disconnect();
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.once('ready-to-show', () => {
    if (!SMOKE_MODE) {
      win.maximize();
      win.show();
    }
  });

  if (SMOKE_MODE) {
    win.webContents.once('did-finish-load', () => {
      void runSmokeTest(win, SMOKE_MODE);
    });
  }

  const startUrl = process.env.ELECTRON_RENDERER_URL || 'app://cantalice-pdv/index.html';
  win.loadURL(startUrl).catch((err) => {
    logMain('ERROR', `Falha ao carregar URL inicial: ${startUrl}`, err);
    showFatalDialog(
      'Erro ao inicializar o PDV',
      err instanceof Error ? err.message : 'Falha ao carregar a tela inicial.'
    );
  });
}

if (gotLock) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    void nativeSerial.disconnect();
  });

  app.whenReady().then(() => {
    try {
      Menu.setApplicationMenu(null);
      registerAppProtocol();
      configureSerialPermissions();
      registerIpcHandlers();
      initAutoUpdater({
        getMainWindow: () => mainWindow,
        log: logMain
      });
      createMainWindow();
    } catch (err) {
      logMain('ERROR', 'Falha na inicialização do aplicativo', err);
      showFatalDialog(
        'Erro ao iniciar o Açaíteria Cantalice PDV',
        err instanceof Error ? err.message : 'Erro desconhecido durante a inicialização.'
      );
    }
  });
}
