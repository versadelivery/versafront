"use client";

import { useEffect, useState } from "react";
import { DollarSign, Save } from "lucide-react";
import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";
import { BillingTier, formatTierRevenue } from "@/services/billing-tiers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ErrorState, errorText, LoadingState, Panel } from "@/components/super-admin/ui";

const inputClass = "h-10 rounded-md border-[#E5E2DD] bg-white";

// No celular não há a linha de cabeçalho: cada campo leva o próprio rótulo.
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground md:hidden">{label}</span>
      {children}
    </label>
  );
}

export function BillingTiersEditor() {
  const [tiers, setTiers] = useState<BillingTier[]>([]);
  const [saving, setSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = () => {
    setIsLoading(true);
    setError(false);
    fetch(`${API_BASE_URL}/super_admins/billing_tiers`, {
      headers: { Authorization: `Bearer ${getSuperAdminToken()}` },
    })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => setTiers(data.tiers))
      .catch(() => setError(true))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const updateTier = (index: number, field: keyof BillingTier, value: string) => {
    setTiers((current) => current.map((tier, tierIndex) => tierIndex === index
      ? { ...tier, [field]: field === "name" || field === "color" ? value : value === "" ? null : Number(value) }
      : tier));
  };

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/super_admins/billing_tiers`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getSuperAdminToken()}` },
        body: JSON.stringify({ tiers }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erro ao salvar as faixas");
      setTiers(data.tiers);
      toast.success("Faixas de mensalidade atualizadas");
    } catch (error) {
      toast.error(errorText(error, "Erro ao salvar as faixas"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Faixas de mensalidade"
      icon={DollarSign}
      action={
        <Button onClick={save} disabled={saving || tiers.length === 0} className="h-9 rounded-md text-sm cursor-pointer">
          <Save className="h-4 w-4" />
          {saving ? "Salvando..." : "Salvar faixas"}
        </Button>
      }
    >
      <div className="p-4 space-y-3">
        <p className="text-sm text-muted-foreground">Os novos valores serão usados nas próximas cobranças e exibidos aos lojistas.</p>
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message="Não foi possível carregar as faixas" onRetry={load} />
        ) : (
          <>
            <div className="hidden grid-cols-[120px_1fr_1fr_1fr] gap-3 px-3 text-xs font-medium text-muted-foreground md:grid">
              <span>Faixa</span><span>Faturamento inicial</span><span>Faturamento final</span><span>Mensalidade</span>
            </div>
            {tiers.map((tier, index) => (
              <div key={tier.key} className="grid gap-3 rounded-md border border-[#E5E2DD] p-3 md:grid-cols-[120px_1fr_1fr_1fr] md:items-center">
                <div className="flex items-center gap-2 font-medium">
                  <span className="h-3 w-3 rounded-full border" style={{ backgroundColor: tier.color }} />
                  {tier.name}
                </div>
                <Field label="Faturamento inicial">
                  <Input className={inputClass} type="number" min={0} step="0.01" value={tier.min_revenue} onChange={(event) => updateTier(index, "min_revenue", event.target.value)} aria-label={`Início da faixa ${tier.name}`} />
                </Field>
                <Field label="Faturamento final">
                  <Input className={inputClass} type="number" min={0} step="0.01" value={tier.max_revenue ?? ""} disabled={index === tiers.length - 1} placeholder={index === tiers.length - 1 ? "Sem limite" : undefined} onChange={(event) => updateTier(index, "max_revenue", event.target.value)} aria-label={`Fim da faixa ${tier.name}`} />
                </Field>
                <Field label="Mensalidade">
                  <Input className={inputClass} type="number" min={0} step="0.01" value={tier.amount} onChange={(event) => updateTier(index, "amount", event.target.value)} aria-label={`Mensalidade da faixa ${tier.name}`} />
                </Field>
                <p className="text-xs text-muted-foreground md:col-start-2 md:col-span-3">{formatTierRevenue(tier)}</p>
              </div>
            ))}
          </>
        )}
      </div>
    </Panel>
  );
}
