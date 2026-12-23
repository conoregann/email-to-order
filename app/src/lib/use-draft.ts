import { useCallback, useEffect, useRef, useState } from 'react'
import { sendJson } from './api'
import type { Order, Values } from './types'

const PAUSE = 400

/** Holds the values on screen and saves them shortly after each change, one request at a time. */
export function useDraft(order: Order, onSave: (order: Order) => void) {
  const [values, setValues] = useState<Values>(order.values)
  const [saved, setSaved] = useState<Values>(order.values)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const latest = useRef({ values, saved, version: order.version })
  const request = useRef<Promise<void>>(Promise.resolve())
  const dirty = values !== saved

  const change = useCallback((next: Values) => { latest.current.values = next; setValues(next); setError(null) }, [])

  const save = useCallback(async () => {
    const sent = latest.current.values
    if (sent === latest.current.saved) return
    const updated = await sendJson<Order>(`/orders/${order.id}`, 'PUT', { ...sent, version: latest.current.version })
    latest.current.version = updated.version
    latest.current.saved = sent
    return { updated, sent }
  }, [order.id])

  useEffect(() => {
    if (!dirty || saving || error) return
    const timer = setTimeout(() => {
      setSaving(true)
      request.current = save()
        // Keep what is being typed: the server's copy only replaces the checks and the version.
        .then(result => { if (result) { setSaved(result.sent); onSave(result.updated) } })
        .catch(setError).finally(() => setSaving(false))
    }, PAUSE)
    return () => clearTimeout(timer)
  }, [values, dirty, saving, error, save, onSave])

  // Leaving the page must not lose the last change.
  useEffect(() => () => { void request.current.then(save).catch(() => {}) }, [save])

  return { values, change, dirty, error, retry: () => setError(null) }
}
