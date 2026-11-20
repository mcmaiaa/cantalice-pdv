import { buildSync } from 'esbuild';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const electronExecutable = require('electron');

function runProcess(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });

    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function parseSmokeResult(stdout) {
  const line = stdout
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('SMOKE_RESULT:'));
  if (!line) {
    throw new Error('SMOKE_RESULT não encontrado na saída do Electron.');
  }
  return JSON.parse(line.slice('SMOKE_RESULT:'.length));
}

async function runUnitTests() {
  console.log('\n[1/2] Executando testes unitários de DesktopStorage e Backup...');
  const testFile = path.resolve('tests/desktopStorageAndBackup.test.ts');
  const outDir = path.resolve('.temp_tests_desktop');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'desktop-tests.mjs');

  try {
    buildSync({
      entryPoints: [testFile],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: outFile
    });

    const result = await runProcess(process.execPath, ['--test', outFile]);
    if (result.code !== 0) {
      throw new Error(`Testes unitários falharam com código ${result.code}`);
    }
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

async function runElectronPersistenceSmokeTest() {
  console.log('\n[2/2] Executando teste E2E de persistência real no Electron...');
  if (!fs.existsSync(path.resolve('dist/index.html')) || !fs.existsSync(path.resolve('dist-electron/main.cjs'))) {
    throw new Error('Build não encontrado. Execute "npm run desktop:build" antes de rodar os testes.');
  }

  const tempUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cantalice-e2e-'));
  try {
    console.log(` -> Diretório isolado de dados: ${tempUserDataDir}`);

    console.log(' -> Fase 1: Abrindo Electron para gravar preço, produto, pedido #001 e webhook...');
    const writeRun = await runProcess(electronExecutable, ['.'], {
      CANTALICE_USER_DATA_DIR: tempUserDataDir,
      CANTALICE_SMOKE_TEST: 'write'
    });
    assert.strictEqual(writeRun.code, 0, 'Execução 1 (write) deve encerrar com código 0');
    const writeResult = parseSmokeResult(writeRun.stdout);
    assert.strictEqual(writeResult.ok, true, `Smoke write falhou: ${JSON.stringify(writeResult)}`);
    assert.strictEqual(writeResult.isSecureContext, true, 'app:// deve ser SecureContext');
    assert.strictEqual(writeResult.hasSerial, true, 'Web Serial API deve estar disponível no Electron');
    assert.strictEqual(writeResult.isDesktop, true, 'Bridge cantaliceDesktop deve estar ativa');
    assert.strictEqual(writeResult.hasNativeSerial, true, 'Bridge serial nativa Windows deve estar ativa');
    assert.strictEqual(writeResult.hasOpenExternal, true, 'Bridge openExternalUrl deve estar ativa');
    assert.strictEqual(writeResult.hasUpdater, true, 'Bridge updater deve estar ativa');

    const persistedFile = path.join(tempUserDataDir, 'data', 'cantalice_pdv_storage.json');
    const persistedBakFile = path.join(tempUserDataDir, 'data', 'cantalice_pdv_storage.json.bak');
    assert.strictEqual(fs.existsSync(persistedFile), true, 'Arquivo cantalice_pdv_storage.json deve existir em disco');
    assert.strictEqual(fs.existsSync(persistedBakFile), true, 'Arquivo cantalice_pdv_storage.json.bak deve existir em disco');
    const rawOnDisk = fs.readFileSync(persistedFile, 'utf8');
    const rawBakOnDisk = fs.readFileSync(persistedBakFile, 'utf8');
    assert.ok(rawOnDisk.includes('72.5'), 'Preço do quilo salvo deve estar no arquivo em disco');
    assert.ok(rawOnDisk.includes('Açaí Teste Desktop'), 'Produto salvo deve estar no arquivo em disco');
    assert.ok(rawOnDisk.includes('#001'), 'Pedido #001 deve estar no arquivo em disco');
    assert.notStrictEqual(rawBakOnDisk, rawOnDisk, 'Mudanças não persistidas não devem sobrescrever o .bak com conteúdo idêntico');

    console.log(' -> Fase 2: Reabrindo Electron (verificando ausência de limpeza automática + testar Encerrar caixa)...');
    const verifyRun = await runProcess(electronExecutable, ['.'], {
      CANTALICE_USER_DATA_DIR: tempUserDataDir,
      CANTALICE_SMOKE_TEST: 'verify'
    });
    assert.strictEqual(verifyRun.code, 0, 'Execução 2 (verify) deve encerrar com código 0');
    const verifyResult = parseSmokeResult(verifyRun.stdout);
    assert.strictEqual(verifyResult.ok, true, `Smoke verify falhou: ${JSON.stringify(verifyResult)}`);
    assert.strictEqual(verifyResult.hasOrder, true, 'Pedido pago #001 (3h atrás) deve persistir sem limpeza automática');
    assert.strictEqual(verifyResult.hasProduct, true, 'Produto cadastrado deve persistir após reabrir');
    assert.strictEqual(verifyResult.hasPrice, true, 'Preço do quilo deve persistir após reabrir');
    assert.strictEqual(verifyResult.hasWebhook, true, 'URL da planilha deve persistir após reabrir');
    assert.strictEqual(verifyResult.hasSheetViewUrl, true, 'Link visual da planilha deve persistir após reabrir');
    assert.strictEqual(verifyResult.domShowsOrder, true, 'Pedido #001 deve aparecer renderizado na tela');
    assert.strictEqual(verifyResult.hasConfirmPromptText, true, 'Confirmação de encerramento deve exibir aviso claro');
    assert.strictEqual(verifyResult.keptOrderAfterCancel, true, 'Cancelar encerramento deve manter as vendas na tela');
    assert.strictEqual(verifyResult.closedCleanly, true, 'Confirmar encerramento deve limpar a tela e exibir mensagem de planilha');

    console.log(' -> Fase 3: Reabrindo Electron do zero para confirmar caixa limpo e histórico preservado...');
    const verifyClosedRun = await runProcess(electronExecutable, ['.'], {
      CANTALICE_USER_DATA_DIR: tempUserDataDir,
      CANTALICE_SMOKE_TEST: 'verify-closed'
    });
    assert.strictEqual(verifyClosedRun.code, 0, 'Execução 3 (verify-closed) deve encerrar com código 0');
    const verifyClosedResult = parseSmokeResult(verifyClosedRun.stdout);
    assert.strictEqual(verifyClosedResult.ok, true, `Smoke verify-closed falhou: ${JSON.stringify(verifyClosedResult)}`);
    assert.strictEqual(verifyClosedResult.emptyCurrentBox, true, 'Próximo caixa deve iniciar vazio');
    assert.strictEqual(verifyClosedResult.hasHistory, true, 'Histórico de caixas encerrados deve permanecer salvo');
    assert.strictEqual(verifyClosedResult.keptCatalogAndSettings, true, 'Cardápio, preço e links devem ser preservados');

    console.log(' -> Fase 4: Testando restauração de backup com modal de confirmação no Electron...');
    const restoreRun = await runProcess(electronExecutable, ['.'], {
      CANTALICE_USER_DATA_DIR: tempUserDataDir,
      CANTALICE_SMOKE_TEST: 'backup-restore'
    });
    assert.strictEqual(restoreRun.code, 0, 'Execução 4 (backup-restore) deve encerrar com código 0');
    const restoreResult = parseSmokeResult(restoreRun.stdout);
    assert.strictEqual(restoreResult.ok, true, `Smoke backup-restore falhou: ${JSON.stringify(restoreResult)}`);

    console.log(' -> Fase 5: Reabrindo Electron do zero para confirmar que o backup restaurado persistiu...');
    const verifyRestoredRun = await runProcess(electronExecutable, ['.'], {
      CANTALICE_USER_DATA_DIR: tempUserDataDir,
      CANTALICE_SMOKE_TEST: 'verify-restored'
    });
    assert.strictEqual(verifyRestoredRun.code, 0, 'Execução 5 (verify-restored) deve encerrar com código 0');
    const verifyRestoredResult = parseSmokeResult(verifyRestoredRun.stdout);
    assert.strictEqual(verifyRestoredResult.ok, true, `Smoke verify-restored falhou: ${JSON.stringify(verifyRestoredResult)}`);
    assert.strictEqual(verifyRestoredResult.hasPrice, true, 'Preço do backup restaurado deve persistir após reabrir');
    assert.strictEqual(verifyRestoredResult.hasProduct, true, 'Produto do backup restaurado deve persistir após reabrir');
    assert.strictEqual(verifyRestoredResult.hasOrder, true, 'Pedido #002 do backup restaurado deve persistir após reabrir');
    assert.strictEqual(verifyRestoredResult.domShowsOrder, true, 'Pedido #002 do backup deve aparecer renderizado na tela');

    console.log('✔ Teste E2E de persistência e restauração no Electron passou 100%!');
  } finally {
    fs.rmSync(tempUserDataDir, { recursive: true, force: true });
  }
}

await runUnitTests();
await runElectronPersistenceSmokeTest();
