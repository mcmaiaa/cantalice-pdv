/**
 * Controlador da Tela 1 — Quadro de Pedidos (OrdersBoardView)
 */

import {
  getOrders,
  getCurrentFilter,
  setFilterState,
  markOrderPaidById,
  clearAllOrdersState,
  restoreDemoOrdersState
} from '../state/store.js';
import { createOrderCardHTML } from '../components/OrderCard.js';
import { showToast } from '../components/Header.js';

export function setOrderFilter(filter) {
  setFilterState(filter);
  ['ALL', 'PENDING', 'PAID'].forEach((f) => {
    const btn = document.getElementById(`filter-btn-${f}`);
    if (!btn) return;
    if (f === filter) {
      btn.className =
        'px-4 py-1.5 rounded-lg text-sm font-bold transition cursor-pointer bg-acai-100 text-acai-900 flex items-center gap-1.5';
    } else {
      btn.className =
        'px-4 py-1.5 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer flex items-center gap-1.5';
    }
  });
  renderOrdersBoard();
}

export function renderOrdersBoard() {
  const orders = getOrders();
  const currentFilter = getCurrentFilter();

  const grid = document.getElementById('orders-grid');
  const emptyState = document.getElementById('orders-empty-state');
  const badge = document.getElementById('header-orders-badge');
  const btnRestoreDemo = document.getElementById('btn-restore-demo');

  if (!grid || !emptyState || !badge || !btnRestoreDemo) return;

  // Contadores
  const totalCount = orders.length;
  const pendingCount = orders.filter((o) => o.status === 'PENDING').length;
  const paidCount = orders.filter((o) => o.status === 'PAID').length;

  document.getElementById('count-all').textContent = totalCount;
  document.getElementById('count-pending').textContent = pendingCount;
  document.getElementById('count-paid').textContent = paidCount;
  badge.textContent = `${totalCount} ${totalCount === 1 ? 'pedido' : 'pedidos'}`;

  if (totalCount === 0) {
    btnRestoreDemo.classList.remove('hidden');
  } else {
    btnRestoreDemo.classList.add('hidden');
  }

  // Filtragem
  const filteredOrders = orders.filter((order) => {
    if (currentFilter === 'PENDING') return order.status === 'PENDING';
    if (currentFilter === 'PAID') return order.status === 'PAID';
    return true;
  });

  if (orders.length === 0) {
    grid.classList.add('hidden');
    emptyState.classList.remove('hidden');
    emptyState.classList.add('flex');
    return;
  }

  emptyState.classList.add('hidden');
  emptyState.classList.remove('flex');
  grid.classList.remove('hidden');

  if (filteredOrders.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full bg-white border border-acai-100 rounded-2xl p-10 text-center">
        <p class="text-base font-bold text-acai-900">Nenhum pedido encontrado neste filtro.</p>
        <button type="button" data-action="reset-filter-all" class="mt-3 text-sm font-bold text-acai-700 underline cursor-pointer">
          Ver todos os pedidos
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = filteredOrders.map((order) => createOrderCardHTML(order)).join('');
}

export function initOrdersBoardView({ onOpenOrderModal, onGoToNewOrderScreen }) {
  const filterAllBtn = document.getElementById('filter-btn-ALL');
  const filterPendingBtn = document.getElementById('filter-btn-PENDING');
  const filterPaidBtn = document.getElementById('filter-btn-PAID');
  const btnClearAllTest = document.getElementById('btn-clear-orders-test');
  const btnRestoreDemo = document.getElementById('btn-restore-demo');
  const btnEmptyFirstOrder = document.getElementById('btn-empty-first-order');
  const btnEmptyRestoreDemo = document.getElementById('btn-empty-restore-demo');
  const grid = document.getElementById('orders-grid');

  filterAllBtn?.addEventListener('click', () => setOrderFilter('ALL'));
  filterPendingBtn?.addEventListener('click', () => setOrderFilter('PENDING'));
  filterPaidBtn?.addEventListener('click', () => setOrderFilter('PAID'));

  btnClearAllTest?.addEventListener('click', () => {
    clearAllOrdersState();
    renderOrdersBoard();
    showToast('Quadro limpo para demonstrar o estado vazio.', 'warning');
  });

  const handleRestoreDemo = () => {
    restoreDemoOrdersState();
    setOrderFilter('ALL');
    showToast('Pedidos demonstrativos restaurados!', 'success');
  };

  btnRestoreDemo?.addEventListener('click', handleRestoreDemo);
  btnEmptyRestoreDemo?.addEventListener('click', handleRestoreDemo);
  btnEmptyFirstOrder?.addEventListener('click', onGoToNewOrderScreen);

  // Event delegation para os cards e botões da grade
  grid?.addEventListener('click', (event) => {
    const resetFilterBtn = event.target.closest('[data-action="reset-filter-all"]');
    if (resetFilterBtn) {
      setOrderFilter('ALL');
      return;
    }

    const markPaidBtn = event.target.closest('[data-action="mark-paid-card"]');
    if (markPaidBtn) {
      event.stopPropagation();
      const orderId = parseInt(markPaidBtn.dataset.orderId, 10);
      const updated = markOrderPaidById(orderId);
      if (updated) {
        renderOrdersBoard();
        showToast(`Pedido ${updated.code} marcado como pago!`, 'paid');
      }
      return;
    }

    const cardEl = event.target.closest('[data-order-card-id]');
    if (cardEl) {
      const orderId = parseInt(cardEl.dataset.orderCardId, 10);
      if (!isNaN(orderId) && onOpenOrderModal) {
        onOpenOrderModal(orderId);
      }
    }
  });
}
