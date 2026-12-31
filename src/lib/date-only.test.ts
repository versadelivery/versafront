import test from "node:test"
import assert from "node:assert/strict"
import { formatDateOnly } from "./date-only.ts"

test("mostra o mesmo dia que veio, sem passar pelo fuso", () => {
  assert.equal(formatDateOnly("2027-01-01"), "01/01/2027")
  assert.equal(formatDateOnly("2027-01-03"), "03/01/2027")
})

test("vazio vira traço", () => {
  assert.equal(formatDateOnly(""), "-")
  assert.equal(formatDateOnly(null), "-")
  assert.equal(formatDateOnly(undefined), "-")
})
