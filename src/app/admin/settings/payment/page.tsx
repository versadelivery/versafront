"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { sortByPaymentOrder } from "@/lib/payment-order";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Loader2, CreditCard, Wallet, QrCode, ArrowLeft, Percent, Zap, Eye, EyeOff, Info, KeyRound, Truck, ShoppingBag, Split, GripVertical } from "lucide-react";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { usePayment } from "./usePayment";
import { AdjustmentType, ValueType, ManualPixPaymentMoment, generatePixKeyOtp, updatePixKey } from "./payment-service";
import { useShop } from "@/hooks/use-shop";
import Link from "next/link";
import { SaveActions, useSaveBar } from "@/components/admin/save-bar";

interface PaymentMethod {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  enabled: boolean;
  adjustmentType: AdjustmentType;
  adjustmentValue: string;
  valueType: ValueType;
  supportsAdjustment?: boolean;
  /** aparece no PDV (o campo "enabled" é o do site) */
  pdv: boolean;
  /** texto de apoio para quem decide onde a forma aparece */
  hint?: string;
}

interface AsaasPixConfig {
  enabled: boolean;
  apiKey: string;
  webhookToken: string;
  document: string;
  adjustmentType: AdjustmentType;
  adjustmentValue: string;
  valueType: ValueType;
  expirationMinutes: string;
}

interface ManualPixConfig {
  paymentMoment: ManualPixPaymentMoment;
  pixKey: string;
}

const idToAttributeKey = {
  cash: 'cash',
  credit_card: 'credit',
  debit_card: 'debit',
  pix: 'manual_pix',
  food_voucher: 'food_voucher',
  store_credit: 'store_credit',
} as const;

// Card arrastável: entrega a alça para quem renderiza (mesmo padrão da lista de itens do catálogo)
function SortableCard({ id, children }: { id: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform ? { ...transform, x: 0, scaleX: 1, scaleY: 1 } : null),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      aria-label="Arrastar para reordenar"
      data-testid={`drag-${id}`}
      className="touch-none shrink-0 cursor-grab active:cursor-grabbing rounded-md p-1.5 text-muted-foreground/60 hover:text-foreground hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-primary"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="h-5 w-5" />
    </button>
  );
  return (
    <div ref={setNodeRef} style={style} className={`bg-white rounded-md border border-[#E5E2DD] overflow-hidden ${isDragging ? "shadow-lg ring-2 ring-primary/30" : ""}`}>
      {children(handle)}
    </div>
  );
}

// Sem ordem salva, as telas já usam esta ordem (crédito, débito, dinheiro, PIX...)
const DEFAULT_ORDER = ["credit", "debit", "cash", "manual_pix", "store_credit", "food_voucher"];

const adjustmentTypeLabels: Record<AdjustmentType, string> = {
  none: "Nenhum",
  discount: "Desconto",
  surcharge: "Acréscimo"
};

