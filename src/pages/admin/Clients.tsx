import { useQuery } from '@tanstack/react-query'
import { MessageCircle, Plus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Acceptances } from '../../components/Contract'
import { BackLink } from '../../components/Shell'
import { Avatar, Badge, Button, Card, Confirm, Details, Empty, ExternalButton, FormActions, Input, Load, MiniSelect, Modal, PageHeader, Panel, SearchInput, Table, formValues } from '../../components/ui'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { brl, centsToInput, date, matches, parseBrl, perCycle, whatsappLink } from '../../lib/format'
import { INVOICE_STATUS, PROJECT_STATUS, SUBSCRIPTION_STATUS, TICKET_STATUS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Acceptance, Client, Invoice, Project, Subscription, Ticket } from '../../lib/types'
import { NewProject } from './Projects'
import { NewSubscription } from './Money'

type Sub = Subscription & { plan: { name: string } }
type Row = Client & { subscriptions: Sub[]; projects: Project[] }
const live = (subs: Sub[]) => subs.find((s) => s.status !== 'cancelled') ?? null

/** Situação de pagamento do cliente, resumida em um selo. */
const payment = (s: Sub | null) => (!s ? { label: 'Sem assinatura', tone: 'neutral' as const }
  : s.status === 'active' ? { label: 'Em dia', tone: 'good' as const } : SUBSCRIPTION_STATUS[s.status])

export function Clients() {
  usePageTitle('Clientes')
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [creating, setCreating] = useState(false)
  const q = useQuery({
    queryKey: ['clients'],
    queryFn: () => fetchAs<Row[]>(supabase.from('clients').select('*, subscriptions(*, plan:plans(name)), projects(*)').order('created_at', { ascending: false })),
  })
  return (
    <>
      <PageHeader title="Clientes"><Button icon={Plus} onClick={() => setCreating(true)}>Novo cliente</Button></PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Buscar por nome, empresa, e-mail ou telefone" value={search} onChange={(e) => setSearch(e.target.value)} />
        <MiniSelect label="Filtrar por situação" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Todas as situações</option><option value="active">Pagamento em dia</option><option value="past_due">Em atraso</option>
          <option value="pending">Aguardando pagamento</option><option value="none">Sem assinatura</option><option value="suspended">Conta suspensa</option>
        </MiniSelect>
      </div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((c) => matches(search, c.name, c.company, c.email, c.phone)
          && (!filter || (filter === 'suspended' ? c.status === 'suspended' : filter === 'none' ? !live(c.subscriptions) : live(c.subscriptions)?.status === filter)))
        return (
          <Card><Table head={['Cliente', 'Telefone', 'Plano', 'Valor', 'Cadastro', 'Pagamento', 'Projeto']}
            empty={<Empty icon={Users} title={rows!.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'}>{rows!.length ? 'Tente outra busca ou filtro.' : 'Quem criar uma conta no site aparece aqui. Você também pode cadastrar manualmente.'}</Empty>}>
            {list.map((c) => {
              const s = live(c.subscriptions)
              const p = [...c.projects].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
              return (
                <tr key={c.id} className="cursor-pointer" onClick={() => navigate(c.id)}>
                  <td><div className="flex items-center gap-3"><Avatar name={c.name} /><div><Link to={c.id} onClick={(e) => e.stopPropagation()} className="font-medium hover:text-accent">{c.name}</Link><span className="block text-muted">{c.email}</span></div></div></td>
                  <td className="tnum whitespace-nowrap">{c.phone ?? '–'}</td><td>{s?.plan.name ?? '–'}</td>
                  <td className="tnum whitespace-nowrap">{s ? `${brl(s.amount_cents)}${perCycle(s.cycle)}` : '–'}</td><td className="tnum">{date(c.created_at)}</td>
                  <td>{c.status === 'suspended' ? <Badge label="Conta suspensa" tone="bad" /> : <Badge {...payment(s)} />}</td>
                  <td>{p ? <Badge {...PROJECT_STATUS[p.status]} /> : '–'}</td>
                </tr>
              )
            })}
          </Table></Card>
        )
      }}</Load>
      {creating && <ClientForm onClose={() => setCreating(false)} onCreated={(id) => navigate(id)} />}
    </>
  )
}

