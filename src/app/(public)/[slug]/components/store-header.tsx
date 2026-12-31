"use client"

import { useMemo, useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useClient } from "../client-context";
import { useCart } from '../cart/cart-context';
import {
  Store,
  Clock,
  Truck,
  Receipt,
  MapPin,
  Package,
  Megaphone,
  ArrowLeftRight,
  PauseCircle,
} from 'lucide-react';
import Image from 'next/image';
import { CartLink } from '../cart/cart-link';
import Link from "next/link";
import AuthIndicator from './auth-indicator';
import ShopStatus from './shop-status';
import { SwitchShopDialog } from './switch-shop-dialog';
import favicon from "@/public/logo/favicon.svg";
import logoInlineBlack from "@/public/logo/logo-inline-black.svg";

import { getTextColors } from '../theme-utils';
import { getAvailability } from '@/lib/order-type-availability';
import {
  groupChooserPath,
  isShopPausedAttributes,
  resolveStoreRoute,
  storePath,
} from '@/lib/store-path';

interface StoreHeaderProps {
  shop: any;
}

export default function StoreHeader({ shop: initialShop }: StoreHeaderProps) {
  const { shop: contextShop, isAuthenticated } = useClient();
  const { totalItems, clearCart } = useCart();
  const params = useParams();
  const router = useRouter();
  const [hasCustomerInfo, setHasCustomerInfo] = useState(false);
  const [switchDialogOpen, setSwitchDialogOpen] = useState(false);
  const stickyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHasCustomerInfo(!!localStorage.getItem('customer_info'));
  }, []);

  // Publica altura real do header sticky como CSS var, o catalog nav usa como `top`
  useEffect(() => {
    const el = stickyRef.current;
    if (!el) return;
    const update = () => {
      document.documentElement.style.setProperty('--store-header-height', `${el.offsetHeight}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shopData = contextShop?.data ?? null;
  const attributes = shopData?.attributes || initialShop?.attributes || {};

  const route = useMemo(
    () => resolveStoreRoute(params as any, attributes),
    [params, attributes]
  );

  const isPaused = isShopPausedAttributes(attributes);
  const publishedShopsCount = Number(
    attributes.published_shops_count ?? attributes.group?.published_shops_count ?? 1
  );
  const canSwitchShop = publishedShopsCount >= 2 || (isPaused && publishedShopsCount >= 1);

  const catalogHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop);
  const ordersHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop, 'meus-pedidos');
  const chooserHref = groupChooserPath(route.groupSlug, true);

  const handleSwitchShopClick = () => {
    if (totalItems > 0) {
      setSwitchDialogOpen(true);
      return;
    }
    router.push(chooserHref);
  };

  const handleConfirmSwitchShop = () => {
    clearCart();
    setSwitchDialogOpen(false);
    router.push(chooserHref);
  };

  const headerColor = attributes.header_color || null;
  const { isDark, text: textColor, textMuted: mutedColor, border: borderColor, subtleBg } = useMemo(
    () => getTextColors(headerColor),
    [headerColor]
  );

  const acceptsDelivery = getAvailability(attributes.shop_delivery_config?.data?.attributes).delivery;

  const deliveryFee = () => {
    const config = attributes.shop_delivery_config?.data?.attributes;
    if (!acceptsDelivery) return 'Sem entrega';
    if (!config) return 'A combinar';
    if (config.delivery_fee_kind === 'fixed') {
      return `R$ ${Number(config.amount).toFixed(2).replace('.', ',')}`;
    }
    if (config.delivery_fee_kind === 'per_neighborhood') return 'Por bairro';
    if (config.delivery_fee_kind === 'per_km') {
      const tiers: Array<{ attributes: { amount: string } }> =
        config.shop_delivery_distance_tiers?.data ?? [];
      const amounts = tiers.map((tier) => Number(tier.attributes.amount));
      if (amounts.length === 0) return 'A combinar';
      return `A partir de R$ ${Math.min(...amounts).toFixed(2).replace('.', ',')}`;
    }
    return 'A combinar';
  };

  const minimumOrder = () => {
    // O pedido mínimo só vale para entrega
    if (!acceptsDelivery) return 'Sem mínimo';
    const min = attributes.shop_delivery_config?.data?.attributes?.minimum_order_value || 0;
    return `R$ ${Number(min).toFixed(2).replace('.', ',')}`;
  };

  const deliveryTime = () => {
    const config = attributes.shop_delivery_config?.data?.attributes;
    const min = config?.delivery_time_min;
    const max = config?.delivery_time_max;
    if (!min && !max) return 'A combinar';
    if (!min || !max || min === max) return `${min || max} min`;
    return `${min} a ${max} min`;
  };

  const headerStyle = headerColor ? { backgroundColor: headerColor } : {};

  return (
    <>
      {/* Banner + Nav header, sticky como uma unidade para não depender de altura fixa */}
      <div ref={stickyRef} className="sticky top-0 z-40 w-full">
        {/* Banner promocional */}
        {attributes.banner_active && attributes.banner_text && (
          <div
            className="w-full px-4 py-2 text-center text-sm font-medium"
            style={{
              backgroundColor: headerColor || '#1F2937',
              color: headerColor ? textColor : '#FFFFFF',
              borderBottom: `1px solid ${borderColor}`,
            }}
          >
            <div className="max-w-[1400px] mx-auto flex items-center justify-center gap-2">
              <Megaphone className="w-4 h-4 flex-shrink-0" />
              <span>{attributes.banner_text}</span>
            </div>
          </div>
        )}

        {/* Nav header */}
        <header
          className="w-full"
          style={{
            ...headerStyle,
            ...(!headerColor ? { backgroundColor: '#FFFFFF' } : {}),
            borderBottom: `1px solid ${borderColor}`,
          }}
        >
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <Link href={catalogHref} className="md:hidden cursor-pointer">
                <Image
                  src={favicon}
                  alt="Versa"
                  width={90}
                  height={90}
                  priority
                  style={isDark ? { filter: 'brightness(0) invert(1)' } : undefined}
                />
              </Link>
              <Link href={catalogHref} className="hidden md:block cursor-pointer">
                <Image
                  src={logoInlineBlack}
                  alt="Versa"
                  width={180}
                  height={56}
                  priority
                  style={isDark ? { filter: 'brightness(0) invert(1)' } : undefined}
                />
              </Link>

              <div className="flex items-center gap-3 sm:gap-4">
                <AuthIndicator isDarkHeader={isDark} />
                {(hasCustomerInfo || isAuthenticated) && (
                  <>
                    <Link
                      href={ordersHref}
                      className="hidden md:flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer"
                      style={{ color: mutedColor }}
                    >
                      <Package className="w-5 h-5" />
                      Meus Pedidos
                    </Link>
                    <Link
                      href={ordersHref}
                      className="md:hidden flex items-center justify-center h-10 w-10 rounded-md transition-colors cursor-pointer"
                      style={{ borderColor, color: mutedColor, borderWidth: '1px' }}
                    >
                      <Package className="w-5 h-5" />
                    </Link>
                  </>
                )}
                <CartLink isDarkHeader={isDark} />
              </div>
            </div>
          </div>
        </header>
      </div>

      {/* Shop info */}
      <div
        className="w-full"
        style={{
          ...headerStyle,
          ...(!headerColor ? { backgroundColor: '#FFFFFF' } : {}),
          borderBottom: `1px solid ${borderColor}`,
        }}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          <div className="flex items-start gap-4 sm:gap-6">
            <div
              className="flex-shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-md overflow-hidden"
              style={{ borderColor, borderWidth: '1px', backgroundColor: headerColor || '#FFFFFF' }}
            >
              {attributes.image_url ? (
                <img
                  src={attributes.image_url}
                  alt={attributes.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: subtleBg }}>
                  <Store className="w-7 h-7 sm:w-8 sm:h-8" style={{ color: mutedColor }} />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
                <div className="min-w-0">
                  {canSwitchShop && attributes.group_name && attributes.group_name !== attributes.name && (
                    <p
                      className="text-xs font-semibold uppercase tracking-wider mb-0.5 truncate"
                      style={{ color: mutedColor }}
                    >
                      {attributes.group_name}
                    </p>
                  )}
                  <h1
                    className="text-xl sm:text-2xl font-bold uppercase tracking-wide leading-tight"
                    style={{ color: textColor }}
                  >
                    {attributes.name}
                  </h1>
                </div>

                {canSwitchShop && (
                  <button
                    type="button"
                    onClick={handleSwitchShopClick}
                    data-testid="switch-shop-button"
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-semibold transition-opacity hover:opacity-80 cursor-pointer flex-shrink-0"
                    style={{
                      borderWidth: '1px',
                      borderColor,
                      backgroundColor: subtleBg,
                      color: textColor,
                    }}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 flex-shrink-0" />
                    Trocar de loja
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:gap-5 mt-2">
                {isPaused ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                    data-testid="shop-paused-badge"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    Loja pausada
                  </span>
                ) : (
                  <ShopStatus
                    shopStatusData={attributes.shop_status}
                    shopScheduleConfig={
                      attributes.shop_hours ||
                      attributes.shop_schedule_config?.data?.attributes ||
                      attributes.shop_schedule_config
                    }
                    isDarkHeader={isDark}
                    statusTextColor={attributes.status_text_color}
                  />
                )}
                {attributes.address && (
                  <span className="flex items-center gap-1.5 text-sm" style={{ color: mutedColor }}>
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate max-w-[320px] sm:max-w-[460px]">{attributes.address}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Mobile: linha compacta com separadores · / Desktop: blocos com ícone */}
          <div className="mt-3 pt-3 sm:mt-5 sm:pt-5" style={{ borderTop: `1px solid ${borderColor}` }}>
            {/* Mobile */}
            <div className="flex items-center justify-center gap-3.5 sm:hidden">
              <Clock className="w-3.5 h-3.5 flex-shrink-0" style={{ color: mutedColor }} />
              <span className="text-xs font-semibold" style={{ color: textColor }}>{deliveryTime()}</span>
              <span className="text-xs" style={{ color: mutedColor }}>·</span>
              <Truck className="w-3.5 h-3.5 flex-shrink-0" style={{ color: mutedColor }} />
              <span className="text-xs font-semibold" style={{ color: textColor }}>{deliveryFee()}</span>
              <span className="text-xs" style={{ color: mutedColor }}>·</span>
              <Receipt className="w-3.5 h-3.5 flex-shrink-0" style={{ color: mutedColor }} />
              <span className="text-xs font-semibold" style={{ color: textColor }}>{minimumOrder()}</span>
            </div>

            {/* Desktop */}
            <div className="hidden sm:flex sm:items-center sm:gap-10">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 flex-shrink-0" style={{ color: mutedColor }} />
                <div>
                  <p className="text-base font-semibold leading-none" style={{ color: textColor }}>{deliveryTime()}</p>
                  <p className="text-xs mt-1" style={{ color: mutedColor }}>Entrega</p>
                </div>
              </div>
              <div className="w-px h-8" style={{ backgroundColor: borderColor }} />
              <div className="flex items-center gap-2.5">
                <Truck className="w-5 h-5 flex-shrink-0" style={{ color: mutedColor }} />
                <div>
                  <p className="text-base font-semibold leading-none" style={{ color: textColor }}>{deliveryFee()}</p>
                  <p className="text-xs mt-1" style={{ color: mutedColor }}>Taxa de entrega</p>
                </div>
              </div>
              <div className="w-px h-8" style={{ backgroundColor: borderColor }} />
              <div className="flex items-center gap-2.5">
                <Receipt className="w-5 h-5 flex-shrink-0" style={{ color: mutedColor }} />
                <div>
                  <p className="text-base font-semibold leading-none" style={{ color: textColor }}>{minimumOrder()}</p>
                  <p className="text-xs mt-1" style={{ color: mutedColor }}>Pedido mínimo</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <SwitchShopDialog
        open={switchDialogOpen}
        onOpenChange={setSwitchDialogOpen}
        currentShopName={attributes.name || "esta loja"}
        itemCount={totalItems}
        onConfirm={handleConfirmSwitchShop}
      />
    </>
  );
}
