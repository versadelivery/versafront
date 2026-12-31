// Admin tokens (merchant)
const ADMIN_TOKEN_KEY = 'auth_token'
const AUTH_USER_KEY = 'auth_user'
const ACTIVE_SHOP_ID_KEY = 'active_shop_id'

// Client tokens
const CLIENT_TOKEN_KEY = 'client_token'

// Super Admin tokens
const SUPER_ADMIN_TOKEN_KEY = 'super_admin_token'

// Token preservado para retornar da sessão de impersonação ao super-admin.
const SUPER_ADMIN_IMPERSONATION_TOKEN_KEY = 'super_admin_impersonation_token'

export const SHOP_ACCESS_DENIED_EVENT = 'versa:shop-access-denied'
export const SHOP_UNAUTHORIZED_EVENT = 'versa:shop-unauthorized'
export const ACTIVE_SHOP_CHANGED_EVENT = 'versa:active-shop-changed'

const safeLocalStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === 'undefined') return null
    try { return localStorage.getItem(key) } catch { return null }
  },
  setItem: (key: string, value: string): void => {
    if (typeof window === 'undefined') return
    try { localStorage.setItem(key, value) } catch { /* noop */ }
  },
  removeItem: (key: string): void => {
    if (typeof window === 'undefined') return
    try { localStorage.removeItem(key) } catch { /* noop */ }
  },
}

// Admin token functions
export const getToken = (): string | null => safeLocalStorage.getItem(ADMIN_TOKEN_KEY)
export const setToken = (token: string): void => safeLocalStorage.setItem(ADMIN_TOKEN_KEY, token)
export const removeToken = (): void => safeLocalStorage.removeItem(ADMIN_TOKEN_KEY)

// Stored admin user helpers
export const getStoredAuthUser = <T = unknown>(): T | null => {
  const raw = safeLocalStorage.getItem(AUTH_USER_KEY)
  if (!raw || raw === 'undefined') return null
  try {
    return JSON.parse(raw) as T
  } catch {
    safeLocalStorage.removeItem(AUTH_USER_KEY)
    return null
  }
}

export const setStoredAuthUser = (user: unknown): void => {
  safeLocalStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
}

export const removeStoredAuthUser = (): void => {
  safeLocalStorage.removeItem(AUTH_USER_KEY)
}

const notifyActiveShopChanged = (shopId: number | null) => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(ACTIVE_SHOP_CHANGED_EVENT, { detail: { shopId } }))
}

// Active shop ID persistence (multiloja)
export const getActiveShopId = (): number | null => {
  const raw = safeLocalStorage.getItem(ACTIVE_SHOP_ID_KEY)
  if (!raw) return null
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

export const setActiveShopId = (shopId: number | string | null | undefined): void => {
  const prev = getActiveShopId()
  if (shopId == null || shopId === '') {
    safeLocalStorage.removeItem(ACTIVE_SHOP_ID_KEY)
    if (prev !== null) notifyActiveShopChanged(null)
    return
  }
  const parsed = typeof shopId === 'number' ? shopId : Number.parseInt(String(shopId), 10)
  if (Number.isFinite(parsed) && parsed > 0) {
    safeLocalStorage.setItem(ACTIVE_SHOP_ID_KEY, String(parsed))
    if (prev !== parsed) notifyActiveShopChanged(parsed)
  } else {
    safeLocalStorage.removeItem(ACTIVE_SHOP_ID_KEY)
    if (prev !== null) notifyActiveShopChanged(null)
  }
}

export const removeActiveShopId = (): void => {
  const prev = getActiveShopId()
  safeLocalStorage.removeItem(ACTIVE_SHOP_ID_KEY)
  if (prev !== null) notifyActiveShopChanged(null)
}

// Client token functions
export const getClientToken = (): string | null => safeLocalStorage.getItem(CLIENT_TOKEN_KEY)
export const setClientToken = (token: string): void => safeLocalStorage.setItem(CLIENT_TOKEN_KEY, token)
export const removeClientToken = (): void => safeLocalStorage.removeItem(CLIENT_TOKEN_KEY)

// Legacy compatibility functions
export const getAdminToken = (): string | null => {
  return getToken()
}

export const removeUser = (): void => {
  removeClientToken()
}

// Super Admin token functions
export const getSuperAdminToken = (): string | null => safeLocalStorage.getItem(SUPER_ADMIN_TOKEN_KEY)
export const setSuperAdminToken = (token: string): void => safeLocalStorage.setItem(SUPER_ADMIN_TOKEN_KEY, token)
export const removeSuperAdminToken = (): void => safeLocalStorage.removeItem(SUPER_ADMIN_TOKEN_KEY)

export const getSuperAdminImpersonationToken = (): string | null =>
  safeLocalStorage.getItem(SUPER_ADMIN_IMPERSONATION_TOKEN_KEY)
export const setSuperAdminImpersonationToken = (token: string): void =>
  safeLocalStorage.setItem(SUPER_ADMIN_IMPERSONATION_TOKEN_KEY, token)
export const removeSuperAdminImpersonationToken = (): void =>
  safeLocalStorage.removeItem(SUPER_ADMIN_IMPERSONATION_TOKEN_KEY)
