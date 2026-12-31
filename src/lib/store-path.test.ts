import test from "node:test";
import assert from "node:assert/strict";
import {
  storePath,
  groupChooserPath,
  extractGroupSlugFromPath,
  resolveStoreRoute,
  isShopPausedAttributes,
  getLastShopForGroup,
  setLastShopForGroup,
  clearLastShopForGroup,
  resolveValidLastShop,
  savePrefillAddress,
  getPrefillAddress,
  clearPrefillAddress,
  cartStorageKey,
  readScopedCart,
  writeScopedCart,
  findGroupCartConflict,
  clearGroupCarts,
  matchNeighborhoodByName,
  type StorageLike,
} from "./store-path.ts";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test("storePath gera rotas corretas para loja única e multiloja", () => {
  assert.equal(storePath("pizzaria", "pizzaria", false), "/pizzaria");
  assert.equal(storePath("pizzaria", "pizzaria", false, "carrinho"), "/pizzaria/carrinho");
  assert.equal(storePath("pizzaria", "pizzaria", false, "/conferir"), "/pizzaria/conferir");

  assert.equal(storePath("casadosertanejo", "granja-lisboa", true), "/casadosertanejo/granja-lisboa");
  assert.equal(
    storePath("casadosertanejo", "granja-lisboa", true, "meus-pedidos/42"),
    "/casadosertanejo/granja-lisboa/meus-pedidos/42"
  );
  assert.equal(storePath("casadosertanejo", null, true), "/casadosertanejo");
  assert.equal(storePath("", "loja", true), "/");
});

test("groupChooserPath monta URL com e sem parâmetro escolher=1", () => {
  assert.equal(groupChooserPath("casadosertanejo"), "/casadosertanejo?escolher=1");
  assert.equal(groupChooserPath("casadosertanejo", false), "/casadosertanejo");
  assert.equal(groupChooserPath(""), "/");
});

test("extractGroupSlugFromPath identifica grupo público e ignora rotas reservadas", () => {
  assert.equal(extractGroupSlugFromPath("/casadosertanejo/granja-lisboa/conferir"), "casadosertanejo");
  assert.equal(extractGroupSlugFromPath("/pizzaria/carrinho?foo=1"), "pizzaria");
  assert.equal(extractGroupSlugFromPath("/admin/orders"), null);
  assert.equal(extractGroupSlugFromPath("/auth/login"), null);
  assert.equal(extractGroupSlugFromPath("/pedidos/12"), null);
  assert.equal(extractGroupSlugFromPath("/"), null);
});

test("resolveStoreRoute distingue loja única vs multiloja corretamente", () => {
  const single = resolveStoreRoute(
    { slug: "pizzaria" },
    { slug: "pizzaria", group_slug: "pizzaria", is_multishop: false, published_shops_count: 1 }
  );
  assert.equal(single.isMultiShop, false);
  assert.equal(single.basePath, "/pizzaria");

  const multiByParam = resolveStoreRoute(
    { slug: "casadosertanejo", shopSlug: "granja-lisboa" },
    { slug: "granja-lisboa", group_slug: "casadosertanejo", published_shops_count: 2 }
  );
  assert.equal(multiByParam.isMultiShop, true);
  assert.equal(multiByParam.basePath, "/casadosertanejo/granja-lisboa");

  const multiByCount = resolveStoreRoute(
    { slug: "casadosertanejo" },
    { slug: "centro", group_slug: "casadosertanejo", published_shops_count: 3 }
  );
  assert.equal(multiByCount.isMultiShop, true);
  assert.equal(multiByCount.basePath, "/casadosertanejo/centro");
});

test("isShopPausedAttributes detecta loja pausada por flag ou status", () => {
  assert.equal(isShopPausedAttributes({ shop_paused: true }), true);
  assert.equal(isShopPausedAttributes({ status: "paused" }), true);
  assert.equal(isShopPausedAttributes({ shop_paused: false, status: "published" }), false);
  assert.equal(isShopPausedAttributes(null), false);
});

