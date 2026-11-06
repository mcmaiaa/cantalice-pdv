import { FixedProduct, Order } from '../types';
import { getPaymentMethodByName } from '../config/paymentMethods';
import { getCurrentBRDateTime, roundCurrency } from '../utils/formatters';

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

/**
 * Remove as linhas de um pedido da aba "Vendas" quando o pagamento é revertido
 */
export async function removeOrderFromGoogleSheet(
  orderCode: string,
  webhookUrl: string
): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl || !orderCode) return false;

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ removeOrderId: orderCode })
    });
    return true;
  } catch (error) {
    console.error('Erro ao remover venda do Google Sheets:', error);
    return false;
  }
}

/**
 * Sincroniza o preço do quilo e todos os produtos do cardápio com a aba "Produtos" da planilha
 */
export async function syncCatalogToGoogleSheet(
  pricePerKg: number,
  products: FixedProduct[],
  webhookUrl: string
): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) return false;

  const { date, time } = getCurrentBRDateTime();
  const catalog = {
    pricePerKg: roundCurrency(pricePerKg),
    updatedAt: `${date} ${time}`,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      badge: p.badge,
      description: p.description,
      price: roundCurrency(p.price)
    }))
  };

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ catalog })
    });
    return true;
  } catch (error) {
    console.error('Erro ao sincronizar cardápio com o Google Sheets:', error);
    return false;
  }
}
