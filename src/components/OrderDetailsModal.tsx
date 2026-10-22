import React, { useState } from 'react';
import { useStore } from '../store';
import { formatBRL, calculateSelfServiceValue, roundCurrency } from '../utils/formatters';
import { paymentMethods } from '../config/paymentMethods';

export const OrderDetailsModal: React.FC = () => {
  const activeModalOrderId = useStore((state) => state.activeModalOrderId);
  const orders = useStore((state) => state.orders);
  const products = useStore((state) => state.products);
  const isModalEditing = useStore((state) => state.isModalEditing);
  const modalDraftItems = useStore((state) => state.modalDraftItems);
  const currentPricePerKg = useStore((state) => state.currentPricePerKg);

  const closeOrderModal = useStore((state) => state.closeOrderModal);
  const enterModalEdit = useStore((state) => state.enterModalEdit);
  const cancelModalEdit = useStore((state) => state.cancelModalEdit);
  const saveModalChanges = useStore((state) => state.saveModalChanges);
  const markActiveModalAsPaid = useStore((state) => state.markActiveModalAsPaid);

  const modalAdjustFixedQty = useStore((state) => state.modalAdjustFixedQty);
  const modalAdjustWeight = useStore((state) => state.modalAdjustWeight);
  const modalSetWeight = useStore((state) => state.modalSetWeight);
  const modalRemoveItem = useStore((state) => state.modalRemoveItem);
  const modalAddSelfService = useStore((state) => state.modalAddSelfService);
  const modalAddFixed = useStore((state) => state.modalAddFixed);

  // Estados locais para adição de novos itens na edição
  const [newSelfServiceWeight, setNewSelfServiceWeight] = useState(300);
  const [selectedFixedProductId, setSelectedFixedProductId] = useState(products[0]?.id || '');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(paymentMethods[0].name);

  if (!activeModalOrderId) return null;

  const order = orders.find((o) => o.id === activeModalOrderId);
  if (!order) return null;

  const itemsToDisplay = isModalEditing ? modalDraftItems : order.items;
  const isPending = order.status === 'PENDING';

  const calculatedTotal = roundCurrency(
    itemsToDisplay.reduce((acc, item) => acc + item.subtotal, 0)
  );

  const handleClose = () => {
    if (isModalEditing) {
      const confirmDiscard = window.confirm(
        'Você fez alterações na comanda que ainda não foram salvas. Deseja descartar as alterações e fechar?'
      );
      if (!confirmDiscard) return;
    }
    closeOrderModal();
  };

  const handleAddSelfService = () => {
    if (newSelfServiceWeight <= 0) return;
    modalAddSelfService(newSelfServiceWeight);
  };

  const handleAddFixed = () => {
    modalAddFixed(selectedFixedProductId);
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-50 bg-acai-950/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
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
            onClick={handleClose}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            title="Fechar modal"
          >
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        {/* Aviso de Edição Ativa */}
        {isModalEditing && (
          <div className="bg-amber-100 border-b border-amber-300 px-6 py-2.5 flex items-center justify-between text-xs text-amber-950 font-semibold">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-pen-to-square text-amber-700"></i>
              <span>Modo de edição ativo: altere quantidades, ajuste o peso do self-service, adicione ou remova itens antes de salvar.</span>
            </div>
            <span className="font-mono uppercase tracking-wider bg-amber-300/80 px-2 py-0.5 rounded text-[11px] font-bold">
              Editando comanda
            </span>
          </div>
        )}

        {/* Corpo do Modal (Rolável) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isModalEditing && itemsToDisplay.length === 0 && (
            <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-4 flex items-start gap-3 text-sm">
              <i className="fa-solid fa-circle-exclamation text-red-600 text-lg mt-0.5"></i>
              <div>
                <p className="font-bold">Um pedido não pode ficar sem itens.</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Adicione pelo menos um produto abaixo ou clique em "Cancelar edição" para restaurar os itens originais.
                </p>
              </div>
            </div>
          )}

          {/* Tabela de Itens */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-acai-900 flex items-center gap-2">
                <i className="fa-solid fa-list-check text-acai-600"></i>
                <span>Itens da comanda</span>
              </h3>
              <span className="text-xs font-semibold text-gray-500">
                {itemsToDisplay.length} {itemsToDisplay.length === 1 ? 'linha na comanda' : 'linhas na comanda'}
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
                    <th className="py-3 px-4 text-center w-24">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {itemsToDisplay.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-gray-400 text-sm">
                        Nenhum item na comanda. Adicione pelo menos um item abaixo para salvar.
                      </td>
                    </tr>
                  ) : (
                    itemsToDisplay.map((item) => (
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
                            isModalEditing ? (
                              <div className="inline-flex items-center gap-1 bg-acai-50 border border-acai-200 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  onClick={() => modalAdjustWeight(item.uid, -50)}
                                  className="w-6 h-6 rounded bg-white hover:bg-gray-100 text-acai-900 font-bold text-xs cursor-pointer"
                                >
                                  -50
                                </button>
                                <input
                                  type="number"
                                  min="20"
                                  max="5000"
                                  step="10"
                                  value={item.weightGrams}
                                  onChange={(e) => modalSetWeight(item.uid, Number(e.target.value) || 0)}
                                  className="w-16 text-center font-mono font-bold text-xs bg-white border border-gray-200 rounded py-1"
                                />
                                <span className="text-xs font-mono text-gray-600">g</span>
                                <button
                                  type="button"
                                  onClick={() => modalAdjustWeight(item.uid, 50)}
                                  className="w-6 h-6 rounded bg-white hover:bg-gray-100 text-acai-900 font-bold text-xs cursor-pointer"
                                >
                                  +50
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono font-bold text-acai-900 bg-acai-50 px-2.5 py-1 rounded-lg">
                                {item.weightGrams} g
                              </span>
                            )
                          ) : isModalEditing ? (
                            <div className="inline-flex items-center gap-1.5 bg-gray-100 border border-gray-200 rounded-lg p-1">
                              <button
                                type="button"
                                onClick={() => modalAdjustFixedQty(item.uid, -1)}
                                className="w-6 h-6 rounded bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs cursor-pointer"
                              >
                                -
                              </button>
                              <span className="font-mono font-extrabold text-xs px-2">
                                {item.quantity} un.
                              </span>
                              <button
                                type="button"
                                onClick={() => modalAdjustFixedQty(item.uid, 1)}
                                className="w-6 h-6 rounded bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs cursor-pointer"
                              >
                                +
                              </button>
                            </div>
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
                          {formatBRL(item.subtotal)}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          {isModalEditing ? (
                            <button
                              type="button"
                              onClick={() => modalRemoveItem(item.uid)}
                              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center mx-auto transition cursor-pointer"
                              title="Remover item"
                            >
                              <i className="fa-regular fa-trash-can"></i>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={enterModalEdit}
                              className="text-xs font-bold text-acai-700 hover:text-acai-900 underline cursor-pointer"
                            >
                              Alterar
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Painel para Adicionar Novos Itens (Modo Edição) */}
          {isModalEditing && (
            <div className="bg-acai-50/70 border border-acai-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-acai-900 flex items-center gap-2">
                  <i className="fa-solid fa-cart-plus text-acai-700"></i>
                  <span>Adicionar novo item a este pedido</span>
                </h4>
                <span className="text-xs text-gray-500">O total é recalculado imediatamente</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Adicionar Self-Service */}
                <div className="bg-white p-4 rounded-xl border border-acai-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-acai-800">
                      Nova porção Self-service
                    </span>
                    <span className="text-xs font-mono text-gray-500">
                      {formatBRL(currentPricePerKg)}/kg
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="50"
                        max="5000"
                        step="25"
                        value={newSelfServiceWeight}
                        onChange={(e) => setNewSelfServiceWeight(Number(e.target.value) || 0)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono font-bold focus:outline-none focus:border-acai-600"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                        g
                      </span>
                    </div>
                    <span className="font-mono font-bold text-sm text-acai-800 min-w-[78px] text-right">
                      {formatBRL(calculateSelfServiceValue(newSelfServiceWeight, currentPricePerKg))}
                    </span>
                    <button
                      type="button"
                      onClick={handleAddSelfService}
                      className="bg-acai-700 hover:bg-acai-800 text-white font-bold px-3.5 py-2 rounded-lg text-xs transition cursor-pointer shrink-0"
                    >
                      + Incluir
                    </button>
                  </div>
                </div>

                {/* Adicionar Produto Fixo */}
                <div className="bg-white p-4 rounded-xl border border-acai-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-acai-800">
                      Adicionar produto fixo
                    </span>
                    <span className="text-xs text-gray-400">Cardápio</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedFixedProductId}
                      onChange={(e) => setSelectedFixedProductId(e.target.value)}
                      className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-acai-600 bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatBRL(p.price)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddFixed}
                      className="bg-acai-700 hover:bg-acai-800 text-white font-bold px-3.5 py-2 rounded-lg text-xs transition cursor-pointer shrink-0"
                    >
                      + Incluir
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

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
                {formatBRL(calculatedTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Rodapé de Ações do Modal */}
        <div className="bg-gray-50 border-t border-gray-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {!isModalEditing ? (
              <button
                type="button"
                onClick={enterModalEdit}
                className="bg-white hover:bg-acai-50 text-acai-800 border border-acai-300 font-bold px-4 py-2.5 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer shadow-sm"
              >
                <i className="fa-solid fa-pen-to-square"></i>
                <span>Editar pedido</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={itemsToDisplay.length === 0}
                  onClick={saveModalChanges}
                  className="bg-acai-700 hover:bg-acai-800 text-white font-extrabold px-5 py-2.5 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <i className="fa-solid fa-floppy-disk"></i>
                  <span>Salvar alterações</span>
                </button>
                <button
                  type="button"
                  onClick={cancelModalEdit}
                  className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 font-bold px-4 py-2.5 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer"
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>Cancelar edição</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {isPending ? (
              <div className="flex items-center gap-2">
                <select
                  value={selectedPaymentMethod}
                  onChange={(e) => setSelectedPaymentMethod(e.target.value)}
                  className="border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white text-gray-700 focus:outline-none focus:border-acai-600"
                >
                  {paymentMethods.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} ({m.fee.toFixed(1).replace('.', ',')}%)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => markActiveModalAsPaid(selectedPaymentMethod)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-5 py-2.5 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer shadow-md"
                >
                  <i className="fa-solid fa-cash-register"></i>
                  <span>Marcar como pago</span>
                </button>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-2">
                <i className="fa-solid fa-circle-check text-emerald-600"></i>
                <span>Pagamento confirmado ({order.paymentMethod || 'Pix'})</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold px-4 py-2.5 rounded-xl text-sm transition cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
