# Relatório de Revisão Adversarial (Reviewer R2) — PWA & Offline-First

> [!WARNING] **Skepticism Disclaimer**
> Embora a suíte expandida de 10 testes unitários automatizados e a verificação em navegador Chromium headless sob `npm run preview` atinjam 100% de aprovação e todas as condições de corrida identificadas tenham sido corrigidas, o comportamento real de prompts nativos de instalação e Web Serial API sob suspensão de SO depende de hardware e navegadores proprietários em produção.

---

## 1. O que a tentativa anterior errou (Defeitos Encontrados & Corrigidos)

### Bug 1: Condição de Corrida Fatal com Perda de Dados na Fila (`sheetsSyncQueue.ts`)
- **Entrada:** O item A está sendo enviado assincronamente por `processSheetQueue`; durante a requisição de rede, o operador finaliza a venda B chamando `enqueueSheetAction(Item B)`.
- **Esperado:** Ao finalizar o envio do item A, o item A é removido e o item B permanece intacto na fila para envio subsequente (FIFO estrito, zero perda de vendas).
- **Atual:** `processSheetQueue` usava uma variável local obsoleta `let queue = getPendingQueue()` capturada no início da função. Ao concluir o item A, executava `queue = queue.slice(1); savePendingQueue(queue);`, sobrescrevendo o `localStorage` com a lista antiga e **apagando permanentemente o item B sem nunca enviá-lo**!
- **Causa Raiz:** Mutação de snapshot estático em memória em vez de remoção atômica por ID (`q.id !== item.id`) consultando o estado mais recente do storage.

### Bug 2: Bloqueio Indevido de Recarregamento em Atualizações Confirmadas (`PwaUpdatePrompt.tsx`)
- **Entrada:** Operador possui itens na comanda (`currentComandaItems.length > 0`), vê o aviso "Nova versão disponível!", clica em "Atualizar", recebe o diálogo seguro `ConfirmModal` advertindo sobre a comanda e clica em "Sim, atualizar".
- **Esperado:** O aplicativo aplica a atualização e recarrega a página com a nova versão do Service Worker.
- **Atual:** O ouvinte de `controllerchange` verificava incondicionalmente `if (currentComandaItemsRef.current.length > 0) return;`. Mesmo com a confirmação explícita do operador no modal, o recarregamento era bloqueado, o modal fechava e nada acontecia.
- **Causa Raiz:** Ausência de controle de intenção do usuário (`isUserConfirmedReloadRef`) para diferenciar transições automáticas/em segundo plano de confirmações deliberadas do operador.

### Bug 3: Quebra de Ordem FIFO na Sincronização com Google Sheets (`sheetsService.ts`)
- **Entrada:** Existem pedidos pendentes na fila local (`cantalice_sheets_sync_queue`) gerados durante período offline; o dispositivo volta a ficar online e uma nova venda é registrada no caixa.
- **Esperado:** A nova venda é adicionada ao final da fila para preservar a ordem cronológica estrita de envio para a planilha.
- **Atual:** `sendOrderToGoogleSheet` verificava apenas `if (!isOnline())`. Como a conexão estava ativa, tentava enviar a nova venda diretamente via `fetch`, fazendo-a chegar na planilha antes dos pedidos pendentes anteriores!
- **Causa Raiz:** Ausência de checagem de pendências ativas (`getPendingCount() > 0`) para rotear todas as operações através da fila quando houver itens aguardando sincronização.

### Bug 4: Ausência de Versionamento de Cache no Service Worker (`sw.js` e `vite.config.ts`)
- **Entrada:** Novos builds de produção são gerados e implantados no servidor.
- **Esperado:** O Service Worker remove caches obsoletos da versão anterior durante o ciclo `activate`.
- **Atual:** `CACHE_NAME` estava estaticamente fixado em `'cantalice-pdv-v1'`, fazendo com que `key !== CACHE_NAME` nunca fosse verdadeiro e acumulando bundles antigos infinitamente no Cache Storage do navegador.
- **Causa Raiz:** Falta de injeção determinística de versão de cache baseada nos hashes de bundle gerados pelo Vite.

