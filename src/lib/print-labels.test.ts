import test from "node:test"
import assert from "node:assert/strict"
import { assemblyLines, printLabel, withLabel } from "./print-labels.ts"

test("vazio usa o título padrão, texto usa o texto, 0 não imprime", () => {
  assert.equal(printLabel(undefined, "Montagem"), "Montagem")
  assert.equal(printLabel(null, "Montagem"), "Montagem")
  assert.equal(printLabel("   ", "Montagem"), "Montagem")
  assert.equal(printLabel("  Sabores ", "Montagem"), "Sabores")
  assert.equal(printLabel("0", "Montagem"), null)
  assert.equal(printLabel(" 0 ", "Montagem"), null)
  assert.equal(printLabel("00", "Montagem"), "00")
  assert.equal(printLabel("0,5 kg", "Montagem"), "0,5 kg")
})

test("withLabel junta título e texto, ou só o texto", () => {
  assert.equal(withLabel("Preparo", "bem passada"), "Preparo: bem passada")
  assert.equal(withLabel(null, "bem passada"), "bem passada")
})

test("etapas: título padrão = nome da etapa; 0 = só a opção; texto = texto", () => {
  const steps = [
    { step_name: "Escolha seu primeiro sabor", print_label: null, option_name: "Nata" },
    { step_name: "Escolha seu segundo sabor", print_label: "0", option_name: "Calabresa" },
    { step_name: "Borda", print_label: "Tipo de borda", option_name: "Cheddar" },
    { step_name: "Vazia", print_label: null, option_name: "  " },
  ]
  assert.deepEqual(assemblyLines(steps), ["Escolha seu primeiro sabor: Nata", "Calabresa", "Tipo de borda: Cheddar"])
  assert.deepEqual(assemblyLines(undefined), [])
})
