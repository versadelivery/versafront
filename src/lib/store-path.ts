export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?: (index: number) => string | null;
}

export interface PrefillAddress {
  label: string;
  street?: string | null;
  road?: string | null;
  house_number?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  latitude: number;
  longitude: number;
  savedAt?: number;
}

export interface GroupCartConflict {
  hasConflict: boolean;
  existingShopSlug: string | null;
  existingCartKey: string | null;
  itemCount: number;
}

export interface ResolvedStoreRoute {
  groupSlug: string;
  shopSlug: string;
  isMultiShop: boolean;
  basePath: string;
}

const RESERVED_TOP_LEVEL_SEGMENTS = new Set([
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

function normalizeSegment(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().replace(/^\/+|\/+$/g, "");
}

function normalizeSubPath(subPath: string | null | undefined): string {
  if (!subPath) return "";
  return subPath.trim().replace(/^\/+/, "");
}

function getBrowserLocalStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getBrowserSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function listStorageKeys(storage: StorageLike): string[] {
  const keys: string[] = [];
  if (typeof storage.length === "number" && typeof storage.key === "function") {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k !== null) keys.push(k);
    }
    return keys;
  }
  return Object.keys(storage);
}

/**
 * Monta a URL pública de uma loja ou subpágina respeitando loja única (`/{grupo}`)
 * e multiloja (`/{grupo}/{loja}`).
 */
export function storePath(
  groupSlug: string,
  shopSlug: string | null | undefined,
  isMultiShop: boolean,
  subPath?: string | null
): string {
  const cleanGroup = normalizeSegment(groupSlug);
  if (!cleanGroup) return "/";

  const cleanShop = normalizeSegment(shopSlug);
  const base = isMultiShop && cleanShop ? `/${cleanGroup}/${cleanShop}` : `/${cleanGroup}`;
  const cleanSub = normalizeSubPath(subPath);

  return cleanSub ? `${base}/${cleanSub}` : base;
}

/**
 * URL da tela de escolha de loja do grupo (`/{grupo}?escolher=1` quando forçada).
 */
export function groupChooserPath(groupSlug: string, forceChooser = true): string {
  const cleanGroup = normalizeSegment(groupSlug);
  if (!cleanGroup) return "/";
  return forceChooser ? `/${cleanGroup}?escolher=1` : `/${cleanGroup}`;
}

/**
 * Extrai o `groupSlug` a partir de um pathname público (ignorando rotas reservadas do sistema).
 */
export function extractGroupSlugFromPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const pathOnly = pathname.split("?")[0].split("#")[0];
  const segments = pathOnly.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  const first = segments[0];
  if (RESERVED_TOP_LEVEL_SEGMENTS.has(first.toLowerCase())) {
    return null;
  }

  return first;
}

/**
 * Resolve `(groupSlug, shopSlug, isMultiShop, basePath)` a partir dos params da rota
 * e/ou atributos da loja carregada pela API.
 */
export function resolveStoreRoute(
  params?: { slug?: string | string[]; shopSlug?: string | string[] } | null,
  shopAttributes?: {
    slug?: string | null;
    group_slug?: string | null;
    is_multishop?: boolean | null;
    published_shops_count?: number | null;
  } | null
): ResolvedStoreRoute {
  const paramSlug = typeof params?.slug === "string" ? normalizeSegment(params.slug) : "";
  const paramShopSlug = typeof params?.shopSlug === "string" ? normalizeSegment(params.shopSlug) : "";

  const attrGroupSlug = normalizeSegment(shopAttributes?.group_slug);
  const attrShopSlug = normalizeSegment(shopAttributes?.slug);

  const groupSlug = paramSlug || attrGroupSlug || attrShopSlug;
  const shopSlug = paramShopSlug || attrShopSlug || groupSlug;

  const isMultiShop =
    Boolean(paramShopSlug) ||
    Boolean(shopAttributes?.is_multishop) ||
    Number(shopAttributes?.published_shops_count ?? 0) > 1;

  const basePath = storePath(groupSlug, shopSlug, isMultiShop);

  return { groupSlug, shopSlug, isMultiShop, basePath };
}

/**
 * Verifica se a loja está pausada com base nos atributos da API.
 */
export function isShopPausedAttributes(
  shopAttributes?: { shop_paused?: boolean | null; status?: string | null } | null
): boolean {
  if (!shopAttributes) return false;
  return Boolean(shopAttributes.shop_paused) || shopAttributes.status === "paused";
}

// ── Última loja escolhida por grupo (localStorage) ──

export function lastShopStorageKey(groupSlug: string): string {
  return `versa:last_shop:${normalizeSegment(groupSlug)}`;
}

