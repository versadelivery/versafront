/** Campos de observação como a API devolve; `observation` é o texto único dos clientes antigos (pedido + entrega) */
export interface OrderObservationFields {
  withdrawal?: boolean | null;
  observation?: string | null;
  order_observation?: string | null;
  delivery_observation?: string | null;
}

/**
 * Observação do pedido e da entrega, cada uma no seu texto. `observation` só vale quando a API ainda não manda
 * a chave `order_observation` (null é resposta válida): junto com a da entrega, o texto sairia repetido.
 */
export function orderObservations(order: OrderObservationFields | null | undefined): { order: string; delivery: string } {
  const text = (value: unknown) => String(value ?? "").trim();
  if (!order) return { order: "", delivery: "" };
  return {
    order: text(order.order_observation === undefined ? order.observation : order.order_observation),
    delivery: order.withdrawal ? "" : text(order.delivery_observation),
  };
}
