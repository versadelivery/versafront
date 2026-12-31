import { createConsumer } from "@rails/actioncable"
import { ACTIVE_SHOP_CHANGED_EVENT, getActiveShopId, getToken } from "./auth"
import api from "@/api/config"
import { useEffect, useRef, useState, useCallback } from "react"

export interface AdminOrderAddressAttributes {
  id: number
  address: string
  number: string | null
  complement: string | null
  neighborhood: string | null
  reference: string | null
  latitude: string | null
  longitude: string | null
  store_latitude: string | null
  store_longitude: string | null
  distance_km: string | null
  duration_minutes: number | null
  delivery_fee_kind: string | null
  shop_delivery_neighborhood: unknown
}

export interface AdminOrderData {
  id: string
  type: string
  attributes: {
    id: number
    status: string
    total_price: string | null
    total_items_price: string | null
    delivery_fee: string | null
    discount_amount: string
    payment_adjustment_amount: string
    coupon_code: string | null
    // Pedido e entrega separados; `observation` é o texto único que a API monta para clientes antigos
    observation?: string | null
    order_observation?: string | null
    delivery_observation?: string | null
    withdrawal: boolean
    payment_method: string
    change_for?: string | number | null
    created_at: string
    paid_at?: string | null
    accepted_at?: string | null
    ready_at?: string | null
    left_for_delivery_at?: string | null
    delivery_person?: string | null
    // Pedido agendado: horário combinado; pending = ainda aguardando (fica na aba Agendados)
    scheduled_for?: string | null
    scheduled_confirmed_at?: string | null
    scheduled_released_at?: string | null
    scheduled_pending?: boolean
    items: {
      data: any[]
    }
    address: {
      data: { id: string; type: string; attributes: AdminOrderAddressAttributes } | null
    }
    group_id?: number
    published_shops_count?: number
    is_multishop?: boolean
    shop: {
      data: {
        id: string
        type: string
        attributes: {
          cellphone: string
          name: string
          slug: string
          address: string
          description: string
          image_url: string
          group_id?: number
          group_slug?: string | null
          group_name?: string | null
          published_shops_count?: number
          is_multishop?: boolean
        }
      }
    }
    customer: {
      data: {
        id: string
        type: string
        attributes: {
          id: number
          name: string
          email: string
          cellphone: string
        }
      }
    }
  }
}

export function createAdminCableWithToken() {
  const token = getToken()
  if (!token) return null

  const base = process.env.NEXT_PUBLIC_CABLE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
  const parsed = new URL(base.includes('://') ? base : `https://${base}`)
  // ws: só em desenvolvimento local. Em qualquer outro host é wss: sempre — uma base configurada como http:/ws:
  // (comum em NEXT_PUBLIC_API_URL) em página HTTPS lança SecurityError e derruba o painel inteiro.
  const isLocal = /^(localhost$|127\.|10\.|192\.168\.|\[::1\]$)/.test(parsed.hostname)
  const protocol = isLocal && (parsed.protocol === 'http:' || parsed.protocol === 'ws:') ? 'ws:' : 'wss:'
  const cableUrl = `${protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '')}/cable?token=${encodeURIComponent(token)}`

  try {
    return createConsumer(cableUrl)
  } catch (e) {
    console.error('Failed to create ActionCable consumer:', e)
    return null
  }
}

export type AdminCableStatus = 'connecting' | 'connected' | 'disconnected'
// `snapshot`: lista completa do dia (substitui o que está na tela). `upsert`: um pedido que mudou (entra no lugar do antigo).
export type AdminOrdersEventKind = 'snapshot' | 'upsert'

// Uma conexão só por aba + loja ativa: incluir `shopId` na chave do singleton garante que ao trocar
// de loja o consumidor antigo desconecta e uma nova subscrição é aberta para a nova unidade.
let sharedAdminCable: { token: string; shopId: number | null; consumer: any; users: number } | null = null

export function disconnectSharedAdminCable() {
  if (sharedAdminCable) {
    try {
      sharedAdminCable.consumer.disconnect()
    } catch {
      /* noop */
    }
    sharedAdminCable = null
  }
}

