import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Columns3, FolderKanban, ListChecks, MessageSquare, Plus, Rows3 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { BackLink } from '../../components/Shell'
import { FileList, Timeline, UploadButton } from '../../components/Shared'
import { Avatar, Badge, Button, Card, Checkbox, Confirm, Empty, ExternalButton, ButtonLink, FormActions, Input, Load, MiniSelect, Modal, PageHeader, Panel, SearchInput, Select, Table, Textarea, cx, formValues } from '../../components/ui'
import { Checklist, Measuring, PreviewPanel } from './ProjectExtras'
import { useImage } from '../../components/Preview'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { date, dateTime, matches, normalizeUrl, today } from '../../lib/format'
import { FILE_KIND, PROJECT_STATUS, PROJECT_STEPS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Briefing, ChangeRequest, Client, PreviewComment, Project, ProjectFile, ProjectStatus, ProjectUpdate, Task } from '../../lib/types'

type Row = Project & { client: Pick<Client, 'id' | 'name' | 'company'> }
type Listed = Row & { tasks: Pick<Task, 'done_at'>[]; comments: Pick<PreviewComment, 'resolved_at' | 'from_admin'>[]; files: Pick<ProjectFile, 'kind' | 'storage_path' | 'created_at'>[] }
const isLate = (p: Project) => p.status !== 'published' && Boolean(p.due_date) && p.due_date! < today()

function useMoveProject() {
  const { run, busy } = useAction()
  const toast = useToast()
  const move = (p: Project, status: ProjectStatus) => {
    if (p.status === status) return
    if (status === 'published' && !p.published_url) return toast('Para publicar, abra o projeto e informe o link definitivo.', true)
    if (status === 'awaiting_approval' && !p.preview_url) return toast('Para pedir a aprovação, abra o projeto e informe o link da prévia.', true)
    void run(() => must(supabase.from('projects').update({ status }).eq('id', p.id)), `${PROJECT_STATUS[status].label}. O cliente foi avisado.`)
  }
  return { move, busy }
}

