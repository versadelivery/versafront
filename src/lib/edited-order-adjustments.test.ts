import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editedCouponDiscount, editedPickupAdjustment } from './edited-order-adjustments.ts';

const pct = { pickup_adjustment_type: 'discount', pickup_adjustment_value: 5, pickup_value_type: 'percentage' };
const fixo = { pickup_adjustment_type: 'surcharge', pickup_adjustment_value: 2, pickup_value_type: 'fixed' };

const pickup: Array<[number, boolean, boolean, typeof pct | null, number[], number | null]> = [
  [-5.25, true, true, pct, [100, 50], -2.63],
  [-121.39, true, true, pct, [20.48, 30.72], -182.08],
  [-5, true, true, pct, [100], -5],
  [0, true, true, pct, [100, 50], 0],
  [2, true, true, fixo, [100, 50], 2],
  [-5, true, true, null, [100, 50], null],
  [-5, true, true, null, [100], -5],
  [0, false, true, pct, [500, 475], -23.75],
  [0, false, true, fixo, [100], 2],
  [0, false, true, null, [100], null],
  [-5, true, false, null, [100], 0],
];

test('ajuste de retirada igual ao que a API grava', () => {
  for (const [current, wasPickup, isPickup, config, itemsTotals, expected] of pickup) {
    assert.equal(editedPickupAdjustment({ current, wasPickup, isPickup, config, itemsTotals }), expected, JSON.stringify([current, wasPickup, isPickup, itemsTotals]));
  }
});

const coupon: Array<[number, boolean, string, number | null, number[], number]> = [
  [67.33, true, 'percentage', null, [363.62, 545.43], 101],
  // Prova a cadeia: direto de 100 para 66,67 daria 6,67
  [10, true, 'percentage', null, [100, 33.33, 66.67], 6.66],
  [20, true, 'fixed', 20, [100, 15], 15],
  [15, true, 'fixed', 20, [15, 100], 20],
  [10, false, 'percentage', null, [100, 50], 10],
];

test('desconto do cupom igual ao que a API grava', () => {
  for (const [current, hasCoupon, discountType, couponValue, itemsTotals, expected] of coupon) {
    assert.equal(editedCouponDiscount({ current, hasCoupon, discountType, couponValue, itemsTotals }), expected, JSON.stringify([current, itemsTotals]));
  }
});
