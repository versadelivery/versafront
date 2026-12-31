import { adminSections } from "@/lib/admin-sections"

const dashboardSectionIds = [
  "pedidos",
  "catalogo",
  "clientes",
  "financeiro",
  "indicacoes",
  "settings",
  "marketing",
  "relatorios",
  "suporte",
  "caixa",
]

export const dashboardCards = dashboardSectionIds
  .map((id) => adminSections.find((s) => s.id === id))
  .filter(Boolean)
  .map((s) => ({
    id: s!.id,
    href: s!.href,
    icon: s!.icon,
    title: s!.title,
    description: s!.description,
    iconBgColor: s!.iconBgColor,
    masterOnly: s!.masterOnly,
    permission: s!.permission,
  }))
