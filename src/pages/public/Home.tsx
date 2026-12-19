import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Check, ChevronDown, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { BeforeAfter } from '../../components/BeforeAfter'
import { Steps } from '../../components/Shared'
import { Avatar, Button, ButtonLink, Card, Empty, ExternalButton, Input, Loading, Select, Textarea, buttonClass, cx, formValues } from '../../components/ui'
import { useAction, useAuth, usePageTitle, useSettings } from '../../lib/context'
import { comparisonOf } from '../../lib/comparison'
import { brlShort, whatsappLink } from '../../lib/format'
import { fetchAs, must, publicUrl, supabase } from '../../lib/supabase'
import type { Cycle, Plan, PortfolioItem, TeamMember, Testimonial } from '../../lib/types'
import { PublicLayout } from './PublicLayout'
import Showcase from './Showcase'
import TryIt, { type Draft } from './TryIt'

const SERVICES: [string, string][] = [
  ['Sites institucionais', 'Quem é a empresa, o que faz, onde fica e como falar com ela.'],
  ['Landing pages', 'Uma página só, para um objetivo: receber contatos, inscrições ou vendas.'],
  ['Páginas de vendas', 'Para vender um produto ou curso: explicação, provas e oferta.'],
  ['Catálogos digitais', 'Produtos com foto, descrição e preço, organizados por categoria.'],
  ['Sites para prestadores de serviços', 'Trabalhos feitos, região atendida e pedido de orçamento.'],
  ['Lojas virtuais', 'Vitrine, carrinho e pagamento online.'],
]
const STEPS = [
  ['Escolha seu plano', 'Compare as opções, crie sua conta e assine online.'],
  ['Envie as informações do seu negócio', 'Um briefing guiado pede textos, cores, logotipo e referências. Dá para salvar e continuar depois.'],
  ['Nossa equipe desenvolve seu site', 'Você acompanha cada etapa pelo painel e recebe avisos quando algo avança.'],
  ['Aprove e publique', 'Confira a prévia, peça ajustes se precisar e aprove. Nós colocamos no ar.'],
]
const FAQ = [
  ['Como funciona a contratação?', 'Você escolhe um plano, cria sua conta e paga online. Assim que o pagamento é confirmado, o projeto é aberto e o briefing fica disponível no seu painel.'],
  ['Em quanto tempo meu site fica pronto?', 'O prazo depende do tamanho do projeto e de quando recebemos suas informações. Depois de analisar o briefing, definimos uma data estimada, que aparece no seu painel.'],
  ['Posso pedir alterações?', 'Sim. No painel há uma área para descrever o que você quer mudar, anexar imagens e acompanhar cada pedido. O que está incluído depende do seu plano.'],
  ['A hospedagem está incluída?', 'A hospedagem segue as condições de cada plano, descritas na seção de planos. Enquanto a assinatura estiver ativa, cuidamos dessa parte para você.'],
  ['E o domínio, como .com.br?', 'Se você já tem um domínio, conectamos o site a ele. Se ainda não tem, orientamos o registro. A situação do domínio aparece no painel.'],
  ['Como funciona o cancelamento?', 'Você pode pedir o cancelamento a qualquer momento na área financeira do painel. Nossa equipe confirma o pedido e encerra as cobranças, conforme os termos de serviço.'],
]

const PANEL = [
  ['Briefing', 'Um formulário guiado que salva enquanto você escreve.'],
  ['Pedidos de alteração', 'Cada pedido fica registrado, com anexos e a situação dele.'],
  ['Faturas', 'Plano, cobranças e comprovantes no mesmo lugar.'],
]

const wrap = 'mx-auto max-w-[1200px] px-5'
const heading = 'display max-w-3xl text-[30px] sm:text-[40px]'

