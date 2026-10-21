/**
 * Controlador da Tela 2 — Adicionar Novo Pedido (NewOrderView)
 */

import { FIXED_PRODUCTS_CATALOG } from '../config/catalog.js';
import {
  formatBRL,
  formatOrderCode,
  getCurrentBRDateTime
} from '../utils/formatters.js';
import {
  getNextOrderSequence,
  getCurrentComandaItems,
  getSimulatedWeightGrams,
  getCurrentFilter,
  resetComandaSession,
  clearComandaItemsState,
  addFixedProductToComandaState
} from '../state/store.js';
import {
  initScaleSimulator,
  updateScaleDisplay
} from '../components/ScaleSimulator.js';
import {
  initReceiptCart,
  renderComandaSidePanel
} from '../components/ReceiptCart.js';
import { renderOrdersBoard, setOrderFilter } from './OrdersBoardView.js';
import { showToast } from '../components/Header.js';

export function renderFixedProductsCatalog() {
  const container = document.getElementById('fixed-products-grid');
  if (!container) return;

  container.innerHTML = FIXED_PRODUCTS_CATALOG.map(
    (prod) => `
      <div class="bg-white rounded-2xl p-4 border border-acai-100 shadow-sm hover:shadow-md hover:border-acai-300 transition flex flex-col justify-between gap-4">
        <div class="flex items-start gap-3.5">
          <div class="w-12 h-12 rounded-2xl ${prod.colorClass} flex items-center justify-center shrink-0 text-xl shadow-inner">
            <i class="fa-solid ${prod.icon}"></i>
          </div>
          <div class="min-w-0 flex-1">
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-600">
              ${prod.badge}
            </span>
            <h4 class="font-extrabold text-gray-900 text-sm mt-1 leading-snug">${prod.name}</h4>
            <p class="text-xs text-gray-500 mt-0.5 line-clamp-1">${prod.description}</p>
          </div>
        </div>

        <div class="flex items-center justify-between pt-3 border-t border-gray-100">
          <div>
            <span class="text-[10px] uppercase text-gray-400 font-bold block">Preço fixo</span>
            <span class="text-lg font-extrabold font-mono text-acai-900">${formatBRL(prod.price)}</span>
          </div>
          <button
            type="button"
            data-add-fixed-id="${prod.id}"
            class="bg-acai-100 hover:bg-acai-700 text-acai-900 hover:text-white font-extrabold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <i class="fa-solid fa-plus"></i>
            <span>Adicionar</span>
          </button>
        </div>
      </div>
    `
  ).join('');
}

export function goToNewOrderScreen() {
  const kgInput = document.getElementById('input-kg-price');
  resetComandaSession(kgInput ? kgInput.value : 60.0);

  const { date, time } = getCurrentBRDateTime();
  const provisionalCode = formatOrderCode(getNextOrderSequence());

  document.getElementById('new-order-provisional-badge').textContent = `Pedido ${provisionalCode}`;
  document.getElementById('ticket-number-display').textContent = provisionalCode;
  document.getElementById('ticket-datetime-display').textContent = `${date} • ${time}`;

  const weightInput = document.getElementById('input-weight-grams');
  if (weightInput) weightInput.value = getSimulatedWeightGrams();

  updateScaleDisplay();
  renderComandaSidePanel();
  renderFixedProductsCatalog();

  document.getElementById('screen-orders').classList.add('hidden');
  document.getElementById('screen-new-order').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function handleBackFromNewOrder() {
  if (getCurrentComandaItems().length > 0) {
    const confirmLeave = window.confirm(
      'Existem itens na comanda atual que ainda não foram finalizados. Deseja descartar esta comanda e voltar para o quadro de pedidos?'
    );
    if (!confirmLeave) return;
  }
  clearComandaItemsState();
  document.getElementById('screen-new-order').classList.add('hidden');
  document.getElementById('screen-orders').classList.remove('hidden');
  renderOrdersBoard();
}

export function initNewOrderView() {
  initScaleSimulator({
    onComandaUpdated: () => renderComandaSidePanel()
  });

  initReceiptCart({
    onCancelNewOrder: () => handleBackFromNewOrder(),
    onOrderFinalized: (newOrder) => {
      if (getCurrentFilter() === 'PAID') {
        setOrderFilter('ALL');
      } else {
        renderOrdersBoard();
      }
      document.getElementById('screen-new-order').classList.add('hidden');
      document.getElementById('screen-orders').classList.remove('hidden');
      showToast(`Pedido ${newOrder.code} criado com status Pendente!`, 'success');
    }
  });

  renderFixedProductsCatalog();

  const catalogGrid = document.getElementById('fixed-products-grid');
  catalogGrid?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-fixed-id]');
    if (!btn) return;
    addFixedProductToComandaState(btn.dataset.addFixedId);
    renderComandaSidePanel();
  });
}
