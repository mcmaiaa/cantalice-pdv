# Thermal Printer Integration (Epson / Windows Spooler)

**Approved**: 2026-12-13 - user: "aprovado"

> Build this with **tlc-implement**. Every criterion becomes a check with a proof; nothing under
> the open questions is settled while building.

## Problem

Hoje o operador pesa o açaí no balcão e fecha a comanda apenas na tela do sistema: não há comprovante impresso da pesagem para conferência do cliente e controle do estabelecimento, nem conta física da comanda com itens e valores para entregar ao cliente. Quando o cliente quer conferir o peso ou o resumo do consumo, o operador precisa virar a tela ou anotar manualmente.

Quando esta entrega entrar em produção, toda pesagem adicionada à comanda imprime automaticamente um ticket térmico configurável (1 ou 2 vias, 80mm ou 58mm) e qualquer comanda (em montagem, pendente ou paga) pode ser impressa sob demanda como conta do cliente — compartilhando a mesma impressora térmica Epson com o iFood sem conflito de porta.

## Shape

A integração reutiliza o padrão de ponte Windows via PowerShell + IPC já estabelecido em `electron/nativeSerial.ts`, `electron/main.ts` e `electron/preload.ts`, além da persistência Zustand em `src/store.ts`. Toda regra de formatação de cupons, cálculo de largura de colunas (48/32 cols), geração de bytes ESC/POS, sanitização ASCII e decisão de 1 vs 2 vias roda em módulos TypeScript puros em `src/utils/` e `src/services/` alcançáveis diretamente por `npm test`.

1. Operador aciona pesagem (`ScaleSimulator` / `addSelfServiceToComanda`) ou impressão de comanda (`ReceiptCart`, `OrderCard`, `OrderDetailsModal`) ou teste (`SettingsModal`) -> `src/store.ts` (exists) resolve os dados e delega sem bloquear a UI.
2. `src/services/printerService.ts` (new) lê `printerSettings` da store e chama `src/utils/thermalReceiptFormatter.ts` (new) para gerar o payload ESC/POS (base64) ou HTML 80mm/58mm.
3. No ambiente Desktop, `printerService` invoca `window.cantaliceDesktop.printer.*` em `electron/preload.ts` (exists) -> IPC em `electron/main.ts` (exists) -> `electron/thermalPrinter.ts` (door 1).
4. `electron/thermalPrinter.ts` (door 1) envia bytes RAW ao Spooler do Windows (`winspool.drv`) no modo `escpos`, ou imprime silenciosamente em `BrowserWindow` oculto (`silent: true`) no modo `html`, retornando `{ ok, error? }`. No navegador Web (sem Electron), faz fallback para `window.print()` com layout `@media print` apenas em ações manuais.
5. `src/store.ts` (exists) exibe toast discreto em caso de erro (ou sucesso em ações manuais) mantendo o pedido/item salvo normalmente.

