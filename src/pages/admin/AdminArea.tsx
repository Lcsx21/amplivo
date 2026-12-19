import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, CalendarClock, ChevronRight, CreditCard, Globe, FolderKanban, Images, Inbox, LayoutDashboard, LifeBuoy, ListChecks, MessagesSquare, MousePointerClick, PencilLine, Repeat, Settings as Cog, Sparkles, Tags, Users, type LucideIcon } from 'lucide-react'
import { Link, Navigate, Route, Routes } from 'react-router'
import { MonthChart } from '../../components/Charts'
import { Shell, type NavItem } from '../../components/Shell'
import { Button, ButtonLink, Callout, Load, PageHeader, Panel, Stat, StatGrid, cx } from '../../components/ui'
import { usePageTitle } from '../../lib/context'
import { brl, brlShort, date, dateLong, today } from '../../lib/format'
import { PROJECT_STATUS, PROJECT_STEPS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Plan, ProjectStatus } from '../../lib/types'
import Account from '../client/Account'
import { CalendarPage } from './Calendar'
import { LiveDesk, LiveDeskProvider } from './LiveDesk'
import { ProposalsAdmin } from './Proposals'
import { SitesAdmin } from './Sites'
import { PlansAdmin, PortfolioAdmin, TestimonialsAdmin } from './Catalog'
import { ClientDetail, Clients } from './Clients'
import { AddonsAdmin, Coupons, Leads } from './Growth'
import { Finance, Subscriptions } from './Money'
import { ProjectDetail, Projects } from './Projects'
import SettingsPage from './Settings'
import { TeamAdmin } from './Team'
import { RequestsAdmin, SupportAdmin, TicketAdmin } from './Service'

interface Metrics {
  month_revenue: number; mrr: number; active_subscriptions: number; cancelled_subscriptions: number; new_clients: number
  projects: Partial<Record<ProjectStatus, number>>; open_requests: number; open_tickets: number; cancel_requests: number
  series: { month: string; revenue: number; subscribers: number; new_clients: number }[]
}
const useMetrics = () => useQuery({
  queryKey: ['metrics'], refetchInterval: 120_000,
  queryFn: async () => (await must(supabase.rpc('admin_metrics', { p_months: 12 }))) as Metrics,
})

const useInbox = () => useQuery({
  queryKey: ['inbox'], refetchInterval: 20_000,
  queryFn: async () => (await must(supabase.rpc('admin_inbox'))) as { leads: number; chats: number; orders: number; comments: number; late_tasks: number; sites_down: number; domains: number },
})

