import { useQuery } from '@tanstack/react-query'
import { Check, Copy, Download, FileText, Paperclip, Trash2, Upload } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useAction, useAuth, useToast } from '../lib/context'
import { brl, dateTime, fileSize } from '../lib/format'
import { PROJECT_STATUS, PROJECT_STEPS, TICKET_CATEGORY, TICKET_STATUS } from '../lib/labels'
import { downloadProjectFile, fetchAs, must, supabase, uploadProjectFile } from '../lib/supabase'
import type { Client, PixCharge, ProjectFile, ProjectStatus, ProjectUpdate, Ticket } from '../lib/types'
import { Badge, Button, Card, Empty, Load, PageHeader, cx } from './ui'

export function Steps({ status }: { status: ProjectStatus }) {
  const current = PROJECT_STEPS.indexOf(status)
  return (
    <>
    <ol className="grid gap-y-0 sm:hidden">
      {PROJECT_STEPS.map((s, i) => {
        const done = i < current || status === 'published'
        return (
          <li key={s} aria-current={i === current ? 'step' : undefined} className="flex gap-3 sm:block">
            <div className="flex flex-col items-center sm:flex-row">
              <span className={cx('grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium',
                done ? 'border-accent bg-accent text-on-accent' : i === current ? 'border-2 border-accent text-accent' : 'border-line text-muted')}>
                {done ? <Check className="size-3.5" strokeWidth={3} aria-label="Concluída" /> : i + 1}
              </span>
              {i < PROJECT_STEPS.length - 1 && <span className={cx('min-h-4 w-px flex-1 sm:h-px sm:min-h-0 sm:w-auto', i < current ? 'bg-accent' : 'bg-line')} />}
            </div>
            <p className={cx('pb-4 text-[13px] leading-snug sm:mt-2.5 sm:pr-3 sm:pb-0', i === current ? 'font-medium text-ink' : 'text-muted')}>{PROJECT_STATUS[s].label}</p>
          </li>
        )
      })}
    </ol>
    {/* No computador, as etapas sobem como as barras da marca. */}
    <ol className="hidden grid-cols-6 gap-2 sm:grid">
      {PROJECT_STEPS.map((s, i) => {
        const done = i < current || status === 'published', now = i === current && !done
        return (
          <li key={s} aria-current={i === current ? 'step' : undefined} className="flex flex-col">
            <div className="flex h-32 items-end">
              <div className={cx('animate-grow flex w-full items-start justify-end rounded-md p-2 text-xs font-semibold',
                done ? 'bg-accent text-on-accent' : now ? 'bg-tint-2 text-accent ring-2 ring-accent ring-inset' : 'bg-ink/5 text-muted')}
                style={{ height: `${30 + i * 14}%`, animationDelay: `${i * 60}ms` }}>
                {done ? <Check className="size-4" strokeWidth={3} aria-label="Concluída" /> : i + 1}
              </div>
            </div>
            <p className={cx('mt-3 text-[13px] leading-snug', i === current ? 'font-semibold text-ink' : 'text-muted')}>{PROJECT_STATUS[s].label}</p>
          </li>
        )
      })}
    </ol>
    </>
  )
}

export function Timeline({ updates, onDelete }: { updates: ProjectUpdate[]; onDelete?: (id: string) => void }) {
  if (!updates.length) return <p className="text-body">Nenhuma atualização ainda.</p>
  return (
    <ol className="ml-1 border-l border-line">
      {updates.map((u) => (
        <li key={u.id} className="relative pb-5 pl-5 last:pb-0 before:absolute before:top-[7px] before:-left-[4.5px] before:size-2 before:rounded-full before:bg-ink/20 before:ring-4 before:ring-card first:before:bg-accent">
          <p className="flex items-start justify-between gap-3 font-medium">{u.title}
            {onDelete && <button type="button" onClick={() => onDelete(u.id)} aria-label={`Excluir atualização ${u.title}`} className="text-muted hover:text-bad"><Trash2 className="size-3.5" /></button>}
          </p>
          {u.body && <p className="break-words whitespace-pre-line text-body">{u.body}</p>}
          <time className="text-[13px] text-muted">{dateTime(u.created_at)}</time>
        </li>
      ))}
    </ol>
  )
}

