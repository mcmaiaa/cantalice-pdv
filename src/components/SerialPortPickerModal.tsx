import React, { useEffect, useState } from 'react';
import type { SerialPortChoice } from '../types/desktop';

export const SerialPortPickerModal: React.FC = () => {
  const [ports, setPorts] = useState<SerialPortChoice[] | null>(null);

  useEffect(() => {
    const api = window.cantaliceDesktop?.serial;
    if (!api) return;

    const unsubscribe = api.onSelectPortRequest((availablePorts) => {
      setPorts(availablePorts);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  if (!ports) {
    return null;
  }

  const handleSelect = (portId: string) => {
    window.cantaliceDesktop?.serial.respondSelectPort(portId);
    setPorts(null);
  };

  const handleCancel = () => {
    window.cantaliceDesktop?.serial.respondSelectPort('');
    setPorts(null);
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
            <p className="text-sm text-gray-600 text-center py-4">
              Nenhuma porta serial disponível encontrada.
            </p>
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

        <div className="bg-gray-50 border-t border-gray-200 px-5 py-3.5 flex justify-end">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};
