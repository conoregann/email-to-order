import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorNotice } from '../components/error-notice'
import { sendJson } from '../lib/api'
import { progress, progressLabel } from '../lib/review'
import { money, type Customer, type Order } from '../lib/types'
import { useResource } from '../lib/use-resource'

type Sample = { id: string; title: string; scenario: string; body: string }
const PAGE = 25

export function Desk() {
  return <><NewOrder /><OrderList /></>
}

function NewOrder() {
  const samples = useResource<Sample[]>('/orders/samples')
  const config = useResource<{ enabled: boolean }>('/orders/extraction-config')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const navigate = useNavigate()
  const canExtract = config.state.status === 'ready' && config.state.data.enabled

  async function create(body: string, how: 'sample' | 'read' | 'manual', sample_id: string | null = null) {
    setBusy(true); setError(null)
    try {
      const order = await sendJson<Order>('/orders', 'POST', { email: body, sample_id })
      let notice: string | undefined
      if (how === 'read') {
        // The email is already saved, so a failed reading still opens the draft, which offers another try.
        try { await sendJson<Order>(`/orders/${order.id}/extract`, 'POST', { version: order.version, attempt_id: crypto.randomUUID() }) }
        catch (error) { notice = error instanceof Error ? error.message : undefined }
      }
      navigate(`/orders/${order.id}/review`, { state: { notice } })
    } catch (error) { setError(error); setBusy(false) }
  }

  return <div className="desk">
    <section className="compose">
      <h1><label htmlFor="email">What did the customer send?</label></h1>
      <textarea id="email" rows={9} maxLength={20000} disabled={busy} value={email} onChange={event => setEmail(event.target.value)} placeholder="Paste their email here. Use fictional details only." />
      <div className="buttons">
        <button type="button" className="button primary" disabled={busy || !email.trim() || config.state.status === 'loading'} onClick={() => create(email, canExtract ? 'read' : 'manual')}>{busy ? 'Opening…' : canExtract ? 'Read with Gemini' : 'Start the order'}</button>
        {canExtract && <button type="button" className="button" disabled={busy || !email.trim()} onClick={() => create(email, 'manual')}>Fill it in myself</button>}
      </div>
      {error != null && <ErrorNotice error={error} />}
    </section>
    <section className="samples">
      <h2>Or open one of these</h2>
      {samples.state.status === 'error' ? <ErrorNotice error={samples.state.error} retry={samples.reload} /> : samples.state.status === 'loading' ? <p role="status">Loading…</p> :
        <ul>{samples.state.data.map(sample => <li key={sample.id}><button type="button" disabled={busy} onClick={() => create(sample.body, 'sample', sample.id)}><strong>{sample.title}</strong><span>{sample.scenario}</span></button></li>)}</ul>}
    </section>
  </div>
}

const FILTERS = { draft: 'To check', confirmed: 'Confirmed' }

function OrderList() {
  const [filter, setFilter] = useState<keyof typeof FILTERS | null>(null)
  const [page, setPage] = useState(0)
  const { state, reload } = useResource<{ items: Order[]; total: number; counts: { draft: number; confirmed: number } }>(`/orders?limit=${PAGE}&offset=${page * PAGE}${filter ? `&status=${filter}` : ''}`)
  const customers = useResource<Customer[]>('/customers')
  if (state.status === 'loading') return <p role="status">Loading orders…</p>
  if (state.status === 'error') return <ErrorNotice error={state.error} retry={reload} />
  const { items, total, counts } = state.data
  if (!counts.draft && !counts.confirmed) return null
  const names = new Map(customers.state.status === 'ready' ? customers.state.data.map(customer => [customer.id, customer.name]) : [])
  return <section className="orders" aria-label="Orders">
    <div className="orders-head"><h2>Orders</h2><div className="filters" role="group" aria-label="Show">
      {([null, 'draft', 'confirmed'] as const).map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0) }}>{value ? FILTERS[value] : 'All'} {value ? counts[value] : counts.draft + counts.confirmed}</button>)}
    </div></div>
    <ul>{items.map(order => <OrderRow key={order.id} order={order} customer={order.confirmed?.customer.name ?? names.get(order.values.customer_id ?? '')} />)}</ul>
    {!items.length && <p>{filter === 'draft' ? 'Nothing left to check.' : 'Nothing confirmed yet.'}</p>}
    {total > PAGE && <nav className="pages" aria-label="Pages">
      <button type="button" className="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
      <span>{page * PAGE + 1} to {page * PAGE + items.length} of {total}</span>
      <button type="button" className="button" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Older</button>
    </nav>}
  </section>
}

function OrderRow({ order, customer }: { order: Order; customer?: string }) {
  const { looseEnds } = progress(order.validation)
  const products = order.values.lines.map((line, index) => order.validation.lines[index]?.name ?? line.requested_product).filter(Boolean)
  return <li><Link to={`/orders/${order.id}/${order.confirmed ? 'confirmed' : 'review'}`}>
    <strong>{customer ?? 'Unknown customer'}</strong>
    <span className="order-what">{products[0] ?? 'No products yet'}{products.length > 1 && ` and ${products.length - 1} more`}</span>
    <span className="order-state" data-state={order.confirmed ? 'approved' : looseEnds ? 'loose' : 'open'}>{order.confirmed ? 'Confirmed' : progressLabel(order.validation)}</span>
    <span className="amount">{Number(order.validation.total) > 0 && money(order.validation.total)}</span>
  </Link></li>
}
