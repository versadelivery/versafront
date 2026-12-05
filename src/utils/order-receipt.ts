/* eslint-disable @typescript-eslint/no-explicit-any */
import { formatPayments, paymentsOf } from '@/lib/split-payment'
import { PrinterConfig, PrintFontSize } from '@/services/printer-config';
import { assemblyLines, printLabel, withLabel } from '@/lib/print-labels';
import { isWeightItem, orderItemPrintLabel, orderItemQuantityLabel, orderItemTotalWeightLabel } from '@/utils/order-item-quantity';

export type ReceiptMode = 'summary' | 'complete';
export interface ReceiptOrder { id: string; amount?: number; customerName?: string; socketData?: any; attributes?: any }

const escapeHtml = (value: unknown) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

const money = (value: unknown) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const number = (value: unknown) => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const whatsappMoney = (value: unknown) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Descontos e acréscimos do pedido além do cupom, já com o sinal ("-R$ 2,62" / "+R$ 3,00"), para o total fechar na leitura.
function adjustmentLines(attrs: any, format: (value: unknown) => string): string[] {
  const entries: Array<[unknown, string, string]> = [
    [attrs.payment_adjustment_amount, 'Desconto no pagamento', 'Acréscimo no pagamento'],
    [attrs.pickup_adjustment_amount, 'Desconto na retirada', 'Acréscimo na retirada'],
    [attrs.manual_adjustment, 'Desconto da loja', 'Acréscimo da loja'],
  ];
  return entries
    .map(([raw, discountLabel, surchargeLabel]) => ({ value: Number(raw || 0), discountLabel, surchargeLabel }))
    .filter(({ value }) => value !== 0)
    .map(({ value, discountLabel, surchargeLabel }) => `${value < 0 ? discountLabel : surchargeLabel}: ${value < 0 ? '-' : '+'}${format(Math.abs(value))}`);
}

const paymentLabels: Record<string, string> = {
  cash: 'DINHEIRO', credit: 'CARTÃO DE CRÉDITO', debit: 'CARTÃO DE DÉBITO',
  manual_pix: 'PIX DIRETO', asaas_pix: 'PIX AUTOMÁTICO',
  food_voucher: 'VALE ALIMENTAÇÃO / REFEIÇÃO', store_credit: 'FIADO (A RECEBER)',
};

function itemDetails(item: any, detailed: boolean) {
  const attrs = item.attributes || {};
  const catalog = attrs.catalog_item?.data?.attributes || {};
  const name = escapeHtml(catalog.name || attrs.name || 'Item removido');
  // Via resumida e completa mostram a quantidade e o peso total (etiqueta): "2 un. · 2,406 kg"
  const weight = attrs.weight && isWeightItem(attrs) ? orderItemPrintLabel(attrs, detailed ? number : (value) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })) : orderItemQuantityLabel(attrs);
  // Via resumida com várias unidades por peso: quantidade e peso total em linhas separadas (cabem melhor no papel)
  const splitLines = !!attrs.weight && isWeightItem(attrs) && Number(attrs.quantity) > 1;
  const methods = (attrs.selected_prepare_methods || []).map((entry: any) => entry.name).filter(Boolean).join(', ');
  const steps = assemblyLines(attrs.selected_steps).map(escapeHtml).join('<br>');
  const labels = attrs.print_labels || {};
  const prepareLabel = printLabel(labels.prepare, 'Preparo');
  const assemblyLabel = printLabel(labels.assembly, 'Montagem');
  const extrasLabel = printLabel(labels.extras, 'Adicionais');
  const extras = [...(attrs.selected_extras || []), ...(attrs.complements || [])].map((entry: any) => entry.name).filter(Boolean).join(', ');
  const price = Number(attrs.price_with_discount || attrs.price || 0);
  return `<div class="item emphasis">
    <strong>${name}</strong>
    ${detailed || !splitLines ? `<div>${detailed ? `${weight} x ${money(price)}${attrs.weight ? '/kg' : ''}` : `Quantidade/Peso: ${escapeHtml(weight)}`}</div>`
      : `<div>Quantidade: ${escapeHtml(attrs.quantity)} un.</div><div>Peso total: ${escapeHtml(orderItemTotalWeightLabel(attrs, (value) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })))}</div>`}
    ${detailed ? '' : `<div>Valor: ${money(attrs.total_price)}</div>`}
    ${methods ? `<div>${escapeHtml(withLabel(prepareLabel, methods))}</div>` : ''}
    ${steps ? `<div>${assemblyLabel ? `${escapeHtml(assemblyLabel)}:<br>` : ''}${steps}</div>` : ''}
    ${extras ? `<div>${escapeHtml(withLabel(extrasLabel, extras))}</div>` : ''}
    ${attrs.observation ? `<div>Obs: ${escapeHtml(attrs.observation)}</div>` : ''}
    ${detailed ? `<div>Subtotal: ${money(attrs.total_price)}</div>` : ''}
  </div>`;
}

