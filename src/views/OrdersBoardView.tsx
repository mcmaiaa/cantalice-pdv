import React from 'react';
import { useStore } from '../store';
import { OrderCard } from '../components/OrderCard';

export const OrdersBoardView: React.FC = () => {
  const orders = useStore((state) => state.orders);
  const currentFilter = useStore((state) => state.currentFilter);
  const setFilter = useStore((state) => state.setFilter);
  const setActiveView = useStore((state) => state.setActiveView);

  const totalCount = orders.length;
  const pendingCount = orders.filter((o) => o.status === 'PENDING').length;
  const paidCount = orders.filter((o) => o.status === 'PAID').length;

  const filteredOrders = orders.filter((order) => {
    if (currentFilter === 'PENDING') return order.status === 'PENDING';
    if (currentFilter === 'PAID') return order.status === 'PAID';
    return true;
  });

  return (
    <div className="flex-1 flex flex-col min-h-screen">
      {/* Barra de Filtros Rápidos */}
      <div className="bg-white border-b border-acai-100">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-4 py-1.5 rounded-lg text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'ALL'
                  ? 'bg-acai-100 text-acai-900'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              Todos os pedidos ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PENDING')}
              className={`px-4 py-1.5 rounded-lg text-sm transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'PENDING'
                  ? 'bg-acai-100 text-acai-900 font-bold'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Pendentes ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PAID')}
              className={`px-4 py-1.5 rounded-lg text-sm transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'PAID'
                  ? 'bg-acai-100 text-acai-900 font-bold'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              Pagos ({paidCount})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-500">
            <i className="fa-regular fa-hand-pointer text-acai-600"></i>
            <span>Clique em qualquer card para ver detalhes ou editar o pedido</span>
          </div>
        </div>
      </div>

      {/* Grade de Pedidos / Estado Vazio */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8 overflow-y-auto">
        {totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-4 max-w-md mx-auto">
            <div className="w-24 h-24 rounded-3xl bg-acai-100 border-2 border-acai-200 flex items-center justify-center text-acai-700 mb-6 shadow-sm">
              <i className="fa-solid fa-receipt text-4xl"></i>
            </div>
            <h2 className="text-2xl font-extrabold text-acai-900 mb-2">
              Nenhum pedido registrado hoje.
            </h2>
            <p className="text-gray-600 mb-8 leading-relaxed">
              Inicie o atendimento no balcão adicionando o primeiro pedido da comanda.
            </p>
            <button
              type="button"
              onClick={() => setActiveView('NEW_ORDER')}
              className="bg-acai-700 hover:bg-acai-800 text-white font-bold px-6 py-3.5 rounded-xl shadow-md flex items-center gap-2.5 transition cursor-pointer text-base"
            >
              <i className="fa-solid fa-plus"></i>
              <span>Fazer primeiro pedido</span>
            </button>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-acai-100 rounded-2xl p-10 text-center">
            <p className="text-base font-bold text-acai-900">Nenhum pedido encontrado neste filtro.</p>
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className="mt-3 text-sm font-bold text-acai-700 underline cursor-pointer"
            >
              Ver todos os pedidos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredOrders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
