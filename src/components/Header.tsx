import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { getCurrentBRDateTime, formatOrderCode } from '../utils/formatters';

interface ConnectivityBadgeProps {
  isOnline: boolean;
  pendingSyncCount: number;
}

const ConnectivityBadge: React.FC<ConnectivityBadgeProps> = ({ isOnline, pendingSyncCount }) => {
  const pendingSuffix =
    pendingSyncCount > 0
      ? ` ${pendingSyncCount} operação(ões) ${isOnline ? 'sincronizando com Google Sheets.' : 'na fila de envio.'}`
      : '';

  const title = isOnline
    ? `Conectado à internet.${pendingSuffix || ' Sistema online.'}`
    : `Modo offline ativo. Operações de balcão continuam normalmente.${pendingSuffix}`;

  return (
    <div
      className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
        isOnline
          ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
          : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
      }`}
      title={title}
    >
      <span
        className={`w-2 h-2 rounded-full ${
          isOnline ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
        }`}
      ></span>
      <span>{isOnline ? 'Online' : 'Offline'}</span>
      {pendingSyncCount > 0 && (
        <span className="bg-amber-400/20 text-amber-300 border border-amber-400/40 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold">
          {pendingSyncCount} {pendingSyncCount === 1 ? 'pendente' : 'pendentes'}
        </span>
      )}
    </div>
  );
};

export const Header: React.FC = () => {
  const activeView = useStore((state) => state.activeView);
  const setActiveView = useStore((state) => state.setActiveView);
  const orders = useStore((state) => state.orders);
  const nextOrderSequence = useStore((state) => state.nextOrderSequence);
  const openPasswordGate = useStore((state) => state.openPasswordGate);
  const editingOrderId = useStore((state) => state.editingOrderId);
  const requestLeaveComanda = useStore((state) => state.requestLeaveComanda);
  const isPhysicalScaleActive = useStore((state) => state.isPhysicalScaleActive);
  const pendingSyncCount = useStore((state) => state.pendingSyncCount);

  const [clock, setClock] = useState(() => getCurrentBRDateTime());
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const clockTimer = setInterval(() => setClock(getCurrentBRDateTime()), 10000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(clockTimer);
    };
  }, []);

  const totalCount = orders.length;
  const provisionalCode = formatOrderCode(nextOrderSequence);
  const editingOrder = orders.find((o) => o.id === editingOrderId);

  return (
    <header className="bg-gradient-to-r from-acai-900 via-acai-800 to-acai-700 text-white shadow-md sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        {activeView === 'ORDERS_BOARD' ? (
          <>
            {/* Identidade da Marca + Título */}
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-3 pr-5 border-r border-acai-600/70">
                <div className="w-12 h-12 rounded-2xl bg-amber-300 text-acai-900 flex items-center justify-center shadow-inner font-extrabold text-2xl">
                  <svg className="w-8 h-8" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="24" cy="24" r="10" fill="#581C87" />
                    <circle cx="38" cy="22" r="11" fill="#6B21A8" />
                    <circle cx="31" cy="16" r="9" fill="#7E22CE" />
                    <path d="M46 10L53 5" stroke="#9333EA" strokeWidth="4" strokeLinecap="round" />
                    <circle cx="23" cy="21" r="2" fill="#FEF08A" />
                    <circle cx="35" cy="18" r="2" fill="#FEF08A" />
                    <circle cx="41" cy="24" r="2" fill="#FEF08A" />
                    <path d="M10 28H54C54 42.3594 44.1503 54 32 54C19.8497 54 10 42.3594 10 28Z" fill="#3B0764" />
                    <path d="M14 33H50" stroke="#FDE047" strokeWidth="3" strokeLinecap="round" />
                    <rect x="22" y="54" width="20" height="4" rx="2" fill="#3B0764" />
                  </svg>
                </div>
                <div>
                  <span className="text-xs uppercase tracking-widest text-amber-300 font-bold block">
                    PDV • Caixa Balcão
                  </span>
                  <span className="text-xl font-extrabold tracking-tight text-white">
                    Açaíteria Cantalice
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-bold text-white">Pedidos</h1>
                  <span className="bg-acai-600/80 border border-acai-300/30 text-acai-100 text-xs font-semibold px-2.5 py-1 rounded-full">
                    {totalCount} {totalCount === 1 ? 'pedido' : 'pedidos'}
                  </span>
                </div>
                <p className="text-sm text-acai-200">Acompanhe e gerencie os pedidos do dia</p>
              </div>
            </div>

            {/* Ações do Cabeçalho */}
            <div className="flex items-center gap-3">
              <ConnectivityBadge isOnline={isOnline} pendingSyncCount={pendingSyncCount} />

              <div className="hidden sm:flex items-center gap-2 bg-acai-950/40 border border-acai-600/40 px-3.5 py-2 rounded-xl text-xs text-acai-100">
                <i className="fa-regular fa-clock text-amber-300"></i>
                <span className="font-mono font-semibold">
                  {clock.date} • {clock.time}
                </span>
              </div>

              <button
                type="button"
                onClick={openPasswordGate}
                className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer border border-white/10"
                title="Configurações e Preços (Gerência)"
              >
                <i className="fa-solid fa-gear text-lg text-amber-300"></i>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('NEW_ORDER')}
                className="bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-acai-950 font-extrabold px-7 py-3.5 rounded-xl shadow-lg shadow-amber-500/25 ring-2 ring-amber-200/60 flex items-center gap-2.5 text-base transition cursor-pointer"
              >
                <i className="fa-solid fa-plus text-lg"></i>
                <span>Novo pedido</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Cabeçalho da Tela de Novo Pedido */}
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={requestLeaveComanda}
                className="bg-white/10 hover:bg-white/20 active:scale-[0.98] text-white border border-white/15 px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Voltar para pedidos</span>
              </button>

              <div className="h-8 w-px bg-acai-600/80 hidden sm:block"></div>

              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-extrabold text-white">
                    {editingOrder ? 'Alterando pedido' : 'Novo pedido'}
                  </h1>
                  <span className="bg-amber-300 text-acai-950 text-xs font-extrabold px-2.5 py-1 rounded-lg">
                    Pedido {editingOrder ? editingOrder.code : provisionalCode}
                  </span>
                </div>
                <p className="text-sm text-acai-200">
                  {editingOrder
                    ? 'Modifique a comanda usando a balança ou o cardápio'
                    : 'Adicione os itens à comanda e salve o pedido'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <ConnectivityBadge isOnline={isOnline} pendingSyncCount={pendingSyncCount} />

              {isPhysicalScaleActive ? (
                <div className="flex items-center gap-2 bg-emerald-950/40 px-3.5 py-2 rounded-xl border border-emerald-500/40 text-xs text-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span className="font-semibold">Balança USB Conectada</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-acai-950/40 px-3.5 py-2 rounded-xl border border-acai-600/40 text-xs text-acai-200">
                  <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                  <span>Pesagem Manual</span>
                </div>
              )}

              <button
                type="button"
                onClick={openPasswordGate}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer border border-white/10"
                title="Configurações e Preços (Gerência)"
              >
                <i className="fa-solid fa-gear text-base text-amber-300"></i>
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
};
