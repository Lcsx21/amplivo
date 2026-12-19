import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MessagesSquare, Trash2 } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Bubbles, Composer } from '../../components/LiveChat'
import { Avatar, Badge, Button, Card, Confirm, Empty, Load, PageHeader, cx } from '../../components/ui'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { dateTime } from '../../lib/format'
import { errorText, fetchAs, must, supabase } from '../../lib/supabase'
import type { ChatMessage, LiveChatRow } from '../../lib/types'

const COLUMNS = 'id, client_id, name, email, page, status, last_message_at, last_from_admin, visitor_online_at, visitor_read_at, visitor_typing_at, admin_read_at, created_at'
const KEY = 'amplivo-disponivel'
const waiting = (c: LiveChatRow) => c.status === 'open' && !c.last_from_admin
const since = (v: string | null, seconds: number) => Boolean(v) && Date.now() - Date.parse(v!) < seconds * 1000

/** Dois toques curtos, gerados na hora. O navegador pode bloquear o som até o primeiro clique na página. */
function chime() {
  try {
    const ctx = new AudioContext()
    ;[660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.16
      o.frequency.value = f
      g.gain.setValueAtTime(0.12, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.3)
    })
    setTimeout(() => void ctx.close(), 900)
  } catch { /* sem áudio: o aviso na tela basta */ }
}

interface Desk { available: boolean; setAvailable: (v: boolean) => void }
const DeskContext = createContext<Desk>({ available: false, setAvailable: () => {} })
const useChats = (available: boolean) => useQuery({
  queryKey: ['live-chats'], refetchInterval: available ? 4000 : 30_000, refetchIntervalInBackground: true,
  queryFn: () => fetchAs<LiveChatRow[]>(supabase.from('live_chats').select(COLUMNS).order('last_message_at', { ascending: false }).limit(100)),
})

/** Vale em todo o painel: mantém a disponibilidade e avisa quando chega mensagem, mesmo em outra tela. */
export function LiveDeskProvider({ children }: { children: ReactNode }) {
  const [available, setState] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  const { data } = useChats(available)
  const toast = useToast()
  const heard = useRef<string | null>(null)

  useEffect(() => {
    const beat = () => void supabase.rpc('admin_chat_presence', { p_available: available }).then(() => {})
    beat()
    if (!available) return
    const t = setInterval(beat, 40_000)
    return () => clearInterval(t)
  }, [available])

  useEffect(() => {
    if (!data) return
    const newest = data.find(waiting), stamp = newest?.last_message_at ?? ''
    // A primeira leitura só marca o ponto de partida.
    if (newest && available && heard.current !== null && stamp > heard.current) {
      chime()
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(`Mensagem de ${newest.name}`, { tag: newest.id })
      else if (!location.pathname.startsWith('/admin/ao-vivo')) toast(`Mensagem ao vivo de ${newest.name}`)
    }
    if (heard.current === null || stamp > heard.current) heard.current = stamp
  }, [data, available, toast])

  const setAvailable = (v: boolean) => {
    setState(v)
    try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* sem armazenamento: vale até recarregar */ }
    if (v && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
  }
  return <DeskContext value={{ available, setAvailable }}>{children}</DeskContext>
}

