export interface ShopData {
  data: {
    id: string;
    type: string;
    attributes: {
      cellphone: string;
      name: string;
      slug: string;
      address: string | null;
      email: string | null;
      image_url: string | null;
      is_closed: boolean;
      shop_status: any;
      catalog_groups: {
        data: CatalogGroup[];
      };
      shop_delivery_config: {
        data: {
          attributes: {
            delivery_fee_kind: 'to_be_agreed' | 'fixed' | 'per_neighborhood' | 'per_km';
            amount: number;
            min_value_free_delivery: number | null;
            minimum_order_value: number | null;
            delivery_time_min?: number | null;
            delivery_time_max?: number | null;
            accepts_delivery?: boolean;
            accepts_pickup?: boolean;
            latitude: string | number | null;
            longitude: string | number | null;
            location_address: string | null;
            max_delivery_distance_km: string | number | null;
            shop_delivery_neighborhoods: {
              data: Array<{
                id: string;
                type: string;
                attributes: {
                  name: string;
                  amount: number;
                  min_value_free_delivery: number | null;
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
                };
              }>;
            };
          };
        };
      } | null;
      shop_payment_config: {
        data: {
          attributes: {
            cash: boolean;
            debit: boolean;
            credit: boolean;
            manual_pix: boolean;
            manual_pix_payment_moment?: 'on_delivery' | 'on_order' | null;
            pix_key?: string | null;
            food_voucher: boolean;
            store_credit: boolean;
            asaas_pix: boolean;
            allow_split_payment?: boolean;
            payment_methods_order?: string[];
          };
        };
      } | null;
      shop_schedule_config: any;
    };
  };
}

export interface CatalogGroup {
  id: string;
  type: string;
  attributes: {
    name: string;
    description: string;
    priority: number;
    image_url: string | null;
    items: {
      data: Array<{
        data: CatalogItem
      }>;
    };
  };
}

export interface CatalogItem {
  id: string;
  type: string;
  attributes: {
    name: string;
    print_name?: string | null;
    description: string;
    item_type: 'unit' | 'weight_per_g' | 'weight_per_kg';
    price: number;
    price_with_discount: number | null;
    starting_price?: number | null;
    measure_interval: number | null;
    min_weight: number | null;
    max_weight: number | null;
    priority: number;
    image_url: string | null;
    prepare_methods_limit?: number | null;
    assembly_pricing_mode?: 'sum' | 'highest';
    step_images_enabled?: boolean;
    cost?: number | null;
    ncm_code?: string | null;
    highlight?: boolean;
    sunday_active?: boolean;
    monday_active?: boolean;
    tuesday_active?: boolean;
    wednesday_active?: boolean;
    thursday_active?: boolean;
    friday_active?: boolean;
    saturday_active?: boolean;
    promotion_tag?: boolean;
    best_seller_tag?: boolean;
    new_tag?: boolean;
    available_delivery?: boolean;
    available_dine_in?: boolean;
    free_delivery_enabled?: boolean;
    free_delivery_scope?: 'all_areas' | 'selected_neighborhoods' | 'max_distance';
    free_delivery_max_distance_km?: number | null;
    free_delivery_neighborhood_ids?: number[];
    extra: {
      data: CatalogItemExtra[];
    };
    prepare_method: {
      data: CatalogItemPrepareMethod[];
    };
    steps: {
      data: CatalogItemStep[];
    };
    shared_complements: {
      data: Array<{
        id: string;
        attributes: {
          name: string;
          options: Array<{
            id: string;
            name: string;
            price: number;
          }>;
        };
      }>;
    };
    has_out_of_stock_ingredient?: boolean;
    ingredients?: Array<{
      id: number;
      name: string;
      in_stock: boolean;
    }>;
  };
}

export interface CatalogItemExtra {
  id: string;
  type: string;
  attributes: {
    name: string;
    price: string;
  };
}

export interface CatalogItemPrepareMethod {
  id: string;
  type: string;
  attributes: {
    name: string;
  };
}

export interface CatalogItemStep {
  id: string;
  type: string;
  attributes: {
    name: string;
    description?: string | null;
    print_label?: string | null;
    include_in_print?: boolean;
    required?: boolean;
    options: {
      data: CatalogItemStepOption[];
    };
  };
}

export interface CatalogItemStepOption {
  id: string;
  type: string;
  attributes: {
    name: string;
    description?: string | null;
    price?: string;
    active?: boolean;
    image_url?: string | null;
    image_signed_id?: string | null;
  };
}

export interface ClientData {
  name: string;
  email: string;
  password?: string;
  cellphone: string;
  avatar_url?: string;
}

export interface ClientAuthData {
  customer: ClientData;
  token: string;
}
