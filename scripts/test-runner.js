import { buildSync } from 'esbuild';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const testFile = path.resolve('tests/sheetsSyncQueue.test.ts');
const outDir = path.resolve('.temp_tests');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'test-bundle.mjs');

buildSync({
  entryPoints: [testFile],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: outFile
});

const child = spawn(process.execPath, ['--test', outFile], {
  stdio: 'inherit'
});

child.on('close', (code) => {
  try {
    fs.rmSync(outDir, { recursive: true, force: true });
  } catch (_) {}
  process.exit(code || 0);
});
