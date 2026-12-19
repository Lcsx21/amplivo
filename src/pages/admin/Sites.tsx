import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Globe, RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { Badge, Button, Card, Empty, Load, PageHeader, Table } from '../../components/ui'
import { useAction, usePageTitle } from '../../lib/context'
import { date, dateTime, today } from '../../lib/format'
import type { Tone } from '../../lib/labels'
import { callFunction, fetchAs, supabase } from '../../lib/supabase'
import type { ProjectStatus } from '../../lib/types'

interface SiteRow {
  id: string; name: string; status: ProjectStatus; published_url: string | null; domain: string | null; domain_expires_on: string | null
  site_status: 'up' | 'down' | null; site_checked_at: string | null; site_down_since: string | null; site_error: string | null
  client: { name: string }
}

/** Dias até a data, contando a partir de hoje no horário de Brasília. */
export const daysUntil = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000)

export function domainBadge(day: string | null): { label: string; tone: Tone } | null {
  if (!day) return null
  const d = daysUntil(day)
  if (d < 0) return { label: 'Vencido', tone: 'bad' }
  if (d === 0) return { label: 'Vence hoje', tone: 'bad' }
  if (d <= 30) return { label: d === 1 ? 'Vence amanhã' : `Vence em ${d} dias`, tone: 'warn' }
  return null
}

const COLUMNS = 'id, name, status, published_url, domain, domain_expires_on, site_status, site_checked_at, site_down_since, site_error, client:clients(name)'

export function SitesAdmin() {
  usePageTitle('Sites no ar')
  const { run, busy } = useAction()
  const q = useQuery({
    queryKey: ['sites'], refetchInterval: 60_000,
    queryFn: async () => {
      const rows = await fetchAs<SiteRow[]>(supabase.from('projects').select(COLUMNS))
      // Fora do ar primeiro, depois o domínio que vence antes.
      const rank = (r: SiteRow) => (r.status === 'published' && r.site_status === 'down' ? 0 : 1)
      return rows.filter((r) => r.status === 'published' || r.domain_expires_on)
        .sort((a, b) => rank(a) - rank(b) || (a.domain_expires_on ?? '9999').localeCompare(b.domain_expires_on ?? '9999') || a.name.localeCompare(b.name))
    },
  })
  return (
    <>
      <PageHeader title="Sites no ar" description="Conferimos os sites publicados a cada 10 minutos. Se um deles cair ou o domínio estiver para vencer, você recebe um aviso.">
        <Button variant="secondary" icon={RefreshCw} busy={busy} onClick={() => run(() => callFunction('check-sites'), 'Verificação concluída.')}>Verificar agora</Button>
      </PageHeader>
      <Load query={q}>{(rows) => (
        <Card>
          <Table head={['Site', 'Situação', 'Última verificação', 'Domínio', 'Vencimento do domínio']}
            empty={<Empty icon={Globe} title="Nenhum site publicado ainda">Quando um projeto for publicado com o link definitivo, ele aparece aqui.</Empty>}>
            {rows.map((r) => {
              const due = domainBadge(r.domain_expires_on)
              return (
                <tr key={r.id}>
                  <td className="min-w-52">
                    <Link to={`/admin/projetos/${r.id}`} className="font-medium hover:text-accent">{r.name}</Link>
                    <span className="block text-[13px] text-muted">{r.client.name}{r.published_url && <> · <a href={r.published_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-ink">{r.published_url.replace(/^https?:\/\//, '').replace(/\/$/, '')}<ArrowUpRight className="size-3" aria-hidden /></a></>}</span>
                  </td>
                  <td className="min-w-44">
                    {r.status !== 'published' ? <Badge label="Não publicado" tone="neutral" />
                      : r.site_status === 'down' ? <>
                        <Badge label="Fora do ar" tone="bad" />
                        <span className="mt-1 block text-[13px] text-body">{r.site_error}{r.site_down_since && `, desde ${dateTime(r.site_down_since)}`}</span>
                      </>
                      : r.site_status === 'up' ? <Badge label="No ar" tone="good" /> : <Badge label="Aguardando verificação" tone="neutral" />}
                  </td>
                  <td className="tnum whitespace-nowrap text-body">{r.site_checked_at ? dateTime(r.site_checked_at) : '–'}</td>
                  <td className="text-body">{r.domain ?? '–'}</td>
                  <td className="whitespace-nowrap">
                    {r.domain_expires_on ? <><span className="tnum">{date(r.domain_expires_on)}</span>{due && <span className="ml-2"><Badge {...due} /></span>}</>
                      : <Link to={`/admin/projetos/${r.id}`} className="text-[13px] text-accent hover:underline">Informar data</Link>}
                  </td>
                </tr>
              )
            })}
          </Table>
        </Card>
      )}</Load>
    </>
  )
}
