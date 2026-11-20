import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { formatBRL } from '../utils/formatters';

export const CashHistoryModal: React.FC = () => {
  const isCashHistoryOpen = useStore((state) => state.isCashHistoryOpen);
  const closeCashHistory = useStore((state) => state.closeCashHistory);
  const closedSessions = useStore((state) => state.closedSessions);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCashHistoryOpen) {
        closeCashHistory();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCashHistoryOpen, closeCashHistory]);

  if (!isCashHistoryOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) closeCashHistory();
      }}
      className="fixed inset-0 z-50 bg-acai-950/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fade-in"
    >
      <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-acai-100 overflow-hidden flex flex-col max-h-[90vh] my-auto">
        {/* Topo do Modal */}
        <div className="bg-gradient-to-r from-acai-900 to-acai-800 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-400 text-acai-950 flex items-center justify-center text-lg font-bold shadow">
              <i className="fa-solid fa-clock-rotate-left"></i>
            </div>
            <div>
              <h2 className="text-xl font-extrabold">Histórico de Caixas Encerrados</h2>
              <p className="text-xs text-acai-200 mt-0.5">
                Consulte os pedidos e totais de dias ou turnos encerrados anteriormente
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeCashHistory}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            title="Fechar histórico"
          >
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        {/* Lista de Caixas Encerrados */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {closedSessions.length === 0 ? (
            <div className="text-center py-14 px-4">
              <div className="w-16 h-16 rounded-2xl bg-acai-50 border border-acai-200 text-acai-700 flex items-center justify-center mx-auto mb-4 text-2xl">
                <i className="fa-solid fa-box-open"></i>
              </div>
              <h3 className="text-lg font-extrabold text-acai-950">Nenhum caixa encerrado ainda</h3>
              <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                Quando você clicar em <strong>Encerrar caixa</strong> ao final do expediente, o resumo e todas as vendas daquele dia ficarão salvos aqui para consulta.
              </p>
            </div>
          ) : (
            closedSessions.map((session) => {
              const isExpanded = expandedSessionId === session.id;
              return (
                <div
                  key={session.id}
                  className="border border-gray-200 rounded-2xl overflow-hidden bg-white shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSessionId(isExpanded ? null : session.id)}
                    className="w-full px-5 py-4 bg-acai-50/60 hover:bg-acai-50 transition flex flex-wrap items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-acai-800 text-amber-300 flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-box-archive"></i>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-acai-950">
                            Encerrado em {session.closedDate} às {session.closedTime}
                          </span>
                          <span className="bg-acai-100 text-acai-900 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                            {session.ordersCount} {session.ordersCount === 1 ? 'pedido' : 'pedidos'}
                          </span>
                          <span className="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                            {session.paidCount} {session.paidCount === 1 ? 'pago' : 'pagos'}
                          </span>
                          {session.pendingCount > 0 && (
                            <span className="bg-amber-100 text-amber-900 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                              {session.pendingCount} {session.pendingCount === 1 ? 'pendente' : 'pendentes'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Total recebido: <strong className="font-mono text-emerald-700">{formatBRL(session.paidAmount)}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="block text-[10px] uppercase font-bold text-gray-400">
                          Total do caixa
                        </span>
                        <span className="font-mono font-extrabold text-lg text-acai-900">
                          {formatBRL(session.totalAmount)}
                        </span>
                      </div>
                      <i
                        className={`fa-solid ${
                          isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'
                        } text-acai-700 text-sm`}
                      ></i>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-gray-200 divide-y divide-gray-100 bg-white">
                      {session.orders.map((order) => (
                        <div key={`${session.id}-${order.id}`} className="px-5 py-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-extrabold text-xs bg-acai-900 text-amber-300 px-2.5 py-1 rounded-lg">
                                {order.code}
                              </span>
                              <span className="text-xs font-mono text-gray-500">
                                {order.date} • {order.time}
                              </span>
                              {order.status === 'PAID' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                  <i className="fa-solid fa-check text-[10px]"></i>
                                  Pago ({order.paymentMethod || 'Pix'})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                                  Pendente
                                </span>
                              )}
                            </div>

                            <span className="font-mono font-extrabold text-sm text-acai-950">
                              {formatBRL(order.total)}
                            </span>
                          </div>

                          <ul className="text-xs text-gray-600 space-y-1 pl-1">
                            {order.items.map((item) => (
                              <li key={item.uid} className="flex items-center justify-between gap-2">
                                <span>
                                  {item.type === 'SELF_SERVICE'
                                    ? `${item.name} (${item.weightGrams} g)`
                                    : `${item.quantity}x ${item.name}`}
                                </span>
                                <span className="font-mono font-semibold text-gray-800">
                                  {formatBRL(item.subtotal)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Rodapé */}
        <div className="bg-gray-50 border-t border-gray-200 px-6 py-4 flex justify-end">
          <button
            type="button"
            onClick={closeCashHistory}
            className="px-5 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 active:scale-[0.98] font-bold text-sm text-gray-800 transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
