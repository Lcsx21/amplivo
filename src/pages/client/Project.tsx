import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Globe, PencilLine, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AttachmentNote, CopyButton, FileList, Steps, Timeline, UploadButton } from '../../components/Shared'
import { Badge, Button, ButtonLink, Card, Confirm, Details, Empty, ExternalButton, FormActions, Input, Modal, PageHeader, Panel, Textarea, cx, formValues } from '../../components/ui'
import { useAction, useAuth, usePageTitle } from '../../lib/context'
import { date, dateLong } from '../../lib/format'
import { REQUEST_STATUS } from '../../lib/labels'
import { must, supabase, uploadProjectFile } from '../../lib/supabase'
import { WithProject, type MyProject } from './ClientArea'

export function ProjectPage() {
  usePageTitle('Meu projeto')
  return <WithProject>{(p) => <ProjectView p={p} />}</WithProject>
}

function ProjectView({ p }: { p: MyProject }) {
  const { run, busy } = useAction()
  const [confirming, setConfirming] = useState(false)
  const shared = p.files.filter((f) => !f.change_request_id && f.kind === 'attachment')
  const toApprove = p.status === 'awaiting_approval'
  return (
    <>
      <PageHeader title={p.name} description={p.due_date && p.status !== 'published' ? `Entrega estimada para ${dateLong(p.due_date)}` : undefined}>
        {p.preview_url && p.status !== 'published' && <ExternalButton icon={ArrowUpRight} href={p.preview_url}>Ver prévia</ExternalButton>}
        {p.published_url && <ExternalButton variant="primary" icon={ArrowUpRight} href={p.published_url}>Abrir site</ExternalButton>}
      </PageHeader>
      <div className="space-y-6">
        {toApprove && (
          <Card className="flex flex-wrap items-center justify-between gap-5 border-transparent! bg-tint-2! p-6 sm:p-8">
            {p.approved_at ? (
              <div><h2 className="display text-[28px]">Site aprovado</h2><p className="mt-1 text-body">Você aprovou em {date(p.approved_at)}. Nossa equipe está cuidando da publicação.</p></div>
            ) : (
              <>
                <div><h2 className="display text-[28px]">A prévia está pronta para a sua aprovação</h2><p className="mt-1 text-body">Confira no computador e no celular. Se algo precisar mudar, peça um ajuste antes de aprovar.</p></div>
                <div className="flex flex-wrap gap-2">
                  <ButtonLink to="/app/alteracoes" variant="secondary">Pedir ajuste</ButtonLink>
                  <Button onClick={() => setConfirming(true)}>Aprovar site</Button>
                </div>
              </>
            )}
          </Card>
        )}
        <Panel title="Andamento"><Steps status={p.status} /></Panel>
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Panel title="Atualizações"><Timeline updates={p.updates} /></Panel>
          <Panel title="Arquivos do projeto">
            {shared.length ? <FileList files={shared} /> : <p className="text-body">Arquivos enviados pela equipe aparecem aqui.</p>}
          </Panel>
        </div>
      </div>
      {confirming && (
        <Confirm title="Aprovar o site" action="Aprovar" danger={false} busy={busy} onClose={() => setConfirming(false)}
          onConfirm={async () => { if (await run(() => must(supabase.rpc('approve_project', { p_project: p.id })), 'Site aprovado. Vamos publicar.')) setConfirming(false) }}>
          Com a aprovação, nossa equipe publica o site como está na prévia. Depois disso, mudanças entram como solicitações de alteração.
        </Confirm>
      )}
    </>
  )
}

export function Requests() {
  usePageTitle('Alterações')
  return <WithProject>{(p) => <RequestsView key={p.id} p={p} />}</WithProject>
}

