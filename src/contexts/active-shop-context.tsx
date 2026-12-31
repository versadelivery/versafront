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
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthContext } from '@/contexts/auth-context'
import type { AccessibleShop, ShopGroupSummary } from '@/types/utils'
import {
  ACTIVE_SHOP_CHANGED_EVENT,
  getActiveShopId,
  removeActiveShopId,
  setActiveShopId,
  SHOP_ACCESS_DENIED_EVENT,
  SHOP_UNAUTHORIZED_EVENT,
} from '@/lib/auth'
import { disconnectSharedAdminCable } from '@/lib/admin-cable'
import { disconnectShopStatusCable } from '@/lib/cable'

export interface ActiveShopContextValue {
  activeShopId: number | null
  activeShop: AccessibleShop | null
  accessibleShops: AccessibleShop[]
  group: ShopGroupSummary | null
  isMaster: boolean
  isMultishop: boolean
  isShopReady: boolean
  publishedShopsCount: number
  switchShop: (shopId: number) => boolean
  refreshShops: () => Promise<void>
}

const ActiveShopContext = createContext<ActiveShopContextValue | undefined>(undefined)

function pickValidShop(
  shops: AccessibleShop[],
  preferredId: number | null,
  excludeShopId?: number | null,
): AccessibleShop | null {
  const candidates = excludeShopId != null ? shops.filter((s) => s.id !== excludeShopId) : shops
  if (candidates.length === 0) return null

  if (preferredId != null) {
    const exact = candidates.find((s) => s.id === preferredId && s.approved && !s.blocked)
    if (exact) return exact
  }
  const firstApproved = candidates.find((s) => s.approved && !s.blocked)
  if (firstApproved) return firstApproved
  if (preferredId != null) {
    const exactAny = candidates.find((s) => s.id === preferredId)
    if (exactAny) return exactAny
  }
  return candidates[0] ?? null
}

