export type ItemType = 'SELF_SERVICE' | 'FIXED';

export interface BaseItem {
  uid: string;
  type: ItemType;
  name: string;
  subtotal: number;
}

export interface SelfServiceItem extends BaseItem {
  type: 'SELF_SERVICE';
  weightGrams: number;
  pricePerKg: number;
}

export interface FixedItem extends BaseItem {
  type: 'FIXED';
  productId: string;
  quantity: number;
  unitPrice: number;
}

export type OrderItem = SelfServiceItem | FixedItem;

export type OrderStatus = 'PENDING' | 'PAID';

export interface Order {
  id: number;
  code: string;
  sheetSaleId?: string;
  date: string;
  time: string;
  status: OrderStatus;
  items: OrderItem[];
  total: number;
  paymentMethod?: string;
  paidAt?: number;
}

export type ClosureNoticeVariant = 'success' | 'warning';

export type OrderFilter = 'ALL' | 'PENDING' | 'PAID';
export type ActiveView = 'ORDERS_BOARD' | 'NEW_ORDER';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'paid' | 'warning';
}

export interface FixedProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  icon: string;
  badge: string;
  colorClass: string;
}

export type NewProductPayload = Omit<FixedProduct, 'id'>;

export interface PaymentMethodOption {
  name: string;
  fee: number;
}

export type ScaleConnectionStatus =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'UNSUPPORTED'
  | 'ERROR';

export interface ScaleReading {
  weightGrams: number;
  isStable: boolean;
  hasTare: boolean;
  rawMessage?: string;
}

export interface ClosedCashRegisterSession {
  id: string;
  closedAt: number;
  closedDate: string;
  closedTime: string;
  ordersCount: number;
  paidCount: number;
  pendingCount: number;
  totalAmount: number;
  paidAmount: number;
  orders: Order[];
}

export type PrinterPaperWidth = '80mm' | '58mm';
export type PrinterMode = 'escpos' | 'html';

export interface PrinterSettings {
  printerName: string;
  paperWidth: PrinterPaperWidth;
  mode: PrinterMode;
  autoPrintWeight: boolean;
  weightCopies: 1 | 2;
  autoCut: boolean;
}

export interface InstalledPrinterInfo {
  name: string;
  displayName: string;
  isDefault: boolean;
  status?: number;
  description?: string;
}

export interface PrintResult {
  ok: boolean;
  error?: string;
  mode?: PrinterMode | 'web';
}

export interface WeightTicketPayload {
  orderCode: string;
  date: string;
  time: string;
  item: SelfServiceItem;
}

export interface OrderReceiptPayload {
  code: string;
  date: string;
  time: string;
  status: OrderStatus;
  paymentMethod?: string;
  items: OrderItem[];
  total: number;
}
