interface CatalogItemStepOption {
  id: string;
  type: 'catalog_item_step_option';
  attributes: {
    name: string;
    description?: string | null;
    price?: string;
    active?: boolean;
    image_url?: string | null;
    image_signed_id?: string | null;
  };
}

interface CatalogItemStep {
  id: string;
  type: 'catalog_item_step';
  attributes: {
    name: string;
    required?: boolean;
    options: {
      data: CatalogItemStepOption[];
    };
  };
}

interface CatalogItemPrepareMethod {
  id: string;
  type: 'catalog_item_prepare_method';
  attributes: {
    name: string;
  };
}

interface CatalogItemExtra {
  id: string;
  type: 'catalog_item_extra';
  attributes: {
    name: string;
    price: string;
  };
}

export interface Item {
  name: string;
  active: boolean;
  description: string;
  item_type: 'unit' | 'weight_per_g' | 'weight_per_kg';
  price: number;
  price_with_discount: number | null;
  measure_interval: number | null;
  min_weight: number | null;
  max_weight: number | null;
  priority: number;
  image_url: string | null;
  cost?: number | null;
  ncm_code?: string | null;
  barcode?: string | null;
  scale_code?: number | null;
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
  available_catalog?: boolean;
  available_pdv?: boolean;
  shared_code?: boolean;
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
    data: any[];
  };
  has_out_of_stock_ingredient?: boolean;
  ingredients?: Array<{
    id: number;
    name: string;
    in_stock: boolean;
  }>;
}

export interface CatalogItemAttributes {
  prepare_methods_limit?: number | null;
  assembly_pricing_mode?: 'sum' | 'highest';
  step_images_enabled?: boolean;
  assembly_print_label?: string | null;
  prepare_print_label?: string | null;
  extras_print_label?: string | null;
  name: string;
  active: boolean;
  description: string;
  item_type: string;
  price: number;
  price_with_discount: number;
  measure_interval: number | null;
  min_weight: number | null;
  max_weight: number | null;
  priority: number;
  image_url: string;
  cost?: number | null;
  ncm_code?: string | null;
  barcode?: string | null;
  scale_code?: number | null;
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
  available_catalog?: boolean;
  available_pdv?: boolean;
  shared_code?: boolean;
  free_delivery_enabled?: boolean;
  free_delivery_scope?: 'all_areas' | 'selected_neighborhoods' | 'max_distance';
  free_delivery_max_distance_km?: number | null;
  free_delivery_neighborhood_ids?: number[];
  group?: {
    data: any;
  };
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
    data: any[];
  };
  has_out_of_stock_ingredient?: boolean;
  ingredients?: Array<{
    id: number;
    name: string;
    in_stock: boolean;
  }>;
}


export interface CatalogItemResponse {
  data: {
    id: string;
    type: 'catalog_item_with_group';
    attributes: CatalogItemAttributes
  }
}

interface CatalogItem {
  id: string;
  type: 'catalog_item';
  attributes: Item
}
