import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveDeliveryFee,
  editedOrderDeliveryFee,
  getStorefrontFreeDeliveryBadge,
  getStorefrontFreeDeliveryDetail,
  validateFreeDeliveryFields,
  type NormalizedDeliveryConfig,
} from "./free-delivery.ts";

const neighborhoodConfig: NormalizedDeliveryConfig = {
  delivery_fee_kind: "per_neighborhood",
  amount: 5,
  min_value_free_delivery: null,
  neighborhoods: [
    { id: "1", name: "Centro", amount: 3, min_value_free_delivery: 50 },
    { id: "2", name: "Barra", amount: 6, min_value_free_delivery: null },
  ],
};

const kmConfig: NormalizedDeliveryConfig = {
  delivery_fee_kind: "per_km",
  amount: 0,
  min_value_free_delivery: 80,
  max_delivery_distance_km: 10,
  neighborhoods: [],
};

const fixedConfig: NormalizedDeliveryConfig = {
  delivery_fee_kind: "fixed",
  amount: 7,
  min_value_free_delivery: 60,
  neighborhoods: [],
};

describe("resolveDeliveryFee", () => {
  it("grants free delivery to entire mixed cart in selected neighborhood", () => {
    const pizza = {
      name: "Pizza Calabresa",
      free_delivery_enabled: true,
      free_delivery_scope: "selected_neighborhoods" as const,
      free_delivery_neighborhood_ids: [1],
    };
    const refri = { name: "Refrigerante 2L", free_delivery_enabled: false };
    const salgado = { name: "Salgado", free_delivery_enabled: false };

    const res = resolveDeliveryFee({
      config: neighborhoodConfig,
      items: [pizza, refri, salgado],
      itemsTotal: 45,
      neighborhoodId: "1",
    });

    assert.equal(res.fee, 0);
    assert.equal(res.isFree, true);
    assert.equal(res.freeReason, "item");
    assert.equal(res.qualifyingItemName, "Pizza Calabresa");
  });

  it("charges normal neighborhood fee when neighborhood is not selected", () => {
    const pizza = {
      name: "Pizza Calabresa",
      free_delivery_enabled: true,
      free_delivery_scope: "selected_neighborhoods" as const,
      free_delivery_neighborhood_ids: [1],
    };

    const res = resolveDeliveryFee({
      config: neighborhoodConfig,
      items: [pizza],
      itemsTotal: 45,
      neighborhoodId: "2",
    });

    assert.equal(res.fee, 6);
    assert.equal(res.isFree, false);
    assert.equal(res.freeReason, null);
  });

  it("does not double-discount when both item free delivery and neighborhood threshold apply", () => {
    const pizza = {
      name: "Pizza Calabresa",
      free_delivery_enabled: true,
      free_delivery_scope: "selected_neighborhoods" as const,
      free_delivery_neighborhood_ids: [1],
    };

    const res = resolveDeliveryFee({
      config: neighborhoodConfig,
      items: [pizza],
      itemsTotal: 60,
      neighborhoodId: "1",
    });

    assert.equal(res.fee, 0);
    assert.equal(res.freeByItem, true);
    assert.equal(res.freeByThreshold, true);
    assert.equal(res.fee >= 0, true);
  });

  it("handles per_km max_distance inclusively and charges above limit", () => {
    const pizza = {
      name: "Pizza KM",
      free_delivery_enabled: true,
      free_delivery_scope: "max_distance" as const,
      free_delivery_max_distance_km: 5,
    };

    const within = resolveDeliveryFee({
      config: kmConfig,
      items: [pizza],
      itemsTotal: 40,
      quoteAmount: 8,
      quoteTierAmount: 8,
      quoteDistanceKm: 5,
    });
    assert.equal(within.fee, 0);
    assert.equal(within.freeReason, "item");

    const above = resolveDeliveryFee({
      config: kmConfig,
      items: [pizza],
      itemsTotal: 40,
      quoteAmount: 10,
      quoteTierAmount: 10,
      quoteDistanceKm: 5.1,
    });
    assert.equal(above.fee, 10);
    assert.equal(above.isFree, false);
  });

  it("handles fixed delivery mode for all_areas", () => {
    const item = {
      name: "Combo",
      free_delivery_enabled: true,
      free_delivery_scope: "all_areas" as const,
    };

    const res = resolveDeliveryFee({
      config: fixedConfig,
      items: [item],
      itemsTotal: 30,
    });
    assert.equal(res.fee, 0);
    assert.equal(res.freeReason, "item");
  });
});

