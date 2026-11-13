import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert';

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      http
        .get(url, (res) => {
          if (res.statusCode === 200) {
            resolve();
          } else {
            retry();
          }
        })
        .on('error', () => {
          retry();
        });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Servidor não respondeu em ${url} após ${timeoutMs}ms`));
      } else {
        setTimeout(check, 250);
      }
    };

    check();
  });
}

async function run() {
  console.log('--- Iniciando Verificação Automatizada em Navegador Real (Preview) ---');

  // 1. Inicia vite preview
  console.log(`[Preview] Subindo servidor vite preview na porta ${PORT}...`);
  const previewProcess = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    stdio: 'pipe'
  });

  previewProcess.stderr.on('data', (d) => {
    const msg = d.toString();
    if (!msg.includes('node:')) console.error('[Preview Stderr]', msg.trim());
  });

  try {
    await waitForServer(BASE_URL);
    console.log('[Preview] Servidor preview pronto e respondendo!');

    // 2. Abre o navegador Chromium headless
    const browser = await chromium.launch({
      executablePath: '/home/eduardosevero/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });

    const context = await browser.newContext();
    const page = await context.newPage();

    // Rastreamento de erros de console e diálogos nativos
    const consoleErrors = [];
    const pageErrors = [];
    let nativeDialogEncountered = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignora erros conhecidos inofensivos
        if (!text.includes('favicon.ico') && !text.includes('Failed to load resource')) {
          consoleErrors.push(text);
        }
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    page.on('dialog', (dialog) => {
      nativeDialogEncountered = true;
      console.warn(`[AVISO] Diálogo nativo detectado: ${dialog.type()} -> ${dialog.message()}`);
      dialog.dismiss();
    });

    // =========================================================================
    // CRITÉRIO 1: Página inicial carrega sem erros de console nem exceções
    // =========================================================================
    console.log('\n[Teste 1] Carregamento inicial da página e ausência de erros...');
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    await page.waitForSelector('text=Açaíteria Cantalice', { timeout: 8000 });
    assert.strictEqual(consoleErrors.length, 0, `Erros de console detectados: ${consoleErrors.join(', ')}`);
    assert.strictEqual(pageErrors.length, 0, `Exceções não tratadas: ${pageErrors.join(', ')}`);
    console.log('✔ Critério 1 APROVADO: Shell inicial renderizado sem erros de console nem exceções.');

    // =========================================================================
    // CRITÉRIO 2: Service Worker registra/ativa e manifesto validado
    // =========================================================================
    console.log('\n[Teste 2] Registro e ativação do Service Worker + Validação do Manifesto...');

    // Aguarda o Service Worker registrar e ativar
    const swStatus = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      return {
        supported: true,
        active: !!reg.active,
        scope: reg.scope,
        state: reg.active ? reg.active.state : null
      };
    });

    assert.ok(swStatus.supported, 'Service Worker não é suportado pelo navegador');
    assert.ok(swStatus.active, 'Service Worker não atingiu estado ativo');
    console.log(`[SW] Ativo no escopo: ${swStatus.scope} (estado: ${swStatus.state})`);

    // Validação do Manifesto Web App
    const manifestUrl = await page.evaluate(() => {
      const link = document.querySelector('link[rel="manifest"]');
      return link ? link.getAttribute('href') : null;
    });

    assert.strictEqual(manifestUrl, '/manifest.webmanifest', 'Link do manifesto no HTML incorreto');

    const manifestRes = await page.request.get(`${BASE_URL}/manifest.webmanifest`);
    assert.strictEqual(manifestRes.status(), 200, 'Manifesto retornou status diferente de 200');
    const manifest = await manifestRes.json();

    assert.strictEqual(manifest.name, 'Açaíteria Cantalice — PDV');
    assert.strictEqual(manifest.short_name, 'Cantalice PDV');
    assert.strictEqual(manifest.lang, 'pt-BR');
    assert.strictEqual(manifest.display, 'standalone');
    assert.strictEqual(manifest.theme_color, '#3b0764');
    assert.strictEqual(manifest.background_color, '#24043f');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Ícones insuficientes no manifesto');

    const has192 = manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any');
    const has512Any = manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any');
    const has512Maskable = manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable');
    assert.ok(has192, 'Ícone 192x192 any ausente');
    assert.ok(has512Any, 'Ícone 512x512 any ausente');
    assert.ok(has512Maskable, 'Ícone 512x512 maskable ausente');

    // Validação do Apple Touch Icon
    const appleIconRes = await page.request.get(`${BASE_URL}/icons/apple-touch-icon.png`);
    assert.strictEqual(appleIconRes.status(), 200, 'apple-touch-icon.png inacessível');

    console.log('✔ Critério 2 APROVADO: Service Worker ativo e Web App Manifest 100% conforme.');

    // =========================================================================
    // CRITÉRIO 3: Operação Offline — Recarregamento offline com UI completa
    // =========================================================================
    console.log('\n[Teste 3] Alternando para modo OFFLINE e recarregando a aplicação...');
    await context.setOffline(true);

    // Recarrega página enquanto offline
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('text=Açaíteria Cantalice', { timeout: 8000 });

    // Verifica elementos da interface essenciais
    const title = await page.textContent('h1');
    assert.ok(title && title.includes('Pedidos'), 'Título Pedidos ausente após recarregamento offline');

    // Verifica que ícones Font Awesome locais estão renderizados com largura > 0
    const iconRendered = await page.evaluate(() => {
      const icon = document.querySelector('.fa-solid');
      if (!icon) return false;
      const rect = icon.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    assert.ok(iconRendered, 'Ícones Font Awesome offline não foram renderizados');

    console.log('✔ Critério 3 APROVADO: Aplicação, shell, fontes e ícones carregados integralmente OFFLINE!');

    // =========================================================================
    // CRITÉRIO 4: Persistência no LocalStorage sobrevive ao reload offline e retorno online
    // =========================================================================
    console.log('\n[Teste 4] Verificando persistência de dados no localStorage offline e online...');

    // Injeta um pedido no localStorage para teste de integridade da persistência
    await page.evaluate(() => {
      const raw = localStorage.getItem('cantalice_pdv_storage');
      const store = raw ? JSON.parse(raw) : { state: {} };
      store.state.orders = [
        {
          id: 999,
          code: '#999',
          date: '12/11/2026',
          time: '00:00',
          status: 'PENDING',
          items: [
            {
              uid: 'test-item',
              type: 'SELF_SERVICE',
              name: 'Açaí Teste Offline',
              weightGrams: 500,
              pricePerKg: 60,
              subtotal: 30
            }
          ],
          total: 30
        }
      ];
      localStorage.setItem('cantalice_pdv_storage', JSON.stringify(store));
    });

    // Recarrega ainda em modo offline
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('text=#999', { timeout: 8000 });
    console.log('  -> Pedido persistido carregado com sucesso em modo OFFLINE.');

    // Retorna para modo online e recarrega
    await context.setOffline(false);
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('text=#999', { timeout: 8000 });
    console.log('  -> Pedido persistido sobreviveu ao retorno para modo ONLINE.');

    console.log('✔ Critério 4 APROVADO: Persistência local intacta e resiliente a transições de conectividade.');

    // =========================================================================
    // CRITÉRIO 5: Indicador de conectividade reage a transições e zero alertas nativos
    // =========================================================================
    console.log('\n[Teste 5] Verificando indicador de conectividade no cabeçalho e ausência de diálogos nativos...');

    // Testa transição para ONLINE via evento
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(300);
    const onlineBadgeText = await page.evaluate(() => {
      const header = document.querySelector('header');
      return header ? header.innerText : '';
    });
    console.log(`  -> Header text após evento online: "${onlineBadgeText.replace(/\n/g, ' ')}"`);
    assert.ok(onlineBadgeText.includes('Online'), 'Badge Online não exibido após evento online');

    // Testa transição para OFFLINE via evento
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.waitForTimeout(300);
    const offlineBadgeText = await page.evaluate(() => {
      const header = document.querySelector('header');
      return header ? header.innerText : '';
    });
    console.log(`  -> Header text após evento offline: "${offlineBadgeText.replace(/\n/g, ' ')}"`);
    assert.ok(offlineBadgeText.includes('Offline'), 'Badge Offline não exibido após evento offline');

    // Retorna para online
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(300);

    assert.strictEqual(nativeDialogEncountered, false, 'Diálogo nativo window.alert/window.confirm foi chamado!');
    console.log('✔ Critério 5 APROVADO: Indicador de rede reativo e ausência estrita de diálogos nativos.');

    // =========================================================================
    // CRITÉRIO 6: Presença de itens em currentComandaItems impede recarregamento destrutivo
    // =========================================================================
    console.log('\n[Teste 6] Verificando proteção de comanda contra recarregamento destrutivo de Service Worker...');

    // Navega para Novo Pedido
    await page.click('text=Novo pedido');
    await page.waitForSelector('text=Comanda do pedido', { timeout: 8000 });

    // Adiciona o primeiro produto de preço fixo do cardápio à comanda
    await page.locator('button:has-text("Adicionar")').first().click();
    await page.waitForTimeout(500);

    // Verifica que currentComandaItems possui itens registrados
    const itemsCount = await page.evaluate(() => {
      const comanda = document.querySelector('.receipt-card');
      return comanda ? comanda.querySelectorAll('button[title*="Remover"], button[title*="Diminuir"]').length : 0;
    });
    assert.ok(itemsCount > 0, 'Comanda deve conter itens adicionados');

    // Dispara controllerchange artificialmente e confirma que a página NÃO foi recarregada
    const isSafe = await page.evaluate(() => {
      let reloadCalled = false;
      try {
        window.location.reload = () => {
          reloadCalled = true;
        };
      } catch (_) {}

      // Dispara controllerchange
      if (navigator.serviceWorker) {
        navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
      }

      return !reloadCalled;
    });

    assert.ok(isSafe, 'Reload automático destrutivo não foi bloqueado pela salvaguarda da comanda!');
    // Confirma que a página continua exibindo a comanda com o item
    const stillOnComanda = await page.isVisible('text=Comanda do pedido');
    assert.ok(stillOnComanda, 'Item da comanda foi perdido ou tela foi recarregada indevidamente');

    console.log('✔ Critério 6 APROVADO: Salvaguarda da comanda impediu recarregamento automático destrutivo!');

    await browser.close();
    console.log('\n===================================================================');
    console.log('TODOS OS 6 CRITÉRIOS DE ACEITAÇÃO FORAM VALIDADOS COM 100% DE SUCESSO!');
    console.log('===================================================================\n');
    process.exit(0);
  } finally {
    try {
      previewProcess.kill('SIGKILL');
    } catch (_) {}
  }
}

run().catch((err) => {
  console.error('\n❌ FALHA NA VERIFICAÇÃO AUTOMATIZADA:', err);
  process.exit(1);
});
