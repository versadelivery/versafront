"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, DollarSign, Clock, CheckCircle, AlertTriangle } from "lucide-react";
import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";
import { toast } from "sonner";
import {
  actionClass,
  EMPTY_VALUE,
  EmptyState,
  ErrorState,
  errorText,
  headClass,
  InfoRow,
  LoadingState,
  MobileCard,
  MobileList,
  Panel,
  RefreshButton,
  rowClass,
  StatCard,
  StatusTag,
  SuperAdminPage,
  type Tone,
} from "@/components/super-admin/ui";

interface CommissionAttributes {
  id: number;
  reference_period: string;
  base_amount: string;
  amount: string;
  rate: string;
  status: string;
  status_description: string;
  available_at: string;
  created_at: string;
  referred_group?: { id: number; name: string; slug: string; billing_tier?: string; charge_amount: string } | null;
  referrer_group?: { id: number; name: string; slug: string } | null;
  referred_shop: { id: number; name: string; charge_amount: string } | null;
  referrer_shop: { id: number; name: string } | null;
}

interface Commission {
  id: string;
  attributes: CommissionAttributes;
}

interface Summary {
  pending_count: number;
  pending_amount: number;
  available_count: number;
  available_amount: number;
  paid_count: number;
  paid_amount: number;
  suspended_count: number;
}

const STATUS_TONES: Record<string, Tone> = {
  pending: "amber",
  available: "green",
  paid: "blue",
  reversed: "red",
  suspended: "gray",
};

function formatCurrency(v: number | string) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));
}

const formatDate = (date: string) => new Date(date).toLocaleDateString("pt-BR");

const formatCount = (count: number) => `${count} comissão(ões)`;

function CommissionStatus({ commission }: { commission: Commission }) {
  return (
    <StatusTag tone={STATUS_TONES[commission.attributes.status] ?? "gray"}>
      {commission.attributes.status_description}
    </StatusTag>
  );
}