// Loja por km dos casos P-01 a P-17: taxas 5, 9 e 15, mínimo próprio só onde o caso manda
const kmShop = (minimums: Array<string | null>, general: string | null) => ({
  delivery_fee_kind: "per_km",
  amount: "0.0",
  min_value_free_delivery: general,
  distanceTiers: [["0.0", "3.0", "5.0"], ["3.0", "7.0", "9.0"], ["7.0", "12.0", "15.0"]].map(([min_km, max_km, amount], i) => ({
    min_km, max_km, amount, min_value_free_delivery: minimums[i] ?? null,
  })),
});

describe("mínimo de frete grátis por faixa de km", () => {
  const cases: Array<[string, number, Array<string | null>, string | null, number, number]> = [
    ["P-01 abaixo do mínimo da faixa", 5, [null, "50.0"], null, 49.99, 9],
    ["P-02 igual ao mínimo da faixa", 5, [null, "50.0"], null, 50, 0],
    ["P-03 geral maior não vale", 5, [null, "50.0"], "150.0", 49.99, 9],
    ["P-04 faixa manda", 5, [null, "50.0"], "150.0", 50, 0],
    ["P-05 faixa maior que o geral", 5, [null, "200.0"], "150.0", 160, 9],
    ["P-06 atinge o da faixa", 5, [null, "200.0"], "150.0", 200, 0],
    ["P-07 faixa vazia segue o geral", 2, [null], "150.0", 149.99, 5],
    ["P-08 faixa vazia, geral atingido", 2, [null], "150.0", 150, 0],
    ["P-09 sem mínimo nenhum", 2, [null], null, 500, 5],
    ["P-10 zero é sem mínimo", 2, ["0.0"], null, 50, 5],
    ["P-11 2,99 km fica na primeira faixa", 2.99, [null, "50.0"], null, 60, 5],
    ["P-12 3,00 km já é a segunda", 3, [null, "50.0"], null, 60, 0],
    ["P-13 7,00 km já é a terceira", 7, [null, "50.0"], null, 60, 15],
  ];
  for (const [name, distanceKm, minimums, general, itemsTotal, fee] of cases) {
    it(name, () => {
      const input = { currentFee: 99, typeChanged: false, splitPayment: false, rawConfig: kmShop(minimums, general), items: [], itemsTotal, distanceKm };
      assert.equal(editedOrderDeliveryFee({ ...input, itemsChanged: true }), fee);
      // Só abrir a edição não reprecifica
      assert.equal(editedOrderDeliveryFee({ ...input, itemsChanged: false }), 99);
    });
  }

  it("P-15 item com frete grátis vence a faixa; P-17 dividido mantém a taxa gravada", () => {
    const input = { currentFee: 9, itemsChanged: true, typeChanged: false, rawConfig: kmShop([null, "50.0"], null), itemsTotal: 49.99, distanceKm: 5 };
    assert.equal(editedOrderDeliveryFee({ ...input, splitPayment: false, items: [{ free_delivery_enabled: true, free_delivery_scope: "all_areas" }] }), 0);
    assert.equal(editedOrderDeliveryFee({ ...input, splitPayment: true, itemsTotal: 60, items: [] }), 9);
  });

  it("sem faixa ou bairro que cubra o pedido, a taxa gravada fica", () => {
    const input = { currentFee: 7, itemsChanged: true, typeChanged: false, splitPayment: false, items: [], itemsTotal: 500 };
    assert.equal(editedOrderDeliveryFee({ ...input, rawConfig: kmShop([], null), distanceKm: 12 }), 7);
    assert.equal(editedOrderDeliveryFee({ ...input, rawConfig: neighborhoodConfig, neighborhoodId: "9" }), 7);
    assert.equal(editedOrderDeliveryFee({ ...input, rawConfig: neighborhoodConfig, neighborhoodId: 1 }), 0);
  });

  it("E2-19 sem a configuração de entrega a taxa é desconhecida, não a gravada", () => {
    const input = { currentFee: 0, itemsChanged: true, typeChanged: false, splitPayment: false, items: [], itemsTotal: 49.99, rawConfig: undefined };
    assert.equal(editedOrderDeliveryFee(input), null);
    // O que não mexe na taxa continua podendo salvar
    assert.equal(editedOrderDeliveryFee({ ...input, itemsChanged: false }), 0);
    assert.equal(editedOrderDeliveryFee({ ...input, splitPayment: true }), 0);
  });
});

