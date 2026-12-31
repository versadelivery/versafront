"use client"

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, useRouter, usePathname, useParams } from 'next/navigation';
import { ShopResponse } from "@/types/client-catalog";
import { useQuery } from '@tanstack/react-query';
import SearchBar from './components/search-bar';
import CategoryNavigation from './components/category-navigation';
import ProductGrid from './components/product-grid';
import ProductModal from './product-detail';
import { normalizeItems } from './normalize-items';
import { fetchShopByGroupAndSlug } from './slug-service';
import type { CatalogItem } from './types';
import { useClient } from './client-context';
import { loadAhoy } from '@/lib/ahoy';
import { todayDayKey } from '@/lib/day-key';
import { useHydrated } from '@/hooks/use-hydrated';
import { getTextColors } from './theme-utils';
import { hiddenCategoryIds } from './category-availability';
import ReviewsSection from './components/reviews-section';
import ReorderCardCatalog from './components/reorder-card-catalog';
import Link from 'next/link';
import { ArrowLeftRight, PauseCircle, ShoppingCart } from 'lucide-react';
import { useCart } from './cart/cart-context';
import { formatPrice } from './format-price';
import {
  groupChooserPath,
  isShopPausedAttributes,
  resolveStoreRoute,
  setLastShopForGroup,
  storePath,
} from '@/lib/store-path';

interface ClientStoreContentProps {
  shop: ShopResponse;
}

