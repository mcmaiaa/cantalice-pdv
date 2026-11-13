import { FixedProduct, Order } from '../types';
import { getPaymentMethodByName } from '../config/paymentMethods';
import { getCurrentBRDateTime, roundCurrency } from '../utils/formatters';
import {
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
 * Envia o pedido pago para o Web App do Google Apps Script.
 * Se offline ou se já houver itens pendentes na fila, enfileira para preservar ordem FIFO rigorosa.
 */
export async function sendOrderToGoogleSheet(order: Order, webhookUrl: string): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;

  if (!isOnline() || getPendingCount() > 0) {
    console.info(`[GoogleSheets] Dispositivo offline ou fila pendente. Enfileirando envio da venda ${order.code}.`);
    enqueueSheetAction({ type: 'SEND_ORDER', order, webhookUrl: cleanUrl });
    if (isOnline()) {
      processSheetQueue();
    }
    return false;
  }

  const rows = buildSheetRowsForOrder(order);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ rows }),
      signal: controller.signal
    });
    return true;
  } catch (error) {
    console.error(`[GoogleSheets] Erro ao enviar venda ${order.code} para Google Sheets. Enfileirando...`, error);
    enqueueSheetAction({ type: 'SEND_ORDER', order, webhookUrl: cleanUrl });
    if (isOnline()) {
      scheduleAutoRetry(5000);
    }
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Remove as linhas de um pedido da aba "Vendas" quando o pagamento é revertido.
 * Se offline ou se já houver itens pendentes na fila, enfileira para preservar ordem FIFO rigorosa.
 */
export async function removeOrderFromGoogleSheet(
  orderCode: string,
  webhookUrl: string
): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl || !orderCode || !/^https?:\/\//i.test(cleanUrl)) return false;

  if (!isOnline() || getPendingCount() > 0) {
    console.info(`[GoogleSheets] Dispositivo offline ou fila pendente. Enfileirando remoção da venda ${orderCode}.`);
    enqueueSheetAction({ type: 'REMOVE_ORDER', orderCode, webhookUrl: cleanUrl });
    if (isOnline()) {
      processSheetQueue();
    }
    return false;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ removeOrderId: orderCode }),
      signal: controller.signal
    });
    return true;
  } catch (error) {
    console.error(`[GoogleSheets] Erro ao remover venda ${orderCode} do Google Sheets. Enfileirando...`, error);
    enqueueSheetAction({ type: 'REMOVE_ORDER', orderCode, webhookUrl: cleanUrl });
    if (isOnline()) {
      scheduleAutoRetry(5000);
    }
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sincroniza o preço do quilo e todos os produtos do cardápio com a aba "Produtos" da planilha.
 * Se offline ou se já houver itens pendentes na fila, enfileira para preservar ordem FIFO rigorosa.
 */
export async function syncCatalogToGoogleSheet(
  pricePerKg: number,
  products: FixedProduct[],
  webhookUrl: string
): Promise<boolean> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;

  if (!isOnline() || getPendingCount() > 0) {
    console.info('[GoogleSheets] Dispositivo offline ou fila pendente. Enfileirando sincronização do catálogo.');
    enqueueSheetAction({ type: 'SYNC_CATALOG', pricePerKg, products, webhookUrl: cleanUrl });
    if (isOnline()) {
      processSheetQueue();
    }
    return false;
  }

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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    await fetch(cleanUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ catalog }),
      signal: controller.signal
    });
    return true;
  } catch (error) {
    console.error('[GoogleSheets] Erro ao sincronizar cardápio com o Google Sheets. Enfileirando...', error);
    enqueueSheetAction({ type: 'SYNC_CATALOG', pricePerKg, products, webhookUrl: cleanUrl });
    if (isOnline()) {
      scheduleAutoRetry(5000);
    }
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