type ReceiptVisibility = Pick<PrinterConfig, 'complete_show_cnpj' | 'complete_show_address' | 'complete_show_phone'>;
const DEFAULT_VISIBILITY: ReceiptVisibility = { complete_show_cnpj: true, complete_show_address: true, complete_show_phone: true };

export function buildOrderReceipt(order: ReceiptOrder, mode: ReceiptMode, fontSize: PrintFontSize, visibility: ReceiptVisibility = DEFAULT_VISIBILITY) {
  const attrs = order.socketData?.attributes || order.attributes || {};
  const items = attrs.items?.data || [];
  const customer = attrs.customer?.data?.attributes || {};
  const shop = attrs.shop?.data?.attributes || {};
  const address = attrs.address?.data?.attributes || {};
  const createdAt = new Date(attrs.created_at || Date.now());
  const date = createdAt.toLocaleDateString('pt-BR');
  const time = createdAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const type = attrs.withdrawal ? 'RETIRADA' : 'DELIVERY';
  const large = fontSize === 'large';
  const details = items.map((item: any) => itemDetails(item, mode === 'complete')).join('');
  const subtotal = Number(attrs.total_items_price || 0);
  const total = Number(attrs.total_price || order.amount || 0);
  const deliveryFee = Number(attrs.delivery_fee || 0);
  const payment = formatPayments(attrs.payments) || paymentLabels[attrs.payment_method] || String(attrs.payment_method || 'NÃO INFORMADO').toUpperCase();
  const changeFor = Number(attrs.change_for || attrs.cash_change_for || 0);
  const change = changeFor > 0 ? Math.max(0, changeFor - total) : 0;

  const completeHeader = mode === 'complete' ? `
    <section><strong>${escapeHtml(shop.name || 'VersaDelivery')}</strong><br>
    ${visibility.complete_show_address && shop.address ? `${escapeHtml(shop.address)}<br>` : ''}${visibility.complete_show_cnpj && shop.document ? `CNPJ: ${escapeHtml(shop.document)}` : ''}</section>
    <section><strong>PEDIDO #${escapeHtml(order.id)}</strong><br>Data/Hora: ${date} - ${time}<br>
    ${attrs.delivery_person ? `Entregador: ${escapeHtml(attrs.delivery_person)}` : ''}</section>
    <section><strong>CLIENTE:</strong><br>${escapeHtml(customer.name || order.customerName || 'Cliente')}<br>
    ${visibility.complete_show_address && !attrs.withdrawal && address.address ? `${escapeHtml(address.address)}${address.number ? `, ${escapeHtml(address.number)}` : ''}<br>` : attrs.withdrawal ? 'Retirada na loja<br>' : ''}
    ${visibility.complete_show_address && address.neighborhood ? `Bairro: ${escapeHtml(address.neighborhood)}<br>` : ''}${visibility.complete_show_phone && customer.cellphone ? `Fone: ${escapeHtml(customer.cellphone)}` : ''}</section>
    <h2>DETALHAMENTO DO PEDIDO:</h2>` : `
    <header><strong>PEDIDO #${escapeHtml(order.id)}</strong><br>[ ${type} ] &nbsp; ${date.slice(0, 5)} - ${time}<br>Cliente: ${escapeHtml(customer.name || order.customerName || 'Cliente')}</header>
    <h2>ITENS PARA SEPARAÇÃO:</h2>`;

  const orderNote = attrs.observation ? `<section><strong>OBSERVAÇÕES:</strong><br>${escapeHtml(attrs.observation)}</section>` : '';

  const financial = mode === 'complete' ? `
    <section><strong>RESUMO FINANCEIRO:</strong><br><br>
    Subtotal dos produtos: ${money(subtotal)}<br>Taxa de Entrega: ${money(deliveryFee)}<br>
    ${Number(attrs.discount_amount || 0) ? `Desconto: -${money(attrs.discount_amount)}<br>` : ''}
    ${adjustmentLines(attrs, money).map((line) => `${line}<br>`).join('')}
    <strong>TOTAL A PAGAR: ${money(total)}</strong></section>
    <section><strong>FORMA DE PAGAMENTO:</strong><br><br>Pagamento: ${escapeHtml(payment)}<br>
    ${changeFor ? `Troco para: ${money(changeFor)}<br>Levar de troco: ${money(change)}` : ''}</section>` : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Pedido #${escapeHtml(order.id)}</title><style>
    @page { size: 80mm auto; margin: 4mm; } * { box-sizing: border-box; }
    body { width: 72mm; margin: 0 auto; color: #000; font: 14px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    header, section { border-bottom: 1px dashed #000; padding: 8px 0; } header { text-align: center; }
    h2 { font-size: 15px; margin: 10px 0; } .item { padding: ${mode === 'summary' ? '16px 0' : '7px 0'}; border-bottom: 1px dashed #777; }
    .item > div { margin-top: ${mode === 'summary' ? '12px' : '2px'}; } .emphasis { font-size: ${large ? '19px' : '15px'}; font-weight: ${large ? '700' : '400'}; }
    footer { text-align: center; padding-top: 10px; } @media print { body { width: auto; } }
  </style></head><body>${completeHeader}${details}${orderNote}${financial}<footer>--- VIA ${mode === 'summary' ? 'RESUMIDA' : 'DO CLIENTE'} ---${mode === 'complete' ? '<br>Obrigado pela preferência!<br>www.versadelivery.com.br' : ''}</footer></body></html>`;
}

export function buildWhatsAppReceiptMessage(order: ReceiptOrder) {
  const attrs = order.socketData?.attributes || order.attributes || {};
  const shop = attrs.shop?.data?.attributes || {};
  const customer = attrs.customer?.data?.attributes || {};
  const address = attrs.address?.data?.attributes || {};
  const items = attrs.items?.data || [];
  const createdAt = new Date(attrs.created_at || Date.now());
  const date = createdAt.toLocaleDateString('pt-BR');
  const time = createdAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const total = Number(attrs.total_price || order.amount || 0);
  const deliveryFee = Number(attrs.delivery_fee || 0);
  const discount = Number(attrs.discount_amount || 0);
  const changeFor = Number(attrs.change_for || attrs.cash_change_for || 0);
  const paymentLabels: Record<string, string> = {
    cash: 'Dinheiro', credit: 'Cartão de crédito', debit: 'Cartão de débito',
    manual_pix: attrs.manual_pix_payment_moment === 'on_order' ? 'PIX Direto (no pedido)' : 'PIX Direto (na entrega)',
    asaas_pix: 'PIX Automático', food_voucher: 'Vale alimentação / refeição', store_credit: 'Fiado (a receber)',
  };
  const lines = [
    `🏪 *${shop.name || 'Loja'}*`,
    shop.address ? `📍 ${shop.address}` : '',
    shop.document ? `CNPJ: ${shop.document}` : '',
    '',
    `🧾 *PEDIDO #${order.id}*`,
    `📅 ${date} às ${time} · ${attrs.withdrawal ? 'Retirada' : 'Delivery'}`,
    attrs.delivery_person ? `🛵 Entregador: ${attrs.delivery_person}` : '',
    '',
    '👤 *CLIENTE*',
    customer.name || order.customerName || 'Cliente',
    !attrs.withdrawal && address.address
      ? `📍 ${address.address}${address.number ? `, ${address.number}` : ''}`
      : 'Retirada na loja',
    !attrs.withdrawal && address.neighborhood ? `Bairro: ${address.neighborhood}` : '',
    customer.cellphone ? `📞 ${customer.cellphone}` : '',
    '',
    '🛒 *ITENS DO PEDIDO*',
  ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''));

  items.forEach((item: any) => {
    const itemAttrs = item.attributes || {};
    const catalog = itemAttrs.catalog_item?.data?.attributes || {};
    const name = catalog.name || itemAttrs.name || 'Item removido';
    const quantity = itemAttrs.weight && isWeightItem(itemAttrs) ? orderItemPrintLabel(itemAttrs, number) : orderItemQuantityLabel(itemAttrs);
    const unitPrice = Number(itemAttrs.price_with_discount || itemAttrs.price || 0);
    const methods = (itemAttrs.selected_prepare_methods || []).map((entry: any) => entry.name).filter(Boolean).join(', ');
    const steps = assemblyLines(itemAttrs.selected_steps).join(' · ');
    const itemLabels = itemAttrs.print_labels || {};
    const extras = [...(itemAttrs.selected_extras || []), ...(itemAttrs.complements || [])].map((entry: any) => entry.name).filter(Boolean).join(', ');
    lines.push('', `▪️ *${name}*`, `${quantity} × ${whatsappMoney(unitPrice)}${itemAttrs.weight ? '/kg' : ''}`);
    if (methods) lines.push(`🍳 ${withLabel(printLabel(itemLabels.prepare, 'Preparo'), methods)}`);
    if (steps) lines.push(`🧩 ${withLabel(printLabel(itemLabels.assembly, 'Montagem'), steps)}`);
    if (extras) lines.push(`➕ ${withLabel(printLabel(itemLabels.extras, 'Adicionais'), extras)}`);
    if (itemAttrs.observation) lines.push(`📝 Observação: ${itemAttrs.observation}`);
    lines.push(`Subtotal: *${whatsappMoney(itemAttrs.total_price)}*`);
  });

  if (attrs.observation) lines.push('', '📝 *OBSERVAÇÕES*', attrs.observation);
  lines.push(
    '', '💰 *RESUMO FINANCEIRO*',
    `Produtos: ${whatsappMoney(attrs.total_items_price)}`,
    `Taxa de entrega: ${whatsappMoney(deliveryFee)}`,
  );
  if (discount) lines.push(`Desconto: −${whatsappMoney(discount)}`);
  lines.push(...adjustmentLines(attrs, whatsappMoney));
  lines.push(`*TOTAL A PAGAR: ${whatsappMoney(total)}*`, '', '💳 *FORMA DE PAGAMENTO*');
  lines.push(formatPayments(attrs.payments) || paymentLabels[attrs.payment_method] || attrs.payment_method || 'Não informado');
  if (changeFor) lines.push(`Troco para: ${whatsappMoney(changeFor)}`, `Levar de troco: ${whatsappMoney(Math.max(0, changeFor - total))}`);
  lines.push('', '━━━━━━━━━━━━━━━━━━', '🙏 Obrigado pela preferência!', 'www.versadelivery.com.br');
  return lines.filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== '')).join('\n');
}

