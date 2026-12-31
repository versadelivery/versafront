"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, AlertTriangle, ShieldAlert, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { ReferralLinkCard } from "./components/referral-link-card";
import { CommissionSummaryCards } from "./components/commission-summary-cards";
import { ReferralsTable } from "./components/referrals-table";
import { CommissionsTable } from "./components/commissions-table";
import { ResellerConfigForm } from "./components/reseller-config-form";
import { useReferrals, useCommissionSummary } from "./hooks/useReseller";
import { PayoutsTable } from "./components/payouts-table";

function IndicacoesContent() {
  const { data: referralsData, isLoading, error } = useReferrals();
  const { data: summary, isLoading: summaryLoading } = useCommissionSummary();

  if (isLoading || summaryLoading) {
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
        <p className="text-red-500">Erro ao carregar dados de indicações</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6">
          <h1 className="text-2xl font-bold">Programa de Indicações</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Indique outros lojistas e ganhe 12% de comissão sobre as mensalidades pagas.
          </p>
        </div>
      </div>

      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {referralsData && (
          <ReferralLinkCard
            referralCode={referralsData.referral_code}
            referralLink={referralsData.referral_link}
          />
        )}

        {summary && <CommissionSummaryCards summary={summary} />}

        <Tabs defaultValue="indicados">
          <TabsList className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-fit">
            <TabsTrigger value="indicados" className="py-3 text-base sm:py-1 sm:text-sm">Lojas indicadas</TabsTrigger>
            <TabsTrigger value="comissoes" className="py-3 text-base sm:py-1 sm:text-sm">Comissões</TabsTrigger>
            <TabsTrigger value="repasses" className="py-3 text-base sm:py-1 sm:text-sm">Repasses</TabsTrigger>
            <TabsTrigger value="dados" className="py-3 text-base sm:py-1 sm:text-sm">Dados de recebimento</TabsTrigger>
          </TabsList>

          <TabsContent value="indicados" className="mt-4 bg-white rounded-lg border border-[#E5E2DD] p-4">
            <ReferralsTable referrals={referralsData?.referrals ?? []} />
          </TabsContent>

          <TabsContent value="comissoes" className="mt-4 bg-white rounded-lg border border-[#E5E2DD] p-4">
            <CommissionsTable />
          </TabsContent>

          <TabsContent value="repasses" className="mt-4 bg-white rounded-lg border border-[#E5E2DD] p-4">
            <PayoutsTable />
          </TabsContent>

          <TabsContent value="dados" className="mt-4 bg-white rounded-lg border border-[#E5E2DD] p-4">
            <ResellerConfigForm />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default function IndicacoesPage() {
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
            <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">Programa de Indicações</h1>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="font-tomato text-lg font-bold text-gray-900">Acesso restrito ao Proprietário</h2>
          <p className="text-sm text-muted-foreground">
            Apenas o proprietário Master do grupo pode acessar o Programa de Indicações e Comissões.
          </p>
          <Button asChild variant="outline">
            <Link href="/admin">Voltar ao painel</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <IndicacoesContent />;
}
