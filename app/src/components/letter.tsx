import { useEffect, useRef, useState } from 'react'
import { segments, type Evidence, type RowId } from '../lib/evidence'

type Use = 'address' | 'product' | 'notes'

/** The customer's email, unchanged. Marks show the words each order value came from. */
export function Letter({ email, evidence, active, hint, onActivate, onUse }: { email: string; evidence: Evidence; active: RowId | null; hint?: boolean; onActivate?: (row: RowId) => void; onUse?: (use: Use, text: string) => void }) {
  const body = useRef<HTMLPreElement>(null)
  const [selected, setSelected] = useState('')
  useEffect(() => {
    if (!onUse) return
    function read() {
      const selection = document.getSelection()
      const inside = selection && !selection.isCollapsed && body.current?.contains(selection.anchorNode) && body.current.contains(selection.focusNode)
      setSelected(inside ? selection.toString().trim() : '')
    }
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [onUse])
  // In a long email, bring the active words into the letter's own scroll area without moving the page.
  useEffect(() => {
    const letter = body.current?.parentElement
    const mark = body.current?.querySelector<HTMLElement>(`mark[data-row="${active}"]`)
    if (!letter || !mark || letter.scrollHeight <= letter.clientHeight) return
    const [outer, inner] = [letter.getBoundingClientRect(), mark.getBoundingClientRect()]
    if (inner.top < outer.top + 24 || inner.bottom > outer.bottom - 24) letter.scrollBy({ top: inner.top - outer.top - outer.height / 3 })
  }, [active])
  return <section className="letter" aria-label="Customer email">
    <pre ref={body}>{segments(email, evidence).map((segment, index) => segment.row
      ? <mark key={index} data-row={segment.row} data-active={segment.row === active} onMouseEnter={() => onActivate?.(segment.row!)}>{segment.text}</mark>
      : segment.text)}</pre>
    {onUse && (selected || hint) && <div className="letter-tools" role="group" aria-label="Use the selected words">
      {selected ? ([['product', 'Add as product'], ['address', 'Use as address'], ['notes', 'Use as delivery note']] as const).map(([use, label]) =>
        // Pressing must not clear the selection before the click arrives.
        <button key={use} type="button" className="button" onPointerDown={event => event.preventDefault()} onClick={() => { onUse(use, selected); document.getSelection()?.removeAllRanges() }}>{label}</button>)
        : <p>Select words in the email to add them to the order.</p>}
    </div>}
  </section>
}
