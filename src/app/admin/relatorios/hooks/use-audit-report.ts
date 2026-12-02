import { useState, useEffect } from "react";

// Busca de um relatório de auditoria por período (mesmo comportamento dos hooks de alterações)
export function useAuditReport<T>(
  fetcher: (start: string, end: string) => Promise<T>,
  startDate: string,
  endDate: string
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!startDate || !endDate) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetcher(startDate, endDate)
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Erro ao carregar o relatório");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  return { data, loading, error };
}
