/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrinterConfig, PrintFontSize, PaperWidthMm } from '@/services/printer-config';
import {
  buildConfigurableWhatsAppMessage,
  buildReceiptLines,
  plainTextReceipt,
  RECEIPT_FONT_DOTS,
  renderReceiptHtml,
  type ReceiptOrderInput,
} from '../lib/receipt-layout.ts';

export type ReceiptMode = 'summary' | 'complete';
export type ReceiptOrder = ReceiptOrderInput;

type ReceiptConfigArg = Partial<PrinterConfig> | Pick<PrinterConfig, 'complete_show_cnpj' | 'complete_show_address' | 'complete_show_phone'>;

export function buildOrderReceipt(
  order: ReceiptOrder,
  mode: ReceiptMode,
  _fontSize?: PrintFontSize,
  configOrVisibility?: ReceiptConfigArg,
  paperWidthMm: PaperWidthMm = 80,
) {
  const layoutConfig = configOrVisibility && 'layout_config' in configOrVisibility
    ? configOrVisibility.layout_config
    : undefined;
  return renderReceiptHtml(order, mode, {
    paperWidthMm,
    layoutConfig,
    legacyVisibility: configOrVisibility,
  });
}

export function buildWhatsAppReceiptMessage(order: ReceiptOrder, config?: Partial<PrinterConfig> | null) {
  return buildConfigurableWhatsAppMessage(order, {
    layoutConfig: config?.layout_config,
  });
}

export function printOrderReceipt(
  order: ReceiptOrder,
  mode: ReceiptMode,
  fontSize?: PrintFontSize,
  configOrVisibility?: ReceiptConfigArg,
  paperWidthMm: PaperWidthMm = 80,
) {
  const printWindow = window.open('', '_blank', 'width=420,height=720');
  if (!printWindow) return false;
  printWindow.document.write(buildOrderReceipt(order, mode, fontSize, configOrVisibility, paperWidthMm));
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => { printWindow.print(); printWindow.close(); }, 250);
  return true;
}

export async function downloadOrderReceipt(
  order: ReceiptOrder,
  mode: ReceiptMode,
  _fontSize?: PrintFontSize,
  configOrVisibility?: ReceiptConfigArg,
  paperWidthMm: PaperWidthMm = 80,
) {
  const { jsPDF } = await import('jspdf');
  const layoutConfig = configOrVisibility && 'layout_config' in configOrVisibility
    ? configOrVisibility.layout_config
    : undefined;
  const renderedLines = buildReceiptLines(order, mode, {
    paperWidthMm,
    layoutConfig,
    legacyVisibility: configOrVisibility,
  });
  const textLines = plainTextReceipt(order, mode, {
    paperWidthMm,
    layoutConfig,
    legacyVisibility: configOrVisibility,
  }).split('\n');

  // Mesma área útil da impressora térmica (70 mm no papel de 80, 48 mm no de 58).
  const marginMm = 5;
  const usableWidth = paperWidthMm - marginMm * 2;
  let totalHeightMm = 8;
  const rowMetrics = renderedLines.map((entry, idx) => {
    const fontMm = RECEIPT_FONT_DOTS[entry.fontSize] / 8;
    const pt = (fontMm * 72) / 25.4;
    const lineH = fontMm * 1.24;
    const y = totalHeightMm;
    totalHeightMm += lineH;
    return { entry, text: textLines[idx] ?? '', pt, fontMm, lineH, y };
  });

  // Página mais baixa que larga: o jsPDF inverte as medidas e corta a direita do cupom.
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [paperWidthMm, Math.max(paperWidthMm, totalHeightMm + 6)] });
  for (const row of rowMetrics) {
    pdf.setFont('courier', row.entry.bold ? 'bold' : 'normal');
    pdf.setFontSize(row.pt);
    if (row.entry.inverted) {
      pdf.setFillColor(0, 0, 0);
      pdf.rect(marginMm, row.y - row.fontMm * 0.9, usableWidth, row.lineH, 'F');
      pdf.setTextColor(255, 255, 255);
    } else {
      pdf.setTextColor(0, 0, 0);
    }
    pdf.text(row.text, marginMm, row.y);
  }
  pdf.save(`pedido-${order.id}-${mode === 'summary' ? 'producao' : 'cliente'}.pdf`);
}
