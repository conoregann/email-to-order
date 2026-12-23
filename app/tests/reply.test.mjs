import test from 'node:test'
import assert from 'node:assert/strict'
import { questions, reply } from '../src/lib/reply.ts'

const products = [{ sku: 'OAT-06', name: 'Barista oat milk', pack_size: 6, stock_cases: 40 }, { sku: 'OAT-12', name: 'Original oat milk', pack_size: 12, stock_cases: 25 }, { sku: 'CUP', name: 'Paper cups', pack_size: 50, stock_cases: 8 }]
const checked = { candidates: [], cases: null, quantity_suggestion: null }
const ask = (line, check = {}, address = '12 Quay Street') => questions({ delivery_address: address, lines: line ? [line] : [] }, { lines: [{ ...checked, ...check }] }, products)

test('an order with nothing missing raises no questions', () => {
  assert.deepEqual(ask({ sku: 'CUP', quantity: '2', quantity_unit: 'case' }, { cases: 2 }), [])
})
test('each unanswered value becomes one question', () => {
  assert.deepEqual(ask(null, {}, ''), ['Where should we deliver this order?'])
  assert.deepEqual(ask({ sku: null, requested_product: 'oat milk', quantity: '3', quantity_unit: 'case' }, { candidates: ['OAT-06', 'OAT-12'] }), ['Which oat milk would you like: Barista oat milk (6 per case) or Original oat milk (12 per case)?'])
  assert.deepEqual(ask({ sku: 'CUP', quantity: '75', quantity_unit: 'unit' }, { quantity_suggestion: { requested_units: '75', pack_size: 50, cases: 2, supplied_units: 100 } }), ['You asked for 75 units of Paper cups, which comes in cases of 50. Would 2 cases (100 units) suit you?'])
  assert.deepEqual(ask({ sku: 'CUP', quantity: '20', quantity_unit: 'case' }, { cases: 20 }), ['You asked for 20 cases of Paper cups and we have 8. Shall we send 8?'])
})
test('the reply lists every question', () => {
  assert.match(reply(['One?', 'Two?'], { name: 'Harbour Cafe' }), /^Hello Harbour Cafe,[^]*- One\?\n- Two\?/)
})
