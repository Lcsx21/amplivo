import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { ButtonLink, Card, Empty, Loading } from '../../components/ui'
import { useAuth, usePageTitle } from '../../lib/context'
import { brl, date, perCycle } from '../../lib/format'
import { errorText, must, supabase } from '../../lib/supabase'
import type { PublicProposal } from '../../lib/types'
import { PublicLayout } from './PublicLayout'

export const useProposal = (token: string | null | undefined) => useQuery({
  queryKey: ['proposal', token], enabled: Boolean(token), retry: false, staleTime: 60_000,
  queryFn: async () => (await must(supabase.rpc('get_proposal', { p_token: token }))) as PublicProposal | null,
})

/** A proposta que a pessoa recebeu pelo link. Não aparece em buscadores. */
export default function ProposalPage() {
  const { token } = useParams()
  const { profile } = useAuth()
  const q = useProposal(token)
  const p = q.data
  usePageTitle(p?.title ?? 'Proposta')
  useEffect(() => {
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
    document.head.append(meta)
    return () => meta.remove()
  }, [])
  const target = `/app/assinar?proposta=${token}`
  const wrap = 'mx-auto max-w-[860px] px-5 py-14 sm:py-20'

  if (q.isPending) return <PublicLayout><div className={wrap}><Loading /></div></PublicLayout>
  if (!p) return <PublicLayout><div className={wrap}><Card><Empty title={q.error ? 'Não foi possível abrir a proposta' : 'Proposta não encontrada'}>{q.error ? errorText(q.error) : 'Confira se o link está completo. Ele chega inteiro por e-mail ou WhatsApp.'}</Empty></Card></div></PublicLayout>

  return (
    <PublicLayout>
      <article className={wrap}>
        <p className="text-body">Proposta para {p.name}</p>
        <h1 className="display mt-2 text-[36px] sm:text-[48px]">{p.title}</h1>
        {p.message && <p className="mt-6 max-w-2xl text-lg whitespace-pre-line text-body">{p.message}</p>}
        <Card className="mt-10 p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div><h2 className="text-xl">Plano {p.plan_name}</h2>{p.plan_description && <p className="mt-1 max-w-md text-body">{p.plan_description}</p>}</div>
            <p className="flex items-baseline gap-1.5"><span className="display tnum text-[40px]">{brl(p.price_cents)}</span><span className="text-body">{p.cycle === 'yearly' ? 'por ano' : 'por mês'}</span></p>
          </div>
          {p.features.length > 0 && <ul className="mt-6 grid gap-x-8 gap-y-2.5 border-t border-line pt-6 sm:grid-cols-2">
            {p.features.map((f) => <li key={f} className="flex gap-3"><Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden />{f}</li>)}
          </ul>}
          {p.conditions && <p className="mt-6 text-[13px] whitespace-pre-line text-muted">{p.conditions}</p>}
        </Card>
        <div className="mt-8">
          {p.state === 'open' ? (
            profile?.role === 'admin' ? <p className="rounded-md bg-surface px-4 py-3 text-body">Você está vendo a proposta como o cliente verá. Só o cliente aceita.</p> : (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <ButtonLink size="lg" to={profile ? target : `/cadastro?voltar=${encodeURIComponent(target)}`}>Aceitar e contratar</ButtonLink>
                <p className="text-[13px] text-body">Válida até {date(p.valid_until)}.{!profile && <> Já tem conta? <Link to={`/entrar?voltar=${encodeURIComponent(target)}`} className="font-medium text-accent hover:underline">Entrar</Link></>}</p>
              </div>
            )
          ) : <p className="rounded-md bg-surface px-4 py-3 text-body">{{
            accepted: <>Esta proposta já foi aceita.{profile?.role === 'client' && <> <Link to={target} className="font-medium text-accent hover:underline">Concluir o pagamento</Link></>}</>,
            expired: <>Esta proposta venceu em {date(p.valid_until)}. Fale com a gente para receber uma nova.</>,
            cancelled: <>Esta proposta foi cancelada. Fale com a gente se ainda tiver interesse.</>,
          }[p.state]}</p>}
          {p.state === 'open' && !profile && <p className="mt-4 text-[13px] text-muted">Ao aceitar, você cria a sua conta e paga por Pix ou cartão. O valor {brl(p.price_cents)}{perCycle(p.cycle)} vale para a sua assinatura.</p>}
        </div>
      </article>
    </PublicLayout>
  )
}
