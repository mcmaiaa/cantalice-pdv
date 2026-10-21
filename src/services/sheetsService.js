/**
 * Serviço de integração com o Google Planilhas (Aba "Vendas")
 * Responsável por estruturar as linhas de venda, enviar via Webhook (fetch POST)
 * para o Google Apps Script e exportar em formato TSV para a área de transferência.
 */

import { getPaymentMethodByName } from '../config/paymentMethods.js';
import { getItemSubtotal } from '../utils/formatters.js';
import { getOrders, getSheetWebhookUrl } from '../state/store.js';

/**
 * Gera as linhas de um pedido no formato exato das colunas da aba "Vendas":
 * ID Venda | Data | Produto | Quantidade | Preço Unitário (R$) | Valor Bruto (R$) |
 * Forma de Pagamento | Taxa (%) | Valor Taxa (R$) | Valor Líquido (R$)
 *
 * @param {object} order
 * @returns {Array<object>}
 */
export function buildSheetRowsForOrder(order) {
  const methodObj = getPaymentMethodByName(order.paymentMethod);
  const feePct = methodObj.fee / 100;

  return order.items.map((item) => {
    const qty = item.type === 'weight' ? item.weightGrams / 1000 : item.qty;
    const unitPrice = item.type === 'weight' ? item.pricePerKg : item.unitPrice;
    const gross = getItemSubtotal(item);
    const feeVal = Math.round(gross * feePct * 100) / 100;
    const net = Math.round((gross - feeVal) * 100) / 100;

    return {
      idVenda: order.id,
      data: order.isoDate || '2026-10-15',
      produto: item.name,
      quantidade: qty,
      precoUnitario: unitPrice,
      valorBruto: gross,
      formaPagamento: methodObj.name,
      taxaPct: feePct,
      valorTaxa: feeVal,
      valorLiquido: net
    };
  });
}

/**
 * Envia os dados de um pedido pago diretamente para o Web App do Google Apps Script
 * @param {object} order
 * @param {(message: string) => void} [onNotify]
 */
export async function sendOrderToGoogleSheet(order, onNotify) {
  const sheetWebhookUrl = getSheetWebhookUrl();
  if (!sheetWebhookUrl) return;

  const rows = buildSheetRowsForOrder(order);
  try {
    await fetch(sheetWebhookUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows })
    });
    if (onNotify) {
      onNotify('✓ Venda enviada para a planilha!');
    }
  } catch (error) {
    console.error('Erro ao enviar venda para a planilha:', error);
  }
}

/**
 * Copia todas as vendas com status "paid" em formato TSV (separado por tabulação)
 * para colagem direta (Ctrl+V) na aba "Vendas" do Google Planilhas.
 * @param {(message: string) => void} [onNotify]
 */
export async function copyPaidSalesToClipboard(onNotify) {
  const orders = getOrders();
  const paidOrders = orders.filter((o) => o.status === 'paid');

  if (paidOrders.length === 0) {
    if (onNotify) onNotify('Nenhum pedido pago para copiar.');
    return;
  }

  const tsvLines = [];
  paidOrders
    .slice()
    .reverse()
    .forEach((order) => {
      const rows = buildSheetRowsForOrder(order);
      rows.forEach((r) => {
        tsvLines.push(
          [
            r.idVenda,
            r.data,
            r.produto,
            r.quantidade.toFixed(3).replace('.', ','),
            r.precoUnitario.toFixed(2).replace('.', ','),
            r.valorBruto.toFixed(2).replace('.', ','),
            r.formaPagamento,
            (r.taxaPct * 100).toFixed(1).replace('.', ',') + '%',
            r.valorTaxa.toFixed(2).replace('.', ','),
            r.valorLiquido.toFixed(2).replace('.', ',')
          ].join('\t')
        );
      });
    });

  try {
    await navigator.clipboard.writeText(tsvLines.join('\n'));
    if (onNotify) {
      onNotify('📋 Linhas copiadas! Cole (Ctrl+V) na aba Vendas da planilha.');
    }
  } catch (error) {
    console.error('Falha ao copiar para a área de transferência:', error);
  }
}
