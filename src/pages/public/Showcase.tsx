import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BrowserFrame, CONCEPTS, ConceptSite, PhoneFrame } from '../../components/Concepts'
import { Link } from 'react-router'
import { cx } from '../../components/ui'
import { publicUrl } from '../../lib/supabase'
import type { PortfolioItem } from '../../lib/types'

// Vitrine do topo: as páginas rolam sozinhas dentro das molduras. Usa os projetos publicados no
// portfólio; enquanto não há nenhum, mostra layouts de demonstração, identificados como tal.

export default function Showcase({ portfolio }: { portfolio: PortfolioItem[] }) {
  const real = portfolio.filter((p) => p.image_path).slice(0, 4)
  const items = real.length ? real.map((p) => ({ id: p.id, label: p.title })) : CONCEPTS
  const [{ now, before }, setView] = useState({ now: 0, before: -1 })
  const [auto, setAuto] = useState(true)
  const [playing, setPlaying] = useState(true)
  const count = items.length
  const i = now % count

  useEffect(() => {
    if (!auto || !playing || count < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setView((v) => ({ now: (v.now + 1) % count, before: v.now % count })), 9500)
    return () => clearInterval(t)
  }, [auto, playing, count])

  const layer = (n: number) => cx('absolute inset-0 overflow-hidden transition-opacity duration-700 [container-type:size]', n === i ? 'opacity-100' : 'opacity-0')
  // A que está saindo continua rolando até sumir, para não saltar para o topo.
  const pan = (n: number) => cx((n === i || n === before) && 'animate-pan')
  const play = { animationPlayState: playing ? 'running' : 'paused' } as const
  return (
    <figure>
      <div className="relative sm:pr-[6%] sm:pb-10">
        <BrowserFrame>
          <div className="relative aspect-[16/10] sm:aspect-[16/8.4]" aria-hidden={!real.length}>
            {real.length
              ? real.map((p, n) => <div key={p.id} className={layer(n)}><img src={publicUrl(p.image_path)!} alt={n === i ? `Site ${p.title}` : ''} style={play} className={cx('min-h-full w-full object-cover object-top', pan(n))} /></div>)
              : CONCEPTS.map((c, n) => <div key={c.id} className={layer(n)}><div className={pan(n)} style={play}><ConceptSite c={c} /></div></div>)}
          </div>
        </BrowserFrame>
        {!real.length && (
          <PhoneFrame className="absolute right-0 bottom-0 hidden w-[17%] sm:block">
            {CONCEPTS.map((c, n) => <div key={c.id} className={layer(n)}><div className={pan(n)} style={play}><ConceptSite c={c} phone /></div></div>)}
          </PhoneFrame>
        )}
      </div>
      <figcaption className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:mt-2">
        <div className="flex flex-wrap items-center gap-x-5">
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pausar a animação' : 'Continuar a animação'} className="grid size-9 place-items-center rounded-full bg-tint text-accent hover:bg-tint-2 motion-reduce:hidden">
            {playing ? <Pause className="size-4" fill="currentColor" strokeWidth={0} /> : <Play className="size-4" fill="currentColor" strokeWidth={0} />}</button>
          {items.map((it, n) => (
            <button key={it.id} type="button" aria-pressed={n === i} onClick={() => { if (n !== i) setView({ now: n, before: i }); setAuto(false) }}
              className={cx('border-b-2 py-1.5 text-sm font-medium transition-colors', n === i ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}>{it.label}</button>
          ))}
        </div>
        {!real.length && <span className="text-[13px] text-muted">Layouts de demonstração · <Link to="/exemplos/cantina" className="font-medium text-accent hover:underline">Ver um site de exemplo completo</Link></span>}
      </figcaption>
    </figure>
  )
}
