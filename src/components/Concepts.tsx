import type { CSSProperties, ReactNode } from 'react'
import { onAccent } from '../lib/context'
import { cx } from './ui'

// Páginas de demonstração (fotos de uso livre, Unsplash): vitrine do topo e esboço "como ficaria o seu".

interface Segment {
  id: string; label: string; brand: string; nav: string[]; title: string; text: string; cta: string; font: string
  listTitle: string; list: [string, string][]; closing: string; photos: string[]
}
interface Look { bg: string; fg: string; button: string; buttonFg: string }
export type Concept = Segment & Look

const SERIF = 'Georgia, "Times New Roman", serif'
const GROTESK = '"Helvetica Neue", Arial, sans-serif'

export const SEGMENTS: Segment[] = [
  {
    id: 'restaurante', photos: ['restaurante', 'restaurante-2', 'restaurante-3'], label: 'Restaurante', brand: 'Cantina', nav: ['Cardápio', 'A casa', 'Reservas'], font: SERIF,
    title: 'Massa fresca, feita hoje cedo.', text: 'Almoço e jantar, de terça a domingo.', cta: 'Reservar mesa',
    listTitle: 'Da nossa cozinha', list: [['Massas', 'Abertas à mão, todos os dias.'], ['Entradas', 'Para dividir antes do prato.'], ['Sobremesas', 'Receitas da casa.']],
    closing: 'A mesa está posta.',
  },
  {
    id: 'clinica', photos: ['clinica', 'clinica-2'], label: 'Clínica', brand: 'Clínica', nav: ['Especialidades', 'Equipe', 'Contato'], font: 'inherit',
    title: 'Cuidado que começa pela escuta.', text: 'Consultas presenciais e por vídeo.', cta: 'Agendar consulta',
    listTitle: 'Como podemos ajudar', list: [['Consultas', 'Com hora marcada.'], ['Exames', 'Preparo explicado antes.'], ['Retorno', 'Acompanhamento de perto.']],
    closing: 'Escolha o melhor horário.',
  },
  {
    id: 'arquitetura', photos: ['arquitetura', 'arquitetura-2'], label: 'Arquitetura', brand: 'Estúdio', nav: ['Projetos', 'Processo', 'Conversar'], font: GROTESK,
    title: 'Casas para morar com calma.', text: 'Projeto, obra e interiores.', cta: 'Ver projetos',
    listTitle: 'O que fazemos', list: [['Projeto', 'Do terreno à planta.'], ['Obra', 'Acompanhada até a entrega.'], ['Interiores', 'Luz, móveis e materiais.']],
    closing: 'Conte sobre o seu espaço.',
  },
  {
    id: 'beleza', photos: ['beleza', 'beleza-2'], label: 'Salão e beleza', brand: 'Salão', nav: ['Serviços', 'Equipe', 'Agenda'], font: 'inherit',
    title: 'Saia daqui se gostando mais.', text: 'Cabelo, unhas e pele, com hora marcada.', cta: 'Marcar horário',
    listTitle: 'Escolha o seu momento', list: [['Cabelo', 'Corte, cor e tratamento.'], ['Unhas', 'Mãos e pés.'], ['Pele', 'Limpeza e cuidado.']],
    closing: 'Tem um horário esperando você.',
  },
  {
    id: 'loja', photos: ['loja'], label: 'Loja', brand: 'Loja', nav: ['Novidades', 'Coleções', 'Contato'], font: GROTESK,
    title: 'O que você procura está aqui.', text: 'Escolha pelo site e receba em casa.', cta: 'Ver produtos',
    listTitle: 'Para começar', list: [['Novidades', 'O que acabou de chegar.'], ['Mais pedidos', 'O que sai toda semana.'], ['Presentes', 'Com embalagem pronta.']],
    closing: 'Leve o seu hoje.',
  },
  {
    id: 'servicos', photos: ['servicos', 'servicos-2'], label: 'Serviços e reparos', brand: 'Reparos', nav: ['Serviços', 'Região', 'Orçamento'], font: 'inherit',
    title: 'Resolvido na primeira visita.', text: 'Instalação, conserto e manutenção.', cta: 'Pedir orçamento',
    listTitle: 'O que resolvemos', list: [['Instalação', 'Do jeito certo, com teste.'], ['Conserto', 'Peça e mão de obra.'], ['Manutenção', 'Antes que vire problema.']],
    closing: 'Conte o que precisa de conserto.',
  },
  {
    id: 'advocacia', photos: ['advocacia'], label: 'Advocacia e consultoria', brand: 'Escritório', nav: ['Atuação', 'Equipe', 'Contato'], font: SERIF,
    title: 'Clareza antes de decidir.', text: 'Orientação para pessoas e empresas.', cta: 'Agendar conversa',
    listTitle: 'Áreas de atuação', list: [['Empresas', 'Contratos e dia a dia.'], ['Família', 'Com cuidado e discrição.'], ['Trabalho', 'Direitos e deveres.']],
    closing: 'Vamos entender o seu caso.',
  },
]

const LOOKS: Record<string, Look> = {
  restaurante: { bg: '#1F3A2E', fg: '#F4F1E6', button: '#E9B44C', buttonFg: '#1F3A2E' },
  clinica: { bg: '#E4EEF6', fg: '#12324A', button: '#12324A', buttonFg: '#FFFFFF' },
  arquitetura: { bg: '#D9D4CB', fg: '#1B1A18', button: '#B5532F', buttonFg: '#FFFFFF' },
}
/** As três páginas fixas da vitrine. */
export const CONCEPTS: Concept[] = SEGMENTS.filter((s) => LOOKS[s.id]).map((s) => ({ ...s, ...LOOKS[s.id] }))

