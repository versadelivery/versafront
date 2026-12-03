import { test } from "node:test"
import assert from "node:assert/strict"
import { unitPriceFromTotal } from "./unit-price.ts"

test("item de 2 sabores com base 0: unidade = total da linha / quantidade", () => {
  assert.equal(unitPriceFromTotal(47, 1), 47)
  assert.equal(unitPriceFromTotal(94, 2), 47)
})

test("sem total ou quantidade válida usa o fallback", () => {
  assert.equal(unitPriceFromTotal(undefined, 1, 12), 12)
  assert.equal(unitPriceFromTotal(30, 0, 12), 12)
})
