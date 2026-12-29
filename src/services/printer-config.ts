import api from '@/api/config';
import {
  BLOCK_DEFINITIONS,
  BLOCK_ORDER,
  DEFAULT_LAYOUT_CONFIG,
  NO_CENTER_BLOCKS,
  cloneViaDefaults,
  resolveViaLayout,
  type BlockDefinition,
  type BlockFontSize,
  type BlockKey,
  type BlockStyleConfig,
  type LayoutTab,
  type PaperWidthMm,
  type PrinterLayoutConfig,
  type ReceiptVia,
  type ViaLayoutConfig,
} from '@/lib/printer-layout-schema';

export {
  BLOCK_DEFINITIONS,
  BLOCK_ORDER,
  DEFAULT_LAYOUT_CONFIG,
  NO_CENTER_BLOCKS,
  cloneViaDefaults,
  resolveViaLayout,
  type BlockDefinition,
  type BlockFontSize,
  type BlockKey,
  type BlockStyleConfig,
  type LayoutTab,
  type PaperWidthMm,
  type PrinterLayoutConfig,
  type ReceiptVia,
  type ViaLayoutConfig,
};

export const CONNECTOR_WINDOWS_URL =
  'https://github.com/versadelivery/versafront/releases/latest/download/VersaPrintConnectorSetup.exe';
export const CONNECTOR_LINUX_URL = '/downloads/versa-print-connector-linux.tar.gz';

export type PrintAutomation = 'manual' | 'automatic';
export type PrintFontSize = Exclude<BlockFontSize, 'large'>;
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
  print_target: PrintTarget;
  layout_config: PrinterLayoutConfig;
  desktop_connected: boolean;
  desktop_version: string | null;
  min_desktop_connector_version: string | null;
  desktop_update_required: boolean;
  mobile_bluetooth_connected: boolean;
}

export function resolvePrinterConfig(raw?: Partial<PrinterConfig> | null): PrinterConfig {
  const source = raw ?? {};
  const layout: PrinterLayoutConfig = {
    complete: resolveViaLayout('complete', source.layout_config?.complete, source),
    summary: resolveViaLayout('summary', source.layout_config?.summary),
    whatsapp: resolveViaLayout('whatsapp', source.layout_config?.whatsapp),
  };
  return {
    summary_enabled: source.summary_enabled ?? true,
    summary_automation: source.summary_automation === 'automatic' ? 'automatic' : 'manual',
    summary_font_size: source.summary_font_size === 'small' ? 'small' : 'medium',
    summary_trigger: source.summary_trigger || 'received',
    complete_enabled: source.complete_enabled ?? true,
    complete_automation: source.complete_automation === 'automatic' ? 'automatic' : 'manual',
    complete_font_size: source.complete_font_size === 'small' ? 'small' : 'medium',
    complete_trigger: source.complete_trigger || 'received',
    complete_show_cnpj: layout.complete.shop_cnpj.enabled,
    complete_show_address: layout.complete.customer_address.enabled,
    complete_show_phone: layout.complete.customer_phone.enabled,
    print_target: source.print_target === 'mobile_bluetooth' ? 'mobile_bluetooth' : 'desktop',
    layout_config: layout,
    desktop_connected: Boolean(source.desktop_connected),
    desktop_version: source.desktop_version ?? null,
    min_desktop_connector_version: source.min_desktop_connector_version ?? null,
    desktop_update_required: Boolean(source.desktop_update_required),
    mobile_bluetooth_connected: Boolean(source.mobile_bluetooth_connected),
  };
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = resolvePrinterConfig();

export async function getPrinterConfig(): Promise<PrinterConfig> {
  const response = await api.get('/shop_printer_configs');
  return resolvePrinterConfig(response.data.data.attributes);
}

export async function updatePrinterConfig(config: PrinterConfig): Promise<PrinterConfig> {
  const {
    desktop_connected: _dc,
    desktop_version: _dv,
    min_desktop_connector_version: _mdcv,
    desktop_update_required: _dur,
    mobile_bluetooth_connected: _mbc,
    ...payload
  } = resolvePrinterConfig(config);
  void _dc;
  void _dv;
  void _mdcv;
  void _dur;
  void _mbc;
  const response = await api.put('/shop_printer_configs', {
    shop_printer_config: { ...payload, supports_large_font: true },
  });
  return resolvePrinterConfig(response.data.data.attributes);
}
