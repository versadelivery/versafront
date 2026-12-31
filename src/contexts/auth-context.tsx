'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { fetchAuthMe, loginUser, registerShop } from '@/services/auth-service'
import type {
  AccessibleShop,
  LoginData,
  LoginResponse,
  RegisterData,
  ShopGroupSummary,
  UserData,
} from '@/types/utils'
import {
  getActiveShopId,
  getStoredAuthUser,
  getToken,
  removeActiveShopId,
  removeStoredAuthUser,
  removeToken,
  removeUser,
  setActiveShopId,
  setStoredAuthUser,
  setToken,
} from '@/lib/auth'
import { isMaster as checkIsMaster } from '@/lib/permissions'
import { disconnectSharedAdminCable } from '@/lib/admin-cable'
import { disconnectShopStatusCable } from '@/lib/cable'

export interface AuthContextType {
  user: UserData | null
  group: ShopGroupSummary | null
  isMaster: boolean
  accessibleShops: AccessibleShop[]
  isAuthenticated: boolean
  isLoading: boolean
  token: string | null
  login: (data: LoginData) => Promise<LoginResponse>
  logout: () => void
  register: (data: RegisterData) => Promise<any>
  refreshSession: () => Promise<UserData | null>
  applySession: (token: string, user: UserData, activeShopId?: number | null) => void
  updateStoredUser: (updater: (prev: UserData | null) => UserData | null) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function pickInitialShopId(user: UserData, preferredShopId?: number | null): number | null {
  const shops = user.accessible_shops ?? []
  if (shops.length > 0) {
    if (preferredShopId != null) {
      const preferred = shops.find((s) => Number(s.id) === Number(preferredShopId))
      if (preferred && preferred.approved && !preferred.blocked) return Number(preferred.id)
    }
    if (user.active_shop_id != null) {
      const serverActive = shops.find((s) => Number(s.id) === Number(user.active_shop_id))
      if (serverActive && serverActive.approved && !serverActive.blocked) return Number(serverActive.id)
    }
    const firstApproved = shops.find((s) => s.approved && !s.blocked)
    if (firstApproved) return Number(firstApproved.id)
    return Number(shops[0].id)
  }

  if (preferredShopId != null) return Number(preferredShopId)
  if (user.active_shop_id != null) return Number(user.active_shop_id)
  if (user.shop?.id) {
    const parsed = Number(user.shop.id)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function isMerchantRoute(pathname: string | null): boolean {
  if (!pathname) return false
  return (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/delivery') ||
    pathname.startsWith('/pending-approval')
  )
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserData | null>(null)
  const [token, setTokenState] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const refreshingRef = useRef<Promise<UserData | null> | null>(null)

  const updateStoredUser = useCallback((updater: (prev: UserData | null) => UserData | null) => {
    setUser((prev) => {
      const next = updater(prev)
      if (next) {
        setStoredAuthUser(next)
      } else {
        removeStoredAuthUser()
      }
      return next
    })
  }, [])

  const applySession = useCallback(
    (nextToken: string, nextUser: UserData, explicitShopId?: number | null) => {
      const resolvedShopId = explicitShopId != null
        ? Number(explicitShopId)
        : pickInitialShopId(nextUser, getActiveShopId())

      const enrichedUser: UserData = {
        ...nextUser,
        active_shop_id: resolvedShopId ?? nextUser.active_shop_id ?? null,
      }

      disconnectSharedAdminCable()
      disconnectShopStatusCable()
      void queryClient.cancelQueries()
      queryClient.clear()
      setToken(nextToken)
      setTokenState(nextToken)
      setStoredAuthUser(enrichedUser)
      setUser(enrichedUser)
      if (resolvedShopId != null) {
        setActiveShopId(resolvedShopId)
      } else {
        removeActiveShopId()
      }
    },
    [queryClient],
  )

  const refreshSession = useCallback(async (): Promise<UserData | null> => {
    const currentToken = getToken()
    if (!currentToken) return null

    if (refreshingRef.current) {
      return refreshingRef.current
    }

    const promise = fetchAuthMe()
      .then((freshUser) => {
        const storedShopId = getActiveShopId()
        const resolvedShopId = pickInitialShopId(freshUser, storedShopId)
        const enrichedUser: UserData = {
          ...freshUser,
          active_shop_id: resolvedShopId ?? freshUser.active_shop_id ?? null,
        }
        setStoredAuthUser(enrichedUser)
        setUser(enrichedUser)
        if (resolvedShopId != null && resolvedShopId !== storedShopId) {
          setActiveShopId(resolvedShopId)
        }
        return enrichedUser
      })
      .catch(() => null)
      .finally(() => {
        refreshingRef.current = null
      })

    refreshingRef.current = promise
    return promise
  }, [])

  // Hidrata sessão do localStorage no mount
  useEffect(() => {
    const storedToken = getToken()
    const storedUser = getStoredAuthUser<UserData>()

    if (!storedToken) {
      setTokenState(null)
      setUser(null)
      setIsLoading(false)
      return
    }

    setTokenState(storedToken)
    if (storedUser) {
      setUser(storedUser)
      const currentShopId = getActiveShopId()
      if (!currentShopId) {
        const initialId = pickInitialShopId(storedUser)
        if (initialId) setActiveShopId(initialId)
      }
    }
    setIsLoading(false)
  }, [])

  // Sincroniza /auth/me ao entrar em rotas do lojista/entregador para garantir
  // group, is_master, active_shop_id e accessible_shops sempre atualizados
  useEffect(() => {
    if (!isMerchantRoute(pathname)) return
    const currentToken = getToken()
    if (!currentToken) return
    setTokenState(currentToken)
    refreshSession()
  }, [pathname, refreshSession])

  const register = useCallback(
    async (data: RegisterData) => {
      const response = await registerShop(data)
      toast.success('Loja cadastrada com sucesso!')
      router.push('/pending-approval')
      return response
    },
    [router],
  )

  const login = useCallback(
    async (data: LoginData): Promise<LoginResponse> => {
      try {
        const response = await loginUser(data)
        const accessible = response.user.accessible_shops ?? []
        const hasApprovedShop =
          accessible.length > 0
            ? accessible.some((s) => s.approved && !s.blocked)
            : response.user.shop?.attributes?.approved !== false

        const initialShopId = pickInitialShopId(response.user)

        if (!hasApprovedShop) {
          applySession(response.token, response.user, initialShopId)
          router.push('/pending-approval')
          return response
        }

        applySession(response.token, response.user, initialShopId)
        toast.success('Você entrou na sua conta')

        const effectiveIsMaster = checkIsMaster(response.user)
        if (!effectiveIsMaster && response.user?.role === 'delivery_man') {
          router.push('/delivery')
        } else {
          router.push('/admin')
        }

        return response
      } catch (error: unknown) {
        const axiosError = error as { response?: { data?: { error?: string } } }
        const errorMessage = axiosError.response?.data?.error || 'Erro ao fazer login'
        toast.error(errorMessage)
        throw error
      }
    },
    [applySession, router],
  )

  const logout = useCallback(() => {
    removeToken()
    removeUser()
    removeStoredAuthUser()
    removeActiveShopId()
    disconnectSharedAdminCable()
    disconnectShopStatusCable()
    queryClient.clear()
    setTokenState(null)
    setUser(null)
    toast.success('Você saiu da sua conta')
    router.push('/login')
  }, [queryClient, router])

  const value = useMemo<AuthContextType>(() => {
    const currentToken = token ?? getToken()
    return {
      user,
      group: user?.group ?? null,
      isMaster: checkIsMaster(user),
      accessibleShops: user?.accessible_shops ?? [],
      isAuthenticated: !!currentToken,
      isLoading,
      token: currentToken,
      login,
      logout,
      register,
      refreshSession,
      applySession,
      updateStoredUser,
    }
  }, [user, token, isLoading, login, logout, register, refreshSession, applySession, updateStoredUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuthContext() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuthContext must be used within an AuthProvider')
  }
  return context
}
