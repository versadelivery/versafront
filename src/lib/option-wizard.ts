// Fluxo de escolha de um item por etapas (PDV e catálogo do cliente usam a mesma regra):
// nada vem pré-selecionado; ao escolher a opção de uma etapa o fluxo já vai para a próxima;
// depois da última etapa abrem os adicionais. O botão "Próximo" só existe onde escolher não avança sozinho.

export type WizardAction = "add" | "next" | "skip" | "wait";

export const isStepPage = (key: string) => key.startsWith("step:");

// O que o botão principal do rodapé faz na página atual
export function wizardAction(input: {
  wizard: boolean;
  isLast: boolean;
  pageKey: string;
  stepRequired?: boolean;
  stepAnswered?: boolean;
}): WizardAction {
  if (!input.wizard || input.isLast) return "add";
  if (isStepPage(input.pageKey)) {
    if (input.stepAnswered) return "next"; // voltou para uma etapa já respondida: segue sem precisar tocar de novo
    return input.stepRequired === false ? "skip" : "wait"; // obrigatória: escolher é o que avança
  }
  return "next"; // peso, preparo, adicionais: seleção múltipla, só segue pelo botão
}

// Depois de escolher na etapa `key`, qual é a próxima página (ou null se era a última)
export function pageAfterPick(pages: string[], key: string): number | null {
  const index = pages.indexOf(key);
  return index >= 0 && index < pages.length - 1 ? index + 1 : null;
}

// "Escolha Primeiro Sabor" -> "Primeiro Sabor" (o chip fica curto)
export const shortStepLabel = (name: string) => name.replace(/^escolha\s+(?:o|a|os|as)?\s*/i, "").trim() || name;

export interface SummaryStep {
  id: string;
  name: string;
  options: { id: string; name: string }[];
}

// Escolhas já feitas nas outras etapas, para mostrar no topo (a etapa atual já mostra a dela)
export function chosenSummary(steps: SummaryStep[], selected: Record<string, string>, currentKey: string) {
  return steps.flatMap((step) => {
    const key = "step:" + step.id;
    const option = step.options.find((o) => o.id === selected[step.id]);
    return option && key !== currentKey ? [{ key, label: shortStepLabel(step.name), value: option.name }] : [];
  });
}
