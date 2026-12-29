import test from "node:test"
import assert from "node:assert/strict"
import { validateOrder } from "./reorder-utils.ts"

const opt = (id: number, price: number) => ({ id: String(id), attributes: { name: `o${id}`, price } })
const step = (id: number, options: any[]) => ({ id: String(id), attributes: { name: `s${id}`, required: true, options: { data: options } } })
const shop = (steps: any[]) => ({
  data: { attributes: { catalog_groups: [{ id: "1", attributes: { active: true, items: [{ id: "7", attributes: {
    active: true, price: 0, price_with_discount: null, item_type: "unit", assembly_pricing_mode: "sum",
    extra: { data: [] }, prepare_method: { data: [] }, shared_complements: { data: [] }, steps: { data: steps },
  } }] } }] } },
})
const order = (selected: any[], quantity = 2) => ({ attributes: { items: { data: [{ attributes: {
  quantity, selected_steps: selected, catalog_item: { data: { id: "7", attributes: { name: "Pizza 2 Sabores" } } },
} }] } } }) as any
const sel = (s: number, o: number) => ({ catalog_item_step_id: s, catalog_item_step_option_id: o })

test("reorder de 2 sabores soma as etapas (base R$ 0)", () => {
  const r = validateOrder(order([sel(1, 10), sel(2, 20)]), shop([step(1, [opt(10, 24)]), step(2, [opt(20, 23)])]))
  assert.equal(r.allAvailable, true)
  assert.equal(r.cartItems[0].totalPrice, 94)
})

test("reorder com sabor removido do catálogo fica indisponível", () => {
  const r = validateOrder(order([sel(1, 10), sel(2, 99)]), shop([step(1, [opt(10, 24)]), step(2, [opt(20, 23)])]))
  assert.equal(r.allAvailable, false)
  assert.equal(r.cartItems.length, 0)
})

const weighed = { data: { attributes: { catalog_groups: [{ id: "1", attributes: { active: true, items: [{ id: "8", attributes: {
  active: true, price: 100, price_with_discount: null, item_type: "weight_per_kg", min_weight: "0.5", max_weight: "2",
  extra: { data: [] }, prepare_method: { data: [] }, shared_complements: { data: [] }, steps: { data: [] },
} }] } }] } } }
const weighedOrder = (attrs: object) => ({ attributes: { items: { data: [{ attributes: {
  quantity: 1, catalog_item: { data: { id: "8", attributes: { name: "Carne" } } }, ...attrs,
} }] } } }) as any

test("reorder usa o peso pedido, não o da balança, dentro dos limites do item", () => {
  const weight = (attrs: object) => validateOrder(weighedOrder(attrs), weighed).cartItems[0].weight
  assert.equal(weight({ weight: "0.48", weight_total: true, requested_weight: "0.5" }), 0.5)
  assert.equal(weight({ weight: "0.48" }), 0.5)
  assert.equal(weight({ weight: "2.1" }), 2)
  assert.equal(weight({ weight: "1.2", requested_weight: "1.4", quantity: 2, requested_weight_total: true }), 0.7)
})
