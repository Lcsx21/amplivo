import { useQuery } from '@tanstack/react-query'
import { Check, Trash2 } from 'lucide-react'
import { useState, type FormEvent, type MouseEvent } from 'react'
import { useAction, useAuth } from '../lib/context'
import { dateTime } from '../lib/format'
import { must, supabase } from '../lib/supabase'
import type { PreviewComment, ProjectFile } from '../lib/types'
import { Button, Textarea, cx, formValues } from './ui'

/** Link temporário da imagem privada. "static" evita recarregar a imagem a cada ação na tela. */
export const useImage = (path: string) => useQuery({
  queryKey: ['preview-image', path], staleTime: 'static',
  queryFn: async () => (await must(supabase.storage.from('project-files').createSignedUrl(path, 6 * 3600)))!.signedUrl,
})

/** Telas do site com pontos numerados. Clicar na imagem abre um comentário naquele lugar. */
export function PreviewBoard({ files, comments, admin, locked }: { files: ProjectFile[]; comments: PreviewComment[]; admin?: boolean; locked?: boolean }) {
  const [picked, setPicked] = useState<string | null>(null)
  const file = files.find((f) => f.id === picked) ?? files[0]
  return (
    <div className="space-y-4">
      {files.length > 1 && (
        <div role="tablist" aria-label="Telas" className="flex flex-wrap gap-2">
          {files.map((f) => {
            const open = comments.filter((c) => c.file_id === f.id && !c.resolved_at).length
            return (
              <button key={f.id} type="button" role="tab" aria-selected={f.id === file.id} onClick={() => setPicked(f.id)}
                className={cx('flex h-9 max-w-56 items-center gap-2 rounded-md px-3 text-sm font-medium', f.id === file.id ? 'bg-ink text-page' : 'bg-ink/6 text-body hover:text-ink')}>
                <span className="truncate">{screenName(f.name)}</span>{open > 0 && <span className="tnum rounded-full bg-accent px-1.5 text-[11px] leading-[18px] text-on-accent">{open}</span>}
              </button>
            )
          })}
        </div>
      )}
      <Screen key={file.id} file={file} comments={comments.filter((c) => c.file_id === file.id).sort((a, b) => a.created_at.localeCompare(b.created_at))} admin={admin} locked={locked} />
    </div>
  )
}
const screenName = (name: string) => name.replace(/\.\w+$/, '')

function Screen({ file, comments, admin, locked }: { file: ProjectFile; comments: PreviewComment[]; admin?: boolean; locked?: boolean }) {
  const image = useImage(file.storage_path)
  const { user } = useAuth()
  const { run, busy } = useAction()
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null)
  const [active, setActive] = useState<string | null>(null)

  const place = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const pct = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100
    // Acionado pelo teclado não tem posição: começa no centro.
    setDraft(e.detail === 0 ? { x: 50, y: 50 } : { x: pct(((e.clientX - r.left) / r.width) * 100), y: pct(((e.clientY - r.top) / r.height) * 100) })
    setActive(null)
  }
  const show = (id: string) => { setActive(id); document.getElementById(`ponto-${id}`)?.scrollIntoView({ block: 'center' }) }
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { body } = formValues(e.currentTarget)
    if (await run(() => must(supabase.from('preview_comments').insert({ file_id: file.id, ...draft!, body })), 'Comentário enviado.')) setDraft(null)
  }
  const pin = 'absolute grid size-8 -translate-1/2 place-items-center rounded-full text-[13px] font-semibold ring-2 ring-white shadow-pop'

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.7fr_1fr]">
      <div tabIndex={-1} className="max-h-[78vh] overflow-y-auto rounded-md border border-line bg-surface"><div className="relative min-h-40 overflow-hidden">
        {image.data ? (
          <button type="button" disabled={locked} onClick={place} aria-label="Marcar um ponto na imagem para comentar" className={cx('block w-full', !locked && 'cursor-crosshair')}>
            <img src={image.data} alt={`Prévia: ${screenName(file.name)}`} className="w-full" />
          </button>
        ) : <p className="p-6 text-body">{image.error ? 'Não foi possível abrir esta imagem.' : 'Carregando a imagem'}</p>}
        {comments.map((c, i) => (
          <button key={c.id} id={`ponto-${c.id}`} type="button" aria-label={`Comentário ${i + 1}`} onClick={() => setActive(c.id)} style={{ left: `${c.x}%`, top: `${c.y}%` }}
            className={cx(pin, c.resolved_at ? 'bg-card text-muted' : 'bg-accent text-on-accent', active === c.id && 'outline-3 outline-ink')}>{i + 1}</button>
        ))}
        {draft && <span className={cx(pin, 'pointer-events-none animate-rise bg-ink text-page')} style={{ left: `${draft.x}%`, top: `${draft.y}%` }}>{comments.length + 1}</span>}
      </div></div>
      <div className="lg:max-h-[78vh] lg:overflow-y-auto">
        {draft ? (
          <form onSubmit={save} className="rounded-md bg-tint p-4">
            <Textarea autoFocus label="O que você quer mudar aqui?" name="body" required maxLength={2000} rows={3} />
            <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button><Button size="sm" type="submit" busy={busy}>Comentar</Button></div>
          </form>
        ) : !locked && <p className="rounded-md bg-tint p-4 text-sm">Clique no ponto da imagem que você quer comentar.</p>}
        <ol className="mt-4 divide-y divide-line">
          {comments.map((c, i) => (
            <li key={c.id} className={cx('flex items-start gap-3 rounded-md px-2 py-3', active === c.id && 'bg-tint')}>
              <button type="button" aria-label={`Mostrar na imagem o comentário ${i + 1}`} onClick={() => show(c.id)} className={cx('tnum grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold', c.resolved_at ? 'bg-ink/6 text-muted' : 'bg-accent text-on-accent')}>{c.resolved_at ? <Check className="size-3.5" aria-label="Resolvido" /> : i + 1}</button>
              <div className="min-w-0 flex-1">
                <p className={cx('break-words whitespace-pre-line', c.resolved_at && 'text-muted')}>{c.body}</p>
                <p className="mt-1 text-[13px] text-muted">{c.from_admin ? 'Equipe' : admin ? 'Cliente' : 'Você'} · {dateTime(c.created_at)}{c.resolved_at && ' · Resolvido'}</p>
              </div>
              {admin && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => must(supabase.from('preview_comments').update({ resolved_at: c.resolved_at ? null : new Date().toISOString() }).eq('id', c.id)))}>{c.resolved_at ? 'Reabrir' : 'Resolver'}</Button>}
              {!admin && !locked && !c.resolved_at && c.author_id === user?.id && <button type="button" disabled={busy} aria-label={`Excluir comentário ${i + 1}`} className="self-start p-1.5 text-muted hover:text-bad"
                onClick={() => run(() => must(supabase.from('preview_comments').delete().eq('id', c.id)), 'Comentário excluído.')}><Trash2 className="size-4" /></button>}
            </li>
          ))}
        </ol>
        {!comments.length && !draft && <p className="mt-4 text-body">Nenhum comentário nesta tela.</p>}
      </div>
    </div>
  )
}
