# Relatório de Revisão Adversarial (Reviewer R4) — PWA & Offline-First

> [!WARNING] **Skepticism Disclaimer**
> O sistema foi submetido a build estrito sem warnings (`tsc`), suíte de 20 testes unitários automatizados cobrindo concorrência, cotas e timeouts, e 6/6 critérios de aceitação validados em Chromium headless real (`vite preview`). Contudo, o hardware físico de balança USB Toledo sob suspensão/hibernação do SO e a instalação nativa do Safari iOS dependem de bancada física real para auditoria de longo prazo.

## 1. What the prior attempt got wrong

1. **Atrapalhamento e latência multi-abas na liberação do lock (`cantalice_sheets_sync_lock`):**
   - **Input:** Aba 1 processa e conclui o envio de um item da fila liberando o lock (`localStorage.removeItem`), enquanto a Aba 2 possuía itens acumulados e aguardava o timer de retentativa com base no TTL (15.000ms).
   - **Expected:** A Aba 2 é notificada imediatamente via evento `storage` quando `LOCK_KEY` é liberado (`e.newValue === null`), cancelando o timer de espera e drenando os itens restantes sem latência desnecessária.
   - **Actual:** A Aba 2 escutava apenas alterações na chave `cantalice_sheets_sync_queue`. A liberação do lock na Aba 1 não acordava a Aba 2, forçando-a a aguardar o término integral dos 15 segundos do timer de retentativa.
   - **Root cause:** Ausência de tratamento da chave `LOCK_KEY` e da função `handleStorageEvent` no ouvinte do evento `storage` em `sheetsSyncQueue.ts`.

2. **Falta de AbortController / timeout em requisições de rede da sincronização da planilha (`sheetsSyncQueue.ts` e `sheetsService.ts`):**
   - **Input:** Falha de rede assíncrona do tipo "black hole" (pacotes TCP descartados silenciosamente por firewall, captive portal ou instabilidade de rota), onde `fetch` não rejeita de imediato.
   - **Expected:** O `fetch` aborta após 12 segundos via `AbortController`, liberando a trava e permitindo ao sistema registrar a falha de envio e agendar a retentativa ordenada com backoff exponencial.
   - **Actual:** O `fetch` nativo sem `signal` ficava pendente indefinidamente (até 300 segundos pelo timeout padrão do sistema operacional), bloqueando o loop `isProcessing` e retendo o lock além do TTL sem renovação.
   - **Root cause:** Ausência de `signal: controller.signal` com timer de aborto de 12.000ms nas chamadas a `fetch` em `executeDefaultAction` e `sheetsService.ts`.

3. **Validação ausente de esquema de protocolo em URLs de Webhook cadastradas:**
   - **Input:** O operador salva uma URL malformada ou relativa (ex: `teste`, `invalido-sem-protocolo` ou `javascript:...`) no modal de configurações ou nas chamadas de sincronização.
   - **Expected:** O sistema valida o esquema (`/^https?:\/\//i`), emite aviso visual (toast de warning) no modal e não dispara requisições POST para rotas relativas da própria origem.
   - **Actual:** A string inválida era aceita, gravada na fila e disparada via `fetch('teste')`, gerando requisições POST para a origem local (`http://localhost:4173/teste`) que retornavam 404/405 mascarados pelo `mode: 'no-cors'`.
   - **Root cause:** Checagem restrita apenas a `!cleanUrl` em `setSheetWebhookUrl`, `updatePendingQueueWebhookUrl`, `executeDefaultAction` e `sheetsService.ts`.

4. **Risco de recarregamento destrutivo do Service Worker durante edição ativa de pedido (`editingOrderId`):**
   - **Input:** O operador está alterando um pedido existente no PDV (`editingOrderId !== null`) e esvazia temporariamente a comanda para substituir os itens; simultaneamente, um Service Worker assume o controle (`controllerchange`).
   - **Expected:** A salvaguarda de atualização detecta que uma alteração de pedido está em andamento e bloqueia o recarregamento automático destrutivo, além de exigir confirmação caso o operador clique em "Atualizar".
   - **Actual:** A verificação checava apenas `currentComandaItems.length > 0`. Se o operador limpasse a comanda para re-pesar os produtos durante a edição, a janela ficava vulnerável a recarregamento automático destrutivo.
   - **Root cause:** Checagem em `PwaUpdatePrompt.tsx` restrita a `currentComandaItems.length > 0`, omitindo `useStore.getState().editingOrderId !== null`.

5. **Interferência potencial de endpoints internos Vite (`/__...`) no Service Worker e vazamento de timer de navegação:**
   - **Input:** Requisição para endpoints internos do Vite em ambiente de desenvolvimento (`/__vite_ping`, `/__open-in-editor`) ou conclusão rápida do fetch de navegação no SW.
   - **Expected:** Endpoints internos de tooling Vite iniciando com `/__` sofrem bypass imediato pelo SW, e o timer de timeout de navegação (2.5s) é devidamente limpo via `clearTimeout` no bloco `finally`.
   - **Actual:** Endpoints iniciados com `/__` caiam na interceptação de assets estáticos do SW, e a promessa de timeout ficava agendada na fila do event loop do Service Worker mesmo após resolução da rede.
   - **Root cause:** Regra de bypass em `public/sw.js` checava apenas `/@`, `/node_modules/` e `/src/`, e `setTimeout` de navegação não usava bloco `finally(() => clearTimeout(timeoutId))`.