export function Projects() {
  usePageTitle('Projetos')
  const [params, setParams] = useSearchParams()
  const stage = params.get('etapa') ?? ''
  const [view, setView] = useState<'kanban' | 'table'>(() => (localStorage.getItem('projects-view') === 'table' ? 'table' : 'kanban'))
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const { move, busy } = useMoveProject()
  const q = useQuery({
    queryKey: ['projects'],
    queryFn: () => fetchAs<Listed[]>(supabase.from('projects').select('*, client:clients(id, name, company), tasks:project_tasks(done_at), comments:preview_comments(resolved_at, from_admin), files:project_files(kind, storage_path, created_at)').order('created_at', { ascending: false })),
  })
  const pick = (v: typeof view) => { setView(v); localStorage.setItem('projects-view', v) }
  const stepSelect = (p: Row) => (
    <MiniSelect label={`Etapa de ${p.name}`} value={p.status} disabled={busy} onClick={(e) => e.stopPropagation()} onChange={(e) => move(p, e.target.value as ProjectStatus)} className="h-8! max-w-full text-[13px]">
      {PROJECT_STEPS.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>)}
    </MiniSelect>
  )
  const due = (p: Row) => p.due_date && <span className={cx('tnum', isLate(p) ? 'font-medium text-bad' : 'text-muted')}>{isLate(p) ? `Atrasado desde ${date(p.due_date)}` : `Entrega ${date(p.due_date)}`}</span>

  return (
    <>
      <PageHeader title="Projetos"><Button icon={Plus} onClick={() => setCreating(true)}>Novo projeto</Button></PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Buscar por projeto ou cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
        <MiniSelect label="Filtrar por etapa" value={stage} onChange={(e) => setParams(e.target.value ? { etapa: e.target.value } : {}, { replace: true })}>
          <option value="">Todas as etapas</option>{PROJECT_STEPS.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>)}
        </MiniSelect>
        <div role="group" aria-label="Visualização" className="ml-auto flex rounded-md border border-line bg-card p-0.5">
          {([['kanban', Columns3, 'Kanban'], ['table', Rows3, 'Tabela']] as const).map(([v, Icon, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => pick(v)} className={cx('flex h-8 items-center gap-1.5 rounded-[4px] px-3 text-sm font-medium', view === v ? 'bg-ink/6' : 'text-muted hover:text-ink')}><Icon className="size-4" aria-hidden />{label}</button>
          ))}
        </div>
      </div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((p) => matches(search, p.name, p.client.name, p.client.company) && (!stage || p.status === stage))
        if (!list.length) return <Card><Empty icon={FolderKanban} title={rows!.length ? 'Nenhum projeto encontrado' : 'Nenhum projeto ainda'}>{rows!.length ? 'Tente outra busca ou etapa.' : 'Um projeto é aberto automaticamente a cada nova assinatura. Você também pode criar um manualmente.'}</Empty></Card>
        if (view === 'table') return (
          <Card><Table head={['Projeto', 'Cliente', 'Etapa', 'Entrega']} empty={null}>
            {list.map((p) => <tr key={p.id}><td><Link to={p.id} className="font-medium hover:text-accent">{p.name}</Link></td><td>{p.client.name}</td><td>{stepSelect(p)}</td><td>{due(p) || '–'}</td></tr>)}
          </Table></Card>
        )
        return (
          <div className="-mx-4 overflow-x-auto px-4 pb-4 lg:-mx-8 lg:px-8">
            <div className="flex gap-3">
              {PROJECT_STEPS.filter((s) => !stage || s === stage).map((s) => <Column key={s} status={s} onDropId={(id) => { const p = rows!.find((x) => x.id === id); if (p) move(p, s) }}>
                {list.filter((p) => p.status === s).map((p) => (
                  <article key={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move' }} className="cursor-grab rounded-md bg-card p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop active:cursor-grabbing">
                    <Thumb p={p} />
                    <Link to={p.id} className="block font-medium break-words hover:text-accent">{p.name}</Link>
                    <p className="mt-2 flex items-center gap-2 text-[13px] text-muted"><Avatar name={p.client.name} className="size-6! text-[10px]!" />{p.client.name}</p>
                    {p.status === 'awaiting_approval' && p.approved_at && <p className="mt-2 text-[13px] font-medium text-good">Aprovado pelo cliente</p>}
                    {p.due_date && <p className="mt-2 text-[13px]">{due(p)}</p>}
                    <Signals p={p} />
                    <div className="mt-3">{stepSelect(p)}</div>
                  </article>
                ))}
              </Column>)}
            </div>
          </div>
        )
      }}</Load>
      {creating && <NewProject onClose={() => setCreating(false)} />}
    </>
  )
}

/** Tela mais recente enviada para o cliente, para reconhecer o projeto de relance. */
function Thumb({ p }: { p: Listed }) {
  const path = p.files.filter((f) => f.kind === 'preview').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.storage_path
  return path ? <ThumbImage path={path} /> : null
}
function ThumbImage({ path }: { path: string }) {
  const { data } = useImage(path)
  return <div className="-mx-4 -mt-4 mb-3 aspect-[16/9] overflow-hidden rounded-t-md border-b border-line bg-surface">{data && <img src={data} alt="" draggable={false} loading="lazy" className="size-full object-cover object-top" />}</div>
}

/** Progresso das tarefas e comentários da prévia que ainda esperam a equipe. */
function Signals({ p }: { p: Listed }) {
  const open = p.comments.filter((c) => !c.resolved_at && !c.from_admin).length
  if (!p.tasks.length && !open) return null
  return (
    <p className="tnum mt-2.5 flex gap-4 text-[13px] text-muted">
      {p.tasks.length > 0 && <span className="flex items-center gap-1.5" title="Tarefas concluídas"><ListChecks className="size-3.5" aria-label="Tarefas" />{p.tasks.filter((t) => t.done_at).length}/{p.tasks.length}</span>}
      {open > 0 && <span className="flex items-center gap-1.5 font-medium text-accent" title="Comentários na prévia sem resolver"><MessageSquare className="size-3.5" aria-label="Comentários" />{open}</span>}
    </p>
  )
}

