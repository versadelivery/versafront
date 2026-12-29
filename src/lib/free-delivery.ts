export type FreeDeliveryScope = "all_areas" | "selected_neighborhoods" | "max_distance";
export type DeliveryFeeKind = "to_be_agreed" | "fixed" | "per_neighborhood" | "per_km";

export interface FreeDeliveryItemRule {
  name?: string;
  free_delivery_enabled?: boolean | null;
  free_delivery_scope?: FreeDeliveryScope | string | null;
  free_delivery_max_distance_km?: number | string | null;
  free_delivery_neighborhood_ids?: Array<string | number> | null;
}

export interface NormalizedNeighborhood {
  id: string;
  name: string;
  amount: number;
  min_value_free_delivery: number | null;
}

export interface NormalizedDeliveryConfig {
  delivery_fee_kind: DeliveryFeeKind;
  amount: number;
  min_value_free_delivery: number | null;
  max_delivery_distance_km?: number | null;
  neighborhoods: NormalizedNeighborhood[];
}

export interface DeliveryFeeResolution {
  fee: number;
  baseFee: number;
  isFree: boolean;
  freeReason: "item" | "threshold" | "zero_fee" | null;
  qualifyingItemName: string | null;
  freeByItem: boolean;
  freeByThreshold: boolean;
}

export function parseDecimal(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : parseFloat(String(value).replace(",", "."));
  return Number.isFinite(num) ? num : null;
}

export function formatKmValue(value: number | string | null | undefined): string {
  const num = parseDecimal(value);
  if (num === null) return "";
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/0+$/, "").replace(".", ",");
  return `${formatted} km`;
}

export function normalizeStorefrontDeliveryConfig(raw: any): NormalizedDeliveryConfig | null {
  if (!raw) return null;
  const neighborhoodsRaw = Array.isArray(raw.neighborhoods)
    ? raw.neighborhoods
    : Array.isArray(raw.shop_delivery_neighborhoods?.data)
      ? raw.shop_delivery_neighborhoods.data.map((n: any) => ({
          id: String(n.id),
          name: String(n.attributes?.name ?? ""),
          amount: Number(n.attributes?.amount ?? 0),
          min_value_free_delivery: parseDecimal(n.attributes?.min_value_free_delivery),
        }))
      : [];

  return {
    delivery_fee_kind: raw.delivery_fee_kind ?? "to_be_agreed",
    amount: Number(raw.amount ?? 0),
    min_value_free_delivery: parseDecimal(raw.min_value_free_delivery),
    max_delivery_distance_km: parseDecimal(raw.max_delivery_distance_km),
    neighborhoods: neighborhoodsRaw.map((n: any) => ({
      id: String(n.id),
      name: String(n.name ?? ""),
      amount: Number(n.amount ?? 0),
      min_value_free_delivery: parseDecimal(n.min_value_free_delivery),
    })),
  };
}

export function isItemFreeDeliveryApplicableToShop(
  item: FreeDeliveryItemRule | null | undefined,
  config: NormalizedDeliveryConfig | null | undefined
): boolean {
  if (!item?.free_delivery_enabled || !config) return false;
  if (config.delivery_fee_kind === "to_be_agreed") return false;

  const scope = (item.free_delivery_scope || "all_areas") as FreeDeliveryScope;

  if (config.delivery_fee_kind === "fixed") {
    return scope === "all_areas";
  }

  if (config.delivery_fee_kind === "per_neighborhood") {
    if (scope === "all_areas") return true;
    if (scope !== "selected_neighborhoods") return false;
    const itemIds = new Set((item.free_delivery_neighborhood_ids ?? []).map(String));
    return config.neighborhoods.some((nb) => itemIds.has(String(nb.id)));
  }

  if (config.delivery_fee_kind === "per_km") {
    if (scope === "all_areas") return true;
    if (scope !== "max_distance") return false;
    const maxKm = parseDecimal(item.free_delivery_max_distance_km);
    return maxKm !== null && maxKm > 0;
  }

  return false;
}

