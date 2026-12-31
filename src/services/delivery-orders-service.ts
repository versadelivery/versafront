import api from '@/api/config'
import { API_ENDPOINTS } from '@/api/routes'

export type DeliveryOrderStatus = 'ready' | 'left_for_delivery' | 'delivered'

export interface DeliveryOrderShop {
  id: number
  name: string
  slug?: string | null
  address?: string | null
  cellphone?: string | null
}

export interface DeliveryOrder {
  id: string
  type: string
  attributes: {
    id: string
    status: DeliveryOrderStatus
    total_price: number
    payment_method: string
    withdrawal: boolean
    created_at: string
    left_for_delivery_at: string | null
    shop?: DeliveryOrderShop | null
    customer: { name: string; cellphone: string }
    address: {
      data: {
        attributes: {
          address: string
          number: string | null
          neighborhood: string
          complement: string | null
          reference: string | null
          latitude: string | null
          longitude: string | null
          distance_km: string | null
        }
      } | null
    }
    observation?: string | null
    order_observation?: string | null
    delivery_observation?: string | null
    items: Array<{ name: string; quantity: number; item_type?: string | null; weight?: number | null; weight_total?: boolean | null; observation: string | null }>
  }
}

export interface DeliveryOrdersResponse {
  data: DeliveryOrder[]
}

export const deliveryOrdersService = {
  async getOrders(): Promise<DeliveryOrdersResponse> {
    const response = await api.get(API_ENDPOINTS.DELIVERY_ORDERS)
    return response.data
  },

  async updateStatus(
    orderId: string,
    status: 'left_for_delivery' | 'delivered'
  ): Promise<{ data: DeliveryOrder }> {
    const response = await api.patch(`${API_ENDPOINTS.DELIVERY_ORDERS}/${orderId}`, {
      order: { status },
    })
    return response.data
  },
}
