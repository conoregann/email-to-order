import test from 'node:test'
import assert from 'node:assert/strict'
import { find, findEvidence, readLine, segments } from '../src/lib/evidence.ts'

const products = [{ sku: 'OAT-1L-06', name: 'Barista oat milk 1L' }, { sku: 'CUP-12OZ-50', name: 'Paper cups 12oz' }]
const customer = { id: 'harbour', name: 'Harbour Cafe', email: 'orders@harbour.example' }
const email = 'From: orders@harbour.example\nSubject: Stock order\n\nPlease send 2 cases of OAT-1L-06 (6 x 1L per case) to Harbour Cafe, 12 Quay Street,\nDemo Town, Ireland. Thanks!'
const line = { requested_product: 'OAT-1L-06', sku: 'OAT-1L-06', quantity: '2', quantity_unit: 'case', match_confirmed: false }
const values = { customer_id: 'harbour', delivery_address: '12 Quay Street, Demo Town, Ireland', lines: [line] }
const quote = span => span && email.slice(span.start, span.end)

test('every value is tied to the words it came from', () => {
  const evidence = findEvidence(email, values, customer, products)
  assert.equal(quote(evidence.customer), 'orders@harbour.example')
  assert.equal(quote(evidence.delivery), '12 Quay Street,\nDemo Town, Ireland')
  assert.equal(quote(evidence.lines[0].span), '2 cases of OAT-1L-06')
})
test('a value that is not in the email has no evidence', () => {
  const evidence = findEvidence(email, { ...values, delivery_address: '99 Other Road', lines: [{ ...line, requested_product: 'tea', sku: null }] }, undefined, products)
  assert.deepEqual(evidence, { customer: null, delivery: null, lines: [{ span: null, quantityFound: false }] })
})
test('pack sizes, addresses and product codes are not mistaken for a quantity', () => {
  for (const quantity of ['6', '12', '1', '20']) {
    const [found] = findEvidence(email, { ...values, lines: [{ ...line, quantity }] }, customer, products).lines
    assert.equal(found.quantityFound, false, quantity)
    assert.equal(quote(found.span), 'OAT-1L-06')
  }
})
test('an agreed change still quotes the quantity the customer asked for', () => {
  const text = 'We need 75 CUP-12OZ-50 cups'
  const changed = { ...line, requested_product: 'CUP-12OZ-50', sku: 'CUP-12OZ-50', quantity: '2', quantity_resolution: { requested_quantity: '75', requested_unit: 'unit', status: 'adjusted' } }
  const { span } = findEvidence(text, { ...values, lines: [changed] }, undefined, products).lines[0]
  assert.equal(text.slice(span.start, span.end), '75 CUP-12OZ-50')
})
test('a product named in the subject is tied to the mention with its quantity', () => {
  const text = 'Subject: Oat milk\n\nPlease send 3 cases of oat milk.'
  const { span } = findEvidence(text, { ...values, lines: [{ ...line, requested_product: 'oat milk', sku: null, quantity: '3' }] }, undefined, []).lines[0]
  assert.equal(text.slice(span.start, span.end), '3 cases of oat milk')
})
test('two lines for one product are tied to different words', () => {
  const text = 'Two cases of oat milk today, and 3 cases of oat milk on Friday.'
  const lines = ['2', '3'].map(quantity => ({ ...line, requested_product: 'oat milk', sku: null, quantity }))
  const found = findEvidence(text, { ...values, lines }, undefined, []).lines.map(({ span }) => text.slice(span.start, span.end))
  assert.deepEqual(found, ['Two cases of oat milk', '3 cases of oat milk'])
})
test('search text is never treated as a pattern', () => {
  assert.equal(find('Anything at all', '.*'), null)
  assert.deepEqual(find('Buy a+b (new) now', 'a+b (new)'), { start: 4, end: 13 })
  assert.equal(find('oatmeal', 'oat'), null)
  assert.equal(find(email, ' , '), null)
})
test('marking the email never changes its text', () => {
  const parts = segments(email, findEvidence(email, values, customer, products))
  assert.equal(parts.map(part => part.text).join(''), email)
  assert.deepEqual(parts.filter(part => part.row).map(part => part.row), ['customer', 'line-0', 'delivery'])
})
test('selected words become an unapproved line, and unclear parts stay empty', () => {
  const read = text => { const { requested_product, quantity, quantity_unit } = readLine(text); return [requested_product, quantity, quantity_unit] }
  assert.deepEqual(read('3 cases of oat milk'), ['oat milk', '3', 'case'])
  assert.deepEqual(read('two units\nof beans'), ['beans', '2', 'unit'])
  assert.deepEqual(read('75 cups'), ['cups', '75', 'unknown'])
  assert.deepEqual(read('oat milk'), ['oat milk', null, 'unknown'])
  assert.deepEqual(read('OAT-1L-06'), ['OAT-1L-06', null, 'unknown'])
  assert.equal(readLine('3 cases of oat milk').match_confirmed, false)
})
