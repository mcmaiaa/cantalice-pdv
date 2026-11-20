import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import './build-electron.mjs';

const require = createRequire(import.meta.url);
const electronExecutable = require('electron');
const viteBin = path.resolve('node_modules/vite/bin/vite.js');
const devUrl = 'http://localhost:3000';

const viteChild = spawn(process.execPath, [viteBin, '--port', '3000', '--strictPort'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_DEV: '1'
  }
});

let electronChild = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  if (electronChild && !electronChild.killed) {
    try {
      electronChild.kill();
    } catch {
      // ignora
    }
  }
  if (!viteChild.killed) {
    try {
      viteChild.kill();
    } catch {
      // ignora
    }
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

viteChild.on('exit', (code) => {
  if (!shuttingDown) {
    shutdown(code ?? 1);
  }
});

async function waitForVite(url, timeoutMs = 30000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // servidor ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Servidor Vite não respondeu em ${url} dentro de ${timeoutMs}ms`);
}

try {
  await waitForVite(devUrl);
  electronChild = spawn(electronExecutable, ['.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: devUrl
    }
  });

  electronChild.on('exit', (code) => {
    shutdown(code ?? 0);
  });
} catch (err) {
  console.error('[Electron Dev] Erro ao iniciar ambiente desktop:', err);
  shutdown(1);
}