```mermaid
sequenceDiagram
    participant UI as UI (Scale / Cart / Order / Settings)
    participant Store as src/store.ts
    participant Svc as src/services/printerService.ts
    participant Fmt as src/utils/thermalReceiptFormatter.ts
    participant Preload as electron/preload.ts
    participant Main as electron/main.ts
    participant Win as electron/thermalPrinter.ts
    participant Spooler as Windows Print Spooler (iFood)

    UI->>Store: 1. Pesagem / Imprimir comanda / Teste
    Store->>Svc: 2. Solicitar impressao
    Svc->>Fmt: 2b. Montar payload (80mm ou 58mm, 1 ou 2 vias)
    Fmt-->>Svc: ESC/POS base64 ou HTML
    Svc->>Preload: 3. window.cantaliceDesktop.printer.*
    Preload->>Main: 3b. IPC printer:print-raw / print-html
    Main->>Win: 4. Enviar para impressora selecionada
    Win->>Spooler: 4b. OpenPrinter + WritePrinter RAW (ou silent HTML)
    Spooler-->>Win: Job enfileirado / erro
    Win-->>Svc: { ok, error? }
    Svc-->>Store: 5. Toast discreto (nunca bloqueia venda)
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | Nenhum termo existente muda de significado; adiciona conceito `PrinterSettings` e operações de impressão térmica |
| stored data | Adiciona `printerSettings` em `cantalice_pdv_storage` com migração transparente na leitura (`onRehydrateStorage` aplica defaults quando ausente); backups antigos continuam válidos |
| readers | `SettingsModal`, `ScaleSimulator`, `ReceiptCart`, `OrderCard`, `OrderDetailsModal` e `src/utils/backup.ts` (herda automaticamente via `pdvStorage`) |

```mermaid
erDiagram
    AppStore ||--|| PrinterSettings : "persists"
    AppStore ||--o{ Order : "holds"
    Order ||--|{ OrderItem : "contains"
    PrinterSettings ||--o{ PrintJob : "formats"
```

New: `PrinterSettings` (persistido na store) e `PrintJob` (efêmero em memória). One-way constraints: shape de `PrinterSettings` persistido em `cantalice_pdv_storage` (door 2) e contrato IPC `printer:*` em `window.cantaliceDesktop.printer` (door 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `IPC printer:list` | none | `PrinterInfo[]` (`name`, `displayName`, `isDefault`, `status`) | `200` (`ok: true`), `500` (`ok: false` erro Spooler) | anyone |
| `IPC printer:print-raw` | `{ printerName, base64Data, jobName }` | `{ ok: boolean, error?: string }` | `200` (`ok: true`), `400` (payload/impressora invalida), `500` (erro Spooler) | anyone |
| `IPC printer:print-html` | `{ printerName, html, paperWidth, jobName }` | `{ ok: boolean, error?: string }` | `200` (`ok: true`), `400` (impressora/HTML invalido), `500` (erro Spooler) | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Transporte via Spooler do Windows (`electron/thermalPrinter.ts`) | `winspool.drv` (`OpenPrinter`/`StartDocPrinter("RAW")`/`WritePrinter`) via PowerShell + fallback `BrowserWindow.webContents.print({ silent: true, deviceName })` | Abrir porta USB/COM direta (`escpos-usb`/`node-printer`): bloqueia o iFood na mesma impressora e exige addons nativos C++ incompatíveis com `!node_modules/**/*` do `electron-builder.yml` |
| 2. Schema persistido `printerSettings` em `cantalice_pdv_storage` | `{ printerName: string, paperWidth: '80mm' \| '58mm', mode: 'escpos' \| 'html', autoPrintWeight: boolean, weightCopies: 1 \| 2, autoCut: boolean }` | Salvar em arquivo JSON separado fora da store: perderia inclusão automática no backup/restore `.json` do PDV |
| 3. Sanitização ASCII 7-bit no payload ESC/POS | Normalizar acentos (`ç->c`, `ã->a`, `R$`) nos comandos ESC/POS; manter UTF-8 completo no modo HTML | Forçar code page fixa (`ESC t 2` ou `ESC t 16`): varia por firmware/DIP switch entre modelos Epson e gera caracteres corrompidos em campo |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Configuração da impressora e impressão de teste (P1)

Gerente configura a impressora térmica Epson nas Configurações (protegidas por PIN) e valida largura/comunicação com uma impressão de teste.

**Acceptance Criteria**

1. WHEN o gerente abre as Configurações (após validar o PIN) no ambiente Desktop THEN o sistema SHALL listar as impressoras instaladas no Windows via Spooler e exibir os controles: seleção de impressora, largura (`80mm` padrão / `58mm`), vias do ticket de peso (`1 via` padrão / `2 vias`), modo (`ESC/POS Direto` padrão / `Driver Windows (HTML)`), toggle de impressão automática ao pesar (padrão ativo), toggle de corte automático (padrão ativo) e botão `"Imprimir teste"`.
2. WHEN o gerente altera qualquer campo de `printerSettings` THEN o sistema SHALL persistir imediatamente em `cantalice_pdv_storage` e restaurar os mesmos valores após recarregar o aplicativo.
3. WHEN um estado salvo anterior ou backup não possui `printerSettings` THEN `onRehydrateStorage` SHALL preencher os valores padrão (`printerName: ''`, `paperWidth: '80mm'`, `mode: 'escpos'`, `autoPrintWeight: true`, `weightCopies: 1`, `autoCut: true`) sem erro.
4. WHEN o gerente clica em `"Imprimir teste"` com uma impressora selecionada THEN o sistema SHALL enviar um cupom de teste contendo `"ACAITERIA CANTALICE"`, `"TESTE DE IMPRESSORA"`, nome da impressora, largura configurada, modo, data/hora e uma régua de largura exata (`48` caracteres para `80mm` ou `32` caracteres para `58mm`), exibindo toast de confirmação ou aviso de erro.
5. IF nenhuma impressora está selecionada no ambiente Desktop THEN o botão `"Imprimir teste"` SHALL permanecer desabilitado e a barra da balança SHALL exibir status discreto `"Impressora não configurada"`.

### S2: Ticket de pesagem automático e reimpressão (P1)

Toda pesagem adicionada à comanda imprime automaticamente o ticket de peso (1 ou 2 vias) sem jamais travar a venda, com reimpressão manual disponível por item.

**Acceptance Criteria**

6. WHILE `autoPrintWeight` está ativo e uma impressora está configurada, WHEN o operador clica em `"Adicionar à comanda"` (ou pressiona Enter no campo manual) em `ScaleSimulator` com peso `> 0g` THEN o sistema SHALL adicionar o item à comanda e disparar a impressão do ticket de pesagem contendo: `"ACAITERIA CANTALICE"`, `"COMPROVANTE DE PESAGEM"`, código da comanda atual (`#001` ou código do pedido em edição), data/hora, `"Self-service de acai"`, peso em gramas e kg (`450 g (0,450 kg)`), preço por kg (`R$ 60,00/kg`), valor da porção (`R$ 27,00`) e `"NAO E DOCUMENTO FISCAL"`.
   - `450g` a `R$ 60,00/kg` → peso `450 g (0,450 kg)` e valor `R$ 27,00`; nenhuma linha excede `48` chars em `80mm` ou `32` chars em `58mm`.
7. WHEN `weightCopies === 2` THEN o formatador SHALL gerar duas vias sequenciais identificadas como `"VIA CLIENTE"` e `"VIA CONTROLE"`, separadas pelo comando de corte ESC/POS (`GS V 66 0`) quando `autoCut === true` (ou separador tracejado quando `autoCut === false`).
8. WHEN `weightCopies === 1` THEN o formatador SHALL gerar exatamente 1 via sem rótulo de segunda via, incluindo o comando de corte no final apenas se `autoCut === true`.
9. WHILE `autoPrintWeight` está desativado, WHEN o operador adiciona uma pesagem à comanda THEN o sistema SHALL adicionar o item sem enviar nenhum job à impressora.
10. IF a impressão falha (impressora offline, sem papel, erro de spooler ou nenhuma impressora configurada) durante `"Adicionar à comanda"` THEN o sistema SHALL manter o item adicionado à comanda normalmente e exibir um toast de aviso (`warning`) sem abrir modal bloqueante.
11. WHEN o operador clica no botão de reimprimir peso na linha de um item `SELF_SERVICE` em `ReceiptCart` ou `OrderDetailsModal` THEN o sistema SHALL enviar um novo ticket de pesagem para aquele item específico com o código do pedido correspondente.

### S3: Impressão da comanda final ("conta") sob demanda (P1)

Operador imprime a conta completa com todos os itens e valores a partir da comanda lateral, do card do pedido ou do modal de detalhes — nunca automaticamente.

**Acceptance Criteria**

12. WHEN o operador salva um novo pedido (`finalizeNewOrder`), salva edição (`saveEditingOrder`) ou confirma pagamento (`markOrderAsPaid`) THEN o sistema SHALL NÃO disparar impressão automática da comanda final.
13. WHEN o operador clica em `"Imprimir comanda"` em `ReceiptCart` (com ao menos 1 item), em `OrderCard` (sem abrir o modal de detalhes) ou em `OrderDetailsModal` THEN o sistema SHALL imprimir a comanda contendo: `"ACAITERIA CANTALICE"`, `"COMANDA DO PEDIDO"`, código do pedido (`#001`), data/hora, status (`PENDENTE` ou `PAGO (<forma de pagamento>)`), todos os itens (peso + `R$/kg` + subtotal para `SELF_SERVICE`; quantidade + preço unitário + subtotal para `FIXED`), quantidade total de itens, valor total em destaque e `"NAO E DOCUMENTO FISCAL"`.
    - Pedido com `SELF_SERVICE` (`450g`) + `FIXED` (`2x Copo 300ml` a `R$ 15,00`) e status `PAID` (`Pix`) → imprime ambos os itens, total consolidado e `Status: PAGO (Pix)`, com todas as linhas dentro de `48` chars (`80mm`) ou `32` chars (`58mm`).
14. IF a comanda lateral está vazia (`currentComandaItems.length === 0`) THEN o botão `"Imprimir comanda"` em `ReceiptCart` SHALL ficar desabilitado.
15. IF a impressão da comanda final falha THEN o sistema SHALL exibir toast de aviso (`warning`) com o motivo do erro sem alterar o estado do pedido.

## Out of scope

| Excluded | Why |
| --- | --- |
| Campos editáveis de cabeçalho/rodapé (endereço, CNPJ, chave Pix, mensagem personalizada) | Decisão do usuário: layout fixo pronto sem campos editáveis de texto |
| Controle rápido sem PIN para ligar/desligar auto-impressão no balcão | Decisão do usuário: ajustes centralizados nas Configurações com PIN; balcão exibe apenas status discreto e reimpressão |
| Integração de API/webhooks do iFood no PDV | O iFood continua imprimindo pelo próprio Gestor de Pedidos compartilhando a fila do Spooler do Windows |
| Emissão fiscal (NFC-e / SAT / QR Code SEFAZ) | Comprovante é estritamente não fiscal (`NAO E DOCUMENTO FISCAL`) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Modelo/largura da Epson desconhecidos | Configurável: `80mm` (48 cols) padrão + opção `58mm` (32 cols) + seleção da impressora do Windows | Usuário informou não saber o modelo/largura ainda | y |
| Gatilho da impressão de peso | Automático ao clicar em "Adicionar à comanda" (USB e manual), configurável + reimpressão manual | Confirmado pelo usuário | y |
| Quantidade de vias da pesagem | Configurável `1` (padrão) ou `2` vias (`VIA CLIENTE` / `VIA CONTROLE`) | Confirmado pelo usuário | y |
| Momentos de impressão da comanda final | Sob demanda em `OrderDetailsModal`, `OrderCard` e `ReceiptCart` (pendente e pago), nunca automático | Confirmado pelo usuário | y |
| Cabeçalho e rodapé dos cupons | Texto fixo (`Açaíteria Cantalice` + `Não é documento fiscal`) sem campos editáveis | Confirmado pelo usuário | y |
| Controle de configuração | Completo dentro de `SettingsModal` (com PIN); balcão mostra status discreto + reimpressão | Confirmado pelo usuário | y |
| Falha de impressão na pesagem | Nunca travar venda; toast discreto + reimpressão na linha do item | Confirmado pelo usuário | y |
| Fallback quando rodando fora do Electron (navegador web) | Usa `window.print()` com folha `@media print` 80mm/58mm para ações manuais; nunca abre diálogo em impressão automática sem impressora configurada | Preserva compatibilidade web/dev sem travar testes | n |

**Open questions:** none — all resolved or logged above.

## Sources

- Pedido inicial do usuário e respostas da entrevista técnica (`/grill-me`) — 2026-12-13.