export function itemQualifiesForFreeDelivery(
  item: FreeDeliveryItemRule | null | undefined,
  config: NormalizedDeliveryConfig | null | undefined,
  context: { neighborhoodId?: string | number | null; distanceKm?: number | null }
): boolean {
  if (!item?.free_delivery_enabled || !config) return false;
  if (config.delivery_fee_kind === "to_be_agreed") return false;

  const scope = (item.free_delivery_scope || "all_areas") as FreeDeliveryScope;

  if (config.delivery_fee_kind === "fixed") {
    return scope === "all_areas";
  }

  if (config.delivery_fee_kind === "per_neighborhood") {
    if (scope === "all_areas") return true;
    if (scope !== "selected_neighborhoods") return false;
    if (!context.neighborhoodId) return false;
    const target = String(context.neighborhoodId);
    return (item.free_delivery_neighborhood_ids ?? []).some((id) => String(id) === target);
  }

  if (config.delivery_fee_kind === "per_km") {
    if (scope === "all_areas") return true;
    if (scope !== "max_distance") return false;
    const maxKm = parseDecimal(item.free_delivery_max_distance_km);
    if (maxKm === null || maxKm <= 0 || context.distanceKm === null || context.distanceKm === undefined) {
      return false;
    }
    return context.distanceKm <= maxKm;
  }

  return false;
}

export function findQualifyingFreeDeliveryItem(
  items: Array<FreeDeliveryItemRule | null | undefined>,
  config: NormalizedDeliveryConfig | null | undefined,
  context: { neighborhoodId?: string | number | null; distanceKm?: number | null }
): FreeDeliveryItemRule | null {
  for (const item of items) {
    if (item && itemQualifiesForFreeDelivery(item, config, context)) {
      return item;
    }
  }
  return null;
}

/** Mínimo que vale na faixa de km: o dela ou, se não tiver, o geral da loja. 0 = sem frete grátis por valor. */
export function resolveTierFreeMinimum(
  tierMinimum: number | string | null | undefined,
  generalMinimum: number | string | null | undefined
): number {
  const own = parseDecimal(tierMinimum) ?? 0;
  return own > 0 ? own : Math.max(parseDecimal(generalMinimum) ?? 0, 0);
}

