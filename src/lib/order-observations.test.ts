import { test } from "node:test";
import assert from "node:assert/strict";
import { orderObservations } from "./order-observations.ts";

test("pedido e entrega saem separados, sem repetir o texto único", () => {
  assert.deepEqual(
    orderObservations({ withdrawal: false, observation: "sem talher\nOBS. DA ENTREGA: portão azul", order_observation: "sem talher", delivery_observation: "portão azul" }),
    { order: "sem talher", delivery: "portão azul" }
  );
  // Só a da entrega: null na do pedido é resposta, não falta da chave
  assert.deepEqual(
    orderObservations({ withdrawal: false, observation: "OBS. DA ENTREGA: portão azul", order_observation: null, delivery_observation: "portão azul" }),
    { order: "", delivery: "portão azul" }
  );
});

test("API antiga: o texto único vale como observação do pedido", () => {
  assert.deepEqual(orderObservations({ withdrawal: false, observation: " sem talher " }), { order: "sem talher", delivery: "" });
});

test("retirada nunca mostra a da entrega", () => {
  assert.deepEqual(orderObservations({ withdrawal: true, order_observation: "sem talher", delivery_observation: "portão azul" }), { order: "sem talher", delivery: "" });
  assert.deepEqual(orderObservations(undefined), { order: "", delivery: "" });
});