export default function SuperAdminCommissionsPage() {
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [creatingPayout, setCreatingPayout] = useState<string | null>(null);
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState(false);
  const refresh = () => setReloadKey((key) => key + 1);

  const token = getSuperAdminToken();

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  useEffect(() => {
    let active = true; // resposta de um filtro antigo não pode sobrescrever a do atual
    const load = async () => {
      setIsLoading(true);
      setError(false);
      try {
        const [listRes, summaryRes] = await Promise.all([
          fetch(`${API_BASE_URL}/super_admins/commissions${status !== "all" ? `?status=${status}` : ""}`, { headers }),
          fetch(`${API_BASE_URL}/super_admins/commissions/summary`, { headers }),
        ]);
        if (!listRes.ok || !summaryRes.ok) throw new Error();
        const [list, totals] = await Promise.all([listRes.json(), summaryRes.json()]);
        if (!active) return;
        setCommissions(list.data || []);
        setSummary(totals);
      } catch {
        if (!active) return;
        setCommissions([]);
        setSummary(null);
        setError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [status, reloadKey]);

  const handleRelease = async (commissionId: string) => {
    setReleasingId(commissionId);
    try {
      const res = await fetch(`${API_BASE_URL}/super_admins/commissions/${commissionId}/release`, {
        method: "PATCH",
        headers,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Erro ao liberar comissão");
      }
      toast.success("Comissão liberada antecipadamente");
      refresh();
    } catch (e) {
      toast.error(errorText(e, "Erro ao liberar comissão"));
    } finally {
      setReleasingId(null);
    }
  };

  const handleCreatePayout = async (shopId: number, shopName: string) => {
    setCreatingPayout(String(shopId));
    try {
      const res = await fetch(`${API_BASE_URL}/super_admins/shops/${shopId}/payouts`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Erro ao criar repasse");
      }
      toast.success(`Repasse criado para ${shopName}`);
      refresh();
    } catch (e) {
      toast.error(errorText(e, "Erro ao criar repasse"));
    } finally {
      setCreatingPayout(null);
    }
  };

  // null quando a situação não tem ação: o cartão fica sem a linha de botões.
  const renderActions = (c: Commission) => {
    const a = c.attributes;
    const spinner = <Loader2 className="h-4 w-4 animate-spin" />;
    if (a.status === "pending") {
      const busy = releasingId === c.id;
      return (
        <Button
          size="sm"
          variant="outline"
          className={actionClass}
          disabled={busy}
          aria-label={busy ? "Liberar antecipado" : undefined}
          onClick={() => handleRelease(c.id)}
        >
          {busy ? spinner : "Liberar antecipado"}
        </Button>
      );
    }
    const shopId = a.referrer_shop?.id;
    const referrerName = a.referrer_group?.name || a.referrer_shop?.name || "";
    if (a.status === "available" && shopId) {
      const busy = creatingPayout === String(shopId);
      return (
        <Button
          size="sm"
          variant="outline"
          className={actionClass}
          disabled={busy}
          aria-label={busy ? "Registrar repasse" : undefined}
          onClick={() => handleCreatePayout(shopId, referrerName)}
        >
          {busy ? spinner : "Registrar repasse"}
        </Button>
      );
    }
    return null;
  };

  return (
    <SuperAdminPage title="Indicações & Comissões" actions={<RefreshButton onClick={refresh} loading={isLoading} />}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Disponível (a repassar)"
          value={summary ? formatCurrency(summary.available_amount) : EMPTY_VALUE}
          hint={summary ? formatCount(summary.available_count) : EMPTY_VALUE}
          icon={DollarSign}
          iconClass="text-green-600"
        />
        <StatCard
          label="Em carência"
          value={summary ? formatCurrency(summary.pending_amount) : EMPTY_VALUE}
          hint={summary ? formatCount(summary.pending_count) : EMPTY_VALUE}
          icon={Clock}
          iconClass="text-amber-600"
        />
        <StatCard
          label="Já repassado"
          value={summary ? formatCurrency(summary.paid_amount) : EMPTY_VALUE}
          hint={summary ? formatCount(summary.paid_count) : EMPTY_VALUE}
          icon={CheckCircle}
          iconClass="text-blue-600"
        />
        <StatCard
          label="Suspenso (antifraude)"
          hint={summary ? formatCount(summary.suspended_count) : EMPTY_VALUE}
          icon={AlertTriangle}
          iconClass="text-red-600"
        />
      </div>

      <Panel
        title="Comissões"
        icon={DollarSign}
        action={
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[180px] h-9 rounded-md border-[#E5E2DD] bg-white" aria-label="Filtrar por status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="available">Disponível</SelectItem>
              <SelectItem value="pending">Em carência</SelectItem>
              <SelectItem value="paid">Repassado</SelectItem>
              <SelectItem value="reversed">Estornado</SelectItem>
              <SelectItem value="suspended">Suspenso</SelectItem>
            </SelectContent>
          </Select>
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message="Erro ao carregar comissões" onRetry={refresh} />
        ) : commissions.length === 0 ? (
          <EmptyState icon={DollarSign}>Nenhuma comissão encontrada.</EmptyState>
        ) : (
          <>
            <div className="hidden xl:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#FAF9F7]">
                    <TableHead className={headClass}>Período</TableHead>
                    <TableHead className={headClass}>Quem recebe (grupo)</TableHead>
                    <TableHead className={headClass}>Grupo indicado</TableHead>
                    <TableHead className={headClass}>Mensalidade (grupo)</TableHead>
                    <TableHead className={headClass}>Comissão</TableHead>
                    <TableHead className={headClass}>Disponível em</TableHead>
                    <TableHead className={headClass}>Status</TableHead>
                    <TableHead className={headClass}>Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {commissions.map((c) => {
                    const a = c.attributes;
                    const referrerLabel = a.referrer_group?.name || a.referrer_shop?.name || "—";
                    const referredLabel = a.referred_group?.name || a.referred_shop?.name || "—";
                    return (
                      <TableRow key={c.id} className={rowClass}>
                        <TableCell className="py-3 text-sm">{a.reference_period}</TableCell>
                        <TableCell className="py-3 text-sm font-semibold">
                          <div className="max-w-[180px] whitespace-normal break-words">{referrerLabel}</div>
                        </TableCell>
                        <TableCell className="py-3 text-sm text-muted-foreground">
                          <div className="max-w-[180px] whitespace-normal break-words">{referredLabel}</div>
                        </TableCell>
                        <TableCell className="py-3 text-sm">{formatCurrency(a.base_amount)}</TableCell>
                        <TableCell className="py-3 text-sm font-semibold text-green-700">{formatCurrency(a.amount)}</TableCell>
                        <TableCell className="py-3 text-sm">{formatDate(a.available_at)}</TableCell>
                        <TableCell className="py-3 text-sm">
                          <CommissionStatus commission={c} />
                        </TableCell>
                        <TableCell className="py-3 text-sm">{renderActions(c)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <MobileList>
              {commissions.map((c) => {
                const a = c.attributes;
                const referrerLabel = a.referrer_group?.name || a.referrer_shop?.name || "—";
                const referredLabel = a.referred_group?.name || a.referred_shop?.name || "—";
                return (
                  <MobileCard
                    key={c.id}
                    title={referrerLabel}
                    tags={<CommissionStatus commission={c} />}
                    actions={renderActions(c)}
                  >
                    <InfoRow label="Período">{a.reference_period}</InfoRow>
                    <InfoRow label="Grupo indicado">{referredLabel}</InfoRow>
                    <InfoRow label="Mensalidade">{formatCurrency(a.base_amount)}</InfoRow>
                    <InfoRow label="Comissão">
                      <span className="text-green-700">{formatCurrency(a.amount)}</span>
                    </InfoRow>
                    <InfoRow label="Disponível em">{formatDate(a.available_at)}</InfoRow>
                  </MobileCard>
                );
              })}
            </MobileList>
          </>
        )}
      </Panel>
    </SuperAdminPage>
  );
}
