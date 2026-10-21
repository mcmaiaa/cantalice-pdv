/**
 * Componente dos Modais Auxiliares:
 * 1. Modal Rápido de Confirmação de Pagamento (acionado direto do Card Post-it)
 * 2. Modal de Configuração do Webhook do Google Planilhas (Apps Script)
 */

import { paymentMethods } from '../config/paymentMethods.js';
import { padOrderNumber } from '../utils/formatters.js';
import {
  getQuickPayOrderId,
  setQuickPayOrderId,
  markOrderPaid,
  getSheetWebhookUrl,
  setSheetWebhookUrl
} from '../state/store.js';
import { sendOrderToGoogleSheet } from '../services/sheetsService.js';

let onOrdersUpdatedCallback = null;
let onNotifyCallback = null;

/**
 * Popula todos os elementos <select> de formas de pagamento com taxas da aba Taxas_Metas
 */
export function populatePaymentSelects() {
  const html = paymentMethods
    .map(
      (m) =>
        `<option value="${m.name}">${m.name} (${m.fee.toFixed(1).replace('.', ',')}%)</option>`
    )
    .join('');

  const modalPaySelect = document.getElementById('modal-payment-method');
  const quickPaySelect = document.getElementById('quick-pay-method');

  if (modalPaySelect) modalPaySelect.innerHTML = html;
  if (quickPaySelect) quickPaySelect.innerHTML = html;
}

// ================= MODAL RÁPIDO DE PAGAMENTO =================

/**
 * Abre o modal rápido de pagamento para um pedido específico
 * @param {number} orderId
 */
export function openQuickPayModal(orderId) {
  setQuickPayOrderId(orderId);
  const titleEl = document.getElementById('quick-pay-title');
  if (titleEl) {
    titleEl.textContent = `Receber Pedido ${padOrderNumber(orderId)}`;
  }

  const el = document.getElementById('quick-pay-overlay');
  if (el) {
    el.classList.remove('hidden');
    el.classList.add('flex');
  }
}

/**
 * Fecha o modal rápido de pagamento
 */
export function closeQuickPayModal() {
  setQuickPayOrderId(null);
  const el = document.getElementById('quick-pay-overlay');
  if (el) {
    el.classList.add('hidden');
    el.classList.remove('flex');
  }
}

/**
 * Confirma o pagamento rápido selecionado e envia para a planilha
 */
function confirmQuickPay() {
  const orderId = getQuickPayOrderId();
  if (!orderId) return;

  const method = document.getElementById('quick-pay-method')?.value || 'Pix';
  const updatedOrder = markOrderPaid(orderId, method);

  if (updatedOrder) {
    sendOrderToGoogleSheet(updatedOrder, onNotifyCallback);
    if (onOrdersUpdatedCallback) {
      onOrdersUpdatedCallback();
    }
  }

  closeQuickPayModal();
}

// ================= MODAL DE CONFIGURAÇÃO DA PLANILHA =================

/**
 * Abre o modal de configuração da URL do Google Apps Script
 */
export function openSheetConfigModal() {
  const inputEl = document.getElementById('webhook-url-input');
  if (inputEl) {
    inputEl.value = getSheetWebhookUrl();
  }

  const el = document.getElementById('sheet-config-overlay');
  if (el) {
    el.classList.remove('hidden');
    el.classList.add('flex');
  }
}

/**
 * Fecha o modal de configuração da planilha
 */
export function closeSheetConfigModal() {
  const el = document.getElementById('sheet-config-overlay');
  if (el) {
    el.classList.add('hidden');
    el.classList.remove('flex');
  }
}

/**
 * Salva a URL do Webhook no localStorage e fecha o modal
 */
function saveSheetConfig() {
  const inputEl = document.getElementById('webhook-url-input');
  const url = inputEl ? inputEl.value : '';
  setSheetWebhookUrl(url);
  closeSheetConfigModal();
  if (onNotifyCallback) {
    onNotifyCallback('Configuração salva!');
  }
}

/**
 * Inicializa os modais de Pagamento Rápido e Configuração do Google Sheets
 * @param {object} params
 * @param {() => void} params.onOrdersUpdated
 * @param {(msg: string) => void} params.onNotify
 */
export function initQuickPayAndConfigModals({ onOrdersUpdated, onNotify }) {
  onOrdersUpdatedCallback = onOrdersUpdated;
  onNotifyCallback = onNotify;

  // 1. Estrutura do Modal Rápido de Pagamento
  const quickPayOverlay = document.getElementById('quick-pay-overlay');
  if (quickPayOverlay) {
    quickPayOverlay.innerHTML = `
      <div class="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
        <div class="flex items-center justify-between">
          <h3 id="quick-pay-title" class="text-lg font-extrabold text-acai-900">Receber Pedido</h3>
          <button id="btn-close-quick-pay" type="button" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
        </div>
        <div>
          <label for="quick-pay-method" class="text-xs font-bold uppercase text-gray-500 block mb-1.5">Forma de Pagamento</label>
          <select id="quick-pay-method" class="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm font-semibold bg-white focus:outline-none focus:border-acai-600"></select>
        </div>
        <div class="flex gap-2 pt-1">
          <button id="btn-cancel-quick-pay" type="button" class="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm">Cancelar</button>
          <button id="btn-confirm-quick-pay" type="button" class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow">Confirmar</button>
        </div>
      </div>
    `;

    quickPayOverlay.addEventListener('click', (e) => {
      if (e.target === quickPayOverlay) closeQuickPayModal();
    });
    quickPayOverlay
      .querySelector('#btn-close-quick-pay')
      ?.addEventListener('click', closeQuickPayModal);
    quickPayOverlay
      .querySelector('#btn-cancel-quick-pay')
      ?.addEventListener('click', closeQuickPayModal);
    quickPayOverlay
      .querySelector('#btn-confirm-quick-pay')
      ?.addEventListener('click', confirmQuickPay);
  }

  // 2. Estrutura do Modal de Configuração da Planilha
  const sheetConfigOverlay = document.getElementById('sheet-config-overlay');
  if (sheetConfigOverlay) {
    sheetConfigOverlay.innerHTML = `
      <div class="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-extrabold text-acai-900">Integração com Google Planilhas</h3>
          <button id="btn-close-sheet-config" type="button" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
        </div>
        <div>
          <label for="webhook-url-input" class="text-xs font-bold text-gray-600 block mb-1">URL do Web App (Google Apps Script)</label>
          <input id="webhook-url-input" type="url" placeholder="https://script.google.com/macros/s/.../exec" class="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:border-acai-600" />
        </div>
        <div class="flex justify-end gap-2">
          <button id="btn-cancel-sheet-config" type="button" class="px-4 py-2 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm">Fechar</button>
          <button id="btn-save-sheet-config" type="button" class="px-4 py-2 rounded-xl bg-acai-700 hover:bg-acai-800 text-white font-bold text-sm">Salvar</button>
        </div>
      </div>
    `;

    sheetConfigOverlay.addEventListener('click', (e) => {
      if (e.target === sheetConfigOverlay) closeSheetConfigModal();
    });
    sheetConfigOverlay
      .querySelector('#btn-close-sheet-config')
      ?.addEventListener('click', closeSheetConfigModal);
    sheetConfigOverlay
      .querySelector('#btn-cancel-sheet-config')
      ?.addEventListener('click', closeSheetConfigModal);
    sheetConfigOverlay
      .querySelector('#btn-save-sheet-config')
      ?.addEventListener('click', saveSheetConfig);
  }
}
