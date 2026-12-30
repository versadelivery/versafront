'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PrinterIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { hasPermission } from '@/lib/permissions';
import { dismissPrintJob, getUnprintedJobs, retryPrintJob, type UnprintedJob } from '@/services/print-jobs';

const QUERY_KEY = ['unprinted-print-jobs'];
const VISIBLE_ROWS = 3;

export function UnprintedOrdersBanner() {
  // Como o Header: o AuthContext só lê o usuário ao abrir a página e fica vazio logo após o login
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);

  const { data, isError } = useQuery({
    queryKey: [...QUERY_KEY, user?.email], // outra conta não vê a lista guardada da anterior
    queryFn: getUnprintedJobs,
    enabled: hasPermission(user, 'orders.view'),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const action = useMutation({
    mutationFn: ({ job, retry }: { job: UnprintedJob; retry: boolean }) =>
      retry ? retryPrintJob(job.id) : dismissPrintJob(job.id),
    onSuccess: (_result, { job, retry }) => {
      if (retry) toast.success(`Pedido #${job.order_id} voltou para a fila de impressão`);
    },
    onError: (error: { response?: { status?: number; data?: { error?: string } } }) => {
      // 404 e 500 do servidor trazem o motivo em inglês
      const { status = 0, data } = error.response ?? {};
      toast.error((status !== 404 && status < 500 && data?.error) || 'Não foi possível concluir. Tente de novo.');
    },
    // Devolver a promessa mantém os botões travados até a lista atualizar
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  if (isError || !data?.length) return null;

  const rows = showAll ? data : data.slice(0, VISIBLE_ROWS);

  return (
    <div role="alert" data-testid="unprinted-orders-banner" className="border-b border-red-200 bg-red-50 text-red-950">
      <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
        <p className="flex items-center gap-2 font-tomato text-sm font-bold">
          <PrinterIcon className="h-4 w-4 shrink-0 text-red-700" />
          {data.length === 1 ? '1 pedido não foi impresso' : `${data.length} pedidos não foram impressos`}
        </p>
        <ul className={showAll ? 'mt-1 max-h-[50vh] overflow-y-auto' : 'mt-1'}>
          {rows.map((job) => (
            <li key={job.id} className="flex flex-col gap-2 border-t border-red-100 py-2 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 break-words text-[13px]">
                <p className="font-semibold">
                  #{job.order_id} · {job.customer_name || 'Sem cliente'} · {job.receipt_mode === 'complete' ? 'via do cliente' : 'via de produção'}
                </p>
                <p className="text-red-900/80">
                  {job.status === 'waiting'
                    ? 'Na fila. Sai sozinho quando a impressora voltar.'
                    : job.error_message || 'Não saiu na impressora.'}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" disabled={action.isPending} onClick={() => action.mutate({ job, retry: true })} className="h-9 bg-red-600 text-white hover:bg-red-700">
                  Reimprimir
                </Button>
                <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate({ job, retry: false })} className="h-9 border-red-200 bg-white text-red-950 hover:bg-red-100">
                  Já resolvi
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {data.length > VISIBLE_ROWS && (
          <button type="button" onClick={() => setShowAll((value) => !value)} className="cursor-pointer py-1 text-[13px] font-semibold text-red-800 underline">
            {showAll ? 'Ver menos' : `Ver todos (${data.length})`}
          </button>
        )}
      </div>
    </div>
  );
}
