import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sortByPaymentOrder } from './payment-order.ts'

const keys = (list: string[], order?: string[]) => sortByPaymentOrder(list, order, (k) => k)

test('sem ordem salva mantém a ordem original', () => {
  assert.deepEqual(keys(['credit', 'debit', 'cash'], []), ['credit', 'debit', 'cash'])
  assert.deepEqual(keys(['credit', 'debit', 'cash'], undefined), ['credit', 'debit', 'cash'])
})

test('ordena pela ordem do lojista; o primeiro vira o padrão', () => {
  assert.deepEqual(keys(['credit', 'debit', 'cash'], ['cash', 'credit', 'debit']), ['cash', 'credit', 'debit'])
})

test('forma fora da lista vai para o fim', () => {
  assert.deepEqual(keys(['credit', 'debit', 'cash'], ['cash']), ['cash', 'credit', 'debit'])
})

test('asaas_pix usa a posição do PIX', () => {
  assert.deepEqual(keys(['credit', 'asaas_pix', 'cash'], ['manual_pix', 'cash', 'credit']), ['asaas_pix', 'cash', 'credit'])
})
