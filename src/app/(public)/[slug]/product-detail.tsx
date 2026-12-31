"use client";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import { CatalogItem } from "./types";
import { formatPrice } from "./format-price";
import { Minus, Plus, Package, X, Info, ChevronDown, ChevronLeft, ChevronsUpDown } from "lucide-react";
import { useKnownNeighborhood } from "@/hooks/use-known-neighborhood";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { useOptionWizard } from "@/hooks/use-option-wizard";
import { wizardAction, chosenSummary } from "@/lib/option-wizard";
import { ChosenSummary, StepProgress } from "@/components/option-wizard-summary";
import { lineTotal } from "@/utils/pdv-price";
import { StepOptionPhoto } from "@/components/step-option-photo";
import { useCart } from "./cart/cart-context";
import { useClient } from "./client-context";
import { getStorefrontFreeDeliveryDetail, normalizeStorefrontDeliveryConfig } from "@/lib/free-delivery";
import { calculateAssemblyPrice } from "@/utils/assembly-pricing";
import { isShopPausedAttributes } from "@/lib/store-path";

// Altura do item vem da CSS var --item-h (48px no celular, 44px no desktop) e o número de linhas visíveis
// de --rows (3 no celular, 5 no desktop); o JS lê o valor calculado, então o scroll acompanha o breakpoint sem estado.
// No celular a roleta curta deixa a seção seguinte aparecendo, o que avisa que há mais para rolar.
const ITEM_H_FALLBACK = 44;
const H = 'var(--item-h)';
const ROWS = 'var(--rows)';
const PAD = 'var(--pad)';

