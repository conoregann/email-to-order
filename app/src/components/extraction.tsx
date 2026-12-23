import { useEffect, useState } from 'react'
import { getJson, sendJson } from '../lib/api'
import { useResource } from '../lib/use-resource'
import { isExtracting, type Order } from '../lib/types'
import { ErrorNotice } from './error-notice'

/** Shown on an untouched manual draft: waits for a background extraction, or offers to start one. */
export function Extraction({ order, onUpdate }: { order: Order; onUpdate: (order: Order) => void }) {
  const config = useResource<{ enabled: boolean }>('/orders/extraction-config')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const running = isExtracting(order)
  useEffect(() => {
    if (!running) return
    let timer = 0
    let stopped = false
    async function check() {
      try {
        const updated = await sendJson<Order>(`/orders/${order.id}/check-extraction`, 'POST', {})
        if (stopped) return
        if (!isExtracting(updated)) return onUpdate(updated)
      } catch { /* Keep waiting. The next check may get through. */ }
      if (!stopped) timer = window.setTimeout(check, 3000)
    }
    timer = window.setTimeout(check, 1000)
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [running, order.id, onUpdate])
  async function action(kind: 'extract' | 'cancel-extraction') {
    setBusy(true); setError(null)
    try {
      onUpdate(await sendJson<Order>(`/orders/${order.id}/${kind}`, 'POST', kind === 'extract' ? { version: order.version, attempt_id: crypto.randomUUID() } : {}))
    } catch (error) {
      setError(error)
      try { onUpdate(await getJson<Order>(`/orders/${order.id}`)) } catch { /* Keep the current draft and its controls. */ }
    } finally { setBusy(false) }
  }
  if (running) return <div className="notice reading"><p role="status">Reading the email. You can leave this page and come back.</p><button type="button" className="button" disabled={busy} onClick={() => action('cancel-extraction')}>Stop and fill it in myself</button></div>
  const canExtract = config.state.status === 'ready' && config.state.data.enabled
  if (!canExtract && !order.extraction_message && error == null) return null
  return <div className="notice">
    {order.extraction_message && <p role="status">{order.extraction_message}</p>}
    {error != null && <ErrorNotice error={error} />}
    {canExtract && <><p>Google Gemini can read this email and suggest the order. Use fictional data only.</p><button type="button" className="button" disabled={busy} onClick={() => action('extract')}>{busy ? 'Reading…' : 'Read it with Gemini'}</button></>}
  </div>
}
