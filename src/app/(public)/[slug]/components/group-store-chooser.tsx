"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  ChevronRight,
  Clock,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Store,
  Truck,
  X,
} from "lucide-react";
import {
  fetchNearestShops,
  type NearestShopResult,
  type PublicGroupResponse,
  type PublishedGroupShop,
} from "@/services/public-group-service";
import type { GeoPlace } from "@/services/geocoding-service";
import { AddressSearchInput } from "@/components/map/address-search-input";
import PublicLoading from "@/components/public-loading";
import { Button } from "@/components/ui/button";
import { formatPrice } from "../format-price";
import {
  clearGroupCarts,
  clearPrefillAddress,
  findGroupCartConflict,
  resolveValidLastShop,
  savePrefillAddress,
  setLastShopForGroup,
  storePath,
} from "@/lib/store-path";
import { SwitchShopDialog } from "./switch-shop-dialog";
import favicon from "@/public/logo/favicon.svg";
import logoInlineBlack from "@/public/logo/logo-inline-black.svg";

interface GroupStoreChooserProps {
  groupData: PublicGroupResponse;
  forceChooser?: boolean;
}

interface PendingSwitchState {
  targetShop: PublishedGroupShop;
  existingShopName: string;
  itemCount: number;
}

function formatDistanceKm(distanceKm: number | null): string | null {
  if (distanceKm === null || distanceKm === undefined || Number.isNaN(distanceKm)) return null;
  return `${distanceKm.toFixed(1).replace(".", ",")} km`;
}

function formatDeliveryFeeBadge(nearest: NearestShopResult): {
  label: string;
  tone: "default" | "free" | "warning";
} {
  if (nearest.out_of_range) {
    return { label: "Fora da área", tone: "warning" };
  }
  if (nearest.delivery_fee !== null && nearest.delivery_fee !== undefined) {
    if (nearest.delivery_fee === 0) {
      return { label: "Entrega grátis", tone: "free" };
    }
    return { label: `Entrega ${formatPrice(nearest.delivery_fee)}`, tone: "default" };
  }
  if (nearest.delivery_fee_kind === "per_neighborhood") {
    return { label: "Por bairro", tone: "default" };
  }
  if (nearest.delivery_fee_kind === "to_be_agreed") {
    return { label: "A combinar", tone: "default" };
  }
  if (nearest.delivery_fee_kind === "per_km") {
    return { label: "Por distância", tone: "default" };
  }
  return { label: "A combinar", tone: "default" };
}

