// Edição do pagamento de um pedido já criado (qualquer status): 1 forma ou 2 formas, com o acréscimo/desconto de cada forma.
// Regras puras (sem React). O servidor valida tudo de novo (Orders::Interactors::ChangePayment).
import { SPLIT_METHODS, parseMoney, round2, ruleAdjustment, formatBRL, type AdjustmentRule } from "./split-payment.ts";

export interface PaymentDraftPart { method: string; amount: string }
export interface PaymentDraft { split: boolean; method: string; parts: PaymentDraftPart[]; changeFor?: string }

/** Todas as formas que o painel pode registrar em um pedido */
export const PAYMENT_OPTIONS: { value: string; label: string }[] = [
  { value: "cash", label: "Dinheiro" },
  { value: "debit", label: "Cartão de Débito" },
  { value: "credit", label: "Cartão de Crédito" },
  { value: "manual_pix", label: "PIX" },
  { value: "asaas_pix", label: "PIX Automático" },
  { value: "store_credit", label: "Fiado (a receber)" },
  { value: "food_voucher", label: "Vale alimentação / refeição" },
];
export const SPLIT_OPTIONS = PAYMENT_OPTIONS.filter((o) => (SPLIT_METHODS as readonly string[]).includes(o.value));

const toText = (n: number) => String(round2(n)).replace(".", ",");

/** Rascunho a partir do pedido: `payments` traz o valor final de cada parte; a fatia (sem acréscimo) é valor - acréscimo */
export function draftFromOrder(order: {
  payment_method: string;
  change_for?: number | string | null;
  payments?: { payment_method: string; amount: number | string; adjustment_amount?: number | string }[];
}): PaymentDraft {
  const parts = order.payments ?? [];
  const rawChange = order.change_for != null && Number(order.change_for) > 0 ? toText(Number(order.change_for)) : undefined;
  if (parts.length === 2) {
    return {
      split: true,
      method: parts[0].payment_method,
      parts: parts.map((p) => ({ method: p.payment_method, amount: toText(Number(p.amount) - Number(p.adjustment_amount ?? 0)) })),
      ...(rawChange !== undefined && { changeFor: rawChange }),
    };
  }
  return {
    split: false,
    method: order.payment_method,
    parts: [{ method: "cash", amount: "" }, { method: "credit", amount: "" }],
    ...(rawChange !== undefined && { changeFor: rawChange }),
  };
}

export function draftCashDue(
  draft: PaymentDraft,
  baseTotal: number,
  itemsTotal: number,
  ruleOf: RuleOf,
): number | null {
  if (!draft.split) {
    if (draft.method !== "cash") return null;
    const adj = ruleAdjustment(ruleOf("cash"), itemsTotal);
    return Math.max(round2(baseTotal + adj), 0);
  }
  const cashPart = draft.parts.find((p) => p.method === "cash");
  if (!cashPart) return null;
  const amount = parseMoney(cashPart.amount);
  if (!Number.isFinite(amount) || !(amount > 0)) return 0;
  const adj = ruleAdjustment(ruleOf("cash"), itemsTotal, amount, baseTotal);
  return Math.max(round2(amount + adj), 0);
}

const normChange = (value?: string) => {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const parsed = parseMoney(trimmed);
  return Number.isFinite(parsed) ? String(parsed) : trimmed;
};

export const draftsEqual = (a: PaymentDraft, b: PaymentDraft) =>
  a.split === b.split
  && normChange(a.changeFor) === normChange(b.changeFor)
  && (a.split
    ? a.parts.every((p, i) => p.method === b.parts[i].method && parseMoney(p.amount) === parseMoney(b.parts[i].amount))
    : a.method === b.method);

/**
 * Pedido dividido cujo valor mudou sem o atendente mexer no pagamento: a API mantém a proporção das partes e a
 * última leva a sobra dos centavos (Orders::PaymentPlan.rescale). A prévia mostra as mesmas partes.
 */