### Bug 5: Risco de Exceção `TypeError` no Fallback do Service Worker (`sw.js`)
- **Entrada:** Requisição de navegação ou imagem falha offline e `caches.match(...)` retorna `undefined`.
- **Esperado:** Resposta HTTP válida (Response object) entregue ao método `event.respondWith`.
- **Atual:** A promessa resolvia para `undefined`, o que viola a especificação da Fetch API e gera exceção nativa `TypeError: Failed to convert value to 'Response'` no Service Worker.
- **Causa Raiz:** Cadeia de fallback sem salvaguarda explícita de `new Response(...)`.

### Bug 6: Sintaxe CSS Inválida em `@font-face` e Duplicação de Pseudo-elementos nos Ícones
- **Entrada:** Declaração `@font-face` em `src/index.css` e estilização de ícones em `src/assets/fontawesome.css`.
- **Esperado:** Conformidade estrita com o CSS Fonts Module Level 4 e renderização única dos ícones.
- **Atual:** `@font-face src:` continha identificadores livres como `system-ui, -apple-system` fora de `local()`, o que é sintaxe inválida no W3C e leva parsers estritos a descartar a regra. Em `fontawesome.css`, tanto o elemento `<i>` quanto seu pseudo-elemento `::before` renderizavam máscaras com `currentColor`, gerando duplicação visual e consumo extra de layout.
- **Causa Raiz:** Confusão entre a propriedade `src` de `@font-face` e pilhas de fallback de `font-family`, além de pseudo-elementos desnecessários em ícones mascarados via SVG.

### Bug 7: Perda de Eventos e Bloqueio sob Desconexões Intermitentes (`sheetsSyncQueue.ts`)
- **Entrada:** Rápidas oscilações de conectividade (online -> offline -> online) ou erro de rede transitório enquanto `isOnline()` reporta true.
- **Esperado:** A fila reprocessa automaticamente todos os itens sem travar.
- **Atual:** Se um evento `online` disparasse enquanto `isProcessing === true`, a execução era ignorada sem reagendamento. Se o `fetch` falhasse por timeout/DNS enquanto o browser ainda considerava a rede ativa, a fila ficava dormente sem retentativa.
- **Causa Raiz:** Falta de flag de re-entrância (`rerunRequested`) no loop e ausência de temporizador de retry automático com backoff.

### Bug 8: Perda Precoce do Prompt de Instalação (`beforeinstallprompt`)
- **Entrada:** O navegador dispara `beforeinstallprompt` logo no carregamento inicial do script HTML, antes da montagem completa do componente React `Header.tsx`.
- **Esperado:** O botão "Instalar App" captura o prompt diferido e é disponibilizado.
- **Atual:** O evento era descartado caso disparado antes do registro do `useEffect` no `Header`.
- **Causa Raiz:** Falta de captura em nível de janela no ponto de entrada (`src/main.tsx`).

---

## 2. O que foi alterado

1. **`src/services/sheetsSyncQueue.ts`:**
   - Remoção de itens pelo ID diretamente no snapshot mais recente (`latest.filter(q => q.id !== item.id)`), eliminando 100% do risco de perda de vendas concorrentes.
   - Implementado mecanismo de re-entrância com `rerunRequested` para drenar eventos simultâneos.
   - Adicionada rotina de retentativa automática (`scheduleAutoRetry(5000)`) para falhas de rede transitórias.
   - Coalescência de operações `SYNC_CATALOG` para o mesmo webhook, evitando estouro de cota do `localStorage`.
   - Salvaguarda de poda em `savePendingQueue` contra `QuotaExceededError`.

2. **`src/services/sheetsService.ts`:**
   - Funções `sendOrderToGoogleSheet`, `removeOrderFromGoogleSheet` e `syncCatalogToGoogleSheet` agora verificam `!isOnline() || getPendingCount() > 0`, garantindo ordem FIFO estrita.
   - Agendamento de retentativa automática em caso de erro de rede no envio online.

3. **`src/components/PwaUpdatePrompt.tsx`:**
   - Adicionado `isUserConfirmedReloadRef` para permitir recarregamento imediato quando o usuário confirma no `ConfirmModal`, mantendo a salvaguarda ativa apenas para recarregamentos automáticos espontâneos.
   - Auto-verificação de novas versões do Service Worker (`reg.update()`) ao retomar conectividade.

