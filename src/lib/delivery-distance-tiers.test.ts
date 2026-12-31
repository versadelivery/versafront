import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { draftsToTiers, newTierDraft, tiersToDrafts, validateDrafts } from "./delivery-distance-tiers.ts";

const bounded = [
  { min_km: 0, max_km: 3, amount: 5, min_value_free_delivery: null },
  { min_km: 3, max_km: 5, amount: 8, min_value_free_delivery: 60 },
  { min_km: 5, max_km: 10, amount: 12, min_value_free_delivery: null },
];
const withLast = (upToKm: string) => {
  const drafts = tiersToDrafts(bounded);
  return [...drafts.slice(0, 2), { ...drafts[2], upToKm }];
};

describe("faixas de entrega por km", () => {
  it("A1: abrir e salvar mantém o limite da última faixa e o mínimo grátis", () => {
    const drafts = tiersToDrafts(bounded);
    assert.equal(validateDrafts(drafts), null);
    assert.deepEqual(draftsToTiers(drafts), bounded);
  });

  it("A3: última vazia é sem limite", () => {
    assert.equal(validateDrafts(withLast("")), null);
    assert.equal(draftsToTiers(withLast(""))[2].max_km, null);
  });

  it("A4: última menor, igual ou inválida dá erro", () => {
    for (const value of ["5", "4", ",", "abc"]) assert.notEqual(validateDrafts(withLast(value)), null, value);
  });

  it("A5: apagar a última mantém o limite da anterior", () => {
    const drafts = tiersToDrafts(bounded).slice(0, 2);
    assert.equal(validateDrafts(drafts), null);
    assert.equal(draftsToTiers(drafts)[1].max_km, 5);
  });

  it("A6: faixa nova antes da última não tira o limite e vazia dá erro", () => {
    const drafts = tiersToDrafts(bounded);
    const added = [drafts[0], drafts[1], newTierDraft(), drafts[2]];
    assert.notEqual(validateDrafts(added), null);
    assert.equal(draftsToTiers(added)[3].max_km, 10);
  });

  it("A7: limite quebrado aparece com vírgula e grava com ponto", () => {
    const drafts = tiersToDrafts([{ min_km: 0, max_km: 2.5, amount: 5, min_value_free_delivery: null }]);
    assert.equal(drafts[0].upToKm, "2,5");
    assert.equal(draftsToTiers(drafts)[0].max_km, 2.5);
  });

  it("A8: só a última pode ficar vazia", () => {
    const drafts = tiersToDrafts(bounded);
    assert.notEqual(validateDrafts([drafts[0], { ...drafts[1], upToKm: "" }, drafts[2]]), null);
  });

  it("A9: loja sem faixas recebe a sugestão 3, 5, 10 e sem limite", () => {
    assert.deepEqual(tiersToDrafts([]).map(d => d.upToKm), ["3", "5", "10", ""]);
  });
});
