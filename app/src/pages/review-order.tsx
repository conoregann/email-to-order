import { Fragment, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AddCustomer } from '../components/add-customer'
import { AddProduct } from '../components/add-product'
import { ErrorNotice } from '../components/error-notice'
import { Extraction } from '../components/extraction'
import { Letter } from '../components/letter'
import { SheetRow } from '../components/sheet'
import { Threads } from '../components/threads'
import { ApiError, sendJson } from '../lib/api'
import { amountLabel, describeRow } from '../lib/describe'
import { findEvidence, readLine, type RowId } from '../lib/evidence'
import { editOrderLine, quantityRequest } from '../lib/quantity-resolution'
import { questions, reply } from '../lib/reply'
import { approvedQuantity, canApprove, casesOf, isApproved, nextRow, progress, progressLabel, rowIds, setApproval, setCustomer, setDelivery } from '../lib/review'
import { isExtracting, money, type Customer, type Line, type Order, type Product, type QuantitySuggestion, type Values } from '../lib/types'
import { useDraft } from '../lib/use-draft'
import { useResource } from '../lib/use-resource'

export function ReviewOrder() {
  const { orderId } = useParams()
  const notice = (useLocation().state as { notice?: string } | null)?.notice
  const order = useResource<Order>(`/orders/${orderId}`)
  const customers = useResource<Customer[]>('/customers')
  const products = useResource<Product[]>('/catalogue/products')
  for (const item of [order, customers, products]) {
    if (item.state.status === 'error') return <ErrorNotice error={item.state.error} retry={item.reload} />
  }
  if (order.state.status !== 'ready' || customers.state.status !== 'ready' || products.state.status !== 'ready') return <p role="status">Opening the order…</p>
  const data = order.state.data
  if (data.status === 'confirmed') return <Navigate to={`/orders/${orderId}/confirmed`} replace />
  // A new extraction result replaces the whole draft, so the editor starts again from it.
  return <Editor key={`${data.id}-${data.source}-${data.extraction_status}`} order={data} notice={notice} customers={customers.state.data} products={products.state.data}
    onSave={order.setData} onReload={order.reload} onCustomers={customers.setData} onProducts={products.setData} />
}

type EditorProps = { order: Order; notice?: string; customers: Customer[]; products: Product[]; onSave: (order: Order) => void; onReload: () => void; onCustomers: (customers: Customer[]) => void; onProducts: (products: Product[]) => void }