export function ClientForm({ client, initial = client, onClose, onCreated }: {
  client?: Client; initial?: Partial<Pick<Client, 'name' | 'email' | 'phone' | 'company' | 'document'>>; onClose: () => void; onCreated?: (id: string) => unknown
}) {
  const { run, busy } = useAction()
  const toast = useToast()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const credit = v.credit ? parseBrl(v.credit) : 0
    if (credit === null) return toast('Confira o crédito. Use o formato 50,00.', true)
    const row = { name: v.name, company: v.company || null, phone: v.phone || null, document: v.document || null, ...(v.email ? { email: v.email.toLowerCase() } : {}) }
    const ok = await run(async () => {
      if (client) await must(supabase.from('clients').update({ ...row, credit_cents: credit }).eq('id', client.id))
      else await onCreated?.((await must(supabase.from('clients').insert(row).select('id').single()))!.id)
    }, client ? 'Cliente atualizado.' : 'Cliente cadastrado.')
    if (ok) onClose()
  }
  return (
    <Modal title={client ? 'Editar cliente' : 'Novo cliente'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome" name="name" required maxLength={120} defaultValue={initial?.name} />
        <Input label="E-mail" name="email" type="email" required maxLength={254} defaultValue={initial?.email} disabled={Boolean(client?.profile_id)}
          hint={client?.profile_id ? 'É o e-mail de acesso do cliente e não pode ser trocado por aqui.' : 'Quando a pessoa criar a conta com este e-mail, o acesso é vinculado a este cadastro.'} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Telefone" name="phone" type="tel" maxLength={30} defaultValue={initial?.phone ?? ''} optional />
          <Input label="CPF ou CNPJ" name="document" maxLength={20} defaultValue={initial?.document ?? ''} optional />
        </div>
        <Input label="Empresa" name="company" maxLength={160} defaultValue={initial?.company ?? ''} optional />
        {client && <Input label="Crédito (R$)" name="credit" inputMode="decimal" defaultValue={centsToInput(client.credit_cents)} hint="Descontado sozinho na próxima fatura por Pix. Vem das indicações, e você pode ajustar." />}
        <FormActions busy={busy} submit={client ? 'Salvar' : 'Cadastrar'} onCancel={onClose} />
      </form>
    </Modal>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const { run, busy } = useAction()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'edit' | 'suspend' | 'delete' | 'project' | 'subscription' | null>(null)
  const close = () => setDialog(null)
  const q = useQuery({
    queryKey: ['client', id],
    queryFn: () => fetchAs<Row & { invoices: Invoice[]; support_tickets: Ticket[]; contract_acceptances: Acceptance[] } | null>(supabase.from('clients').select('*, subscriptions(*, plan:plans(name)), projects(*), invoices(*), support_tickets(*), contract_acceptances(*)').eq('id', id!)
      .maybeSingle()),
  })
  usePageTitle(q.data?.name ?? 'Cliente')
  return (
    <>
      <BackLink to="/admin/clientes">Clientes</BackLink>
      <Load query={q}>{(c) => {
        if (!c) return <Card><Empty title="Cliente não encontrado" /></Card>
        const s = live(c.subscriptions)
        const wa = whatsappLink(c.phone)
        const suspended = c.status === 'suspended'
        const invoices = [...c.invoices].sort((a, b) => b.number - a.number)
        return (
          <>
            <PageHeader title={c.name} description={c.company}>
              {wa && <ExternalButton icon={MessageCircle} href={wa}>WhatsApp</ExternalButton>}
              <Button variant="secondary" onClick={() => setDialog('edit')}>Editar</Button>
              <Button variant={suspended ? 'secondary' : 'danger'} onClick={() => setDialog('suspend')}>{suspended ? 'Reativar conta' : 'Suspender'}</Button>
            </PageHeader>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Panel title="Dados" action={suspended && <Badge label="Conta suspensa" tone="bad" />}><Details rows={[
                ['E-mail', c.email], ['Telefone', c.phone], ['CPF ou CNPJ', c.document], ['Cadastro', date(c.created_at)], ['Código de indicação', c.referral_code], ['Crédito', brl(c.credit_cents)],
                ['Acesso ao painel', c.profile_id ? 'Conta criada' : 'Ainda não criou a conta'],
              ]} /></Panel>
              <Panel title="Assinatura" action={s ? <Link to={`/admin/assinaturas?busca=${encodeURIComponent(c.email)}`} className="text-sm font-medium text-accent hover:underline">Gerenciar</Link>
                : <Button size="sm" variant="secondary" onClick={() => setDialog('subscription')}>Criar assinatura</Button>}>
                {s ? <Details rows={[
                  ['Plano', s.plan.name], ['Valor', `${brl(s.amount_cents)}${perCycle(s.cycle)}`], ['Situação', <Badge key="b" {...SUBSCRIPTION_STATUS[s.status]} />], ['Início', date(s.started_at)],
                ]} /> : <p className="text-body">Este cliente não tem assinatura em vigor.</p>}
              </Panel>
              <Panel title="Projetos" flush action={<Button size="sm" variant="secondary" onClick={() => setDialog('project')}>Novo projeto</Button>}>
                <Table head={['Projeto', 'Etapa', 'Entrega']} empty={<Empty title="Nenhum projeto" />}>
                  {c.projects.map((p) => <tr key={p.id}><td><Link to={`/admin/projetos/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link></td><td><Badge {...PROJECT_STATUS[p.status]} /></td><td className="tnum">{date(p.due_date)}</td></tr>)}
                </Table>
              </Panel>
              <Panel title="Conversas" flush>
                <Table head={['Assunto', 'Situação']} empty={<Empty title="Nenhuma conversa" />}>
                  {c.support_tickets.map((t) => <tr key={t.id}><td><Link to={`/admin/suporte/${t.id}`} className="font-medium hover:text-accent">{t.subject}</Link></td><td><Badge {...TICKET_STATUS[t.status]} /></td></tr>)}
                </Table>
              </Panel>
              {c.contract_acceptances.length > 0 && <Panel title="Contrato" className="lg:col-span-2"><Acceptances list={c.contract_acceptances} /></Panel>}
              <Panel title="Faturas" flush className="lg:col-span-2">
                <Table head={['Fatura', 'Descrição', 'Vencimento', 'Valor', 'Situação']} empty={<Empty title="Nenhuma fatura" />}>
                  {invoices.map((i) => <tr key={i.id}><td className="tnum">#{i.number}</td><td>{i.description}</td><td className="tnum">{date(i.due_date)}</td><td className="tnum">{brl(i.amount_cents)}</td><td><Badge {...INVOICE_STATUS[i.status]} /></td></tr>)}
                </Table>
              </Panel>
            </div>
            {!c.subscriptions.length && !c.projects.length && !c.profile_id && <button type="button" onClick={() => setDialog('delete')} className="mt-6 text-sm text-muted underline hover:text-bad">Excluir cadastro</button>}
            {dialog === 'edit' && <ClientForm client={c} onClose={close} />}
            {dialog === 'project' && <NewProject clientId={c.id} onClose={close} />}
            {dialog === 'subscription' && <NewSubscription clientId={c.id} onClose={close} />}
            {dialog === 'suspend' && (
              <Confirm title={suspended ? 'Reativar conta' : 'Suspender conta'} action={suspended ? 'Reativar' : 'Suspender'} danger={!suspended} busy={busy} onClose={close}
                onConfirm={async () => { if (await run(() => must(supabase.from('clients').update({ status: suspended ? 'active' : 'suspended' }).eq('id', c.id)), suspended ? 'Conta reativada.' : 'Conta suspensa.')) close() }}>
                {suspended ? 'O cliente volta a enviar briefing, arquivos e solicitações.' : 'O cliente continua vendo os próprios dados e falando com o suporte, mas não envia briefing, arquivos nem solicitações. A cobrança não muda: para pausá-la, suspenda a assinatura.'}
              </Confirm>
            )}
            {dialog === 'delete' && (
              <Confirm title="Excluir cadastro" action="Excluir" busy={busy} onClose={close}
                onConfirm={() => run(async () => { await must(supabase.from('clients').delete().eq('id', c.id)); navigate('/admin/clientes') }, 'Cadastro excluído.')}>
                O cadastro de {c.name} será apagado. Esta ação não pode ser desfeita.
              </Confirm>
            )}
          </>
        )
      }}</Load>
    </>
  )
}
