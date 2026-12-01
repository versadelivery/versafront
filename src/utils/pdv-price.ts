// Mesma conta da API (OrderItems::Interactors::CalculateTotal) para o preço de UMA unidade da linha no PDV.
// A etapa de montagem entra como adicional: não recebe desconto e, em item por peso, não multiplica pelo peso.
export function pdvLineUnitPrice(input: {
  basePrice: number;
  weight?: number;
  extras?: number;
  complements?: number;
  steps?: number;
}): number {
  const base = input.weight ? input.basePrice * input.weight : input.basePrice;
  const total = base + (input.extras ?? 0) + (input.complements ?? 0) + (input.steps ?? 0);
  return Math.round(total * 100) / 100;
}

// Total da linha como a API (CalculateTotal): (base + adicionais + complementos + etapas) × quantidade.
// Item por peso não tem seletor de quantidade (quantidade 1), então o peso já entra na unidade.
export function lineTotal(input: { basePrice: number; weight?: number; extras?: number; complements?: number; steps?: number; quantity?: number }): number {
  return Math.round(pdvLineUnitPrice(input) * (input.quantity ?? 1) * 100) / 100;
}

// Item de montagem tem preço base 0: o catálogo mostra "A partir de" (starting_price, vindo da API).
// Devolve o valor quando deve ser exibido assim, ou null para mostrar o preço normal.
export function pdvStartingPrice(attrs: {
  price?: number | string | null;
  price_with_discount?: number | string | null;
  starting_price?: number | string | null;
  steps?: { data?: unknown[] } | null;
}): number | null {
  const hasSteps = (attrs.steps?.data?.length ?? 0) > 0;
  const discounted = attrs.price_with_discount && Number(attrs.price_with_discount) !== Number(attrs.price);
  const base = Number(discounted ? attrs.price_with_discount : attrs.price) || 0;
  const starting = Number(attrs.starting_price ?? base);
  return hasSteps && starting > base ? starting : null;
}
