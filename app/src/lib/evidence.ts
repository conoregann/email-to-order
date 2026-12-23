import type { Customer, Line, Product, Values } from './types'

/** Where a value appears in the original email. Found by plain text search, never by the model. */
export type Span = { start: number; end: number }
export type RowId = 'customer' | 'delivery' | `line-${number}`

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const NEAR = 40

/** Ignores case, line breaks and commas, but only matches whole words. */
export function find(email: string, text: string | null | undefined): Span | null { return findAll(email, text)[0] ?? null }

function findAll(email: string, text: string | null | undefined, taken: Span[] = []): Span[] {
  const words = (text ?? '').split(/[\s,]+/).filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
  if (!words.length) return []
  return [...email.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[\\s,]+')}(?![\\p{L}\\p{N}])`, 'giu'))]
    .map(match => ({ start: match.index, end: match.index + match[0].length })).filter(span => !taken.some(other => overlaps(span, other)))
}

function overlaps(a: Span, b: Span) { return a.start < b.end && b.start < a.end }
function gap(a: Span, b: Span) { return Math.max(a.start - b.end, b.start - a.end, 0) }

function findQuantity(email: string, quantity: string | null, product: Span, taken: Span[]): Span | null {
  const amount = Number(quantity)
  if (!quantity || !(amount > 0)) return null
  const forms = [String(amount), ...(NUMBERS[amount] ? [NUMBERS[amount]] : [])].map(form => form.replace('.', '\\.')).join('|')
  // "6 x 1L" describes a pack, so a number before "x" is not an amount.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}.,-])(?:${forms})(?![\\p{L}\\p{N}-]|[.,]\\d|\\s*x\\b)(?:\\s+(?:cases?|units?)\\b)?`, 'giu')
  return [...email.matchAll(pattern)].map(match => ({ start: match.index, end: match.index + match[0].length }))
    .filter(span => gap(span, product) <= NEAR && !/\n\s*\n/.test(email.slice(Math.min(span.end, product.end), Math.max(span.start, product.start))) && ![product, ...taken].some(other => overlaps(span, other)))
    .sort((a, b) => gap(a, product) - gap(b, product))[0] ?? null
}

export type LineEvidence = { span: Span | null; quantityFound: boolean }
export type Evidence = { customer: Span | null; delivery: Span | null; lines: LineEvidence[] }

function findLine(email: string, line: Line, product: Product | undefined, taken: Span[]): LineEvidence {
  const items = [line.requested_product, line.sku, product?.name].map(text => findAll(email, text, taken)).find(found => found.length) ?? []
  // Staff may have agreed a different amount. The email only ever shows what the customer asked for.
  const quantity = line.quantity_resolution?.requested_quantity ?? line.quantity
  // A product is often named twice, for example in the subject. Prefer the mention with the quantity beside it.
  const [best] = items.flatMap(item => {
    const amount = findQuantity(email, quantity, item, taken)
    return amount ? [{ item, amount }] : []
  }).sort((a, b) => gap(a.item, a.amount) - gap(b.item, b.amount))
  if (!best) return { span: items[0] ?? null, quantityFound: false }
  return { span: { start: Math.min(best.item.start, best.amount.start), end: Math.max(best.item.end, best.amount.end) }, quantityFound: true }
}

export function findEvidence(email: string, values: Values, customer: Customer | undefined, products: Product[]): Evidence {
  const delivery = find(email, values.delivery_address)
  const taken = delivery ? [delivery] : []
  const lines = values.lines.map(line => {
    const evidence = findLine(email, line, products.find(product => product.sku === line.sku), taken)
    if (evidence.span) taken.push(evidence.span)
    return evidence
  })
  return { customer: find(email, customer?.email) ?? find(email, customer?.name), delivery, lines }
}

export type Segment = { text: string; row?: RowId }
/** Splits the email so that each piece of evidence can be marked without changing a character. */
export function segments(email: string, evidence: Evidence): Segment[] {
  const marks: (Span & { row: RowId })[] = []
  function add(row: RowId, span: Span | null) { if (span && !marks.some(mark => overlaps(mark, span))) marks.push({ ...span, row }) }
  add('customer', evidence.customer)
  add('delivery', evidence.delivery)
  evidence.lines.forEach((line, index) => add(`line-${index}`, line.span))
  const result: Segment[] = []
  let position = 0
  for (const mark of marks.sort((a, b) => a.start - b.start)) {
    if (mark.start > position) result.push({ text: email.slice(position, mark.start) })
    result.push({ text: email.slice(mark.start, mark.end), row: mark.row })
    position = mark.end
  }
  if (position < email.length) result.push({ text: email.slice(position) })
  return result
}

/** Turns words selected in the email into an order line: "3 cases of oat milk" becomes 3, cases, oat milk. */
export function readLine(text: string): Line {
  const words = text.replace(/\s+/g, ' ').trim().slice(0, 300)
  const match = words.match(/^(\d+(?:\.\d{1,3})?|[a-z]+) (?:(cases?|units?) )?(?:of )?(.+)$/i)
  const amount = match ? /^\d/.test(match[1]) ? Number(match[1]) : NUMBERS.indexOf(match[1].toLowerCase()) : 0
  const line: Line = { requested_product: words, sku: null, match_confirmed: false, quantity: null, quantity_unit: 'unknown' }
  if (!match || !(amount > 0)) return line
  return { ...line, requested_product: match[3], quantity: String(amount), quantity_unit: !match[2] ? 'unknown' : match[2].toLowerCase().startsWith('case') ? 'case' : 'unit' }
}
