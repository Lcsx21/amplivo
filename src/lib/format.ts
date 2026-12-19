import type { Cycle } from './types'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const brl = (cents: number) => currency.format(cents / 100)
/** Sem centavos quando o valor é redondo, para vitrines de preço. */
export const brlShort = (cents: number) => (cents % 100 ? brl(cents) : brl(cents).replace(/,00$/, ''))

/** "1.234,56" ou "1234.56" → centavos. Devolve null se não for um valor. */
export function parseBrl(text: string): number | null {
  let t = text.replace(/[R$\s]/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const cents = Math.round(Number(t) * 100)
  return cents <= 2_000_000_000 ? cents : null
}
export const centsToInput = (cents: number | null | undefined) =>
  cents == null ? '' : (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })

// Datas puras (AAAA-MM-DD) não passam por fuso, para não voltar um dia.
const toDate = (v: string) => (v.length === 10 ? new Date(`${v}T12:00:00`) : new Date(v))
export const date = (v: string | null | undefined) => (v ? toDate(v).toLocaleDateString('pt-BR') : '–')
export const dateLong = (v: string) => toDate(v).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
export const dateTime = (v: string) => toDate(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
export const monthLabel = (ym: string, long = false) =>
  new Date(`${ym}-15T12:00:00`).toLocaleDateString('pt-BR', long ? { month: 'long', year: 'numeric' } : { month: 'short' }).replace('.', '')
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

export const perCycle = (c: Cycle) => (c === 'yearly' ? '/ano' : '/mês')
export const fileSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

export function whatsappLink(phone: string | null | undefined, text = '') {
  const d = (phone ?? '').replace(/\D/g, '')
  if (d.length < 10) return null
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
/** Aceita "meusite.com.br" e completa com https://. */
export function normalizeUrl(v: string): string | null {
  const t = v.trim()
  return t ? (/^https?:\/\//i.test(t) ? t : `https://${t}`) : null
}
export const matches = (search: string, ...fields: (string | null | undefined)[]) => {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  return norm(fields.filter(Boolean).join(' ')).includes(norm(search.trim()))
}
