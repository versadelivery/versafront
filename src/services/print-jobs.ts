import api from '@/api/config';
import { ReceiptMode } from '@/utils/order-receipt';

export async function enqueuePrintJob(orderId: string, receiptMode: ReceiptMode) {
  const response = await api.post(`/orders/${orderId}/print_jobs`, { receipt_mode: receiptMode });
  return response.data as { id: number; status: string };
}

export interface UnprintedJob {
  id: number;
  order_id: number;
  receipt_mode: ReceiptMode;
  status: 'failed' | 'waiting';
  error_message: string | null;
  created_at: string;
  customer_name: string | null;
}

export async function getUnprintedJobs() {
  const response = await api.get('/print_jobs/unprinted');
  return response.data as UnprintedJob[];
}

export async function retryPrintJob(id: number) {
  await api.patch(`/print_jobs/${id}/retry`);
}

// "Já resolvi": marca como impresso, sem imprimir
export async function dismissPrintJob(id: number) {
  await api.patch(`/print_jobs/${id}/complete`);
}