const ACCEPT = '.png,.jpg,.jpeg,.webp,.avif,.gif,.svg,.pdf,.txt,.zip,.doc,.docx,.xls,.xlsx'
export function UploadButton({ projectId, kind, requestId, visible, label = 'Enviar arquivos', name, accept = ACCEPT }: {
  name?: string; accept?: string; projectId: string; kind?: string; requestId?: string; visible?: boolean; label?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const { user } = useAuth()
  const { run, busy } = useAction()
  return (
    <>
      <input ref={input} type="file" multiple accept={accept} className="hidden" aria-hidden tabIndex={-1} onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ''
        if (files.length) void run(async () => { for (const file of files) await uploadProjectFile({ projectId, userId: user!.id, file, kind, requestId, visible }) },
          files.length > 1 ? `${files.length} arquivos enviados.` : 'Arquivo enviado.')
      }} />
      <Button variant="secondary" size="sm" icon={Upload} busy={busy} aria-label={name} onClick={() => input.current?.click()}>{label}</Button>
    </>
  )
}

export function FileList({ files, canDelete, admin }: { files: ProjectFile[]; canDelete?: (f: ProjectFile) => boolean; admin?: boolean }) {
  const { run, busy } = useAction()
  return (
    <ul className="divide-y divide-line">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 py-2">
          <FileText className="size-4 shrink-0 text-muted" strokeWidth={1.5} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm">{f.name}<span className="text-muted"> · {fileSize(f.size_bytes)}</span></span>
          {admin && <button type="button" className="text-[13px] text-muted hover:text-ink" title="Clique para alternar"
            onClick={() => run(() => must(supabase.from('project_files').update({ visible_to_client: !f.visible_to_client }).eq('id', f.id)))}>
            {f.visible_to_client ? 'Visível ao cliente' : 'Só interno'}</button>}
          <button type="button" disabled={busy} aria-label={`Baixar ${f.name}`} onClick={() => run(() => downloadProjectFile(f))} className="p-1.5 text-muted hover:text-ink"><Download className="size-4" /></button>
          {canDelete?.(f) && <button type="button" disabled={busy} aria-label={`Excluir ${f.name}`} className="p-1.5 text-muted hover:text-bad"
            onClick={() => run(async () => {
              await must(supabase.storage.from('project-files').remove([f.storage_path]))
              await must(supabase.from('project_files').delete().eq('id', f.id))
            }, 'Arquivo excluído.')}><Trash2 className="size-4" /></button>}
        </li>
      ))}
    </ul>
  )
}

export function CopyButton({ text, label = 'Copiar link' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  const toast = useToast()
  return <Button variant="secondary" icon={done ? Check : Copy} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000) }
    catch { toast('Não foi possível copiar. Selecione o texto e copie manualmente.', true) }
  }}>{done ? 'Copiado' : label}</Button>
}

/** Mostra o QR Code e acompanha a fatura até o webhook confirmar o pagamento. */
export function PixPayment({ pix, onPaid }: { pix: PixCharge; onPaid: () => void }) {
  const { data: paid } = useQuery({
    queryKey: ['pix', pix.invoice_id],
    refetchInterval: (q) => (q.state.data ? false : 5000),
    queryFn: async () => (await must(supabase.from('invoices').select('status').eq('id', pix.invoice_id).single()))!.status === 'paid',
  })
  if (paid) return (
    <div className="text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-good/10 text-good"><Check className="size-6" /></span>
      <h3 className="mt-4 text-xl">Pagamento confirmado</h3>
      <p className="mt-1.5 text-body">Recebemos o seu Pix de {brl(pix.amount_cents)}.</p>
      <Button className="mt-6" onClick={onPaid}>Continuar</Button>
    </div>
  )
  return (
    <div className="text-center">
      <p className="text-2xl font-semibold tracking-tight">{brl(pix.amount_cents)}</p>
      <img src={`data:image/png;base64,${pix.image}`} alt="QR Code do Pix" className="mx-auto my-5 size-52 border border-line bg-white p-2" />
      <p className="text-body">Abra o app do seu banco e leia o QR Code, ou use o código copia e cola.</p>
      <textarea readOnly value={pix.code} rows={2} aria-label="Código Pix copia e cola" onFocus={(e) => e.target.select()} className="my-4 w-full resize-none rounded-md border border-line bg-surface p-3 font-mono text-xs break-all" />
      <CopyButton text={pix.code} label="Copiar código" />
      <p role="status" className="mt-5 text-[13px] text-muted">Aguardando a confirmação do pagamento. Esta tela atualiza sozinha.{pix.expires_at && ` Válido até ${dateTime(pix.expires_at)}.`}</p>
    </div>
  )
}

