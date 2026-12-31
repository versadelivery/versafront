"use client";

import { Button } from "@/components/ui/button";
import { Building2, Check, ChevronDown, LogOut, MapPin, Store, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useActiveShop } from "@/contexts/active-shop-context";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useShop } from "@/hooks/use-shop";
import Image from "next/image";
import logo_inline from "@/public/logo/logo-inline-black.svg";
import favicon from "@/public/logo/favicon.svg";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useAdminActionCable, AdminOrderData } from "@/lib/admin-cable";
import { useRestaurantSounds } from "@/hooks/use-restaurant-sounds";
import { SoundSettings } from "@/components/admin/sound-settings";
import { CommandMenu } from "@/components/admin/command-menu";
import { BranchStatusBadge } from "@/components/admin/branches/branch-status-badge";
import { fixImageUrl } from "@/utils/image-url";
import { toast } from "sonner";

export function Header() {
  const router = useRouter();
  const { logout } = useAuth();
  const { activeShopId, activeShop, accessibleShops, group, isMaster, switchShop } = useActiveShop();
  const { shop } = useShop();
  const { subscribeToAdminOrders } = useAdminActionCable();
  const { newOrder, updateSettings } = useRestaurantSounds();
  const seenOrderIdsRef = useRef<Set<string>>(new Set());

  const activeShopName = shop?.name || activeShop?.name || "";
  const activeShopAddress = shop?.address || activeShop?.address || "";
  const activeShopStatusInput = {
    status: shop?.status ?? activeShop?.status,
    approved: shop?.approved ?? activeShop?.approved,
    blocked: activeShop?.blocked,
  };
  const showShopSelector = accessibleShops.length >= 2 || isMaster;

  const handleSignOut = async () => {
    await logout();
  };

  // Reseta pedidos vistos ao alternar de unidade para evitar colisões entre filiais
  useEffect(() => {
    seenOrderIdsRef.current.clear();
  }, [activeShopId]);

  useEffect(() => {
    // Sem lista inicial: o cabeçalho só precisa saber quando chega um pedido novo. "Novo" = recebido, ainda não
    // visto e criado há poucos minutos (um pedido antigo que só foi atualizado não toca o som).
    const FRESH_ORDER_MS = 3 * 60 * 1000;
    const unsubscribe = subscribeToAdminOrders((socketOrders: AdminOrderData[]) => {
      try {
        const freshOrders: AdminOrderData[] = [];
        socketOrders.forEach((o) => {
          const isFresh = Date.now() - new Date(o.attributes.created_at).getTime() < FRESH_ORDER_MS;
          if (!seenOrderIdsRef.current.has(o.id) && o.attributes.status === 'received' && isFresh) {
            freshOrders.push(o);
          }
          seenOrderIdsRef.current.add(o.id);
        });

        if (freshOrders.length > 0) {
          newOrder();
          const unitName = freshOrders[0]?.attributes?.shop?.data?.attributes?.name || activeShopName;
          const label =
            freshOrders.length === 1
              ? `Novo pedido #${freshOrders[0].id}${unitName ? ` · ${unitName}` : ""}`
              : `${freshOrders.length} novos pedidos${unitName ? ` · ${unitName}` : ""}`;
          toast.info(label, {
            description: unitName ? `Unidade ativa: ${unitName}` : undefined,
          });
        }
      } catch (err) {
        console.warn('Header WS sound handler error:', err);
      }
    }, undefined, { initialData: false });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [subscribeToAdminOrders, newOrder, activeShopName]);

  return (
    <header className="bg-white border-b border-[#E5E2DD]">
      <div className="w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-18 gap-3">
          <div className="flex items-center gap-4 shrink-0">
            <Link href="/admin" className="md:hidden">
              <Image src={favicon} alt="Logo" width={40} height={40} />
            </Link>
            <Link href="/admin" className="hidden md:block">
              <Image src={logo_inline} alt="Logo" width={190} height={60} />
            </Link>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <CommandMenu />
            <div className="hidden md:block">
              <SoundSettings onSettingsChange={updateSettings} />
            </div>
            <div className="h-7 w-px bg-[#E5E2DD] hidden md:block" />

            {showShopSelector ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-testid="shop-switcher-trigger"
                    className="flex items-center gap-2.5 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] hover:bg-[#F0EFEB] px-2.5 py-1.5 text-left transition-colors cursor-pointer max-w-[240px] sm:max-w-[300px]"
                  >
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={fixImageUrl(shop?.image_url) || ''} />
                      <AvatarFallback className="bg-white text-muted-foreground">
                        <Store className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {activeShopName || "Selecionar loja"}
                        </p>
                        {activeShopStatusInput.status && activeShopStatusInput.status !== "published" && (
                          <BranchStatusBadge
                            shop={activeShopStatusInput}
                            className="hidden sm:inline-flex text-[10px] px-1.5 py-0"
                          />
                        )}
                      </div>
                      {activeShopAddress ? (
                        <p className="text-xs text-muted-foreground truncate hidden sm:block">
                          {activeShopAddress}
                        </p>
                      ) : group?.name && group.name !== activeShopName ? (
                        <p className="text-xs text-muted-foreground truncate hidden sm:block">
                          {group.name}
                        </p>
                      ) : null}
                    </div>
                    <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-80 bg-white border-[#E5E2DD]">
                  <DropdownMenuLabel className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-gray-900">
                      {group?.name || "Unidades"}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground shrink-0">
                      {accessibleShops.length} {accessibleShops.length === 1 ? "loja" : "lojas"}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <div className="max-h-72 overflow-y-auto">
                    {accessibleShops.map((unit) => {
                      const isCurrent = unit.id === activeShopId;
                      const unavailable = !unit.approved || Boolean(unit.blocked);
                      return (
                        <DropdownMenuItem
                          key={unit.id}
                          data-testid={`shop-switcher-item-${unit.id}`}
                          disabled={unavailable}
                          onSelect={() => {
                            if (!isCurrent) switchShop(unit.id);
                          }}
                          className="flex items-start gap-2.5 py-2.5 px-2.5 cursor-pointer"
                        >
                          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                            {isCurrent ? (
                              <Check className="h-4 w-4 text-primary" />
                            ) : (
                              <Store className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-gray-900 truncate">
                                {unit.name}
                              </span>
                              <BranchStatusBadge shop={unit} className="text-[10px] px-1.5 py-0" />
                            </div>
                            {unit.address && (
                              <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                                <MapPin className="h-3 w-3 shrink-0" />
                                <span className="truncate">{unit.address}</span>
                              </p>
                            )}
                          </div>
                        </DropdownMenuItem>
                      );
                    })}
                  </div>
                  {isMaster && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => router.push("/admin/settings/branches")}
                        className="flex items-center gap-2 py-2.5 px-2.5 font-medium text-primary cursor-pointer"
                      >
                        <Building2 className="h-4 w-4" />
                        Gerenciar filiais
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={fixImageUrl(shop?.image_url) || ''} />
                  <AvatarFallback className="bg-[#F0EFEB] text-muted-foreground">
                    <User className="h-5 w-5" />
                  </AvatarFallback>
                </Avatar>
                <div className="hidden md:block">
                  <p className="text-sm font-semibold text-gray-900">{activeShopName}</p>
                  <p className="text-sm text-muted-foreground truncate max-w-[220px]">{activeShopAddress}</p>
                </div>
              </div>
            )}

            <Button
              variant="outline"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sair"
              className="h-10 w-10 shrink-0 rounded-md border-[#E5E2DD] text-muted-foreground hover:text-destructive hover:border-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="h-4.5 w-4.5" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
