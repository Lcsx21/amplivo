import { Bell, LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../lib/context'
import { dateTime } from '../lib/format'
import { fetchAs, supabase } from '../lib/supabase'
import type { Notification } from '../lib/types'
import { Avatar, Button, Loading, Logo, ThemeToggle, cx } from './ui'

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; count?: number; group?: string; tabs?: { to: string; label: string; count?: number }[] }

/** Moldura das áreas logadas: menu lateral no computador, gaveta no celular. */
export function Shell({ home, nav, banner }: { home: string; nav: NavItem[]; banner?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { profile } = useAuth()
  const location = useLocation()
  useEffect(() => { setOpen(false); window.scrollTo(0, 0) }, [location.pathname])

  // Um item com abas fica marcado em qualquer uma delas.
  const inside = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`)
  const tabs = nav.find((n) => n.tabs?.some((t) => inside(t.to)))?.tabs

  const menu = (
    <nav aria-label="Principal" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
      {nav.map(({ to, label, icon: Icon, end, count, group, tabs: own }, i) => (
        <Fragment key={to}>
        {group && group !== nav[i - 1]?.group && <p className="px-3 pt-5 pb-1.5 text-xs text-white/60">{group}</p>}
        <NavLink to={to} end={end} className={({ isActive }) => cx(
          'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors lg:h-9',
          (own ? own === tabs : isActive) ? 'bg-white/14 text-white' : 'text-white/72 hover:bg-white/7 hover:text-white')}>
          <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />{label}
          {Boolean(count) && <span className="tnum ml-auto rounded-full bg-white px-1.5 text-[11px] leading-[18px] font-semibold text-night">{count}</span>}
        </NavLink>
        </Fragment>
      ))}
    </nav>
  )
  const account = (
    <div className="border-t border-white/12">
      <div className="px-3 pt-3"><ThemeToggle row className="w-full" /></div>
      <div className="flex items-center gap-3 p-4">
      <Avatar name={profile?.full_name || profile?.email || ''} className="bg-white/14! text-white!" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{profile?.full_name || 'Minha conta'}</p>
        <p className="truncate text-[13px] text-white/60">{profile?.email}</p>
      </div>
      <button type="button" onClick={() => supabase.auth.signOut()} aria-label="Sair" title="Sair" className="grid size-9 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh bg-surface lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-night text-white lg:flex dark:border-r dark:border-line">
        <div className="flex h-[72px] items-center justify-between pr-3 pl-6"><Logo to={home} dark /><Notifications side /></div>
        {menu}{account}
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-night/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-night text-white">
            <div className="flex h-16 items-center justify-between pr-3 pl-6"><Logo to={home} dark />
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar menu" className="grid size-10 place-items-center"><X className="size-5" /></button>
            </div>
            {menu}{account}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-page/92 px-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menu" className="grid size-10 place-items-center"><Menu className="size-5" /></button>
          <Logo to={home} />
        </div>
        <div className="flex"><ThemeToggle /><Notifications /></div>
      </header>
      {banner}
      <main className="mx-auto max-w-[1200px] px-4 pt-8 pb-28 lg:px-10 lg:pt-12">
        {tabs && (
          <nav aria-label="Seção" className="-mx-4 mb-8 flex gap-6 overflow-x-auto border-b border-line px-4 lg:mx-0 lg:px-0">
            {tabs.map((t) => (
              <NavLink key={t.to} to={t.to} className={({ isActive }) => cx('-mb-px flex shrink-0 items-center gap-2 border-b-2 py-2.5 text-sm font-medium', isActive ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}>
                {t.label}{Boolean(t.count) && <span className="tnum rounded-full bg-tint-2 px-1.5 text-[11px] leading-[18px] font-semibold text-ink">{t.count}</span>}
              </NavLink>
            ))}
          </nav>
        )}
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </main>
    </div>
  )
}

export function useNotifications() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['notifications', user?.id], enabled: Boolean(user), refetchInterval: 60_000,
    queryFn: () => fetchAs<Notification[]>(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)),
  })
}

/** side: versão da barra lateral escura, com a lista abrindo sobre o conteúdo. */
function Notifications({ side }: { side?: boolean }) {
  const { data = [] } = useNotifications()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const unread = data.filter((n) => !n.read_at)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])

  const markRead = async (ids: string[]) => {
    if (!ids.length) return
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids)
    void qc.invalidateQueries({ queryKey: ['notifications'] })
  }

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Notificações${unread.length ? `, ${unread.length} não lidas` : ''}`}
        className={cx('relative grid size-10 place-items-center rounded-md', side ? 'text-white/72 hover:bg-white/10 hover:text-white' : 'text-body hover:bg-surface hover:text-ink')}>
        <Bell className="size-[18px]" />
        {unread.length > 0 && <span className={cx('absolute top-2 right-2 size-2 rounded-full ring-2', side ? 'bg-second ring-night' : 'bg-second ring-page')} />}
      </button>
      {open && (
        <div className={cx('absolute mt-2 w-[min(380px,calc(100vw-32px))] animate-rise overflow-hidden rounded-lg border border-line bg-card text-ink shadow-pop', side ? 'left-0' : 'right-0')}>
          <div className="flex h-12 items-center justify-between border-b border-line px-4">
            <p className="font-medium">Notificações</p>
            {unread.length > 0 && <Button variant="ghost" size="sm" onClick={() => markRead(unread.map((n) => n.id))}>Marcar como lidas</Button>}
          </div>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {data.length === 0 && <li className="px-4 py-10 text-center text-body">Nenhuma notificação por enquanto.</li>}
            {data.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => { void markRead(n.read_at ? [] : [n.id]); setOpen(false); if (n.link) navigate(n.link) }}
                  className="flex w-full gap-3 px-4 py-3 text-left hover:bg-surface">
                  <span className={cx('mt-2 size-1.5 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-accent')} />
                  <span className="min-w-0"><span className="block text-sm font-medium">{n.title}</span>
                    <span className="line-clamp-2 text-sm text-body">{n.body}</span>
                    <span className="text-xs text-muted">{dateTime(n.created_at)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export const BackLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="mb-4 inline-block text-sm text-muted hover:text-ink">← {children}</Link>
)
