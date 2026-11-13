import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  Order,
  OrderItem,
  OrderFilter,
  ActiveView,
  ToastMessage,
  FixedProduct,
  NewProductPayload,
  ScaleConnectionStatus,
  ScaleReading
} from './types';
import {
  roundCurrency,
  formatOrderCode,
  getCurrentBRDateTime,
  generateUid,
  calculateSelfServiceValue
} from './utils/formatters';
import {
  DEFAULT_PRICE_PER_KG,
  DEFAULT_WEIGHT_GRAMS,
  FIXED_PRODUCTS_CATALOG
} from './config/catalog';
import { scaleSerialService } from './services/scaleSerialService';
import {
  removeOrderFromGoogleSheet,
  sendOrderToGoogleSheet,
  syncCatalogToGoogleSheet
} from './services/sheetsService';
import {
  getPendingCount,
  subscribeQueue,
  initSheetSyncAutoProcessing,
  updatePendingQueueWebhookUrl
} from './services/sheetsSyncQueue';

export interface ConfirmModalConfig {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  onCancel?: () => void;
}

interface AppStore {
  // Navegação e Notificações
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  toasts: ToastMessage[];
  addToast: (message: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;

  // Modal Global de Confirmação (substitui alerts e confirms nativos)
  confirmModal: ConfirmModalConfig | null;
  openConfirmModal: (config: ConfirmModalConfig) => void;
  closeConfirmModal: () => void;

  // Gerência / Configurações Protegidas por Senha
  isPasswordGateOpen: boolean;
  isSettingsOpen: boolean;
  openPasswordGate: () => void;
  closePasswordGate: () => void;
  unlockSettings: () => void;
  closeSettings: () => void;
  sheetWebhookUrl: string;
  setSheetWebhookUrl: (url: string) => void;

  // Catálogo de Produtos
  products: FixedProduct[];
  addProduct: (payload: NewProductPayload) => void;
  updateProduct: (id: string, updates: Partial<FixedProduct>) => void;
  deleteProduct: (id: string) => void;

  // Tela 1: Quadro de Pedidos
  orders: Order[];
  nextOrderSequence: number;
  currentFilter: OrderFilter;
  setFilter: (filter: OrderFilter) => void;
  markOrderAsPaid: (orderId: number, paymentMethod?: string) => void;
  revertOrderPayment: (orderId: number) => void;
  purgeExpiredPaidOrders: () => void;
  paymentModalOrderId: number | null;
  openPaymentModal: (orderId: number) => void;
  closePaymentModal: () => void;

  // Tela 2: Novo Pedido e Balança (também usada para Edição de Pedidos)
  editingOrderId: number | null;
  startEditingOrder: (orderId: number) => void;
  saveEditingOrder: () => void;
  cancelEditingOrder: () => void;
  currentComandaItems: OrderItem[];
  simulatedWeightGrams: number;
  currentPricePerKg: number;
  setSimulatedWeight: (grams: number) => void;
  adjustSimulatedWeight: (delta: number) => void;
  setPricePerKg: (val: number) => void;
  addSelfServiceToComanda: () => void;
  addFixedProductToComanda: (productId: string) => void;
  updateComandaFixedQuantity: (uid: string, delta: number) => void;
  removeComandaItem: (uid: string) => void;
  clearComandaItems: () => void;
  finalizeNewOrder: () => Order | null;

  // Integração com Balança Física (Web Serial API)
  scaleConnectionStatus: ScaleConnectionStatus;
  isPhysicalScaleActive: boolean;
  isWeightStable: boolean;
  scaleErrorMessage: string | null;
  connectPhysicalScale: () => Promise<boolean>;
  disconnectPhysicalScale: () => Promise<void>;
  setPhysicalWeight: (reading: ScaleReading) => void;
  initPhysicalScaleAutoConnect: () => Promise<void>;

  // Tela 3: Modal de Detalhes e Edição
  activeModalOrderId: number | null;
  isModalEditing: boolean;
  modalDraftItems: OrderItem[];
  openOrderModal: (orderId: number) => void;
  closeOrderModal: () => void;
  enterModalEdit: () => void;
  cancelModalEdit: () => void;
  modalAdjustFixedQty: (uid: string, delta: number) => void;
  modalAdjustWeight: (uid: string, delta: number) => void;
  modalSetWeight: (uid: string, grams: number) => void;
  modalRemoveItem: (uid: string) => void;
  modalAddSelfService: (grams: number) => void;
  modalAddFixed: (productId: string) => void;
  saveModalChanges: () => void;
  markActiveModalAsPaid: (paymentMethod?: string) => void;

  // Sincronização Offline com Google Sheets
  pendingSyncCount: number;
  initSheetSyncQueue: () => void;
}

let isStoreSyncInitialized = false;

export const useStore = create<AppStore>()(
  persist(
    (set, get) => ({
      activeView: 'ORDERS_BOARD',
      setActiveView: (view) =>
        set((state) => ({
          activeView: view,
          ...(view === 'NEW_ORDER' && !state.isPhysicalScaleActive
            ? { simulatedWeightGrams: 0 }
            : {})
        })),
      // Sincronização da Planilha
      pendingSyncCount: getPendingCount(),
      initSheetSyncQueue: () => {
        if (isStoreSyncInitialized) return;
        isStoreSyncInitialized = true;
        subscribeQueue((count) => set({ pendingSyncCount: count }));
        initSheetSyncAutoProcessing((flushedCount) => {
          get().addToast(`Sincronização com Google Sheets: ${flushedCount} ${flushedCount === 1 ? 'item enviado' : 'itens enviados'}!`, 'success');
        });
      },
      // Notificações e Confirmações
      toasts: [],
      addToast: (message, type = 'success') => {
        const id = generateUid();
        set((state) => ({ toasts: [...state.toasts, { id, message, type }] }));
        setTimeout(() => get().removeToast(id), 3000);
      },
      removeToast: (id) =>
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

      confirmModal: null,
      openConfirmModal: (config) => set({ confirmModal: config }),
      closeConfirmModal: () => set({ confirmModal: null }),

      // Configurações e Senha
      isPasswordGateOpen: false,
      isSettingsOpen: false,
      openPasswordGate: () => set({ isPasswordGateOpen: true }),
      closePasswordGate: () => set({ isPasswordGateOpen: false }),
      unlockSettings: () => set({ isPasswordGateOpen: false, isSettingsOpen: true }),
      closeSettings: () => set({ isSettingsOpen: false }),
      sheetWebhookUrl: '',
      setSheetWebhookUrl: (url) => {
        const cleanUrl = url.trim();
        if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
          get().addToast('URL inválida. A URL deve iniciar com https:// (Web App do Google Scripts).', 'warning');
          return;
        }
        set({ sheetWebhookUrl: cleanUrl });
        get().addToast('URL da planilha salva com sucesso!', 'success');
        if (cleanUrl) {
          updatePendingQueueWebhookUrl(cleanUrl);
          syncCatalogToGoogleSheet(get().currentPricePerKg, get().products, cleanUrl);
        }
      },

      // Catálogo de Produtos
      products: FIXED_PRODUCTS_CATALOG,
      addProduct: (payload) => {
        const newProduct: FixedProduct = {
          ...payload,
          id: 'prod-' + Date.now().toString(36)
        };
        const updatedProducts = [...get().products, newProduct];
        set({ products: updatedProducts });
        get().addToast(`Produto "${newProduct.name}" adicionado com sucesso!`, 'success');
        if (get().sheetWebhookUrl) {
          syncCatalogToGoogleSheet(get().currentPricePerKg, updatedProducts, get().sheetWebhookUrl);
        }
      },
      updateProduct: (id, updates) => {
        const updatedProducts = get().products.map((p) => (p.id === id ? { ...p, ...updates } : p));
        set({ products: updatedProducts });
        get().addToast('Produto atualizado com sucesso!', 'success');
        if (get().sheetWebhookUrl) {
          syncCatalogToGoogleSheet(get().currentPricePerKg, updatedProducts, get().sheetWebhookUrl);
        }
      },
      deleteProduct: (id) => {
        const updatedProducts = get().products.filter((p) => p.id !== id);
        set({ products: updatedProducts });
        get().addToast('Produto removido do cardápio!', 'warning');
        if (get().sheetWebhookUrl) {
          syncCatalogToGoogleSheet(get().currentPricePerKg, updatedProducts, get().sheetWebhookUrl);
        }
      },

      orders: [],
      nextOrderSequence: 1,
      currentFilter: 'ALL',
      setFilter: (filter) => set({ currentFilter: filter }),
      paymentModalOrderId: null,
      openPaymentModal: (orderId) => set({ paymentModalOrderId: orderId }),
      closePaymentModal: () => set({ paymentModalOrderId: null }),
      markOrderAsPaid: (orderId, paymentMethod = 'Pix') => {
        const order = get().orders.find((o) => o.id === orderId);
        if (!order) return;
        const paidOrder: Order = {
          ...order,
          status: 'PAID',
          paymentMethod,
          paidAt: Date.now()
        };
        set((state) => ({
          orders: state.orders.map((o) => (o.id === orderId ? paidOrder : o)),
          paymentModalOrderId: null
        }));
        get().addToast(`Pedido ${order.code} marcado como pago via ${paymentMethod}!`, 'paid');

        const webhookUrl = get().sheetWebhookUrl;
        if (webhookUrl) {
          sendOrderToGoogleSheet(paidOrder, webhookUrl);
        }
      },
      revertOrderPayment: (orderId) => {
        const order = get().orders.find((o) => o.id === orderId);
        if (!order) return;
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === orderId
              ? { ...o, status: 'PENDING', paymentMethod: undefined, paidAt: undefined }
              : o
          )
        }));
        get().addToast(`Pagamento do Pedido ${order.code} revertido para Pendente!`, 'warning');

