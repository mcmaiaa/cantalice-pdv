/**
 * Estado Global da Aplicação e Mutações de Estado
 */

import {
  DEFAULT_PRICE_PER_KG,
  DEFAULT_WEIGHT_GRAMS,
  getFixedProductById
} from '../config/catalog.js';
import {
  roundCurrency,
  formatOrderCode,
  getCurrentBRDateTime,
  generateUid,
  calculateSelfServiceValue
} from '../utils/formatters.js';

export function getInitialDemoOrders() {
  return [
    {
      id: 1,
      code: '#001',
      date: '15/10/2026',
      time: '13:40',
      status: 'PENDING',
      items: [
        {
          uid: 'demo-101',
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: 350,
          pricePerKg: 60.00,
          subtotal: 21.00
        },
        {
          uid: 'demo-102',
          type: 'FIXED',
          productId: 'agua-mineral',
          name: 'Água Mineral 500ml',
          quantity: 1,
          unitPrice: 4.50,
          subtotal: 4.50
        }
      ],
      total: 25.50
    },
    {
      id: 2,
      code: '#002',
      date: '15/10/2026',
      time: '13:55',
      status: 'PAID',
      items: [
        {
          uid: 'demo-201',
          type: 'FIXED',
          productId: 'copo-500',
          name: 'Açaí no Copo 500ml',
          quantity: 2,
          unitPrice: 22.00,
          subtotal: 44.00
        },
        {
          uid: 'demo-202',
          type: 'FIXED',
          productId: 'picole-artesanal',
          name: 'Picolé Artesanal de Frutas',
          quantity: 1,
          unitPrice: 8.00,
          subtotal: 8.00
        }
      ],
      total: 52.00
    },
    {
      id: 3,
      code: '#003',
      date: '15/10/2026',
      time: '14:12',
      status: 'PENDING',
      items: [
        {
          uid: 'demo-301',
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: 480,
          pricePerKg: 60.00,
          subtotal: 28.80
        },
        {
          uid: 'demo-302',
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: 310,
          pricePerKg: 60.00,
          subtotal: 18.60
        },
        {
          uid: 'demo-303',
          type: 'FIXED',
          productId: 'refrigerante-lata',
          name: 'Refrigerante Lata 350ml',
          quantity: 2,
          unitPrice: 6.50,
          subtotal: 13.00
        }
      ],
      total: 60.40
    },
    {
      id: 4,
      code: '#004',
      date: '15/10/2026',
      time: '14:25',
      status: 'PAID',
      items: [
        {
          uid: 'demo-401',
          type: 'FIXED',
          productId: 'milkshake-acai',
          name: 'Milkshake de Açaí 400ml',
          quantity: 1,
          unitPrice: 18.50,
          subtotal: 18.50
        },
        {
          uid: 'demo-402',
          type: 'FIXED',
          productId: 'copo-300',
          name: 'Açaí no Copo 300ml',
          quantity: 1,
          unitPrice: 16.00,
          subtotal: 16.00
        }
      ],
      total: 34.50
    }
  ];
}

const state = {
  orders: getInitialDemoOrders(),
  nextOrderSequence: 5,
  currentFilter: 'ALL', // 'ALL' | 'PENDING' | 'PAID'

  // Estado da Tela 2 (Nova Comanda)
  currentComandaItems: [],
  simulatedWeightGrams: DEFAULT_WEIGHT_GRAMS,
  currentPricePerKg: DEFAULT_PRICE_PER_KG,

  // Estado da Tela 3 (Modal de Detalhes e Edição)
  activeModalOrderId: null,
  isModalEditing: false,
  modalDraftItems: [],
  modalHasUnsavedChanges: false
};

// ================= GETTERS =================

export function getOrders() {
  return state.orders;
}

export function getOrderById(id) {
  return state.orders.find((o) => o.id === Number(id)) || null;
}

export function getNextOrderSequence() {
  return state.nextOrderSequence;
}

export function getCurrentFilter() {
  return state.currentFilter;
}

export function getCurrentComandaItems() {
  return state.currentComandaItems;
}

export function getSimulatedWeightGrams() {
  return state.simulatedWeightGrams;
}

export function getCurrentPricePerKg() {
  return state.currentPricePerKg;
}

export function getActiveModalOrderId() {
  return state.activeModalOrderId;
}

export function getActiveModalOrder() {
  return getOrderById(state.activeModalOrderId);
}

export function getIsModalEditing() {
  return state.isModalEditing;
}

export function getModalDraftItems() {
  return state.modalDraftItems;
}

export function getModalHasUnsavedChanges() {
  return state.modalHasUnsavedChanges;
}

// ================= MUTAÇÕES TELA 1 (QUADRO DE PEDIDOS) =================

export function setFilterState(filter) {
  state.currentFilter = filter;
}

