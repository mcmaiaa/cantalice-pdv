/**
 * Componente de Cabeçalhos, Relógio em Tempo Real e Sistema de Notificações (Toast)
 */

import { getCurrentBRDateTime } from '../utils/formatters.js';

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  const colors = {
    success: 'bg-acai-900 text-white border-amber-400',
    paid: 'bg-emerald-800 text-white border-emerald-400',
    warning: 'bg-amber-900 text-white border-amber-300'
  };
  const icons = {
    success: 'fa-circle-check text-amber-300',
    paid: 'fa-cash-register text-emerald-300',
    warning: 'fa-triangle-exclamation text-amber-300'
  };

  toast.className = `pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border-l-4 text-sm font-semibold transition-all duration-300 ${colors[type] || colors.success}`;
  toast.innerHTML = `
    <i class="fa-solid ${icons[type] || icons.success} text-base"></i>
    <span>${message}</span>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 250);
  }, 3000);
}

export function updateHeaderClock() {
  const { date, time } = getCurrentBRDateTime();
  const clockEl = document.getElementById('live-clock');
  if (clockEl) {
    clockEl.textContent = `${date} • ${time}`;
  }
}

export function initHeaders({ onGoToNewOrderScreen, onBackFromNewOrder }) {
  const btnGoToNewOrder = document.getElementById('btn-header-new-order');
  btnGoToNewOrder?.addEventListener('click', onGoToNewOrderScreen);

  const btnBackToOrders = document.getElementById('btn-back-to-orders');
  btnBackToOrders?.addEventListener('click', onBackFromNewOrder);

  updateHeaderClock();
  setInterval(updateHeaderClock, 15000);
}