        const webhookUrl = get().sheetWebhookUrl;
        if (webhookUrl) {
          removeOrderFromGoogleSheet(order.code, webhookUrl);
        }
      },
      purgeExpiredPaidOrders: () => {
        const ONE_HOUR_MS = 60 * 60 * 1000;
        const now = Date.now();
        const currentOrders = get().orders;
        const activeOrders = currentOrders.filter(
          (o) => !(o.status === 'PAID' && o.paidAt && now - o.paidAt >= ONE_HOUR_MS)
        );
        if (activeOrders.length !== currentOrders.length) {
          const activeModalId = get().activeModalOrderId;
          const modalStillExists = activeOrders.some((o) => o.id === activeModalId);
          set({
            orders: activeOrders,
            ...(modalStillExists
              ? {}
              : { activeModalOrderId: null, isModalEditing: false, modalDraftItems: [] })
          });
        }
      },

      currentComandaItems: [],
      simulatedWeightGrams: DEFAULT_WEIGHT_GRAMS,
      currentPricePerKg: DEFAULT_PRICE_PER_KG,

      // Estado da Balança Física
      scaleConnectionStatus: scaleSerialService.getStatus(),
      isPhysicalScaleActive: false,
      isWeightStable: true,
      scaleErrorMessage: null,

      initPhysicalScaleAutoConnect: async () => {
        // Registra listeners de stream e status da balança serial
        scaleSerialService.onStatusChange((status, errorMsg) => {
          const isConnected = status === 'CONNECTED';
          set({
            scaleConnectionStatus: status,
            isPhysicalScaleActive: isConnected,
            scaleErrorMessage: errorMsg || null,
            // Quando conectada aguarda primeira leitura estável; quando desconectada considera estável para digitação manual
            isWeightStable: !isConnected
          });

          if (isConnected) {
            get().addToast('Balança USB conectada com sucesso!', 'success');
          } else if (status === 'DISCONNECTED' && errorMsg) {
            get().addToast(errorMsg, 'warning');
          }
        });

        scaleSerialService.onReading((reading) => {
          get().setPhysicalWeight(reading);
        });

        await scaleSerialService.initAutoConnect();
      },

      connectPhysicalScale: async () => {
        return await scaleSerialService.requestAndConnect();
      },

      disconnectPhysicalScale: async () => {
        await scaleSerialService.disconnect();
        set({
          isPhysicalScaleActive: false,
          isWeightStable: true,
          scaleConnectionStatus: 'DISCONNECTED',
          scaleErrorMessage: null
        });
        get().addToast('Balança USB desconectada. Modo manual ativo.', 'warning');
      },

      setPhysicalWeight: (reading) => {
        set({
          simulatedWeightGrams: reading.weightGrams,
          isWeightStable: reading.isStable
        });
      },

      setSimulatedWeight: (grams) =>
        set({
          simulatedWeightGrams: Math.max(0, Math.min(30000, Number(grams) || 0)),
          isWeightStable: true
        }),
      adjustSimulatedWeight: (delta) =>
        set((state) => ({
          simulatedWeightGrams: Math.max(0, Math.min(30000, state.simulatedWeightGrams + delta)),
          isWeightStable: true
        })),
      setPricePerKg: (val) => {
        const parsed = Math.max(0, roundCurrency(val));
        set({ currentPricePerKg: parsed });
        get().addToast(`Preço do quilo atualizado para R$ ${parsed.toFixed(2).replace('.', ',')}/kg`, 'success');
        if (get().sheetWebhookUrl) {
          syncCatalogToGoogleSheet(parsed, get().products, get().sheetWebhookUrl);
        }
      },
      addSelfServiceToComanda: () => {
        const { simulatedWeightGrams, currentPricePerKg, isPhysicalScaleActive, isWeightStable } = get();
        if (simulatedWeightGrams <= 0) {
          get().addToast('Informe o peso do açaí para adicionar à comanda.', 'warning');
          return;
        }
        if (currentPricePerKg <= 0) {
          get().addToast('Preço do quilo inválido.', 'warning');
          return;
        }
        if (isPhysicalScaleActive && !isWeightStable) {
          get().addToast('Aguarde a estabilização da balança para registrar o peso.', 'warning');
          return;
        }

        const subtotal = calculateSelfServiceValue(simulatedWeightGrams, currentPricePerKg);
        const item: OrderItem = {
          uid: generateUid(),
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: simulatedWeightGrams,
          pricePerKg: currentPricePerKg,
          subtotal
        };
        set((state) => ({
          currentComandaItems: [...state.currentComandaItems, item],
          ...(state.isPhysicalScaleActive ? {} : { simulatedWeightGrams: 0 })
        }));
        get().addToast(`Self-service (${item.weightGrams}g) adicionado à comanda!`);
      },
      addFixedProductToComanda: (productId) => {
        const prod = get().products.find((p) => p.id === productId);
        if (!prod) return;

        set((state) => {
          const existing = state.currentComandaItems.find(
            (i) => i.type === 'FIXED' && i.productId === productId
          );
          if (existing && existing.type === 'FIXED') {
            return {
              currentComandaItems: state.currentComandaItems.map((i) =>
                i.uid === existing.uid && i.type === 'FIXED'
                  ? {
                      ...i,
                      quantity: i.quantity + 1,
                      subtotal: roundCurrency((i.quantity + 1) * i.unitPrice)
                    }
                  : i
              )
            };
          }
          const newItem: OrderItem = {
            uid: generateUid(),
            type: 'FIXED',
            productId: prod.id,
            name: prod.name,
            quantity: 1,
            unitPrice: prod.price,
            subtotal: roundCurrency(prod.price)
          };
          return { currentComandaItems: [...state.currentComandaItems, newItem] };
        });
      },
      updateComandaFixedQuantity: (uid, delta) =>
        set((state) => ({
          currentComandaItems: state.currentComandaItems
            .map((i) => {
              if (i.uid !== uid || i.type !== 'FIXED') return i;
              const nextQty = i.quantity + delta;
              return nextQty > 0
                ? { ...i, quantity: nextQty, subtotal: roundCurrency(nextQty * i.unitPrice) }
                : null;
            })
            .filter(Boolean) as OrderItem[]
        })),
      removeComandaItem: (uid) =>
        set((state) => ({
          currentComandaItems: state.currentComandaItems.filter((i) => i.uid !== uid)
        })),
      editingOrderId: null,
      startEditingOrder: (orderId) => {
        const order = get().orders.find((o) => o.id === orderId);
        if (!order) return;
        set({
          activeModalOrderId: null,
          editingOrderId: orderId,
          currentComandaItems: JSON.parse(JSON.stringify(order.items)),
          activeView: 'NEW_ORDER'
        });
      },
      saveEditingOrder: () => {
        const { editingOrderId, currentComandaItems, orders } = get();
        if (!editingOrderId || currentComandaItems.length === 0) return;
        const order = orders.find((o) => o.id === editingOrderId);
        if (!order) return;
        const total = roundCurrency(
          currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
        );
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === editingOrderId
              ? { ...o, items: [...currentComandaItems], total }
              : o
          ),
          editingOrderId: null,
          currentComandaItems: [],
          activeView: 'ORDERS_BOARD'
        }));
        get().addToast(`Alterações do Pedido ${order.code} salvas com sucesso!`, 'success');
      },
      cancelEditingOrder: () => {
        set({
          editingOrderId: null,
          currentComandaItems: [],
          activeView: 'ORDERS_BOARD'
        });
      },
      clearComandaItems: () => set({ currentComandaItems: [] }),
      finalizeNewOrder: () => {
        const { editingOrderId, currentComandaItems, nextOrderSequence } = get();
        if (editingOrderId !== null) {
          get().saveEditingOrder();
          return null;
        }
        if (currentComandaItems.length === 0) return null;

        const { date, time } = getCurrentBRDateTime();
        const total = roundCurrency(
          currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
        );
        const newOrder: Order = {
          id: nextOrderSequence,
          code: formatOrderCode(nextOrderSequence),
          date,
          time,
          status: 'PENDING',
          items: [...currentComandaItems],
          total
        };

        set((state) => ({
          orders: [newOrder, ...state.orders],
          nextOrderSequence: state.nextOrderSequence + 1,
          currentComandaItems: [],
          activeView: 'ORDERS_BOARD'
        }));

        get().addToast(`Pedido ${newOrder.code} criado com sucesso!`, 'success');
        return newOrder;
      },

      activeModalOrderId: null,
      isModalEditing: false,
      modalDraftItems: [],
      openOrderModal: (orderId) => {
        const order = get().orders.find((o) => o.id === orderId);
        if (!order) return;
        set({
          activeModalOrderId: orderId,
          isModalEditing: false,
          modalDraftItems: JSON.parse(JSON.stringify(order.items))
        });
      },
      closeOrderModal: () =>
        set({ activeModalOrderId: null, isModalEditing: false, modalDraftItems: [] }),
      enterModalEdit: () => set({ isModalEditing: true }),
      cancelModalEdit: () => {
        const order = get().orders.find((o) => o.id === get().activeModalOrderId);
        set({
          isModalEditing: false,
          modalDraftItems: order ? JSON.parse(JSON.stringify(order.items)) : []
        });
      },
      modalAdjustFixedQty: (uid, delta) =>
        set((state) => ({
          modalDraftItems: state.modalDraftItems
            .map((i) => {
              if (i.uid !== uid || i.type !== 'FIXED') return i;
              const nextQty = i.quantity + delta;
              return nextQty > 0
                ? { ...i, quantity: nextQty, subtotal: roundCurrency(nextQty * i.unitPrice) }
                : null;
            })
            .filter(Boolean) as OrderItem[]
        })),
      modalAdjustWeight: (uid, delta) =>
        set((state) => ({
          modalDraftItems: state.modalDraftItems.map((i) => {
            if (i.uid !== uid || i.type !== 'SELF_SERVICE') return i;
            const nextWeight = Math.max(20, i.weightGrams + delta);
            return {
              ...i,
              weightGrams: nextWeight,
              subtotal: calculateSelfServiceValue(nextWeight, i.pricePerKg)
            };
          })
        })),
      modalSetWeight: (uid, grams) =>
        set((state) => ({
          modalDraftItems: state.modalDraftItems.map((i) => {
            if (i.uid !== uid || i.type !== 'SELF_SERVICE') return i;
            const validGrams = Math.max(20, Number(grams) || 20);
            return {
              ...i,
              weightGrams: validGrams,
              subtotal: calculateSelfServiceValue(validGrams, i.pricePerKg)
            };
          })
        })),
      modalRemoveItem: (uid) =>
        set((state) => ({
          modalDraftItems: state.modalDraftItems.filter((i) => i.uid !== uid)
        })),
      modalAddSelfService: (grams) => {
        const { currentPricePerKg } = get();
        if (grams <= 0) return;
        const item: OrderItem = {
          uid: generateUid(),
          type: 'SELF_SERVICE',
          name: 'Self-service de açaí',
          weightGrams: grams,
          pricePerKg: currentPricePerKg,
          subtotal: calculateSelfServiceValue(grams, currentPricePerKg)
        };
        set((state) => ({ modalDraftItems: [...state.modalDraftItems, item] }));
      },
      modalAddFixed: (productId) => {
        const prod = get().products.find((p) => p.id === productId);
        if (!prod) return;
        set((state) => {
          const existing = state.modalDraftItems.find(
            (i) => i.type === 'FIXED' && i.productId === productId
          );
          if (existing && existing.type === 'FIXED') {
            return {
              modalDraftItems: state.modalDraftItems.map((i) =>
                i.uid === existing.uid && i.type === 'FIXED'
                  ? {
                      ...i,
                      quantity: i.quantity + 1,
                      subtotal: roundCurrency((i.quantity + 1) * i.unitPrice)
                    }
                  : i
              )
            };
          }
          return {
            modalDraftItems: [
              ...state.modalDraftItems,
              {
                uid: generateUid(),
                type: 'FIXED',
                productId: prod.id,
                name: prod.name,
                quantity: 1,
                unitPrice: prod.price,
                subtotal: roundCurrency(prod.price)
              }
            ]
          };
        });
      },
      saveModalChanges: () => {
        const { activeModalOrderId, modalDraftItems, orders } = get();
        if (!activeModalOrderId || modalDraftItems.length === 0) return;

        const newTotal = roundCurrency(
          modalDraftItems.reduce((acc, i) => acc + i.subtotal, 0)
        );
        set({
          orders: orders.map((o) =>
            o.id === activeModalOrderId
              ? { ...o, items: [...modalDraftItems], total: newTotal }
              : o
          ),
          isModalEditing: false
        });
        get().addToast('Alterações salvas com sucesso!', 'success');
      },
      markActiveModalAsPaid: (paymentMethod = 'Pix') => {
        const { activeModalOrderId, isModalEditing, modalDraftItems, orders } = get();
        if (!activeModalOrderId) return;

        const curr = orders.find((o) => o.id === activeModalOrderId);
        if (!curr) return;

        const items = isModalEditing ? modalDraftItems : curr.items;
        const total = roundCurrency(items.reduce((acc, i) => acc + i.subtotal, 0));
        const paidOrder: Order = {
          ...curr,
          status: 'PAID',
          items: [...items],
          total,
          paymentMethod,
          paidAt: Date.now()
        };

        set({
          orders: orders.map((o) => (o.id === activeModalOrderId ? paidOrder : o)),
          isModalEditing: false,
          paymentModalOrderId: null
        });
        get().addToast(`Pedido ${curr.code} marcado como pago via ${paymentMethod}!`, 'paid');

        const webhookUrl = get().sheetWebhookUrl;
        if (webhookUrl) {
          sendOrderToGoogleSheet(paidOrder, webhookUrl);
        }
      }
    }),
    {
      name: 'cantalice_pdv_storage',
      partialize: (state) => ({
        orders: state.orders,
        nextOrderSequence: state.nextOrderSequence,
        currentPricePerKg: state.currentPricePerKg,
        products: state.products,
        sheetWebhookUrl: state.sheetWebhookUrl
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.products) {
          state.products = state.products.map((p) =>
            p.icon === 'fa-can-food' ? { ...p, icon: 'fa-bottle-droplet' } : p
          );
        }
        if (state && state.orders) {
          const ONE_HOUR_MS = 60 * 60 * 1000;
          const now = Date.now();
          state.orders = state.orders
            .map((o) => (o.status === 'PAID' && !o.paidAt ? { ...o, paidAt: now } : o))
            .filter((o) => !(o.status === 'PAID' && o.paidAt && now - o.paidAt >= ONE_HOUR_MS));
        }
      }
    }
  )
);
