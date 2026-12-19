import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { User } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { must, supabase, errorText } from './supabase'
import type { Client, Profile, Settings } from './types'

// ------------------------------------------------------------------ sessão
interface Auth { user: User | null; profile: Profile | null; client: Client | null; loading: boolean; error: unknown }
const AuthContext = createContext<Auth>({ user: null, profile: null, client: null, loading: true, error: null })
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const qc = useQueryClient()

  useEffect(() => {
    let current: string | null | undefined
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null
      // Trocou de conta: nada do usuário anterior pode ficar em cache.
      if (current !== undefined && current !== (next?.id ?? null)) qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'settings' })
      if (current !== (next?.id ?? null)) setUser(next)
      current = next?.id ?? null
    })
    return () => data.subscription.unsubscribe()
  }, [qc])

  const account = useQuery({
    queryKey: ['account', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [profile, client] = await Promise.all([
        must(supabase.from('profiles').select('*').eq('id', user!.id).single<Profile>()),
        must(supabase.from('clients').select('*').eq('profile_id', user!.id).maybeSingle<Client>()),
      ])
      return { profile, client }
    },
  })
  const value = useMemo<Auth>(() => ({
    user: user ?? null, profile: account.data?.profile ?? null, client: account.data?.client ?? null,
    loading: user === undefined || (Boolean(user) && account.isPending), error: account.error,
  }), [user, account.data, account.isPending, account.error])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// ------------------------------------------------------------------ configurações da marca
const DEFAULTS = { platform_name: 'Amplivo', accent_color: '#2B3FE0', second_color: '#FF7A59',
  hero_title: 'Seu site pronto e bem cuidado, por uma mensalidade.', hero_text: 'Nós criamos, publicamos e fazemos as mudanças. Você acompanha tudo pelo painel e cuida do seu negócio.' } as Settings
export function useSettings(): Settings {
  return useQuery({
    queryKey: ['settings'], staleTime: 5 * 60_000,
    queryFn: () => must(supabase.from('admin_settings').select('*').single<Settings>()),
  }).data ?? DEFAULTS
}

/** Texto escuro sobre destaque claro, branco sobre destaque escuro. */
export function onAccent(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#0C1030' : '#FFFFFF'
}
export function BrandStyle() {
  const s = useSettings()
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--accent', s.accent_color)
    root.setProperty('--on-accent', onAccent(s.accent_color))
    root.setProperty('--second', s.second_color)
    root.setProperty('--on-second', onAccent(s.second_color))
  }, [s.accent_color, s.second_color])
  return null
}
export function usePageTitle(title?: string) {
  const { platform_name } = useSettings()
  useEffect(() => { document.title = title ? `${title} · ${platform_name}` : platform_name }, [title, platform_name])
}

// ------------------------------------------------------------------ avisos na tela
interface Toast { id: number; text: string; bad: boolean }
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const next = useRef(0)
  const push = useCallback((text: string, bad = false) => {
    const id = next.current++
    setItems((l) => [...l.slice(-2), { id, text, bad }])
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), bad ? 7000 : 4000)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      {/* popover mantém o aviso acima de janelas <dialog> abertas */}
      <div popover="manual" ref={(el) => { if (el && items.length) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() } }}
        role="status" aria-live="polite" className="fixed inset-auto top-[72px] right-4 m-0 w-[min(380px,calc(100vw-32px))] bg-transparent p-0">
        {items.map((t) => (
          <div key={t.id} className={`mt-2 animate-rise rounded-lg border bg-card px-4 py-3 text-sm shadow-pop ${t.bad ? 'border-bad/40 text-bad' : 'border-line text-ink'}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/** Executa uma ação com estado de carregamento, aviso de sucesso ou erro e recarga dos dados. */
export function useAction() {
  const qc = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const run = useCallback(async (fn: () => Promise<unknown>, success?: string): Promise<boolean> => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    try {
      await fn()
      if (success) toast(success)
      return true
    } catch (e) {
      toast(errorText(e), true)
      return false
    } finally {
      lock.current = false
      setBusy(false)
      void qc.invalidateQueries()
    }
  }, [qc, toast])
  return { run, busy }
}
