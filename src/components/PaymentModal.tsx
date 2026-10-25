import React from 'react';
import { useStore } from '../store';
import { paymentMethods } from '../config/paymentMethods';
import { formatBRL } from '../utils/formatters';

interface PaymentMethodStyle {
  icon: string;
  borderColor: string;
  hoverBorder: string;
  bgDefault: string;
  hoverBg: string;
  iconBg: string;
}

const METHOD_STYLES: Record<string, PaymentMethodStyle> = {
  Pix: {
    icon: 'fa-brands fa-pix',
    borderColor: 'border-emerald-200',
    hoverBorder: 'hover:border-emerald-500',
    bgDefault: 'bg-emerald-50/40',
    hoverBg: 'hover:bg-emerald-50',
    iconBg: 'bg-emerald-500 text-white'
  },
  Dinheiro: {
    icon: 'fa-solid fa-money-bill-wave',
    borderColor: 'border-green-200',
    hoverBorder: 'hover:border-green-500',
    bgDefault: 'bg-green-50/40',
    hoverBg: 'hover:bg-green-50',
    iconBg: 'bg-green-600 text-white'
  },
  'Cartão de Débito': {
    icon: 'fa-solid fa-credit-card',
    borderColor: 'border-sky-200',
    hoverBorder: 'hover:border-sky-500',
    bgDefault: 'bg-sky-50/40',
    hoverBg: 'hover:bg-sky-50',
    iconBg: 'bg-sky-600 text-white'
  },
  'Cartão de Crédito': {
    icon: 'fa-solid fa-credit-card',
    borderColor: 'border-indigo-200',
    hoverBorder: 'hover:border-indigo-500',
    bgDefault: 'bg-indigo-50/40',
    hoverBg: 'hover:bg-indigo-50',
    iconBg: 'bg-indigo-600 text-white'
  }
};

const DEFAULT_STYLE: PaymentMethodStyle = {
  icon: 'fa-solid fa-cash-register',
  borderColor: 'border-gray-200',
  hoverBorder: 'hover:border-acai-500',
  bgDefault: 'bg-gray-50/50',
  hoverBg: 'hover:bg-gray-100',
  iconBg: 'bg-acai-700 text-white'
};

export const PaymentModal: React.FC = () => {
  const paymentModalOrderId = useStore((state) => state.paymentModalOrderId);
  const orders = useStore((state) => state.orders);
  const activeModalOrderId = useStore((state) => state.activeModalOrderId);
  const isModalEditing = useStore((state) => state.isModalEditing);
  const closePaymentModal = useStore((state) => state.closePaymentModal);
  const markOrderAsPaid = useStore((state) => state.markOrderAsPaid);
  const markActiveModalAsPaid = useStore((state) => state.markActiveModalAsPaid);

  if (paymentModalOrderId === null) return null;

  const order = orders.find((o) => o.id === paymentModalOrderId);
  if (!order) return null;

  const handleSelectPaymentMethod = (methodName: string) => {
    if (activeModalOrderId === order.id && isModalEditing) {
      markActiveModalAsPaid(methodName);
    } else {
      markOrderAsPaid(order.id, methodName);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) closePaymentModal();
      }}
      className="fixed inset-0 z-[60] bg-acai-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
    >
      <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-acai-100 overflow-hidden flex flex-col my-auto">
        {/* Cabeçalho Limpo e de Alto Contraste */}
        <div className="bg-white border-b border-gray-200 px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-400 text-acai-900 flex items-center justify-center shadow-xs font-extrabold text-xl">
              <i className="fa-solid fa-cash-register"></i>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-xl font-extrabold text-acai-900 tracking-tight">
                  Receber Pagamento
                </h3>
                <span className="font-mono text-xs font-extrabold bg-amber-300 text-acai-950 px-2.5 py-0.5 rounded-lg shadow-xs">
                  {order.code}
                </span>
              </div>
              <p className="text-xs text-gray-500 font-medium mt-0.5">
                Escolha a forma de pagamento do cliente
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closePaymentModal}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-900 flex items-center justify-center transition cursor-pointer"
            title="Fechar modal"
          >
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        {/* Resumo do Total a Pagar */}
        <div className="bg-gradient-to-br from-acai-50 via-amber-50/40 to-white px-6 py-4 border-b border-acai-100 flex items-center justify-between gap-4">
          <div>
            <span className="text-[11px] uppercase font-extrabold text-acai-800 tracking-wider block">
              Total a Pagar
            </span>
            <span className="text-xs text-gray-500 font-medium">
              {order.items.length} {order.items.length === 1 ? 'item na comanda' : 'itens na comanda'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-3xl font-extrabold font-mono text-acai-900 tracking-tight">
              {formatBRL(order.total)}
            </span>
          </div>
        </div>

        {/* Lista de Formas de Pagamento (sem exibir taxas) */}
        <div className="p-6 space-y-3">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            Selecione uma opção para confirmar o pagamento:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {paymentMethods.map((method) => {
              const style = METHOD_STYLES[method.name] || DEFAULT_STYLE;
              return (
                <button
                  key={method.name}
                  type="button"
                  onClick={() => handleSelectPaymentMethod(method.name)}
                  className={`group relative flex items-center p-4 rounded-2xl border-2 ${style.borderColor} ${style.hoverBorder} ${style.bgDefault} ${style.hoverBg} transition-all duration-150 cursor-pointer text-left hover:scale-[1.01] active:scale-[0.98] shadow-xs hover:shadow-md`}
                >
                  <div className="flex items-center gap-3.5 w-full">
                    <div
                      className={`w-11 h-11 rounded-xl ${style.iconBg} flex items-center justify-center text-base shadow-xs transition group-hover:scale-105 shrink-0`}
                    >
                      <i className={style.icon}></i>
                    </div>
                    <span className="text-sm font-extrabold text-gray-900 group-hover:text-acai-900 leading-tight">
                      {method.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rodapé com Botão Cancelar */}
        <div className="bg-gray-50 px-6 py-3.5 border-t border-gray-200 flex justify-end">
          <button
            type="button"
            onClick={closePaymentModal}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};
