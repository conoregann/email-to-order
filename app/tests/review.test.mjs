import test from 'node:test'
import assert from 'node:assert/strict'
import { canApprove, nextRow, progress, progressLabel, setApproval, setCustomer, setDelivery } from '../src/lib/review.ts'

const customers = [{ id: 'customer-1' }]
const products = [{ sku: 'SKU-1', pack_size: 50, stock_cases: 8 }]
const line = { sku: 'SKU-1', quantity: '2', quantity_unit: 'case', match_confirmed: false }
const values = { customer_id: 'customer-1', customer_confirmed: false, delivery_address: '12 Quay Street', delivery_confirmed: false, lines: [line] }
const approveAll = ['customer', 'delivery', 'line-0'].reduce((state, row) => setApproval(state, row, true), values)
const can = (row, patch = {}) => canApprove({ ...values, ...patch }, row, customers, products)
const canLine = patch => can('line-0', { lines: [{ ...line, ...patch }] })

test('approving a row moves on to the next one that needs a decision', () => {
  assert.equal(nextRow(values), 'customer')
  assert.equal(nextRow(setApproval(values, 'customer', true), 'customer'), 'line-0')
  assert.equal(nextRow(setApproval(values, 'line-0', true), 'line-0'), 'delivery')
  assert.equal(nextRow(setApproval(values, 'delivery', true), 'delivery'), 'customer')
  assert.equal(nextRow(approveAll), null)
})
test('changing the customer withdraws the delivery approval too', () => {
  const changed = setCustomer(approveAll, 'customer-2')
  assert.deepEqual([changed.customer_confirmed, changed.delivery_confirmed, changed.lines[0].match_confirmed], [false, false, true])
})
test('any delivery edit withdraws only the delivery approval', () => {
  for (const patch of [{ delivery_address: 'Other' }, { delivery_instructions: 'Ring' }, { requested_delivery_date: '2027-01-04' }]) {
    const changed = setDelivery(approveAll, patch)
    assert.deepEqual([changed.customer_confirmed, changed.delivery_confirmed], [true, false])
  }
})
test('a customer must be known and an address must not be blank', () => {
  assert.equal(can('customer'), true)
  assert.equal(can('customer', { customer_id: 'unknown' }), false)
  assert.equal(can('delivery'), true)
  assert.equal(can('delivery', { delivery_address: '  ' }), false)
})
test('a line needs a known product, whole cases and enough stock', () => {
  assert.equal(canLine({}), true)
  assert.equal(canLine({ quantity: '100', quantity_unit: 'unit' }), true)
  for (const patch of [{ sku: null }, { sku: 'unknown' }, { quantity: null }, { quantity: '0' }, { quantity: '-1' }, { quantity: 'Infinity' }, { quantity: 'x' }, { quantity_unit: 'unknown' }, { quantity: '75', quantity_unit: 'unit' }, { quantity: '9' }]) assert.equal(canLine(patch), false, JSON.stringify(patch))
})
test('a changed quantity needs a reason, and approval records what was agreed', () => {
  const resolution = { requested_quantity: '75', requested_unit: 'unit', status: 'unresolved', reason: '', approved_quantity: null, approved_unit: 'unknown', approved_sku: null }
  assert.equal(canLine({ quantity_resolution: resolution }), false)
  assert.equal(canLine({ quantity_resolution: { ...resolution, status: 'needs_clarification', reason: 'Asked' } }), false)
  const explained = { ...line, quantity_resolution: { ...resolution, reason: 'Agreed by phone' } }
  assert.equal(canLine(explained), true)
  assert.deepEqual(setApproval({ ...values, lines: [explained] }, 'line-0', true).lines[0].quantity_resolution,
    { ...resolution, status: 'adjusted', reason: 'Agreed by phone', approved_quantity: '2', approved_unit: 'case', approved_sku: 'SKU-1' })
})
test('approvals and questions are counted apart, and warnings are not counted', () => {
  const validation = codes => ({ issues: codes.map(code => ({ code, severity: code === 'delivery_date' ? 'warning' : 'blocker' })) })
  assert.deepEqual(progress(validation(['customer_review', 'address', 'stock', 'delivery_date'])), { toApprove: 1, questions: 2 })
  assert.equal(progressLabel(validation(['address', 'product_review'])), '1 question')
  assert.equal(progressLabel(validation(['address_review', 'product_review'])), '2 to approve')
  assert.equal(progressLabel(validation(['delivery_date'])), 'Ready to confirm')
})