export default function GroupStoreChooser({
  groupData,
  forceChooser = false,
}: GroupStoreChooserProps) {
  const router = useRouter();
  const { group, published_shops: publishedShops } = groupData;

  const [checkingLastShop, setCheckingLastShop] = useState(!forceChooser);
  const [addressQuery, setAddressQuery] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<GeoPlace | null>(null);
  const [nearestResults, setNearestResults] = useState<NearestShopResult[] | null>(null);
  const [isLoadingNearest, setIsLoadingNearest] = useState(false);
  const [nearestError, setNearestError] = useState<string | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitchState | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<number, boolean>>({});

  // Lembrar última loja escolhida no dispositivo (se ainda estiver publicada e não houver ?escolher=1)
  useEffect(() => {
    if (forceChooser) {
      setCheckingLastShop(false);
      return;
    }

    const publishedSlugs = publishedShops.map((shop) => shop.slug);
    const lastShopSlug = resolveValidLastShop(group.slug, publishedSlugs);
    if (lastShopSlug) {
      router.replace(storePath(group.slug, lastShopSlug, true));
      return;
    }

    setCheckingLastShop(false);
  }, [forceChooser, group.slug, publishedShops, router]);

  const nearestByShopId = useMemo(() => {
    const map = new Map<number, NearestShopResult>();
    if (nearestResults) {
      nearestResults.forEach((entry) => map.set(entry.id, entry));
    }
    return map;
  }, [nearestResults]);

  // Quando o cliente informa o endereço, exibe a lista ordenada pela proximidade sem esconder nenhuma loja
  const displayedShops = useMemo(() => {
    if (!nearestResults) return publishedShops;

    const shopById = new Map(publishedShops.map((s) => [s.id, s]));
    const ordered: PublishedGroupShop[] = [];

    nearestResults.forEach((entry) => {
      const match = shopById.get(entry.id);
      if (match) {
        ordered.push(match);
        shopById.delete(entry.id);
      }
    });

    shopById.forEach((remaining) => ordered.push(remaining));
    return ordered;
  }, [publishedShops, nearestResults]);

  const runNearestSearch = async (place: GeoPlace) => {
    setSelectedPlace(place);
    setNearestError(null);
    setIsLoadingNearest(true);

    // Guarda endereço na sessão para pré-preencher automaticamente no checkout sem exigir cadastro
    savePrefillAddress(group.slug, {
      label: place.label,
      street: place.street,
      road: place.road,
      house_number: place.house_number,
      neighborhood: place.neighborhood,
      city: place.city,
      state: place.state,
      latitude: place.latitude,
      longitude: place.longitude,
    });

    try {
      const response = await fetchNearestShops(group.slug, place.latitude, place.longitude);
      setNearestResults(response.shops ?? []);
    } catch {
      setNearestResults(null);
      setNearestError("Não foi possível calcular a distância das lojas agora. Você ainda pode escolher qualquer loja acima.");
    } finally {
      setIsLoadingNearest(false);
    }
  };

  const handleClearAddress = () => {
    setAddressQuery("");
    setSelectedPlace(null);
    setNearestResults(null);
    setNearestError(null);
    clearPrefillAddress(group.slug);
  };

  const navigateToShop = (shop: PublishedGroupShop) => {
    setLastShopForGroup(group.slug, shop.slug);
    router.push(storePath(group.slug, shop.slug, true));
  };

  const handleSelectShop = (shop: PublishedGroupShop) => {
    const conflict = findGroupCartConflict(group.slug, shop.slug);
    if (conflict.hasConflict) {
      const existingShop = publishedShops.find((s) => s.slug === conflict.existingShopSlug);
      setPendingSwitch({
        targetShop: shop,
        existingShopName: existingShop?.name || conflict.existingShopSlug || "outra loja",
        itemCount: conflict.itemCount,
      });
      return;
    }

    navigateToShop(shop);
  };

  const handleConfirmSwitch = () => {
    if (!pendingSwitch) return;
    const { targetShop } = pendingSwitch;
    clearGroupCarts(group.slug);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("cart-updated"));
    }
    setPendingSwitch(null);
    navigateToShop(targetShop);
  };

  if (checkingLastShop) {
    return <PublicLoading />;
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 w-full bg-white border-b border-[#E5E2DD]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="md:hidden flex-shrink-0">
                <Image src={favicon} alt="VersaDelivery" width={72} height={72} priority />
              </div>
              <div className="hidden md:block flex-shrink-0">
                <Image src={logoInlineBlack} alt="VersaDelivery" width={160} height={48} priority />
              </div>
            </div>
            <span className="text-sm font-semibold text-gray-700 truncate">{group.name}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="mb-6 sm:mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1.5">
            {group.name}
          </p>
          <h1
            className="font-tomato text-2xl sm:text-3xl font-bold text-gray-900 leading-tight"
            data-testid="store-chooser-title"
          >
            Escolha a loja da sua preferência.
          </h1>
          <p className="text-sm text-gray-500 mt-1.5">
            Selecione uma das {publishedShops.length} unidades disponíveis para ver o cardápio e fazer seu pedido.
          </p>
        </div>

        {/* Lista de lojas publicadas */}
        <div className="space-y-3" data-testid="store-chooser-list">
          {displayedShops.map((shop) => {
            const nearestInfo = nearestByShopId.get(shop.id) ?? null;
            const isNearest = Boolean(nearestInfo?.nearest);
            const isOpen = nearestInfo ? nearestInfo.is_open_now : shop.is_open_now;
            const distanceLabel = nearestInfo ? formatDistanceKm(nearestInfo.distance_km) : null;
            const feeBadge = nearestInfo ? formatDeliveryFeeBadge(nearestInfo) : null;

            return (
              <button
                key={shop.id}
                type="button"
                onClick={() => handleSelectShop(shop)}
                data-testid={`shop-card-${shop.slug}`}
                className={[
                  "w-full text-left rounded-xl bg-white p-4 sm:p-5 transition-all duration-150 cursor-pointer group",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  isNearest
                    ? "border-2 border-primary shadow-sm ring-1 ring-primary/15"
                    : "border border-[#E5E2DD] hover:border-gray-400 hover:shadow-sm",
                ].join(" ")}
              >
                <div className="flex items-start gap-3.5 sm:gap-4">
                  {/* Avatar / Logo da loja */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg border border-[#E5E2DD] bg-[#FAF9F7] overflow-hidden flex-shrink-0 flex items-center justify-center">
                    {shop.image_url && !failedImageIds[shop.id] ? (
                      <img
                        src={shop.image_url}
                        alt={shop.name}
                        className="w-full h-full object-cover"
                        onError={() =>
                          setFailedImageIds((prev) =>
                            prev[shop.id] ? prev : { ...prev, [shop.id]: true }
                          )
                        }
                      />
                    ) : (
                      <Store className="w-6 h-6 text-gray-400" />
                    )}
                  </div>

                  {/* Informações da loja */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-tomato text-base sm:text-lg font-bold text-gray-900 leading-snug">
                        {shop.name}
                      </h2>

                      {isNearest && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white"
                          data-testid="nearest-shop-badge"
                        >
                          <Navigation className="w-3 h-3" />
                          Mais perto de você
                        </span>
                      )}

                      <span
                        className={[
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold border",
                          isOpen
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-700 border-red-200",
                        ].join(" ")}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isOpen ? "bg-emerald-500" : "bg-red-500"
                          }`}
                        />
                        {isOpen ? "Aberta agora" : "Fechada agora"}
                      </span>
                    </div>

                    {shop.address && (
                      <p className="mt-1.5 flex items-start gap-1.5 text-sm text-gray-600">
                        <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0 mt-0.5" />
                        <span className="leading-snug">{shop.address}</span>
                      </p>
                    )}

                    {/* Distância e taxa estimada quando o cliente informou o endereço */}
                    {nearestInfo && (
                      <div className="mt-3 pt-3 border-t border-[#E5E2DD] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
                        {distanceLabel ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-gray-800">
                            <Route className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                            {distanceLabel}
                            {nearestInfo.duration_minutes ? (
                              <span className="text-gray-500 font-normal">
                                · ~{nearestInfo.duration_minutes} min
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-gray-500">
                            <Route className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                            Distância não informada
                          </span>
                        )}

                        {feeBadge && (
                          <span
                            className={[
                              "inline-flex items-center gap-1.5 font-medium",
                              feeBadge.tone === "free"
                                ? "text-emerald-700"
                                : feeBadge.tone === "warning"
                                  ? "text-amber-700"
                                  : "text-gray-700",
                            ].join(" ")}
                          >
                            <Truck className="w-3.5 h-3.5 flex-shrink-0" />
                            {feeBadge.label}
                          </span>
                        )}
                      </div>
                    )}

                    {!nearestInfo && shop.estimated_delivery_time ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-gray-500">
                        <Clock className="w-3.5 h-3.5" />
                        Tempo estimado: {shop.estimated_delivery_time} min
                      </p>
                    ) : null}
                  </div>

                  {/* Seta de ação */}
                  <div className="self-center flex-shrink-0 text-gray-400 group-hover:text-primary transition-colors">
                    <ChevronRight className="w-5 h-5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bloco opcional: descobrir loja mais perto sem cadastro */}
        <section
          className="mt-8 rounded-xl bg-white border border-[#E5E2DD] p-5 sm:p-6"
          data-testid="nearest-shop-finder"
        >
          <div className="flex items-start gap-3 mb-3">
            <div className="w-9 h-9 rounded-lg bg-[#FAF9F7] border border-[#E5E2DD] flex items-center justify-center flex-shrink-0">
              <Navigation className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h2 className="font-tomato text-base sm:text-lg font-bold text-gray-900">
                Quer saber qual loja é mais perto de você?
              </h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Informe seu endereço para consultar a distância e a taxa de entrega. Não precisa fazer cadastro.
              </p>
            </div>
          </div>

          <AddressSearchInput
            id="chooserAddressSearch"
            groupSlug={group.slug}
            value={addressQuery}
            onValueChange={setAddressQuery}
            onSelect={runNearestSearch}
            placeholder="Coloque seu endereço aqui"
            emptyStateMessage="Nenhum endereço encontrado. Tente incluir a rua, o bairro e a cidade."
          />

          {selectedPlace && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-[#FAF9F7] border border-[#E5E2DD] px-3 py-2 text-xs text-gray-600">
              <span className="truncate">
                <strong className="text-gray-800">Endereço consultado:</strong> {selectedPlace.label}
              </span>
              <button
                type="button"
                onClick={handleClearAddress}
                className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-900 font-medium flex-shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Limpar
              </button>
            </div>
          )}

          {isLoadingNearest && (
            <div className="mt-3 flex items-center gap-2 text-sm text-gray-600">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              Calculando a loja mais próxima de você...
            </div>
          )}

          {nearestError && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
              <span>{nearestError}</span>
              {selectedPlace && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => runNearestSearch(selectedPlace)}
                  className="h-8 border-amber-300 bg-white text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  Tentar novamente
                </Button>
              )}
            </div>
          )}
        </section>
      </main>

      <SwitchShopDialog
        open={Boolean(pendingSwitch)}
        onOpenChange={(open) => {
          if (!open) setPendingSwitch(null);
        }}
        currentShopName={pendingSwitch?.existingShopName || ""}
        targetShopName={pendingSwitch?.targetShop.name}
        itemCount={pendingSwitch?.itemCount || 0}
        onConfirm={handleConfirmSwitch}
      />
    </div>
  );
}
