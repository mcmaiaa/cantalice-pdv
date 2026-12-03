import { FixedProduct, Order } from '../types';
import { getPaymentMethodByName } from '../config/paymentMethods';
import { getCurrentBRDateTime, roundCurrency } from '../utils/formatters';
import {
  SheetQueueAction,
  enqueueSheetAction,
  getPendingCount,
  isOnline,
  processSheetQueue,
  scheduleAutoRetry
} from './sheetsSyncQueue';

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

export function isValidWebhookUrl(url: string): boolean {
  const cleanUrl = url.trim();
  return Boolean(cleanUrl && /^https?:\/\//i.test(cleanUrl));
}

/**
 * Retorna o identificador único de venda para a planilha (compatível com pedidos legados sem sheetSaleId).
 */
export function getOrderSheetId(order: Order): string {
  return order.sheetSaleId?.trim() || order.code;
}

/**
 * Monta as linhas do pedido exatamente na estrutura esperada pelo Google Apps Script (aba "Vendas").
 */
export function buildSheetRowsForOrder(order: Order): SheetSaleRow[] {
  const method = getPaymentMethodByName(order.paymentMethod || 'Pix');
  const feePct = method.fee / 100;
  const idVenda = getOrderSheetId(order);

  return order.items.map((item) => {
    const qty = item.type === 'SELF_SERVICE' ? item.weightGrams / 1000 : item.quantity;
    const unitPrice = item.type === 'SELF_SERVICE' ? item.pricePerKg : item.unitPrice;
    const gross = roundCurrency(item.subtotal);
    const feeVal = roundCurrency(gross * feePct);

    return {
      idVenda,
      data: order.date,
      produto: item.name,
      quantidade: qty,
      precoUnitario: unitPrice,
      valorBruto: gross,
      formaPagamento: method.name,
      taxaPct: feePct,
      valorTaxa: feeVal,
      valorLiquido: roundCurrency(gross - feeVal)
    };
  });
}

export function buildSheetPayload(action: SheetQueueAction): string {
  switch (action.type) {
    case 'SEND_ORDER':
      return JSON.stringify({ rows: buildSheetRowsForOrder(action.order) });

    case 'REMOVE_ORDER':
      return JSON.stringify({
        removeOrderId: action.orderCode,
        ...(action.orderDate ? { removeOrderDate: action.orderDate } : {})
      });

    case 'SYNC_CATALOG': {
      const { date, time } = getCurrentBRDateTime();
      return JSON.stringify({
        catalog: {
          pricePerKg: roundCurrency(action.pricePerKg),
          updatedAt: `${date} ${time}`,
          products: action.products.map((p) => ({
            id: p.id,
            name: p.name,
            badge: p.badge,
            description: p.description,
            price: roundCurrency(p.price)
          }))
        }
      });
    }
  }
}

export async function postToWebhook(webhookUrl: string, body: string): Promise<void> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function dispatchSheetAction(action: SheetQueueAction, label: string): Promise<boolean> {
  const cleanUrl = action.webhookUrl.trim();
  if (!isValidWebhookUrl(cleanUrl)) return false;

  const normalized = { ...action, webhookUrl: cleanUrl } as SheetQueueAction;

  // Se offline ou já houver itens pendentes, enfileira para manter ordem FIFO rigorosa
  if (!isOnline() || getPendingCount() > 0) {
    console.info(`[GoogleSheets] Dispositivo offline ou fila pendente. Enfileirando ${label}.`);
    enqueueSheetAction(normalized);
    if (isOnline()) {
      processSheetQueue();
    }
    return false;
  }

  try {
    await postToWebhook(cleanUrl, buildSheetPayload(normalized));
    return true;
  } catch (error) {
    console.error(`[GoogleSheets] Erro ao processar ${label}. Enfileirando...`, error);
    enqueueSheetAction(normalized);
    if (isOnline()) {
      scheduleAutoRetry(5000);
    }
    return false;
  }
}

export function sendOrderToGoogleSheet(order: Order, webhookUrl: string): Promise<boolean> {
  return dispatchSheetAction(
    { type: 'SEND_ORDER', order, webhookUrl },
    `envio da venda ${order.code}`
  );
}

export function removeOrderFromGoogleSheet(
  orderCode: string,
  webhookUrl: string,
  orderDate?: string
): Promise<boolean> {
  if (!orderCode) return Promise.resolve(false);
  return dispatchSheetAction(
    { type: 'REMOVE_ORDER', orderCode, ...(orderDate ? { orderDate } : {}), webhookUrl },
    `remoção da venda ${orderCode}`
  );
}

export function syncCatalogToGoogleSheet(
  pricePerKg: number,
  products: FixedProduct[],
  webhookUrl: string
): Promise<boolean> {
  return dispatchSheetAction(
    { type: 'SYNC_CATALOG', pricePerKg, products, webhookUrl },
    'sincronização do catálogo'
  );
}
