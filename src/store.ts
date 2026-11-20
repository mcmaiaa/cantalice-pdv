import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  appStateStorage,
  resumeAppStatePersistence,
  suspendAppStatePersistence
} from './services/persistentStorage';
import { restoreBackupFromJson } from './utils/backup';
import {
  Order,
  OrderItem,
  OrderFilter,
  ActiveView,
  ToastMessage,
  FixedProduct,
  NewProductPayload,
  ScaleConnectionStatus,
  ScaleReading,
  ClosedCashRegisterSession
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

let scaleListenersInitialized = false;
import {
  isValidWebhookUrl,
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
  addToast: (message: string, type?: ToastMessage['type'], durationMs?: number) => void;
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
  sheetViewUrl: string;
  setSheetViewUrl: (url: string) => void;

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
  closedSessions: ClosedCashRegisterSession[];
  isCashHistoryOpen: boolean;
  openCashHistory: () => void;
  closeCashHistory: () => void;
  lastClosureMessage: string | null;
  clearLastClosureMessage: () => void;
  closeCashRegister: () => ClosedCashRegisterSession | null;
  paymentModalOrderId: number | null;
  openPaymentModal: (orderId: number) => void;
  closePaymentModal: () => void;

  // Tela 2: Novo Pedido e Balança (também usada para Edição de Pedidos)
  editingOrderId: number | null;
  startEditingOrder: (orderId: number) => void;
  saveEditingOrder: () => void;
  cancelEditingOrder: () => void;
  requestLeaveComanda: () => void;
  currentComandaItems: OrderItem[];
  simulatedWeightGrams: number;
  currentPricePerKg: number;
  setSimulatedWeight: (grams: number) => void;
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
  scaleBaudRate: number;
  scaleBytesReceived: number;
  scaleLastRawFrame: string;
  connectPhysicalScale: () => Promise<boolean>;
  disconnectPhysicalScale: () => Promise<void>;
  setPhysicalWeight: (reading: ScaleReading) => void;
  setScaleBaudRate: (baudRate: number) => Promise<void>;
  sendScaleEnq: () => Promise<void>;
  initPhysicalScaleAutoConnect: () => Promise<void>;

  // Tela 3: Modal de Detalhes
  activeModalOrderId: number | null;
  openOrderModal: (orderId: number) => void;
  closeOrderModal: () => void;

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
      addToast: (message, type = 'success', durationMs = 3000) => {
        const id = generateUid();
        set((state) => ({ toasts: [...state.toasts, { id, message, type }] }));
        setTimeout(() => get().removeToast(id), durationMs);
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
        if (cleanUrl && !isValidWebhookUrl(cleanUrl)) {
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
      sheetViewUrl: '',
      setSheetViewUrl: (url) => {
        const cleanUrl = url.trim();
        if (cleanUrl) {
          try {
            const parsed = new URL(cleanUrl);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
              throw new Error('Protocolo inválido');
            }
          } catch {
            get().addToast('Link inválido. Informe uma URL completa iniciando com https://.', 'warning');
            return;
          }
        }
        set({ sheetViewUrl: cleanUrl });
        get().addToast(
          cleanUrl ? 'Link da planilha salvo com sucesso!' : 'Link da planilha removido.',
          'success'
        );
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
      closedSessions: [],
      isCashHistoryOpen: false,
      openCashHistory: () => set({ isCashHistoryOpen: true }),
      closeCashHistory: () => set({ isCashHistoryOpen: false }),
      lastClosureMessage: null,
      clearLastClosureMessage: () => set({ lastClosureMessage: null }),
      closeCashRegister: () => {
        const orders = get().orders;
        if (orders.length === 0) return null;

        const { date, time } = getCurrentBRDateTime();
        const paidOrders = orders.filter((o) => o.status === 'PAID');
        const pendingCount = orders.length - paidOrders.length;
        const totalAmount = roundCurrency(orders.reduce((acc, o) => acc + o.total, 0));
        const paidAmount = roundCurrency(paidOrders.reduce((acc, o) => acc + o.total, 0));

        const session: ClosedCashRegisterSession = {
          id: 'caixa-' + generateUid(),
          closedAt: Date.now(),
          closedDate: date,
          closedTime: time,
          ordersCount: orders.length,
          paidCount: paidOrders.length,
          pendingCount,
          totalAmount,
          paidAmount,
          orders: JSON.parse(JSON.stringify(orders)) as Order[]
        };

        set((state) => ({
          closedSessions: [session, ...state.closedSessions],
          orders: [],
          nextOrderSequence: 1,
          currentFilter: 'ALL',
          activeModalOrderId: null,
          paymentModalOrderId: null,
          editingOrderId: null,
          lastClosureMessage: 'Todas as vendas foram adicionadas à planilha.'
        }));

        get().addToast('Todas as vendas foram adicionadas à planilha.', 'paid', 5000);
        return session;
      },

      currentComandaItems: [],
      simulatedWeightGrams: DEFAULT_WEIGHT_GRAMS,
      currentPricePerKg: DEFAULT_PRICE_PER_KG,

      // Estado da Balança Física
      scaleConnectionStatus: scaleSerialService.getStatus(),
      isPhysicalScaleActive: false,
      isWeightStable: true,
      scaleErrorMessage: null,
      scaleBaudRate: 2400,
      scaleBytesReceived: 0,
      scaleLastRawFrame: '',

      initPhysicalScaleAutoConnect: async () => {
        if (!scaleListenersInitialized) {
          scaleListenersInitialized = true;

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

          scaleSerialService.onDiagnostic((info) => {
            set({
              scaleBytesReceived: info.bytesReceived,
              scaleLastRawFrame: info.lastRawFrame
            });
          });
        }

        await scaleSerialService.setBaudRate(get().scaleBaudRate);
        const connected = await scaleSerialService.initAutoConnect();
        if (connected) {
          set({ scaleBaudRate: scaleSerialService.getBaudRate() });
        }
      },

      setScaleBaudRate: async (baudRate) => {
        set({ scaleBaudRate: baudRate });
        await scaleSerialService.setBaudRate(baudRate);
        get().addToast(`Velocidade da balança alterada para ${baudRate} bps.`, 'success');
      },

      sendScaleEnq: async () => {
        await scaleSerialService.sendEnq();
      },

      connectPhysicalScale: async () => {
        await scaleSerialService.setBaudRate(get().scaleBaudRate);
        return await scaleSerialService.requestAndConnect();
      },

      disconnectPhysicalScale: async () => {
        await scaleSerialService.disconnect();
        set({
          isPhysicalScaleActive: false,
          isWeightStable: true,
          scaleConnectionStatus: 'DISCONNECTED',
          scaleErrorMessage: null,
          scaleBytesReceived: 0,
          scaleLastRawFrame: ''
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
      setPricePerKg: (val) => {
        const parsed = Math.max(0, roundCurrency(val));
        set({ currentPricePerKg: parsed });
        get().addToast(`Preço do quilo atualizado para R$ ${parsed.toFixed(2).replace('.', ',')}/kg`, 'success');
        if (get().sheetWebhookUrl) {
          syncCatalogToGoogleSheet(parsed, get().products, get().sheetWebhookUrl);
        }
      },
      addSelfServiceToComanda: () => {
        const { simulatedWeightGrams, currentPricePerKg } = get();
        if (simulatedWeightGrams <= 0) {
          get().addToast('Informe o peso do açaí para adicionar à comanda.', 'warning');
          return;
        }
        if (currentPricePerKg <= 0) {
          get().addToast('Preço do quilo inválido.', 'warning');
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
      requestLeaveComanda: () => {
        const { editingOrderId, currentComandaItems, cancelEditingOrder, clearComandaItems, setActiveView, openConfirmModal } = get();
        const leave = () => {
          if (editingOrderId) {
            cancelEditingOrder();
          } else {
            clearComandaItems();
            setActiveView('ORDERS_BOARD');
          }
        };

        if (currentComandaItems.length === 0) {
          leave();
          return;
        }

        openConfirmModal({
          title: editingOrderId ? 'Descartar alterações do pedido?' : 'Descartar comanda?',
          message: editingOrderId
            ? 'Existem alterações nesta comanda que ainda não foram salvas. Deseja realmente descartar e voltar ao quadro de pedidos?'
            : 'Existem itens na comanda atual que ainda não foram salvos. Deseja descartar esta comanda e voltar para o quadro de pedidos?',
          confirmText: editingOrderId ? 'Sim, descartar' : 'Sim, descartar comanda',
          cancelText: 'Continuar na comanda',
          variant: 'warning',
          onConfirm: leave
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
          activeView: 'ORDERS_BOARD',
          lastClosureMessage: null
        }));

        get().addToast(`Pedido ${newOrder.code} salvo com sucesso!`, 'success');
        return newOrder;
      },

      activeModalOrderId: null,
      openOrderModal: (orderId) => {
        if (!get().orders.some((o) => o.id === orderId)) return;
        set({ activeModalOrderId: orderId });
      },
      closeOrderModal: () => set({ activeModalOrderId: null })
    }),
    {
      name: 'cantalice_pdv_storage',
      storage: createJSONStorage(() => appStateStorage),
      partialize: (state) => ({
        orders: state.orders,
        closedSessions: state.closedSessions,
        nextOrderSequence: state.nextOrderSequence,
        currentPricePerKg: state.currentPricePerKg,
        products: state.products,
        sheetWebhookUrl: state.sheetWebhookUrl,
        sheetViewUrl: state.sheetViewUrl
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.products) {
          state.products = state.products.map((p) =>
            p.icon === 'fa-can-food' ? { ...p, icon: 'fa-bottle-droplet' } : p
          );
        }
        if (state && !Array.isArray(state.closedSessions)) {
          state.closedSessions = [];
        }
      }
    }
  )
);

if (typeof window !== 'undefined') {
  const win = window as unknown as {
    __CANTALICE_STORE__?: typeof useStore;
    __CANTALICE_BACKUP_TOOLS__?: {
      suspendAppStatePersistence: typeof suspendAppStatePersistence;
      resumeAppStatePersistence: typeof resumeAppStatePersistence;
      restoreBackupFromJson: typeof restoreBackupFromJson;
    };
  };
  win.__CANTALICE_STORE__ = useStore;
  win.__CANTALICE_BACKUP_TOOLS__ = {
    suspendAppStatePersistence,
    resumeAppStatePersistence,
    restoreBackupFromJson
  };
}