function WeightPicker({ min, max, step, value, onChange, unit = 'kg' }: {
  min: number; max: number; step: number; value: number; onChange: (v: number) => void; unit?: 'kg' | 'g';
}) {
  const precision = Math.max((step.toString().split('.')[1] ?? '').length, (min.toString().split('.')[1] ?? '').length);

  const options: number[] = [];
  for (let i = 0; ; i++) {
    const v = parseFloat((min + i * step).toFixed(precision));
    if (v > max) break;
    options.push(v);
  }
  if (options.length === 0 || options[options.length - 1] < max) {
    options.push(max);
  }

  const fmt = (v: number) => {
    if (unit === 'g') return `${Math.round(v)} g`;
    if (v < 1) return `${Math.round(v * 1000)} g`;
    const str = precision > 0
      ? v.toFixed(precision).replace(/(\.\d*[1-9])0+$/, '$1').replace(/\.0+$/, '')
      : String(Math.round(v));
    return `${str} kg`;
  };

  const listRef = useRef<HTMLDivElement>(null);

  const getItemH = () => {
    const h = listRef.current ? parseFloat(getComputedStyle(listRef.current).getPropertyValue('--item-h')) : NaN;
    return h > 0 ? h : ITEM_H_FALLBACK;
  };

  useEffect(() => {
    const idx = options.findIndex(o => Math.abs(o - value) < step * 0.01);
    if (listRef.current && idx >= 0) {
      listRef.current.scrollTop = idx * getItemH();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScroll = () => {
    if (!listRef.current) return;
    const idx = Math.round(listRef.current.scrollTop / getItemH());
    const v = options[Math.max(0, Math.min(options.length - 1, idx))];
    if (v !== undefined && Math.abs(v - value) > step * 0.001) onChange(v);
  };

  return (
    <div
      className="relative mx-auto w-full max-w-[200px] sm:max-w-[240px] [--item-h:48px] [--rows:3] [--pad:1] sm:[--item-h:44px] sm:[--rows:5] sm:[--pad:2] overflow-hidden rounded-md border border-[#E5E2DD]"
      style={{ height: `calc(${H} * ${ROWS})` }}
    >
      <div
        className="absolute inset-x-0 top-0 z-10 pointer-events-none"
        style={{ height: `calc(${H} * ${PAD})`, background: 'linear-gradient(to bottom, white 40%, transparent)' }}
      />
      <div
        className="absolute inset-x-0 bottom-0 z-10 pointer-events-none"
        style={{ height: `calc(${H} * ${PAD})`, background: 'linear-gradient(to top, white 40%, transparent)' }}
      />
      <div
        className="absolute inset-x-0 z-0 pointer-events-none bg-gray-50"
        style={{ top: `calc(${H} * ${PAD})`, height: H, borderTop: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb' }}
      />
      <div
        ref={listRef}
        onScroll={handleScroll}
        className="relative z-0 h-full overflow-y-scroll [&::-webkit-scrollbar]:hidden"
        style={{ scrollSnapType: 'y mandatory', scrollbarWidth: 'none' }}
      >
        <div aria-hidden style={{ height: `calc(${H} * ${PAD})` }} />
        {options.map((v) => {
          const selected = Math.abs(v - value) < step * 0.001;
          return (
            <div
              key={v}
              style={{ height: H, scrollSnapAlign: 'center' }}
              className={`flex items-center justify-center cursor-pointer transition-all duration-150 ${
                selected
                  ? 'text-base font-bold text-foreground'
                  : 'text-sm font-normal text-muted-foreground'
              }`}
              onClick={() => {
                const idx = options.indexOf(v);
                listRef.current?.scrollTo({ top: idx * getItemH(), behavior: 'smooth' });
                onChange(v);
              }}
            >
              {fmt(v)}
            </div>
          );
        })}
        <div aria-hidden style={{ height: `calc(${H} * ${PAD})` }} />
      </div>
    </div>
  );
}

/* ── DoorDash-style custom checkbox ── */
function DDCheckbox({ checked }: { checked: boolean }) {
  return (
    <div
      className={`w-5 h-5 rounded flex-shrink-0 border-2 flex items-center justify-center transition-colors ${
        checked
          ? 'bg-foreground border-foreground'
          : 'border-gray-300 bg-white'
      }`}
    >
      {checked && (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M2 6L5 9L10 3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

/* ── DoorDash-style custom radio ── */
function DDRadio({ checked }: { checked: boolean }) {
  return (
    <div
      className={`w-5 h-5 rounded-full flex-shrink-0 border-2 flex items-center justify-center transition-colors ${
        checked
          ? 'border-foreground'
          : 'border-gray-300'
      }`}
    >
      {checked && <div className="w-2.5 h-2.5 rounded-full bg-foreground" />}
    </div>
  );
}

interface ProductModalProps {
  product: CatalogItem;
  trigger?: React.ReactNode;
  externalOpen?: boolean;
  onExternalOpenChange?: (open: boolean) => void;
}

export default function ProductModal({ product, trigger, externalOpen, onExternalOpenChange }: ProductModalProps) {
  const { addItem } = useCart();
  const { shop } = useClient();

  // Aviso de "tem mais embaixo": aparece enquanto houver conteúdo escondido abaixo da área visível
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const updateScrollHint = useCallback(() => {
    if (!scroller) return;
    setCanScrollDown(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 24);
  }, [scroller]);

  useEffect(() => {
    if (!scroller) return;
    updateScrollHint();
    scroller.addEventListener("scroll", updateScrollHint, { passive: true });
    const observer = new ResizeObserver(updateScrollHint);
    observer.observe(scroller);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    return () => {
      scroller.removeEventListener("scroll", updateScrollHint);
      observer.disconnect();
    };
  }, [scroller, updateScrollHint]);

  if (!product) return null;

  const isControlled = externalOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? externalOpen : internalOpen;
  const setOpen = isControlled ? (v: boolean) => onExternalOpenChange?.(v) : setInternalOpen;
  const [quantity, setQuantity] = useState(1);
  const [weight, setWeight] = useState(product.attributes.min_weight || (product.attributes.item_type === 'weight_per_g' ? 100 : 1));
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [selectedMethods, setSelectedMethods] = useState<string[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(() => {
    return {};
  });
  const [selectedSharedComplements, setSelectedSharedComplements] = useState<string[]>([]);
  const [observation, setObservation] = useState("");

  const { attributes } = product;
  const deliveryConfig = normalizeStorefrontDeliveryConfig(
    shop?.data?.attributes?.shop_delivery_config?.data?.attributes
  );
  const knownNeighborhood = useKnownNeighborhood(shop?.data?.id);
  const freeDeliveryDetail = getStorefrontFreeDeliveryDetail(attributes, deliveryConfig, knownNeighborhood);
  const isShopPaused = isShopPausedAttributes(shop?.data?.attributes as any);
  const isUnavailable = !!attributes.has_out_of_stock_ingredient;
  const isWeightBased = attributes.item_type === "weight_per_kg" || attributes.item_type === "weight_per_g";
  const isGrams = attributes.item_type === "weight_per_g";
  const hasDiscount = !!attributes.price_with_discount &&
    Number(attributes.price_with_discount) < Number(attributes.price);
  const hasExtras = attributes.extra.data.length > 0;
  const hasMethods = attributes.prepare_method.data.length > 0;
  const prepareMethodsLimit = attributes.prepare_methods_limit ?? null;
  const hasSteps = attributes.steps.data.length > 0;

  const togglePrepareMethod = (methodId: string) => {
    setSelectedMethods(prev => {
      if (prev.includes(methodId)) return prev.filter(id => id !== methodId);
      if (prepareMethodsLimit !== null && prev.length >= prepareMethodsLimit) return prev;
      return [...prev, methodId];
    });
  };

  const discountPercent = hasDiscount
    ? Math.round(((attributes.price - (attributes.price_with_discount || 0)) / attributes.price) * 100)
    : 0;
  const baseDisplayPrice = hasDiscount ? attributes.price_with_discount! : attributes.price;
  const startingPrice = Number(attributes.starting_price ?? baseDisplayPrice);
  const hasStartingPrice = startingPrice > Number(baseDisplayPrice) && attributes.steps.data.length > 0;
  const hasMissingRequiredStep = attributes.steps.data.some(
    step => step.attributes.required !== false && !selectedOptions[step.id],
  );

  // Páginas do fluxo (celular: uma por tela): peso, cada etapa, preparo, adicionais
  const pages = useMemo(() => {
    const list: string[] = [];
    if (isWeightBased) list.push("weight");
    attributes.steps.data.forEach(st => {
      if (st.attributes.options.data.length > 0) list.push("step:" + st.id);
    });
    if (hasMethods) list.push("methods");
    if (hasExtras) list.push("extras");
    if (attributes.shared_complements?.data?.some(g => g.attributes.options.length > 0)) list.push("shared");
    return list;
  }, [isWeightBased, attributes, hasMethods, hasExtras]);
  // Item com montagem: uma etapa por tela em qualquer largura (o painel é estreito e a lista fica longa demais)
  const wiz = useOptionWizard(pages, open ? product.id : null, "site-pg-", hasSteps);
  const pgClass = (key: string, base: string) => cn(base, wiz.wizard && wiz.pageKey !== key && "hidden");
  const showHeader = !(wiz.wizard && wiz.current > 0);
  const summary = chosenSummary(
    attributes.steps.data.map(st => ({ id: st.id, name: st.attributes.name, options: st.attributes.options.data.map(o => ({ id: o.id, name: o.attributes.name })) })),
    selectedOptions,
    wiz.pageKey ?? "",
  );
  const currentStep = attributes.steps.data.find(st => "step:" + st.id === wiz.pageKey);
  const action = wizardAction({
    wizard: wiz.wizard,
    isLast: wiz.isLast,
    pageKey: wiz.pageKey ?? "",
    stepRequired: currentStep?.attributes.required !== false,
    stepAnswered: !!(currentStep && selectedOptions[currentStep.id]),
  });
  useEffect(() => {
    scroller?.scrollTo({ top: 0 });
  }, [wiz.current, scroller]);

  const calculatedPrice = useMemo(() => {
    const basePrice = hasDiscount ? attributes.price_with_discount! : attributes.price;
    let extras = 0;
    let complements = 0;

    selectedExtras.forEach(extraId => {
      const extra = attributes.extra.data.find(e => e.id === extraId);
      if (extra) {
        const extraPrice = parseFloat(extra.attributes.price);
        if (!isNaN(extraPrice)) extras += extraPrice;
      }
    });

    selectedSharedComplements.forEach(optionId => {
      attributes.shared_complements?.data?.forEach(group => {
        const option = group.attributes.options.find(o => o.id.toString() === optionId.toString());
        if (option) {
          const price = Number(option.price);
          if (!isNaN(price)) complements += price;
        }
      });
    });

    const steps = calculateAssemblyPrice(attributes.steps.data, selectedOptions, attributes.assembly_pricing_mode || 'sum');

    // Mesma conta da API: (base + adicionais + complementos + etapas) × quantidade
    return lineTotal({ basePrice, weight: isWeightBased ? weight : undefined, extras, complements, steps, quantity: isWeightBased ? 1 : quantity });
  }, [hasDiscount, attributes, isWeightBased, weight, quantity, selectedExtras, selectedSharedComplements, selectedOptions]);

  const resetState = () => {
    setQuantity(1);
    setWeight(product.attributes.min_weight || (product.attributes.item_type === 'weight_per_g' ? 100 : 1));
    setSelectedExtras([]);
    setSelectedMethods([]);
    setSelectedSharedComplements([]);
    setObservation("");
    setSelectedOptions(() => {
      return {};
    });
  };

  const handleOpenChange = (v: boolean) => {
    setOpen(v);
    if (!v) resetState();
  };

  const handleAddToCart = () => {
    if (isShopPaused || hasMissingRequiredStep) return;
    addItem({
      ...product,
      cartId: crypto.randomUUID(),
      quantity,
      weight: isWeightBased ? weight : undefined,
      selectedExtras,
      selectedMethods,
      selectedOptions,
      selectedSharedComplements,
      observation: observation.trim() || undefined,
      totalPrice: calculatedPrice,
    });
    setOpen(false);
    resetState();
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      {trigger && (
        <SheetTrigger asChild>
          {trigger}
        </SheetTrigger>
      )}

      <SheetContent
        side="right"
        className="p-0 w-full sm:max-w-[520px] flex flex-col h-dvh [&>button:first-of-type]:hidden bg-white"
      >
        <SheetTitle className="sr-only">{attributes.name}</SheetTitle>
        {wiz.wizard && (
          <span className="sr-only" aria-live="polite">
            Etapa {wiz.current + 1} de {pages.length}: {currentStep ? currentStep.attributes.name : "Adicionais"}
          </span>
        )}

        {/* ── Scrollable area (image + info + options) ── */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div ref={setScroller} className="flex-1 overflow-y-auto overflow-x-hidden">
          <div>

          {isShopPaused && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 flex items-center gap-2">
              <Info className="h-4 w-4 text-amber-600 shrink-0" />
              <p className="text-sm text-amber-900 font-medium">
                Esta loja está pausada no momento e não está recebendo novos pedidos.
              </p>
            </div>
          )}

          {isUnavailable && (
            <div className="bg-destructive/10 border-b border-destructive/20 px-4 py-3 flex items-center gap-2">
              <Info className="h-4 w-4 text-destructive shrink-0" />
              <p className="text-sm text-destructive font-medium">
                Este item está temporariamente indisponível devido a um ingrediente em falta.
              </p>
            </div>
          )}

          {/* Etapas seguintes (celular): cabeçalho compacto com Voltar */}
          {!showHeader && (
            <div className="sticky top-0 z-10 border-b border-[#E5E2DD] bg-white px-3 py-2.5">
            <div className="flex items-center gap-2">
              <button type="button" onClick={wiz.back} aria-label="Voltar" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 text-gray-700 hover:bg-gray-50">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-tomato text-base font-bold text-gray-900">{attributes.name}</p>
                <p className="text-xs text-gray-500">Etapa {wiz.current + 1} de {pages.length}</p>
              </div>
              <button type="button" onClick={() => handleOpenChange(false)} aria-label="Fechar" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-700 hover:bg-gray-50">
                <X className="h-5 w-5" />
              </button>
            </div>
            <StepProgress count={pages.length} current={wiz.current} className="mt-2" />
            <ChosenSummary items={summary} onJump={wiz.goTo} className="mt-2" />
            </div>
          )}

          {/* Sem foto: só a barra com o fechar (o bloco cinza vazio gastava um quarto da tela) */}
          {!attributes.image_url && showHeader && (
            <div className="flex items-center justify-between px-3 pt-3">
              <button
                onClick={() => handleOpenChange(false)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-gray-300 text-gray-700 transition-colors hover:bg-gray-50"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
              {hasDiscount && (
                <span className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white">-{discountPercent}%</span>
              )}
            </div>
          )}

          {/* Hero image */}
          <div className={cn("relative mx-auto aspect-square w-full max-w-[55svh] shrink-0 bg-gray-100", (!showHeader || !attributes.image_url) && "hidden")}>
            {attributes.image_url ? (
              <img
                src={attributes.image_url}
                alt={attributes.name}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gray-50">
                <Package className="w-16 h-16 text-gray-200" />
              </div>
            )}

            {/* Close button - DoorDash style */}
            <button
              onClick={() => handleOpenChange(false)}
              className="absolute top-4 left-4 h-9 w-9 rounded-full bg-white shadow-md flex items-center justify-center text-gray-700 hover:bg-gray-50 transition-colors z-10"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>

            {hasDiscount && (
              <div className="absolute top-4 right-4 bg-red-600 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-sm">
                -{discountPercent}%
              </div>
            )}
          </div>

          {/* Item info */}
          <div className={cn("px-5 pt-3 pb-2", !showHeader && "hidden")}>
            {wiz.wizard && (
              <div className="mb-2">
                <StepProgress count={pages.length} current={wiz.current} className="mb-1.5" />
                <p className="text-xs font-medium text-gray-500">Etapa {wiz.current + 1} de {pages.length}</p>
              </div>
            )}
            <h2 className="font-tomato text-xl font-bold text-gray-900 leading-tight">
              {attributes.name}
            </h2>

            <div className="flex items-baseline gap-2.5 mt-1">
              <span className="text-base font-medium text-gray-900">
                {hasStartingPrice ? `A partir de ${formatPrice(startingPrice)}` : formatPrice(hasDiscount ? attributes.price_with_discount! : attributes.price)}
              </span>
              {hasDiscount && (
                <span className="text-sm text-gray-400 line-through">
                  {formatPrice(attributes.price)}
                </span>
              )}
              {isWeightBased && (
                <span className="text-sm text-gray-500">
                  / {isGrams ? 'g' : 'kg'}
                </span>
              )}
            </div>

            {attributes.description && (
              <p className="mt-1.5 text-sm text-gray-500 leading-snug line-clamp-3 [@media(max-height:700px)]:line-clamp-2 sm:line-clamp-none">
                {attributes.description}
              </p>
            )}

            {freeDeliveryDetail && (
              <p className="mt-1.5 text-xs font-medium text-[#006B33]">{freeDeliveryDetail}</p>
            )}
          </div>

          {/* ── Sections ── */}
          <div>

            {/* Weight picker */}
            {isWeightBased && (
              <div id="site-pg-weight" className={pgClass("weight", "border-t-4 border-[#E5E2DD]")}>
                <div className="px-5 py-2.5">
                  <div className="flex items-center justify-between mb-2 sm:mb-3">
                    <h3 className="font-tomato text-base font-bold text-gray-900">
                      Quanto você gostaria?
                    </h3>
                    <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                      Obrigatório
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 flex items-center gap-1.5 mb-2 sm:mb-3">
                    <Info className="w-3.5 h-3.5 flex-shrink-0" />
                    {isGrams ? 'Produtos por grama podem variar na pesagem.' : 'Produtos por kg podem variar na pesagem.'}
                  </p>
                  <WeightPicker
                    min={attributes.min_weight || (isGrams ? 100 : 0.1)}
                    max={attributes.max_weight || (isGrams ? 5000 : 10)}
                    step={attributes.measure_interval || (isGrams ? 50 : 0.1)}
                    value={weight}
                    onChange={setWeight}
                    unit={isGrams ? 'g' : 'kg'}
                  />
                  <p className="mt-2 flex items-center justify-center gap-1 text-xs text-gray-400">
                    <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden />
                    Deslize para escolher o peso
                  </p>
                  <div className="text-center text-sm text-gray-500 mt-1.5 sm:mt-3">
                    {weight} {isGrams ? 'g' : 'kg'} × {formatPrice(hasDiscount ? attributes.price_with_discount! : attributes.price)}/{isGrams ? 'g' : 'kg'}
                    {' = '}
                    <span className="font-semibold text-gray-900">
                      {formatPrice((hasDiscount ? attributes.price_with_discount! : attributes.price) * weight)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Steps / Options (radio) */}
            {hasSteps &&
              attributes.steps.data.map(step => {
                const isRequired = step.attributes.required !== false;
                return (
                  <div key={step.id} id={"site-pg-step:" + step.id} className={pgClass("step:" + step.id, "border-t-4 border-[#E5E2DD]")}>
                    <div className="px-5 py-2.5">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="font-tomato text-base font-bold text-gray-900">{step.attributes.name}</h3>
                        <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                          {isRequired ? 'Obrigatório' : 'Opcional'}
                        </span>
                      </div>
                      {step.attributes.description?.trim() && (
                        <p className="text-sm text-gray-600 mb-1">{step.attributes.description}</p>
                      )}
                      <p className="text-sm text-gray-400 mb-1">Selecione 1 opção</p>
                      <div className="space-y-0">
                        {step.attributes.options.data.map((option, idx) => {
                          const optionPrice = parseFloat(option.attributes.price || '0');
                          return (
                            <label
                              key={option.id}
                              onClick={() => {
                                const deselect = !isRequired && selectedOptions[step.id] === option.id;
                                setSelectedOptions(prev => {
                                  if (deselect) {
                                    const next = { ...prev };
                                    delete next[step.id];
                                    return next;
                                  }
                                  return { ...prev, [step.id]: option.id };
                                });
                                if (!deselect) wiz.advanceFrom("step:" + step.id);
                              }}
                              className={`flex items-center justify-between gap-3 py-3 cursor-pointer ${attributes.step_images_enabled ? 'min-h-14 ' : ''}${
                                idx < step.attributes.options.data.length - 1 ? 'border-b border-[#E5E2DD]' : ''
                              }`}
                            >
                              {attributes.step_images_enabled ? (
                                <>
                                  <div className="flex-1 min-w-0 [overflow-wrap:anywhere]">
                                    <span className="block text-sm text-gray-900">{option.attributes.name}</span>
                                    {option.attributes.description?.trim() && (
                                      <span className="block text-xs text-gray-500">{option.attributes.description}</span>
                                    )}
                                    {optionPrice > 0 && (
                                      <span className="mt-1 block text-sm text-gray-900">+{formatPrice(optionPrice)}</span>
                                    )}
                                  </div>
                                  <StepOptionPhoto url={option.attributes.image_url} className="w-20 sm:w-24" />
                                  <DDRadio checked={selectedOptions[step.id] === option.id} />
                                </>
                              ) : (
                                <>
                                  <div className="flex items-center gap-3 flex-1 min-w-0">
                                    <DDRadio checked={selectedOptions[step.id] === option.id} />
                                    <div className="min-w-0 [overflow-wrap:anywhere]">
                                      <span className="block text-sm text-gray-900">{option.attributes.name}</span>
                                      {option.attributes.description?.trim() && (
                                        <span className="block text-xs text-gray-500">{option.attributes.description}</span>
                                      )}
                                    </div>
                                  </div>
                                  {optionPrice > 0 && (
                                    <span className="text-sm text-gray-500 ml-3 flex-shrink-0">
                                      +{formatPrice(optionPrice)}
                                    </span>
                                  )}
                                </>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })
            }

            {/* Prepare Methods */}
            {hasMethods && (
              <div id="site-pg-methods" className={pgClass("methods", "border-t-4 border-[#E5E2DD]")}>
                <div className="px-5 py-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-tomato text-base font-bold text-gray-900">Modo de Preparo</h3>
                    <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                      Opcional
                    </span>
                  </div>
                  <p className="text-sm text-gray-400 mb-1">{prepareMethodsLimit ? `Selecione até ${prepareMethodsLimit} modo(s)` : 'Selecione como deseja'}</p>
                  <div className="space-y-0">
                    {attributes.prepare_method.data.map((method, idx) => (
                      <div
                        key={method.id}
                        onClick={() =>
                          togglePrepareMethod(method.id)
                        }
                        className={`flex items-center gap-3 py-3 cursor-pointer ${
                          idx < attributes.prepare_method.data.length - 1 ? 'border-b border-[#E5E2DD]' : ''
                        }`}
                      >
                        <DDCheckbox checked={selectedMethods.includes(method.id)} />
                        <span className="min-w-0 [overflow-wrap:anywhere] text-sm text-gray-900">{method.attributes.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Extras */}
            {hasExtras && (
              <div id="site-pg-extras" className={pgClass("extras", "border-t-4 border-[#E5E2DD]")}>
                <div className="px-5 py-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-tomato text-base font-bold text-gray-900">Adicionais</h3>
                    <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                      Opcional
                    </span>
                  </div>
                  <p className="text-sm text-gray-400 mb-1">Selecione os itens que deseja</p>
                  <div className="space-y-0">
                    {attributes.extra.data.map((extra, idx) => (
                      <div
                        key={extra.id}
                        onClick={() =>
                          setSelectedExtras(prev =>
                            prev.includes(extra.id)
                              ? prev.filter(id => id !== extra.id)
                              : [...prev, extra.id]
                          )
                        }
                        className={`flex items-center justify-between py-3 cursor-pointer ${
                          idx < attributes.extra.data.length - 1 ? 'border-b border-[#E5E2DD]' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <DDCheckbox checked={selectedExtras.includes(extra.id)} />
                          <span className="min-w-0 [overflow-wrap:anywhere] text-sm text-gray-900">{extra.attributes.name}</span>
                        </div>
                        <span className="text-sm text-gray-500 ml-3 flex-shrink-0">
                          +{formatPrice(parseFloat(extra.attributes.price))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Shared Complements */}
            {attributes.shared_complements?.data?.length > 0 &&
              attributes.shared_complements.data.map((group, groupIdx) => (
                <div key={group.id} id={groupIdx === 0 ? "site-pg-shared" : undefined} className={pgClass("shared", "border-t-4 border-[#E5E2DD]")}>
                  <div className="px-5 py-2.5">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-tomato text-base font-bold text-gray-900">{group.attributes.name}</h3>
                      <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                        Opcional
                      </span>
                    </div>
                    <p className="text-sm text-gray-400 mb-1">Selecione os itens que deseja</p>
                    <div className="space-y-0">
                      {group.attributes.options.map((option, idx) => (
                        <div
                          key={option.id}
                          onClick={() =>
                            setSelectedSharedComplements(prev =>
                              prev.includes(option.id.toString())
                                ? prev.filter(id => id !== option.id.toString())
                                : [...prev, option.id.toString()]
                            )
                          }
                          className={`flex items-center justify-between py-3 cursor-pointer ${
                            idx < group.attributes.options.length - 1 ? 'border-b border-[#E5E2DD]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <DDCheckbox checked={selectedSharedComplements.includes(option.id.toString())} />
                            <span className="min-w-0 [overflow-wrap:anywhere] text-sm text-gray-900">{option.name}</span>
                          </div>
                          {Number(option.price) > 0 && (
                            <span className="text-sm text-gray-500 ml-3 flex-shrink-0">
                              +{formatPrice(Number(option.price))}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))
            }

            {/* Observação: fecha a montagem, por isso só aparece na última etapa */}
            {(!wiz.wizard || wiz.isLast) && (
              <div className="border-t-4 border-[#E5E2DD]">
                <div className="px-5 py-2.5">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label htmlFor="item-observation" className="font-tomato text-base font-bold text-gray-900">
                      Observação do item
                    </label>
                    <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-md">
                      Opcional
                    </span>
                  </div>
                  <Textarea
                    id="item-observation"
                    placeholder="Ex: sem miúdos, cortar em pedaços menores"
                    value={observation}
                    onChange={(event) => setObservation(event.target.value)}
                    maxLength={300}
                    className="border-[#E5E2DD] focus:border-primary/40"
                  />
                </div>
              </div>
            )}

          </div>
          </div>
        </div>
        {canScrollDown && (
          <div data-scroll-hint className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white/70 to-transparent">
            <button
              type="button"
              aria-label="Role para ver mais"
              onClick={() => scroller?.scrollBy({ top: scroller.clientHeight * 0.7, behavior: "smooth" })}
              className="pointer-events-auto absolute bottom-2 right-3 flex h-8 w-8 animate-bounce cursor-pointer items-center justify-center rounded-full border border-[#E5E2DD] bg-white text-gray-600 shadow-md"
            >
              <ChevronDown className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
        </div>

        {/* ── Footer: quantity + add to cart ── */}
        <div className="flex-shrink-0 border-t border-[#E5E2DD] bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pt-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          {wiz.wizard && action !== "add" && Object.keys(selectedOptions).length > 0 && (
            <div className="mb-2 flex items-baseline justify-between text-xs text-gray-500" aria-live="polite">
              <span>Seu pedido até agora</span>
              <span className="text-sm font-semibold tabular-nums text-gray-900">{formatPrice(calculatedPrice)}</span>
            </div>
          )}
          <div className="flex items-center gap-4">
            {/* Quantity selector */}
            {!isWeightBased && (
              <div className="flex items-center rounded-full border border-gray-300 overflow-hidden flex-shrink-0">
                <button
                  className="h-11 w-11 flex items-center justify-center hover:bg-gray-50 disabled:opacity-30 transition-colors cursor-pointer"
                  onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                  disabled={quantity <= 1}
                >
                  <Minus className="h-4 w-4 text-gray-700" />
                </button>
                <span className="w-8 text-center font-bold text-base text-gray-900">{quantity}</span>
                <button
                  className="h-11 w-11 flex items-center justify-center hover:bg-gray-50 transition-colors cursor-pointer"
                  onClick={() => setQuantity(prev => prev + 1)}
                >
                  <Plus className="h-4 w-4 text-gray-700" />
                </button>
              </div>
            )}

            {/* Botão principal: adicionar, avançar ou aguardar a escolha */}
            {action === "add" ? (
              <button
                onClick={handleAddToCart}
                disabled={isShopPaused || isUnavailable || hasMissingRequiredStep}
                className={`flex-1 h-12 font-bold text-base rounded-full transition-colors flex items-center justify-center gap-2 ${
                  isShopPaused || isUnavailable || hasMissingRequiredStep
                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                    : 'bg-primary hover:bg-primary/90 text-white cursor-pointer'
                }`}
              >
                {isShopPaused
                  ? 'Loja pausada'
                  : isUnavailable
                    ? 'Indisponível'
                    : hasMissingRequiredStep
                      ? 'Selecione as opções obrigatórias'
                      : `Adicionar ${formatPrice(calculatedPrice)}`}
              </button>
            ) : action === "wait" ? (
              <button disabled className="flex-1 h-12 rounded-full bg-gray-300 text-base font-bold text-gray-500 cursor-not-allowed">
                Escolha uma opção
              </button>
            ) : (
              <button onClick={wiz.next} className="flex-1 h-12 rounded-full bg-primary text-base font-bold text-white transition-colors hover:bg-primary/90 cursor-pointer">
                {action === "skip" ? "Pular" : "Próximo"}
              </button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
