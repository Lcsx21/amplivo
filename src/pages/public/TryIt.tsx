import { ArrowDown } from 'lucide-react'
import { useState } from 'react'
import { BrowserFrame, ConceptSite, PhoneFrame, SEGMENTS, dress } from '../../components/Concepts'
import { Button, Input, Select, cx } from '../../components/ui'

const COLORS: [string, string][] = [['#2b3fe0', 'Azul'], ['#0f766e', 'Verde-água'], ['#c2410c', 'Terracota'], ['#be185d', 'Rosa'], ['#6d28d9', 'Roxo'], ['#f2b705', 'Amarelo'], ['#1f2937', 'Grafite']]

export interface Draft { id: number; company: string; message: string }

/** O visitante monta um esboço com o próprio nome, ramo e cor, e leva isso para o pedido de orçamento. */
export default function TryIt({ onWant }: { onWant: (d: Draft) => void }) {
  const [name, setName] = useState('')
  const [segment, setSegment] = useState('beleza')
  const [color, setColor] = useState('#be185d')
  const [full, setFull] = useState(false)
  const s = SEGMENTS.find((x) => x.id === segment)!
  const c = dress(s, name.trim(), color, full)
  const address = `www.${name.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'seunegocio'}.com.br`

  return (
    <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-[340px_1fr]">
      <div className="space-y-5">
        <Input label="Nome do seu negócio" value={name} maxLength={28} autoComplete="off" placeholder="Digite e veja no esboço" onChange={(e) => setName(e.target.value)} />
        <Select label="Ramo" value={segment} onChange={(e) => setSegment(e.target.value)}>{SEGMENTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Cor</legend>
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map(([hex, label]) => (
              <button key={hex} type="button" aria-label={label} title={label} aria-pressed={color === hex} onClick={() => setColor(hex)} style={{ background: hex }}
                className={cx('size-9 rounded-full ring-offset-2 ring-offset-surface transition-shadow', color === hex && 'ring-2 ring-ink')} />
            ))}
            <label title="Outra cor" className={cx('relative size-9 cursor-pointer overflow-hidden rounded-full ring-offset-2 ring-offset-surface focus-within:ring-2 focus-within:ring-accent', !COLORS.some(([h]) => h === color) && 'ring-2 ring-ink')}
              style={{ background: 'conic-gradient(#e11d48,#f59e0b,#22c55e,#06b6d4,#4f46e5,#c026d3,#e11d48)' }}>
              <input type="color" aria-label="Outra cor" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
          </div>
        </fieldset>
        <div role="group" aria-label="Fundo" className="inline-flex rounded-md bg-card p-1">
          {([[false, 'Fundo claro'], [true, 'Fundo na cor']] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={full === v} onClick={() => setFull(v)} className={cx('rounded-[6px] px-4 py-2 text-sm font-medium transition-colors', full === v ? 'bg-ink text-page' : 'text-body hover:text-ink')}>{label}</button>
          ))}
        </div>
        <div className="pt-2">
          <Button size="lg" icon={ArrowDown} className="w-full" onClick={() => onWant({
            id: Date.now(), company: name.trim(),
            message: `Montei um esboço no site: ${s.label}, cor ${COLORS.find(([h]) => h === color)?.[1].toLowerCase() ?? color}, ${full ? 'fundo na cor' : 'fundo claro'}.`,
          })}>Pedir orçamento</Button>
          <p className="mt-3 text-[13px] text-body">Este é um esboço automático. O seu site é desenhado do zero pela nossa equipe.</p>
        </div>
      </div>
      <div className="relative min-w-0 pb-6 sm:pr-[7%] sm:pb-10" role="img" aria-label={`Esboço de site para ${name.trim() || 'o seu negócio'}, ramo ${s.label}`}>
        <BrowserFrame address={address}>
          <div key={segment} className="relative h-[min(62vw,480px)] animate-rise overflow-hidden lg:h-[460px]">
            <div aria-hidden className="absolute inset-0 [container-type:size]"><div className="animate-pan" style={{ animationDuration: '14s' }}><ConceptSite c={c} /></div></div>
          </div>
        </BrowserFrame>
        <PhoneFrame className="absolute right-0 bottom-0 w-[24%] sm:w-[20%]">
          <div className="absolute inset-0 [container-type:size]"><div className="animate-pan" style={{ animationDuration: '14s' }}><ConceptSite c={c} phone /></div></div>
        </PhoneFrame>
      </div>
    </div>
  )
}
