import axios from "axios"
import { API_BASE_URL } from "@/api/routes"
import {
  getActiveShopId,
  getClientToken,
  getStoredAuthUser,
  getToken,
  removeActiveShopId,
  removeClientToken,
  removeStoredAuthUser,
  removeToken,
  SHOP_ACCESS_DENIED_EVENT,
  SHOP_UNAUTHORIZED_EVENT,
} from "@/lib/auth"
import type { UserData } from "@/types/utils"

type TokenType = 'normal' | 'client' | 'admin'

let currentTokenType: TokenType = 'normal'

export const setTokenType = (type: TokenType) => {
  currentTokenType = type
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    "ngrok-skip-browser-warning": "true",
  },
})

api.interceptors.request.use((config) => {
  if (currentTokenType === 'normal' || currentTokenType === 'admin') {
    const token = getToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    const activeShopId = getActiveShopId()
    if (activeShopId && !config.headers['X-Shop-Id']) {
      config.headers['X-Shop-Id'] = String(activeShopId)
    }
  } else if (currentTokenType === 'client') {
    const clientToken = getClientToken()
    if (clientToken) {
      config.headers.Authorization = `Bearer ${clientToken}`
    }
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const code = error.response?.data?.code

    if (status === 401) {
      if (currentTokenType === 'client') {
        removeClientToken()
        if (typeof window !== 'undefined') {
          localStorage.removeItem('client')
        }
      } else {
        removeToken()
        removeStoredAuthUser()
        removeActiveShopId()
        if (
          typeof window !== 'undefined' &&
          !window.location.pathname.startsWith('/login') &&
          !window.location.pathname.startsWith('/register') &&
          !window.location.pathname.startsWith('/super-admin')
        ) {
          window.location.href = '/login'
        }
      }
    }

    if (status === 403 && code === 'SHOP_ACCESS_DENIED' && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(SHOP_ACCESS_DENIED_EVENT, {
          detail: {
            shopId: getActiveShopId(),
            error: error.response?.data?.error || 'Você não tem acesso a esta loja.',
          },
        }),
      )
    }

    if (status === 403 && code === 'SHOP_UNAUTHORIZED' && typeof window !== 'undefined') {
      const storedUser = getStoredAuthUser<UserData>()
      const currentId = getActiveShopId()
      const hasOtherApprovedShop = storedUser?.accessible_shops?.some(
        (shop) => shop.approved && !shop.blocked && shop.id !== currentId,
      )
      if (hasOtherApprovedShop) {
        window.dispatchEvent(
          new CustomEvent(SHOP_UNAUTHORIZED_EVENT, {
            detail: {
              shopId: currentId,
              error: error.response?.data?.error || 'Esta loja aguarda aprovação ou está bloqueada.',
            },
          }),
        )
      } else if (!window.location.pathname.startsWith('/pending-approval')) {
        window.location.href = "/pending-approval"
      }
    }

    return Promise.reject(error)
  }
)

export default api