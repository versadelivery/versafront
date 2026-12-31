import { ruleAdjustment } from './split-payment.ts';

const toCents = (value: number) => Math.round(value * 100);

// Cupom em %: a API calcula em decimal (DiscountRescaler)
const rescaleDecimal = (current: number, previous: number, next: number): number => {
  const num = BigInt(toCents(current)) * BigInt(toCents(next));
  const den = BigInt(toCents(previous));
  return Number((BigInt(2) * num + den) / (BigInt(2) * den)) / 100;
};

// Retirada em %: a API calcula em ponto flutuante e o Ruby arredonda o meio para longe do zero (PickupAdjustmentRescaler)
const rescaleFloat = (current: number, previous: number, next: number): number => {
  const exact = (Math.abs(current) * next) / previous;
  let rounded = Math.round(exact * 100);
  if ((rounded + 0.5) / 100 <= exact) rounded += 1;
  return (current < 0 ? -rounded : rounded) / 100 || 0;
};

type Rescale = (current: number, previous: number, next: number) => number;

const rescaleChain = (current: number, itemsTotals: number[], rescale: Rescale): number => {
  const totals = itemsTotals.map((total) => toCents(total) / 100);
  return totals.slice(1).reduce(
    (value, next, index) => (value !== 0 && totals[index] > 0 ? rescale(value, totals[index], next) : value),
    current,
  );
};

/**
 * `itemsTotals`: total dos itens gravado e, na ordem da API, depois de remover, alterar e adicionar
 * (só as etapas que aconteceram). Um valor só = itens não mudaram.
 */
export function editedCouponDiscount(input: {
  current: number;
  hasCoupon: boolean;
  discountType?: string | null;
  couponValue?: number | string | null;
  itemsTotals: number[];
}): number {
  const { current, hasCoupon, discountType, couponValue, itemsTotals } = input;
  if (!current || !hasCoupon || itemsTotals.length < 2) return current;
  if (discountType === 'percentage') return rescaleChain(current, itemsTotals, rescaleDecimal);
  return Math.min(Number(couponValue ?? 0) || current, itemsTotals[itemsTotals.length - 1]);
}

/** Desconto (-) ou acréscimo (+) de retirada que a API grava ao salvar; null = falta a configuração de entrega. */
export function editedPickupAdjustment(input: {
  current: number;
  wasPickup: boolean;
  isPickup: boolean;
  config: { pickup_adjustment_type?: string | null; pickup_adjustment_value?: number | string | null; pickup_value_type?: string | null } | null | undefined;
  itemsTotals: number[];
}): number | null {
  const { current, wasPickup, isPickup, config, itemsTotals } = input;
  if (!isPickup) return wasPickup ? 0 : current;
  if (!wasPickup) {
    if (!config) return null;
    return ruleAdjustment(
      { type: config.pickup_adjustment_type, value: config.pickup_adjustment_value, valueType: config.pickup_value_type },
      itemsTotals[itemsTotals.length - 1],
    );
  }
  if (!current || itemsTotals.length < 2) return current;
  if (!config) return null;
  const isPercentage = config.pickup_value_type === 'percentage' && !!config.pickup_adjustment_type && config.pickup_adjustment_type !== 'none';
  return isPercentage ? rescaleChain(current, itemsTotals, rescaleFloat) : current;
}
