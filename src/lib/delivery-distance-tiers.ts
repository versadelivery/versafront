import type { DeliveryDistanceTier } from "../services/delivery-service.ts";
import { formatCurrencyValue, parseCurrencyInput } from "../utils/format-price.ts";

/**
 * Uma faixa do formulário. `upToKm` é a distância final; a inicial é sempre a
 * final da faixa anterior, o que torna impossível cadastrar sobreposições ou
 * intervalos vazios. Só a última pode ficar vazia ("sem limite").
 */
export interface TierDraft {
  key: string;
  upToKm: string;
  amount: string;
  hasFreeDelivery: boolean;
  freeDeliveryThreshold: string;
}

export const createTierKey = () =>
  `tier-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const newTierDraft = (upToKm = "", amount = ""): TierDraft => ({
  key: createTierKey(),
  upToKm,
  amount,
  hasFreeDelivery: false,
  freeDeliveryThreshold: "",
});

export const DEFAULT_TIER_DRAFTS: TierDraft[] = [
  newTierDraft("3", "5,00"),
  newTierDraft("5", "8,00"),
  newTierDraft("10", "12,00"),
  newTierDraft("", "20,00"),
];

export const formatKm = (value: number): string => String(value).replace(".", ",");

export const parseKm = (value: string): number | null => {
  const parsed = parseFloat(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

export function tiersToDrafts(tiers: DeliveryDistanceTier[]): TierDraft[] {
  if (tiers.length === 0) return DEFAULT_TIER_DRAFTS.map(tier => ({ ...tier, key: createTierKey() }));

  return [...tiers]
    .sort((a, b) => a.min_km - b.min_km)
    .map(tier => ({
      key: createTierKey(),
      upToKm: tier.max_km === null ? "" : formatKm(tier.max_km),
      amount: formatCurrencyValue(tier.amount),
      hasFreeDelivery: !!tier.min_value_free_delivery,
      freeDeliveryThreshold: tier.min_value_free_delivery ? formatCurrencyValue(tier.min_value_free_delivery) : "",
    }));
}

export function draftsToTiers(drafts: TierDraft[]): DeliveryDistanceTier[] {
  let minKm = 0;

  return drafts.map(draft => {
    const maxKm = parseKm(draft.upToKm);
    const tier: DeliveryDistanceTier = {
      min_km: minKm,
      max_km: maxKm,
      amount: parseCurrencyInput(draft.amount),
      // Sempre enviado: sem a chave a API entende "app antigo" e mantém o mínimo salvo
      min_value_free_delivery: draft.hasFreeDelivery ? parseCurrencyInput(draft.freeDeliveryThreshold) : null,
    };
    minKm = tier.max_km ?? minKm;
    return tier;
  });
}

export function validateDrafts(drafts: TierDraft[]): string | null {
  if (drafts.length === 0) return "Cadastre ao menos uma faixa de quilometragem";

  let previous = 0;

  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index];
    const isLast = index === drafts.length - 1;

    if (parseCurrencyInput(draft.amount) < 0) {
      return "Os valores das faixas não podem ser negativos";
    }

    if (draft.hasFreeDelivery) {
      const threshold = parseCurrencyInput(draft.freeDeliveryThreshold);
      if (threshold <= 0) return `Informe o valor mínimo da taxa gratuita na ${index + 1}ª faixa ou desligue a opção`;
      if (threshold <= parseCurrencyInput(draft.amount)) {
        return `Na ${index + 1}ª faixa, o valor mínimo para taxa gratuita deve ser maior que o valor da entrega`;
      }
    }

    // Só a última pode ficar vazia (sem limite); preenchida, segue a mesma regra das outras
    if (isLast && draft.upToKm.trim() === "") break;

    const upTo = parseKm(draft.upToKm);
    if (upTo === null) return "Informe a distância final de todas as faixas";
    if (upTo <= previous) {
      return `A distância final da ${index + 1}ª faixa deve ser maior que ${formatKm(previous)} km`;
    }
    previous = upTo;
  }

  return null;
}
