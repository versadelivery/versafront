import api from "@/api/config";
import { API_ENDPOINTS } from "@/api/routes";

export interface GeoPlace {
  label: string;
  street: string | null;
  /** Só o nome da rua (street vem com o número junto) */
  road?: string | null;
  house_number?: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  latitude: number;
  longitude: number;
}

export interface DeliveryQuote {
  distance_km: number;
  duration_minutes: number | null;
  amount: number;
  free_delivery_reason?: "item" | "threshold" | null;
  free_delivery_item_name?: string | null;
  /** true = a rota não respondeu e a distância é aproximada (sem tempo de trajeto) */
  estimated?: boolean;
  /** Mínimo de frete grátis que vale para este endereço (o da faixa ou o geral); null = não há */
  free_delivery_minimum?: number | null;
  tier: {
    min_km: number;
    max_km: number | null;
    amount: number;
    min_value_free_delivery?: number | null;
  };
}

export interface DeliveryQuoteError {
  message: string;
  distance_km: number | null;
}

export interface DeliveryRoute {
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  distance_km: number;
  duration_minutes: number | null;
  /** Traçado da rota como pares [latitude, longitude]. */
  geometry: number[][];
}

export async function getOrderDeliveryRoute(orderId: string | number): Promise<DeliveryRoute> {
  const response = await api.get<{ data: DeliveryRoute }>(`/orders/${orderId}/delivery_route`);
  return response.data.data;
}

export async function searchAddresses(
  shopId: string | number | undefined,
  query: string,
  options?: { groupSlug?: string }
): Promise<GeoPlace[]> {
  const response = await api.get<{ data: GeoPlace[] }>(API_ENDPOINTS.GEOCODING_AUTOCOMPLETE, {
    params: {
      ...(shopId !== undefined && { shop_id: shopId }),
      ...(options?.groupSlug ? { group_slug: options.groupSlug } : {}),
      q: query,
    },
  });
  return response.data.data ?? [];
}

export async function reverseGeocode(
  shopId: string | number | undefined,
  latitude: number,
  longitude: number
): Promise<GeoPlace | null> {
  const response = await api.get<{ data: GeoPlace | null }>(API_ENDPOINTS.GEOCODING_REVERSE, {
    params: { ...(shopId !== undefined && { shop_id: shopId }), latitude, longitude },
  });
  return response.data.data ?? null;
}

export async function getDeliveryQuote(input: {
  shopId: string | number;
  latitude: number;
  longitude: number;
  itemsTotal?: number;
  catalogItemIds?: Array<string | number>;
}): Promise<DeliveryQuote> {
  const response = await api.post<{ data: DeliveryQuote }>(API_ENDPOINTS.DELIVERY_QUOTES, {
    shop_id: input.shopId,
    latitude: input.latitude,
    longitude: input.longitude,
    items_total: input.itemsTotal,
    ...(input.catalogItemIds && input.catalogItemIds.length > 0
      ? { catalog_item_ids: input.catalogItemIds }
      : {}),
  });
  return response.data.data;
}

export function parseDeliveryQuoteError(error: unknown): DeliveryQuoteError {
  const response = (error as { response?: { data?: { error?: string; distance_km?: number } } })?.response;
  return {
    message: response?.data?.error || "Não foi possível calcular a taxa de entrega. Tente novamente.",
    distance_km: response?.data?.distance_km ?? null,
  };
}

/**
 * A API recusou o pedido porque a taxa mudou desde a última conta (DELIVERY_FEE_CHANGED).
 * Devolve a cotação com o valor novo para o cliente conferir; null = o erro é outro.
 */
export function quoteFromFeeChange(quote: DeliveryQuote | null, error: unknown): DeliveryQuote | null {
  const data = (error as { response?: { data?: { code?: string; delivery_fee?: number; distance_km?: number; estimated?: boolean } } })
    ?.response?.data;
  if (!quote || data?.code !== "DELIVERY_FEE_CHANGED" || typeof data.delivery_fee !== "number") return null;
  return {
    ...quote,
    amount: data.delivery_fee,
    distance_km: data.distance_km ?? quote.distance_km,
    estimated: data.estimated,
    // O motivo do frete grátis e o tempo eram da conta antiga
    duration_minutes: null,
    free_delivery_reason: null,
    free_delivery_item_name: null,
    free_delivery_minimum: null,
  };
}

export function formatDistance(distanceKm: number): string {
  return `${distanceKm.toFixed(1).replace(".", ",")} km`;
}
