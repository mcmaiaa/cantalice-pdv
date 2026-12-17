import React from 'react';
import { useStore } from '../store';
import { formatBRL } from '../utils/formatters';

export const OrderDetailsModal: React.FC = () => {
  const activeModalOrderId = useStore((state) => state.activeModalOrderId);
  const orders = useStore((state) => state.orders);
  const closeOrderModal = useStore((state) => state.closeOrderModal);
  const startEditingOrder = useStore((state) => state.startEditingOrder);
  const openPaymentModal = useStore((state) => state.openPaymentModal);
  const revertOrderPayment = useStore((state) => state.revertOrderPayment);
  const openConfirmModal = useStore((state) => state.openConfirmModal);
  const printWeightItem = useStore((state) => state.printWeightItem);
  const printSavedOrder = useStore((state) => state.printSavedOrder);
  const isPrinting = useStore((state) => state.isPrinting);

  if (!activeModalOrderId) return null;

  const order = orders.find((o) => o.id === activeModalOrderId);
  if (!order) return null;

  const isPending = order.status === 'PENDING';

  const handleRevert = () => {
    openConfirmModal({
      title: `Reverter Pagamento ${order.code}?`,
      message: `O status do pedido ${order.code} retornará para "Pendente" e a forma de pagamento registrada será desfeita. Deseja continuar?`,
      confirmText: 'Sim, reverter',
      cancelText: 'Manter pago',
      variant: 'warning',
      onConfirm: () => revertOrderPayment(order.id)
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) closeOrderModal();
      }}
      className="fixed inset-0 z-50 bg-acai-950/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fade-in"
    >
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border border-acai-100 overflow-hidden flex flex-col max-h-[90vh] my-auto">
        {/* Cabeçalho do Modal */}
        <div className="bg-gradient-to-r from-acai-900 to-acai-800 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-300 text-acai-950 flex items-center justify-center font-mono font-extrabold text-lg shadow">
              <span>{order.code}</span>
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-extrabold">Pedido {order.code}</h2>
                {isPending ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-400 text-acai-950">
                    <span className="w-2 h-2 rounded-full bg-acai-950 animate-pulse"></span>
                    Pendente
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-400 text-emerald-950">
                    <i className="fa-solid fa-check"></i>
                    Pago
                  </span>
                )}
              </div>
              <p className="text-xs text-acai-200 flex items-center gap-1.5 mt-0.5">
                <i className="fa-regular fa-calendar"></i>
                <span>Registrado em {order.date} às {order.time}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeOrderModal}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            title="Fechar modal"
          >
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        {/* Corpo do Modal (Rolável) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Tabela de Itens */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-acai-900 flex items-center gap-2">
                <i className="fa-solid fa-list-check text-acai-600"></i>
                <span>Itens da comanda</span>
              </h3>
              <span className="text-xs font-semibold text-gray-500">
                {order.items.length} {order.items.length === 1 ? 'linha na comanda' : 'linhas na comanda'}
              </span>
            </div>

            <div className="border border-gray-200 rounded-2xl overflow-hidden bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-acai-50/80 border-b border-gray-200 text-[11px] font-extrabold uppercase tracking-wider text-acai-900">
                    <th className="py-3 px-4">Produto</th>
                    <th className="py-3 px-4 text-center">Qtd / Peso</th>
                    <th className="py-3 px-4 text-right">Preço Unit. / Kg</th>
                    <th className="py-3 px-4 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {order.items.map((item) => (
                    <tr key={item.uid} className="hover:bg-gray-50/80">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                              item.type === 'SELF_SERVICE'
                                ? 'bg-acai-100 text-acai-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            <i
                              className={`fa-solid ${
                                item.type === 'SELF_SERVICE' ? 'fa-scale-balanced' : 'fa-tag'
                              }`}
                            ></i>
                          </span>
                          <div>
                            <span className="font-bold text-gray-900 block">{item.name}</span>
                            <span className="text-[11px] text-gray-500">
                              {item.type === 'SELF_SERVICE'
                                ? 'Porção pesada na balança'
                                : 'Produto de preço fixo'}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {item.type === 'SELF_SERVICE' ? (
                          <span className="font-mono font-bold text-acai-900 bg-acai-50 px-2.5 py-1 rounded-lg">
                            {item.weightGrams} g
                          </span>
                        ) : (
                          <span className="font-mono font-bold text-gray-800">
                            {item.quantity} un.
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono text-xs text-gray-600">
                        {item.type === 'SELF_SERVICE'
                          ? `${formatBRL(item.pricePerKg)} /kg`
                          : `${formatBRL(item.unitPrice)} un.`}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-extrabold text-acai-900">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span>{formatBRL(item.subtotal)}</span>
                          {item.type === 'SELF_SERVICE' && (
                            <button
                              type="button"
                              disabled={isPrinting}
                              onClick={() => void printWeightItem(item, order.code)}
                              className="w-7 h-7 rounded-lg text-acai-700 hover:text-white hover:bg-acai-700 flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                              title="Reimprimir ticket de peso"
                              aria-label="Reimprimir ticket de peso"
                            >
                              <i className="fa-solid fa-print text-xs"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Resumo do Valor Total */}
          <div className="bg-acai-50 border border-acai-200/80 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs uppercase tracking-wider font-bold text-acai-700 block">
                Total consolidado da comanda
              </span>
              <p className="text-xs text-gray-500 mt-0.5">
                Soma de todos os itens de preço fixo e porções no peso
              </p>
            </div>
            <div className="text-right">
              <span className="text-3xl font-extrabold font-mono text-acai-900">
                {formatBRL(order.total)}
              </span>
            </div>
          </div>
        </div>

        {/* Rodapé de Ações do Modal com Largura Total */}
        <div className="bg-gray-50 border-t border-gray-200 px-6 py-4">
          <div className="w-full flex flex-col gap-3">
            {/* Status do Pagamento (quando Pago) */}
            {!isPending && (
              <div className="w-full bg-emerald-50 border border-emerald-300 text-emerald-950 font-bold px-4 py-3 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-xs text-center">
                <i className="fa-solid fa-circle-check text-emerald-600 text-base"></i>
                <span>Pagamento confirmado ({order.paymentMethod || 'Pix'})</span>
              </div>
            )}

            {/* Grade de Botões Ocupando Todo o Card */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                disabled={isPrinting}
                onClick={() => void printSavedOrder(order.id)}
                className="w-full bg-amber-100 hover:bg-amber-200 active:scale-[0.98] text-acai-950 border border-amber-300 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-60"
              >
                <i className="fa-solid fa-print"></i>
                <span>Imprimir comanda</span>
              </button>

              <button
                type="button"
                onClick={() => startEditingOrder(order.id)}
                className="w-full bg-acai-50 hover:bg-acai-100 active:scale-[0.98] text-acai-900 border border-acai-300 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
              >
                <i className="fa-solid fa-pen-to-square"></i>
                <span>Editar pedido</span>
              </button>

              {isPending ? (
                <button
                  type="button"
                  onClick={() => openPaymentModal(order.id)}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-md"
                >
                  <i className="fa-solid fa-cash-register"></i>
                  <span>Marcar como pago</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRevert}
                  className="w-full bg-red-50 hover:bg-red-600 active:scale-[0.98] text-red-700 hover:text-white border border-red-200 hover:border-red-600 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                  title="Reverter pagamento para pendente"
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>Reverter pagamento</span>
                </button>
              )}

              <button
                type="button"
                onClick={closeOrderModal}
                className="w-full bg-gray-100 hover:bg-gray-200 active:scale-[0.98] text-gray-700 border border-gray-200 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>Fechar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