export function resolveDeliveryFee(input: {
  config: NormalizedDeliveryConfig | null | undefined;
  items: Array<FreeDeliveryItemRule | null | undefined>;
  itemsTotal: number;
  neighborhoodId?: string | number | null;
  quoteAmount?: number | null;
  quoteTierAmount?: number | null;
  quoteDistanceKm?: number | null;
  /** Mínimo próprio da faixa de km; vazio ou 0 = segue o mínimo geral da loja */
  quoteTierFreeMinimum?: number | string | null;
}): DeliveryFeeResolution {
  const empty: DeliveryFeeResolution = {
    fee: 0,
    baseFee: 0,
    isFree: false,
    freeReason: null,
    qualifyingItemName: null,
    freeByItem: false,
    freeByThreshold: false,
  };

  const { config, items, neighborhoodId, quoteAmount, quoteTierAmount, quoteDistanceKm } = input;
  // Soma de decimais pode dar 49.99999999: arredonda para o centavo, como a API, antes de comparar com o mínimo
  const itemsTotal = Math.round(input.itemsTotal * 100) / 100;
  if (!config || config.delivery_fee_kind === "to_be_agreed") return empty;

  if (config.delivery_fee_kind === "fixed") {
    const baseFee = Number(config.amount) || 0;
    const threshold = Number(config.min_value_free_delivery) || 0;
    const freeByThreshold = threshold > 0 && itemsTotal >= threshold;
    const qualifying = findQualifyingFreeDeliveryItem(items, config, {});
    const freeByItem = !!qualifying;

    if (freeByItem || freeByThreshold) {
      return {
        fee: 0,
        baseFee,
        isFree: true,
        freeReason: freeByItem ? "item" : "threshold",
        qualifyingItemName: qualifying?.name ?? null,
        freeByItem,
        freeByThreshold,
      };
    }

    return {
      fee: baseFee,
      baseFee,
      isFree: baseFee === 0,
      freeReason: baseFee === 0 ? "zero_fee" : null,
      qualifyingItemName: null,
      freeByItem: false,
      freeByThreshold: false,
    };
  }

  if (config.delivery_fee_kind === "per_neighborhood") {
    if (!neighborhoodId) return empty;
    const nb = config.neighborhoods.find((n) => String(n.id) === String(neighborhoodId));
    if (!nb) return empty;

    const baseFee = Number(nb.amount) || 0;
    const threshold = Number(nb.min_value_free_delivery) || 0;
    const freeByThreshold = threshold > 0 && itemsTotal >= threshold;
    const qualifying = findQualifyingFreeDeliveryItem(items, config, { neighborhoodId: nb.id });
    const freeByItem = !!qualifying;

    if (freeByItem || freeByThreshold) {
      return {
        fee: 0,
        baseFee,
        isFree: true,
        freeReason: freeByItem ? "item" : "threshold",
        qualifyingItemName: qualifying?.name ?? null,
        freeByItem,
        freeByThreshold,
      };
    }

    return {
      fee: baseFee,
      baseFee,
      isFree: baseFee === 0,
      freeReason: baseFee === 0 ? "zero_fee" : null,
      qualifyingItemName: null,
      freeByItem: false,
      freeByThreshold: false,
    };
  }

  if (config.delivery_fee_kind === "per_km") {
    if (quoteAmount === null || quoteAmount === undefined) return empty;
    const baseFee = Number(quoteTierAmount ?? quoteAmount) || 0;
    const threshold = resolveTierFreeMinimum(input.quoteTierFreeMinimum, config.min_value_free_delivery);
    const freeByThreshold = threshold > 0 && itemsTotal >= threshold;
    const qualifying = findQualifyingFreeDeliveryItem(items, config, { distanceKm: quoteDistanceKm });
    const freeByItem = !!qualifying;

    if (freeByItem || freeByThreshold) {
      return {
        fee: 0,
        baseFee,
        isFree: true,
        freeReason: freeByItem ? "item" : "threshold",
        qualifyingItemName: qualifying?.name ?? null,
        freeByItem,
        freeByThreshold,
      };
    }

    const effectiveFee = Number(quoteAmount) || 0;
    return {
      fee: effectiveFee,
      baseFee,
      isFree: effectiveFee === 0,
      freeReason: effectiveFee === 0 ? "zero_fee" : null,
      qualifyingItemName: null,
      freeByItem: false,
      freeByThreshold: false,
    };
  }

  return empty;
}

/**
 * Taxa que a API grava ao salvar a edição do pedido, para a prévia do painel mostrar o mesmo total.
 * Sem mudança de itens ou de tipo a taxa gravada fica; pagamento dividido e frete a combinar também não mudam.
 * null = a configuração de entrega ainda não chegou: a taxa é desconhecida e a tela não pode salvar.
 */
export function editedOrderDeliveryFee(input: {
  currentFee: number;
  itemsChanged: boolean;
  typeChanged: boolean;
  splitPayment: boolean;
  /** `deliveryConfig` do `useDelivery` */
  rawConfig: any;
  items: Array<FreeDeliveryItemRule | null | undefined>;
  itemsTotal: number;
  neighborhoodId?: string | number | null;
  distanceKm?: number | null;
}): number | null {
  const { currentFee, itemsChanged, typeChanged, splitPayment, rawConfig, items, itemsTotal, neighborhoodId, distanceKm } = input;
  if (!typeChanged && (!itemsChanged || splitPayment)) return currentFee;
  const config = normalizeStorefrontDeliveryConfig(rawConfig);
  if (!config) return null;
  if (config.delivery_fee_kind === "to_be_agreed") return currentFee;
  if (config.delivery_fee_kind === "per_neighborhood" && !config.neighborhoods.some((n) => n.id === String(neighborhoodId))) return currentFee;

  let tier: any = null;
  if (config.delivery_fee_kind === "per_km") {
    tier = (rawConfig.distanceTiers ?? []).find(
      (t: any) => distanceKm != null && Number(t.min_km) <= distanceKm && (t.max_km == null || distanceKm < Number(t.max_km))
    );
    if (!tier) return currentFee;
  }

  return resolveDeliveryFee({
    config,
    items,
    itemsTotal,
    neighborhoodId,
    quoteAmount: tier ? Number(tier.amount) : null,
    quoteDistanceKm: distanceKm,
    quoteTierFreeMinimum: tier?.min_value_free_delivery,
  }).fee;
}