export default function Home() {
  usePageTitle()
  const { hash, key } = useLocation()
  const plans = useQuery({ queryKey: ['public-plans'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').eq('active', true).order('sort_order')) })
  const portfolio = useQuery({ queryKey: ['public-portfolio'], queryFn: () => fetchAs<PortfolioItem[]>(supabase.from('portfolio').select('*').eq('published', true).order('sort_order')) })
  const { data: voices = [] } = useQuery({ queryKey: ['public-testimonials'], queryFn: () => fetchAs<Testimonial[]>(supabase.from('testimonials').select('*').eq('published', true).order('sort_order')) })
  const { data: team = [] } = useQuery({ queryKey: ['public-team'], queryFn: () => fetchAs<TeamMember[]>(supabase.from('team_members').select('*').eq('published', true).order('sort_order')) })
  const items = portfolio.data ?? []
  const compared = items.find((i) => i.before_path && i.image_path)
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Draft>()
  const s = useSettings()
  const wa = whatsappLink(s.whatsapp, 'Olá! Tenho uma dúvida sobre os planos.')
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [hash, key, plans.isPending, portfolio.isPending])

  return (
    <PublicLayout hasPortfolio={items.length > 0}>
      <section id="inicio" className={cx(wrap, 'pt-14 pb-16 sm:pt-20 lg:pb-24')}>
        <div className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-[1.35fr_1fr]">
          <h1 className="display text-[40px] leading-[1.02]! sm:text-[58px] lg:text-[66px]">{s.hero_title}</h1>
          <div className="lg:pb-2">
            <p className="text-lg text-body">{s.hero_text}</p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <ButtonLink to="/#planos" size="lg">Ver planos e preços</ButtonLink>
              <Link to="/#orcamento" className={buttonClass({ variant: 'secondary', size: 'lg' })}>Pedir orçamento</Link>
            </div>
            <p className="mt-5 text-[13px] text-muted">Pagamento por Pix ou cartão. Cancelamento pelo painel.</p>
          </div>
        </div>
        <div className="mt-12 sm:mt-16"><Showcase portfolio={items} /></div>
      </section>

      <section id="experimente" className="border-y border-line bg-surface">
        <div className={cx(wrap, 'py-16 lg:py-24')}>
          <h2 className={heading}>Monte um esboço do seu site</h2>
          <p className="mt-4 mb-10 max-w-xl text-body">Escreva o nome do negócio, escolha o ramo e a cor. Se gostar, mande o esboço junto com o pedido de orçamento.</p>
          <TryIt onWant={(d) => { setDraft(d); navigate('/#orcamento') }} />
        </div>
      </section>

      <section id="servicos" className={cx(wrap, 'grid gap-x-16 gap-y-8 py-20 lg:grid-cols-[1fr_2fr] lg:py-28')}>
        <div>
          <h2 className={heading}>O que fazemos</h2>
          <p className="mt-4 max-w-xs text-body">Todos com domínio próprio, versão para celular e formulário de contato.</p>
        </div>
        <dl className="border-t border-ink/80">
          {SERVICES.map(([title, text]) => (
            <div key={title} className="grid gap-x-8 gap-y-1 border-b border-line py-5 sm:grid-cols-[220px_1fr]">
              <dt className="font-semibold">{title}</dt><dd className="text-body">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="como-funciona" className="border-t border-line">
        <div className={cx(wrap, 'py-20 lg:py-28')}>
          <h2 className={heading}>Como funciona</h2>
          <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="border-t-2 border-ink pt-5">
                <p className="tnum text-sm font-semibold text-accent">Etapa {i + 1}</p>
                <h3 className="mt-2 text-lg">{title}</h3>
                <p className="mt-2 text-body">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-night text-white">
        <div className={cx(wrap, 'grid gap-x-16 gap-y-10 py-20 lg:grid-cols-[1fr_1.6fr] lg:py-28')}>
          <div>
            <h2 className={heading}>Você acompanha tudo pelo painel</h2>
            <p className="mt-4 text-white/75">Cada cliente recebe um acesso para ver a etapa do site, enviar informações e pedir mudanças.</p>
            <ul className="mt-8 space-y-5">
              {PANEL.map(([title, text]) => <li key={title}><h3 className="text-base">{title}</h3><p className="mt-1 text-white/70">{text}</p></li>)}
            </ul>
          </div>
          <figure className="self-center">
            <div className="rounded-lg bg-card p-6 text-ink sm:p-8">
              <p className="mb-6 font-semibold">Andamento do projeto</p>
              <Steps status="in_review" />
            </div>
            <figcaption className="mt-3 text-[13px] text-white/60">Exemplo do painel do cliente</figcaption>
          </figure>
        </div>
      </section>

      <section id="planos" className={cx(wrap, 'py-20 lg:py-28')}>
        <h2 className={heading}>Planos e preços</h2>
        <p className="mt-4 max-w-xl text-body">A assinatura cobre a criação do site e os cuidados depois que ele vai ao ar.</p>
        <div className="mt-10">
          {plans.isPending ? <Loading /> : plans.error
            ? <Card><Empty title="Não foi possível carregar os planos" action={<Button variant="secondary" onClick={() => plans.refetch()}>Tentar de novo</Button>} /></Card>
            : <><Plans plans={plans.data!} /><Comparison plans={plans.data!} /></>}
        </div>
      </section>

      {compared && (
        <section id="antes-e-depois" className={cx(wrap, 'pb-24 lg:pb-32')}>
          <h2 className={heading}>Antes e depois</h2>
          <p className="mt-4 mb-8 text-body">O site de {compared.client_name || compared.title}. Arraste a linha para comparar. <Link to={`/projetos/${compared.id}`} className="font-medium text-accent hover:underline">Ver o projeto</Link></p>
          <BeforeAfter before={publicUrl(compared.before_path)!} after={publicUrl(compared.image_path)!} title={compared.title} />
        </section>
      )}

      {items.length > 0 && (
        <section id="portfolio" className="border-t border-line bg-surface"><div className={cx(wrap, 'py-20 lg:py-28')}>
          <h2 className={cx(heading, 'mb-10')}>Sites que fizemos</h2><Portfolio items={items} />
        </div></section>
      )}

      {team.length > 0 && (
        <section id="equipe" className={cx(wrap, 'py-20 lg:py-28')}>
          <h2 className={cx(heading, 'mb-10')}>Equipe</h2><Team people={team} />
        </section>
      )}

      {voices.length > 0 && (
        <section id="depoimentos" className={cx(wrap, 'py-20 lg:py-28')}>
          <h2 className={cx(heading, 'mb-10')}>O que dizem os clientes</h2>
          <Testimonials items={voices} />
        </section>
      )}

      <section id="faq" className="border-t border-line">
        <div className={cx(wrap, 'grid gap-x-16 gap-y-8 py-20 lg:grid-cols-[1fr_2fr] lg:py-28')}>
          <div>
            <h2 className={heading}>Perguntas frequentes</h2>
            {wa && <ExternalButton href={wa} variant="secondary" className="mt-6">Perguntar no WhatsApp</ExternalButton>}
          </div>
          <div className="border-t border-ink/80">
            {FAQ.map(([q, a]) => (
              <details key={q} name="faq" className="group border-b border-line">
                <summary className="flex items-center justify-between gap-6 py-5 font-medium">{q}
                  <Plus className="size-4 shrink-0 text-muted transition group-open:rotate-45" aria-hidden /></summary>
                <p className="max-w-xl pb-6 text-body">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="orcamento" className="border-t border-line bg-surface">
        <div className={cx(wrap, 'grid gap-x-16 gap-y-10 py-20 lg:grid-cols-[1fr_1.4fr] lg:py-28')}>
          <div>
            <h2 className={heading}>Peça um orçamento</h2>
            <p className="mt-4 max-w-sm text-body">Conte o que o seu negócio precisa. Respondemos com a opção indicada e o valor, sem compromisso.</p>
          </div>
          <QuoteForm plans={plans.data ?? []} draft={draft} />
        </div>
      </section>
    </PublicLayout>
  )
}

export function CycleToggle({ cycle, onChange }: { cycle: Cycle; onChange: (c: Cycle) => void }) {
  return (
    <div role="group" aria-label="Período de cobrança" className="inline-flex rounded-md bg-ink/6 p-1">
      {(['monthly', 'yearly'] as const).map((c) => (
        <button key={c} type="button" aria-pressed={cycle === c} onClick={() => onChange(c)} className={cx('rounded-[6px] px-5 py-2 text-sm font-medium transition-colors', cycle === c ? 'bg-card text-ink shadow-card' : 'text-body hover:text-ink')}>{c === 'monthly' ? 'Mensal' : 'Anual'}</button>
      ))}
    </div>
  )
}

function Plans({ plans }: { plans: Plan[] }) {
  const [cycle, setCycle] = useState<Cycle>('monthly')
  const { user } = useAuth()
  if (!plans.length) return <p className="text-body">Os planos serão publicados em breve.</p>
  const hasYearly = plans.some((p) => p.price_yearly_cents) && plans.some((p) => p.price_monthly_cents)

  return (
    <>
      {hasYearly && <div className="mb-8"><CycleToggle cycle={cycle} onChange={setCycle} /></div>}
      <div className={cx('grid items-stretch gap-3', plans.length === 2 ? 'md:grid-cols-2' : 'lg:grid-cols-3')}>
        {plans.map((p) => {
          // Plano vendido em um só período aparece com o preço que existe.
          const [shown, price]: [Cycle, number | null] = cycle === 'yearly'
            ? (p.price_yearly_cents ? ['yearly', p.price_yearly_cents] : ['monthly', p.price_monthly_cents])
            : (p.price_monthly_cents ? ['monthly', p.price_monthly_cents] : ['yearly', p.price_yearly_cents])
          const target = `/app/assinar?plano=${p.id}&ciclo=${shown}`
          const look = { size: 'lg', variant: p.highlighted ? 'primary' : 'secondary', className: 'w-full' } as const
          return (
            <Card key={p.id} className={cx('flex flex-col p-7 shadow-none! sm:p-8', p.highlighted && 'border-ink! ring-1 ring-ink')}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl">{p.name}</h3>
                {p.highlighted && <span className="rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-page">Recomendado</span>}
              </div>
              <p className="mt-2 text-body lg:min-h-[70px]">{p.description}</p>
              <p className="mt-6 mb-6 flex h-11 items-end gap-1.5">
                {price ? <><span className="display text-[40px]">{brlShort(price)}</span><span className="text-body">{shown === 'yearly' ? 'por ano' : 'por mês'}</span></>
                  : <span className="text-xl font-semibold">Valor sob consulta</span>}
              </p>
              {price ? <ButtonLink {...look} to={user ? target : `/cadastro?voltar=${encodeURIComponent(target)}`}>Assinar {p.name}</ButtonLink>
                : <ButtonLink {...look} to={`/?interesse=${encodeURIComponent(`Plano ${p.name}`)}#orcamento`}>Pedir orçamento</ButtonLink>}
              <ul className="mt-7 space-y-3 border-t border-line pt-6">
                {p.features.map((f) => <li key={f} className="flex gap-3"><Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden />{f}</li>)}
              </ul>
              {p.conditions && <p className="mt-auto pt-6 text-[13px] whitespace-pre-line text-muted">{p.conditions}</p>}
            </Card>
          )
        })}
      </div>
    </>
  )
}

/** Os planos lado a lado. "Sim" e "Não" viram sinais; célula vazia é "Sob consulta". */
function Comparison({ plans }: { plans: Plan[] }) {
  const saved = useSettings().plan_comparison
  if (plans.length < 2) return null
  const rows = comparisonOf(saved, plans).map((r) => ({ label: r.label, cells: plans.map((p) => r.values[p.id] ?? '') }))
  if (plans.some((p) => p.monthly_requests)) rows.push({ label: 'Alterações por mês', cells: plans.map((p) => (p.monthly_requests ? String(p.monthly_requests) : 'Sem limite')) })
  const cell = (t: string) => /^sim$/i.test(t) ? <Check className="size-5 text-accent" strokeWidth={2.5} aria-label="Sim" /> : /^não$/i.test(t) ? <span className="text-muted">Não</span> : t || <span className="text-muted">Sob consulta</span>
  return (
    <details className="group mt-6">
      <summary className={cx(buttonClass({ variant: 'secondary', size: 'lg' }), 'list-none')}>Comparar os planos em detalhe<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
      <div className="relative mt-8 overflow-x-auto" tabIndex={0} role="region" aria-label="Comparação dos planos">
        <table className="w-full min-w-[680px] table-fixed text-left">
          <thead><tr>
            <th scope="col" className="w-[24%] pb-4"><span className="sr-only">Item</span></th>
            {plans.map((p) => <th key={p.id} scope="col" className={cx('display rounded-t-md px-5 pt-5 pb-4 text-[22px]', p.highlighted && 'bg-tint')}>{p.name}</th>)}
          </tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.label} className="border-t border-line">
              <th scope="row" className="py-4 pr-4 align-top font-medium">{r.label}</th>
              {r.cells.map((t, i) => <td key={plans[i].id} className={cx('px-5 py-4 align-top', plans[i].highlighted ? 'bg-tint' : 'text-body')}>{cell(t)}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  )
}

/** Quem faz os sites. Uma pessoa só ganha foto grande ao lado do texto. */
function Team({ people }: { people: TeamMember[] }) {
  const solo = people.length === 1
  return (
    <ul className={cx('grid gap-x-5 gap-y-10', !solo && 'sm:grid-cols-2', people.length > 2 && 'lg:grid-cols-3')}>
      {people.map((m) => (
        <li key={m.id} className={solo ? 'grid items-center gap-x-16 gap-y-6 md:grid-cols-[1fr_1.3fr]' : ''}>
          <div className="aspect-[4/5] overflow-hidden rounded-lg bg-tint-2">
            {m.photo_path ? <img src={publicUrl(m.photo_path)!} alt={`Foto de ${m.name}`} loading="lazy" className="size-full object-cover" /> : <Avatar name={m.name} className="display size-full! rounded-none! bg-transparent! text-[96px]!" />}
          </div>
          <div className={solo ? '' : 'mt-5'}>
            {m.bio && <p className={cx('leading-snug font-medium tracking-tight', solo ? 'mb-7 text-[22px] sm:text-[28px]' : 'mb-4 text-lg')}>“{m.bio}”</p>}
            <p className="text-lg font-semibold">{m.name}</p><p className="text-body">{m.role}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Um depoimento ganha o espaço todo; vários entram em colunas. */
function Testimonials({ items }: { items: Testimonial[] }) {
  return (
    <ul className={cx('grid gap-3', items.length > 1 && 'md:grid-cols-2', items.length > 2 && 'lg:grid-cols-3')}>
      {items.map((t) => (
        <li key={t.id} className="flex flex-col justify-between gap-8 rounded-lg border border-line p-7 sm:p-8">
          <blockquote className={cx('leading-snug font-medium tracking-tight whitespace-pre-line', items.length === 1 ? 'max-w-4xl text-[22px] sm:text-[28px]' : 'text-lg')}>“{t.quote}”</blockquote>
          <div className="flex items-center gap-3">
            {t.photo_path ? <img src={publicUrl(t.photo_path)!} alt="" loading="lazy" className="size-12 rounded-full object-cover" /> : <Avatar name={t.client_name} className="size-12! text-sm!" />}
            <p><b className="block font-semibold">{t.client_name}</b><span className="text-sm text-body">{[t.role, t.company].filter(Boolean).join(', ')}</span></p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function QuoteForm({ plans, draft }: { plans: Plan[]; draft?: Draft }) {
  const { run, busy } = useAction()
  const [params] = useSearchParams()
  const [sent, setSent] = useState('')
  const options = [...SERVICES.map(([title]) => title), ...plans.map((p) => `Plano ${p.name}`)]
  const wanted = params.get('interesse') ?? ''
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    if (await run(() => must(supabase.rpc('submit_lead', {
      p_name: v.name, p_email: v.email, p_phone: v.phone, p_company: v.company, p_interest: v.interest, p_message: v.message, p_site: v.website,
    })))) setSent(v.name.split(' ')[0])
  }
  if (sent) return (
    <Card className="flex flex-col justify-center p-8 sm:p-10" role="status">
      <Check className="size-7 text-good" strokeWidth={2.5} aria-hidden />
      <h3 className="mt-4 text-[26px]">Recebemos, {sent}.</h3>
      <p className="mt-3 max-w-md text-lg text-body">Seu pedido já está com a nossa equipe. Vamos responder pelo e-mail ou WhatsApp que você informou.</p>
    </Card>
  )
  return (
    <Card className="p-6 sm:p-8">
      <form key={draft?.id} onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Nome" name="name" required minLength={2} maxLength={120} autoComplete="name" />
          <Input label="Empresa" name="company" maxLength={160} autoComplete="organization" defaultValue={draft?.company} optional />
          <Input label="E-mail" name="email" type="email" required maxLength={254} autoComplete="email" />
          <Input label="WhatsApp" name="phone" type="tel" required maxLength={30} autoComplete="tel" placeholder="(00) 00000-0000" />
        </div>
        <Select key={`${wanted}${options.length}`} label="O que você procura?" name="interest" defaultValue={options.includes(wanted) ? wanted : ''}>
          <option value="">Ainda não sei</option>{options.map((o) => <option key={o}>{o}</option>)}
        </Select>
        <Textarea label="Conte sobre o projeto" name="message" maxLength={3000} rows={4} defaultValue={draft?.message} optional />
        <div className="absolute -left-[9999px]" aria-hidden><label>Não preencha<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <Button type="submit" size="lg" busy={busy} className="w-full sm:w-auto">Pedir orçamento</Button>
        <p className="text-[13px] text-muted">Usamos seus dados só para responder a este pedido. Veja a <Link to="/privacidade" className="underline hover:text-ink">política de privacidade</Link>.</p>
      </form>
    </Card>
  )
}

function Portfolio({ items }: { items: PortfolioItem[] }) {
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))]
  const [filter, setFilter] = useState('')
  return (
    <>
      {categories.length > 1 && (
        <div className="mb-8 flex flex-wrap gap-x-6 gap-y-1">
          {['', ...categories].map((c) => (
            <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)} className={cx('border-b-2 py-1.5 text-sm font-medium', filter === c ? 'border-accent' : 'border-transparent text-muted hover:text-ink')}>{c || 'Todos'}</button>
          ))}
        </div>
      )}
      <ul className="grid gap-x-6 gap-y-12 md:grid-cols-2">
        {items.filter((i) => !filter || i.category === filter).map((i) => (
          <li key={i.id}>
            <Link to={`/projetos/${i.id}`} className="group block aspect-[16/10] overflow-hidden rounded-lg border border-line bg-surface">
              {i.image_path && <img src={publicUrl(i.image_path)!} alt={`Tela do site ${i.title}`} loading="lazy" className="size-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]" />}
            </Link>
            <div className="mt-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg tracking-tight"><Link to={`/projetos/${i.id}`} className="hover:text-accent">{i.title}</Link></h3>
                <p className="text-sm text-muted">{[i.client_name, i.category].filter(Boolean).join(' · ')}</p>
              </div>
              {i.url && <a href={i.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium whitespace-nowrap text-accent hover:underline">Ver site<ArrowUpRight className="size-4" aria-hidden /></a>}
            </div>
            {i.description && <p className="mt-2 text-body">{i.description}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}
