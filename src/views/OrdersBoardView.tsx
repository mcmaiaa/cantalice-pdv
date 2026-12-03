import React from 'react';
import { useStore } from '../store';
import { OrderCard } from '../components/OrderCard';

export const OrdersBoardView: React.FC = () => {
  const orders = useStore((state) => state.orders);
  const closedSessions = useStore((state) => state.closedSessions);
  const currentFilter = useStore((state) => state.currentFilter);
  const setFilter = useStore((state) => state.setFilter);
  const setActiveView = useStore((state) => state.setActiveView);
  const openCashHistory = useStore((state) => state.openCashHistory);
  const openConfirmModal = useStore((state) => state.openConfirmModal);
  const closeCashRegister = useStore((state) => state.closeCashRegister);
  const lastClosureMessage = useStore((state) => state.lastClosureMessage);
  const lastClosureVariant = useStore((state) => state.lastClosureVariant);
  const clearLastClosureMessage = useStore((state) => state.clearLastClosureMessage);

  const totalCount = orders.length;
  const pendingCount = orders.filter((o) => o.status === 'PENDING').length;
  const paidCount = orders.filter((o) => o.status === 'PAID').length;

  const filteredOrders = orders.filter((order) => {
    if (currentFilter === 'PENDING') return order.status === 'PENDING';
    if (currentFilter === 'PAID') return order.status === 'PAID';
    return true;
  });

  const handleRequestCloseCashRegister = () => {
    if (totalCount === 0) return;

    const baseMessage =
      'Tem certeza que deseja encerrar o caixa? Após o encerramento, as vendas serão removidas da tela para iniciar um novo caixa.';
    const message =
      pendingCount > 0
        ? `Atenção: ainda ${
            pendingCount === 1 ? 'existe 1 pedido pendente' : `existem ${pendingCount} pedidos pendentes`
          } de pagamento. ${baseMessage}`
        : baseMessage;

    openConfirmModal({
      title: 'Encerrar caixa?',
      message,
      confirmText: 'Sim, encerrar caixa',
      cancelText: 'Cancelar',
      variant: 'danger',
      onConfirm: () => {
        closeCashRegister();
      }
    });
  };

  return (
    <div className="flex-1 flex flex-col min-h-screen">
      {/* Barra de Filtros Rápidos e Ações do Caixa */}
      <div className="bg-white border-b border-acai-100">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'ALL'
                  ? 'bg-acai-800 text-white shadow-xs'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              Todos os pedidos ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PENDING')}
              className={`px-4 py-2 rounded-xl text-sm transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'PENDING'
                  ? 'bg-amber-100 text-amber-950 border border-amber-300 font-bold'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Pendentes ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('PAID')}
              className={`px-4 py-2 rounded-xl text-sm transition cursor-pointer flex items-center gap-1.5 ${
                currentFilter === 'PAID'
                  ? 'bg-emerald-100 text-emerald-950 border border-emerald-300 font-bold'
                  : 'font-semibold text-gray-600 hover:bg-gray-100'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              Pagos ({paidCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCashHistory}
              className="bg-acai-50 hover:bg-acai-100 active:scale-[0.98] text-acai-900 border border-acai-200 font-bold px-4 py-2 rounded-xl text-sm transition cursor-pointer flex items-center gap-2"
              title="Consultar vendas de caixas encerrados anteriormente"
            >
              <i className="fa-solid fa-clock-rotate-left text-acai-700"></i>
              <span>Histórico</span>
              {closedSessions.length > 0 && (
                <span className="bg-acai-800 text-amber-300 font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded-md">
                  {closedSessions.length}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={totalCount === 0}
              onClick={handleRequestCloseCashRegister}
              className="bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-2 border-rose-300 hover:border-rose-600 font-extrabold px-4 py-2 rounded-xl text-sm shadow-xs active:scale-[0.98] transition cursor-pointer disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed disabled:shadow-none flex items-center gap-2"
              title={
                totalCount === 0
                  ? 'Não há vendas na tela para encerrar'
                  : 'Encerrar o caixa do dia e limpar a tela para o próximo expediente'
              }
            >
              <i className="fa-solid fa-box-archive"></i>
              <span>Encerrar caixa</span>
            </button>
          </div>
        </div>
      </div>

      {/* Grade de Pedidos / Estado Vazio */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8 overflow-y-auto space-y-6">
        {lastClosureMessage && (
          <div
            role="status"
            className={`border-2 rounded-2xl px-5 py-4 flex items-center justify-between gap-4 shadow-xs animate-fade-in ${
              lastClosureVariant === 'warning'
                ? 'bg-amber-50 border-amber-300'
                : 'bg-emerald-50 border-emerald-300'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl text-white flex items-center justify-center text-lg shrink-0 shadow-xs ${
                  lastClosureVariant === 'warning' ? 'bg-amber-600' : 'bg-emerald-600'
                }`}
              >
                <i
                  className={`fa-solid ${
                    lastClosureVariant === 'warning'
                      ? 'fa-triangle-exclamation'
                      : 'fa-circle-check'
                  }`}
                ></i>
              </div>
              <div>
                <p
                  className={`font-extrabold text-sm ${
                    lastClosureVariant === 'warning' ? 'text-amber-950' : 'text-emerald-950'
                  }`}
                >
                  {lastClosureMessage}
                </p>
                <p
                  className={`text-xs mt-0.5 ${
                    lastClosureVariant === 'warning' ? 'text-amber-800' : 'text-emerald-800'
                  }`}
                >
                  O caixa encerrado foi salvo no histórico. Você já pode iniciar um novo expediente.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearLastClosureMessage}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                lastClosureVariant === 'warning'
                  ? 'hover:bg-amber-200/70 text-amber-800'
                  : 'hover:bg-emerald-200/70 text-emerald-800'
              }`}
              title="Fechar aviso"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-4 max-w-md mx-auto">
            <div className="w-24 h-24 rounded-3xl bg-acai-100 border-2 border-acai-200 flex items-center justify-center text-acai-700 mb-6 shadow-sm">
              <i className="fa-solid fa-receipt text-4xl"></i>
            </div>
            <h2 className="text-2xl font-extrabold text-acai-900 mb-2">
              Nenhum pedido no caixa atual.
            </h2>
            <p className="text-gray-600 mb-8 leading-relaxed">
              Inicie o atendimento no balcão clicando no botão abaixo para registrar o primeiro pedido.
            </p>
            <button
              type="button"
              onClick={() => setActiveView('NEW_ORDER')}
              className="bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-acai-950 font-extrabold px-7 py-4 rounded-2xl shadow-lg shadow-amber-500/20 border border-amber-300 flex items-center gap-2.5 transition cursor-pointer text-base"
            >
              <i className="fa-solid fa-plus text-lg"></i>
              <span>Novo pedido</span>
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
