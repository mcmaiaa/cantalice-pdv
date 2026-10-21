/**
 * Componente da Balança Digital Simulada (Self-service de Açaí por Peso) da Tela 2
 */

import { formatBRL, calculateSelfServiceValue } from '../utils/formatters.js';
import {
  getSimulatedWeightGrams,
  getCurrentPricePerKg,
  setPricePerKgState,
  setSimulatedWeightState,
  adjustSimulatedWeightState,
  addSelfServiceToComandaState
} from '../state/store.js';
import { showToast } from './Header.js';

export function updateScaleDisplay() {
  const simulatedWeightGrams = getSimulatedWeightGrams();
  const currentPricePerKg = getCurrentPricePerKg();

  const calculatedValue = calculateSelfServiceValue(
    simulatedWeightGrams,
    currentPricePerKg
  );
  const weightKgFormatted = (simulatedWeightGrams / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  });

  const weightDisplay = document.getElementById('scale-weight-display');
  const priceDisplay = document.getElementById('scale-price-display');
  const formulaHint = document.getElementById('scale-formula-hint');

  if (weightDisplay) weightDisplay.textContent = simulatedWeightGrams;
  if (priceDisplay) priceDisplay.textContent = formatBRL(calculatedValue);
  if (formulaHint) {
    formulaHint.textContent = `${weightKgFormatted} kg × ${formatBRL(currentPricePerKg)}`;
  }
}

export function initScaleSimulator({ onComandaUpdated }) {
  const inputKgPrice = document.getElementById('input-kg-price');
  const inputWeightGrams = document.getElementById('input-weight-grams');
  const btnAdjustMinus50 = document.getElementById('btn-weight-minus-50');
  const btnAdjustPlus50 = document.getElementById('btn-weight-plus-50');
  const btnAddSelfService = document.getElementById('btn-add-self-service');
  const presetContainer = document.getElementById('preset-weights-container');

  inputKgPrice?.addEventListener('input', (e) => {
    setPricePerKgState(e.target.value);
    updateScaleDisplay();
  });

  inputWeightGrams?.addEventListener('input', (e) => {
    const updated = setSimulatedWeightState(e.target.value);
    if (Number(inputWeightGrams.value) !== updated && e.target.value !== '') {
      inputWeightGrams.value = updated;
    }
    updateScaleDisplay();
  });

  btnAdjustMinus50?.addEventListener('click', () => {
    const updated = adjustSimulatedWeightState(-50);
    if (inputWeightGrams) inputWeightGrams.value = updated;
    updateScaleDisplay();
  });

  btnAdjustPlus50?.addEventListener('click', () => {
    const updated = adjustSimulatedWeightState(50);
    if (inputWeightGrams) inputWeightGrams.value = updated;
    updateScaleDisplay();
  });

  presetContainer?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset-weight]');
    if (!btn) return;
    const updated = setSimulatedWeightState(btn.dataset.presetWeight);
    if (inputWeightGrams) inputWeightGrams.value = updated;
    updateScaleDisplay();
  });

  btnAddSelfService?.addEventListener('click', () => {
    const weight = getSimulatedWeightGrams();
    const priceKg = getCurrentPricePerKg();

    if (weight <= 0) {
      showToast('Informe um peso válido maior que zero na balança.', 'warning');
      return;
    }
    if (priceKg <= 0) {
      showToast('Informe um preço por quilograma válido.', 'warning');
      return;
    }

    const added = addSelfServiceToComandaState();
    if (added) {
      if (onComandaUpdated) onComandaUpdated();
      showToast(
        `Self-service (${added.weightGrams} g — ${formatBRL(added.subtotal)}) adicionado à comanda!`
      );
    }
  });

  updateScaleDisplay();
}
