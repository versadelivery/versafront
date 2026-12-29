import api from "@/api/config";

export type DeliveryFeeKind = "to_be_agreed" | "fixed" | "per_neighborhood" | "per_km";

export interface DeliveryNeighborhood {
  id: string;
  name: string;
  amount: number;
  min_value_free_delivery: number | null;
}

export interface DeliveryDistanceTier {
  id?: string;
  min_km: number;
  max_km: number | null;
  amount: number;
  /** Mínimo próprio da faixa; null = a faixa segue a Taxa Gratuita geral da loja */
  min_value_free_delivery: number | null;
}

export interface DeliveryConfig {
  id: string;
  delivery_fee_kind: DeliveryFeeKind;
  amount: number;
  min_value_free_delivery: number | null;
  minimum_order_value: number | null;
  delivery_time_min: number | null;
  delivery_time_max: number | null;
  latitude: number | null;
  longitude: number | null;
  location_address: string | null;
  max_delivery_distance_km: number | null;
  neighborhoods: DeliveryNeighborhood[];
  pickup_adjustment_type: "none" | "discount" | "surcharge";
  pickup_adjustment_value: number;
  pickup_value_type: "fixed" | "percentage";
  accepts_delivery: boolean;
  accepts_pickup: boolean;
  distanceTiers: DeliveryDistanceTier[];
}

export type OrderTypeAvailabilityInput = Partial<Pick<DeliveryConfig, "accepts_delivery" | "accepts_pickup">>;

// Entrega/retirada têm salvamento próprio (botões): o "Salvar" geral não envia esses campos,
// senão uma tela aberta há tempo desfaria o que foi mudado no painel de pedidos.
export type DeliveryConfigInput = Omit<
  DeliveryConfig,
  "id" | "neighborhoods" | "distanceTiers" | "accepts_delivery" | "accepts_pickup"
> & {
  distance_tiers?: DeliveryDistanceTier[];
};

interface ApiDeliveryConfig {
  data: {
    id: string;
    type: string;
    attributes: {
      delivery_fee_kind: DeliveryFeeKind;
      amount: number;
      min_value_free_delivery: string | null;
      minimum_order_value: string | null;
      delivery_time_min?: number | null;
      delivery_time_max?: number | null;
      pickup_adjustment_type?: "none" | "discount" | "surcharge";
      pickup_adjustment_value?: number | string;
      pickup_value_type?: "fixed" | "percentage";
      accepts_delivery?: boolean;
      accepts_pickup?: boolean;
      latitude: string | null;
      longitude: string | null;
      location_address: string | null;
      max_delivery_distance_km: string | null;
      shop_delivery_neighborhoods: {
        data: Array<{
          id: string;
          type: string;
          attributes: {
            name: string;
            amount: number;
            min_value_free_delivery: string | null;
          };
        }>;
      };
      shop_delivery_distance_tiers: {
        data: Array<{
          id: string;
          type: string;
          attributes: {
            min_km: string;
            max_km: string | null;
            amount: string;
            min_value_free_delivery?: string | null;
          };
        }>;
      };
    };
  };
}

const toNumber = (value: string | number | null | undefined): number | null =>
  value !== null && value !== undefined ? parseFloat(value.toString()) : null;

export const deliveryService = {
  getDeliveryConfig: async (): Promise<DeliveryConfig> => {
    const response = await api.get<ApiDeliveryConfig>("/shop_delivery_configs");
    const data = response.data.data;

    return {
      id: data.id,
      delivery_fee_kind: data.attributes.delivery_fee_kind,
      amount: data.attributes.amount,
      min_value_free_delivery: toNumber(data.attributes.min_value_free_delivery),
      minimum_order_value: toNumber(data.attributes.minimum_order_value),
      delivery_time_min: data.attributes.delivery_time_min ?? null,
      delivery_time_max: data.attributes.delivery_time_max ?? null,
      pickup_adjustment_type: data.attributes.pickup_adjustment_type || "none",
      pickup_adjustment_value: parseFloat(String(data.attributes.pickup_adjustment_value || 0)),
      pickup_value_type: data.attributes.pickup_value_type || "fixed",
      accepts_delivery: data.attributes.accepts_delivery ?? true,
      accepts_pickup: data.attributes.accepts_pickup ?? true,
      latitude: toNumber(data.attributes.latitude),
      longitude: toNumber(data.attributes.longitude),
      location_address: data.attributes.location_address,
      max_delivery_distance_km: toNumber(data.attributes.max_delivery_distance_km),
      neighborhoods: data.attributes.shop_delivery_neighborhoods.data.map(n => ({
        id: n.id,
        name: n.attributes.name,
        amount: n.attributes.amount,
        min_value_free_delivery: toNumber(n.attributes.min_value_free_delivery)
      })),
      distanceTiers: (data.attributes.shop_delivery_distance_tiers?.data ?? []).map(t => ({
        id: t.id,
        min_km: parseFloat(t.attributes.min_km),
        max_km: toNumber(t.attributes.max_km),
        amount: parseFloat(t.attributes.amount),
        min_value_free_delivery: toNumber(t.attributes.min_value_free_delivery)
      }))
    };
  },

  updateDeliveryConfig: async (data: DeliveryConfigInput) => {
    const response = await api.put<ApiDeliveryConfig>("/shop_delivery_configs", {
      shop_delivery_config: data
    });
    return response.data.data;
  },

  updateOrderTypeAvailability: async (data: OrderTypeAvailabilityInput) => {
    const response = await api.put<ApiDeliveryConfig>("/shop_delivery_configs", {
      shop_delivery_config: data
    });
    const attributes = response.data.data.attributes;
    return {
      accepts_delivery: attributes.accepts_delivery ?? true,
      accepts_pickup: attributes.accepts_pickup ?? true,
    };
  },

  createNeighborhood: async (data: Omit<DeliveryNeighborhood, "id">) => {
    const response = await api.post<{ data: DeliveryNeighborhood }>("/shop_delivery_neighborhoods", {
      shop_delivery_neighborhood: data
    });
    return response.data.data;
  },

  updateNeighborhood: async (id: string, data: Partial<DeliveryNeighborhood>) => {
    const response = await api.put<{ data: DeliveryNeighborhood }>(`/shop_delivery_neighborhoods/${id}`, {
      shop_delivery_neighborhood: data
    });
    return response.data.data;
  },

  deleteNeighborhood: async (id: string) => {
    await api.delete(`/shop_delivery_neighborhoods/${id}`);
  }
};
