import React from 'react';
import { Order } from '../types';
import { formatBRL } from '../utils/formatters';
import { useStore } from '../store';

interface OrderCardProps {
  order: Order;
}

export const OrderCard: React.FC<OrderCardProps> = ({ order }) => {
  const openOrderModal = useStore((state) => state.openOrderModal);
  const openPaymentModal = useStore((state) => state.openPaymentModal);
  const printSavedOrder = useStore((state) => state.printSavedOrder);
  const isPrinting = useStore((state) => state.isPrinting);

  const isPending = order.status === 'PENDING';
  const maxVisibleItems = 3;
  const visibleItems = order.items.slice(0, maxVisibleItems);
  const remainingCount = order.items.length - visibleItems.length;

  return (
    <article
      onClick={() => openOrderModal(order.id)}
      className={`postit-card ${
        isPending
          ? 'bg-postit-bg hover:bg-postit-hover border-postit-border'
          : 'bg-postit-paid hover:bg-postit-bg border-amber-200'
      } border-2 rounded-2xl p-5 flex flex-col justify-between min-h-[290px] shadow-sm cursor-pointer relative group`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-amber-300/80">
          <div className="flex items-center gap-1.5 bg-amber-300/60 text-acai-950 px-2.5 py-1 rounded-lg font-mono text-xs font-bold">
            <i className="fa-regular fa-clock text-acai-800"></i>
            <span>{order.date} • {order.time}</span>
          </div>

          {isPending ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-900 border border-amber-500/40">
              <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse"></span>
              Pendente
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
              <i className="fa-solid fa-check text-emerald-600"></i>
              Pago
            </span>
          )}
        </div>

        <div className="flex items-baseline justify-between mt-3 mb-2">
          <h3 className="text-lg font-extrabold text-acai-950 tracking-tight">
            Pedido {order.code}
          </h3>
          <span className="text-[11px] font-bold text-acai-700 group-hover:text-acai-900 flex items-center gap-1 transition">
            <span>Ver detalhes</span>
            <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
          </span>
        </div>

        <ul className="bg-white/65 rounded-xl px-3 py-2 border border-amber-300/50 space-y-0.5 my-2">
          {visibleItems.map((item) => (
            <li
              key={item.uid}
              className="flex items-center justify-between text-xs text-gray-800 py-1 border-b border-amber-300/60 last:border-b-0"
            >
              {item.type === 'SELF_SERVICE' ? (
                <span className="font-semibold truncate pr-2 flex items-center gap-1.5">
                  <i className="fa-solid fa-scale-balanced text-acai-700 text-[11px]"></i>
                  {item.name} <strong className="font-mono text-acai-900">({item.weightGrams} g)</strong>
                </span>
              ) : (
                <span className="font-medium truncate pr-2">
                  <strong className="font-extrabold text-acai-900">{item.quantity}x</strong> {item.name}
                </span>
              )}
              <span className="font-mono font-bold text-gray-900 shrink-0">
                {formatBRL(item.subtotal)}
              </span>
            </li>
          ))}
          {remainingCount > 0 && (
            <li className="text-[11px] font-bold text-acai-800 pt-1">
              + {remainingCount} {remainingCount === 1 ? 'outro item' : 'outros itens'} na comanda...
            </li>
          )}
        </ul>
      </div>

      <div className="pt-3 border-t border-amber-300/80">
        <div className="flex items-baseline justify-between mb-3">
          <span className="text-xs font-extrabold uppercase tracking-wider text-acai-800">
            Total
          </span>
          <span className="text-xl font-extrabold font-mono text-acai-950">
            {formatBRL(order.total)}
          </span>
        </div>

        <div className="space-y-2">
          {isPending ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openPaymentModal(order.id);
              }}
              className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              <i className="fa-solid fa-cash-register"></i>
              <span>Marcar como pago</span>
            </button>
          ) : (
            <div className="w-full bg-emerald-600/10 border border-emerald-500/30 text-emerald-900 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 select-none">
              <i className="fa-solid fa-circle-check text-emerald-600"></i>
              <span className="truncate">Pagamento confirmado ({order.paymentMethod || 'Pix'})</span>
            </div>
          )}

          <button
            type="button"
            disabled={isPrinting}
            onClick={(e) => {
              e.stopPropagation();
              void printSavedOrder(order.id);
            }}
            className={`w-full bg-white/85 hover:bg-white text-acai-900 border ${
              isPending ? 'border-amber-400/70' : 'border-amber-300'
            } font-bold py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60`}
          >
            <i className="fa-solid fa-print"></i>
            <span>Imprimir comanda</span>
          </button>
        </div>
      </div>
    </article>
  );
};
