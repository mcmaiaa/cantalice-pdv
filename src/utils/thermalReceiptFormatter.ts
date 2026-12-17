import {
  OrderItem,
  OrderReceiptPayload,
  PrinterPaperWidth,
  PrinterSettings,
  WeightTicketPayload
} from '../types';
import { formatBRL, roundCurrency } from './formatters';

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  printerName: '',
  paperWidth: '80mm',
  mode: 'escpos',
  autoPrintWeight: true,
  weightCopies: 1,
  autoCut: true
};

// Comandos ESC/POS padrão Epson
export const ESC_INIT = [0x1b, 0x40] as const;
export const ESC_ALIGN_LEFT = [0x1b, 0x61, 0x00] as const;
export const ESC_ALIGN_CENTER = [0x1b, 0x61, 0x01] as const;
export const ESC_ALIGN_RIGHT = [0x1b, 0x61, 0x02] as const;
export const ESC_BOLD_ON = [0x1b, 0x45, 0x01] as const;
export const ESC_BOLD_OFF = [0x1b, 0x45, 0x00] as const;
export const GS_SIZE_NORMAL = [0x1d, 0x21, 0x00] as const;
export const GS_SIZE_DOUBLE_HEIGHT = [0x1d, 0x21, 0x01] as const;
export const GS_SIZE_DOUBLE = [0x1d, 0x21, 0x11] as const;
export const GS_CUT_PARTIAL = [0x1d, 0x56, 0x42, 0x00] as const;

/** Normaliza configurações de impressora garantindo defaults seguros para estados legados. */
export function normalizePrinterSettings(raw: unknown): PrinterSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
  const candidate = raw as Record<string, unknown>;
  return {
    printerName: typeof candidate.printerName === 'string' ? candidate.printerName.trim() : '',
    paperWidth: candidate.paperWidth === '58mm' ? '58mm' : '80mm',
    mode: candidate.mode === 'html' ? 'html' : 'escpos',
    autoPrintWeight:
      typeof candidate.autoPrintWeight === 'boolean'
        ? candidate.autoPrintWeight
        : DEFAULT_PRINTER_SETTINGS.autoPrintWeight,
    weightCopies: candidate.weightCopies === 2 ? 2 : 1,
    autoCut:
      typeof candidate.autoCut === 'boolean'
        ? candidate.autoCut
        : DEFAULT_PRINTER_SETTINGS.autoCut
  };
}

/** Retorna a quantidade máxima de colunas por linha para a largura do rolo. */
export function getColumnsForPaperWidth(paperWidth: PrinterPaperWidth): number {
  return paperWidth === '58mm' ? 32 : 48;
}

/** Converte texto PT-BR para ASCII 7-bit imprimível em qualquer impressora ESC/POS sem depender de code page. */
export function sanitizeEscPosText(text: string): string {
  return text
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/[•·]/g, '-')
    .replace(/×/g, 'x')
    .replace(/[—–]/g, '-')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
}

/** Quebra uma string em linhas de no máximo `maxCols` caracteres. */
export function wrapTextLines(text: string, maxCols: number): string[] {
  const clean = sanitizeEscPosText(text).trim();
  if (!clean) return [''];
  if (maxCols <= 0) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxCols) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxCols) {
        lines.push(word.slice(i, i + maxCols));
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCols) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

/** Formata par esquerda/direita respeitando estritamente o limite `maxCols`. */
export function formatLinePair(left: string, right: string, maxCols: number): string {
  const cleanLeft = sanitizeEscPosText(left).trim();
  const cleanRight = sanitizeEscPosText(right).trim();

  if (!cleanRight) {
    return cleanLeft.slice(0, maxCols);
  }
  if (!cleanLeft) {
    return cleanRight.slice(0, maxCols);
  }

  if (cleanRight.length >= maxCols) {
    return cleanRight.slice(0, maxCols);
  }

  const minGap = 1;
  const maxLeftLen = Math.max(1, maxCols - cleanRight.length - minGap);
  const clippedLeft =
    cleanLeft.length > maxLeftLen ? `${cleanLeft.slice(0, Math.max(1, maxLeftLen - 1))}.` : cleanLeft;
  const spaces = Math.max(minGap, maxCols - clippedLeft.length - cleanRight.length);
  return `${clippedLeft}${' '.repeat(spaces)}${cleanRight}`.slice(0, maxCols);
}