test("última loja por grupo persiste, valida contra publicadas e limpa se obsoleta", () => {
  const storage = createMemoryStorage();
  assert.equal(getLastShopForGroup("casadosertanejo", storage), null);

  setLastShopForGroup("casadosertanejo", "granja-lisboa", storage);
  assert.equal(getLastShopForGroup("casadosertanejo", storage), "granja-lisboa");
  assert.equal(
    resolveValidLastShop("casadosertanejo", ["granja-lisboa", "centro"], storage),
    "granja-lisboa"
  );

  // Loja foi pausada/arquivada e saiu de published_shops
  assert.equal(resolveValidLastShop("casadosertanejo", ["centro"], storage), null);
  assert.equal(getLastShopForGroup("casadosertanejo", storage), null);

  setLastShopForGroup("casadosertanejo", "centro", storage);
  clearLastShopForGroup("casadosertanejo", storage);
  assert.equal(getLastShopForGroup("casadosertanejo", storage), null);
});

test("endereço pré-preenchido salva, lê e limpa do sessionStorage por grupo", () => {
  const session = createMemoryStorage();
  assert.equal(getPrefillAddress("casadosertanejo", session), null);

  savePrefillAddress(
    "casadosertanejo",
    {
      label: "Rua das Flores, 120 - Centro",
      street: "Rua das Flores, 120",
      road: "Rua das Flores",
      house_number: "120",
      neighborhood: "Centro",
      latitude: -3.75,
      longitude: -38.54,
    },
    session
  );

  const loaded = getPrefillAddress("casadosertanejo", session);
  assert.ok(loaded);
  assert.equal(loaded.label, "Rua das Flores, 120 - Centro");
  assert.equal(loaded.latitude, -3.75);
  assert.equal(loaded.longitude, -38.54);

  clearPrefillAddress("casadosertanejo", session);
  assert.equal(getPrefillAddress("casadosertanejo", session), null);
});

test("carrinho escopado migra chave legada cart_${slug} automaticamente", () => {
  const legacyItems = [{ id: "10", quantity: 2, totalPrice: 40 }];
  const storage = createMemoryStorage({
    cart_pizzaria: JSON.stringify(legacyItems),
  });

  const migrated = readScopedCart<{ id: string; quantity: number }>("pizzaria", "pizzaria", storage);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].id, "10");
  assert.equal(storage.getItem("cart_pizzaria"), null);
  assert.ok(storage.getItem(cartStorageKey("pizzaria", "pizzaria")));
});

test("detecção de conflito de carrinho entre lojas do mesmo grupo e limpeza seletiva", () => {
  const storage = createMemoryStorage();
  writeScopedCart("casadosertanejo", "granja-lisboa", [{ id: "1", quantity: 2 }, { id: "2", quantity: 1 }], storage);
  writeScopedCart("outro-grupo", "unidade-1", [{ id: "9", quantity: 1 }], storage);

  // Mesma loja: sem conflito
  const sameShop = findGroupCartConflict("casadosertanejo", "granja-lisboa", storage);
  assert.equal(sameShop.hasConflict, false);

  // Outra loja do mesmo grupo: conflito detectado com soma das quantidades
  const otherShop = findGroupCartConflict("casadosertanejo", "centro", storage);
  assert.equal(otherShop.hasConflict, true);
  assert.equal(otherShop.existingShopSlug, "granja-lisboa");
  assert.equal(otherShop.itemCount, 3);

  // Limpar carrinhos do grupo não afeta outro grupo
  clearGroupCarts("casadosertanejo", storage);
  assert.equal(findGroupCartConflict("casadosertanejo", "centro", storage).hasConflict, false);
  assert.equal(readScopedCart("outro-grupo", "unidade-1", storage).length, 1);
});

test("matchNeighborhoodByName casa bairros ignorando acentos e maiúsculas", () => {
  const list = [
    { id: 1, name: "Aldeota" },
    { id: 2, name: "São João do Tauape" },
  ];
  assert.equal(matchNeighborhoodByName("sao joao do tauape", list)?.id, 2);
  assert.equal(matchNeighborhoodByName("  ALDEOTA ", list)?.id, 1);
  assert.equal(matchNeighborhoodByName("Meireles", list), null);
});
