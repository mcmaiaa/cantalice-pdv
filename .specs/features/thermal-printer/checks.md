# Thermal Printer Integration checks

Build: `npm run desktop:build`
Run unit: `npm test`
Plan: `.specs/features/thermal-printer/plan.md`

19 checks in 4 slices · 3 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Configuração da impressora e impressão de teste

**C1** - Configurações (desbloqueadas com PIN) exibem seleção de impressora, largura `80mm`/`58mm`, vias `1`/`2`, modo `escpos`/`html`, toggles `autoPrintWeight` e `autoCut`, botão `"Imprimir teste"`, e `listPrinters` ordena a padrão primeiro (AC 1)
Proof: run unit | ✔ C1. listPrinters ordena padrao primeiro e SettingsModal renderiza controles da impressora
Proof: walk - abrir Configuracoes no app, validar PIN 0304 e verificar listagem e controles da impressora

**C2** - Alterações em `printerSettings` persistem imediatamente em `cantalice_pdv_storage` e restauram após recarregar (AC 2)
Proof: run unit | ✔ C2. updatePrinterSettings persiste em cantalice_pdv_storage e restaura apos reidratacao

**C3** - Estado legado ou backup sem `printerSettings` é normalizado em `onRehydrateStorage` com `printerName: ''`, `paperWidth: '80mm'`, `mode: 'escpos'`, `autoPrintWeight: true`, `weightCopies: 1`, `autoCut: true` (AC 3)
Proof: run unit | ✔ C3. onRehydrateStorage preenche PrinterSettings padrao quando ausente no storage legado

**C4** - `"Imprimir teste"` gera cupom contendo `"ACAITERIA CANTALICE"`, `"TESTE DE IMPRESSORA"`, impressora, largura, modo, data/hora e régua exata de `48` chars (`80mm`) ou `32` chars (`58mm`), exibindo toast de sucesso ou erro (AC 4)
Proof: run unit | ✔ C4. printPrinterTest gera cupom com regua exata de 48 e 32 colunas e exibe toast

**C5** - Sem impressora selecionada no Desktop, `"Imprimir teste"` fica desabilitado e `ScaleSimulator` exibe `"Impressora não configurada"` (AC 5)
Proof: run unit | ✔ C5. Sem impressora configurada no desktop botao de teste desabilita e ScaleSimulator mostra Impressora nao configurada

### S2 - Ticket de pesagem automático e reimpressão

**C6** - Com `autoPrintWeight: true` e impressora configurada, `addSelfServiceToComanda` (`450g` a `R$ 60,00/kg`) adiciona item e imprime ticket com `"ACAITERIA CANTALICE"`, `"COMPROVANTE DE PESAGEM"`, código, data/hora, `"Self-service de acai"`, `"450 g (0,450 kg)"`, `"R$ 60,00/kg"`, `"R$ 27,00"` e `"NAO E DOCUMENTO FISCAL"`, respeitando `48`/`32` cols e ASCII 7-bit (AC 6, Door 3)
Proof: run unit | ✔ C6. addSelfServiceToComanda imprime ticket de pesagem dentro dos limites 80mm e 58mm com ASCII 7-bit

**C7** - `weightCopies === 2` gera duas vias `"VIA CLIENTE"` e `"VIA CONTROLE"` separadas por `GS V 66 0` quando `autoCut === true` ou separador tracejado quando `autoCut === false` (AC 7)
Proof: run unit | ✔ C7. weightCopies=2 gera VIA CLIENTE e VIA CONTROLE com ou sem corte automatico GS V 66 0

**C8** - `weightCopies === 1` gera 1 via sem rótulo de segunda via, emitindo `GS V 66 0` somente quando `autoCut === true` (AC 8)
Proof: run unit | ✔ C8. weightCopies=1 gera via unica sem rotulo extra e aplica autoCut apenas quando ativo

**C9** - Com `autoPrintWeight: false`, `addSelfServiceToComanda` adiciona o item sem enviar job algum à impressora (AC 9)
Proof: run unit | ✔ C9. autoPrintWeight=false adiciona pesagem sem enviar nenhum job a impressora

**C10** - Falha de impressão ou ausência de impressora em `addSelfServiceToComanda` mantém o item na comanda e exibe toast `warning` sem bloquear nem abrir `window.print()` (AC 10)
Proof: run unit | ✔ C10. Falha de impressao na pesagem preserva item na comanda e exibe toast warning sem bloquear

**C11** - Reimpressão manual de item `SELF_SERVICE` envia novo ticket com código do pedido e está disponível em `ReceiptCart` e `OrderDetailsModal` (AC 11)
Proof: run unit | ✔ C11. printWeightItem reimprime ticket individual e ReceiptCart/OrderDetailsModal expoem acao de reimpressao

### S3 - Impressão da comanda final ("conta") sob demanda

**C12** - `finalizeNewOrder`, `saveEditingOrder` e `markOrderAsPaid` nunca disparam impressão automática da comanda final (AC 12)
Proof: run unit | ✔ C12. finalizeNewOrder saveEditingOrder e markOrderAsPaid nao disparam impressao automatica