function Column({ status, children, onDropId }: { status: ProjectStatus; children: React.ReactNode[]; onDropId: (id: string) => void }) {
  const [over, setOver] = useState(false)
  return (
    <section aria-label={PROJECT_STATUS[status].label} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDropId(e.dataTransfer.getData('text/plain')) }}
      className={cx('flex min-h-[420px] w-64 shrink-0 flex-col rounded-lg p-2.5 ring-inset transition-colors', over ? 'bg-tint-2 ring-2 ring-accent' : 'bg-ink/[0.045]')}>
      <h2 className="flex items-center justify-between px-1.5 pt-1 pb-3 text-sm tracking-normal">{PROJECT_STATUS[status].label}<span className={cx('tnum min-w-6 rounded-full px-1.5 text-center text-xs leading-6', children.length ? 'bg-accent text-on-accent' : 'bg-ink/6 text-muted')}>{children.length}</span></h2>
      <div className="space-y-2">{children}</div>
      {!children.length && <p className="grid flex-1 place-items-center px-6 text-center text-[13px] text-muted">Arraste um projeto para cá</p>}
    </section>
  )
}

export function NewProject({ clientId, onClose }: { clientId?: string; onClose: () => void }) {
  const { run, busy } = useAction()
  const navigate = useNavigate()
  const clients = useQuery({ queryKey: ['client-options'], enabled: !clientId, queryFn: () => must(supabase.from('clients').select('id, name, email').order('name')) })
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    await run(async () => {
      const p = (await must(supabase.from('projects').insert({ client_id: clientId ?? v.client_id, name: v.name, due_date: v.due_date || null }).select('id').single()))!
      navigate(`/admin/projetos/${p.id}`)
    }, 'Projeto criado.')
  }
  return (
    <Modal title="Novo projeto" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!clientId && <Select label="Cliente" name="client_id" required defaultValue="" hint={clients.data?.length === 0 ? 'Cadastre um cliente primeiro.' : undefined}>
          <option value="" disabled>Selecione</option>{clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
        </Select>}
        <Input label="Nome do projeto" name="name" required maxLength={160} />
        <Input label="Data estimada de entrega" name="due_date" type="date" optional />
        <FormActions busy={busy} submit="Criar projeto" onCancel={onClose} />
      </form>
    </Modal>
  )
}

