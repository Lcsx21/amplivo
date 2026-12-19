import { Moon, Sun, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react'
import { Link } from 'react-router'
import { errorText, publicUrl } from '../lib/supabase'
import { useSettings } from '../lib/context'
import type { Tone } from '../lib/labels'
import { useTheme } from '../lib/theme'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ------------------------------------------------------------------ marca
export function Logo({ to = '/', dark }: { to?: string; dark?: boolean }) {
  const s = useSettings()
  const image = publicUrl(s.logo_path)
  return (
    <Link to={to} className={cx('inline-flex items-center gap-2.5 text-[18px] font-semibold tracking-tight', dark ? 'text-white' : 'text-ink')}>
      {image ? <img src={image} alt={s.platform_name} className={cx('h-8 max-w-40 object-contain object-left', dark ? 'rounded-md bg-white px-2 py-1' : 'dark:rounded-md dark:bg-white dark:px-2 dark:py-1')} /> : (
        <>
          <svg viewBox="0 0 24 24" className="size-[26px]" aria-hidden>
            {/* Um "A" feito de barras que sobem; a perna direita leva a segunda cor. */}
            <path d="M1 22v-4.5l4.5-9V22zM7 22V5.5l2-4h2.5V22z" className={dark ? 'fill-white' : 'fill-accent-text'} /><path d="M13 1.5h1.6L23 22h-5.4L13 10.2z" className="fill-second" />
          </svg>
          {s.platform_name}
        </>
      )}
    </Link>
  )
}

// ------------------------------------------------------------------ botões
const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:brightness-110 active:brightness-95',
  dark: 'bg-ink text-page hover:bg-ink/88',
  secondary: 'border border-line bg-card text-ink hover:border-ink/30 hover:bg-surface',
  ghost: 'text-body hover:bg-surface hover:text-ink',
  /** Segunda cor: só para a ação mais importante da tela. */
  spark: 'bg-second text-on-second hover:brightness-105 active:brightness-95',
  light: 'bg-white text-night hover:bg-white/88',
  outline: 'border border-current/35 hover:bg-white/10',
  danger: 'border border-bad/30 bg-card text-bad hover:bg-bad/5',
}
const SIZES = { sm: 'h-8 px-3 text-[13px]', md: 'h-10 px-4 text-sm', lg: 'h-[52px] px-6 text-base' }
interface Look { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; icon?: LucideIcon }
export const buttonClass = ({ variant = 'primary', size = 'md' }: Look = {}) =>
  cx('inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition duration-150 disabled:opacity-50', VARIANTS[variant], SIZES[size])

export function Button({ variant, size, icon: Icon, busy, className, children, ...p }: Look & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} disabled={busy || p.disabled} aria-busy={busy} className={cx(buttonClass({ variant, size }), className)}>
      {busy ? <Spinner /> : Icon && <Icon className="size-4" aria-hidden />}
      {children}
    </button>
  )
}
export function ButtonLink({ variant, size, icon: Icon, className, children, ...p }: Look & ComponentProps<typeof Link>) {
  return <Link {...p} className={cx(buttonClass({ variant, size }), className)}>{Icon && <Icon className="size-4" aria-hidden />}{children}</Link>
}
export function ExternalButton({ variant = 'secondary', size, icon: Icon, className, children, ...p }: Look & ComponentProps<'a'>) {
  return <a target="_blank" rel="noreferrer" {...p} className={cx(buttonClass({ variant, size }), className)}>{Icon && <Icon className="size-4" aria-hidden />}{children}</a>
}
export const Spinner = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cx('animate-spin', className)} aria-hidden>
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" opacity=".2" />
    <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

/** Alterna entre modo claro e escuro. row: com o nome ao lado, para o menu lateral escuro. */
export function ThemeToggle({ row, className }: { row?: boolean; className?: string }) {
  const { dark, toggle } = useTheme()
  const Icon = dark ? Sun : Moon
  const label = dark ? 'Modo claro' : 'Modo escuro'
  return row
    ? <button type="button" onClick={toggle} className={cx('flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-white/72 transition-colors hover:bg-white/7 hover:text-white lg:h-9', className)}><Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />{label}</button>
    : <button type="button" onClick={toggle} aria-label={label} title={label} className={cx('grid size-10 shrink-0 place-items-center rounded-md text-body hover:bg-surface hover:text-ink', className)}><Icon className="size-[18px]" aria-hidden /></button>
}

// ------------------------------------------------------------------ formulários
const control = 'w-full rounded-md border border-line bg-card px-3 text-[15px] text-ink transition placeholder:text-muted/70 hover:border-ink/25 focus:border-accent focus:outline-2 focus:outline-offset-0 focus:outline-accent/20 disabled:bg-surface disabled:text-body'

