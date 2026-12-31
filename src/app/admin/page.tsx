"use client";

import { AdminBanner } from "@/components/admin/admin-banner";
import { UrlCard } from "@/components/admin/url-card";
import { AdminDashboardCard } from "@/components/admin/card";
import { dashboardCards } from "./utils";
import bannerImg from "../../../public/img/admin-banner-default.jpg";
import { useShop } from "@/hooks/use-shop";
import { useAuth } from "@/hooks/use-auth";
import { useActiveShop } from "@/contexts/active-shop-context";
import { hasPermission, isMaster as checkIsMaster } from "@/lib/permissions";
import { buildStoreLinks } from "@/components/admin/branches/branch-utils";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Info } from "lucide-react";
import Link from "next/link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useState } from "react";
import { useSchedule, WeekSchedule } from "@/app/admin/settings/general/hooks/useSchedule";
import { DEFAULT_BILLING_TIERS, formatTierAmount, formatTierRevenue } from "@/services/billing-tiers";

export default function AdminDashboard() {
  const { shop, isLoading } = useShop();
  const { user } = useAuth();
  const { activeShopId, group, publishedShopsCount } = useActiveShop();
  const { schedule, loading: loadingSchedule, isUpdating: isUpdatingSchedule, updateSchedule } = useSchedule();
  const [isToggling, setIsToggling] = useState(false);

  const master = checkIsMaster(user);
  const visibleCards = dashboardCards.filter((card) => {
    if (card.masterOnly && !master) return false;
    if (card.permission && !hasPermission(user, card.permission, activeShopId)) return false;
    return true;
  });

  const shopDomain =
    process.env.NEXT_PUBLIC_SHOP_DOMAIN ||
    (typeof window !== "undefined" ? window.location.origin : "");

  const storeLinks = buildStoreLinks({
    origin: shopDomain,
    groupSlug: shop?.group_slug ?? group?.slug,
    shopSlug: shop?.slug,
    publishedShopsCount: shop?.published_shops_count ?? publishedShopsCount,
  });

  const isDelinquent = Boolean(shop?.billing_delinquent || group?.billing_delinquent);

  const dayKeys = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday'
  ] as const;

  const todayKey = dayKeys[new Date().getDay()] as keyof WeekSchedule;
  const yesterdayKey = dayKeys[(new Date().getDay() + 6) % 7] as keyof WeekSchedule;
  const todaySchedule = schedule ? schedule[todayKey] : null;
  const yesterdaySchedule = schedule ? schedule[yesterdayKey] : null;
  const isActiveToday = !!(todaySchedule && todaySchedule.active);

  // Calcular se a loja está aberta agora baseado no horário (aproximação para o admin)
  const isWithinHours = () => {
    // Pegar horário de Brasília para consistência com o backend
    const now = new Date();
    const brasiliaTime = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const currentMinutes = brasiliaTime.getHours() * 60 + brasiliaTime.getMinutes();

    // Verifica o horário de hoje
    if (todaySchedule && todaySchedule.active) {
      const [openH, openM] = todaySchedule.open.split(':').map(Number);
      const [closeH, closeM] = todaySchedule.close.split(':').map(Number);
      const openMinutes = openH * 60 + openM;
      const closeMinutes = closeH * 60 + closeM;
      if (closeMinutes < openMinutes) {
        if (currentMinutes >= openMinutes) return true;
      } else {
        if (currentMinutes >= openMinutes && currentMinutes <= closeMinutes) return true;
      }
    }

    // Verifica se o horário de ontem cruzava meia-noite e ainda estamos dentro
    if (yesterdaySchedule && yesterdaySchedule.active) {
      const [yOpenH, yOpenM] = yesterdaySchedule.open.split(':').map(Number);
      const [yCloseH, yCloseM] = yesterdaySchedule.close.split(':').map(Number);
      const yOpenMinutes = yOpenH * 60 + yOpenM;
      const yCloseMinutes = yCloseH * 60 + yCloseM;
      if (yCloseMinutes < yOpenMinutes && currentMinutes <= yCloseMinutes) {
        return true;
      }
    }

    return false;
  };

  // O status do servidor é a fonte de verdade usada para aceitar pedidos.
  // O cálculo local fica apenas como fallback enquanto a loja ainda carrega.
  const isReallyOpenNow = shop?.shop_status?.is_open ?? isWithinHours();

  const toggleTodayOpen = async () => {
    if (!schedule) return;
    setIsToggling(true);
    try {
      const newSchedule = {
        ...schedule,
        [todayKey]: { ...schedule[todayKey], active: !isActiveToday }
      };
      await updateSchedule(newSchedule);
    } catch (err) {
      console.error('Erro ao atualizar status da loja', err);
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <>
      <AdminBanner bannerImg={bannerImg}>
        {/* Overlay control placed over the banner for stronger visual hierarchy */}
        <div className="absolute right-6 top-6 z-30 flex flex-col items-end gap-2">
          <div className="bg-background/80 backdrop-blur-sm rounded-lg p-3 shadow-md border border-border flex items-center gap-3">
            <div className="min-w-[120px]">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isReallyOpenNow ? 'bg-green-500' : isActiveToday ? 'bg-orange-500' : 'bg-red-500'}`} />
                <p className="text-sm font-semibold">
                  {loadingSchedule || !schedule
                    ? 'Carregando...'
                    : isReallyOpenNow
                      ? 'Aberta agora'
                      : isActiveToday
                        ? 'Fechada (fora do horário)'
                        : 'Fechada hoje'}
                </p>
              </div>
              {!loadingSchedule && (todaySchedule || (isReallyOpenNow && yesterdaySchedule)) && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {(() => {
                    if (isReallyOpenNow && !isActiveToday && yesterdaySchedule?.active) {
                      return `${yesterdaySchedule.open} às ${yesterdaySchedule.close}`;
                    }
                    if (isReallyOpenNow && isActiveToday && todaySchedule) {
                      const now = new Date();
                      const brasiliaTime = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
                      const currentMinutes = brasiliaTime.getHours() * 60 + brasiliaTime.getMinutes();
                      const [openH, openM] = todaySchedule.open.split(':').map(Number);
                      if (currentMinutes < openH * 60 + openM && yesterdaySchedule?.active) {
                        return `${yesterdaySchedule.open} às ${yesterdaySchedule.close}`;
                      }
                      return `${todaySchedule.open} às ${todaySchedule.close}`;
                    }
                    if (isActiveToday && todaySchedule) return `${todaySchedule.open} às ${todaySchedule.close}`;
                    return 'Dia desativado';
                  })()}
                </p>
              )}
            </div>
            <Button
              size="sm"
              variant={isActiveToday ? 'destructive' : 'default'}
              className={isActiveToday ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
              onClick={toggleTodayOpen}
              disabled={loadingSchedule || isUpdatingSchedule || isToggling}
            >
              {isToggling || isUpdatingSchedule ? '...' : isActiveToday ? 'Desativar Hoje' : 'Ativar Hoje'}
            </Button>
          </div>
          {master && shop?.billing_status && (
            <div className="bg-background/80 backdrop-blur-sm rounded-lg px-3 py-2 shadow-md border border-border flex items-center gap-1 text-xs text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: shop.billing_status.color }}
                aria-hidden="true"
              />
              Faixa{(shop.published_shops_count ?? publishedShopsCount) > 1 ? " (grupo)" : ""}: <span className="font-medium text-foreground">{shop.billing_status.name}</span>
              {' - '}
              {shop.billing_status.amount === 0
                ? 'Grátis'
                : `R$ ${shop.billing_status.amount}/mês`}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Ver tabela de faixas de preço"
                    className="ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" align="end" className="bg-background text-foreground border border-border p-3 shadow-lg">
                  <div className="w-[280px]">
                    <p className="font-semibold text-sm mb-1">Faixas de mensalidade (grupo)</p>
                    <p className="text-[11px] text-muted-foreground mb-2">
                      Soma o faturamento de todas as lojas do grupo (faixa grátis até R$ 799,99).
                    </p>
                    <div className="space-y-1.5">
                      {(shop.billing_tiers || DEFAULT_BILLING_TIERS).map((tier) => (
                        <div key={tier.key} className="grid grid-cols-[64px_1fr_auto] gap-2 text-[11px] items-center">
                          <span className="font-medium">{tier.name}</span>
                          <span className="text-muted-foreground">{formatTierRevenue(tier)}</span>
                          <span className="font-medium whitespace-nowrap">{formatTierAmount(tier.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </AdminBanner>
      <div className="max-w-2xl mx-auto px-4 -mt-10 z-20 relative border-none space-y-3">
        <UrlCard
          links={storeLinks}
          url={shop?.slug ? `${shopDomain}/${shop.slug}` : ""}
          isLoading={isLoading}
        />
        {isDelinquent && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 flex items-start justify-between gap-3 text-sm text-red-800">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Vendas suspensas em todas as lojas do grupo</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Há faturas em atraso. Regularize no Financeiro para voltar a receber pedidos.
                </p>
              </div>
            </div>
            {master && (
              <Link href="/admin/financeiro" className="text-xs font-semibold text-red-700 underline shrink-0">
                Ver cobranças
              </Link>
            )}
          </div>
        )}
      </div>
      <div className="max-w-full mx-auto py-6 px-2 sm:px-6">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {visibleCards.map((card, index) => (
            <div key={card.id ?? index}>
              <AdminDashboardCard {...card} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
