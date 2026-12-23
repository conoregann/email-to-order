import { useState } from 'react'
import type { FormEvent } from 'react'
import { sendJson } from '../lib/api'
import type { Customer } from '../lib/types'
import { ErrorNotice } from './error-notice'

export function AddCustomer({ name = '', email = '', onCreated }: { name?: string; email?: string; onCreated: (customer: Customer) => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [customerName, setCustomerName] = useState(name)
  const [customerEmail, setCustomerEmail] = useState(email)
  const [error, setError] = useState<unknown>(null)
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(null)
    try { onCreated(await sendJson<Customer>('/customers', 'POST', { name: customerName, email: customerEmail })); setOpen(false) }
    catch (error) { setError(error) } finally { setBusy(false) }
  }
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Add a new customer</button>
  return <form className="fields" onSubmit={create} aria-label="New customer"><fieldset disabled={busy}>
    <label>Customer name<input required maxLength={200} value={customerName} onChange={event => setCustomerName(event.target.value)} autoFocus /></label>
    <label>Email address<input type="email" required maxLength={320} value={customerEmail} onChange={event => setCustomerEmail(event.target.value)} /></label>
    {error != null && <ErrorNotice error={error} />}
    <div className="buttons"><button className="button primary">Save customer</button><button type="button" className="button" onClick={() => setOpen(false)}>Cancel</button></div>
  </fieldset></form>
}
