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
  ClosedCashRegisterSession,
  ClosureNoticeVariant,
  PrinterSettings,
  PrintResult,
  SelfServiceItem,
  OrderReceiptPayload
} from './types';
import {
  DEFAULT_PRINTER_SETTINGS,
  normalizePrinterSettings
} from './utils/thermalReceiptFormatter';
import {
  printOrderReceipt,
  printTestReceipt,
  printWeightTicket
} from './services/printerService';
import {
  roundCurrency,
  formatOrderCode,
  formatSheetSaleId,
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
  getOrderSheetId,
  isValidWebhookUrl,
  removeOrderFromGoogleSheet,
  sendOrderToGoogleSheet,
  syncCatalogToGoogleSheet
} from './services/sheetsService';
import {
  getPendingCount,
  isOnline,
  subscribeQueue,
  initSheetSyncAutoProcessing,
  updatePendingQueueWebhookUrl
} from './services/sheetsSyncQueue';

export interface CashClosureFeedback {
  message: string;
  variant: ClosureNoticeVariant;
  toastType: 'paid' | 'warning';
}

export function buildCashClosureFeedback(params: {
  hasWebhook: boolean;
  isOnlineNow: boolean;
  pendingSyncCount: number;
  paidCount: number;
  pendingCount: number;
}): CashClosureFeedback {
  const { hasWebhook, isOnlineNow, pendingSyncCount, paidCount, pendingCount } = params;

  if (!hasWebhook) {
    if (pendingCount > 0) {
      return {
        variant: 'warning',
        toastType: 'warning',
        message: `Caixa encerrado localmente (${paidCount} ${
          paidCount === 1 ? 'pago' : 'pagos'
        } e ${pendingCount} ${
          pendingCount === 1 ? 'pendente' : 'pendentes'
        }). Planilha Google Sheets não configurada.`
      };
    }
    return {
      variant: 'success',
      toastType: 'paid',
      message: `Caixa encerrado localmente e salvo no histórico (${paidCount} ${
        paidCount === 1 ? 'venda paga' : 'vendas pagas'
      }). Planilha Google Sheets não configurada.`
    };
  }

  if (pendingSyncCount > 0 || !isOnlineNow) {
    if (pendingCount > 0) {
      return {
        variant: 'warning',
        toastType: 'warning',
        message: `Caixa encerrado. ${
          pendingSyncCount > 0
            ? `Há ${pendingSyncCount} ${
                pendingSyncCount === 1 ? 'envio pendente' : 'envios pendentes'
              } na fila da planilha`
            : 'Os envios aguardam conexão com a planilha'
        } e ${pendingCount} ${
          pendingCount === 1
            ? 'pedido ficou pendente de pagamento'
            : 'pedidos ficaram pendentes de pagamento'
        }.`
      };
    }
    return {
      variant: 'warning',
      toastType: 'warning',
      message: `Caixa encerrado! ${
        pendingSyncCount > 0
          ? `${pendingSyncCount} ${
              pendingSyncCount === 1 ? 'item aguarda' : 'itens aguardam'
            } sincronização automática`
          : 'Os envios pendentes serão sincronizados'
      } com a planilha assim que a conexão estiver disponível.`
    };
  }

  if (pendingCount > 0) {
    if (paidCount > 0) {
      return {
        variant: 'warning',
        toastType: 'warning',
        message: `Caixa encerrado. ${paidCount} ${
          paidCount === 1 ? 'venda paga foi enviada' : 'vendas pagas foram enviadas'
        } à planilha; ${pendingCount} ${
          pendingCount === 1
            ? 'pedido pendente não foi enviado'
            : 'pedidos pendentes não foram enviados'
        }.`
      };
    }
    return {
      variant: 'warning',
      toastType: 'warning',
      message: `Caixa encerrado com ${pendingCount} ${
        pendingCount === 1 ? 'pedido pendente' : 'pedidos pendentes'
      }. Nenhuma venda foi enviada à planilha.`
    };
  }

  return {
    variant: 'success',
    toastType: 'paid',
    message: 'Todas as vendas foram adicionadas à planilha.'
  };
}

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
  cashSessionSequence: number;
  currentFilter: OrderFilter;
  setFilter: (filter: OrderFilter) => void;
  markOrderAsPaid: (orderId: number, paymentMethod?: string) => void;
  revertOrderPayment: (orderId: number) => void;
  closedSessions: ClosedCashRegisterSession[];
  isCashHistoryOpen: boolean;
  openCashHistory: () => void;
  closeCashHistory: () => void;
  lastClosureMessage: string | null;
  lastClosureVariant: ClosureNoticeVariant;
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

  // Impressora Térmica (Epson / Spooler Windows)
  printerSettings: PrinterSettings;
  isPrinting: boolean;
  updatePrinterSettings: (updates: Partial<PrinterSettings>, silentToast?: boolean) => void;
  printWeightItem: (
    item: SelfServiceItem,
    orderCode: string,
    options?: { silentSuccess?: boolean; isAuto?: boolean }
  ) => Promise<PrintResult>;
  printOrderComanda: (payload: OrderReceiptPayload) => Promise<PrintResult>;
  printCurrentComanda: () => Promise<PrintResult>;
  printSavedOrder: (orderId: number) => Promise<PrintResult>;
  printPrinterTest: () => Promise<PrintResult>;
}

