// Preço de UMA unidade da linha como o cliente deve ver: inclui sabores/etapas, adicionais e complementos.
// O preço base do item pode ser R$ 0,00 (montagem, "2 sabores"): o valor real está na soma das etapas.
export function unitPriceFromTotal(totalPrice: number | string | null | undefined, quantity: number | string | null | undefined, fallback = 0): number {
  const total = Number(totalPrice)
  const qty = Number(quantity)
  if (!Number.isFinite(total) || !(qty > 0)) return fallback
  return Math.round((total / qty) * 100) / 100
}