export function markOrderPaidById(orderId) {
  const order = getOrderById(orderId);
  if (!order || order.status === 'PAID') return null;
  order.status = 'PAID';
  return order;
}

export function clearAllOrdersState() {
  state.orders = [];
}

export function restoreDemoOrdersState() {
  state.orders = getInitialDemoOrders();
  state.nextOrderSequence = 5;
  state.currentFilter = 'ALL';
}

// ================= MUTAÇÕES TELA 2 (NOVA COMANDA E BALANÇA) =================

export function resetComandaSession(pricePerKgFromInput) {
  state.currentComandaItems = [];
  state.simulatedWeightGrams = DEFAULT_WEIGHT_GRAMS;
  state.currentPricePerKg = Number(pricePerKgFromInput) || DEFAULT_PRICE_PER_KG;
}

export function clearComandaItemsState() {
  state.currentComandaItems = [];
}

export function setPricePerKgState(val) {
  const parsed = parseFloat(val);
  if (!isNaN(parsed) && parsed > 0) {
    state.currentPricePerKg = roundCurrency(parsed);
  } else {
    state.currentPricePerKg = 0;
  }
  return state.currentPricePerKg;
}

export function setSimulatedWeightState(grams) {
  const parsed = parseInt(grams, 10);
  state.simulatedWeightGrams = isNaN(parsed)
    ? 0
    : Math.max(0, Math.min(10000, parsed));
  return state.simulatedWeightGrams;
}

export function adjustSimulatedWeightState(delta) {
  const nextWeight = Math.max(20, state.simulatedWeightGrams + delta);
  return setSimulatedWeightState(nextWeight);
}

export function addSelfServiceToComandaState() {
  if (state.simulatedWeightGrams <= 0 || state.currentPricePerKg <= 0) {
    return null;
  }
  const subtotal = calculateSelfServiceValue(
    state.simulatedWeightGrams,
    state.currentPricePerKg
  );
  const newItem = {
    uid: generateUid(),
    type: 'SELF_SERVICE',
    name: 'Self-service de açaí',
    weightGrams: state.simulatedWeightGrams,
    pricePerKg: state.currentPricePerKg,
    subtotal
  };
  state.currentComandaItems.push(newItem);
  return newItem;
}

export function addFixedProductToComandaState(productId) {
  const product = getFixedProductById(productId);
  if (!product) return null;

  const existing = state.currentComandaItems.find(
    (item) => item.type === 'FIXED' && item.productId === productId
  );

  if (existing) {
    existing.quantity += 1;
    existing.subtotal = roundCurrency(existing.quantity * existing.unitPrice);
    return existing;
  }

  const newItem = {
    uid: generateUid(),
    type: 'FIXED',
    productId: product.id,
    name: product.name,
    quantity: 1,
    unitPrice: product.price,
    subtotal: roundCurrency(product.price)
  };
  state.currentComandaItems.push(newItem);
  return newItem;
}

export function updateComandaFixedQuantityState(uid, delta) {
  const idx = state.currentComandaItems.findIndex((i) => i.uid === uid);
  if (idx === -1) return;

  const item = state.currentComandaItems[idx];
  if (item.type !== 'FIXED') return;

  const newQty = item.quantity + delta;
  if (newQty <= 0) {
    state.currentComandaItems.splice(idx, 1);
  } else {
    item.quantity = newQty;
    item.subtotal = roundCurrency(item.quantity * item.unitPrice);
  }
}

export function removeComandaItemState(uid) {
  state.currentComandaItems = state.currentComandaItems.filter((i) => i.uid !== uid);
}

export function finalizeNewOrderState() {
  if (state.currentComandaItems.length === 0) return null;

  const { date, time } = getCurrentBRDateTime();
  const newOrderCode = formatOrderCode(state.nextOrderSequence);
  const total = roundCurrency(
    state.currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
  );

  const newOrder = {
    id: state.nextOrderSequence,
    code: newOrderCode,
    date,
    time,
    status: 'PENDING',
    items: JSON.parse(JSON.stringify(state.currentComandaItems)),
    total
  };

  state.orders.unshift(newOrder);
  state.nextOrderSequence += 1;
  state.currentComandaItems = [];

  return newOrder;
}

// ================= MUTAÇÕES TELA 3 (MODAL DE DETALHES E EDIÇÃO) =================

export function openModalOrderState(orderId) {
  const order = getOrderById(orderId);
  if (!order) return null;

  state.activeModalOrderId = order.id;
  state.isModalEditing = false;
  state.modalHasUnsavedChanges = false;
  state.modalDraftItems = JSON.parse(JSON.stringify(order.items));
  return order;
}

export function closeModalOrderState() {
  state.isModalEditing = false;
  state.modalHasUnsavedChanges = false;
  state.activeModalOrderId = null;
  state.modalDraftItems = [];
}

