'use client';

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PRINTER_CONFIG, getPrinterConfig, PrinterConfig } from '@/services/printer-config';

export function usePrinterConfig() {
  const [config, setConfig] = useState<PrinterConfig>(DEFAULT_PRINTER_CONFIG);
  const [loading, setLoading] = useState(true);
  // Com erro, `config` é só o padrão: não vale como o que a loja salvou
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setConfig(await getPrinterConfig());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  return { config, setConfig, loading, error, reload };
}
