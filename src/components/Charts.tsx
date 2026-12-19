import { useState } from 'react'
import { monthLabel } from '../lib/format'
import { Panel, cx } from './ui'

interface Point { month: string; value: number }

function niceMax(v: number, integer: boolean) {
  if (v <= 0) return integer ? 4 : 1
  const p = 10 ** Math.floor(Math.log10(v))
  const step = [1, 2, 4, 5, 10].find((m) => m * p >= v)! * p
  return integer ? Math.max(4, step) : step
}

/** Uma série por mês, em barras (total do mês) ou linha (posição no fim do mês). */
export function MonthChart({ title, points, format, kind = 'bar', integer = false, featured, className }: {
  title: string; points: Point[]; format: (v: number) => string; kind?: 'bar' | 'line'; integer?: boolean; featured?: boolean; className?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const max = niceMax(Math.max(...points.map((p) => p.value)), integer)
  const n = points.length
  const x = (i: number) => ((i + 0.5) / n) * 100
  const y = (v: number) => 100 - (v / max) * 100
  const active = hover ?? n - 1

  return (
    <Panel title={title} className={className} action={
      <button type="button" onClick={() => setTable(!table)} className="text-[13px] text-muted hover:text-ink">{table ? 'Ver gráfico' : 'Ver tabela'}</button>
    }>
      {table ? (
        <table className="w-full text-sm"><tbody className="divide-y divide-line">
          {points.map((p) => <tr key={p.month}><th scope="row" className="py-1.5 text-left font-normal text-body">{monthLabel(p.month, true)}</th><td className="tnum text-right font-medium">{format(p.value)}</td></tr>)}
        </tbody></table>
      ) : (
        <>
          <p className="mb-5" aria-live="off">
            <span className={cx('display mb-1.5 block', featured ? 'text-[44px] sm:text-[56px]' : 'text-[28px]')}>{format(points[active].value)}</span>
            <span className="text-[13px] text-muted">{monthLabel(points[active].month, true)}</span>
          </p>
          <div className={cx('relative', featured ? 'h-56' : 'h-40')} onPointerLeave={() => setHover(null)} role="img"
            aria-label={`${title}. ${points.map((p) => `${monthLabel(p.month, true)}: ${format(p.value)}`).join('; ')}`}>
            {[0, 50, 100].map((g) => (
              <div key={g} className="absolute inset-x-0 border-t border-line" style={{ top: `${g}%` }}>
                {g < 100 && <span className="absolute top-0.5 left-0 text-[11px] text-muted">{format((max * (100 - g)) / 100)}</span>}
              </div>
            ))}
            {kind === 'line' && (
              <>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                  <polygon points={`${x(0)},100 ${points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} ${x(n - 1)},100`} className="fill-accent-text/10" />
                  <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="stroke-accent-text" />
                </svg>
                <span className="absolute size-2.5 -translate-1/2 rounded-full bg-accent-text ring-2 ring-card" style={{ left: `${x(active)}%`, top: `${y(points[active].value)}%` }} />
              </>
            )}
            <div className="absolute inset-0 flex">
              {points.map((p, i) => (
                <div key={p.month} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} className="relative flex h-full flex-1 items-end justify-center">
                  {kind === 'bar' && p.value > 0 && (
                    <div className={cx('animate-grow w-[calc(100%-6px)] rounded-t-[4px] bg-accent-text transition-opacity', featured ? 'max-w-12' : 'max-w-7', hover !== null && hover !== i && 'opacity-35')} style={{ height: `${100 - y(p.value)}%`, minHeight: 3 }} />
                  )}
                  {kind === 'line' && hover === i && <div className="h-full w-px bg-ink/25" />}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex text-[11px] text-muted" aria-hidden>
            {points.map((p, i) => <span key={p.month} className={cx('flex-1 text-center', i % 2 !== (n - 1) % 2 && 'max-sm:invisible')}>{monthLabel(p.month)}</span>)}
          </div>
        </>
      )}
    </Panel>
  )
}
