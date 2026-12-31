import React, { useState, useEffect, useMemo, useRef } from 'react';
import { formatPayments, paymentsOf, round2, type AdjustmentRule } from '@/lib/split-payment'
import { draftAdjustment, draftCashDue, draftError, draftFromOrder, draftPayload, draftsEqual, rescaleDraft, type PaymentDraft } from '@/lib/order-payment-draft'
import { OrderPaymentEditor } from '@/components/admin/order-payment-editor'
import { usePayment } from '@/app/admin/settings/payment/usePayment'
import { useUsers } from '@/app/admin/settings/users/hooks/useUsers';
import { Dialog, DialogContent } from '@/components/ui/order-dialog';
import { Button } from '@/components/ui/button';
import { formatCurrency, cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { isWeightItem, formatWeight, orderItemQuantityLabel } from '@/utils/order-item-quantity';
import { calculateItemTotal } from '@/utils/order-item-total';
import { editedCouponDiscount, editedPickupAdjustment } from '@/lib/edited-order-adjustments';
import { editedOrderDeliveryFee, type FreeDeliveryItemRule } from '@/lib/free-delivery';
import { orderObservations } from '@/lib/order-observations';
import { NO_NUMBER, isNoNumber } from '@/utils/address-number';
import { parseWeightInput } from '@/utils/weight-input';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  X,
  Copy,
  Save,
  Edit3,
  User,
  MapPin,
  CreditCard,
  Truck,
  Store,
  Package,
  Tag,
  Clock,
  Receipt,
  ShoppingBag,
  Trash2,
  Plus,
  Search,
  Loader2,
  Navigation,
  ScanBarcode,
  Check,
  MessageCircle,
} from 'lucide-react';
import { getCatalog } from '@/api/requests/catalog/requests';
import { RouteMap } from '@/components/map/route-map';
import { DeliveryRoute, getOrderDeliveryRoute } from '@/services/geocoding-service';
import { ItemOptionsDialog } from '@/app/admin/pdv/item-options-dialog';
import { useDelivery } from '@/hooks/use-delivery';
import { useShop } from '@/hooks/use-shop';
import { usePrinterConfig } from '@/hooks/use-printer-config';
import { buildWhatsAppReceiptMessage } from '@/utils/order-receipt';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { BarcodeScannerStatus } from '@/components/admin/barcode-scanner-status';
import { toScanItem } from '@/lib/barcode/to-scan-item';
import { scanErrorMessage } from '@/lib/barcode/scan-messages';
import { needsOptions } from '@/lib/barcode/needs-options';
import { parseBarcode, scanCode } from '@/lib/barcode/parse-barcode';
import type { ScanResult } from '@/lib/barcode/parse-barcode';

interface OrderItem extends FreeDeliveryItemRule {
  id: string;
  catalog_item_id: number | null;
  name: string;
  price: number;
  total_price?: number;
  quantity: number;
  observation?: string;
  image?: string;
  weight?: number;
  // Peso conferido pela etiqueta da balança (a bipada marca; a API grava junto com o peso)
  weight_confirmed?: boolean;
  // Peso da linha já é o de todas as unidades (etiqueta); o valor não multiplica pela quantidade
  weight_total?: boolean;
  // Linha adicionada nesta edição, ainda não salva
  _isNew?: boolean;
  item_type?: string;
  prepare_methods_limit?: number | null;
  assembly_pricing_mode?: string;
  available_steps?: Array<{ id: number; name: string; required: boolean; options: Array<{ id: number; name: string; price: number }> }>;
  selected_steps?: Array<{ id?: number; step_name: string; option_name: string; catalog_item_step_id: number | null; catalog_item_step_option_id: number | null; price?: number }>;
  extras?: Array<{ name: string; price: number }>;
  prepare_methods?: Array<{ name: string }>;
  selected_extras?: Array<{ id: number; name: string; price: number }>;
  selected_prepare_methods?: Array<{ id: number; name: string }>;
  available_extras?: Array<{ id: number; name: string; price: number }>;
  available_prepare_methods?: Array<{ id: number; name: string }>;
  steps?: Array<{ name: string; options?: Array<{ name: string }> }>;
  complements?: Array<{ name: string; price: number }>;
}

interface OrderDetailsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: {
    id: string;
    date: string;
    status: string;
    payment_status: string;
    /** Saiu para entrega ou entregue: itens (peso, quantidade, valor) travados, só o pagamento edita */
    itemsLocked?: boolean;
    total: number;
    withdrawal: boolean;
    order_observation?: string;
    delivery_observation?: string;
    payment_method: string;
    change_for?: number | null;
    /** pagamento dividido: as 2 partes (vazio/ausente = forma única) */
    payments?: { payment_method: string; amount: number | string }[];
    delivery_fee?: number;
    address?: {
      address: string;
      number?: string;
      neighborhood: string;
      neighborhood_id?: string | null;
      complement?: string;
      reference?: string;
      latitude?: number | null;
      longitude?: number | null;
      distance_km?: number | null;
      duration_minutes?: number | null;
      delivery_fee_kind?: string | null;
    };
    items: OrderItem[];
    shop: { name: string; phone: string };
    customer?: { name: string; phone: string };
    deliveryPerson?: string;
    discount_amount?: number;
    payment_adjustment_amount?: number;
    pickup_adjustment_amount?: number;
    manual_adjustment?: number;
    coupon_code?: string;
    coupon_discount_type?: string | null;
    coupon_value?: number | string | null;
    total_items_price?: number;
  };
  onUpdateOrder?: (orderId: string, data: Partial<any>) => Promise<void>;
  onCancelOrder?: (orderId: string) => Promise<void>;
}

const getStatusInfo = (status: string) => {
  const statusMap = {
    delivered: { label: 'Entregue', border: 'border-green-400', text: 'text-green-700', dot: 'bg-green-400' },
    awaiting_pickup: { label: 'Aguardando coleta', border: 'border-emerald-400', text: 'text-emerald-700', dot: 'bg-emerald-400' },
    in_transit: { label: 'Em trânsito', border: 'border-blue-400', text: 'text-blue-700', dot: 'bg-blue-400' },
    processing: { label: 'Processando', border: 'border-amber-400', text: 'text-amber-700', dot: 'bg-amber-400' },
    preparing: { label: 'Em preparo', border: 'border-orange-400', text: 'text-orange-700', dot: 'bg-orange-400' },
    cancelled: { label: 'Cancelado', border: 'border-red-400', text: 'text-red-700', dot: 'bg-red-400' },
  };
  return statusMap[status as keyof typeof statusMap] || statusMap.processing;
};

const getPaymentMethodLabel = (method: string) => {
  const methodMap: Record<string, string> = {
    credit: 'Cartão de Crédito',
    debit: 'Cartão de Débito',
    manual_pix: 'PIX',
    asaas_pix: 'PIX Automático',
    cash: 'Dinheiro',
  };
  return methodMap[method] || method;
};

// Botões de seleção da edição (alvo de toque maior no celular)
const EDIT_CHIP = 'text-sm px-3 py-1.5 rounded-md border transition-colors cursor-pointer';

const PER_KM_DELIVERY_REASON = 'A taxa é por distância: crie um novo pedido de entrega.';

// Só ids do catálogo: adicionais/preparos/etapas cujo item foi apagado do catálogo (id nulo) a API preserva
const catalogIds = (list: any[] | undefined) =>
  (list || []).map((entry: any) => entry.id).filter((id: unknown) => id != null).sort();

const stepChoices = (list: any[] | undefined) =>
  (list || [])
    .filter((step: any) => step.catalog_item_step_id != null && step.catalog_item_step_option_id != null)
    .map((step: any) => ({
      catalog_item_step_id: step.catalog_item_step_id,
      catalog_item_step_option_id: step.catalog_item_step_option_id,
    }))
    .sort((a: any, b: any) => a.catalog_item_step_id - b.catalog_item_step_id);

/** Linhas já existentes que mudaram, no formato que a API recebe */
function changedItems(edited: OrderItem[], original: OrderItem[]) {
  const changes: any[] = [];
  edited.forEach((editedItem) => {
    if (editedItem._isNew) return;
    const originalItem = original.find((i) => i.id === editedItem.id);
    if (!originalItem) return;

    const itemChange: any = { id: editedItem.id };
    let hasChange = false;

    // A API só grava weight_confirmed junto com o peso, então confirmar sem mudar o peso também envia o peso
    const confirmedNow = !!editedItem.weight_confirmed && !originalItem.weight_confirmed;
    if (isWeightItem(editedItem) && (Number(editedItem.weight) !== Number(originalItem.weight) || confirmedNow)) {
      itemChange.weight = editedItem.weight;
      if (editedItem.weight_confirmed) itemChange.weight_confirmed = true;
      hasChange = true;
    }

    const newExtraIds = catalogIds(editedItem.selected_extras);
    if (JSON.stringify(catalogIds(originalItem.selected_extras)) !== JSON.stringify(newExtraIds)) {
      itemChange.extras_ids = newExtraIds;
      hasChange = true;
    }

    const newMethodIds = catalogIds(editedItem.selected_prepare_methods);
    if (JSON.stringify(catalogIds(originalItem.selected_prepare_methods)) !== JSON.stringify(newMethodIds)) {
      itemChange.prepare_methods_ids = newMethodIds;
      hasChange = true;
    }

    const newSteps = stepChoices(editedItem.selected_steps);
    if (JSON.stringify(stepChoices(originalItem.selected_steps)) !== JSON.stringify(newSteps)) {
      itemChange.steps = newSteps;
      hasChange = true;
    }

    if (hasChange) changes.push(itemChange);
  });
  return changes;
}

