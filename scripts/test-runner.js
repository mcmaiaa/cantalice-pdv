import { buildSync } from 'esbuild';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const testFiles = [
  { src: path.resolve('tests/sheetsSyncQueue.test.ts'), out: 'sheetsSyncQueue.test.mjs' },
  { src: path.resolve('tests/thermalPrinter.test.ts'), out: 'thermalPrinter.test.mjs' }
];

const outDir = path.resolve('.temp_tests');
fs.mkdirSync(outDir, { recursive: true });

const builtFiles = testFiles.map((entry) => {
  const outFile = path.join(outDir, entry.out);
  buildSync({
    entryPoints: [entry.src],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: outFile
  });
  return outFile;
});

const child = spawn(process.execPath, ['--test', '--test-reporter=spec', ...builtFiles], {
  stdio: 'inherit'
});

child.on('close', (code) => {
  try {
    fs.rmSync(outDir, { recursive: true, force: true });
  } catch (_) {}
  process.exit(code || 0);
});
