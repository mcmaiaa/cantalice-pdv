# thermal-printer verification

**Verdict**: PASS
**Proofs**: `proofs.md` at b1c3f46
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/thermalPrinter.test.ts` `C1. listPrinters ordena padrao primeiro e SettingsModal renderiza controles da impressora` | yes |
| C2 | `tests/thermalPrinter.test.ts` `C2. updatePrinterSettings persiste em cantalice_pdv_storage e restaura apos reidratacao` | yes |
| C3 | `tests/thermalPrinter.test.ts` `C3. onRehydrateStorage preenche PrinterSettings padrao quando ausente no storage legado` | yes |
| C4 | `tests/thermalPrinter.test.ts` `C4. printPrinterTest gera cupom com regua exata de 48 e 32 colunas e exibe toast` | yes |
| C5 | `tests/thermalPrinter.test.ts` `C5. Sem impressora configurada no desktop botao de teste desabilita e ScaleSimulator mostra Impressora nao configurada` | yes |
| C6 | `tests/thermalPrinter.test.ts` `C6. addSelfServiceToComanda imprime ticket de pesagem dentro dos limites 80mm e 58mm com ASCII 7-bit` | yes |
| C7 | `tests/thermalPrinter.test.ts` `C7. weightCopies=2 gera VIA CLIENTE e VIA CONTROLE com ou sem corte automatico GS V 66 0` | yes |
| C8 | `tests/thermalPrinter.test.ts` `C8. weightCopies=1 gera via unica sem rotulo extra e aplica autoCut apenas quando ativo` | yes |
| C9 | `tests/thermalPrinter.test.ts` `C9. autoPrintWeight=false adiciona pesagem sem enviar nenhum job a impressora` | yes |
| C10 | `tests/thermalPrinter.test.ts` `C10. Falha de impressao na pesagem preserva item na comanda e exibe toast warning sem bloquear` | yes |
| C11 | `tests/thermalPrinter.test.ts` `C11. printWeightItem reimprime ticket individual e ReceiptCart/OrderDetailsModal expoem acao de reimpressao` | yes |
| C12 | `tests/thermalPrinter.test.ts` `C12. finalizeNewOrder saveEditingOrder e markOrderAsPaid nao disparam impressao automatica` | yes |
| C13 | `tests/thermalPrinter.test.ts` `C13. printOrderReceipt e store imprimem comanda completa pendente e paga com itens peso e fixo dentro de 48 e 32 cols` | yes |
| C14 | `tests/thermalPrinter.test.ts` `C14. Comanda vazia desabilita botao Imprimir comanda em ReceiptCart e bloqueia impressao` | yes |
| C15 | `tests/thermalPrinter.test.ts` `C15. Falha ao imprimir comanda exibe toast warning e preserva pedido intacto` | yes |
| C16 | `tests/thermalPrinter.test.ts` `C16. ThermalPrinterBridge listPrinters retorna ok true com lista ordenada ou ok false em erro` | yes |
| C17 | `tests/thermalPrinter.test.ts` `C17. ThermalPrinterBridge printRaw valida entradas traduz erros do spooler e suporta transporte RAW` | yes |
| C18 | `tests/thermalPrinter.test.ts` `C18. ThermalPrinterBridge printHtml valida entradas e propaga sucesso ou falha do driver` | yes |
| C19 | `tests/thermalPrinter.test.ts` `C19. Backup JSON preserva printerSettings e restaura backups antigos com defaults` | yes |

## Findings

None - all 19 checks hold against their claims and diff `f3e2671..b1c3f46`, and throwaway boundary probes passed at `b1c3f46` (`99999g` at `R$ 199,90/kg` on `58mm` with `weightCopies: 2` and `GS_SIZE_DOUBLE_HEIGHT` fallback, large mixed order receipt on `58mm`, `addSelfServiceToComanda` while `editingOrderId !== null` and at `0g`, whitespace `printerName` / corrupt `printerSettings` normalization, padding-only `====` base64, and destroyed `BrowserWindow` in `listPrinters`).