const mix = (color: string, pct: number, other: string) => `color-mix(in srgb, ${color} ${pct}%, ${other})`
/** Veste um segmento com o nome e a cor de quem está visitando. */
export function dress(s: Segment, name: string, color: string, full: boolean): Concept {
  const deep = mix(color, 32, '#0b0d18'), on = onAccent(color)
  return {
    ...s, brand: name || s.brand,
    ...(full ? { bg: color, fg: on, button: on === '#FFFFFF' ? '#FFFFFF' : deep, buttonFg: on === '#FFFFFF' ? deep : '#FFFFFF' }
      : { bg: mix(color, 13, 'white'), fg: deep, button: color, buttonFg: on }),
  }
}

// Uma foto pode servir a mais de um cartão, sempre em outro recorte.
const CROPS = ['scale(1.9) translate(-12%, 10%)', 'scale(1.05)', 'scale(1.7) translate(14%, -10%)']
const Photo = ({ name, style }: { name: string; style?: CSSProperties }) => <img src={`/modelos/${name}.webp`} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" style={style} />

/** Página inteira: abertura, lista e chamada final. As medidas seguem a largura da moldura (cqw). */
export function ConceptSite({ c, phone }: { c: Concept; phone?: boolean }) {
  const button = cx('inline-block font-bold', phone ? 'mt-[7cqw] px-[6cqw] py-[3.5cqw] text-[5cqw]' : 'mt-[3cqw] px-[2.6cqw] py-[1.4cqw] text-[1.7cqw]')
  return (
    <div className="@container w-full" style={{ background: c.bg, color: c.fg, fontFamily: c.font }}>
      <div className={cx('relative flex flex-col', phone ? 'h-[194cqw] p-[8cqw]' : 'h-[52.5cqw] p-[4cqw] pr-[52cqw]')}>
        <div className={cx('flex items-center justify-between gap-[3cqw]', phone ? 'text-[5.5cqw]' : 'text-[1.6cqw]')}>
          <b className="min-w-0 truncate text-[1.3em]">{c.brand}</b>
          {phone ? <span className="grid w-[8cqw] shrink-0 gap-[1.8cqw]">{[0, 1].map((i) => <i key={i} className="h-[0.9cqw] bg-current" />)}</span>
            : <span className="flex shrink-0 gap-[2cqw]">{c.nav.map((n) => <span key={n}>{n}</span>)}</span>}
        </div>
        <div className={phone ? 'pt-[12cqw]' : 'my-auto'}>
          <p className={cx('leading-[1.04] font-bold tracking-tight text-balance', phone ? 'text-[12.5cqw]' : 'text-[5.6cqw]')}>{c.title}</p>
          <p className={cx('opacity-80', phone ? 'mt-[5cqw] text-[5.5cqw]' : 'mt-[2cqw] text-[1.9cqw]')}>{c.text}</p>
          <span className={button} style={{ background: c.button, color: c.buttonFg }}>{c.cta}</span>
        </div>
        <div className={cx('absolute right-0 bottom-0', phone ? 'left-0 h-[82cqw]' : 'top-0 w-[48%]')}><Photo name={c.photos[0]} /></div>
      </div>
      <div className={phone ? 'p-[8cqw] py-[14cqw]' : 'p-[4cqw] py-[6cqw]'} style={{ background: c.fg, color: c.bg }}>
        <p className={cx('font-bold tracking-tight', phone ? 'text-[9cqw]' : 'text-[3.8cqw]')}>{c.listTitle}</p>
        <div className={cx('grid', phone ? 'mt-[8cqw] gap-[8cqw]' : 'mt-[3.5cqw] grid-cols-3 gap-[2.5cqw]')}>
          {c.list.map(([name, text], i) => (
            <div key={name}>
              <div className="relative aspect-[4/3] overflow-hidden"><Photo name={c.photos[i % c.photos.length]} style={{ transform: c.photos.length > i && i ? undefined : CROPS[i] }} /></div>
              <p className={cx('font-bold', phone ? 'mt-[4cqw] text-[6.5cqw]' : 'mt-[1.6cqw] text-[2.1cqw]')}>{name}</p>
              <p className={cx('opacity-80', phone ? 'text-[5cqw]' : 'text-[1.6cqw]')}>{text}</p>
            </div>
          ))}
        </div>
      </div>
      <div className={phone ? 'p-[8cqw] py-[18cqw]' : 'flex items-end justify-between gap-[4cqw] p-[4cqw] py-[7cqw]'}>
        <p className={cx('leading-[1.04] font-bold tracking-tight text-balance', phone ? 'text-[11cqw]' : 'max-w-[60%] text-[5cqw]')}>{c.closing}</p>
        <span className={button} style={{ background: c.button, color: c.buttonFg }}>{c.cta}</span>
      </div>
    </div>
  )
}

/** Moldura de navegador. */
export const BrowserFrame = ({ address, children, className }: { address?: ReactNode; children: ReactNode; className?: string }) => (
  <div className={cx('overflow-hidden rounded-lg border border-line bg-card shadow-[0_30px_60px_-30px_rgb(11_18_32/0.35)]', className)}>
    <div className="flex h-8 items-center gap-1.5 border-b border-line px-3.5 text-ink sm:h-9">
      {[0, 1, 2].map((d) => <span key={d} className="size-2 shrink-0 rounded-full bg-line" />)}
      {address && <span className="ml-3 truncate text-xs text-muted">{address}</span>}
    </div>
    {children}
  </div>
)
export const PhoneFrame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('overflow-hidden rounded-[22px] border-[5px] border-night bg-night dark:border-[#3d4048] shadow-[0_24px_40px_-16px_rgb(11_18_32/0.5)]', className)} aria-hidden>
    <div className="relative aspect-[9/17.5] overflow-hidden rounded-[17px]">{children}</div>
  </div>
)
