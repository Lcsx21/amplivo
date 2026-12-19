import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/fraunces/opsz-italic.css'
import { ArrowRight, Clock, Leaf, MapPin, Menu as MenuIcon, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useSettings, usePageTitle } from '../../../lib/context'

// Site de exemplo de um cliente fictício: mostra o tipo de site que a agência entrega.
// Tudo aqui é demonstração, e a página diz isso na faixa do topo. Fotos do Unsplash (uso comercial livre).

const C = { sand: '#ECE2CF', sand2: '#E2D4BA', moss: '#22362B', ink: '#1C231D', body: '#4A4A3C', ochre: '#C08E3A', terra: '#B8592E' }
const serif = { fontFamily: '"Fraunces Variable", Georgia, serif' }

const MENU: Record<string, [string, string, number, boolean?][]> = {
  Massas: [
    ['Tagliatelle ao ragu de costela', 'Costela cozida por oito horas, parmesão curado.', 6800],
    ['Pappardelle de cogumelos', 'Shitake, paris e manteiga de sálvia.', 6200, true],
    ['Ravioli de abóbora', 'Recheio de abóbora assada, amêndoas tostadas.', 5900, true],
    ['Espaguete alho, óleo e limão', 'Limão-siciliano, pimenta calabresa e salsinha.', 4800, true],
  ],
  Entradas: [
    ['Focaccia da casa', 'Assada à tarde, com azeite e flor de sal.', 2400, true],
    ['Burrata com tomates assados', 'Tomates confitados, manjericão e pão.', 4600, true],
    ['Bolinhos de arroz', 'Seis unidades, com maionese de ervas.', 3200, true],
  ],
  Sobremesas: [
    ['Tiramisù', 'Feito no dia, com café coado na hora.', 2800, true],
    ['Panna cotta', 'Calda de frutas vermelhas.', 2600, true],
    ['Cannoli de ricota', 'Duas unidades, casquinha crocante.', 2400, true],
  ],
  Bebidas: [
    ['Limonada da casa', 'Limão, hortelã e gengibre.', 1200, true],
    ['Taça de vinho tinto', 'Sugestão do dia, pergunte ao garçom.', 3200, true],
    ['Espresso', 'Grãos de pequenos produtores do sul de Minas.', 800, true],
  ],
}
// Dia da semana (0 = domingo) → turnos em minutos desde a meia-noite.
const HOURS: Record<number, [number, number][]> = {
  0: [[12 * 60, 16 * 60]], 1: [], 2: [[720, 900], [1140, 1380]], 3: [[720, 900], [1140, 1380]],
  4: [[720, 900], [1140, 1380]], 5: [[720, 900], [1140, 1410]], 6: [[720, 960], [1140, 1410]],
}
const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`
const price = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Agora em São Paulo: dia da semana e minutos. */
function nowSP() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')), min: Number(get('hour')) * 60 + Number(get('minute')) }
}
function openState() {
  const { day, min } = nowSP()
  const shift = HOURS[day].find(([a, b]) => min >= a && min < b)
  if (shift) return { open: true, text: `Aberto agora, até ${hm(shift[1])}` }
  const later = HOURS[day].find(([a]) => a > min)
  if (later) return { open: false, text: `Fechado agora. Abre hoje às ${hm(later[0])}` }
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7
    if (HOURS[d].length) return { open: false, text: `Fechado agora. Abre ${i === 1 ? 'amanhã' : DAYS[d].toLowerCase()} às ${hm(HOURS[d][0][0])}` }
  }
  return { open: false, text: 'Fechado' }
}

const grain = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E\")" }

export default function CantinaDemo() {
  usePageTitle('Cantina Aurora (site de exemplo)')
  const s = useSettings()
  const [tab, setTab] = useState('Massas')
  const [menuOpen, setMenuOpen] = useState(false)
  const [state, setState] = useState(openState)
  useEffect(() => {
    const t = setInterval(() => setState(openState()), 60_000)
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
    document.head.append(meta)
    return () => { clearInterval(t); meta.remove() }
  }, [])
  const nav = [['Cardápio', '#cardapio'], ['A casa', '#a-casa'], ['Horários', '#horarios'], ['Reservar', '#reservar']]
  const want = `/?interesse=${encodeURIComponent('Sites institucionais')}#orcamento`

  return (
    <div className="min-h-dvh text-[16px] leading-relaxed" style={{ background: C.sand, color: C.ink }}>
      {/* Faixa da plataforma: deixa claro que é demonstração. */}
      <div className="bg-[#111] px-4 py-2.5 text-center text-[13px] text-white/85">
        Site de exemplo feito pela {s.platform_name}. O restaurante, o cardápio e os preços são fictícios.{' '}
        <Link to={want} className="font-semibold text-white underline underline-offset-2">Quero um site assim</Link>
        <span className="mx-2 text-white/30">|</span><Link to="/" className="text-white/70 hover:text-white">Voltar para {s.platform_name}</Link>
      </div>

      <header className="sticky top-0 z-30 border-b border-black/10 backdrop-blur" style={{ background: `${C.sand}EE` }}>
        <div className="mx-auto flex h-[68px] max-w-[1160px] items-center justify-between px-5">
          <a href="#inicio" className="text-[22px] font-semibold tracking-tight" style={serif}>Cantina <em className="font-normal" style={{ color: C.terra }}>Aurora</em></a>
          <nav aria-label="Seções" className="hidden items-center gap-8 text-[15px] md:flex">
            {nav.slice(0, 3).map(([l, h]) => <a key={h} href={h} className="hover:opacity-70">{l}</a>)}
            <a href="#reservar" className="rounded-full px-5 py-2.5 font-semibold text-white transition hover:brightness-110" style={{ background: C.moss }}>Reservar mesa</a>
          </nav>
          <button type="button" className="grid size-11 place-items-center md:hidden" aria-expanded={menuOpen} aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X className="size-6" /> : <MenuIcon className="size-6" />}
          </button>
        </div>
        {menuOpen && <nav aria-label="Seções" className="border-t border-black/10 px-5 pb-4 md:hidden">
          {nav.map(([l, h]) => <a key={h} href={h} onClick={() => setMenuOpen(false)} className="block border-b border-black/10 py-3.5 text-lg" style={serif}>{l}</a>)}
        </nav>}
      </header>

      <main>
        <section id="inicio" className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07] mix-blend-multiply" style={grain} />
          <div className="relative mx-auto grid max-w-[1160px] items-center gap-10 px-5 pt-10 pb-16 md:grid-cols-[1.05fr_1fr] md:pt-16 md:pb-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium" style={{ background: state.open ? '#DDE5C9' : C.sand2, color: state.open ? '#3B5222' : C.body }}>
                <span className="size-2 rounded-full" style={{ background: state.open ? '#5B8A2E' : '#9A8F78' }} />{state.text}
              </p>
              <h1 className="mt-6 text-[48px] leading-[1] font-medium tracking-[-0.02em] sm:text-[68px]" style={{ ...serif, fontVariationSettings: '"opsz" 144' }}>
                Massa fresca, <em className="font-normal" style={{ color: C.terra }}>feita hoje cedo.</em>
              </h1>
              <p className="mt-6 max-w-md text-lg" style={{ color: C.body }}>Cozinha italiana de bairro. A massa é aberta à mão todas as manhãs e o cardápio muda com a estação.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#reservar" className="inline-flex items-center gap-2 rounded-full px-7 py-3.5 font-semibold text-white transition hover:brightness-110" style={{ background: C.moss }}>Reservar mesa<ArrowRight className="size-4" /></a>
                <a href="#cardapio" className="rounded-full border px-7 py-3.5 font-semibold transition hover:bg-black/5" style={{ borderColor: `${C.ink}40` }}>Ver cardápio</a>
              </div>
              <p className="mt-8 flex items-center gap-2 text-[14px]" style={{ color: C.body }}><MapPin className="size-4" aria-hidden />Rua das Laranjeiras, 214, Centro</p>
            </div>
            <div className="relative">
              <img src="/modelos/restaurante.webp" alt="Prato de massa fresca com cogumelos e tomates" className="aspect-[4/5] w-full rounded-[28px] object-cover md:aspect-[5/6]" />
              <div className="absolute -bottom-5 -left-4 max-w-[230px] rounded-[18px] p-4 shadow-[0_18px_40px_-18px_rgba(0,0,0,.45)] sm:-left-8" style={{ background: C.moss, color: '#F3EBDD' }}>
                <p className="text-[13px] opacity-75">Prato do dia</p>
                <p className="mt-1 text-lg leading-snug" style={serif}>Tagliatelle ao ragu de costela</p>
              </div>
            </div>
          </div>
        </section>

        <section id="cardapio" className="scroll-mt-20" style={{ background: C.moss, color: '#F3EBDD' }}>
          <div className="mx-auto max-w-[1160px] px-5 py-20 md:py-28">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <h2 className="text-[40px] leading-none font-medium sm:text-[54px]" style={serif}>Cardápio</h2>
              <div role="tablist" aria-label="Categorias do cardápio" className="flex flex-wrap gap-2">
                {Object.keys(MENU).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className="rounded-full border px-4 py-2 text-[14px] font-medium transition" style={tab === k ? { background: '#F3EBDD', color: C.moss, borderColor: '#F3EBDD' } : { borderColor: '#F3EBDD55' }}>{k}</button>
                ))}
              </div>
            </div>
            <ul role="tabpanel" aria-label={tab} className="mt-12 grid gap-x-16 md:grid-cols-2">
              {MENU[tab].map(([name, text, cents, veg]) => (
                <li key={name} className="border-t py-6" style={{ borderColor: '#F3EBDD30' }}>
                  <div className="flex items-baseline gap-3">
                    <h3 className="text-[21px]" style={serif}>{name}</h3>
                    {veg && <Leaf className="size-4 shrink-0 text-[#B9C98F]" aria-label="Vegetariano" />}
                    <span aria-hidden className="mb-1.5 flex-1 border-b border-dotted" style={{ borderColor: '#F3EBDD40' }} />
                    <span className="tabular-nums" style={serif}>{price(cents)}</span>
                  </div>
                  <p className="mt-1.5 text-[15px] opacity-75">{text}</p>
                </li>
              ))}
            </ul>
            <p className="mt-8 flex items-center gap-2 text-[13px] opacity-70"><Leaf className="size-3.5" aria-hidden />Vegetariano. Informe alergias ao fazer o pedido.</p>
          </div>
        </section>

        <section id="a-casa" className="scroll-mt-20">
          <div className="mx-auto grid max-w-[1160px] items-center gap-12 px-5 py-20 md:grid-cols-2 md:py-28">
            <div className="grid grid-cols-5 gap-3">
              <img src="/modelos/restaurante-3.webp" alt="Mesa posta com taças de vinho e prato servido" loading="lazy" className="col-span-3 aspect-[3/4] w-full rounded-[22px] object-cover" />
              <img src="/modelos/restaurante-2.webp" alt="Pratos da casa servidos sobre mesa de madeira" loading="lazy" className="col-span-2 mt-16 aspect-[3/5] w-full rounded-[22px] object-cover" />
            </div>
            <div>
              <h2 className="text-[40px] leading-[1.05] font-medium sm:text-[50px]" style={serif}>Uma cozinha pequena, <em className="font-normal" style={{ color: C.terra }}>de portas abertas.</em></h2>
              <div className="mt-6 space-y-4 text-[17px]" style={{ color: C.body }}>
                <p>A Cantina Aurora nasceu de um almoço de domingo que ficou grande demais para a casa da família. Hoje são doze mesas, uma cozinha à vista e a mesma regra: nada sai daqui que a gente não serviria em casa.</p>
                <p>As farinhas vêm de um moinho do interior, os legumes de uma horta a quarenta quilômetros e o pão é assado duas vezes por dia.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="horarios" className="scroll-mt-20" style={{ background: C.sand2 }}>
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 md:grid-cols-[1fr_1.2fr] md:py-24">
            <div>
              <h2 className="text-[40px] leading-none font-medium sm:text-[50px]" style={serif}>Horários</h2>
              <p className="mt-5 flex items-center gap-2 font-medium" style={{ color: state.open ? '#3B5222' : C.body }}><Clock className="size-4" aria-hidden />{state.text}</p>
              <p className="mt-6 flex items-start gap-2" style={{ color: C.body }}><MapPin className="mt-1 size-4 shrink-0" aria-hidden />Rua das Laranjeiras, 214, Centro<br />Estacionamento conveniado na esquina.</p>
            </div>
            <dl className="divide-y divide-black/10 border-y border-black/10">
              {[2, 3, 4, 5, 6, 0, 1].map((d) => (
                <div key={d} className="flex justify-between gap-6 py-3.5" style={d === nowSP().day ? { fontWeight: 600 } : undefined}>
                  <dt>{DAYS[d]}{d === nowSP().day && <span className="ml-2 text-[13px] font-normal" style={{ color: C.terra }}>hoje</span>}</dt>
                  <dd className="tabular-nums" style={{ color: HOURS[d].length ? C.ink : C.body }}>{HOURS[d].length ? HOURS[d].map(([a, b]) => `${hm(a)} às ${hm(b)}`).join(' · ') : 'Fechado'}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <Reservation />
      </main>

      <footer style={{ background: C.ink, color: '#E9E1D1' }}>
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-end justify-between gap-6 px-5 py-12">
          <div>
            <p className="text-[26px]" style={serif}>Cantina <em style={{ color: C.ochre }}>Aurora</em></p>
            <p className="mt-2 text-[14px] opacity-70">Rua das Laranjeiras, 214, Centro</p>
          </div>
          <div className="text-right text-[14px]">
            <p className="opacity-70">Este é um site de exemplo. Gostou do formato?</p>
            <Link to={want} className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">Peça um site assim para o seu negócio<ArrowRight className="size-4" /></Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

/** Formulário de reserva. Na demonstração, mostra o pedido pronto sem enviar nada. */
function Reservation() {
  const [done, setDone] = useState<{ name: string; people: string; day: string; time: string } | null>(null)
  const [error, setError] = useState('')
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const weekday = new Date(`${v.day}T12:00:00Z`).getUTCDay()
    const dinner = Number(v.time.slice(0, 2)) >= 19
    if (!HOURS[weekday].length) return setError('Às segundas a casa está fechada. Escolha outro dia.')
    if (weekday === 0 && dinner) return setError('Aos domingos abrimos só para o almoço. Escolha um horário até 15h.')
    setError('')
    setDone({ name: v.name.split(' ')[0], people: v.people, day: new Date(`${v.day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), time: v.time })
  }
  const field = 'mt-1.5 w-full rounded-[12px] border border-black/15 bg-white/70 px-4 py-3 outline-none focus:border-black/50'
  return (
    <section id="reservar" className="scroll-mt-20">
      <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 md:grid-cols-[1fr_1.3fr] md:py-28">
        <div>
          <h2 className="text-[40px] leading-[1.05] font-medium sm:text-[50px]" style={serif}>Reserve a <em className="font-normal" style={{ color: C.terra }}>sua mesa.</em></h2>
          <p className="mt-5 max-w-sm" style={{ color: C.body }}>Mesas para até dez pessoas. Para grupos maiores, fale com a gente antes.</p>
        </div>
        {done ? (
          <div role="status" className="rounded-[24px] p-8" style={{ background: C.moss, color: '#F3EBDD' }}>
            <p className="text-[28px] leading-tight" style={serif}>Tudo certo, {done.name}.</p>
            <p className="mt-3 text-lg">Mesa para {done.people} {done.people === '1' ? 'pessoa' : 'pessoas'}, {done.day}, às {done.time}.</p>
            <p className="mt-5 rounded-[14px] bg-black/20 px-4 py-3 text-[14px]">Num site de verdade, este pedido chegaria ao WhatsApp ou ao e-mail do restaurante. Aqui é uma demonstração: nada foi enviado.</p>
            <button type="button" onClick={() => setDone(null)} className="mt-6 font-semibold underline underline-offset-4">Fazer outra reserva</button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4 rounded-[24px] bg-white/45 p-6 sm:grid-cols-2 sm:p-8">
            <label className="text-[14px] font-medium">Nome<input name="name" required minLength={2} maxLength={80} autoComplete="name" className={field} /></label>
            <label className="text-[14px] font-medium">WhatsApp<input name="phone" type="tel" required maxLength={20} autoComplete="tel" placeholder="(00) 00000-0000" className={field} /></label>
            <label className="text-[14px] font-medium">Dia<input name="day" type="date" required min={today} className={field} /></label>
            <label className="text-[14px] font-medium">Horário
              <select name="time" required defaultValue="" className={field}>
                <option value="" disabled>Escolha</option>
                <optgroup label="Almoço">{['12:00', '12:30', '13:00', '13:30', '14:00', '14:30'].map((t) => <option key={t}>{t}</option>)}</optgroup>
                <optgroup label="Jantar">{['19:00', '19:30', '20:00', '20:30', '21:00', '21:30'].map((t) => <option key={t}>{t}</option>)}</optgroup>
              </select>
            </label>
            <label className="text-[14px] font-medium">Pessoas
              <select name="people" defaultValue="2" className={field}>{Array.from({ length: 10 }, (_, i) => <option key={i}>{i + 1}</option>)}</select>
            </label>
            <label className="text-[14px] font-medium">Observação <span className="font-normal opacity-60">(opcional)</span><input name="note" maxLength={200} placeholder="Aniversário, cadeirinha…" className={field} /></label>
            {error && <p role="alert" className="text-[14px] font-medium sm:col-span-2" style={{ color: C.terra }}>{error}</p>}
            <button type="submit" className="rounded-full px-7 py-3.5 font-semibold text-white transition hover:brightness-110 sm:col-span-2 sm:justify-self-start" style={{ background: C.moss }}>Pedir reserva</button>
          </form>
        )}
      </div>
    </section>
  )
}
