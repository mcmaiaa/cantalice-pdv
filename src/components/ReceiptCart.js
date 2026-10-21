/**
 * Componente da Comanda Lateral Estilo Nota de Restaurante na Tela 2
 */

import { formatBRL, roundCurrency } from '../utils/formatters.js';
import {
  getCurrentComandaItems,
  updateComandaFixedQuantityState,
  removeComandaItemState,
  clearComandaItemsState,
  finalizeNewOrderState
} from '../state/store.js';
import { showToast } from './Header.js';

export function renderComandaSidePanel() {
  const currentComandaItems = getCurrentComandaItems();
  const listEl = document.getElementById('new-order-items-list');
  const countEl = document.getElementById('ticket-total-count');
  const subtotalEl = document.getElementById('ticket-subtotal');
  const grandTotalEl = document.getElementById('ticket-grand-total');
  const finalizeBtn = document.getElementById('btn-finalize-order');
  const clearBtn = document.getElementById('btn-clear-comanda');

  if (!listEl || !countEl || !subtotalEl || !grandTotalEl || !finalizeBtn || !clearBtn) {
    return;
  }

  if (currentComandaItems.length === 0) {
    listEl.innerHTML = `
      <div class="h-56 flex flex-col items-center justify-center text-center px-4 text-gray-400">
        <div class="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center mb-3 text-gray-400">
          <i class="fa-solid fa-basket-shopping text-xl"></i>
        </div>
        <p class="text-sm font-bold text-gray-600">Comanda vazia</p>
        <p class="text-xs text-gray-400 mt-1">
          Pese uma porção de açaí no self-service ou clique em "Adicionar" nos produtos ao lado.
        </p>
      </div>
    `;
    countEl.textContent = '0 itens';
    subtotalEl.textContent = 'R$ 0,00';
    grandTotalEl.textContent = 'R$ 0,00';
    finalizeBtn.disabled = true;
    clearBtn.disabled = true;
    return;
  }

  let totalUnitsOrPortions = 0;
  let totalValue = 0;

  listEl.innerHTML = currentComandaItems
    .map((item) => {
      totalValue = roundCurrency(totalValue + item.subtotal);

      if (item.type === 'SELF_SERVICE') {
        totalUnitsOrPortions += 1;
        return `
          <div class="py-3 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="bg-acai-100 text-acai-800 text-[10px] font-extrabold px-2 py-0.5 rounded uppercase">
                  Peso
                </span>
                <h4 class="font-bold text-gray-900 text-sm truncate">${item.name}</h4>
              </div>
              <p class="text-xs text-gray-500 font-mono mt-0.5">
                <strong>${item.weightGrams} g</strong> × ${formatBRL(item.pricePerKg)}/kg
              </p>
            </div>

            <div class="flex items-center gap-2.5 shrink-0">
              <span class="font-mono font-extrabold text-sm text-acai-900">${formatBRL(item.subtotal)}</span>
              <button
                type="button"
                data-comanda-action="remove"
                data-uid="${item.uid}"
                class="w-7 h-7 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition cursor-pointer"
                title="Remover item"
              >
                <i class="fa-regular fa-trash-can text-xs"></i>
              </button>
            </div>
          </div>
        `;
      }

      totalUnitsOrPortions += item.quantity;
      return `
        <div class="py-3 flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <h4 class="font-bold text-gray-900 text-sm truncate">${item.name}</h4>
            <p class="text-xs text-gray-500 font-mono mt-0.5">
              ${formatBRL(item.unitPrice)} un.
            </p>
          </div>

          <!-- Controles de quantidade -->
          <div class="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5 border border-gray-200">
            <button
              type="button"
              data-comanda-action="qty"
              data-uid="${item.uid}"
              data-delta="-1"
              class="w-6 h-6 rounded-md bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs flex items-center justify-center shadow-sm cursor-pointer"
            >
              -
            </button>
            <span class="font-mono font-extrabold text-xs px-2 text-gray-900">${item.quantity}</span>
            <button
              type="button"
              data-comanda-action="qty"
              data-uid="${item.uid}"
              data-delta="1"
              class="w-6 h-6 rounded-md bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs flex items-center justify-center shadow-sm cursor-pointer"
            >
              +
            </button>
          </div>

          <div class="flex items-center gap-2 shrink-0 min-w-[85px] justify-end">
            <span class="font-mono font-extrabold text-sm text-acai-900">${formatBRL(item.subtotal)}</span>
            <button
              type="button"
              data-comanda-action="remove"
              data-uid="${item.uid}"
              class="w-7 h-7 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition cursor-pointer"
              title="Remover item"
            >
              <i class="fa-regular fa-trash-can text-xs"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  countEl.textContent = `${totalUnitsOrPortions} ${totalUnitsOrPortions === 1 ? 'item' : 'itens'}`;
  subtotalEl.textContent = formatBRL(totalValue);
  grandTotalEl.textContent = formatBRL(totalValue);
  finalizeBtn.disabled = false;
  clearBtn.disabled = false;
}

export function initReceiptCart({ onOrderFinalized, onCancelNewOrder }) {
  const listEl = document.getElementById('new-order-items-list');
  const btnFinalize = document.getElementById('btn-finalize-order');
  const btnClear = document.getElementById('btn-clear-comanda');
  const btnCancel = document.getElementById('btn-cancel-comanda');

  listEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-comanda-action]');
    if (!btn) return;

    const action = btn.dataset.comandaAction;
    const uid = btn.dataset.uid;

    if (action === 'qty') {
      const delta = parseInt(btn.dataset.delta, 10);
      updateComandaFixedQuantityState(uid, delta);
      renderComandaSidePanel();
    } else if (action === 'remove') {
      removeComandaItemState(uid);
      renderComandaSidePanel();
    }
  });

  btnClear?.addEventListener('click', () => {
    if (getCurrentComandaItems().length === 0) return;
    clearComandaItemsState();
    renderComandaSidePanel();
    showToast('Comanda limpa.', 'warning');
  });

  btnCancel?.addEventListener('click', () => {
    if (onCancelNewOrder) onCancelNewOrder();
  });

  btnFinalize?.addEventListener('click', () => {
    const newOrder = finalizeNewOrderState();
    if (newOrder && onOrderFinalized) {
      onOrderFinalized(newOrder);
    }
  });
}
