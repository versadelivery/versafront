// Títulos que o lojista escolhe para a comanda (montagem, etapa, preparo, adicionais).
// Vazio = título padrão · "0" = não imprime o título · qualquer outro texto = esse texto.
// A mesma regra existe no app (src/utils/print-labels.ts), no renderizador Android e no conector de impressão.

export function printLabel(value: unknown, fallback: string): string | null {
  const text = String(value ?? "").trim()
  if (text === "") return fallback
  if (text === "0") return null
  return text
}

// "Título: texto"; sem título, só o texto
export const withLabel = (label: string | null, text: string) => (label ? `${label}: ${text}` : text)

export interface PrintableStep {
  step_name?: string
  print_label?: string | null
  include_in_print?: boolean | null
  option_name?: string
}

// Uma linha por etapa: "Nome da etapa: opção" (ou só a opção quando o título da etapa é "0").
// Se include_in_print === false, a etapa inteira é omitida (tem prioridade sobre o "0").
export function assemblyLines(steps: PrintableStep[] | undefined): string[] {
  return (steps || []).flatMap((step) => {
    if (step.include_in_print === false) return []
    const option = String(step.option_name ?? "").trim()
    if (!option) return []
    const stepName = String(step.step_name ?? "").trim()
    const rawPrintLabel = step.print_label != null ? String(step.print_label).trim() : ""
    const label = rawPrintLabel !== ""
      ? printLabel(rawPrintLabel, stepName)
      : (stepName === "0" ? null : (stepName || null))
    return [withLabel(label, option)]
  })
}
