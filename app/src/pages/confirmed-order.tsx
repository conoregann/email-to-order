import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorNotice } from '../components/error-notice'
import { Letter } from '../components/letter'
import { SheetRow } from '../components/sheet'
import { Threads } from '../components/threads'
import { describeRow } from '../lib/describe'
import { findEvidence, type RowId } from '../lib/evidence'
import { rowIds } from '../lib/review'
import { useResource } from '../lib/use-resource'
import { money, type Order } from '../lib/types'

export function ConfirmedOrder() {
  const { orderId } = useParams()
  const { state, reload } = useResource<Order>(`/orders/${orderId}`)
  const [active, setActive] = useState<RowId | null>(null)
  if (state.status === 'loading') return <p role="status">Opening the order…</p>
  if (state.status === 'error') return <ErrorNotice error={state.error} retry={reload} />
  const order = state.data
  const confirmed = order.confirmed
  if (!confirmed) return <><h1>This order is still a draft</h1><p><Link to={`/orders/${orderId}/review`}>Continue checking it</Link></p></>
  const { values, validation, customer } = confirmed
  // The snapshot holds the product names and prices that were agreed, so today's catalogue is not needed.
  const evidence = findEvidence(order.original_email, values, customer, validation.lines.flatMap(line => line.sku && line.name ? [{ sku: line.sku, name: line.name, pack_size: line.pack_size!, price: line.unit_price!, currency: validation.currency, stock_cases: 0 }] : []))
  const rows = rowIds(values)
  return <>
    <div className="title"><h1>{customer.name}</h1><p data-state="approved">Confirmed {new Date(confirmed.confirmed_at * 1000).toLocaleString('en-IE', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
    <div className="review" data-confirmed>
      <div className="letter-column">
        <Letter email={order.original_email} evidence={evidence} active={active} onActivate={setActive} />
        <details className="reply"><summary>Confirmation email</summary><pre>{confirmed.confirmation_preview}</pre></details>
        <details className="reply"><summary>Full record</summary><pre>{JSON.stringify({ suggested: order.initial_values, approved: values, extraction: order.extraction }, null, 2)}</pre></details>
      </div>
      <div className="sheet">
        {rows.map(row => <SheetRow key={row} row={row} text={describeRow(row, order, values, validation, evidence, customer, [])} approved active={active === row} onActivate={() => setActive(row)} />)}
        <div className="total"><p className="total-line"><span>Total</span><strong>{money(validation.total)}</strong></p><p className="hint">{confirmed.number}. This order can no longer be changed.</p></div>
      </div>
      <Threads active={active} approved={rows} />
    </div>
    <p><Link className="button primary" to="/orders">Next email</Link></p>
  </>
}
