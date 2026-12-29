export interface OrderAddress {
  address: string;
  number?: string;
  neighborhood: string;
  complement?: string;
  reference?: string;
  shop_delivery_neighborhood_id?: number;
  latitude?: number;
  longitude?: number;
}

export interface OrderItem {
  catalog_item_id: number;
  quantity: number;
  weight?: number;
  observation?: string;
  selected_extras?: string[];
  selected_methods?: string[];
  selected_options?: Record<string, string>;
  selected_shared_complements?: string[];
}

export interface OrderData {
  shop_id: number;
  withdrawal: boolean;
  payment_method: string;
  address: OrderAddress;
  items: OrderItem[];
}

export interface CreateOrderRequest {
  order: {
    shop_id: number;
    withdrawal: boolean;
    payment_method: 'manual_pix' | 'asaas_pix' | 'credit' | 'debit' | 'cash' | 'store_credit' | 'food_voucher';
    // Pagamento dividido: exatamente 2 partes que somam o total do pedido
    payments?: { payment_method: string; amount: number }[];
    change_for?: number | null;
    customer_name?: string;
    customer_phone?: string;
    coupon_code?: string;
    observation?: string;
    delivery_observation?: string;
    // Entrega por km: taxa que o cliente viu. Se mudou, a API recusa com o valor novo
    expected_delivery_fee?: number;
    table_session_id?: number;
    // PDV: grava o endereço de entrega como padrão do cliente
    set_default_address?: boolean;
    address: {
      address: string;
      number?: string;
      neighborhood: string;
      complement?: string;
      reference?: string;
      shop_delivery_neighborhood_id?: number;
      latitude?: number;
      longitude?: number;
    };
    items: OrderItem[];
  };
}

export interface CustomerInfo {
  name: string;
  email: string;
  phone: string;
  address: Address;
}

export interface Address {
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
}

export interface PaymentInfo {
  method: 'CREDIT_CARD' | 'DEBIT_CARD' | 'PIX' | 'BANK_SLIP';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface Order {
  id: string;
  shop_id: number;
  withdrawal: boolean;
  payment_method: string;
  status: OrderStatus;
  address: {
    address: string;
    neighborhood: string;
    complement?: string;
    reference?: string;
  };
  items: OrderItem[];
  total: number;
  created_at: string;
  updated_at: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export interface ActionCableOrderData {
  id: string
  type: string
  attributes: {
    id: number
    status: string
    total_price: string
    total_items_price: string
    delivery_fee: string
    discount_amount: string
    payment_adjustment_amount: string
    coupon_code: string | null
    observation?: string | null
    order_observation?: string | null
    delivery_observation?: string | null
    withdrawal: boolean
    payment_method: string
    change_for?: string | number | null
    created_at: string
    items: {
      data: Array<{
        id: string
        type: string
        attributes: {
          observation: string
          quantity: number
          price: string
          total_price: string
          item_type: string
          catalog_item: {
            data: {
              id: string
              type: string
              attributes: {
                name: string
                description: string
                item_type: string
                price: number
                price_with_discount: number | null
                measure_interval: number | null
                min_weight: number | null
                max_weight: number | null
                priority: number
                image_url: string
                extra: { data: any[] }
                prepare_method: { data: any[] }
                steps: { data: any[] }
              }
            }
          }
        }
      }>
    }
    address: {
      data: {
        id: string
        type: string
        attributes: {
          id: number
          address: string
          number: string | null
          complement: string
          neighborhood: string
          reference: string
          shop_delivery_neighborhood: string | null
          latitude: string | null
          longitude: string | null
          distance_km: string | null
          duration_minutes: number | null
          delivery_fee_kind: string | null
        }
      }
    }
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

export interface CableMessage {
  identifier: string
  message: {
    event: string
    data: {
      data: ActionCableOrderData
    }
  }
}

// Tipos para a API de pedidos do cliente
export interface CustomerOrderItem {
  id: string;
  type: "order_item";
  attributes: {
    observation: string;
    quantity: number;
    price: string;
    total_price: string;
    item_type: string;
    weight?: number | null;
    selected_extras?: Array<{ id: string; name: string; price: number }>;
    selected_prepare_methods?: Array<{ id: string; name: string }>;
    selected_steps?: Array<{
      id: string;
      step_name: string;
      option_name: string;
      catalog_item_step_id: string;
      catalog_item_step_option_id: string;
    }>;
    complements?: Array<{ id: string; name: string; price: number }>;
    catalog_item: {
      data: {
        id: string;
        type: "catalog_item";
        attributes: {
          name: string;
          description: string;
          item_type: string;
          price: number;
          price_with_discount: number | null;
          measure_interval: number | null;
          min_weight: number | null;
          max_weight: number | null;
          priority: number;
          image_url: string;
          extra: {
            data: Array<{
              id: string;
              type: "catalog_item_extra";
              attributes: {
                name: string;
                price: string;
              };
            }>;
          };
          prepare_method: {
            data: Array<{
              id: string;
              type: "catalog_item_prepare_method";
              attributes: {
                name: string;
              };
            }>;
          };
          steps: {
            data: Array<{
              id: string;
              type: "catalog_item_step";
              attributes: {
                name: string;
                options: {
                  data: Array<{
                    id: string;
                    type: "catalog_item_step_option";
                    attributes: {
                      name: string;
                    };
                  }>;
                };
              };
            }>;
          };
        };
      };
    };
  };
}

export interface CustomerOrder {
  id: string;
  type: "order";
  attributes: {
    public_token?: string | null;
    id: number;
    status: string;
    total_price: string | null;
    total_items_price: string | null;
    delivery_fee: string | null;
    discount_amount: string | null;
    payment_adjustment_amount: string | null;
    coupon_code: string | null;
    observation?: string | null;
    order_observation?: string | null;
    delivery_observation?: string | null;
    withdrawal: boolean;
    payment_method: string;
    created_at: string;
    items: {
      data: CustomerOrderItem[];
    };
    address: {
      data: {
        id: string;
        type: "order_address";
        attributes: {
          id: number;
          address: string;
          number: string | null;
          complement: string;
          neighborhood: string;
          reference: string;
          shop_delivery_neighborhood: string | null;
          latitude: string | null;
          longitude: string | null;
          distance_km: string | null;
          duration_minutes: number | null;
          delivery_fee_kind: string | null;
        };
      } | null;
    };
    shop: {
      data: {
        id: string;
        type: "reduced_shop";
        attributes: {
          cellphone: string;
          name: string;
          slug: string;
          address: string;
          description: string;
          image_url: string;
        };
      };
    };
    customer: {
      data: {
        id: string;
        type: "customer";
        attributes: {
          id: number;
          name: string;
          email: string;
          cellphone: string;
        };
      };
    };
  };
}

export interface CustomerOrdersResponse {
  data: CustomerOrder[];
}