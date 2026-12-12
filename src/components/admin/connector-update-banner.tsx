'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CONNECTOR_LINUX_URL,
  CONNECTOR_WINDOWS_URL,
  getPrinterConfig,
} from '@/services/printer-config';

export function ConnectorUpdateBanner() {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  const { data } = useQuery({
    queryKey: ['printer-config-connector-update'],
    queryFn: getPrinterConfig,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const isPrintersPage = pathname?.startsWith('/admin/settings/printers');
  if (!data?.desktop_update_required) return null;
  if (dismissed && !isPrintersPage) return null;

  const installedLabel = data.desktop_version
    ? `Versão atual: ${data.desktop_version}`
    : 'Versão antiga instalada';

  return (
    <div
      role="alert"
      data-testid="connector-update-banner"
      className="border-b border-amber-300/90 bg-amber-50 text-amber-950"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-700 ring-1 ring-amber-300/70">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-tomato text-sm font-bold text-amber-950">
                Você precisa atualizar o Conector Versa no computador
              </p>
              <span className="inline-flex items-center rounded-full bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                {installedLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-amber-900/90 sm:text-[13px]">
              O Conector de impressão está desatualizado e ainda imprime no modelo antigo. Baixe e instale a versão mais recente (ou clique em <strong>Atualizar agora</strong> no Conector) para imprimir com o novo layout de comanda. Este aviso some automaticamente após atualizar.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 lg:pl-0">
          <Button
            asChild
            size="sm"
            className="h-9 bg-amber-600 text-white hover:bg-amber-700"
          >
            <a href={CONNECTOR_WINDOWS_URL}>
              <Download className="mr-1.5 h-4 w-4" />
              Atualizar (Windows)
            </a>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 border-amber-300 bg-white text-amber-950 hover:bg-amber-100/70"
          >
            <a href={CONNECTOR_LINUX_URL} download>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Linux
            </a>
          </Button>
          {!isPrintersPage && (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-9 text-amber-900 hover:bg-amber-100/80 hover:text-amber-950"
            >
              <Link href="/admin/settings/printers">Impressoras</Link>
            </Button>
          )}
          {!isPrintersPage && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Ocultar aviso temporariamente"
              className="ml-0.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-amber-700 transition-colors hover:bg-amber-200/60 hover:text-amber-950"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
