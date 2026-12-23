import type { Evidence, RowId } from './evidence'
import { money, type Customer, type Order, type Product, type Validation, type Values } from './types.ts'

const count = (amount: number, unit: string) => `${amount} ${amount === 1 ? unit : `${unit}s`}`
export function amountLabel(quantity: string | null, unit: 'case' | 'unit' | 'unknown') {
  if (!quantity) return 'Quantity missing'
  return unit === 'unknown' ? `${Number(quantity)}, cases or units?` : count(Number(quantity), unit)
}

export type RowText = { label: string; value: string; missing: boolean; details: string[]; amount?: string; quote: string | null; source: string }

/** Words for each row, shared by the review and the confirmed order. */
export function describeRow(row: RowId, order: Order, values: Values, validation: Validation, evidence: Evidence, customer: Customer | undefined, products: Product[]): RowText {
  const quoteOf = (span: { start: number; end: number } | null) => span && order.original_email.slice(span.start, span.end).replace(/\s+/g, ' ')
  // A suggestion that is not in the email deserves suspicion. A value staff typed does not.
  const unsourced = (changed: boolean) => changed ? 'Added by you' : 'Not found in the email. Check it before approving.'
  if (row === 'customer') return {
    label: 'Customer', value: customer?.name ?? 'Who is this from?', missing: !customer, details: customer && !evidence.customer ? [customer.email] : [],
    quote: quoteOf(evidence.customer), source: customer ? unsourced(values.customer_id !== order.initial_values.customer_id) : '',
  }
  if (row === 'delivery') return {
    label: 'Deliver to', value: values.delivery_address || 'No address in the email', missing: !values.delivery_address.trim(),
    details: [...(values.delivery_instructions ? [values.delivery_instructions] : []), ...(values.requested_delivery_date ? [`Asked for ${new Date(`${values.requested_delivery_date}T12:00`).toLocaleDateString('en-IE', { dateStyle: 'long' })}. Not guaranteed.`] : [])],
    quote: quoteOf(evidence.delivery), source: values.delivery_address ? unsourced(values.delivery_address !== order.initial_values.delivery_address) : '',
  }
  const index = Number(row.slice('line-'.length))
  const line = values.lines[index]
  const checked = validation.lines[index]
  const product = products.find(product => product.sku === line.sku)
  const name = checked?.name && checked.sku === line.sku ? checked.name : product?.name
  const { span, quantityFound } = evidence.lines[index]
  const initial = order.initial_values.lines[index]
  const price = product?.price ?? checked?.unit_price
  const pack = product?.pack_size ?? checked?.pack_size
  const resolution = line.quantity_resolution
  return {
    label: 'Product', value: name ?? (line.requested_product || 'Which product?'), missing: !name,
    details: [
      amountLabel(line.quantity, line.quantity_unit) + (!price ? '' : line.quantity_unit === 'case' ? ` of ${pack}, ${money(price)} a case` : `, sold in cases of ${pack} at ${money(price)}`),
      ...(resolution?.status === 'adjusted' ? [`Changed from ${amountLabel(resolution.requested_quantity, resolution.requested_unit)}. ${resolution.reason}`] : []),
      ...(span && !quantityFound && line.quantity ? ['The quantity is not next to this product in the email.'] : []),
    ],
    amount: checked?.line_total && checked.sku === line.sku ? money(checked.line_total) : undefined,
    quote: quoteOf(span), source: name || line.requested_product ? unsourced(!initial || initial.sku !== line.sku || initial.requested_product !== line.requested_product) : '',
  }
}
