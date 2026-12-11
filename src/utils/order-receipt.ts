/* eslint-disable @typescript-eslint/no-explicit-any */
import { PrinterConfig, PrintFontSize, type PaperWidthMm } from '@/services/printer-config';
import {
  buildConfigurableWhatsAppMessage,
  buildReceiptLines,
  columnsFor,
  plainTextReceipt,
  renderReceiptHtml,
  type ReceiptOrderInput,
} from '@/lib/receipt-layout';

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

  const marginMm = 3;
  const usableWidth = paperWidthMm - marginMm * 2;
  let totalHeightMm = 8;
  const rowMetrics = renderedLines.map((entry, idx) => {
    const pt = entry.fontSize === 'small' ? 7.2 : 9.4;
    const lineH = entry.fontSize === 'small' ? 3.2 : 4.0;
    const y = totalHeightMm;
    totalHeightMm += lineH;
    return { entry, text: textLines[idx] ?? '', pt, lineH, y };
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [paperWidthMm, Math.max(60, totalHeightMm + 6)] });
  for (const row of rowMetrics) {
    pdf.setFont('courier', row.entry.bold ? 'bold' : 'normal');
    pdf.setFontSize(row.pt);
    if (row.entry.inverted) {
      pdf.setFillColor(0, 0, 0);
      pdf.rect(marginMm, row.y - row.lineH + 1, usableWidth, row.lineH, 'F');
      pdf.setTextColor(255, 255, 255);
    } else {
      pdf.setTextColor(0, 0, 0);
    }
    const cols = columnsFor(paperWidthMm, row.entry.fontSize);
    const display = row.text.slice(0, cols);
    pdf.text(display, marginMm, row.y);
  }
  pdf.save(`pedido-${order.id}-${mode === 'summary' ? 'producao' : 'cliente'}.pdf`);
}
