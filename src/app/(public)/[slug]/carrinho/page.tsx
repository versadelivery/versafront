"use client"

import { useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Clock, Package, ShoppingCart, ChevronDown, Truck, PauseCircle } from "lucide-react"
import { useCart } from "../cart/cart-context"
import { useClient } from "../client-context"
import {
  getStorefrontFreeDeliveryBadge,
  isItemFreeDeliveryApplicableToShop,
  normalizeStorefrontDeliveryConfig,
} from "@/lib/free-delivery"
import { useShopStatusContext } from "@/contexts/ShopStatusContext"
import { formatPrice } from "../format-price"
import { CatalogItem } from "../types"
import Link from "next/link"
import Image from "next/image"
import { hiddenCategoryIds } from "../category-availability"
import { useShopBySlug } from "../use-slug"
import { getAvailability } from "@/lib/order-type-availability"
import { unitPriceFromTotal } from "@/lib/unit-price"
import {
  groupChooserPath,
  isShopPausedAttributes,
  resolveStoreRoute,
  storePath,
} from "@/lib/store-path"
import favicon from "@/public/logo/favicon.svg"
import logoInlineBlack from "@/public/logo/logo-inline-black.svg"

interface CartItem extends CatalogItem {
  cartId: string
  quantity: number
  weight?: number
  selectedExtras?: string[]
  selectedMethods?: string[]
  selectedOptions?: Record<string, string>
  selectedSharedComplements?: string[]
  observation?: string
  totalPrice: number
}

type DetailSection = { label: string; items: { name: string; price?: number }[] }

