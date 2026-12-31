import api from "@/api/config";
import type { ShopResponse } from "@/types/client-catalog";

export interface PublicGroupInfo {
  id: number;
  slug: string;
  name: string;
  status: "active" | "suspended";
  billing_delinquent: boolean;
}

export interface PublishedGroupShop {
  id: number;
  slug: string;
  name: string;
  address: string | null;
  cellphone: string | null;
  image_url: string | null;
  display_order: number;
  is_open_now: boolean;
  status: string;
  latitude: number | null;
  longitude: number | null;
  delivery_fee_kind: "to_be_agreed" | "fixed" | "per_neighborhood" | "per_km" | null;
  accepts_delivery: boolean;
  accepts_pickup: boolean;
  estimated_delivery_time: number | null;
}

export interface PublicGroupResponse {
  group: PublicGroupInfo;
  published_shops: PublishedGroupShop[];
  single_shop: boolean;
}

export interface NearestShopResult {
  id: number;
  slug: string;
  name: string;
  address: string | null;
  is_open_now: boolean;
  distance_km: number | null;
  duration_minutes: number | null;
  delivery_fee: number | null;
  delivery_fee_kind: "to_be_agreed" | "fixed" | "per_neighborhood" | "per_km" | null;
  out_of_range: boolean;
  nearest: boolean;
}

export interface NearestShopsResponse {
  shops: NearestShopResult[];
}

export async function fetchPublicGroup(groupSlug: string): Promise<PublicGroupResponse> {
  const response = await api.get<PublicGroupResponse>(
    `/customers/groups/${encodeURIComponent(groupSlug)}`
  );
  return response.data;
}

export async function fetchGroupShop(
  groupSlug: string,
  shopSlug: string
): Promise<ShopResponse> {
  const response = await api.get<ShopResponse>(
    `/customers/groups/${encodeURIComponent(groupSlug)}/shops/${encodeURIComponent(shopSlug)}`
  );
  return response.data;
}

export async function fetchNearestShops(
  groupSlug: string,
  latitude: number,
  longitude: number
): Promise<NearestShopsResponse> {
  const response = await api.post<NearestShopsResponse>(
    `/customers/groups/${encodeURIComponent(groupSlug)}/nearest_shops`,
    { latitude, longitude }
  );
  return response.data;
}
