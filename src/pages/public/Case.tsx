import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { BeforeAfter } from '../../components/BeforeAfter'
import { BrowserFrame } from '../../components/Concepts'
import { ButtonLink, Card, Empty, ExternalButton, Load } from '../../components/ui'
import { usePageTitle } from '../../lib/context'
import { fetchAs, publicUrl, supabase } from '../../lib/supabase'
import type { PortfolioItem } from '../../lib/types'
import { PublicLayout } from './PublicLayout'

/** Página de um projeto do portfólio. Só aparecem as partes que o admin preencheu. */
export default function Case() {
  const { id } = useParams()
  const q = useQuery({ queryKey: ['public-portfolio'], queryFn: () => fetchAs<PortfolioItem[]>(supabase.from('portfolio').select('*').eq('published', true).order('sort_order')) })
  const list = q.data ?? []
  const index = list.findIndex((i) => i.id === id)
  const p = list[index]
  const next = list.length > 1 ? list[(index + 1) % list.length] : undefined
  usePageTitle(p?.title ?? 'Projeto')
  useEffect(() => { window.scrollTo(0, 0) }, [id])
  const story = p ? ([['O desafio', p.challenge], ['A solução', p.solution], ['O resultado', p.result]] as const).filter(([, t]) => t) : []

  return (
    <PublicLayout hasPortfolio={list.length > 0}>
      <div className="min-h-[70vh]">
        <Load query={q}>{() => !p ? (
          <div className="mx-auto max-w-[1200px] px-5 py-20"><Card><Empty title="Projeto não encontrado" action={<ButtonLink to="/">Ir para o início</ButtonLink>}>Ele pode ter saído do portfólio.</Empty></Card></div>
        ) : (
          <article>
            <header>
              <div>
                <div className="mx-auto max-w-[1200px] px-5 pt-14 pb-12 sm:pt-20">
                  <p className="text-body">{[p.client_name, p.category].filter(Boolean).join(' · ')}</p>
                  <h1 className="display mt-3 max-w-4xl text-[40px] break-words sm:text-[60px]">{p.title}</h1>
                  <div className="mt-7 flex flex-wrap items-end justify-between gap-6">
                    {p.description && <p className="max-w-xl text-lg text-body">{p.description}</p>}
                    {p.url && <ExternalButton size="lg" icon={ArrowUpRight} href={p.url}>Ver site</ExternalButton>}
                  </div>
                </div>
              </div>
              <div className="mx-auto max-w-[1200px] px-5">
                {p.image_path && <BrowserFrame address={p.url?.replace(/^https?:\/\//, '').replace(/\/$/, '')}><img src={publicUrl(p.image_path)!} alt={`Tela do site ${p.title}`} className="w-full" /></BrowserFrame>}
              </div>
            </header>
            {story.length > 0 && (
              <div className="mx-auto max-w-[1200px] px-5 py-20 lg:py-28">
                {story.map(([title, text]) => (
                  <section key={title} className="grid gap-x-16 gap-y-4 border-t border-line py-10 last:border-b lg:grid-cols-[1fr_1.6fr] lg:py-14">
                    <h2 className="display text-[28px] sm:text-[34px]">{title}</h2>
                    <p className="max-w-2xl text-lg whitespace-pre-line text-body">{text}</p>
                  </section>
                ))}
              </div>
            )}
            {p.before_path && p.image_path && (
              <section className="mx-auto max-w-[1200px] px-5 py-14">
                <h2 className="display mb-8 text-[28px] sm:text-[34px]">Antes e depois</h2>
                <BeforeAfter before={publicUrl(p.before_path)!} after={publicUrl(p.image_path)!} title={p.title} />
              </section>
            )}
            {p.gallery.length > 0 && (
              <ul className="mx-auto grid max-w-[1200px] items-start gap-5 px-5 py-14 md:grid-cols-2">
                {p.gallery.map((g, i) => <li key={g} className={i === 0 && p.gallery.length % 2 ? 'md:col-span-2' : ''}><img src={publicUrl(g)!} alt={`${p.title}, tela ${i + 1}`} loading="lazy" className="w-full rounded-lg border border-line" /></li>)}
              </ul>
            )}
            <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-5 py-16">
              <ButtonLink to="/#orcamento" size="lg">Pedir orçamento</ButtonLink>
              {next && <Link to={`/projetos/${next.id}`} className="group text-right"><span className="text-sm text-muted">Próximo projeto</span>
                <span className="display mt-1 flex items-center gap-3 text-[28px] group-hover:text-accent">{next.title}<ArrowRight className="size-6" aria-hidden /></span></Link>}
            </div>
          </article>
        )}</Load>
      </div>
    </PublicLayout>
  )
}
