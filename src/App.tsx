import React, { useEffect } from 'react';
import { useStore } from './store';
import { Header } from './components/Header';
import { OrdersBoardView } from './views/OrdersBoardView';
import { NewOrderView } from './views/NewOrderView';
import { OrderDetailsModal } from './components/OrderDetailsModal';
import { PaymentModal } from './components/PaymentModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import { DesktopUpdatePrompt } from './components/DesktopUpdatePrompt';
import { SerialPortPickerModal } from './components/SerialPortPickerModal';

export const App: React.FC = () => {
  const activeView = useStore((state) => state.activeView);
  const toasts = useStore((state) => state.toasts);
  const purgeExpiredPaidOrders = useStore((state) => state.purgeExpiredPaidOrders);
  const initSheetSyncQueue = useStore((state) => state.initSheetSyncQueue);

  useEffect(() => {
    initSheetSyncQueue();
  }, [initSheetSyncQueue]);

  useEffect(() => {
    purgeExpiredPaidOrders();
    const interval = setInterval(purgeExpiredPaidOrders, 30_000);
    return () => clearInterval(interval);
  }, [purgeExpiredPaidOrders]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView]);

  return (
    <div className="min-h-screen flex flex-col selection:bg-acai-600 selection:text-white">
      {/* Cabeçalho Fixo Unificado */}
      <Header />

      {/* Telas Principais */}
      {activeView === 'ORDERS_BOARD' ? <OrdersBoardView /> : <NewOrderView />}

      {/* Modal de Detalhes e Edição */}
      <OrderDetailsModal />

      {/* Modal Central de Formas de Pagamento */}
      <PaymentModal />

      {/* Modal de Configurações Administrativas com Senha */}
      <SettingsModal />

      {/* Modal Global de Confirmação (substitui window.confirm e alerts) */}
      <ConfirmModal />

      {/* Seletor de Porta Serial (Desktop Electron) */}
      <SerialPortPickerModal />

      {/* Alerta Não-Intrusivo de Atualização (PWA / Desktop) */}
      <PwaUpdatePrompt />
      <DesktopUpdatePrompt />

      {/* Sistema de Notificações Toast */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border-l-4 text-sm font-semibold transition-all duration-300 animate-fade-in ${
              toast.type === 'paid'
                ? 'bg-emerald-800 text-white border-emerald-400'
                : toast.type === 'warning'
                ? 'bg-amber-900 text-white border-amber-300'
                : 'bg-acai-900 text-white border-amber-400'
            }`}
          >
            <i
              className={`fa-solid ${
                toast.type === 'paid'
                  ? 'fa-cash-register text-emerald-300'
                  : toast.type === 'warning'
                  ? 'fa-triangle-exclamation text-amber-300'
                  : 'fa-circle-check text-amber-300'
              } text-base`}
            ></i>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
