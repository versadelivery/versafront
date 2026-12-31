export type BranchStatus = "draft" | "published" | "paused" | "archived" | string;

export interface BranchStatusInput {
  status?: BranchStatus | null;
  approved?: boolean | null;
  blocked?: boolean | null;
}

export type BranchStatusKey =
  | "draft"
  | "published"
  | "paused"
  | "archived"
  | "pending_approval"
  | "blocked";

export interface BranchStatusInfo {
  key: BranchStatusKey;
  label: string;
  className: string;
  dotClassName: string;
}

const STATUS_INFO: Record<BranchStatusKey, BranchStatusInfo> = {
  draft: {
    key: "draft",
    label: "Rascunho",
    className: "border-gray-300 text-gray-700 bg-white",
    dotClassName: "bg-gray-400",
  },
  published: {
    key: "published",
    label: "Publicada",
    className: "border-green-400 text-green-700 bg-white",
    dotClassName: "bg-green-500",
  },
  paused: {
    key: "paused",
    label: "Pausada",
    className: "border-amber-400 text-amber-700 bg-white",
    dotClassName: "bg-amber-500",
  },
  archived: {
    key: "archived",
    label: "Arquivada",
    className: "border-slate-300 text-slate-500 bg-slate-50",
    dotClassName: "bg-slate-400",
  },
  pending_approval: {
    key: "pending_approval",
    label: "Aguardando aprovação",
    className: "border-orange-400 text-orange-700 bg-orange-50",
    dotClassName: "bg-orange-500",
  },
  blocked: {
    key: "blocked",
    label: "Bloqueada",
    className: "border-red-400 text-red-700 bg-red-50",
    dotClassName: "bg-red-500",
  },
};

// Bloqueio do Super Admin > aguardando aprovação > status operacional da filial
export function branchStatusInfo(shop: BranchStatusInput | null | undefined): BranchStatusInfo {
  if (!shop) return STATUS_INFO.draft;
  if (shop.blocked) return STATUS_INFO.blocked;
  if (shop.approved === false && shop.status !== "archived") return STATUS_INFO.pending_approval;
  const status = (shop.status ?? "draft") as BranchStatusKey;
  return STATUS_INFO[status] ?? STATUS_INFO.draft;
}

export interface StoreLinkInput {
  origin: string;
  groupSlug?: string | null;
  shopSlug?: string | null;
  publishedShopsCount?: number | null;
}

export interface StoreLink {
  kind: "group" | "shop";
  label: string;
  url: string;
}

function trimOrigin(origin: string) {
  return (origin || "").replace(/\/+$/, "");
}

// Regra de divulgação multiloja:
// - Loja única com o mesmo slug do grupo: só /{grupo} (zero mudança para lojas antigas).
// - Grupo com 2+ lojas publicadas ou slug da unidade diferente do grupo: /{grupo} + /{grupo}/{loja}.
export function buildStoreLinks({ origin, groupSlug, shopSlug, publishedShopsCount }: StoreLinkInput): StoreLink[] {
  const base = trimOrigin(origin);
  const group = (groupSlug || "").trim();
  const shop = (shopSlug || "").trim();

  if (!group && !shop) return [];
  if (!group) {
    return [{ kind: "shop", label: "Link da loja", url: `${base}/${shop}` }];
  }

  const multi = (publishedShopsCount ?? 0) > 1;
  const differentSlug = !!shop && shop !== group;

  if (!multi && !differentSlug) {
    return [{ kind: "group", label: "Link da loja", url: `${base}/${group}` }];
  }

  const links: StoreLink[] = [
    { kind: "group", label: multi ? "Link do grupo (escolha de loja)" : "Link do grupo", url: `${base}/${group}` },
  ];
  if (shop) {
    links.push({ kind: "shop", label: "Link direto desta unidade", url: `${base}/${group}/${shop}` });
  }
  return links;
}

const RESERVED_SHOP_SLUGS = new Set([
  "carrinho",
  "conferir",
  "meus-pedidos",
  "checkout",
  "pedidos",
  "avaliar",
  "login",
  "register",
  "auth",
  "admin",
  "api",
  "new",
  "edit",
]);

const RESERVED_GROUP_SLUGS = new Set([
  "account-deletion",
  "admin",
  "api",
  "assets",
  "auth",
  "avaliar",
  "dashboard",
  "delivery",
  "downloads",
  "edit",
  "forgot-password",
  "images",
  "index",
  "javascripts",
  "login",
  "logout",
  "new",
  "pedidos",
  "pending-approval",
  "privacidade",
  "rails",
  "register",
  "reset-password",
  "robots",
  "session",
  "sitemap",
  "stylesheets",
  "super-admin",
  "termos",
  "users",
]);

export function slugify(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

const SLUG_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateShopSlug(slug: string, existingSlugs: string[] = []): string | null {
  if (!slug) return "Informe o link da filial";
  if (slug.length < 2) return "O link deve ter pelo menos 2 caracteres";
  if (slug.length > 60) return "O link deve ter no máximo 60 caracteres";
  if (!SLUG_FORMAT.test(slug)) return "Use apenas letras minúsculas, números e hífens";
  if (RESERVED_SHOP_SLUGS.has(slug)) return "Este link é reservado pelo sistema";
  if (existingSlugs.map((s) => s.toLowerCase()).includes(slug.toLowerCase())) {
    return "Já existe uma filial com este link no grupo";
  }
  return null;
}

export function validateGroupSlug(slug: string): string | null {
  if (!slug) return "Informe o link do grupo";
  if (slug.length < 3) return "O link deve ter pelo menos 3 caracteres";
  if (slug.length > 60) return "O link deve ter no máximo 60 caracteres";
  if (!SLUG_FORMAT.test(slug)) return "Use apenas letras minúsculas, números e hífens";
  if (RESERVED_GROUP_SLUGS.has(slug)) return "Este link é reservado pelo sistema";
  return null;
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice();
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