/** Converte Uint8Array para Base64 compatível com Node e navegador. */
export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function formatWeightKg(weightGrams: number): string {
  const kg = (Number(weightGrams) || 0) / 1000;
  return kg.toFixed(3).replace('.', ',');
}

function formatEscPosBRL(value: number): string {
  return sanitizeEscPosText(formatBRL(value));
}

function dividerLine(maxCols: number, char = '-'): string {
  return char.repeat(maxCols);
}

function encodeAsciiBytes(text: string): number[] {
  const clean = sanitizeEscPosText(text);
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    bytes.push(clean.charCodeAt(i) & 0x7f);
  }
  return bytes;
}

class EscPosBuilder {
  private readonly buffer: number[] = [];

  constructor() {
    this.raw(ESC_INIT);
  }

  raw(bytes: readonly number[]): this {
    for (const b of bytes) {
      this.buffer.push(b);
    }
    return this;
  }

  line(text = ''): this {
    if (text) {
      this.raw(encodeAsciiBytes(text));
    }
    this.buffer.push(0x0a);
    return this;
  }

  centered(text: string): this {
    return this.raw(ESC_ALIGN_CENTER).line(text).raw(ESC_ALIGN_LEFT);
  }

  /** Aplica destaque sem exceder a largura do papel (usa 2x2 se couber em maxCols/2, senão 1x2). */
  highlightedCentered(text: string, maxCols: number): this {
    const clean = sanitizeEscPosText(text).trim();
    const doubleWidthCols = Math.floor(maxCols / 2);
    const sizeCmd = clean.length <= doubleWidthCols ? GS_SIZE_DOUBLE : GS_SIZE_DOUBLE_HEIGHT;
    return this.raw(ESC_ALIGN_CENTER)
      .raw(ESC_BOLD_ON)
      .raw(sizeCmd)
      .line(clean.slice(0, maxCols))
      .raw(GS_SIZE_NORMAL)
      .raw(ESC_BOLD_OFF)
      .raw(ESC_ALIGN_LEFT);
  }

  feed(lines = 3): this {
    for (let i = 0; i < lines; i += 1) {
      this.buffer.push(0x0a);
    }
    return this;
  }

