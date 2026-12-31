import api from "@/api/config"
import { API_ENDPOINTS, API_BASE_URL } from "@/api/routes"
import type { AccessibleShop, LoginData, RegisterData, UserData } from "@/types/utils"

function normalizeUserPayload(payload: any): UserData {
  const userData = payload?.data ?? payload
  const attrs = userData?.attributes ?? userData ?? {}
  const shopNode = attrs.shop?.data ?? attrs.shop ?? null
  const shopAttrs = shopNode?.attributes ?? null

  const fallbackShopId = shopNode?.id ? Number(shopNode.id) : null
  const rawAccessible: AccessibleShop[] | undefined = Array.isArray(attrs.accessible_shops)
    ? attrs.accessible_shops.map((s: any) => ({
        ...s,
        id: Number(s.id),
      }))
    : undefined

  // Fallback para payload legado (sem accessible_shops)
  const accessibleShops: AccessibleShop[] = rawAccessible ?? (
    shopNode && shopAttrs && fallbackShopId
      ? [{
          id: fallbackShopId,
          slug: shopAttrs.slug,
          name: shopAttrs.name,
          status: shopAttrs.status ?? (shopAttrs.approved ? "published" : "draft"),
          approved: Boolean(shopAttrs.approved),
          blocked: Boolean(shopAttrs.blocked),
          address: shopAttrs.address ?? null,
          cellphone: shopAttrs.cellphone ?? null,
          display_order: shopAttrs.display_order ?? 0,
          role: attrs.is_master || attrs.role === "owner" ? "master" : attrs.role,
          permissions: attrs.permissions,
        }]
      : []
  )

  const activeShopId =
    payload?.active_shop_id != null
      ? Number(payload.active_shop_id)
      : attrs.active_shop_id != null
        ? Number(attrs.active_shop_id)
        : fallbackShopId

  const isMaster = typeof attrs.is_master === "boolean"
    ? attrs.is_master
    : attrs.role === "owner"

  return {
    ...attrs,
    id: userData?.id ?? attrs.id,
    is_master: isMaster,
    active_shop_id: activeShopId,
    group: attrs.group ?? null,
    accessible_shops: accessibleShops,
    shop: shopNode,
  }
}

export const loginUser = async (data: LoginData) => {
  const response = await api.post(API_ENDPOINTS.LOGIN, data)

  return {
    token: response.data.token,
    user: normalizeUserPayload(response.data),
  }
}

export const fetchAuthMe = async (): Promise<UserData> => {
  const response = await api.get("/auth/me")
  return normalizeUserPayload(response.data)
}

export const impersonateShop = async (shopId: string, token: string) => {
  const response = await fetch(`${API_BASE_URL}/super_admins/shops/${shopId}/impersonate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  })

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}))
    throw new Error(errorBody.error || "Erro ao impersonar merchant")
  }

  const payload = await response.json()
  const user = normalizeUserPayload(payload)
  const activeShopId = payload.active_shop_id != null
    ? Number(payload.active_shop_id)
    : user.active_shop_id ?? Number(shopId)

  return {
    token: payload.token as string,
    activeShopId,
    user: {
      ...user,
      active_shop_id: activeShopId,
    },
  }
}

export const registerShop = async (data: any) => {
  const { confirmPassword, ...shopUserData } = data.shop_user || {}
  const payload: RegisterData & { referral_code?: string } = {
    shop: data.shop,
    ...(data.shop_location ? { shop_location: data.shop_location } : {}),
    shop_user: shopUserData,
    shop_billing_config: data.shop_billing_config,
    ...(data.referral_code ? { referral_code: data.referral_code } : {}),
  }
  const response = await api.post(API_ENDPOINTS.SHOPS, payload)
  return response.data
}

export const forgotPassword = async (email: string) => {
  const response = await api.post(API_ENDPOINTS.FORGOT_PASSWORD, { email })
  return response.data
}

export const resetPassword = async (data: {
  token: string
  password: string
  password_confirmation: string
}) => {
  const response = await api.post(API_ENDPOINTS.RESET_PASSWORD, data)
  return response.data
}
