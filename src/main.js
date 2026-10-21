/**
 * Ponto de Entrada Principal (main.js)
 * Inicializa cabeçalhos, relógio ao vivo, Quadro de Pedidos (Tela 1),
 * Tela de Novo Pedido com Balança Simulada (Tela 2) e Modal de Detalhes/Edição (Tela 3).
 */

import { initHeaders } from './components/Header.js';
import {
  initOrdersBoardView,
  renderOrdersBoard
} from './views/OrdersBoardView.js';
import {
  initNewOrderView,
  goToNewOrderScreen,
  handleBackFromNewOrder
} from './views/NewOrderView.js';
import {
  initOrderDetailsModal,
  openOrderModal
} from './components/OrderDetailsModal.js';

function bootstrapApp() {
  initHeaders({
    onGoToNewOrderScreen: () => goToNewOrderScreen(),
    onBackFromNewOrder: () => handleBackFromNewOrder()
  });

  initOrdersBoardView({
    onOpenOrderModal: (orderId) => openOrderModal(orderId),
    onGoToNewOrderScreen: () => goToNewOrderScreen()
  });

  initNewOrderView();

  initOrderDetailsModal({
    onOrdersBoardUpdated: () => renderOrdersBoard()
  });

  renderOrdersBoard();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrapApp);
} else {
  bootstrapApp();
}
