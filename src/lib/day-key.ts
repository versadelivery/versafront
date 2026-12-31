const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "long" })

// Chave do dia da semana ("sunday_active") no fuso do Brasil: a página também é montada no servidor, que roda em UTC.
export const todayDayKey = (now = new Date()) => `${WEEKDAY.format(now).toLowerCase()}_active`