export function enterModalEditState() {
  const order = getActiveModalOrder();
  if (!order) return;
  state.isModalEditing = true;
  state.modalHasUnsavedChanges = false;
  state.modalDraftItems = JSON.parse(JSON.stringify(order.items));
}

export function cancelModalEditState() {
  const order = getActiveModalOrder();
  if (!order) return;
  state.isModalEditing = false;
  state.modalHasUnsavedChanges = false;
  state.modalDraftItems = JSON.parse(JSON.stringify(order.items));
}

export function modalAdjustFixedQtyState(uid, delta) {
  const idx = state.modalDraftItems.findIndex((i) => i.uid === uid);
  if (idx === -1) return;

  const item = state.modalDraftItems[idx];
  const nextQty = item.quantity + delta;
  if (nextQty <= 0) {
    state.modalDraftItems.splice(idx, 1);
  } else {
    item.quantity = nextQty;
    item.subtotal = roundCurrency(item.quantity * item.unitPrice);
  }
  state.modalHasUnsavedChanges = true;
}

export function modalAdjustSelfServiceWeightState(uid, deltaGrams) {
  const item = state.modalDraftItems.find((i) => i.uid === uid);
  if (!item) return;

  const nextWeight = Math.max(20, item.weightGrams + deltaGrams);
  item.weightGrams = nextWeight;
  item.subtotal = calculateSelfServiceValue(item.weightGrams, item.pricePerKg);
  state.modalHasUnsavedChanges = true;
}

export function modalSetSelfServiceWeightState(uid, gramsValue) {
  const item = state.modalDraftItems.find((i) => i.uid === uid);
  if (!item) return null;

  const parsed = parseInt(gramsValue, 10);
  if (!isNaN(parsed) && parsed > 0) {
    item.weightGrams = parsed;
    item.subtotal = calculateSelfServiceValue(item.weightGrams, item.pricePerKg);
    state.modalHasUnsavedChanges = true;
    const newTotal = roundCurrency(
      state.modalDraftItems.reduce((acc, i) => acc + i.subtotal, 0)
    );
    return { item, newTotal };
  }
  return null;
}

export function modalRemoveItemState(uid) {
  state.modalDraftItems = state.modalDraftItems.filter((i) => i.uid !== uid);
  state.modalHasUnsavedChanges = true;
}

export function modalAddSelfServiceItemState(weight) {
  const parsedWeight = parseInt(weight, 10) || 0;
  if (parsedWeight <= 0) return null;

  const subtotal = calculateSelfServiceValue(parsedWeight, state.currentPricePerKg);
  const newItem = {
    uid: generateUid(),
    type: 'SELF_SERVICE',
    name: 'Self-service de açaí',
    weightGrams: parsedWeight,
    pricePerKg: state.currentPricePerKg,
    subtotal
  };
  state.modalDraftItems.push(newItem);
  state.modalHasUnsavedChanges = true;
  return newItem;
}

export function modalAddFixedProductState(productId) {
  const prod = getFixedProductById(productId);
  if (!prod) return null;

  const existing = state.modalDraftItems.find(
    (i) => i.type === 'FIXED' && i.productId === prod.id
  );
  if (existing) {
    existing.quantity += 1;
    existing.subtotal = roundCurrency(existing.quantity * existing.unitPrice);
  } else {
    state.modalDraftItems.push({
      uid: generateUid(),
      type: 'FIXED',
      productId: prod.id,
      name: prod.name,
      quantity: 1,
      unitPrice: prod.price,
      subtotal: roundCurrency(prod.price)
    });
  }
  state.modalHasUnsavedChanges = true;
  return prod;
}

export function saveModalChangesState() {
  if (state.modalDraftItems.length === 0) return null;
  const order = getActiveModalOrder();
  if (!order) return null;

  order.items = JSON.parse(JSON.stringify(state.modalDraftItems));
  order.total = roundCurrency(
    order.items.reduce((acc, i) => acc + i.subtotal, 0)
  );

  state.isModalEditing = false;
  state.modalHasUnsavedChanges = false;
  return order;
}

export function markModalOrderAsPaidState() {
  const order = getActiveModalOrder();
  if (!order || order.status === 'PAID') return { error: 'invalid' };

  if (state.isModalEditing && state.modalHasUnsavedChanges) {
    if (state.modalDraftItems.length === 0) {
      return { error: 'empty' };
    }
    order.items = JSON.parse(JSON.stringify(state.modalDraftItems));
    order.total = roundCurrency(
      order.items.reduce((acc, i) => acc + i.subtotal, 0)
    );
    state.isModalEditing = false;
    state.modalHasUnsavedChanges = false;
  }

  order.status = 'PAID';
  return { order };
}
