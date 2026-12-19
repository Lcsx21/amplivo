import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { BrowserFrame } from '../../components/Concepts'
import { useImage } from '../../components/Preview'
import { useNotifications } from '../../components/Shell'
import { Steps, Timeline } from '../../components/Shared'
import { Badge, ButtonLink, Callout, ExternalButton, Load, PageHeader, Panel, Stat, StatGrid } from '../../components/ui'
import { useAuth, usePageTitle } from '../../lib/context'
import { date, dateTime } from '../../lib/format'
import { PROJECT_STATUS, SUBSCRIPTION_STATUS } from '../../lib/labels'
import { Celebration, ShareButton, Welcome } from './Moments'
import { useWorkspace, type MyProject, type MySubscription } from './ClientArea'

/** Uma única próxima ação, para a pessoa nunca ficar sem saber o que fazer. */
function nextStep(sub: MySubscription | null, p: MyProject | undefined) {
  if (p?.status === 'awaiting_approval' && !p.approved_at) return { title: 'A prévia do seu site está pronta', text: 'Confira e aprove para publicarmos, ou peça ajustes.', to: '/app/projeto', cta: 'Conferir prévia' }
  if (p?.briefing.status === 'draft') return { title: 'Preencha o briefing', text: 'É com ele que começamos a desenhar o seu site. Você pode salvar e continuar depois.', to: '/app/briefing', cta: 'Abrir briefing' }
  if (sub?.status === 'pending') return { title: 'Falta concluir o pagamento', text: `Seu plano ${sub.plan.name} é ativado assim que o pagamento for confirmado.`, to: '/app/financeiro', cta: 'Concluir pagamento' }
  if (!sub || (sub.status === 'cancelled' && !p)) return { title: 'Escolha o seu plano', text: 'Assine para abrir o projeto e enviar as informações do seu negócio.', to: '/app/assinar', cta: 'Ver planos' }
  return null
}

/** O site como ele está hoje: a tela mais recente enviada pela equipe ou, sem nenhuma, o endereço em destaque. */
function MySite({ p }: { p: MyProject }) {
  const shot = p.files.find((f) => f.kind === 'preview')
  const url = p.published_url ?? p.preview_url
  if (!shot && !url) return null
  const address = url?.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return (
    <section className="grid items-center gap-x-10 gap-y-6 rounded-lg bg-tint p-4 sm:p-7 lg:grid-cols-[1.5fr_1fr]">
      <BrowserFrame address={address ?? p.name}>
        <div className="relative aspect-[16/9] overflow-hidden">
          {shot ? <Shot path={shot.storage_path} name={p.name} />
            : <div className="grid size-full place-items-center bg-accent p-6 text-on-accent"><p className="display text-center text-[26px] break-all sm:text-[38px]">{address}</p></div>}
        </div>
      </BrowserFrame>
      <div className="px-1 pb-2">
        <Badge {...PROJECT_STATUS[p.status]} />
        <h2 className="display mt-4 text-[32px]">{p.published_url ? 'Seu site está no ar' : 'Seu site está tomando forma'}</h2>
        <p className="mt-2.5 text-body">{p.published_url ? 'Divulgue o endereço nas suas redes e no seu cartão.' : shot ? 'Esta é a tela mais recente. Marque nela o que você quer mudar.' : 'A prévia já pode ser visitada.'}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {shot && p.status !== 'published' && <ButtonLink to="/app/previa">Comentar a tela</ButtonLink>}
          {p.published_url && p.status === 'published' && <ShareButton url={p.published_url} />}
          {url && <ExternalButton icon={ArrowUpRight} href={url}>{p.published_url ? 'Abrir site' : 'Abrir prévia'}</ExternalButton>}
          {p.status === 'published' && <ButtonLink variant="secondary" to="/app/resultados">Ver resultados</ButtonLink>}
        </div>
      </div>
    </section>
  )
}
function Shot({ path, name }: { path: string; name: string }) {
  const { data } = useImage(path)
  return data ? <div className="absolute inset-0 [container-type:size]"><img src={data} alt={`Tela de ${name}`} className="animate-pan min-h-full w-full object-cover object-top [animation-play-state:paused] hover:[animation-play-state:running]" /></div> : null
}

export default function Overview() {
  usePageTitle('Início')
  const { profile } = useAuth()
  const q = useWorkspace()
  const { data: notes = [] } = useNotifications()
  const first = profile?.full_name.split(' ')[0]
  return (
    <>
      <PageHeader title={first ? `Olá, ${first}` : 'Olá'} description="Acompanhe o seu site, do briefing à publicação." />
      <Load query={q}>{({ projects, subscription: sub }) => {
        const p = projects[0]
        const step = nextStep(sub, p)
        return (
          <div className="space-y-6">
            {step && (
              <Callout title={step.title} action={<ButtonLink to={step.to} variant="light" size="lg">{step.cta}</ButtonLink>}>{step.text}</Callout>
            )}
            <Welcome project={p} />
            {p && <><MySite p={p} /><Celebration p={p} /></>}
            {p && (
              <Panel title={p.name} action={<Link to="/app/projeto" className="text-sm font-medium text-accent hover:underline">Ver detalhes</Link>}>
                <Steps status={p.status} />
              </Panel>
            )}
            <StatGrid>
              <Stat label="Plano" value={sub && sub.status !== 'cancelled' ? sub.plan.name : 'Nenhum'} />
              <Stat label="Assinatura" value={sub ? <Badge {...SUBSCRIPTION_STATUS[sub.status]} /> : '–'} />
              <Stat label="Projeto" value={p ? <Badge {...PROJECT_STATUS[p.status]} /> : '–'} />
              <Stat label={p?.status === 'published' ? 'Publicado em' : 'Entrega estimada'} value={p?.status === 'published' ? date(p.published_at) : p?.due_date ? date(p.due_date) : p ? 'A definir' : '–'} />
            </StatGrid>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              {p && <Panel title="Últimas atualizações"><Timeline updates={p.updates.slice(0, 4)} /></Panel>}
              <Panel title="Notificações">
                {notes.length ? (
                  <ul className="space-y-4">{notes.slice(0, 4).map((n) => (
                    <li key={n.id}><Link to={n.link ?? '/app'} className="font-medium hover:text-accent">{n.title}</Link>
                      <p className="line-clamp-2 text-body">{n.body}</p><time className="text-[13px] text-muted">{dateTime(n.created_at)}</time></li>
                  ))}</ul>
                ) : <p className="text-body">Nenhuma notificação por enquanto.</p>}
              </Panel>
            </div>
          </div>
        )
      }}</Load>
    </>
  )
}