function RequestsView({ p }: { p: MyProject }) {
  const [creating, setCreating] = useState(false)
  const { run, busy } = useAction()
  const { user, client } = useAuth()
  const usage = useQuery({ queryKey: ['request-usage'], queryFn: async () => (await must(supabase.rpc('my_request_usage'))) as { limit: number | null; used: number } })
  const limit = usage.data?.limit, used = usage.data?.used ?? 0
  const full = limit != null && used >= limit
  const locked = client?.status !== 'active'
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const files = new FormData(e.currentTarget).getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
    const done = await run(async () => {
      const r = (await must(supabase.from('change_requests').insert({ project_id: p.id, title: v.title, description: v.description }).select('id').single()))!
      setCreating(false)
      for (const file of files) await uploadProjectFile({ projectId: p.id, userId: user!.id, file, requestId: r.id })
    }, 'Solicitação enviada.')
    if (done) setCreating(false)
  }
  return (
    <>
      <PageHeader title="Alterações" description="Peça mudanças no site e acompanhe cada pedido.">
        <Button icon={Plus} disabled={locked || full} onClick={() => setCreating(true)}>Nova solicitação</Button>
      </PageHeader>
      {limit != null && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-5">
          <div><p className="font-semibold">{full ? 'Você usou todas as alterações deste mês' : `${used} de ${limit} ${limit === 1 ? 'alteração usada' : 'alterações usadas'} neste mês`}</p>
            <p className="text-body">O contador zera no dia 1º. Pedidos não atendidos não contam.</p></div>
          {limit <= 12 && <div aria-hidden className="flex h-12 items-end gap-1.5">{Array.from({ length: limit }, (_, i) => <span key={i} className={cx('w-4 rounded-sm', i < used ? 'bg-accent' : 'bg-tint-2')} style={{ height: `${40 + (60 * (i + 1)) / limit}%` }} />)}</div>}
        </Card>
      )}
      {p.requests.length === 0 ? (
        <Card><Empty icon={PencilLine} title="Nenhuma solicitação ainda">Quer trocar um texto, uma foto ou uma seção? Descreva aqui e nossa equipe cuida.</Empty></Card>
      ) : (
        <ul className="space-y-4">
          {p.requests.map((r) => {
            const files = p.files.filter((f) => f.change_request_id === r.id)
            return (
              <li key={r.id}><Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><h2 className="text-[17px]">{r.title}</h2><p className="mt-1 flex gap-3 text-[13px] text-muted">Enviada em {date(r.created_at)}{r.resolved_at && ` · Finalizada em ${date(r.resolved_at)}`}<AttachmentNote count={files.length} /></p></div>
                  <Badge {...REQUEST_STATUS[r.status]} />
                </div>
                <p className="mt-3 break-words whitespace-pre-line text-body">{r.description}</p>
                {r.admin_response && <div className="mt-4 rounded-md bg-surface p-4"><p className="text-[13px] font-medium">Resposta da equipe</p><p className="mt-1 break-words whitespace-pre-line text-body">{r.admin_response}</p></div>}
                {files.length > 0 && <div className="mt-3 border-t border-line pt-2"><FileList files={files} /></div>}
                {!locked && ['open', 'in_progress'].includes(r.status) && <div className="mt-3"><UploadButton projectId={p.id} requestId={r.id} label="Anexar arquivos" /></div>}
              </Card></li>
            )
          })}
        </ul>
      )}
      {creating && (
        <Modal title="Nova solicitação" onClose={() => setCreating(false)}>
          <form onSubmit={submit} className="space-y-4">
            <Input label="O que você quer mudar?" name="title" required minLength={3} maxLength={160} placeholder="Trocar a foto da página inicial" />
            <Textarea label="Descreva a alteração" name="description" required minLength={5} maxLength={5000} rows={6} hint="Diga em que página fica, como está hoje e como deve ficar." />
            <div>
              <label htmlFor="files" className="mb-1.5 block text-sm font-medium">Imagens ou arquivos <span className="font-normal text-muted">(opcional)</span></label>
              <input id="files" name="files" type="file" multiple accept="image/*,.pdf,.doc,.docx,.txt,.zip" className="w-full text-sm text-body file:mr-3 file:h-9 file:rounded-md file:border file:border-line file:bg-card file:px-3 file:font-medium file:text-ink" />
              <p className="mt-1.5 text-[13px] text-muted">Até 25 MB por arquivo.</p>
            </div>
            <FormActions busy={busy} submit="Enviar solicitação" onCancel={() => setCreating(false)} />
          </form>
        </Modal>
      )}
    </>
  )
}

export function Site() {
  usePageTitle('Meu site')
  return <WithProject>{(p) => {
    const url = p.published_url ?? p.preview_url
    const live = Boolean(p.published_url)
    return (
      <>
        <PageHeader title="Meu site" description={live ? 'Seu site está publicado.' : url ? 'Esta é a prévia. O endereço definitivo aparece aqui depois da publicação.' : undefined}>
          {url && <><CopyButton text={url} /><ExternalButton variant="primary" icon={ArrowUpRight} href={url}>{live ? 'Abrir site' : 'Abrir prévia'}</ExternalButton></>}
        </PageHeader>
        {!url ? (
          <Card><Empty icon={Globe} title="Seu site ainda está em produção">Assim que houver uma prévia, você poderá visualizar por aqui.</Empty></Card>
        ) : (
          <div className="space-y-6">
            <Card className="overflow-hidden">
              <div className="flex h-10 items-center gap-3 border-b border-line px-4 text-[13px] text-muted"><Globe className="size-3.5" aria-hidden /><span className="truncate">{url}</span></div>
              <iframe key={url} src={url} title={`Visualização de ${p.name}`} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" loading="lazy" className="h-[65vh] w-full bg-surface" />
              <p className="border-t border-line px-4 py-2.5 text-[13px] text-muted">Alguns sites não permitem esta visualização. Se aparecer em branco, use o botão para abrir.</p>
            </Card>
            <Panel title="Domínio e hospedagem"><Details rows={[
              ['Domínio', p.domain], ['Domínio vence em', p.domain_expires_on && date(p.domain_expires_on)], ['Situação do domínio', p.domain_status], ['Hospedagem', p.hosting_status],
              ['Publicado em', p.published_at ? date(p.published_at) : 'Ainda não publicado'],
            ]} /></Panel>
          </div>
        )}
      </>
    )
  }}</WithProject>
}