export default function CartPage() {
  const {
    items,
    totalItems,
    totalPrice,
    removeItem,
    updateItemQuantity,
    clearCart,
  } = useCart()
  const { isOpen: isShopOpen, isPaused: contextPaused, loading: shopStatusLoading, canSchedule } = useShopStatusContext()
  const { shop: contextShop } = useClient()
  const router = useRouter()
  const params = useParams()
  const groupSlugParam = typeof params?.slug === "string" ? params.slug : ""
  const shopSlugParam = typeof params?.shopSlug === "string" ? params.shopSlug : undefined
  // Disponibilidade vem da loja atual (API). O "shop" do localStorage é um retrato único, de qualquer loja/horário.
  const { data: freshShop } = useShopBySlug(groupSlugParam, shopSlugParam)
  const activeShop = freshShop ?? contextShop
  const activeShopAttrs = activeShop?.data?.attributes as any
  const route = resolveStoreRoute(params as any, activeShopAttrs)
  const catalogHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop)
  const checkoutHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop, "conferir")
  const isShopPaused = contextPaused || isShopPausedAttributes(activeShopAttrs)
  const isShopClosed = !isShopPaused && !isShopOpen && !canSchedule && !shopStatusLoading
  const publishedShopsCount = Number(
    activeShopAttrs?.published_shops_count ?? activeShopAttrs?.group?.published_shops_count ?? 1
  )

  const minimumOrderValue = Number(activeShop?.data?.attributes?.shop_delivery_config?.data?.attributes?.minimum_order_value) || 0
  const acceptsDelivery = getAvailability(activeShop?.data?.attributes?.shop_delivery_config?.data?.attributes).delivery
  const isBelowMinOrder = minimumOrderValue > 0 && totalPrice < minimumOrderValue
  const normalizedDeliveryConfig = useMemo(
    () => normalizeStorefrontDeliveryConfig(activeShop?.data?.attributes?.shop_delivery_config?.data?.attributes),
    [activeShop]
  )

  const freshCatalogItemsById = useMemo(() => {
    const map = new Map<string, any>()
    if (!contextShop) return map
    const groups = contextShop.data?.attributes?.catalog_groups
    const groupList = Array.isArray(groups) ? groups : (groups?.data ?? [])
    groupList.forEach((g: any) => {
      const gItems = Array.isArray(g.attributes?.items) ? g.attributes.items : (g.attributes?.items?.data ?? [])
      gItems.forEach((i: any) => {
        const node = i.data ?? i
        if (node?.id) map.set(String(node.id), node.attributes ?? node)
      })
    })
    return map
  }, [contextShop])

  const cartFreeDeliveryInfo = useMemo(() => {
    if (!acceptsDelivery || !normalizedDeliveryConfig) return { hasAny: false, guaranteedAll: false }
    let hasAny = false
    let guaranteedAll = false
    items.forEach((item) => {
      const freshAttrs = freshCatalogItemsById.get(String(item.id)) ?? item.attributes
      if (isItemFreeDeliveryApplicableToShop(freshAttrs, normalizedDeliveryConfig)) {
        hasAny = true
        if ((freshAttrs.free_delivery_scope || 'all_areas') === 'all_areas') {
          guaranteedAll = true
        }
      }
    })
    return { hasAny, guaranteedAll }
  }, [acceptsDelivery, normalizedDeliveryConfig, items, freshCatalogItemsById])

  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggleExpand = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const availableItemIds = useMemo(() => {
    const ids = new Set<string>()
    if (!freshShop) return ids
    const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
    const todayDayKey = `${dayKeys[new Date().getDay()]}_active`
    const groups = freshShop.data?.attributes?.catalog_groups
    const groupList = Array.isArray(groups) ? groups : (groups?.data ?? [])
    const hiddenIds = hiddenCategoryIds(freshShop.data?.attributes, todayDayKey)
    groupList.forEach((g: any) => {
      if (g.attributes?.active === false) return
      if (hiddenIds.has(String(g.attributes?.catalog_category_id))) return
      const items = Array.isArray(g.attributes?.items) ? g.attributes.items : (g.attributes?.items?.data ?? [])
      items.forEach((i: any) => {
        const item = i.data ?? i
        if (!item?.id) return
        const attrs = item.attributes ?? item
        if (attrs.active === false) return
        if (attrs[todayDayKey] === false) return
        ids.add(String(item.id))
      })
    })
    return ids
  }, [freshShop])

  const isItemUnavailable = (item: CartItem) => {
    if (!item.attributes) return true
    if (availableItemIds.size === 0) return false
    return !availableItemIds.has(String(item.id))
  }

  const hasUnavailableItems = items.some(item => isItemUnavailable(item))

  const handleCheckout = () => {
    if (isShopPaused) return
    if (!isShopOpen && !canSchedule) return
    if (hasUnavailableItems) return
    router.push(checkoutHref)
  }

  const getItemDetails = (item: CartItem): DetailSection[] => {
    const sections: DetailSection[] = []

    if (item.selectedMethods?.length) {
      const list: { name: string }[] = []
      item.selectedMethods.forEach(methodId => {
        const method = item.attributes.prepare_method.data.find((m: any) => m.id === methodId)
        if (method) list.push({ name: method.attributes.name })
      })
      if (list.length) sections.push({ label: 'Preparo', items: list })
    }

    if (item.selectedExtras?.length) {
      const list: { name: string; price?: number }[] = []
      item.selectedExtras.forEach(extraId => {
        const extra = item.attributes.extra.data.find((e: any) => e.id === extraId)
        if (extra) {
          const price = parseFloat(extra.attributes.price)
          list.push({ name: extra.attributes.name, price: price > 0 ? price : undefined })
        }
      })
      if (list.length) sections.push({ label: 'Adicionais', items: list })
    }

    if (item.selectedSharedComplements?.length) {
      item.attributes.shared_complements?.data?.forEach((group: any) => {
        const selected = item.selectedSharedComplements!.filter(optionId =>
          group.attributes.options.some((o: any) => o.id.toString() === optionId.toString())
        )
        if (selected.length === 0) return
        const list = selected.map((optionId: string) => {
          const opt = group.attributes.options.find((o: any) => o.id.toString() === optionId.toString())
          if (!opt) return null
          const price = Number(opt.price)
          return { name: opt.name, price: price > 0 ? price : undefined }
        }).filter(Boolean) as { name: string; price?: number }[]
        if (list.length) sections.push({ label: group.attributes.name, items: list })
      })
    }

    if (item.selectedOptions && Object.keys(item.selectedOptions).length > 0) {
      Object.entries(item.selectedOptions).forEach(([stepId]) => {
        const step = item.attributes.steps.data.find((s: any) => s.id === stepId)
        if (!step) return
        const option = step.attributes.options.data.find(
          (opt: any) => opt.id === item.selectedOptions![stepId]
        )
        if (option) {
          const price = parseFloat(option.attributes.price || '0')
          sections.push({
            label: step.attributes.name,
            items: [{ name: option.attributes.name, price: price > 0 ? price : undefined }]
          })
        }
      })
    }

    return sections
  }

  const isWeight = (item: CartItem) =>
    item.attributes.item_type === 'weight_per_kg' || item.attributes.item_type === 'weight_per_g'

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center h-16">
            <Link href={catalogHref} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors mr-auto cursor-pointer">
              <ArrowLeft className="w-5 h-5" />
              <span className="text-sm font-medium hidden sm:block">Continuar comprando</span>
            </Link>
            <Link href={catalogHref} className="md:hidden cursor-pointer">
              <Image src={favicon} alt="Versa" width={90} height={90} priority />
            </Link>
            <Link href={catalogHref} className="hidden md:block cursor-pointer">
              <Image src={logoInlineBlack} alt="Versa" width={180} height={56} priority />
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <h1 className="font-tomato text-3xl sm:text-4xl font-bold text-gray-900 mb-8 sm:mb-10">
          Carrinho
        </h1>

        {items.length === 0 ? (
          <div className="p-12 sm:p-20 text-center">
            <div className="w-20 h-20 rounded-md flex items-center justify-center mx-auto mb-5">
              <ShoppingCart className="w-9 h-9 text-gray-300" />
            </div>
            <h2 className="font-tomato text-xl font-bold text-gray-900 mb-2">Seu carrinho está vazio</h2>
            <p className="text-gray-500 mb-8 max-w-sm mx-auto">
              Explore nosso catálogo e adicione itens ao seu carrinho
            </p>
            <Link
              href={catalogHref}
              className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-white font-medium text-sm px-8 py-3.5 rounded-md transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Explorar catálogo
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8 lg:gap-10 items-start">
            {/* Left: Cart items */}
            <div>
              <div className="bg-white border border-[#E5E2DD] rounded-md overflow-hidden">
                <div className="divide-y divide-[#E5E2DD]">
                  {(items as CartItem[]).map((item) => {
                    const unavailable = isItemUnavailable(item)
                    const details = !unavailable ? getItemDetails(item) : []
                    const weightBased = !unavailable && isWeight(item)
                    const weightUnit = item.attributes?.item_type === 'weight_per_g' ? 'g' : 'kg'
                    const hasDetails = details.length > 0 || weightBased
                    const isExpanded = expanded.has(item.cartId)

                    const attrs = item.attributes
                    // Item com sabores/etapas tem base R$ 0,00: o preço da unidade é o total da linha / quantidade
                    const hasDiscount = !!attrs?.price_with_discount &&
                      Number(attrs.price_with_discount) < Number(attrs.price)
                    const baseUnitPrice = hasDiscount ? Number(attrs.price_with_discount) : Number(attrs?.price ?? 0)
                    const unitPrice = weightBased ? baseUnitPrice : unitPriceFromTotal(item.totalPrice, item.quantity, baseUnitPrice)

                    if (unavailable) {
                      return (
                        <div key={item.cartId} className="px-5 sm:px-6 py-4 bg-red-50/60">
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <p className="text-sm font-semibold text-red-600">
                                {attrs ? `"${attrs.name}" indisponível` : 'Item removido do catálogo'}
                              </p>
                              <p className="text-xs text-red-400 mt-0.5">
                                {attrs ? 'Desativado ou indisponível hoje.' : 'Não está mais disponível.'}
                              </p>
                            </div>
                            <button
                              onClick={() => removeItem(item.cartId)}
                              className="text-sm text-red-600 hover:text-red-800 font-medium flex-shrink-0 cursor-pointer"
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      )
                    }

                    return (
                      <div key={item.cartId} className="px-5 sm:px-6 py-4">
                        {/* Row: image + info + price */}
                        <div className="flex items-start gap-3.5">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 bg-[#F0EFEB] rounded-md overflow-hidden flex-shrink-0">
                            {attrs.image_url ? (
                              <img src={attrs.image_url} alt={attrs.name} className="w-full h-full object-contain" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Package className="w-5 h-5 text-gray-300" />
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="font-medium text-gray-900 text-sm leading-snug truncate">
                                  {attrs.name}
                                </h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {weightBased && item.weight
                                    ? `${item.weight} ${weightUnit} × ${formatPrice(unitPrice)}/${weightUnit}`
                                    : `${item.quantity}× ${formatPrice(unitPrice)}`}
                                  {hasDiscount && details.length === 0 && (
                                    <span className="ml-1.5 text-gray-400 line-through">{formatPrice(Number(attrs.price))}</span>
                                  )}
                                </p>
                                {item.observation && (
                                  <p className="mt-1 text-xs text-gray-700 [overflow-wrap:anywhere]">
                                    <span className="font-semibold">Observação do item:</span> {item.observation}
                                  </p>
                                )}
                                {(() => {
                                  const freshAttrs = freshCatalogItemsById.get(String(item.id)) ?? attrs
                                  const badge = acceptsDelivery ? getStorefrontFreeDeliveryBadge(freshAttrs, normalizedDeliveryConfig) : null
                                  if (!badge) return null
                                  return (
                                    <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-[#009246]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#009246]">
                                      <Truck className="h-2.5 w-2.5 shrink-0" />
                                      {badge}
                                    </span>
                                  )
                                })()}
                              </div>
                              <span className="text-sm font-bold text-gray-900 flex-shrink-0">
                                {formatPrice(item.totalPrice)}
                              </span>
                            </div>

                            {/* Actions row */}
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0 mt-2.5">
                              <div className="flex items-center gap-2">
                                <div className="flex items-center border border-[#E5E2DD] rounded-md">
                                  <button
                                    className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-l-md transition-colors disabled:opacity-30 cursor-pointer"
                                    onClick={() => updateItemQuantity(item.cartId, item.quantity - 1)}
                                    disabled={item.quantity <= 1}
                                  >
                                    <span className="text-base leading-none">−</span>
                                  </button>
                                  <span className="w-8 text-center font-semibold text-sm text-gray-900">
                                    {item.quantity}
                                  </span>
                                  <button
                                    className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-r-md transition-colors cursor-pointer"
                                    onClick={() => updateItemQuantity(item.cartId, item.quantity + 1)}
                                  >
                                    <span className="text-base leading-none">+</span>
                                  </button>
                                </div>
                                <button
                                  onClick={() => removeItem(item.cartId)}
                                  className="px-1 py-2 text-xs text-red-500 hover:text-red-700 font-medium transition-colors cursor-pointer"
                                >
                                  Remover
                                </button>
                              </div>
                              {hasDetails && (
                                <button
                                  onClick={() => toggleExpand(item.cartId)}
                                  className="flex flex-shrink-0 items-center gap-1 px-1 py-2 text-xs text-gray-500 hover:text-gray-700 transition-colors cursor-pointer"
                                >
                                  {isExpanded ? 'Ocultar' : 'Detalhes'}
                                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Expanded details panel */}
                        {isExpanded && hasDetails && (
                          <div className="mt-3 sm:ml-[74px] bg-[#FAF9F7] border border-[#E5E2DD] rounded-md px-4 py-3 space-y-2.5">
                            {(weightBased || baseUnitPrice > 0) && (
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-500">{weightBased ? "Preço unitário" : "Preço base"}</span>
                              <div className="flex items-center gap-1.5">
                                {hasDiscount && (
                                  <span className="text-gray-400 line-through">{formatPrice(Number(attrs.price))}</span>
                                )}
                                <span className="font-medium text-gray-900">{formatPrice(baseUnitPrice)}</span>
                                {hasDiscount && (
                                  <span className="text-[10px] font-semibold text-green-600 bg-green-50 px-1.5 py-0.5 rounded">
                                    -{Math.round(((Number(attrs.price) - baseUnitPrice) / Number(attrs.price)) * 100)}%
                                  </span>
                                )}
                              </div>
                            </div>
                            )}

                            {weightBased && item.weight && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-gray-500">Peso</span>
                                <span className="font-medium text-gray-900">{item.weight} {weightUnit}</span>
                              </div>
                            )}

                            {!weightBased && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-gray-500">Quantidade</span>
                                <span className="font-medium text-gray-900">{item.quantity}</span>
                              </div>
                            )}

                            {details.map((section, i) => (
                              <div key={i}>
                                <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">{section.label}</p>
                                <div className="flex flex-wrap gap-1">
                                  {section.items.map((detail, j) => (
                                    <span key={j} className="inline-flex items-center text-xs bg-white border border-[#E5E2DD] text-gray-700 px-2 py-0.5 rounded-md">
                                      {detail.name}
                                      {detail.price != null && detail.price > 0 && (
                                        <span className="ml-1 text-gray-400">+{formatPrice(detail.price)}</span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}

                            <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E5E2DD]">
                              <span className="font-medium text-gray-700">Total do item</span>
                              <span className="font-bold text-gray-900">{formatPrice(item.totalPrice)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex justify-end mt-4">
                <button
                  onClick={clearCart}
                  className="text-sm text-gray-500 underline underline-offset-2 hover:text-red-600 transition-colors cursor-pointer"
                >
                  Limpar carrinho
                </button>
              </div>
            </div>

            {/* Right: Summary */}
            <div className="lg:sticky lg:top-20">
              {isShopPaused && (
                <div className="bg-amber-50 border border-amber-200 rounded-md px-5 py-4 flex items-start gap-3 mb-4">
                  <PauseCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-amber-900 space-y-1.5">
                    <p className="font-medium">
                      Esta loja está pausada no momento e não está recebendo novos pedidos.
                    </p>
                    {publishedShopsCount >= 1 && route.groupSlug && (
                      <Link
                        href={groupChooserPath(route.groupSlug, true)}
                        className="inline-block text-xs font-semibold text-amber-800 underline hover:text-amber-950"
                      >
                        Escolher outra loja do grupo
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {isShopClosed && (
                <div className="bg-amber-50 border border-amber-200 rounded-md px-5 py-4 flex items-start gap-3 mb-4">
                  <Clock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800">
                    Loja fechada no momento. Você pode adicionar itens ao carrinho, mas não pode finalizar a compra.
                  </p>
                </div>
              )}

              {cartFreeDeliveryInfo.hasAny && (
                <div className="bg-emerald-50 border border-[#009246]/30 rounded-md px-4 py-3 flex items-start gap-2.5 mb-4">
                  <Truck className="w-4 h-4 text-[#009246] flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-[#006B33] font-medium">
                    {cartFreeDeliveryInfo.guaranteedAll
                      ? 'Frete grátis garantido para todo o pedido!'
                      : 'Seu carrinho tem produto elegível a frete grátis. Confirme seu endereço no checkout!'}
                  </p>
                </div>
              )}

              <div className="bg-white border border-[#E5E2DD] rounded-md overflow-hidden">
                <div className="divide-y divide-[#E5E2DD]">
                  <div className="flex justify-between items-center px-5 py-4">
                    <span className="text-sm text-gray-600">Subtotal</span>
                    <span className="text-sm font-medium text-gray-900">{formatPrice(totalPrice)}</span>
                  </div>
                  {minimumOrderValue > 0 && acceptsDelivery && (
                    <div className="flex justify-between items-center px-5 py-4">
                      <span className="text-sm text-gray-600">Pedido mínimo (entrega)</span>
                      <span className={`text-sm font-medium ${isBelowMinOrder ? 'text-red-500' : 'text-green-600'}`}>
                        {formatPrice(minimumOrderValue)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center px-5 py-4">
                    <span className="text-base font-bold text-gray-900">Total</span>
                    <span className="text-base font-bold text-gray-900">{formatPrice(totalPrice)}</span>
                  </div>
                </div>
              </div>

              <div className="relative group mt-4">
                <button
                  onClick={handleCheckout}
                  disabled={isShopPaused || isShopClosed || shopStatusLoading || hasUnavailableItems}
                  className="w-full h-13 bg-primary hover:bg-primary/90 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold text-base rounded-md transition-colors flex items-center justify-center cursor-pointer"
                >
                  {isShopPaused
                    ? 'Loja Pausada'
                    : isShopClosed
                    ? 'Loja Fechada'
                    : hasUnavailableItems
                    ? 'Remova itens indisponíveis'
                    : 'Finalizar Compra'}
                </button>
              </div>

              <Link
                href={catalogHref}
                className="w-full mt-3 h-12 border border-[#E5E2DD] rounded-md hover:border-gray-400 text-gray-700 font-medium text-sm transition-colors flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Continuar comprando
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
