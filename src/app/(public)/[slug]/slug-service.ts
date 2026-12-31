import api from "@/api/config";
import { ClientAuthData, ClientData } from "./types";
import { ShopResponse } from "@/types/client-catalog";
import { fetchGroupShop } from "@/services/public-group-service";

export async function fetchShopBySlug(slug: string) {
  const response = await api.get<ShopResponse>(`/customers/shops/${encodeURIComponent(slug)}`);
  return response.data;
}

export async function fetchShopByGroupAndSlug(groupSlug: string, shopSlug?: string | null) {
  if (shopSlug) {
    return fetchGroupShop(groupSlug, shopSlug);
  }
  return fetchShopBySlug(groupSlug);
}

export async function clientRegister(data: ClientData, groupSlug?: string) {
  const response = await api.post<ClientAuthData>("/customers/register", {
    ...(groupSlug ? { group_slug: groupSlug } : {}),
    customer: data,
  });
  return response.data;
}

export async function clientLogin(email: string, password: string, groupSlug?: string) {
  const response = await api.post("/customers/login", {
    ...(groupSlug ? { group_slug: groupSlug } : {}),
    customer: {
      email,
      password,
    },
  });
  return response.data;
}
