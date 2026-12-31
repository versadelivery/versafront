"use client"

import { createContext, useContext, useState, useMemo, useCallback, ReactNode, useEffect } from 'react'
import { useParams } from 'next/navigation'
import { CatalogItem } from '../types'
import { isSameCartLine } from '@/lib/cart-line'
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
  clearAllCarts: () => void
  getCurrentShopSlug: () => string
}

const CartContext = createContext<CartContextType | undefined>(undefined)

export function CartProvider({ children }: { children: ReactNode }) {
  const params = useParams()
  const slug = params.slug as string

  const migrateCartIds = (cartItems: CartItem[]) =>
    cartItems.map(item => item.cartId ? item : { ...item, cartId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}` })

  // Começa vazio: a página é montada no servidor, que não tem o carrinho salvo, e a primeira pintura
  // do navegador precisa ser igual à dele
  const [items, setItems] = useState<CartItem[]>([])
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null)

  // Ler o carrinho salvo depois de montar e quando o slug mudar
  useEffect(() => {
    if (slug) {
      const savedCart = localStorage.getItem(`cart_${slug}`)
      setItems(savedCart ? migrateCartIds(JSON.parse(savedCart)) : [])
      setLoadedSlug(slug)
    }
  }, [slug])

  // Só grava depois de ler o carrinho deste slug, senão o vazio inicial apagaria o salvo
  useEffect(() => {
    if (slug && loadedSlug === slug) {
      localStorage.setItem(`cart_${slug}`, JSON.stringify(items))
    }
  }, [items, slug, loadedSlug])

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  )
  const totalPrice = useMemo(
    () => items.reduce((sum, item) => sum + item.totalPrice, 0),
    [items]
  )

  const generateCartId = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

  const addItem = useCallback((newItem: CartItem) => {
    setItems(prevItems => {
      const existingItemIndex = prevItems.findIndex(item => isSameCartLine(item, newItem))
      if (existingItemIndex >= 0) {
        const updatedItems = [...prevItems]
        updatedItems[existingItemIndex] = {
          ...updatedItems[existingItemIndex],
          quantity: updatedItems[existingItemIndex].quantity + newItem.quantity,
          totalPrice: updatedItems[existingItemIndex].totalPrice + newItem.totalPrice
        }
        return updatedItems
      }

      return [...prevItems, { ...newItem, cartId: newItem.cartId || generateCartId() }]
    })
  }, [])

  const removeItem = useCallback((cartId: string) => {
    setItems(prevItems => {
      // Tenta remover por cartId primeiro; fallback para id (compatibilidade com itens antigos)
      const byCartId = prevItems.filter(item => item.cartId !== cartId)
      if (byCartId.length < prevItems.length) return byCartId
      return prevItems.filter(item => item.id !== cartId)
    })
  }, [])

  const updateItemQuantity = useCallback((cartId: string, quantity: number) => {
    if (quantity < 1) return

    setItems(prevItems =>
      prevItems.map(item =>
        (item.cartId === cartId || item.id === cartId)
          ? {
              ...item,
              quantity,
              totalPrice: (item.totalPrice / item.quantity) * quantity
            }
          : item
      )
    )
  }, [])

  const clearCart = useCallback(() => {
    setItems([])
  }, [])

  const clearAllCarts = useCallback(() => {
    if (typeof window !== 'undefined') {
      const keys = Object.keys(localStorage)
      keys.forEach(key => {
        if (key.startsWith('cart_')) {
          localStorage.removeItem(key)
        }
      })
      setItems([])
    }
  }, [])

  const getCurrentShopSlug = useCallback(() => {
    return slug || ''
  }, [slug])

  const value = useMemo(() => ({
    items,
    totalItems,
    totalPrice,
    addItem,
    removeItem,
    updateItemQuantity,
    clearCart,
    clearAllCarts,
    getCurrentShopSlug
  }), [items, totalItems, totalPrice, addItem, removeItem, updateItemQuantity, clearCart, clearAllCarts, getCurrentShopSlug])

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  )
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
