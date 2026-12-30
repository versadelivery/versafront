"use client";
import { DiscountFields, DiscountType, convertDiscountValue, discountError, discountFinalPrice } from "./discount-fields";
import { FreeDeliveryFields } from "./free-delivery-fields";
import { PrintLabelField, Step, StepsEditor, newStep } from "./steps-editor";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import Image from "next/image";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Camera, Loader2, Plus, Trash2, Boxes, Egg } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCatalogGroup } from "@/hooks/useCatalogGroup";
import { useCatalogComplement } from "@/hooks/useCatalogComplement";
import { useIngredient } from "@/hooks/useIngredient";
import { Checkbox } from "@/components/ui/checkbox";
import { BarcodeFields } from "@/components/admin/catalog/barcode-fields";
import { ItemWeekdays } from "@/components/admin/catalog/item-weekdays";
import type { WeekdayState } from "@/components/admin/catalog/weekday-picker";
import { useDelivery } from "@/hooks/use-delivery";
import { validateFreeDeliveryFields, type FreeDeliveryScope } from "@/lib/free-delivery";


// =============================================================================
// TIPOS
// =============================================================================

interface NewItemModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  // Valores já preenchidos ao abrir (código bipado que não estava cadastrado)
  initial?: { barcode?: string; scaleCode?: string; itemType?: 'unit' | 'weight_per_kg' | 'weight_per_g' };
}

interface Extra {
  name: string;
  price: string;
}

interface PrepareMethod {
  name: string;
}

// =============================================================================
// CONSTANTES
// =============================================================================

const DAYS_OF_WEEK = [
  { key: 'sunday_active', label: 'Dom' },
  { key: 'monday_active', label: 'Seg' },
  { key: 'tuesday_active', label: 'Ter' },
  { key: 'wednesday_active', label: 'Qua' },
  { key: 'thursday_active', label: 'Qui' },
  { key: 'friday_active', label: 'Sex' },
  { key: 'saturday_active', label: 'Sáb' },
] as const;

type DayKey = typeof DAYS_OF_WEEK[number]['key'];

const DEFAULT_ACTIVE_DAYS: Record<DayKey, boolean> = {
  sunday_active: true,
  monday_active: true,
  tuesday_active: true,
  wednesday_active: true,
  thursday_active: true,
  friday_active: true,
  saturday_active: true,
};

// =============================================================================
// COMPONENTE PRINCIPAL
// =============================================================================

