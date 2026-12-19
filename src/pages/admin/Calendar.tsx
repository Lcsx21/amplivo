import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Load, PageHeader, cx } from '../../components/ui'
import { usePageTitle } from '../../lib/context'
import { monthLabel, today } from '../../lib/format'
import { fetchAs, supabase } from '../../lib/supabase'
import type { Project, Task } from '../../lib/types'

interface Entry { id: string; day: string; title: string; sub: string; to: string; kind: 'project' | 'task'; done: boolean }
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const iso = (d: Date) => d.toISOString().slice(0, 10)
const shift = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); return iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7) }
/** Semanas inteiras que cobrem o mês. Contas em UTC para o dia nunca escorregar. */
function daysOf(ym: string) {
  const first = new Date(`${ym}-01T00:00:00Z`)
  const start = first.getTime() - first.getUTCDay() * 86_400_000
  const last = new Date(`${shift(ym, 1)}-01T00:00:00Z`).getTime()
  return Array.from({ length: Math.ceil((last - start) / 604_800_000) * 7 }, (_, i) => iso(new Date(start + i * 86_400_000)))
}

/** Prazos de projetos e tarefas, mês a mês. */
export function CalendarPage() {
  usePageTitle('Calendário')
  const now = today()
  const [ym, setYm] = useState(now.slice(0, 7))
  const days = daysOf(ym)
  const [from, to] = [days[0], days[days.length - 1]]
  const q = useQuery({
    queryKey: ['calendar', ym],
    queryFn: async (): Promise<Entry[]> => {
      const [projects, tasks] = await Promise.all([
        fetchAs<(Project & { client: { name: string } })[]>(supabase.from('projects').select('*, client:clients(name)').gte('due_date', from).lte('due_date', to)),
        fetchAs<(Task & { project: { name: string } })[]>(supabase.from('project_tasks').select('*, project:projects(name)').gte('due_date', from).lte('due_date', to)),
      ])
      return [
        ...projects!.map((p) => ({ id: p.id, day: p.due_date!, title: p.name, sub: `Entrega, ${p.client.name}`, to: `/admin/projetos/${p.id}`, kind: 'project' as const, done: p.status === 'published' })),
        ...tasks!.map((t) => ({ id: t.id, day: t.due_date!, title: t.title, sub: [t.project.name, t.assignee].filter(Boolean).join(', '), to: `/admin/projetos/${t.project_id}`, kind: 'task' as const, done: Boolean(t.done_at) })),
      ]
    },
  })
  const item = (e: Entry, compact?: boolean) => {
    const late = !e.done && e.day < now
    return (
      <Link key={e.id} to={e.to} title={`${e.title}. ${e.sub}${late ? '. Atrasado' : e.done ? '. Concluído' : ''}`}
        className={cx('block rounded-[6px] px-2 py-1.5 leading-snug', compact ? 'text-[12.5px]' : 'text-sm',
          late ? 'bg-bad/12 text-bad' : e.done ? 'bg-ink/5 text-muted line-through' : e.kind === 'project' ? 'bg-accent text-on-accent' : 'bg-tint-2 text-ink')}>
        <span className={cx('block font-medium', compact && 'truncate')}>{e.title}</span>
        {!compact && <span className="opacity-80">{late ? `Atrasado. ${e.sub}` : e.sub}</span>}
      </Link>
    )
  }
  return (
    <>
      <PageHeader title="Calendário" description="As entregas dos projetos e os prazos das tarefas.">
        {ym !== now.slice(0, 7) && <Button variant="ghost" onClick={() => setYm(now.slice(0, 7))}>Hoje</Button>}
        <Button variant="secondary" aria-label="Mês anterior" onClick={() => setYm(shift(ym, -1))}><ChevronLeft className="size-4" /></Button>
        <Button variant="secondary" aria-label="Próximo mês" onClick={() => setYm(shift(ym, 1))}><ChevronRight className="size-4" /></Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
        <h2 className="display text-[26px] first-letter:uppercase" aria-live="polite">{monthLabel(ym, true)}</h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-body">
          {[['bg-accent', 'Entrega de projeto'], ['bg-tint-3', 'Tarefa'], ['bg-bad', 'Atrasado']].map(([c, l]) => <li key={l} className="flex items-center gap-2"><span className={cx('size-2.5 rounded-[3px]', c)} />{l}</li>)}
        </ul>
      </div>
      <Load query={q}>{(entries) => {
        const inMonth = entries.filter((e) => e.day.startsWith(ym))
        const agenda = [...new Set(inMonth.map((e) => e.day))].sort()
        return (
          <>
            <div className="hidden overflow-hidden rounded-lg border border-line bg-line shadow-card md:block">
              <div className="grid grid-cols-7 gap-px">
                {WEEK.map((w) => <div key={w} className="bg-surface px-3 py-2 text-[13px] text-muted">{w}</div>)}
                {days.map((d) => {
                  const list = entries.filter((e) => e.day === d)
                  return (
                    <div key={d} className={cx('min-h-28 min-w-0 space-y-1 p-1.5', d.startsWith(ym) ? 'bg-card' : 'bg-surface')}>
                      <time dateTime={d} className={cx('tnum mb-1 grid size-7 place-items-center rounded-full text-[13px]', d === now ? 'bg-ink font-semibold text-page' : d.startsWith(ym) ? 'text-body' : 'text-muted')}>{Number(d.slice(8))}</time>
                      {list.slice(0, 3).map((e) => item(e, true))}
                      {list.length > 3 && <details className="text-[12.5px]"><summary className="px-2 text-muted hover:text-ink">mais {list.length - 3}</summary><div className="mt-1 space-y-1">{list.slice(3).map((e) => item(e, true))}</div></details>}
                    </div>
                  )
                })}
              </div>
            </div>
            <ul className="space-y-4 md:hidden">
              {agenda.map((d) => (
                <li key={d} className="flex gap-4"><time dateTime={d} className="display tnum w-9 shrink-0 text-[28px]">{Number(d.slice(8))}<span className="mt-1 block font-sans text-[13px] font-normal tracking-normal text-muted">{WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span></time>
                  <div className="min-w-0 flex-1 space-y-1.5">{inMonth.filter((e) => e.day === d).map((e) => item(e))}</div></li>
              ))}
            </ul>
            {!inMonth.length && <p className="mt-6 text-body">Nenhum prazo neste mês. Defina a entrega na página do projeto ou a data em uma tarefa.</p>}
          </>
        )
      }}</Load>
    </>
  )
}
