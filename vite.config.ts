import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

function pwaPlugin(): Plugin {
  return {
    name: 'cantalice-pwa-sw-injector',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swDistPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swDistPath)) return;

      const assetsDir = path.join(distDir, 'assets');
      const assetFiles: string[] = [];
      if (fs.existsSync(assetsDir)) {
        for (const file of fs.readdirSync(assetsDir)) {
          if (!file.endsWith('.map')) {
            assetFiles.push(`/assets/${file}`);
          }
        }
      }

      // Gera versão de cache única para limpar caches obsoletos na ativação do SW
      const buildHash = assetFiles
        .map((f) => f.split('-').pop()?.replace(/\.(js|css)$/, '') || '')
        .filter(Boolean)
        .join('-');
      const cacheVersion = `cantalice-pdv-${buildHash || Date.now().toString(36)}`;

      let swContent = fs.readFileSync(swDistPath, 'utf8');
      const replacement = assetFiles.map((f) => `  '${f}'`).join(',\n');
      swContent = swContent.replace("'__PRECACHE_ASSETS__'", replacement);
      swContent = swContent.replace("'__CACHE_VERSION__'", `'${cacheVersion}'`);
      fs.writeFileSync(swDistPath, swContent, 'utf8');
      console.log(`[PWA] Injetados ${assetFiles.length} assets com hash no dist/sw.js (versão: ${cacheVersion})`);
    }
  };
}

export default defineConfig({
  plugins: [react(), pwaPlugin()],
  server: {
    port: 3000,
    open: process.env.ELECTRON_DEV !== '1'
  },
  preview: {
    port: 3000,
    open: true
  }
});