// Cliente que já tem bairro gravado e mora fora dos bairros do benefício não vê o aviso (não vale para ele)
function hiddenForKnownNeighborhood(item: FreeDeliveryItemRule, knownNeighborhoodId: string | number | null | undefined): boolean {
  if ((item.free_delivery_scope || "all_areas") !== "selected_neighborhoods" || !knownNeighborhoodId) return false;
  return !(item.free_delivery_neighborhood_ids ?? []).some((id) => String(id) === String(knownNeighborhoodId));
}

export function getStorefrontFreeDeliveryBadge(
  item: FreeDeliveryItemRule | null | undefined,
  config: NormalizedDeliveryConfig | null | undefined,
  knownNeighborhoodId?: string | number | null
): string | null {
  if (!isItemFreeDeliveryApplicableToShop(item, config) || !item) return null;
  if (hiddenForKnownNeighborhood(item, knownNeighborhoodId)) return null;

  const scope = (item.free_delivery_scope || "all_areas") as FreeDeliveryScope;
  if (scope === "all_areas") return "Frete grátis";
  if (scope === "max_distance") return `Frete grátis até ${formatKmValue(item.free_delivery_max_distance_km)}`;
  if (scope === "selected_neighborhoods") return "Frete grátis em bairros selecionados.";
  return null;
}

export function getStorefrontFreeDeliveryDetail(
  item: FreeDeliveryItemRule | null | undefined,
  config: NormalizedDeliveryConfig | null | undefined,
  knownNeighborhoodId?: string | number | null
): string | null {
  if (!isItemFreeDeliveryApplicableToShop(item, config) || !item || !config) return null;
  if (hiddenForKnownNeighborhood(item, knownNeighborhoodId)) return null;

  const scope = (item.free_delivery_scope || "all_areas") as FreeDeliveryScope;
  if (scope === "all_areas") {
    return "Frete grátis para todo o pedido ao incluir este produto.";
  }

  if (scope === "max_distance") {
    return `Frete grátis para todo o pedido em entregas de até ${formatKmValue(item.free_delivery_max_distance_km)}.`;
  }

  if (scope === "selected_neighborhoods") {
    const itemIds = new Set((item.free_delivery_neighborhood_ids ?? []).map(String));
    const names = config.neighborhoods.filter((nb) => itemIds.has(String(nb.id))).map((nb) => nb.name);
    if (names.length === 0) return null;
    if (names.length === 1) {
      return `Frete grátis para todo o pedido no bairro: ${names[0]}.`;
    }
    return `Frete grátis para todo o pedido nos bairros: ${names.join(", ")}.`;
  }

  return null;
}

export function validateFreeDeliveryFields(input: {
  enabled: boolean;
  scope: FreeDeliveryScope;
  maxDistanceKm: string;
  neighborhoodIds: string[];
  deliveryFeeKind?: DeliveryFeeKind;
}): string | null {
  if (!input.enabled) return null;

  if (input.deliveryFeeKind === "per_neighborhood" && input.scope === "selected_neighborhoods") {
    if (input.neighborhoodIds.length === 0) {
      return "Selecione pelo menos um bairro para oferecer frete grátis.";
    }
  }

  if (input.deliveryFeeKind === "per_km" && input.scope === "max_distance") {
    const km = parseDecimal(input.maxDistanceKm);
    if (km === null || km <= 0) {
      return "Informe uma distância máxima maior que 0 km.";
    }
  }

  return null;
}
