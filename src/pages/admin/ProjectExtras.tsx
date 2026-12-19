import { Pencil, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { PreviewBoard } from '../../components/Preview'
import { SiteResults } from '../../components/Results'
import { CopyButton, FileList, UploadButton } from '../../components/Shared'
import { Button, FormActions, Input, Modal, Panel, cx, formValues } from '../../components/ui'
import { useAction, useAuth } from '../../lib/context'
import { date, today } from '../../lib/format'
import { apiConfig, fetchAs, must, supabase } from '../../lib/supabase'
import type { PreviewComment, Project, ProjectFile, Task } from '../../lib/types'

// ------------------------------------------------------------------ tarefas
export function Checklist({ projectId, tasks }: { projectId: string; tasks: Task[] }) {
  const { run, busy } = useAction()
  const { profile } = useAuth()
  const [editing, setEditing] = useState<Task | null>(null)
  // Marca na hora; se o servidor recusar, volta.
  const [marked, setMarked] = useState<Record<string, boolean>>({})
  const isDone = (t: Task) => marked[t.id] ?? Boolean(t.done_at)
  const toggle = async (t: Task) => {
    const next = !isDone(t)
    setMarked((m) => ({ ...m, [t.id]: next }))
    if (!await run(() => must(supabase.from('project_tasks').update({ done_at: next ? new Date().toISOString() : null }).eq('id', t.id)))) setMarked((m) => ({ ...m, [t.id]: !next }))
  }
  const people = useId()
  const list = [...tasks].sort((a, b) => a.sort_order - b.sort_order)
  const done = list.filter(isDone).length
  const last = list.at(-1)?.sort_order ?? 0
  const names = [...new Set([profile?.full_name, ...list.map((t) => t.assignee)].filter(Boolean))]
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, v = formValues(form)
    if (await run(() => must(supabase.from('project_tasks').insert({ project_id: projectId, title: v.title, assignee: v.assignee, due_date: v.due_date || null, sort_order: last + 1 })))) {
      form.reset()
      form.querySelector('input')?.focus()
    }
  }
  const useTemplate = () => run(async () => {
    const rows = await fetchAs<{ title: string; sort_order: number }[]>(supabase.from('task_templates').select('*').order('sort_order'))
    if (rows!.length) await must(supabase.from('project_tasks').insert(rows!.map((r) => ({ project_id: projectId, title: r.title, sort_order: r.sort_order }))))
  }, 'Lista padrão aplicada.')

  return (
    <Panel title="Tarefas" action={list.length
      ? <div className="flex items-center gap-4"><span className="tnum text-sm font-medium">{done} de {list.length}</span>
        <button type="button" disabled={busy} className="text-[13px] text-muted underline hover:text-ink" title="Novos projetos poderão começar com estas tarefas"
          onClick={() => run(() => must(supabase.rpc('save_task_template', { p_titles: list.map((t) => t.title) })), 'Esta lista virou o padrão dos próximos projetos.')}>Salvar como lista padrão</button></div>
      : <Button size="sm" variant="secondary" busy={busy} onClick={useTemplate}>Usar lista padrão</Button>}>
      {list.length > 0 && <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-ink/6"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(done / list.length) * 100}%` }} /></div>}
      <ul className="divide-y divide-line">{list.map((t) => {
        const late = !isDone(t) && Boolean(t.due_date) && t.due_date! < today()
        return (
          <li key={t.id} className="flex items-start gap-3 py-2.5">
            <input type="checkbox" checked={isDone(t)} disabled={busy} aria-label={t.title} className="mt-1 size-4 accent-accent" onChange={() => toggle(t)} />
            <div className="min-w-0 flex-1">
              <p className={cx('break-words', isDone(t) && 'text-muted line-through')}>{t.title}</p>
              {(t.assignee || t.due_date) && <p className={cx('text-[13px]', late ? 'font-medium text-bad' : 'text-muted')}>{[t.assignee, t.due_date && (late ? `Atrasada desde ${date(t.due_date)}` : `Até ${date(t.due_date)}`)].filter(Boolean).join(' · ')}</p>}
            </div>
            <button type="button" aria-label={`Editar ${t.title}`} onClick={() => setEditing(t)} className="p-1.5 text-muted hover:text-ink"><Pencil className="size-4" /></button>
            <button type="button" aria-label={`Excluir ${t.title}`} disabled={busy} onClick={() => run(() => must(supabase.from('project_tasks').delete().eq('id', t.id)))} className="p-1.5 text-muted hover:text-bad"><Trash2 className="size-4" /></button>
          </li>
        )
      })}</ul>
      <datalist id={people}>{names.map((n) => <option key={n} value={n!} />)}</datalist>
      <form onSubmit={add} className={cx('grid items-end gap-3 sm:grid-cols-[2fr_1.2fr_1.1fr_auto]', list.length > 0 && 'mt-3 border-t border-line pt-4')}>
        <Input label="Nova tarefa" name="title" required maxLength={200} />
        <Input label="Responsável" name="assignee" maxLength={80} list={people} autoComplete="off" />
        <Input label="Prazo" name="due_date" type="date" />
        <Button type="submit" variant="secondary" busy={busy}>Adicionar</Button>
      </form>
      {editing && (
        <Modal title="Editar tarefa" onClose={() => setEditing(null)}>
          <form className="space-y-4" onSubmit={async (e) => {
            e.preventDefault()
            const v = formValues(e.currentTarget)
            if (await run(() => must(supabase.from('project_tasks').update({ title: v.title, assignee: v.assignee, due_date: v.due_date || null }).eq('id', editing.id)), 'Tarefa salva.')) setEditing(null)
          }}>
            <Input label="Tarefa" name="title" required maxLength={200} defaultValue={editing.title} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Responsável" name="assignee" maxLength={80} list={people} autoComplete="off" defaultValue={editing.assignee} optional />
              <Input label="Prazo" name="due_date" type="date" defaultValue={editing.due_date ?? ''} optional />
            </div>
            <FormActions busy={busy} submit="Salvar tarefa" onCancel={() => setEditing(null)} />
          </form>
        </Modal>
      )}
    </Panel>
  )
}

// ------------------------------------------------------------------ telas para comentar
export function PreviewPanel({ projectId, files, comments }: { projectId: string; files: ProjectFile[]; comments: PreviewComment[] }) {
  return (
    <Panel title="Telas para o cliente comentar" action={<UploadButton projectId={projectId} kind="preview" accept="image/png,image/jpeg,image/webp" label="Enviar telas" />}>
      {files.length ? <><PreviewBoard admin files={files} comments={comments} /><div className="mt-5 border-t border-line pt-2"><FileList admin files={files} canDelete={() => true} /></div></>
        : <p className="text-body">Envie imagens das páginas (captura da tela inteira). O cliente marca na própria imagem o que quer mudar, e a mais recente aparece na tela inicial dele.</p>}
    </Panel>
  )
}

// ------------------------------------------------------------------ medição do site
export function Measuring({ p }: { p: Project }) {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname)
  const code = `<script defer src="${location.origin}/medir.js" data-site="${p.tracking_key}" data-api="${apiConfig.url}" data-key="${apiConfig.key}"></script>`
  return (
    <>
      <SiteResults projectId={p.id} empty={null} />
      <Panel title="Código para medir visitas e contatos" action={<CopyButton text={code} label="Copiar código" />}>
        <p className="text-body">Cole uma vez no site do cliente, antes de <code className="text-[13px]">&lt;/body&gt;</code>. A contagem começa quando o projeto está como publicado.</p>
        <p className="mt-3 rounded-md bg-surface p-3 font-mono text-xs break-all">{code}</p>
        {local && <p className="mt-3 text-[13px] text-warn">Você está usando o sistema neste computador. Para medir sites de verdade, copie o código depois que o sistema estiver na internet.</p>}
      </Panel>
    </>
  )
}
