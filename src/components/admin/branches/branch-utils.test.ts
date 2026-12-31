import test from "node:test";
import assert from "node:assert/strict";
import {
  branchStatusInfo,
  buildStoreLinks,
  moveItem,
  slugify,
  validateGroupSlug,
  validateShopSlug,
} from "./branch-utils.ts";

test("status da filial: bloqueio > aguardando aprovação > status operacional", () => {
  assert.equal(branchStatusInfo({ status: "published", approved: true, blocked: true }).label, "Bloqueada");
  assert.equal(branchStatusInfo({ status: "draft", approved: false }).label, "Aguardando aprovação");
  assert.equal(branchStatusInfo({ status: "archived", approved: false }).label, "Arquivada");
  assert.equal(branchStatusInfo({ status: "draft", approved: true }).label, "Rascunho");
  assert.equal(branchStatusInfo({ status: "published", approved: true }).label, "Publicada");
  assert.equal(branchStatusInfo({ status: "paused", approved: true }).label, "Pausada");
  assert.equal(branchStatusInfo(null).label, "Rascunho");
});

test("loja única com mesmo slug do grupo mantém só /{grupo}", () => {
  const links = buildStoreLinks({ origin: "https://versadelivery.com.br/", groupSlug: "casa", shopSlug: "casa", publishedShopsCount: 1 });
  assert.deepEqual(links.map((l) => l.url), ["https://versadelivery.com.br/casa"]);
});

test("grupo com 2+ lojas publicadas mostra link do grupo e link direto da unidade", () => {
  const links = buildStoreLinks({ origin: "https://v.com", groupSlug: "casa", shopSlug: "granja", publishedShopsCount: 2 });
  assert.deepEqual(links.map((l) => [l.kind, l.url]), [
    ["group", "https://v.com/casa"],
    ["shop", "https://v.com/casa/granja"],
  ]);
});

test("slug da unidade diferente do grupo mostra os dois links mesmo com 1 loja publicada", () => {
  const links = buildStoreLinks({ origin: "https://v.com", groupSlug: "casa", shopSlug: "centro", publishedShopsCount: 1 });
  assert.equal(links.length, 2);
  assert.equal(links[1].url, "https://v.com/casa/centro");
});

test("sem grupo (payload legado) cai no slug da loja", () => {
  assert.deepEqual(buildStoreLinks({ origin: "https://v.com", shopSlug: "antiga" }).map((l) => l.url), ["https://v.com/antiga"]);
  assert.deepEqual(buildStoreLinks({ origin: "https://v.com" }), []);
});

test("slugify e validações de slug", () => {
  assert.equal(slugify("Açaí da Praça — Centro!"), "acai-da-praca-centro");
  assert.equal(validateShopSlug(""), "Informe o link da filial");
  assert.equal(validateShopSlug("carrinho"), "Este link é reservado pelo sistema");
  assert.equal(validateShopSlug("Centro"), "Use apenas letras minúsculas, números e hífens");
  assert.equal(validateShopSlug("centro", ["Centro"]), "Já existe uma filial com este link no grupo");
  assert.equal(validateShopSlug("centro-2", ["centro"]), null);
  assert.equal(validateGroupSlug("admin"), "Este link é reservado pelo sistema");
  assert.equal(validateGroupSlug("ab"), "O link deve ter pelo menos 3 caracteres");
  assert.equal(validateGroupSlug("casa-do-sertanejo"), null);
});

test("moveItem reordena sem mutar a lista original", () => {
  const list = [1, 2, 3];
  assert.deepEqual(moveItem(list, 0, 2), [2, 3, 1]);
  assert.deepEqual(list, [1, 2, 3]);
  assert.deepEqual(moveItem(list, 5, 0), [1, 2, 3]);
});