export function Field({ label, hint, optional, children, className }: {
  label: string; hint?: ReactNode; optional?: boolean; className?: string; children: (id: string, hintId?: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}{optional && <span className="font-normal text-muted"> (opcional)</span>}
      </label>
      {children(id, hint ? `${id}-h` : undefined)}
      {hint && <p id={`${id}-h`} className="mt-1.5 text-[13px] text-muted">{hint}</p>}
    </div>
  )
}
interface FieldProps { label: string; hint?: ReactNode; optional?: boolean; wrapClass?: string }
export const Input = ({ label, hint, optional, wrapClass, ...p }: FieldProps & ComponentProps<'input'>) => (
  <Field {...{ label, hint, optional }} className={wrapClass}>
    {(id, h) => <input id={id} aria-describedby={h} {...p} className={cx(control, 'h-10', p.className)} />}
  </Field>
)
export const Textarea = ({ label, hint, optional, wrapClass, ...p }: FieldProps & ComponentProps<'textarea'>) => (
  <Field {...{ label, hint, optional }} className={wrapClass}>
    {(id, h) => <textarea id={id} aria-describedby={h} rows={4} {...p} className={cx(control, 'py-2.5', p.className)} />}
  </Field>
)
export const Select = ({ label, hint, optional, wrapClass, children, ...p }: FieldProps & ComponentProps<'select'>) => (
  <Field {...{ label, hint, optional }} className={wrapClass}>
    {(id, h) => <select id={id} aria-describedby={h} {...p} className={cx(control, 'h-10')}>{children}</select>}
  </Field>
)
/** Select sem rótulo visível, para filtros e tabelas. */
export const MiniSelect = ({ label, children, ...p }: { label: string } & ComponentProps<'select'>) => (
  <select aria-label={label} {...p} className={cx('h-9 rounded-md border border-line bg-card px-2.5 text-sm hover:border-ink/25', p.className)}>{children}</select>
)
export const Checkbox = ({ label, hint, ...p }: { label: ReactNode; hint?: string } & ComponentProps<'input'>) => (
  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
    <input type="checkbox" {...p} className="mt-0.5 size-4 accent-accent" />
    <span>{label}{hint && <span className="block text-[13px] text-muted">{hint}</span>}</span>
  </label>
)
export const SearchInput = (p: ComponentProps<'input'>) => (
  <input type="search" aria-label={p.placeholder} {...p} className={cx(control, 'h-9 max-w-72 text-sm')} />
)

// ------------------------------------------------------------------ superfícies
/** As barras do logotipo em tamanho de cenário. O pai precisa de relative e overflow-hidden. */
export const Bars = ({ className, heights = [16, 24, 34, 46, 60, 77, 96] }: { className?: string; heights?: number[] }) => (
  <div aria-hidden className={cx('pointer-events-none absolute inset-0 flex items-end gap-[1.6%]', className)}>
    {heights.map((h, i) => <span key={i} className="animate-grow flex-1 rounded-t-lg bg-current opacity-[0.085]" style={{ height: `${h}%`, animationDelay: `${i * 60}ms` }} />)}
  </div>
)
/** Aviso em bloco de cor, para a única coisa que pede ação na tela. */
export const Callout = ({ title, children, action, className }: { title: string; children: ReactNode; action: ReactNode; className?: string }) => (
  <section className={cx('relative isolate overflow-hidden rounded-lg bg-accent text-on-accent', className)}>
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 p-6 sm:p-8">
      <div className="max-w-xl"><h2 className="display text-[28px]">{title}</h2><p className="mt-2.5 opacity-85">{children}</p></div>
      {action}
    </div>
  </section>
)
export const Avatar = ({ name, className }: { name: string; className?: string }) => (
  <span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-full bg-tint-2 text-xs font-semibold text-ink', className)}>
    {name.trim().split(/\s+/).filter((_, i, l) => i === 0 || i === l.length - 1).map((w) => w[0]).join('').toUpperCase() || '–'}
  </span>
)
export const Card = ({ className, ...p }: ComponentProps<'section'>) => (
  <section {...p} className={cx('rounded-lg border border-line bg-card text-ink shadow-card', className)} />
)
export function Panel({ title, action, children, className, flush }: { title: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <Card className={className}>
      <header className={cx('flex min-h-14 flex-wrap items-center justify-between gap-2 px-5 pt-3.5 pb-2.5', flush && 'border-b border-line')}>
        <h2 className="text-base tracking-tight">{title}</h2>{action}
      </header>
      <div className={flush ? '' : 'p-5 pt-2'}>{children}</div>
    </Card>
  )
}
export function PageHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="display text-[34px] break-words sm:text-[40px]">{title}</h1>
        {description && <div className="mt-2.5 max-w-2xl text-body">{description}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  )
}
const TONES: Record<Tone, string> = {
  neutral: 'bg-ink/6 text-body', accent: 'bg-accent/10 text-accent', good: 'bg-good/10 text-good',
  warn: 'bg-warn/12 text-warn', bad: 'bg-bad/10 text-bad',
}
export const Badge = ({ label, tone }: { label: string; tone: Tone }) => (
  <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] leading-5 font-medium tracking-normal whitespace-nowrap [font-stretch:100%]', TONES[tone])}>
    <span className="size-1.5 rounded-full bg-current" />{label}
  </span>
)
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="bg-card px-5 py-5">
    <p className="text-[13px] text-muted">{label}</p>
    <p className="display mt-2.5 flex min-h-8 items-center text-[28px]">{value}</p>
    {note && <p className="mt-1.5 text-[13px] text-muted">{note}</p>}
  </div>
)
/** Grade de indicadores separada por linhas finas. */
export const StatGrid = ({ children, className = 'grid-cols-2 lg:grid-cols-4' }: { children: ReactNode; className?: string }) => (
  <div className={cx('grid gap-px overflow-hidden rounded-lg border border-line bg-line shadow-card', className)}>{children}</div>
)
export const Details = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="divide-y divide-line">
    {rows.map(([k, v]) => (
      <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
        <dt className="text-muted">{k}</dt><dd className="min-w-0 font-medium break-words">{v || '–'}</dd>
      </div>
    ))}
  </dl>
)

