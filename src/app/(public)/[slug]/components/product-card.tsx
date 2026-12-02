"use client"

import React, { memo, useMemo } from 'react';
import { Utensils, Truck } from 'lucide-react';
import { formatPrice } from '../format-price';
import { CatalogItem } from '../types';
import { getTextColors } from '../theme-utils';
import { useClient } from '../client-context';
import { getStorefrontFreeDeliveryBadge, normalizeStorefrontDeliveryConfig } from '@/lib/free-delivery';
import ProductModal from '../product-detail';

interface ProductCardProps {
  item: CatalogItem;
  index: number;
  layout?: 'grid' | 'list';
  groupColor?: string | null;
}

function getPriceUnit(itemType: CatalogItem['attributes']['item_type']) {
  switch (itemType) {
    case 'weight_per_kg':
      return '/ kg';
    case 'weight_per_g':
      return '/ g';
    default:
      return '/ un';
  }
}

function PriceUnit({ itemType, color }: { itemType: CatalogItem['attributes']['item_type']; color: string }) {
  return <span className="ml-1 text-[10px] sm:text-xs font-medium" style={{ color }}>{getPriceUnit(itemType)}</span>;
}

function Tags({ attributes }: { attributes: any }) {
  return (
    <div className="absolute top-0 left-0 flex flex-col z-10">
      {attributes.new_tag && (
        <div className="bg-[#2D4A3E] text-white text-[10px] font-bold px-2.5 py-1 uppercase tracking-wide">
          Novo
        </div>
      )}
      {attributes.best_seller_tag && (
        <div className="bg-amber-600 text-white text-[10px] font-bold px-2.5 py-1 uppercase tracking-wide">
          Mais vendido
        </div>
      )}
      {attributes.highlight && (
        <div className="bg-blue-600 text-white text-[10px] font-bold px-2.5 py-1 uppercase tracking-wide">
          Destaque
        </div>
      )}
    </div>
  );
}

function DiscountBadge({ attributes, hasDiscount }: { attributes: any; hasDiscount: boolean }) {
  if (!hasDiscount && !attributes.promotion_tag) return null;
  return (
    <div className="absolute top-0 right-0 bg-primary text-white text-[10px] font-bold px-2.5 py-1 z-10 uppercase tracking-wide">
      {hasDiscount
        ? `${Math.round(((Number(attributes.price) - Number(attributes.price_with_discount)) / Number(attributes.price)) * 100)}% OFF`
        : 'Promo'}
    </div>
  );
}

