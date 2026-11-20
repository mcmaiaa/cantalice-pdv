import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import type { DesktopUpdateState } from '../types/desktop';

export const DesktopUpdatePrompt: React.FC = () => {
  const [updateState, setUpdateState] = useState<DesktopUpdateState>({ status: 'idle' });
  const [dismissed, setDismissed] = useState(false);

  const openConfirmModal = useStore((state) => state.openConfirmModal);

  useEffect(() => {
    const updater = window.cantaliceDesktop?.updater;
    if (!window.cantaliceDesktop?.isDesktop || !updater) return;

    let active = true;
    updater.getStatus().then((initial) => {
      if (active) {
        setUpdateState(initial);
      }
    });

    const unsubscribe = updater.onStatusChange((nextState) => {
      setUpdateState(nextState);
      if (nextState.status === 'downloaded') {
        setDismissed(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (!window.cantaliceDesktop?.isDesktop || updateState.status !== 'downloaded' || dismissed) {
    return null;
  }

  const installNow = () => {
    void window.cantaliceDesktop?.updater.installUpdateNow();
  };

  const handleInstallClick = () => {
    const { currentComandaItems, editingOrderId } = useStore.getState();
    if (currentComandaItems.length > 0 || editingOrderId !== null) {
      openConfirmModal({
        title: 'Atualizar aplicativo agora?',
        message:
          'Existe uma comanda em aberto neste momento. Se reiniciar para atualizar agora, os itens não finalizados da comanda atual serão perdidos. Deseja prosseguir mesmo assim?',
        confirmText: 'Sim, atualizar agora',
        cancelText: 'Continuar comanda',
        variant: 'warning',
        onConfirm: installNow
      });
      return;
    }

    installNow();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 max-w-md bg-amber-400 text-acai-950 p-4 rounded-2xl shadow-2xl border-2 border-amber-300 flex items-center justify-between gap-4 animate-bounce-once"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-acai-950 text-amber-300 flex items-center justify-center shrink-0">
          <i className="fa-solid fa-arrows-rotate text-lg"></i>
        </div>
        <div>
          <h4 className="font-extrabold text-sm text-acai-950">
            Nova versão{updateState.version ? ` v${updateState.version}` : ''} pronta!
          </h4>
          <p className="text-xs text-acai-900/80">
            Atualização baixada. Reinicie agora ou ao fechar o caixa.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleInstallClick}
          className="bg-acai-950 hover:bg-acai-900 text-amber-300 font-extrabold px-3.5 py-2 rounded-xl text-xs transition cursor-pointer shadow"
        >
          Atualizar agora
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center text-acai-900 transition cursor-pointer"
          title="Instalar ao fechar o aplicativo"
        >
          <i className="fa-solid fa-xmark text-sm"></i>
        </button>
      </div>
    </div>
  );
};