let isStoreSyncInitialized = false;

export const useStore = create<AppStore>()(
  persist(
    (set, get, api) => {
      if (typeof document === 'undefined') {
        (api as { getServerState?: () => AppStore }).getServerState = get;
      }
      return {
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
        const timer = setTimeout(() => get().removeToast(id), durationMs);
        (timer as unknown as { unref?: () => void })?.unref?.();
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
      cashSessionSequence: 1,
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
          sheetSaleId:
            order.sheetSaleId ||
            formatSheetSaleId(order.date, get().cashSessionSequence, order.code),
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
          removeOrderFromGoogleSheet(getOrderSheetId(order), webhookUrl, order.date);
        }
      },
      closedSessions: [],
      isCashHistoryOpen: false,
      openCashHistory: () => set({ isCashHistoryOpen: true }),
      closeCashHistory: () => set({ isCashHistoryOpen: false }),
      lastClosureMessage: null,
      lastClosureVariant: 'success',
      clearLastClosureMessage: () => set({ lastClosureMessage: null, lastClosureVariant: 'success' }),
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

        const feedback = buildCashClosureFeedback({
          hasWebhook: Boolean(get().sheetWebhookUrl),
          isOnlineNow: isOnline(),
          pendingSyncCount: getPendingCount(),
          paidCount: paidOrders.length,
          pendingCount
        });

        set((state) => ({
          closedSessions: [session, ...state.closedSessions],
          orders: [],
          nextOrderSequence: 1,
          cashSessionSequence: state.cashSessionSequence + 1,
          currentFilter: 'ALL',
          activeModalOrderId: null,
          paymentModalOrderId: null,
          editingOrderId: null,
          lastClosureMessage: feedback.message,
          lastClosureVariant: feedback.variant
        }));

        get().addToast(feedback.message, feedback.toastType, 5000);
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

        const stateAfterAdd = get();
        if (stateAfterAdd.printerSettings.autoPrintWeight) {
          const editingOrder =
            stateAfterAdd.editingOrderId !== null
              ? stateAfterAdd.orders.find((o) => o.id === stateAfterAdd.editingOrderId)
              : undefined;
          const orderCode = editingOrder
            ? editingOrder.code
            : formatOrderCode(stateAfterAdd.nextOrderSequence);
          void get().printWeightItem(item, orderCode, { silentSuccess: true, isAuto: true });
        }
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
        const { editingOrderId, currentComandaItems, orders, sheetWebhookUrl } = get();
        if (!editingOrderId || currentComandaItems.length === 0) return;
        const order = orders.find((o) => o.id === editingOrderId);
        if (!order) return;
        const total = roundCurrency(
          currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
        );
        const updatedOrder: Order = {
          ...order,
          items: [...currentComandaItems],
          total
        };
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === editingOrderId ? updatedOrder : o
          ),
          editingOrderId: null,
          currentComandaItems: [],
          activeView: 'ORDERS_BOARD'
        }));

        if (updatedOrder.status === 'PAID' && sheetWebhookUrl) {
          void sendOrderToGoogleSheet(updatedOrder, sheetWebhookUrl);
          get().addToast(
            isOnline()
              ? `Alterações do Pedido ${order.code} salvas e atualizadas na planilha!`
              : `Alterações do Pedido ${order.code} salvas! Atualização da planilha na fila offline.`,
            isOnline() ? 'success' : 'warning'
          );
        } else {
          get().addToast(`Alterações do Pedido ${order.code} salvas com sucesso!`, 'success');
        }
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
        const { editingOrderId, currentComandaItems, nextOrderSequence, cashSessionSequence } = get();
        if (editingOrderId !== null) {
          get().saveEditingOrder();
          return null;
        }
        if (currentComandaItems.length === 0) return null;

        const { date, time } = getCurrentBRDateTime();
        const code = formatOrderCode(nextOrderSequence);
        const total = roundCurrency(
          currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
        );
        const newOrder: Order = {
          id: nextOrderSequence,
          code,
          sheetSaleId: formatSheetSaleId(date, cashSessionSequence, code),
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
          lastClosureMessage: null,
          lastClosureVariant: 'success'
        }));

        get().addToast(`Pedido ${newOrder.code} salvo com sucesso!`, 'success');
        return newOrder;
      },

      activeModalOrderId: null,
      openOrderModal: (orderId) => {
        if (!get().orders.some((o) => o.id === orderId)) return;
        set({ activeModalOrderId: orderId });
      },
      closeOrderModal: () => set({ activeModalOrderId: null }),

      // Impressora Térmica
      printerSettings: { ...DEFAULT_PRINTER_SETTINGS },
      isPrinting: false,
      updatePrinterSettings: (updates, silentToast = false) => {
        const next = normalizePrinterSettings({
          ...get().printerSettings,
          ...updates
        });
        set({ printerSettings: next });
        if (!silentToast) {
          get().addToast('Configurações da impressora salvas!', 'success');
        }
      },
      printWeightItem: async (item, orderCode, options = {}) => {
        const { date, time } = getCurrentBRDateTime();
        const settings = normalizePrinterSettings(get().printerSettings);
        set({ isPrinting: true });
        try {
          const result = await printWeightTicket(
            { orderCode, date, time, item },
            settings,
            { allowWebFallback: !options.isAuto }
          );
          if (!result.ok) {
            get().addToast(
              result.error || 'Não foi possível imprimir o ticket de pesagem.',
              'warning'
            );
          } else if (!options.silentSuccess) {
            get().addToast(`Ticket de pesagem (${item.weightGrams}g) enviado para impressão!`, 'success');
          }
          return result;
        } finally {
          set({ isPrinting: false });
        }
      },
      printOrderComanda: async (payload) => {
        if (!payload.items || payload.items.length === 0) {
          const error = 'Adicione ao menos um item na comanda antes de imprimir.';
          get().addToast(error, 'warning');
          return { ok: false, error };
        }
        const settings = normalizePrinterSettings(get().printerSettings);
        set({ isPrinting: true });
        try {
          const result = await printOrderReceipt(payload, settings, { allowWebFallback: true });
          if (!result.ok) {
            get().addToast(
              result.error || `Não foi possível imprimir a comanda ${payload.code}.`,
              'warning'
            );
          } else {
            get().addToast(`Comanda ${payload.code} enviada para impressão!`, 'success');
          }
          return result;
        } finally {
          set({ isPrinting: false });
        }
      },
      printCurrentComanda: async () => {
        const { currentComandaItems, editingOrderId, orders, nextOrderSequence } = get();
        if (currentComandaItems.length === 0) {
          const error = 'A comanda está vazia. Adicione itens antes de imprimir.';
          get().addToast(error, 'warning');
          return { ok: false, error };
        }
        const editingOrder =
          editingOrderId !== null ? orders.find((o) => o.id === editingOrderId) : undefined;
        const { date, time } = getCurrentBRDateTime();
        const total = roundCurrency(
          currentComandaItems.reduce((acc, item) => acc + item.subtotal, 0)
        );
        return await get().printOrderComanda({
          code: editingOrder ? editingOrder.code : formatOrderCode(nextOrderSequence),
          date: editingOrder ? editingOrder.date : date,
          time: editingOrder ? editingOrder.time : time,
          status: editingOrder ? editingOrder.status : 'PENDING',
          paymentMethod: editingOrder?.paymentMethod,
          items: currentComandaItems,
          total
        });
      },
      printSavedOrder: async (orderId) => {
        const order = get().orders.find((o) => o.id === orderId);
        if (!order) {
          const error = 'Pedido não encontrado para impressão.';
          get().addToast(error, 'warning');
          return { ok: false, error };
        }
        return await get().printOrderComanda({
          code: order.code,
          date: order.date,
          time: order.time,
          status: order.status,
          paymentMethod: order.paymentMethod,
          items: order.items,
          total: order.total
        });
      },
      printPrinterTest: async () => {
        const settings = normalizePrinterSettings(get().printerSettings);
        set({ isPrinting: true });
        try {
          const result = await printTestReceipt(settings, { allowWebFallback: true });
          if (!result.ok) {
            get().addToast(
              result.error || 'Falha ao enviar cupom de teste para a impressora.',
              'warning'
            );
          } else {
            get().addToast('Cupom de teste enviado para a impressora!', 'success');
          }
          return result;
        } finally {
          set({ isPrinting: false });
        }
      }
    };
    },
    {
      name: 'cantalice_pdv_storage',
      storage: createJSONStorage(() => appStateStorage),
      partialize: (state) => ({
        orders: state.orders,
        closedSessions: state.closedSessions,
        nextOrderSequence: state.nextOrderSequence,
        cashSessionSequence: state.cashSessionSequence,
        currentPricePerKg: state.currentPricePerKg,
        products: state.products,
        sheetWebhookUrl: state.sheetWebhookUrl,
        sheetViewUrl: state.sheetViewUrl,
        printerSettings: state.printerSettings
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
        if (state && (typeof state.cashSessionSequence !== 'number' || state.cashSessionSequence < 1)) {
          state.cashSessionSequence = (Array.isArray(state.closedSessions) ? state.closedSessions.length : 0) + 1;
        }
        if (state) {
          state.printerSettings = normalizePrinterSettings(state.printerSettings);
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