export function getLastShopForGroup(
  groupSlug: string,
  storage?: StorageLike | null
): string | null {
  const cleanGroup = normalizeSegment(groupSlug);
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !store) return null;
  try {
    const val = store.getItem(lastShopStorageKey(cleanGroup));
    return val ? normalizeSegment(val) || null : null;
  } catch {
    return null;
  }
}

export function setLastShopForGroup(
  groupSlug: string,
  shopSlug: string,
  storage?: StorageLike | null
): void {
  const cleanGroup = normalizeSegment(groupSlug);
  const cleanShop = normalizeSegment(shopSlug);
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !cleanShop || !store) return;
  try {
    store.setItem(lastShopStorageKey(cleanGroup), cleanShop);
  } catch {
    // storage indisponível (modo privado / quota)
  }
}

export function clearLastShopForGroup(
  groupSlug: string,
  storage?: StorageLike | null
): void {
  const cleanGroup = normalizeSegment(groupSlug);
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !store) return;
  try {
    store.removeItem(lastShopStorageKey(cleanGroup));
  } catch {
    // noop
  }
}

/**
 * Retorna a última loja lembrada para o grupo apenas se ela ainda estiver publicada.
 * Caso não esteja mais publicada, limpa o valor obsoleto e retorna `null`.
 */
export function resolveValidLastShop(
  groupSlug: string,
  publishedShopSlugs: string[],
  storage?: StorageLike | null
): string | null {
  const lastShop = getLastShopForGroup(groupSlug, storage);
  if (!lastShop) return null;

  if (publishedShopSlugs.includes(lastShop)) {
    return lastShop;
  }

  clearLastShopForGroup(groupSlug, storage);
  return null;
}

// ── Endereço pré-preenchido da tela de escolha (sessionStorage) ──

export function prefillAddressStorageKey(groupSlug: string): string {
  return `versa:prefill_address:${normalizeSegment(groupSlug)}`;
}

export function savePrefillAddress(
  groupSlug: string,
  address: PrefillAddress,
  storage?: StorageLike | null
): void {
  const cleanGroup = normalizeSegment(groupSlug);
  const store = getBrowserSessionStorage(storage);
  if (!cleanGroup || !store) return;
  try {
    store.setItem(
      prefillAddressStorageKey(cleanGroup),
      JSON.stringify({ ...address, savedAt: address.savedAt ?? Date.now() })
    );
  } catch {
    // noop
  }
}

export function getPrefillAddress(
  groupSlug: string,
  storage?: StorageLike | null
): PrefillAddress | null {
  const cleanGroup = normalizeSegment(groupSlug);
  const store = getBrowserSessionStorage(storage);
  if (!cleanGroup || !store) return null;
  try {
    const raw = store.getItem(prefillAddressStorageKey(cleanGroup));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.label !== "string" ||
      typeof parsed.latitude !== "number" ||
      typeof parsed.longitude !== "number"
    ) {
      return null;
    }
    return parsed as PrefillAddress;
  } catch {
    return null;
  }
}

export function clearPrefillAddress(
  groupSlug: string,
  storage?: StorageLike | null
): void {
  const cleanGroup = normalizeSegment(groupSlug);
  const store = getBrowserSessionStorage(storage);
  if (!cleanGroup || !store) return;
  try {
    store.removeItem(prefillAddressStorageKey(cleanGroup));
  } catch {
    // noop
  }
}

// ── Carrinho escopado por loja + migração transparente + detecção de conflito ──

export function cartStorageKey(groupSlug: string, shopSlug?: string | null): string {
  const cleanGroup = normalizeSegment(groupSlug);
  const cleanShop = normalizeSegment(shopSlug) || cleanGroup;
  if (!cleanGroup) return "";
  return `cart_${cleanGroup}__${cleanShop}`;
}

export function legacyCartStorageKey(slug: string): string {
  const cleanSlug = normalizeSegment(slug);
  if (!cleanSlug) return "";
  return `cart_${cleanSlug}`;
}

function parseCartArray<T>(raw: string | null): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

function countCartItems(items: unknown[]): number {
  return items.reduce<number>((sum, item) => {
    const qty = typeof (item as { quantity?: unknown })?.quantity === "number"
      ? (item as { quantity: number }).quantity
      : 1;
    return sum + Math.max(qty, 1);
  }, 0);
}

/**
 * Lê o carrinho da loja usando a chave escopada `cart_${groupSlug}__${shopSlug}`.
 * Se ainda não existir e houver um carrinho legado `cart_${slug}`, migra automaticamente.
 */
