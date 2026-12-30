"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import {
  Loader2,
  CreditCard,
  DollarSign,
  AlertTriangle,
  TrendingUp,
  Store,
  ExternalLink,
  Play,
} from "lucide-react";
import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";
import { toast } from "sonner";
import { BillingTiersEditor } from "@/components/super-admin/billing-tiers-editor";
import {
  actionClass,
  EMPTY_VALUE,
  EmptyState,
  ErrorState,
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

interface MonthlyChargeAdmin {
  id: string;
  type: string;
  attributes: {
    id: number;
    reference_month: number;
    reference_year: number;
    reference_period: string;
    monthly_revenue: string;
    charge_amount: string;
    billing_tier: string;
    status: "pending" | "paid" | "cancelled" | "overdue";
    status_description: string;
    tier_description: string;
    due_date: string;
    paid_at: string | null;
    is_overdue: boolean;
    days_until_due: number | null;
    asaas_invoice_url: string | null;
    shop: {
      id: number;
      name: string;
      slug: string;
      billing_delinquent: boolean;
      owner: {
        name: string;
        email: string;
      } | null;
    } | null;
  };
}

interface BillingSummary {
  total_charges: number;
  pending_charges: number;
  overdue_charges: number;
  paid_charges: number;
  total_pending_amount: number;
  total_paid_amount: number;
  current_month_revenue: number;
  delinquent_shops_count: number;
  active_billing_shops_count: number;
}

const STATUS_TONES: Record<string, Tone> = {
  paid: "green",
  pending: "amber",
  overdue: "red",
  cancelled: "gray",
};

const formatCurrency = (value: number | string) => {
  const numValue = typeof value === "string" ? parseFloat(value) : value;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(numValue);
};

const formatDate = (date: string) => {
  return new Date(date).toLocaleDateString("pt-BR");
};

const formatCharge = (amount: string) => (parseFloat(amount) > 0 ? formatCurrency(amount) : "Grátis");

function ChargeStatus({ charge }: { charge: MonthlyChargeAdmin }) {
  return (
    <StatusTag tone={STATUS_TONES[charge.attributes.status] ?? "gray"}>
      {charge.attributes.status_description}
    </StatusTag>
  );
}

function renderActions(charge: MonthlyChargeAdmin) {
  if (!charge.attributes.asaas_invoice_url) return null;
  return (
    <Button asChild variant="outline" size="sm" className={actionClass}>
      <a
        href={charge.attributes.asaas_invoice_url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Abrir fatura"
      >
        <ExternalLink className="h-4 w-4" />
        Fatura
      </a>
    </Button>
  );
}

export default function SuperAdminBillingPage() {
  const [charges, setCharges] = useState<MonthlyChargeAdmin[]>([]);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState(false);
  const refresh = () => setReloadKey((key) => key + 1);

  useEffect(() => {
    let active = true; // resposta de um filtro antigo não pode sobrescrever a do atual
    const load = async () => {
      setIsLoading(true);
      setError(false);
      try {
        const token = getSuperAdminToken();
        const [listRes, summaryRes] = await Promise.all([
          fetch(
            `${API_BASE_URL}/super_admins/billings${
              statusFilter !== "all" ? `?status=${statusFilter}` : ""
            }`,
            {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
            }
          ),
          fetch(`${API_BASE_URL}/super_admins/billings/summary`, {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          }),
        ]);
        if (!listRes.ok || !summaryRes.ok) throw new Error();
        const [list, totals] = await Promise.all([listRes.json(), summaryRes.json()]);
        if (!active) return;
        setCharges(list.data || []);
        setSummary(totals);
      } catch {
        if (!active) return;
        setCharges([]);
        setSummary(null);
        setError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [statusFilter, reloadKey]);

  const handleGenerateCharges = async () => {
    try {
      setIsGenerating(true);
      const token = getSuperAdminToken();

      const response = await fetch(`${API_BASE_URL}/super_admins/billings/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Erro ao gerar cobranças");
      }

      const data = await response.json();
      toast.success(`Cobranças sendo geradas para ${data.period}`);

      // Aguarda um pouco e atualiza
      setTimeout(() => {
        refresh();
      }, 3000);
    } catch (error) {
      console.error("Erro:", error);
      toast.error("Erro ao gerar cobranças");
    } finally {
      setIsGenerating(false);
    }
  };

  const counters = [
    { label: "Pagas", value: summary?.paid_charges, variant: "default" },
    { label: "Pendentes", value: summary?.pending_charges, variant: "secondary" },
    { label: "Vencidas", value: summary?.overdue_charges, variant: "destructive" },
    { label: "Lojas Ativas", value: summary?.active_billing_shops_count, variant: "outline" },
  ] as const;

  return (
    <SuperAdminPage
      title="Cobranças"
      actions={
        <>
          <RefreshButton onClick={refresh} loading={isLoading} />
          <Button
            onClick={handleGenerateCharges}
            disabled={isGenerating}
            aria-label="Gerar Cobranças"
            className="h-9 rounded-md text-sm cursor-pointer"
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            <span className="hidden sm:inline">Gerar Cobranças</span>
            <span className="sm:hidden">Gerar</span>
          </Button>
        </>
      }
    >
      <BillingTiersEditor />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Cobranças"
          value={summary ? summary.total_charges || 0 : EMPTY_VALUE}
          icon={CreditCard}
          iconClass="text-blue-600"
        />
        <StatCard
          label="Receita do Mês"
          value={summary ? formatCurrency(summary.current_month_revenue || 0) : EMPTY_VALUE}
          icon={DollarSign}
          iconClass="text-green-600"
          valueClass="text-green-600"
        />
        <StatCard
          label="Total Pendente"
          value={summary ? formatCurrency(summary.total_pending_amount || 0) : EMPTY_VALUE}
          icon={TrendingUp}
          iconClass="text-amber-600"
          valueClass="text-amber-600"
        />
        <StatCard
          label="Lojas Inadimplentes"
          value={summary ? summary.delinquent_shops_count || 0 : EMPTY_VALUE}
          icon={AlertTriangle}
          iconClass="text-red-600"
          valueClass="text-red-600"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {counters.map((counter) => (
          <Card key={counter.label} className="flex-row items-center justify-between gap-2 border-[#E5E2DD] p-4">
            <span className="text-sm text-muted-foreground">{counter.label}</span>
            <Badge variant={counter.variant}>{summary ? counter.value || 0 : EMPTY_VALUE}</Badge>
          </Card>
        ))}
      </div>

      <Panel
        title="Cobranças"
        icon={Store}
        action={
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px] h-9 rounded-md border-[#E5E2DD] bg-white" aria-label="Filtrar por status">
              <SelectValue placeholder="Filtrar por status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="paid">Pagas</SelectItem>
              <SelectItem value="overdue">Vencidas</SelectItem>
              <SelectItem value="cancelled">Canceladas</SelectItem>
            </SelectContent>
          </Select>
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message="Erro ao carregar as cobranças" onRetry={refresh} />
        ) : charges.length === 0 ? (
          <EmptyState icon={CreditCard}>Nenhuma cobrança encontrada</EmptyState>
        ) : (
          <>
            <div className="hidden xl:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#FAF9F7]">
                    <TableHead className={headClass}>Loja</TableHead>
                    <TableHead className={headClass}>Período</TableHead>
                    <TableHead className={headClass}>Faturamento</TableHead>
                    <TableHead className={headClass}>Mensalidade</TableHead>
                    <TableHead className={headClass}>Tier</TableHead>
                    <TableHead className={headClass}>Vencimento</TableHead>
                    <TableHead className={headClass}>Status</TableHead>
                    <TableHead className={`${headClass} text-right`}>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {charges.map((charge) => (
                    <TableRow key={charge.id} className={rowClass}>
                      <TableCell className="py-3 text-sm">
                        <div className="max-w-[220px] whitespace-normal break-words">
                          <p className="font-medium">{charge.attributes.shop?.name || "N/A"}</p>
                          <p className="text-xs text-muted-foreground">{charge.attributes.shop?.owner?.email || ""}</p>
                          {charge.attributes.shop?.billing_delinquent && (
                            <div className="mt-1">
                              <StatusTag tone="red">Inadimplente</StatusTag>
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="py-3 text-sm font-medium">{charge.attributes.reference_period}</TableCell>
                      <TableCell className="py-3 text-sm">{formatCurrency(charge.attributes.monthly_revenue)}</TableCell>
                      <TableCell className="py-3 text-sm font-bold">{formatCharge(charge.attributes.charge_amount)}</TableCell>
                      <TableCell className="py-3 text-sm">
                        <span className="text-xs">{charge.attributes.tier_description}</span>
                      </TableCell>
                      <TableCell className="py-3 text-sm">
                        <span className={charge.attributes.is_overdue ? "text-red-500" : ""}>
                          {formatDate(charge.attributes.due_date)}
                        </span>
                      </TableCell>
                      <TableCell className="py-3 text-sm">
                        <ChargeStatus charge={charge} />
                      </TableCell>
                      <TableCell className="py-3 text-sm text-right">{renderActions(charge)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <MobileList>
              {charges.map((charge) => (
                <MobileCard
                  key={charge.id}
                  title={charge.attributes.shop?.name || "N/A"}
                  tags={
                    <>
                      <ChargeStatus charge={charge} />
                      {charge.attributes.shop?.billing_delinquent && <StatusTag tone="red">Inadimplente</StatusTag>}
                    </>
                  }
                  actions={renderActions(charge)}
                >
                  {charge.attributes.shop?.owner?.email && (
                    <InfoRow label="E-mail">{charge.attributes.shop.owner.email}</InfoRow>
                  )}
                  <InfoRow label="Período">{charge.attributes.reference_period}</InfoRow>
                  <InfoRow label="Faturamento">{formatCurrency(charge.attributes.monthly_revenue)}</InfoRow>
                  <InfoRow label="Mensalidade">{formatCharge(charge.attributes.charge_amount)}</InfoRow>
                  <InfoRow label="Tier">{charge.attributes.tier_description}</InfoRow>
                  <InfoRow label="Vencimento">
                    <span className={charge.attributes.is_overdue ? "text-red-500" : ""}>
                      {formatDate(charge.attributes.due_date)}
                    </span>
                  </InfoRow>
                </MobileCard>
              ))}
            </MobileList>
          </>
        )}
      </Panel>
    </SuperAdminPage>
  );
}