export function ActiveShopProvider({ children }: { children: ReactNode }) {
  const {
    user,
    group,
    isMaster,
    isLoading: authLoading,
    accessibleShops,
    refreshSession,
    updateStoredUser,
  } = useAuthContext()
  const queryClient = useQueryClient()
  const [activeShopId, setActiveShopIdState] = useState<number | null>(() => getActiveShopId())
  const [hydrated, setHydrated] = useState(false)
  const activeShopIdRef = useRef<number | null>(activeShopId)
  activeShopIdRef.current = activeShopId
  const lastDeniedToastAtRef = useRef<number>(0)

  // Sincroniza quando localStorage / setActiveShopId muda (ex.: login ou impersonate).
  // Limpa o QueryClient ANTES do re-render quando a troca veio de fora (ex.: impersonate),
  // nunca em um useEffect pós-commit (que apagaria queries recém-criadas pelos filhos).
  useEffect(() => {
    const initial = getActiveShopId()
    setActiveShopIdState(initial)
    activeShopIdRef.current = initial
    setHydrated(true)

    const syncFromStorage = () => {
      const next = getActiveShopId()
      if (next !== activeShopIdRef.current) {
        activeShopIdRef.current = next
        setActiveShopIdState(next)
      }
    }
    window.addEventListener(ACTIVE_SHOP_CHANGED_EVENT, syncFromStorage)
    return () => window.removeEventListener(ACTIVE_SHOP_CHANGED_EVENT, syncFromStorage)
  }, [])

  // Garante que activeShopId seja sempre válido frente à lista accessible_shops do usuário.
  // Aguarda authLoading terminar para não zerar activeShopId durante o F5 antes do localStorage hidratar.
  useEffect(() => {
    if (authLoading) return

    if (!user) {
      if (activeShopIdRef.current !== null) {
        activeShopIdRef.current = null
        setActiveShopIdState(null)
      }
      return
    }

    const stored = getActiveShopId()
    const fallbackUserShopId = user.active_shop_id ?? (user.shop?.id ? Number(user.shop.id) : null)

    if (accessibleShops.length > 0) {
      const current = stored != null ? accessibleShops.find((s) => s.id === stored) : null
      if (current && ((current.approved && !current.blocked) || !accessibleShops.some((s) => s.approved && !s.blocked))) {
        if (activeShopIdRef.current !== current.id) {
          activeShopIdRef.current = current.id
          setActiveShopIdState(current.id)
        }
        return
      }

      const fallback = pickValidShop(accessibleShops, fallbackUserShopId)
      if (fallback && fallback.id !== activeShopIdRef.current) {
        void queryClient.cancelQueries()
        queryClient.clear()
        setActiveShopId(fallback.id)
        activeShopIdRef.current = fallback.id
        setActiveShopIdState(fallback.id)
      }
      return
    }

    // Fallback legado sem accessible_shops
    const legacyId = stored ?? fallbackUserShopId
    if (legacyId && legacyId !== activeShopIdRef.current) {
      setActiveShopId(legacyId)
      activeShopIdRef.current = legacyId
      setActiveShopIdState(legacyId)
    }
  }, [authLoading, user, accessibleShops, queryClient])

  const switchShop = useCallback(
    (nextShopId: number): boolean => {
      const parsed = Number(nextShopId)
      if (!Number.isFinite(parsed) || parsed <= 0) return false
      if (parsed === activeShopIdRef.current) return true

      const target = accessibleShops.find((s) => s.id === parsed)
      if (accessibleShops.length > 0 && !target) {
        toast.error('Você não tem acesso a esta loja.')
        return false
      }
      if (target && !target.approved) {
        toast.warning('Esta filial aguarda aprovação do administrador antes de ser acessada.')
        return false
      }
      if (target && target.blocked) {
        toast.error('Esta loja está bloqueada no momento.')
        return false
      }

      // 1) Cancela requisições em voo e limpa o QueryCache ANTES de montar a nova loja
      // 2) Persiste X-Shop-Id no localStorage e atualiza o estado para remontar <main key={parsed}>
      disconnectSharedAdminCable()
      disconnectShopStatusCable()
      void queryClient.cancelQueries()
      queryClient.clear()
      activeShopIdRef.current = parsed
      setActiveShopId(parsed)
      setActiveShopIdState(parsed)

      // Atualiza papel/permissões efetivos no auth_user em memória/storage para a nova loja
      updateStoredUser((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          active_shop_id: parsed,
          ...(target && !isMaster
            ? {
                role: target.role,
                permissions: target.permissions ?? prev.permissions,
              }
            : {}),
        }
      })

      if (target) {
        toast.success(`Loja ativa: ${target.name}`)
      }
      return true
    },
    [accessibleShops, isMaster, queryClient, updateStoredUser],
  )

  // Recuperação automática em 403 SHOP_ACCESS_DENIED ou SHOP_UNAUTHORIZED (quando há outra loja válida)
  useEffect(() => {
    const handleFallback = async (event: Event, isAccessDenied: boolean) => {
      const detail = (event as CustomEvent<{ shopId?: number | null; error?: string }>).detail
      const badShopId = detail?.shopId ?? getActiveShopId()

      const now = Date.now()
      const shouldToast = now - lastDeniedToastAtRef.current > 3000
      if (shouldToast) {
        lastDeniedToastAtRef.current = now
        toast.error(
          isAccessDenied
            ? 'Você não tem acesso à loja selecionada. Voltando para uma loja disponível.'
            : 'Esta unidade não está liberada no momento. Voltando para outra loja disponível.',
        )
      }

      // Limpa o X-Shop-Id inválido para que /auth/me resolva a loja padrão válida no servidor
      disconnectSharedAdminCable()
      disconnectShopStatusCable()
      void queryClient.cancelQueries()
      queryClient.clear()
      removeActiveShopId()

      const refreshed = await refreshSession()
      const freshShops = refreshed?.accessible_shops ?? accessibleShops
      const fallback = pickValidShop(freshShops, refreshed?.active_shop_id ?? null, badShopId)

      void queryClient.cancelQueries()
      queryClient.clear()
      if (fallback) {
        activeShopIdRef.current = fallback.id
        setActiveShopId(fallback.id)
        setActiveShopIdState(fallback.id)
      } else {
        activeShopIdRef.current = null
        setActiveShopIdState(null)
      }
    }

    const onDenied = (e: Event) => {
      void handleFallback(e, true)
    }
    const onUnauthorized = (e: Event) => {
      void handleFallback(e, false)
    }

    window.addEventListener(SHOP_ACCESS_DENIED_EVENT, onDenied)
    window.addEventListener(SHOP_UNAUTHORIZED_EVENT, onUnauthorized)
    return () => {
      window.removeEventListener(SHOP_ACCESS_DENIED_EVENT, onDenied)
      window.removeEventListener(SHOP_UNAUTHORIZED_EVENT, onUnauthorized)
    }
  }, [accessibleShops, queryClient, refreshSession])

  const refreshShops = useCallback(async () => {
    await refreshSession()
  }, [refreshSession])

  const value = useMemo<ActiveShopContextValue>(() => {
    const activeShop =
      accessibleShops.find((s) => s.id === activeShopId) ??
      accessibleShops[0] ??
      null
    const publishedShopsCount =
      group?.published_shops_count ??
      accessibleShops.filter((s) => s.status === 'published' && s.approved && !s.blocked).length
    const isMultishop = accessibleShops.length > 1 || publishedShopsCount > 1
    const expectsShop = Boolean(user && (accessibleShops.length > 0 || user.active_shop_id || user.shop?.id))
    const isShopReady = hydrated && !authLoading && (!expectsShop || activeShopId != null)

    return {
      activeShopId,
      activeShop,
      accessibleShops,
      group,
      isMaster,
      isMultishop,
      isShopReady,
      publishedShopsCount,
      switchShop,
      refreshShops,
    }
  }, [activeShopId, accessibleShops, group, isMaster, hydrated, authLoading, user, switchShop, refreshShops])

  return <ActiveShopContext.Provider value={value}>{children}</ActiveShopContext.Provider>
}

export function useActiveShop() {
  const ctx = useContext(ActiveShopContext)
  if (!ctx) {
    throw new Error('useActiveShop must be used within an ActiveShopProvider')
  }
  return ctx
}

export function useOptionalActiveShop() {
  return useContext(ActiveShopContext)
}
