import type { CustomerOrder, CustomerOrderItem } from "@/types/order"
import type { CatalogItem } from "@/app/(public)/[slug]/types"
import { calculateAssemblyPrice } from "../utils/assembly-pricing.ts"
import { lineTotal } from "../utils/pdv-price.ts"

export interface ReorderCartItem extends CatalogItem {
  cartId: string
  quantity: number
  weight?: number
  selectedExtras?: string[]
  selectedMethods?: string[]
  selectedOptions?: Record<string, string>
  selectedSharedComplements?: string[]
  totalPrice: number
}

export interface ValidatedOrderItem {
  orderItem: CustomerOrderItem
  catalogItem: CatalogItem | null
  isAvailable: boolean
}

export interface OrderValidation {
  validatedItems: ValidatedOrderItem[]
  allAvailable: boolean
  unavailableNames: string[]
  cartItems: ReorderCartItem[]
}

// ─── Catalog index ────────────────────────────────────────────────────────────

export function buildCatalogIndex(shopData: any): Map<string, CatalogItem> {
  const index = new Map<string, CatalogItem>()
  if (!shopData?.data?.attributes?.catalog_groups) return index

  const groups = shopData.data.attributes.catalog_groups
  const groupList: any[] = Array.isArray(groups) ? groups : (groups?.data ?? [])

  const dayKeys = [
    "sunday", "monday", "tuesday", "wednesday",
    "thursday", "friday", "saturday",
  ] as const
  const todayKey = `${dayKeys[new Date().getDay()]}_active`

  groupList.forEach((g: any) => {
    if (g.attributes?.active === false) return

    const rawItems = g.attributes?.items
    const items: any[] = Array.isArray(rawItems)
      ? rawItems
      : Array.isArray(rawItems?.data)
        ? rawItems.data.map((i: any) => i.data ?? i)
        : []

    items.forEach((raw: any) => {
      const item = raw.data ?? raw
      if (!item?.id) return
      const attrs = item.attributes ?? item
      if (attrs.active === false) return
      if (attrs[todayKey] === false) return
      if (attrs.has_out_of_stock_ingredient) return
      index.set(String(item.id), item as CatalogItem)
    })
  })

  return index
}

