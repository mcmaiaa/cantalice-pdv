import React, { useEffect } from 'react';
import { useStore } from '../store';

export const ConfirmModal: React.FC = () => {
  const confirmModal = useStore((state) => state.confirmModal);
  const closeConfirmModal = useStore((state) => state.closeConfirmModal);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && confirmModal) {
        const cancelAction = confirmModal.onCancel;
        closeConfirmModal();
        if (cancelAction) cancelAction();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmModal, closeConfirmModal]);

  if (!confirmModal) return null;

  const {
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    variant = 'warning',
    onConfirm,
    onCancel
  } = confirmModal;

  const handleConfirm = () => {
    const action = onConfirm;
    closeConfirmModal();
    action();
  };

  const handleCancel = () => {
    const cancelAction = onCancel;
    closeConfirmModal();
    if (cancelAction) cancelAction();
  };

  let iconClass = 'fa-solid fa-triangle-exclamation';
  let iconContainerClass = 'bg-amber-100 text-amber-600';
  let confirmBtnClass = 'bg-amber-400 hover:bg-amber-500 text-acai-950 font-extrabold shadow-amber-400/20';

  if (variant === 'danger') {
    iconClass = 'fa-solid fa-trash-can';
    iconContainerClass = 'bg-red-100 text-red-600';
    confirmBtnClass = 'bg-red-600 hover:bg-red-700 text-white font-extrabold shadow-red-600/20';
  } else if (variant === 'info') {
    iconClass = 'fa-solid fa-circle-info';
    iconContainerClass = 'bg-acai-100 text-acai-800';
    confirmBtnClass = 'bg-acai-800 hover:bg-acai-900 text-white font-extrabold shadow-acai-900/20';
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
      className="fixed inset-0 z-[70] bg-acai-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
    >
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-acai-100 p-6 sm:p-7 flex flex-col items-center text-center my-auto">
        {/* Ícone Redondo */}
        <div
          className={`w-16 h-16 rounded-2xl ${iconContainerClass} flex items-center justify-center text-2xl shadow-inner mb-4`}
        >
          <i className={iconClass}></i>
        </div>

        {/* Título e Mensagem */}
        <h3 className="text-xl font-extrabold text-gray-900 tracking-tight mb-2">
          {title}
        </h3>
        <p className="text-sm text-gray-600 leading-relaxed mb-6">
          {message}
        </p>

        {/* Ações */}
        <div className="grid grid-cols-2 gap-3 w-full">
          <button
            type="button"
            onClick={handleCancel}
            className="w-full py-3.5 px-4 rounded-xl text-sm font-bold text-gray-700 bg-white hover:bg-gray-100 active:scale-[0.98] border border-gray-300 transition cursor-pointer"
          >
            {cancelText}
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            className={`w-full py-3.5 px-4 rounded-xl text-sm active:scale-[0.98] transition cursor-pointer shadow-md ${confirmBtnClass}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
