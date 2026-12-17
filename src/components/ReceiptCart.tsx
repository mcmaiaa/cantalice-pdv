import React from 'react';
import { useStore } from '../store';
import { formatBRL, formatOrderCode, getCurrentBRDateTime } from '../utils/formatters';

export const ReceiptCart: React.FC = () => {
  const currentComandaItems = useStore((state) => state.currentComandaItems);
  const nextOrderSequence = useStore((state) => state.nextOrderSequence);
  const orders = useStore((state) => state.orders);
  const editingOrderId = useStore((state) => state.editingOrderId);
  const saveEditingOrder = useStore((state) => state.saveEditingOrder);
  const requestLeaveComanda = useStore((state) => state.requestLeaveComanda);
  const updateComandaFixedQuantity = useStore((state) => state.updateComandaFixedQuantity);
  const removeComandaItem = useStore((state) => state.removeComandaItem);
  const clearComandaItems = useStore((state) => state.clearComandaItems);
  const finalizeNewOrder = useStore((state) => state.finalizeNewOrder);
  const openConfirmModal = useStore((state) => state.openConfirmModal);
  const printWeightItem = useStore((state) => state.printWeightItem);
  const printCurrentComanda = useStore((state) => state.printCurrentComanda);
  const isPrinting = useStore((state) => state.isPrinting);

  const { date, time } = getCurrentBRDateTime();
  const editingOrder = orders.find((o) => o.id === editingOrderId);
  const displayCode = editingOrder ? editingOrder.code : formatOrderCode(nextOrderSequence);

  const totalCount = currentComandaItems.reduce(
    (acc, item) => acc + (item.type === 'FIXED' ? item.quantity : 1),
    0
  );
  const grandTotal = currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0);

  const handleClear = () => {
    if (currentComandaItems.length === 0) return;
    openConfirmModal({
      title: 'Limpar todos os itens?',
      message: 'Deseja realmente remover todos os itens adicionados a esta comanda?',
      confirmText: 'Limpar comanda',
      cancelText: 'Cancelar',
      variant: 'danger',
      onConfirm: () => clearComandaItems()
    });
  };

  return (
    <section className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24 flex flex-col max-h-[calc(100vh-7.5rem)]">
      <div className="receipt-card rounded-2xl shadow-lg border border-acai-200/80 flex flex-col overflow-hidden flex-1">
        {/* Topo da Comanda */}
        <div className="bg-acai-50/90 border-b-2 border-dashed border-acai-200 px-6 py-4">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-file-invoice text-acai-700"></i>
              <h2 className="text-lg font-extrabold text-acai-900 uppercase tracking-tight">
                Comanda do pedido
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              {editingOrder && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-400 text-acai-950">
                  Editando
                </span>
              )}
              <span className="font-mono font-bold text-sm bg-acai-900 text-amber-300 px-2.5 py-0.5 rounded-md">
                {displayCode}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Açaíteria Cantalice • Balcão 01</span>
            <span className="font-mono">{date} • {time}</span>
          </div>
        </div>

        {/* Lista Central de Itens da Comanda */}
        <div className="flex-1 overflow-y-auto px-5 py-4 divide-y divide-gray-100 min-h-[260px] max-h-[380px]">
          {currentComandaItems.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center px-4 text-gray-400">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center mb-3 text-gray-400">
                <i className="fa-solid fa-basket-shopping text-xl"></i>
              </div>
              <p className="text-sm font-bold text-gray-600">Comanda vazia</p>
              <p className="text-xs text-gray-400 mt-1">
                Pese uma porção de açaí no self-service ou clique em "Adicionar" nos produtos ao lado.
              </p>
            </div>
          ) : (
            currentComandaItems.map((item) => (
              <div key={item.uid} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {item.type === 'SELF_SERVICE' ? (
                      <span className="bg-acai-100 text-acai-800 text-[10px] font-extrabold px-2 py-0.5 rounded uppercase">
                        Peso
                      </span>
                    ) : (
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded uppercase">
                        Fixo
                      </span>
                    )}
                    <h4 className="font-bold text-gray-900 text-sm truncate">{item.name}</h4>
                  </div>
                  <p className="text-xs text-gray-500 font-mono mt-0.5">
                    {item.type === 'SELF_SERVICE' ? (
                      <>
                        <strong>{item.weightGrams} g</strong> × {formatBRL(item.pricePerKg)}/kg
                      </>
                    ) : (
                      <>{formatBRL(item.unitPrice)} un.</>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {item.type === 'FIXED' && (
                    <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5 border border-gray-200">
                      <button
                        type="button"
                        onClick={() => updateComandaFixedQuantity(item.uid, -1)}
                        className="w-6 h-6 rounded bg-white hover:bg-gray-200 text-gray-700 font-bold flex items-center justify-center text-xs cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono font-bold text-xs px-1 text-gray-800">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateComandaFixedQuantity(item.uid, 1)}
                        className="w-6 h-6 rounded bg-white hover:bg-gray-200 text-gray-700 font-bold flex items-center justify-center text-xs cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}

                  <span className="font-mono font-extrabold text-sm text-acai-900">
                    {formatBRL(item.subtotal)}
                  </span>

                  {item.type === 'SELF_SERVICE' && (
                    <button
                      type="button"
                      disabled={isPrinting}
                      onClick={() => void printWeightItem(item, displayCode)}
                      className="w-7 h-7 rounded-lg text-acai-700 hover:text-white hover:bg-acai-700 flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                      title="Reimprimir ticket de peso"
                      aria-label="Reimprimir ticket de peso"
                    >
                      <i className="fa-solid fa-print text-xs"></i>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => removeComandaItem(item.uid)}
                    className="w-7 h-7 rounded-lg text-red-500 hover:text-white hover:bg-red-600 flex items-center justify-center transition cursor-pointer"
                    title="Remover item"
                  >
                    <i className="fa-regular fa-trash-can text-xs"></i>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Rodapé da Comanda (Totais + Ações) */}
        <div className="bg-gray-50 border-t-2 border-dashed border-gray-200 px-6 py-4 space-y-4">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Quantidade de itens / porções:</span>
              <span className="font-bold text-gray-800">{totalCount} itens</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Subtotal dos itens:</span>
              <span className="font-mono font-semibold text-gray-800">{formatBRL(grandTotal)}</span>
            </div>
            <div className="pt-2 border-t border-gray-200 flex items-baseline justify-between">
              <span className="text-base font-extrabold text-acai-900">Valor total do pedido</span>
              <span className="text-2xl font-extrabold text-acai-800 font-mono">
                {formatBRL(grandTotal)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {editingOrder ? (
              <button
                type="button"
                disabled={currentComandaItems.length === 0}
                onClick={() => saveEditingOrder()}
                className="w-full py-4 px-5 rounded-xl font-extrabold text-base flex items-center justify-center gap-2.5 transition shadow-lg shadow-emerald-600/25 active:scale-[0.98] cursor-pointer disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed disabled:shadow-none bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <i className="fa-solid fa-floppy-disk"></i>
                <span>Salvar alterações</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={currentComandaItems.length === 0}
                onClick={() => finalizeNewOrder()}
                className="w-full py-4 px-5 rounded-xl font-extrabold text-base flex items-center justify-center gap-2.5 transition shadow-lg shadow-emerald-600/25 active:scale-[0.98] cursor-pointer disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed disabled:shadow-none bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <i className="fa-solid fa-floppy-disk"></i>
                <span>Salvar pedido</span>
              </button>
            )}

            <button
              type="button"
              disabled={currentComandaItems.length === 0 || isPrinting}
              onClick={() => void printCurrentComanda()}
              className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-acai-50 hover:bg-acai-100 text-acai-900 border border-acai-200 transition active:scale-[0.98] cursor-pointer disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <i className="fa-solid fa-print"></i>
              <span>Imprimir comanda</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={currentComandaItems.length === 0}
                onClick={handleClear}
                className="py-2.5 px-3 rounded-xl font-bold text-xs bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 hover:border-red-600 transition active:scale-[0.98] cursor-pointer disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <i className="fa-regular fa-trash-can"></i>
                <span>Limpar comanda</span>
              </button>

              <button
                type="button"
                onClick={requestLeaveComanda}
                className="py-2.5 px-3 rounded-xl font-bold text-xs bg-white hover:bg-red-50 text-red-700 border border-red-200 hover:border-red-300 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <i className="fa-solid fa-xmark"></i>
                <span>{editingOrder ? 'Cancelar edição' : 'Cancelar pedido'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="receipt-zig-bottom"></div>
      </div>
    </section>
  );
};
