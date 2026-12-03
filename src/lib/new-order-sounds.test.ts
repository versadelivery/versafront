import test from "node:test"
import assert from "node:assert/strict"
import { NEW_ORDER_SOUNDS, newOrderNotes, resolveNewOrderSound } from "./new-order-sounds.ts"

test("tem 3 sons, cada um com notas válidas e audíveis", () => {
  assert.equal(NEW_ORDER_SOUNDS.length, 3)
  for (const { id } of NEW_ORDER_SOUNDS) {
    const notes = newOrderNotes(id)
    assert.ok(notes.length > 0, id)
    for (const n of notes) {
      assert.ok(n.at >= 0 && n.duration > 0 && n.frequency > 0 && n.endFrequency > 0 && n.level > 0 && n.level <= 1, `${id} ${JSON.stringify(n)}`)
    }
  }
})

test("os 3 sons são diferentes entre si", () => {
  const sigs = NEW_ORDER_SOUNDS.map(({ id }) => JSON.stringify(newOrderNotes(id)))
  assert.equal(new Set(sigs).size, 3)
})

test("valor salvo inválido volta para o padrão", () => {
  assert.equal(resolveNewOrderSound(undefined), "coins")
  assert.equal(resolveNewOrderSound("xyz"), "coins")
  assert.equal(resolveNewOrderSound("bell"), "bell")
})
