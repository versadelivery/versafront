'use client';

import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PrinterConfig, type PaperWidthMm } from '@/services/printer-config';
import { buildOrderReceipt, downloadOrderReceipt, printOrderReceipt, ReceiptMode, ReceiptOrder } from '@/utils/order-receipt';
import { enqueuePrintJob } from '@/services/print-jobs';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface Props {
  order: ReceiptOrder;
  mode: ReceiptMode | null;
  config: PrinterConfig;
  onClose: () => void;
}

export function OrderReceiptDialog({ order, mode, config, onClose }: Props) {
  const [paperWidth, setPaperWidth] = useState<PaperWidthMm>(80);
  if (!mode) return null;
  const fontSize = mode === 'summary' ? config.summary_font_size : config.complete_font_size;
  const title = mode === 'summary' ? 'Via de produção' : 'Via do cliente';
  const sendToPrinter = async () => {
    try {
      await enqueuePrintJob(String(order.id), mode);
      toast.success('Pedido enviado ao conector de impressão');
      onClose();
    } catch {
      toast.error('Não foi possível enviar para a impressora');
    }
  };
  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent className="gap-0 sm:max-w-2xl overflow-hidden p-0 max-sm:max-w-[calc(100vw-1rem)]">
      <DialogHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#E5E2DD] pl-4 pr-12 py-4 text-left sm:pl-5 sm:pr-12">
        <DialogTitle className="font-tomato text-base font-semibold">{title} · Pedido #{order.id}</DialogTitle>
        <div className="flex items-center gap-1 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-0.5 text-xs">
          {([80, 58] as const).map((w) => (
            <button key={w} type="button" onClick={() => setPaperWidth(w)} className={cn('cursor-pointer rounded px-2 py-1 font-medium transition-colors', paperWidth === w ? 'bg-primary text-white' : 'text-gray-600 hover:bg-white')}>
              {w} mm
            </button>
          ))}
        </div>
      </DialogHeader>
      <div className="max-h-[60vh] overflow-auto bg-[#FAF9F7] p-3 sm:p-4">
        <iframe
          title={`Prévia ${title}`}
          srcDoc={buildOrderReceipt(order, mode, fontSize, config, paperWidth)}
          className={cn('mx-auto h-[52vh] max-w-full border border-gray-300 bg-white shadow-sm transition-all', paperWidth === 58 ? 'w-[260px]' : 'w-[360px]')}
        />
      </div>
      <div className="flex flex-col gap-2 border-t border-[#E5E2DD] bg-white px-4 py-4 sm:flex-row sm:justify-end sm:px-5">
        <Button variant="outline" className="w-full sm:w-auto" onClick={() => downloadOrderReceipt(order, mode, fontSize, config, paperWidth)}><Download className="mr-2 h-4 w-4" />Baixar PDF</Button>
        <Button variant="outline" className="w-full sm:w-auto" onClick={() => printOrderReceipt(order, mode, fontSize, config, paperWidth)}><Printer className="mr-2 h-4 w-4" />Diálogo do sistema</Button>
        <Button className="order-first w-full sm:order-none sm:w-auto" onClick={sendToPrinter}><Printer className="mr-2 h-4 w-4" />Impressora conectada</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
