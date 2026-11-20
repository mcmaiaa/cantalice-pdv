import React, { useEffect, useRef, useState } from 'react';
import type { SerialPortChoice } from '../types/desktop';

interface NativePickerEventDetail {
  ports: SerialPortChoice[];
  resolve: (portId: string) => void;
}

export const SerialPortPickerModal: React.FC = () => {
  const [ports, setPorts] = useState<SerialPortChoice[] | null>(null);
  const [isNativeMode, setIsNativeMode] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const nativeResolverRef = useRef<((portId: string) => void) | null>(null);

  useEffect(() => {
    const api = window.cantaliceDesktop?.serial;
    const unsubscribeIpc = api
      ? api.onSelectPortRequest((availablePorts) => {
          nativeResolverRef.current = null;
          setIsNativeMode(false);
          setPorts(availablePorts);
        })
      : () => {};

    const handleNativePicker = (event: Event) => {
      const customEvt = event as CustomEvent<NativePickerEventDetail>;
      if (!customEvt.detail) return;
      if (nativeResolverRef.current) {
        nativeResolverRef.current('');
      }
      nativeResolverRef.current = customEvt.detail.resolve;
      setIsNativeMode(true);
      setPorts(customEvt.detail.ports || []);
    };

    window.addEventListener('cantalice:native-serial-picker', handleNativePicker);

    return () => {
      unsubscribeIpc();
      window.removeEventListener('cantalice:native-serial-picker', handleNativePicker);
      if (nativeResolverRef.current) {
        nativeResolverRef.current('');
        nativeResolverRef.current = null;
      }
    };
  }, []);

  if (!ports) {
    return null;
  }

  const handleSelect = (portId: string) => {
    if (nativeResolverRef.current) {
      const resolve = nativeResolverRef.current;
      nativeResolverRef.current = null;
      setPorts(null);
      resolve(portId);
      return;
    }
    window.cantaliceDesktop?.serial.respondSelectPort(portId);
    setPorts(null);
  };

  const handleCancel = () => {
    if (nativeResolverRef.current) {
      const resolve = nativeResolverRef.current;
      nativeResolverRef.current = null;
      setPorts(null);
      resolve('');
      return;
    }
    window.cantaliceDesktop?.serial.respondSelectPort('');
    setPorts(null);
  };

  const handleRefreshPorts = async () => {
    const native = window.cantaliceDesktop?.nativeSerial;
    if (!native || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const updated = await native.listPorts();
      setPorts(updated);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
      className="fixed inset-0 z-[70] bg-acai-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-acai-100 overflow-hidden animate-fade-in">
        <div className="bg-gradient-to-r from-acai-900 to-acai-800 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-acai-950 flex items-center justify-center text-lg shadow">
              <i className="fa-solid fa-plug"></i>
            </div>
            <div>
              <h3 className="text-base font-extrabold">Selecionar Balança USB</h3>
              <p className="text-xs text-acai-200">Escolha a porta serial conectada à balança</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            title="Cancelar"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="p-5 space-y-2.5 max-h-80 overflow-y-auto">
          {ports.length === 0 ? (
            <div className="text-center py-5 space-y-2">
              <p className="text-sm font-bold text-gray-700">
                Nenhuma porta serial disponível encontrada.
              </p>
              <p className="text-xs text-gray-500">
                Verifique se o cabo USB da balança está conectado e clique em Atualizar portas.
              </p>
            </div>
          ) : (
            ports.map((port) => (
              <button
                key={port.portId}
                type="button"
                onClick={() => handleSelect(port.portId)}
                className="w-full text-left p-3.5 rounded-2xl border border-gray-200 hover:border-acai-600 hover:bg-acai-50/70 transition flex items-center justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-acai-100 text-acai-800 flex items-center justify-center shrink-0 group-hover:bg-acai-700 group-hover:text-white transition">
                    <i className="fa-solid fa-scale-balanced text-sm"></i>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-bold text-sm text-gray-900 truncate">
                      {port.displayName || port.portName}
                    </span>
                    <span className="block text-xs font-mono text-gray-500">
                      Porta: {port.portName}
                      {port.vendorId ? ` • VID ${port.vendorId}` : ''}
                    </span>
                  </div>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-gray-400 group-hover:text-acai-700"></i>
              </button>
            ))
          )}
        </div>

        <div className="bg-gray-50 border-t border-gray-200 px-5 py-3.5 flex items-center justify-between gap-2">
          {isNativeMode && window.cantaliceDesktop?.nativeSerial ? (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={handleRefreshPorts}
              className="px-4 py-2 rounded-xl bg-acai-50 hover:bg-acai-100 border border-acai-200 text-xs font-bold text-acai-900 transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <i className={`fa-solid fa-arrows-rotate ${isRefreshing ? 'animate-spin' : ''}`}></i>
              <span>{isRefreshing ? 'Atualizando...' : 'Atualizar portas'}</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};
