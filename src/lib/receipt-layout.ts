/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  resolveViaLayout,
  type BlockFontSize,
  type BlockKey,
  type BlockStyleConfig,
  type LegacyVisibilityFlags,
  type PaperWidthMm,
  type PrinterLayoutConfig,
  type ReceiptVia,
  type ViaLayoutConfig,
} from './printer-layout-schema.ts';
import { printLabel } from './print-labels.ts';
import { orderObservations } from './order-observations.ts';
import { formatStreetAndNumber } from '../utils/address-number.ts';

export interface ReceiptSegment {
  text: string;
  bold: boolean;
  inverted: boolean;
}

export interface ReceiptRenderLine {
  kind: 'rule' | 'line';
  text?: string;
  segments: ReceiptSegment[];
  right: ReceiptSegment | null;
  fontSize: BlockFontSize;
  centered: boolean;
  bold: boolean;
  inverted: boolean;
}

export interface ReceiptOrderInput {
  id: string | number;
  amount?: number;
  total?: number;
  customerName?: string;
  socketData?: any;
  attributes?: any;
  [key: string]: any;
}

export interface ReceiptRenderOptions {
  paperWidthMm?: PaperWidthMm;
  supportsInverted?: boolean;
  layoutConfig?: Partial<PrinterLayoutConfig> | null;
  blocks?: Partial<Record<BlockKey, Partial<BlockStyleConfig>>> | null;
  legacyVisibility?: LegacyVisibilityFlags;
}

// Iguais no web e no conector (receipt.py). Enchem o papel com letra de 12 pontos de largura no grande,
// 10 no médio e 8 no pequeno (1 ponto = 1/8 mm). Menos colunas = letra maior em todos os caminhos.
const PAPER_COLUMNS: Record<PaperWidthMm, Record<BlockFontSize, number>> = {
  80: { large: 46, medium: 56, small: 68 },
  58: { large: 30, medium: 37, small: 45 },
};

// Altura da letra em pontos, para fonte monoespaçada com avanço de 0,6 em.
export const RECEIPT_FONT_DOTS: Record<BlockFontSize, number> = { large: 20, medium: 16.6, small: 13.3 };
// Grande: além de ter menos colunas, a letra é esticada na altura. Igual ao LARGE_HEIGHT do receipt.py.
export const LARGE_HEIGHT = 1.6;
export const isLargeRow = (e: ReceiptRenderLine) => e.kind === 'line' && e.fontSize === 'large';

// A linha do item tem um tamanho só.
function lineFontSize(styles: BlockStyleConfig[]): BlockFontSize {
  if (styles.some((s) => s.enabled && s.font_size === 'large')) return 'large';
  return styles.some((s) => s.font_size !== 'small') ? 'medium' : 'small';
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Dinheiro',
  credit: 'Cartão de Crédito',
  debit: 'Cartão de Débito',
  manual_pix: 'PIX',
  asaas_pix: 'PIX Automático',
  food_voucher: 'Vale alimentação / refeição',
  store_credit: 'Fiado (a receber)',
};

export function columnsFor(paperWidthMm: PaperWidthMm = 80, fontSize: BlockFontSize = 'medium'): number {
  const width: PaperWidthMm = paperWidthMm === 58 ? 58 : 80;
  return PAPER_COLUMNS[width][fontSize];
}

