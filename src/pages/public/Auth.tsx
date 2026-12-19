import { MailCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Button, Input, Logo, ThemeToggle, formValues } from '../../components/ui'
import { useAuth, usePageTitle, useSettings } from '../../lib/context'
import { errorText, must, supabase } from '../../lib/supabase'

/** Só aceita caminhos internos, para o link não levar a outro site. */
function useReturnTo() {
  const v = useSearchParams()[0].get('voltar') ?? ''
  return /^\/(app|admin)(\/|\?|$)/.test(v) ? v : null
}

function Frame({ title, text, children, footer }: { title: string; text?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  usePageTitle(title)
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <main className="flex flex-col px-6 py-7 sm:px-12">
        <div className="flex items-center justify-between"><Logo /><ThemeToggle /></div>
        <div className="m-auto w-full max-w-sm animate-rise py-12">
          <h1 className="display text-[40px]">{title}</h1>
          {text && <p className="mt-3 text-body">{text}</p>}
          {children && <div className="mt-8">{children}</div>}
          {footer && <p className="mt-8 text-sm text-body">{footer}</p>}
        </div>
      </main>
      <aside className="hidden p-3 lg:block">
        <div className="flex h-full flex-col justify-end rounded-lg bg-night p-12 text-white">
          <p className="display max-w-md text-[34px] xl:text-[40px]">Pelo painel você envia o briefing, acompanha cada etapa e pede alterações.</p>
        </div>
      </aside>
    </div>
  )
}

function useSubmit(action: (v: Record<string, string>) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    // A senha vai exatamente como foi digitada, sem aparar espaços.
    const values = { ...formValues(e.currentTarget), password: String(new FormData(e.currentTarget).get('password') ?? '') }
    try { await action(values) } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  const message = error && <p role="alert" className="rounded-md bg-bad/8 px-3 py-2.5 text-sm text-bad">{error}</p>
  return { busy, message, onSubmit }
}

function SignedIn() {
  const { profile } = useAuth()
  const back = useReturnTo()
  if (!profile) return null
  const home = profile.role === 'admin' ? '/admin' : '/app'
  return <Navigate to={back?.startsWith(home) ? back : home} replace />
}

const link = 'font-medium text-accent hover:underline'

export function Login() {
  const query = useSearchParams()[0].toString()
  const { busy, message, onSubmit } = useSubmit(async (v) => { await must(supabase.auth.signInWithPassword({ email: v.email, password: v.password })) })
  return (
    <Frame title="Entrar" footer={<>Ainda não tem conta? <Link to={`/cadastro?${query}`} className={link}>Criar conta</Link></>}>
      <SignedIn />
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="E-mail" name="email" type="email" autoComplete="email" required />
        <Input label="Senha" name="password" type="password" autoComplete="current-password" required />
        {message}
        <Button type="submit" size="lg" busy={busy} className="w-full">Entrar</Button>
        <Link to="/recuperar-senha" className="block text-center text-sm text-body hover:text-ink">Esqueci minha senha</Link>
      </form>
    </Frame>
  )
}

export function Signup() {
  const back = useReturnTo()
  const query = useSearchParams()[0].toString()
  const s = useSettings()
  const [sentTo, setSentTo] = useState('')
  const { busy, message, onSubmit } = useSubmit(async (v) => {
    const { session, user } = await must(supabase.auth.signUp({
      email: v.email, password: v.password,
      options: { data: { full_name: v.full_name, phone: v.phone }, emailRedirectTo: location.origin + (back ?? '/app') },
    }))
    if (!session && user) setSentTo(v.email)
  })
  const enter = <Link to={`/entrar?${query}`} className={link}>Entrar</Link>
  if (sentTo) return (
    <Frame title="Confirme o seu e-mail" text={<>Enviamos um link para <b className="text-ink">{sentTo}</b>. Abra a mensagem e clique no link para ativar a conta.</>} footer={<>Já confirmou? {enter}</>}>
      <MailCheck className="size-8 text-accent" strokeWidth={1.5} aria-hidden />
      <p className="mt-4 text-sm text-body">Se não encontrar, confira a caixa de spam. Se você já tinha uma conta com este e-mail, entre ou recupere a senha.</p>
    </Frame>
  )
  return (
    <Frame title="Criar conta" text="Leva menos de um minuto. Depois você escolhe o plano e envia o briefing." footer={<>Já tem conta? {enter}</>}>
      <SignedIn />
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="Nome completo" name="full_name" autoComplete="name" required maxLength={120} />
        <Input label="E-mail" name="email" type="email" autoComplete="email" required />
        <Input label="WhatsApp" name="phone" type="tel" autoComplete="tel" placeholder="(00) 00000-0000" required pattern="[\d\s\(\)+\-]{10,20}" title="Informe o número com DDD" maxLength={20} />
        <Input label="Senha" name="password" type="password" autoComplete="new-password" minLength={8} required hint="Pelo menos 8 caracteres." />
        {message}
        <Button type="submit" size="lg" busy={busy} className="w-full">Criar conta</Button>
        {(s.terms || s.privacy) && <p className="text-[13px] text-muted">Ao criar a conta, você concorda com os <Link to="/termos" className="underline">termos de serviço</Link> e a <Link to="/privacidade" className="underline">política de privacidade</Link>.</p>}
      </form>
    </Frame>
  )
}

export function ForgotPassword() {
  const [sent, setSent] = useState(false)
  const { busy, message, onSubmit } = useSubmit(async (v) => {
    await must(supabase.auth.resetPasswordForEmail(v.email, { redirectTo: `${location.origin}/redefinir-senha` }))
    setSent(true)
  })
  return (
    <Frame title="Recuperar senha" text={sent ? 'Se houver uma conta com esse e-mail, o link para criar uma nova senha chega em instantes.' : 'Informe o e-mail da conta para receber o link.'}
      footer={<Link to="/entrar" className={link}>Voltar para entrar</Link>}>
      {!sent && <form onSubmit={onSubmit} className="space-y-4">
        <Input label="E-mail" name="email" type="email" autoComplete="email" required />
        {message}
        <Button type="submit" size="lg" busy={busy} className="w-full">Enviar link</Button>
      </form>}
    </Frame>
  )
}

export function ResetPassword() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const { busy, message, onSubmit } = useSubmit(async (v) => {
    await must(supabase.auth.updateUser({ password: v.password }))
    navigate('/app')
  })
  if (!loading && !user) return (
    <Frame title="Link expirado" text="Este link não é mais válido. Peça um novo para redefinir a senha."
      footer={<Link to="/recuperar-senha" className={link}>Pedir novo link</Link>} />
  )
  return (
    <Frame title="Criar nova senha">
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="Nova senha" name="password" type="password" autoComplete="new-password" minLength={8} required hint="Pelo menos 8 caracteres." />
        {message}
        <Button type="submit" size="lg" busy={busy} className="w-full">Salvar senha</Button>
      </form>
    </Frame>
  )
}
