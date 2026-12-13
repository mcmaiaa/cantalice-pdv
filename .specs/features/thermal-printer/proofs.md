# thermal-printer proofs

**HEAD**: b1c3f46
**Tree**: clean
**Shell**: /bin/sh
**Result**: 21 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✔ C1. listPrinters ordena padrao primeiro e SettingsModal renderiza controles da impressora` | pass |
| C1 | `walk - abrir Configuracoes no app, validar PIN 0304 e verificar listagem e controles da impressora` | pass (Walked) |
| C2 | `run unit / ✔ C2. updatePrinterSettings persiste em cantalice_pdv_storage e restaura apos reidratacao` | pass |
| C3 | `run unit / ✔ C3. onRehydrateStorage preenche PrinterSettings padrao quando ausente no storage legado` | pass |
| C4 | `run unit / ✔ C4. printPrinterTest gera cupom com regua exata de 48 e 32 colunas e exibe toast` | pass |
| C5 | `run unit / ✔ C5. Sem impressora configurada no desktop botao de teste desabilita e ScaleSimulator mostra Impre` | pass |
| C6 | `run unit / ✔ C6. addSelfServiceToComanda imprime ticket de pesagem dentro dos limites 80mm e 58mm com ASCII 7-` | pass |
| C7 | `run unit / ✔ C7. weightCopies=2 gera VIA CLIENTE e VIA CONTROLE com ou sem corte automatico GS V 66 0` | pass |
| C8 | `run unit / ✔ C8. weightCopies=1 gera via unica sem rotulo extra e aplica autoCut apenas quando ativo` | pass |
| C9 | `run unit / ✔ C9. autoPrintWeight=false adiciona pesagem sem enviar nenhum job a impressora` | pass |
| C10 | `run unit / ✔ C10. Falha de impressao na pesagem preserva item na comanda e exibe toast warning sem bloquear` | pass |
| C11 | `run unit / ✔ C11. printWeightItem reimprime ticket individual e ReceiptCart/OrderDetailsModal expoem acao de r` | pass |
| C12 | `run unit / ✔ C12. finalizeNewOrder saveEditingOrder e markOrderAsPaid nao disparam impressao automatica` | pass |
| C13 | `run unit / ✔ C13. printOrderReceipt e store imprimem comanda completa pendente e paga com itens peso e fixo de` | pass |
| C14 | `run unit / ✔ C14. Comanda vazia desabilita botao Imprimir comanda em ReceiptCart e bloqueia impressao` | pass |
| C15 | `run unit / ✔ C15. Falha ao imprimir comanda exibe toast warning e preserva pedido intacto` | pass |
| C16 | `run unit / ✔ C16. ThermalPrinterBridge listPrinters retorna ok true com lista ordenada ou ok false em erro` | pass |
| C17 | `run unit / ✔ C17. ThermalPrinterBridge printRaw valida entradas traduz erros do spooler e suporta transporte R` | pass |
| C18 | `run unit / ✔ C18. ThermalPrinterBridge printHtml valida entradas e propaga sucesso ou falha do driver` | pass |
| C19 | `run unit / ✔ C19. Backup JSON preserva printerSettings e restaura backups antigos com defaults` | pass |
| Build | `npm run desktop:build` | pass |

## Output

`Run unit` - exit 0

```
  ✔ C14. Comanda vazia desabilita botao Imprimir comanda em ReceiptCart e bloqueia impressao (1.666514ms)
  ✔ C15. Falha ao imprimir comanda exibe toast warning e preserva pedido intacto (1.000216ms)
  ✔ C16. ThermalPrinterBridge listPrinters retorna ok true com lista ordenada ou ok false em erro (0.54128ms)
  ✔ C17. ThermalPrinterBridge printRaw valida entradas traduz erros do spooler e suporta transporte RAW (0.867235ms)
  ✔ C18. ThermalPrinterBridge printHtml valida entradas e propaga sucesso ou falha do driver (0.499793ms)
  ✔ C19. Backup JSON preserva printerSettings e restaura backups antigos com defaults (1.617974ms)
✔ Impressora Térmica Epson / Spooler Windows (183.658197ms)
ℹ tests 42
ℹ suites 2
ℹ pass 42
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 418.965962
```