export default function PaymentSettingsPage() {
  const { paymentMethodsData, isLoading, updatePaymentMethodsMutation, isUpdating } = usePayment();
  const { shop } = useShop();
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const [serviceFee, setServiceFee] = useState({ enabled: false, percentage: "10" });
  const [allowSplit, setAllowSplit] = useState(false);
  const [asaasPix, setAsaasPix] = useState<AsaasPixConfig>({
    enabled: false,
    apiKey: '',
    webhookToken: '',
    document: '',
    adjustmentType: 'none',
    adjustmentValue: '0',
    valueType: 'fixed',
    expirationMinutes: '30',
  });
  const [manualPixConfig, setManualPixConfig] = useState<ManualPixConfig>({
    paymentMoment: 'on_delivery',
    pixKey: '',
  });
  const [showApiKey, setShowApiKey] = useState(false);
  const [showWebhookToken, setShowWebhookToken] = useState(false);

  // OTP modal state
  const [otpModal, setOtpModal] = useState<{ open: boolean; pendingPixKey: string }>({ open: false, pendingPixKey: '' });
  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

  useEffect(() => {
    if (paymentMethodsData) {
      const attrs = paymentMethodsData.data.attributes;
      setPaymentMethods(sortByPaymentOrder<PaymentMethod>([
        {
          id: "cash",
          name: "Dinheiro",
          description: "Pagamento em espécie no momento da entrega",
          icon: <Wallet className="w-5 h-5 text-primary" />,
          enabled: attrs.cash,
          pdv: attrs.cash_pdv ?? attrs.cash ?? true,
          adjustmentType: attrs.cash_adjustment_type || "none",
          adjustmentValue: attrs.cash_adjustment_value || "0",
          valueType: attrs.cash_value_type || "fixed"
        },
        {
          id: "credit_card",
          name: "Cartão de Crédito",
          description: "Pagamento com cartão de crédito na maquininha",
          icon: <CreditCard className="w-5 h-5 text-primary" />,
          enabled: attrs.credit,
          pdv: attrs.credit_pdv ?? attrs.credit ?? true,
          adjustmentType: attrs.credit_adjustment_type || "none",
          adjustmentValue: attrs.credit_adjustment_value || "0",
          valueType: attrs.credit_value_type || "fixed"
        },
        {
          id: "debit_card",
          name: "Cartão de Débito",
          description: "Pagamento com cartão de débito na maquininha",
          icon: <CreditCard className="w-5 h-5 text-primary" />,
          enabled: attrs.debit,
          pdv: attrs.debit_pdv ?? attrs.debit ?? true,
          adjustmentType: attrs.debit_adjustment_type || "none",
          adjustmentValue: attrs.debit_adjustment_value || "0",
          valueType: attrs.debit_value_type || "fixed"
        },
        {
          id: "food_voucher",
          name: "Vale alimentação / refeição",
          description: "Pagamento com cartão de vale alimentação ou refeição",
          icon: <Wallet className="w-5 h-5 text-primary" />,
          enabled: attrs.food_voucher,
          pdv: attrs.food_voucher_pdv ?? attrs.food_voucher ?? false,
          hint: "Vale só no PDV: deixe \"Site\" desligado para o cliente não ver.",
          adjustmentType: attrs.food_voucher_adjustment_type || "none",
          adjustmentValue: attrs.food_voucher_adjustment_value || "0",
          valueType: attrs.food_voucher_value_type || "fixed"
        },
        {
          id: "store_credit",
          name: "Fiado (a receber)",
          description: "Registra o valor para recebimento posterior",
          icon: <Wallet className="w-5 h-5 text-primary" />,
          enabled: attrs.store_credit,
          pdv: attrs.store_credit_pdv ?? attrs.store_credit ?? false,
          hint: "Normalmente só no PDV: o lojista lança o fiado e ele não aparece no site.",
          adjustmentType: attrs.store_credit_adjustment_type || "none",
          adjustmentValue: attrs.store_credit_adjustment_value || "0",
          valueType: attrs.store_credit_value_type || "fixed"
        },
        {
          id: "pix",
          name: "PIX Direto",
          description: "Cliente envia comprovante para o estabelecimento",
          icon: <QrCode className="w-5 h-5 text-primary" />,
          // if asaas_pix is active, manual_pix is forced off
          enabled: attrs.asaas_pix ? false : attrs.manual_pix,
          pdv: attrs.manual_pix_pdv ?? attrs.manual_pix ?? false,
          adjustmentType: attrs.manual_pix_adjustment_type || "none",
          adjustmentValue: attrs.manual_pix_adjustment_value || "0",
          valueType: attrs.manual_pix_value_type || "fixed"
        }
      ], attrs.payment_methods_order?.length ? attrs.payment_methods_order : DEFAULT_ORDER, (m) => m.id));
      setManualPixConfig({
        paymentMoment: attrs.manual_pix_payment_moment || 'on_delivery',
        pixKey: attrs.pix_key || '',
      });
      setAllowSplit(attrs.allow_split_payment ?? false);
      setServiceFee({
        enabled: attrs.service_fee_enabled ?? false,
        percentage: attrs.service_fee_percentage ?? "10",
      });
      setAsaasPix({
        enabled: attrs.asaas_pix ?? false,
        apiKey: attrs.asaas_api_key ?? '',
        webhookToken: attrs.asaas_webhook_token ?? '',
        document: attrs.asaas_document ?? '',
        adjustmentType: attrs.asaas_pix_adjustment_type ?? 'none',
        adjustmentValue: attrs.asaas_pix_adjustment_value ?? '0',
        valueType: attrs.asaas_pix_value_type ?? 'fixed',
        expirationMinutes: String(attrs.asaas_pix_expiration_minutes ?? 30),
      });
    }
  }, [paymentMethodsData]);

  const handleTogglePaymentMethod = (id: string) => {
    setPaymentMethods(prev =>
      prev.map(method =>
        method.id === id ? { ...method, enabled: !method.enabled } : method
      )
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setPaymentMethods(prev => {
      const from = prev.findIndex(m => m.id === active.id);
      const to = prev.findIndex(m => m.id === over.id);
      return from < 0 || to < 0 ? prev : arrayMove(prev, from, to);
    });
  };

  const handleTogglePdv = (id: string) => {
    setPaymentMethods(prev => prev.map(method => (method.id === id ? { ...method, pdv: !method.pdv } : method)));
  };

  const handleToggleAsaasPix = (enabled: boolean) => {
    setAsaasPix(prev => ({ ...prev, enabled }));
    // when enabling asaas_pix, disable manual_pix
    if (enabled) {
      setPaymentMethods(prev =>
        prev.map(m => m.id === 'pix' ? { ...m, enabled: false } : m)
      );
    }
  };

  const handleToggleManualPix = (id: string) => {
    if (id !== 'pix') {
      handleTogglePaymentMethod(id);
      return;
    }
    const current = paymentMethods.find(m => m.id === 'pix');
    const willEnable = !current?.enabled;
    if (willEnable && asaasPix.enabled) {
      // disable asaas_pix when enabling manual_pix
      setAsaasPix(prev => ({ ...prev, enabled: false }));
    }
    handleTogglePaymentMethod(id);
  };

  const handleAdjustmentTypeChange = (id: string, value: AdjustmentType) => {
    setPaymentMethods(prev =>
      prev.map(method =>
        method.id === id
          ? { ...method, adjustmentType: value, adjustmentValue: value === "none" ? "0" : method.adjustmentValue }
          : method
      )
    );
  };

  const handleAdjustmentValueChange = (id: string, value: string) => {
    setPaymentMethods(prev =>
      prev.map(method =>
        method.id === id ? { ...method, adjustmentValue: value } : method
      )
    );
  };

  const handleValueTypeChange = (id: string, value: ValueType) => {
    setPaymentMethods(prev =>
      prev.map(method =>
        method.id === id ? { ...method, valueType: value } : method
      )
    );
  };

  const handleOpenPixKeyOtp = async (pixKey: string) => {
    setOtpLoading(true);
    try {
      await generatePixKeyOtp();
      setOtpModal({ open: true, pendingPixKey: pixKey });
      setOtpCode('');
      setOtpSent(true);
      toast.success('Código OTP enviado para o e-mail do dono da loja.');
    } catch {
      toast.error('Erro ao enviar código OTP. Tente novamente.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleConfirmPixKeyOtp = async () => {
    if (otpCode.trim().length !== 6) {
      toast.error('Digite o código de 6 dígitos.');
      return;
    }
    setOtpLoading(true);
    try {
      await updatePixKey(otpModal.pendingPixKey, otpCode.trim());
      setManualPixConfig(prev => ({ ...prev, pixKey: otpModal.pendingPixKey, paymentMoment: 'on_order' }));
      setOtpModal({ open: false, pendingPixKey: '' });
      setOtpCode('');
      setOtpSent(false);
      toast.success('Chave PIX salva com sucesso!');
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Código inválido ou expirado.';
      toast.error(msg);
    } finally {
      setOtpLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!paymentMethodsData) return;

    const getMethod = (id: string) => paymentMethods.find(m => m.id === id);
    const cash = getMethod("cash");
    const credit = getMethod("credit_card");
    const debit = getMethod("debit_card");
    const pix = getMethod("pix");
    const foodVoucher = getMethod("food_voucher");
    const storeCredit = getMethod("store_credit");
    const savedAttrs = paymentMethodsData.data.attributes;
    const savedIds = sortByPaymentOrder(paymentMethods, savedAttrs.payment_methods_order?.length ? savedAttrs.payment_methods_order : DEFAULT_ORDER, (m) => m.id).map(m => m.id);
    const orderChanged = paymentMethods.map(m => m.id).join() !== savedIds.join();

    await updatePaymentMethodsMutation.mutateAsync({
      data: {
        id: paymentMethodsData.data.id,
        type: "shop_payment_config",
        attributes: {
          allow_split_payment: allowSplit,
          // só grava a ordem quando o lojista mexeu nela: sem isso cada tela segue o padrão dela
          ...(orderChanged ? { payment_methods_order: paymentMethods.map(m => idToAttributeKey[m.id as keyof typeof idToAttributeKey]) } : {}),
          cash_pdv: cash?.pdv ?? true,
          debit_pdv: debit?.pdv ?? true,
          credit_pdv: credit?.pdv ?? true,
          manual_pix_pdv: pix?.pdv ?? false,
          store_credit_pdv: storeCredit?.pdv ?? false,
          food_voucher_pdv: foodVoucher?.pdv ?? false,
          cash: cash?.enabled || false,
          credit: credit?.enabled || false,
          debit: debit?.enabled || false,
          food_voucher: foodVoucher?.enabled || false,
          food_voucher_adjustment_type: foodVoucher?.adjustmentType || "none",
          food_voucher_adjustment_value: foodVoucher?.adjustmentValue || "0",
          food_voucher_value_type: foodVoucher?.valueType || "fixed",
          store_credit: storeCredit?.enabled || false,
          store_credit_adjustment_type: storeCredit?.adjustmentType || "none",
          store_credit_adjustment_value: storeCredit?.adjustmentValue || "0",
          store_credit_value_type: storeCredit?.valueType || "fixed",
          manual_pix: asaasPix.enabled ? false : (pix?.enabled || false),
          manual_pix_payment_moment: manualPixConfig.paymentMoment,
          pix_key: manualPixConfig.pixKey || null,
          cash_adjustment_type: cash?.adjustmentType || "none",
          cash_adjustment_value: cash?.adjustmentValue || "0",
          cash_value_type: cash?.valueType || "fixed",
          debit_adjustment_type: debit?.adjustmentType || "none",
          debit_adjustment_value: debit?.adjustmentValue || "0",
          debit_value_type: debit?.valueType || "fixed",
          credit_adjustment_type: credit?.adjustmentType || "none",
          credit_adjustment_value: credit?.adjustmentValue || "0",
          credit_value_type: credit?.valueType || "fixed",
          manual_pix_adjustment_type: pix?.adjustmentType || "none",
          manual_pix_adjustment_value: pix?.adjustmentValue || "0",
          manual_pix_value_type: pix?.valueType || "fixed",
          service_fee_enabled: serviceFee.enabled,
          service_fee_percentage: serviceFee.percentage,
          asaas_pix: asaasPix.enabled,
          asaas_api_key: asaasPix.apiKey || null,
          asaas_webhook_token: asaasPix.webhookToken || null,
          asaas_document: asaasPix.document || null,
          asaas_pix_adjustment_type: asaasPix.adjustmentType,
          asaas_pix_adjustment_value: asaasPix.adjustmentValue,
          asaas_pix_value_type: asaasPix.valueType,
          asaas_pix_expiration_minutes: parseInt(asaasPix.expirationMinutes) || 30,
        }
      }
    });
  };

  const hasChanges = paymentMethodsData && (() => {
    const attrs = paymentMethodsData.data.attributes;

    if (manualPixConfig.paymentMoment !== (attrs.manual_pix_payment_moment || 'on_delivery')) return true;

    if (allowSplit !== (attrs.allow_split_payment ?? false)) return true;
    const savedOrder = sortByPaymentOrder(paymentMethods, attrs.payment_methods_order?.length ? attrs.payment_methods_order : DEFAULT_ORDER, (m) => m.id).map(m => m.id);
    if (paymentMethods.map(m => m.id).join() !== savedOrder.join()) return true;
    if (serviceFee.enabled !== (attrs.service_fee_enabled ?? false)) return true;
    if (String(serviceFee.percentage) !== String(attrs.service_fee_percentage ?? "10")) return true;

    if (asaasPix.enabled !== (attrs.asaas_pix ?? false)) return true;
    if (asaasPix.apiKey !== (attrs.asaas_api_key ?? '')) return true;
    if (asaasPix.webhookToken !== (attrs.asaas_webhook_token ?? '')) return true;
  if (asaasPix.document !== (attrs.asaas_document ?? '')) return true;
    if (asaasPix.adjustmentType !== (attrs.asaas_pix_adjustment_type ?? 'none')) return true;
    if (asaasPix.adjustmentValue !== (attrs.asaas_pix_adjustment_value ?? '0')) return true;
    if (asaasPix.valueType !== (attrs.asaas_pix_value_type ?? 'fixed')) return true;
    if (asaasPix.expirationMinutes !== String(attrs.asaas_pix_expiration_minutes ?? 30)) return true;

    return paymentMethods.some(method => {
      const attrKey = idToAttributeKey[method.id as keyof typeof idToAttributeKey];
      if (method.enabled !== (attrs.asaas_pix && attrKey === 'manual_pix' ? false : attrs[attrKey])) return true;
      if (method.pdv !== attrs[`${attrKey}_pdv` as keyof typeof attrs]) return true;
      const adjTypeKey = `${attrKey}_adjustment_type` as keyof typeof attrs;
      const adjValueKey = `${attrKey}_adjustment_value` as keyof typeof attrs;
      const valTypeKey = `${attrKey}_value_type` as keyof typeof attrs;
      if (method.adjustmentType !== (attrs[adjTypeKey] || "none")) return true;
      if (method.adjustmentValue !== (attrs[adjValueKey] || "0")) return true;
      if (method.valueType !== (attrs[valTypeKey] || "fixed")) return true;
      return false;
    });
  })();

  useSaveBar({ dirty: !!hasChanges, saving: isUpdating, onSave: handleSaveSettings });

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = shop?.id
    ? `${process.env.NEXT_PUBLIC_API_URL || 'https://api.versaapp.com.br'}/webhooks/asaas/orders/${shop.id}`
    : '';

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header admin padrao */}
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link
                href="/admin/settings"
                className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </Link>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">Meios de Pagamento</h1>
            </div>
            <SaveActions />
          </div>
        </div>
      </div>

      {/* Conteudo */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {isLoading ? (
          <div className="flex justify-center items-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Taxa de Servico */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Percent className="w-5 h-5 text-primary" />
                  <div>
                    <h3 className="font-tomato text-base font-semibold text-gray-900">Taxa de Serviço</h3>
                    <p className="text-sm text-muted-foreground">
                      Aplicada automaticamente ao fechar comandas de mesa
                    </p>
                  </div>
                </div>
                <Switch
                  checked={serviceFee.enabled}
                  onCheckedChange={(checked) => setServiceFee(prev => ({ ...prev, enabled: checked }))}
                  disabled={isUpdating}
                />
              </div>
              {serviceFee.enabled && (
                <div className="px-5 py-4 border-t border-[#E5E2DD] bg-[#FAF9F7]">
                  <div className="flex items-center gap-3">
                    <Label className="text-sm font-medium text-gray-700 whitespace-nowrap">
                      Percentual
                    </Label>
                    <div className="relative w-[120px]">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={serviceFee.percentage}
                        onChange={(e) => setServiceFee(prev => ({ ...prev, percentage: e.target.value }))}
                        disabled={isUpdating}
                        className="rounded-md border-[#E5E2DD] bg-white pr-8"
                        placeholder="10"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-medium">%</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Pagamento em 2 formas */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Split className="w-5 h-5 text-primary" />
                  <div>
                    <h3 className="font-tomato text-base font-semibold text-gray-900">Permitir pagamento em 2 formas</h3>
                    <p className="text-sm text-muted-foreground">
                      O cliente (e o PDV) pode dividir o valor do pedido entre duas formas, por exemplo Dinheiro + Pix. Fiado e PIX Automático não entram na divisão.
                    </p>
                  </div>
                </div>
                <Switch
                  data-testid="allow-split-switch"
                  checked={allowSplit}
                  onCheckedChange={setAllowSplit}
                  disabled={isUpdating}
                />
              </div>
            </div>

            {/* Metodos padrao */}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={paymentMethods.map(m => m.id)} strategy={verticalListSortingStrategy}>
            <p className="text-xs text-muted-foreground">Arraste pela alça para ordenar. A primeira forma ativa da lista já vem selecionada no site, no PDV e no app.</p>
            {paymentMethods.map((method) => (
              <SortableCard key={method.id} id={method.id}>
              {(handle) => (
              <>
                <div className="px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {handle}
                    {method.icon}
                    <div>
                      <h3 className="font-tomato text-base font-semibold text-gray-900">{method.name}</h3>
                      <p className="text-sm text-muted-foreground">{method.description}</p>
                      {method.hint && <p className="text-xs text-muted-foreground mt-0.5">{method.hint}</p>}
                      {method.id === 'pix' && asaasPix.enabled && (
                        <p className="text-xs text-amber-600 mt-0.5">Desativado: PIX Automático está ativo</p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-5">
                    <label className="flex flex-col items-center gap-1 text-xs font-medium text-gray-600">
                      Site
                      <Switch
                        data-testid={`site-switch-${method.id}`}
                        checked={method.enabled}
                        onCheckedChange={() => handleToggleManualPix(method.id)}
                        disabled={isUpdating || (method.id === 'pix' && asaasPix.enabled)}
                      />
                    </label>
                    <label className="flex flex-col items-center gap-1 text-xs font-medium text-gray-600">
                      PDV
                      <Switch
                        data-testid={`pdv-switch-${method.id}`}
                        checked={method.pdv}
                        onCheckedChange={() => handleTogglePdv(method.id)}
                        disabled={isUpdating}
                      />
                    </label>
                  </div>
                </div>

                {(method.enabled || method.pdv) && (
                  <div className="px-5 py-4 border-t border-[#E5E2DD] bg-[#FAF9F7] space-y-4">
                    {/* Ajuste de preço */}
                    {method.supportsAdjustment !== false && (
                    <>
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <Select
                        value={method.adjustmentType}
                        onValueChange={(value) => handleAdjustmentTypeChange(method.id, value as AdjustmentType)}
                        disabled={isUpdating}
                      >
                        <SelectTrigger className="w-full sm:w-[160px] rounded-md border-input bg-secondary cursor-pointer">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-md border border-[#E5E2DD]">
                          {Object.entries(adjustmentTypeLabels).map(([value, label]) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {method.adjustmentType !== "none" && (
                        <>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={method.adjustmentValue}
                            onChange={(e) => handleAdjustmentValueChange(method.id, e.target.value)}
                            disabled={isUpdating}
                            className="w-full sm:w-[120px] rounded-md border-[#E5E2DD] bg-white"
                            placeholder="Valor"
                          />
                          <div className="flex rounded-md border border-[#E5E2DD] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleValueTypeChange(method.id, "fixed")}
                              disabled={isUpdating}
                              className={`px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                                method.valueType === "fixed"
                                  ? "bg-primary text-white"
                                  : "bg-white text-gray-700 hover:bg-[#F0EFEB]"
                              }`}
                            >
                              R$
                            </button>
                            <button
                              type="button"
                              onClick={() => handleValueTypeChange(method.id, "percentage")}
                              disabled={isUpdating}
                              className={`px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                                method.valueType === "percentage"
                                  ? "bg-primary text-white"
                                  : "bg-white text-gray-700 hover:bg-[#F0EFEB]"
                              }`}
                            >
                              %
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                    </>
                    )}

                    {/* Momento do pagamento PIX */}
                    {method.id === 'pix' && (
                      <div className="space-y-3">
                        <Label className="text-sm font-medium text-gray-700 block">
                          Quando o cliente paga?
                        </Label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <button
                            type="button"
                            onClick={() => setManualPixConfig(prev => ({ ...prev, paymentMoment: 'on_delivery' }))}
                            disabled={isUpdating}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-md border text-sm font-medium transition-colors cursor-pointer ${
                              manualPixConfig.paymentMoment === 'on_delivery'
                                ? 'bg-primary text-white border-primary'
                                : 'bg-white text-gray-700 border-[#E5E2DD] hover:bg-[#F0EFEB]'
                            }`}
                          >
                            <Truck className="w-4 h-4" />
                            Na entrega (maquininha)
                          </button>
                          <button
                            type="button"
                            onClick={() => setManualPixConfig(prev => ({ ...prev, paymentMoment: 'on_order' }))}
                            disabled={isUpdating}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-md border text-sm font-medium transition-colors cursor-pointer ${
                              manualPixConfig.paymentMoment === 'on_order'
                                ? 'bg-primary text-white border-primary'
                                : 'bg-white text-gray-700 border-[#E5E2DD] hover:bg-[#F0EFEB]'
                            }`}
                          >
                            <ShoppingBag className="w-4 h-4" />
                            Na realização do pedido (online)
                          </button>
                        </div>

                        {/* Chave PIX, só exibida quando on_order */}
                        {manualPixConfig.paymentMoment === 'on_order' && (
                          <div className="space-y-2">
                            <Label className="text-sm font-medium text-gray-700 block">
                              Chave PIX da loja <span className="text-red-500">*</span>
                            </Label>
                            <div className="flex gap-2">
                              <Input
                                type="text"
                                value={manualPixConfig.pixKey}
                                onChange={(e) => setManualPixConfig(prev => ({ ...prev, pixKey: e.target.value }))}
                                disabled={isUpdating}
                                placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória"
                                className="flex-1 rounded-md border-[#E5E2DD] bg-white"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isUpdating || otpLoading || !manualPixConfig.pixKey.trim()}
                                onClick={() => handleOpenPixKeyOtp(manualPixConfig.pixKey)}
                                className="rounded-md border-[#E5E2DD] cursor-pointer whitespace-nowrap"
                              >
                                {otpLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4 mr-1" />}
                                {paymentMethodsData?.data.attributes.pix_key ? 'Atualizar chave' : 'Salvar chave'}
                              </Button>
                            </div>
                            {paymentMethodsData?.data.attributes.pix_key && (
                              <p className="text-xs text-muted-foreground">
                                Chave atual: <span className="font-medium text-gray-700">{paymentMethodsData.data.attributes.pix_key}</span>
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              A chave PIX requer confirmação via código enviado ao e-mail do dono da loja.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
              )}
              </SortableCard>
            ))}
            </SortableContext>
            </DndContext>

            {/* PIX Automatico (ASAAS) */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Zap className="w-5 h-5 text-primary" />
                  <div>
                    <h3 className="font-tomato text-base font-semibold text-gray-900">PIX Automático</h3>
                    <p className="text-sm text-muted-foreground">
                      Gera QR Code PIX automaticamente via sua conta ASAAS
                    </p>
                    {asaasPix.enabled && paymentMethods.find(m => m.id === 'pix')?.enabled && (
                      <p className="text-xs text-amber-600 mt-0.5">PIX Direto será desativado ao salvar</p>
                    )}
                  </div>
                </div>
                <Switch
                  checked={asaasPix.enabled}
                  onCheckedChange={handleToggleAsaasPix}
                  disabled={isUpdating}
                />
              </div>

              {asaasPix.enabled && (
                <div className="px-5 py-5 border-t border-[#E5E2DD] bg-[#FAF9F7] space-y-4">
                  {/* API Key */}
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                      API Key do ASAAS <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Input
                        type={showApiKey ? "text" : "password"}
                        value={asaasPix.apiKey}
                        onChange={(e) => setAsaasPix(prev => ({ ...prev, apiKey: e.target.value }))}
                        disabled={isUpdating}
                        placeholder="$aact_..."
                        className="rounded-md border-[#E5E2DD] bg-white pr-10 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey(v => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-gray-700 cursor-pointer"
                      >
                        {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Webhook Token */}
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                      Token do Webhook
                    </Label>
                    <div className="relative">
                      <Input
                        type={showWebhookToken ? "text" : "password"}
                        value={asaasPix.webhookToken}
                        onChange={(e) => setAsaasPix(prev => ({ ...prev, webhookToken: e.target.value }))}
                        disabled={isUpdating}
                        placeholder="Token secreto para validar webhooks"
                        className="rounded-md border-[#E5E2DD] bg-white pr-10 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowWebhookToken(v => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-gray-700 cursor-pointer"
                      >
                        {showWebhookToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Documento CPF/CNPJ */}
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                      CPF / CNPJ da loja <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      type="text"
                      value={asaasPix.document}
                      onChange={(e) => setAsaasPix(prev => ({ ...prev, document: e.target.value }))}
                      disabled={isUpdating}
                      placeholder="00.000.000/0001-00"
                      className="rounded-md border-[#E5E2DD] bg-white"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Usado para identificar sua loja no ASAAS. Não é solicitado ao cliente.
                    </p>
                  </div>

                  {/* Webhook URL */}
                  {webhookUrl && (
                    <div>
                      <Label className="text-sm font-medium text-gray-700 mb-1.5 block flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5" />
                        URL do Webhook (configure no painel ASAAS)
                      </Label>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs bg-white border border-[#E5E2DD] rounded-md px-3 py-2 text-gray-700 break-all">
                          {webhookUrl}
                        </code>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0 rounded-md border-[#E5E2DD] cursor-pointer"
                          onClick={() => navigator.clipboard.writeText(webhookUrl)}
                        >
                          Copiar
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Expiracao */}
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                      Expiração do PIX (minutos)
                    </Label>
                    <div className="relative w-[120px]">
                      <Input
                        type="number"
                        min="5"
                        max="1440"
                        value={asaasPix.expirationMinutes}
                        onChange={(e) => setAsaasPix(prev => ({ ...prev, expirationMinutes: e.target.value }))}
                        disabled={isUpdating}
                        className="rounded-md border-[#E5E2DD] bg-white"
                      />
                    </div>
                  </div>

                  {/* Ajuste de preco */}
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-1.5 block">Ajuste de preço</Label>
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <Select
                        value={asaasPix.adjustmentType}
                        onValueChange={(v) => setAsaasPix(prev => ({
                          ...prev,
                          adjustmentType: v as AdjustmentType,
                          adjustmentValue: v === 'none' ? '0' : prev.adjustmentValue
                        }))}
                        disabled={isUpdating}
                      >
                        <SelectTrigger className="w-full sm:w-[160px] rounded-md border-input bg-secondary cursor-pointer">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-md border border-[#E5E2DD]">
                          {Object.entries(adjustmentTypeLabels).map(([value, label]) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {asaasPix.adjustmentType !== 'none' && (
                        <>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={asaasPix.adjustmentValue}
                            onChange={(e) => setAsaasPix(prev => ({ ...prev, adjustmentValue: e.target.value }))}
                            disabled={isUpdating}
                            className="w-full sm:w-[120px] rounded-md border-[#E5E2DD] bg-white"
                            placeholder="Valor"
                          />
                          <div className="flex rounded-md border border-[#E5E2DD] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setAsaasPix(prev => ({ ...prev, valueType: 'fixed' }))}
                              disabled={isUpdating}
                              className={`px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                                asaasPix.valueType === 'fixed'
                                  ? 'bg-primary text-white'
                                  : 'bg-white text-gray-700 hover:bg-[#F0EFEB]'
                              }`}
                            >
                              R$
                            </button>
                            <button
                              type="button"
                              onClick={() => setAsaasPix(prev => ({ ...prev, valueType: 'percentage' }))}
                              disabled={isUpdating}
                              className={`px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                                asaasPix.valueType === 'percentage'
                                  ? 'bg-primary text-white'
                                  : 'bg-white text-gray-700 hover:bg-[#F0EFEB]'
                              }`}
                            >
                              %
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal OTP, confirmação de chave PIX */}
      <Dialog open={otpModal.open} onOpenChange={(open) => { if (!otpLoading) { setOtpModal(prev => ({ ...prev, open })); setOtpCode(''); } }}>
        <DialogContent className="sm:max-w-md rounded-md border border-[#E5E2DD]">
          <DialogHeader>
            <DialogTitle className="font-tomato text-base font-semibold">Confirmar chave PIX</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {otpSent && (
              <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                Código enviado para o e-mail do dono da loja. Válido por 10 minutos.
              </div>
            )}

            <div>
              <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                Código de verificação (6 dígitos)
              </Label>
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                disabled={otpLoading}
                placeholder="000000"
                className="rounded-md border-[#E5E2DD] text-center text-xl tracking-widest font-mono"
              />
            </div>

            <button
              type="button"
              onClick={() => handleOpenPixKeyOtp(otpModal.pendingPixKey)}
              disabled={otpLoading}
              className="text-xs text-primary underline cursor-pointer disabled:opacity-50"
            >
              Reenviar código
            </button>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { setOtpModal({ open: false, pendingPixKey: '' }); setOtpCode(''); }}
              disabled={otpLoading}
              className="rounded-md border-[#E5E2DD] cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPixKeyOtp}
              disabled={otpLoading || otpCode.length !== 6}
              className="rounded-md bg-primary text-white cursor-pointer"
            >
              {otpLoading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
