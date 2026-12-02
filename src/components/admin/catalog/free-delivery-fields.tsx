"use client";

import { useState } from "react";
import Link from "next/link";
import { Truck, Info, Check, MapPin, AlertCircle, ChevronDown } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useDelivery } from "@/hooks/use-delivery";
import { formatKmValue, type FreeDeliveryScope } from "@/lib/free-delivery";

interface FreeDeliveryFieldsProps {
  enabled: boolean;
  scope: FreeDeliveryScope;
  maxDistanceKm: string;
  neighborhoodIds: string[];
  error?: string;
  onEnabledChange: (enabled: boolean) => void;
  onScopeChange: (scope: FreeDeliveryScope) => void;
  onMaxDistanceKmChange: (value: string) => void;
  onNeighborhoodIdsChange: (ids: string[]) => void;
}

const formatMoney = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function maskKmInput(raw: string): string {
  const cleaned = raw.replace(/[^\d,.]/g, "").replace(".", ",");
  const [whole = "", decimals] = cleaned.split(",");
  return `${whole.slice(0, 4)}${decimals !== undefined ? `,${decimals.slice(0, 2)}` : ""}`;
}

export function FreeDeliveryFields({
  enabled,
  scope,
  maxDistanceKm,
  neighborhoodIds,
  error,
  onEnabledChange,
  onScopeChange,
  onMaxDistanceKmChange,
  onNeighborhoodIdsChange,
}: FreeDeliveryFieldsProps) {
  const { deliveryConfig, neighborhoods, isLoading } = useDelivery();
  const [expanded, setExpanded] = useState(true);
  const kind = deliveryConfig?.delivery_fee_kind ?? "to_be_agreed";
  const isToBeAgreed = kind === "to_be_agreed";
  const isFixed = kind === "fixed";
  const isPerNeighborhood = kind === "per_neighborhood";
  const isPerKm = kind === "per_km";

  const effectiveScope: FreeDeliveryScope = isFixed
    ? "all_areas"
    : isPerNeighborhood && scope === "max_distance"
      ? "all_areas"
      : isPerKm && scope === "selected_neighborhoods"
        ? "all_areas"
        : scope;

  const allNeighborhoodIds = neighborhoods.map((n) => String(n.id));
  const selectedSet = new Set(neighborhoodIds.map(String));
  const allSelected = allNeighborhoodIds.length > 0 && allNeighborhoodIds.every((id) => selectedSet.has(id));

  const toggleNeighborhood = (id: string) => {
    const next = selectedSet.has(id)
      ? neighborhoodIds.filter((item) => String(item) !== id)
      : [...neighborhoodIds, id];
    onNeighborhoodIdsChange(next);
  };

  const toggleAllNeighborhoods = () => {
    onNeighborhoodIdsChange(allSelected ? [] : allNeighborhoodIds);
  };

  const handleToggleEnabled = (checked: boolean) => {
    onEnabledChange(checked);
    if (checked) {
      if (isFixed) {
        onScopeChange("all_areas");
      } else if (isPerNeighborhood && scope === "max_distance") {
        onScopeChange("all_areas");
      } else if (isPerKm && scope === "selected_neighborhoods") {
        onScopeChange("all_areas");
      }
    }
  };

  const summaryText = (() => {
    if (isFixed || effectiveScope === "all_areas") {
      return "Se o cliente incluir este produto no carrinho, o frete será gratuito para o pedido inteiro.";
    }
    if (isPerNeighborhood && effectiveScope === "selected_neighborhoods") {
      return "Se o cliente incluir este produto no carrinho, o frete será gratuito para o pedido inteiro nos bairros selecionados.";
    }
    if (isPerKm && effectiveScope === "max_distance") {
      const formatted = formatKmValue(maxDistanceKm);
      return formatted
        ? `Se o cliente incluir este produto no carrinho, o frete será gratuito para o pedido inteiro em entregas de até ${formatted}.`
        : "Se o cliente incluir este produto no carrinho, o frete será gratuito para o pedido inteiro dentro da distância informada.";
    }
    return null;
  })();

  // erro de validação sempre abre a seção
  const showBody = expanded || Boolean(error);
  const collapsedText =
    effectiveScope === "selected_neighborhoods"
      ? `Bairros selecionados: ${neighborhoodIds.length} de ${neighborhoods.length}`
      : effectiveScope === "max_distance"
        ? `Até ${formatKmValue(maxDistanceKm) || "a distância informada"}`
        : "Em todas as áreas de entrega";

  return (
    <div
      className={`rounded-lg border transition-colors ${
        enabled && !isToBeAgreed
          ? "border-[#009246]/40 bg-[#009246]/[0.03]"
          : "border-[#E5E2DD] bg-[#FAF9F7]"
      }`}
    >
      <div className="flex items-start justify-between gap-4 p-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              enabled && !isToBeAgreed ? "bg-[#009246]/15 text-[#009246]" : "bg-white text-muted-foreground border border-[#E5E2DD]"
            }`}
          >
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-gray-900">Frete Grátis</h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Este produto pode garantir frete grátis para todo o pedido, conforme as regras abaixo.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {enabled && !isToBeAgreed && !isLoading && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={showBody}
              aria-label={showBody ? "Recolher regras do frete grátis" : "Expandir regras do frete grátis"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 cursor-pointer"
            >
              <ChevronDown className={`h-4 w-4 transition-transform ${showBody ? "rotate-180" : ""}`} />
            </button>
          )}
        <Switch
          checked={enabled}
          onCheckedChange={handleToggleEnabled}
          disabled={isToBeAgreed && !enabled}
          aria-label="Ativar frete grátis neste produto"
        />
        </div>
      </div>

      {enabled && !isToBeAgreed && !isLoading && !showBody && (
        <p className="border-t border-[#009246]/15 px-4 py-2.5 text-xs text-[#006B33]">{collapsedText}</p>
      )}

      {isLoading ? (
        <div className="px-4 pb-4 text-xs text-muted-foreground">Carregando configuração de entrega...</div>
      ) : isToBeAgreed ? (
        <div className="mx-4 mb-4 flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div className="space-y-1">
            <p>
              Sua loja está configurada com <strong>Taxa a combinar</strong>. O frete grátis automático por produto funciona nos modos <strong>Taxa Fixa</strong>, <strong>Por Bairro</strong> ou <strong>Por Km</strong>.
            </p>
            <Link
              href="/admin/settings/delivery"
              className="inline-flex items-center gap-1 font-medium text-[#009246] hover:underline"
            >
              Configurar taxa de entrega
            </Link>
          </div>
        </div>
      ) : (
        enabled && showBody && (
          <div className="space-y-4 border-t border-[#009246]/15 px-4 py-4">
            {isPerNeighborhood && (
              <>
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#009246] text-[11px] font-bold text-white">
                      1
                    </span>
                    <span className="text-sm font-medium text-gray-900">Onde oferecer o benefício?</span>
                  </div>

                  <div className="space-y-2 pl-7" role="radiogroup" aria-label="Abrangência do frete grátis">
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm text-gray-800">
                      <input
                        type="radio"
                        name="free_delivery_scope_neighborhood"
                        checked={effectiveScope === "all_areas"}
                        onChange={() => onScopeChange("all_areas")}
                        className="h-4 w-4 accent-[#009246] cursor-pointer"
                      />
                      <span>Em todos os bairros</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm text-gray-800">
                      <input
                        type="radio"
                        name="free_delivery_scope_neighborhood"
                        checked={effectiveScope === "selected_neighborhoods"}
                        onChange={() => onScopeChange("selected_neighborhoods")}
                        className="h-4 w-4 accent-[#009246] cursor-pointer"
                      />
                      <span>Somente em bairros selecionados</span>
                    </label>
                  </div>
                </div>

                {effectiveScope === "selected_neighborhoods" && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#009246] text-[11px] font-bold text-white">
                          2
                        </span>
                        <span className="text-sm font-medium text-gray-900">Selecione os bairros</span>
                      </div>

                      {neighborhoods.length > 0 && (
                        <button
                          type="button"
                          onClick={toggleAllNeighborhoods}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#009246]/30 bg-white px-3 py-1 text-xs font-medium text-[#009246] hover:bg-[#009246]/5 transition-colors cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {allSelected ? "Desmarcar todos" : "Selecionar todos"}
                        </button>
                      )}
                    </div>

                    {neighborhoods.length === 0 ? (
                      <div className="ml-7 rounded-md border border-dashed border-gray-300 bg-white p-3 text-xs text-muted-foreground">
                        Nenhum bairro cadastrado ainda.{" "}
                        <Link href="/admin/settings/delivery" className="font-medium text-[#009246] hover:underline">
                          Cadastrar bairros em Configurações de Entrega
                        </Link>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-7">
                        {neighborhoods.map((nb) => {
                          const idStr = String(nb.id);
                          const isChecked = selectedSet.has(idStr);
                          return (
                            <label
                              key={idStr}
                              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                                isChecked
                                  ? "border-[#009246] bg-white text-gray-900 shadow-xs"
                                  : "border-[#E5E2DD] bg-white/80 text-gray-700 hover:border-gray-300"
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Checkbox
                                  checked={isChecked}
                                  onCheckedChange={() => toggleNeighborhood(idStr)}
                                  className="border-gray-300 data-[state=checked]:border-[#009246]"
                                />
                                <span className="truncate font-medium">{nb.name}</span>
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {nb.amount > 0 ? formatMoney(nb.amount) : "Grátis"}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {isPerKm && (
              <>
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#009246] text-[11px] font-bold text-white">
                      1
                    </span>
                    <span className="text-sm font-medium text-gray-900">Onde oferecer o benefício?</span>
                  </div>

                  <div className="space-y-2 pl-7" role="radiogroup" aria-label="Abrangência do frete grátis por distância">
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm text-gray-800">
                      <input
                        type="radio"
                        name="free_delivery_scope_km"
                        checked={effectiveScope === "all_areas"}
                        onChange={() => onScopeChange("all_areas")}
                        className="h-4 w-4 accent-[#009246] cursor-pointer"
                      />
                      <span>Em toda a área de entrega da loja</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm text-gray-800">
                      <input
                        type="radio"
                        name="free_delivery_scope_km"
                        checked={effectiveScope === "max_distance"}
                        onChange={() => onScopeChange("max_distance")}
                        className="h-4 w-4 accent-[#009246] cursor-pointer"
                      />
                      <span>Até uma distância máxima (km)</span>
                    </label>
                  </div>
                </div>

                {effectiveScope === "max_distance" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#009246] text-[11px] font-bold text-white">
                        2
                      </span>
                      <span className="text-sm font-medium text-gray-900">Distância máxima para frete grátis</span>
                    </div>

                    <div className="pl-7 flex flex-wrap items-center gap-3">
                      <div className="relative w-40">
                        <Input
                          inputMode="decimal"
                          value={maxDistanceKm}
                          onChange={(e) => onMaxDistanceKmChange(maskKmInput(e.target.value))}
                          placeholder="Ex: 5"
                          className={`pr-10 bg-white ${error ? "border-destructive" : ""}`}
                          aria-label="Distância máxima em quilômetros"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                          km
                        </span>
                      </div>

                      {deliveryConfig?.max_delivery_distance_km ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5" />
                          Raio máximo da loja: {formatKmValue(deliveryConfig.max_delivery_distance_km)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}
              </>
            )}

            {error && <p className="text-xs font-medium text-destructive">{error}</p>}

            {summaryText && (
              <div className="flex items-start gap-2.5 rounded-md bg-[#009246]/10 px-3 py-2.5 text-xs text-[#006B33]">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#009246]" />
                <span>{summaryText}</span>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
