import type { ComparisonRow, Plan } from './types'

const TOPICS: [string, RegExp][] = [
  ['Tipo de site', /landing|site |página/i], ['Design', /design/i], ['Celular e tablet', /responsiv/i], ['Formulários', /formul/i],
  ['Integrações', /integra/i], ['Google (SEO)', /\bseo\b/i], ['Hospedagem', /hospedagem/i], ['Manutenção', /manuten/i], ['Suporte', /suporte|atendimento/i],
]

/** Monta a tabela com os próprios benefícios dos planos. O que um plano não cita fica vazio. */
export function deriveComparison(plans: Plan[]): ComparisonRow[] {
  const rows = new Map<string, Record<string, string>>(TOPICS.map(([label]) => [label, {}]))
  for (const p of plans) for (const f of p.features) {
    const label = TOPICS.find(([, re]) => re.test(f))?.[0] ?? f
    const row = rows.get(label) ?? {}
    row[p.id] = label === f ? 'Sim' : row[p.id] ? `${row[p.id]}; ${f}` : f
    rows.set(label, row)
  }
  return [...rows].filter(([, v]) => Object.keys(v).length).map(([label, values]) => ({ label, values }))
}
export const comparisonOf = (saved: ComparisonRow[] | undefined, plans: Plan[]) => (saved?.length ? saved : deriveComparison(plans))