function acquireAdminCable(shopId: number | null) {
  const token = getToken()
  if (!token) return null
  if (sharedAdminCable && sharedAdminCable.token === token && sharedAdminCable.shopId === shopId) {
    sharedAdminCable.users += 1
    return sharedAdminCable.consumer
  }
  sharedAdminCable?.consumer.disconnect()
  const consumer = createAdminCableWithToken()
  sharedAdminCable = consumer ? { token, shopId, consumer, users: 1 } : null
  return consumer
}

function releaseAdminCable(consumer: any) {
  if (!sharedAdminCable || sharedAdminCable.consumer !== consumer) return
  sharedAdminCable.users -= 1
  if (sharedAdminCable.users <= 0) {
    consumer.disconnect()
    sharedAdminCable = null
  }
}

export function useAdminActionCable(explicitShopId?: number | null) {
  const [connectionStatus, setConnectionStatus] = useState<AdminCableStatus>('connecting')
  const [isConnected, setIsConnected] = useState(false)
  const [cableGeneration, setCableGeneration] = useState(0)
  const [activeShopId, setActiveShopIdState] = useState<number | null>(() =>
    explicitShopId !== undefined ? explicitShopId : getActiveShopId()
  )
  const cableRef = useRef<any>(null)
  const subscriptionRef = useRef<any>(null)
  // pending confirmations: orderId -> array of pending promises waiting server confirmation
  const pendingConfirmationsRef = useRef<Record<string, Array<any>>>({});

  useEffect(() => {
    if (explicitShopId !== undefined) {
      setActiveShopIdState(explicitShopId)
      return
    }
    setActiveShopIdState(getActiveShopId())
    const handleShopChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ shopId?: number | null }>).detail
      setActiveShopIdState(detail?.shopId ?? getActiveShopId())
    }
    window.addEventListener(ACTIVE_SHOP_CHANGED_EVENT, handleShopChanged)
    return () => window.removeEventListener(ACTIVE_SHOP_CHANGED_EVENT, handleShopChanged)
  }, [explicitShopId])

  useEffect(() => {
    let disposed = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    setConnectionStatus('connecting')

    const connect = () => {
      if (disposed || cableRef.current) return
      const token = getToken()
      if (!token) {
        retryTimer = setTimeout(connect, 250)
        return
      }
      const cable = acquireAdminCable(activeShopId)
      if (cable) {
        cableRef.current = cable
        setCableGeneration((g) => g + 1)
        setIsConnected(true)
      }
    }
    connect()

    return () => {
      disposed = true
      if (retryTimer) clearTimeout(retryTimer)
      // Limpa confirmações pendentes da loja anterior
      Object.values(pendingConfirmationsRef.current).forEach((entries) => {
        entries.forEach((entry) => {
          if (entry.timeoutId) clearTimeout(entry.timeoutId)
        })
      })
      pendingConfirmationsRef.current = {}
      if (cableRef.current) {
        releaseAdminCable(cableRef.current)
        cableRef.current = null
        setIsConnected(false)
      }
    }
  }, [activeShopId])

  const subscribeToAdminOrders = useCallback((
    onData: (data: AdminOrderData[], kind: AdminOrdersEventKind) => void,
    onStatus?: (status: AdminCableStatus) => void,
    // `initialData: false`: só os eventos novos. A lista inicial vem pela API e a carga do socket atrasava a conexão.
    options?: { initialData?: boolean },
  ) => {
    if (!cableRef.current) {
      return () => {}
    }

    const subscription = cableRef.current.subscriptions.create(
      {
        channel: "OrderAdminChannel",
        ...(activeShopId ? { shop_id: activeShopId } : {}),
        ...(options?.initialData === false && { initial: "none" }),
      },
      {
        received: (rawPayload: any) => {
          const payload = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload
          if (!payload?.event) return

          // Evento inicial
          if (payload.event === "initial_order_admin_data") {
            onData(payload.data.data, 'snapshot')
          }

          // Eventos futuros: `order_upserted` traz só o pedido alterado; `order_updated` (formato antigo) traz a lista
          if (payload.event === "order_upserted" || payload.event === "order_updated") {
            // primeiro repassa os dados para o caller
            onData(payload.data.data, payload.event === "order_upserted" ? 'upsert' : 'snapshot')

            // então verifica se alguma confirmação pendente pode ser resolvida
            try {
              const orders: AdminOrderData[] = payload.data.data || []
              const pending = pendingConfirmationsRef.current || {}

              // Para cada pedido retornado, verificar promessas pendentes
              orders.forEach((socketOrder: AdminOrderData) => {
                const id = socketOrder.id
                const list = pending[id]
                if (!list || list.length === 0) return

                // status vindo do servidor (backend)
                const serverStatus: string = socketOrder.attributes.status

                const toKeep: Array<any> = []

                list.forEach((entry: any) => {
                  const { expectedStatus, expectedPaidAt, resolve, reject, timeoutId } = entry
                  let matched = false

                  // expectedStatus deve estar no formato backend
                  const frontendToBackend: Record<string, string> = {
                    'recebidos': 'received',
                    'aceitos': 'accepted',
                    'em_analise': 'in_analysis',
                    'em_preparo': 'in_preparation',
                    'prontos': 'ready',
                    'saiu': 'left_for_delivery',
                    'entregue': 'delivered',
                    'cancelled': 'cancelled'
                  }
                  const expectedBackendStatus = expectedStatus ? (frontendToBackend[expectedStatus] || expectedStatus) : undefined

                  if (expectedBackendStatus && expectedBackendStatus === serverStatus) {
                    matched = true
                  }

                  // Se a confirmação era sobre pagamento, checar paid flag
                  if (!matched && expectedPaidAt !== undefined) {
                    const paidAt = (socketOrder.attributes as any).paid_at || (socketOrder.attributes as any).paidAt
                    const serverPaid = !!paidAt
                    if (serverPaid === expectedPaidAt) {
                      matched = true
                    }
                  }

                  if (matched) {
                    clearTimeout(timeoutId)
                    resolve(true)
                  } else {
                    toKeep.push(entry)
                  }
                })

                if (toKeep.length > 0) {
                  pending[id] = toKeep
                } else {
                  delete pending[id]
                }
              })
            } catch (err) {
              console.error('Erro ao processar confirmações pendentes:', err)
            }
          }
        },
        connected: () => {
          setConnectionStatus('connected')
          onStatus?.('connected')
        },
        disconnected: () => {
          setConnectionStatus('disconnected')
          onStatus?.('disconnected')
        },
        rejected: () => {
          console.error('Subscrição admin rejeitada')
          setConnectionStatus('disconnected')
          onStatus?.('disconnected')
        }
      }
    )

    // Função para enviar atualização de pedido - usando perform diretamente
    const sendData = (data: any) => {
      if (subscription && subscription.perform) {
        subscription.perform('receive', data)
      }
    }

    // Armazenar tanto a subscription quanto a função send
    subscriptionRef.current = {
      subscription,
      send: sendData
    }

    return () => {
      if (subscription && subscription.unsubscribe) {
        subscription.unsubscribe()
      }
      subscriptionRef.current = null
    }
  }, [cableGeneration, activeShopId])

  const updateOrder = useCallback((orderId: string, status?: string, paid_at?: boolean, deliveryPerson?: string, cancellationReason?: string, cancellationReasonType?: string): Promise<boolean> => {
    console.log('🔄 updateOrder chamado:', { orderId, status, paid_at, deliveryPerson, cancellationReason, cancellationReasonType });
    
    return new Promise((resolve, reject) => {
      let event = "update_order";
      let updateData: any = {
        event: event,
        data: {
          id: orderId,
          ...(status && { status }),
          ...(paid_at !== undefined && { paid_at }),
          ...(deliveryPerson !== undefined && { delivery_person: deliveryPerson })
        }
      };

      // Se for cancelamento, usar evento específico
      if (status === 'cancelled') {
        event = "cancel_order";
        updateData = {
          event: event,
          data: {
            id: orderId,
            cancellation_reason_type: cancellationReasonType || "other",
            cancellation_reason: cancellationReason || "Cancelado pelo administrador"
          }
        };
      }

      // Se for saiu para entrega, usar evento específico (backend: left_for_delivery)
      if (status === 'left_for_delivery') {
        event = "left_for_delivery";
        updateData = {
          event: event,
          data: {
            id: orderId
          }
        };
      }

      // Se for entregue, usar evento específico (backend: delivered)
      if (status === 'delivered') {
        event = "delivered";
        updateData = {
          event: event,
          data: {
            id: orderId
          }
        };
      }

      // A persistência das ações operacionais passa pela API; o Cable fica
      // responsável por distribuir a atualização para as outras telas.
      const restData = { ...(updateData.data || {}) };
      if (status === 'cancelled' || status === 'left_for_delivery' || status === 'delivered') {
        restData.status = status;
      }
      api.patch(`/orders/${orderId}`, { order: restData })
        .then(() => resolve(true))
        .catch((error) => {
          console.error('❌ Falha ao persistir pedido pela API:', error);
          resolve(false);
        });
      return;

      console.log('📤 Enviando dados via websocket:', updateData);

      try {
        subscriptionRef.current.send(updateData);
        console.log('✅ Dados enviados com sucesso');

        // Registrar confirmação pendente: será resolvida quando o servidor enviar order_updated
        const pending = pendingConfirmationsRef.current || {}
        if (!pending[orderId]) pending[orderId] = []

        const timeoutId = setTimeout(() => {
          // Timeout: rejeitar/resolve false a confirmação pendente
          try {
            const list = pendingConfirmationsRef.current[orderId] || []
            // remover esta entrada se ainda existir
            pendingConfirmationsRef.current[orderId] = list.filter((e: any) => e.timeoutId !== timeoutId)
            resolve(false)
          } catch (err) {
            resolve(false)
          }
        }, 5000) // 5s timeout

        // Push entry
        pending[orderId].push({
          expectedStatus: status,
          expectedPaidAt: paid_at,
          resolve,
          reject,
          timeoutId
        })

        pendingConfirmationsRef.current = pending

      } catch (error) {
        console.error('❌ Erro ao enviar dados via websocket:', error);
        
        // Se houver erro, tentar reconectar
      if (cableRef.current) {
          console.log('🔄 Tentando reconectar...');
          try {
            // Reabre o mesmo consumidor (compartilhado com os outros componentes); as assinaturas voltam sozinhas
            const consumer = cableRef.current;
            consumer.disconnect();
            setTimeout(() => {
              consumer.connect();
              console.log('✅ Reconectado com sucesso');
            }, 1000);
          } catch (reconnectError) {
            console.error('❌ Erro ao reconectar:', reconnectError);
          }
        }
        
        resolve(false);
      }
    });
  }, [])

  // Devolve o pedido já gravado (como o servidor o viu), para a tela se atualizar sem esperar o tempo real
  const updateOrderDetails = useCallback(async (orderId: string, data: any): Promise<AdminOrderData | null> => {
    // Campos que a API de edição aceita (PATCH /orders/:id/edit)
    const order: any = {};
    for (const key of ['customer', 'address', 'shop', 'items', 'total', 'payment_method', 'payments', 'removed_item_ids', 'new_items', 'withdrawal', 'paid_at']) {
      if (data[key] !== undefined) order[key] = data[key];
    }
    if (data.deliveryPerson !== undefined) order.delivery_person = data.deliveryPerson;

    // Via REST (igual às ações de status): o WebSocket não confirma entrega e
    // descartava a edição em silêncio quando a conexão não estava ativa.
    try {
      const response = await api.patch(`/orders/${orderId}/edit`, { order });
      return (response.data?.order?.data ?? null) as AdminOrderData | null;
    } catch (error: any) {
      console.error('❌ Falha ao editar pedido pela API:', error);
      const message = error?.response?.data?.error;
      throw new Error(typeof message === 'string' ? message : 'Não foi possível salvar as alterações do pedido');
    }
  }, []);

  const disconnect = useCallback(() => {
    if (cableRef.current) {
      cableRef.current.disconnect()
      setIsConnected(false)
    }
  }, [])

  return {
    subscribeToAdminOrders,
    updateOrder,
    updateOrderDetails,
    disconnect,
    connectionStatus,
    isConnected: () => isConnected
  }
} 