const ProductCard = memo(function ProductCard({ item, index, layout = 'grid', groupColor }: ProductCardProps) {
  const { attributes } = item;
  const { shop } = useClient();

  const theme = useMemo(() => getTextColors(groupColor), [groupColor]);
  const deliveryConfig = useMemo(
    () => normalizeStorefrontDeliveryConfig(shop?.data?.attributes?.shop_delivery_config?.data?.attributes),
    [shop]
  );
  const freeDeliveryBadge = useMemo(
    () => getStorefrontFreeDeliveryBadge(attributes, deliveryConfig),
    [attributes, deliveryConfig]
  );

  const hasDiscount = attributes.price_with_discount !== null &&
    attributes.price_with_discount !== undefined &&
    Number(attributes.price_with_discount) < Number(attributes.price);

  const hasImage = !!attributes.image_url;
  const hasComplements = attributes.shared_complements?.data?.length > 0;
  const hasCustomization = hasComplements || attributes.extra?.data?.length > 0 || attributes.steps?.data?.length > 0;
  const baseDisplayPrice = hasDiscount ? Number(attributes.price_with_discount) : Number(attributes.price);
  const startingPrice = Number(attributes.starting_price ?? baseDisplayPrice);
  const hasStartingPrice = hasCustomization && startingPrice > baseDisplayPrice;

  const cardBg = groupColor || '#FFFFFF';
  const isUnavailable = !!attributes.has_out_of_stock_ingredient;

  const wrapWithModal = (content: React.ReactNode) => {
    if (isUnavailable) {
      return <>{content}</>;
    }
    return <ProductModal product={item} trigger={content} />;
  };

  if (layout === 'list') {
    return wrapWithModal(
          <div
            className={`group relative rounded-md hover:shadow-sm transition-all duration-200 flex flex-row min-h-[112px] sm:min-h-[144px] overflow-hidden ${isUnavailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            style={{
              backgroundColor: cardBg,
              border: `1px solid ${theme.border}`,
            }}
          >
            {/* Content left */}
            <div className="p-3 sm:p-4 flex flex-col flex-1 min-w-0 justify-start">
              <h3
                  className="font-medium text-sm sm:text-base leading-snug line-clamp-2 mb-1 break-words"
                style={{ color: theme.text }}
              >
                {attributes.name}
              </h3>

              {attributes.description && (
                <p
                  className="text-xs sm:text-sm line-clamp-2 mb-2"
                  style={{ color: theme.textMuted }}
                >
                  {attributes.description}
                </p>
              )}

              {hasCustomization && (
                <p className="text-[11px] sm:text-xs text-primary font-medium mb-2">Personalizável</p>
              )}

              {freeDeliveryBadge && (
                <div className="mb-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-[#009246]/25 px-2 py-0.5 text-[11px] font-semibold text-[#009246]">
                    <Truck className="h-3 w-3 shrink-0" />
                    {freeDeliveryBadge}
                  </span>
                </div>
              )}

              <div>
                {hasStartingPrice ? (
                  <span className="font-bold text-sm sm:text-base" style={{ color: theme.text }}>
                    A partir de {formatPrice(startingPrice)}
                    <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                  </span>
                ) : hasDiscount ? (
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-bold text-sm sm:text-base" style={{ color: theme.text }}>
                      {formatPrice(Number(attributes.price_with_discount))}
                      <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                    </span>
                    <span className="text-xs line-through" style={{ color: theme.textMuted }}>
                      {formatPrice(Number(attributes.price))}
                    </span>
                  </div>
                ) : (
                  <span className="font-bold text-sm sm:text-base" style={{ color: theme.text }}>
                    {formatPrice(Number(attributes.price))}
                    <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                  </span>
                )}
              </div>
            </div>

            {/* Image right */}
            <div className="relative w-28 sm:w-36 min-h-[112px] sm:min-h-[144px] self-stretch flex-shrink-0 overflow-hidden" style={{ backgroundColor: theme.subtleBg }}>
              {hasImage ? (
                <img
                  src={attributes.image_url!}
                  alt={attributes.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center min-h-[100px]">
                  <Utensils className="w-8 h-8" style={{ color: theme.textMuted }} />
                </div>
              )}
              <Tags attributes={attributes} />
              <DiscountBadge attributes={attributes} hasDiscount={hasDiscount} />
            </div>
            {isUnavailable && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-20">
                <span className="bg-white/95 text-foreground text-xs font-bold px-3 py-1.5 rounded-md">Indisponível</span>
              </div>
            )}
          </div>
    );
  }

  // Grid layout
  return wrapWithModal(
        <div
          className={`group relative rounded-md hover:shadow-sm transition-all duration-200 flex flex-col h-full overflow-hidden ${isUnavailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
          style={{
            backgroundColor: cardBg,
            border: `1px solid ${theme.border}`,
          }}
        >
          {/* Image */}
          <div className="relative aspect-[4/3] w-full flex-shrink-0 overflow-hidden" style={{ backgroundColor: theme.subtleBg }}>
            {hasImage ? (
              <img
                src={attributes.image_url!}
                alt={attributes.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Utensils className="w-8 h-8" style={{ color: theme.textMuted }} />
              </div>
            )}

            <Tags attributes={attributes} />
            <DiscountBadge attributes={attributes} hasDiscount={hasDiscount} />
          </div>

          {/* Content */}
          <div className="p-2.5 sm:p-3 flex flex-col flex-1 min-w-0">
            <h3
              className="font-medium text-xs sm:text-sm leading-snug line-clamp-2 mb-1"
              style={{ color: theme.text }}
            >
              {attributes.name}
            </h3>

            {attributes.description && (
              <p
                className="text-[11px] sm:text-xs line-clamp-1 mb-1.5"
                style={{ color: theme.textMuted }}
              >
                {attributes.description}
              </p>
            )}

            {hasCustomization && (
              <p className="text-[10px] sm:text-[11px] text-primary font-medium mb-1.5">Personalizavel</p>
            )}

            {freeDeliveryBadge && (
              <div className="mb-1.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-[#009246]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#009246]">
                  <Truck className="h-2.5 w-2.5 shrink-0" />
                  {freeDeliveryBadge}
                </span>
              </div>
            )}

            <div className="mt-auto">
              {hasStartingPrice ? (
                <span className="font-bold text-sm" style={{ color: theme.text }}>
                  A partir de {formatPrice(startingPrice)}
                  <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                </span>
              ) : hasDiscount ? (
                <div className="flex items-baseline gap-1.5">
                  <span className="font-bold text-sm" style={{ color: theme.text }}>
                    {formatPrice(Number(attributes.price_with_discount))}
                    <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                  </span>
                  <span className="text-[10px] sm:text-xs line-through" style={{ color: theme.textMuted }}>
                    {formatPrice(Number(attributes.price))}
                  </span>
                </div>
              ) : (
                <span className="font-bold text-sm" style={{ color: theme.text }}>
                  {formatPrice(Number(attributes.price))}
                  <PriceUnit itemType={attributes.item_type} color={theme.textMuted} />
                </span>
              )}
            </div>
          </div>
          {isUnavailable && (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-20 rounded-md">
              <span className="bg-white/95 text-foreground text-xs font-bold px-3 py-1.5 rounded-md">Indisponível</span>
            </div>
          )}
        </div>
  );
});

export default ProductCard;
