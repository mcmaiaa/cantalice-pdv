/**
 * Utilitários de formatação e cálculo monetário
 */

export function roundCurrency(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatBRL(value: number): string {
  return roundCurrency(value).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

export function formatOrderCode(num: number): string {
  return '#' + String(num).padStart(3, '0');
}

export function getCurrentBRDateTime(): { date: string; time: string } {
  const now = new Date();
  const date = now.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const time = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  return { date, time };
}

export function generateUid(): string {
  return 'item-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
}

export function calculateSelfServiceValue(weightGrams: number, pricePerKg: number): number {
  const weightKg = weightGrams / 1000;
  return roundCurrency(weightKg * pricePerKg);
}

export function formatSheetSaleId(
  dateBR: string,
  cashSessionSequence: number,
  orderCode: string
): string {
  const parts = dateBR.split('/');
  const dateStamp =
    parts.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : dateBR.replace(/\D/g, '');
  const sessionNum = Math.max(1, Math.trunc(cashSessionSequence) || 1);
  const sessionTag = `C${String(sessionNum).padStart(2, '0')}`;
  return `${dateStamp}-${sessionTag}-${orderCode}`;
}
