import React from 'react';
import { useStore } from '../store';
import { ReceiptCart } from '../components/ReceiptCart';
import { ScaleSimulator } from '../components/ScaleSimulator';
import { formatBRL } from '../utils/formatters';

export const NewOrderView: React.FC = () => {
  const addFixedProductToComanda = useStore((state) => state.addFixedProductToComanda);
  const products = useStore((state) => state.products);
  const currentComandaItems = useStore((state) => state.currentComandaItems);

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-[#F4F1F8]">
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Lado Esquerdo: Comanda Lateral Estilo Nota de Restaurante */}
        <ReceiptCart />

        {/* Lado Direito: Seleção de Produtos (Balança / Self-Service + Preço Fixo) */}
        <section className="lg:col-span-7 xl:col-span-8 space-y-7">
          {/* Seção A: Simulador de Balança Digital */}
          <ScaleSimulator />

          {/* Seção B: Produtos de Preço Fixo (Cardápio) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-extrabold text-acai-900">Outros produtos</h3>
                <p className="text-xs text-gray-500">
                  Itens com preço unitário fixo — clique em adicionar para incluir na comanda
                </p>
              </div>
              <span className="text-xs font-semibold text-acai-700 bg-acai-100 px-3 py-1 rounded-full">
                Preço fixo por unidade
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {products.map((prod) => {
                const comandaItem = currentComandaItems.find(
                  (i) => i.type === 'FIXED' && i.productId === prod.id
                );
                const qtyInComanda =
                  comandaItem && comandaItem.type === 'FIXED' ? comandaItem.quantity : 0;

                return (
                  <div
                    key={prod.id}
                    className={`bg-white rounded-2xl p-4 border shadow-sm hover:shadow-md transition flex flex-col justify-between gap-4 ${
                      qtyInComanda > 0
                        ? 'border-acai-400 ring-1 ring-acai-200'
                        : 'border-acai-100 hover:border-acai-300'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-2xl ${prod.colorClass} flex items-center justify-center shrink-0 text-xl shadow-inner`}
                      >
                        <i className={`fa-solid ${prod.icon}`}></i>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                            {prod.badge}
                          </span>
                          {qtyInComanda > 0 && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {qtyInComanda}x na comanda
                            </span>
                          )}
                        </div>
                        <h4 className="font-extrabold text-gray-900 text-sm mt-1 leading-snug">
                          {prod.name}
                        </h4>
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">
                          {prod.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                      <div>
                        <span className="text-[10px] uppercase text-gray-400 font-bold block">
                          Preço fixo
                        </span>
                        <span className="text-lg font-extrabold font-mono text-acai-900">
                          {formatBRL(prod.price)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => addFixedProductToComanda(prod.id)}
                        className="bg-acai-700 hover:bg-acai-800 active:scale-[0.97] text-white font-extrabold px-4 py-2.5 rounded-xl text-sm shadow-sm flex items-center gap-2 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-cart-plus"></i>
                        <span>Adicionar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