function Editor({ order, notice, customers, products, onSave, onReload, onCustomers, onProducts }: EditorProps) {
  const { values, change, dirty, error, retry } = useDraft(order, onSave)
  const [active, setActive] = useState<RowId | null>(() => nextRow(order.values))
  const [editing, setEditing] = useState<RowId | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState<unknown>(null)
  const navigate = useNavigate()
  const { validation } = order
  const customer = customers.find(customer => customer.id === values.customer_id)
  const evidence = findEvidence(order.original_email, values, customer, products)
  const next = nextRow(values)
  const asked = questions(values, validation, products)
  const orderIssues = validation.issues.filter(issue => issue.field === 'lines')

  function focusRow(row: RowId | null) {
    if (row) setActive(row)
    requestAnimationFrame(() => {
      const target = document.getElementById(row ? `row-${row}` : 'order-total')
      const element = target?.querySelector<HTMLElement>('[data-primary]:not(:disabled), .row-body input, .row-body select, .row-body textarea, .row-body button') ?? target
      element?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    })
  }
  function toggle(row: RowId) {
    const approved = !isApproved(values, row)
    const next = setApproval(values, row, approved)
    change(next)
    setEditing(null)
    if (approved) focusRow(nextRow(next, row))
  }
  function editLine(index: number, patch: Partial<Line>, done = false) {
    change({ ...values, lines: values.lines.map((line, i) => i === index ? { ...editOrderLine(line, patch), match_confirmed: false } : line) })
    if (done) { setEditing(null); focusRow(`line-${index}`) }
  }
  function addLine(line: Line) {
    change({ ...values, lines: [...values.lines, line] })
    const row: RowId = `line-${values.lines.length}`
    setEditing(line.requested_product ? null : row); focusRow(row)
  }
  function use(kind: 'address' | 'product' | 'notes', text: string) {
    if (kind === 'product') return addLine(readLine(text))
    const words = text.replace(/\s+/g, ' ').slice(0, 1500)
    change(setDelivery(values, kind === 'address' ? { delivery_address: words } : { delivery_instructions: words }))
    focusRow('delivery')
  }
  async function confirm() {
    setConfirming(true); setConfirmError(null)
    try { await sendJson<Order>(`/orders/${order.id}/confirm`, 'POST', { version: order.version }); navigate(`/orders/${order.id}/confirmed`) }
    catch (error) { setConfirmError(error); setConfirming(false) }
  }
  // Holding Enter must not approve every row in turn.
  function ignoreRepeats(event: KeyboardEvent) { if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) event.preventDefault() }

  if (isExtracting(order)) return <>
    <h1>Check the order</h1><Extraction order={order} onUpdate={onSave} />
    <div className="review"><Letter email={order.original_email} evidence={{ customer: null, delivery: null, lines: [] }} active={null} /></div>
  </>

  return <>
    <div className="title"><h1>Check the order</h1><p role="status" data-state={validation.can_confirm ? 'approved' : undefined}>{progressLabel(validation)}</p></div>
    {notice && order.version === 1 && <p className="notice" role="alert">{notice}</p>}
    {order.source === 'manual' && order.version === 1 && <Extraction order={order} onUpdate={onSave} />}
    <div className="review" onKeyDown={ignoreRepeats}>
      <div className="letter-column">
        <Letter email={order.original_email} evidence={evidence} active={active} hint={order.source === 'manual'} onActivate={setActive} onUse={use} />
        {asked.length > 0 && <Reply text={reply(asked, customer)} />}
      </div>
      <div className="sheet">
        {rowIds(values).map(row => {
          const addLineButton = row === 'delivery' && values.lines.length < 50 && <button type="button" className="link add-line" onClick={() => addLine({ requested_product: '', sku: null, match_confirmed: false, quantity: null, quantity_unit: 'unknown' })}>Add a product</button>
          const text = describeRow(row, order, values, validation, evidence, customer, products)
          const index = row.startsWith('line-') ? Number(row.slice('line-'.length)) : -1
          const approved = isApproved(values, row)
          const ready = canApprove(values, row, customers, products)
          const open = editing === row || (text.missing && index < 0) || (index >= 0 && !values.lines[index].quantity)
          return <Fragment key={row}>{addLineButton}<SheetRow row={row} text={text} approved={approved} question={!approved && !ready} active={active === row} onActivate={() => setActive(row)}
            actions={<>
              <button type="button" className="link" aria-expanded={open} aria-label={`${editing === row ? 'Close' : 'Edit'}: ${text.label}, ${text.value}`} onClick={() => { setEditing(editing === row ? null : row); if (editing !== row) focusRow(row) }}>{editing === row ? 'Close' : 'Edit'}</button>
              {(ready || approved) && <button type="button" className={approved ? 'button approved' : next === row ? 'button primary' : 'button'} data-primary aria-pressed={approved} aria-label={`${approved ? 'Approved' : 'Approve'}: ${text.label}, ${text.value}`} onClick={() => toggle(row)}>{approved ? 'Approved' : 'Approve'}</button>}
            </>}>
            {row === 'customer' && open && <div className="fields">
              <label>Customer<select value={values.customer_id ?? ''} onChange={event => change(setCustomer(values, event.target.value || null))}><option value="">Choose a customer</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
              <AddCustomer name={order.extraction?.facts.customer_name} email={order.extraction?.facts.customer_email} onCreated={customer => { onCustomers([...customers, customer]); change(setCustomer(values, customer.id)); focusRow(row) }} />
            </div>}
            {row === 'delivery' && open && <DeliveryFields values={values} customer={customer} onOpen={() => setEditing(row)} onChange={change} />}
            {index >= 0 && <LineBody line={values.lines[index]} suggestion={dirty ? null : validation.lines[index]?.quantity_suggestion} candidates={validation.lines[index]?.candidates ?? []} products={products} open={open} onOpen={() => setEditing(row)}
              onEdit={(patch, done) => editLine(index, patch, done)}
              onRemove={() => { change({ ...values, lines: values.lines.filter((_, i) => i !== index) }); setEditing(null); setActive(null) }}
              onProduct={product => { onProducts([...products, product]); editLine(index, { sku: product.sku }) }} />}
          </SheetRow></Fragment>
        })}
        <div className="total" id="order-total" tabIndex={-1}>
          {orderIssues.map(issue => <p key={issue.message} className="issue">{issue.message}</p>)}
          {error != null && (error instanceof ApiError && error.status === 409 ? <ErrorNotice error={error} retry={onReload} retryLabel="Reload the draft" /> : <ErrorNotice error={error} retry={retry} />)}
          {confirmError != null && <ErrorNotice error={confirmError} />}
          <p className="total-line"><span>{progress(validation).questions ? 'Total so far' : 'Total before tax and shipping'}</span><strong>{money(validation.total)}</strong></p>
          <button type="button" className="button primary confirm" disabled={dirty || confirming || !validation.can_confirm} onClick={confirm}>{confirming ? 'Confirming…' : 'Confirm order'}</button>
          <p className="hint" role="status">{error != null ? 'Not saved' : dirty ? 'Saving…' : 'Saved'}</p>
        </div>
      </div>
      <Threads active={active} approved={rowIds(values).filter(row => isApproved(values, row))} />
    </div>
  </>
}

