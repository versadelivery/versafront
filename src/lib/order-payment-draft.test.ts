import test from "node:test";
import assert from "node:assert/strict";
import { draftAdjustment, draftCashDue, draftError, draftFromOrder, draftPayload, draftsEqual, withRestInSecond, type PaymentDraft } from "./order-payment-draft.ts";

const rules: Record<string, { type: string; value: number; valueType: string }> = {
  cash: { type: "discount", value: 10, valueType: "percentage" },
  credit: { type: "surcharge", value: 5, valueType: "percentage" },
};
const ruleOf = (m: string) => rules[m];
const split = (a: string, b: string, x: string, y: string): PaymentDraft => ({ split: true, method: a, parts: [{ method: a, amount: x }, { method: b, amount: y }] });

test("rascunho vem do pedido: fatia = valor final - acréscimo", () => {
  const d = draftFromOrder({ payment_method: "cash", change_for: 50, payments: [{ payment_method: "cash", amount: 36, adjustment_amount: -4 }, { payment_method: "credit", amount: 63, adjustment_amount: 3 }] });
  assert.equal(d.split, true);
  assert.deepEqual(d.parts.map((p) => p.amount), ["40", "60"]);
  assert.equal(d.changeFor, "50");
  assert.equal(draftFromOrder({ payment_method: "debit" }).split, false);
});

test("acréscimo por forma: único e dividido", () => {
  assert.equal(draftAdjustment({ split: false, method: "credit", parts: [] }, ruleOf, 100, 100), 5);
  assert.equal(draftAdjustment({ split: false, method: "debit", parts: [] }, ruleOf, 100, 100), 0);
  assert.equal(draftAdjustment(split("cash", "credit", "40", "60"), ruleOf, 100, 100), -1); // -4 + 3
});

test("erro: soma menor, maior, formas iguais, valores vazios", () => {
  assert.match(draftError(split("cash", "credit", "40", "50"), 100)!, /inferior/);
  assert.match(draftError(split("cash", "credit", "40", "70"), 100)!, /acima/);
  assert.match(draftError(split("cash", "cash", "40", "60"), 100)!, /diferentes/);
  assert.match(draftError(split("cash", "credit", "", "60"), 100)!, /valor/);
  assert.equal(draftError(split("cash", "credit", "40", "60"), 100), null);
  assert.equal(draftError({ split: false, method: "cash", parts: [] }, 100), null);
});

test("troco: valida contra parcela em dinheiro e limpa fora de dinheiro", () => {
  const singleCash: PaymentDraft = { split: false, method: "cash", parts: [], changeFor: "80" };
  const dueSingle = draftCashDue(singleCash, 100, 100, ruleOf);
  assert.equal(dueSingle, 90);
  assert.match(draftError(singleCash, 100, dueSingle)!, /troco/);
  assert.equal(draftError({ ...singleCash, changeFor: "100" }, 100, dueSingle), null);
  assert.deepEqual(draftPayload({ ...singleCash, changeFor: "100" }), { payment_method: "cash", change_for: 100 });
  assert.deepEqual(draftPayload({ split: false, method: "manual_pix", parts: [], changeFor: "100" }), { payment_method: "manual_pix", change_for: null });

  const splitCash: PaymentDraft = { ...split("cash", "credit", "40", "60"), changeFor: "50" };
  assert.equal(draftCashDue(splitCash, 100, 100, ruleOf), 36);
  assert.equal(draftError(splitCash, 100, 36), null);
  assert.deepEqual(draftPayload(splitCash), {
    payments: [{ payment_method: "cash", amount: 40 }, { payment_method: "credit", amount: 60 }],
    change_for: 50,
  });
});

test("payload: única manda payment_method, dividida manda as fatias", () => {
  assert.deepEqual(draftPayload({ split: false, method: "pix", parts: [] }), { payment_method: "pix" });
  assert.deepEqual(draftPayload(split("cash", "credit", "40,50", "59,5")), { payments: [{ payment_method: "cash", amount: 40.5 }, { payment_method: "credit", amount: 59.5 }] });
});

test("1º valor preenche o restante na 2ª fatia; igual detecta mudança", () => {
  const d = withRestInSecond(split("cash", "credit", "30", ""), 100);
  assert.equal(d.parts[1].amount, "70");
  assert.equal(draftsEqual(d, split("cash", "credit", "30", "70")), true);
  assert.equal(draftsEqual(d, split("cash", "debit", "30", "70")), false);
});

test("pedido dividido com valor novo: mesma proporção da API, a última parte leva o centavo", async () => {
  const { rescaleDraft } = await import("./order-payment-draft.ts");
  const draft: PaymentDraft = { split: true, method: "cash", parts: [{ method: "cash", amount: "10" }, { method: "credit", amount: "20" }] };
  assert.deepEqual(rescaleDraft(draft, 40).parts.map((p) => p.amount), ["13,33", "26,67"]);
  assert.deepEqual(rescaleDraft(draft, 30).parts.map((p) => p.amount), ["10", "20"]);
  const half: PaymentDraft = { ...draft, parts: [{ method: "cash", amount: "10" }, { method: "credit", amount: "10" }] };
  assert.deepEqual(rescaleDraft(half, 20.01).parts.map((p) => p.amount), ["10,01", "10"]);
  const single: PaymentDraft = { ...draft, split: false };
  assert.equal(rescaleDraft(single, 40), single);
});
