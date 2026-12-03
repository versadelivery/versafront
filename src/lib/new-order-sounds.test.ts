import test from "node:test"
import assert from "node:assert/strict"
import { NEW_ORDER_SOUNDS, SOUND_FILES, newOrderNotes, resolveNewOrderSound } from "./new-order-sounds.ts"

test("tem 4 sons, cada um com notas válidas e audíveis (ou arquivo)", () => {
  assert.equal(NEW_ORDER_SOUNDS.length, 4)
  for (const { id } of NEW_ORDER_SOUNDS) {
    const notes = newOrderNotes(id)
    if (SOUND_FILES[id]) continue
    assert.ok(notes.length > 0, id)
    for (const n of notes) {
      assert.ok(n.at >= 0 && n.duration > 0 && n.frequency > 0 && n.endFrequency > 0 && n.level > 0 && n.level <= 1, `${id} ${JSON.stringify(n)}`)
    }
  }
})

test("os 4 sons são diferentes entre si", () => {
  const sigs = NEW_ORDER_SOUNDS.map(({ id }) => JSON.stringify(newOrderNotes(id)) + (SOUND_FILES[id] ?? ""))
  assert.equal(new Set(sigs).size, 4)
})

test("valor salvo inválido volta para o padrão", () => {
  assert.equal(resolveNewOrderSound(undefined), "coins")
  assert.equal(resolveNewOrderSound("xyz"), "coins")
  assert.equal(resolveNewOrderSound("bell"), "bell")
})
