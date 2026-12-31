import { createConsumer } from "@rails/actioncable"
import { ACTIVE_SHOP_CHANGED_EVENT, getActiveShopId, getClientToken, getToken } from "./auth"
import { useEffect, useRef, useState } from "react"
import { ActionCableOrderData } from "@/types/order"

export function createCableWithToken() {
  const token = getToken() || getClientToken()
  if (!token) return null

  const base = process.env.NEXT_PUBLIC_CABLE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
  const parsed = new URL(base.includes('://') ? base : `https://${base}`)
  const isLocal = /^(localhost$|127\.|10\.|192\.168\.|\[::1\]$)/.test(parsed.hostname)
  const protocol = isLocal && (parsed.protocol === 'http:' || parsed.protocol === 'ws:') ? 'ws:' : 'wss:'
  const cableUrl = `${protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '')}/cable?token=${encodeURIComponent(token)}`
  return createConsumer(cableUrl)
}

// Singleton por (token, shopId) para o ShopStatusChannel — desconecta e reconecta ao trocar de loja
let sharedShopStatusCable: { token: string; shopId: number | null; consumer: any; users: number } | null = null

export function disconnectShopStatusCable() {
  if (sharedShopStatusCable) {
    try {
      sharedShopStatusCable.consumer.disconnect()
    } catch {
      /* noop */
    }
    sharedShopStatusCable = null
  }
}

function acquireShopStatusCable(shopId: number | null) {
  const token = getToken()
  if (!token) return null
  if (sharedShopStatusCable && sharedShopStatusCable.token === token && sharedShopStatusCable.shopId === shopId) {
    sharedShopStatusCable.users += 1
    return sharedShopStatusCable.consumer
  }
  sharedShopStatusCable?.consumer.disconnect()
  const consumer = createCableWithToken()
  sharedShopStatusCable = consumer ? { token, shopId, consumer, users: 1 } : null
  return consumer
}

function releaseShopStatusCable(consumer: any) {
  if (!sharedShopStatusCable || sharedShopStatusCable.consumer !== consumer) return
  sharedShopStatusCable.users -= 1
  if (sharedShopStatusCable.users <= 0) {
    consumer.disconnect()
    sharedShopStatusCable = null
  }
}

export function subscribeToShopStatus(
  shopId: number | string | null | undefined,
  callbacks: {
    received: (data: { event: string }) => void
    connected?: () => void
    disconnected?: () => void
    rejected?: () => void
  },
) {
  const parsedShopId = shopId != null && shopId !== '' ? Number(shopId) : getActiveShopId()
  const normalizedShopId = parsedShopId != null && Number.isFinite(parsedShopId) && parsedShopId > 0 ? parsedShopId : null
  const consumer = acquireShopStatusCable(normalizedShopId)
  if (!consumer) return () => {}

  const subscription = consumer.subscriptions.create(
    {
      channel: "ShopStatusChannel",
      ...(normalizedShopId ? { shop_id: normalizedShopId } : {}),
    },
    {
      received: callbacks.received,
      connected: callbacks.connected,
      disconnected: callbacks.disconnected,
      rejected: callbacks.rejected,
    },
  )

  return () => {
    try {
      subscription.unsubscribe()
    } catch {
      /* noop */
    }
    releaseShopStatusCable(consumer)
  }
}

export function useShopStatusChannel(
  onEvent: (data: { event: string }) => void,
  explicitShopId?: number | string | null,
) {
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent

  const [shopId, setShopId] = useState<number | null>(() => {
    if (explicitShopId !== undefined && explicitShopId !== null && explicitShopId !== '') {
      const n = Number(explicitShopId)
      return Number.isFinite(n) && n > 0 ? n : null
    }
    return getActiveShopId()
  })

  useEffect(() => {
    if (explicitShopId !== undefined) {
      const n = explicitShopId != null && explicitShopId !== '' ? Number(explicitShopId) : null
      setShopId(n != null && Number.isFinite(n) && n > 0 ? n : null)
      return
    }
    setShopId(getActiveShopId())
    const handleChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ shopId?: number | null }>).detail
      setShopId(detail?.shopId ?? getActiveShopId())
    }
    window.addEventListener(ACTIVE_SHOP_CHANGED_EVENT, handleChanged)
    return () => window.removeEventListener(ACTIVE_SHOP_CHANGED_EVENT, handleChanged)
  }, [explicitShopId])

  useEffect(() => {
    const unsubscribe = subscribeToShopStatus(shopId, {
      received: (data) => onEventRef.current(data),
    })
    return unsubscribe
  }, [shopId])
}

export function useActionCable() {
  const [isConnected, setIsConnected] = useState(false)
  const cableRef = useRef<any>(null)

  useEffect(() => {
    const token = getClientToken()
    if (token) {
      const cable = createCableWithToken()
      if (cable) {
        cableRef.current = cable
        setIsConnected(true)
      }
    }

    return () => {
      if (cableRef.current) {
        cableRef.current.disconnect()
        setIsConnected(false)
      }
    }
  }, [])

  const subscribeToOrder = (orderId: string, onData: (data: ActionCableOrderData) => void) => {
    if (!cableRef.current) {
      console.error('Cable não está conectado')
      return () => {}
    }

    const subscription = cableRef.current.subscriptions.create(
      {
        channel: "OrderChannel",
        id: orderId,
      },
      {
        received: (payload: any) => {
          if (!payload?.event) return

          // Evento inicial
          if (payload.event === "initial_order_data") {
            onData(payload.data.data)
          }

          // Eventos futuros
          if (payload.event === "order_updated") {
            onData(payload.data.data)
          }
        },
        connected: () => {
          console.log('Subscrição conectada para o pedido:', orderId)
        },
        disconnected: () => {
          console.log('Subscrição desconectada para o pedido:', orderId)
        },
        rejected: () => {
          console.error('Subscrição rejeitada para o pedido:', orderId)
        }
      }
    )

    return () => {
      subscription.unsubscribe()
    }
  }

  const disconnect = () => {
    if (cableRef.current) {
      cableRef.current.disconnect()
      setIsConnected(false)
    }
  }

  return {
    subscribeToOrder,
    disconnect,
    isConnected: () => isConnected
  }
}
