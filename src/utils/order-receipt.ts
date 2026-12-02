/* eslint-disable @typescript-eslint/no-explicit-any */
import { formatPayments } from '@/lib/split-payment';
import { DEFAULT_PRINTER_CONFIG, PrinterConfig, PrintFontSize } from '@/services/printer-config';
import { ReceiptTemplate } from '@/utils/receipt-template';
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

type ReceiptVisibility = Pick<PrinterConfig, 'complete_show_cnpj' | 'complete_show_address' | 'complete_show_phone' | 'summary_template' | 'complete_template'>;
const DEFAULT_VISIBILITY: ReceiptVisibility = { ...DEFAULT_PRINTER_CONFIG };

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
  const total = Number(attrs.total_price || order.amount || 0);
  const payment = formatPayments(attrs.payments) || paymentLabels[attrs.payment_method] || String(attrs.payment_method || 'NÃO INFORMADO').toUpperCase();
  const changeFor = Number(attrs.change_for || attrs.cash_change_for || 0);
  const change = changeFor > 0 ? Math.max(0, changeFor - total) : 0;
  const template: ReceiptTemplate = mode === 'summary' ? visibility.summary_template : visibility.complete_template;
  const textValue = (value: unknown) => {
    const result = String(value ?? '').trim();
    return /^(null|undefined)$/i.test(result) ? '' : result;
  };
  const addressLine = [address.address, address.number].map(textValue).filter(Boolean).join(', ');
  const beforeFields: Record<string, string> = {
    shop_name: `<section><strong>${escapeHtml(textValue(shop.name || 'VersaDelivery'))}</strong></section>`,
    shop_address: textValue(shop.address) ? `<section>${escapeHtml(textValue(shop.address))}</section>` : '',
    shop_document: textValue(shop.document) ? `<section>CNPJ: ${escapeHtml(textValue(shop.document))}</section>` : '',
    order_number: `<section><strong>PEDIDO #${escapeHtml(order.id)}</strong></section>`,
    order_datetime: `<section>Data/Hora: ${date} - ${time}</section>`,
    order_type: `<section>[ ${type} ]</section>`,
    delivery_person: textValue(attrs.delivery_person) ? `<section>Entregador: ${escapeHtml(textValue(attrs.delivery_person))}</section>` : '',
    customer_name: `<section>Cliente: ${escapeHtml(textValue(customer.name || order.customerName || 'Cliente'))}</section>`,
    customer_phone: textValue(customer.cellphone) ? `<section>Fone: ${escapeHtml(textValue(customer.cellphone))}</section>` : '',
    delivery_address: attrs.withdrawal ? '<section>Retirada na loja</section>' : addressLine ? `<section>${escapeHtml(addressLine)}</section>` : '',
    delivery_neighborhood: textValue(address.neighborhood) ? `<section>Bairro: ${escapeHtml(textValue(address.neighborhood))}</section>` : '',
    delivery_complement: textValue(address.complement) ? `<section>Complemento: ${escapeHtml(textValue(address.complement))}</section>` : '',
    delivery_reference: textValue(address.reference) ? `<section>Referência: ${escapeHtml(textValue(address.reference))}</section>` : '',
    items_title: `<h2>${mode === 'summary' ? 'ITENS PARA SEPARAÇÃO' : 'DETALHAMENTO DO PEDIDO'}</h2>`,
  };
  const renderItem = (item: any) => {
    const itemAttrs = item.attributes || {};
    const catalog = itemAttrs.catalog_item?.data?.attributes || {};
    const itemName = textValue(catalog.name || itemAttrs.name || 'Item removido');
    const quantityFormat = mode === 'complete' ? number : (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
    const quantity = itemAttrs.weight && isWeightItem(itemAttrs) ? orderItemPrintLabel(itemAttrs, quantityFormat) : orderItemQuantityLabel(itemAttrs);
    const splitWeightQuantity = mode === 'summary' && itemAttrs.weight && isWeightItem(itemAttrs) && Number(itemAttrs.quantity) > 1;
    const quantityText = splitWeightQuantity
      ? `Quantidade: ${escapeHtml(itemAttrs.quantity)} un.<br>Peso total: ${escapeHtml(orderItemTotalWeightLabel(itemAttrs, quantityFormat))}`
      : `Quantidade/Peso: ${escapeHtml(quantity)}`;
    const preparation = (itemAttrs.selected_prepare_methods || []).map((entry: any) => textValue(entry.name)).filter(Boolean).join(', ');
    const assembly = (itemAttrs.selected_steps || []).map((entry: any) => [textValue(entry.step_name), textValue(entry.option_name)].filter(Boolean).join(': ')).filter(Boolean).join('<br>');
    const additions = [...(itemAttrs.selected_extras || []), ...(itemAttrs.complements || [])].map((entry: any) => textValue(entry.name)).filter(Boolean).join(', ');
    const observation = textValue(itemAttrs.observation);
    const fields: Record<string, string> = {
      item_name: `<strong>${escapeHtml(itemName)}</strong>`,
      item_quantity: quantityText,
      item_unit_price: `Preço unitário: ${money(itemAttrs.price_with_discount || itemAttrs.price)}`,
      item_preparation: preparation ? `Preparo: ${escapeHtml(preparation)}` : '',
      item_assembly: assembly ? `Montagem:<br>${assembly}` : '',
      item_additions: additions ? `Adicionais: ${escapeHtml(additions)}` : '',
      item_observation: observation ? `Obs: ${escapeHtml(observation)}` : '',
      item_subtotal: `${mode === 'summary' ? 'Valor' : 'Subtotal'}: ${money(itemAttrs.total_price)}`,
    };
    const content = template.item_fields.map(field => fields[field] || '').filter(Boolean).map(field => `<div>${field}</div>`).join('');
    return content ? `<div class="item emphasis">${content}</div>` : '';
  };
  const adjustments = adjustmentLines(attrs, money).map(line => `<div>${escapeHtml(line)}</div>`).join('');
  const afterFields: Record<string, string> = {
    order_observation: textValue(attrs.observation) ? `<section><strong>OBSERVAÇÃO:</strong><br>${escapeHtml(textValue(attrs.observation))}</section>` : '',
    subtotal: `<section>Subtotal dos produtos: ${money(attrs.total_items_price)}</section>`,
    delivery_fee: `<section>Taxa de entrega: ${money(attrs.delivery_fee)}</section>`,
    discount: Number(attrs.discount_amount || 0) ? `<section>Desconto: -${money(attrs.discount_amount)}</section>` : '',
    adjustments: adjustments ? `<section>${adjustments}</section>` : '',
    total: `<section><strong>TOTAL A PAGAR: ${money(total)}</strong></section>`,
    payment_method: `<section><strong>FORMA DE PAGAMENTO:</strong><br>${escapeHtml(payment)}</section>`,
    change_for: changeFor ? `<section>Troco para: ${money(changeFor)}<br>Levar de troco: ${money(change)}</section>` : '',
    footer: `<footer>--- VIA ${mode === 'summary' ? 'RESUMIDA' : 'DO CLIENTE'} ---${mode === 'complete' ? '<br>Obrigado pela preferência!<br>www.versadelivery.com.br' : ''}</footer>`,
  };
  const before = template.before_items.map(field => beforeFields[field] || '').join('');
  const details = items.map(renderItem).join('');
  const after = template.after_items.map(field => afterFields[field] || '').join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Pedido #${escapeHtml(order.id)}</title><style>
    @page { size: 80mm auto; margin: 4mm; } * { box-sizing: border-box; }
    body { width: 72mm; margin: 0 auto; color: #000; font: 14px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    header, section { border-bottom: 1px dashed #000; padding: 8px 0; } header { text-align: center; }
    h2 { font-size: 15px; margin: 10px 0; } .item { padding: ${mode === 'summary' ? '16px 0' : '7px 0'}; border-bottom: 1px dashed #777; }
    .item > div { margin-top: ${mode === 'summary' ? '12px' : '2px'}; } .emphasis { font-size: ${large ? '19px' : '15px'}; font-weight: ${large ? '700' : '400'}; }
    footer { text-align: center; padding-top: 10px; } @media print { body { width: auto; } }
  </style></head><body>${before}${details}${after}</body></html>`;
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
    const steps = (itemAttrs.selected_steps || []).map((entry: any) => `${entry.step_name}: ${entry.option_name}`).filter(Boolean).join(' · ');
    const extras = [...(itemAttrs.selected_extras || []), ...(itemAttrs.complements || [])].map((entry: any) => entry.name).filter(Boolean).join(', ');
    lines.push('', `▪️ *${name}*`, `${quantity} × ${whatsappMoney(unitPrice)}${itemAttrs.weight ? '/kg' : ''}`);
    if (methods) lines.push(`🍳 Preparo: ${methods}`);
    if (steps) lines.push(`🧩 Montagem: ${steps}`);
    if (extras) lines.push(`➕ Adicionais: ${extras}`);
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
