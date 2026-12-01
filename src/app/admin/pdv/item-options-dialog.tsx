"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ShoppingCart, Scale, Plus, ChefHat, ListChecks, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Package } from "lucide-react";
import { formatPrice } from "@/utils/format-price";
import { calculateAssemblyPrice } from "@/utils/assembly-pricing";
import { pdvStartingPrice } from "@/utils/pdv-price";
import { useOptionWizard } from "@/hooks/use-option-wizard";
import { wizardAction, chosenSummary } from "@/lib/option-wizard";
import { ChosenSummary } from "@/components/option-wizard-summary";
import { Input } from "@/components/ui/input";
import { parseWeightInput } from "@/utils/weight-input";
import { formatWeight } from "@/utils/order-item-quantity";

const ITEM_H = 44;
const VISIBLE = 3;
const PAD = 1;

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

  useEffect(() => {
    const idx = options.findIndex(o => Math.abs(o - value) < step * 0.01);
    if (listRef.current && idx >= 0) {
      listRef.current.scrollTop = idx * ITEM_H;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScroll = () => {
    if (!listRef.current) return;
    const idx = Math.round(listRef.current.scrollTop / ITEM_H);
    const v = options[Math.max(0, Math.min(options.length - 1, idx))];
    if (v !== undefined && Math.abs(v - value) > step * 0.001) onChange(v);
  };

  return (
    <div
      className="relative mx-auto overflow-hidden rounded-md border border-[#E5E2DD]"
      style={{ height: ITEM_H * VISIBLE, maxWidth: 240 }}
    >
      <div
        className="absolute inset-x-0 top-0 z-10 pointer-events-none"
        style={{ height: ITEM_H * PAD, background: 'linear-gradient(to bottom, white 40%, transparent)' }}
      />
      <div
        className="absolute inset-x-0 bottom-0 z-10 pointer-events-none"
        style={{ height: ITEM_H * PAD, background: 'linear-gradient(to top, white 40%, transparent)' }}
      />
      <div
        className="absolute inset-x-0 z-0 pointer-events-none bg-[#FAF9F7]"
        style={{ top: ITEM_H * PAD, height: ITEM_H, borderTop: '1px solid #E5E2DD', borderBottom: '1px solid #E5E2DD' }}
      />
      <div
        ref={listRef}
        onScroll={handleScroll}
        className="relative z-0 h-full overflow-y-scroll [&::-webkit-scrollbar]:hidden"
        style={{ scrollSnapType: 'y mandatory', scrollbarWidth: 'none' }}
      >
        <div aria-hidden style={{ height: ITEM_H * PAD }} />
        {options.map((v) => {
          const selected = Math.abs(v - value) < step * 0.001;
          return (
            <div
              key={v}
              style={{ height: ITEM_H, scrollSnapAlign: 'center' }}
              className={`flex items-center justify-center cursor-pointer transition-all duration-150 ${
                selected
                  ? 'text-base font-bold text-foreground'
                  : 'text-sm font-normal text-muted-foreground'
              }`}
              onClick={() => {
                const idx = options.indexOf(v);
                listRef.current?.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' });
                onChange(v);
              }}
            >
              {fmt(v)}
            </div>
          );
        })}
        <div aria-hidden style={{ height: ITEM_H * PAD }} />
      </div>
    </div>
  );
}

interface ItemOptionsDialogProps {
  item: any | null;
  open: boolean;
  // Peso já lido da etiqueta da balança: fica fixo no modal (a roleta só tem valores de min + n x passo)
  initialWeight?: number;
  // Chamado depois de fechar, para o PDV devolver o foco à busca (o Radix devolveria ao botão)
  onCloseAutoFocus?: () => void;
  onClose: () => void;
  onAddToCart: (options: {
    extrasPrice: number;
    complementsPrice: number;
    stepsPrice: number;
    selectedExtras: { id: string; name: string; price: number }[];
    selectedMethods: { id: string; name: string }[];
    selectedOptions: Record<string, { optionId: string; optionName: string }>;
    selectedSharedComplements: { id: string; name: string; price: number }[];
    weight?: number;
  }) => void;
}

export function ItemOptionsDialog({
  item,
  open,
  initialWeight,
  onCloseAutoFocus,
  onClose,
  onAddToCart,
}: ItemOptionsDialogProps) {
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [selectedMethodIds, setSelectedMethodIds] = useState<string[]>([]);
  const [selectedSharedComplementIds, setSelectedSharedComplementIds] = useState<string[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, string>
  >({});
  const [pickedWeight, setWeight] = useState<number>(1);
  // Texto do peso exato enquanto o atendente digita (ex.: "1," antes de "1,359")
  const [weightDraft, setWeightDraft] = useState<string | null>(null);
  const weight = initialWeight ?? pickedWeight;

  const bodyRef = useRef<HTMLDivElement>(null);

  // Reset ao abrir: nada vem pré-selecionado, quem escolhe é o atendente
  useEffect(() => {
    if (open && item) {
      setSelectedExtraIds([]);
      setSelectedMethodIds([]);
      setSelectedSharedComplementIds([]);
      setSelectedOptions({});
      setWeightDraft(null);
      // Inicializar peso para itens por peso (mesma lógica do client-side)
      const attrs = item.attributes;
      if (attrs?.item_type === 'weight_per_g') {
        setWeight(attrs.min_weight || 100);
      } else if (attrs?.item_type === 'weight_per_kg') {
        setWeight(attrs.min_weight || 0.1);
      }
    }
  }, [open, item]);

  const extras: any[] = useMemo(
    () => item?.attributes?.extra?.data ?? [],
    [item]
  );
  const methods: any[] = useMemo(
    () => item?.attributes?.prepare_method?.data ?? [],
    [item]
  );
  const steps: any[] = useMemo(
    () => item?.attributes?.steps?.data ?? [],
    [item]
  );
  const sharedComplements: any[] = useMemo(
    () => item?.attributes?.shared_complements?.data ?? [],
    [item]
  );

  const isWeightBased = useMemo(() => {
    if (!item) return false;
    return item.attributes.item_type === 'weight_per_kg' || item.attributes.item_type === 'weight_per_g';
  }, [item]);

  const isGrams = useMemo(() => {
    return item?.attributes?.item_type === 'weight_per_g';
  }, [item]);

  const weightUnit = isGrams ? 'g' : 'kg';

  // Etapas na ordem em que aparecem na tela
  const pages: string[] = useMemo(() => {
    const list: string[] = [];
    if (isWeightBased) list.push("weight");
    steps.forEach((step: any) => {
      if ((step.attributes?.options?.data ?? []).length > 0) list.push("step:" + step.id);
    });
    if (methods.length > 0) list.push("methods");
    if (extras.length > 0) list.push("extras");
    if (sharedComplements.some((g: any) => (g.attributes?.options ?? []).length > 0)) list.push("shared");
    return list;
  }, [isWeightBased, steps, methods, extras, sharedComplements]);
  const { wizard, current, pageKey, isLast, next, back, goTo, advanceFrom } = useOptionWizard(pages, open ? item?.id : null, "pdv-pg-");
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [current]);
  const pageCls = (key: string) =>
    wizard ? (pageKey === key ? "[&_hr]:hidden" : "hidden") : "";

  const hasDiscount = useMemo(() => {
    if (!item) return false;
    return (
      item.attributes.price_with_discount &&
      item.attributes.price_with_discount !== item.attributes.price
    );
  }, [item]);

  const basePrice = useMemo(() => {
    if (!item) return 0;
    return hasDiscount
      ? parseFloat(item.attributes.price_with_discount)
      : parseFloat(item.attributes.price);
  }, [item, hasDiscount]);

  const startingPrice = item ? pdvStartingPrice(item.attributes) : null;
  const summary = chosenSummary(
    steps.map((st: any) => ({ id: st.id, name: st.attributes?.name ?? "", options: (st.attributes?.options?.data ?? []).map((o: any) => ({ id: o.id, name: o.attributes?.name ?? "" })) })),
    selectedOptions,
    pageKey ?? "",
  );
  const currentStep = steps.find((st: any) => "step:" + st.id === pageKey);
  const action = wizardAction({
    wizard,
    isLast,
    pageKey: pageKey ?? "",
    stepRequired: currentStep?.attributes?.required !== false,
    stepAnswered: !!(currentStep && selectedOptions[currentStep.id]),
  });
  const hasMissingRequiredStep = steps.some(
    (st: any) => st.attributes?.required !== false && (st.attributes?.options?.data ?? []).length > 0 && !selectedOptions[st.id],
  );

  const extrasTotal = useMemo(() => {
    return selectedExtraIds.reduce((sum, id) => {
      const extra = extras.find((e: any) => e.id === id);
      return sum + (extra ? parseFloat(extra.attributes.price || "0") : 0);
    }, 0);
  }, [selectedExtraIds, extras]);

  const complementsTotal = useMemo(() => {
    return selectedSharedComplementIds.reduce((sum, optionId) => {
      for (const group of sharedComplements) {
        const option = (group.attributes?.options ?? []).find(
          (o: any) => o.id.toString() === optionId
        );
        if (option) return sum + Number(option.price || 0);
      }
      return sum;
    }, 0);
  }, [selectedSharedComplementIds, sharedComplements]);

  const stepsTotal = useMemo(
    () => calculateAssemblyPrice(steps, selectedOptions, item?.attributes?.assembly_pricing_mode || 'sum'),
    [selectedOptions, steps, item]
  );

  const totalPrice = isWeightBased
    ? basePrice * weight + extrasTotal + complementsTotal + stepsTotal
    : basePrice + extrasTotal + complementsTotal + stepsTotal;

  const toggleExtra = (id: string) => {
    setSelectedExtraIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const prepareMethodsLimit: number | null = item?.attributes?.prepare_methods_limit ?? null;

  const toggleMethod = (id: string) => {
    setSelectedMethodIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prepareMethodsLimit !== null && prev.length >= prepareMethodsLimit) return prev;
      return [...prev, id];
    });
  };

  const toggleSharedComplement = (optionId: string) => {
    setSelectedSharedComplementIds((prev) =>
      prev.includes(optionId) ? prev.filter((x) => x !== optionId) : [...prev, optionId]
    );
  };

  const handleAddToCart = () => {
    if (hasMissingRequiredStep) return;
    const selectedExtrasData = selectedExtraIds.map((id) => {
      const extra = extras.find((e: any) => e.id === id)!;
      return {
        id,
        name: extra.attributes.name,
        price: parseFloat(extra.attributes.price || "0"),
      };
    });

    const selectedMethodsData = selectedMethodIds.map((id) => {
      const method = methods.find((m: any) => m.id === id)!;
      return { id, name: method.attributes.name };
    });

    const selectedOptionsData: Record<
      string,
      { optionId: string; optionName: string }
    > = {};
    steps.forEach((step: any) => {
      const optionId = selectedOptions[step.id];
      if (optionId) {
        const option = (step.attributes?.options?.data ?? []).find(
          (o: any) => o.id === optionId
        );
        selectedOptionsData[step.id] = {
          optionId,
          optionName: option?.attributes?.name ?? "",
        };
      }
    });

    const selectedSharedComplementsData = selectedSharedComplementIds.map((optionId) => {
      for (const group of sharedComplements) {
        const option = (group.attributes?.options ?? []).find(
          (o: any) => o.id.toString() === optionId
        );
        if (option) {
          return { id: optionId, name: option.name, price: Number(option.price || 0) };
        }
      }
      return { id: optionId, name: "", price: 0 };
    });

    onAddToCart({
      extrasPrice: extrasTotal,
      complementsPrice: complementsTotal,
      stepsPrice: stepsTotal,
      selectedExtras: selectedExtrasData,
      selectedMethods: selectedMethodsData,
      selectedOptions: selectedOptionsData,
      selectedSharedComplements: selectedSharedComplementsData,
      ...(isWeightBased && { weight }),
    });
    onClose();
  };

  if (!item) return null;
  const attrs = item.attributes;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="sm:max-w-[640px] p-0 gap-0 bg-white max-h-[90vh] max-h-[90dvh] flex flex-col overflow-hidden"
        onCloseAutoFocus={(event) => {
          if (!onCloseAutoFocus) return;
          event.preventDefault();
          onCloseAutoFocus();
        }}
      >
        {/* Header com nome do produto */}
        <DialogHeader className="min-w-0 px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-[#E5E2DD] flex-shrink-0">
          <DialogTitle className="font-tomato text-lg font-bold text-gray-900 break-words line-clamp-2 pr-8">
            {attrs.name}
          </DialogTitle>
          {wizard && (
            <p className="text-xs text-muted-foreground">
              Etapa {current + 1} de {pages.length}
            </p>
          )}
        </DialogHeader>

        {wizard && current > 0 && summary.length > 0 && (
          <div className="max-h-24 flex-shrink-0 overflow-y-auto border-b border-[#E5E2DD] bg-white px-4 py-2">
            <ChosenSummary items={summary} onJump={goTo} />
          </div>
        )}

        {/* Body scrollável */}
        <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAF9F7] [background:linear-gradient(#FAF9F7_30%,transparent),linear-gradient(transparent,#FAF9F7_70%)_bottom,radial-gradient(farthest-side_at_50%_0,rgba(0,0,0,.18),transparent),radial-gradient(farthest-side_at_50%_100%,rgba(0,0,0,.18),transparent)_bottom] [background-repeat:no-repeat] [background-size:100%_24px,100%_24px,100%_8px,100%_8px] [background-attachment:local,local,scroll,scroll]">
          {/* Imagem do produto */}
          {wizard && current > 0 ? null : attrs.image_url ? (
            <div className="relative w-full h-32 sm:h-48 bg-[#F0EFEB] [@media(max-height:700px)]:hidden">
              <Image
                src={attrs.image_url}
                alt={attrs.name}
                fill
                sizes="640px"
                className="object-cover"
              />
              {hasDiscount && (
                <div className="absolute top-3 right-3">
                  <Badge variant="destructive" className="text-xs rounded-md">
                    PROMOÇÃO
                  </Badge>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full h-20 sm:h-32 bg-[#F0EFEB] flex items-center justify-center [@media(max-height:700px)]:hidden">
              <Package className="h-10 w-10 text-[#E5E2DD]" />
            </div>
          )}

          <div className="px-4 sm:px-6 py-5 space-y-5">
            {/* Info do produto */}
            <div className={cn("space-y-2", wizard && current > 0 && "hidden")}>
              {attrs.description && (
                <p className="text-sm text-muted-foreground">
                  {attrs.description}
                </p>
              )}
              <div className="flex items-center gap-2">
                {hasDiscount ? (
                  <>
                    <span className="text-sm text-muted-foreground line-through">
                      {formatPrice(parseFloat(attrs.price))}{isWeightBased ? `/${weightUnit}` : ''}
                    </span>
                    <span className="text-xl font-bold text-green-600">
                      {formatPrice(parseFloat(attrs.price_with_discount))}{isWeightBased ? `/${weightUnit}` : ''}
                    </span>
                  </>
                ) : startingPrice !== null ? (
                  <span className="text-xl font-bold text-primary">A partir de {formatPrice(startingPrice)}</span>
                ) : (
                  <span className="text-xl font-bold text-primary">
                    {formatPrice(basePrice)}{isWeightBased ? `/${weightUnit}` : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Peso (kg / g) */}
            {isWeightBased && (
              <div id="pdv-pg-weight" className={pageCls("weight")}>
                <hr className="border-[#E5E2DD] mb-5" />
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-gray-900">Quantidade ({weightUnit})</h3>
                  </div>
                  {initialWeight !== undefined ? (
                    <p className="text-center text-2xl font-bold text-foreground">
                      {initialWeight.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} {weightUnit}
                      <span className="block text-xs font-normal text-muted-foreground">Peso lido da etiqueta da balança</span>
                    </p>
                  ) : (
                    <WeightPicker
                      min={item.attributes.min_weight || (isGrams ? 100 : 0.1)}
                      max={item.attributes.max_weight || (isGrams ? 5000 : 10)}
                      step={item.attributes.measure_interval || (isGrams ? 50 : 0.1)}
                      value={weight}
                      onChange={(v) => { setWeight(v); setWeightDraft(null); }}
                      unit={weightUnit}
                    />
                  )}
                  {initialWeight === undefined && (
                    <div className="flex items-center justify-center gap-2">
                      <label htmlFor="exact-weight" className="text-sm text-muted-foreground">Peso exato</label>
                      <Input
                        id="exact-weight"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={`Peso exato em ${weightUnit}`}
                        value={weightDraft ?? formatWeight(weight)}
                        onChange={(e) => {
                          setWeightDraft(e.target.value);
                          const exact = parseWeightInput(e.target.value);
                          if (exact !== null) setWeight(exact);
                        }}
                        onBlur={() => setWeightDraft(null)}
                        className="h-10 w-32 text-center text-base"
                      />
                      <span className="text-sm text-muted-foreground">{weightUnit}</span>
                    </div>
                  )}
                  <div className="text-center text-sm text-muted-foreground">
                    {formatWeight(weight)} {weightUnit} × {formatPrice(basePrice)}/{weightUnit}
                    {' = '}
                    <span className="font-semibold text-primary">
                      {formatPrice(basePrice * weight)}
                    </span>
                  </div>
                </section>
              </div>
            )}

            {/* Etapas (steps) */}
            {steps.map((step: any) => {
              const opts: any[] = step.attributes?.options?.data ?? [];
              if (opts.length === 0) return null;
              const isRequired = step.attributes?.required !== false;
              return (
                <div key={step.id} id={"pdv-pg-step:" + step.id} className={pageCls("step:" + step.id)}>
                  <hr className="border-[#E5E2DD] mb-5" />
                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <ListChecks className="h-4 w-4 text-primary" />
                      <h3 className="text-sm font-semibold text-gray-900">{step.attributes.name}</h3>
                      <span className="text-xs text-muted-foreground">({isRequired ? 'obrigatório' : 'opcional'})</span>
                    </div>
                    <RadioGroup
                      value={selectedOptions[step.id] ?? ""}
                      onValueChange={(val) => {
                        setSelectedOptions((prev) => ({
                          ...prev,
                          [step.id]: val,
                        }));
                        advanceFrom("step:" + step.id);
                      }}
                      className="space-y-2 grid-cols-[minmax(0,1fr)]"
                    >
                      {opts.map((option: any) => {
                        const isSelected =
                          selectedOptions[step.id] === option.id;
                        const optionPrice = parseFloat(option.attributes.price || "0");
                        return (
                          <label
                            key={option.id}
                            htmlFor={`opt-${step.id}-${option.id}`}
                            onClick={() => { if (isSelected) advanceFrom("step:" + step.id); }}
                            className={`flex items-center gap-3 p-3 rounded-md border cursor-pointer transition-colors ${
                              isSelected
                                ? "border-primary bg-white"
                                : "border-[#E5E2DD] bg-white hover:border-primary/40"
                            }`}
                          >
                            <RadioGroupItem
                              value={option.id}
                              id={`opt-${step.id}-${option.id}`}
                            />
                            <span className="flex-1 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-gray-900">
                              {option.attributes.name}
                            </span>
                            {optionPrice > 0 && (
                              <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-green-600">
                                +{formatPrice(optionPrice)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </RadioGroup>
                  </section>
                </div>
              );
            })}

            {/* Modo de preparo */}
            {methods.length > 0 && (
              <div id="pdv-pg-methods" className={pageCls("methods")}>
                <hr className="border-[#E5E2DD] mb-5" />
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <ChefHat className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-gray-900">Modo de preparo</h3>
                    <span className="text-xs text-muted-foreground">
                      ({prepareMethodsLimit ? `selecione até ${prepareMethodsLimit}` : 'selecione quantos quiser'})
                    </span>
                  </div>
                  <div className="space-y-2">
                    {methods.map((method: any) => {
                      const isSelected = selectedMethodIds.includes(method.id);
                      const limitReached = prepareMethodsLimit !== null && selectedMethodIds.length >= prepareMethodsLimit && !isSelected;
                      return (
                        <label
                          key={method.id}
                          htmlFor={`method-${method.id}`}
                          className={`flex items-center gap-3 p-3 rounded-md border transition-colors ${
                            limitReached ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
                          } ${
                            isSelected
                              ? "border-primary bg-white"
                              : "border-[#E5E2DD] bg-white hover:border-primary/40"
                          }`}
                        >
                          <Checkbox
                            id={`method-${method.id}`}
                            checked={isSelected}
                            disabled={limitReached}
                            onCheckedChange={() => toggleMethod(method.id)}
                          />
                          <span className="flex-1 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-gray-900">
                            {method.attributes.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* Extras */}
            {extras.length > 0 && (
              <div id="pdv-pg-extras" className={pageCls("extras")}>
                <hr className="border-[#E5E2DD] mb-5" />
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-gray-900">Adicionais</h3>
                    <span className="text-xs text-muted-foreground">(selecione quantos quiser)</span>
                  </div>
                  <div className="space-y-2">
                    {extras.map((extra: any) => {
                      const isSelected = selectedExtraIds.includes(extra.id);
                      const price = parseFloat(extra.attributes.price || "0");
                      return (
                        <label
                          key={extra.id}
                          htmlFor={`extra-${extra.id}`}
                          className={`flex items-center gap-3 p-3 rounded-md border cursor-pointer transition-colors ${
                            isSelected
                              ? "border-primary bg-white"
                              : "border-[#E5E2DD] bg-white hover:border-primary/40"
                          }`}
                        >
                          <Checkbox
                            id={`extra-${extra.id}`}
                            checked={isSelected}
                            onCheckedChange={() => toggleExtra(extra.id)}
                          />
                          <span className="flex-1 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-gray-900">
                            {extra.attributes.name}
                          </span>
                          {price > 0 && (
                            <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-green-600">
                              +{formatPrice(price)}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* Complementos Compartilhados */}
            {sharedComplements.length > 0 && (
              <div id="pdv-pg-shared" className={pageCls("shared")}>
                <hr className="border-[#E5E2DD] mb-5" />
                <section className="space-y-4">
                  {sharedComplements.map((group: any) => {
                    const options: any[] = group.attributes?.options ?? [];
                    if (options.length === 0) return null;
                    return (
                      <div key={group.id} className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Plus className="h-4 w-4 text-primary" />
                          <h3 className="text-sm font-semibold text-gray-900">{group.attributes.name}</h3>
                          <span className="text-xs text-muted-foreground">(selecione quantos quiser)</span>
                        </div>
                        <div className="space-y-2">
                          {options.map((option: any) => {
                            const optId = option.id.toString();
                            const isSelected = selectedSharedComplementIds.includes(optId);
                            const price = Number(option.price || 0);
                            return (
                              <label
                                key={optId}
                                htmlFor={`complement-${optId}`}
                                className={`flex items-center gap-3 p-3 rounded-md border cursor-pointer transition-colors ${
                                  isSelected
                                    ? "border-primary bg-white"
                                    : "border-[#E5E2DD] bg-white hover:border-primary/40"
                                }`}
                              >
                                <Checkbox
                                  id={`complement-${optId}`}
                                  checked={isSelected}
                                  onCheckedChange={() => toggleSharedComplement(optId)}
                                />
                                <span className="flex-1 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-gray-900">
                                  {option.name}
                                </span>
                                {price > 0 && (
                                  <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-green-600">
                                    +{formatPrice(price)}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </section>
              </div>
            )}

          </div>
        </div>

        {/* Footer fixo */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-6 pt-3 sm:pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#E5E2DD] bg-white flex-shrink-0">
          <div className="flex items-center gap-2 w-full sm:w-auto sm:mr-auto">
            {hasMissingRequiredStep && startingPrice !== null ? (
              <>
                <span className="text-sm text-muted-foreground">A partir de</span>
                <span className="text-xl font-bold text-primary">{formatPrice(startingPrice)}</span>
              </>
            ) : (
              <>
                <span className="text-sm text-muted-foreground">Total:</span>
                <span className="text-xl font-bold text-primary">
                  {formatPrice(totalPrice)}
                </span>
                {(extrasTotal > 0 || complementsTotal > 0 || stepsTotal > 0) && (
                  <span className="text-xs text-green-600">
                    (+{formatPrice(extrasTotal + complementsTotal + stepsTotal)})
                  </span>
                )}
              </>
            )}
          </div>
          <Button
            variant="outline"
            onClick={() => (wizard && current > 0 ? back() : onClose())}
            className="flex-1 sm:flex-none border border-gray-300 cursor-pointer"
          >
            {wizard && current > 0 ? "Voltar" : "Cancelar"}
          </Button>
          {action === "add" ? (
            <Button
              onClick={handleAddToCart}
              disabled={hasMissingRequiredStep}
              className="gap-2 flex-[2] sm:flex-none border border-gray-300 cursor-pointer"
            >
              <ShoppingCart className="h-4 w-4" />
              {hasMissingRequiredStep ? "Escolha as opções" : "Adicionar"}
            </Button>
          ) : action === "wait" ? (
            <Button disabled className="flex-[2] border border-gray-300">
              Escolha uma opção
            </Button>
          ) : (
            <Button onClick={next} className="gap-2 flex-[2] border border-gray-300 cursor-pointer">
              {action === "skip" ? "Pular" : "Próximo"}
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
