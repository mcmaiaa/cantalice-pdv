# Relatório de Revisão Adversarial (Reviewer R3) — PWA & Offline-First

> [!WARNING] **Skepticism Disclaimer**
> A aplicação foi validada em build de produção estrito (`tsc`), suíte unitária de 17 testes e verificação em Chromium real (`vite preview`). Contudo, o hardware físico de balança USB sob suspensão do sistema operacional e o comportamento manual do Safari iOS só podem ser comprovados em bancada física real.

## 1. What the prior attempt got wrong

1. **Lock starvation por lock órfão com TTL não expirado (`cantalice_sheets_sync_lock`):**
   - **Input:** Recarregamento ou abertura de nova aba dentro dos 15 segundos após uma sessão anterior ter adquirido o lock e ter sido fechada/reiniciada.
   - **Expected:** `processSheetQueue()` identifica o TTL restante do lock e agenda retentativa automática (`scheduleAutoRetry`) para o momento em que o lock expirar, garantindo que os itens pendentes sejam enviados.
   - **Actual:** `acquireLock()` retornou `false`, `rerunRequested` foi marcado como `true`, mas como `isProcessing` era `false`, o bloco `finally` nunca executou e nenhum timer foi agendado. A fila ficava travada indefinidamente até uma nova venda ou oscilação de rede.
   - **Root cause:** Falta de agendamento compensatório de retentativa com base no TTL restante em `processSheetQueue()` quando `acquireLock()` falha, além da ausência de tokens de ownership de lock.

2. **Atropelamento do backoff exponencial em falhas de rede sob concorrência:**
   - **Input:** Envio para o Google Sheets falha por erro de rede (`success = false`), enquanto uma nova ação é enfileirada concorrentemente durante a chamada (`rerunRequested = true`).
   - **Expected:** O intervalo de retentativa exponencial calculado (5.000ms a 30.000ms) é rigorosamente respeitado antes de tentar reenviar.
   - **Actual:** O bloco `finally` checava apenas `rerunRequested && getPendingCount() > 0 && isOnline()` e disparava nova tentativa em 50ms via `setTimeout`, atropelando o backoff e sobrecarregando a rede.
   - **Root cause:** Ausência de flag de controle (`lastAttemptFailed`) para impedir re-drenagem imediata quando o encerramento do loop ocorreu devido a falha de envio.

3. **Invalidação de Webhook URL desatualizada na fila persistente:**
   - **Input:** O operador salva uma nova URL de webhook no painel de configurações (`setSheetWebhookUrl`), após vendas terem sido acumuladas offline com uma URL incorreta/anterior.
   - **Expected:** Os itens pendentes na fila têm sua `webhookUrl` atualizada para a nova URL válida e são processados.
   - **Actual:** Os itens retidos continuavam apontando para a URL anterior (defeituosa), falhando permanentemente.
   - **Root cause:** `setSheetWebhookUrl` em `src/store.ts` não propagava a nova URL aos itens já existentes em `cantalice_sheets_sync_queue`.

4. **Interceptação de arquivos de código fonte `/src/` em modo desenvolvimento no Service Worker:**
   - **Input:** Execução em `npm run dev` com Service Worker ativo solicitando módulos TypeScript (`/src/...`).
   - **Expected:** Requisições para `/src/` são ignoradas pelo Service Worker para garantir o ciclo de HMR do Vite sem retenção de cache.
   - **Actual:** O filtro em `public/sw.js` checava apenas `/@` e `/node_modules/`, interceptando arquivos de `/src/` pelo cache estático.
   - **Root cause:** Regra de bypass incompleta no evento `fetch` do Service Worker.

5. **Mascaramento de exceções no script de verificação (`verify-pwa-preview.js`):**
   - **Input:** Qualquer asserção lançava falha dentro do bloco `try` de `scripts/verify-pwa-preview.js`.
   - **Expected:** O script encerra com código de saída 1 via `run().catch()`.
   - **Actual:** O bloco `finally` continha `process.exit(0)`, encerrando o processo com sucesso (código 0) e mascarando eventuais falhas assíncronas.
   - **Root cause:** Chamada de `process.exit(0)` inserida erroneamente dentro de `finally`.

---

## 2. What I changed

- **`src/services/sheetsSyncQueue.ts`:**
  - Implementado sistema de lock com token único (`${now}:${token}`) e renovação periódica (`renewLock()`) a cada iteração do loop, evitando que locks em filas grandes expirem ou sejam roubados.
  - Implementada função `getLockRemainingMs()` e agendamento de retentativa automática (`scheduleAutoRetry(remainingMs + 200)`) quando `acquireLock()` falha, eliminando starvation por locks órfãos.
  - Liberado lock apenas quando o token confere (`releaseLock()`), prevenindo remoção acidental de locks de outras abas.
  - Adicionada salvaguarda `lastAttemptFailed` para respeitar o backoff exponencial de 5s a 30s mesmo quando `rerunRequested` é acionado concorrentemente.
  - Implementada função `updatePendingQueueWebhookUrl(newWebhookUrl, autoFlush)` para retargeting imediato da fila quando o Webhook URL é corrigido.
  - Atualizado `resetMemoryStorage()` para redefinir `isProcessing`, `rerunRequested`, timers e lock tokens entre testes.

