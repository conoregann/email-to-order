import { useLayoutEffect, useRef, useState } from 'react'
import type { RowId } from '../lib/evidence'

type Thread = { row: RowId; path: string; x: number; y: number }

/** Draws a line from each marked phrase in the letter to the order row it supports. Decorative: every row also quotes its source. */
export function Threads({ active, approved }: { active: RowId | null; approved: RowId[] }) {
  const svg = useRef<SVGSVGElement>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  // Any render can move a row, for example when it opens for editing, so this runs after each one.
  // The observer reports once straight away, before the browser paints.
  useLayoutEffect(() => {
    const root = svg.current!.parentElement!
    function measure() {
      const origin = root.getBoundingClientRect()
      const letter = root.querySelector('.letter')!.getBoundingClientRect()
      const next: Thread[] = []
      for (const mark of root.querySelectorAll<HTMLElement>('mark[data-row]')) {
        const row = mark.dataset.row as RowId
        const knot = root.querySelector(`[data-knot="${row}"]`)?.getBoundingClientRect()
        const line = [...mark.getClientRects()].at(-1)
        if (!knot || !line || line.bottom > letter.bottom || line.top < letter.top) continue
        const [x1, y1] = [line.right - origin.left, line.bottom - origin.top]
        const [x2, y2] = [knot.left + knot.width / 2 - origin.left, knot.top + knot.height / 2 - origin.top]
        const bend = Math.max(48, (x2 - x1) / 2)
        next.push({ row, path: `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`, x: x1, y: y1 })
      }
      setThreads(current => JSON.stringify(current) === JSON.stringify(next) ? current : next)
    }
    const observer = new ResizeObserver(measure)
    for (const element of [root, ...root.children]) observer.observe(element)
    window.addEventListener('scroll', measure, { capture: true, passive: true })
    return () => { observer.disconnect(); window.removeEventListener('scroll', measure, { capture: true }) }
  })
  return <svg ref={svg} className="threads" aria-hidden="true">{threads.map(({ row, path, x, y }) =>
    <g key={`${row}${row === active ? '-active' : ''}`} data-active={row === active} data-approved={approved.includes(row)}><path d={path} pathLength={1} /><circle cx={x} cy={y} r={2.5} /></g>)}</svg>
}
