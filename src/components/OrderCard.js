/**
 * Componente do Card estilo Post-it da Tela 1 (Quadro de Pedidos)
 */

import { formatBRL } from '../utils/formatters.js';

export function createOrderCardHTML(order) {
  const isPending = order.status === 'PENDING';

  // Resumo de até 3 linhas + indicador se houver mais
  const maxVisibleItems = 3;
  const visibleItems = order.items.slice(0, maxVisibleItems);
  const remainingCount = order.items.length - visibleItems.length;

  const itemsHtml = visibleItems
    .map((item) => {
      if (item.type === 'SELF_SERVICE') {
        return `
          <li class="flex items-center justify-between text-xs text-gray-800 py-1 border-b border-amber-300/60 last:border-b-0">
            <span class="font-semibold truncate pr-2 flex items-center gap-1.5">
              <i class="fa-solid fa-scale-balanced text-acai-700 text-[11px]"></i>
              ${item.name} <strong class="font-mono text-acai-900">(${item.weightGrams} g)</strong>
            </span>
            <span class="font-mono font-bold text-gray-900 shrink-0">${formatBRL(item.subtotal)}</span>
          </li>
        `;
      }
      return `
        <li class="flex items-center justify-between text-xs text-gray-800 py-1 border-b border-amber-300/60 last:border-b-0">
          <span class="font-medium truncate pr-2">
            <strong class="font-extrabold text-acai-900">${item.quantity}x</strong> ${item.name}
          </span>
          <span class="font-mono font-bold text-gray-900 shrink-0">${formatBRL(item.subtotal)}</span>
        </li>
      `;
    })
    .join('');

  const extraItemsHtml =
    remainingCount > 0
      ? `<li class="text-[11px] font-bold text-acai-800 pt-1">+ ${remainingCount} ${remainingCount === 1 ? 'outro item' : 'outros itens'} na comanda...</li>`
      : '';

  const statusBadgeHtml = isPending
    ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-900 border border-amber-500/40">
         <span class="w-2 h-2 rounded-full bg-amber-600 animate-pulse"></span>
         Pendente
       </span>`
    : `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
         <i class="fa-solid fa-check text-emerald-600"></i>
         Pago
       </span>`;

  const paymentActionHtml = isPending
    ? `<button
         type="button"
         data-action="mark-paid-card"
         data-order-id="${order.id}"
         class="w-full bg-acai-800 hover:bg-acai-900 active:scale-[0.99] text-white font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
       >
         <i class="fa-solid fa-check-circle text-amber-300"></i>
         <span>Marcar como pago</span>
       </button>`
    : `<div class="w-full bg-emerald-600/10 border border-emerald-500/30 text-emerald-900 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 select-none">
         <i class="fa-solid fa-circle-check text-emerald-600"></i>
         <span>Pagamento confirmado</span>
       </div>`;

  return `
    <article
      data-order-card-id="${order.id}"
      class="postit-card ${isPending ? 'bg-postit-bg hover:bg-postit-hover border-postit-border' : 'bg-postit-paid hover:bg-postit-bg border-amber-200'} border-2 rounded-2xl p-5 flex flex-col justify-between min-h-[290px] shadow-sm cursor-pointer relative group"
    >
      <!-- Topo: Data/Hora + Status -->
      <div>
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-amber-300/80">
          <div class="flex items-center gap-1.5 bg-amber-300/60 text-acai-950 px-2.5 py-1 rounded-lg font-mono text-xs font-bold">
            <i class="fa-regular fa-clock text-acai-800"></i>
            <span>${order.date} • ${order.time}</span>
          </div>
          ${statusBadgeHtml}
        </div>

        <!-- Identificador do Pedido + Indicação de Clique -->
        <div class="flex items-baseline justify-between mt-3 mb-2">
          <h3 class="text-lg font-extrabold text-acai-950 tracking-tight">
            Pedido ${order.code}
          </h3>
          <span class="text-[11px] font-bold text-acai-700 group-hover:text-acai-900 flex items-center gap-1 transition">
            <span>Ver detalhes</span>
            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
          </span>
        </div>

        <!-- Lista Resumida de Produtos -->
        <ul class="bg-white/65 rounded-xl px-3 py-2 border border-amber-300/50 space-y-0.5 my-2">
          ${itemsHtml}
          ${extraItemsHtml}
        </ul>
      </div>

      <!-- Parte Inferior: Valor Total + Botão Marcar como Pago -->
      <div class="pt-3 mt-2 border-t border-amber-300/80 space-y-3">
        <div class="flex items-baseline justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-gray-700">Total do pedido</span>
          <span class="text-2xl font-extrabold font-mono text-acai-900">${formatBRL(order.total)}</span>
        </div>

        ${paymentActionHtml}
      </div>
    </article>
  `;
}
