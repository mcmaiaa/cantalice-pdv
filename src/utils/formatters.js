/**
 * Utilitários de formatação e cálculo monetário
 */

export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatBRL(value) {
  return roundCurrency(value).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

export function formatOrderCode(num) {
  return '#' + String(num).padStart(3, '0');
}

export function getCurrentBRDateTime() {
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

export function generateUid() {
  return 'item-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
}

export function calculateSelfServiceValue(weightGrams, pricePerKg) {
  const weightKg = weightGrams / 1000;
  return roundCurrency(weightKg * pricePerKg);
}

// Aliases de compatibilidade
export const formatCurrency = formatBRL;
export const padOrderNumber = formatOrderCode;
export const getNowBR = getCurrentBRDateTime;
