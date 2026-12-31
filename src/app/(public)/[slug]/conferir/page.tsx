"use client"

import {
  CreditCard, Wallet, QrCode, Truck, ChevronDown, ChevronUp,
  Plus, Minus, X, CheckCircle2, Store, Clock, AlertTriangle, PauseCircle,
  ChevronLeft, ShoppingCart, Package, User, Phone, Tag, Loader2, Copy, ExternalLink, MessageSquare, CalendarClock, Scale
} from 'lucide-react'
import { SchedulePicker } from '@/components/scheduling/schedule-picker'
import { useSchedulingSlots } from '@/hooks/use-scheduling-slots'
import { describeSchedule, SCHEDULE_PRICE_NOTICE } from '@/lib/scheduling'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from "sonner"
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useCart } from '../cart/cart-context'
import { useParams, useRouter } from 'next/navigation'
import { useState, useEffect, useMemo, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { CreateOrderRequest, Order } from '@/types/order'
import { createOrder } from '@/services/order-service'
import { validateCoupon, ValidateCouponData } from '@/services/coupon-validate-service'
import { useShopBySlug } from '../use-slug'
import { getAvailability, resolveOrderType } from '@/lib/order-type-availability'
import { formatPrice } from '../format-price'
import { useShopStatusContext } from '@/contexts/ShopStatusContext'
import Image from 'next/image'
import favicon from "@/public/logo/favicon.svg"
import logoInlineBlack from "@/public/logo/logo-inline-black.svg"
import Link from 'next/link'
import PublicLoading from '@/components/public-loading'
import { KmDeliveryAddress, KmDeliveryState, emptyKmDeliveryState } from '@/components/map/km-delivery-address'
import { AddressNumberField } from '@/components/address-number-field'
import { hasAddressNumber, normalizeAddressNumber, splitStreetNumber } from '@/utils/address-number'
import { SplitPaymentPicker, type SplitValue } from '@/components/payments/split-payment-picker'
import { sortByPaymentOrder } from '@/lib/payment-order'
import { SPLIT_METHODS, ruleAdjustment, type SplitMethod } from '@/lib/split-payment'
import { orderApiUrl, orderPath } from '@/lib/order-token'
import { normalizeStorefrontDeliveryConfig, resolveDeliveryFee } from '@/lib/free-delivery'
import { kmLocationError } from '@/lib/pdv-customer-rules'
import { quoteFromFeeChange } from '@/services/geocoding-service'
import { saveKnownNeighborhood } from '@/hooks/use-known-neighborhood'
import { useClient } from '../client-context'
import {
  clearPrefillAddress,
  getPrefillAddress,
  groupChooserPath,
  isShopPausedAttributes,
  matchNeighborhoodByName,
  resolveStoreRoute,
  storePath,
} from '@/lib/store-path'

type DeliveryOption = 'delivery' | 'pickup'

function SuccessScreen({ iconColor, title, subtitle, steps, onComplete }: {
  iconColor: string
  title: string
  subtitle: string
  steps: { icon: React.ElementType; text: string }[]
  onComplete: () => void
}) {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const timers = [
      setTimeout(() => setStep(1), 400),
      setTimeout(() => setStep(2), 1200),
      setTimeout(() => setStep(3), 2000),
      setTimeout(onComplete, 3500),
    ]
    return () => timers.forEach(clearTimeout)
  }, [])

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col items-center justify-center px-6">
      <motion.div
        initial={{ scale: 0, rotate: -180 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 15, delay: 0.1 }}
        className="mb-8"
      >
        <div className={`w-24 h-24 rounded-full flex items-center justify-center ${iconColor}`}>
          <CheckCircle2 className="w-12 h-12 text-white" />
        </div>
      </motion.div>

      <motion.h1
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="font-tomato text-2xl sm:text-3xl font-bold text-[#1B1B1B] text-center mb-2"
      >
        {title}
      </motion.h1>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
        className="text-gray-500 text-center mb-10"
      >
        {subtitle}
      </motion.p>

      <div className="flex flex-col gap-4 w-full max-w-xs">
        {steps.map((s, i) => {
          const Icon = s.icon
          const isActive = step >= i
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: isActive ? 1 : 0.3, x: isActive ? 0 : -20 }}
              transition={{ delay: 0.4 + i * 0.3, duration: 0.4 }}
              className="flex items-center gap-3"
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors duration-300 ${
                isActive ? "bg-[#1B1B1B] text-white" : "bg-gray-100 text-gray-400"
              }`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className={`text-sm font-medium transition-colors duration-300 ${
                isActive ? "text-[#1B1B1B]" : "text-gray-400"
              }`}>
                {s.text}
              </span>
              {isActive && i < steps.length - 1 && (
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="ml-auto">
                  <CheckCircle2 className="w-4 h-4 text-primary" />
                </motion.div>
              )}
            </motion.div>
          )
        })}
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6 }}
        className="w-full max-w-xs mt-8"
      >
        <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: "0%" }}
            animate={{ width: "100%" }}
            transition={{ duration: 3, ease: "easeInOut" }}
            className="h-full bg-primary rounded-full"
          />
        </div>
      </motion.div>
    </div>
  )
}

function OrderSuccessScreen({ onComplete, scheduledLabel }: { onComplete: () => void; scheduledLabel?: string }) {
  return (
    <SuccessScreen
      iconColor="bg-[#7ED957]"
      title={scheduledLabel ? "Pedido agendado!" : "Pedido realizado!"}
      subtitle={scheduledLabel ? `Agendado para ${scheduledLabel}` : "Tudo certo, estamos cuidando de tudo pra você"}
      steps={scheduledLabel ? [
        { icon: Clock, text: "Pedido agendado!" },
        { icon: CheckCircle2, text: "A loja vai confirmar seu pedido" },
        { icon: Truck, text: "O preço pode mudar até o dia da entrega" },
      ] : [
        { icon: Package, text: "Preparando seu pedido..." },
        { icon: CheckCircle2, text: "Pedido confirmado!" },
        { icon: Truck, text: "Acompanhe em tempo real" },
      ]}
      onComplete={onComplete}
    />
  )
}

function PixSuccessScreen({ onComplete }: { onComplete: () => void }) {
  return (
    <SuccessScreen
      iconColor="bg-[#7ED957]"
      title="Pagamento confirmado!"
      subtitle="PIX recebido, seu pedido está sendo processado"
      steps={[
        { icon: QrCode, text: "Pagamento PIX recebido!" },
        { icon: CheckCircle2, text: "Pedido confirmado!" },
        { icon: Truck, text: "Acompanhe em tempo real" },
      ]}
      onComplete={onComplete}
    />
  )
}
function PixPaymentScreen({ pixCode, expiresAt, orderId, orderToken, catalogHref, orderDetailHref, onPaymentConfirmed }: {
  orderToken?: string | null
  pixCode: string
  expiresAt: string | null
  orderId: string
  catalogHref: string
  orderDetailHref: string
  onPaymentConfirmed: () => void
}) {
  const router = useRouter()
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(pixCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const expiresDate = expiresAt ? new Date(expiresAt) : null
  const expiresLabel = expiresDate
    ? expiresDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null

  const navigateToTracking = () => {
    try { sessionStorage.removeItem('pix_pending') } catch {}
    router.push(orderPath(orderDetailHref, orderToken))
  }

  // Polling: redireciona automaticamente quando pagamento for confirmado
  useEffect(() => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
    const check = async () => {
      try {
        const res = await fetch(orderApiUrl(baseUrl, orderId, orderToken), {
          headers: { 'ngrok-skip-browser-warning': 'true' }
        })
        if (!res.ok) return
        const json = await res.json()
        const attrs = (json?.data ?? json)?.attributes
        if (attrs?.paid_at) {
          try { sessionStorage.removeItem('pix_pending') } catch {}
          onPaymentConfirmed()
        }
      } catch {}
    }
    const interval = setInterval(check, 5000)
    return () => clearInterval(interval)
  }, [orderId, router])

  return (
    <div className="min-h-screen bg-[#FAF9F7] flex flex-col items-center justify-center px-4">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-md"
      >
        <div className="bg-white rounded-xl border border-[#E5E2DD] overflow-hidden shadow-sm">
          {/* Header */}
          <div className="px-6 py-5 border-b border-[#E5E2DD] text-center">
            <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3">
              <QrCode className="w-7 h-7 text-primary" />
            </div>
            <h2 className="font-tomato text-xl font-bold text-gray-900">Pague via PIX</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Pedido <span className="font-semibold text-gray-900">#{orderId}</span> criado com sucesso
            </p>
            {expiresLabel && (
              <div className="inline-flex items-center gap-1.5 mt-2 text-xs text-amber-600 border-amber-200 rounded-md px-2.5 py-1">
                <Clock className="w-3 h-3" />
                Expira às {expiresLabel}
              </div>
            )}
          </div>

          {/* QR Code + código copia e cola */}
          <div className="px-6 py-5 space-y-4">
            <div className="flex justify-center p-4 bg-[#FAF9F7] border border-[#E5E2DD] rounded-md">
              <QRCodeSVG value={pixCode} size={180} level="M" />
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                PIX Copia e Cola
              </p>
              <div className="bg-[#FAF9F7] border border-[#E5E2DD] rounded-md p-3">
                <p className="text-xs font-mono text-gray-700 break-all leading-relaxed select-all">
                  {pixCode}
                </p>
              </div>
            </div>

            <Button
              onClick={handleCopy}
              className="w-full rounded-md gap-2"
              variant={copied ? "outline" : "default"}
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-green-600" />
                  <span className="text-green-600">Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copiar código PIX
                </>
              )}
            </Button>

            <p className="text-xs text-center text-muted-foreground">
              Escaneie o QR Code ou use <strong>PIX Copia e Cola</strong> no app do seu banco.
              Seu pedido será confirmado automaticamente após o pagamento.
            </p>
          </div>

          {/* Footer */}
          <div className="px-6 pb-5 space-y-2">
            <Button
              onClick={navigateToTracking}
              variant="outline"
              className="w-full rounded-md gap-2 border-[#E5E2DD] cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              Acompanhar pedido
            </Button>
            <Button
              onClick={() => { try { sessionStorage.removeItem('pix_pending') } catch {}; router.push(catalogHref) }}
              variant="ghost"
              className="w-full rounded-md text-muted-foreground hover:text-gray-900 cursor-pointer"
            >
              Voltar ao catálogo
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

type PaymentMethod = 'credit' | 'debit' | 'manual_pix' | 'asaas_pix' | 'cash' | 'food_voucher' | 'store_credit'

interface CartItemWithExtras {
  id: string
  cartId: string
  name: string
  price: number
  priceWithDiscount?: number
  quantity: number
  weight?: number
  itemType?: string
  image?: string
  extras?: Array<{ id: string; name: string; price: number }>
  prepareMethods?: Array<{ id: string; name: string }>
  steps?: Array<{ id: string; name: string; selectedOption?: { id: string; name: string } }>
  complements?: Array<{ groupName: string; options: Array<{ id: string; name: string; price: number }> }>
  selectedExtras?: string[]
  selectedMethods?: string[]
  selectedOptions?: Record<string, string>
  selectedSharedComplements?: string[]
  observation?: string
  totalPrice: number
}

const PAYMENT_LABELS: Record<PaymentMethod, { label: string; icon: React.ReactNode }> = {
  credit: { label: 'Crédito', icon: <CreditCard className="h-4 w-4" /> },
  debit: { label: 'Débito', icon: <CreditCard className="h-4 w-4" /> },
  manual_pix: { label: 'PIX', icon: <QrCode className="h-4 w-4" /> },
  asaas_pix: { label: 'PIX', icon: <QrCode className="h-4 w-4" /> },
  cash: { label: 'Dinheiro', icon: <Wallet className="h-4 w-4" /> },
  food_voucher: { label: 'Vale alimentação / refeição', icon: <Wallet className="h-4 w-4" /> },
  store_credit: { label: 'Fiado (a receber)', icon: <Wallet className="h-4 w-4" /> },
}

export default function CheckoutPage() {
  const router = useRouter()
  const params = useParams()
  const groupSlugParam = typeof params?.slug === 'string' ? params.slug : ''
  const shopSlugParam = typeof params?.shopSlug === 'string' ? params.shopSlug : undefined
  const { client } = useClient()
  const { isOpen: isShopOpen, isPaused: contextPaused, loading: shopStatusLoading, checkStatus } = useShopStatusContext()

  const { data: shopData, isLoading: isLoadingShop } = useShopBySlug(groupSlugParam, shopSlugParam)
  const shopQueryKey = shopSlugParam ? ['shop', groupSlugParam, shopSlugParam] : ['shop', groupSlugParam]
  const shopAttrs = (shopData?.data?.attributes ?? null) as any
  const route = resolveStoreRoute(params as any, shopAttrs)
  const catalogHref = storePath(route.groupSlug, route.shopSlug, route.isMultiShop)
  const orderDetailPath = (orderId: string | number) =>
    storePath(route.groupSlug, route.shopSlug, route.isMultiShop, `meus-pedidos/${orderId}`)
  const isShopPaused = contextPaused || isShopPausedAttributes(shopAttrs)
  const publishedShopsCount = Number(
    shopAttrs?.published_shops_count ?? shopAttrs?.group?.published_shops_count ?? 1
  )
  const queryClient = useQueryClient()

  const { items, totalPrice, removeItem, updateItemQuantity, clearCart } = useCart()

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('credit')
  const [deliveryOption, setDeliveryOption] = useState<DeliveryOption>('delivery')
  // Agendamento: "agora" ou data/horário escolhido (os horários vêm da API, já dentro do funcionamento da loja)
  const [scheduleMode, setScheduleMode] = useState<'now' | 'scheduled'>('now')
  const [scheduledFor, setScheduledFor] = useState<string | null>(null)
  const [scheduledLabel, setScheduledLabel] = useState('')
  const { data: schedulingSlots } = useSchedulingSlots({
    shopId: shopData?.data?.id,
    withdrawal: deliveryOption === 'pickup',
  })
  const canSchedule = !!schedulingSlots?.allowed && schedulingSlots.days.length > 0
  const scheduleActive = canSchedule && scheduleMode === 'scheduled'

  // Loja fechada e com agendamento: o pedido só pode ser agendado. Sem agendamento disponível, volta ao normal.
  useEffect(() => {
    if (!canSchedule) {
      setScheduleMode('now')
      setScheduledFor(null)
    } else if (!isShopOpen && !shopStatusLoading) {
      setScheduleMode('scheduled')
    }
  }, [canSchedule, isShopOpen, shopStatusLoading])
  const [address, setAddress] = useState('')
  // Número em campo próprio ("S/N" = sem número), igual ao PDV
  const [addressNumber, setAddressNumber] = useState('')
  const [complement, setComplement] = useState('')
  const [reference, setReference] = useState('')
  const [changeFor, setChangeFor] = useState('')
  // Pagamento dividido em 2 formas (só aparece se a loja liga a opção)
  const [split, setSplit] = useState<SplitValue>({ active: false, payments: null, adjustment: 0 })
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [cartItems, setCartItems] = useState<CartItemWithExtras[]>([])
  const [isExpanded, setIsExpanded] = useState<Record<string, boolean>>({})
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string>('')
  const [unmatchedNeighborhoodHint, setUnmatchedNeighborhoodHint] = useState<string | null>(null)
  const [kmDelivery, setKmDelivery] = useState<KmDeliveryState>(emptyKmDeliveryState)
  const chooserPrefillAppliedRef = useRef<string | null>(null)
  const [order, setOrder] = useState<Order | null>(null)
  const [observation, setObservation] = useState('')
  const [deliveryObservation, setDeliveryObservation] = useState('')
  const [guestName, setGuestName] = useState(() => {
    if (typeof window === 'undefined') return ''
    try {
      const info = JSON.parse(localStorage.getItem('customer_info') || '{}')
      return info.name || ''
    } catch { return '' }
  })
  const [guestPhone, setGuestPhone] = useState(() => {
    if (typeof window === 'undefined') return ''
    try {
      const info = JSON.parse(localStorage.getItem('customer_info') || '{}')
      const phone = info.phone || ''
      if (!phone) return ''
      const d = phone.replace(/\D/g, '')
      if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
      if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`
      return phone
    } catch { return '' }
  })
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<ValidateCouponData | null>(null)
  const [couponError, setCouponError] = useState('')
  const [couponLoading, setCouponLoading] = useState(false)
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [orderCompleted, setOrderCompleted] = useState(false)
  const [pixData, setPixData] = useState<{ code: string; expiresAt: string | null; orderId: string; orderToken?: string | null } | null>(null)
  const [pixPaidOrderPath, setPixPaidOrderPath] = useState<string | null>(null)

  // Restaurar pixData do sessionStorage em caso de refresh na tela de PIX
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('pix_pending')
      if (saved) setPixData(JSON.parse(saved))
    } catch {
      try { sessionStorage.removeItem('pix_pending') } catch {}
    }
  }, [])

  const phoneValidationRegex = /^\(\d{2}\) \d{4,5}-\d{4}$/

  const handlePhoneChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    let numericValue = event.target.value.replace(/\D/g, '');

    numericValue = numericValue.slice(0, 11);

    let formattedValue = numericValue;

    if (numericValue.length <= 10) {
      formattedValue = numericValue.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (_, d1, d2, d3) => {
        return d2 ? `(${d1}) ${d2}${d3 ? `-${d3}` : ''}` : `(${d1}`;
      });
    } else {
      formattedValue = numericValue.replace(/(\d{2})(\d{5})(\d{0,4})/, (_, d1, d2, d3) => {
        return `(${d1}) ${d2}${d3 ? `-${d3}` : ''}`;
      });
    }

    setGuestPhone(formattedValue);
  };

  const shopDeliveryConfig = shopData?.data?.attributes?.shop_delivery_config?.data?.attributes || null
  const shopPaymentConfig = shopData?.data?.attributes?.shop_payment_config?.data?.attributes || null
  const acceptsDelivery = shopDeliveryConfig?.accepts_delivery
  const acceptsPickup = shopDeliveryConfig?.accepts_pickup
  const orderTypeAvailability = useMemo(
    () => getAvailability({ accepts_delivery: acceptsDelivery, accepts_pickup: acceptsPickup }),
    [acceptsDelivery, acceptsPickup]
  )
  // O lojista pode desligar entrega ou retirada; se a escolhida sumir, a tela passa para a outra.
  useEffect(() => {
    setDeliveryOption(current => resolveOrderType(current, orderTypeAvailability))
  }, [orderTypeAvailability])
  const shop = shopData
  const isKmDelivery = shopDeliveryConfig?.delivery_fee_kind === 'per_km'

  // Recalcular desconto do cupom quando totalPrice mudar
  useEffect(() => {
    if (!appliedCoupon) return
    let discount = 0
    if (appliedCoupon.discount_type === 'fixed_value') {
      discount = Math.min(parseFloat(appliedCoupon.value), totalPrice)
    } else {
      discount = totalPrice * (parseFloat(appliedCoupon.value) / 100)
    }
    setCouponDiscount(discount)
  }, [totalPrice, appliedCoupon])

  // Verificar se há métodos de pagamento disponíveis
  // asaas_pix e manual_pix são mutuamente exclusivos: asaas_pix tem prioridade
  const availablePaymentMethods = shopPaymentConfig
    ? sortByPaymentOrder(Object.entries(PAYMENT_LABELS) as [PaymentMethod, any][], shopPaymentConfig.payment_methods_order, ([method]) => method).filter(([method]) => {
        // Pix online é cobrado na criação pelo preço de hoje; o agendado tem o preço refeito na liberação
        if (method === 'asaas_pix') return shopPaymentConfig.asaas_pix && !scheduleActive
        if (method === 'manual_pix') return !shopPaymentConfig.asaas_pix && shopPaymentConfig.manual_pix
        return shopPaymentConfig[method as keyof typeof shopPaymentConfig]
      })
    : []
  const noPaymentMethods = shopPaymentConfig && availablePaymentMethods.length === 0
  // Fiado e PIX automático ficam de fora da divisão
  const splitMethods = availablePaymentMethods
    .filter(([m]) => (SPLIT_METHODS as readonly string[]).includes(m))
    .map(([m, cfg]) => ({ key: m as SplitMethod, label: cfg.label as string }))

  // Auto-selecionar o primeiro método de pagamento disponível (o primeiro da ordem do lojista)
  // até o cliente escolher um por conta própria
  const paymentChosenByUser = useRef(false)
  useEffect(() => {
    if (availablePaymentMethods.length > 0) {
      const currentAvailable = availablePaymentMethods.find(([m]) => m === paymentMethod)
      if (!currentAvailable || !paymentChosenByUser.current) {
        setPaymentMethod(availablePaymentMethods[0][0])
      }
    }
  }, [shopPaymentConfig, scheduleActive])

  // Pré-preencher dados básicos do cliente logado (se ainda não preenchido)
  useEffect(() => {
    if (!client) return
    if (client.name) setGuestName((prev: string) => prev || client.name)
    if (client.cellphone) {
      setGuestPhone((prev: string) => {
        if (prev) return prev
        const d = client.cellphone.replace(/\D/g, '')
        if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
        if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
        return client.cellphone
      })
    }
  }, [client])

  // Pré-preencher endereço escolhido na tela de escolha de loja (sem exigir cadastro!)
  const shopIdForPrefill = shopData?.data?.id
  useEffect(() => {
    if (!shopIdForPrefill || !route.groupSlug) return
    const prefillScopeKey = `${route.groupSlug}:${shopIdForPrefill}`
    if (chooserPrefillAppliedRef.current === prefillScopeKey) return

    const prefill = getPrefillAddress(route.groupSlug)
    chooserPrefillAppliedRef.current = prefillScopeKey
    if (!prefill) return

    const rawStreet = prefill.road || prefill.street || prefill.label
    const parsed = splitStreetNumber(rawStreet, prefill.house_number || '')

    if (isKmDelivery) {
      setKmDelivery(prev =>
        prev.address || prev.latitude !== null
          ? prev
          : {
              ...emptyKmDeliveryState,
              step: 'done',
              address: parsed.street || prefill.label,
              number: parsed.number || '',
              neighborhood: prefill.neighborhood || '',
              latitude: prefill.latitude,
              longitude: prefill.longitude,
            }
      )
      return
    }

    if (parsed.street) setAddress(prev => prev || parsed.street)
    if (parsed.number) setAddressNumber(prev => prev || parsed.number)

    if (shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood') {
      const branchNeighborhoods = (shopDeliveryConfig.shop_delivery_neighborhoods?.data ?? []).map(
        (nb: any) => ({ id: String(nb.id), name: String(nb.attributes?.name ?? '') })
      )
      const matched = matchNeighborhoodByName(prefill.neighborhood, branchNeighborhoods)
      if (matched) {
        setSelectedNeighborhood(prev => prev || matched.id)
        setUnmatchedNeighborhoodHint(null)
      } else if (prefill.neighborhood) {
        setUnmatchedNeighborhoodHint(prefill.neighborhood)
      }
    } else if (prefill.neighborhood) {
      setSelectedNeighborhood(prev => prev || prefill.neighborhood || '')
    }
  }, [shopIdForPrefill, route.groupSlug, isKmDelivery, shopDeliveryConfig])

  // Pré-preencher o endereço do cliente (caderno de endereços do grupo inteiro, reaproveitado entre filiais)
  // Telefone digitado (ou lembrado do último pedido): ao completar, traz nome e endereço já salvos
  const phoneForPrefill = guestPhone.replace(/\D/g, '')
  useEffect(() => {
    if (!shopIdForPrefill) return
    const phone = phoneForPrefill
    if (!phone || phone.length < 10) return

    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
    fetch(`${baseUrl}/customers/orders/last_order_info?phone=${phone}&shop_id=${shopIdForPrefill}`, {
      headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' }
    })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (!data) return
        if (data.customer_name) setGuestName((prev: string) => prev || data.customer_name)
        if (data.address) {
          if (data.address.address) {
            // endereços antigos guardavam "Rua, 123" inteiro na rua
            const split = splitStreetNumber(data.address.address, data.address.number)
            setAddress(prev => prev || split.street)
            if (split.number) setAddressNumber(prev => prev || split.number)
          }
          if (data.address.complement) setComplement(prev => prev || data.address.complement)
          if (data.address.reference) setReference(prev => prev || data.address.reference)

          if (shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood') {
            const branchNeighborhoods = (shopDeliveryConfig.shop_delivery_neighborhoods?.data ?? []).map(
              (nb: any) => ({ id: String(nb.id), name: String(nb.attributes?.name ?? '') })
            )
            const directMatchId = data.address.shop_delivery_neighborhood_id
              ? String(data.address.shop_delivery_neighborhood_id)
              : null
            const existsInBranch = directMatchId
              ? branchNeighborhoods.some((nb: { id: string }) => nb.id === directMatchId)
              : false

            if (existsInBranch && directMatchId) {
              setSelectedNeighborhood(prev => prev || directMatchId)
              saveKnownNeighborhood(shopIdForPrefill, directMatchId)
              setUnmatchedNeighborhoodHint(null)
            } else {
              const matchedByName = matchNeighborhoodByName(data.address.neighborhood, branchNeighborhoods)
              if (matchedByName) {
                setSelectedNeighborhood(prev => prev || matchedByName.id)
                saveKnownNeighborhood(shopIdForPrefill, matchedByName.id)
                setUnmatchedNeighborhoodHint(null)
              } else if (data.address.neighborhood) {
                setUnmatchedNeighborhoodHint(data.address.neighborhood)
              }
            }
          } else if (data.address.neighborhood) {
            setSelectedNeighborhood(prev => prev || data.address.neighborhood)
          }

          // Cliente recorrente já tem uma localização confirmada: reaproveita o pin
          // em vez de obrigar a refazer a busca no mapa. Se ele já começou a preencher, não mexe:
          // texto de um lugar com o ponto de outro cobraria a taxa errada.
          const saved = splitStreetNumber(data.address.address, data.address.number)
          if (data.address.latitude && data.address.longitude && saved.street) {
            setKmDelivery(prev => prev.address || prev.latitude !== null ? prev : {
              ...emptyKmDeliveryState,
              step: 'done',
              address: saved.street,
              number: saved.number,
              neighborhood: data.address.neighborhood || '',
              complement: data.address.complement || '',
              reference: data.address.reference || '',
              latitude: Number(data.address.latitude),
              longitude: Number(data.address.longitude),
            })
          }
        }
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopIdForPrefill, phoneForPrefill, shopDeliveryConfig])

  // Set de IDs realmente disponíveis (ativo + grupo ativo + dia da semana)
  const availableItemIds = useMemo(() => {
    const ids = new Set<string>()
    if (!shopData) return ids
    const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
    const todayDayKey = `${dayKeys[new Date().getDay()]}_active`
    const groups = shopData.data?.attributes?.catalog_groups
    const groupList = Array.isArray(groups) ? groups : (groups?.data ?? [])
    groupList.forEach((g: any) => {
      if (g.attributes?.active === false) return
      const gItems = Array.isArray(g.attributes?.items) ? g.attributes.items : (g.attributes?.items?.data ?? [])
      gItems.forEach((i: any) => {
        const item = i.data ?? i
        if (!item?.id) return
        const attrs = item.attributes ?? item
        if (attrs.active === false) return
        if (attrs[todayDayKey] === false) return
        ids.add(String(item.id))
      })
    })
    return ids
  }, [shopData])

  useEffect(() => {
    // Filtrar itens sem attributes (excluídos) ou indisponíveis (desativado/dia da semana)
    const validItems: any[] = []
    const removedNames: string[] = []

    items.forEach((item: any) => {
      if (!item.attributes) {
        removedNames.push(item.id)
        removeItem(item.cartId || item.id)
        return
      }
      if (availableItemIds.size > 0 && !availableItemIds.has(String(item.id))) {
        removedNames.push(item.attributes.name)
        removeItem(item.cartId || item.id)
        return
      }
      validItems.push(item)
    })

    if (removedNames.length > 0) {
      toast.error(
        removedNames.length === 1
          ? `O item "${removedNames[0]}" não está disponível no momento e foi removido do carrinho.`
          : `${removedNames.length} itens não estão disponíveis no momento e foram removidos do carrinho.`
      )
    }

    const mappedItems = validItems.map((item: any) => ({
      id: item.id,
      cartId: item.cartId || item.id,
      name: item.attributes.name,
      price: item.attributes.price,
      priceWithDiscount: item.attributes.price_with_discount || undefined,
      quantity: item.quantity,
      weight: item.weight,
      itemType: item.attributes.item_type,
      image: item.attributes.image_url || '',
      extras: item.selectedExtras?.map((extraId: string) => {
        const extra = item.attributes.extra.data.find((e: any) => e.id === extraId)
        return extra ? { id: extra.id, name: extra.attributes.name, price: parseFloat(extra.attributes.price) } : null
      }).filter(Boolean) || [],
      prepareMethods: item.selectedMethods?.map((methodId: string) => {
        const method = item.attributes.prepare_method.data.find((m: any) => m.id === methodId)
        return method ? { id: method.id, name: method.attributes.name } : null
      }).filter(Boolean) || [],
      steps: item.attributes.steps.data.map((step: any) => {
        const selectedOptionId = item.selectedOptions?.[step.id]
        const selectedOption = selectedOptionId ? step.attributes.options.data.find((o: any) => o.id === selectedOptionId) : null
        return {
          id: step.id,
          name: step.attributes.name,
          selectedOption: selectedOption ? { id: selectedOption.id, name: selectedOption.attributes.name } : undefined
        }
      }),
      complements: (() => {
        const selectedIds = new Set((item.selectedSharedComplements || []).map(String))
        if (selectedIds.size === 0) return []
        const groups: Array<{ groupName: string; options: Array<{ id: string; name: string; price: number }> }> = []
        item.attributes.shared_complements?.data?.forEach((group: any) => {
          const matched = group.attributes.options
            .filter((o: any) => selectedIds.has(String(o.id)))
            .map((o: any) => ({ id: String(o.id), name: o.name, price: Number(o.price) }))
          if (matched.length > 0) {
            groups.push({ groupName: group.attributes.name, options: matched })
          }
        })
        return groups
      })(),
      selectedExtras: item.selectedExtras || [],
      selectedMethods: item.selectedMethods || [],
      selectedOptions: item.selectedOptions || {},
      selectedSharedComplements: item.selectedSharedComplements || [],
      observation: item.observation,
      totalPrice: item.totalPrice,
    }))
    setCartItems(mappedItems)
    setIsLoading(false)
  }, [items, availableItemIds])



  const freshCatalogItemsById = useMemo(() => {
    const map = new Map<string, any>()
    if (!shopData) return map
    const groups = shopData.data?.attributes?.catalog_groups
    const groupList = Array.isArray(groups) ? groups : (groups?.data ?? [])
    groupList.forEach((g: any) => {
      const gItems = Array.isArray(g.attributes?.items) ? g.attributes.items : (g.attributes?.items?.data ?? [])
      gItems.forEach((i: any) => {
        const node = i.data ?? i
        if (node?.id) map.set(String(node.id), node.attributes ?? node)
      })
    })
    return map
  }, [shopData])

  const normalizedDeliveryConfig = useMemo(
    () => normalizeStorefrontDeliveryConfig(shopDeliveryConfig),
    [shopDeliveryConfig]
  )

  const cartCatalogItemIds = useMemo(
    () => Array.from(new Set(cartItems.map((i) => String(i.id)))),
    [cartItems]
  )

  const cartFreeDeliveryRules = useMemo(
    () =>
      cartItems.map((i) => {
        const fresh = freshCatalogItemsById.get(String(i.id))
        if (fresh) return fresh
        const raw = (items as any[]).find((entry) => String(entry.id) === String(i.id))
        return raw?.attributes ?? { name: i.name }
      }),
    [cartItems, freshCatalogItemsById, items]
  )

  const deliveryResolution = useMemo(
    () =>
      resolveDeliveryFee({
        config: normalizedDeliveryConfig,
        items: cartFreeDeliveryRules,
        itemsTotal: totalPrice,
        neighborhoodId: selectedNeighborhood,
        quoteAmount: kmDelivery.quote?.amount ?? null,
        quoteTierAmount: kmDelivery.quote?.tier?.amount ?? null,
        quoteDistanceKm: kmDelivery.quote?.distance_km ?? null,
        quoteTierFreeMinimum: kmDelivery.quote?.tier?.min_value_free_delivery,
      }),
    [normalizedDeliveryConfig, cartFreeDeliveryRules, totalPrice, selectedNeighborhood, kmDelivery.quote]
  )

  const calculateDeliveryFee = () => {
    if (deliveryOption !== 'delivery') return 0
    // Por km vale a taxa que o servidor calculou para este ponto. Nas outras é só informativo:
    // o backend recalcula na criação do pedido.
    return isKmDelivery ? kmDelivery.quote?.amount ?? 0 : deliveryResolution.fee
  }

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return
    setCouponLoading(true)
    setCouponError('')
    try {
      const response = await validateCoupon(couponCode.trim(), Number(shop?.data.id))
      const couponData = response.data.attributes
      const minOrder = parseFloat(couponData.minimum_order_value) || 0
      if (minOrder > 0 && totalPrice < minOrder) {
        setCouponError(`Valor mínimo do pedido: R$ ${minOrder.toFixed(2).replace('.', ',')}`)
        setCouponLoading(false)
        return
      }
      let discount = 0
      if (couponData.discount_type === 'fixed_value') {
        discount = Math.min(parseFloat(couponData.value), totalPrice)
      } else {
        discount = totalPrice * (parseFloat(couponData.value) / 100)
      }
      setAppliedCoupon(couponData)
      setCouponDiscount(discount)
      toast.success('Cupom aplicado!')
    } catch (error: any) {
      const msg = error.response?.data?.error || 'Cupom inválido'
      setCouponError(msg)
    } finally {
      setCouponLoading(false)
    }
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null)
    setCouponDiscount(0)
    setCouponCode('')
    setCouponError('')
  }

  const calculatePaymentAdjustment = (): number => {
    if (!shopPaymentConfig) return 0
    const attrKey = (paymentMethod === 'manual_pix' || paymentMethod === 'asaas_pix') ? paymentMethod : paymentMethod
    const adjType = shopPaymentConfig[`${attrKey}_adjustment_type` as keyof typeof shopPaymentConfig] as string
    if (!adjType || adjType === 'none') return 0
    const adjValue = parseFloat(String(shopPaymentConfig[`${attrKey}_adjustment_value` as keyof typeof shopPaymentConfig] || '0'))
    const valType = shopPaymentConfig[`${attrKey}_value_type` as keyof typeof shopPaymentConfig] as string
    if (adjValue <= 0) return 0
    const amount = valType === 'percentage' ? totalPrice * (adjValue / 100) : adjValue
    return adjType === 'discount' ? -amount : amount
  }

  // Dividido: cada forma leva o acréscimo/desconto dela sobre a sua parte (só depois de fechar as 2 partes)
  const paymentAdjustment = split.active ? (split.payments ? split.adjustment : 0) : calculatePaymentAdjustment()
  const splitAdjustFor = (method: SplitMethod, amount: number) => {
    if (!shopPaymentConfig) return 0
    const cfg = shopPaymentConfig as unknown as Record<string, unknown>
    const base = (totalPrice || 0) + (calculateDeliveryFee() || 0) - (couponDiscount || 0) + pickupAdjustment
    return ruleAdjustment(
      { type: cfg[`${method}_adjustment_type`] as string, value: cfg[`${method}_adjustment_value`] as string, valueType: cfg[`${method}_value_type`] as string },
      totalPrice || 0,
      amount,
      base,
    )
  }

  const pickupAdjustment = deliveryOption !== 'pickup' || !shopDeliveryConfig ? 0 : ruleAdjustment(
    { type: shopDeliveryConfig.pickup_adjustment_type as string, value: shopDeliveryConfig.pickup_adjustment_value as string, valueType: shopDeliveryConfig.pickup_value_type as string },
    totalPrice || 0,
  )

  const getPaymentAdjustmentBadge = (method: PaymentMethod): { label: string; color: string } | null => {
    if (!shopPaymentConfig) return null
    const attrKey = method
    const adjType = shopPaymentConfig[`${attrKey}_adjustment_type` as keyof typeof shopPaymentConfig] as string
    if (!adjType || adjType === 'none') return null
    const adjValue = parseFloat(String(shopPaymentConfig[`${attrKey}_adjustment_value` as keyof typeof shopPaymentConfig] || '0'))
    const valType = shopPaymentConfig[`${attrKey}_value_type` as keyof typeof shopPaymentConfig] as string
    if (adjValue <= 0) return null
    const sign = adjType === 'discount' ? '-' : '+'
    const suffix = valType === 'percentage' ? '%' : ''
    const display = valType === 'percentage' ? adjValue : adjValue.toFixed(2).replace('.', ',')
    return {
      label: `${sign}${display}${suffix}`,
      color: adjType === 'discount' ? 'text-green-600 bg-green-50' : 'text-orange-600 bg-orange-50'
    }
  }

  const calculateTotal = () => {
    const total = (totalPrice || 0) + (calculateDeliveryFee() || 0) - (couponDiscount || 0) + (paymentAdjustment || 0) + pickupAdjustment
    return isNaN(total) ? 0 : Math.max(total, 0)
  }

  const cashDueForChange = (() => {
    if (!split.active) {
      return paymentMethod === 'cash' ? Math.round(calculateTotal() * 100) / 100 : null
    }
    const cashPart = split.payments?.find((p) => p.payment_method === 'cash')
    if (!cashPart) return null
    return Math.max(Math.round((cashPart.amount + splitAdjustFor('cash', cashPart.amount)) * 100) / 100, 0)
  })()

  const handleSubmitOrder = async () => {
    if (isShopPaused) {
      toast.error('Esta loja está pausada no momento e não está recebendo novos pedidos.')
      return
    }

    if (scheduleActive) {
      // Agendado pode ser feito com a loja fechada: vale o horário escolhido (a API confere de novo)
      if (!scheduledFor) {
        toast.error('Escolha o dia e o horário do agendamento.')
        return
      }
    } else {
      // Re-validar status da loja
      await checkStatus()
      if (!isShopOpen || shopStatusLoading) {
        toast.error('A loja está fechada no momento.')
        return
      }
    }

    if (noPaymentMethods) {
      toast.error('Nenhum método de pagamento disponível.')
      return
    }

    if (!orderTypeAvailability[deliveryOption]) {
      toast.error(`A loja não está aceitando ${deliveryOption === 'delivery' ? 'entrega' : 'retirada'} no momento.`)
      queryClient.invalidateQueries({ queryKey: shopQueryKey })
      return
    }

    const minOrderValue = Number(shopDeliveryConfig?.minimum_order_value) || 0
    const effectiveOrderValue = (totalPrice || 0) - (couponDiscount || 0) + (paymentAdjustment || 0)
    if (deliveryOption === 'delivery' && effectiveOrderValue < minOrderValue) {
      toast.error(`Valor mínimo para entrega: R$ ${minOrderValue.toFixed(2).replace('.', ',')}`)
      return
    }

    // Validação campo a campo
    const errors: Record<string, string> = {}
    const trimmedName = guestName.trim()
    if (!trimmedName) {
      errors.guestName = 'Nome é obrigatório'
    } else if (trimmedName.length < 3) {
      errors.guestName = 'Nome deve ter pelo menos 3 caracteres'
    }
    const phoneDigits = guestPhone.replace(/\D/g, '')
    if (!phoneDigits) {
      errors.guestPhone = 'Telefone é obrigatório'
    } else if (phoneDigits.length < 10) {
      errors.guestPhone = 'Telefone deve ter DDD + número (min 10 dígitos)'
    } else if (phoneDigits.length > 11) {
      errors.guestPhone = 'Telefone inválido'
    }
    if (deliveryOption === 'delivery') {
      if (isKmDelivery) {
        if (!kmDelivery.address.trim()) errors.address = 'Endereço é obrigatório'
        if (!kmDelivery.number.trim()) errors.number = 'Número é obrigatório'
        if (!kmDelivery.neighborhood.trim()) errors.neighborhood = 'Bairro é obrigatório'
        const locationError = kmLocationError({
          ...kmDelivery,
          hasQuote: !!kmDelivery.quote && !kmDelivery.isCalculating,
          confirmed: kmDelivery.step === 'done',
        })
        if (locationError) errors.address = locationError
      } else {
        if (!address.trim()) errors.address = 'Rua é obrigatória'
        if (!hasAddressNumber(addressNumber)) errors.number = 'Informe o número ou marque S/N'
        if (shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood' && !selectedNeighborhood) {
          errors.neighborhood = 'Selecione um bairro'
        } else if (!selectedNeighborhood.trim()) {
          errors.neighborhood = 'Bairro é obrigatório'
        }
      }
    }
    if (split.active && !split.payments) {
      errors.payment = 'Conclua a divisão do pagamento (escolha as 2 formas e os valores)'
    }
    const parsedChangeFor = changeFor.trim() ? parseFloat(changeFor.replace(',', '.')) : NaN
    if (cashDueForChange !== null && changeFor.trim()) {
      if (!Number.isFinite(parsedChangeFor) || parsedChangeFor < cashDueForChange) {
        errors.changeFor = `O troco deve ser maior ou igual a ${formatPrice(cashDueForChange)}`
      }
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      const firstError = Object.values(errors)[0]
      toast.error(firstError)
      return
    }
    setFieldErrors({})

    setIsSubmitting(true)

    let neighborhoodName = selectedNeighborhood
    let neighborhoodId = null

    if (shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood' && selectedNeighborhood) {
      const nb = shopDeliveryConfig.shop_delivery_neighborhoods.data.find((n: any) => n.id === selectedNeighborhood)
      if (nb) {
        neighborhoodName = nb.attributes.name
        neighborhoodId = nb.id
      }
    }

    const orderData: CreateOrderRequest = {
      order: {
        shop_id: Number(shop?.data.id),
        withdrawal: deliveryOption === 'pickup',
        payment_method: (split.active && split.payments ? split.payments[0].payment_method : paymentMethod) as any,
        ...(split.active && split.payments && { payments: split.payments }),
        ...(cashDueForChange !== null && Number.isFinite(parsedChangeFor) && parsedChangeFor > 0 && { change_for: Math.round(parsedChangeFor * 100) / 100 }),
        customer_name: guestName.trim(),
        customer_phone: guestPhone.replace(/\D/g, ''),
        ...(observation.trim() && { observation: observation.trim() }),
        ...(deliveryOption === 'delivery' && deliveryObservation.trim() && { delivery_observation: deliveryObservation.trim() }),
        ...(deliveryOption === 'delivery' && isKmDelivery && { expected_delivery_fee: calculateDeliveryFee() }),
        ...(scheduleActive && scheduledFor && { scheduled_for: scheduledFor }),
        ...(appliedCoupon && { coupon_code: appliedCoupon.code }),
        address: isKmDelivery
          ? {
              address: kmDelivery.address,
              number: normalizeAddressNumber(kmDelivery.number),
              neighborhood: kmDelivery.neighborhood,
              complement: kmDelivery.complement,
              reference: kmDelivery.reference,
              latitude: kmDelivery.latitude ?? undefined,
              longitude: kmDelivery.longitude ?? undefined
            }
          : {
              address: address.trim(),
              number: normalizeAddressNumber(addressNumber),
              neighborhood: neighborhoodName,
              complement,
              reference,
              ...(neighborhoodId && { shop_delivery_neighborhood_id: Number(neighborhoodId) })
            },
        items: cartItems.map(item => ({
          catalog_item_id: Number(item.id),
          quantity: item.quantity,
          ...(item.weight && { weight: item.weight }),
          ...(item.observation && { observation: item.observation }),
          extras_ids: item.selectedExtras || [],
          prepare_methods_ids: item.selectedMethods || [],
          steps: Object.entries(item.selectedOptions || {}).map(([stepId, optionId]) => ({
            catalog_item_step_id: stepId,
            catalog_item_step_option_id: optionId
          })),
          selected_shared_complements_ids: item.selectedSharedComplements || []
        }))
      }
    }

    try {
      const response = await createOrder(orderData, 'normal')
      const orderId = response.order_id
      setOrder(response)
      clearCart()
      if (route.groupSlug) clearPrefillAddress(route.groupSlug)
      const customerPhone = guestPhone.replace(/\D/g, '')
      localStorage.setItem('customer_info', JSON.stringify({ name: guestName.trim(), phone: customerPhone }))
      localStorage.setItem('guest_phone', customerPhone)
      saveKnownNeighborhood(shopData?.data?.id, neighborhoodId)

      if (paymentMethod === 'asaas_pix') {
        if (response.pix_code) {
          const newPixData = { code: response.pix_code, expiresAt: response.pix_expires_at ?? null, orderId: String(orderId), orderToken: response.order_token }
          setPixData(newPixData)
          try { sessionStorage.setItem('pix_pending', JSON.stringify(newPixData)) } catch {}
          setIsSubmitting(false)
          return
        }
        // PIX gerado sem código, pedido criado mas geração de PIX falhou
        toast.warning('Pedido criado! Houve um problema ao gerar o código PIX. Entre em contato com a loja para combinar o pagamento.')
        setOrderCompleted(true)
        if (orderId) router.push(orderPath(orderDetailPath(orderId), response.order_token))
        return
      }

      if (scheduleActive && scheduledFor) setScheduledLabel(describeSchedule(scheduledFor))
      setOrderCompleted(true)
      if (orderId) setTimeout(() => router.push(orderPath(orderDetailPath(orderId), response.order_token)), 3500)
    } catch (error: any) {
      const changedQuote = quoteFromFeeChange(kmDelivery.quote, error)
      if (changedQuote) {
        // O pedido não foi criado: mostra o total novo e espera o cliente confirmar de novo
        setKmDelivery(prev => ({ ...prev, quote: changedQuote }))
        toast.error(error.response.data.error, { duration: 10000 })
        setIsSubmitting(false)
        return
      }
      console.error('Erro ao enviar pedido:', error)
      const data = error.response?.data
      // Backend retornou HTML (exception não tratada no servidor)
      const isHtmlResponse = typeof data === 'string' && data.trimStart().startsWith('<')
      const raw: string = (() => {
        if (!data || isHtmlResponse) return ""
        if (typeof data.error === 'string') return data.error
        if (typeof data.message === 'string') return data.message
        if (Array.isArray(data.errors)) return data.errors.join(', ')
        if (typeof data.errors === 'string') return data.errors
        if (typeof data.errors === 'object' && data.errors !== null) {
          return Object.values(data.errors).flat().join(', ')
        }
        return ""
      })()
      let message = isHtmlResponse
        ? "Erro interno no servidor ao processar o pedido. Verifique os logs do backend."
        : "Erro ao enviar pedido. Tente novamente."

      const isItemUnavailable =
        raw.includes("Couldn't find CatalogItem") ||
        raw.includes("Item não encontrado") ||
        raw.includes("está desativado") ||
        raw.includes("está desativada") ||
        raw.includes("não está disponível hoje")

      if (isItemUnavailable) {
        // Construir set de IDs realmente disponíveis (ativo + grupo ativo + dia da semana)
        const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
        const todayDayKey = `${dayKeys[new Date().getDay()]}_active`
        const availableItemIds = new Set<string>()
        const groups = shopData?.data?.attributes?.catalog_groups
        const groupList = Array.isArray(groups) ? groups : (groups?.data ?? [])
        groupList.forEach((g: any) => {
          if (g.attributes?.active === false) return
          const items = Array.isArray(g.attributes?.items) ? g.attributes.items : (g.attributes?.items?.data ?? [])
          items.forEach((i: any) => {
            const item = i.data ?? i
            if (!item?.id) return
            const attrs = item.attributes ?? item
            if (attrs.active === false) return
            if (attrs[todayDayKey] === false) return
            availableItemIds.add(String(item.id))
          })
        })
        const removedNames: string[] = []
        cartItems.forEach(ci => {
          if (!availableItemIds.has(String(ci.id))) {
            removedNames.push(ci.name)
            removeItem(ci.cartId)
          }
        })
        setCartItems(prev => prev.filter(ci => availableItemIds.has(String(ci.id))))
        if (removedNames.length > 0) {
          message = removedNames.length === 1
            ? `O item "${removedNames[0]}" não está disponível no momento e foi retirado do seu carrinho.`
            : `Os itens "${removedNames.join('", "')}" não estão disponíveis no momento e foram retirados do seu carrinho.`
        } else {
          message = raw || "Um ou mais itens do carrinho não estão mais disponíveis. Verifique seu carrinho."
        }
      } else if (raw) {
        message = raw
        // Loja desligou entrega/retirada depois que a tela abriu: recarrega para mostrar o que está disponível
        if (raw.includes('não está aceitando')) queryClient.invalidateQueries({ queryKey: shopQueryKey })
      }
      toast.error(message)
      setIsSubmitting(false)
    }
  }

  // Rótulo do bairro no select: taxa + condição de frete grátis (quando houver)
  const neighborhoodOptionLabel = (nb: any) => {
    const amount = Number(nb.attributes.amount) || 0
    const minFree = Number(nb.attributes.min_value_free_delivery) || 0
    const fee = amount === 0 ? 'Grátis' : formatPrice(amount)
    if (amount === 0 || minFree <= 0) return `${nb.attributes.name} · ${fee}`
    return `${nb.attributes.name} · ${fee} · Grátis a partir de ${formatPrice(minFree)}`
  }

  const selectedNeighborhoodData = shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood'
    ? shopDeliveryConfig.shop_delivery_neighborhoods.data.find((n: any) => n.id === selectedNeighborhood)
    : null
  const selectedMinFree = Number(selectedNeighborhoodData?.attributes.min_value_free_delivery) || 0
  const selectedNeighborhoodFee = Number(selectedNeighborhoodData?.attributes.amount) || 0
  const freeDeliveryRemaining = selectedMinFree - totalPrice

  const deliveryFeeDisplay = () => {
    if (deliveryOption !== 'delivery') return null
    if (shopDeliveryConfig?.delivery_fee_kind === 'to_be_agreed') return 'A combinar'
    if (isKmDelivery) {
      if (kmDelivery.isCalculating) return 'Calculando...'
      if (!kmDelivery.quote) return null
      const kmFee = calculateDeliveryFee()
      return kmFee === 0 ? 'Grátis' : `R$ ${kmFee.toFixed(2).replace('.', ',')}`
    }
    if (shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood' && !selectedNeighborhood) return null
    const fee = calculateDeliveryFee()
    if (fee === 0) return 'Grátis'
    if (fee > 0) return `R$ ${fee.toFixed(2).replace('.', ',')}`
    return null
  }

  const minOrderValue = Number(shopDeliveryConfig?.minimum_order_value) || 0
  const effectiveValue = (totalPrice || 0) - (couponDiscount || 0) + (paymentAdjustment || 0)
  const isBelowMinOrder = deliveryOption === 'delivery' && minOrderValue > 0 && effectiveValue < minOrderValue

  if (isLoadingShop || isLoading) {
    return <PublicLoading />
  }

  if (orderCompleted) {
    return <OrderSuccessScreen onComplete={() => {}} scheduledLabel={scheduledLabel || undefined} />
  }

  if (pixPaidOrderPath) {
    return <PixSuccessScreen onComplete={() => router.push(pixPaidOrderPath)} />
  }

  if (pixData) {
    return (
      <PixPaymentScreen
        pixCode={pixData.code}
        expiresAt={pixData.expiresAt}
        orderId={pixData.orderId}
        orderToken={pixData.orderToken}
        catalogHref={catalogHref}
        orderDetailHref={orderDetailPath(pixData.orderId)}
        onPaymentConfirmed={() => {
          setPixData(null)
          setPixPaidOrderPath(orderPath(orderDetailPath(pixData.orderId), pixData.orderToken))
        }}
      />
    )
  }

  if (cartItems.length === 0) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 rounded-md bg-gray-100 flex items-center justify-center mx-auto">
            <ShoppingCart className="h-7 w-7 text-gray-400" />
          </div>
          <div>
            <h3 className="font-tomato font-semibold text-gray-900">Carrinho vazio</h3>
            <p className="text-sm text-muted-foreground mt-1">Adicione itens para continuar</p>
          </div>
          <Button onClick={() => router.push(catalogHref)} variant="outline" size="sm" className="gap-2">
            <ChevronLeft className="h-4 w-4" />
            Voltar ao catálogo
          </Button>
        </div>
      </div>
    )
  }

  const hasValidDeliveryAddress = deliveryOption === 'pickup'
    || (isKmDelivery
      ? !!kmDelivery.address.trim() && !!kmDelivery.number.trim() && !!kmDelivery.neighborhood.trim()
        && kmDelivery.step === 'done' && !!kmDelivery.quote && !kmDelivery.isCalculating && !kmDelivery.error
      : !!address.trim() && hasAddressNumber(addressNumber))

  const canSubmit = !isShopPaused && !isSubmitting && (scheduleActive ? !!scheduledFor : isShopOpen && !shopStatusLoading) && !isBelowMinOrder && !noPaymentMethods &&
    hasValidDeliveryAddress &&
    (guestName.trim().length >= 3 && guestPhone.replace(/\D/g, '').length >= 10)

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center h-16">
            <button
              onClick={() => router.back()}
              className="cursor-pointer flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors mr-auto"
            >
              <ChevronLeft className="h-5 w-5" />
              <span className="text-sm font-medium hidden sm:block">Voltar</span>
            </button>
            <Link href={catalogHref} className="md:hidden cursor-pointer">
              <Image src={favicon} alt="Versa" width={90} height={90} priority />
            </Link>
            <Link href={catalogHref} className="hidden md:block cursor-pointer">
              <Image src={logoInlineBlack} alt="Versa" width={180} height={56} priority />
            </Link>
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="max-w-[1400px] mx-auto px-4 py-6 sm:py-8">
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Left column ── */}
          <div className="flex-1 min-w-0 space-y-4">

            {/* Loja pausada */}
            {isShopPaused && (
              <Alert className="border-amber-400 bg-amber-50 rounded-md" data-testid="checkout-shop-paused">
                <PauseCircle className="h-4 w-4 text-amber-600" />
                <AlertDescription className="text-amber-900 text-sm flex flex-wrap items-center justify-between gap-2">
                  <span>Esta loja está pausada no momento e não está recebendo novos pedidos.</span>
                  {publishedShopsCount >= 1 && route.groupSlug && (
                    <Link
                      href={groupChooserPath(route.groupSlug, true)}
                      className="font-semibold underline text-amber-900 hover:text-amber-950"
                    >
                      Escolher outra loja
                    </Link>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {/* Loja fechada */}
            {!isShopPaused && !isShopOpen && !shopStatusLoading && (
              canSchedule ? (
                <Alert className="border-amber-400 bg-white rounded-md" data-testid="closed-can-schedule">
                  <CalendarClock className="h-4 w-4 text-amber-500" />
                  <AlertDescription className="text-amber-700 text-sm">
                    Loja fechada no momento, mas você pode agendar o seu pedido para um horário em que ela esteja aberta.
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert className="border-red-400 bg-white rounded-md">
                  <AlertTriangle className="h-4 w-4 text-red-500" />
                  <AlertDescription className="text-red-700 text-sm">
                    Loja fechada no momento. Você não pode finalizar a compra agora.
                  </AlertDescription>
                </Alert>
              )
            )}

            {/* Identificação */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <h2 className="font-tomato text-base font-semibold text-gray-900">Identificação</h2>
              </div>
                <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="guestName" className="text-sm font-medium text-gray-700 mb-1.5 block">Nome <span className="text-red-500">*</span></Label>
                    <Input
                      id="guestName"
                      placeholder="Seu nome"
                      value={guestName}
                      onChange={(e) => { setGuestName(e.target.value); setFieldErrors(prev => ({ ...prev, guestName: '' })) }}
                      className={`border-[#E5E2DD] focus:border-primary/40 text-sm ${fieldErrors.guestName ? 'border-red-400 focus:border-red-400' : ''}`}
                    />
                    {fieldErrors.guestName && <p className="text-sm text-red-500 mt-1">{fieldErrors.guestName}</p>}
                  </div>
                  <div>
                    <Label htmlFor="guestPhone" className="text-sm font-medium text-gray-700 mb-1.5 block">Telefone <span className="text-red-500">*</span></Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        id="guestPhone"
                        placeholder="(00) 00000-0000"
                        value={guestPhone}
                        onChange={(e) => { handlePhoneChange(e); setFieldErrors(prev => ({ ...prev, guestPhone: '' })) }}
                        className={`pl-8 border-[#E5E2DD] focus:border-primary/40 text-sm ${fieldErrors.guestPhone ? 'border-red-400 focus:border-red-400' : ''}`}
                      />
                    </div>
                    {fieldErrors.guestPhone && <p className="text-sm text-red-500 mt-1">{fieldErrors.guestPhone}</p>}
                  </div>
                </div>
              </div>

            {/* ── Itens ── */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between border-b border-[#E5E2DD]">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  <h2 className="font-tomato text-base font-semibold text-gray-900">Itens do pedido</h2>
                </div>
                <span className="text-sm text-muted-foreground border border-[#E5E2DD] px-2.5 py-0.5 rounded-md">
                  {cartItems.reduce((s, i) => s + i.quantity, 0)} {cartItems.reduce((s, i) => s + i.quantity, 0) === 1 ? 'item' : 'itens'}
                </span>
              </div>

              <div className="divide-y divide-[#E5E2DD]">
                {cartItems.map((item) => {
                  const hasDetails = (item.extras?.length ?? 0) > 0 ||
                    (item.prepareMethods?.length ?? 0) > 0 ||
                    (item.steps?.length ?? 0) > 0 ||
                    (item.complements?.length ?? 0) > 0 ||
                    !!item.weight

                  return (
                    <div key={item.id} className="px-5 py-4">
                      <div className="flex gap-3">
                        {/* Imagem */}
                        <div className="flex-shrink-0">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="h-16 w-16 rounded-md object-contain bg-[#F0EFEB]"
                            />
                          ) : (
                            <div className="h-16 w-16 rounded-md border border-[#E5E2DD] flex items-center justify-center">
                              <span className="text-primary/40 text-lg font-bold">
                                {item.name.charAt(0).toUpperCase()}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-tomato text-base font-semibold text-gray-900 leading-tight">{item.name}</h3>
                            <button
                              onClick={() => {
                                removeItem(item.cartId)
                                setCartItems(prev => prev.filter(i => i.cartId !== item.cartId))
                              }}
                              className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {(() => {
                            const isWeight = item.itemType === 'weight_per_kg' || item.itemType === 'weight_per_g'
                            const weightUnit = item.itemType === 'weight_per_g' ? 'g' : 'kg'

                            if (isWeight && item.weight) {
                              return (
                                <>
                                  <p className="text-sm font-bold text-primary mt-0.5">
                                    {formatPrice(item.totalPrice)}
                                  </p>
                                  <p className="text-sm text-muted-foreground mt-0.5">
                                    {item.weight} {weightUnit} × {item.priceWithDiscount ? (
                                      <>
                                        <span className="line-through">{formatPrice(item.price)}</span>
                                        {' '}<span className="text-green-600 font-medium">{formatPrice(item.priceWithDiscount)}</span>
                                      </>
                                    ) : (
                                      formatPrice(item.price)
                                    )}
                                    /{weightUnit}
                                  </p>
                                </>
                              )
                            }

                            return (
                              <p className="text-sm font-medium text-primary mt-0.5">
                                {item.priceWithDiscount && !(item.steps?.some((st: any) => st.selectedOption) || item.extras?.length) ? (
                                  <>
                                    {formatPrice(item.priceWithDiscount * item.quantity)}
                                    <span className="text-sm text-muted-foreground line-through ml-2">
                                      {formatPrice(item.price * item.quantity)}
                                    </span>
                                  </>
                                ) : (
                                  formatPrice(item.totalPrice)
                                )}
                              </p>
                            )
                          })()}

                          <div className="flex items-center justify-between mt-2">
                            <div className="flex items-center gap-1.5 bg-[#FAF9F7] border border-[#E5E2DD] rounded-md px-1">
                              <button
                                onClick={() => {
                                  if (item.quantity > 1) {
                                    updateItemQuantity(item.cartId, item.quantity - 1)
                                    setCartItems(prev => prev.map(i => i.cartId === item.cartId ? { ...i, quantity: i.quantity - 1 } : i))
                                  }
                                }}
                                disabled={item.quantity <= 1}
                                className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-primary transition-colors cursor-pointer disabled:opacity-30"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="text-sm font-bold text-gray-900 min-w-[1.5rem] text-center">{item.quantity}</span>
                              <button
                                onClick={() => {
                                  updateItemQuantity(item.cartId, item.quantity + 1)
                                  setCartItems(prev => prev.map(i => i.cartId === item.cartId ? { ...i, quantity: i.quantity + 1 } : i))
                                }}
                                className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-primary transition-colors cursor-pointer"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>

                            {hasDetails && (
                              <button
                                onClick={() => setIsExpanded(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                                className="flex items-center gap-1 text-sm text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                              >
                                {isExpanded[item.id] ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                {isExpanded[item.id] ? 'Menos' : 'Detalhes'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {item.observation && (
                        <p className="mt-2 text-sm text-gray-700 [overflow-wrap:anywhere]">
                          <span className="font-semibold">Observação do item:</span> {item.observation}
                        </p>
                      )}

                      {/* Detalhes expandidos */}
                      <AnimatePresence>
                        {isExpanded[item.id] && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.18, ease: 'easeInOut' }}
                            className="overflow-hidden"
                          >
                            <div className="mt-3 bg-[#FAF9F7] rounded-md p-3 space-y-2.5">
                              {item.weight && (
                                <div>
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Peso</span>
                                  <p className="text-sm font-semibold text-gray-700 mt-0.5">{item.weight}{item.itemType === 'weight_per_g' ? 'g' : ' kg'}</p>
                                </div>
                              )}
                              {(item.extras?.length ?? 0) > 0 && (
                                <div>
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Adicionais</span>
                                  <ul className="mt-1 space-y-1">
                                    {item.extras!.map(extra => (
                                      <li key={extra.id} className="flex justify-between text-sm text-gray-600">
                                        <span>{extra.name}</span>
                                        <span className="font-semibold">+ {formatPrice(extra.price)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {item.complements?.map(group => (
                                <div key={group.groupName}>
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">{group.groupName}</span>
                                  <ul className="mt-1 space-y-1">
                                    {group.options.map(opt => (
                                      <li key={opt.id} className="flex justify-between text-sm text-gray-600">
                                        <span>{opt.name}</span>
                                        {opt.price > 0 && <span className="font-semibold">+ {formatPrice(opt.price)}</span>}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                              {(item.prepareMethods?.length ?? 0) > 0 && (
                                <div>
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Modo de preparo</span>
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {item.prepareMethods!.map(m => (
                                      <span key={m.id} className="text-[10px] bg-white border border-[#E5E2DD] rounded px-2 py-0.5 text-gray-600">{m.name}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {(item.steps?.length ?? 0) > 0 && (
                                <div>
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Opções</span>
                                  <div className="mt-1 space-y-1">
                                    {item.steps!.map(step => (
                                      <div key={step.id} className="flex justify-between text-sm text-gray-600">
                                        <span>{step.name}</span>
                                        <span className="font-semibold">{step.selectedOption?.name}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* ── Entrega ── */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                <h2 className="font-tomato text-base font-semibold text-gray-900">Entrega</h2>
              </div>

              <div className="px-5 py-4 space-y-4">
                {/* Toggle delivery/pickup */}
                <div className="flex bg-gray-100 rounded-md p-1 gap-1">
                  <button
                    onClick={() => setDeliveryOption('delivery')}
                    disabled={!orderTypeAvailability.delivery}
                    className={`flex-1 flex flex-col items-center justify-center py-2 px-3 rounded-md text-sm font-medium transition-all ${
                      !orderTypeAvailability.delivery
                        ? 'text-muted-foreground/60 cursor-not-allowed'
                        : deliveryOption === 'delivery'
                          ? 'bg-white text-gray-900 border border-[#E5E2DD] cursor-pointer'
                          : 'text-muted-foreground hover:text-gray-700 cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Truck className="h-4 w-4" />
                      Entrega
                    </span>
                    {!orderTypeAvailability.delivery && <span className="text-xs font-normal">Indisponível no momento</span>}
                  </button>
                  <button
                    onClick={() => setDeliveryOption('pickup')}
                    disabled={!orderTypeAvailability.pickup}
                    className={`flex-1 flex flex-col items-center justify-center py-2 px-3 rounded-md text-sm font-medium transition-all ${
                      !orderTypeAvailability.pickup
                        ? 'text-muted-foreground/60 cursor-not-allowed'
                        : deliveryOption === 'pickup'
                          ? 'bg-white text-gray-900 border border-[#E5E2DD] cursor-pointer'
                          : 'text-muted-foreground hover:text-gray-700 cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Store className="h-4 w-4" />
                      Retirada
                    </span>
                    {!orderTypeAvailability.pickup && <span className="text-xs font-normal">Indisponível no momento</span>}
                  </button>
                </div>

                {deliveryOption === 'delivery' && isKmDelivery && (
                  <KmDeliveryAddress
                    shopId={String(shop?.data.id)}
                    storeLatitude={shopDeliveryConfig?.latitude != null ? Number(shopDeliveryConfig.latitude) : null}
                    storeLongitude={shopDeliveryConfig?.longitude != null ? Number(shopDeliveryConfig.longitude) : null}
                    itemsTotal={totalPrice}
                    catalogItemIds={cartCatalogItemIds}
                    value={kmDelivery}
                    onChange={setKmDelivery}
                    fieldErrors={fieldErrors}
                    askLocation
                  />
                )}

                {deliveryOption === 'delivery' && !isKmDelivery && (
                  <div className="space-y-3">
                    <p className="text-sm text-gray-600">Digite a rua, o bairro e a cidade da entrega.</p>
                    <div>
                      <Label htmlFor="address" className="text-sm font-medium text-gray-700 mb-1.5 block">Rua <span className="text-red-500">*</span></Label>
                      <Input
                        id="address"
                        placeholder="Nome da rua"
                        value={address}
                        onChange={(e) => { setAddress(e.target.value); setFieldErrors(prev => ({ ...prev, address: '' })) }}
                        maxLength={70}
                        className={`border-[#E5E2DD] focus:border-primary/40 text-sm ${fieldErrors.address ? 'border-red-400 focus:border-red-400' : ''}`}
                      />
                      {fieldErrors.address && <p className="text-sm text-red-500 mt-1">{fieldErrors.address}</p>}
                    </div>

                    <div>
                      <Label htmlFor="addressNumber" className="text-sm font-medium text-gray-700 mb-1.5 block">Número <span className="text-red-500">*</span></Label>
                      <AddressNumberField
                        id="addressNumber"
                        value={addressNumber}
                        onChange={(value) => { setAddressNumber(value); setFieldErrors(prev => ({ ...prev, number: '' })) }}
                        hasError={!!fieldErrors.number}
                        className="h-9 text-sm border-[#E5E2DD] focus:border-primary/40"
                      />
                      {fieldErrors.number && <p className="text-sm text-red-500 mt-1">{fieldErrors.number}</p>}
                    </div>

                    <div>
                      <Label htmlFor="neighborhood" className="text-sm font-medium text-gray-700 mb-1.5 block">Bairro <span className="text-red-500">*</span></Label>
                      {shopDeliveryConfig?.delivery_fee_kind === 'per_neighborhood' ? (
                        <>
                          <select
                            id="neighborhood"
                            value={selectedNeighborhood}
                            onChange={(e) => {
                              setSelectedNeighborhood(e.target.value)
                              setUnmatchedNeighborhoodHint(null)
                              setFieldErrors(prev => ({ ...prev, neighborhood: '' }))
                            }}
                            className={`w-full rounded-md border bg-secondary px-3 py-2 text-sm focus:outline-none focus:ring-1 ${fieldErrors.neighborhood ? 'border-red-400 focus:border-red-400 focus:ring-red-200' : 'border-[#E5E2DD] focus:border-primary/40 focus:ring-primary/20'}`}
                          >
                            <option value="">Selecione o bairro</option>
                            {shopDeliveryConfig?.shop_delivery_neighborhoods.data.map((nb: any) => (
                              <option key={nb.id} value={nb.id}>
                                {neighborhoodOptionLabel(nb)}
                              </option>
                            ))}
                          </select>
                          {unmatchedNeighborhoodHint && !selectedNeighborhood && (
                            <p className="text-xs text-amber-700 mt-1.5">
                              Seu endereço informado era no bairro <strong>{unmatchedNeighborhoodHint}</strong>. Selecione o bairro correspondente para esta unidade.
                            </p>
                          )}
                          {fieldErrors.neighborhood && <p className="text-sm text-red-500 mt-1">{fieldErrors.neighborhood}</p>}
                          {selectedNeighborhood && deliveryResolution.freeByItem ? (
                            <p className="text-xs mt-1.5 text-green-600 font-medium flex items-center gap-1">
                              <Truck className="h-3.5 w-3.5 shrink-0" />
                              {deliveryResolution.freeByThreshold
                                ? 'Você ganhou frete grátis neste bairro!'
                                : `Frete grátis garantido pelo item ${deliveryResolution.qualifyingItemName || 'do pedido'}!`}
                            </p>
                          ) : selectedMinFree > 0 && selectedNeighborhoodFee > 0 ? (
                            <p className={`text-xs mt-1.5 ${freeDeliveryRemaining <= 0 ? 'text-green-600 font-medium' : 'text-gray-500'}`}>
                              {freeDeliveryRemaining <= 0
                                ? 'Você ganhou frete grátis neste bairro!'
                                : `Frete grátis neste bairro a partir de ${formatPrice(selectedMinFree)}, faltam ${formatPrice(freeDeliveryRemaining)}`}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <Input
                            id="neighborhood"
                            placeholder="Bairro"
                            value={selectedNeighborhood}
                            onChange={(e) => { setSelectedNeighborhood(e.target.value); setFieldErrors(prev => ({ ...prev, neighborhood: '' })) }}
                            className={`text-sm ${fieldErrors.neighborhood ? 'border-red-400 focus:border-red-400' : 'border-[#E5E2DD] focus:border-primary/40'}`}
                          />
                          {fieldErrors.neighborhood && <p className="text-sm text-red-500 mt-1">{fieldErrors.neighborhood}</p>}
                          {shopDeliveryConfig?.delivery_fee_kind === 'fixed' && (deliveryResolution.freeByItem || deliveryResolution.freeByThreshold) && (
                            <p className="text-xs mt-1.5 text-green-600 font-medium flex items-center gap-1">
                              <Truck className="h-3.5 w-3.5 shrink-0" />
                              {deliveryResolution.freeByItem && !deliveryResolution.freeByThreshold
                                ? `Frete grátis garantido pelo item ${deliveryResolution.qualifyingItemName || 'do pedido'}!`
                                : 'Você ganhou frete grátis!'}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="complement" className="text-sm font-medium text-gray-700 mb-1.5 block">Complemento</Label>
                        <Input
                          id="complement"
                          placeholder="Apto, bloco..."
                          value={complement}
                          onChange={(e) => setComplement(e.target.value)}
                          className="border-[#E5E2DD] focus:border-primary/40 text-sm"
                        />
                      </div>
                      <div>
                        <Label htmlFor="reference" className="text-sm font-medium text-gray-700 mb-1.5 block">Referência</Label>
                        <Input
                          id="reference"
                          placeholder="Perto do..."
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          className="border-[#E5E2DD] focus:border-primary/40 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {deliveryOption === 'pickup' && (
                  <div className="flex items-start gap-2.5 border border-[#E5E2DD] rounded-md px-4 py-3">
                    <Store className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                    <div className="text-sm text-gray-700">
                      <p>Você retirará o pedido diretamente no estabelecimento.</p>
                      {shop?.data?.attributes?.address ? (
                        <p className="mt-1 font-medium text-gray-900">{shop.data.attributes.address}</p>
                      ) : (
                        <p className="mt-1 text-muted-foreground">Endereço da loja não informado.</p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">Sem taxa de entrega.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Agendar pedido (só se a loja aceita agendar este tipo de pedido) ── */}
            {canSchedule && (
              <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden" data-testid="schedule-card">
                <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-primary" />
                  <h2 className="font-tomato text-base font-semibold text-gray-900">Quando você quer receber?</h2>
                </div>
                <div className="px-5 py-4 space-y-4">
                  <div className="flex bg-gray-100 rounded-md p-1 gap-1" role="group" aria-label="Quando">
                    {([
                      { value: 'now', label: 'Agora', disabled: !isShopOpen && !shopStatusLoading },
                      { value: 'scheduled', label: 'Agendar', disabled: false },
                    ] as const).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        disabled={option.disabled}
                        aria-pressed={scheduleMode === option.value}
                        data-testid={`schedule-mode-${option.value}`}
                        onClick={() => { setScheduleMode(option.value); if (option.value === 'now') setScheduledFor(null) }}
                        className={`flex-1 py-2 rounded-md text-sm font-medium transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                          scheduleMode === option.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>

                  {scheduleMode === 'scheduled' && schedulingSlots && (
                    <>
                      <SchedulePicker slots={schedulingSlots} value={scheduledFor} onChange={setScheduledFor} idPrefix="checkout" />
                      <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        {SCHEDULE_PRICE_NOTICE}
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── Pagamento ── */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                <h2 className="font-tomato text-base font-semibold text-gray-900">Pagamento</h2>
              </div>

              <div className="px-5 py-4 space-y-3">
                {noPaymentMethods && (
                  <Alert className="border-red-400 bg-white rounded-md">
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                    <AlertDescription className="text-red-700 text-sm">
                      Nenhum método de pagamento disponível. Entre em contato com o estabelecimento.
                    </AlertDescription>
                  </Alert>
                )}
                {!!shopPaymentConfig?.allow_split_payment && calculateTotal() > 0 && (
                  <SplitPaymentPicker idPrefix="site-split" title="Combinar 2 meios de pagamento" total={calculateTotal() - paymentAdjustment} methods={splitMethods} onChange={setSplit} adjustFor={splitAdjustFor} />
                )}
                {fieldErrors.payment && <p className="text-sm text-red-500">{fieldErrors.payment}</p>}
                {!split.active && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {sortByPaymentOrder(Object.entries(PAYMENT_LABELS) as [PaymentMethod, { label: string; icon: React.ReactNode }][], shopPaymentConfig?.payment_methods_order, ([method]) => method).map(([method, cfg]) => {
                    const available = shopPaymentConfig?.[method === 'manual_pix' ? 'manual_pix' : method]
                    if (!available) return null
                    if (method === 'asaas_pix' && scheduleActive) return null
                    const isSelected = paymentMethod === method
                    const badge = getPaymentAdjustmentBadge(method)
                    return (
                      <button
                        key={method}
                        onClick={() => { paymentChosenByUser.current = true; setPaymentMethod(method) }}
                        className={`relative flex flex-col items-center gap-1.5 py-3 px-2 rounded-md border-2 text-sm font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'border-primary text-primary'
                            : 'border-[#E5E2DD] text-gray-600 hover:border-gray-300 hover:bg-[#FAF9F7]'
                        }`}
                      >
                        {badge && (
                          <span className={`absolute -top-2 -right-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${badge.color}`}>
                            {badge.label}
                          </span>
                        )}
                        {cfg.icon}
                        {cfg.label}
                      </button>
                    )
                  })}
                </div>}

                {cashDueForChange !== null && (() => {
                  const parsed = changeFor.trim() ? parseFloat(changeFor.replace(',', '.')) : NaN
                  const invalid = Boolean(changeFor.trim()) && (!Number.isFinite(parsed) || parsed < cashDueForChange)
                  const changeBack = Number.isFinite(parsed) ? Math.max(0, parsed - cashDueForChange) : 0
                  return (
                    <div>
                      <Label htmlFor="changeFor" className="text-sm font-medium text-gray-700 mb-1.5 block">Troco para</Label>
                      <Input
                        id="changeFor"
                        type="number"
                        placeholder="R$ 50,00"
                        value={changeFor}
                        onChange={(e) => setChangeFor(e.target.value)}
                        className={`text-sm max-w-[180px] ${invalid ? 'border-red-400 focus:border-red-400' : 'border-[#E5E2DD] focus:border-primary/40'}`}
                        min={cashDueForChange}
                        step="0.01"
                      />
                      {invalid ? (
                        <p className="text-sm text-red-500 mt-1">O valor deve ser maior ou igual a {formatPrice(cashDueForChange)}</p>
                      ) : Number.isFinite(parsed) && cashDueForChange > 0 ? (
                        <p className="text-sm text-muted-foreground mt-1">Levar de troco: {formatPrice(changeBack)}</p>
                      ) : null}
                    </div>
                  )
                })()}

                {(() => {
                  const selectedManualPix = split.active
                    ? Boolean(split.payments?.some((p) => p.payment_method === 'manual_pix'))
                    : paymentMethod === 'manual_pix'
                  if (!selectedManualPix || !shopPaymentConfig?.manual_pix || shopPaymentConfig?.asaas_pix) return null

                  const isOnOrder = shopPaymentConfig.manual_pix_payment_moment === 'on_order' && Boolean(shopPaymentConfig.pix_key?.trim())
                  const hasVariableWeightInCart = cartItems.some(
                    (item) => item.itemType === 'weight_per_kg' || item.itemType === 'weight_per_g'
                  )

                  return (
                    <div className="space-y-2 pt-1" data-testid="checkout-manual-pix-info">
                      <div className="rounded-md bg-[#FAF9F7] border border-[#E5E2DD] px-3.5 py-2.5 flex items-start gap-2.5">
                        <QrCode className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {isOnOrder
                            ? 'A chave PIX da loja será exibida com botão para copiar assim que você finalizar o pedido.'
                            : deliveryOption === 'pickup'
                              ? 'Você realizará o pagamento via PIX no momento da retirada na loja.'
                              : 'Você realizará o pagamento via PIX no momento da entrega.'}
                        </p>
                      </div>
                      {isOnOrder && hasVariableWeightInCart && (
                        <div
                          className="rounded-md bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5"
                          data-testid="checkout-manual-pix-variable-weight-notice"
                        >
                          <Scale className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <p className="text-xs text-amber-900 leading-relaxed">
                            <span className="font-semibold">Pedido com peso variável:</span> após finalizar, aguarde a loja confirmar a pesagem real e o valor atualizado antes de realizar o PIX.
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>

            {/* ── Observações ── */}
            <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                <h2 className="font-tomato text-base font-semibold text-gray-900">Observações</h2>
              </div>
              <div className="space-y-4 px-5 py-4">
                <div>
                  <Label htmlFor="order-observation" className="text-sm font-medium text-gray-700 mb-1.5 block">Observação do pedido</Label>
                  <Textarea
                    id="order-observation"
                    placeholder="Ex: embalar separado, ligar ao chegar"
                    value={observation}
                    onChange={(e) => setObservation(e.target.value)}
                    maxLength={500}
                    className="text-sm border-[#E5E2DD] focus:border-primary/40"
                  />
                </div>
                {deliveryOption === 'delivery' && (
                  <div>
                    <Label htmlFor="delivery-observation" className="text-sm font-medium text-gray-700 mb-1.5 block">Observação da entrega</Label>
                    <Textarea
                      id="delivery-observation"
                      placeholder="Ex: campainha quebrada, deixar na portaria"
                      value={deliveryObservation}
                      onChange={(e) => setDeliveryObservation(e.target.value)}
                      maxLength={500}
                      className="text-sm border-[#E5E2DD] focus:border-primary/40"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* CTA mobile */}
            <div className="lg:hidden space-y-4">
              {/* Cupom mobile */}
              <CouponSection
                appliedCoupon={appliedCoupon}
                couponCode={couponCode}
                setCouponCode={setCouponCode}
                couponError={couponError}
                setCouponError={setCouponError}
                couponLoading={couponLoading}
                handleApplyCoupon={handleApplyCoupon}
                handleRemoveCoupon={handleRemoveCoupon}
              />
              <OrderSummary
                totalPrice={totalPrice}
                deliveryOption={deliveryOption}
                deliveryFeeDisplay={deliveryFeeDisplay()}
                calculateTotal={calculateTotal}
                cartItems={cartItems}
                isBelowMinOrder={isBelowMinOrder}
                minOrderValue={minOrderValue}
                isSubmitting={isSubmitting}
                isShopOpen={isShopOpen || scheduleActive}
                isShopPaused={isShopPaused}
                shopStatusLoading={shopStatusLoading}
                canSubmit={canSubmit}
                scheduled={scheduleActive}
                onSubmit={handleSubmitOrder}
                couponDiscount={couponDiscount}
                appliedCouponCode={appliedCoupon?.code}
                paymentAdjustment={paymentAdjustment}
                pickupAdjustment={pickupAdjustment}
                paymentMethodLabel={split.active ? 'pagamento' : PAYMENT_LABELS[paymentMethod].label}
              />
            </div>
          </div>

          {/* ── Right column (sticky summary) ── */}
          <div className="hidden lg:block w-[380px] flex-shrink-0">
            <div className="sticky top-[73px] space-y-4">
              {/* Cupom desktop */}
              <CouponSection
                appliedCoupon={appliedCoupon}
                couponCode={couponCode}
                setCouponCode={setCouponCode}
                couponError={couponError}
                setCouponError={setCouponError}
                couponLoading={couponLoading}
                handleApplyCoupon={handleApplyCoupon}
                handleRemoveCoupon={handleRemoveCoupon}
              />
              <OrderSummary
                totalPrice={totalPrice}
                deliveryOption={deliveryOption}
                deliveryFeeDisplay={deliveryFeeDisplay()}
                calculateTotal={calculateTotal}
                cartItems={cartItems}
                isBelowMinOrder={isBelowMinOrder}
                minOrderValue={minOrderValue}
                isSubmitting={isSubmitting}
                isShopOpen={isShopOpen || scheduleActive}
                isShopPaused={isShopPaused}
                shopStatusLoading={shopStatusLoading}
                canSubmit={canSubmit}
                scheduled={scheduleActive}
                onSubmit={handleSubmitOrder}
                couponDiscount={couponDiscount}
                appliedCouponCode={appliedCoupon?.code}
                paymentAdjustment={paymentAdjustment}
                pickupAdjustment={pickupAdjustment}
                paymentMethodLabel={split.active ? 'pagamento' : PAYMENT_LABELS[paymentMethod].label}
              />
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}

// ── Componente de resumo do pedido ──
interface OrderSummaryProps {
  totalPrice: number
  deliveryOption: DeliveryOption
  deliveryFeeDisplay: string | null
  calculateTotal: () => number
  cartItems: CartItemWithExtras[]
  isBelowMinOrder: boolean
  minOrderValue: number
  isSubmitting: boolean
  isShopOpen: boolean
  isShopPaused?: boolean
  shopStatusLoading: boolean
  canSubmit: boolean
  scheduled?: boolean
  onSubmit: () => void
  couponDiscount?: number
  appliedCouponCode?: string
  paymentAdjustment?: number
  pickupAdjustment?: number
  paymentMethodLabel?: string
}

function OrderSummary({
  totalPrice, deliveryOption, deliveryFeeDisplay, calculateTotal,
  cartItems, isBelowMinOrder, minOrderValue, isSubmitting, isShopOpen, isShopPaused = false,
  shopStatusLoading, canSubmit, scheduled = false, onSubmit, couponDiscount = 0, appliedCouponCode,
  paymentAdjustment = 0, pickupAdjustment = 0, paymentMethodLabel
}: OrderSummaryProps) {
  const totalDiscount = cartItems.reduce((sum, item) => {
    if (item.priceWithDiscount) {
      return sum + (item.price - item.priceWithDiscount) * item.quantity
    }
    return sum
  }, 0)

  const effectiveValue = (totalPrice || 0) - (couponDiscount || 0) + (paymentAdjustment || 0)

  return (
    <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E5E2DD]">
        <h2 className="font-tomato text-base font-semibold text-gray-900">Resumo</h2>
      </div>

      <div className="px-5 py-4 space-y-3">
        <div className="space-y-2 text-base">
          <div className="flex justify-between text-gray-600">
            <span>Subtotal</span>
            <span>R$ {totalPrice.toFixed(2).replace('.', ',')}</span>
          </div>

          {deliveryOption === 'delivery' && deliveryFeeDisplay && (
            <div className="flex justify-between text-gray-600">
              <span>Entrega</span>
              <span className={deliveryFeeDisplay === 'Grátis' ? 'text-green-600 font-medium' : ''}>
                {deliveryFeeDisplay}
              </span>
            </div>
          )}

          {/* {totalDiscount > 0 && (
            <div className="flex justify-between text-green-600">
              <span>Desconto itens</span>
              <span>- R$ {totalDiscount.toFixed(2).replace('.', ',')}</span>
            </div>
          )} */}

          {couponDiscount > 0 && appliedCouponCode && (
            <div className="flex justify-between text-green-600">
              <span>Cupom ({appliedCouponCode})</span>
              <span>- R$ {couponDiscount.toFixed(2).replace('.', ',')}</span>
            </div>
          )}

          {paymentAdjustment !== 0 && paymentMethodLabel && (
            <div className={`flex justify-between ${paymentAdjustment < 0 ? 'text-green-600' : 'text-orange-600'}`}>
              <span>{paymentAdjustment < 0 ? 'Desc.' : 'Acresc.'} {paymentMethodLabel}</span>
              <span>
                {paymentAdjustment < 0 ? '- ' : '+ '}
                R$ {Math.abs(paymentAdjustment).toFixed(2).replace('.', ',')}
              </span>
            </div>
          )}

          {pickupAdjustment !== 0 && (
            <div className={`flex justify-between ${pickupAdjustment < 0 ? 'text-green-600' : 'text-orange-600'}`}>
              <span>{pickupAdjustment < 0 ? 'Desconto na retirada' : 'Acréscimo na retirada'}</span>
              <span>{pickupAdjustment < 0 ? '- ' : '+ '}R$ {Math.abs(pickupAdjustment).toFixed(2).replace('.', ',')}</span>
            </div>
          )}
        </div>

        <Separator />

        <div className="flex justify-between font-semibold text-gray-900 text-lg">
          <span>Total</span>
          <span className="text-primary">R$ {calculateTotal().toFixed(2).replace('.', ',')}</span>
        </div>

        {isBelowMinOrder && (
          <div className="flex items-start gap-2 bg-white border border-amber-400 rounded-md px-3 py-2.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-amber-700">
              Mínimo para entrega: R$ {minOrderValue.toFixed(2).replace('.', ',')}. Faltam R$ {(minOrderValue - effectiveValue).toFixed(2).replace('.', ',')}.
            </p>
          </div>
        )}

        <button
          onClick={onSubmit}
          disabled={!canSubmit}
          className={`w-full py-3.5 rounded-md text-base font-semibold transition-all flex items-center justify-center gap-2 ${
            canSubmit
              ? 'bg-primary text-white hover:bg-primary/90 active:scale-[0.98] cursor-pointer'
              : 'bg-gray-100 text-gray-400 cursor-not-allowed'
          }`}
        >
          {isSubmitting ? (
            <>
              <span className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Finalizando...
            </>
          ) : isShopPaused ? (
            <>
              <PauseCircle className="h-4 w-4" />
              Loja pausada
            </>
          ) : !isShopOpen && !shopStatusLoading ? (
            <>
              <Clock className="h-4 w-4" />
              Loja fechada
            </>
          ) : (
            <>
              {scheduled ? <CalendarClock className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              {scheduled ? 'Agendar pedido' : 'Finalizar pedido'}
            </>
          )}
        </button>

        <p className="text-sm text-center text-muted-foreground leading-relaxed">
          Ao finalizar, você concorda com os Termos de Serviço.
        </p>
      </div>
    </div>
  )
}

// ── Componente de cupom ──
interface CouponSectionProps {
  appliedCoupon: any
  couponCode: string
  setCouponCode: (v: string) => void
  couponError: string
  setCouponError: (v: string) => void
  couponLoading: boolean
  handleApplyCoupon: () => void
  handleRemoveCoupon: () => void
}

function CouponSection({
  appliedCoupon, couponCode, setCouponCode, couponError, setCouponError,
  couponLoading, handleApplyCoupon, handleRemoveCoupon
}: CouponSectionProps) {
  return (
    <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
        <Tag className="h-4 w-4 text-primary" />
        <h2 className="font-tomato text-base font-semibold text-gray-900">Cupom de desconto</h2>
      </div>
      <div className="px-5 py-4 space-y-3">
        {appliedCoupon ? (
          <div className="flex items-center justify-between bg-white border border-green-400 rounded-md px-4 py-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <div>
                <span className="text-sm font-semibold text-green-700">{appliedCoupon.code}</span>
                <p className="text-sm text-green-600">
                  {appliedCoupon.discount_type === 'percentage'
                    ? `${parseFloat(appliedCoupon.value)}% de desconto`
                    : `R$ ${parseFloat(appliedCoupon.value).toFixed(2).replace('.', ',')} de desconto`}
                </p>
              </div>
            </div>
            <button
              onClick={handleRemoveCoupon}
              className="text-green-600 hover:text-red-500 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex gap-2">
              <Input
                placeholder="Digite o código do cupom"
                value={couponCode}
                onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError('') }}
                className="border-[#E5E2DD] focus:border-primary/40 text-sm uppercase"
                onKeyDown={(e) => { if (e.key === 'Enter') handleApplyCoupon() }}
              />
              <Button
                onClick={handleApplyCoupon}
                disabled={couponLoading || !couponCode.trim()}
                variant="outline"
                size="sm"
                className="px-4 shrink-0"
              >
                {couponLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Aplicar'}
              </Button>
            </div>
            {couponError && (
              <p className="text-sm text-red-500">{couponError}</p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
