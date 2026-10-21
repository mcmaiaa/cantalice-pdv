/**
 * Componente da Tela 3 — Modal de Detalhes e Edição do Pedido (Sobre a Tela 1)
 */

import { FIXED_PRODUCTS_CATALOG } from '../config/catalog.js';
import {
  formatBRL,
  roundCurrency,
  calculateSelfServiceValue
} from '../utils/formatters.js';
import {
  getActiveModalOrder,
  getIsModalEditing,
  getModalDraftItems,
  getModalHasUnsavedChanges,
  getCurrentPricePerKg,
  openModalOrderState,
  closeModalOrderState,
  enterModalEditState,
  cancelModalEditState,
  modalAdjustFixedQtyState,
  modalAdjustSelfServiceWeightState,
  modalSetSelfServiceWeightState,
  modalRemoveItemState,
  modalAddSelfServiceItemState,
  modalAddFixedProductState,
  saveModalChangesState,
  markModalOrderAsPaidState
} from '../state/store.js';
import { showToast } from './Header.js';

let onOrdersBoardUpdatedCallback = null;

function populateModalFixedProductSelect() {
  const select = document.getElementById('modal-select-fixed-product');
  if (!select) return;
  select.innerHTML = FIXED_PRODUCTS_CATALOG.map(
    (p) => `<option value="${p.id}">${p.name} — ${formatBRL(p.price)}</option>`
  ).join('');
}

export function updateModalSelfServicePreview() {
  const weightInput = document.getElementById('modal-new-selfservice-weight');
  const previewEl = document.getElementById('modal-new-selfservice-preview');
  const kgLabel = document.getElementById('modal-edit-kg-label');
  if (!weightInput || !previewEl || !kgLabel) return;

  const currentPricePerKg = getCurrentPricePerKg();
  const weight = parseInt(weightInput.value, 10) || 0;
  const sub = calculateSelfServiceValue(weight, currentPricePerKg);
  kgLabel.textContent = `${formatBRL(currentPricePerKg)}/kg`;
  previewEl.textContent = formatBRL(sub);
}

