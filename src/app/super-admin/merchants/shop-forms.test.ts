import test from "node:test"
import assert from "node:assert/strict"
import { addressErrors, changedFields, referrerOptions, type Shop } from "./shop-forms.ts"

const emptyAddress = {
  address_street: "",
  address_number: "",
  address_complement: "",
  address_neighborhood: "",
  address_city: "",
  address_state: "",
}

test("envia só o que mudou e ignora máscara de telefone", () => {
  const initial = { name: "Loja", cellphone: "11988880001", phone: "" }
  assert.deepEqual(changedFields(initial, { name: "Loja ", cellphone: "(11) 98888-0001", phone: "" }), {})
  assert.deepEqual(changedFields(initial, { name: "Outra", cellphone: "(11) 98888-0002", phone: "" }), {
    name: "Outra",
    cellphone: "(11) 98888-0002",
  })
})

test("endereço vazio passa e pela metade não", () => {
  assert.deepEqual(addressErrors(emptyAddress), {})
  assert.deepEqual(Object.keys(addressErrors({ ...emptyAddress, address_city: "Campinas", address_state: "SPX" })), [
    "address_street",
    "address_number",
    "address_neighborhood",
    "address_state",
  ])
})

test("indicadora: só aprovadas, sem a própria nem as indicadas por ela, em ordem", () => {
  const shop = (id: number, name: string, approved = true, referredBy?: number) =>
    ({ attributes: { id, name, approved, referred_by: referredBy ? { id: referredBy, name: "x" } : null } }) as Shop
  const shops = [shop(1, "Própria"), shop(2, "Zeta"), shop(3, "Ácaro"), shop(4, "Pendente", false), shop(5, "Filha", true, 1)]
  assert.deepEqual(referrerOptions(shops, 1).map((s) => s.id), [3, 2])
})
