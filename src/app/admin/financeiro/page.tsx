"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2,
  CreditCard,
  AlertTriangle,
  TrendingUp,
  Calendar,
  CheckCircle,
  Clock,
  ArrowLeft,
  Building2,
  ShieldAlert,
  Store,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useActiveShop } from "@/contexts/active-shop-context";
import { useBilling } from "./hooks/useBilling";
import BillingCard from "./components/billing-card";
import PaymentModal from "./components/payment-modal";
import { MonthlyCharge } from "./services/billingService";

function FinanceiroContent() {
  const { group } = useActiveShop();
  const { charges, summary, currentCharge, pendingCharges, loading, error, refetch } =
    useBilling();
  const [selectedCharge, setSelectedCharge] = useState<MonthlyCharge | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const handleViewPayment = (charge: MonthlyCharge) => {
    setSelectedCharge(charge);
    setIsPaymentModalOpen(true);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(value);
  };

  const breakdown = summary?.shops_breakdown ?? [];
  const consolidatedMonthRevenue = breakdown.reduce((acc, item) => acc + Number(item.revenue || 0), 0);
  const groupDisplayName = summary?.group_name || group?.name;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex flex-col items-center justify-center gap-4">
        <AlertTriangle className="h-10 w-10 text-red-500" />
        <p className="text-red-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link href="/admin" className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors">
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </Link>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">
                Financeiro{groupDisplayName ? ` · ${groupDisplayName}` : ""}
              </h1>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Alerta de inadimplência do grupo */}
        {summary?.is_delinquent && (
          <Card className="border-red-300 bg-red-50/60" data-testid="group-delinquency-banner">
            <CardContent className="pt-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 text-red-600 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-tomato font-semibold text-red-800">
                    Vendas suspensas em todas as lojas do grupo
                  </h3>
                  <p className="text-sm text-red-700 mt-1">
                    Há cobranças vencidas no grupo. Os catálogos continuam visíveis, mas novos pedidos ficam bloqueados em todas as unidades até a regularização.
                  </p>
                  {summary.delinquent_since && (
                    <p className="text-xs text-red-600 mt-2">
                      Suspenso desde:{" "}
                      {new Date(summary.delinquent_since).toLocaleDateString("pt-BR")}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Faixa consolidada do grupo */}
        <Card className="border-[#E5E2DD] bg-white">
          <CardContent className="pt-5 pb-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-tomato text-base font-semibold text-gray-900">
                    Cobrança consolidada do grupo{groupDisplayName ? ` (${groupDisplayName})` : ""}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    O faturamento de todas as unidades do grupo é somado em uma única mensalidade. A faixa gratuita de <strong>R$ 799,99/mês</strong> vale para o faturamento total consolidado do grupo.
                  </p>
                </div>
              </div>
              {breakdown.length > 0 && (
                <div className="shrink-0 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-4 py-2.5 text-left md:text-right">
                  <p className="text-xs text-muted-foreground">Faturamento do mês atual (grupo)</p>
                  <p className="text-xl font-bold text-gray-900">{formatCurrency(consolidatedMonthRevenue)}</p>
                </div>
              )}
            </div>

            {breakdown.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[#E5E2DD]">
                <p className="text-xs font-medium text-muted-foreground mb-2.5">
                  Detalhamento por loja no mês atual
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {breakdown.map((item) => (
                    <div
                      key={item.shop_id}
                      className="flex items-center justify-between gap-2 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-3 py-2 text-sm"
                    >
                      <span className="flex items-center gap-2 min-w-0 font-medium text-gray-800">
                        <Store className="h-4 w-4 text-primary shrink-0" />
                        <span className="truncate">{item.shop_name}</span>
                      </span>
                      <span className="font-semibold text-gray-900 shrink-0">
                        {formatCurrency(item.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cards de resumo */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg">
                  <CreditCard className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total de Cobranças</p>
                  <p className="text-2xl font-bold">{summary?.total_charges || 0}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg">
                  <Clock className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Pendentes</p>
                  <p className="text-2xl font-bold text-amber-600">
                    {summary?.pending_charges || 0}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Vencidas</p>
                  <p className="text-2xl font-bold text-red-600">
                    {summary?.overdue_charges || 0}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg">
                  <TrendingUp className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total Pendente</p>
                  <p className="text-2xl font-bold">
                    {formatCurrency(summary?.total_pending_amount || 0)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Cobrança atual */}
        {currentCharge && (
          <Card>
            <CardHeader>
              <CardTitle className="font-tomato flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Cobrança Atual
                <Badge
                  variant={
                    currentCharge.attributes.status === "paid"
                      ? "default"
                      : currentCharge.attributes.status === "overdue"
                      ? "destructive"
                      : "secondary"
                  }
                >
                  {currentCharge.attributes.status_description}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <BillingCard charge={currentCharge} onViewPayment={handleViewPayment} />
            </CardContent>
          </Card>
        )}

        {/* Histórico de cobranças */}
        <Card>
          <CardHeader>
            <CardTitle className="font-tomato flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Histórico de Cobranças
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="all" className="w-full">
              <TabsList className="mb-4 max-w-full overflow-x-auto flex-nowrap [&::-webkit-scrollbar]:hidden">
                <TabsTrigger value="all">
                  Todas ({charges.length})
                </TabsTrigger>
                <TabsTrigger value="pending">
                  Pendentes ({pendingCharges.length})
                </TabsTrigger>
                <TabsTrigger value="paid">
                  Pagas (
                  {charges.filter((c) => c.attributes.status === "paid").length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="all" className="space-y-3">
                {charges.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <CheckCircle className="h-12 w-12 mb-4" />
                    <p>Nenhuma cobrança encontrada</p>
                  </div>
                ) : (
                  charges.map((charge) => (
                    <BillingCard
                      key={charge.id}
                      charge={charge}
                      onViewPayment={handleViewPayment}
                    />
                  ))
                )}
              </TabsContent>

              <TabsContent value="pending" className="space-y-3">
                {pendingCharges.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <CheckCircle className="h-12 w-12 mb-4" />
                    <p>Nenhuma cobrança pendente</p>
                  </div>
                ) : (
                  pendingCharges.map((charge) => (
                    <BillingCard
                      key={charge.id}
                      charge={charge}
                      onViewPayment={handleViewPayment}
                    />
                  ))
                )}
              </TabsContent>

              <TabsContent value="paid" className="space-y-3">
                {charges.filter((c) => c.attributes.status === "paid").length ===
                0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <CreditCard className="h-12 w-12 mb-4" />
                    <p>Nenhuma cobrança paga</p>
                  </div>
                ) : (
                  charges
                    .filter((c) => c.attributes.status === "paid")
                    .map((charge) => (
                      <BillingCard
                        key={charge.id}
                        charge={charge}
                        onViewPayment={handleViewPayment}
                      />
                    ))
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {/* Modal de pagamento */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedCharge(null);
          refetch();
        }}
        charge={selectedCharge}
      />
    </div>
  );
}

export default function FinanceiroPage() {
  const { isMaster, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isMaster) {
    return (
      <div className="min-h-screen bg-[#FAF9F7]">
        <div className="bg-white border-b border-[#E5E2DD]">
          <div className="max-w-[1920px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
            <Link href="/admin" className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900">
              <ArrowLeft className="w-5 h-5" />
              <span className="text-sm font-medium hidden sm:block">Voltar</span>
            </Link>
            <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
            <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">Financeiro</h1>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="font-tomato text-lg font-bold text-gray-900">Acesso restrito ao Proprietário</h2>
          <p className="text-sm text-muted-foreground">
            Apenas o proprietário Master do grupo pode visualizar faturamento consolidado e mensalidades.
          </p>
          <Button asChild variant="outline">
            <Link href="/admin">Voltar ao painel</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <FinanceiroContent />;
}
