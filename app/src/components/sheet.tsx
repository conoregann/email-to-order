import type { ReactNode } from 'react'
import type { RowText } from '../lib/describe'
import type { RowId } from '../lib/evidence'

const plain = (text: string) => text.replace(/[\s,]+/g, ' ').trim().toLowerCase()

export function SheetRow({ row, text, approved, question, active, onActivate, actions, children }: { row: RowId; text: RowText; approved: boolean; question?: boolean; active: boolean; onActivate?: () => void; actions?: ReactNode; children?: ReactNode }) {
  const state = approved ? 'approved' : question ? 'question' : 'open'
  return <section className="row" id={`row-${row}`} data-state={state} data-active={active} aria-labelledby={`label-${row}`} tabIndex={-1} onFocus={onActivate} onMouseEnter={onActivate}>
    <span className="knot" data-knot={row} />
    <h2 id={`label-${row}`}>{text.label}</h2>
    <div className="row-text">
      <p className="value" data-missing={text.missing}>{text.value}</p>
      {text.details.map(detail => <p key={detail}>{detail}</p>)}
      {text.quote ? <p className="source">In the email{plain(text.quote) !== plain(text.value) && <>: <q>{text.quote}</q></>}</p> : text.source && <p className="source">{text.source}</p>}
    </div>
    <div className="row-side">{text.amount && <p className="amount">{text.amount}</p>}{actions && <div className="row-actions">{actions}</div>}</div>
    {children && <div className="row-body">{children}</div>}
  </section>
}
