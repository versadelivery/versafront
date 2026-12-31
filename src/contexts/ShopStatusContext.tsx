"use client"

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchShopByGroupAndSlug } from '@/app/(public)/[slug]/slug-service';
import { acceptsScheduling } from '@/lib/scheduling';
import { isShopPausedAttributes } from '@/lib/store-path';
import { useClient } from '@/app/(public)/[slug]/client-context';

interface ShopStatusContextType {
  isOpen: boolean;
  isPaused: boolean;
  loading: boolean;
  // Fechada mas com agendamento: o carrinho segue para o checkout, que só deixa agendar
  canSchedule: boolean;
  checkStatus: () => Promise<void> | void;
}

const ShopStatusContext = createContext<ShopStatusContextType>({
  isOpen: true,
  isPaused: false,
  loading: true,
  canSchedule: false,
  checkStatus: () => {},
});

export const useShopStatusContext = () => {
  const context = useContext(ShopStatusContext);
  if (!context) {
    throw new Error('useShopStatusContext must be used within a ShopStatusProvider');
  }
  return context;
};

interface ShopStatusProviderProps {
  children: React.ReactNode;
}

interface FallbackShopTarget {
  groupSlug: string;
  shopSlug?: string;
}

function readFallbackShopFromStorage(): FallbackShopTarget | null {
  try {
    const cached = localStorage.getItem('shop');
    if (!cached) return null;
    const attrs = JSON.parse(cached)?.data?.attributes;
    if (!attrs?.slug) return null;
    const groupSlug = attrs.group_slug || attrs.slug;
    const isMultiShop =
      Boolean(attrs.is_multishop) || Number(attrs.published_shops_count ?? 0) > 1;
    return {
      groupSlug,
      shopSlug: isMultiShop ? attrs.slug : undefined,
    };
  } catch {
    return null;
  }
}

export const ShopStatusProvider: React.FC<ShopStatusProviderProps> = ({ children }) => {
  const params = useParams();
  const pathname = usePathname();
  const { shop: contextShop } = useClient();
  const queryClient = useQueryClient();

  const routeGroupSlug = typeof params?.slug === 'string' ? params.slug : null;
  const routeShopSlug = typeof params?.shopSlug === 'string' ? params.shopSlug : null;

  const [fallbackTarget, setFallbackTarget] = useState<FallbackShopTarget | null>(null);

  // Fallback para rotas públicas fora de /[slug] (ex: /pedidos)
  useEffect(() => {
    setFallbackTarget(readFallbackShopFromStorage());

    const handleShopUpdated = () => {
      setFallbackTarget(readFallbackShopFromStorage());
    };

    window.addEventListener('shop-updated', handleShopUpdated);
    return () => window.removeEventListener('shop-updated', handleShopUpdated);
  }, []);

  const activeGroupSlug = routeGroupSlug ?? fallbackTarget?.groupSlug ?? null;
  const activeShopSlug = routeGroupSlug ? routeShopSlug : (fallbackTarget?.shopSlug ?? null);

  // Em `/{grupo}` raiz de grupo multiloja (tela de escolha), `contextShop` não está montado como
  // catálogo de loja única — evita consulta desnecessária a `/customers/shops/{grupo}`.
  const isGroupRootRoute = Boolean(routeGroupSlug && !routeShopSlug && pathname === `/${routeGroupSlug}`);
  const contextShopAttrs = contextShop?.data?.attributes as any;
  const hasSingleShopContext = Boolean(
    contextShopAttrs &&
      (contextShopAttrs.group_slug === routeGroupSlug || contextShopAttrs.slug === routeGroupSlug)
  );
  const shouldFetch = Boolean(activeGroupSlug) && (!isGroupRootRoute || hasSingleShopContext);

  const queryKey = activeShopSlug
    ? ['shop', activeGroupSlug, activeShopSlug]
    : ['shop', activeGroupSlug];

  // Compartilha exatamente a mesma queryKey do catálogo, carrinho e checkout.
  const { data: shopData, isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchShopByGroupAndSlug(activeGroupSlug!, activeShopSlug),
    enabled: shouldFetch,
    staleTime: 0,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const attrs = (shopData?.data?.attributes ?? (hasSingleShopContext ? contextShopAttrs : null)) as any;
  const isPaused = isShopPausedAttributes(attrs);
  const isOpen = isPaused ? false : (attrs?.shop_status?.is_open ?? true);
  const loading = shouldFetch && isLoading && !attrs;
  const canSchedule = isPaused ? false : acceptsScheduling(attrs);

  const checkStatus = useCallback(async () => {
    if (!shouldFetch) return;
    await queryClient.invalidateQueries({ queryKey });
  }, [shouldFetch, queryClient, activeGroupSlug, activeShopSlug]);

  return (
    <ShopStatusContext.Provider value={{ isOpen, isPaused, loading, canSchedule, checkStatus }}>
      {children}
    </ShopStatusContext.Provider>
  );
};