export function formatMoneyPlain(value: unknown): string {
  const num = Number(value || 0);
  const fixed = Math.abs(num).toFixed(2).replace('.', ',');
  const [whole, dec] = fixed.split(',');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${num < 0 ? '-' : ''}${grouped},${dec}`;
}

export function formatMoney(value: unknown): string {
  const num = Number(value || 0);
  return `${num < 0 ? '-' : ''}R$ ${formatMoneyPlain(Math.abs(num))}`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Preparo e observação do item, cada um na sua linha; o que já saiu no preparo não se repete na observação */
export function prepareAndObservation(methods: unknown[] | undefined, observation: unknown): { prepare: string; observation: string } {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of methods || []) {
    const rawName = typeof entry === 'string' ? entry : (entry as any)?.name;
    const name = String(rawName ?? '').trim();
    if (!name) continue;
    const key = normalizeToken(name);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  }
  const obs = String(observation ?? '').trim();
  const pieces = obs.split(/[;,\n]+/).map((piece) => piece.trim()).filter(Boolean);
  const fresh = pieces.filter((piece) => !seen.has(normalizeToken(piece)));
  return { prepare: result.join('; '), observation: fresh.length === pieces.length ? obs : fresh.join('; ') };
}

export function wrapWords(text: string, maxCols: number, indent = ''): string[] {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const available = Math.max(4, maxCols - indent.length);
  // "R$ 10,00" conta como uma palavra só: o valor nunca se parte entre duas linhas.
  const words = clean.match(/(?:\S*R\$ )?\S+/g) ?? [];
  const out: string[] = [];
  let current = '';

  const pushLongWord = (word: string) => {
    for (let i = 0; i < word.length; i += available) {
      const chunk = word.slice(i, i + available);
      if (chunk.length === available) out.push(indent + chunk);
      else current = chunk;
    }
  };

  for (const word of words) {
    if (!current) {
      if (word.length <= available) current = word;
      else pushLongWord(word);
    } else if (current.length + 1 + word.length <= available) {
      current = `${current} ${word}`;
    } else {
      out.push(indent + current);
      current = '';
      if (word.length <= available) current = word;
      else pushLongWord(word);
    }
  }
  if (current) out.push(indent + current);
  return out;
}

function formatWeightValue(value: number, unit: 'kg' | 'g'): string {
  if (unit === 'g') {
    if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
    return String(Number(value.toFixed(3))).replace('.', ',');
  }
  const millis = Math.round(value * 1000);
  const decimals = millis % 10 === 0 ? 2 : 3;
  const fixed = value.toFixed(decimals).replace('.', ',');
  const [whole, dec] = fixed.split(',');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

interface ItemTableSpec {
  useTable: boolean;
  fontSize: BlockFontSize;
  cols: number;
  showQty: boolean;
  showUnit: boolean;
  showTotal: boolean;
  qtyW: number;
  descW: number;
  unitW: number;
  totalW: number;
  subIndent: string;
}

function itemTableSpec(blocks: ViaLayoutConfig, paperWidthMm: PaperWidthMm, items: any[]): ItemTableSpec {
  const active = (['item_quantity_unit', 'item_name', 'item_unit_price', 'item_total_price'] as const)
    .map((k) => blocks[k])
    .filter((b) => b.enabled);
  const fontSize: BlockFontSize = active.length === 0 ? 'medium' : lineFontSize(active);
  const cols = columnsFor(paperWidthMm, fontSize);
  const showQty = blocks.item_quantity_unit.enabled;
  const showUnit = blocks.item_unit_price.enabled;
  const showTotal = blocks.item_total_price.enabled;
  const useTable = cols >= 42 && (showUnit || showTotal);
  if (!useTable) {
    return {
      useTable: false,
      fontSize,
      cols,
      showQty,
      showUnit,
      showTotal,
      qtyW: 0,
      descW: cols,
      unitW: 0,
      totalW: 0,
      subIndent: showQty ? '    ' : '',
    };
  }
  // As colunas de valor crescem com o maior valor do pedido, para ele nunca passar da margem.
  const longest = (min: number, lengthOf: (item: any) => number) =>
    Math.max(min, ...items.map((raw) => lengthOf(unwrapAttrs(raw))));
  const qtyW = showQty ? 6 : 0;
  const unitW = showUnit ? longest(10, (i) => formatMoneyPlain(i.price_with_discount || i.price).length + 3) : 0;
  const unitGap = showUnit ? 1 : 0;
  const totalW = showTotal ? longest(8, (i) => formatMoneyPlain(i.total_price).length) : 0;
  const totalGap = showTotal ? 1 : 0;
  const descW = Math.max(10, cols - qtyW - unitGap - unitW - totalGap - totalW);
  return {
    useTable: true,
    fontSize,
    cols,
    showQty,
    showUnit,
    showTotal,
    qtyW,
    descW,
    unitW,
    totalW,
    subIndent: ' '.repeat(qtyW),
  };
}

function emitTableHeader(linesOut: ReceiptRenderLine[], spec: ItemTableSpec) {
  let headerText = '';
  if (spec.showQty) {
    headerText += 'UNID.'.padEnd(spec.qtyW, ' ');
  }
  headerText += 'DESCRIÇÃO'.padEnd(spec.descW, ' ');
  if (spec.showUnit) {
    headerText += ` ${'$ / un'.padStart(spec.unitW, ' ')}`;
  }
  if (spec.showTotal) {
    headerText += ` ${'VALOR'.padStart(spec.totalW, ' ')}`;
  }
  linesOut.push({
    kind: 'line',
    segments: [{ text: headerText, bold: false, inverted: false }],
    right: null,
    fontSize: spec.fontSize,
    centered: false,
    bold: false,
    inverted: false,
  });
  linesOut.push({
    kind: 'rule',
    text: '-'.repeat(spec.cols),
    segments: [],
    right: null,
    fontSize: spec.fontSize,
    centered: false,
    bold: false,
    inverted: false,
  });
}

function emitTabularItem(
  linesOut: ReceiptRenderLine[],
  qtyText: string,
  nameText: string,
  unitText: string,
  totalText: string,
  blocks: ViaLayoutConfig,
  spec: ItemTableSpec,
  supportsInverted: boolean,
) {
  const qStyle = withInvertedFallback(blocks.item_quantity_unit, supportsInverted);
  const nStyle = withInvertedFallback(blocks.item_name, supportsInverted);
  const uStyle = withInvertedFallback(blocks.item_unit_price, supportsInverted);
  const pStyle = withInvertedFallback(blocks.item_total_price, supportsInverted);

  const nameLines = nameText ? wrapWords(nameText, spec.descW) : [''];
  const firstName = nameLines[0] ?? '';

  const segs: ReceiptSegment[] = [];
  if (spec.showQty) {
    if (qtyText) segs.push({ text: qtyText, bold: qStyle.bold, inverted: qStyle.inverted });
    const padQ = Math.max(0, spec.qtyW - qtyText.length);
    if (padQ > 0) segs.push({ text: ' '.repeat(padQ), bold: false, inverted: false });
  }
  if (firstName) segs.push({ text: firstName, bold: nStyle.bold, inverted: nStyle.inverted });
  const padD = Math.max(0, spec.descW - firstName.length);
  if (padD > 0) segs.push({ text: ' '.repeat(padD), bold: false, inverted: false });

  if (spec.showUnit) {
    const padU = 1 + Math.max(0, spec.unitW - unitText.length);
    segs.push({ text: ' '.repeat(padU), bold: false, inverted: false });
    if (unitText) segs.push({ text: unitText, bold: uStyle.bold, inverted: uStyle.inverted });
  }
  if (spec.showTotal) {
    const padT = 1 + Math.max(0, spec.totalW - totalText.length);
    segs.push({ text: ' '.repeat(padT), bold: false, inverted: false });
    if (totalText) segs.push({ text: totalText, bold: pStyle.bold, inverted: pStyle.inverted });
  }

  linesOut.push({
    kind: 'line',
    segments: segs,
    right: null,
    fontSize: spec.fontSize,
    centered: false,
    bold: nStyle.bold,
    inverted: false,
  });

  for (const extraName of nameLines.slice(1)) {
    const contSegs: ReceiptSegment[] = [];
    if (spec.qtyW > 0) contSegs.push({ text: ' '.repeat(spec.qtyW), bold: false, inverted: false });
    contSegs.push({ text: extraName, bold: nStyle.bold, inverted: nStyle.inverted });
    linesOut.push({
      kind: 'line',
      segments: contSegs,
      right: null,
      fontSize: spec.fontSize,
      centered: false,
      bold: nStyle.bold,
      inverted: false,
    });
  }
}

function formatDateTimePtBr(raw: unknown): string {
  const date = raw ? new Date(String(raw)) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function sameStyle(a: BlockStyleConfig, b: BlockStyleConfig): boolean {
  return a.font_size === b.font_size && a.bold === b.bold && a.inverted === b.inverted && a.centered === b.centered;
}

function withInvertedFallback(style: BlockStyleConfig, supportsInverted: boolean): BlockStyleConfig {
  if (style.inverted && !supportsInverted) {
    return { ...style, inverted: false, bold: true };
  }
  return style;
}

function unwrapAttrs(node: any): any {
  if (!node) return {};
  if (node.data) return unwrapAttrs(node.data);
  if (node.attributes) return { id: node.id, ...node.attributes };
  return node;
}

export function cashDueAmount(attrs: any, fallbackTotal = 0): number | null {
  const payments: any[] = Array.isArray(attrs?.payments) ? attrs.payments : [];
  if (payments.length > 0) {
    const cashPart = payments.find((p) => p?.payment_method === 'cash');
    return cashPart ? Number(cashPart.amount || 0) : null;
  }
  if (attrs?.payment_method === 'cash') {
    return Number(attrs?.total_price ?? fallbackTotal ?? 0);
  }
  return null;
}

function formatPaymentText(attrs: any): string {
  const payments: any[] = Array.isArray(attrs?.payments) ? attrs.payments : [];
  if (payments.length > 0) {
    return payments
      .map((p) => `${PAYMENT_LABELS[p.payment_method] ?? p.payment_method} ${formatMoney(p.amount)}`)
      .join(' + ');
  }
  const method = attrs?.payment_method;
  if (!method) return '';
  return PAYMENT_LABELS[method] ?? String(method);
}

function emitWrapped(
  out: ReceiptRenderLine[],
  text: string,
  style: BlockStyleConfig,
  paperWidthMm: PaperWidthMm,
  indent = '',
  supportsInverted = true,
) {
  const effective = withInvertedFallback(style, supportsInverted);
  const cols = columnsFor(paperWidthMm, effective.font_size);
  for (const line of wrapWords(text, cols, indent)) {
    out.push({
      kind: 'line',
      segments: [{ text: line, bold: effective.bold, inverted: effective.inverted }],
      right: null,
      fontSize: effective.font_size,
      centered: effective.centered,
      bold: effective.bold,
      inverted: effective.inverted,
    });
  }
}

function emitPairRight(
  out: ReceiptRenderLine[],
  leftText: string,
  rightText: string,
  style: BlockStyleConfig,
  paperWidthMm: PaperWidthMm,
  supportsInverted = true,
) {
  const effective = withInvertedFallback(style, supportsInverted);
  const cols = columnsFor(paperWidthMm, effective.font_size);
  const wrapped = wrapWords(leftText, cols);
  if (wrapped.length === 0) return;

  if (wrapped[wrapped.length - 1].length + 1 + rightText.length <= cols) {
    for (let i = 0; i < wrapped.length - 1; i++) {
      out.push({
        kind: 'line',
        segments: [{ text: wrapped[i], bold: effective.bold, inverted: effective.inverted }],
        right: null,
        fontSize: effective.font_size,
        centered: effective.centered,
        bold: effective.bold,
        inverted: effective.inverted,
      });
    }
    out.push({
      kind: 'line',
      segments: [{ text: wrapped[wrapped.length - 1], bold: effective.bold, inverted: effective.inverted }],
      right: { text: rightText, bold: effective.bold, inverted: effective.inverted },
      fontSize: effective.font_size,
      centered: false,
      bold: effective.bold,
      inverted: effective.inverted,
    });
  } else {
    for (const line of wrapped) {
      out.push({
        kind: 'line',
        segments: [{ text: line, bold: effective.bold, inverted: effective.inverted }],
        right: null,
        fontSize: effective.font_size,
        centered: effective.centered,
        bold: effective.bold,
        inverted: effective.inverted,
      });
    }
    out.push({
      kind: 'line',
      segments: [],
      right: { text: rightText, bold: effective.bold, inverted: effective.inverted },
      fontSize: effective.font_size,
      centered: false,
      bold: effective.bold,
      inverted: effective.inverted,
    });
  }
}

function emitItemLine(
  out: ReceiptRenderLine[],
  qtyText: string,
  nameText: string,
  rightText: string,
  qtyStyle: BlockStyleConfig,
  nameStyle: BlockStyleConfig,
  priceStyle: BlockStyleConfig,
  paperWidthMm: PaperWidthMm,
  supportsInverted = true,
) {
  const qStyle = withInvertedFallback(qtyStyle, supportsInverted);
  const nStyle = withInvertedFallback(nameStyle, supportsInverted);
  const pStyle = withInvertedFallback(priceStyle, supportsInverted);
  const fontSize = lineFontSize([qStyle, nStyle, pStyle]);
  const cols = columnsFor(paperWidthMm, fontSize);
  const fullLeft = [qtyText, nameText].filter(Boolean).join(' ').trim();
  if (!fullLeft && !rightText) return;

  const prefixLen = qtyText.length + (qtyText && nameText ? 1 : 0);
  // No Grande o nome quebra mais: a continuação fica alinhada embaixo do nome.
  const wrapped = fontSize === 'large' && qtyText && nameText
    ? wrapWords(nameText, cols, ' '.repeat(prefixLen)).map((l, i) => (i === 0 ? `${qtyText} ${l.trimStart()}` : l))
    : fullLeft ? wrapWords(fullLeft, cols) : [''];

  const segmentsForLine = (lineText: string, isFirst: boolean): ReceiptSegment[] => {
    if (!lineText) return [];
    if (isFirst && qtyText) {
      if (lineText.startsWith(qtyText)) {
        const rest = lineText.slice(qtyText.length);
        const segs: ReceiptSegment[] = [{ text: qtyText, bold: qStyle.bold, inverted: qStyle.inverted }];
        if (rest) segs.push({ text: rest, bold: nStyle.bold, inverted: nStyle.inverted });
        return segs;
      }
      if (lineText.length <= prefixLen) {
        return [{ text: lineText, bold: qStyle.bold, inverted: qStyle.inverted }];
      }
    }
    return [{ text: lineText, bold: nStyle.bold, inverted: nStyle.inverted }];
  };

  const rightSeg: ReceiptSegment | null = rightText
    ? { text: rightText, bold: pStyle.bold, inverted: pStyle.inverted }
    : null;

  if (rightSeg && wrapped[wrapped.length - 1].length + 1 + rightText.length <= cols) {
    wrapped.forEach((lineText, idx) => {
      const isLast = idx === wrapped.length - 1;
      out.push({
        kind: 'line',
        segments: segmentsForLine(lineText, idx === 0),
        right: isLast ? rightSeg : null,
        fontSize,
        centered: false,
        bold: nStyle.bold,
        inverted: false,
      });
    });
  } else {
    wrapped.forEach((lineText, idx) => {
      out.push({
        kind: 'line',
        segments: segmentsForLine(lineText, idx === 0),
        right: null,
        fontSize,
        centered: false,
        bold: nStyle.bold,
        inverted: false,
      });
    });
    if (rightSeg) {
      out.push({
        kind: 'line',
        segments: [],
        right: rightSeg,
        fontSize,
        centered: false,
        bold: pStyle.bold,
        inverted: false,
      });
    }
  }
}

export function buildReceiptLines(
  order: ReceiptOrderInput,
  mode: ReceiptVia,
  options: ReceiptRenderOptions = {},
): ReceiptRenderLine[] {
  const paperWidthMm: PaperWidthMm = options.paperWidthMm === 58 ? 58 : 80;
  const supportsInverted = options.supportsInverted !== false;
  const via: ReceiptVia = mode === 'summary' ? 'summary' : 'complete';
  const blocks = resolveViaLayout(
    via,
    options.blocks ?? options.layoutConfig?.[via],
    options.legacyVisibility,
  );

  const attrs = order.socketData?.attributes || order.attributes || {};
  const customer = unwrapAttrs(attrs.customer);
  const shop = unwrapAttrs(attrs.shop);
  const address = unwrapAttrs(attrs.address);
  const withdrawal = Boolean(attrs.withdrawal);
  const tableNumber = attrs.table_number;

  const lines: ReceiptRenderLine[] = [];

  const isMultishopOrder =
    Boolean(attrs.is_multishop) ||
    Boolean(shop.is_multishop) ||
    Number(attrs.published_shops_count ?? shop.published_shops_count ?? 0) > 1;
  const showShopName = blocks.shop_name.enabled || (via === 'summary' && isMultishopOrder);

  if (showShopName && String(shop.name ?? '').trim()) {
    emitWrapped(lines, String(shop.name), blocks.shop_name, paperWidthMm, '', supportsInverted);
  }
  if (blocks.shop_address.enabled && String(shop.address ?? '').trim()) {
    emitWrapped(lines, String(shop.address), blocks.shop_address, paperWidthMm, '', supportsInverted);
  }
  if (blocks.shop_cnpj.enabled && String(shop.document ?? '').trim()) {
    emitWrapped(lines, `CNPJ: ${shop.document}`, blocks.shop_cnpj, paperWidthMm, '', supportsInverted);
  }

  const orderNumText = order.id != null && String(order.id).trim() !== '' ? `PEDIDO #${order.id}` : '';
  const orderTypeText = tableNumber ? `MESA ${tableNumber}` : withdrawal ? 'RETIRADA' : 'DELIVERY';
  if (blocks.order_number.enabled && blocks.order_type.enabled && orderNumText && sameStyle(blocks.order_number, blocks.order_type)) {
    const combined = `${orderNumText} · ${orderTypeText}`;
    if (combined.length <= columnsFor(paperWidthMm, blocks.order_number.font_size)) {
      emitWrapped(lines, combined, blocks.order_number, paperWidthMm, '', supportsInverted);
    } else {
      emitWrapped(lines, orderNumText, blocks.order_number, paperWidthMm, '', supportsInverted);
      emitWrapped(lines, orderTypeText, blocks.order_type, paperWidthMm, '', supportsInverted);
    }
  } else {
    if (blocks.order_number.enabled && orderNumText) {
      emitWrapped(lines, orderNumText, blocks.order_number, paperWidthMm, '', supportsInverted);
    }
    if (blocks.order_type.enabled) {
      emitWrapped(lines, orderTypeText, blocks.order_type, paperWidthMm, '', supportsInverted);
    }
  }

  const scheduled = attrs.scheduled_for;
  const formattedDt = formatDateTimePtBr(scheduled || attrs.created_at);
  const dtText = scheduled && formattedDt ? `Agend. ${formattedDt}` : formattedDt;
  const custName = String(customer.name || order.customerName || attrs.customer_name || '').trim();
  const rawPhone = String(customer.cellphone || attrs.customer_phone || '').trim();
  const custPhone = rawPhone.toUpperCase() === 'N/A' ? '' : rawPhone;

  const metaEntries: Array<[string, BlockStyleConfig]> = [];
  if (blocks.datetime.enabled && dtText) metaEntries.push([dtText, blocks.datetime]);
  if (blocks.customer_name.enabled && custName) metaEntries.push([custName, blocks.customer_name]);
  if (blocks.customer_phone.enabled && custPhone) metaEntries.push([custPhone, blocks.customer_phone]);

  for (let i = 0; i < metaEntries.length; i++) {
    const [firstText, style] = metaEntries[i];
    const group = [firstText];
    while (i + 1 < metaEntries.length && sameStyle(style, metaEntries[i + 1][1])) {
      i++;
      group.push(metaEntries[i][0]);
    }
    const cols = columnsFor(paperWidthMm, style.font_size);
    const packed: string[] = [];
    let current = '';
    for (const part of group) {
      const candidate = current ? `${current} · ${part}` : part;
      if (candidate.length <= cols) {
        current = candidate;
      } else {
        if (current) packed.push(current);
        current = part;
      }
    }
    if (current) packed.push(current);
    for (const row of packed) {
      emitWrapped(lines, row, style, paperWidthMm, '', supportsInverted);
    }
  }

  if (!withdrawal && blocks.customer_address.enabled) {
    const street = String(address.address ?? '').trim();
    const number = String(address.number ?? '').trim();
    const neighborhood = String(address.neighborhood ?? '').trim();
    const complement = String(address.complement ?? '').trim();
    const reference = String(address.reference ?? '').trim();
    const streetPart = formatStreetAndNumber(street, number);
    const line1 = [streetPart, neighborhood].filter(Boolean).join(' - ');
    const line2 = [complement, reference ? `Ref.: ${reference}` : ''].filter(Boolean).join(' · ');
    if (line1) emitWrapped(lines, line1, blocks.customer_address, paperWidthMm, '', supportsInverted);
    if (line2) emitWrapped(lines, line2, blocks.customer_address, paperWidthMm, '', supportsInverted);
  }

  const deliveryPerson = String(attrs.delivery_person ?? '').trim();
  if (!withdrawal && blocks.delivery_person.enabled && deliveryPerson) {
    emitWrapped(lines, `Entregador: ${deliveryPerson}`, blocks.delivery_person, paperWidthMm, '', supportsInverted);
  }

  const items: any[] = Array.isArray(attrs.items?.data) ? attrs.items.data : Array.isArray(attrs.items) ? attrs.items : [];
  const tableSpec = itemTableSpec(blocks, paperWidthMm, items);
  if (lines.length > 0 && items.length > 0) {
    if (blocks.items_title.enabled) {
      const tStyle = withInvertedFallback(blocks.items_title, supportsInverted);
      const cols = columnsFor(paperWidthMm, tStyle.font_size);
      const label = ' ITENS ';
      const pad = Math.max(2, Math.floor((cols - label.length) / 2));
      const titleLine = `${'-'.repeat(pad)}${label}${'-'.repeat(Math.max(0, cols - pad - label.length))}`.slice(0, cols);
      lines.push({
        kind: 'line',
        segments: [{ text: titleLine, bold: tStyle.bold, inverted: tStyle.inverted }],
        right: null,
        fontSize: tStyle.font_size,
        centered: tStyle.centered,
        bold: tStyle.bold,
        inverted: tStyle.inverted,
      });
    } else {
      lines.push({
        kind: 'rule',
        text: '-'.repeat(columnsFor(paperWidthMm, 'medium')),
        segments: [],
        right: null,
        fontSize: 'medium',
        centered: false,
        bold: false,
        inverted: false,
      });
    }
  }

  if (items.length > 0 && tableSpec.useTable) {
    emitTableHeader(lines, tableSpec);
  }

  const subIndent = tableSpec.subIndent;

  for (const rawItem of items) {
    const item = unwrapAttrs(rawItem);
    const catalog = unwrapAttrs(item.catalog_item);
    const displayName = String(
      item.print_name || catalog.print_name || catalog.name || item.name || 'Item',
    ).trim();
    const itemType = String(item.item_type || 'unit');
    const isByValue = itemType === 'by_value' || itemType === 'value';
    const isWeight = itemType === 'weight_per_kg' || itemType === 'weight_per_g';
    const weightUnit: 'kg' | 'g' = itemType === 'weight_per_g' ? 'g' : 'kg';
    const qtyUnits = Math.max(1, Number(item.quantity || 1));
    const unitPrice = Number(item.price_with_discount || item.price || 0);

    let totalW: number | null = null;
    if (isWeight) {
      const useRequested = via === 'summary' && item.requested_weight != null;
      const rawW = useRequested ? item.requested_weight : item.weight;
      if (rawW != null) {
        const isTotal = Boolean(useRequested ? item.requested_weight_total : item.weight_total);
        totalW = isTotal ? Number(rawW) : Number(rawW) * qtyUnits;
      }
    }
    const unitSuffix = isWeight && totalW != null ? weightUnit : 'un';
    const shownName = blocks.item_name.enabled ? displayName : '';

    if (isByValue) {
      emitItemLine(
        lines,
        `${formatMoney(item.total_price ?? item.price ?? 0)} x`,
        shownName,
        '',
        blocks.item_quantity_unit,
        blocks.item_name,
        blocks.item_total_price,
        paperWidthMm,
        supportsInverted,
      );
    } else if (tableSpec.useTable) {
      const qtyCell = tableSpec.showQty ? `${String(qtyUnits).padStart(2, '0')}x` : '';
      const unitCell = tableSpec.showUnit && unitPrice > 0 ? `${formatMoneyPlain(unitPrice)}/${unitSuffix}` : '';
      const totalCell = tableSpec.showTotal ? formatMoneyPlain(item.total_price ?? 0) : '';
      emitTabularItem(lines, qtyCell, shownName, unitCell, totalCell, blocks, tableSpec, supportsInverted);
    } else {
      const shownQty = tableSpec.showQty ? `${String(qtyUnits).padStart(2, '0')}x` : '';
      const shownTotal = tableSpec.showTotal ? formatMoney(item.total_price ?? 0) : '';
      emitItemLine(
        lines,
        shownQty,
        shownName,
        shownTotal,
        blocks.item_quantity_unit,
        blocks.item_name,
        blocks.item_total_price,
        paperWidthMm,
        supportsInverted,
      );
    }

    if (isWeight && totalW != null && blocks.item_quantity_unit.enabled) {
      const weightStr = `${formatWeightValue(totalW, weightUnit)} ${weightUnit}`;
      let weightLine = `Peso: ${weightStr}`;
      if (qtyUnits > 1) {
        const avgW = Math.round((totalW / qtyUnits) * 1000) / 1000;
        weightLine = `Peso: ${weightStr} (Peso médio: ${formatWeightValue(avgW, weightUnit)} ${weightUnit}/un.)`;
      }
      emitWrapped(lines, weightLine, blocks.item_quantity_unit, paperWidthMm, subIndent, supportsInverted);
    }

    if (!tableSpec.useTable && blocks.item_unit_price.enabled && !isByValue && unitPrice > 0) {
      emitWrapped(lines, `(${formatMoney(unitPrice)}/${unitSuffix})`, blocks.item_unit_price, paperWidthMm, subIndent, supportsInverted);
    }

    if (blocks.item_steps.enabled) {
      for (const step of item.selected_steps || []) {
        if (step?.include_in_print === false) continue;
        const opt = String(step?.option_name ?? '').trim();
        if (!opt) continue;
        const stepName = String(step?.step_name ?? '').trim();
        const rawPl = step?.print_label != null ? String(step.print_label).trim() : '';
        const lbl = rawPl !== '' ? printLabel(rawPl, stepName) : (stepName === '0' ? null : (stepName || null));
        const text = lbl ? `${lbl}: ${opt}` : opt;
        emitWrapped(lines, text, blocks.item_steps, paperWidthMm, subIndent, supportsInverted);
      }
    }

    if (blocks.item_prepare.enabled) {
      const { prepare, observation } = prepareAndObservation(item.selected_prepare_methods, item.observation);
      if (prepare) {
        const prepLabel = printLabel(item.print_labels?.prepare, 'Preparo');
        const text = prepLabel ? `${prepLabel}: ${prepare}` : prepare;
        emitWrapped(lines, text, blocks.item_prepare, paperWidthMm, subIndent, supportsInverted);
      }
      if (observation) {
        emitWrapped(lines, `Obs. do item: ${observation}`, blocks.item_prepare, paperWidthMm, subIndent, supportsInverted);
      }
    }

    if (blocks.item_extras.enabled) {
      const allExtras = [...(item.selected_extras || []), ...(item.complements || [])];
      const formattedExtras: string[] = [];
      for (const extra of allExtras) {
        const ename = String(extra?.name ?? '').trim();
        if (!ename) continue;
        const eprice = Number(extra?.price || 0);
        if (via === 'complete' && eprice > 0) {
          formattedExtras.push(`${ename} (${formatMoney(eprice)})`);
        } else {
          formattedExtras.push(ename);
        }
      }
      if (formattedExtras.length > 0) {
        const customExtras = String(item.print_labels?.extras ?? '').trim();
        const joined = formattedExtras.join(', ');
        const text = customExtras === '0'
          ? joined
          : customExtras && !['adicionais', 'adicional'].includes(customExtras.toLowerCase())
            ? `${customExtras}: ${joined}`
            : `${formattedExtras.length === 1 ? 'Adicional' : 'Adicionais'}: ${joined}`;
        emitWrapped(lines, text, blocks.item_extras, paperWidthMm, subIndent, supportsInverted);
      }
    }
  }

  const postLines: ReceiptRenderLine[] = [];
  const { order: orderObs, delivery: deliveryObs } = orderObservations(attrs);
  if (blocks.order_observation.enabled && orderObs) {
    emitWrapped(postLines, `Obs. do pedido: ${orderObs}`, blocks.order_observation, paperWidthMm, '', supportsInverted);
  }
  if (blocks.delivery_observation.enabled && deliveryObs) {
    emitWrapped(postLines, `Obs. da entrega: ${deliveryObs}`, blocks.delivery_observation, paperWidthMm, '', supportsInverted);
  }

  if (blocks.financial_summary.enabled) {
    emitPairRight(postLines, 'Produtos:', formatMoney(attrs.total_items_price ?? 0), blocks.financial_summary, paperWidthMm, supportsInverted);
    const deliveryFee = Number(attrs.delivery_fee || 0);
    if (!withdrawal && deliveryFee > 0) {
      emitPairRight(postLines, 'Entrega:', formatMoney(deliveryFee), blocks.financial_summary, paperWidthMm, supportsInverted);
    }
    const discount = Number(attrs.discount_amount || 0);
    if (discount > 0) {
      emitPairRight(postLines, 'Desconto:', `-${formatMoney(discount)}`, blocks.financial_summary, paperWidthMm, supportsInverted);
    }
    const adjustments: Array<[unknown, string, string]> = [
      [attrs.payment_adjustment_amount, 'Desconto no pagamento:', 'Acréscimo no pagamento:'],
      [attrs.pickup_adjustment_amount, 'Desconto na retirada:', 'Acréscimo na retirada:'],
      [attrs.manual_adjustment, 'Desconto da loja:', 'Acréscimo da loja:'],
    ];
    for (const [rawAdj, negLabel, posLabel] of adjustments) {
      const val = Number(rawAdj || 0);
      if (Math.abs(val) < 1e-6) continue;
      emitPairRight(
        postLines,
        val < 0 ? negLabel : posLabel,
        `${val < 0 ? '-' : '+'}${formatMoney(Math.abs(val))}`,
        blocks.financial_summary,
        paperWidthMm,
        supportsInverted,
      );
    }
  }

  if (blocks.order_total.enabled) {
    const total = Number(attrs.total_price ?? order.amount ?? 0);
    emitPairRight(postLines, 'TOTAL:', formatMoney(total), blocks.order_total, paperWidthMm, supportsInverted);
  }

  if (blocks.payment.enabled) {
    const paymentText = formatPaymentText(attrs);
    if (paymentText) {
      emitWrapped(postLines, `Pagamento: ${paymentText}`, blocks.payment, paperWidthMm, '', supportsInverted);
    }
    const cashDue = cashDueAmount(attrs, Number(order.amount || 0));
    const changeFor = Number(attrs.change_for || attrs.cash_change_for || 0);
    if (cashDue !== null && changeFor > 0) {
      const changeBack = Math.max(0, changeFor - cashDue);
      emitWrapped(postLines, `Troco para: ${formatMoney(changeFor)}`, blocks.payment, paperWidthMm, '', supportsInverted);
      emitWrapped(postLines, `Levar de troco: ${formatMoney(changeBack)}`, blocks.payment, paperWidthMm, '', supportsInverted);
    }
  }

  if (blocks.footer.enabled) {
    emitWrapped(postLines, 'Obrigado pela preferência!', blocks.footer, paperWidthMm, '', supportsInverted);
  }

  if (postLines.length > 0) {
    if (lines.length > 0) {
      lines.push({
        kind: 'rule',
        text: '-'.repeat(columnsFor(paperWidthMm, 'medium')),
        segments: [],
        right: null,
        fontSize: 'medium',
        centered: false,
        bold: false,
        inverted: false,
      });
    }
    lines.push(...postLines);
  }

  return lines;
}