export function NewItemModal({ isOpen, onOpenChange, initial }: NewItemModalProps) {
  // Hooks
  const { catalog, isLoading, createCatalogItem, isCreatingItem } = useCatalogGroup();
  const { deliveryConfig } = useDelivery();

  // Estados - Dados básicos
  const [name, setName] = useState('');
  const [printName, setPrintName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [itemType, setItemType] = useState<'unit' | 'weight_per_kg' | 'weight_per_g'>('unit');
  const [price, setPrice] = useState('');
  const [minWeight, setMinWeight] = useState('');
  const [maxWeight, setMaxWeight] = useState('');
  const [measureInterval, setMeasureInterval] = useState('');
  const [barcode, setBarcode] = useState('');
  const [scaleCode, setScaleCode] = useState('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Estados - Desconto
  const [hasDiscount, setHasDiscount] = useState(false);
  const [discountType, setDiscountType] = useState<DiscountType>('final');
  const [discountValue, setDiscountValue] = useState('');

  // Estados - Frete Grátis
  const [freeDeliveryEnabled, setFreeDeliveryEnabled] = useState(false);
  const [freeDeliveryScope, setFreeDeliveryScope] = useState<FreeDeliveryScope>('all_areas');
  const [freeDeliveryMaxDistanceKm, setFreeDeliveryMaxDistanceKm] = useState('');
  const [freeDeliveryNeighborhoodIds, setFreeDeliveryNeighborhoodIds] = useState<string[]>([]);

  // Estados - Extras/Adicionais
  const [hasExtras, setHasExtras] = useState(false);
  const [extras, setExtras] = useState<Extra[]>([{ name: '', price: '' }]);

  // Estados - Modos de Preparo
  const [hasPrepareMethods, setHasPrepareMethods] = useState(false);
  const [prepareMethods, setPrepareMethods] = useState<PrepareMethod[]>([{ name: '' }]);
  const [prepareMethodsLimit, setPrepareMethodsLimit] = useState('');

  // Estados - Etapas
  const [hasSteps, setHasSteps] = useState(false);
  const [stepImages, setStepImages] = useState(false);
  const [assemblyPricingMode, setAssemblyPricingMode] = useState<'sum' | 'highest'>('sum');
  const [assemblyPrintLabel, setAssemblyPrintLabel] = useState('');
  const [preparePrintLabel, setPreparePrintLabel] = useState('');
  const [extrasPrintLabel, setExtrasPrintLabel] = useState('');
  const [steps, setSteps] = useState<Step[]>(() => [newStep()]);
  // Fotos de opção ainda sendo reduzidas: salvar agora gravaria sem elas
  const [preparingPhotos, setPreparingPhotos] = useState(0);

  // Estados - Tags Visuais
  const [newTag, setNewTag] = useState(false);
  const [bestSellerTag, setBestSellerTag] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const [promotionTag, setPromotionTag] = useState(false);

  // Estados - Dias da semana
  const [activeDays, setActiveDays] = useState<Record<DayKey, boolean>>(DEFAULT_ACTIVE_DAYS);
  const [active, setActive] = useState(true);
  const [availableCatalog, setAvailableCatalog] = useState(true);
  const [availablePdv, setAvailablePdv] = useState(true);
  const [sharedCode, setSharedCode] = useState(false);

  // Estados - Complementos Compartilhados
  const { complementGroups } = useCatalogComplement();
  const [selectedComplements, setSelectedComplements] = useState<string[]>([]);

  // Estados - Ingredientes
  const { ingredients } = useIngredient();
  const [selectedIngredients, setSelectedIngredients] = useState<string[]>([]);

  // Estados - Erros e UI
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const formDirtyRef = useRef(false);

  // Variáveis derivadas
  const priceNumber = parseFloat(price.replace(',', '.')) || 0;
  const allActiveDays = Object.values(activeDays).every(v => v);

  const finalPrice = hasDiscount ? discountFinalPrice(priceNumber, discountType, discountValue) : priceNumber;

  // =============================================================================
  // EFEITOS
  // =============================================================================

  useEffect(() => {
    if (isOpen && catalog?.data?.[0]?.id && !selectedGroupId) {
      setSelectedGroupId(catalog.data[0].id);
    }
  }, [isOpen, catalog]);

  useEffect(() => {
    if (!isOpen) {
      resetForm();
    } else if (initial) {
      if (initial.itemType) setItemType(initial.itemType);
      setBarcode(initial.barcode ?? '');
      setScaleCode(initial.scaleCode ?? '');
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // =============================================================================
  // FUNÇÕES AUXILIARES
  // =============================================================================

  const resetForm = () => {
    setName('');
    setPrintName('');
    setDescription('');
    setSelectedGroupId(catalog?.data?.[0]?.id || '');
    setItemType('unit');
    setPrice('');
    setMinWeight('');
    setMaxWeight('');
    setMeasureInterval('');
    setBarcode('');
    setScaleCode('');
    setPreviewImage(null);
    setImageFile(null);
    setHasDiscount(false);
    setDiscountType('final');
    setDiscountValue('');
    setFreeDeliveryEnabled(false);
    setFreeDeliveryScope('all_areas');
    setFreeDeliveryMaxDistanceKm('');
    setFreeDeliveryNeighborhoodIds([]);
    setHasExtras(false);
    setExtras([{ name: '', price: '' }]);
    setHasPrepareMethods(false);
    setPrepareMethods([{ name: '' }]);
    setPrepareMethodsLimit('');
    setHasSteps(false);
    setStepImages(false);
    setAssemblyPricingMode('sum');
    setAssemblyPrintLabel('');
    setPreparePrintLabel('');
    setExtrasPrintLabel('');
    setSteps([newStep()]);
    setNewTag(false);
    setBestSellerTag(false);
    setHighlight(false);
    setPromotionTag(false);
    setActiveDays(DEFAULT_ACTIVE_DAYS);
    setActive(true);
    setSelectedComplements([]);
    setSelectedIngredients([]);

    setErrors({});
    formDirtyRef.current = false;
  };

  const formatPrice = (value: string) => {
    const numValue = value.replace(/\D/g, '');
    if (!numValue) return '';
    const floatValue = parseFloat(numValue) / 100;
    return floatValue.toFixed(2).replace('.', ',');
  };

  const markDirty = () => { formDirtyRef.current = true; };

  const clearError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  // =============================================================================
  // VALIDAÇÃO
  // =============================================================================

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!name.trim()) {
      newErrors.name = 'Nome é obrigatório';
    } else if (name.trim().length < 2) {
      newErrors.name = 'Mínimo 2 caracteres';
    }

    if (!description.trim()) {
      newErrors.description = 'Descrição é obrigatória';
    } else if (description.trim().length < 5) {
      newErrors.description = 'Mínimo 5 caracteres';
    }

    if (!selectedGroupId) {
      newErrors.group = 'Selecione um grupo';
    }

    const hasRequiredStep = hasSteps && steps.some((s) => s.name.trim() !== '' && s.required);

    if (!price) {
      newErrors.price = 'Preço é obrigatório';
    } else if (priceNumber < 0) {
      newErrors.price = 'Preço não pode ser negativo';
    } else if (priceNumber === 0 && !hasRequiredStep) {
      newErrors.price = 'Preço deve ser maior que zero (ou adicione uma etapa de montagem obrigatória)';
    }

    // A API só aceita a tag Promoção com um preço promocional menor que o preço normal
    const hasValidDiscount = hasDiscount && !!discountValue && finalPrice > 0 && finalPrice < priceNumber;
    if (promotionTag && !hasValidDiscount) {
      newErrors.promotionTag = 'A tag Promoção exige um desconto: ative "Desconto" e informe um valor que deixe o preço menor que o original, ou desligue a tag.';
    }

    // Validação de desconto
    if (hasDiscount) {
      const message = discountError(priceNumber, discountType, discountValue);
      if (message) newErrors.discount = message;
    }

    // Validação de frete grátis
    const freeDeliveryError = validateFreeDeliveryFields({
      enabled: freeDeliveryEnabled,
      scope: freeDeliveryScope,
      maxDistanceKm: freeDeliveryMaxDistanceKm,
      neighborhoodIds: freeDeliveryNeighborhoodIds,
      deliveryFeeKind: deliveryConfig?.delivery_fee_kind,
    });
    if (freeDeliveryError) {
      newErrors.freeDelivery = freeDeliveryError;
    }

    // Validação de campos de peso
    if (itemType !== 'unit') {
      const minW = parseFloat(minWeight) || 0;
      const maxW = parseFloat(maxWeight) || 0;
      const interval = parseFloat(measureInterval) || 0;

      if (!minWeight || minW <= 0) {
        newErrors.minWeight = 'Peso mínimo é obrigatório e deve ser maior que zero';
      }
      if (!maxWeight || maxW <= 0) {
        newErrors.maxWeight = 'Peso máximo é obrigatório e deve ser maior que zero';
      }
      if (minW > 0 && maxW > 0 && maxW <= minW) {
        newErrors.maxWeight = 'Peso máximo deve ser maior que o peso mínimo';
      }
      if (!measureInterval || interval <= 0) {
        newErrors.measureInterval = 'Intervalo é obrigatório e deve ser maior que zero';
      }
      if (interval > 0 && maxW > minW && interval > (maxW - minW)) {
        newErrors.measureInterval = 'Intervalo não pode ser maior que a diferença entre peso máximo e mínimo';
      }
    }

    // Validação de nomes duplicados em extras
    if (hasExtras) {
      const filledExtras = extras.filter(e => e.name.trim() !== '');
      const extraNames = filledExtras.map(e => e.name.trim().toLowerCase());
      const duplicateExtras = extraNames.filter((n, i) => extraNames.indexOf(n) !== i);
      if (duplicateExtras.length > 0) {
        newErrors.extras = `Adicional duplicado: "${duplicateExtras[0]}"`;
      }
    }

    // Validação de nomes duplicados em modos de preparo
    if (hasPrepareMethods) {
      const filledMethods = prepareMethods.filter(m => m.name.trim() !== '');
      const methodNames = filledMethods.map(m => m.name.trim().toLowerCase());
      const duplicateMethods = methodNames.filter((n, i) => methodNames.indexOf(n) !== i);
      if (duplicateMethods.length > 0) {
        newErrors.prepareMethods = `Modo de preparo duplicado: "${duplicateMethods[0]}"`;
      }
    }

    // Validação de nomes duplicados em etapas
    if (hasSteps) {
      const filledSteps = steps.filter(s => s.name.trim() !== '');
      const stepNames = filledSteps.map(s => s.name.trim().toLowerCase());
      const duplicateSteps = stepNames.filter((n, i) => stepNames.indexOf(n) !== i);
      if (duplicateSteps.length > 0) {
        newErrors.steps = `Etapa duplicada: "${duplicateSteps[0]}"`;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // =============================================================================
  // HANDLERS - IMAGEM
  // =============================================================================

  const handleSelectImage = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        setImageFile(file);
        const reader = new FileReader();
        reader.onloadend = () => {
          setPreviewImage(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  // =============================================================================
  // HANDLERS - EXTRAS
  // =============================================================================

  const handleAddExtra = () => {
    setExtras([...extras, { name: '', price: '' }]);
    markDirty();
  };

  const handleRemoveExtra = (index: number) => {
    if (extras.length > 1) {
      setExtras(extras.filter((_, i) => i !== index));
      markDirty();
    }
  };

  const handleExtraChange = (index: number, field: 'name' | 'price', value: string) => {
    const newExtras = [...extras];
    newExtras[index] = { ...newExtras[index], [field]: value };
    setExtras(newExtras);
    markDirty();
  };

  // =============================================================================
  // HANDLERS - MODOS DE PREPARO
  // =============================================================================

  const handleAddPrepareMethod = () => {
    setPrepareMethods([...prepareMethods, { name: '' }]);
    markDirty();
  };

  const handleRemovePrepareMethod = (index: number) => {
    if (prepareMethods.length > 1) {
      setPrepareMethods(prepareMethods.filter((_, i) => i !== index));
      markDirty();
    }
  };

  const handlePrepareMethodChange = (index: number, value: string) => {
    const newMethods = [...prepareMethods];
    newMethods[index] = { name: value };
    setPrepareMethods(newMethods);
    markDirty();
  };

  // =============================================================================
  // HANDLERS - ETAPAS
  // =============================================================================

  // =============================================================================
  // SUBMIT
  // =============================================================================

  const handleSubmit = () => {
    if (!validateForm()) return;

    const formData = new FormData();
    formData.append('name', name.trim());
    if (printName.trim()) formData.append('print_name', printName.trim());
    formData.append('description', description.trim());
    formData.append('catalog_group_id', selectedGroupId);
    formData.append('item_type', itemType);
    formData.append('price', priceNumber.toString());

    // Desconto
    if (hasDiscount && discountValue && finalPrice > 0 && finalPrice < priceNumber) {
      formData.append('price_with_discount', finalPrice.toString());
    }

    // Campos de peso
    if (itemType !== 'unit') {
      if (minWeight) formData.append('min_weight', minWeight);
      if (maxWeight) formData.append('max_weight', maxWeight);
      if (measureInterval) formData.append('measure_interval', measureInterval);
    }

    if (barcode) formData.append('barcode', barcode);
    if (scaleCode) formData.append('scale_code', scaleCode);

    // Imagem
    if (imageFile) {
      formData.append('image', imageFile);
    }

    // Tags visuais
    formData.append('new_tag', newTag.toString());
    formData.append('best_seller_tag', bestSellerTag.toString());
    formData.append('highlight', highlight.toString());
    formData.append('promotion_tag', promotionTag.toString());
    // Dias da semana
    DAYS_OF_WEEK.forEach(({ key }) => {
      formData.append(key, activeDays[key].toString());
    });

    formData.append('active', active.toString());
    formData.append('available_catalog', availableCatalog.toString());
    formData.append('available_pdv', availablePdv.toString());
    formData.append('shared_code', sharedCode.toString());

    // Frete Grátis
    const deliveryKind = deliveryConfig?.delivery_fee_kind;
    const effectiveFreeDeliveryScope: FreeDeliveryScope =
      deliveryKind === 'fixed'
        ? 'all_areas'
        : deliveryKind === 'per_neighborhood' && freeDeliveryScope === 'max_distance'
          ? 'all_areas'
          : deliveryKind === 'per_km' && freeDeliveryScope === 'selected_neighborhoods'
            ? 'all_areas'
            : freeDeliveryScope;

    formData.append('free_delivery_enabled', freeDeliveryEnabled.toString());
    formData.append('free_delivery_scope', freeDeliveryEnabled ? effectiveFreeDeliveryScope : 'all_areas');
    if (freeDeliveryEnabled && effectiveFreeDeliveryScope === 'max_distance' && freeDeliveryMaxDistanceKm) {
      formData.append('free_delivery_max_distance_km', freeDeliveryMaxDistanceKm.replace(',', '.'));
    }
    if (freeDeliveryEnabled && effectiveFreeDeliveryScope === 'selected_neighborhoods') {
      freeDeliveryNeighborhoodIds.forEach((nbId) => {
        formData.append('free_delivery_neighborhood_ids[]', nbId);
      });
    }

    // Complementos Compartilhados
    selectedComplements.forEach((id) => {
      formData.append('catalog_complement_group_ids[]', id);
    });

    // Ingredientes
    selectedIngredients.forEach((id) => {
      formData.append('ingredient_ids[]', id);
    });

    // Extras - filtrar apenas os que têm nome preenchido
    if (hasExtras) {
      if (extrasPrintLabel.trim()) formData.append('extras_print_label', extrasPrintLabel.trim());
      const validExtras = extras.filter((extra) => extra.name.trim() !== '');
      validExtras.forEach((extra, index) => {
        formData.append(`catalog_item_extras_attributes[${index}][name]`, extra.name.trim());
        formData.append(`catalog_item_extras_attributes[${index}][price]`, (parseFloat(extra.price.replace(',', '.')) || 0).toString());
      });
    }

    // Modos de preparo
    if (hasPrepareMethods) {
      const validMethods = prepareMethods.filter((method) => method.name.trim() !== '');
      validMethods.forEach((method, index) => {
        formData.append(`catalog_item_prepare_methods_attributes[${index}][name]`, method.name.trim());
      });
      if (prepareMethodsLimit) formData.append('prepare_methods_limit', prepareMethodsLimit);
      if (preparePrintLabel.trim()) formData.append('prepare_print_label', preparePrintLabel.trim());
    }

    // Etapas
    formData.append('step_images_enabled', String(hasSteps && stepImages));
    if (hasSteps) {
      formData.append('assembly_pricing_mode', assemblyPricingMode);
      if (assemblyPrintLabel.trim()) formData.append('assembly_print_label', assemblyPrintLabel.trim());
      let stepIndex = 0;
      steps.forEach((step) => {
        if (step.name.trim() === '') return;
        const validOptions = step.options.filter((option) => option.name.trim() !== '');
        if (validOptions.length === 0) return;

        formData.append(`catalog_item_steps_attributes[${stepIndex}][name]`, step.name.trim());
        if (step.description.trim()) formData.append(`catalog_item_steps_attributes[${stepIndex}][description]`, step.description.trim());
        formData.append(`catalog_item_steps_attributes[${stepIndex}][required]`, step.required.toString());
        if (step.printLabel.trim()) formData.append(`catalog_item_steps_attributes[${stepIndex}][print_label]`, step.printLabel.trim());
        formData.append(`catalog_item_steps_attributes[${stepIndex}][include_in_print]`, step.includeInPrint.toString());
        formData.append(`catalog_item_steps_attributes[${stepIndex}][position]`, String(stepIndex + 1));
        validOptions.forEach((option, optionIndex) => {
          formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][name]`, option.name.trim());
          formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][position]`, String(optionIndex + 1));
          formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][description]`, option.description.trim());
          formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][active]`, String(option.active));
          formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][price]`, (parseFloat(option.price.replace(',', '.')) || 0).toString());
          if (option.image !== undefined) formData.append(`catalog_item_steps_attributes[${stepIndex}][catalog_item_step_options_attributes][${optionIndex}][image]`, option.image);
        });
        stepIndex++;
      });
    }

    // Só fecha quando a API confirmar: num erro, o preenchido (e as fotos escolhidas) continua na tela
    createCatalogItem(formData, { onSuccess: () => { resetForm(); onOpenChange(false); } });
  };

  const handleClose = () => {
    if (isCreatingItem) return;
    if (formDirtyRef.current) {
      setShowCloseConfirm(true);
      return;
    }
    resetForm();
    onOpenChange(false);
  };

  const handleConfirmClose = () => {
    setShowCloseConfirm(false);
    resetForm();
    onOpenChange(false);
  };

  // =============================================================================
  // RENDER
  // =============================================================================

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-[960px] rounded-lg p-0 bg-white max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        {/* Header */}
        <DialogHeader className="px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-gray-100">
          <DialogTitle className="font-tomato text-lg font-semibold">Novo Item</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Adicione um novo item ao catálogo
          </DialogDescription>
        </DialogHeader>

        {/* Formulário */}
        <div className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {/* SEÇÃO: DADOS BÁSICOS */}
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Dados do Item</p>

          <div className="rounded-lg border border-gray-100 bg-gray-50 divide-y divide-gray-100">
            <div className="flex items-center justify-between p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Item Ativo</span>
                <span className="text-xs text-muted-foreground">Ativo para ser configurado no catálogo e no PDV. Desligado, não aparece em nenhum dos dois</span>
              </div>
              <Switch checked={active} onCheckedChange={setActive} />
            </div>
            <div className="flex items-center justify-between p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Catálogo</span>
                <span className="text-xs text-muted-foreground">Aparece no catálogo online (cardápio do cliente)</span>
              </div>
              <Switch checked={availableCatalog} disabled={!active} onCheckedChange={setAvailableCatalog} />
            </div>
            <div className="flex items-center justify-between p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">PDV</span>
                <span className="text-xs text-muted-foreground">Aparece para venda no PDV</span>
              </div>
              <Switch checked={availablePdv} disabled={!active} onCheckedChange={setAvailablePdv} />
            </div>
          </div>


          {/* Nome */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Nome *</label>
            <Input
              value={name}
              onChange={(e) => { setName(e.target.value); clearError('name'); markDirty(); }}
              placeholder="Ex: Galinha Matriz"
              className={errors.name ? 'border-destructive' : ''}
            />
            {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Nome para impressão</label>
            <Input
              value={printName}
              onChange={(e) => { setPrintName(e.target.value); markDirty(); }}
              placeholder="Opcional (ex.: nome curto na comanda)"
              maxLength={120}
            />
            <p className="text-xs text-muted-foreground">Se vazio, a comanda usa o nome do catálogo. O cliente continua vendo o nome do catálogo.</p>
          </div>

          {/* Descrição */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Descrição *</label>
            <Textarea
              value={description}
              onChange={(e) => { setDescription(e.target.value); clearError('description'); markDirty(); }}
              placeholder="Descreva o item..."
              rows={3}
              className={errors.description ? 'border-destructive' : ''}
            />
            {errors.description && <p className="text-xs text-destructive">{errors.description}</p>}
          </div>

          {/* Grupo */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Grupo *</label>
            <Select value={selectedGroupId} onValueChange={(v) => { setSelectedGroupId(v); clearError('group'); }}>
              <SelectTrigger className={`w-full ${errors.group ? 'border-destructive' : ''}`}>
                <SelectValue placeholder={isLoading ? "Carregando..." : "Selecione um grupo"} />
              </SelectTrigger>
              <SelectContent>
                {catalog?.data?.map((group) => (
                  <SelectItem key={group.id} value={group.id}>
                    {group.attributes.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.group && <p className="text-xs text-destructive">{errors.group}</p>}
          </div>

          {/* Precificação */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Precificação</label>
            <Select value={itemType} onValueChange={(v) => setItemType(v as any)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unit">Por unidade</SelectItem>
                <SelectItem value="weight_per_kg">Por kg</SelectItem>
                <SelectItem value="weight_per_g">Por grama</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Campos de peso */}
          {itemType !== 'unit' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Peso Mínimo *</label>
                  <Input type="number" value={minWeight} onChange={(e) => { setMinWeight(e.target.value); clearError('minWeight'); markDirty(); }} placeholder="0" className={errors.minWeight ? 'border-destructive' : ''} />
                  {errors.minWeight && <p className="text-xs text-destructive">{errors.minWeight}</p>}
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Peso Máximo *</label>
                  <Input type="number" value={maxWeight} onChange={(e) => { setMaxWeight(e.target.value); clearError('maxWeight'); markDirty(); }} placeholder="0" className={errors.maxWeight ? 'border-destructive' : ''} />
                  {errors.maxWeight && <p className="text-xs text-destructive">{errors.maxWeight}</p>}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Intervalo de Medida *</label>
                <Input type="number" value={measureInterval} onChange={(e) => { setMeasureInterval(e.target.value); clearError('measureInterval'); markDirty(); }} placeholder="0" className={errors.measureInterval ? 'border-destructive' : ''} />
                {errors.measureInterval && <p className="text-xs text-destructive">{errors.measureInterval}</p>}
              </div>
            </>
          )}

          {/* Código de barras e código da balança */}
          <BarcodeFields
            barcode={barcode}
            scaleCode={scaleCode}
            showScaleCode
            errors={errors}
            onBarcodeChange={(value) => { setBarcode(value); markDirty(); }}
            onScaleCodeChange={(value) => { setScaleCode(value); markDirty(); }}
            sharedCode={sharedCode}
            onSharedCodeChange={(v) => { setSharedCode(v); markDirty(); }}
          />

          {/* Preço */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">
              Preço * {itemType === 'weight_per_kg' ? '(por kg)' : itemType === 'weight_per_g' ? '(por g)' : ''}
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
              <Input
                value={price}
                onChange={(e) => { setPrice(formatPrice(e.target.value)); clearError('price'); markDirty(); }}
                placeholder="0,00"
                className={`pl-10 ${errors.price ? 'border-destructive' : ''}`}
              />
            </div>
            {errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
          </div>

          {/* Desconto */}
          <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
            <span className="text-sm font-medium">Produto com desconto?</span>
            <Switch checked={hasDiscount} onCheckedChange={(v) => { setHasDiscount(v); if (!v) { setDiscountValue(''); setPromotionTag(false); } if (v) setPromotionTag(true); markDirty(); }} />
          </div>

          {hasDiscount && (
            <DiscountFields
              price={priceNumber}
              type={discountType}
              value={discountValue}
              error={errors.discount}
              onTypeChange={(next) => {
                setDiscountValue(convertDiscountValue(priceNumber, discountType, discountValue, next));
                setDiscountType(next);
                clearError('discount'); clearError('promotionTag');
                markDirty();
              }}
              onValueChange={(next) => { setDiscountValue(next); clearError('discount'); clearError('promotionTag'); markDirty(); }}
            />
          )}

          {/* Imagem */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Imagem</label>
            <button
              type="button"
              onClick={handleSelectImage}
              className="mx-auto aspect-square w-40 border border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center gap-2 hover:bg-muted/30 transition-colors overflow-hidden"
            >
              {previewImage ? (
                <Image src={previewImage} alt="Preview" width={200} height={200} className="w-full h-full object-contain" />
              ) : (
                <>
                  <Camera className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Clique para adicionar</span>
                </>
              )}
            </button>
          </div>

          <hr className="border-gray-100" />

          {/* Frete Grátis */}
          <FreeDeliveryFields
            enabled={freeDeliveryEnabled}
            scope={freeDeliveryScope}
            maxDistanceKm={freeDeliveryMaxDistanceKm}
            neighborhoodIds={freeDeliveryNeighborhoodIds}
            error={errors.freeDelivery}
            onEnabledChange={(checked) => { setFreeDeliveryEnabled(checked); clearError('freeDelivery'); markDirty(); }}
            onScopeChange={(next) => { setFreeDeliveryScope(next); clearError('freeDelivery'); markDirty(); }}
            onMaxDistanceKmChange={(next) => { setFreeDeliveryMaxDistanceKm(next); clearError('freeDelivery'); markDirty(); }}
            onNeighborhoodIdsChange={(next) => { setFreeDeliveryNeighborhoodIds(next); clearError('freeDelivery'); markDirty(); }}
          />

          <hr className="border-gray-100" />

          {/* Tags Visuais */}
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tags Visuais</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
              <span className="text-sm font-medium">Novo!</span>
              <Switch checked={newTag} onCheckedChange={setNewTag} />
            </div>
            <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
              <span className="text-sm font-medium">Mais Vendido</span>
              <Switch checked={bestSellerTag} onCheckedChange={setBestSellerTag} />
            </div>
            <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
              <span className="text-sm font-medium">Destaque</span>
              <Switch checked={highlight} onCheckedChange={setHighlight} />
            </div>
            <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
              <span className="text-sm font-medium">Promoção</span>
              <Switch checked={promotionTag} onCheckedChange={(checked) => { setPromotionTag(checked); clearError('promotionTag'); markDirty(); }} />
            </div>
          </div>
          {errors.promotionTag && <p className="text-xs text-destructive">{errors.promotionTag}</p>}

          <hr className="border-gray-100" />

          {/* Disponibilidade Semanal */}
          <ItemWeekdays value={activeDays as WeekdayState} onChange={(next) => setActiveDays(next as Record<DayKey, boolean>)} barcode={barcode} scaleCode={scaleCode} sharedCode={sharedCode} />

          <hr className="border-gray-100" />
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-primary" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Adicionais Compartilhados</p>
            </div>
            {complementGroups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma lista de adicionais cadastrada.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {complementGroups.map((group: any) => {
                  const isSelected = selectedComplements.includes(group.id);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setSelectedComplements(selectedComplements.filter(id => id !== group.id));
                        } else {
                          setSelectedComplements([...selectedComplements, group.id]);
                        }
                      }}
                      className={`flex items-center justify-between w-full p-3 rounded-lg border-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-primary shadow-sm'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <span className={`text-sm font-medium ${isSelected ? 'text-primary' : 'text-foreground'}`}>
                        {group.attributes.name}
                      </span>
                      <Checkbox
                        id={`comp-${group.id}`}
                        checked={isSelected}
                        className="pointer-events-none"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <hr className="border-gray-100" />
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Egg className="h-4 w-4 text-primary" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ingredientes</p>
            </div>
            {ingredients.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum ingrediente cadastrado. Cadastre na aba Ingredientes.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ingredients.map((ingredient: any) => {
                  const isSelected = selectedIngredients.includes(ingredient.id);
                  const isOutOfStock = !ingredient.attributes.in_stock;
                  return (
                    <button
                      key={ingredient.id}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setSelectedIngredients(selectedIngredients.filter((id: string) => id !== ingredient.id));
                        } else {
                          setSelectedIngredients([...selectedIngredients, ingredient.id]);
                        }
                      }}
                      className={`flex items-center justify-between w-full p-3 rounded-lg border-2 transition-all cursor-pointer ${
                        isSelected
                          ? isOutOfStock ? 'border-destructive shadow-sm' : 'border-primary shadow-sm'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-medium ${isSelected ? (isOutOfStock ? 'text-destructive' : 'text-primary') : 'text-foreground'}`}>
                          {ingredient.attributes.name}
                        </span>
                        {isOutOfStock && (
                          <span className="bg-destructive/10 text-destructive text-[10px] font-bold px-1.5 py-0.5 rounded">
                            SEM ESTOQUE
                          </span>
                        )}
                      </div>
                      <Checkbox
                        id={`ing-${ingredient.id}`}
                        checked={isSelected}
                        className="pointer-events-none"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <hr className="border-gray-100" />

          {/* SEÇÃO: ETAPAS */}
          <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
            <span className="text-sm font-medium">Possui etapas de montagem?</span>
            <Switch checked={hasSteps} onCheckedChange={setHasSteps} aria-label="Possui etapas de montagem?" />
          </div>

          {hasSteps && (
            <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
              <span className="text-sm font-medium">Possui imagens nas etapas?</span>
              <Switch checked={stepImages} onCheckedChange={(v) => { setStepImages(v); markDirty(); }} aria-label="Possui imagens nas etapas?" />
            </div>
          )}

          {hasSteps && (
            <StepsEditor withImages={stepImages} onPhotoBusy={(delta) => setPreparingPhotos((n) => n + delta)} steps={steps} onChange={(next) => { setSteps(next); markDirty(); }} mode={assemblyPricingMode} onModeChange={(m) => { setAssemblyPricingMode(m); markDirty(); }} assemblyLabel={assemblyPrintLabel} onAssemblyLabelChange={(v) => { setAssemblyPrintLabel(v); markDirty(); }} error={errors.steps} />
          )}

          <hr className="border-gray-100" />

          {/* SEÇÃO: MODOS DE PREPARO */}
          <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
            <span className="text-sm font-medium">Possui modos de preparo?</span>
            <Switch checked={hasPrepareMethods} onCheckedChange={setHasPrepareMethods} />
          </div>

          {hasPrepareMethods && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Campos vazios serão ignorados ao salvar</p>
              <Input type="number" min="1" value={prepareMethodsLimit} onChange={(e) => setPrepareMethodsLimit(e.target.value)} placeholder="Ilimitado (opcional)" aria-label="Limite de modos de preparo" />
              <p className="text-xs text-muted-foreground">Deixe vazio para permitir qualquer quantidade; informe um número para limitar as escolhas (ex: picanha com 1 modo de preparo entre peça inteira, bife, grelha/churrasco ou cubos).</p>
              <PrintLabelField value={preparePrintLabel} onChange={(v) => { setPreparePrintLabel(v); markDirty(); }} defaultLabel="Preparo" label="Título do preparo na comanda" />
              {prepareMethods.map((method, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={method.name}
                    onChange={(e) => handlePrepareMethodChange(index, e.target.value)}
                    placeholder="Ex: Corte padrão - Coxa cortada..."
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    onClick={() => handleRemovePrepareMethod(index)}
                    disabled={prepareMethods.length <= 1}
                  >
                    <Trash2 className={`h-4 w-4 ${prepareMethods.length <= 1 ? 'text-muted-foreground/30' : 'text-destructive'}`} />
                  </Button>
                </div>
              ))}
              <button type="button" onClick={handleAddPrepareMethod} className="w-full border border-dashed border-gray-300 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm text-primary hover:bg-muted/30 transition-colors">
                <Plus className="h-4 w-4" /> Adicionar
              </button>
              {errors.prepareMethods && <p className="text-xs text-destructive">{errors.prepareMethods}</p>}
            </div>
          )}

          <hr className="border-gray-100" />
          <div className="flex items-center justify-between rounded-lg p-3 bg-muted/40">
            <span className="text-sm font-medium">Possui adicionais?</span>
            <Switch checked={hasExtras} onCheckedChange={setHasExtras} />
          </div>


          {hasExtras && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Campos vazios serão ignorados ao salvar</p>
              <PrintLabelField value={extrasPrintLabel} onChange={(v) => { setExtrasPrintLabel(v); markDirty(); }} defaultLabel="Adicionais" label="Título dos adicionais na comanda" />
              {extras.map((extra, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={extra.name}
                    onChange={(e) => handleExtraChange(index, 'name', e.target.value)}
                    placeholder="Nome do adicional"
                    className="flex-[2]"
                  />
                  <div className="relative flex-1">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                    <Input
                      value={extra.price}
                      onChange={(e) => handleExtraChange(index, 'price', formatPrice(e.target.value))}
                      placeholder="0,00"
                      className="pl-8"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    onClick={() => handleRemoveExtra(index)}
                    disabled={extras.length <= 1}
                  >
                    <Trash2 className={`h-4 w-4 ${extras.length <= 1 ? 'text-muted-foreground/30' : 'text-destructive'}`} />
                  </Button>
                </div>
              ))}
              <button type="button" onClick={handleAddExtra} className="w-full border border-dashed border-gray-300 rounded-lg py-2 flex items-center justify-center gap-1.5 text-sm text-primary hover:bg-muted/30 transition-colors">
                <Plus className="h-4 w-4" /> Adicionar
              </button>
              {errors.extras && <p className="text-xs text-destructive">{errors.extras}</p>}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-gray-100">
          <Button type="button" variant="outline" className="flex-1" onClick={handleClose} disabled={isCreatingItem}>
            Cancelar
          </Button>
          <Button type="button" className="flex-1" onClick={handleSubmit} disabled={isCreatingItem || preparingPhotos > 0}>
            {isCreatingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : preparingPhotos > 0 ? 'Aguarde' : 'Criar Item'}
          </Button>
        </div>
      </DialogContent>

      <AlertDialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-tomato">Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja fechar? Os dados preenchidos serão perdidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmClose}>Descartar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
