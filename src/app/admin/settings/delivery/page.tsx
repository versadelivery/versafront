"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Edit,
  Trash2,
  Plus,
  CheckCircle2,
  Clock,
  Truck,
  DollarSign,
  Package,
  Gift,
  AlertCircle,
  MapPin,
  Building2,
  Info,
  Loader2,
  ShoppingCart,
  Route,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DeleteConfirmation } from "@/components/ui/delete-confirmation";
import { Switch } from "@/components/ui/switch";
import { OrderTypeToggles } from "@/components/admin/order-type-toggles";
import { useDelivery } from "@/hooks/use-delivery";
import { useShop } from "@/hooks/use-shop";
import { toast } from "sonner";
import { deliveryService, DeliveryFeeKind } from "@/services/delivery-service";
import { SaveActions, useSaveBar } from "@/components/admin/save-bar";
import { useQueryClient } from "@tanstack/react-query";
import { formatCurrencyInput, formatCurrencyValue as formatApiValue, parseCurrencyInput, parseOptionalCurrencyInput } from "@/utils/format-price";
import { StoreLocation, StoreLocationPicker } from "./components/store-location-picker";
import { DistanceTiersEditor } from "./components/distance-tiers-editor";
import { TierDraft, draftsToTiers, tiersToDrafts, validateDrafts } from "@/lib/delivery-distance-tiers";

type Neighborhood = {
  id: string;
  name: string;
  value: number | null;
  hasFreeDelivery: boolean;
  freeDeliveryThreshold: number;
};

// Distância com vírgula, como se escreve aqui; ao salvar, vírgula e ponto valem o mesmo
const formatDistance = (km: number | null) => (km !== null ? String(km).replace(".", ",") : "");

