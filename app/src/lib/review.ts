import type { RowId } from './evidence'
import { quantityRequest } from './quantity-resolution.ts'
import type { Customer, Line, Product, Validation, Values } from './types'

const APPROVALS = ['customer_review', 'address_review', 'product_review']

/** What still blocks the order, as the backend sees it: values to approve, and questions to answer first. */
export function progress(validation: Validation) {
  const blockers = validation.issues.filter(issue => issue.severity === 'blocker')
  const toApprove = blockers.filter(issue => APPROVALS.includes(issue.code)).length
  return { toApprove, questions: blockers.length - toApprove }
}

export function progressLabel(validation: Validation) {
  const { toApprove, questions } = progress(validation)
  if (questions) return `${questions} ${questions === 1 ? 'question' : 'questions'}`
  return toApprove ? `${toApprove} to approve` : 'Ready to confirm'
}

/** Who, what, where: the order most emails are written in, so the threads rarely cross. */
export function rowIds(values: Values): RowId[] {
  return ['customer', ...values.lines.map((_, index): RowId => `line-${index}`), 'delivery']
}
const lineIndex = (row: RowId) => Number(row.slice('line-'.length))

export function isApproved(values: Values, row: RowId): boolean {
  if (row === 'customer') return values.customer_confirmed
  if (row === 'delivery') return values.delivery_confirmed
  return values.lines[lineIndex(row)].match_confirmed
}

export function casesOf(line: Line, product: Product): number {
  return Number(line.quantity) / (line.quantity_unit === 'case' ? 1 : product.pack_size)
}

// This guides review. The backend checks every value again, and stock across all lines, before confirmation.
export function canApprove(values: Values, row: RowId, customers: Customer[], products: Product[]): boolean {
  if (row === 'customer') return customers.some(customer => customer.id === values.customer_id)
  if (row === 'delivery') return !!values.delivery_address.trim()
  const line = values.lines[lineIndex(row)]
  const product = products.find(product => product.sku === line.sku)
  if (!product || line.quantity_unit === 'unknown' || !Number.isFinite(Number(line.quantity)) || !(Number(line.quantity) > 0)) return false
  const cases = casesOf(line, product)
  if (!Number.isInteger(cases) || cases > product.stock_cases) return false
  return !line.quantity_resolution || (line.quantity_resolution.status !== 'needs_clarification' && !!line.quantity_resolution.reason.trim())
}

export function setApproval(values: Values, row: RowId, approved: boolean): Values {
  if (row === 'customer') return { ...values, customer_confirmed: approved }
  if (row === 'delivery') return { ...values, delivery_confirmed: approved }
  return { ...values, lines: values.lines.map((line, index) => index !== lineIndex(row) ? line : {
    ...line, match_confirmed: approved,
    ...(approved && line.quantity_resolution ? { quantity_resolution: approvedQuantity(line, line.quantity, line.quantity_unit) } : {}),
  }) }
}

/** An address belongs to a customer, so a different customer needs the delivery approved again. */
export function setCustomer(values: Values, id: string | null): Values {
  return { ...values, customer_id: id, customer_confirmed: false, delivery_confirmed: false }
}

export function setDelivery(values: Values, patch: Partial<Pick<Values, 'delivery_address' | 'delivery_instructions' | 'requested_delivery_date'>>): Values {
  return { ...values, ...patch, delivery_confirmed: false }
}

export function approvedQuantity(line: Line, quantity: string | null, unit: Line['quantity_unit'], reason = '') {
  const request = quantityRequest(line)
  return { ...request, status: 'adjusted' as const, reason: request.reason.trim() || reason, approved_quantity: quantity, approved_unit: unit, approved_sku: line.sku }
}

/** The first row after this one that still needs a decision, wrapping round to the top. */
export function nextRow(values: Values, after?: RowId): RowId | null {
  const rows = rowIds(values)
  const from = after ? rows.indexOf(after) + 1 : 0
  return [...rows.slice(from), ...rows.slice(0, from)].find(row => !isApproved(values, row)) ?? null
}
