import { PaymentMethodOption } from '../types';

export const paymentMethods: PaymentMethodOption[] = [
  { name: 'Pix', fee: 0.0 },
  { name: 'Dinheiro', fee: 0.0 },
  { name: 'Cartão de Débito', fee: 1.5 },
  { name: 'Cartão de Crédito', fee: 3.2 }
];

export function getPaymentMethodByName(name: string): PaymentMethodOption {
  return paymentMethods.find((method) => method.name === name) || paymentMethods[0];
}
