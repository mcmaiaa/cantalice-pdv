import React from 'react';
import { useStore } from '../store';
import { formatBRL, calculateSelfServiceValue } from '../utils/formatters';

export const ScaleSimulator: React.FC = () => {
  const simulatedWeightGrams = useStore((state) => state.simulatedWeightGrams);
  const currentPricePerKg = useStore((state) => state.currentPricePerKg);
  const addSelfServiceToComanda = useStore((state) => state.addSelfServiceToComanda);

  const hasWeight = simulatedWeightGrams > 0;
  const calculatedValue = calculateSelfServiceValue(simulatedWeightGrams, currentPricePerKg);
  const weightKgFormatted = (simulatedWeightGrams / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  });

  return (
    <div className="bg-gradient-to-br from-acai-900 via-acai-800 to-acai-700 rounded-3xl p-6 text-white shadow-xl border border-acai-600/50 relative overflow-hidden">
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

      {/* Visor Digital LCD + Botão de Ação Embaixo */}
      <div className="flex flex-col gap-4 pt-5">
        {/* Visor Digital da Balança (Largura Total) */}
        <div className="w-full lcd-screen rounded-2xl p-5 border border-slate-700">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 mb-3">
            <span className="flex items-center gap-1.5 font-bold">
              <span
                className={`w-2 h-2 rounded-full ${
                  hasWeight ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              ></span>
              <span className="text-slate-300 font-mono">Balança</span>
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

        {/* Botão de Adicionar Posicionado Embaixo do Visor */}
        <button
          type="button"
          disabled={!hasWeight}
          onClick={addSelfServiceToComanda}
          className={`w-full py-4 px-5 rounded-2xl font-extrabold text-base flex items-center justify-center gap-2.5 transition shadow-lg ${
            hasWeight
              ? 'bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-acai-950 cursor-pointer shadow-amber-400/20'
              : 'bg-gray-800/80 text-gray-500 cursor-not-allowed border border-gray-700/60 shadow-none'
          }`}
        >
          <i className={`fa-solid ${hasWeight ? 'fa-cart-plus text-lg' : 'fa-scale-balanced'}`}></i>
          <span>
            {hasWeight
              ? `Adicionar à comanda (${simulatedWeightGrams}g)`
              : 'Aguardando peso na balança...'}
          </span>
        </button>
      </div>
    </div>
  );
};