function getShopFromStorage(): any {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("shop") : null
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// ─── Price calculator ─────────────────────────────────────────────────────────

// Repete o peso que o cliente PEDIU (não o conferido na balança), dentro dos limites atuais do item.
// Peso de etiqueta (weight_total) é o de todas as unidades: o carrinho guarda o peso por unidade.
function unitWeight(catalogItem: CatalogItem, attrs: CustomerOrderItem["attributes"]): number {
  const extra = attrs as { weight_total?: boolean; requested_weight?: string | number | null; requested_weight_total?: boolean }
  const requested = Number(extra.requested_weight) || 0
  const total = requested ? extra.requested_weight_total : extra.weight_total
  const quantity = Number(attrs.quantity) || 1
  let weight = requested || Number(attrs.weight) || 0
  if (total && quantity > 1) weight = Math.round((weight / quantity) * 1000) / 1000
  const a = catalogItem.attributes as { item_type?: string; min_weight?: string | number | null; max_weight?: string | number | null }
  const min = Number(a.min_weight) || (a.item_type === "weight_per_g" ? 100 : 0.1)
  const max = Number(a.max_weight) || Infinity
  return Math.min(Math.max(weight, min), max)
}

// Mesma conta do detalhe do produto e da API (CalculateTotal): (base + adicionais + complementos + etapas) × quantidade.
// As etapas (sabores/tamanhos) entram pelo que sobrou de válido no catálogo de hoje.
function calcTotalPrice(
  catalogItem: CatalogItem,
  attrs: CustomerOrderItem["attributes"],
  selections: { extras: string[]; complements: string[]; options: Record<string, string> },
): number {
  const a = catalogItem.attributes
  const hasDiscount = a.price_with_discount !== null && Number(a.price_with_discount) < Number(a.price)
  const base = Number(hasDiscount ? a.price_with_discount : a.price) || 0
  const isWeight = a.item_type === "weight_per_kg" || a.item_type === "weight_per_g"

  const extras = selections.extras.reduce((sum, id) => {
    const found = a.extra.data.find((e: any) => String(e.id) === id)
    return sum + (found ? parseFloat(found.attributes.price) || 0 : 0)
  }, 0)

  const complements = selections.complements.reduce((sum, id) => {
    let price = 0
    ;(a.shared_complements?.data ?? []).forEach((group: any) => {
      const opt = group.attributes.options.find((o: any) => o.id.toString() === id)
      if (opt) price = Number(opt.price) || 0
    })
    return sum + price
  }, 0)

  const steps = calculateAssemblyPrice(a.steps.data, selections.options, a.assembly_pricing_mode || "sum")

  return lineTotal({
    basePrice: base,
    weight: isWeight && attrs.weight ? unitWeight(catalogItem, attrs) : undefined,
    extras,
    complements,
    steps,
    quantity: attrs.quantity,
  })
}

// Etapa obrigatória sem opção válida (a opção foi apagada/trocada no catálogo): o item não pode ser repetido como estava
export function missingRequiredStep(catalogItem: CatalogItem, options: Record<string, string>): boolean {
  return catalogItem.attributes.steps.data.some((step: any) => step.attributes.required !== false && !options[String(step.id)])
}

// ─── Cart item builder ────────────────────────────────────────────────────────

// Opções do pedido antigo que ainda existem no catálogo (ids por etapa → opção)
function validOptionsOf(catalogItem: CatalogItem, attrs: CustomerOrderItem["attributes"]): Record<string, string> {
  const validOptions: Record<string, string> = {}
  ;(attrs.selected_steps ?? []).forEach((step) => {
    const s = catalogItem.attributes.steps.data.find(
      (s: any) => String(s.id) === String(step.catalog_item_step_id),
    )
    const optOk = s?.attributes.options.data.some(
      (o: any) => String(o.id) === String(step.catalog_item_step_option_id),
    )
    if (s && optOk) validOptions[String(step.catalog_item_step_id)] = String(step.catalog_item_step_option_id)
  })
  return validOptions
}

function toCartItem(catalogItem: CatalogItem, attrs: CustomerOrderItem["attributes"]): ReorderCartItem {
  const isWeight = catalogItem.attributes.item_type === "weight_per_kg" || catalogItem.attributes.item_type === "weight_per_g"

  const validExtras = (attrs.selected_extras ?? [])
    .map((e) => String(e.id))
    .filter((id) => catalogItem.attributes.extra.data.some((e: any) => String(e.id) === id))

  const validMethods = (attrs.selected_prepare_methods ?? [])
    .map((pm) => String(pm.id))
    .filter((id) => catalogItem.attributes.prepare_method.data.some((m: any) => String(m.id) === id))

  const validOptions = validOptionsOf(catalogItem, attrs)

  const validComplements = (attrs.complements ?? [])
    .map((c) => String(c.id))
    .filter((id) =>
      (catalogItem.attributes.shared_complements?.data ?? []).some((group: any) =>
        group.attributes.options.some((o: any) => String(o.id) === id),
      ),
    )

  return {
    ...catalogItem,
    cartId: crypto.randomUUID(),
    quantity: attrs.quantity,
    weight: isWeight && attrs.weight ? unitWeight(catalogItem, attrs) : undefined,
    selectedExtras: validExtras,
    selectedMethods: validMethods,
    selectedOptions: validOptions,
    selectedSharedComplements: validComplements,
    totalPrice: calcTotalPrice(catalogItem, attrs, { extras: validExtras, complements: validComplements, options: validOptions }),
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function validateOrder(order: CustomerOrder, shopData?: any): OrderValidation {
  const data = shopData ?? getShopFromStorage()
  const index = buildCatalogIndex(data)
  const orderItems = order.attributes.items?.data ?? []

  const validatedItems: ValidatedOrderItem[] = orderItems.map((oi) => {
    const id = oi.attributes.catalog_item?.data?.id
    const catalogItem = id ? index.get(String(id)) ?? null : null
    const stale = !!catalogItem && missingRequiredStep(catalogItem, validOptionsOf(catalogItem, oi.attributes))
    return { orderItem: oi, catalogItem: stale ? null : catalogItem, isAvailable: !!catalogItem && !stale }
  })

  const unavailableNames = validatedItems
    .filter((v) => !v.isAvailable)
    .map((v) => v.orderItem.attributes.catalog_item?.data?.attributes?.name ?? "Item")

  const cartItems = validatedItems
    .filter((v) => v.isAvailable && v.catalogItem)
    .map((v) => toCartItem(v.catalogItem!, v.orderItem.attributes))

  return {
    validatedItems,
    allAvailable: unavailableNames.length === 0,
    unavailableNames,
    cartItems,
  }
}

export function commitReorder(cartItems: ReorderCartItem[], shopSlug: string): void {
  localStorage.setItem(`cart_${shopSlug}`, JSON.stringify(cartItems))
}