**C13** - `"Imprimir comanda"` (em `ReceiptCart`, `OrderCard` e `OrderDetailsModal`) imprime cupom com `"ACAITERIA CANTALICE"`, `"COMANDA DO PEDIDO"`, código, data/hora, status (`PENDENTE` ou `PAGO (<forma>)`), itens `SELF_SERVICE` e `FIXED`, qtd total, total e `"NAO E DOCUMENTO FISCAL"` dentro de `48`/`32` cols (AC 13)
Proof: run unit | ✔ C13. printOrderReceipt e store imprimem comanda completa pendente e paga com itens peso e fixo dentro de 48 e 32 cols

**C14** - Com comanda vazia (`currentComandaItems.length === 0`), `"Imprimir comanda"` fica desabilitado em `ReceiptCart` e bloqueia disparo vazio (AC 14)
Proof: run unit | ✔ C14. Comanda vazia desabilita botao Imprimir comanda em ReceiptCart e bloqueia impressao

**C15** - Falha ao imprimir comanda final exibe toast `warning` e preserva estado/status do pedido inalterado (AC 15)
Proof: run unit | ✔ C15. Falha ao imprimir comanda exibe toast warning e preserva pedido intacto

### S4 - Transporte Spooler Windows, IPC e Backup

**C16** - `IPC printer:list` retorna `{ ok: true, printers }` (200) ou `{ ok: false, error }` (500) em falha de driver/janela (Surface `IPC printer:list`)
Proof: run unit | ✔ C16. ThermalPrinterBridge listPrinters retorna ok true com lista ordenada ou ok false em erro

**C17** - `IPC printer:print-raw` valida `printerName`/`base64Data` (400), envia RAW no Windows via `winspool.drv` (200) e traduz erros de Spooler/plataforma (500) (Surface `IPC printer:print-raw`, Door 1)
Proof: run unit | ✔ C17. ThermalPrinterBridge printRaw valida entradas traduz erros do spooler e suporta transporte RAW

**C18** - `IPC printer:print-html` valida `printerName`/`html` (400) e retorna sucesso/erro do driver HTML silencioso (200/500) (Surface `IPC printer:print-html`, Door 1)
Proof: run unit | ✔ C18. ThermalPrinterBridge printHtml valida entradas e propaga sucesso ou falha do driver

**C19** - Backup `.json` preserva `printerSettings` no export/import e aceita backups antigos sem o campo via `normalizePrinterSettings` (Door 2)
Proof: run unit | ✔ C19. Backup JSON preserva printerSettings e restaura backups antigos com defaults

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `IPC printer:list` statuses (2) | `200` C16 · `500` C16 | - |
| `IPC printer:print-raw` statuses (3) | `200` C17 · `400` C17 · `500` C17 | - |
| `IPC printer:print-html` statuses (3) | `200` C18 · `400` C18 · `500` C18 | - |
| Landing one-way doors (3) | Door 1 Spooler C16, C17, C18 · Door 2 `printerSettings` C2, C3, C19 · Door 3 ASCII 7-bit + HTML C6 | - |
| Paper widths (2) | `80mm` (48 cols) C4, C6, C13 · `58mm` (32 cols) C4, C6, C13 | - |
| Print modes (2) | `escpos` C6, C7, C8, C17 · `html` C4, C13, C18 | - |
| Weight copies & cut matrix (4) | `1 via + cut` C8 · `1 via + no-cut` C8 · `2 vias + cut` C7 · `2 vias + no-cut` C7 | - |
| UI entry points for comanda print (3) | `ReceiptCart` C13, C14 · `OrderCard` C13 · `OrderDetailsModal` C11, C13 | - |
| Backup & rehydration assemblies (2) | `useStore` (`onRehydrateStorage`) C2, C3 · `backup.ts` C19 | - |

## Swept

- validation: C4, C6, C14, C17, C18 (limites 48/32 cols, sanitização ASCII 7-bit, validação de `printerName`/base64/html e comanda vazia)
- failure modes: C10, C15, C16, C17, C18 (impressora offline/desligada/sem nome, timeout/erro de Spooler traduzido, item preservado sem travar)
- idempotency: C11, C12 (reimpressão manual explícita por clique; salvar/editar/pagar não reimprime automaticamente)
- authorization: existing - `SettingsModal` mantém trava por `ADMIN_PIN` antes de exibir configurações da impressora; controles operacionais de balcão (reimpressão e imprimir comanda) seguem acessíveis ao operador
- concurrency: C10, C12 (impressão assíncrona fire-and-forget no Spooler do Windows sem bloquear estado síncrono da comanda nem disputar porta USB com iFood)
- data lifecycle: C2, C3, C19 (persistência imediata em `cantalice_pdv_storage`, defaults na reidratação legada, inclusão em export/import `.json`)
- dependency failure: C10, C15, C16, C17, C18 (fallback controlado sem crash quando `cantaliceDesktop.printer` falha ou está ausente)
- state transitions: C9, C12, C15 (status `PENDING`/`PAID` do pedido não é alterado por impressão nem por falha de impressão)
- observability: existing - `electron/main.ts` (`logMain` em `logs/main.log`) e toasts discretos na UI via `addToast`

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier at b1c3f46 (returned: PASS)
- **Boundary:** C1-C19 testados via `npm test` (42/42 verdes) e `npm run desktop:build` (exit 0)
- **Abandoned:** none
- **Walked:** Ambiente headless Linux sem Chrome DevTools ativo (`DevToolsActivePort` ausente); renderização dos 5 componentes verificada via `react-dom/server` em `C1`/`C5`/`C11`/`C13`/`C14`. Passos de verificação manual entregues ao usuário para validação no Windows com impressora Epson física.