export function renderModalContent() {
  const order = getActiveModalOrder();
  if (!order) return;

  const isModalEditing = getIsModalEditing();
  const modalDraftItems = getModalDraftItems();
  const itemsToDisplay = isModalEditing ? modalDraftItems : order.items;
  const isPending = order.status === 'PENDING';

  // Cabeçalho
  document.getElementById('modal-order-short-id').textContent = order.code;
  document.getElementById('modal-order-title').textContent = `Pedido ${order.code}`;
  document.getElementById('modal-order-datetime').textContent = `Registrado em ${order.date} às ${order.time}`;

  const statusBadgeContainer = document.getElementById('modal-status-badge');
  if (isPending) {
    statusBadgeContainer.innerHTML = `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-400 text-acai-950">
        <span class="w-2 h-2 rounded-full bg-acai-950 animate-pulse"></span>
        Pendente
      </span>
    `;
  } else {
    statusBadgeContainer.innerHTML = `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-400 text-emerald-950">
        <i class="fa-solid fa-check"></i>
        Pago
      </span>
    `;
  }

  // Banners e painéis de edição
  const editBanner = document.getElementById('modal-edit-banner');
  const addItemsPanel = document.getElementById('modal-add-items-panel');
  const emptyWarning = document.getElementById('modal-empty-warning');
  const btnStartEdit = document.getElementById('btn-modal-start-edit');
  const btnSaveEdit = document.getElementById('btn-modal-save-edit');
  const btnCancelEdit = document.getElementById('btn-modal-cancel-edit');
  const actionHeader = document.getElementById('modal-table-action-header');

  if (isModalEditing) {
    editBanner.classList.remove('hidden');
    addItemsPanel.classList.remove('hidden');
    btnStartEdit.classList.add('hidden');
    btnSaveEdit.classList.remove('hidden');
    btnCancelEdit.classList.remove('hidden');
    actionHeader.textContent = 'Remover';
    updateModalSelfServicePreview();
  } else {
    editBanner.classList.add('hidden');
    addItemsPanel.classList.add('hidden');
    btnStartEdit.classList.remove('hidden');
    btnSaveEdit.classList.add('hidden');
    btnCancelEdit.classList.add('hidden');
    actionHeader.textContent = 'Editar';
  }

  if (isModalEditing && itemsToDisplay.length === 0) {
    emptyWarning.classList.remove('hidden');
    btnSaveEdit.disabled = true;
    btnSaveEdit.classList.add('opacity-40', 'cursor-not-allowed');
  } else {
    emptyWarning.classList.add('hidden');
    btnSaveEdit.disabled = false;
    btnSaveEdit.classList.remove('opacity-40', 'cursor-not-allowed');
  }

  // Botão de pagamento no rodapé do modal
  const btnMarkPaid = document.getElementById('btn-modal-mark-paid');
  const badgeAlreadyPaid = document.getElementById('badge-modal-already-paid');

  if (isPending) {
    btnMarkPaid.classList.remove('hidden');
    badgeAlreadyPaid.classList.add('hidden');
    badgeAlreadyPaid.classList.remove('flex');
  } else {
    btnMarkPaid.classList.add('hidden');
    badgeAlreadyPaid.classList.remove('hidden');
    badgeAlreadyPaid.classList.add('flex');
  }

  // Renderização das linhas da tabela
  const tbody = document.getElementById('modal-items-tbody');

  if (itemsToDisplay.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-8 text-center text-gray-400 text-sm">
          Nenhum item na comanda. Adicione pelo menos um item abaixo para salvar.
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = itemsToDisplay
      .map((item) => {
        if (item.type === 'SELF_SERVICE') {
          const weightControlHtml = isModalEditing
            ? `<div class="inline-flex items-center gap-1 bg-acai-50 border border-acai-200 rounded-lg px-2 py-1">
                 <button type="button" data-modal-action="adjust-weight" data-uid="${item.uid}" data-delta="-50" class="w-6 h-6 rounded bg-white hover:bg-gray-100 text-acai-900 font-bold text-xs cursor-pointer">-50</button>
                 <input
                   type="number"
                   min="20"
                   max="5000"
                   step="10"
                   value="${item.weightGrams}"
                   data-modal-weight-input="${item.uid}"
                   class="w-16 text-center font-mono font-bold text-xs bg-white border border-gray-200 rounded py-1"
                 />
                 <span class="text-xs font-mono text-gray-600">g</span>
                 <button type="button" data-modal-action="adjust-weight" data-uid="${item.uid}" data-delta="50" class="w-6 h-6 rounded bg-white hover:bg-gray-100 text-acai-900 font-bold text-xs cursor-pointer">+50</button>
               </div>`
            : `<span class="font-mono font-bold text-acai-900 bg-acai-50 px-2.5 py-1 rounded-lg">${item.weightGrams} g</span>`;

          const rowActionHtml = isModalEditing
            ? `<button
                 type="button"
                 data-modal-action="remove-item"
                 data-uid="${item.uid}"
                 class="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center mx-auto transition cursor-pointer"
                 title="Remover item"
               >
                 <i class="fa-regular fa-trash-can"></i>
               </button>`
            : `<button
                 type="button"
                 data-modal-action="enter-edit"
                 class="text-xs font-bold text-acai-700 hover:text-acai-900 underline cursor-pointer"
               >
                 Alterar
               </button>`;

          return `
            <tr class="hover:bg-gray-50/80">
              <td class="py-3.5 px-4">
                <div class="flex items-center gap-2">
                  <span class="w-7 h-7 rounded-lg bg-acai-100 text-acai-800 flex items-center justify-center text-xs shrink-0">
                    <i class="fa-solid fa-scale-balanced"></i>
                  </span>
                  <div>
                    <span class="font-bold text-gray-900 block">${item.name}</span>
                    <span class="text-[11px] text-gray-500">Porção pesada na balança</span>
                  </div>
                </div>
              </td>
              <td class="py-3.5 px-4 text-center">${weightControlHtml}</td>
              <td class="py-3.5 px-4 text-right font-mono text-xs text-gray-600">${formatBRL(item.pricePerKg)} /kg</td>
              <td data-modal-subtotal-uid="${item.uid}" class="py-3.5 px-4 text-right font-mono font-extrabold text-acai-900">${formatBRL(item.subtotal)}</td>
              <td class="py-3.5 px-4 text-center">${rowActionHtml}</td>
            </tr>
          `;
        }

        // Item de Preço Fixo
        const qtyControlHtml = isModalEditing
          ? `<div class="inline-flex items-center gap-1.5 bg-gray-100 border border-gray-200 rounded-lg p-1">
               <button type="button" data-modal-action="adjust-qty" data-uid="${item.uid}" data-delta="-1" class="w-6 h-6 rounded bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs cursor-pointer">-</button>
               <span class="font-mono font-extrabold text-xs px-2">${item.quantity} un.</span>
               <button type="button" data-modal-action="adjust-qty" data-uid="${item.uid}" data-delta="1" class="w-6 h-6 rounded bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs cursor-pointer">+</button>
             </div>`
          : `<span class="font-mono font-bold text-gray-800">${item.quantity} un.</span>`;

        const rowActionHtml = isModalEditing
          ? `<button
               type="button"
               data-modal-action="remove-item"
               data-uid="${item.uid}"
               class="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center mx-auto transition cursor-pointer"
               title="Remover item"
             >
               <i class="fa-regular fa-trash-can"></i>
             </button>`
          : `<button
               type="button"
               data-modal-action="enter-edit"
               class="text-xs font-bold text-acai-700 hover:text-acai-900 underline cursor-pointer"
             >
               Alterar
             </button>`;

        return `
          <tr class="hover:bg-gray-50/80">
            <td class="py-3.5 px-4">
              <div class="flex items-center gap-2">
                <span class="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center text-xs shrink-0">
                  <i class="fa-solid fa-tag"></i>
                </span>
                <div>
                  <span class="font-bold text-gray-900 block">${item.name}</span>
                  <span class="text-[11px] text-gray-500">Produto de preço fixo</span>
                </div>
              </div>
            </td>
            <td class="py-3.5 px-4 text-center">${qtyControlHtml}</td>
            <td class="py-3.5 px-4 text-right font-mono text-xs text-gray-600">${formatBRL(item.unitPrice)} un.</td>
            <td class="py-3.5 px-4 text-right font-mono font-extrabold text-acai-900">${formatBRL(item.subtotal)}</td>
            <td class="py-3.5 px-4 text-center">${rowActionHtml}</td>
          </tr>
        `;
      })
      .join('');
  }

  // Total consolidado no modal
  const calculatedTotal = roundCurrency(
    itemsToDisplay.reduce((acc, item) => acc + item.subtotal, 0)
  );
  document.getElementById('modal-total-amount').textContent = formatBRL(calculatedTotal);
  document.getElementById('modal-items-summary-count').textContent = `${itemsToDisplay.length} ${itemsToDisplay.length === 1 ? 'linha na comanda' : 'linhas na comanda'}`;
}

