import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveDeliveryFee,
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