export function LiveDesk() {
  usePageTitle('Ao vivo')
  const { available, setAvailable } = useContext(DeskContext)
  const q = useChats(available)
  const [params, setParams] = useSearchParams()
  const id = params.get('conversa')
  return (
    <>
      <PageHeader title="Ao vivo" description={available ? 'O site mostra que há alguém disponível. Deixe o painel aberto em uma aba.' : 'Você aparece como ausente. Quem escrever recebe a resposta por e-mail.'}>
        <button type="button" role="switch" aria-checked={available} onClick={() => setAvailable(!available)} className="flex h-10 items-center gap-3 rounded-md border border-line bg-card px-4 text-sm font-medium">
          <span className={cx('relative h-5 w-9 rounded-full transition-colors', available ? 'bg-good' : 'bg-ink/20')}><span className={cx('absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform', available && 'translate-x-4')} /></span>
          {available ? 'Disponível' : 'Ausente'}
        </button>
      </PageHeader>
      <Load query={q}>{(chats) => {
        if (!chats.length) return <Card><Empty icon={MessagesSquare} title="Nenhuma conversa ainda">Quando alguém escrever pelo balão do site ou da área do cliente, a conversa aparece aqui com um aviso sonoro.</Empty></Card>
        const chat = chats.find((c) => c.id === id)
        return (
          <Card className="grid overflow-hidden lg:h-[max(480px,calc(100dvh-300px))] lg:grid-cols-[320px_1fr]">
            <ul aria-label="Conversas" className={cx('divide-y divide-line overflow-y-auto border-line lg:border-r', chat && 'max-lg:hidden')}>
              {chats.map((c) => (
                <li key={c.id}><button type="button" aria-current={c.id === id} onClick={() => setParams({ conversa: c.id })} className={cx('flex w-full items-center gap-3 px-4 py-3.5 text-left', c.id === id ? 'bg-tint' : 'hover:bg-surface')}>
                  <span className="relative"><Avatar name={c.name} className="size-10!" />{since(c.visitor_online_at, 90) && <span title="No site agora" className="absolute right-0 bottom-0 size-3 rounded-full bg-good ring-2 ring-card" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-[13px] text-muted">{c.client_id ? 'Cliente' : 'Visitante'} · {dateTime(c.last_message_at)}</span></span>
                  {waiting(c) ? <span className="rounded-full bg-second px-2.5 py-0.5 text-xs font-semibold text-on-second">Responder</span> : c.status === 'closed' && <span className="text-xs text-muted">Encerrada</span>}
                </button></li>
              ))}
            </ul>
            {chat ? <Thread key={chat.id} chat={chat} onBack={() => setParams({})} /> : <div className="hidden place-items-center text-body lg:grid"><p>Escolha uma conversa ao lado.</p></div>}
          </Card>
        )
      }}</Load>
    </>
  )
}

function Thread({ chat, onBack }: { chat: LiveChatRow; onBack: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const qc = useQueryClient()
  const typedAt = useRef(0)
  const [deleting, setDeleting] = useState(false)
  const q = useQuery({
    queryKey: ['live-thread', chat.id], refetchInterval: 3000,
    queryFn: async () => {
      // Só conta como lida com a aba à vista.
      if (!document.hidden) await must(supabase.rpc('admin_chat_touch', { p_chat: chat.id, p_typing: Date.now() - typedAt.current < 4000 }))
      const list = await fetchAs<ChatMessage[]>(supabase.from('live_messages').select('id, from_admin, auto, body, created_at').eq('chat_id', chat.id).order('id', { ascending: false }).limit(300))
      return list.reverse()
    },
  })
  const send = async (body: string) => {
    try {
      await must(supabase.rpc('admin_chat_send', { p_chat: chat.id, p_body: body }))
      typedAt.current = 0
      await Promise.all([q.refetch(), qc.invalidateQueries({ queryKey: ['live-chats'] }), qc.invalidateQueries({ queryKey: ['inbox'] })])
      return true
    } catch (e) { toast(errorText(e), true); return false }
  }
  const here = since(chat.visitor_online_at, 90)
  return (
    <div className="flex min-h-0 min-w-0 flex-col max-lg:h-[calc(100dvh-190px)]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-1 text-[13px] text-muted hover:text-ink lg:hidden">← Conversas</button>
          <h2 className="flex flex-wrap items-center gap-2 text-[17px]">{chat.name}<Badge {...(here ? { label: 'No site agora', tone: 'good' } : { label: 'Saiu do site', tone: 'neutral' })} /></h2>
          <p className="mt-1 truncate text-[13px] text-muted"><a href={`mailto:${chat.email}`} className="hover:text-ink">{chat.email}</a>{chat.page && ` · Escreveu em ${chat.page}`}</p>
        </div>
        <div className="flex items-center gap-1">
          {chat.client_id && <Link to={`/admin/clientes/${chat.client_id}`} className="px-2 text-sm font-medium text-accent hover:underline">Ver cliente</Link>}
          {chat.status === 'open' && <Button size="sm" variant="secondary" busy={busy} onClick={() => run(() => must(supabase.from('live_chats').update({ status: 'closed' }).eq('id', chat.id)), 'Conversa encerrada.')}>Encerrar</Button>}
          <button type="button" aria-label="Excluir conversa" title="Excluir conversa" onClick={() => setDeleting(true)} className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-bad"><Trash2 className="size-4" /></button>
        </div>
      </header>
      {q.data ? <Bubbles admin messages={q.data} readAt={chat.visitor_read_at} typing={since(chat.visitor_typing_at, 7) && `${chat.name} está escrevendo…`} />
        : <p role={q.error ? 'alert' : 'status'} className="flex-1 p-4 text-body">{q.error ? errorText(q.error) : 'Carregando a conversa.'}</p>}
      {!here && <p className="border-t border-line px-4 py-2 text-[13px] text-body">A pessoa saiu do site. Sua resposta fica aqui, e um e-mail avisa a pessoa.</p>}
      <Composer onSend={send} onType={() => { typedAt.current = Date.now() }} placeholder={`Responder a ${chat.name.split(' ')[0]}`} />
      {deleting && <Confirm title="Excluir conversa" action="Excluir" busy={busy} onClose={() => setDeleting(false)}
        onConfirm={async () => { if (await run(() => must(supabase.from('live_chats').delete().eq('id', chat.id)), 'Conversa excluída.')) onBack() }}>As mensagens e os dados de {chat.name} são apagados para sempre.</Confirm>}
    </div>
  )
}
