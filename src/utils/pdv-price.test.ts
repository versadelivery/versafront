import test from "node:test";
import assert from "node:assert/strict";
import { pdvLineUnitPrice, pdvStartingPrice } from "./pdv-price.ts";

test("montagem: base 0 + etapas = preço da linha (pizza 2 sabores 24 + 26)", () => {
  assert.equal(pdvLineUnitPrice({ basePrice: 0, steps: 50 }), 50);
});

test("etapas somam com base, adicionais e complementos", () => {
  assert.equal(pdvLineUnitPrice({ basePrice: 10, extras: 2.5, complements: 1.25, steps: 30 }), 43.75);
});

test("item por peso: etapas não multiplicam pelo peso (igual à API)", () => {
  assert.equal(pdvLineUnitPrice({ basePrice: 40, weight: 0.5, steps: 10 }), 30);
});

test("arredonda em 2 casas como a API", () => {
  assert.equal(pdvLineUnitPrice({ basePrice: 10.005 }), 10.01);
});

test("a partir de: só quando tem etapas e o mínimo passa do base", () => {
  const steps = { data: [{}] };
  assert.equal(pdvStartingPrice({ price: 0, starting_price: 46, steps }), 46);
  assert.equal(pdvStartingPrice({ price: 20, starting_price: 20, steps }), null);
  assert.equal(pdvStartingPrice({ price: 0, starting_price: 46, steps: { data: [] } }), null);
  assert.equal(pdvStartingPrice({ price: 30, price_with_discount: 25, starting_price: 25, steps }), null);
  assert.equal(pdvStartingPrice({ price: 30, price_with_discount: 25, starting_price: 40, steps }), 40);
});

import { lineTotal } from "./pdv-price.ts";

test("loja: quantidade multiplica a unidade inteira (base + adicionais + etapas), igual à API", () => {
  assert.equal(lineTotal({ basePrice: 0, steps: 50, quantity: 2 }), 100);
  assert.equal(lineTotal({ basePrice: 10, extras: 5, steps: 30, quantity: 3 }), 135);
  assert.equal(lineTotal({ basePrice: 12, quantity: 1 }), 12);
});

test("loja: item por peso não multiplica por quantidade (peso entra na unidade)", () => {
  assert.equal(lineTotal({ basePrice: 40, weight: 0.5, extras: 2, quantity: 1 }), 22);
});
