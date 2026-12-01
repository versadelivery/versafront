import test from "node:test";
import assert from "node:assert/strict";
import { wizardAction, pageAfterPick } from "./option-wizard.ts";

test("fora do modo etapas (computador) ou na última página: adicionar", () => {
  assert.equal(wizardAction({ wizard: false, isLast: false, pageKey: "step:1" }), "add");
  assert.equal(wizardAction({ wizard: true, isLast: true, pageKey: "extras" }), "add");
});

test("etapa obrigatória sem resposta: sem botão de avançar (escolher já avança)", () => {
  assert.equal(wizardAction({ wizard: true, isLast: false, pageKey: "step:1", stepRequired: true, stepAnswered: false }), "wait");
});

test("etapa já respondida (voltou): pode seguir", () => {
  assert.equal(wizardAction({ wizard: true, isLast: false, pageKey: "step:1", stepRequired: true, stepAnswered: true }), "next");
});

test("etapa opcional sem resposta: pular", () => {
  assert.equal(wizardAction({ wizard: true, isLast: false, pageKey: "step:2", stepRequired: false, stepAnswered: false }), "skip");
});

test("seleção múltipla (preparo/adicionais) segue pelo botão", () => {
  assert.equal(wizardAction({ wizard: true, isLast: false, pageKey: "methods" }), "next");
  assert.equal(wizardAction({ wizard: true, isLast: false, pageKey: "weight" }), "next");
});

test("depois de escolher: vai para a próxima página; na última, fica", () => {
  const pages = ["step:1", "step:2", "extras"];
  assert.equal(pageAfterPick(pages, "step:1"), 1);
  assert.equal(pageAfterPick(pages, "step:2"), 2);
  assert.equal(pageAfterPick(pages, "extras"), null);
  assert.equal(pageAfterPick(pages, "inexistente"), null);
});

import { chosenSummary, shortStepLabel } from "./option-wizard.ts";

test("chip: tira o 'Escolha' do nome da etapa", () => {
  assert.equal(shortStepLabel("Escolha Primeiro Sabor"), "Primeiro Sabor");
  assert.equal(shortStepLabel("Escolha a Borda"), "Borda");
  assert.equal(shortStepLabel("Tamanho"), "Tamanho");
});

test("resumo: só etapas respondidas e fora a atual", () => {
  const steps = [
    { id: "1", name: "Escolha Primeiro Sabor", options: [{ id: "a", name: "Frango" }, { id: "b", name: "Atum" }] },
    { id: "2", name: "Escolha Segundo Sabor", options: [{ id: "c", name: "Calabresa" }] },
    { id: "3", name: "Borda", options: [{ id: "d", name: "Catupiry" }] },
  ];
  assert.deepEqual(chosenSummary(steps, { "1": "b" }, "step:2"), [{ key: "step:1", label: "Primeiro Sabor", value: "Atum" }]);
  assert.deepEqual(chosenSummary(steps, { "1": "b", "2": "c" }, "step:2").map((i) => i.key), ["step:1"]);
  assert.deepEqual(chosenSummary(steps, {}, "step:1"), []);
  assert.deepEqual(chosenSummary(steps, { "1": "zzz" }, "extras"), []);
});