function Dashboard() {
  const { data: inbox } = useInbox()
  usePageTitle('Hoje')
  const q = useMetrics()
  const plans = useQuery({ queryKey: ['plans', 'all'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').order('sort_order')) })
  const noPrices = plans.data?.length && !plans.data.some((p) => p.active && (p.price_monthly_cents || p.price_yearly_cents))
  return (
    <>
      <PageHeader title="Hoje" description={dateLong(today())} />
      {noPrices && (
        <Callout className="mb-6" title="Defina os preços dos seus planos" action={<ButtonLink to="/admin/planos" variant="light" size="lg">Definir preços</ButtonLink>}>
          Sem preço, os planos aparecem como "Valor sob consulta" e ninguém consegue assinar online.
        </Callout>
      )}
      <Load query={q}>{(m) => {
        const p = (s: ProjectStatus) => m.projects[s] ?? 0
        const series = (k: 'revenue' | 'subscribers' | 'new_clients') => m.series.map((s) => ({ month: s.month, value: s[k] }))
        return (
          <div className="space-y-6">
            <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
              <Attention rows={[
                [Globe, 'Ver sites fora do ar', inbox?.sites_down ?? 0, '/admin/sites'],
                [Inbox, 'Responder pedidos de orçamento', inbox?.leads ?? 0, '/admin/interessados'],
                [MessagesSquare, 'Responder conversas ao vivo', inbox?.chats ?? 0, '/admin/ao-vivo'],
                [LifeBuoy, 'Responder chamados do suporte', m.open_tickets, '/admin/suporte'],
                [PencilLine, 'Resolver solicitações de alteração', m.open_requests, '/admin/solicitacoes'],
                [MousePointerClick, 'Ver comentários em prévias', inbox?.comments ?? 0, '/admin/projetos'],
                [ListChecks, 'Concluir tarefas atrasadas', inbox?.late_tasks ?? 0, '/admin/calendario'],
                [Sparkles, 'Iniciar serviços extras pagos', inbox?.orders ?? 0, '/admin/extras'],
                [Repeat, 'Analisar pedidos de cancelamento', m.cancel_requests, '/admin/assinaturas?filtro=cancelamento'],
                [CalendarClock, 'Renovar domínios que vencem em até 30 dias', inbox?.domains ?? 0, '/admin/sites'],
              ]} />
              <Deadlines />
            </div>
            <Pipeline count={p} />
            <StatGrid>
              <Stat label="Receita recorrente (MRR)" value={brl(m.mrr)} />
              <Stat label="Assinaturas ativas" value={m.active_subscriptions} />
              <Stat label="Novos clientes no mês" value={m.new_clients} />
              <Stat label="Assinaturas canceladas" value={m.cancelled_subscriptions} />
            </StatGrid>
            <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
              <MonthChart title="Faturamento por mês" points={series('revenue')} format={brlShort} />
              <MonthChart title="Assinantes no fim do mês" points={series('subscribers')} format={(v) => String(v)} kind="line" integer />
              <MonthChart title="Novos clientes por mês" points={series('new_clients')} format={(v) => String(v)} integer />
            </div>
          </div>
        )
      }}</Load>
    </>
  )
}

/** Só aparece o que tem pendência. Sem nenhuma, diz isso. */
function Attention({ rows }: { rows: [LucideIcon, string, number, string][] }) {
  const open = rows.filter((r) => r[2] > 0)
  return (
    <Panel title="O que fazer hoje" flush>
      {open.length ? (
        <ul className="divide-y divide-line">{open.map(([Icon, label, n, to]) => (
          <li key={label}><Link to={to} className="group flex items-center gap-4 px-5 py-4 hover:bg-surface">
            <span className="display tnum grid size-12 shrink-0 place-items-center rounded-md bg-second text-[24px] text-on-second">{n}</span>
            <span className="flex-1 text-lg leading-snug font-medium">{label}</span><Icon className="size-5 text-muted" strokeWidth={1.75} aria-hidden /><ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link></li>
        ))}</ul>
      ) : <div className="px-5 py-10"><p className="display text-[32px]">Tudo em dia.</p><p className="mt-2 text-body">Nenhum cliente esperando resposta agora.</p></div>}
    </Panel>
  )
}

/** Entregas e tarefas com prazo até daqui a sete dias, atrasadas primeiro. */
function Deadlines() {
  const now = today()
  const limit = new Date(Date.parse(`${now}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const q = useQuery({
    queryKey: ['deadlines', now],
    queryFn: async () => {
      const [projects, tasks] = await Promise.all([
        fetchAs<{ id: string; name: string; due_date: string }[]>(supabase.from('projects').select('id, name, due_date').neq('status', 'published').lte('due_date', limit)),
        fetchAs<{ id: string; title: string; due_date: string; project_id: string; project: { name: string } }[]>(supabase.from('project_tasks').select('id, title, due_date, project_id, project:projects(name)').is('done_at', null).lte('due_date', limit)),
      ])
      return [...projects!.map((x) => ({ id: x.id, day: x.due_date, title: x.name, sub: 'Entrega do projeto', to: x.id })),
        ...tasks!.map((x) => ({ id: x.id, day: x.due_date, title: x.title, sub: x.project.name, to: x.project_id }))].sort((a, b) => a.day.localeCompare(b.day))
    },
  })
  const list = q.data ?? []
  return (
    <Panel title="Próximos 7 dias" action={<Link to="/admin/calendario" className="text-sm font-medium text-accent hover:underline">Calendário</Link>}>
      {list.length ? (
        <ul className="space-y-3.5">{list.slice(0, 6).map((x) => (
          <li key={x.id}><Link to={`/admin/projetos/${x.to}`} className="group flex items-start justify-between gap-4">
            <span className="min-w-0"><span className="block truncate font-medium group-hover:text-accent">{x.title}</span><span className="block truncate text-[13px] text-muted">{x.sub}</span></span>
            <span className={cx('tnum shrink-0 text-[13px]', x.day < now ? 'font-medium text-bad' : 'text-body')}>{x.day < now ? 'Atrasado' : x.day === now ? 'Hoje' : date(x.day).slice(0, 5)}</span>
          </Link></li>
        ))}</ul>
      ) : <p className="text-body">{q.isPending ? 'Carregando prazos.' : q.error ? 'Não foi possível carregar os prazos.' : 'Nenhum prazo nesta semana.'}</p>}
      {list.length > 6 && <p className="mt-4 text-[13px] text-muted">e mais {list.length - 6}</p>}
    </Panel>
  )
}

/** Projetos por etapa. As que têm projeto ganham cor. */
const Pipeline = ({ count }: { count: (s: ProjectStatus) => number }) => (
  <Panel title="Projetos por etapa" action={<Link to="/admin/projetos" className="text-sm font-medium text-accent hover:underline">Abrir quadro</Link>}>
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {PROJECT_STEPS.map((s) => {
        const n = count(s)
        return (
          <li key={s}><Link to={`/admin/projetos?etapa=${s}`} className={cx('flex h-full min-h-28 flex-col justify-between gap-4 rounded-md p-4 transition-colors', n ? 'bg-tint-2 hover:bg-tint-3' : 'bg-surface text-muted hover:bg-ink/6')}>
            <span className="display text-[32px]">{n}</span><span className={cx('text-[13px] leading-snug', n > 0 && 'font-medium')}>{PROJECT_STATUS[s].label}</span>
          </Link></li>
        )
      })}
    </ul>
  </Panel>
)

export default function AdminArea() {
  const { data: m } = useMetrics()
  const { data: inbox } = useInbox()
  const nav: NavItem[] = [
    { to: '/admin', label: 'Hoje', icon: LayoutDashboard, end: true },
    { to: '/admin/clientes', label: 'Clientes', icon: Users, count: inbox?.leads, tabs: [
      { to: '/admin/clientes', label: 'Clientes' }, { to: '/admin/interessados', label: 'Interessados', count: inbox?.leads }, { to: '/admin/propostas', label: 'Propostas' }] },
    { to: '/admin/projetos', label: 'Projetos', icon: FolderKanban, count: (m?.open_requests ?? 0) + (inbox?.sites_down ?? 0), tabs: [
      { to: '/admin/projetos', label: 'Quadro' }, { to: '/admin/calendario', label: 'Calendário' }, { to: '/admin/solicitacoes', label: 'Solicitações', count: m?.open_requests }, { to: '/admin/sites', label: 'Sites no ar', count: inbox?.sites_down }] },
    { to: '/admin/ao-vivo', label: 'Suporte', icon: LifeBuoy, count: (m?.open_tickets ?? 0) + (inbox?.chats ?? 0), tabs: [
      { to: '/admin/ao-vivo', label: 'Ao vivo', count: inbox?.chats }, { to: '/admin/suporte', label: 'Chamados', count: m?.open_tickets }] },
    { to: '/admin/financeiro', label: 'Financeiro', icon: CreditCard, count: m?.cancel_requests, tabs: [
      { to: '/admin/financeiro', label: 'Faturas' }, { to: '/admin/assinaturas', label: 'Assinaturas', count: m?.cancel_requests }] },
    { to: '/admin/planos', label: 'Ofertas', icon: Tags, count: inbox?.orders, tabs: [
      { to: '/admin/planos', label: 'Planos' }, { to: '/admin/extras', label: 'Serviços extras', count: inbox?.orders }, { to: '/admin/cupons', label: 'Cupons e indicação' }] },
    { to: '/admin/portfolio', label: 'Site', icon: Images, tabs: [
      { to: '/admin/portfolio', label: 'Portfólio' }, { to: '/admin/equipe', label: 'Equipe' }, { to: '/admin/depoimentos', label: 'Depoimentos' }] },
    { to: '/admin/configuracoes', label: 'Configurações', icon: Cog, tabs: [
      { to: '/admin/configuracoes', label: 'Plataforma' }, { to: '/admin/conta', label: 'Minha conta' }] },
    { to: '/', label: 'Ver site público', icon: ArrowUpRight, end: true },
  ]
  return (
    <LiveDeskProvider>
    <Routes>
      <Route element={<Shell home="/admin" nav={nav} />}>
        <Route index element={<Dashboard />} />
        <Route path="interessados" element={<Leads />} />
        <Route path="propostas" element={<ProposalsAdmin />} />
        <Route path="sites" element={<SitesAdmin />} />
        <Route path="extras" element={<AddonsAdmin />} />
        <Route path="cupons" element={<Coupons />} />
        <Route path="equipe" element={<TeamAdmin />} />
        <Route path="depoimentos" element={<TestimonialsAdmin />} />
        <Route path="clientes" element={<Clients />} />
        <Route path="clientes/:id" element={<ClientDetail />} />
        <Route path="projetos" element={<Projects />} />
        <Route path="projetos/:id" element={<ProjectDetail />} />
        <Route path="calendario" element={<CalendarPage />} />
        <Route path="solicitacoes" element={<RequestsAdmin />} />
        <Route path="ao-vivo" element={<LiveDesk />} />
        <Route path="suporte" element={<SupportAdmin />} />
        <Route path="suporte/:id" element={<TicketAdmin />} />
        <Route path="financeiro" element={<Finance />} />
        <Route path="assinaturas" element={<Subscriptions />} />
        <Route path="planos" element={<PlansAdmin />} />
        <Route path="portfolio" element={<PortfolioAdmin />} />
        <Route path="configuracoes" element={<SettingsPage />} />
        <Route path="conta" element={<Account />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
    </LiveDeskProvider>
  )
}

export const ExportButton = ({ name, rows }: { name: string; rows: () => (string | number)[][] }) => (
  <Button variant="secondary" onClick={() => {
    // Ponto e vírgula e BOM: abre certo no Excel em português. Aspas simples evitam que texto vire fórmula.
    const cell = (v: string | number) => { const s = String(v); return `"${(/^[=+@\-\t]/.test(s) && typeof v === 'string' ? `'${s}` : s).replace(/"/g, '""')}"` }
    const url = URL.createObjectURL(new Blob(['﻿' + rows().map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }}>Exportar CSV</Button>
)
