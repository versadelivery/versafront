// Ordem das formas de pagamento escolhida pelo lojista (Configurações > Meios de Pagamento).
// A primeira forma ativa da lista é a que já vem selecionada no site, no PDV e no app.
export const ORDERABLE_METHODS = ['cash', 'credit', 'debit', 'food_voucher', 'store_credit', 'manual_pix'] as const

const ALIASES: Record<string, string> = {
  asaas_pix: 'manual_pix',
  pix: 'manual_pix',
  credit_card: 'credit',
  debit_card: 'debit',
}

const canonical = (key: string) => ALIASES[key] ?? key

// Ordem vazia = mantém a ordem original da tela. Formas fora da lista vão para o fim, na ordem original.
export function sortByPaymentOrder<T>(items: T[], order: string[] | null | undefined, keyOf: (item: T) => string): T[] {
  if (!order || order.length === 0) return items
  const rank = (item: T) => {
    const index = order.indexOf(canonical(keyOf(item)))
    return index === -1 ? order.length : index
  }
  return items
    .map((item, position) => ({ item, position }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.position - b.position)
    .map(({ item }) => item)
}
