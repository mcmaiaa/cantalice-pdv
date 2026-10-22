import React from 'react';
import { useStore } from '../store';
import { formatBRL, calculateSelfServiceValue } from '../utils/formatters';

const PRESET_WEIGHTS = [200, 300, 350, 500, 750];

export const ScaleSimulator: React.FC = () => {
  const simulatedWeightGrams = useStore((state) => state.simulatedWeightGrams);
  const currentPricePerKg = useStore((state) => state.currentPricePerKg);
  const setSimulatedWeight = useStore((state) => state.setSimulatedWeight);
  const adjustSimulatedWeight = useStore((state) => state.adjustSimulatedWeight);
  const addSelfServiceToComanda = useStore((state) => state.addSelfServiceToComanda);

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
          <div className="w-16 h-16 rounded-2xl bg-amber-300/95 flex items-center justify-center shadow-md shrink-0">
            <svg className="w-11 h-11" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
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
            <div className="flex items-center gap-2.5">
              <span className="bg-amber-400 text-acai-950 text-xs font-extrabold uppercase px-2.5 py-0.5 rounded-full tracking-wide">
                Venda por Peso
              </span>
              <span className="text-xs text-acai-200 flex items-center gap-1">
                <i className="fa-solid fa-scale-balanced text-amber-300"></i>
                Pesagem de balcão
              </span>
            </div>
            <h2 className="text-2xl font-extrabold mt-1">Self-service de açaí</h2>
            <p className="text-xs text-acai-200">Monte a tigela na balança e registre o peso em gramas</p>
          </div>
        </div>

        {/* Preço por Quilo Pré-configurado (Travado para Operadores) */}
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

      {/* Visor Digital LCD + Controles */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-5 items-center">
        {/* Visor Digital da Balança */}
        <div className="md:col-span-6 lcd-screen rounded-2xl p-5 border border-slate-700">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 mb-3">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Visor da Balança Digital
            </span>
            <span className="font-mono text-amber-300/90">
              {weightKgFormatted} kg × {formatBRL(currentPricePerKg)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 items-baseline pt-1">
            <div className="border-r border-slate-700/80 pr-3">
              <span className="text-xs text-slate-400 block mb-1">PESO LIDO</span>
              <div className="flex items-baseline gap-1 text-emerald-400 font-mono">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight">
                  {simulatedWeightGrams}
                </span>
                <span className="text-lg font-semibold">g</span>
              </div>
            </div>

            <div className="pl-1">
              <span className="text-xs text-slate-400 block mb-1">VALOR CALCULADO</span>
              <div className="text-amber-300 font-mono">
                <span className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {formatBRL(calculatedValue)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Controles de Simulação de Peso */}
        <div className="md:col-span-6 space-y-3.5">
          <div>
            <label htmlFor="input-weight-grams" className="text-xs font-bold text-acai-100 block mb-1.5">
              Ajustar peso na balança (em gramas):
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => adjustSimulatedWeight(-50)}
                className="bg-white/10 hover:bg-white/20 active:scale-95 text-white font-bold px-3.5 py-2.5 rounded-xl border border-white/15 transition cursor-pointer text-sm"
              >
                -50 g
              </button>

              <div className="relative flex-1">
                <input
                  id="input-weight-grams"
                  type="number"
                  min="20"
                  max="5000"
                  step="10"
                  value={simulatedWeightGrams}
                  onChange={(e) => setSimulatedWeight(Number(e.target.value) || 0)}
                  className="w-full bg-white text-acai-950 font-mono font-extrabold text-center text-lg py-2 px-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 pointer-events-none">
                  gramas
                </span>
              </div>

              <button
                type="button"
                onClick={() => adjustSimulatedWeight(50)}
                className="bg-white/10 hover:bg-white/20 active:scale-95 text-white font-bold px-3.5 py-2.5 rounded-xl border border-white/15 transition cursor-pointer text-sm"
              >
                +50 g
              </button>
            </div>
          </div>

          <div>
            <span className="text-[11px] text-acai-200 block mb-1.5">Porções rápidas para teste:</span>
            <div className="grid grid-cols-5 gap-1.5">
              {PRESET_WEIGHTS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setSimulatedWeight(w)}
                  className="preset-weight-btn bg-acai-950/50 hover:bg-acai-950 text-xs font-mono font-bold py-1.5 rounded-lg border border-acai-500/40 transition cursor-pointer"
                >
                  {w}g
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={addSelfServiceToComanda}
            className="w-full bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-acai-950 font-extrabold py-3 px-5 rounded-xl shadow-lg flex items-center justify-center gap-2 transition cursor-pointer text-sm sm:text-base"
          >
            <i className="fa-solid fa-scale-unbalanced-flip"></i>
            <span>Adicionar à comanda</span>
          </button>
        </div>
      </div>
    </div>
  );
};
