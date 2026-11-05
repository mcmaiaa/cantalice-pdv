import { Order } from '../types';
import { getPaymentMethodByName } from '../config/paymentMethods';
import { roundCurrency } from '../utils/formatters';

export interface SheetSaleRow {
  idVenda: string;
  data: string;
  produto: string;
  quantidade: number;
  precoUnitario: number;
  valorBruto: number;
  formaPagamento: string;
  taxaPct: number;
  valorTaxa: number;
  valorLiquido: number;
}

/**
 * Monta as linhas do pedido exatamente na estrutura esperada pelo Google Apps Script (aba "Vendas")
 */
export function buildSheetRowsForOrder(order: Order): SheetSaleRow[] {
  const method = getPaymentMethodByName(order.paymentMethod || 'Pix');
  const feePct = method.fee / 100;

  return order.items.map((item) => {
    const qty = item.type === 'SELF_SERVICE' ? item.weightGrams / 1000 : item.quantity;
    const unitPrice = item.type === 'SELF_SERVICE' ? item.pricePerKg : item.unitPrice;
    const gross = roundCurrency(item.subtotal);
    const feeVal = roundCurrency(gross * feePct);
    const net = roundCurrency(gross - feeVal);

    return {
      idVenda: order.code,
      data: order.date,
      produto: item.name,
      quantidade: qty,
      precoUnitario: unitPrice,
      valorBruto: gross,
      formaPagamento: method.name,
      taxaPct: feePct,
      valorTaxa: feeVal,
      valorLiquido: net
    };
  });
}

/**
 * Envia o pedido pago para o Web App do Google Apps Script
 */
export async function sendOrderToGoogleSheet(order: Order, webhookUrl: string): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) return false;

  const rows = buildSheetRowsForOrder(order);

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ rows })
    });
    return true;
  } catch (error) {
    console.error('Erro ao enviar venda para o Google Sheets:', error);
    return false;
  }
}