  cut(): this {
    return this.raw(GS_CUT_PARTIAL);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapThermalHtmlDocument(paperWidth: PrinterPaperWidth, title: string, bodyHtml: string): string {
  const pageWidth = paperWidth === '58mm' ? '58mm' : '80mm';
  const fontSize = paperWidth === '58mm' ? '11px' : '12px';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: ${pageWidth} auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${pageWidth};
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Courier, monospace;
      font-size: ${fontSize};
      line-height: 1.35;
    }
    .ticket {
      padding: 4mm 3mm 6mm;
      width: 100%;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .title { font-size: 1.15em; font-weight: 800; letter-spacing: 0.4px; }
    .subtitle { font-size: 1em; font-weight: 700; margin-top: 2px; }
    .copy-badge {
      margin: 6px 0;
      padding: 3px 4px;
      border-top: 1px dashed #000;
      border-bottom: 1px dashed #000;
      font-weight: 800;
      text-align: center;
    }
    .divider {
      border-top: 1px dashed #000;
      margin: 6px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: baseline;
    }
    .row-left { word-break: break-word; }
    .row-right { white-space: nowrap; font-weight: 700; }
    .highlight {
      text-align: center;
      font-size: 1.35em;
      font-weight: 800;
      margin: 4px 0;
    }
    .item-block { margin: 4px 0; }
    .item-sub { font-size: 0.92em; padding-left: 4px; }
    .footer {
      text-align: center;
      font-weight: 700;
      margin-top: 6px;
      font-size: 0.92em;
    }
    .page-break { page-break-after: always; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

// ============================================================================
// 1. TICKET DE PESAGEM (SELF-SERVICE)
// ============================================================================

function buildSingleWeightCopyLines(
  payload: WeightTicketPayload,
  maxCols: number,
  copyLabel?: string
): string[] {
  const lines: string[] = [];
  const weightFormatted = `${Math.round(payload.item.weightGrams)} g (${formatWeightKg(payload.item.weightGrams)} kg)`;
  const pricePerKgFormatted = `${formatEscPosBRL(payload.item.pricePerKg)}/kg`;
  const valueFormatted = formatEscPosBRL(payload.item.subtotal);

  lines.push('ACAITERIA CANTALICE');
  lines.push('COMPROVANTE DE PESAGEM');
  if (copyLabel) {
    lines.push(`*** ${copyLabel} ***`);
  }
  lines.push(dividerLine(maxCols));
  lines.push(formatLinePair(`Comanda: ${payload.orderCode}`, `${payload.date} ${payload.time}`, maxCols));
  lines.push(dividerLine(maxCols));
  for (const nameLine of wrapTextLines(payload.item.name || 'Self-service de acai', maxCols)) {
    lines.push(nameLine);
  }
  lines.push(formatLinePair('Peso:', weightFormatted, maxCols));
  lines.push(formatLinePair('Preco/kg:', pricePerKgFormatted, maxCols));
  lines.push(dividerLine(maxCols));
  lines.push(formatLinePair('VALOR:', valueFormatted, maxCols));
  lines.push(dividerLine(maxCols));
  lines.push('NAO E DOCUMENTO FISCAL');
  return lines;
}

export function buildWeightTicketLines(
  payload: WeightTicketPayload,
  settings: Pick<PrinterSettings, 'paperWidth' | 'weightCopies'>
): string[] {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  if (settings.weightCopies === 2) {
    return [
      ...buildSingleWeightCopyLines(payload, maxCols, 'VIA CLIENTE'),
      dividerLine(maxCols, '='),
      ...buildSingleWeightCopyLines(payload, maxCols, 'VIA CONTROLE')
    ];
  }
  return buildSingleWeightCopyLines(payload, maxCols);
}

export function buildWeightTicketEscPos(
  payload: WeightTicketPayload,
  settings: Pick<PrinterSettings, 'paperWidth' | 'weightCopies' | 'autoCut'>
): Uint8Array {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  const builder = new EscPosBuilder();
  const copies: Array<string | undefined> =
    settings.weightCopies === 2 ? ['VIA CLIENTE', 'VIA CONTROLE'] : [undefined];

  const weightFormatted = `${Math.round(payload.item.weightGrams)} g (${formatWeightKg(payload.item.weightGrams)} kg)`;
  const pricePerKgFormatted = `${formatEscPosBRL(payload.item.pricePerKg)}/kg`;
  const valueFormatted = formatEscPosBRL(payload.item.subtotal);

  copies.forEach((copyLabel, index) => {
    if (index > 0) {
      if (settings.autoCut) {
        builder.cut().raw(ESC_INIT);
      } else {
        builder.line(dividerLine(maxCols, '='));
      }
    }

    builder
      .raw(ESC_BOLD_ON)
      .centered('ACAITERIA CANTALICE')
      .raw(ESC_BOLD_OFF)
      .centered('COMPROVANTE DE PESAGEM');

    if (copyLabel) {
      builder.raw(ESC_BOLD_ON).centered(`*** ${copyLabel} ***`).raw(ESC_BOLD_OFF);
    }

    builder
      .line(dividerLine(maxCols))
      .line(formatLinePair(`Comanda: ${payload.orderCode}`, `${payload.date} ${payload.time}`, maxCols))
      .line(dividerLine(maxCols));

    for (const nameLine of wrapTextLines(payload.item.name || 'Self-service de acai', maxCols)) {
      builder.line(nameLine);
    }

    builder
      .line(formatLinePair('Peso:', weightFormatted, maxCols))
      .line(formatLinePair('Preco/kg:', pricePerKgFormatted, maxCols))
      .line(dividerLine(maxCols))
      .highlightedCentered(`VALOR: ${valueFormatted}`, maxCols)
      .line(dividerLine(maxCols))
      .centered('NAO E DOCUMENTO FISCAL')
      .feed(3);

    if (index === copies.length - 1 && settings.autoCut) {
      builder.cut();
    }
  });

  return builder.toUint8Array();
}

export function buildWeightTicketHtml(
  payload: WeightTicketPayload,
  settings: Pick<PrinterSettings, 'paperWidth' | 'weightCopies'>
): string {
  const copies: Array<string | undefined> =
    settings.weightCopies === 2 ? ['VIA CLIENTE', 'VIA CONTROLE'] : [undefined];
  const weightFormatted = `${Math.round(payload.item.weightGrams)} g (${formatWeightKg(payload.item.weightGrams)} kg)`;
  const pricePerKgFormatted = `${formatBRL(payload.item.pricePerKg)}/kg`;
  const valueFormatted = formatBRL(payload.item.subtotal);

  const sections = copies
    .map((copyLabel, index) => {
      const pageBreakClass = index < copies.length - 1 ? ' page-break' : '';
      return `<div class="ticket${pageBreakClass}">
  <div class="center title">AÇAÍTERIA CANTALICE</div>
  <div class="center subtitle">COMPROVANTE DE PESAGEM</div>
  ${copyLabel ? `<div class="copy-badge">*** ${escapeHtml(copyLabel)} ***</div>` : ''}
  <div class="divider"></div>
  <div class="row">
    <span class="row-left bold">Comanda: ${escapeHtml(payload.orderCode)}</span>
    <span class="row-right">${escapeHtml(`${payload.date} ${payload.time}`)}</span>
  </div>
  <div class="divider"></div>
  <div class="bold">${escapeHtml(payload.item.name || 'Self-service de açaí')}</div>
  <div class="row">
    <span class="row-left">Peso:</span>
    <span class="row-right">${escapeHtml(weightFormatted)}</span>
  </div>
  <div class="row">
    <span class="row-left">Preço/kg:</span>
    <span class="row-right">${escapeHtml(pricePerKgFormatted)}</span>
  </div>
  <div class="divider"></div>
  <div class="highlight">${escapeHtml(`VALOR: ${valueFormatted}`)}</div>
  <div class="divider"></div>
  <div class="footer">NÃO É DOCUMENTO FISCAL</div>
</div>`;
    })
    .join('\n');

  return wrapThermalHtmlDocument(
    settings.paperWidth,
    `Pesagem ${payload.orderCode}`,
    sections
  );
}

// ============================================================================
// 2. COMANDA FINAL DO CLIENTE ("CONTA")
// ============================================================================

function getOrderTotalCount(items: OrderItem[]): number {
  return items.reduce((acc, item) => acc + (item.type === 'FIXED' ? item.quantity : 1), 0);
}

function getStatusLine(status: OrderReceiptPayload['status'], paymentMethod?: string): string {
  if (status === 'PAID') {
    return `Status: PAGO (${paymentMethod || 'Pix'})`;
  }
  return 'Status: PENDENTE';
}

export function buildOrderReceiptLines(
  payload: OrderReceiptPayload,
  settings: Pick<PrinterSettings, 'paperWidth'>
): string[] {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  const totalCount = getOrderTotalCount(payload.items);
  const consolidatedTotal = roundCurrency(
    payload.total || payload.items.reduce((acc, item) => acc + item.subtotal, 0)
  );

  const lines: string[] = [
    'ACAITERIA CANTALICE',
    'COMANDA DO PEDIDO',
    dividerLine(maxCols),
    formatLinePair(`Pedido: ${payload.code}`, `${payload.date} ${payload.time}`, maxCols),
    ...wrapTextLines(getStatusLine(payload.status, payload.paymentMethod), maxCols),
    dividerLine(maxCols)
  ];

  for (const item of payload.items) {
    if (item.type === 'SELF_SERVICE') {
      for (const nameLine of wrapTextLines(item.name || 'Self-service de acai', maxCols)) {
        lines.push(nameLine);
      }
      const detail = `${Math.round(item.weightGrams)}g x ${formatEscPosBRL(item.pricePerKg)}/kg`;
      lines.push(formatLinePair(detail, formatEscPosBRL(item.subtotal), maxCols));
    } else {
      for (const nameLine of wrapTextLines(`${item.quantity}x ${item.name}`, maxCols)) {
        lines.push(nameLine);
      }
      const detail = `${item.quantity} un x ${formatEscPosBRL(item.unitPrice)}`;
      lines.push(formatLinePair(detail, formatEscPosBRL(item.subtotal), maxCols));
    }
  }

  lines.push(dividerLine(maxCols));
  lines.push(formatLinePair('Qtd itens/porcoes:', String(totalCount), maxCols));
  lines.push(formatLinePair('TOTAL:', formatEscPosBRL(consolidatedTotal), maxCols));
  lines.push(dividerLine(maxCols));
  lines.push('NAO E DOCUMENTO FISCAL');
  return lines;
}

export function buildOrderReceiptEscPos(
  payload: OrderReceiptPayload,
  settings: Pick<PrinterSettings, 'paperWidth' | 'autoCut'>
): Uint8Array {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  const totalCount = getOrderTotalCount(payload.items);
  const consolidatedTotal = roundCurrency(
    payload.total || payload.items.reduce((acc, item) => acc + item.subtotal, 0)
  );

  const builder = new EscPosBuilder();
  builder
    .raw(ESC_BOLD_ON)
    .centered('ACAITERIA CANTALICE')
    .raw(ESC_BOLD_OFF)
    .centered('COMANDA DO PEDIDO')
    .line(dividerLine(maxCols))
    .line(formatLinePair(`Pedido: ${payload.code}`, `${payload.date} ${payload.time}`, maxCols));

  for (const statusLine of wrapTextLines(getStatusLine(payload.status, payload.paymentMethod), maxCols)) {
    builder.raw(ESC_BOLD_ON).line(statusLine).raw(ESC_BOLD_OFF);
  }

  builder.line(dividerLine(maxCols));

  for (const item of payload.items) {
    if (item.type === 'SELF_SERVICE') {
      for (const nameLine of wrapTextLines(item.name || 'Self-service de acai', maxCols)) {
        builder.line(nameLine);
      }
      const detail = `${Math.round(item.weightGrams)}g x ${formatEscPosBRL(item.pricePerKg)}/kg`;
      builder.line(formatLinePair(detail, formatEscPosBRL(item.subtotal), maxCols));
    } else {
      for (const nameLine of wrapTextLines(`${item.quantity}x ${item.name}`, maxCols)) {
        builder.line(nameLine);
      }
      const detail = `${item.quantity} un x ${formatEscPosBRL(item.unitPrice)}`;
      builder.line(formatLinePair(detail, formatEscPosBRL(item.subtotal), maxCols));
    }
  }

  builder
    .line(dividerLine(maxCols))
    .line(formatLinePair('Qtd itens/porcoes:', String(totalCount), maxCols))
    .highlightedCentered(`TOTAL: ${formatEscPosBRL(consolidatedTotal)}`, maxCols)
    .line(dividerLine(maxCols))
    .centered('NAO E DOCUMENTO FISCAL')
    .feed(4);

  if (settings.autoCut) {
    builder.cut();
  }

  return builder.toUint8Array();
}

export function buildOrderReceiptHtml(
  payload: OrderReceiptPayload,
  settings: Pick<PrinterSettings, 'paperWidth'>
): string {
  const totalCount = getOrderTotalCount(payload.items);
  const consolidatedTotal = roundCurrency(
    payload.total || payload.items.reduce((acc, item) => acc + item.subtotal, 0)
  );
  const statusText =
    payload.status === 'PAID'
      ? `Status: PAGO (${payload.paymentMethod || 'Pix'})`
      : 'Status: PENDENTE';

  const itemsHtml = payload.items
    .map((item) => {
      if (item.type === 'SELF_SERVICE') {
        return `<div class="item-block">
  <div class="bold">${escapeHtml(item.name || 'Self-service de açaí')}</div>
  <div class="row item-sub">
    <span class="row-left">${Math.round(item.weightGrams)}g × ${escapeHtml(formatBRL(item.pricePerKg))}/kg</span>
    <span class="row-right">${escapeHtml(formatBRL(item.subtotal))}</span>
  </div>
</div>`;
      }
      return `<div class="item-block">
  <div class="bold">${item.quantity}x ${escapeHtml(item.name)}</div>
  <div class="row item-sub">
    <span class="row-left">${item.quantity} un × ${escapeHtml(formatBRL(item.unitPrice))}</span>
    <span class="row-right">${escapeHtml(formatBRL(item.subtotal))}</span>
  </div>
</div>`;
    })
    .join('\n');

  const body = `<div class="ticket">
  <div class="center title">AÇAÍTERIA CANTALICE</div>
  <div class="center subtitle">COMANDA DO PEDIDO</div>
  <div class="divider"></div>
  <div class="row">
    <span class="row-left bold">Pedido: ${escapeHtml(payload.code)}</span>
    <span class="row-right">${escapeHtml(`${payload.date} ${payload.time}`)}</span>
  </div>
  <div class="bold">${escapeHtml(statusText)}</div>
  <div class="divider"></div>
  ${itemsHtml}
  <div class="divider"></div>
  <div class="row">
    <span class="row-left">Qtd itens/porções:</span>
    <span class="row-right">${totalCount}</span>
  </div>
  <div class="highlight">${escapeHtml(`TOTAL: ${formatBRL(consolidatedTotal)}`)}</div>
  <div class="divider"></div>
  <div class="footer">NÃO É DOCUMENTO FISCAL</div>
</div>`;

  return wrapThermalHtmlDocument(
    settings.paperWidth,
    `Comanda ${payload.code}`,
    body
  );
}

// ============================================================================
// 3. CUPOM DE TESTE DA IMPRESSORA
// ============================================================================

export function buildWidthRuler(maxCols: number): string {
  const pattern = '1234567890';
  return pattern.repeat(Math.ceil(maxCols / pattern.length)).slice(0, maxCols);
}

export function buildTestReceiptLines(
  settings: PrinterSettings,
  dateTime: { date: string; time: string }
): string[] {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  const modeLabel = settings.mode === 'html' ? 'Driver Windows (HTML)' : 'ESC/POS Direto';
  const widthLabel = `${settings.paperWidth} (${maxCols} cols)`;

  return [
    'ACAITERIA CANTALICE',
    'TESTE DE IMPRESSORA',
    dividerLine(maxCols),
    ...wrapTextLines(`Impressora: ${settings.printerName || 'Padrao'}`, maxCols),
    formatLinePair('Largura:', widthLabel, maxCols),
    formatLinePair('Modo:', modeLabel, maxCols),
    formatLinePair('Data/Hora:', `${dateTime.date} ${dateTime.time}`, maxCols),
    dividerLine(maxCols),
    'Regua de largura:',
    buildWidthRuler(maxCols),
    dividerLine(maxCols),
    'NAO E DOCUMENTO FISCAL'
  ];
}

export function buildTestReceiptEscPos(
  settings: PrinterSettings,
  dateTime: { date: string; time: string }
): Uint8Array {
  const lines = buildTestReceiptLines(settings, dateTime);
  const builder = new EscPosBuilder();

  builder
    .raw(ESC_BOLD_ON)
    .centered(lines[0])
    .raw(ESC_BOLD_OFF)
    .centered(lines[1]);

  for (let i = 2; i < lines.length - 1; i += 1) {
    builder.line(lines[i]);
  }

  builder.centered(lines[lines.length - 1]).feed(3);

  if (settings.autoCut) {
    builder.cut();
  }

  return builder.toUint8Array();
}

export function buildTestReceiptHtml(
  settings: PrinterSettings,
  dateTime: { date: string; time: string }
): string {
  const maxCols = getColumnsForPaperWidth(settings.paperWidth);
  const modeLabel = settings.mode === 'html' ? 'Driver Windows (HTML)' : 'ESC/POS Direto';
  const widthLabel = `${settings.paperWidth} (${maxCols} cols)`;
  const ruler = buildWidthRuler(maxCols);

  const body = `<div class="ticket">
  <div class="center title">AÇAÍTERIA CANTALICE</div>
  <div class="center subtitle">TESTE DE IMPRESSORA</div>
  <div class="divider"></div>
  <div><strong>Impressora:</strong> ${escapeHtml(settings.printerName || 'Padrão')}</div>
  <div class="row">
    <span class="row-left">Largura:</span>
    <span class="row-right">${escapeHtml(widthLabel)}</span>
  </div>
  <div class="row">
    <span class="row-left">Modo:</span>
    <span class="row-right">${escapeHtml(modeLabel)}</span>
  </div>
  <div class="row">
    <span class="row-left">Data/Hora:</span>
    <span class="row-right">${escapeHtml(`${dateTime.date} ${dateTime.time}`)}</span>
  </div>
  <div class="divider"></div>
  <div>Régua de largura:</div>
  <div class="bold">${escapeHtml(ruler)}</div>
  <div class="divider"></div>
  <div class="footer">NÃO É DOCUMENTO FISCAL</div>
</div>`;

  return wrapThermalHtmlDocument(settings.paperWidth, 'Teste de Impressora', body);
}