- **`src/store.ts`:**
  - Conectada a chamada de `updatePendingQueueWebhookUrl(cleanUrl)` à ação `setSheetWebhookUrl`.

- **`public/sw.js`:**
  - Adicionado `/src/` à lista de exclusão do Service Worker em modo desenvolvimento Vite.

- **`vite.config.ts`:**
  - Filtrados arquivos de sourcemap (`.map`) da lista injetada de pré-cache no Service Worker.

- **`scripts/verify-pwa-preview.js`:**
  - Removido `process.exit(0)` do bloco `finally` e posicionado estritamente ao término do bloco `try`, assegurando propagação de erros para `run().catch()`.

- **`tests/sheetsSyncQueue.test.ts`:**
  - Expandida a suíte com 3 novos testes automatizados:
    - Teste 15: `updatePendingQueueWebhookUrl` atualiza itens pendentes na fila.
    - Teste 16: `getLockRemainingMs` calcula corretamente o TTL restante.
    - Teste 17: Respeito estrito ao backoff sem aceleração indevida para 50ms em falhas com requisições concorrentes.

---

## 3. Verification Record

- **Deep Verification (ran actual tests):**
  - `npm test`: Executado `node scripts/test-runner.js`. **17/17 testes aprovados** com 100% de sucesso (tempo: 190.97ms, exit code 0).
  - `npm run build`: Executado `tsc && vite build`. **Compilação estrita aprovada com exit code 0** (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`), gerando bundles otimizados com injeção de versão de cache única no `dist/sw.js`.
  - `node scripts/verify-pwa-preview.js`: Executado contra `vite preview` (porta 4173) com Chromium headless:
    1. Shell inicial renderizado sem erros de console nem exceções não tratadas.
    2. Service Worker ativo e Web App Manifest validado com `display: "standalone"`, `lang: "pt-BR"`, cores `#3b0764` / `#24043f`, ícones `192x192 any`, `512x512 any`, `512x512 maskable` e `apple-touch-icon.png`.
    3. Alternância para modo OFFLINE e recarregamento da página: renderização 100% offline de shell, fontes locais e ícones locais com dimensões válidas (> 0px).
    4. Persistência de pedidos em `cantalice_pdv_storage` no `localStorage` intacta no modo offline e após retorno ao modo online.
    5. Indicador de conectividade no cabeçalho reativo aos eventos online/offline; confirmação estrita de zero caixas de diálogo nativas (`window.alert` / `window.confirm`).
    6. Salvaguarda da comanda impediu recarregamento automático destrutivo durante evento `controllerchange` do Service Worker.
    7. Exit code 0 verificado.

- **Shallow Verification (manual only):**
  - Inspeção manual dos meta tags no `index.html` e conferência dos ícones PNG/SVG em `public/icons/`.

- **Unverified aspects:**
  - Desconexão e reconexão de portas seriais físicas reais USB (Web Serial API) durante ciclos de suspensão e hibernação de sistema operacional.
  - Instalação nativa direta na tela inicial em dispositivos móveis iOS Safari físicos via menu de compartilhamento "Adicionar à Tela de Início".

---

## 4. Known Issues

- **`Minor Robustness Risk`:** Salvaguarda de armazenamento seguro em `savePendingQueue` poda a fila em fatias exponenciais a partir de 500 itens apenas se ocorrer `QuotaExceededError` no `localStorage`. Em dispositivos com armazenamento extremamente reduzido, volumes offline muito superiores a 500 itens não sincronizados podem ser descartados pelo teto de segurança.
- **`Shallow Verification`:** Renderização de máscaras SVG de ícones Font Awesome em WebViews móveis de navegadores Gecko muito antigos (Firefox Android legado).
- **`Minor Robustness Risk`:** O protocolo Toledo P03 / UPX na Web Serial API depende de portas seriais nativas suportadas exclusivamente em navegadores Chromium (Chrome, Edge, Opera, Vivaldi), operando em fallback transparente de digitação manual nos demais.

---

## 5. Remaining risk & next step

A aplicação cumpre com rigor todos os 4 requisitos funcionais (R1 a R4) e todos os critérios de aceitação definidos na especificação da tarefa, com cobertura de testes unitários para a fila offline e validação ponta a ponta em navegador real contra o build de produção.
A tarefa está **completa**. O próximo passo é submeter o handoff para encerramento do ciclo.
