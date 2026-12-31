"use client"

import { createContext, useContext, useState, useMemo, useCallback, ReactNode, useEffect } from 'react'
import { useParams } from 'next/navigation'
import { CatalogItem } from '../types'
import { isSameCartLine } from '@/lib/cart-line'
import {
  cartStorageKey,
  clearGroupCarts,
  readScopedCart,
  writeScopedCart,
} from '@/lib/store-path'
import { useHydrated } from '@/hooks/use-hydrated'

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

interface CartContextType {
  items: CartItem[]
  totalItems: number
  totalPrice: number
  addItem: (item: CartItem) => void
  removeItem: (id: string) => void
  updateItemQuantity: (id: string, quantity: number) => void
  clearCart: () => void
  clearGroupCart: (groupSlugOverride?: string) => void
  clearAllCarts: () => void
  getCurrentShopSlug: () => string
  getCurrentGroupSlug: () => string
}

const CartContext = createContext<CartContextType | undefined>(undefined)

function migrateCartIds(cartItems: CartItem[]): CartItem[] {
  return cartItems.map(item =>
    item.cartId ? item : { ...item, cartId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}` }
  )
}

export function CartProvider({ children }: { children: ReactNode }) {
  const params = useParams()
  const groupSlug = typeof params?.slug === 'string' ? params.slug : ''
  const routeShopSlug = typeof params?.shopSlug === 'string' ? params.shopSlug : ''
  const effectiveShopSlug = routeShopSlug || groupSlug
  const currentCartKey = useMemo(
    () => (groupSlug ? cartStorageKey(groupSlug, effectiveShopSlug) : ''),
    [groupSlug, effectiveShopSlug]
  )

  // Começa vazio: a página é montada no servidor, que não tem o carrinho salvo, e a primeira pintura
  // do navegador precisa ser igual à dele. `loadedKey` também evita sobrescrever o carrinho de uma
  // nova loja com os itens da loja anterior durante a troca de rota.
  const [items, setItems] = useState<CartItem[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)

  // Carregar carrinho depois de montar, quando (groupSlug, effectiveShopSlug) mudar ou quando outro componente limpar
  useEffect(() => {
    if (typeof window === 'undefined') return

    const loadCurrent = () => {
      if (!groupSlug) {
        setItems([])
        setLoadedKey(null)
        return
      }
      const nextKey = cartStorageKey(groupSlug, effectiveShopSlug)
      const cartData = migrateCartIds(readScopedCart<CartItem>(groupSlug, effectiveShopSlug))
      setItems(cartData)
      setLoadedKey(nextKey)
    }

    loadCurrent()
    window.addEventListener('cart-updated', loadCurrent)
    return () => window.removeEventListener('cart-updated', loadCurrent)
  }, [groupSlug, effectiveShopSlug])

  // Só grava depois de ler o carrinho desta chave, senão o vazio inicial ou itens antigos sobrescreveriam o salvo
  useEffect(() => {
    if (!currentCartKey || loadedKey !== currentCartKey) return
    writeScopedCart(groupSlug, effectiveShopSlug, items)
  }, [items, currentCartKey, loadedKey, groupSlug, effectiveShopSlug])

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  )
  const totalPrice = useMemo(
    () => items.reduce((sum, item) => sum + item.totalPrice, 0),
    [items]
  )

  const generateCartId = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

  const addItem = useCallback((newItem: CartItem) => {
    setItems(prevItems => {
      const existingItemIndex = prevItems.findIndex(item => isSameCartLine(item, newItem))
      if (existingItemIndex >= 0) {
        const updatedItems = [...prevItems]
        updatedItems[existingItemIndex] = {
          ...updatedItems[existingItemIndex],
          quantity: updatedItems[existingItemIndex].quantity + newItem.quantity,
          totalPrice: updatedItems[existingItemIndex].totalPrice + newItem.totalPrice,
        }
        return updatedItems
      }

      return [...prevItems, { ...newItem, cartId: newItem.cartId || generateCartId() }]
    })
  }, [])

  const removeItem = useCallback((cartId: string) => {
    setItems(prevItems => {
      const byCartId = prevItems.filter(item => item.cartId !== cartId)
      if (byCartId.length < prevItems.length) return byCartId
      return prevItems.filter(item => item.id !== cartId)
    })
  }, [])

  const updateItemQuantity = useCallback((cartId: string, quantity: number) => {
    if (quantity < 1) return

    setItems(prevItems =>
      prevItems.map(item =>
        item.cartId === cartId || item.id === cartId
          ? {
              ...item,
              quantity,
              totalPrice: (item.totalPrice / item.quantity) * quantity,
            }
          : item
      )
    )
  }, [])

  const clearCart = useCallback(() => {
    setItems([])
    if (groupSlug) {
      writeScopedCart(groupSlug, effectiveShopSlug, [])
    }
  }, [groupSlug, effectiveShopSlug])

  const clearGroupCart = useCallback(
    (groupSlugOverride?: string) => {
      const targetGroup = groupSlugOverride || groupSlug
      if (!targetGroup) return
      clearGroupCarts(targetGroup)
      if (targetGroup === groupSlug) {
        setItems([])
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('cart-updated'))
      }
    },
    [groupSlug]
  )

  const clearAllCarts = useCallback(() => {
    if (typeof window !== 'undefined') {
      const keys = Object.keys(localStorage)
      keys.forEach(key => {
        if (key.startsWith('cart_')) {
          localStorage.removeItem(key)
        }
      })
      setItems([])
      window.dispatchEvent(new Event('cart-updated'))
    }
  }, [])

  const getCurrentShopSlug = useCallback(() => {
    return effectiveShopSlug || ''
  }, [effectiveShopSlug])

  const getCurrentGroupSlug = useCallback(() => {
    return groupSlug || ''
  }, [groupSlug])

  const value = useMemo(
    () => ({
      items,
      totalItems,
      totalPrice,
      addItem,
      removeItem,
      updateItemQuantity,
      clearCart,
      clearGroupCart,
      clearAllCarts,
      getCurrentShopSlug,
      getCurrentGroupSlug,
    }),
    [
      items,
      totalItems,
      totalPrice,
      addItem,
      removeItem,
      updateItemQuantity,
      clearCart,
      clearGroupCart,
      clearAllCarts,
      getCurrentShopSlug,
      getCurrentGroupSlug,
    ]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  const hydrated = useHydrated()
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider')
  }
  // O servidor não tem o carrinho salvo: a primeira pintura mostra o mesmo que ele
  return hydrated ? context : { ...context, items: [], totalItems: 0, totalPrice: 0 }
}
