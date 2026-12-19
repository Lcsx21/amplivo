import { MoveHorizontal } from 'lucide-react'
import { useState } from 'react'

/** Duas telas sobrepostas; a barra mostra mais de uma ou de outra. Funciona com mouse, toque e teclado. */
export function BeforeAfter({ before, after, title }: { before: string; after: string; title: string }) {
  const [at, setAt] = useState(50)
  const image = 'absolute inset-0 size-full object-cover object-top select-none'
  const tag = 'absolute top-4 rounded-full px-3 py-1 text-[13px] font-medium transition-opacity'
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-line bg-surface sm:aspect-[16/9]">
      <img src={after} alt={`${title}, site novo`} draggable={false} className={image} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}><img src={before} alt={`${title}, site antigo`} draggable={false} className={image} /></div>
      <span className={`${tag} left-4 bg-white text-night shadow-card`} style={{ opacity: at > 18 ? 1 : 0 }}>Antes</span>
      <span className={`${tag} right-4 bg-accent text-on-accent`} style={{ opacity: at < 82 ? 1 : 0 }}>Depois</span>
      <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`Comparar o antes e o depois de ${title}`}
        className="peer absolute inset-0 z-10 size-full cursor-ew-resize touch-pan-y opacity-0" />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow-pop peer-focus-visible:bg-accent" style={{ left: `${at}%` }}>
        <span className="absolute top-1/2 left-1/2 grid size-12 -translate-1/2 place-items-center rounded-full bg-white text-night shadow-pop"><MoveHorizontal className="size-5" /></span>
      </div>
    </div>
  )
}