export function plainTextReceipt(
  order: ReceiptOrderInput,
  mode: ReceiptVia,
  options: ReceiptRenderOptions = {},
): string {
  const paperWidthMm: PaperWidthMm = options.paperWidthMm === 58 ? 58 : 80;
  return buildReceiptLines(order, mode, options)
    .map((entry) => {
      if (entry.kind === 'rule') return entry.text || '';
      const cols = columnsFor(paperWidthMm, entry.fontSize);
      const left = entry.segments.map((s) => s.text).join('');
      const right = entry.right?.text || '';
      if (right) {
        const gap = Math.max(1, cols - left.length - right.length);
        return `${left}${' '.repeat(gap)}${right}`;
      }
      if (entry.centered) {
        const pad = Math.max(0, Math.floor((cols - left.length) / 2));
        return `${' '.repeat(pad)}${left}`;
      }
      return left;
    })
    .join('\n');
}

function renderSegmentHtml(seg: ReceiptSegment, lineInverted: boolean): string {
  const cls = [
    seg.bold ? 'b' : '',
    seg.inverted && !lineInverted ? 'inv-inline' : '',
  ].filter(Boolean).join(' ');
  const content = escapeHtml(seg.text);
  return cls ? `<span class="${cls}">${content}</span>` : content;
}

