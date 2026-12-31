// Data sem hora ("AAAA-MM-DD", como vencimento): corta o texto. `new Date` leria meia-noite UTC
// e, no Brasil, mostraria o dia anterior. Para valores com hora, continuar com `new Date`.
export const formatDateOnly = (value: string | null | undefined) =>
  value ? value.slice(0, 10).split("-").reverse().join("/") : "-"