describe("storefront badges & validation", () => {
  it("formats distinct badges per scope", () => {
    assert.equal(
      getStorefrontFreeDeliveryBadge(
        { free_delivery_enabled: true, free_delivery_scope: "all_areas" },
        neighborhoodConfig
      ),
      "Frete grátis"
    );
    assert.equal(
      getStorefrontFreeDeliveryBadge(
        {
          free_delivery_enabled: true,
          free_delivery_scope: "selected_neighborhoods",
          free_delivery_neighborhood_ids: [1],
        },
        neighborhoodConfig
      ),
      "Frete grátis em bairros selecionados."
    );
    const rule = { free_delivery_enabled: true, free_delivery_scope: "selected_neighborhoods", free_delivery_neighborhood_ids: [1] };
    // cliente com bairro gravado fora do benefício não vê o aviso; dentro dele, vê
    assert.equal(getStorefrontFreeDeliveryBadge(rule, neighborhoodConfig, 2), null);
    assert.equal(getStorefrontFreeDeliveryBadge(rule, neighborhoodConfig, 1), "Frete grátis em bairros selecionados.");
    assert.equal(getStorefrontFreeDeliveryBadge(rule, neighborhoodConfig, null), "Frete grátis em bairros selecionados.");
    assert.equal(
      getStorefrontFreeDeliveryBadge(
        {
          free_delivery_enabled: true,
          free_delivery_scope: "max_distance",
          free_delivery_max_distance_km: 4.5,
        },
        kmConfig
      ),
      "Frete grátis até 4,5 km"
    );
  });

  it("resolves neighborhood names in storefront detail message", () => {
    assert.equal(
      getStorefrontFreeDeliveryDetail(
        {
          free_delivery_enabled: true,
          free_delivery_scope: "selected_neighborhoods",
          free_delivery_neighborhood_ids: [1],
        },
        neighborhoodConfig
      ),
      "Frete grátis para todo o pedido no bairro: Centro."
    );
  });

  it("validates form fields cleanly", () => {
    assert.ok(
      validateFreeDeliveryFields({
        enabled: true,
        scope: "selected_neighborhoods",
        maxDistanceKm: "",
        neighborhoodIds: [],
        deliveryFeeKind: "per_neighborhood",
      })
    );
    assert.ok(
      validateFreeDeliveryFields({
        enabled: true,
        scope: "max_distance",
        maxDistanceKm: "0",
        neighborhoodIds: [],
        deliveryFeeKind: "per_km",
      })
    );
    assert.equal(
      validateFreeDeliveryFields({
        enabled: true,
        scope: "max_distance",
        maxDistanceKm: "3,5",
        neighborhoodIds: [],
        deliveryFeeKind: "per_km",
      }),
      null
    );
  });
});