interface Message { id: string; from_admin: boolean; body: string; created_at: string }
export function TicketThread({ id, admin }: { id: string; admin: boolean }) {
  const { run, busy } = useAction()
  const fieldId = useId()
  const q = useQuery({
    queryKey: ['ticket', id], refetchInterval: 20_000,
    queryFn: async () => {
      const [ticket, messages] = await Promise.all([
        must(supabase.from('support_tickets').select('*, client:clients(id, name, email)').eq('id', id).maybeSingle<Ticket & { client: Client }>()),
        fetchAs<Message[]>(supabase.from('support_messages').select('id, from_admin, body, created_at').eq('ticket_id', id).order('created_at')),
      ])
      return { ticket, messages }
    },
  })
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const body = String(new FormData(form).get('body')).trim()
    if (body && await run(() => must(supabase.from('support_messages').insert({ ticket_id: id, body })))) form.reset()
  }
  return (
    <Load query={q}>{({ ticket, messages }) => !ticket ? <Card><Empty title="Conversa não encontrada" /></Card> : (
      <>
        <PageHeader title={ticket.subject} description={<span className="flex flex-wrap items-center gap-2">
          <Badge {...TICKET_STATUS[ticket.status]} />{TICKET_CATEGORY[ticket.category]}{admin && ` · ${ticket.client.name} (${ticket.client.email})`}</span>}>
          {admin && <Button variant="secondary" busy={busy} onClick={() => run(() => must(supabase.from('support_tickets').update({ status: ticket.status === 'closed' ? 'open' : 'closed' }).eq('id', id)), ticket.status === 'closed' ? 'Conversa reaberta.' : 'Conversa encerrada.')}>
            {ticket.status === 'closed' ? 'Reabrir' : 'Encerrar conversa'}</Button>}
        </PageHeader>
        <Card>
          <ol className="space-y-4 p-5">
            {messages!.map((m) => {
              const mine = m.from_admin === admin
              return (
                <li key={m.id} className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
                  <div className={cx('max-w-[min(85%,560px)] rounded-lg px-4 py-2.5 break-words whitespace-pre-line', mine ? 'bg-accent text-on-accent' : 'bg-surface')}>{m.body}</div>
                  <span className="mt-1 text-xs text-muted">{m.from_admin ? 'Equipe' : ticket.client.name} · {dateTime(m.created_at)}</span>
                </li>
              )
            })}
          </ol>
          <form onSubmit={send} className="border-t border-line p-4">
            <label htmlFor={fieldId} className="sr-only">Sua mensagem</label>
            <textarea id={fieldId} name="body" required maxLength={5000} rows={3} placeholder={ticket.status === 'closed' ? 'Escreva para reabrir esta conversa' : 'Escreva sua mensagem'} className="w-full resize-y rounded-md border border-line px-3 py-2.5 focus:border-accent focus:outline-none" />
            <div className="mt-2 flex justify-end"><Button type="submit" busy={busy}>Enviar</Button></div>
          </form>
        </Card>
      </>
    )}</Load>
  )
}

export const AttachmentNote = ({ count }: { count: number }) =>
  count ? <span className="inline-flex items-center gap-1 text-[13px] text-muted"><Paperclip className="size-3.5" aria-hidden />{count}</span> : null
