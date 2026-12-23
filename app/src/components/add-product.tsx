import { useState } from 'react'
import type { FormEvent } from 'react'
import { sendJson } from '../lib/api'
import type { Product } from '../lib/types'
import { ErrorNotice } from './error-notice'

export function AddProduct({ name, onCreated }: { name: string; onCreated: (product: Product) => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true); setError(null)
    try {
      onCreated(await sendJson<Product>('/catalogue/products', 'POST', { sku: form.get('sku'), name: form.get('name'), pack_size: Number(form.get('pack')), price: form.get('price'), stock_cases: Number(form.get('stock')) }))
      setOpen(false)
    } catch (error) { setError(error) } finally { setBusy(false) }
  }
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Add a new product</button>
  return <form className="fields" onSubmit={create} aria-label="New product"><fieldset disabled={busy}>
    <label>Product name<input name="name" required maxLength={300} defaultValue={name} autoFocus /></label>
    <label>Product code<input name="sku" required maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9._\-]*" title="Use letters, numbers, dots, underscores or hyphens." /></label>
    <label>Units per case<input name="pack" type="number" required min="1" max="1000000" step="1" /></label>
    <label>Price per case (€)<input name="price" type="number" required min="0.01" max="9999999999.99" step="0.01" /></label>
    <label>Cases in stock<input name="stock" type="number" required min="0" max="1000000" step="1" /></label>
    {error != null && <ErrorNotice error={error} />}
    <div className="buttons"><button className="button primary">Save product</button><button type="button" className="button" onClick={() => setOpen(false)}>Cancel</button></div>
  </fieldset></form>
}