// ------------------------------------------------------------------ estados
export function Empty({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon && <span className="mb-5 grid size-14 place-items-center rounded-lg bg-tint text-accent"><Icon className="size-6" strokeWidth={1.75} aria-hidden /></span>}
      <p className="text-lg font-semibold tracking-tight">{title}</p>
      {children && <p className="mt-1 max-w-md text-body">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export const Loading = () => (
  <div role="status" aria-label="Carregando" className="space-y-3">
    {[40, 100, 100, 72].map((w, i) => <div key={i} className="h-11 animate-pulse rounded-md bg-ink/5" style={{ width: `${w}%` }} />)}
  </div>
)
interface Queryish<T> { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown }
/** Cobre carregando e erro; só desenha o conteúdo quando há dados. */
export function Load<T>({ query, children }: { query: Queryish<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isPending) return <Loading />
  return (
    <Card><Empty title="Não foi possível carregar" action={<Button variant="secondary" onClick={() => query.refetch()}>Tentar de novo</Button>}>
      {errorText(query.error)}
    </Empty></Card>
  )
}

// ------------------------------------------------------------------ tabela
export function Table({ head, children, empty }: { head: string[]; children: ReactNode[]; empty: ReactNode }) {
  if (!children.length) return <>{empty}</>
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b border-line bg-surface/70">
          {head.map((h, i) => <th key={i} scope="col" className="px-5 py-2.5 text-[13px] font-medium whitespace-nowrap text-muted">{h || <span className="sr-only">Ações</span>}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line [&_td]:px-5 [&_td]:py-3 [&_tr:hover]:bg-surface/60">{children}</tbody>
      </table>
    </div>
  )
}

// ------------------------------------------------------------------ janela
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose() } }}
      className={cx('m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] overflow-y-auto rounded-lg border border-line bg-card p-0 text-ink shadow-pop', wide ? 'max-w-2xl' : 'max-w-lg')}>
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-card py-3 pr-3 pl-6">
        <h2 className="text-lg">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-9 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"><X className="size-4" /></button>
      </header>
      <div className="p-6">{children}</div>
    </dialog>
  )
}
export function Confirm({ title, children, action, onConfirm, onClose, busy, danger = true }: {
  title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void; busy?: boolean; danger?: boolean
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="text-body">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Voltar</Button>
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>{action}</Button>
      </div>
    </Modal>
  )
}
export const FormActions = ({ busy, submit, onCancel }: { busy?: boolean; submit: string; onCancel?: () => void }) => (
  <div className="flex justify-end gap-2 pt-2">
    {onCancel && <Button variant="secondary" onClick={onCancel}>Cancelar</Button>}
    <Button type="submit" busy={busy}>{submit}</Button>
  </div>
)
/** Lê um <form> como textos já sem espaços nas pontas. */
export const formValues = (form: HTMLFormElement) =>
  Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, (v as string).trim()])) as Record<string, string>
