import api from "@/api/config";
import type { BillingTier } from "@/services/billing-tiers";

export interface ShopAttributes {
  id?: number;
  group_id?: number;
  group_slug?: string | null;
  group_name?: string | null;
  status?: 'draft' | 'published' | 'paused' | 'archived' | string;
  display_order?: number;
  published_shops_count?: number;
  is_multishop?: boolean;
  billing_delinquent?: boolean;
  approved?: boolean;
  cellphone: string;
  name: string;
  slug: string;
  address: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  description: string | null;
  email: string | null;
  image?: File | string | any;
  image_url?: string | any;
  auto_accept_orders?: boolean;
  // Agendamento de pedidos (padrão: disabled)
  scheduling_mode?: "disabled" | "delivery_and_pickup" | "delivery_only" | "pickup_only";
  scheduling_min_lead_minutes?: number;
  scheduling_max_days?: number;
  scheduling_slot_minutes?: number;
  barcode_not_found_action?: 'notice' | 'quick_create';
  scale_label_mode?: 'weight' | 'total';
  auto_open_cash_register?: boolean;
  auto_open_cash_register_time?: string | null;
  welcome_message?: string | null;
  banner_text?: string | null;
  banner_active?: boolean;
  header_color?: string | null;
  background_color?: string | null;
  group_color?: string | null;
  catalog_layout?: string | null;
  accent_color?: string | null;
  // Cor do texto "Aberto/Fechado agora" no catálogo; vazio = automática
  status_text_color?: string | null;
  // Banner do painel (/admin); sem ele vale a imagem padrão
  admin_banner?: File | null;
  admin_banner_url?: string | null;
  remove_admin_banner?: boolean;
  estimated_prep_time?: number | null;
  estimated_delivery_time?: number | null;
  business_category?: string | null;
  default_delivery_person_id?: number | string | null;
  default_delivery_person_name?: string | null;
  order_flow?: string[];
  shop_status?: {
    is_open: boolean;
    current_time?: string;
    today_open?: string | null;
    today_close?: string | null;
  };
  billing_status?: {
    tier: string;
    name: string;
    amount: number;
    color: string;
    monthly_revenue: number;
  };
  billing_tiers?: BillingTier[];
}

export interface ShopResponse {
  data: {
    id: string;
    type: string;
    attributes: ShopAttributes;
  };
}

export const shopService = {
  getShop: async () => {
    const response = await api.get<ShopResponse>("/shops");
    return response.data;
  },

  updateShop: async (data: { shop: Partial<ShopAttributes> }) => {
    const formData = new FormData();
    
    Object.entries(data.shop).forEach(([key, value]) => {
      if (value === undefined) return;
      if (key === 'image' || key === 'image_url') {
        if (value instanceof File) {
          formData.append('shop[image]', value);
        }
        return;
      }
      if (key === 'admin_banner' || key === 'admin_banner_url') {
        if (value instanceof File) formData.append('shop[admin_banner]', value);
        return;
      }
      formData.append(`shop[${key}]`, value === null ? '' : value);
    });
    const response = await api.put<ShopResponse>("/shops", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    
    return response.data;
  },
};