const sumItems = (items: OrderItem[]) =>
  items.reduce((sum, item) => sum + (item.total_price ?? item.price * item.quantity), 0);

const formatFullDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const formatTime = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

function SectionCard({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('bg-white rounded-md border border-[#E5E2DD] overflow-hidden', className)}>
      <div className="px-4 py-3 border-b border-[#E5E2DD] flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      </div>
      <div className="px-4 py-3">{children}</div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="flex items-start justify-between py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={cn('text-sm font-medium text-gray-900 text-right max-w-[60%]', className)}>{value}</span>
    </div>
  );
}

function ShortcutKey({ children, tone }: { children: React.ReactNode; tone?: 'green' }) {
  return (
    <kbd
      aria-hidden
      className={cn(
        'ml-2 hidden md:inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none',
        tone === 'green' ? 'border-green-300 bg-green-50 text-green-700' : 'border-[#E5E2DD] bg-[#FAF9F7] text-muted-foreground',
      )}
    >
      {children}
    </kbd>
  );
}

export default function OrderDetailsModal({
  open,
  onOpenChange,
  order,
  onUpdateOrder,
  onCancelOrder,
}: OrderDetailsModalProps) {
  const { users, loading: loadingUsers } = useUsers();
  const deliveryPeople = users.filter((u: any) => u.attributes?.role === 'delivery_man' || u.attributes?.role === 'external_delivery_man');
  const statusInfo = getStatusInfo(order.status);
  const paymentLabel = formatPayments(order.payments) || getPaymentMethodLabel(order.payment_method);
  const observations = orderObservations(order);

  const [selectedDeliveryPerson, setSelectedDeliveryPerson] = useState(order.deliveryPerson || '');
  const [isSavingDelivery, setIsSavingDelivery] = useState(false);
  const [isEditingMode, setIsEditingMode] = useState(false);
  // Saiu para entrega ou entregue: peso, quantidade, valor e itens travados; só o pagamento (e a baixa) pode mudar
  const itemsLocked = !!order.itemsLocked || order.status === 'delivered' || order.status === 'ready';
  const editingItems = isEditingMode && !itemsLocked;
  const [editedOrder, setEditedOrder] = useState(order);
  const { paymentMethodsData, hasPaymentError, isError: isPaymentStale, reloadPayment } = usePayment();
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft>(() => draftFromOrder(order));
  // Baixa do pagamento: só o operador marca (depois de conferir o comprovante); entregar o pedido não paga
  const isPaidNow = order.payment_status === 'paid';
  // Texto digitado no campo de preço (permite "12," sem perder o cursor)
  const [removedItemIds, setRemovedItemIds] = useState<string[]>([]);
  // Texto digitado no campo de peso (permite "2," sem perder o cursor); some ao sair do campo
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [catalogGroups, setCatalogGroups] = useState<any[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [newItemsToAdd, setNewItemsToAdd] = useState<any[]>([]);
  const [optionsItem, setOptionsItem] = useState<any>(null);
  const [scanText, setScanText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Peso lido da etiqueta quando o item novo ainda precisa passar pelo modal de opções
  const [scaleWeight, setScaleWeight] = useState<number | undefined>(undefined);
  const { shop, isLoading: isShopLoading } = useShop();
  const { deliveryConfig, neighborhoods, hasConfigError, isConfigStale, reloadConfig } = useDelivery();
  const isSavingRef = useRef(false);
  const lastSyncedOrderRef = useRef(order);

  const mapsUrl = order.address?.latitude != null && order.address?.longitude != null
    ? `https://www.google.com/maps/search/?api=1&query=${order.address.latitude},${order.address.longitude}`
    : null;

  // O trajeto é buscado sob demanda, ao abrir o pedido: o traçado é só apoio
  // visual e não faz parte do snapshot gravado na compra.
  const hasRoute = order.address?.latitude != null && order.address?.longitude != null;
  const [route, setRoute] = useState<DeliveryRoute | null>(null);
  const [routeError, setRouteError] = useState(false);

  useEffect(() => {
    if (!open || !hasRoute) return;

    let cancelled = false;
    setRoute(null);
    setRouteError(false);

    getOrderDeliveryRoute(order.id)
      .then((data) => { if (!cancelled) setRoute(data); })
      .catch(() => { if (!cancelled) setRouteError(true); });

    return () => { cancelled = true; };
  }, [open, hasRoute, order.id]);

  // A página monta `order` como objeto novo a cada render; sem comparar o conteúdo, qualquer re-render
  // (socket, relógio) zerava a edição em andamento: peso conferido, itens bipados, rascunhos.
  const orderSignature = JSON.stringify(order);

  useEffect(() => {
    if (isSavingRef.current) {
      const prevIds = lastSyncedOrderRef.current.items.map((i: any) => i.id).sort().join(',');
      const newIds = order.items.map((i: any) => i.id).sort().join(',');
      if (prevIds === newIds) return;
      isSavingRef.current = false;
    }
    lastSyncedOrderRef.current = order;
    setEditedOrder(order);
    setRemovedItemIds([]);
    setNewItemsToAdd([]);
    setWeightDrafts({});
    setPaymentDraft(draftFromOrder(order));
  }, [orderSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const editedSubtotal = sumItems(editedOrder.items || []);
  const savedManualAdjustment = order.manual_adjustment || 0;
  const savedItemsTotal = Number(order.total_items_price) || 0;
  const itemChanges = changedItems(editedOrder.items || [], order.items || []);
  const itemsChanged = removedItemIds.length > 0 || newItemsToAdd.length > 0 || itemChanges.length > 0;
  const typeChanged = editedOrder.withdrawal !== order.withdrawal;
  // Totais dos itens na ordem em que a API recalcula: gravado, sem os removidos, com os alterados, com os novos
  const itemsTotals = [savedItemsTotal];
  if (removedItemIds.length > 0) itemsTotals.push(sumItems(order.items.filter((i) => !removedItemIds.includes(i.id))));
  if (itemChanges.length > 0) itemsTotals.push(sumItems(editedOrder.items.filter((i) => !i._isNew)));
  if (newItemsToAdd.length > 0) itemsTotals.push(editedSubtotal);

  // Na edição, configuração antiga (recarga falhou) conta como ausente: a API grava com a atual
  const trustedConfig = isConfigStale ? undefined : deliveryConfig;

  // Retirada que vira entrega: o endereço vai junto na própria troca, com o bairro quando a loja cobra por bairro
  const becomingDelivery = isEditingMode && !!order.withdrawal && !editedOrder.withdrawal;
  const needsNeighborhood = becomingDelivery && deliveryConfig?.delivery_fee_kind === 'per_neighborhood';
  const chosenNeighborhood = needsNeighborhood
    ? neighborhoods.find((n) => String(n.id) === String(editedOrder.address?.neighborhood_id))
    : undefined;
  const awaitingNeighborhood = needsNeighborhood && !chosenNeighborhood;
  const deliveryByKmUnavailable = becomingDelivery && deliveryConfig?.delivery_fee_kind === 'per_km';
  const isAddressIncomplete = becomingDelivery && !deliveryByKmUnavailable && (
    !editedOrder.address?.address?.trim()
    || !editedOrder.address?.number?.trim()
    || (needsNeighborhood ? awaitingNeighborhood : !editedOrder.address?.neighborhood?.trim())
  );
  const deliveryBlockReason = deliveryByKmUnavailable
    ? PER_KM_DELIVERY_REASON
    : isAddressIncomplete ? 'Informe rua, número e bairro da entrega.' : null;
  const shownFeeKind = becomingDelivery ? deliveryConfig?.delivery_fee_kind : editedOrder.address?.delivery_fee_kind;

  // Cupom acompanha os itens (mesma regra e mesmo centavo da API)
  const editedDiscount = !isEditingMode ? (order.discount_amount || 0) : editedCouponDiscount({
    current: order.discount_amount || 0,
    hasCoupon: !!order.coupon_code,
    discountType: order.coupon_discount_type,
    couponValue: order.coupon_value,
    itemsTotals,
  });
  // Desconto/acréscimo de retirada que a API vai gravar; null = falta a configuração de entrega
  const livePickupAdjustment = !isEditingMode ? (order.pickup_adjustment_amount || 0) : editedPickupAdjustment({
    current: order.pickup_adjustment_amount || 0,
    wasPickup: !!order.withdrawal,
    isPickup: !!editedOrder.withdrawal,
    config: trustedConfig,
    itemsTotals,
  });
  const shownPickupAdjustment = livePickupAdjustment ?? 0;

  // Mudar os itens pode passar (ou perder) o mínimo de frete grátis: a prévia usa a mesma regra que a API grava
  const editedDeliveryFee = isEditingMode && !editedOrder.withdrawal
    ? editedOrderDeliveryFee({
        currentFee: order.delivery_fee ?? 0,
        itemsChanged,
        typeChanged,
        splitPayment: !!order.payments?.length,
        rawConfig: trustedConfig,
        items: editedOrder.items,
        itemsTotal: editedSubtotal,
        neighborhoodId: needsNeighborhood ? chosenNeighborhood?.id : order.address?.neighborhood_id,
        distanceKm: order.address?.distance_km,
      })
    : (order.delivery_fee ?? 0);
  // Sem a configuração da loja não dá para saber o que a API vai gravar: a tela avisa e não salva
  const isFeeUnknown = editedDeliveryFee === null;
  const shownDeliveryFee = editedDeliveryFee ?? 0;
  const isBaseUnknown = isFeeUnknown || livePickupAdjustment === null;

  // Valor sem o acréscimo/desconto da forma de pagamento: é ele que se divide entre as formas
  const baseTotal = Math.max(round2(editedSubtotal
    + (editedOrder.withdrawal ? 0 : shownDeliveryFee)
    - editedDiscount
    + shownPickupAdjustment
    + savedManualAdjustment), 0);
  const loadedPaymentAttrs = paymentMethodsData?.data?.attributes as Record<string, unknown> | undefined;
  const paymentAttrs = isPaymentStale ? undefined : loadedPaymentAttrs;
  const ruleOf = (method: string): AdjustmentRule | null => paymentAttrs ? ({
    type: paymentAttrs[`${method}_adjustment_type`] as string,
    value: paymentAttrs[`${method}_adjustment_value`] as string,
    valueType: paymentAttrs[`${method}_value_type`] as string,
  }) : null;
  // Em edição o acréscimo/desconto só é refeito (com a config atual da loja) quando o pagamento, os itens ou o tipo
  // mudaram; senão mostra o que está gravado, para um pedido antigo não parecer repreçado só por abrir a edição.
  const paymentTouched = !draftsEqual(paymentDraft, draftFromOrder(order));
  const repriced = paymentTouched || itemsChanged || typeChanged;
  const isPaymentUnknown = isEditingMode && repriced && !paymentAttrs;
  const shownDraft = isEditingMode && repriced && !paymentTouched && !isBaseUnknown
    ? rescaleDraft(paymentDraft, baseTotal)
    : paymentDraft;
  const shownPaymentAdjustment = isPaymentUnknown
    ? 0
    : isEditingMode && repriced
      ? draftAdjustment(shownDraft, ruleOf, editedSubtotal, baseTotal)
      : (editedOrder.payment_adjustment_amount || 0);

  const editedTotal = Math.max(round2(baseTotal + shownPaymentAdjustment), 0);

  const isPreviewUnknown = isBaseUnknown || isPaymentUnknown;
  const hasPreviewError = (isBaseUnknown && hasConfigError) || (isPaymentUnknown && hasPaymentError);
  const retryPreview = () => {
    if (!trustedConfig) reloadConfig();
    if (!paymentAttrs) reloadPayment();
  };

  const handleSaveAllChanges = async () => {
    if (isSaving) return;
    // Ctrl+S não passa pelo botão travado
    if (isPreviewUnknown) {
      toast.error(hasPreviewError
        ? 'Não conseguimos calcular o valor do pedido. Tente de novo para salvar.'
        : 'O valor do pedido ainda está sendo calculado. Aguarde um instante.');
      return;
    }
    if (deliveryBlockReason) {
      toast.error(deliveryBlockReason);
      return;
    }
    if (onUpdateOrder) {
      const changes: any = {};

      if ((editedOrder.customer?.name ?? '') !== (order.customer?.name ?? '')) {
        changes.customer = { ...changes.customer, name: editedOrder.customer?.name ?? '' };
      }
      if ((editedOrder.customer?.phone ?? '') !== (order.customer?.phone ?? '')) {
        changes.customer = { ...changes.customer, phone: editedOrder.customer?.phone ?? '' };
      }

      if (becomingDelivery) {
        const draft = editedOrder.address!;
        changes.address = {
          address: draft.address,
          number: draft.number,
          neighborhood: draft.neighborhood ?? '',
          complement: draft.complement ?? '',
          reference: draft.reference ?? '',
          ...(chosenNeighborhood && { shop_delivery_neighborhood_id: chosenNeighborhood.id }),
        };
      } else if (editedOrder.address && !(order.withdrawal && editedOrder.withdrawal)) {
        const origAddress: Partial<NonNullable<typeof order.address>> = order.address ?? {};
        if ((editedOrder.address.address || '') !== (origAddress.address || '')) {
          changes.address = { ...changes.address, address: editedOrder.address.address };
        }
        if ((editedOrder.address.number || '') !== (origAddress.number || '')) {
          changes.address = { ...changes.address, number: editedOrder.address.number };
        }
        if ((editedOrder.address.neighborhood || '') !== (origAddress.neighborhood || '')) {
          changes.address = { ...changes.address, neighborhood: editedOrder.address.neighborhood };
        }
        if ((editedOrder.address.complement || '') !== (origAddress.complement || '')) {
          changes.address = { ...changes.address, complement: editedOrder.address.complement };
        }
        if ((editedOrder.address.reference || '') !== (origAddress.reference || '')) {
          changes.address = { ...changes.address, reference: editedOrder.address.reference };
        }
      }

      if (editedOrder.shop.name !== order.shop.name) {
        changes.shop = { ...changes.shop, name: editedOrder.shop.name };
      }
      if (editedOrder.shop.phone !== order.shop.phone) {
        changes.shop = { ...changes.shop, phone: editedOrder.shop.phone };
      }

      // O total nunca vai daqui: a API o refaz a partir dos itens e do pagamento (um total do cliente repreçaria pedidos antigos)

      // Pagamento: só vai para a API quando o atendente mexeu; a conferência (soma = valor do pedido) é aqui e na API
      if (paymentTouched) {
        const cashDue = draftCashDue(paymentDraft, baseTotal, editedSubtotal, ruleOf);
        const paymentProblem = draftError(paymentDraft, baseTotal, cashDue);
        if (paymentProblem) {
          toast.error(paymentProblem);
          return;
        }
        Object.assign(changes, draftPayload(paymentDraft));
        // O total é refeito pela API com o acréscimo/desconto de cada forma
        delete changes.total;
      }

      if (editedOrder.withdrawal !== order.withdrawal) {
        changes.withdrawal = editedOrder.withdrawal;
      }

      if (itemChanges.length > 0) {
        changes.items = itemChanges;
        // A API recalcula o valor dos itens (peso, adicionais) e do pedido; um total calculado aqui poderia divergir
        delete changes.total;
      }

      if (removedItemIds.length > 0) {
        changes.removed_item_ids = removedItemIds;
      }

      if (newItemsToAdd.length > 0) {
        changes.new_items = newItemsToAdd.map((ni: any) => ({
          catalog_item_id: ni.catalog_item_id,
          quantity: ni.quantity,
          extras_ids: ni.extras_ids || [],
          prepare_methods_ids: ni.prepare_methods_ids || [],
          selected_shared_complements_ids: ni.selected_shared_complements_ids || [],
          steps: ni.steps || [],
          observation: ni.observation || '',
          weight: ni.weight,
          ...(ni.weight_confirmed && { weight_confirmed: true }),
        }));
      }

      if (Object.keys(changes).length > 0) {
        isSavingRef.current = true;
        setIsSaving(true);
        // O servidor pode demorar: o aviso de progresso fica na tela até o resultado chegar
        const toastId = toast.loading('Salvando alterações do pedido…');
        try {
          await onUpdateOrder(order.id, changes);
          toast.success('Pedido salvo', { id: toastId });
        } catch {
          // o erro já foi exibido por quem salvou; mantém a edição aberta
          toast.dismiss(toastId);
          isSavingRef.current = false;
          return;
        } finally {
          setIsSaving(false);
        }
        setTimeout(() => {
          isSavingRef.current = false;
        }, 2000);
      }
    }

    setIsEditingMode(false);
  };

  const handleCancelAllChanges = () => {
    setPaymentDraft(draftFromOrder(order));
    setEditedOrder(order);
    setRemovedItemIds([]);
    setNewItemsToAdd([]);
    setWeightDrafts({});
    setIsEditingMode(false);
  };

  const handleRemoveItem = (itemId: string) => {
    const currentItems = editedOrder.items.filter((i: any) => !removedItemIds.includes(i.id));
    if (currentItems.length <= 1) {
      return;
    }
    // Linha nova ainda não existe na API: sai da lista de itens a criar e não vai em removed_item_ids
    if (itemId.startsWith('new_')) {
      setNewItemsToAdd(prev => prev.filter(ni => ni._tempId !== itemId));
    } else {
      setRemovedItemIds(prev => [...prev, itemId]);
    }
    setEditedOrder(prev => ({
      ...prev,
      items: prev.items.filter((i: any) => i.id !== itemId),
    }));
  };

  const ensureCatalogLoaded = async () => {
    if (catalogGroups.length > 0 || loadingCatalog) return;
    setLoadingCatalog(true);
    try {
      const response = await getCatalog();
      setCatalogGroups(response.data || []);
    } catch (error) {
      console.error('Erro ao carregar catálogo:', error);
      toast.error('Não foi possível carregar o catálogo para bipar. Feche e abra a edição de novo.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleOpenAddItemModal = async () => {
    setShowAddItemModal(true);
    await ensureCatalogLoaded();
  };

  // --- Leitor de código de barras ---------------------------------------------------------------
  const scaleMode = shop?.scale_label_mode ?? 'weight';

  // Itens do catálogo no formato do leitor (o payload de admin traz barcode e scale_code)
  const scanItems = useMemo(
    () =>
      catalogGroups.flatMap((group) =>
        (group.attributes?.items ?? []).map((item: unknown) => toScanItem(item as Parameters<typeof toScanItem>[0], group.attributes?.active !== false))
      ),
    [catalogGroups]
  );

  // Troca o peso estimado de uma linha do pedido pelo peso lido e marca como conferida
  const confirmLineWeight = (itemId: string, weight: number) => {
    setWeightDrafts(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== itemId)));
    setEditedOrder(prev => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId) return item;
        const updated = { ...item, weight, weight_confirmed: true, weight_total: true };
        return { ...updated, total_price: calculateItemTotal(updated) };
      }),
    }));
  };

  const bumpNewItemQuantity = (itemId: string) => {
    setEditedOrder(prev => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId) return item;
        const quantity = Number(item.quantity) + 1;
        return { ...item, quantity, total_price: (Number(item.total_price) / Number(item.quantity)) * quantity };
      }),
    }));
    setNewItemsToAdd(prev => prev.map(ni => (ni._tempId === itemId ? { ...ni, quantity: Number(ni.quantity) + 1 } : ni)));
  };

  const handleScanResult = (result: ScanResult<(typeof scanItems)[number]>, code: string) => {
    if (result.kind === 'error') {
      toast.error(scanErrorMessage(result.reason, code));
      return;
    }

    const catalogItem = result.item.raw;
    const catalogItemId = parseInt(catalogItem.id);

    if (result.kind === 'needs_weight') {
      setOptionsItem(catalogItem);
      return;
    }

    if (result.kind === 'scale') {
      const unit = catalogItem.attributes.item_type === 'weight_per_g' ? 'g' : 'kg';
      // A primeira linha desse item ainda não conferida recebe o peso; sem linha livre entra uma linha nova
      const freeLine = editedOrder.items.find(
        (line) => !line._isNew && line.catalog_item_id === catalogItemId && !line.weight_confirmed
      );
      if (freeLine) {
        confirmLineWeight(freeLine.id, result.weight);
        toast.success(`${freeLine.name}: peso ${formatWeight(result.weight)} ${unit} conferido`);
        return;
      }
      if (needsOptions(catalogItem.attributes)) {
        setScaleWeight(result.weight);
        setOptionsItem(catalogItem);
        return;
      }
      addItemDirectly(catalogItem, 1, { weight: result.weight, weightConfirmed: true });
      toast.success(`${catalogItem.attributes.name} (${formatWeight(result.weight)} ${unit}) adicionado ao pedido`);
      return;
    }

    if (needsOptions(catalogItem.attributes)) {
      setOptionsItem(catalogItem);
      return;
    }

    // Item de unidade: bipar de novo soma +1 na linha que acabou de ser adicionada; linha já gravada não muda de quantidade aqui
    const addedLine = editedOrder.items.find(
      (line) => line._isNew && line.catalog_item_id === catalogItemId && !isWeightItem(line) &&
        !(line.selected_extras?.length || line.selected_prepare_methods?.length)
    );
    if (addedLine) {
      bumpNewItemQuantity(addedLine.id);
    } else {
      addItemDirectly(catalogItem, 1);
    }
    toast.success(`${catalogItem.attributes.name} adicionado ao pedido`);
  };

  const scanner = useBarcodeScanner({
    items: scanItems,
    mode: scaleMode,
    onResult: handleScanResult,
    clearSearch: () => setScanText(''),
    ready: !loadingCatalog && catalogGroups.length > 0 && !isShopLoading,
    onNotReady: () => toast.error('Catálogo carregando. Bipe de novo em instantes.'),
    shortcut: editingItems, // F2 só vale com a edição de itens aberta
  });

  // Ao entrar na edição o catálogo carrega e o campo de bipagem já fica em foco
  useEffect(() => {
    if (!editingItems) return;
    ensureCatalogLoaded();
    scanner.focusInput();
  }, [editingItems]); // eslint-disable-line react-hooks/exhaustive-deps

  // Atalhos do teclado (PC): E abre a edição, Ctrl+S salva. Ref evita closure velha no listener.
  const shortcutsRef = useRef({ startEdit: () => {}, save: () => {} });
  shortcutsRef.current = {
    startEdit: () => { if (!isEditingMode) setIsEditingMode(true); },
    save: () => { if (isEditingMode && !isSaving) handleSaveAllChanges(); },
  };
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault(); // senão o navegador abre "Salvar página"
        shortcutsRef.current.save();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'e' || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      shortcutsRef.current.startEdit();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleAddItemFromCatalog = (catalogItem: any) => {
    const hasExtras = catalogItem.attributes?.extra?.data?.length > 0;
    const hasMethods = catalogItem.attributes?.prepare_method?.data?.length > 0;
    const hasSteps = catalogItem.attributes?.steps?.data?.length > 0;
    const hasComplements = catalogItem.attributes?.shared_complements?.data?.length > 0;
    const isWeightBased = catalogItem.attributes?.item_type === 'weight_per_kg' ||
      catalogItem.attributes?.item_type === 'weight_per_g';

    if (hasExtras || hasMethods || hasSteps || hasComplements || isWeightBased) {
      setOptionsItem(catalogItem);
    } else {
      addItemDirectly(catalogItem, 1);
    }
    setShowAddItemModal(false);
    setCatalogSearch('');
  };

  const addItemDirectly = (catalogItem: any, quantity: number, options?: any) => {
    const basePrice = parseFloat(catalogItem.attributes.price_with_discount || catalogItem.attributes.price);
    const extrasPrice = options?.extrasPrice || 0;
    const complementsPrice = options?.complementsPrice || 0;
    const unitPrice = options?.weight
      ? basePrice * options.weight + extrasPrice + complementsPrice
      : basePrice + extrasPrice + complementsPrice;

    const tempId = `new_${Date.now()}_${catalogItem.id}`;

    const newItem = {
      id: tempId,
      catalog_item_id: parseInt(catalogItem.id),
      name: catalogItem.attributes.name,
      price: unitPrice,
      total_price: unitPrice * quantity,
      quantity,
      image: catalogItem.attributes.image_url,
      free_delivery_enabled: catalogItem.attributes.free_delivery_enabled,
      free_delivery_scope: catalogItem.attributes.free_delivery_scope,
      free_delivery_max_distance_km: catalogItem.attributes.free_delivery_max_distance_km,
      free_delivery_neighborhood_ids: catalogItem.attributes.free_delivery_neighborhood_ids,
      extras: options?.selectedExtras?.map((e: any) => ({ name: e.name, price: e.price })) || [],
      prepare_methods: options?.selectedMethods?.map((m: any) => ({ name: m.name })) || [],
      selected_extras: options?.selectedExtras || [],
      selected_prepare_methods: options?.selectedMethods || [],
      available_extras: catalogItem.attributes.extra?.data?.map((e: any) => ({
        id: parseInt(e.id), name: e.attributes.name, price: parseFloat(e.attributes.price),
      })) || [],
      available_prepare_methods: catalogItem.attributes.prepare_method?.data?.map((m: any) => ({
        id: parseInt(m.id), name: m.attributes.name,
      })) || [],
      steps: [],
      complements: options?.selectedSharedComplements?.map((c: any) => ({ name: c.name, price: c.price })) || [],
      // Linha por peso: mostra o peso (e o conferido) e guarda o preço do kg para a prévia do total
      ...(options?.weight && {
        weight: options.weight,
        item_type: catalogItem.attributes.item_type,
        price: basePrice,
        weight_confirmed: !!options.weightConfirmed,
        weight_total: !!options.weightConfirmed,
      }),
      _isNew: true,
    };

    setNewItemsToAdd(prev => [...prev, {
      catalog_item_id: parseInt(catalogItem.id),
      quantity,
      price: basePrice,
      extras_ids: options?.selectedExtras?.map((e: any) => parseInt(e.id)) || [],
      prepare_methods_ids: options?.selectedMethods?.map((m: any) => parseInt(m.id)) || [],
      selected_shared_complements_ids: options?.selectedSharedComplements?.map((c: any) => parseInt(c.id)) || [],
      steps: options?.selectedOptions ? Object.entries(options.selectedOptions).map(([stepId, opt]: [string, any]) => ({
        catalog_item_step_id: parseInt(stepId),
        catalog_item_step_option_id: parseInt(opt.optionId),
      })) : [],
      weight: options?.weight,
      ...(options?.weightConfirmed && { weight_confirmed: true }),
      _tempId: tempId,
    }]);

    setEditedOrder(prev => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
  };

  const handleDeliveryPersonChange = async (value: string) => {
    const resolvedValue = value === "none" ? "" : value;
    setSelectedDeliveryPerson(resolvedValue);
    if (onUpdateOrder) {
      setIsSavingDelivery(true);
      try {
        await onUpdateOrder(order.id, { deliveryPerson: resolvedValue });
      } catch (error) {
        console.error('Erro ao atualizar entregador:', error);
        setSelectedDeliveryPerson(order.deliveryPerson || '');
      } finally {
        setIsSavingDelivery(false);
      }
    }
  };

  const handleCancelOrder = async () => {
    if (onCancelOrder) {
      await onCancelOrder(order.id);
      onOpenChange(false);
    }
  };

  const { config: printerConfig } = usePrinterConfig();

  const copyOrderInfo = () => {
    const orderInfo = buildWhatsAppReceiptMessage(order as any, printerConfig);
    navigator.clipboard.writeText(orderInfo).then(() => {
      toast.success('Pedido copiado!', { description: 'Formato pronto para WhatsApp/Telegram' });
    });
  };

  // Peso da linha inteira: etiqueta já soma as unidades; senão o peso é por unidade (1,6 kg x 2 = 3,2 kg)
  const lineTotalWeight = (item: any) => {
    const weight = Number(item.weight) || 0;
    return item.weight_total ? weight : Math.round(weight * (Number(item.quantity) || 1) * 1000) / 1000;
  };

  // Peso editado muda o valor do item na hora (mesma conta da API)
  const handleWeightChange = (itemId: string, raw: string) => {
    setWeightDrafts(prev => ({ ...prev, [itemId]: raw }));
    const weight = parseWeightInput(raw);
    if (weight === null) return;

    setEditedOrder(prev => ({
      ...prev,
      items: prev.items.map((item: any) => {
        if (item.id !== itemId) return item;
        // Peso digitado no ajuste é o da etiqueta (todas as unidades juntas)
        const updated = { ...item, weight, weight_total: true };
        return { ...updated, total_price: calculateItemTotal(updated) };
      }),
    }));
    setNewItemsToAdd(prev => prev.map(ni => (ni._tempId === itemId ? { ...ni, weight } : ni)));
  };

  // Atualiza uma opção do item e já recalcula o valor mostrado (a API recalcula de novo ao salvar)
  const updateItemOptions = (itemId: string, change: (item: any) => any) => {
    setEditedOrder(prev => ({
      ...prev,
      items: prev.items.map((item: any) => {
        if (item.id !== itemId) return item;
        const updated = change(item);
        return { ...updated, total_price: calculateItemTotal(updated) };
      }),
    }));
  };

  // Se a opção já estava no pedido, a API mantém o preço de quando foi pedida; a prévia usa o mesmo preço
  const originalOf = (itemId: string) => order.items.find((i: any) => i.id === itemId);

  const handleToggleExtra = (itemId: string, extra: { id: number; name: string; price: number }, wasSelected: boolean) => {
    updateItemOptions(itemId, (item) => {
      const currentExtras = item.selected_extras || [];
      const orderedExtra = originalOf(itemId)?.selected_extras?.find((e: any) => e.id === extra.id);
      const newExtras = wasSelected
        ? currentExtras.filter((e: any) => e.id !== extra.id)
        : [...currentExtras, orderedExtra ?? extra];
      return { ...item, selected_extras: newExtras };
    });
  };

  const handleTogglePrepareMethod = (item: any, method: { id: number; name: string }, wasSelected: boolean) => {
    const limit: number | null = item.prepare_methods_limit ?? null;
    const currentMethods = item.selected_prepare_methods || [];

    if (!wasSelected && limit && currentMethods.filter((m: any) => m.id != null).length >= limit && limit > 1) {
      toast.error(`Este item permite no máximo ${limit} modos de preparo`);
      return;
    }

    updateItemOptions(item.id, (current) => {
      const methods = current.selected_prepare_methods || [];
      let newMethods;
      if (wasSelected) {
        newMethods = methods.filter((m: any) => m.id !== method.id);
      } else if (limit === 1) {
        // limite 1: escolher outro troca o modo de preparo (mantém os sem id, que vêm de itens apagados do catálogo)
        newMethods = [...methods.filter((m: any) => m.id == null), method];
      } else {
        newMethods = [...methods, method];
      }
      return { ...current, selected_prepare_methods: newMethods };
    });
  };

  // Uma opção por etapa; etapa opcional pode ser desmarcada tocando de novo, obrigatória só troca
  const handleSelectStepOption = (
    itemId: string,
    step: { id: number; name: string; required: boolean },
    option: { id: number; name: string; price: number },
    wasSelected: boolean,
  ) => {
    updateItemOptions(itemId, (item) => {
      const others = (item.selected_steps || []).filter((s: any) => s.catalog_item_step_id !== step.id);
      const orderedStep = originalOf(itemId)?.selected_steps?.find(
        (s: any) => s.catalog_item_step_id === step.id && s.catalog_item_step_option_id === option.id,
      );
      if (wasSelected) {
        if (step.required) return item;
        return { ...item, selected_steps: others };
      }
      return {
        ...item,
        selected_steps: [
          ...others,
          {
            catalog_item_step_id: step.id,
            catalog_item_step_option_id: option.id,
            step_name: step.name,
            option_name: option.name,
            price: orderedStep?.price ?? option.price,
          },
        ],
      };
    });
  };

  const handleInputChange = (
    type: 'customer' | 'order' | 'financial' | 'item' | 'shop',
    field: string,
    newValue: string | number,
  ) => {
    setEditedOrder((prev: any) => {
      const updated = { ...prev };

      if (type === 'customer' && (field === 'name' || field === 'phone')) {
        updated.customer = { ...updated.customer, [field]: newValue };
      } else if (
        type === 'customer' &&
        (field === 'address' || field === 'number' || field === 'neighborhood' || field === 'complement' || field === 'reference')
      ) {
        updated.address = { ...(updated.address || {}), [field]: newValue };
      } else if (type === 'shop' && (field === 'name' || field === 'phone')) {
        updated.shop = { ...updated.shop, [field]: newValue };
      } else if (type === 'financial') {
        if (field === 'subtotal') {
          updated.total = (newValue as number) + (updated.delivery_fee || 0);
        } else if (field === 'delivery_fee') {
          updated.total = editedSubtotal + (newValue as number);
        } else if (field === 'total') {
          updated.total = newValue as number;
        }
      } else if (type === 'item') {
        if (field.startsWith('quantity_')) {
          const itemId = field.replace('quantity_', '');
          const newItems = [...updated.items];
          const itemIndex = newItems.findIndex((item: any) => item.id === itemId);
          if (itemIndex !== -1) {
            newItems[itemIndex] = {
              ...newItems[itemIndex],
              quantity: newValue as number,
            };
            updated.items = newItems;
          }
        } else if (field.startsWith('observation_')) {
          const itemId = field.replace('observation_', '');
          const newItems = [...updated.items];
          const itemIndex = newItems.findIndex((item: any) => item.id === itemId);
          if (itemIndex !== -1) {
            newItems[itemIndex] = {
              ...newItems[itemIndex],
              observation: newValue as string,
            };
            updated.items = newItems;
          }
        }
      }

      return updated;
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl p-0 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#E5E2DD] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between flex-shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
            <div>
              <h2 className="font-tomato text-lg font-bold text-gray-900">Pedido #{order.id}</h2>
              <div className="flex items-center gap-3 mt-1">
                <span className="text-sm text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {formatFullDate(order.date)} as {formatTime(order.date)}
                </span>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-2',
                statusInfo.text,
              )}
            >
              <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', statusInfo.dot)} />
              {statusInfo.label}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-2',
                order.payment_status === 'paid' ? 'text-green-700' : 'text-red-700',
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full flex-shrink-0',
                  order.payment_status === 'paid' ? 'bg-green-400' : 'bg-red-400',
                )}
              />
              {order.payment_status === 'paid' ? 'Pago' : 'Aguardando pgto'}
            </span>
            {isEditingMode && !itemsLocked ? (
              <Select
                value={editedOrder.withdrawal ? 'withdrawal' : 'delivery'}
                onValueChange={(value) => setEditedOrder(prev => ({ ...prev, withdrawal: value === 'withdrawal' }))}
              >
                <SelectTrigger className="h-8 w-36 text-sm border-input rounded-md bg-secondary cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-md border-[#E5E2DD]">
                  <SelectItem value="withdrawal">
                    <span className="flex items-center gap-1.5"><Package className="w-3.5 h-3.5" /> Retirada</span>
                  </SelectItem>
                  <SelectItem value="delivery" disabled={order.withdrawal && deliveryConfig?.delivery_fee_kind === 'per_km'}>
                    <span className="flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" /> Delivery</span>
                  </SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E5E2DD] bg-white text-sm font-medium text-gray-700',
                )}
              >
                {order.withdrawal ? (
                  <>
                    <Package className="w-3.5 h-3.5" />
                    Retirada
                  </>
                ) : (
                  <>
                    <Truck className="w-3.5 h-3.5" />
                    Delivery
                  </>
                )}
              </span>
            )}
            {isEditingMode && !itemsLocked && order.withdrawal && deliveryConfig?.delivery_fee_kind === 'per_km' && (
              <p className="text-xs text-muted-foreground">{PER_KM_DELIVERY_REASON}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isEditingMode ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditingMode(true)}
                  className="border border-gray-300 cursor-pointer rounded-md"
                >
                  <Edit3 className="h-4 w-4 mr-1.5" />
                  Editar
                  <ShortcutKey>E</ShortcutKey>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyOrderInfo}
                  className="border border-gray-300 cursor-pointer rounded-md"
                >
                  <Copy className="h-4 w-4 mr-1.5" />
                  Copiar
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSaveAllChanges}
                  disabled={isSaving || isPreviewUnknown || !!deliveryBlockReason}
                  className="border border-green-400 text-green-700 cursor-pointer rounded-md hover:bg-green-50 disabled:cursor-not-allowed"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
                  {isSaving ? 'Salvando…' : 'Salvar'}
                  {!isSaving && <ShortcutKey tone="green">Ctrl + S</ShortcutKey>}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCancelAllChanges}
                  disabled={isSaving}
                  className="border border-red-400 text-red-700 cursor-pointer rounded-md hover:bg-red-50 disabled:cursor-not-allowed"
                >
                  <X className="h-4 w-4 mr-1.5" />
                  Cancelar
                </Button>
              </>
            )}
            <button
              onClick={() => onOpenChange(false)}
              className="ml-2 text-muted-foreground hover:text-gray-700 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto bg-[#FAF9F7] p-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Column 1: Cliente */}
            <div className="space-y-4">
              <SectionCard icon={User} title="Cliente">
                <div className="divide-y divide-[#E5E2DD]">
                  {isEditingMode ? (
                    <>
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-sm text-muted-foreground">Nome</span>
                        <Input
                          className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                          value={editedOrder.customer?.name || ''}
                          onChange={(e) => handleInputChange('customer', 'name', e.target.value)}
                        />
                      </div>
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-sm text-muted-foreground">Telefone</span>
                        <Input
                          className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                          value={editedOrder.customer?.phone || ''}
                          onChange={(e) => handleInputChange('customer', 'phone', e.target.value)}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <InfoRow label="Nome" value={editedOrder.customer?.name || 'Cliente'} />
                      <InfoRow label="Telefone" value={editedOrder.customer?.phone || 'Não informado'} />
                    </>
                  )}
                </div>
              </SectionCard>

              {/* Endereco */}
              {(!editedOrder.withdrawal && (editedOrder.address || isEditingMode)) && (
                <SectionCard icon={MapPin} title="Endereco de entrega">
                  <div className="divide-y divide-[#E5E2DD]">
                    {isEditingMode ? (
                      <>
                        <div className="flex items-center justify-between py-1.5">
                          <span className="text-sm text-muted-foreground">Rua</span>
                          <Input
                            aria-label="Rua"
                            className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                            value={editedOrder.address?.address || ''}
                            onChange={(e) => handleInputChange('customer', 'address', e.target.value)}
                          />
                        </div>
                        <div className="flex items-center justify-between py-1.5">
                          <span className="text-sm text-muted-foreground">Bairro</span>
                          {needsNeighborhood ? (
                            <Select
                              value={chosenNeighborhood ? String(chosenNeighborhood.id) : ''}
                              onValueChange={(id) => setEditedOrder((prev: any) => ({
                                ...prev,
                                address: {
                                  ...(prev.address || {}),
                                  neighborhood_id: id,
                                  neighborhood: neighborhoods.find((n) => String(n.id) === id)?.name ?? '',
                                },
                              }))}
                            >
                              <SelectTrigger aria-label="Bairro" className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white cursor-pointer">
                                <SelectValue placeholder="Escolha o bairro" />
                              </SelectTrigger>
                              <SelectContent className="rounded-md border-[#E5E2DD]">
                                {neighborhoods.map((n) => (
                                  <SelectItem key={n.id} value={String(n.id)}>
                                    {n.name} · {formatCurrency(Number(n.amount))}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              aria-label="Bairro"
                              className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                              value={editedOrder.address?.neighborhood || ''}
                              onChange={(e) => handleInputChange('customer', 'neighborhood', e.target.value)}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between py-1.5">
                          <span className="text-sm text-muted-foreground">Numero</span>
                          <div className="flex items-center gap-2">
                            <label className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
                              <input
                                type="checkbox"
                                checked={isNoNumber(editedOrder.address?.number)}
                                onChange={(e) => handleInputChange('customer', 'number', e.target.checked ? NO_NUMBER : '')}
                                className="h-3.5 w-3.5 accent-[var(--color-primary,#009444)]"
                              />
                              S/N
                            </label>
                            <Input
                              aria-label="Número"
                              className="h-8 w-32 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                              value={editedOrder.address?.number || ''}
                              disabled={isNoNumber(editedOrder.address?.number)}
                              onChange={(e) => handleInputChange('customer', 'number', e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between py-1.5">
                          <span className="text-sm text-muted-foreground">Complemento</span>
                          <Input
                            aria-label="Complemento"
                            className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                            value={editedOrder.address?.complement || ''}
                            onChange={(e) => handleInputChange('customer', 'complement', e.target.value)}
                          />
                        </div>
                        <div className="flex items-center justify-between py-1.5">
                          <span className="text-sm text-muted-foreground">Referencia</span>
                          <Input
                            aria-label="Referência"
                            className="h-8 w-48 text-sm border-[#E5E2DD] rounded-md bg-white text-right"
                            value={editedOrder.address?.reference || ''}
                            onChange={(e) => handleInputChange('customer', 'reference', e.target.value)}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <InfoRow label="Rua" value={editedOrder.address?.address || ''} />
                        {editedOrder.address?.number && (
                          <InfoRow label="Numero" value={editedOrder.address.number} />
                        )}
                        <InfoRow label="Bairro" value={editedOrder.address?.neighborhood || ''} />
                        {editedOrder.address?.complement && (
                          <InfoRow label="Complemento" value={editedOrder.address.complement} />
                        )}
                        {editedOrder.address?.reference && (
                          <InfoRow label="Referencia" value={editedOrder.address.reference} />
                        )}
                        {editedOrder.address?.delivery_fee_kind === 'per_km' && (
                          <InfoRow label="Taxa calculada por" value="Quilometragem" />
                        )}
                        {editedOrder.address?.distance_km != null && (
                          <InfoRow
                            label="Distancia da rota"
                            value={`${Number(editedOrder.address.distance_km).toFixed(1).replace('.', ',')} km`}
                          />
                        )}
                        {editedOrder.address?.duration_minutes != null && (
                          <InfoRow
                            label="Tempo estimado"
                            value={`${editedOrder.address.duration_minutes} min`}
                          />
                        )}
                      </>
                    )}
                  </div>

                  {isAddressIncomplete && (
                    <p className="pt-2 text-sm text-amber-700" role="alert">{deliveryBlockReason}</p>
                  )}

                  {hasRoute && !isEditingMode && (
                    <div className="mt-3">
                      {route ? (
                        <>
                          <RouteMap
                            origin={route.origin}
                            destination={route.destination}
                            geometry={route.geometry}
                            className="h-[200px] w-full"
                          />
                          <p className="mt-1.5 text-center text-xs text-muted-foreground">
                            Trajeto da loja ate o cliente
                            {route.duration_minutes != null && ` · ~${route.duration_minutes} min`}
                          </p>
                        </>
                      ) : routeError ? (
                        <div className="flex h-[200px] items-center justify-center rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-4 text-center">
                          <p className="text-sm text-muted-foreground">
                            Nao foi possivel carregar o trajeto agora.
                          </p>
                        </div>
                      ) : (
                        <div className="flex h-[200px] items-center justify-center rounded-md border border-[#E5E2DD] bg-[#FAF9F7]">
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  )}

                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 flex items-center justify-center gap-2 rounded-md border border-[#E5E2DD] py-2 text-sm font-medium text-gray-700 hover:bg-[#FAF9F7]"
                    >
                      <Navigation className="h-3.5 w-3.5 text-primary" />
                      Abrir localizacao no mapa
                    </a>
                  )}
                </SectionCard>
              )}

              {/* Loja */}
              {!isEditingMode && (
                <SectionCard icon={Store} title="Loja">
                  <div className="divide-y divide-[#E5E2DD]">
                    <InfoRow label="Nome" value={editedOrder.shop.name} />
                    <InfoRow label="Telefone" value={editedOrder.shop.phone} />
                  </div>
                </SectionCard>
              )}
            </div>

            {/* Column 2: Pedido */}
            <div className="space-y-4">
              <SectionCard icon={CreditCard} title="Pagamento">
                <div className="divide-y divide-[#E5E2DD]">
                  {isEditingMode ? (
                    <div className="py-1.5">
                      <OrderPaymentEditor
                        draft={shownDraft}
                        onChange={setPaymentDraft}
                        baseTotal={baseTotal}
                        itemsTotal={editedSubtotal}
                        ruleOf={ruleOf}
                        splitAllowed={!!(loadedPaymentAttrs as any)?.allow_split_payment}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between py-1.5">
                        <span className="text-sm text-muted-foreground">Metodo</span>
                        <span className="text-sm font-medium text-gray-900">{paymentLabel}</span>
                      </div>
                      {(() => {
                        const cashPart = order.payments?.length
                          ? order.payments.find((p) => p.payment_method === 'cash')
                          : order.payment_method === 'cash'
                            ? { amount: order.total }
                            : null;
                        const cf = Number(order.change_for || 0);
                        if (!cashPart || !(cf > 0)) return null;
                        const changeBack = Math.max(0, round2(cf - Number(cashPart.amount || 0)));
                        return (
                          <>
                            <InfoRow label="Troco para" value={formatCurrency(cf)} />
                            <InfoRow label="Levar de troco" value={formatCurrency(changeBack)} />
                          </>
                        );
                      })()}
                    </>
                  )}
                  {!isEditingMode && (
                    <InfoRow
                      label="Status"
                      value={
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-semibold',
                            isPaidNow
                              ? 'border-green-400 text-green-700 bg-white'
                              : 'border-red-400 text-red-700 bg-white',
                          )}
                        >
                          {isPaidNow ? 'Pago' : 'Pendente'}
                        </span>
                      }
                    />
                  )}
                </div>
              </SectionCard>

              {!isEditingMode && (
                <SectionCard icon={Clock} title="Data e hora">
                  <div className="divide-y divide-[#E5E2DD]">
                    <InfoRow label="Data" value={formatFullDate(order.date)} />
                    <InfoRow label="Horario" value={formatTime(order.date)} />
                  </div>
                </SectionCard>
              )}

              {(observations.order || (observations.delivery && !editedOrder.withdrawal)) && (
                <SectionCard icon={MessageCircle} title="Observações">
                  <div className="space-y-2 text-sm whitespace-pre-line break-words">
                    {observations.order && (
                      <p><span className="block text-muted-foreground">Observação do pedido</span>{observations.order}</p>
                    )}
                    {observations.delivery && !editedOrder.withdrawal && (
                      <p><span className="block text-muted-foreground">Observação da entrega</span>{observations.delivery}</p>
                    )}
                  </div>
                </SectionCard>
              )}

              {/* Entregador */}
              {!editedOrder.withdrawal && (
                <SectionCard icon={Truck} title="Entrega">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-sm text-muted-foreground">Entregador</span>
                      <Select
                        value={selectedDeliveryPerson || "none"}
                        onValueChange={handleDeliveryPersonChange}
                        disabled={isSavingDelivery || loadingUsers}
                      >
                        <SelectTrigger className="h-9 text-sm border-input rounded-md bg-secondary max-w-[180px] cursor-pointer">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent className="rounded-md border-[#E5E2DD]">
                          <SelectItem value="none">Selecione</SelectItem>
                          {deliveryPeople.map((person: any) => (
                            <SelectItem key={person.id} value={person.attributes?.name || person.name}>
                              {person.attributes?.name || person.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {isSavingDelivery && (
                      <p className="text-xs text-muted-foreground">Salvando...</p>
                    )}
                  </div>
                </SectionCard>
              )}
            </div>

            {/* Column 3: Financeiro */}
            <div className="space-y-4">
              <SectionCard icon={Receipt} title="Resumo financeiro">
                <div className="divide-y divide-[#E5E2DD]">
                  <InfoRow label="Subtotal dos itens" value={formatCurrency(editedSubtotal)} />

                  {!editedOrder.withdrawal && (
                    <InfoRow
                      label="Taxa de entrega"
                      value={
                        isFeeUnknown
                          ? (hasConfigError ? 'Não calculada' : 'Calculando…')
                          : deliveryByKmUnavailable
                          ? 'Indisponível'
                          : awaitingNeighborhood
                          ? 'Escolha o bairro'
                          : shownDeliveryFee === 0
                          ? (shownFeeKind === 'to_be_agreed' ? 'A combinar' : <span className="text-green-600 font-medium">Grátis</span>)
                          : formatCurrency(shownDeliveryFee)
                      }
                    />
                  )}

                  {hasPreviewError && (
                    <div className="space-y-2 py-2" role="alert">
                      <p className="text-sm text-amber-700">
                        Não conseguimos calcular o valor do pedido. Tente de novo para salvar.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={retryPreview}
                        className="cursor-pointer rounded-md border border-gray-300"
                      >
                        Tentar de novo
                      </Button>
                    </div>
                  )}

                  {order.coupon_code && editedDiscount > 0 && (
                    <div className="flex items-start justify-between py-1.5">
                      <span className="text-sm text-muted-foreground flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-green-500" />
                        Cupom ({order.coupon_code})
                      </span>
                      <span className="text-sm font-medium text-green-600">
                        -{formatCurrency(editedDiscount)}
                      </span>
                    </div>
                  )}

                  {shownPaymentAdjustment !== 0 && (
                    <div className="flex items-start justify-between py-1.5" data-testid="payment-adjustment-row">
                      <span
                        className={cn(
                          'text-sm',
                          shownPaymentAdjustment < 0 ? 'text-green-600' : 'text-orange-600',
                        )}
                      >
                        {shownPaymentAdjustment < 0 ? 'Desconto no pagamento' : 'Acréscimo no pagamento'}
                      </span>
                      <span
                        className={cn(
                          'text-sm font-medium',
                          shownPaymentAdjustment < 0 ? 'text-green-600' : 'text-orange-600',
                        )}
                      >
                        {shownPaymentAdjustment < 0 ? '-' : '+'}
                        {formatCurrency(Math.abs(shownPaymentAdjustment))}
                      </span>
                    </div>
                  )}

                  {!!shownPickupAdjustment && (
                    <div className="flex items-start justify-between py-1.5">
                      <span className={cn('text-sm', shownPickupAdjustment < 0 ? 'text-green-600' : 'text-orange-600')}>
                        {shownPickupAdjustment < 0 ? 'Desconto na retirada' : 'Acréscimo na retirada'}
                      </span>
                      <span className={cn('text-sm font-medium', shownPickupAdjustment < 0 ? 'text-green-600' : 'text-orange-600')}>
                        {shownPickupAdjustment < 0 ? '-' : '+'}{formatCurrency(Math.abs(shownPickupAdjustment))}
                      </span>
                    </div>
                  )}

                  {savedManualAdjustment !== 0 && (
                    <div className="flex items-start justify-between py-1.5">
                      <span className={cn('text-sm', savedManualAdjustment < 0 ? 'text-green-600' : 'text-orange-600')}>
                        Ajuste manual
                      </span>
                      <span className={cn('text-sm font-medium', savedManualAdjustment < 0 ? 'text-green-600' : 'text-orange-600')}>
                        {savedManualAdjustment < 0 ? '-' : '+'}{formatCurrency(Math.abs(savedManualAdjustment))}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-base font-bold text-gray-900">Total</span>
                    <span className="text-lg font-bold text-primary">
                      {isPreviewUnknown
                        ? (hasPreviewError ? 'Não calculado' : 'Calculando…')
                        : <>{formatCurrency(editedTotal)}{awaitingNeighborhood && ' + taxa'}</>}
                    </span>
                  </div>
                </div>
              </SectionCard>

              {/* Cancel order */}
              {!isEditingMode && order.status === 'processing' && (
                <Button
                  variant="destructive"
                  className="w-full rounded-md border border-gray-300 cursor-pointer"
                  onClick={handleCancelOrder}
                >
                  Cancelar Pedido
                </Button>
              )}
            </div>
          </div>

          {/* Items */}
          <div className="mt-6">
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5E2DD] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold text-gray-900">Itens do pedido ({editedOrder.items.length})</h3>
                </div>
                {editingItems && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleOpenAddItemModal}
                    className="h-7 text-xs border-primary text-primary hover:bg-primary/5 cursor-pointer rounded-md"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Adicionar item
                  </Button>
                )}
              </div>
              {isEditingMode && itemsLocked && (
                <p data-testid="items-locked-note" className="mx-4 mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  Este pedido já está pronto (ou saiu para entrega / foi entregue): peso, quantidade e valor dos itens não podem mais ser alterados. Só o pagamento pode ser editado.
                </p>
              )}
              {editingItems && (
                <div className="mx-4 mt-3 space-y-2 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <ScanBarcode className="h-4 w-4 text-primary" aria-hidden />
                    Leitor de código de barras
                  </p>
                  <div className="relative">
                    <ScanBarcode className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden />
                    <Input
                      ref={scanner.inputRef}
                      value={scanText}
                      onChange={(e) => setScanText(e.target.value)}
                      onKeyDown={scanner.handleKeyDown}
                      {...scanner.focusProps}
                      autoComplete="off"
                      aria-label="Bipar etiqueta da balança ou código de barras"
                      placeholder="Bipe a etiqueta ou o código de barras"
                      className="pl-9 h-10 text-base"
                    />
                  </div>
                  <BarcodeScannerStatus
                    scanner={scanner}
                    loading={loadingCatalog || catalogGroups.length === 0 || isShopLoading}
                    readyText="Leitor pronto: bipe a etiqueta da balança para trocar o peso estimado pelo real."
                  />
                </div>
              )}
              <div className="px-4 py-3">
              <div className="divide-y divide-[#E5E2DD]">
                {editedOrder.items.map((item: any) => (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      {item.image && (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-14 h-14 object-contain rounded-md bg-[#F0EFEB] flex-shrink-0"
                          onError={(e: any) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {(!isWeightItem(item) || Number(item.quantity) > 1) && (
                              <span className="inline-flex items-center justify-center w-7 h-6 bg-primary text-white rounded-md text-xs font-bold flex-shrink-0">
                                {item.quantity}x
                              </span>
                            )}
                            <span className="text-base font-medium text-gray-900 truncate">
                              {item.name}
                            </span>
                            {isWeightItem(item) && item.weight != null && (
                              <span className="text-xs px-1.5 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-muted-foreground flex-shrink-0">
                                {formatWeight(Number(item.weight))} {item.item_type === 'weight_per_g' ? 'g' : 'kg'}
                                {item.weight_total && Number(item.quantity) > 1 ? ' no total' : ''}
                              </span>
                            )}
                            {isWeightItem(item) && item.weight_confirmed && (
                              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-green-600 flex-shrink-0">
                                <Check className="h-3 w-3" aria-hidden />
                                peso conferido
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="text-base font-bold text-primary">
                              {formatCurrency(item.total_price ?? item.price * item.quantity)}
                            </span>
                            {editingItems && (
                              <button
                                onClick={() => handleRemoveItem(item.id)}
                                className={cn(
                                  'text-red-400 hover:text-red-600 transition-colors cursor-pointer',
                                  editedOrder.items.length <= 1 && 'opacity-30 cursor-not-allowed',
                                )}
                                disabled={editedOrder.items.length <= 1}
                                title={editedOrder.items.length <= 1 ? 'O pedido deve ter pelo menos 1 item' : 'Remover item'}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isWeightItem(item) && item.weight != null && (() => {
                          const qtyUnits = Math.max(1, Number(item.quantity) || 1);
                          const unit = item.item_type === 'weight_per_g' ? 'g' : 'kg';
                          const totalW = lineTotalWeight(item);
                          const avgW = Math.round((totalW / qtyUnits) * 1000) / 1000;
                          return (
                            <div className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-2.5">
                              <div>
                                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Unidades
                                </span>
                                <span className="mt-0.5 block text-sm font-medium text-gray-900">
                                  {qtyUnits} {qtyUnits === 1 ? 'un.' : 'un.'}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  {qtyUnits > 1 ? 'Peso médio' : 'Peso individual'}
                                </span>
                                <span className="mt-0.5 block text-sm font-medium text-gray-900">
                                  {formatWeight(avgW)} {unit}{qtyUnits > 1 ? '/un.' : ''}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Peso total
                                </span>
                                {editingItems ? (
                                  <div className="mt-0.5 flex items-center gap-1.5">
                                    <Input
                                      type="text"
                                      inputMode="decimal"
                                      aria-label={`Peso total de ${item.name}`}
                                      className="h-8 w-24 bg-white text-sm"
                                      value={weightDrafts[item.id] ?? formatWeight(totalW)}
                                      onChange={(e) => handleWeightChange(item.id, e.target.value)}
                                      onBlur={() => setWeightDrafts(prev => {
                                        const { [item.id]: _removed, ...rest } = prev;
                                        return rest;
                                      })}
                                    />
                                    <span className="text-xs text-muted-foreground">{unit}</span>
                                  </div>
                                ) : (
                                  <span className="mt-0.5 block text-sm font-semibold text-gray-900">
                                    {formatWeight(totalW)} {unit}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Observation */}
                        {item.observation && (
                          <p className="mt-1.5 text-sm text-orange-600 whitespace-pre-line break-words">
                            <span className="font-semibold">Observação do item:</span> {item.observation}
                          </p>
                        )}

                        {/* Montagem, Preparo e Adicionais */}
                        {editingItems ? (
                          <>
                            {/* Editable steps (montagem) */}
                            {item.available_steps && item.available_steps.length > 0 ? (
                              <div className="mt-2 space-y-3">
                                <span className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Montagem
                                </span>
                                {item.available_steps.map((step: any) => {
                                  const selected = (item.selected_steps || []).find((s: any) => s.catalog_item_step_id === step.id);
                                  return (
                                    <div key={`step-${step.id}`}>
                                      <span className="text-xs font-medium text-gray-700">
                                        {step.name}{step.required ? ' *' : ''}
                                      </span>
                                      <div className="flex flex-wrap gap-1.5 mt-1">
                                        {step.options.map((option: any) => {
                                          const isSelected = selected?.catalog_item_step_option_id === option.id;
                                          return (
                                            <button
                                              key={`step-${step.id}-option-${option.id}`}
                                              type="button"
                                              aria-pressed={isSelected}
                                              onClick={() => handleSelectStepOption(item.id, step, option, !!isSelected)}
                                              className={cn(
                                                EDIT_CHIP,
                                                isSelected
                                                  ? 'border-primary bg-primary/10 text-primary font-semibold'
                                                  : 'border-[#E5E2DD] bg-white text-gray-400 hover:border-gray-300',
                                              )}
                                            >
                                              {option.name}{option.price > 0 ? ` (+${formatCurrency(option.price)})` : ''}
                                            </button>
                                          );
                                        })}
                                      </div>
                                      {step.required && !selected && (
                                        <p className="mt-1 text-xs text-destructive">Escolha uma opção para esta etapa obrigatória</p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : item.selected_steps && item.selected_steps.length > 0 ? (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Montagem
                                </span>
                                <div className="space-y-1 mt-1">
                                  {item.selected_steps.map((step: any, index: number) => (
                                    <div key={index} className="flex items-center gap-1">
                                      <span className="text-xs font-medium text-gray-700">{step.step_name}:</span>
                                      <span className="text-xs px-2 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-gray-700">
                                        {step.option_name}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : null}

                            {/* Editable prepare methods */}
                            {item.available_prepare_methods && item.available_prepare_methods.length > 0 && (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Preparo{item.prepare_methods_limit ? ` (até ${item.prepare_methods_limit})` : ''}
                                </span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {item.available_prepare_methods.map((method: any) => {
                                    const isSelected = item.selected_prepare_methods?.some((sm: any) => sm.id === method.id);
                                    return (
                                      <button
                                        key={`method-${method.id}`}
                                        onClick={() => handleTogglePrepareMethod(item, method, !!isSelected)}
                                        className={cn(
                                          EDIT_CHIP,
                                          isSelected
                                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                                            : 'border-[#E5E2DD] bg-white text-gray-400 hover:border-gray-300',
                                        )}
                                      >
                                        {method.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                            {/* Catálogo não carregado: o preparo escolhido continua visível (só leitura) durante a edição */}
                            {!(item.available_prepare_methods?.length > 0) && item.selected_prepare_methods?.length > 0 && (
                              <div className="mt-2" data-testid="selected-prepare-methods">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Preparo</span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {item.selected_prepare_methods.map((method: any) => (
                                    <span key={`selected-method-${method.id ?? method.name}`} className="rounded-md border border-[#E5E2DD] bg-white px-2 py-1 text-xs text-gray-700">{method.name}</span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Editable extras */}
                            {item.available_extras && item.available_extras.length > 0 && (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Adicionais
                                </span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {item.available_extras.map((extra: any) => {
                                    const isSelected = item.selected_extras?.some((se: any) => se.id === extra.id);
                                    return (
                                      <button
                                        key={`extra-${extra.id}`}
                                        onClick={() => handleToggleExtra(item.id, extra, !!isSelected)}
                                        className={cn(
                                          EDIT_CHIP,
                                          isSelected
                                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                                            : 'border-[#E5E2DD] bg-white text-gray-400 hover:border-gray-300',
                                        )}
                                      >
                                        {extra.name} (+{formatCurrency(extra.price)})
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                            {/* Complementos compartilhados não são editáveis aqui, mas contam no valor */}
                            {item.complements && item.complements.length > 0 && (
                              <p className="mt-2 text-xs text-muted-foreground">
                                Complementos: {item.complements.map((comp: any) => comp.name).join(', ')}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            {item.selected_steps && item.selected_steps.length > 0 && (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Montagem
                                </span>
                                <div className="space-y-1 mt-1">
                                  {item.selected_steps.map((step: any, index: number) => (
                                    <div key={index} className="flex items-center gap-1">
                                      <span className="text-xs font-medium text-gray-700">{step.step_name}:</span>
                                      <span className="text-xs px-2 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-gray-700">
                                        {step.option_name}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {item.prepare_methods && item.prepare_methods.length > 0 && (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Preparo
                                </span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {item.prepare_methods.map((method: any, index: number) => (
                                    <span
                                      key={index}
                                      className="text-xs px-2 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-gray-700"
                                    >
                                      {method.name}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {((item.extras && item.extras.length > 0) ||
                              (item.complements && item.complements.length > 0)) && (
                              <div className="mt-2">
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                  Adicionais
                                </span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {item.extras?.map((extra: any, index: number) => (
                                    <span
                                      key={`extra-${index}`}
                                      className="text-xs px-2 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-gray-700"
                                    >
                                      {extra.name} (+{formatCurrency(extra.price)})
                                    </span>
                                  ))}
                                  {item.complements?.map((comp: any, index: number) => (
                                    <span
                                      key={`comp-${index}`}
                                      className="text-xs px-2 py-0.5 rounded-md border border-[#E5E2DD] bg-white text-gray-700"
                                    >
                                      {comp.name} (+{formatCurrency(comp.price)})
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>

      {/* Add Item Modal */}
      <Dialog open={showAddItemModal} onOpenChange={setShowAddItemModal}>
        <DialogContent className="max-w-lg p-0 flex flex-col max-h-[80vh]">
          <div className="px-6 py-4 border-b border-[#E5E2DD] flex items-center justify-between flex-shrink-0">
            <h2 className="font-tomato text-lg font-bold text-gray-900">Adicionar item</h2>
            <button
              onClick={() => { setShowAddItemModal(false); setCatalogSearch(''); }}
              className="text-muted-foreground hover:text-gray-700 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="px-6 py-3 border-b border-[#E5E2DD]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                autoFocus
                autoComplete="off"
                onKeyDown={(e) => {
                  const text = e.key === 'Enter' ? scanCode(e.currentTarget.value) : null;
                  if (!text) return;
                  e.preventDefault();
                  setCatalogSearch('');
                  if (loadingCatalog || catalogGroups.length === 0 || isShopLoading) {
                    toast.error('Catálogo carregando. Bipe de novo em instantes.');
                    return;
                  }
                  const result = parseBarcode(text, scaleMode, scanItems);
                  if (result.kind !== 'error') setShowAddItemModal(false);
                  handleScanResult(result, text);
                }}
                placeholder="Buscar item ou bipar o código..."
                className="pl-9 h-9 text-sm rounded-md border-[#E5E2DD]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {loadingCatalog ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : (
              <div className="space-y-4">
                {catalogGroups.map((group: any) => {
                  const items = (group.attributes?.items || []).filter((item: any) =>
                    !catalogSearch ||
                    item.attributes?.name?.toLowerCase().includes(catalogSearch.toLowerCase())
                  );
                  if (items.length === 0) return null;

                  return (
                    <div key={group.id}>
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        {group.attributes?.name}
                      </h4>
                      <div className="space-y-1">
                        {items.map((item: any) => (
                          <button
                            key={item.id}
                            onClick={() => handleAddItemFromCatalog(item)}
                            className="w-full flex items-center justify-between p-3 rounded-md border border-[#E5E2DD] hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-3">
                              {item.attributes?.image_url && (
                                <img
                                  src={item.attributes.image_url}
                                  alt={item.attributes.name}
                                  className="w-10 h-10 object-contain rounded-md bg-[#F0EFEB]"
                                />
                              )}
                              <span className="text-sm font-medium text-gray-900">
                                {item.attributes?.name}
                              </span>
                            </div>
                            <span className="text-sm font-bold text-primary">
                              {formatCurrency(parseFloat(item.attributes?.price_with_discount || item.attributes?.price || '0'))}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Item Options Dialog (reutilizado do PDV) */}
      <ItemOptionsDialog
        item={optionsItem}
        open={!!optionsItem}
        initialWeight={scaleWeight}
        onCloseAutoFocus={editingItems ? scanner.focusInput : undefined}
        onClose={() => { setOptionsItem(null); setScaleWeight(undefined); }}
        onAddToCart={(options) => {
          if (optionsItem) {
            addItemDirectly(optionsItem, 1, { ...options, weightConfirmed: scaleWeight !== undefined });
            setOptionsItem(null);
            setScaleWeight(undefined);
          }
        }}
      />
    </Dialog>
  );
}