export default function DeliverySettingsPage() {
  const {
    deliveryConfig,
    neighborhoods,
    isLoading,
    updateDeliveryConfig,
    createNeighborhood,
    updateNeighborhood,
    deleteNeighborhood,
    isUpdating
  } = useDelivery();
  const queryClient = useQueryClient();
  const { shop } = useShop();

  const [deliveryType, setDeliveryType] = useState<string>("to_be_agreed");
  const [fixedFee, setFixedFee] = useState<string>("");
  const [hasFreeDelivery, setHasFreeDelivery] = useState<boolean>(false);
  const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState<string>("");
  const [bulkAdjustValue, setBulkAdjustValue] = useState<string>("");
  const [minOrderValue, setMinOrderValue] = useState<string>("");
  const [deliveryTimeMin, setDeliveryTimeMin] = useState<string>("");
  const [deliveryTimeMax, setDeliveryTimeMax] = useState<string>("");
  const [pickupAdjustmentType, setPickupAdjustmentType] = useState<"none" | "discount" | "surcharge">("none");
  const [pickupAdjustmentValue, setPickupAdjustmentValue] = useState<string>("");
  const [pickupValueType, setPickupValueType] = useState<"fixed" | "percentage">("fixed");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [currentNeighborhood, setCurrentNeighborhood] = useState<Neighborhood | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [errors, setErrors] = useState<{
    fixedFee?: string;
    freeDeliveryThreshold?: string;
    minOrderValue?: string;
    deliveryTime?: string;
    neighborhoodName?: string;
    neighborhoodValue?: string;
    neighborhoodFreeDeliveryThreshold?: string;
    storeLocation?: string;
    distanceTiers?: string;
    maxDeliveryDistance?: string;
  }>({});
  const [savedDeliveryType, setSavedDeliveryType] = useState<string>("to_be_agreed");
  const [storeLocation, setStoreLocation] = useState<StoreLocation>({ latitude: null, longitude: null, address: "" });
  const [isResolvingStoreAddress, setIsResolvingStoreAddress] = useState(false);
  const [tierDrafts, setTierDrafts] = useState<TierDraft[]>([]);
  const [maxDeliveryDistance, setMaxDeliveryDistance] = useState<string>("");
  // Foto do formulário logo após carregar/salvar: serve para saber se há alterações pendentes
  const [loadTick, setLoadTick] = useState(0);
  const [baseline, setBaseline] = useState<string | null>(null);
  const signature = JSON.stringify([
    deliveryType, fixedFee, hasFreeDelivery, freeDeliveryThreshold, minOrderValue, deliveryTimeMin, deliveryTimeMax,
    pickupAdjustmentType, pickupAdjustmentValue, pickupValueType, storeLocation,
    tierDrafts.map(({ upToKm, amount, hasFreeDelivery, freeDeliveryThreshold }) => [upToKm, amount, hasFreeDelivery, freeDeliveryThreshold]),
    maxDeliveryDistance,
  ]);
  useEffect(() => {
    if (loadTick > 0) setBaseline(signature);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadTick]);
  const hasChanges = baseline !== null && signature !== baseline;

  useEffect(() => {
    if (deliveryConfig) {
      const kind = deliveryConfig.delivery_fee_kind;
      setDeliveryType(kind);
      setSavedDeliveryType(kind);
      setFixedFee(deliveryConfig.amount ? formatApiValue(deliveryConfig.amount) : "");
      setHasFreeDelivery(deliveryConfig.min_value_free_delivery !== null);
      setFreeDeliveryThreshold(deliveryConfig.min_value_free_delivery ? formatApiValue(deliveryConfig.min_value_free_delivery) : "");
      setMinOrderValue(deliveryConfig.minimum_order_value ? formatApiValue(deliveryConfig.minimum_order_value) : "");
      setDeliveryTimeMin(deliveryConfig.delivery_time_min ? String(deliveryConfig.delivery_time_min) : "");
      setDeliveryTimeMax(deliveryConfig.delivery_time_max ? String(deliveryConfig.delivery_time_max) : "");
      setPickupAdjustmentType(deliveryConfig.pickup_adjustment_type || "none");
      setPickupAdjustmentValue(deliveryConfig.pickup_adjustment_value ? formatApiValue(deliveryConfig.pickup_adjustment_value) : "");
      setPickupValueType(deliveryConfig.pickup_value_type || "fixed");
      setStoreLocation({
        latitude: deliveryConfig.latitude,
        longitude: deliveryConfig.longitude,
        address: deliveryConfig.location_address || "",
      });
      setTierDrafts(tiersToDrafts(deliveryConfig.distanceTiers));
      setMaxDeliveryDistance(formatDistance(deliveryConfig.max_delivery_distance_km));
      setLoadTick((t) => t + 1);
    }
  }, [deliveryConfig]);

  const handleBulkAdjust = async (type: "increase" | "decrease") => {
    const adjustValue = parseCurrencyInput(bulkAdjustValue);
    if (adjustValue <= 0 || !neighborhoods?.length) return;

    setIsBulkUpdating(true);
    try {
      const updates = neighborhoods.map((n) => ({
        id: n.id,
        amount: Math.max(0, type === "increase" ? n.amount + adjustValue : n.amount - adjustValue),
      }));

      await Promise.all(
        updates.map(u => deliveryService.updateNeighborhood(u.id, { amount: u.amount }))
      );
      queryClient.invalidateQueries({ queryKey: ["delivery-config"] });
      toast.success(`Valores ${type === "increase" ? "aumentados" : "diminuidos"} com sucesso!`);
    } catch {
      toast.error("Erro ao atualizar valores dos bairros");
    } finally {
      setIsBulkUpdating(false);
      setBulkAdjustValue("");
    }
  };

  const handleAddNeighborhood = () => {
    if (!currentNeighborhood) return;

    const newErrors: typeof errors = {};

    if (!currentNeighborhood.name.trim()) {
      newErrors.neighborhoodName = "Nome do bairro é obrigatório";
    }

    // R$ 0,00 é válido (entrega gratuita); só o campo vazio é erro
    const missingValueMessage = "Informe o valor da entrega (use 0,00 para entrega gratuita)";

    if (currentNeighborhood.hasFreeDelivery) {
      if (!currentNeighborhood.freeDeliveryThreshold || currentNeighborhood.freeDeliveryThreshold <= 0) {
        newErrors.neighborhoodFreeDeliveryThreshold = "Valor mínimo para taxa gratuita é obrigatório";
      } else if (currentNeighborhood.value === null) {
        newErrors.neighborhoodValue = missingValueMessage;
      } else if (currentNeighborhood.freeDeliveryThreshold <= currentNeighborhood.value) {
        newErrors.neighborhoodFreeDeliveryThreshold = "O valor mínimo para frete grátis deve ser maior que o valor da taxa";
      }
    } else if (currentNeighborhood.value === null) {
      newErrors.neighborhoodValue = missingValueMessage;
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const onSuccess = () => {
      resetForm();
    };

    const onError = (error: any) => {
      const msg = error?.message || '';
      if (msg.toLowerCase().includes('name') || msg.toLowerCase().includes('nome') || msg.toLowerCase().includes('already') || msg.toLowerCase().includes('já')) {
        setErrors({ neighborhoodName: "Já existe um bairro com este nome" });
      } else {
        toast.error(isEditing ? "Erro ao atualizar bairro" : "Erro ao criar bairro");
      }
    };

    // A taxa continua sendo cobrada abaixo do limite; ela só zera quando o
    // total do pedido atingir freeDeliveryThreshold.
    const amount = currentNeighborhood.value ?? 0;

    if (isEditing && currentNeighborhood.id) {
      updateNeighborhood({
        id: currentNeighborhood.id,
        data: {
          name: currentNeighborhood.name,
          amount,
          min_value_free_delivery: currentNeighborhood.hasFreeDelivery ? currentNeighborhood.freeDeliveryThreshold : null
        }
      }, { onSuccess, onError });
    } else {
      createNeighborhood({
        name: currentNeighborhood.name,
        amount,
        min_value_free_delivery: currentNeighborhood.hasFreeDelivery ? currentNeighborhood.freeDeliveryThreshold : null
      }, { onSuccess, onError });
    }
  };

  const handleEditNeighborhood = (neighborhood: Neighborhood) => {
    setCurrentNeighborhood({ ...neighborhood });
    setIsEditing(true);
    setErrors({});
    setIsDialogOpen(true);
  };

  const handleDeleteNeighborhood = async () => {
    if (!currentNeighborhood?.id) return;
    deleteNeighborhood(currentNeighborhood.id);
    setIsDeleteDialogOpen(false);
  };

  const resetForm = () => {
    setCurrentNeighborhood(null);
    setIsEditing(false);
    setIsDialogOpen(false);
    setErrors({});
  };

  const handleOpenNewNeighborhood = () => {
    setCurrentNeighborhood({
      id: "",
      name: "",
      value: null,
      hasFreeDelivery: false,
      freeDeliveryThreshold: 0
    });
    setErrors({});
    setIsEditing(false);
    setIsDialogOpen(true);
  };

  const handleSaveDeliveryConfig = () => {
    if (deliveryType === "per_km" && isResolvingStoreAddress) {
      toast.info("Buscando o endereço do novo ponto da loja. Tente salvar de novo em instantes.");
      return;
    }

    const newErrors: typeof errors = {};

    const minVal = parseCurrencyInput(minOrderValue);
    if (minOrderValue && minVal < 0) {
      newErrors.minOrderValue = "Valor mínimo não pode ser negativo";
    }

    const timeMin = deliveryTimeMin ? parseInt(deliveryTimeMin, 10) : null;
    const timeMax = deliveryTimeMax ? parseInt(deliveryTimeMax, 10) : null;
    if ((timeMin !== null && timeMin <= 0) || (timeMax !== null && timeMax <= 0)) {
      newErrors.deliveryTime = "O tempo deve ser maior que zero";
    } else if (timeMin !== null && timeMax !== null && timeMin > timeMax) {
      newErrors.deliveryTime = "O tempo máximo deve ser maior ou igual ao mínimo";
    }

    if (deliveryType === "fixed" && hasFreeDelivery && parseCurrencyInput(freeDeliveryThreshold) <= parseCurrencyInput(fixedFee)) {
      newErrors.freeDeliveryThreshold = "O valor mínimo para frete grátis deve ser maior que o valor da taxa";
    }

    if (deliveryType === "per_km" && hasFreeDelivery && parseCurrencyInput(freeDeliveryThreshold) <= 0) {
      newErrors.freeDeliveryThreshold = "Informe o valor mínimo para a taxa gratuita";
    }

    const parsedMaxDistance = maxDeliveryDistance ? parseFloat(maxDeliveryDistance.replace(",", ".")) : null;

    if (deliveryType === "per_km") {
      if (storeLocation.latitude === null || storeLocation.longitude === null) {
        newErrors.storeLocation = "Defina a localização da loja no mapa antes de salvar";
      }

      const tiersError = validateDrafts(tierDrafts);
      if (tiersError) newErrors.distanceTiers = tiersError;

      if (parsedMaxDistance !== null && (!Number.isFinite(parsedMaxDistance) || parsedMaxDistance <= 0)) {
        newErrors.maxDeliveryDistance = "A distância máxima deve ser maior que zero";
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstError = Object.values(newErrors)[0];
      if (firstError) toast.error(firstError);
      return;
    }

    setErrors({});

    updateDeliveryConfig({
      delivery_fee_kind: deliveryType as DeliveryFeeKind,
      amount: parseCurrencyInput(fixedFee),
      min_value_free_delivery: hasFreeDelivery ? parseCurrencyInput(freeDeliveryThreshold) : null,
      minimum_order_value: parseCurrencyInput(minOrderValue),
      delivery_time_min: timeMin,
      delivery_time_max: timeMax,
      pickup_adjustment_type: pickupAdjustmentType,
      pickup_adjustment_value: pickupAdjustmentType === "none" ? 0 : parseCurrencyInput(pickupAdjustmentValue),
      pickup_value_type: pickupValueType,
      latitude: storeLocation.latitude,
      longitude: storeLocation.longitude,
      location_address: storeLocation.address || null,
      max_delivery_distance_km: deliveryType === "per_km" ? parsedMaxDistance : null,
      ...(deliveryType === "per_km" && { distance_tiers: draftsToTiers(tierDrafts) })
    });
  };

  const handleCancelConfig = () => {
    if (deliveryConfig) {
      setDeliveryType(savedDeliveryType);
      setFixedFee(deliveryConfig.amount ? formatApiValue(deliveryConfig.amount) : "");
      setHasFreeDelivery(deliveryConfig.min_value_free_delivery !== null);
      setFreeDeliveryThreshold(deliveryConfig.min_value_free_delivery ? formatApiValue(deliveryConfig.min_value_free_delivery) : "");
      setMinOrderValue(deliveryConfig.minimum_order_value ? formatApiValue(deliveryConfig.minimum_order_value) : "");
      setDeliveryTimeMin(deliveryConfig.delivery_time_min ? String(deliveryConfig.delivery_time_min) : "");
      setDeliveryTimeMax(deliveryConfig.delivery_time_max ? String(deliveryConfig.delivery_time_max) : "");
      setPickupAdjustmentType(deliveryConfig.pickup_adjustment_type || "none");
      setPickupAdjustmentValue(deliveryConfig.pickup_adjustment_value ? formatApiValue(deliveryConfig.pickup_adjustment_value) : "");
      setPickupValueType(deliveryConfig.pickup_value_type || "fixed");
      setStoreLocation({
        latitude: deliveryConfig.latitude,
        longitude: deliveryConfig.longitude,
        address: deliveryConfig.location_address || "",
      });
      setTierDrafts(tiersToDrafts(deliveryConfig.distanceTiers));
      setMaxDeliveryDistance(formatDistance(deliveryConfig.max_delivery_distance_km));
    }
    setErrors({});
  };

  useSaveBar({ dirty: hasChanges, saving: isUpdating, onSave: handleSaveDeliveryConfig, onCancel: handleCancelConfig });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header admin padrao */}
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <a
                href="/admin/settings"
                className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </a>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">
                Configurações de Entrega
              </h1>
            </div>
            <SaveActions />
          </div>
        </div>
      </div>

      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Entrega e retirada: liga/desliga com salvamento imediato (independe do botão Salvar) */}
        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" />
            <h2 className="font-tomato text-base font-semibold text-gray-900">Modalidades de atendimento</h2>
          </div>
          <div className="px-5 py-5 space-y-3">
            <p className="text-sm text-muted-foreground">
              Escolha o que os clientes podem pedir. Ao desligar, a opção some para novos pedidos na hora. Você também
              encontra estes botões no painel de Pedidos.
            </p>
            <OrderTypeToggles className="sm:max-w-md" />
          </div>
        </div>

        {/* Valor Minimo do Pedido */}
        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-primary" />
            <h2 className="font-tomato text-base font-semibold text-gray-900">Valor mínimo do Pedido</h2>
          </div>
          <div className="px-5 py-5">
            <p className="text-sm text-muted-foreground mb-4">
              Define o valor total mínimo para que o cliente consiga finalizar um pedido
            </p>
            <div className="max-w-xs">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">
                  R$
                </span>
                <Input
                  id="minOrderValue"
                  type="text"
                  inputMode="decimal"
                  value={minOrderValue}
                  onChange={(e) => {
                    setMinOrderValue(formatCurrencyInput(e.target.value));
                    if (errors.minOrderValue) setErrors(prev => ({ ...prev, minOrderValue: "" }));
                  }}
                  placeholder="0,00"
                  className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white pl-10 font-semibold ${errors.minOrderValue ? "border-red-400" : ""}`}
                />
              </div>
              {errors.minOrderValue && (
                <p className="text-sm text-red-600 mt-1.5 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.minOrderValue}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Tempo de entrega exibido na loja */}
        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            <h2 className="font-tomato text-base font-semibold text-gray-900">Tempo de entrega</h2>
          </div>
          <div className="px-5 py-5">
            <p className="text-sm text-muted-foreground mb-4">
              Estimativa mostrada aos clientes no topo da loja. Deixe vazio para exibir &quot;A combinar&quot;
            </p>
            <div className="flex items-center gap-3 max-w-xs">
              <Input
                id="deliveryTimeMin"
                type="number"
                min={1}
                inputMode="numeric"
                value={deliveryTimeMin}
                onChange={(e) => {
                  setDeliveryTimeMin(e.target.value);
                  if (errors.deliveryTime) setErrors(prev => ({ ...prev, deliveryTime: "" }));
                }}
                placeholder="30"
                className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white font-semibold ${errors.deliveryTime ? "border-red-400" : ""}`}
              />
              <span className="text-sm text-muted-foreground">a</span>
              <Input
                id="deliveryTimeMax"
                type="number"
                min={1}
                inputMode="numeric"
                value={deliveryTimeMax}
                onChange={(e) => {
                  setDeliveryTimeMax(e.target.value);
                  if (errors.deliveryTime) setErrors(prev => ({ ...prev, deliveryTime: "" }));
                }}
                placeholder="45"
                className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white font-semibold ${errors.deliveryTime ? "border-red-400" : ""}`}
              />
              <span className="text-sm text-muted-foreground">min</span>
            </div>
            {errors.deliveryTime && (
              <p className="text-sm text-red-600 mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {errors.deliveryTime}
              </p>
            )}
          </div>
        </div>

        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-primary" />
            <h2 className="font-tomato text-base font-semibold text-gray-900">Ajuste para retirada</h2>
          </div>
          <div className="px-5 py-5 grid gap-4 sm:grid-cols-3">
            <div><Label className="text-sm mb-1.5 block">Tipo</Label><Select value={pickupAdjustmentType} onValueChange={(v: any) => setPickupAdjustmentType(v)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Nenhum</SelectItem><SelectItem value="discount">Desconto</SelectItem><SelectItem value="surcharge">Acréscimo</SelectItem></SelectContent></Select></div>
            {pickupAdjustmentType !== "none" && <><div><Label className="text-sm mb-1.5 block">Formato</Label><Select value={pickupValueType} onValueChange={(v: any) => setPickupValueType(v)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="fixed">R$ (fixo)</SelectItem><SelectItem value="percentage">% (percentual)</SelectItem></SelectContent></Select></div><div><Label className="text-sm mb-1.5 block">Valor</Label><Input value={pickupAdjustmentValue} onChange={e => setPickupAdjustmentValue(formatCurrencyInput(e.target.value))} inputMode="decimal" placeholder="0,00" /></div></>}
          </div>
        </div>

        {/* Tipo de Taxa de Entrega */}
        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Taxa de Entrega</h2>
            </div>
            {deliveryType === "per_neighborhood" && (
              <Button
                onClick={handleOpenNewNeighborhood}
                className="flex items-center gap-2 bg-primary hover:bg-primary/90 rounded-md h-9 text-sm border border-gray-300 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Bairro
              </Button>
            )}
          </div>
          <div className="px-5 py-5 space-y-6">
            <div className="max-w-md">
              <Label className="text-sm font-medium mb-1.5 block">Tipo de Taxa</Label>
              <Select value={deliveryType} onValueChange={setDeliveryType}>
                <SelectTrigger className="w-full h-10 text-sm border-input rounded-md bg-secondary cursor-pointer">
                  <SelectValue placeholder="Selecione o tipo de taxa" />
                </SelectTrigger>
                <SelectContent className="rounded-md border-[#E5E2DD]">
                  <SelectItem value="fixed">Taxa de Entrega Fixa</SelectItem>
                  <SelectItem value="per_neighborhood">Taxa por Bairro</SelectItem>
                  <SelectItem value="per_km">Taxa por Quilometragem</SelectItem>
                  <SelectItem value="to_be_agreed">Taxa a combinar</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {deliveryType === "fixed" ? (
              <div className="space-y-5">
                <div className="flex items-center gap-3 p-4 bg-[#FAF9F7] rounded-md border border-[#E5E2DD]">
                  <Truck className="w-4 h-4 text-primary flex-shrink-0" />
                  <p className="text-sm text-muted-foreground">
                    Configure o valor fixo cobrado para todas as entregas
                  </p>
                </div>

                <div className="space-y-1.5 max-w-md">
                  <Label htmlFor="fixedFee" className="text-sm font-medium flex items-center gap-2">
                    <DollarSign className="w-3.5 h-3.5" />
                    Valor da Taxa Fixa
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                      R$
                    </span>
                    <Input
                      id="fixedFee"
                      type="text"
                      inputMode="decimal"
                      value={fixedFee}
                      onChange={(e) => {
                        setFixedFee(formatCurrencyInput(e.target.value));
                        if (errors.fixedFee) setErrors(prev => ({ ...prev, fixedFee: "" }));
                      }}
                      placeholder="0,00"
                      className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white pl-10 ${errors.fixedFee ? "border-red-400" : ""}`}
                    />
                  </div>
                  {errors.fixedFee && (
                    <p className="text-sm text-red-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.fixedFee}
                    </p>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-[#FAF9F7] rounded-md border border-[#E5E2DD]">
                    <div className="flex items-center gap-3">
                      <Gift className="w-4 h-4 text-primary flex-shrink-0" />
                      <div className="space-y-0.5">
                        <Label htmlFor="freeDelivery" className="text-sm font-medium">Taxa Gratuita</Label>
                        <p className="text-sm text-muted-foreground">
                          Ative para oferecer taxa gratuita a partir de um valor mínimo
                        </p>
                      </div>
                    </div>
                    <Switch
                      id="freeDelivery"
                      checked={hasFreeDelivery}
                      onCheckedChange={setHasFreeDelivery}
                    />
                  </div>

                  {hasFreeDelivery && (
                    <div className="space-y-1.5 pl-1">
                      <Label htmlFor="freeDeliveryThreshold" className="text-sm font-medium flex items-center gap-2">
                        <Package className="w-3.5 h-3.5" />
                        Valor Mínimo para Taxa Gratuita
                      </Label>
                      <div className="space-y-1.5 max-w-md">
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                            R$
                          </span>
                          <Input
                            id="freeDeliveryThreshold"
                            type="text"
                            inputMode="decimal"
                            value={freeDeliveryThreshold}
                            onChange={(e) => {
                              setFreeDeliveryThreshold(formatCurrencyInput(e.target.value));
                              if (errors.freeDeliveryThreshold) setErrors(prev => ({ ...prev, freeDeliveryThreshold: "" }));
                            }}
                            placeholder="Ex: 50,00"
                            className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white pl-10 ${errors.freeDeliveryThreshold ? "border-red-400" : ""}`}
                          />
                        </div>
                        {errors.freeDeliveryThreshold && (
                          <p className="text-sm text-red-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {errors.freeDeliveryThreshold}
                          </p>
                        )}
                        <p className="text-sm text-muted-foreground flex items-center gap-1">
                          <Info className="w-3.5 h-3.5 flex-shrink-0" />
                          A taxa de entrega será gratuita quando o valor do pedido for igual ou maior que este valor
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : deliveryType === "to_be_agreed" ? (
              <div className="p-4 bg-[#FAF9F7] rounded-md border border-[#E5E2DD]">
                <p className="text-sm text-muted-foreground">
                  O valor da entrega será combinado diretamente com o cliente.
                </p>
              </div>
            ) : deliveryType === "per_km" ? (
              <div className="space-y-8">
                <div className="space-y-4">
                  <h3 className="font-tomato text-sm font-semibold text-gray-900 flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                    Localização da loja
                  </h3>
                  {shop?.id ? (
                    <StoreLocationPicker
                      shopId={shop.id}
                      value={storeLocation}
                      onChange={(location) => {
                        setStoreLocation(location);
                        if (errors.storeLocation) setErrors(prev => ({ ...prev, storeLocation: "" }));
                      }}
                      onResolvingChange={setIsResolvingStoreAddress}
                      error={errors.storeLocation}
                    />
                  ) : (
                    <div className="flex h-[320px] items-center justify-center rounded-md border border-[#E5E2DD] bg-[#FAF9F7]">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <h3 className="font-tomato text-sm font-semibold text-gray-900 flex items-center gap-2">
                    <Route className="w-3.5 h-3.5 text-primary" />
                    Faixas de quilometragem
                  </h3>
                  <DistanceTiersEditor
                    drafts={tierDrafts}
                    onChange={(drafts) => {
                      setTierDrafts(drafts);
                      if (errors.distanceTiers) setErrors(prev => ({ ...prev, distanceTiers: "" }));
                    }}
                    error={errors.distanceTiers}
                  />
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <Label htmlFor="maxDeliveryDistance" className="text-sm font-medium flex items-center gap-2">
                    <Truck className="w-3.5 h-3.5" />
                    Distância máxima de atendimento
                  </Label>
                  <div className="relative">
                    <Input
                      id="maxDeliveryDistance"
                      type="text"
                      inputMode="decimal"
                      value={maxDeliveryDistance}
                      onChange={(e) => {
                        setMaxDeliveryDistance(e.target.value.replace(/[^\d.,]/g, ""));
                        if (errors.maxDeliveryDistance) setErrors(prev => ({ ...prev, maxDeliveryDistance: "" }));
                      }}
                      placeholder="Sem limite"
                      className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white pr-10 ${errors.maxDeliveryDistance ? "border-red-400" : ""}`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">km</span>
                  </div>
                  {errors.maxDeliveryDistance && (
                    <p className="text-sm text-red-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.maxDeliveryDistance}
                    </p>
                  )}
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Info className="w-3.5 h-3.5 flex-shrink-0" />
                    Endereços além desta distância recebem um aviso de fora da área de entrega. Deixe em branco para não limitar.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-[#FAF9F7] rounded-md border border-[#E5E2DD]">
                    <div className="flex items-center gap-3">
                      <Gift className="w-4 h-4 text-primary flex-shrink-0" />
                      <div className="space-y-0.5">
                        <Label htmlFor="freeDeliveryKm" className="text-sm font-medium">Taxa Gratuita</Label>
                        <p className="text-sm text-muted-foreground">
                          Ative para zerar a taxa a partir de um valor mínimo. Vale para as faixas que não têm taxa gratuita própria
                        </p>
                      </div>
                    </div>
                    <Switch
                      id="freeDeliveryKm"
                      checked={hasFreeDelivery}
                      onCheckedChange={setHasFreeDelivery}
                    />
                  </div>

                  {hasFreeDelivery && (
                    <div className="space-y-1.5 max-w-md pl-1">
                      <Label htmlFor="freeDeliveryThresholdKm" className="text-sm font-medium flex items-center gap-2">
                        <Package className="w-3.5 h-3.5" />
                        Valor Mínimo para Taxa Gratuita
                      </Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">R$</span>
                        <Input
                          id="freeDeliveryThresholdKm"
                          type="text"
                          inputMode="decimal"
                          value={freeDeliveryThreshold}
                          onChange={(e) => {
                            setFreeDeliveryThreshold(formatCurrencyInput(e.target.value));
                            if (errors.freeDeliveryThreshold) setErrors(prev => ({ ...prev, freeDeliveryThreshold: "" }));
                          }}
                          placeholder="Ex: 50,00"
                          className={`h-10 text-sm border-[#E5E2DD] rounded-md bg-white pl-10 ${errors.freeDeliveryThreshold ? "border-red-400" : ""}`}
                        />
                      </div>
                      {errors.freeDeliveryThreshold && (
                        <p className="text-sm text-red-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {errors.freeDeliveryThreshold}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center gap-3 p-4 bg-[#FAF9F7] rounded-md border border-[#E5E2DD]">
                  <MapPin className="w-4 h-4 text-primary flex-shrink-0" />
                  <p className="text-sm text-muted-foreground">
                    Configure valores diferentes de taxa de entrega para cada bairro
                  </p>
                </div>

                {/* Ajuste em massa */}
                <div className="flex flex-col md:flex-row md:items-end gap-3">
                  <div className="flex-1 max-w-md">
                    <Label className="text-sm font-medium flex items-center gap-2 mb-1.5">
                      <ArrowUp className="w-3.5 h-3.5" />
                      Aumentar/Diminuir todos os bairros em R$
                    </Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={bulkAdjustValue}
                      onChange={(e) => setBulkAdjustValue(formatCurrencyInput(e.target.value))}
                      placeholder="0,00"
                      className="h-10 text-sm border-[#E5E2DD] rounded-md bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      onClick={() => handleBulkAdjust("increase")}
                      disabled={isBulkUpdating}
                      className="h-10 gap-2 rounded-md border border-gray-300 cursor-pointer hover:bg-[#FAF9F7]"
                    >
                      {isBulkUpdating ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
                      Aumentar
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleBulkAdjust("decrease")}
                      disabled={isBulkUpdating}
                      className="h-10 gap-2 rounded-md border border-gray-300 cursor-pointer hover:bg-[#FAF9F7]"
                    >
                      {isBulkUpdating ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDown className="w-4 h-4" />}
                      Diminuir
                    </Button>
                  </div>
                </div>

                {/* Tabela de bairros */}
                <div className="rounded-md border border-[#E5E2DD] overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#FAF9F7]">
                        <TableHead className="font-semibold text-foreground py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <Building2 className="w-3.5 h-3.5" />
                            Bairro
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-foreground py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <DollarSign className="w-3.5 h-3.5" />
                            Valor
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-foreground py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <Gift className="w-3.5 h-3.5" />
                            Taxa Gratuita
                          </div>
                        </TableHead>
                        <TableHead className="text-right font-semibold text-foreground py-3 text-sm">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {neighborhoods?.map((neighborhood) => (
                        <TableRow
                          key={neighborhood.id}
                          className="border-b border-[#E5E2DD] hover:bg-[#FAF9F7]"
                        >
                          <TableCell className="font-medium text-sm py-3">
                            <span className="block max-w-[200px] truncate">{neighborhood.name}</span>
                          </TableCell>
                          <TableCell className="font-medium text-sm py-3">
                            R$ {neighborhood.amount.toFixed(2).replace('.', ',')}
                          </TableCell>
                          <TableCell className="text-sm py-3">
                            {neighborhood.min_value_free_delivery !== null
                              ? <span className="inline-flex items-center gap-1.5 text-green-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  A partir de R$ {neighborhood.min_value_free_delivery.toFixed(2).replace('.', ',')}
                                </span>
                              : <span className="text-muted-foreground inline-flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5" />
                                  Não
                                </span>
                            }
                          </TableCell>
                          <TableCell className="text-right py-3">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="icon"
                                onClick={() => handleEditNeighborhood({
                                  id: neighborhood.id,
                                  name: neighborhood.name,
                                  value: neighborhood.amount,
                                  hasFreeDelivery: neighborhood.min_value_free_delivery !== null,
                                  freeDeliveryThreshold: neighborhood.min_value_free_delivery || 0
                                })}
                                className="h-8 w-8 rounded-md border border-gray-300 cursor-pointer hover:bg-[#FAF9F7]"
                              >
                                <Edit className="w-3.5 h-3.5 text-muted-foreground" />
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                onClick={() => {
                                  setCurrentNeighborhood({
                                    id: neighborhood.id,
                                    name: neighborhood.name,
                                    value: neighborhood.amount,
                                    hasFreeDelivery: neighborhood.min_value_free_delivery !== null,
                                    freeDeliveryThreshold: neighborhood.min_value_free_delivery || 0
                                  });
                                  setIsDeleteDialogOpen(true);
                                }}
                                className="h-8 w-8 rounded-md border border-gray-300 cursor-pointer hover:bg-red-600 hover:text-white"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dialog de bairro */}
      <Dialog open={isDialogOpen} onOpenChange={(open) => { if (!open) resetForm(); }}>
        <DialogContent className="sm:max-w-md p-0 rounded-md border-[#E5E2DD] gap-0">
          {/* Header */}
          <div className="px-6 py-4 border-b border-[#E5E2DD] flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#F0EFEB] flex items-center justify-center flex-shrink-0">
              <MapPin className="w-4 h-4 text-primary" />
            </div>
            <div>
              <DialogTitle className="font-tomato text-base font-semibold text-gray-900">
                {isEditing ? "Editar Bairro" : "Cadastrar Novo Bairro"}
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                {isEditing ? "Atualize as informações do bairro" : "Preencha os dados do bairro"}
              </DialogDescription>
            </div>
          </div>

          {/* Body */}
          <div className="px-6 py-5 bg-[#FAF9F7] space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="neighborhoodName" className="text-sm font-medium flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5" />
                Nome do Bairro
              </Label>
              <Input
                id="neighborhoodName"
                value={currentNeighborhood?.name || ""}
                onChange={(e) => {
                  setCurrentNeighborhood({
                    ...currentNeighborhood!,
                    name: e.target.value,
                  });
                  if (errors.neighborhoodName) setErrors(prev => ({ ...prev, neighborhoodName: "" }));
                }}
                placeholder="Ex: Centro"
                className={`h-10 text-sm rounded-md border-[#E5E2DD] bg-white ${errors.neighborhoodName ? "border-red-400" : ""}`}
              />
              {errors.neighborhoodName && (
                <p className="text-sm text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.neighborhoodName}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="neighborhoodValue" className="text-sm font-medium flex items-center gap-2">
                <DollarSign className="w-3.5 h-3.5" />
                Valor da Entrega
              </Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                  R$
                </span>
                <Input
                  id="neighborhoodValue"
                  type="text"
                  inputMode="decimal"
                  value={currentNeighborhood?.value == null ? "" : formatApiValue(currentNeighborhood.value)}
                  onChange={(e) => {
                    const previousDisplay = currentNeighborhood?.value == null ? "" : formatApiValue(currentNeighborhood.value);
                    setCurrentNeighborhood({
                      ...currentNeighborhood!,
                      value: parseOptionalCurrencyInput(e.target.value, previousDisplay, (e.nativeEvent as InputEvent).inputType),
                    });
                    if (errors.neighborhoodValue) setErrors(prev => ({ ...prev, neighborhoodValue: "" }));
                  }}
                  placeholder="Ex: 10,00"
                  className={`h-10 text-sm pl-10 rounded-md border-[#E5E2DD] bg-white ${errors.neighborhoodValue ? "border-red-400" : ""}`}
                />
              </div>
              {errors.neighborhoodValue && (
                <p className="text-sm text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.neighborhoodValue}
                </p>
              )}
            </div>

            <div className="space-y-4 pt-1">
              <div className="flex items-center justify-between p-4 bg-white rounded-md border border-[#E5E2DD]">
                <div className="flex items-center gap-3">
                  <Gift className="w-4 h-4 text-primary flex-shrink-0" />
                  <div className="space-y-0.5">
                    <Label htmlFor="freeDelivery" className="text-sm font-medium">Taxa Gratuita / valor mínimo</Label>
                    <p className="text-sm text-muted-foreground">
                      Ative para oferecer taxa gratuita a partir de um valor mínimo do pedido
                    </p>
                  </div>
                </div>
                <Switch
                  id="freeDelivery"
                  checked={currentNeighborhood?.hasFreeDelivery || false}
                  onCheckedChange={(checked) => {
                    // nada é preenchido sozinho: o valor mínimo só aparece e é digitado por quem ativou
                    setCurrentNeighborhood({
                      ...currentNeighborhood!,
                      hasFreeDelivery: checked,
                      freeDeliveryThreshold: checked ? (currentNeighborhood?.freeDeliveryThreshold ?? 0) : 0
                    });
                  }}
                />
              </div>

              {currentNeighborhood?.hasFreeDelivery && currentNeighborhood.value === 0 && (
                <p className="text-sm text-muted-foreground flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 flex-shrink-0" />
                  Com a taxa em R$ 0,00 a entrega já é sempre gratuita; o valor mínimo só tem efeito quando a taxa é maior que zero
                </p>
              )}

              {currentNeighborhood?.hasFreeDelivery && (
                <div className="space-y-1.5">
                  <Label htmlFor="freeDeliveryThreshold" className="text-sm font-medium flex items-center gap-2">
                    <Package className="w-3.5 h-3.5" />
                    Valor Mínimo para Taxa Gratuita
                  </Label>
                  <div className="space-y-1.5">
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                        R$
                      </span>
                      <Input
                        id="freeDeliveryThreshold"
                        type="text"
                        inputMode="decimal"
                        value={currentNeighborhood?.freeDeliveryThreshold ? formatApiValue(currentNeighborhood.freeDeliveryThreshold) : ""}
                        onChange={(e) => {
                          const formatted = formatCurrencyInput(e.target.value);
                          setCurrentNeighborhood({
                            ...currentNeighborhood!,
                            freeDeliveryThreshold: parseCurrencyInput(formatted),
                          });
                          if (errors.neighborhoodFreeDeliveryThreshold) setErrors(prev => ({ ...prev, neighborhoodFreeDeliveryThreshold: "" }));
                        }}
                        placeholder="Ex: 50,00"
                        className={`h-10 text-sm pl-10 rounded-md border-[#E5E2DD] bg-white ${errors.neighborhoodFreeDeliveryThreshold ? "border-red-400" : ""}`}
                      />
                    </div>
                    {errors.neighborhoodFreeDeliveryThreshold && (
                      <p className="text-sm text-red-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {errors.neighborhoodFreeDeliveryThreshold}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                      <Info className="w-3.5 h-3.5 flex-shrink-0" />
                      A taxa de entrega será gratuita quando o valor do pedido for igual ou maior que este valor
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex gap-3 px-6 py-4 border-t border-[#E5E2DD]">
            <Button
              variant="outline"
              onClick={resetForm}
              className="flex-1 h-10 rounded-md border border-gray-300 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleAddNeighborhood}
              disabled={isUpdating}
              className="flex-1 h-10 rounded-md bg-primary hover:bg-primary/90 text-white border border-gray-300 cursor-pointer text-base font-semibold"
            >
              {isUpdating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                isEditing ? "Salvar" : "Cadastrar"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <DeleteConfirmation
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onConfirm={handleDeleteNeighborhood}
        isLoading={isUpdating}
        type="bairro"
      />
    </div>
  );
}
