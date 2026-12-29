export type BlockFontSize = 'small' | 'medium' | 'large';
export type ReceiptVia = 'complete' | 'summary';
export type LayoutTab = 'complete' | 'summary' | 'whatsapp';
export type PaperWidthMm = 58 | 80;

export type BlockKey =
  | 'shop_name'
  | 'shop_address'
  | 'shop_cnpj'
  | 'order_number'
  | 'order_type'
  | 'datetime'
  | 'customer_name'
  | 'customer_phone'
  | 'customer_address'
  | 'delivery_person'
  | 'items_title'
  | 'item_quantity_unit'
  | 'item_name'
  | 'item_unit_price'
  | 'item_total_price'
  | 'item_steps'
  | 'item_prepare'
  | 'item_extras'
  | 'order_observation'
  | 'delivery_observation'
  | 'financial_summary'
  | 'order_total'
  | 'payment'
  | 'footer';

export interface BlockStyleConfig {
  enabled: boolean;
  bold: boolean;
  inverted: boolean;
  centered: boolean;
  font_size: BlockFontSize;
}

export type ViaLayoutConfig = Record<BlockKey, BlockStyleConfig>;

export interface PrinterLayoutConfig {
  complete: ViaLayoutConfig;
  summary: ViaLayoutConfig;
  whatsapp: ViaLayoutConfig;
}

export interface BlockDefinition {
  key: BlockKey;
  label: string;
  description: string;
  group: 'header' | 'items' | 'footer';
  allowCenter: boolean;
}

export const NO_CENTER_BLOCKS: readonly BlockKey[] = [
  'item_quantity_unit',
  'item_name',
  'item_unit_price',
  'item_total_price',
];

export const BLOCK_DEFINITIONS: readonly BlockDefinition[] = [
  { key: 'shop_name', label: 'Nome da loja', description: 'Nome fantasia no topo da comanda.', group: 'header', allowCenter: true },
  { key: 'shop_address', label: 'Endereço da loja', description: 'Endereço do estabelecimento (compactado em até 2 linhas).', group: 'header', allowCenter: true },
  { key: 'shop_cnpj', label: 'CNPJ da loja', description: 'Documento fiscal da loja.', group: 'header', allowCenter: true },
  { key: 'order_number', label: 'Número do pedido', description: 'Identificador do pedido (ex.: PEDIDO #1048).', group: 'header', allowCenter: true },
  { key: 'order_type', label: 'Tipo (delivery ou retirada)', description: 'Divide a linha com o número do pedido quando tiverem o mesmo estilo.', group: 'header', allowCenter: true },
  { key: 'datetime', label: 'Data e hora', description: 'Usa a data/hora do agendamento quando o pedido for agendado.', group: 'header', allowCenter: true },
  { key: 'customer_name', label: 'Nome do cliente', description: 'Nome do cliente no cabeçalho compacto.', group: 'header', allowCenter: true },
  { key: 'customer_phone', label: 'Telefone', description: 'Telefone de contato do cliente.', group: 'header', allowCenter: true },
  { key: 'customer_address', label: 'Endereço de entrega', description: 'Rua, número, bairro, complemento e referência (somente delivery).', group: 'header', allowCenter: true },
  { key: 'delivery_person', label: 'Entregador', description: 'Aparece somente no delivery quando o entregador já estiver definido.', group: 'header', allowCenter: true },
  { key: 'items_title', label: 'Título dos itens', description: 'Substitui a linha tracejada antes dos itens por ---- ITENS ----.', group: 'items', allowCenter: true },
  { key: 'item_quantity_unit', label: 'Quantidade e unidade / peso', description: 'Coluna UNID. (01x, 02x) e peso total/médio para itens por peso.', group: 'items', allowCenter: false },
  { key: 'item_name', label: 'Nome do item', description: 'Usa o nome para impressão do produto, ou o nome do catálogo se vazio.', group: 'items', allowCenter: false },
  { key: 'item_unit_price', label: 'Preço do item', description: 'Coluna $ / un com preço unitário (/un, /kg ou /g) quando preço > 0.', group: 'items', allowCenter: false },
  { key: 'item_total_price', label: 'Valor do item', description: 'Subtotal da linha alinhado à direita.', group: 'items', allowCenter: false },
  { key: 'item_steps', label: 'Etapas de montagem', description: 'Escolhas do cliente nas etapas de montagem, uma por linha.', group: 'items', allowCenter: true },
  { key: 'item_prepare', label: 'Preparo e obs. do item', description: 'Modos de preparo e, na linha de baixo, a observação do item, sem repetir texto igual.', group: 'items', allowCenter: true },
  { key: 'item_extras', label: 'Adicionais', description: 'Adicionais e complementos (com preço na via do cliente quando > 0).', group: 'items', allowCenter: true },
  { key: 'order_observation', label: 'Observação do pedido', description: 'Observação geral informada pelo cliente ou atendente.', group: 'footer', allowCenter: true },
  { key: 'delivery_observation', label: 'Observação da entrega', description: 'Orientação para o entregador (somente delivery).', group: 'footer', allowCenter: true },
  { key: 'financial_summary', label: 'Produtos, entrega, desconto e ajuste', description: 'Resumo financeiro (valores zerados são ocultados automaticamente).', group: 'footer', allowCenter: true },
  { key: 'order_total', label: 'Total', description: 'Valor total final do pedido.', group: 'footer', allowCenter: true },
  { key: 'payment', label: 'Pagamento e troco', description: 'Forma(s) de pagamento e troco (somente quando o pagamento inclui dinheiro).', group: 'footer', allowCenter: true },
  { key: 'footer', label: 'Mensagem final', description: 'Mensagem de agradecimento no rodapé da comanda.', group: 'footer', allowCenter: true },
];

