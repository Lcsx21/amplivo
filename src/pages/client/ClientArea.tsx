import { useQuery } from '@tanstack/react-query'
import { ChartColumn, ClipboardList, CreditCard, Gift, Globe, LayoutDashboard, LifeBuoy, MousePointerClick, PencilLine, Route as RouteIcon, Sparkles, UserRound } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import { Shell } from '../../components/Shell'
import { ButtonLink, Card, Empty, Load, MiniSelect } from '../../components/ui'
import { useAuth, useSettings } from '../../lib/context'
import { fetchAs, supabase } from '../../lib/supabase'
import type { Briefing, ChangeRequest, Invoice, Plan, PreviewComment, Project, ProjectFile, ProjectUpdate, Subscription } from '../../lib/types'
import Account from './Account'
import { Billing, Subscribe } from './Billing'
import BriefingPage from './Briefing'
import { ExtrasPage, PreviewPage, ReferralPage, ResultsPage, useAddons } from './Extras'
import Overview from './Overview'
import { ProjectPage, Requests, Site } from './Project'
import { Support, SupportTicket } from './Support'

export type MyProject = Project & { briefing: Briefing; updates: ProjectUpdate[]; files: ProjectFile[]; requests: ChangeRequest[]; comments: PreviewComment[] }
export type MySubscription = Subscription & { plan: Plan }
interface Workspace { projects: MyProject[]; subscription: MySubscription | null; nextInvoice: Invoice | null }

export function useWorkspace() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['workspace', user?.id],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Workspace> => {
      const [projects, subs, invoices] = await Promise.all([
        fetchAs<MyProject[]>(supabase.from('projects').select('*, briefing:project_briefings(*), updates:project_updates(*), files:project_files(*), requests:change_requests(*), comments:preview_comments(*)')
          .order('created_at', { ascending: false })),
        fetchAs<MySubscription[]>(supabase.from('subscriptions').select('*, plan:plans(*)').order('created_at', { ascending: false })),
        fetchAs<Invoice[]>(supabase.from('invoices').select('*').not('subscription_id', 'is', null).in('status', ['open', 'overdue']).order('due_date').limit(1)),
      ])
      const newest = <T extends { created_at: string }>(l: T[]) => l.sort((a, b) => b.created_at.localeCompare(a.created_at))
      projects!.forEach((p) => { newest(p.updates); newest(p.files); newest(p.requests) })
      return { projects: projects!, subscription: subs!.find((s) => s.status !== 'cancelled') ?? subs![0] ?? null, nextInvoice: invoices![0] ?? null }
    },
  })
}

const Selected = createContext<[string | null, (id: string) => void]>([null, () => {}])

/** Entrega o projeto escolhido, ou explica por que ainda não há um. */
export function WithProject({ children }: { children: (p: MyProject) => ReactNode }) {
  const q = useWorkspace()
  const [id, setId] = useContext(Selected)
  return (
    <Load query={q}>{({ projects, subscription }) => {
      const project = projects.find((p) => p.id === id) ?? projects[0]
      if (!project) return (
        <Card><Empty icon={RouteIcon} title="Seu projeto começa depois da assinatura"
          action={subscription?.status === 'pending' ? <ButtonLink to="/app/financeiro">Concluir pagamento</ButtonLink> : <ButtonLink to="/app/assinar">Escolher um plano</ButtonLink>}>
          {subscription?.status === 'pending' ? 'Assim que o pagamento for confirmado, o projeto é aberto automaticamente.' : 'Assine um plano para abrir o projeto e enviar o briefing.'}
        </Empty></Card>
      )
      return (
        <>
          {projects.length > 1 && (
            <div className="mb-6"><MiniSelect label="Projeto" value={project.id} onChange={(e) => setId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </MiniSelect></div>
          )}
          {children(project)}
        </>
      )
    }}</Load>
  )
}

export default function ClientArea() {
  const { client } = useAuth()
  const { data } = useWorkspace()
  const s = useSettings()
  const addons = useAddons()
  const selected = useState<string | null>(null)
  const nav = [
    { to: '/app', label: 'Início', icon: LayoutDashboard, end: true },
    { to: '/app/projeto', label: 'Meu projeto', icon: RouteIcon, group: 'Site' },
    { to: '/app/briefing', label: 'Briefing', icon: ClipboardList, group: 'Site' },
    { to: '/app/previa', label: 'Prévia', icon: MousePointerClick, group: 'Site' },
    { to: '/app/alteracoes', label: 'Alterações', icon: PencilLine, group: 'Site' },
    { to: '/app/site', label: 'Meu site', icon: Globe, group: 'Site' },
    { to: '/app/resultados', label: 'Resultados', icon: ChartColumn, group: 'Site' },
    { to: '/app/financeiro', label: 'Financeiro', icon: CreditCard, group: 'Conta' },
    ...(addons.data?.length ? [{ to: '/app/extras', label: 'Serviços extras', icon: Sparkles, group: 'Conta' }] : []),
    ...(s.referral_reward_cents || s.referral_discount_percent ? [{ to: '/app/indicar', label: 'Indique e ganhe', icon: Gift, group: 'Conta' }] : []),
    { to: '/app/suporte', label: 'Suporte', icon: LifeBuoy, group: 'Conta' },
    { to: '/app/conta', label: 'Minha conta', icon: UserRound, group: 'Conta' },
  ]
  const banner = client?.status === 'suspended'
    ? <>Sua conta está suspensa. Você ainda pode consultar tudo. <Link to="/app/suporte" className="underline">Falar com o suporte</Link></>
    : data?.subscription?.status === 'past_due'
      ? <>Há um pagamento em atraso. <Link to="/app/financeiro" className="underline">Regularizar agora</Link></> : null

  return (
    <Selected value={selected}>
      <Routes>
        <Route element={<Shell home="/app" nav={nav} banner={banner && <div role="alert" className="border-b border-bad/20 bg-bad/8 px-4 py-2.5 text-center text-sm font-medium text-bad">{banner}</div>} />}>
          <Route index element={<Overview />} />
          <Route path="projeto" element={<ProjectPage />} />
          <Route path="briefing" element={<BriefingPage />} />
          <Route path="previa" element={<PreviewPage />} />
          <Route path="resultados" element={<ResultsPage />} />
          <Route path="extras" element={<ExtrasPage />} />
          <Route path="indicar" element={<ReferralPage />} />
          <Route path="alteracoes" element={<Requests />} />
          <Route path="site" element={<Site />} />
          <Route path="financeiro" element={<Billing />} />
          <Route path="assinar" element={<Subscribe />} />
          <Route path="suporte" element={<Support />} />
          <Route path="suporte/:id" element={<SupportTicket />} />
          <Route path="conta" element={<Account />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Route>
      </Routes>
    </Selected>
  )
}
