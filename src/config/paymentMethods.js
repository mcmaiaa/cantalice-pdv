/**
 * Formas de pagamento e respectivas taxas (%) sincronizadas com a aba "Taxas_Metas" da Planilha
 */

export const paymentMethods = [
  { name: 'Pix', fee: 0.0 },
  { name: 'Dinheiro', fee: 0.0 },
  { name: 'Cartão de Débito', fee: 1.5 },
  { name: 'Cartão de Crédito à Vista', fee: 3.2 },
  { name: 'Cartão de Crédito 2x-3x', fee: 4.5 },
  { name: 'iFood / Delivery App', fee: 12.0 },
  { name: 'Outros / Voucher', fee: 2.0 }
];

/**
 * Retorna o objeto da forma de pagamento pelo nome (ou Pix como padrão)
 * @param {string} name
 * @returns {{ name: string, fee: number }}
 */
export function getPaymentMethodByName(name) {
  return paymentMethods.find((method) => method.name === name) || paymentMethods[0];
}
