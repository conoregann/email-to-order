import { useEffect, useState } from 'react'
import { getJson, sendJson } from '../lib/api'
import { useResource } from '../lib/use-resource'
import { isExtracting, type Order } from '../lib/types'
import { Button } from './ui/button'
import { ErrorNotice } from './error-notice'

export function ExtractionControls({ order, disabled, onUpdate, onBusy }: { order: Order; disabled: boolean; onUpdate: (order: Order) => void; onBusy: (busy: boolean) => void }) {
  const config = useResource<{ enabled: boolean }>('/orders/extraction-config')
  const samples = useResource<{ body: string }[]>('/orders/samples')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const eligible = order.source === 'manual' && order.version === 1 && order.status === 'draft'
  const running = isExtracting(order)
  const canExtract = config.state.status === 'ready' && config.state.data.enabled
  const hasSavedExample = samples.state.status === 'ready' && samples.state.data.some(sample => sample.body === order.original_email)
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
    // onUpdate changes on every render, and restarting for it would postpone the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, order.id])
  async function action(kind: 'extract' | 'saved-example' | 'cancel-extraction') {
    setBusy(true); onBusy(true); setError(null)
    try {
      const updated = await sendJson<Order>(`/orders/${order.id}/${kind}`, 'POST', {
        version: order.version, ...(kind === 'extract' ? { attempt_id: crypto.randomUUID() } : {}),
      })
      onUpdate(updated)
    } catch (error) {
      setError(error)
      try { onUpdate(await getJson<Order>(`/orders/${order.id}`)) } catch { /* Preserve the current draft and recovery controls. */ }
    } finally { setBusy(false); onBusy(false) }
  }
  if (!eligible || (!running && !canExtract && !hasSavedExample && !order.extraction_message && error == null && config.state.status !== 'error')) return null
  return <div className="notice">
    <h3>Draft source</h3>
    {!running && order.extraction_message && <p role="status">{order.extraction_message}</p>}
    {running ? <p role="status">Extracting order details. You can leave this page and come back.</p> : <p>{canExtract ? 'Google Gemini receives this email. Use fictional data and review its suggestions.' : hasSavedExample ? 'Saved details available. Review each section.' : 'Continue manually, or retry when extraction is available.'}</p>}
    {config.state.status === 'error' && <ErrorNotice error={config.state.error} retry={config.reload} />}
    {busy && <p role="status">Working… Your email is saved.</p>}
    {error != null && <ErrorNotice error={error} />}
    <div className="actions">
      {!running && canExtract && <Button disabled={busy || disabled} onClick={() => action('extract')}>{order.extraction_status === 'failed' ? 'Retry extraction' : 'Extract with Gemini'}</Button>}
      {!running && hasSavedExample && <Button disabled={busy || disabled} onClick={() => action('saved-example')}>Fill from sample (no AI)</Button>}
      {running && <button type="button" className="text-button" disabled={busy} onClick={() => action('cancel-extraction')}>Stop and fill in by hand</button>}
    </div>
    {disabled && !busy && !running && <p>Save or discard edits to change the source.</p>}
  </div>
}