export const BLOCK_ORDER: readonly BlockKey[] = BLOCK_DEFINITIONS.map((b) => b.key);

// Só os blocos de item aceitam Grande, e só no papel.
export const LARGE_FONT_BLOCKS: readonly BlockKey[] = BLOCK_DEFINITIONS.filter((b) => b.group === 'items').map((b) => b.key);

const block = (
  enabled: boolean,
  overrides: Partial<Omit<BlockStyleConfig, 'enabled'>> = {},
): BlockStyleConfig => ({
  enabled,
  bold: overrides.bold ?? false,
  inverted: overrides.inverted ?? false,
  centered: overrides.centered ?? false,
  font_size: overrides.font_size ?? 'medium',
});

export const DEFAULT_LAYOUT_CONFIG: PrinterLayoutConfig = {
  complete: {
    shop_name: block(true, { bold: true, centered: true }),
    shop_address: block(true, { centered: true, font_size: 'small' }),
    shop_cnpj: block(true, { centered: true }),
    order_number: block(true, { bold: true, centered: true }),
    order_type: block(true, { bold: true, centered: true }),
    datetime: block(true),
    customer_name: block(true),
    customer_phone: block(true),
    customer_address: block(true, { font_size: 'small' }),
    delivery_person: block(true),
    items_title: block(false),
    item_quantity_unit: block(true),
    item_name: block(true),
    item_unit_price: block(true),
    item_total_price: block(true),
    item_steps: block(true),
    item_prepare: block(true),
    item_extras: block(true),
    order_observation: block(true, { font_size: 'small' }),
    delivery_observation: block(true, { font_size: 'small' }),
    financial_summary: block(true),
    order_total: block(true, { bold: true }),
    payment: block(true),
    footer: block(true, { centered: true }),
  },
  summary: {
    shop_name: block(false, { bold: true, centered: true }),
    shop_address: block(false, { centered: true, font_size: 'small' }),
    shop_cnpj: block(false, { centered: true }),
    order_number: block(true, { bold: true, centered: true }),
    order_type: block(true, { bold: true, centered: true }),
    datetime: block(true),
    customer_name: block(true),
    customer_phone: block(false),
    customer_address: block(false, { font_size: 'small' }),
    delivery_person: block(false),
    items_title: block(false),
    item_quantity_unit: block(true),
    item_name: block(true),
    item_unit_price: block(false),
    item_total_price: block(false),
    item_steps: block(true),
    item_prepare: block(true, { bold: true, inverted: true }),
    item_extras: block(true),
    order_observation: block(true, { bold: true }),
    delivery_observation: block(true, { bold: true }),
    financial_summary: block(false),
    order_total: block(false, { bold: true }),
    payment: block(false),
    footer: block(false, { centered: true }),
  },
  whatsapp: {
    shop_name: block(true, { bold: true }),
    shop_address: block(true),
    shop_cnpj: block(true),
    order_number: block(true, { bold: true }),
    order_type: block(true, { bold: true }),
    datetime: block(true),
    customer_name: block(true),
    customer_phone: block(true),
    customer_address: block(true),
    delivery_person: block(true),
    items_title: block(true, { bold: true }),
    item_quantity_unit: block(true),
    item_name: block(true, { bold: true }),
    item_unit_price: block(true),
    item_total_price: block(true, { bold: true }),
    item_steps: block(true),
    item_prepare: block(true),
    item_extras: block(true),
    order_observation: block(true),
    delivery_observation: block(true),
    financial_summary: block(true),
    order_total: block(true, { bold: true }),
    payment: block(true),
    footer: block(true),
  },
};

export interface LegacyVisibilityFlags {
  complete_show_cnpj?: boolean;
  complete_show_address?: boolean;
  complete_show_phone?: boolean;
}

export function cloneViaDefaults(via: LayoutTab): ViaLayoutConfig {
  const result = {} as ViaLayoutConfig;
  for (const key of BLOCK_ORDER) {
    result[key] = { ...DEFAULT_LAYOUT_CONFIG[via][key] };
  }
  return result;
}

export function resolveViaLayout(
  via: LayoutTab,
  incoming?: Partial<Record<BlockKey, Partial<BlockStyleConfig>>> | null,
  legacyVisibility?: LegacyVisibilityFlags,
): ViaLayoutConfig {
  const result = cloneViaDefaults(via);
  if (incoming) {
    for (const key of BLOCK_ORDER) {
      const raw = incoming[key];
      if (!raw) continue;
      result[key] = {
        enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : result[key].enabled,
        bold: raw.bold !== undefined ? Boolean(raw.bold) : result[key].bold,
        inverted: raw.inverted !== undefined ? Boolean(raw.inverted) : result[key].inverted,
        centered: NO_CENTER_BLOCKS.includes(key) ? false : (raw.centered !== undefined ? Boolean(raw.centered) : result[key].centered),
        font_size: raw.font_size === 'small' || raw.font_size === 'medium' || (raw.font_size === 'large' && via !== 'whatsapp' && LARGE_FONT_BLOCKS.includes(key))
          ? raw.font_size
          : result[key].font_size,
      };
    }
  } else if (via === 'complete' && legacyVisibility) {
    if (legacyVisibility.complete_show_cnpj === false) result.shop_cnpj.enabled = false;
    if (legacyVisibility.complete_show_address === false) {
      result.shop_address.enabled = false;
      result.customer_address.enabled = false;
    }
    if (legacyVisibility.complete_show_phone === false) result.customer_phone.enabled = false;
  }
  for (const key of NO_CENTER_BLOCKS) result[key].centered = false;
  return result;
}
