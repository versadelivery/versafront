export type ReceiptTemplateGroup = 'before_items' | 'item_fields' | 'after_items';
export type ReceiptTemplateField =
  | 'shop_name' | 'shop_address' | 'shop_document' | 'order_number' | 'order_datetime' | 'order_type'
  | 'delivery_person' | 'customer_name' | 'customer_phone' | 'delivery_address' | 'delivery_neighborhood'
  | 'delivery_complement' | 'delivery_reference' | 'items_title' | 'item_name' | 'item_quantity'
  | 'item_unit_price' | 'item_preparation' | 'item_assembly' | 'item_additions' | 'item_observation'
  | 'item_subtotal' | 'order_observation' | 'subtotal' | 'delivery_fee' | 'discount' | 'adjustments'
  | 'total' | 'payment_method' | 'change_for' | 'footer';
export type ReceiptTemplate = Record<ReceiptTemplateGroup, ReceiptTemplateField[]>;

export const RECEIPT_TEMPLATE_FIELDS: Record<ReceiptTemplateGroup, { key: ReceiptTemplateField; label: string }[]> = {
  before_items: [
    { key: 'shop_name', label: 'Nome da loja' }, { key: 'shop_address', label: 'Endereço da loja' },
    { key: 'shop_document', label: 'CNPJ da loja' }, { key: 'order_number', label: 'Número do pedido' },
    { key: 'order_datetime', label: 'Data e hora' }, { key: 'order_type', label: 'Tipo: delivery ou retirada' },
    { key: 'delivery_person', label: 'Entregador' }, { key: 'customer_name', label: 'Nome do cliente' },
    { key: 'customer_phone', label: 'Telefone do cliente' }, { key: 'delivery_address', label: 'Endereço de entrega' },
    { key: 'delivery_neighborhood', label: 'Bairro' }, { key: 'delivery_complement', label: 'Complemento' },
    { key: 'delivery_reference', label: 'Referência' }, { key: 'items_title', label: 'Título dos itens' },
  ],
  item_fields: [
    { key: 'item_name', label: 'Nome do item' }, { key: 'item_quantity', label: 'Quantidade ou peso' },
    { key: 'item_unit_price', label: 'Preço unitário' }, { key: 'item_preparation', label: 'Preparo' },
    { key: 'item_assembly', label: 'Montagem' }, { key: 'item_additions', label: 'Adicionais e complementos' },
    { key: 'item_observation', label: 'Observação do item' }, { key: 'item_subtotal', label: 'Valor do item' },
  ],
  after_items: [
    { key: 'order_observation', label: 'Observação do pedido' }, { key: 'subtotal', label: 'Subtotal dos produtos' },
    { key: 'delivery_fee', label: 'Taxa de entrega' }, { key: 'discount', label: 'Desconto' },
    { key: 'adjustments', label: 'Acréscimos e descontos' }, { key: 'total', label: 'Total a pagar' },
    { key: 'payment_method', label: 'Forma de pagamento' }, { key: 'change_for', label: 'Troco' },
    { key: 'footer', label: 'Rodapé' },
  ],
};

export function normalizeReceiptTemplate(value?: Partial<ReceiptTemplate> | null, defaults?: ReceiptTemplate): ReceiptTemplate {
  const fallback = defaults || { before_items: [], item_fields: [], after_items: [] };
  const result = {} as ReceiptTemplate;
  (Object.keys(RECEIPT_TEMPLATE_FIELDS) as ReceiptTemplateGroup[]).forEach(group => {
    const allowed = new Set(RECEIPT_TEMPLATE_FIELDS[group].map(field => field.key));
    const submitted = value?.[group];
    result[group] = Array.isArray(submitted)
      ? [...new Set(submitted.filter((field): field is ReceiptTemplateField => allowed.has(field)))]
      : fallback[group];
  });
  return result;
}