export function readScopedCart<T>(
  groupSlug: string,
  shopSlug?: string | null,
  storage?: StorageLike | null
): T[] {
  const cleanGroup = normalizeSegment(groupSlug);
  const cleanShop = normalizeSegment(shopSlug) || cleanGroup;
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !store) return [];

  const scopedKey = cartStorageKey(cleanGroup, cleanShop);
  const scopedItems = parseCartArray<T>(store.getItem(scopedKey));
  if (scopedItems !== null) {
    return scopedItems;
  }

  // Migração transparente do formato legado `cart_${slug}`
  const legacyCandidates = Array.from(
    new Set(
      cleanShop === cleanGroup
        ? [legacyCartStorageKey(cleanGroup)]
        : [legacyCartStorageKey(cleanShop)]
    )
  ).filter(Boolean);

  for (const legacyKey of legacyCandidates) {
    const legacyItems = parseCartArray<T>(store.getItem(legacyKey));
    if (legacyItems && legacyItems.length > 0) {
      try {
        store.setItem(scopedKey, JSON.stringify(legacyItems));
        store.removeItem(legacyKey);
      } catch {
        // noop
      }
      return legacyItems;
    }
  }

  return [];
}

export function writeScopedCart<T>(
  groupSlug: string,
  shopSlug: string | null | undefined,
  items: T[],
  storage?: StorageLike | null
): void {
  const scopedKey = cartStorageKey(groupSlug, shopSlug);
  const store = getBrowserLocalStorage(storage);
  if (!scopedKey || !store) return;
  try {
    store.setItem(scopedKey, JSON.stringify(items));
  } catch {
    // noop
  }
}

/**
 * Detecta se existe carrinho com itens em OUTRA loja do mesmo grupo.
 * Usado para exibir o modal de confirmação antes de trocar de loja (Critério 6).
 */
export function findGroupCartConflict(
  groupSlug: string,
  targetShopSlug?: string | null,
  storage?: StorageLike | null
): GroupCartConflict {
  const empty: GroupCartConflict = {
    hasConflict: false,
    existingShopSlug: null,
    existingCartKey: null,
    itemCount: 0,
  };

  const cleanGroup = normalizeSegment(groupSlug);
  const cleanTarget = normalizeSegment(targetShopSlug);
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !store) return empty;

  const prefix = `cart_${cleanGroup}__`;
  const legacyGroupKey = legacyCartStorageKey(cleanGroup);
  const keys = listStorageKeys(store);

  for (const key of keys) {
    if (key.startsWith(prefix)) {
      const existingShopSlug = key.slice(prefix.length);
      if (!existingShopSlug) continue;
      if (cleanTarget && existingShopSlug === cleanTarget) continue;

      const items = parseCartArray<unknown>(store.getItem(key));
      if (items && items.length > 0) {
        return {
          hasConflict: true,
          existingShopSlug,
          existingCartKey: key,
          itemCount: countCartItems(items),
        };
      }
    } else if (key === legacyGroupKey) {
      if (cleanTarget && cleanTarget === cleanGroup) continue;

      const items = parseCartArray<unknown>(store.getItem(key));
      if (items && items.length > 0) {
        return {
          hasConflict: true,
          existingShopSlug: cleanGroup,
          existingCartKey: key,
          itemCount: countCartItems(items),
        };
      }
    }
  }

  return empty;
}

/**
 * Limpa os carrinhos do grupo (exceto opcionalmente `keepShopSlug`).
 */
export function clearGroupCarts(
  groupSlug: string,
  storage?: StorageLike | null,
  keepShopSlug?: string | null
): void {
  const cleanGroup = normalizeSegment(groupSlug);
  const cleanKeep = normalizeSegment(keepShopSlug);
  const store = getBrowserLocalStorage(storage);
  if (!cleanGroup || !store) return;

  const prefix = `cart_${cleanGroup}__`;
  const legacyGroupKey = legacyCartStorageKey(cleanGroup);
  const keys = listStorageKeys(store);

  for (const key of keys) {
    if (key.startsWith(prefix)) {
      const shopSlug = key.slice(prefix.length);
      if (cleanKeep && shopSlug === cleanKeep) continue;
      try {
        store.removeItem(key);
      } catch {
        // noop
      }
    } else if (key === legacyGroupKey) {
      if (cleanKeep && cleanKeep === cleanGroup) continue;
      try {
        store.removeItem(key);
      } catch {
        // noop
      }
    }
  }
}

/**
 * Compara dois nomes de bairro ignorando maiúsculas/minúsculas e acentos,
 * para reaproveitamento suave de endereço salvo entre filiais do grupo.
 */
export function normalizeNeighborhoodName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function matchNeighborhoodByName<T extends { id: string | number; name: string }>(
  targetName: string | null | undefined,
  neighborhoods: T[]
): T | null {
  const normalizedTarget = normalizeNeighborhoodName(targetName);
  if (!normalizedTarget) return null;
  return (
    neighborhoods.find((n) => normalizeNeighborhoodName(n.name) === normalizedTarget) ?? null
  );
}
