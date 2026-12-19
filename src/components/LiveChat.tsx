import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Send, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useAuth, useSettings } from '../lib/context'
import { errorText, must, supabase } from '../lib/supabase'
import type { ChatMessage, QuickAnswer } from '../lib/types'
import { Button, Input, Textarea, cx, formValues } from './ui'

const KEY = 'amplivo-conversa'
const readToken = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const saveToken = (t: string | null) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* sem armazenamento: a conversa vale só nesta página */ } }
interface Pull { online: boolean; status: 'open' | 'closed'; typing: boolean; read_at: string | null; unread: number; messages: ChatMessage[] }

// ------------------------------------------------------------------ partes usadas também no painel
const time = (v: string) => {
  const d = new Date(v)
  return d.toLocaleString('pt-BR', d.toDateString() === new Date().toDateString() ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
/** Balões da conversa. Acompanha a última mensagem, a menos que a pessoa tenha subido para reler. */
export function Bubbles({ messages, admin = false, readAt, typing, intro }: { messages: ChatMessage[]; admin?: boolean; readAt?: string | null; typing?: string | false; intro?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), atEnd = useRef(true)
  const last = messages[messages.length - 1]
  useEffect(() => { const b = box.current; if (b && (atEnd.current || last?.from_admin === admin)) b.scrollTop = b.scrollHeight }, [last?.id, last?.from_admin, typing, admin])
  return (
    <div ref={box} onScroll={(e) => { const b = e.currentTarget; atEnd.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80 }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4" tabIndex={0} role="log" aria-label="Mensagens">
      {intro}
      <ol className="space-y-1.5">
        {messages.map((m, i) => {
          const mine = m.from_admin === admin, next = messages[i + 1]
          const ends = !next || next.from_admin !== m.from_admin
          return (
            <li key={m.id} className={cx('flex flex-col', mine ? 'items-end' : 'items-start', ends && 'pb-2.5')}>
              <p className={cx('max-w-[85%] rounded-lg px-3.5 py-2 break-words whitespace-pre-line', m.auto ? 'border border-dashed border-ink/25 text-ink' : mine ? 'bg-accent text-on-accent' : 'bg-ink/7 text-ink')}>{m.body}</p>
              {(ends || m.auto) && <span className="mt-1 text-xs text-muted">{m.auto && 'Resposta automática · '}{time(m.created_at)}{mine && !m.auto && !next && readAt && Date.parse(readAt) >= Date.parse(m.created_at) ? ' · Lida' : ''}</span>}
            </li>
          )
        })}
      </ol>
      <p aria-live="polite" className="min-h-5 text-[13px] text-muted">{typing}</p>
    </div>
  )
}
/** Enter envia, Shift+Enter quebra a linha. O texto só some depois que a mensagem foi aceita. */
export function Composer({ onSend, onType, placeholder = 'Escreva sua mensagem', autoFocus }: { onSend: (body: string) => Promise<boolean>; onType: () => void; placeholder?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const send = async () => {
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    if (await onSend(body)) setText('')
    setBusy(false)
    field.current?.focus()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void send() }} className="flex items-end gap-2 border-t border-line p-3">
      <textarea ref={field} value={text} rows={1} maxLength={2000} aria-label={placeholder} placeholder={placeholder} autoFocus={autoFocus} readOnly={busy}
        onChange={(e) => { setText(e.target.value); onType() }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }}
        className="field-sizing-content max-h-32 min-h-10 flex-1 resize-none rounded-md border border-line bg-card px-3 py-2 text-[16px] placeholder:text-muted focus:border-accent focus:outline-none sm:text-[15px]" />
      <button type="submit" disabled={!text.trim() || busy} aria-label="Enviar" className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-on-accent hover:brightness-110 disabled:opacity-40"><Send className="size-4" aria-hidden /></button>
    </form>
  )
}

// ------------------------------------------------------------------ balão do site
/** Aparece para visitantes e clientes. A equipe atende pelo painel. */
export function LiveChat() {
  const { pathname, search } = useLocation()
  const { user, profile, loading } = useAuth()
  const s = useSettings()
  if (!s.chat_enabled || loading || profile?.role === 'admin' || pathname.startsWith('/admin') || pathname.startsWith('/exemplos')) return null
  // Trocar de conta começa do zero: ninguém vê a conversa da pessoa anterior.
  return <Widget key={user?.id ?? 'visitante'} account={user?.id} isClient={Boolean(profile)} wanted={new URLSearchParams(search).has('conversa')} />
}

function Widget({ account, isClient, wanted }: { account?: string; isClient: boolean; wanted: boolean }) {
  const s = useSettings()
  const { pathname } = useLocation()
  const qc = useQueryClient()
  const [open, setOpen] = useState(wanted)
  const [token, setToken] = useState(() => (isClient ? null : readToken()))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const typedAt = useRef(0)
  const launcher = useRef<HTMLButtonElement>(null)
  const hasAccess = isClient || Boolean(token)
  const key = ['live-chat', token ?? account]

  const online = useQuery({ queryKey: ['live-online'], staleTime: 60_000, refetchInterval: open ? 30_000 : false, queryFn: async () => Boolean(await must(supabase.rpc('chat_status'))) })
  const chat = useQuery({
    queryKey: key, enabled: hasAccess, retry: 3, refetchIntervalInBackground: true,
    refetchInterval: (q) => (q.state.data ? (open ? 3000 : 15_000) : false),
    queryFn: async () => {
      const old = qc.getQueryData<Pull | null>(key)
      const got = (await must(supabase.rpc('chat_pull', { p_token: token, p_after: old?.messages.at(-1)?.id ?? 0, p_open: open && !document.hidden, p_typing: open && Date.now() - typedAt.current < 4000 }))) as Pull | null
      // Conversa apagada pela equipe: o navegador esquece a chave.
      if (!got && !isClient) { saveToken(null); setToken(null) }
      return got && { ...got, messages: [...(old?.messages ?? []), ...got.messages.filter((m) => !old?.messages.some((o) => o.id === m.id))] }
    },
  })
  const { refetch } = chat
  useEffect(() => { if (open && hasAccess) void refetch() }, [open, hasAccess, refetch])
  const close = useCallback(() => { setOpen(false); launcher.current?.focus() }, [])
  const data = chat.data
  const isOnline = data?.online ?? online.data ?? false
  const unread = open ? 0 : data?.unread ?? 0

  const attempt = async (fn: () => Promise<unknown>) => {
    setError('')
    try { await fn(); return true } catch (e) { setError(errorText(e)); return false }
  }
  const start = (body: string, v: Record<string, string> = {}) => attempt(async () => {
    const t = (await must(supabase.rpc('chat_start', { p_body: body, p_name: v.name ?? '', p_email: v.email ?? '', p_page: pathname, p_site: v.website ?? '' }))) as string | null
    if (t) { saveToken(t); setToken(t) } else await refetch()
  })
  const begin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    setBusy(true)
    await start(v.body, v)
    setBusy(false)
  }
  const send = (body: string) => (data
    ? attempt(async () => { await must(supabase.rpc('chat_send', { p_body: body, p_token: token })); typedAt.current = 0; await refetch() })
    : start(body))

  // Perguntas prontas: respondidas aqui mesmo, sem passar pelo servidor, e marcadas como automáticas.
  const [local, setLocal] = useState<ChatMessage[]>([])
  const ask = (item: QuickAnswer) => {
    const at = new Date().toISOString()
    setLocal((l) => [...l, { id: -(l.length + 1), from_admin: false, body: item.q, created_at: at }, { id: -(l.length + 2), from_admin: true, auto: true, body: item.a, created_at: at }])
  }
  const messages = [...(data?.messages ?? []), ...local].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  const intro = (
    <div className="mb-4 space-y-2 text-body">
      <p>{s.chat_greeting}</p>
      {!isOnline && <p className="text-[13px]">Ninguém da equipe está disponível agora. Deixe a sua mensagem: respondemos por aqui e avisamos por e-mail.{s.chat_hours && ` Atendimento: ${s.chat_hours}.`}</p>}
    </div>
  )
  const chips = s.chat_quick.length > 0 && (
    <div aria-label="Perguntas frequentes" role="group" className="flex shrink-0 gap-2 overflow-x-auto px-3 pt-3 pb-1 [scrollbar-width:thin]">
      {s.chat_quick.map((x) => <button key={x.q} type="button" onClick={() => ask(x)} className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-medium whitespace-nowrap hover:border-accent hover:text-accent">{x.q}</button>)}
    </div>
  )
  return (
    <>
      <button ref={launcher} type="button" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-label={open ? 'Fechar conversa' : `Falar ao vivo${unread ? `, ${unread} novas` : ''}`}
        className={cx('fixed right-4 bottom-4 z-40 flex h-14 items-center gap-2.5 rounded-full border border-white/20 bg-ink px-5 font-medium text-page shadow-pop transition-transform hover:scale-[1.03] sm:right-6 sm:bottom-6 dark:border-black/10', open && 'max-sm:hidden')}>
        {open ? <X className="size-5" aria-hidden /> : <MessageCircle className="size-5" aria-hidden />}<span className={open ? '' : 'max-sm:sr-only'}>{open ? 'Fechar' : 'Falar ao vivo'}</span>
        {!open && (unread ? <span className="tnum grid size-6 place-items-center rounded-full bg-second text-xs font-semibold text-on-second">{unread}</span>
          : isOnline && <span className="size-2.5 rounded-full bg-[#3ecf8e]" aria-hidden />)}
      </button>
      {open && (
        <section role="dialog" aria-label="Conversa ao vivo" onKeyDown={(e) => { if (e.key === 'Escape') close() }}
          className="fixed inset-0 z-50 flex animate-rise flex-col overflow-hidden bg-card text-ink sm:inset-auto sm:right-6 sm:bottom-24 sm:h-[min(640px,calc(100dvh-120px))] sm:w-[390px] sm:rounded-lg sm:border sm:border-line sm:shadow-pop">
          <header className="flex items-center justify-between gap-3 bg-accent py-3.5 pr-3 pl-5 text-on-accent">
            <div><h2 className="text-lg">Fale com a gente</h2><p className="mt-1 flex items-center gap-2 text-[13px]"><span className={cx('size-2 rounded-full', isOnline ? 'bg-[#3ecf8e]' : 'bg-current opacity-50')} />{isOnline ? 'Equipe disponível agora' : 'Equipe ausente no momento'}</p></div>
            <button type="button" onClick={close} aria-label="Fechar conversa" className="grid size-10 place-items-center rounded-md hover:bg-white/15 sm:hidden"><X className="size-5" /></button>
          </header>
          {data || isClient ? (
            <>
              <Bubbles messages={messages} readAt={data?.read_at} typing={data?.typing && 'A equipe está escrevendo…'}
                intro={!data?.messages.length && (chat.isLoading ? <p className="mb-4 text-body">Carregando a conversa.</p> : intro)} />
              {data?.status === 'closed' && <p className="border-t border-line px-4 py-2.5 text-[13px] text-body">A equipe encerrou esta conversa. Escreva para reabrir.</p>}
              {(error || (chat.error && !data)) && <p role="alert" className="px-4 py-2 text-[13px] text-bad">{error || errorText(chat.error)}</p>}
              {chips}
              <Composer onSend={send} onType={() => { typedAt.current = Date.now() }} autoFocus />
            </>
          ) : token && chat.isPending ? <p role="status" className="p-5 text-body">Carregando a conversa.</p>
            : token && chat.error ? <div className="space-y-3 p-5"><p role="alert" className="text-body">{errorText(chat.error)}</p><Button variant="secondary" onClick={() => refetch()}>Tentar de novo</Button></div> : (
              <>
                <Bubbles messages={messages} intro={intro} />
                {chips}
                <form onSubmit={begin} className="relative space-y-3 border-t border-line p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="Nome" name="name" required minLength={2} maxLength={120} autoComplete="name" />
                    <Input label="E-mail" name="email" type="email" required maxLength={254} autoComplete="email" />
                  </div>
                  <Textarea label="Mensagem" name="body" required maxLength={2000} rows={2} />
                  <div className="absolute -left-[9999px]" aria-hidden><label>Não preencha<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                  {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
                  <Button type="submit" busy={busy} className="w-full">Começar conversa</Button>
                  <p className="text-xs text-muted">Usamos nome e e-mail só para este atendimento. <a href="/privacidade" target="_blank" className="underline hover:text-ink">Privacidade</a></p>
                </form>
              </>
            )}
        </section>
      )}
    </>
  )
}
