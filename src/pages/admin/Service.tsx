import { useQuery } from '@tanstack/react-query'
import { LifeBuoy, PencilLine } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { BackLink } from '../../components/Shell'
import { FileList, TicketThread } from '../../components/Shared'
import { Badge, Button, Card, Empty, Load, MiniSelect, PageHeader, SearchInput, Select, Table, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle } from '../../lib/context'
import { date, dateTime, matches } from '../../lib/format'
import { REQUEST_STATUS, TICKET_CATEGORY, TICKET_STATUS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { ChangeRequest, ProjectFile, Ticket } from '../../lib/types'

type RequestRow = ChangeRequest & { project: { id: string; name: string; client: { name: string } }; files: ProjectFile[] }

export function RequestsAdmin() {
  usePageTitle('Solicitações')
  const [filter, setFilter] = useState('pending')
  const q = useQuery({
    queryKey: ['requests'],
    queryFn: () => fetchAs<RequestRow[]>(supabase.from('change_requests').select('*, project:projects(id, name, client:clients(name)), files:project_files(*)').order('created_at', { ascending: false })),
  })
  return (
    <>
      <PageHeader title="Solicitações de alteração" />
      <div className="mb-4"><MiniSelect label="Filtrar por situação" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="pending">Pendentes</option><option value="">Todas</option>{Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </MiniSelect></div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((r) => !filter || (filter === 'pending' ? ['open', 'in_progress'].includes(r.status) : r.status === filter))
        if (!list.length) return <Card><Empty icon={PencilLine} title={filter === 'pending' ? 'Nada pendente' : 'Nenhuma solicitação encontrada'}>{filter === 'pending' ? 'Novos pedidos dos clientes aparecem aqui.' : undefined}</Empty></Card>
        return <ul className="space-y-4">{list.map((r) => <li key={r.id}><RequestCard r={r} /></li>)}</ul>
      }}</Load>
    </>
  )
}

function RequestCard({ r }: { r: RequestRow }) {
  const { run, busy } = useAction()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    void run(() => must(supabase.from('change_requests').update({ status: v.status, admin_response: v.response || null }).eq('id', r.id)), 'Solicitação atualizada. O cliente foi avisado.')
  }
  return (
    <Card className="grid gap-6 p-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-[17px]">{r.title}</h2><Badge {...REQUEST_STATUS[r.status]} /></div>
        <p className="mt-1 text-[13px] text-muted"><Link to={`/admin/projetos/${r.project.id}`} className="underline hover:text-ink">{r.project.name}</Link> · {r.project.client.name} · {date(r.created_at)}</p>
        <p className="mt-3 break-words whitespace-pre-line text-body">{r.description}</p>
        {r.files.length > 0 && <div className="mt-3 border-t border-line pt-2"><FileList files={r.files} /></div>}
      </div>
      <form key={r.status + r.admin_response} onSubmit={submit} className="space-y-3">
        <Select label="Situação" name="status" defaultValue={r.status}>{Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Textarea label="Resposta ao cliente" name="response" rows={3} maxLength={5000} defaultValue={r.admin_response ?? ''} optional />
        <div className="flex justify-end"><Button type="submit" size="sm" busy={busy}>Salvar</Button></div>
      </form>
    </Card>
  )
}

export function SupportAdmin() {
  usePageTitle('Suporte')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const q = useQuery({
    queryKey: ['tickets', 'admin'], refetchInterval: 60_000,
    queryFn: () => fetchAs<(Ticket & { client: { name: string; email: string } })[]>(supabase.from('support_tickets').select('*, client:clients(name, email)').order('last_message_at', { ascending: false })),
  })
  return (
    <>
      <PageHeader title="Chamados" description="Assuntos abertos pelos clientes, com histórico." />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Buscar por assunto ou cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
        <MiniSelect label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas as situações</option>{Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</MiniSelect>
        <MiniSelect label="Tipo" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TICKET_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</MiniSelect>
      </div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((t) => matches(search, t.subject, t.client.name, t.client.email) && (!status || t.status === status) && (!category || t.category === category))
        return (
          <Card><Table head={['Assunto', 'Cliente', 'Tipo', 'Última mensagem', 'Situação']} empty={<Empty icon={LifeBuoy} title={rows!.length ? 'Nenhuma conversa encontrada' : 'Nenhuma conversa ainda'} />}>
            {list.map((t) => <tr key={t.id}><td><Link to={t.id} className="font-medium hover:text-accent">{t.subject}</Link></td><td>{t.client.name}</td><td>{TICKET_CATEGORY[t.category]}</td><td className="tnum whitespace-nowrap">{dateTime(t.last_message_at)}</td><td><Badge {...TICKET_STATUS[t.status]} /></td></tr>)}
          </Table></Card>
        )
      }}</Load>
    </>
  )
}

export function TicketAdmin() {
  usePageTitle('Suporte')
  return <><BackLink to="/admin/suporte">Suporte</BackLink><TicketThread id={useParams().id!} admin /></>
}