export function rescaleDraft(draft: PaymentDraft, newBase: number): PaymentDraft {
  if (!draft.split) return draft;
  const [first, second] = draft.parts.map((p) => Math.round(parseMoney(p.amount) * 100));
  const oldBase = first + second;
  if (!(oldBase > 0)) return draft;
  const base = Math.round(newBase * 100);
  const scaled = Number((BigInt(2) * BigInt(first) * BigInt(base) + BigInt(oldBase)) / (BigInt(2) * BigInt(oldBase)));
  return {
    ...draft,
    parts: [{ ...draft.parts[0], amount: toText(scaled / 100) }, { ...draft.parts[1], amount: toText((base - scaled) / 100) }],
  };
}

export type RuleOf = (method: string) => AdjustmentRule | null | undefined;

/** Acréscimo/desconto total do rascunho. itemsTotal = só os itens (o percentual incide nele); baseTotal = valor sem acréscimo de forma */
export function draftAdjustment(draft: PaymentDraft, ruleOf: RuleOf, itemsTotal: number, baseTotal: number): number {
  if (!draft.split) return ruleAdjustment(ruleOf(draft.method), itemsTotal);
  return round2(draft.parts.reduce((sum, p) => {
    const amount = parseMoney(p.amount);
    if (!Number.isFinite(amount)) return sum;
    return sum + ruleAdjustment(ruleOf(p.method), itemsTotal, amount, baseTotal);
  }, 0));
}

/** Mensagem de erro do rascunho (null = pode salvar) */
export function draftError(draft: PaymentDraft, baseTotal: number, cashDue?: number | null): string | null {
  if (!draft.split) {
    if (!draft.method) return "Escolha a forma de pagamento";
  } else {
    const [a, b] = draft.parts;
    if (!a.method || !b.method) return "Escolha as 2 formas de pagamento";
    if (a.method === b.method) return "As 2 formas de pagamento devem ser diferentes";
    const x = parseMoney(a.amount);
    const y = parseMoney(b.amount);
    if (!(x > 0) || !(y > 0)) return "Informe o valor das 2 formas (maior que zero)";
    const sum = round2(x + y);
    if (sum < round2(baseTotal)) return `Pagamento inferior ao valor do pedido: falta ${formatBRL(round2(baseTotal - sum))}`;
    if (sum > round2(baseTotal)) return `Pagamento acima do valor do pedido: sobra ${formatBRL(round2(sum - baseTotal))}`;
  }

  const hasCash = draft.split ? draft.parts.some((p) => p.method === "cash") : draft.method === "cash";
  const rawChange = (draft.changeFor ?? "").trim();
  if (hasCash && rawChange) {
    const parsed = parseMoney(rawChange);
    const due = cashDue != null ? round2(cashDue) : round2(baseTotal);
    if (!Number.isFinite(parsed) || parsed < due) {
      return `O valor para troco deve ser maior ou igual a ${formatBRL(due)}`;
    }
  }
  return null;
}

/** Campos para a API: forma única manda payment_method; dividido manda as 2 fatias (sem acréscimo) */
export function draftPayload(draft: PaymentDraft): {
  payment_method?: string;
  payments?: { payment_method: string; amount: number }[];
  change_for?: number | null;
} {
  const hasCash = draft.split ? draft.parts.some((p) => p.method === "cash") : draft.method === "cash";
  const base = draft.split
    ? { payments: draft.parts.map((p) => ({ payment_method: p.method, amount: parseMoney(p.amount) })) }
    : { payment_method: draft.method };

  if (draft.changeFor === undefined) return base;
  if (!hasCash) return { ...base, change_for: null };
  const trimmed = draft.changeFor.trim();
  if (!trimmed) return { ...base, change_for: null };
  const parsed = parseMoney(trimmed);
  return { ...base, change_for: Number.isFinite(parsed) ? parsed : null };
}

/** Ao digitar o 1º valor, a 2ª fatia vira o restante (continua editável) */
export function withRestInSecond(draft: PaymentDraft, baseTotal: number): PaymentDraft {
  const first = parseMoney(draft.parts[0].amount);
  if (!Number.isFinite(first) || first <= 0 || first >= baseTotal) return draft;
  return { ...draft, parts: [draft.parts[0], { ...draft.parts[1], amount: toText(baseTotal - first) }] };
}
