import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';

export const PwaUpdatePrompt: React.FC = () => {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);

  const currentComandaItems = useStore((state) => state.currentComandaItems);
  const openConfirmModal = useStore((state) => state.openConfirmModal);

  // Mantém referência atualizada dos itens da comanda para verificação assíncrona
  const currentComandaItemsRef = useRef(currentComandaItems);
  useEffect(() => {
    currentComandaItemsRef.current = currentComandaItems;
  }, [currentComandaItems]);

  // Flag para permitir recarregamento quando o usuário confirma explicitamente a atualização
  const isUserConfirmedReloadRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const checkServiceWorker = (reg: ServiceWorkerRegistration) => {
      // Caso já exista um worker aguardando ativação
      if (reg.waiting) {
        setWaitingWorker(reg.waiting);
        setShowPrompt(true);
      }

      // Caso uma nova versão seja detectada durante a sessão
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;

        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(newWorker);
            setShowPrompt(true);
          }
        });
      });
    };

    navigator.serviceWorker.ready.then(checkServiceWorker);

    // Checa por atualizações ao restabelecer conectividade
    const handleOnline = () => {
      navigator.serviceWorker.ready
        .then((reg) => reg.update())
        .catch(() => {});
    };
    window.addEventListener('online', handleOnline);

    const handleControllerChange = () => {
      // Se a atualização foi confirmada explicitamente pelo usuário, permite o reload mesmo com itens na comanda
      if (isUserConfirmedReloadRef.current) {
        window.location.reload();
        return;
      }

      // Se houver itens na comanda ou edição ativa e for transição espontânea/automática, NUNCA força recarregamento destrutivo
      const isEditing = useStore.getState().editingOrderId !== null;
      if (currentComandaItemsRef.current.length > 0 || isEditing) {
        console.warn(
          '[PWA] Nova versão assumiu o controle, mas o recarregamento automático foi bloqueado para proteger a comanda aberta.'
        );
        return;
      }
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const applyUpdate = () => {
    isUserConfirmedReloadRef.current = true;
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      // Fallback reload caso o evento controllerchange não dispare
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } else {
      window.location.reload();
    }
  };

  const handleUpdateClick = () => {
    const isEditing = useStore.getState().editingOrderId !== null;
    if (currentComandaItems.length > 0 || isEditing) {
      // Salvaguarda explícita: comanda em aberto
      openConfirmModal({
        title: 'Atualizar aplicativo agora?',
        message:
          'Existem alterações na comanda atual que ainda não foram finalizadas. Ao atualizar agora, a comanda atual será reiniciada. Deseja realmente prosseguir com a atualização?',
        confirmText: 'Sim, atualizar',
        cancelText: 'Continuar comanda',
        variant: 'warning',
        onConfirm: () => {
          applyUpdate();
        }
      });
      return;
    }

    applyUpdate();
  };

  if (!showPrompt) {
    return null;
  }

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
          <h4 className="font-extrabold text-sm text-acai-950">Nova versão disponível!</h4>
          <p className="text-xs text-acai-900/80">Atualização do sistema de caixa pronta.</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleUpdateClick}
          className="bg-acai-950 hover:bg-acai-900 text-amber-300 font-extrabold px-3.5 py-2 rounded-xl text-xs transition cursor-pointer shadow"
        >
          Atualizar
        </button>
        <button
          type="button"
          onClick={() => setShowPrompt(false)}
          className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center text-acai-900 transition cursor-pointer"
          title="Dispensar aviso"
        >
          <i className="fa-solid fa-xmark text-sm"></i>
        </button>
      </div>
    </div>
  );
};