// A form can open by itself because a value is missing. onOpen keeps it open once typing fills that value in.
function DeliveryFields({ values, customer, onOpen, onChange }: { values: Values; customer?: Customer; onOpen: () => void; onChange: (values: Values) => void }) {
  return <div className="fields" onFocus={onOpen}>
    {!!customer?.addresses.length && <div className="choices" role="group" aria-label="Saved addresses">{customer.addresses.map(address => {
      const text = address.lines.join(', ')
      return <button key={address.id} type="button" aria-pressed={text === values.delivery_address} onClick={() => onChange(setDelivery(values, { delivery_address: text }))}><strong>{address.label}</strong><span>{text}</span></button>
    })}</div>}
    <label>Address<textarea rows={2} maxLength={1500} value={values.delivery_address} onChange={event => onChange(setDelivery(values, { delivery_address: event.target.value }))} /></label>
    <label>Delivery note<input maxLength={1500} value={values.delivery_instructions ?? ''} onChange={event => onChange(setDelivery(values, { delivery_instructions: event.target.value }))} /></label>
    <label>Date they asked for<input type="date" value={values.requested_delivery_date ?? ''} onChange={event => onChange(setDelivery(values, { requested_delivery_date: event.target.value || null }))} /></label>
  </div>
}

type LineBodyProps = { line: Line; suggestion?: QuantitySuggestion | null; candidates: string[]; products: Product[]; open: boolean; onOpen: () => void; onEdit: (patch: Partial<Line>, done?: boolean) => void; onRemove: () => void; onProduct: (product: Product) => void }

function LineBody({ line, suggestion, candidates, products, open, onOpen, onEdit, onRemove, onProduct }: LineBodyProps) {
  const product = products.find(product => product.sku === line.sku)
  const matches = product ? [] : products.filter(product => candidates.includes(product.sku))
  const short = product && line.quantity_unit !== 'unknown' && casesOf(line, product) > product.stock_cases
  const resolution = line.quantity_resolution
  const waiting = resolution?.status === 'needs_clarification'
  function supply(cases: number, reason: string) {
    onEdit({ quantity: String(cases), quantity_unit: 'case', quantity_resolution: approvedQuantity(line, String(cases), 'case', reason) }, true)
  }
  const ask = <button type="button" aria-pressed={waiting} onClick={() => onEdit({ quantity_resolution: { ...quantityRequest(line), status: 'needs_clarification', approved_quantity: null, approved_unit: 'unknown', approved_sku: null } })}><strong>Ask the customer</strong><span>{waiting ? 'Waiting for their answer' : 'Keeps this order open'}</span></button>
  return <>
    {matches.length > 0 && <div className="choices" role="group" aria-label={`Which ${line.requested_product}?`}>{matches.map(product =>
      <button key={product.sku} type="button" onClick={() => onEdit({ sku: product.sku }, true)}><strong>{product.name}</strong><span>{product.pack_size} per case, {money(product.price)}</span></button>)}</div>}
    {!product && !matches.length && !open && <p className="issue">No product in the catalogue matches. Edit this row to choose one.</p>}
    {suggestion && <div className="choices" role="group" aria-label="Whole cases"><button type="button" onClick={() => supply(suggestion.cases, 'Rounded up to whole cases.')}><strong>Send {amountLabel(String(suggestion.cases), 'case')}</strong><span>{suggestion.supplied_units} units, {Number(suggestion.extra_units)} more than asked</span></button>{ask}</div>}
    {short && !suggestion && <><p className="issue">Only {amountLabel(String(product.stock_cases), 'case')} in stock.</p><div className="choices" role="group" aria-label="Not enough stock">{product.stock_cases > 0 && <button type="button" onClick={() => supply(product.stock_cases, 'Reduced to the stock available.')}><strong>Send {amountLabel(String(product.stock_cases), 'case')}</strong><span>Everything in stock</span></button>}{ask}</div></>}
    {resolution?.status === 'unresolved' && <label className="reason">Why is this different from what they asked for?<input maxLength={500} value={resolution.reason} onChange={event => onEdit({ quantity_resolution: { ...resolution, reason: event.target.value } })} /></label>}
    {open && <div className="fields" onFocus={onOpen}>
      <label>Product<select value={line.sku ?? ''} onChange={event => onEdit({ sku: event.target.value || null })}><option value="">Choose a product</option>{products.map(product => <option key={product.sku} value={product.sku}>{product.name}, {product.pack_size} per case</option>)}</select></label>
      <div className="pair">
        <label>Quantity<input type="number" min="1" step="1" value={line.quantity ?? ''} onChange={event => onEdit({ quantity: event.target.value || null })} /></label>
        <label>Counted in<select value={line.quantity_unit} onChange={event => onEdit({ quantity_unit: event.target.value as Line['quantity_unit'] })}><option value="unknown">Choose</option><option value="case">Cases</option><option value="unit">Units</option></select></label>
      </div>
      <label>Words in the email<input maxLength={300} value={line.requested_product} onChange={event => onEdit({ requested_product: event.target.value })} /></label>
      <AddProduct name={line.requested_product} onCreated={onProduct} />
      <button type="button" className="link" onClick={onRemove}>Remove this product</button>
    </div>}
  </>
}

function Reply({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { /* The text can still be selected and copied by hand. */ }
  }
  return <details className="reply" onToggle={() => setCopied(false)}><summary>Ask the customer</summary>
    <pre>{text}</pre>
    <button type="button" className="button" onClick={copy}>{copied ? 'Copied' : 'Copy email'}</button>
  </details>
}