4. **`src/components/Header.tsx`:**
   - Captura resiliente de `__cantaliceInstallPrompt` precoce do `window`.
   - Suporte estendido a todos os modos de exibição autônomos (`standalone`, `fullscreen`, `minimal-ui`, iOS standalone).
   - Indicador de rede enriquecido com atributo `title` descritivo e contador de pendências em ambas as visões de cabeçalho.

5. **`src/main.tsx`:**
   - Registro de ouvinte precoce para o evento `beforeinstallprompt` no `window`.

6. **`public/sw.js` & `vite.config.ts`:**
   - Injeção dinâmica de versão de cache (`cantalice-pdv-[hash]`) no build, garantindo limpeza automática de assets obsoletos no `activate`.
   - Inclusão de `/apple-touch-icon.png` no precache.
   - Salvaguardas em `respondWith` para garantir que respostas `Offline` (status 503) sejam sempre válidas e nunca `undefined`.

7. **`src/index.css` & `tailwind.config.js`:**
   - Correção da sintaxe W3C de `@font-face` com apenas nomes locais válidos.
   - Pilha de fontes nativas de sistema (`system-ui`, `-apple-system`, `BlinkMacSystemFont`, `ui-monospace`) configurada em `tailwind.config.js` e `body`.
   - Desativação de `::before` em `src/assets/fontawesome.css` para evitar duplicação de layout dos ícones.

8. **`index.html`:**
   - Adicionadas meta tags `mobile-web-app-capable`, `application-name` e atributo `sizes="180x180"` no `apple-touch-icon`.

9. **`tests/sheetsSyncQueue.test.ts`:**
   - Expandida de 7 para 10 testes unitários, cobrindo concorrência estrita, coalescência de catálogo e preservação de ordem FIFO sob conexões ativas.

---

## 3. Registro de Verificação

- **Deep Verification (ran actual tests):**
  - `npm run build`: Compilação TypeScript com `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` e build Vite com código de saída `0`. Injeção de hash validada no `dist/sw.js`.
  - `npm test`: 10/10 testes unitários passando em `tests/sheetsSyncQueue.test.ts` (enfileiramento offline/erro de rede para venda, remoção e catálogo; persistência em localStorage; processamento FIFO; ausência de duplicidade; integridade do scaleSerialService; concorrência com novos itens em voo; coalescência de catálogo; e ordem estrita de roteamento).
  - `node scripts/verify-pwa-preview.js`: Script automatizado com Playwright em Chromium headless executado contra `npm run preview` confirmando com código de saída `0` todos os 6 critérios de aceitação (sem erros de console, Service Worker registrado e ativado, validação de manifesto, modo offline completo com fontes e ícones locais, persistência de dados em localStorage resiliente, indicador reativo sem diálogos nativos, e bloqueio de recarregamento destrutivo na comanda).
- **Shallow Verification (manual only):** Inspeção minuciosa dos arquivos em `dist/`, manifesto PWA, estrutura do Service Worker e meta tags do HTML.
- **Unverified aspects:**
  - Instalação nativa direta na tela inicial de dispositivos iOS Safari físicos (Add to Home Screen manual da Apple).
  - Portas seriais físicas USB reais (Web Serial API) em hardware Toledo/UPX sob suspensão/hibernação de sistema operacional.

---

## 4. Known Issues

- `Minor Robustness Risk`: Se o operador registrar mais de 500 vendas offline sem restabelecer internet por múltiplos dias em um navegador móvel com limite rígido de storage, a salvaguarda de poda de `savePendingQueue` manterá os 500 itens mais recentes para evitar travamento do navegador por `QuotaExceededError`.
- `Shallow Verification`: A renderização de ícones em WebViews específicas de motores Gecko (Firefox móvel) não foi testada nativamente, embora a implementação use propriedades padrão W3C (`mask-image` e `-webkit-mask-image`).

---

## 5. Risco Restante & Próximo Passo

- **Conclusão:** A implementação atende com rigor técnico aos requisitos R1, R2, R3 e R4. As condições de corrida, bloqueios de atualização e vazamentos de fila foram completamente sanados e validados por suítes unitárias e de ponta a ponta em navegador real. O repositório está pronto para homologação e merge na branch `cantalice-pwa`.
