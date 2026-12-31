"use client";

import { useEffect, useState } from "react";
import {
  Store,
  AlertTriangle,
  TrendingUp,
  DollarSign,
  ShoppingBag,
  CheckCircle2,
  Clock,
  BarChart3,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";
import Link from "next/link";
import { BillingTier, DEFAULT_BILLING_TIERS, formatTierAmount, getBillingTiers } from "@/services/billing-tiers";
import { ErrorState, LoadingState, Panel, RefreshButton, StatCard, SuperAdminPage } from "@/components/super-admin/ui";

interface DashboardData {
  shops: {
    total: number;
    groups_total?: number;
    pending_approval: number;
    pending_branch_approval?: number;
    approved: number;
    delinquent: number;
    active_billing: number;
    new_this_month: number;
    by_category: Record<string, number>;
  };
  billing: {
    current_month: {
      period: string;
      pending_count: number;
      pending_amount: number;
      paid_count: number;
      paid_amount: number;
      overdue_count: number;
      overdue_amount: number;
      cancelled_count: number;
      mrr: number;
    };
    total_unpaid_amount: number;
    total_paid_amount: number;
    mrr_evolution: { period: string; amount: number }[];
    by_tier: Record<string, number>;
  };
  orders: {
    today_count: number;
    this_month_count: number;
    this_month_gmv: number;
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  other: "Outros",
  hamburgueria: "Hamburgueria",
  pizzaria: "Pizzaria",
  acaiteria: "Açaíteria",
  padaria: "Padaria",
  confeitaria: "Confeitaria",
  restaurante: "Restaurante",
  lanchonete: "Lanchonete",
  sorveteria: "Sorveteria",
  cafeteria: "Cafeteria",
  bar: "Bar",
  doceria: "Doceria",
  sushi: "Sushi",
  churrascaria: "Churrascaria",
  pastelaria: "Pastelaria",
  marmitaria: "Marmitaria",
  petiscaria: "Petiscaria",
  emporio: "Empório",
  mercado: "Mercado",
  conveniencia: "Conveniência",
  hortifruti: "Hortifrútis",
  frigorifico: "Frigorífico",
  acougue: "Açougue",
  peixaria: "Peixaria",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function MrrTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-[#E5E2DD] bg-white p-3 shadow-md">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-base font-bold text-primary">
        {formatCurrency(payload[0].value)}
      </p>
    </div>
  );
}

export default function SuperAdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [tiers, setTiers] = useState<BillingTier[]>(DEFAULT_BILLING_TIERS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchDashboard = async () => {
    try {
      setIsLoading(true);
      setError(false);
      const token = getSuperAdminToken();
      const response = await fetch(`${API_BASE_URL}/super_admins/dashboard`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) throw new Error();
      setData(await response.json());
      getBillingTiers().then(setTiers).catch(() => {});
    } catch {
      setData(null);
      setError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  return (
    <SuperAdminPage title="Dashboard" back={false} actions={<RefreshButton onClick={fetchDashboard} loading={isLoading} />}>
      {isLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState message="Erro ao carregar dados do dashboard" onRetry={fetchDashboard} />
      ) : (
        <DashboardContent data={data} tiers={tiers} />
      )}
    </SuperAdminPage>
  );
}

function DashboardContent({ data, tiers }: { data: DashboardData; tiers: BillingTier[] }) {
  const { shops, billing, orders } = data;
  const cm = billing.current_month;
  const tierLabels = Object.fromEntries(tiers.map((tier) => [tier.key, `${tier.name} · ${formatTierAmount(tier.amount)}`]));

  const topCategories = Object.entries(shops.by_category)
    .sort(([, a], [, b]) => b - a)
    .filter(([, count]) => count > 0)
    .slice(0, 8);

  const tierEntries = Object.entries(billing.by_tier).filter(
    ([, count]) => count > 0
  );

  const monthCharges = [
    { label: "Pagas", count: cm.paid_count, value: formatCurrency(cm.paid_amount), dot: "bg-primary", text: "text-primary" },
    { label: "Pendentes", count: cm.pending_count, value: formatCurrency(cm.pending_amount), dot: "bg-amber-400", text: "text-amber-600" },
    { label: "Vencidas", count: cm.overdue_count, value: formatCurrency(cm.overdue_amount), dot: "bg-red-400", text: "text-red-600" },
    { label: "Canceladas", count: cm.cancelled_count, value: "-", dot: "bg-gray-400", text: "text-muted-foreground" },
  ];

  const orderRows = [
    { label: "Hoje", value: orders.today_count, text: "text-gray-900" },
    { label: "Este mês", value: orders.this_month_count, text: "text-gray-900" },
    { label: "GMV do mês", value: formatCurrency(orders.this_month_gmv), text: "text-primary" },
  ];

  const rowClass = "flex items-center justify-between gap-3 py-2.5 text-sm";

  return (
    <>
      {/* Alerta de aprovação pendente */}
      {shops.pending_approval > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-400 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <p className="text-sm text-amber-800">
              <span className="font-semibold">
                {shops.pending_approval}{" "}
                {shops.pending_approval === 1
                  ? "loja aguarda"
                  : "lojas aguardam"}
              </span>{" "}
              aprovação
              {shops.pending_branch_approval && shops.pending_branch_approval > 0 ? (
                <span className="ml-1 font-medium text-orange-700">
                  ({shops.pending_branch_approval} {shops.pending_branch_approval === 1 ? "é 4ª+ filial" : "são 4ª+ filiais"})
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {shops.pending_branch_approval && shops.pending_branch_approval > 0 ? (
              <Link
                href="/super-admin/merchants?filter=pending_branch"
                className="text-sm font-semibold text-orange-700 hover:underline"
              >
                Ver 4ª+ filiais
              </Link>
            ) : null}
            <Link
              href="/super-admin/merchants"
              className="text-sm font-semibold text-amber-700 hover:underline"
            >
              Revisar agora
            </Link>
          </div>
        </div>
      )}

      {/* KPIs, Lojas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total de lojas"
          value={shops.total}
          hint={shops.groups_total ? `${shops.groups_total} grupo(s)` : undefined}
          icon={Store}
        />
        <StatCard
          label="Aguardando aprovação"
          value={shops.pending_approval}
          icon={Clock}
          iconClass="text-amber-600"
          valueClass={shops.pending_approval > 0 ? "text-amber-600" : "text-gray-900"}
        />
        <StatCard
          label="Grupos inadimplentes"
          value={shops.delinquent}
          icon={AlertTriangle}
          iconClass="text-red-600"
          valueClass={shops.delinquent > 0 ? "text-red-600" : "text-gray-900"}
        />
        <StatCard label="Grupos ativos (billing)" value={shops.active_billing} icon={CheckCircle2} valueClass="text-primary" />
      </div>

      {/* KPIs, Financeiro e Pedidos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label={`MRR ${cm.period}`} value={formatCurrency(cm.mrr)} icon={TrendingUp} valueClass="text-primary" />
        <StatCard
          label="A receber (total)"
          value={formatCurrency(billing.total_unpaid_amount)}
          icon={DollarSign}
          iconClass="text-amber-600"
          valueClass={billing.total_unpaid_amount > 0 ? "text-amber-600" : "text-gray-900"}
        />
        <StatCard label="Pedidos hoje" value={orders.today_count} icon={ShoppingBag} />
        <StatCard label="GMV do mês" value={formatCurrency(orders.this_month_gmv)} icon={BarChart3} />
      </div>

      {/* MRR Chart + Breakdown do mês */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="min-w-0 lg:col-span-2">
          <Panel title="Evolução do MRR: últimos 6 meses" icon={TrendingUp}>
            <div className="px-4 py-2">
              {billing.mrr_evolution.every((m) => m.amount === 0) ? (
                <div className="h-[220px] flex items-center justify-center">
                  <p className="text-sm text-muted-foreground">
                    Sem dados de faturamento ainda
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart
                    data={billing.mrr_evolution}
                    margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DD" />
                    <XAxis
                      dataKey="period"
                      tick={{ fontSize: 12, fill: "#666666" }}
                    />
                    <YAxis
                      width="auto"
                      tick={{ fontSize: 11, fill: "#666666" }}
                      tickFormatter={(v) =>
                        new Intl.NumberFormat("pt-BR", {
                          notation: "compact",
                          style: "currency",
                          currency: "BRL",
                        }).format(v)
                      }
                    />
                    <Tooltip content={<MrrTooltip />} />
                    <Bar dataKey="amount" fill="#009246" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>
        </div>

        <Panel title={`Cobranças ${cm.period}`} icon={DollarSign}>
          <div className="divide-y divide-[#E5E2DD] px-4 py-2">
            {monthCharges.map((row) => (
              <div key={row.label} className={rowClass}>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${row.dot}`} />
                  <span className="text-gray-700">{row.label}</span>
                  <span className="text-xs text-muted-foreground">({row.count})</span>
                </div>
                <span className={`font-semibold ${row.text}`}>{row.value}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Lojas por categoria + Tiers + Pedidos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel
          title="Lojas por categoria"
          icon={Store}
          action={
            <Link href="/super-admin/merchants" className="text-xs text-primary hover:underline">
              Ver todas
            </Link>
          }
        >
          <div className="px-4 py-2">
            {topCategories.length === 0 ? (
              <p className="py-2.5 text-sm text-muted-foreground">
                Nenhuma loja cadastrada
              </p>
            ) : (
              <div className="divide-y divide-[#E5E2DD]">
                {topCategories.map(([key, count]) => (
                  <div key={key} className={rowClass}>
                    <span className="text-gray-700">{CATEGORY_LABELS[key] ?? key}</span>
                    <span className="font-semibold text-gray-900">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Distribuição por tier" icon={DollarSign}>
          <div className="px-4 py-2">
            {tierEntries.length === 0 ? (
              <p className="py-2.5 text-sm text-muted-foreground">
                Sem cobranças no mês atual
              </p>
            ) : (
              <div className="divide-y divide-[#E5E2DD]">
                {tierEntries.map(([tier, count]) => (
                  <div key={tier} className={rowClass}>
                    <span className="text-gray-700">{tierLabels[tier] ?? tier}</span>
                    <span className="font-semibold text-gray-900">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Pedidos" icon={ShoppingBag}>
          <div className="divide-y divide-[#E5E2DD] px-4 py-2">
            {orderRows.map((row) => (
              <div key={row.label} className={rowClass}>
                <span className="text-muted-foreground">{row.label}</span>
                <span className={`font-semibold ${row.text}`}>{row.value}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
