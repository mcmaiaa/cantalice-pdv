import React, { useEffect, useState } from 'react';
import { useStore } from '../store';
import { formatBRL, calculateSelfServiceValue } from '../utils/formatters';
import { isDesktopRuntime } from '../services/persistentStorage';

export const ScaleSimulator: React.FC = () => {
  const simulatedWeightGrams = useStore((state) => state.simulatedWeightGrams);
  const currentPricePerKg = useStore((state) => state.currentPricePerKg);
  const addSelfServiceToComanda = useStore((state) => state.addSelfServiceToComanda);
  const setSimulatedWeight = useStore((state) => state.setSimulatedWeight);

  // Estados e ações da balança física
  const scaleConnectionStatus = useStore((state) => state.scaleConnectionStatus);
  const isPhysicalScaleActive = useStore((state) => state.isPhysicalScaleActive);
  const isWeightStable = useStore((state) => state.isWeightStable);
  const scaleErrorMessage = useStore((state) => state.scaleErrorMessage);
  const scaleBaudRate = useStore((state) => state.scaleBaudRate);
  const setScaleBaudRate = useStore((state) => state.setScaleBaudRate);
  const connectPhysicalScale = useStore((state) => state.connectPhysicalScale);
  const disconnectPhysicalScale = useStore((state) => state.disconnectPhysicalScale);
  const initPhysicalScaleAutoConnect = useStore((state) => state.initPhysicalScaleAutoConnect);
  const printerSettings = useStore((state) => state.printerSettings);
  const isDesktop = isDesktopRuntime();
  const hasConfiguredPrinter = Boolean(printerSettings.printerName.trim());
  const printerStatusLabel = !hasConfiguredPrinter
    ? 'Impressora não configurada'
    : printerSettings.autoPrintWeight
    ? `Impressora: ${printerSettings.printerName} (Auto • ${printerSettings.weightCopies} ${printerSettings.weightCopies === 1 ? 'via' : 'vias'})`
    : `Impressora: ${printerSettings.printerName} (Manual)`;

  const [isConnecting, setIsConnecting] = useState(false);
  const [isScaleBarMinimized, setIsScaleBarMinimized] = useState(false);

  // Tenta auto-reconexão com portas seriais já autorizadas na montagem
  useEffect(() => {
    initPhysicalScaleAutoConnect();
  }, [initPhysicalScaleAutoConnect]);

  const handleToggleConnection = async () => {
    if (isPhysicalScaleActive) {
      await disconnectPhysicalScale();
    } else {
      setIsConnecting(true);
      try {
        await connectPhysicalScale();
      } finally {
        setIsConnecting(false);
      }
    }
  };

  const hasWeight = simulatedWeightGrams > 0;
  const isReadyToAdd = hasWeight;
  const calculatedValue = calculateSelfServiceValue(simulatedWeightGrams, currentPricePerKg);
  const weightKgFormatted = (simulatedWeightGrams / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  });

  return (
    <div className="bg-gradient-to-br from-acai-900 via-acai-800 to-acai-700 rounded-3xl p-6 text-white shadow-xl border border-acai-600/50 relative overflow-hidden space-y-5">
      {/* Topo do Card de Pesagem */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-acai-600/60">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-300/95 flex items-center justify-center shadow-md shrink-0">
            <svg className="w-10 h-10" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="23" cy="24" r="10" fill="#581C87" />
              <circle cx="39" cy="24" r="10" fill="#6B21A8" />
              <circle cx="31" cy="17" r="10" fill="#7E22CE" />
              <path d="M22 18C24 15 28 15 30 18" stroke="#FDE047" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="37" cy="21" r="2.2" fill="#FEF9C3" />
              <circle cx="27" cy="25" r="2.2" fill="#FEF9C3" />
              <path d="M8 28H56C56 43.464 45.2548 55 32 55C18.7452 55 8 43.464 8 28Z" fill="#3B0764" />
              <path d="M13 34H51" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Self-service de açaí</h2>
            <p className="text-xs text-acai-200 mt-0.5">Venda a granel calculada pelo peso</p>
          </div>
        </div>

        {/* Preço por Quilo Configurado (Travado pela Gerência) */}
        <div className="bg-acai-950/60 border border-acai-500/40 rounded-2xl px-4 py-2.5 flex items-center gap-3 select-none">
          <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
            <i className="fa-solid fa-lock text-sm"></i>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-acai-200 font-bold">
              Preço do Quilo
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-mono font-extrabold text-lg text-amber-300">
                {formatBRL(currentPricePerKg)}
              </span>
              <span className="text-xs text-acai-200">/kg</span>
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Conexão com a Balança USB (Minimizável) */}
      {isScaleBarMinimized ? (
        <div className="bg-acai-950/40 border border-acai-600/30 rounded-2xl px-4 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-acai-200">
            <span
              className={`w-2 h-2 rounded-full ${
                scaleConnectionStatus === 'CONNECTED'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-amber-400'
              }`}
            ></span>
            <span>
              {scaleConnectionStatus === 'CONNECTED'
                ? 'Balança USB Conectada'
                : 'Balança USB (Modo Manual)'}
            </span>
            <span className="hidden sm:inline text-acai-300">•</span>
            <span
              className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-bold ${
                hasConfiguredPrinter ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              <i className="fa-solid fa-print text-[10px]"></i>
              <span>{printerStatusLabel}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsScaleBarMinimized(false)}
            className="text-xs text-acai-200 hover:text-white flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
            title="Expandir controles da balança"
          >
            <span>Expandir</span>
            <i className="fa-solid fa-chevron-down text-[10px]"></i>
          </button>
        </div>
      ) : (
        <div className="bg-acai-950/50 border border-acai-600/40 rounded-2xl px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {scaleConnectionStatus === 'CONNECTED' ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                    Balança Conectada (USB)
                  </span>
                  {isWeightStable ? (
                    <span className="text-xs font-mono font-bold text-emerald-300 flex items-center gap-1">
                      <i className="fa-solid fa-circle-check text-[11px]"></i>
                      Estável
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-amber-300 animate-pulse flex items-center gap-1">
                      <i className="fa-solid fa-arrows-rotate animate-spin text-[11px]"></i>
                      Oscilando...
                    </span>
                  )}
                </div>
              ) : scaleConnectionStatus === 'CONNECTING' || isConnecting ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  <i className="fa-solid fa-spinner animate-spin"></i>
                  Conectando via USB...
                </span>
              ) : scaleConnectionStatus === 'UNSUPPORTED' ? (
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-gray-300 border border-white/10"
                  title="Este navegador não suporta a Web Serial API. Para conectar balanças USB, utilize o Google Chrome ou Microsoft Edge."
                >
                  <i className="fa-solid fa-circle-info text-amber-300"></i>
                  Modo Manual (Navegador sem suporte a Web Serial)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-white/10 text-acai-200 border border-white/15">
                  <i className="fa-solid fa-keyboard text-amber-300"></i>
                  Modo Manual
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {scaleConnectionStatus !== 'UNSUPPORTED' && (
                <>
                  <select
                    aria-label="Velocidade da balança"
                    value={scaleBaudRate}
                    disabled={isConnecting}
                    onChange={(e) => {
                      void setScaleBaudRate(Number(e.target.value));
                    }}
                    className="bg-acai-900/90 text-acai-100 border border-acai-500/50 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none focus:border-amber-300 cursor-pointer disabled:opacity-50"
                    title="Velocidade (baud rate) da balança"
                  >
                    <option value={2400}>2400 bps</option>
                    <option value={4800}>4800 bps</option>
                    <option value={9600}>9600 bps</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleToggleConnection}
                    disabled={isConnecting}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer shadow-sm ${
                      isPhysicalScaleActive
                        ? 'bg-red-600/80 hover:bg-red-600 text-white border border-red-400/50 active:scale-95'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/40 active:scale-95'
                    }`}
                  >
                    <i className={`fa-solid ${isPhysicalScaleActive ? 'fa-power-off' : 'fa-plug'}`}></i>
                    <span>{isPhysicalScaleActive ? 'Desconectar Balança' : 'Conectar Balança USB'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setIsScaleBarMinimized(true)}
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 text-acai-200 hover:text-white flex items-center justify-center transition cursor-pointer border border-white/10"
                title="Minimizar barra da balança"
                aria-label="Minimizar barra da balança"
              >
                <i className="fa-solid fa-chevron-up text-xs"></i>
              </button>
            </div>
          </div>

          {scaleErrorMessage && !isPhysicalScaleActive && (
            <div className="bg-amber-950/60 border border-amber-400/40 rounded-xl px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
              <i className="fa-solid fa-triangle-exclamation text-amber-300 mt-0.5 shrink-0"></i>
              <span>{scaleErrorMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-acai-600/30 text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 font-bold ${
                hasConfiguredPrinter ? 'text-emerald-300' : 'text-amber-200'
              }`}
            >
              <i className="fa-solid fa-print text-[10px]"></i>
              <span>{printerStatusLabel}</span>
            </span>
            {!hasConfiguredPrinter && !isDesktop && (
              <span className="text-acai-200/80">Modo navegador (impressão sob demanda)</span>
            )}
          </div>
        </div>
      )}

      {/* Visor Digital LCD */}
      <div className="w-full lcd-screen rounded-2xl p-5 border border-slate-700 shadow-inner">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 mb-3">
          <span className="flex items-center gap-1.5 font-bold">
            <span
              className={`w-2 h-2 rounded-full ${
                hasWeight ? (isWeightStable ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse') : 'bg-slate-500'
              }`}
            ></span>
            <span className="text-slate-300 font-mono">
              {isPhysicalScaleActive ? 'Sensor USB (Toledo/UPX)' : 'Visor Digital'}
            </span>
          </span>
          <span className="font-mono text-amber-300/90 font-semibold">
            {weightKgFormatted} kg × {formatBRL(currentPricePerKg)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 items-baseline pt-1">
          <div className="border-r border-slate-700/80 pr-3">
            <span className="text-xs text-slate-400 block mb-1 font-semibold">PESO LIDO</span>
            <div className="flex items-baseline gap-1.5 text-emerald-400 font-mono">
              <span className="text-4xl sm:text-5xl font-extrabold tracking-tight">
                {simulatedWeightGrams}
              </span>
              <span className="text-xl font-bold text-emerald-400/80">g</span>
            </div>
          </div>

          <div className="pl-2">
            <span className="text-xs text-slate-400 block mb-1 font-semibold">VALOR TOTAL</span>
            <div className="text-amber-300 font-mono">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                {formatBRL(calculatedValue)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Entrada Manual de Peso (Somente quando a balança física estiver desconectada) */}
      {!isPhysicalScaleActive && (
        <div className="bg-acai-950/40 border border-acai-600/40 rounded-2xl p-4 space-y-2.5">
          <label htmlFor="manual-weight-input" className="text-sm font-extrabold text-white flex items-center justify-between">
            <span className="flex items-center gap-2">
              <i className="fa-solid fa-pen-to-square text-amber-300"></i>
              <span>Digite o peso em gramas:</span>
            </span>
            <span className="text-xs text-amber-300 font-semibold bg-acai-900/80 px-2.5 py-0.5 rounded-lg border border-amber-300/30">
              Ex: 350 para 350g
            </span>
          </label>
          <div className="relative">
            <input
              id="manual-weight-input"
              type="number"
              min="0"
              max="30000"
              step="1"
              value={simulatedWeightGrams === 0 ? '' : simulatedWeightGrams}
              placeholder="0"
              onChange={(e) => {
                const val = e.target.value === '' ? 0 : Number(e.target.value);
                setSimulatedWeight(val);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSelfServiceToComanda();
                }
              }}
              style={{ color: '#09090b', backgroundColor: '#ffffff' }}
              className="w-full bg-white text-gray-950 placeholder:text-gray-400 font-mono font-extrabold text-3xl py-3 pl-4 pr-12 rounded-xl border-2 border-amber-400/80 focus:outline-none focus:ring-4 focus:ring-amber-300 focus:border-amber-500 shadow-inner"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-extrabold text-gray-800 font-mono pointer-events-none select-none">
              g
            </span>
          </div>
        </div>
      )}

      {/* Botão de Adicionar à Comanda */}
      <button
        type="button"
        disabled={!isReadyToAdd}
        onClick={addSelfServiceToComanda}
        className={`w-full py-4 px-5 rounded-2xl font-extrabold text-base flex items-center justify-center gap-2.5 transition shadow-lg ${
          !hasWeight
            ? 'bg-acai-950/60 text-acai-300/70 cursor-not-allowed border border-acai-500/30 shadow-none'
            : 'bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-acai-950 cursor-pointer shadow-amber-400/25 ring-2 ring-amber-200/50'
        }`}
      >
        <i
          className={`fa-solid ${
            !hasWeight ? 'fa-scale-balanced' : 'fa-cart-plus text-lg'
          }`}
        ></i>
        <span>
          {!hasWeight
            ? isPhysicalScaleActive
              ? 'Coloque o produto na balança...'
              : 'Digite o peso em gramas...'
            : `Adicionar à comanda (${simulatedWeightGrams}g)`}
        </span>
      </button>
    </div>
  );
};
