export interface ShopResponse {
  data: {
    id: string
    type: string
    attributes: {
      cellphone: string
      name: string
      slug: string
      address?: string | null
      image_url?: string | null
      welcome_message?: string | null
      scheduling_mode?: "disabled" | "delivery_and_pickup" | "delivery_only" | "pickup_only"
      banner_text?: string | null
      banner_active?: boolean
      header_color?: string | null
      background_color?: string | null
      group_color?: string | null
      catalog_layout?: string | null
      accent_color?: string | null
      status_text_color?: string | null
      business_category?: string | null
      shop_delivery_config: {
        data: {
          id: string
          type: string
          attributes: {
            delivery_fee_kind: "to_be_agreed" | "fixed" | "per_neighborhood" | "per_km"
            amount: number
            min_value_free_delivery: string | null
            minimum_order_value: number | null
            pickup_adjustment_type?: 'none' | 'discount' | 'surcharge'
            accepts_delivery?: boolean
            accepts_pickup?: boolean
            pickup_adjustment_value?: number | string
            pickup_value_type?: 'fixed' | 'percentage'
            latitude: string | null
            longitude: string | null
            location_address: string | null
            max_delivery_distance_km: string | null
            shop_delivery_neighborhoods: {
              data: Array<{
                id: string
                type: string
                attributes: {
                  name: string
                  amount: number
                  min_value_free_delivery: string | null
                }
              }>
            }
            shop_delivery_distance_tiers: {
              data: Array<{
                id: string
                type: string
                attributes: {
                  min_km: string
                  max_km: string | null
                  amount: string
                  min_value_free_delivery?: string | null
                }
              }>
            }
          }
        }
      }
      shop_payment_config: {
        data: {
          id: string
          type: string
          attributes: {
            cash: boolean
            debit: boolean
            credit: boolean
            manual_pix: boolean
            manual_pix_payment_moment?: 'on_delivery' | 'on_order' | null
            pix_key?: string | null
            food_voucher: boolean
            store_credit: boolean
            asaas_pix: boolean
            allow_split_payment?: boolean
            payment_methods_order?: string[]
            cash_adjustment_type: string
            cash_adjustment_value: string
            cash_value_type: string
            debit_adjustment_type: string
            debit_adjustment_value: string
            debit_value_type: string
            credit_adjustment_type: string
            credit_adjustment_value: string
            credit_value_type: string
            manual_pix_adjustment_type: string
            manual_pix_adjustment_value: string
            manual_pix_value_type: string
          }
        }
      }
      shop_status?: {
        is_open: boolean
        current_time?: string
        timezone?: string
      }
      shop_hours?: Record<string, string | boolean | null>
      catalog_groups: {
        data: Array<{
          id: string
          type: string
          attributes: {
            name: string
            description: string
            priority: number
            items: Array<{
              data: {
                id: string
                type: string
                attributes: {
                  name: string
                  description: string
                  item_type: 'unit' | 'weight' | 'volume'
                  unit_of_measurement: string | null
                  price: string
                  price_with_discount: string | null
                  measure_interval: string | null
                  min_weight: string | null
                  max_weight: string | null
                  priority: number
                  image_url: string | null
                  prepare_methods_limit?: number | null
                  assembly_pricing_mode?: 'sum' | 'highest'
                  extra: {
                    data: Array<{
                      id: string
                      type: string
                      attributes: {
                        name: string
                        price: string
                      }
                    }>
                  }
                  prepare_method: {
                    data: Array<{
                      id: string
                      type: string
                      attributes: {
                        name: string
                      }
                    }>
                  }
                  steps: {
                    data: Array<{
                      id: string
                      type: string
                      attributes: {
                        name: string
                        required?: boolean
                        options: {
                          data: Array<{
                            id: string
                            type: string
                            attributes: {
                              name: string
                              price?: string
                            }
                          }>
                        }
                      }
                    }>
                  }
                }
              }
            }>
          }
        }>
      }
      catalog_categories?: {
        data: Array<{
          id: string
          type: string
          attributes: {
            name: string
            description?: string | null
            image_url?: string | null
            priority: number
            active: boolean
            groups: { data: Array<any> }
          }
        }>
      }
    }
  }
}

export interface Group {
  storeName: string
  id: string
  name: string
  description: string
  order: number
  isActive: boolean
  items: Item[]
  cellphone: string
}

export interface Item {
  id: string
  type: string
  attributes: {
    name: string
    description: string
    item_type: 'unit' | 'weight' | 'volume'
    unit_of_measurement: string | null
    price: string
    price_with_discount: string | null
    measure_interval: string | null
    min_weight: string | null
    max_weight: string | null
    priority: number
    image_url: string | null
    prepare_methods_limit?: number | null
    assembly_pricing_mode?: 'sum' | 'highest'
    extra: {
      data: Array<{
        id: string
        type: string
        attributes: {
          name: string
          price: string
        }
      }>
    }
    prepare_method: {
      data: Array<{
        id: string
        type: string
        attributes: {
          name: string
        }
      }>
    }
    steps: {
      data: Array<{
        id: string
        type: string
        attributes: {
          name: string
          required?: boolean
          options: {
            data: Array<{
              id: string
              type: string
              attributes: {
                name: string
                price?: string
              }
            }>
          }
        }
      }>
    }
  }
  isFavorite?: boolean
}
