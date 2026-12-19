import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { must, supabase } from '../lib/supabase'
import { MonthChart } from './Charts'
import { Load } from './ui'

const count = (v: number) => Math.round(v).toLocaleString('pt-BR')

/** Visitas e contatos por mês. Sem nenhum registro ainda, mostra o que quem chama quiser. */
export function SiteResults({ projectId, empty }: { projectId: string; empty: ReactNode }) {
  const q = useQuery({
    queryKey: ['site-report', projectId],
    queryFn: async () => (await must(supabase.rpc('site_report', { p_project: projectId, p_months: 12 }))) as { month: string; visits: number; contacts: number }[],
  })
  return (
    <Load query={q}>{(rows) => rows.every((r) => !r.visits && !r.contacts) ? empty : (
      <div className="grid gap-6 lg:grid-cols-2">
        <MonthChart title="Visitas por mês" points={rows.map((r) => ({ month: r.month, value: r.visits }))} format={count} integer />
        <MonthChart title="Contatos iniciados pelo site" points={rows.map((r) => ({ month: r.month, value: r.contacts }))} format={count} integer />
      </div>
    )}</Load>
  )
}