const BRIEFING_FIELDS: [keyof Briefing, string][] = [
  ['contact_name', 'Contato'], ['company', 'Empresa'], ['segment', 'Segmento'], ['about', 'Descrição'], ['offerings', 'Serviços ou produtos'],
  ['visual_style', 'Estilo visual'], ['colors', 'Cores'], ['reference_sites', 'Referências'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'],
  ['email', 'E-mail'], ['address', 'Endereço'], ['content_notes', 'Textos'], ['extra', 'Informações adicionais'],
]
type Full = Row & { tasks: Task[]; comments: PreviewComment[]; briefing: Briefing; updates: ProjectUpdate[]; files: ProjectFile[]; requests: ChangeRequest[]; notes: { id: string; body: string; created_at: string }[] }

export function ProjectDetail() {
  const { id } = useParams()
  const q = useQuery({
    queryKey: ['project', id],
    queryFn: () => fetchAs<Full | null>(supabase.from('projects')
      .select('*, client:clients(id, name, company), briefing:project_briefings(*), updates:project_updates(*), files:project_files(*), requests:change_requests(*), notes:project_notes(*), tasks:project_tasks(*), comments:preview_comments(*)')
      .eq('id', id!).maybeSingle()),
  })
  usePageTitle(q.data?.name ?? 'Projeto')
  return <><BackLink to="/admin/projetos">Projetos</BackLink><Load query={q}>{(p) => (p ? <Detail key={p.id} p={p} /> : <Card><Empty title="Projeto não encontrado" /></Card>)}</Load></>
}

function Detail({ p }: { p: Full }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'reopen' | 'delete' | null>(null)
  const [visible, setVisible] = useState(true)
  const newest = <T extends { created_at: string }>(l: T[]) => [...l].sort((a, b) => b.created_at.localeCompare(a.created_at))

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const patch = {
      name: v.name, status: v.status as ProjectStatus, due_date: v.due_date || null, preview_url: normalizeUrl(v.preview_url), published_url: normalizeUrl(v.published_url),
      domain: v.domain || null, domain_expires_on: v.domain_expires_on || null, domain_status: v.domain_status || null, hosting_status: v.hosting_status || null,
    }
    if (patch.status === 'published' && !patch.published_url) return toast('Informe o link definitivo para publicar.', true)
    if (patch.status === 'awaiting_approval' && !patch.preview_url) return toast('Informe o link da prévia para pedir a aprovação.', true)
    void run(() => must(supabase.from('projects').update(patch).eq('id', p.id)), patch.status !== p.status ? 'Projeto salvo. O cliente foi avisado da nova etapa.' : 'Projeto salvo.')
  }
  const addNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    if (await run(() => must(supabase.from('project_notes').insert({ project_id: p.id, body: formValues(form).body })), 'Observação salva.')) form.reset()
  }
  const sendUpdate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = formValues(form)
    if (await run(() => must(supabase.rpc('post_project_update', { p_project: p.id, p_title: v.title, p_body: v.body })), 'Atualização enviada ao cliente.')) form.reset()
  }
  const answered = BRIEFING_FIELDS.filter(([k]) => p.briefing[k])

  return (
    <>
      <PageHeader title={p.name} description={<Link to={`/admin/clientes/${p.client.id}`} className="hover:text-accent">{p.client.name}</Link>}>
        {p.preview_url && <ExternalButton icon={ArrowUpRight} href={p.preview_url}>Prévia</ExternalButton>}
        {p.published_url && <ExternalButton icon={ArrowUpRight} href={p.published_url}>Site publicado</ExternalButton>}
        {p.status === 'published' && <ButtonLink variant="secondary" to={`/admin/portfolio?projeto=${p.id}`}>Adicionar ao portfólio</ButtonLink>}
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Panel title="Andamento" action={<Badge {...PROJECT_STATUS[p.status]} />}>
            {p.status === 'awaiting_approval' && <p className={cx('mb-5 rounded-md px-3 py-2.5 text-sm', p.approved_at ? 'bg-good/10 text-good' : 'bg-surface text-body')}>
              {p.approved_at ? `O cliente aprovou em ${dateTime(p.approved_at)}. Pode publicar.` : 'O cliente ainda não aprovou a prévia.'}</p>}
            <form key={`${p.status}${p.name}${p.published_url}${p.preview_url}${p.domain_expires_on}`} onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              <Input label="Nome do projeto" name="name" required maxLength={160} defaultValue={p.name} wrapClass="sm:col-span-2" />
              <Select label="Etapa" name="status" defaultValue={p.status}>{PROJECT_STEPS.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>)}</Select>
              <Input label="Prazo de entrega" name="due_date" type="date" defaultValue={p.due_date ?? ''} />
              <Input label="Link da prévia" name="preview_url" placeholder="previa.exemplo.com" defaultValue={p.preview_url ?? ''} />
              <Input label="Link definitivo" name="published_url" placeholder="www.cliente.com.br" defaultValue={p.published_url ?? ''} />
              <Input label="Domínio" name="domain" maxLength={253} defaultValue={p.domain ?? ''} />
              <Input label="Domínio vence em" name="domain_expires_on" type="date" defaultValue={p.domain_expires_on ?? ''} hint="Avisamos 30, 7 e 1 dia antes." />
              <Input label="Situação do domínio" name="domain_status" maxLength={120} placeholder="Ex.: conectado" defaultValue={p.domain_status ?? ''} />
              <Input label="Situação da hospedagem" name="hosting_status" maxLength={120} placeholder="Ex.: ativa" defaultValue={p.hosting_status ?? ''} />
              <div className="flex items-end justify-end"><Button type="submit" busy={busy}>Salvar projeto</Button></div>
            </form>
          </Panel>
          <Checklist projectId={p.id} tasks={p.tasks} />
          <Panel title="Briefing" action={p.briefing.status === 'submitted'
            ? <div className="flex items-center gap-3"><Badge label={`Enviado em ${date(p.briefing.submitted_at)}`} tone="good" /><button type="button" onClick={() => setDialog('reopen')} className="text-sm text-muted underline hover:text-ink">Reabrir</button></div>
            : <Badge label="Ainda não enviado" tone="warn" />}>
            {answered.length ? (
              <dl className="space-y-4">{answered.map(([k, label]) => <div key={k}><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words whitespace-pre-line">{p.briefing[k]}</dd></div>)}</dl>
            ) : <p className="text-body">O cliente ainda não começou a preencher.</p>}
          </Panel>
          <Panel title="Arquivos">
            {(Object.keys(FILE_KIND) as (keyof typeof FILE_KIND)[]).map((k) => {
              const list = newest(p.files.filter((f) => f.kind === k))
              return list.length > 0 && <div key={k} className="mb-5"><p className="text-[13px] text-muted">{FILE_KIND[k]}</p><FileList admin files={list} canDelete={() => true} /></div>
            })}
            <div className="flex flex-wrap items-center gap-4"><UploadButton projectId={p.id} visible={visible} /><Checkbox label="Mostrar ao cliente" checked={visible} onChange={(e) => setVisible(e.target.checked)} /></div>
          </Panel>
          <Measuring p={p} />
        </div>
        <div className="min-w-0 space-y-6">
          <Panel title="Enviar atualização ao cliente">
            <form onSubmit={sendUpdate} className="space-y-4">
              <Input label="Título" name="title" required maxLength={160} />
              <Textarea label="Mensagem" name="body" maxLength={5000} rows={3} optional />
              <FormActions busy={busy} submit="Enviar" />
            </form>
          </Panel>
          <Panel title="Observações internas">
            <form onSubmit={addNote} className="space-y-3">
              <Textarea label="Nova observação" name="body" required maxLength={5000} rows={2} hint="Só administradores veem." />
              <FormActions busy={busy} submit="Salvar observação" />
            </form>
            {p.notes.length > 0 && <ul className="mt-5 space-y-4 border-t border-line pt-5">{newest(p.notes).map((n) => (
              <li key={n.id}><p className="break-words whitespace-pre-line">{n.body}</p><p className="text-[13px] text-muted">{dateTime(n.created_at)} · <button type="button" className="underline hover:text-bad" onClick={() => run(() => must(supabase.from('project_notes').delete().eq('id', n.id)), 'Observação excluída.')}>Excluir</button></p></li>
            ))}</ul>}
          </Panel>
          {p.requests.length > 0 && <Panel title="Solicitações" action={<Link to="/admin/solicitacoes" className="text-sm font-medium text-accent hover:underline">Responder</Link>}>
            <ul className="space-y-2">{newest(p.requests).map((r) => <li key={r.id} className="text-body">{r.title}</li>)}</ul>
          </Panel>}
          <Panel title="Histórico"><Timeline updates={newest(p.updates)} onDelete={(uid) => run(() => must(supabase.from('project_updates').delete().eq('id', uid)), 'Atualização excluída.')} /></Panel>
          <button type="button" onClick={() => setDialog('delete')} className="text-sm text-muted underline hover:text-bad">Excluir projeto</button>
        </div>
        <div className="min-w-0 lg:col-span-2"><PreviewPanel projectId={p.id} files={newest(p.files.filter((f) => f.kind === 'preview'))} comments={p.comments} /></div>
      </div>
      {dialog === 'reopen' && (
        <Confirm title="Reabrir o briefing" action="Reabrir" danger={false} busy={busy} onClose={() => setDialog(null)}
          onConfirm={async () => { if (await run(async () => {
            await must(supabase.from('project_briefings').update({ status: 'draft', submitted_at: null }).eq('project_id', p.id))
            await must(supabase.rpc('post_project_update', { p_project: p.id, p_title: 'Briefing reaberto', p_body: 'Você pode corrigir as respostas e enviar de novo.' }))
          }, 'Briefing reaberto. O cliente foi avisado.')) setDialog(null) }}>
          O cliente volta a editar as respostas e precisa enviar de novo. A etapa do projeto não muda.
        </Confirm>
      )}
      {dialog === 'delete' && (
        <Confirm title="Excluir projeto" action="Excluir definitivamente" busy={busy} onClose={() => setDialog(null)}
          onConfirm={() => run(async () => {
            if (p.files.length) await must(supabase.storage.from('project-files').remove(p.files.map((f) => f.storage_path)))
            await must(supabase.from('projects').delete().eq('id', p.id))
            navigate('/admin/projetos')
          }, 'Projeto excluído.')}>
          Briefing, arquivos, solicitações e histórico de {p.name} serão apagados. Esta ação não pode ser desfeita.
        </Confirm>
      )}
    </>
  )
}
