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

interface PrintableStep { step_name?: string; print_label?: string | null; option_name?: string }

// Uma linha por etapa: "Nome da etapa: opção" (ou só a opção quando o título da etapa é "0")
export function assemblyLines(steps: PrintableStep[] | undefined): string[] {
  return (steps || []).flatMap((step) => {
    const option = String(step.option_name ?? "").trim()
    if (!option) return []
    return [withLabel(printLabel(step.print_label, String(step.step_name ?? "").trim()), option)]
  })
}