export function printOrderReceipt(order: ReceiptOrder, mode: ReceiptMode, fontSize: PrintFontSize, visibility?: ReceiptVisibility) {
  const printWindow = window.open('', '_blank', 'width=420,height=720');
  if (!printWindow) return false;
  printWindow.document.write(buildOrderReceipt(order, mode, fontSize, visibility));
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  return true;
}

export async function downloadOrderReceipt(order: ReceiptOrder, mode: ReceiptMode, fontSize: PrintFontSize, visibility?: ReceiptVisibility) {
  const { jsPDF } = await import('jspdf');
  const html = buildOrderReceipt(order, mode, fontSize, visibility);
  const parsed = new DOMParser().parseFromString(
    html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|section|header|h2|footer)>/gi, '\n'),
    'text/html',
  );
  const rawLines = (parsed.body.textContent || '').split('\n').map(line => line.trim()).filter(Boolean);
  const fontSizePt = fontSize === 'large' ? 14 : 11;
  const wrapped = rawLines.flatMap(line => {
    const max = fontSize === 'large' ? 28 : 38;
    const words = line.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    words.forEach(word => {
      if (`${current} ${word}`.trim().length > max && current) { lines.push(current); current = word; }
      else current = `${current} ${word}`.trim();
    });
    if (current) lines.push(current);
    return lines;
  });
  const lineHeight = fontSize === 'large' ? 6.2 : 4.8;
  const height = Math.max(120, wrapped.length * lineHeight + 16);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, height] });
  pdf.setFont('courier', fontSize === 'large' ? 'bold' : 'normal');
  pdf.setFontSize(fontSizePt);
  wrapped.forEach((line, index) => pdf.text(line, 4, 8 + index * lineHeight));
  pdf.save(`pedido-${order.id}-${mode === 'summary' ? 'resumido' : 'completo'}.pdf`);
}