export function renderReceiptHtml(
  order: ReceiptOrderInput,
  mode: ReceiptVia,
  options: ReceiptRenderOptions = {},
): string {
  const paperWidthMm: PaperWidthMm = options.paperWidthMm === 58 ? 58 : 80;
  const lines = buildReceiptLines(order, mode, options);
  const bodyRows = lines.map((entry) => {
    const sizeCls = entry.fontSize === 'small' ? 'sz-s' : entry.fontSize === 'large' ? (entry.kind === 'rule' ? 'sz-r' : 'sz-l') : 'sz-m';
    if (entry.kind === 'rule') {
      return `<div class="row rule ${sizeCls}">${escapeHtml(entry.text || '')}</div>`;
    }
    const rowCls = [
      'row',
      sizeCls,
      entry.centered && !entry.right ? 'ctr' : '',
      entry.inverted ? 'inv' : '',
      entry.right ? 'pair' : '',
    ].filter(Boolean).join(' ');
    const leftHtml = entry.segments.map((s) => renderSegmentHtml(s, entry.inverted)).join('');
    if (entry.right) {
      const rightHtml = renderSegmentHtml(entry.right, entry.inverted);
      return `<div class="${rowCls}"><span class="lhs">${leftHtml}</span><span class="rhs">${rightHtml}</span></div>`;
    }
    return `<div class="${rowCls}">${leftHtml}</div>`;
  }).join('');

  const pageMm = paperWidthMm;
  const medCols = columnsFor(paperWidthMm, 'medium');
  const smallEm = (RECEIPT_FONT_DOTS.small / RECEIPT_FONT_DOTS.medium).toFixed(4);
  const printFontMm = RECEIPT_FONT_DOTS.medium / 8;
  // Letra esticada e espremida de volta na largura: cresce só na altura. Não usar scaleY (cortaria na troca de página).
  const largeEm = RECEIPT_FONT_DOTS.large / RECEIPT_FONT_DOTS.medium;
  const largeCss = lines.some((l) => l.fontSize === 'large')
    ? `\n.sz-r { font-size: ${largeEm.toFixed(4)}em; }\n.sz-l { font-size: ${(largeEm * LARGE_HEIGHT).toFixed(4)}em; width: ${LARGE_HEIGHT * 100}%; transform: scaleX(${1 / LARGE_HEIGHT}); transform-origin: 0 0; }\n.sz-l.inv { width: calc(${LARGE_HEIGHT * 100}% + 0.6em); margin: 0 -${0.3 / LARGE_HEIGHT}em; }`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pedido #${escapeHtml(order.id)}</title><style>
@page { size: ${pageMm}mm auto; margin: 2mm 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { width: calc(${medCols}ch + 16px); max-width: 100%; margin: 0 auto; padding: 8px; font-family: ui-monospace, 'Cascadia Mono', Consolas, 'Liberation Mono', Menlo, monospace; font-size: min(8.7px, (100vw - 16px) / ${(medCols * 0.6).toFixed(1)}); }
.row { white-space: pre; line-height: 1.24; margin: 0; padding: 0; }
.sz-m { font-size: 1em; }
.sz-s { font-size: ${smallEm}em; }
.rule { letter-spacing: 0; overflow: hidden; }
.ctr { text-align: center; }
.b { font-weight: 700; }
.inv { background: #000; color: #fff; margin: 0 -0.3em; padding: 1px 0.3em; }
.inv-inline { background: #000; color: #fff; margin: 0 -0.1em; padding: 0 0.1em; }${largeCss}
.pair { display: flex; justify-content: space-between; gap: 1ch; }
.lhs { white-space: pre; }
.rhs { white-space: pre; flex-shrink: 0; }
@media print { body { width: calc(${medCols}ch + 2mm); padding: 2mm 1mm; font-size: ${printFontMm}mm; } }
</style></head><body>${bodyRows}</body></html>`;
}

export type PreviewScenarioKey = 'delivery' | 'pickup' | 'cash' | 'weight';

function waFormat(text: string, style: BlockStyleConfig): string {
  const clean = text.trim();
  if (!clean) return '';
  return style.bold ? `*${clean}*` : clean;
}

export function buildConfigurableWhatsAppMessage(
  order: ReceiptOrderInput,
  options: {
    layoutConfig?: Partial<PrinterLayoutConfig> | null;
    blocks?: Partial<Record<BlockKey, Partial<BlockStyleConfig>>> | null;
  } = {},
): string {
  const attrs = order.socketData?.attributes || order.attributes || order || {};
  const blocks = resolveViaLayout('whatsapp', options.blocks ?? options.layoutConfig?.whatsapp);
  const shop = unwrapAttrs(attrs.shop);
  const customer = unwrapAttrs(attrs.customer);
  const address = unwrapAttrs(attrs.address);
  const withdrawal = Boolean(attrs.withdrawal);
  const tableNumber = attrs.table_number;

  const sections: string[][] = [];
  const headerLines: string[] = [];

  if (blocks.shop_name.enabled && String(shop.name ?? '').trim()) {
    headerLines.push(`🏪 ${waFormat(String(shop.name), blocks.shop_name)}`);
  }
  if (blocks.shop_address.enabled && String(shop.address ?? '').trim()) {
    headerLines.push(`📍 ${waFormat(String(shop.address), blocks.shop_address)}`);
  }
  if (blocks.shop_cnpj.enabled && String(shop.document ?? '').trim()) {
    headerLines.push(waFormat(`CNPJ: ${shop.document}`, blocks.shop_cnpj));
  }

  const orderNumText = order.id != null && String(order.id).trim() !== '' ? `PEDIDO #${order.id}` : '';
  const orderTypeText = tableNumber ? `MESA ${tableNumber}` : withdrawal ? 'RETIRADA' : 'DELIVERY';
  if (blocks.order_number.enabled && blocks.order_type.enabled && orderNumText) {
    if (blocks.order_number.bold === blocks.order_type.bold) {
      headerLines.push(`🧾 ${waFormat(`${orderNumText} · ${orderTypeText}`, blocks.order_number)}`);
    } else {
      headerLines.push(`🧾 ${waFormat(orderNumText, blocks.order_number)} · ${waFormat(orderTypeText, blocks.order_type)}`);
    }
  } else if (blocks.order_number.enabled && orderNumText) {
    headerLines.push(`🧾 ${waFormat(orderNumText, blocks.order_number)}`);
  } else if (blocks.order_type.enabled) {
    headerLines.push(`🧾 ${waFormat(orderTypeText, blocks.order_type)}`);
  }

  const scheduled = attrs.scheduled_for;
  const formattedDt = formatDateTimePtBr(scheduled || attrs.created_at);
  const dtText = scheduled && formattedDt ? `Agend. ${formattedDt}` : formattedDt;
  if (blocks.datetime.enabled && dtText) {
    headerLines.push(`📅 ${waFormat(dtText, blocks.datetime)}`);
  }
  const custName = String(customer.name || order.customerName || attrs.customer_name || '').trim();
  if (blocks.customer_name.enabled && custName) {
    headerLines.push(`👤 ${waFormat(custName, blocks.customer_name)}`);
  }
  const rawPhone = String(customer.cellphone || customer.phone || attrs.customer_phone || '').trim();
  if (blocks.customer_phone.enabled && rawPhone && rawPhone.toUpperCase() !== 'N/A') {
    headerLines.push(`📞 ${waFormat(rawPhone, blocks.customer_phone)}`);
  }

  if (!withdrawal && blocks.customer_address.enabled) {
    const street = String(address.address ?? '').trim();
    const number = String(address.number ?? '').trim();
    const neighborhood = String(address.neighborhood ?? '').trim();
    const complement = String(address.complement ?? '').trim();
    const reference = String(address.reference ?? '').trim();
    const streetPart = formatStreetAndNumber(street, number);
    const line1 = [streetPart, neighborhood].filter(Boolean).join(' - ');
    const line2 = [complement, reference ? `Ref.: ${reference}` : ''].filter(Boolean).join(' · ');
    if (line1) headerLines.push(`📍 ${waFormat(line1, blocks.customer_address)}`);
    if (line2) headerLines.push(waFormat(line2, blocks.customer_address));
    if (address.distance_km != null && String(address.distance_km).trim() !== '') {
      headerLines.push(waFormat(`Distância: ${Number(address.distance_km).toFixed(1).replace('.', ',')} km`, blocks.customer_address));
    }
    if (address.latitude != null && address.longitude != null) {
      headerLines.push(`Localização: https://www.google.com/maps/search/?api=1&query=${address.latitude},${address.longitude}`);
    }
  }

  const deliveryPerson = String(attrs.delivery_person ?? order.deliveryPerson ?? '').trim();
  if (!withdrawal && blocks.delivery_person.enabled && deliveryPerson) {
    headerLines.push(`🛵 ${waFormat(`Entregador: ${deliveryPerson}`, blocks.delivery_person)}`);
  }

  if (headerLines.length > 0) sections.push(headerLines);

  const itemsRaw: any[] = Array.isArray(attrs.items?.data)
    ? attrs.items.data
    : Array.isArray(attrs.items)
      ? attrs.items
      : [];
  const itemSection: string[] = [];
  if (blocks.items_title.enabled && itemsRaw.length > 0) {
    itemSection.push(`🛒 ${waFormat('ITENS DO PEDIDO', blocks.items_title)}`);
  }

  for (const rawItem of itemsRaw) {
    const item = unwrapAttrs(rawItem);
    const catalog = unwrapAttrs(item.catalog_item);
    const displayName = String(item.print_name || catalog.print_name || catalog.name || item.name || 'Item').trim();
    const itemType = String(item.item_type || 'unit');
    const isByValue = itemType === 'by_value' || itemType === 'value';
    const isWeight = itemType === 'weight_per_kg' || itemType === 'weight_per_g';
    const weightUnit: 'kg' | 'g' = itemType === 'weight_per_g' ? 'g' : 'kg';
    const qtyUnits = Math.max(1, Number(item.quantity || 1));

    let qtyPrefix = '';
    let weightLineText = '';
    if (isByValue) {
      qtyPrefix = `${formatMoney(item.total_price ?? item.price ?? 0)} x`;
    } else {
      qtyPrefix = `${String(qtyUnits).padStart(2, '0')}x`;
      if (isWeight && item.weight != null) {
        const totalW = item.weight_total ? Number(item.weight) : Number(item.weight) * qtyUnits;
        const weightStr = `${formatWeightValue(totalW, weightUnit)} ${weightUnit}`;
        if (qtyUnits > 1) {
          const avgW = Math.round((totalW / qtyUnits) * 1000) / 1000;
          weightLineText = `Peso: ${weightStr} (Peso médio: ${formatWeightValue(avgW, weightUnit)} ${weightUnit}/un.)`;
        } else {
          weightLineText = `Peso: ${weightStr}`;
        }
      }
    }

    const mainParts: string[] = [];
    if (isByValue || blocks.item_quantity_unit.enabled) {
      mainParts.push(waFormat(qtyPrefix, blocks.item_quantity_unit));
    }
    if (blocks.item_name.enabled && displayName) {
      mainParts.push(waFormat(displayName, blocks.item_name));
    }
    const leftText = mainParts.join(' ');
    const totalPart = !isByValue && blocks.item_total_price.enabled
      ? waFormat(formatMoney(item.total_price ?? Number(item.price || 0) * qtyUnits), blocks.item_total_price)
      : '';
    if (leftText && totalPart) {
      itemSection.push(`▪️ ${leftText} — ${totalPart}`);
    } else if (leftText) {
      itemSection.push(`▪️ ${leftText}`);
    } else if (totalPart) {
      itemSection.push(`▪️ ${totalPart}`);
    }

    if (weightLineText && blocks.item_quantity_unit.enabled) {
      itemSection.push(`   ${waFormat(weightLineText, blocks.item_quantity_unit)}`);
    }

    const unitPrice = Number(item.price_with_discount || item.price || 0);
    if (blocks.item_unit_price.enabled && !isByValue && unitPrice > 0) {
      const unitSuffix = isWeight && item.weight != null ? weightUnit : 'un';
      itemSection.push(`   ${waFormat(`(${formatMoney(unitPrice)}/${unitSuffix})`, blocks.item_unit_price)}`);
    }

    if (blocks.item_steps.enabled) {
      for (const step of item.selected_steps || []) {
        if (step?.include_in_print === false) continue;
        const opt = String(step?.option_name ?? '').trim();
        if (!opt) continue;
        const stepName = String(step?.step_name ?? '').trim();
        const rawPl = step?.print_label != null ? String(step.print_label).trim() : '';
        const lbl = rawPl !== '' ? printLabel(rawPl, stepName) : (stepName === '0' ? null : (stepName || null));
        const text = lbl ? `${lbl}: ${opt}` : opt;
        itemSection.push(`   ${waFormat(text, blocks.item_steps)}`);
      }
    }

    if (blocks.item_prepare.enabled) {
      const { prepare, observation } = prepareAndObservation(item.selected_prepare_methods, item.observation);
      if (prepare) {
        const prepLabel = printLabel(item.print_labels?.prepare, 'Preparo');
        const text = prepLabel ? `${prepLabel}: ${prepare}` : prepare;
        itemSection.push(`   ${waFormat(text, blocks.item_prepare)}`);
      }
      if (observation) {
        itemSection.push(`   ${waFormat(`Obs. do item: ${observation}`, blocks.item_prepare)}`);
      }
    }

    if (blocks.item_extras.enabled) {
      const allExtras = [...(item.selected_extras || []), ...(item.complements || [])];
      const formattedExtras: string[] = [];
      for (const extra of allExtras) {
        const ename = String(extra?.name ?? '').trim();
        if (!ename) continue;
        const eprice = Number(extra?.price || 0);
        formattedExtras.push(eprice > 0 ? `${ename} (${formatMoney(eprice)})` : ename);
      }
      if (formattedExtras.length > 0) {
        const customExtras = String(item.print_labels?.extras ?? '').trim();
        const joined = formattedExtras.join(', ');
        const text = customExtras === '0'
          ? joined
          : customExtras && !['adicionais', 'adicional'].includes(customExtras.toLowerCase())
            ? `${customExtras}: ${joined}`
            : `${formattedExtras.length === 1 ? 'Adicional' : 'Adicionais'}: ${joined}`;
        itemSection.push(`   ${waFormat(text, blocks.item_extras)}`);
      }
    }
  }

  if (itemSection.length > 0) sections.push(itemSection);

  const postLines: string[] = [];
  const { order: orderObs, delivery: deliveryObs } = orderObservations(attrs);
  if (blocks.order_observation.enabled && orderObs) {
    postLines.push(`📝 ${waFormat(`Obs. do pedido: ${orderObs}`, blocks.order_observation)}`);
  }
  if (blocks.delivery_observation.enabled && deliveryObs) {
    postLines.push(`🛵 ${waFormat(`Obs. da entrega: ${deliveryObs}`, blocks.delivery_observation)}`);
  }

  if (blocks.financial_summary.enabled) {
    const itemsSum = attrs.total_items_price ?? itemsRaw.reduce((acc, raw) => {
      const it = unwrapAttrs(raw);
      return acc + Number(it.total_price ?? Number(it.price || 0) * Number(it.quantity || 1));
    }, 0);
    postLines.push(waFormat(`Produtos: ${formatMoney(itemsSum)}`, blocks.financial_summary));
    const deliveryFee = Number(attrs.delivery_fee || 0);
    if (!withdrawal && deliveryFee > 0) {
      postLines.push(waFormat(`Entrega: ${formatMoney(deliveryFee)}`, blocks.financial_summary));
    }
    const discount = Number(attrs.discount_amount || 0);
    if (discount > 0) {
      postLines.push(waFormat(`Desconto: -${formatMoney(discount)}`, blocks.financial_summary));
    }
    const adjustments: Array<[unknown, string, string]> = [
      [attrs.payment_adjustment_amount, 'Desconto no pagamento', 'Acréscimo no pagamento'],
      [attrs.pickup_adjustment_amount, 'Desconto na retirada', 'Acréscimo na retirada'],
      [attrs.manual_adjustment, 'Desconto da loja', 'Acréscimo da loja'],
    ];
    for (const [rawAdj, negLabel, posLabel] of adjustments) {
      const val = Number(rawAdj || 0);
      if (Math.abs(val) < 1e-6) continue;
      postLines.push(waFormat(`${val < 0 ? negLabel : posLabel}: ${val < 0 ? '-' : '+'}${formatMoney(Math.abs(val))}`, blocks.financial_summary));
    }
  }

  const total = Number(attrs.total_price ?? order.total ?? order.amount ?? 0);
  if (blocks.order_total.enabled) {
    postLines.push(`💰 ${waFormat(`TOTAL: ${formatMoney(total)}`, blocks.order_total)}`);
  }

  if (blocks.payment.enabled) {
    const paymentText = formatPaymentText(attrs);
    if (paymentText) {
      postLines.push(`💳 ${waFormat(`Pagamento: ${paymentText}`, blocks.payment)}`);
    }
    const cashDue = cashDueAmount(attrs, total);
    const changeFor = Number(attrs.change_for || attrs.cash_change_for || 0);
    if (cashDue !== null && changeFor > 0) {
      const changeBack = Math.max(0, changeFor - cashDue);
      postLines.push(waFormat(`Troco para: ${formatMoney(changeFor)}`, blocks.payment));
      postLines.push(waFormat(`Levar de troco: ${formatMoney(changeBack)}`, blocks.payment));
    }
  }

  if (blocks.footer.enabled) {
    postLines.push(`🙏 ${waFormat('Obrigado pela preferência!', blocks.footer)}`);
  }

  if (postLines.length > 0) sections.push(postLines);
  return sections.map((sec) => sec.join('\n')).join('\n\n');
}

export function buildSamplePreviewOrder(scenario: PreviewScenarioKey = 'delivery'): ReceiptOrderInput {
  if (scenario === 'weight') {
    const itemsTotal = 78.4;
    const deliveryFee = 5.0;
    const total = itemsTotal + deliveryFee;
    return {
      id: '1049',
      amount: total,
      customerName: 'Francisco Guerra',
      attributes: {
        id: 1049,
        created_at: '2026-12-09T16:00:00',
        withdrawal: false,
        delivery_person: 'Entregador 1',
        observation: '',
        total_items_price: itemsTotal,
        delivery_fee: deliveryFee,
        discount_amount: 0,
        payment_adjustment_amount: 0,
        pickup_adjustment_amount: 0,
        manual_adjustment: 0,
        total_price: total,
        payment_method: 'cash',
        change_for: 100.0,
        shop: {
          data: {
            attributes: {
              name: 'Avícola Central',
              address: 'Rua Major Barreto, 1600 - Centro',
              document: '12.345.678/0001-90',
            },
          },
        },
        customer: {
          data: {
            attributes: {
              name: 'Francisco Guerra',
              cellphone: '(85) 99170-8654',
            },
          },
        },
        address: {
          data: {
            attributes: {
              address: 'Rua Major Barreto',
              number: '1600',
              neighborhood: 'Centro',
              complement: '',
              reference: 'Ao lado da praça',
            },
          },
        },
        items: {
          data: [
            {
              attributes: {
                name: 'Galinha Matriz',
                item_type: 'weight_per_kg',
                quantity: 2,
                weight: 3.3,
                weight_total: true,
                requested_weight: 1.6,
                requested_weight_total: false,
                price: 16.0,
                total_price: 52.8,
                selected_extras: [{ name: 'Tempero da casa', price: 0 }],
                complements: [],
                selected_prepare_methods: [{ name: 'Corte padrão - Coxa cortada' }],
                observation: '',
                selected_steps: [
                  { step_name: 'Montagem', print_label: '0', include_in_print: true, option_name: 'Inteira' },
                ],
              },
            },
            {
              attributes: {
                name: 'Galo Matriz',
                item_type: 'weight_per_kg',
                quantity: 1,
                weight: 1.6,
                weight_total: false,
                requested_weight: 1.6,
                requested_weight_total: false,
                price: 16.0,
                total_price: 25.6,
                selected_extras: [{ name: 'Sal e pimenta do reino', price: 0 }],
                complements: [],
                selected_prepare_methods: [{ name: 'Corte padrão - Coxa inteira' }],
                observation: '',
                selected_steps: [
                  { step_name: 'Montagem', print_label: '0', include_in_print: true, option_name: 'Metade (banda)' },
                ],
              },
            },
          ],
        },
      },
    };
  }

  const isPickup = scenario === 'pickup';
  const isCash = scenario === 'cash';
  const deliveryFee = isPickup ? 0 : 6.0;
  const itemsTotal = 99.99;
  const discount = 5.0;
  const total = itemsTotal + deliveryFee - discount;

  return {
    id: '1048',
    amount: total,
    customerName: 'Ana Souza',
    attributes: {
      id: 1048,
      created_at: '2026-12-02T19:42:00',
      withdrawal: isPickup,
      delivery_person: isPickup ? null : 'Marcos',
      order_observation: 'ligar ao chegar',
      delivery_observation: isPickup ? null : 'entregar na portaria',
      total_items_price: itemsTotal,
      delivery_fee: deliveryFee,
      discount_amount: discount,
      payment_adjustment_amount: 0,
      pickup_adjustment_amount: 0,
      manual_adjustment: 0,
      total_price: total,
      payment_method: isCash ? 'cash' : 'manual_pix',
      change_for: isCash ? 120.0 : null,
      shop: {
        data: {
          attributes: {
            name: 'Açougue da Praça',
            address: 'Av. Central, 400 - Centro, Fortaleza/CE',
            document: '12.345.678/0001-90',
          },
        },
      },
      customer: {
        data: {
          attributes: {
            name: 'Ana Souza',
            cellphone: '(11) 99999-1234',
          },
        },
      },
      address: isPickup
        ? null
        : {
            data: {
              attributes: {
                address: 'Rua das Flores',
                number: '125',
                neighborhood: 'Jardim América',
                complement: 'ap. 34',
                reference: 'portão preto',
              },
            },
          },
      items: {
        data: [
          {
            attributes: {
              name: 'Galinha Matriz',
              item_type: 'unit',
              quantity: 2,
              price: 24.0,
              total_price: 56.0,
              selected_extras: [
                { name: 'Tempero da casa', price: 4.0 },
                { name: 'Sal e pimenta do reino', price: 0 },
              ],
              complements: [],
              selected_prepare_methods: [{ name: 'Corte padrão - Coxa cortada' }],
              observation: 'Corte padrão - Coxa cortada, sem miúdos',
              selected_steps: [
                { step_name: 'Montagem', print_label: 'Montagem', include_in_print: true, option_name: 'Inteira' },
              ],
            },
          },
          {
            attributes: {
              name: 'Galo Matriz',
              item_type: 'unit',
              quantity: 1,
              price: 0,
              total_price: 25.99,
              selected_extras: [{ name: 'Tempero da casa', price: 0 }],
              complements: [],
              selected_prepare_methods: [{ name: 'Corte padrão - Coxa inteira' }],
              observation: '',
              selected_steps: [
                { step_name: 'Montagem', print_label: 'Montagem', include_in_print: true, option_name: 'Inteira' },
              ],
            },
          },
          {
            attributes: {
              name: 'Galinha Matriz',
              item_type: 'unit',
              quantity: 1,
              price: 18.0,
              total_price: 18.0,
              selected_extras: [{ name: 'Sal e pimenta do reino', price: 0 }],
              complements: [],
              selected_prepare_methods: [{ name: 'Corte padrão - Coxa inteira' }],
              observation: '',
              selected_steps: [
                { step_name: 'Montagem', print_label: 'Montagem', include_in_print: true, option_name: 'Metade (banda)' },
              ],
            },
          },
        ],
      },
    },
  };
}
