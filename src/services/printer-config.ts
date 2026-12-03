import api from '@/api/config';
import type { ReceiptTemplate } from '@/utils/receipt-template';

export type PrintAutomation = 'manual' | 'automatic';
export type PrintFontSize = 'medium' | 'large';
export type PrintTrigger = string;
export type PrintTarget = 'desktop' | 'mobile_bluetooth';
export interface PrinterConfig {
  summary_enabled: boolean;
  summary_automation: PrintAutomation;
  summary_font_size: PrintFontSize;
  summary_trigger: PrintTrigger;
  complete_enabled: boolean;
  complete_automation: PrintAutomation;
  complete_font_size: PrintFontSize;
  complete_trigger: PrintTrigger;
  complete_show_cnpj: boolean;
  complete_show_address: boolean;
  complete_show_phone: boolean;
  summary_template: ReceiptTemplate;
  complete_template: ReceiptTemplate;
  print_target: PrintTarget;
  desktop_connected: boolean;
  mobile_bluetooth_connected: boolean;
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  summary_enabled: true,
  summary_automation: 'manual',
  summary_font_size: 'medium',
  summary_trigger: 'received',
  complete_enabled: true,
  complete_automation: 'manual',
  complete_font_size: 'medium',
  complete_trigger: 'received',
  complete_show_cnpj: true,
  complete_show_address: true,
  complete_show_phone: true,
  summary_template: {
    before_items: ['order_number', 'order_type', 'order_datetime', 'customer_name', 'items_title'],
    item_fields: ['item_name', 'item_quantity', 'item_subtotal', 'item_observation'],
    after_items: ['order_observation', 'footer'],
  },
  complete_template: {
    before_items: ['shop_name', 'shop_address', 'shop_document', 'order_number', 'order_datetime', 'delivery_person', 'customer_name', 'customer_phone', 'delivery_address', 'delivery_neighborhood', 'delivery_complement', 'delivery_reference', 'items_title'],
    item_fields: ['item_name', 'item_quantity', 'item_unit_price', 'item_preparation', 'item_assembly', 'item_additions', 'item_observation', 'item_subtotal'],
    after_items: ['order_observation', 'subtotal', 'delivery_fee', 'discount', 'adjustments', 'total', 'payment_method', 'change_for', 'footer'],
  },
  print_target: 'desktop',
  desktop_connected: false,
  mobile_bluetooth_connected: false,
};

export async function getPrinterConfig(): Promise<PrinterConfig> {
  const response = await api.get('/shop_printer_configs');
  return response.data.data.attributes;
}

export async function updatePrinterConfig(config: PrinterConfig): Promise<PrinterConfig> {
  const response = await api.put('/shop_printer_configs', { shop_printer_config: config });
  return response.data.data.attributes;
}