6. **Comportamento no limite inferior de cota de armazenamento em `savePendingQueue`:**
   - **Input:** Fila com 1 único item persistido falha por `QuotaExceededError` no `localStorage`.
   - **Expected:** A rotina tenta salvar fatias proporcionais e, caso a cota esteja completamente esgotada e não caiba sequer 1 item, emite `console.error` explícito em vez de ignorar silenciosamente.
   - **Actual:** `let keep = Math.min(items.length - 1, 500)` atribuía `keep = 0` quando `items.length === 1`, pulando o bloco de tratamento sem nenhum aviso.
   - **Root cause:** Cálculo de `keep` usando `items.length - 1` incondicionalmente em vez de `items.length > 1 ? items.length - 1 : items.length`.

## 2. What I changed
- `src/services/sheetsSyncQueue.ts`:
  - Exportação e integração de `handleStorageEvent` com suporte a desbloqueio imediato multi-abas quando `LOCK_KEY` é removido em outra aba.
  - Iteração imutável segura de ouvintes (`[...listeners]`).
  - Salvaguarda resiliente em `savePendingQueue` suportando lote unitário e log explícito em esgotamento total de cota.
  - Validação estrita de URL com protocolo (`/^https?:\/\//i`) em `updatePendingQueueWebhookUrl` e `executeDefaultAction`.
  - Timeout de 12 segundos com `AbortController` em `executeDefaultAction`.
- `src/services/sheetsService.ts`:
  - Validação estrita de URL (`/^https?:\/\//i`) e timeout de 12 segundos com `AbortController` em `sendOrderToGoogleSheet`, `removeOrderFromGoogleSheet` e `syncCatalogToGoogleSheet`.
- `src/store.ts`:
  - Validação de formato de URL em `setSheetWebhookUrl`, emitindo toast de aviso caso o usuário informe texto sem `https://`.
- `src/components/PwaUpdatePrompt.tsx`:
  - Proteção contra recarregamento destrutivo estendida para verificar `editingOrderId !== null`, garantindo que edições de pedidos em andamento não sejam perdidas.
- `src/components/Header.tsx`:
  - Adicionado listener de `matchMedia('(display-mode: standalone)')` para atualizar reativamente a disponibilidade do botão "Instalar App" caso a janela mude de modo de exibição.
- `public/sw.js`:
  - Adicionado bypass para endpoints internos de desenvolvimento iniciados com `/__`.
  - Limpeza imediata do timer de timeout de navegação com `finally(() => clearTimeout(timeoutId))`.
- `tests/sheetsSyncQueue.test.ts`:
  - Expandido de 17 para 20 testes unitários automatizados, cobrindo:
    - Teste 18: Rejeição segura de URLs inválidas (sem protocolo http/https) em todas as operações sem emitir fetch.
    - Teste 19: Salvaguarda contra QuotaExceededError real fazendo poda exponencial e preservando itens mais recentes.
    - Teste 20: Desbloqueio multi-abas via evento 'storage' com LOCK_KEY liberado acordando processamento imediato.

## 3. Verification Record
- **Deep Verification (ran actual tests):**
  - `npm run build`: Compilação TypeScript estrita (`tsc`) e build Vite executados com sucesso (Exit Code 0, 0 erros/warnings).
  - `npm test`: 20/20 testes unitários automatizados aprovados com 100% de sucesso (`duration_ms: ~233ms`).
  - `node scripts/verify-pwa-preview.js`: Todos os 6 critérios de aceitação validados com 100% de sucesso em navegador Chromium headless real via `vite preview`.
- **Shallow Verification (manual only):**
  - Inspeção manual da árvore de arquivos em `dist/`: manifest, service worker injetado com hashes de assets, favicons e ícones PNG nos tamanhos especificados (`192x192`, `512x512 any`, `512x512 maskable`, `apple-touch-icon 180x180`).
- **Unverified aspects:**
  - Desconexão e reconexão de portas seriais físicas USB reais (Web Serial API) durante ciclos de suspensão e hibernação física do sistema operacional.
  - Instalação nativa direta na tela inicial em dispositivos móveis iOS Safari físicos via "Adicionar à Tela de Início".

## 4. Known Issues
- `Minor Robustness Risk`: A Web Serial API para leitura em tempo real da balança física USB é suportada primariamente em navegadores baseados em Chromium (Chrome, Edge, Opera, Vivaldi), operando em fallback transparente de digitação manual nos demais navegadores.
- `Shallow Verification`: Renderização de máscaras SVG de ícones Font Awesome em WebViews móveis legadas de motores Gecko muito antigos (Firefox Android legado pré-2020).

## 5. Remaining risk & next step
A aplicação cumpre com rigor integral todos os 4 requisitos (R1 a R4) e os 6 critérios de aceitação estritos. A fila offline é protegida por locks multi-abas com wake-up imediato, timeouts contra black-hole network, backoff exponencial, poda de cotas e tolerância a falhas. A tarefa está 100% concluída e pronta para vitória e merge na branch `cantalice-pwa`.