export default function ClientStoreContent({ shop: initialShop }: ClientStoreContentProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const groupSlugParam = typeof params?.slug === 'string' ? params.slug : '';
  const shopSlugParam = typeof params?.shopSlug === 'string' ? params.shopSlug : undefined;
  const { totalItems, totalPrice } = useCart();
  const { setShop } = useClient();

  const queryKey = shopSlugParam
    ? ['shop', groupSlugParam, shopSlugParam]
    : ['shop', groupSlugParam];

  // React Query com dado SSR como initialData, refetch automático em background
  const { data: queryShop } = useQuery({
    queryKey,
    queryFn: () => fetchShopByGroupAndSlug(groupSlugParam, shopSlugParam),
    initialData: initialShop,
    initialDataUpdatedAt: 0,       // marca dado SSR como "velho" → refetch imediato
    staleTime: 0,                  // sempre stale → refetch em qualquer trigger
    refetchInterval: 1000 * 60,    // refetch a cada 60s em background
    refetchOnWindowFocus: true,    // refetch ao voltar pra aba
  });

  // O ShopStatusProvider (layout) pode criar a query antes desta página, e aí o initialData é ignorado.
  // Na primeira pintura vale o dado do servidor, mesmo que essa busca do navegador já tenha voltado.
  const hydrated = useHydrated();
  const shop = (hydrated && queryShop) || initialShop;
  const shopAttrs = (shop?.data?.attributes || {}) as any;

  const route = useMemo(
    () => resolveStoreRoute(params as any, shopAttrs),
    [params, shopAttrs]
  );

  const isPaused = isShopPausedAttributes(shopAttrs);
  const publishedShopsCount = Number(
    shopAttrs.published_shops_count ?? shopAttrs.group?.published_shops_count ?? 1
  );

  const [activeCategory, setActiveCategory] = useState('all');

  // Valor bruto do input (atualiza imediatamente, sem delay)
  const [searchInput, setSearchInput] = useState('');
  // Valor com debounce usado no filtro dos produtos
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const id = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  // Sincronizar localStorage e contextos quando shop mudar
  useEffect(() => {
    setShop(shop);
  }, [shop, setShop]);

  // Lembrar última loja ativa no dispositivo para grupos multiloja (nunca grava loja pausada)
  useEffect(() => {
    if (route.isMultiShop && route.groupSlug && route.shopSlug && !isPaused) {
      setLastShopForGroup(route.groupSlug, route.shopSlug);
    }
  }, [route.isMultiShop, route.groupSlug, route.shopSlug, isPaused]);

  useEffect(() => {
    const groupId = shopAttrs.group_id ?? shopAttrs.group?.id;
    // Bloqueador de anúncio pode impedir o carregamento: a loja segue sem registrar a visita
    loadAhoy()
      .then((ahoy) =>
        ahoy.track("catalog_view", {
          shop_id: shop.data.id,
          ...(groupId ? { group_id: groupId } : {}),
        })
      )
      .catch(() => {});
  }, [shop.data.id, shopAttrs.group_id, shopAttrs.group?.id]);

  const rawGroups: any = shop?.data.attributes.catalog_groups;

  const normalizedGroups: any[] = Array.isArray(rawGroups)
    ? rawGroups
    : (Array.isArray(rawGroups?.data)
      ? rawGroups.data
      : (Array.isArray(rawGroups?.data?.data) ? rawGroups.data.data : []));

  const today = todayDayKey();

  const rawCategories: any = shop?.data.attributes.catalog_categories;
  const allCategories: any[] = Array.isArray(rawCategories)
    ? rawCategories
    : (Array.isArray(rawCategories?.data) ? rawCategories.data : []);
  const hasCategories = allCategories.length > 0;
  const normalizedCategories = allCategories.filter((category: any) => category.attributes?.[today] !== false);
  const hiddenIds = hiddenCategoryIds(shop?.data.attributes, today);

  const groups = normalizedGroups
    .filter((g: any) => g.attributes?.active !== false)
    .filter((g: any) => !hiddenIds.has(String(g.attributes?.catalog_category_id)))
    .map((g: any) => {
      const items = normalizeItems(g.attributes?.items);
      const activeItems = items.filter((item: CatalogItem) => {
        const attrs = item.attributes as any;
        if (attrs?.active === false) return false;
        if (attrs?.[today] === false) return false;
        return true;
      });
      if (activeItems.length === 0) return null;
      return { ...g, attributes: { ...g.attributes, items: { data: activeItems.map((item: CatalogItem) => ({ data: item })) } } };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => {
      const pa = Number(a.attributes?.priority ?? 0);
      const pb = Number(b.attributes?.priority ?? 0);
      return pa - pb;
    });

  const categorySections = normalizedCategories
    .map((category: any) => {
      const categoryGroups = groups
        .filter((group: any) => String(group.attributes?.catalog_category_id || '') === String(category.id))
        .map((group: any) => ({ ...group, __categoryName: category.attributes.name, __categoryId: category.id }));
      return { ...category, attributes: { ...category.attributes, groups: categoryGroups } };
    })
    .filter((category: any) => category.attributes.groups.length > 0);
  const uncategorizedGroups = hasCategories
    ? groups.filter((group: any) => !group.attributes?.catalog_category_id).map((group: any) => ({ ...group, __categoryName: 'Outros', __categoryId: 'uncategorized' }))
    : [];
  const displayGroups = hasCategories
    ? [...categorySections.flatMap((category: any) => category.attributes.groups), ...uncategorizedGroups]
    : groups;
  const navigationCategories = hasCategories
    ? [...categorySections, ...(uncategorizedGroups.length > 0 ? [{ id: 'uncategorized', attributes: { name: 'Outros' } }] : [])]
    : displayGroups;

  // Deep link: ?item=<id> abre o modal do produto
  const itemIdParam = searchParams.get('item');

  const linkedItem: CatalogItem | null = useMemo(() => {
    if (!itemIdParam) return null;
    for (const group of groups) {
      const items = normalizeItems(group.attributes?.items);
      const found = items.find((item: CatalogItem) => item.id === itemIdParam);
      if (found) return found;
    }
    return null;
  }, [itemIdParam, groups]);

  const handleLinkedItemClose = useCallback((open: boolean) => {
    if (!open) {
      router.replace(pathname, { scroll: false });
    }
  }, [router, pathname]);

  const handleClearSearch = () => {
    setSearchInput('');
    setSearchQuery('');
  };

  const bgColor = shopAttrs.background_color || '#FAF9F7';
  const groupColor = shopAttrs.group_color || null;
  const accentColor = shopAttrs.accent_color || null;
  const catalogLayout = shopAttrs.catalog_layout || 'list';
  const welcomeMessage = shopAttrs.welcome_message || '';

  const groupTheme = useMemo(() => getTextColors(groupColor), [groupColor]);
  const cartHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop, 'carrinho');

  return (
    <main className="min-h-screen pb-[calc(5rem+env(safe-area-inset-bottom))]" style={{ backgroundColor: bgColor }}>
      {/* Aviso de loja pausada */}
      {isPaused && (
        <div
          className="w-full bg-amber-50 border-b border-amber-200"
          role="alert"
          data-testid="shop-paused-banner"
        >
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-amber-900">
              <PauseCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">
                  Esta loja está pausada no momento e não está recebendo novos pedidos.
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Você ainda pode consultar o cardápio{publishedShopsCount >= 1 ? ' ou escolher outra unidade disponível.' : '.'}
                </p>
              </div>
            </div>

            {publishedShopsCount >= 1 && route.groupSlug && (
              <Link
                href={groupChooserPath(route.groupSlug, true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold px-4 py-2 transition-colors flex-shrink-0"
              >
                <ArrowLeftRight className="w-4 h-4" />
                Escolher outra loja
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Sticky search + nav bar */}
      <div
        className="sticky z-40 w-full bg-white border-b border-[#E5E2DD]"
        style={{ top: 'var(--store-header-height, 64px)' }}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:gap-8 py-3 lg:py-2.5">
            <div className="order-2 lg:order-1 lg:flex-1 min-w-0 mt-2.5 lg:mt-0 overflow-x-hidden">
              <CategoryNavigation
                categories={navigationCategories}
                activeCategory={activeCategory}
                onChange={setActiveCategory}
                accentColor={accentColor}
              />
            </div>

            <div className="order-1 lg:order-2 w-full lg:w-72 xl:w-80 flex-shrink-0">
              <SearchBar value={searchInput} onChange={setSearchInput} />
            </div>
          </div>
        </div>
      </div>

      {/* Card de repetir pedido, logo abaixo da nav, sem padding grande */}
      {!isPaused && (
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-3">
          <ReorderCardCatalog accentColor={accentColor} />
        </div>
      )}

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Welcome message */}
        {welcomeMessage && (
          <div
            className="rounded-md px-4 py-3 mb-6 text-sm"
            style={{
              backgroundColor: groupColor || '#FFFFFF',
              border: `1px solid ${groupTheme.border}`,
              color: groupTheme.text,
            }}
          >
            <p className="whitespace-pre-line">{welcomeMessage}</p>
          </div>
        )}

        <ReviewsSection slug={route.shopSlug} shopId={shop.data.id} accentColor={accentColor} />

        <ProductGrid
          categories={displayGroups}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          onClearSearch={handleClearSearch}
          catalogLayout={catalogLayout}
          groupColor={groupColor}
          backgroundColor={bgColor}
        />
      </div>

      {/* Barra do carrinho (mobile): fixa acima dos comandos nativos do celular */}
      {totalItems > 0 && !isPaused && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-30 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-white via-white/95 to-transparent">
          <Link
            href={cartHref}
            className="flex items-center justify-between gap-3 rounded-xl bg-primary px-4 py-3 text-white shadow-lg"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShoppingCart className="h-5 w-5" />
              {totalItems} {totalItems === 1 ? 'item' : 'itens'} · {formatPrice(totalPrice)}
            </span>
            <span className="text-sm font-bold">Ver carrinho ›</span>
          </Link>
        </div>
      )}

      {linkedItem && (
        <ProductModal
          product={linkedItem}
          externalOpen={true}
          onExternalOpenChange={handleLinkedItemClose}
        />
      )}
    </main>
  );
}
