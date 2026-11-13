# Original User Request

## 2026-11-12T01:54:05Z

Requested team (in the user's words): "Equipe pequena e focada (1 implementador com revisões adversariais contínuas — mais econômica, sem paralelismo)". This is a single self-contained change; keep it small and focused.

Transformar a aplicação **cantalice-pdv** (Sistema de Ponto de Venda e Comandas em React 18, TypeScript estrito, Vite 5, Tailwind CSS e Zustand) em uma **PWA (Progressive Web App)** completa, instalável (Desktop/Android/iOS) e preparada para operação de balcão **offline-first**, preservando integralmente a persistência local, a integração com balança USB (Web Serial API), a sincronização com Google Sheets e a identidade visual do projeto.

Working directory: /home/eduardosevero/dev/cantalice-pdv
Integrity mode: development

## Requirements

### R1. Instalabilidade e Manifesto PWA
A aplicação deve ser instalável como PWA em Desktop, Android e iOS em modo `standalone`, com Web App Manifest completo em português (`name: "Açaíteria Cantalice — PDV"`, `short_name: "Cantalice PDV"`, `lang: "pt-BR"`, `theme_color: "#3b0764"`, `background_color: "#24043f"`), meta tags apropriadas no `index.html` e conjunto completo de ícones (`192x192`, `512x512` `any`, `512x512` `maskable`, `apple-touch-icon` `180x180` e favicon) derivados da identidade visual do SVG da marca presente em `src/components/Header.tsx`.

### R2. Operação 100% Offline (Assets, Fontes, Ícones e Persistência)
Todo o shell da aplicação, fontes (`Plus Jakarta Sans` e `JetBrains Mono`) e ícones (`Font Awesome 6`) devem ser servidos/cacheados localmente para funcionar integralmente sem acesso à internet, eliminando falhas por dependência de CDNs externos no carregamento offline. A persistência existente da store Zustand em `localStorage` (`cantalice_pdv_storage` em `src/store.ts`) deve permanecer intacta e compatível entre atualizações.

### R3. Compatibilidade com Balança Serial e Fila Offline do Google Sheets
O Service Worker não deve interferir no fluxo da Web Serial API (`src/services/scaleSerialService.ts`) e nunca deve fazer cache de requisições `POST` para webhooks externos (`src/services/sheetsService.ts`). Quando não houver conectividade (`!navigator.onLine`) ou ocorrer falha de rede ao sincronizar vendas, remoções ou catálogo com o Google Sheets (`sendOrderToGoogleSheet`, `removeOrderFromGoogleSheet`, `syncCatalogToGoogleSheet`), as operações pendentes devem ser enfileiradas de forma persistente no `localStorage` e reprocessadas automaticamente na ordem correta quando a conexão retornar (incluindo na inicialização online e no evento `online`).

### R4. Experiência de UI no PDV e Atualização Segura
O cabeçalho (`src/components/Header.tsx`) deve exibir um indicador discreto de conectividade (`Online` / `Offline` e eventuais pendências de sincronização da planilha) alinhado à identidade visual existente, além de suporte opcional ao botão **"Instalar App"** quando o prompt de instalação do navegador estiver disponível (oculto automaticamente quando já executado em modo `standalone`). Quando uma nova versão do aplicativo estiver pronta via Service Worker, o usuário deve receber um aviso não intrusivo para aplicar a atualização, sem jamais forçar recarregamento automático enquanto houver itens na comanda atual (`currentComandaItems`) e sem usar `window.alert` ou `window.confirm`.

## Acceptance Criteria

### Compilação, Manifesto e Assets Offline
- [ ] `npm run build` (`tsc && vite build`) executa com código de saída `0`, mantendo `strict: true`, `noUnusedLocals: true` e `noUnusedParameters: true` sem erros nem avisos de tipagem.
- [ ] O build em `dist/` gera Web App Manifest válido referenciado por `dist/index.html` (com `display: "standalone"`, `lang: "pt-BR"`, cores `#3b0764` / `#24043f` e ícones declarados nos tamanhos `192x192`, `512x512` `any` e `512x512` `maskable`), além das meta tags e `apple-touch-icon` (`180x180`) com arquivos de ícone presentes em `dist/`.
- [ ] O build em `dist/` inclui Service Worker registrável e o carregamento da aplicação não depende de requisições externas a CDNs de fontes ou ícones para renderizar a UI completa offline.

### Fila Offline e Integridade das Integrações
- [ ] Existe suíte de testes unitários automatizada e executável via CLI cobrindo a fila persistente de sincronização com Google Sheets: enfileiramento quando offline ou sob erro de rede para envio de venda, remoção de venda e sincronização de catálogo; persistência em `localStorage`; reenvio ordenado na retomada de conexão; e ausência de reenvio duplicado após sucesso.
- [ ] Todos os testes unitários passam com 100% de aprovação após as alterações finais.
- [ ] Nenhuma requisição `POST` para webhooks externos do Google Sheets é interceptada com cache pelo Service Worker, e o módulo `src/services/scaleSerialService.ts` permanece funcional sem regressões.

### Verificação Automatizada em Navegador Real (`npm run preview`)
- [ ] Um script automatizado em navegador headless executado contra `npm run preview` confirma com código de saída `0` que:
  1. A página inicial carrega sem erros de console nem exceções não tratadas.
  2. O Service Worker registra e ativa com sucesso, e o manifesto é validado sem falhas.
  3. Após ativação do Service Worker, ao alternar o navegador para modo offline e recarregar a página, a aplicação renderiza a interface completa do PDV (incluindo fontes e ícones locais sem falhas de rede bloqueantes).
  4. Os dados persistidos em `cantalice_pdv_storage` (`localStorage`) sobrevivem ao recarregamento em modo offline e ao retorno para modo online.
  5. O indicador de conectividade no cabeçalho reage às transições online/offline, e nenhuma caixa de diálogo nativa (`window.alert` / `window.confirm`) é usada.
  6. A presença de itens em `currentComandaItems` impede recarregamento automático destrutivo durante atualizações do Service Worker.

## Follow-up — 2026-11-12T02:48:58Z

Checking in: it has been ~52 minutes since Round 1 (`implementer_r1`, ID `1a719377-96a2-4098-a64c-547e3908a816`) started, and `.agents/teamwork/implementer_r1/progress.md` has not changed since `01:57:00Z` ("Initialized, awaiting start"). Could you check via `swe_1` whether `1a719377-96a2-4098-a64c-547e3908a816` is actively progressing (e.g., in an isolated workspace) or stalled/blocked (e.g., waiting on npm network access or a tool call), and handle recovery if it is stuck?

## Follow-up — 2026-11-12T21:52:45Z

Server restart stopped all subagents and background cron tasks. Please resume from where we left off:
1. Revive `teamwork_preview_swe` (`b9e97de8-e97b-401e-838a-719ac2e62648`) and re-establish your monitoring crons if needed.
2. Have `swe_1` check `.agents/teamwork/swe_1/progress.md` (currently at Round 3: `5f10df2f-7009-463e-9887-f90563b168bf` was running before the restart) — either revive `5f10df2f-7009-463e-9887-f90563b168bf` or spawn a fresh Round 3 reviewer, then proceed through Round 4, independent orchestrator verification, `teamwork_preview_victory_auditor` audit, and final completion report.