export function openOrderModal(orderId) {
  const order = openModalOrderState(orderId);
  if (!order) return;

  populateModalFixedProductSelect();
  renderModalContent();

  const modal = document.getElementById('modal-order-details');
  modal?.classList.remove('hidden');
}

export function requestCloseModal() {
  if (getIsModalEditing() && getModalHasUnsavedChanges()) {
    const discard = window.confirm(
      'Você fez alterações na comanda que ainda não foram salvas. Deseja descartar as alterações e fechar?'
    );
    if (!discard) return;
  }

  closeModalOrderState();
  document.getElementById('modal-order-details')?.classList.add('hidden');
  if (onOrdersBoardUpdatedCallback) onOrdersBoardUpdatedCallback();
}

export function initOrderDetailsModal({ onOrdersBoardUpdated }) {
  onOrdersBoardUpdatedCallback = onOrdersBoardUpdated;

  const modalBackdrop = document.getElementById('modal-order-details');
  const btnCloseTop = document.getElementById('btn-modal-close-top');
  const btnCloseBottom = document.getElementById('btn-modal-close-bottom');
  const btnStartEdit = document.getElementById('btn-modal-start-edit');
  const btnSaveEdit = document.getElementById('btn-modal-save-edit');
  const btnCancelEdit = document.getElementById('btn-modal-cancel-edit');
  const btnMarkPaid = document.getElementById('btn-modal-mark-paid');
  const inputNewSelfServiceWeight = document.getElementById('modal-new-selfservice-weight');
  const btnAddSelfService = document.getElementById('btn-modal-add-selfservice');
  const btnAddFixed = document.getElementById('btn-modal-add-fixed');
  const tbody = document.getElementById('modal-items-tbody');

  modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      requestCloseModal();
    }
  });

  btnCloseTop?.addEventListener('click', requestCloseModal);
  btnCloseBottom?.addEventListener('click', requestCloseModal);

  btnStartEdit?.addEventListener('click', () => {
    enterModalEditState();
    renderModalContent();
  });

  btnCancelEdit?.addEventListener('click', () => {
    cancelModalEditState();
    renderModalContent();
  });

  btnSaveEdit?.addEventListener('click', () => {
    if (getModalDraftItems().length === 0) {
      showToast('Adicione pelo menos um item antes de salvar o pedido.', 'warning');
      return;
    }
    const savedOrder = saveModalChangesState();
    if (savedOrder) {
      renderModalContent();
      if (onOrdersBoardUpdatedCallback) onOrdersBoardUpdatedCallback();
      showToast(`Alterações no Pedido ${savedOrder.code} salvas com sucesso!`, 'success');
    }
  });

  btnMarkPaid?.addEventListener('click', () => {
    const result = markModalOrderAsPaidState();
    if (result.error === 'empty') {
      showToast('Não é possível salvar um pedido sem itens.', 'warning');
      return;
    }
    if (result.order) {
      renderModalContent();
      if (onOrdersBoardUpdatedCallback) onOrdersBoardUpdatedCallback();
      showToast(`Pagamento do Pedido ${result.order.code} confirmado!`, 'paid');
    }
  });

  inputNewSelfServiceWeight?.addEventListener('input', updateModalSelfServicePreview);

  btnAddSelfService?.addEventListener('click', () => {
    const weight = inputNewSelfServiceWeight ? inputNewSelfServiceWeight.value : 0;
    const added = modalAddSelfServiceItemState(weight);
    if (!added) {
      showToast('Informe um peso válido em gramas.', 'warning');
      return;
    }
    renderModalContent();
  });

  btnAddFixed?.addEventListener('click', () => {
    const select = document.getElementById('modal-select-fixed-product');
    if (!select) return;
    const added = modalAddFixedProductState(select.value);
    if (added) {
      renderModalContent();
    }
  });

  // Delegação de eventos para a tabela de itens do modal
  tbody?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-modal-action]');
    if (!btn) return;

    const action = btn.dataset.modalAction;
    const uid = btn.dataset.uid;

    if (action === 'enter-edit') {
      enterModalEditState();
      renderModalContent();
    } else if (action === 'remove-item') {
      modalRemoveItemState(uid);
      renderModalContent();
    } else if (action === 'adjust-weight') {
      const delta = parseInt(btn.dataset.delta, 10);
      modalAdjustSelfServiceWeightState(uid, delta);
      renderModalContent();
    } else if (action === 'adjust-qty') {
      const delta = parseInt(btn.dataset.delta, 10);
      modalAdjustFixedQtyState(uid, delta);
      renderModalContent();
    }
  });

  tbody?.addEventListener('input', (e) => {
    const weightInput = e.target.closest('[data-modal-weight-input]');
    if (!weightInput) return;

    const uid = weightInput.dataset.modalWeightInput;
    const res = modalSetSelfServiceWeightState(uid, weightInput.value);
    if (res) {
      const subCell = tbody.querySelector(`[data-modal-subtotal-uid="${uid}"]`);
      if (subCell) {
        subCell.textContent = formatBRL(res.item.subtotal);
      }
      const totalEl = document.getElementById('modal-total-amount');
      if (totalEl) {
        totalEl.textContent = formatBRL(res.newTotal);
      }
    }
  });
}
