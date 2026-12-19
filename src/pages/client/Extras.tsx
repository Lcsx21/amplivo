import { useQuery } from '@tanstack/react-query'
import { ChartColumn, MessageCircle, MousePointerClick, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { PreviewBoard } from '../../components/Preview'
import { SiteResults } from '../../components/Results'
import { CopyButton } from '../../components/Shared'
import { Badge, Button, ButtonLink, Card, Confirm, Empty, ExternalButton, FormActions, Load, Modal, PageHeader, Panel, Stat, StatGrid, Table, Textarea, formValues } from '../../components/ui'
import { useAction, useAuth, usePageTitle, useSettings } from '../../lib/context'
import { brl, date } from '../../lib/format'
import { ORDER_STATUS } from '../../lib/labels'
import { callFunction, fetchAs, must, supabase } from '../../lib/supabase'
import type { Addon, AddonOrder, PixCharge } from '../../lib/types'
import { PixModal } from './Billing'
import { WithProject, useWorkspace } from './ClientArea'

// ------------------------------------------------------------------ prévia
export function PreviewPage() {
  usePageTitle('Prévia')
  const { client } = useAuth()
  return <WithProject>{(p) => {
    const files = p.files.filter((f) => f.kind === 'preview')
    return (
      <>
        <PageHeader title="Prévia" description="Clique no ponto exato da tela e diga o que mudar. Nossa equipe recebe o comentário no lugar certo." />
        {files.length ? <Card className="p-5"><PreviewBoard files={files} comments={p.comments} locked={client?.status !== 'active' || p.status === 'published'} /></Card>
          : <Card><Empty icon={MousePointerClick} title="Nenhuma tela para comentar ainda">Quando o layout ficar pronto, as telas aparecem aqui para você marcar os ajustes.</Empty></Card>}
        {p.status === 'published' && files.length > 0 && <p className="mt-4 text-body">O site já foi publicado. Para mudar algo, abra um pedido em Alterações.</p>}
      </>
    )
  }}</WithProject>
}

// ------------------------------------------------------------------ resultados
export function ResultsPage() {
  usePageTitle('Resultados')
  return <WithProject>{(p) => (
    <>
      <PageHeader title="Resultados" description="Quantas pessoas visitaram o seu site e quantas iniciaram um contato. No começo de cada mês você recebe um resumo." />
      <SiteResults projectId={p.id} empty={
        <Card><Empty icon={ChartColumn} title={p.status === 'published' ? 'Nenhuma visita registrada ainda' : 'Os resultados começam com a publicação'}>
          {p.status === 'published' ? 'Os números aparecem assim que a medição registrar as primeiras visitas.' : 'Depois que o site for ao ar, as visitas e os contatos aparecem aqui.'}</Empty></Card>
      } />
      <p className="mt-4 text-[13px] text-muted">Contato é um toque no WhatsApp, telefone ou e-mail, ou o envio de um formulário. Não usamos cookies nem identificamos os visitantes.</p>
    </>
  )}</WithProject>
}

// ------------------------------------------------------------------ serviços extras
export const useAddons = () => useQuery({
  queryKey: ['addons', 'active'],
  queryFn: () => fetchAs<Addon[]>(supabase.from('addons').select('*').eq('active', true).order('sort_order')),
})

export function ExtrasPage() {
  usePageTitle('Serviços extras')
  const s = useSettings()
  const { client } = useAuth()
  const { run, busy } = useAction()
  const [chosen, setChosen] = useState<Addon | null>(null)
  const [cancelling, setCancelling] = useState<AddonOrder | null>(null)
  const [pix, setPix] = useState<PixCharge | null>(null)
  const addons = useAddons()
  const orders = useQuery({ queryKey: ['addon-orders', 'mine'], queryFn: () => fetchAs<AddonOrder[]>(supabase.from('addon_orders').select('*').order('created_at', { ascending: false })) })
  const pay = (invoice_id: string) => run(async () => setPix((await callFunction<{ pix: PixCharge }>('pay-invoice', { invoice_id })).pix))
  const order = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { note } = formValues(e.currentTarget)
    let invoice = ''
    const done = await run(async () => { invoice = (await must(supabase.rpc('order_addon', { p_addon: chosen!.id, p_note: note }))) as string }, 'Pedido registrado.')
    if (!done) return
    setChosen(null)
    if (s.pix_enabled) await pay(invoice)
  }
  return (
    <>
      <PageHeader title="Serviços extras" description="Trabalhos avulsos, pagos uma vez só. Sua assinatura não muda." />
      <Load query={addons}>{(list) => list!.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list!.map((a) => (
          <li key={a.id}><Card className="flex h-full flex-col p-6">
            <h2 className="text-xl">{a.name}</h2>
            <p className="mt-2 whitespace-pre-line text-body">{a.description}</p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-6">
              <span className="display text-[28px]">{brl(a.price_cents)}</span>
              <Button disabled={client?.status !== 'active'} onClick={() => setChosen(a)}>Contratar</Button>
            </div>
          </Card></li>
        ))}</ul>
      ) : <Card><Empty icon={Sparkles} title="Nenhum serviço extra disponível" action={<ButtonLink variant="secondary" to="/app/suporte">Falar com a equipe</ButtonLink>}>Precisa de algo além do seu plano? Conte para a gente.</Empty></Card>}</Load>
      <Load query={orders}>{(list) => list!.length > 0 && (
        <Panel title="Seus pedidos" flush className="mt-6">
          <Table head={['Serviço', 'Pedido em', 'Valor', 'Situação', '']} empty={null}>
            {list!.map((o) => (
              <tr key={o.id}>
                <td className="min-w-40 font-medium">{o.name}</td><td className="tnum">{date(o.created_at)}</td><td className="tnum">{brl(o.amount_cents)}</td><td><Badge {...ORDER_STATUS[o.status]} /></td>
                <td>{o.status === 'awaiting_payment' && <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setCancelling(o)}>Cancelar</Button>
                  {s.pix_enabled && <Button size="sm" busy={busy} onClick={() => pay(o.invoice_id)}>Pagar com Pix</Button>}</div>}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}</Load>
      {chosen && (
        <Modal title={chosen.name} onClose={() => setChosen(null)}>
          <form onSubmit={order} className="space-y-4">
            <p className="text-body">{s.pix_enabled ? `O valor é ${brl(chosen.price_cents)}, pago por Pix. O trabalho começa depois da confirmação do pagamento.` : `O valor é ${brl(chosen.price_cents)}. A equipe entra em contato para combinar o pagamento.`}</p>
            <Textarea label="Conte o que você precisa" name="note" maxLength={2000} optional />
            <FormActions busy={busy} submit={s.pix_enabled ? 'Contratar e gerar Pix' : 'Contratar'} onCancel={() => setChosen(null)} />
          </form>
        </Modal>
      )}
      {cancelling && (
        <Confirm title="Cancelar pedido" action="Cancelar pedido" busy={busy} onClose={() => setCancelling(null)}
          onConfirm={async () => { if (await run(() => must(supabase.rpc('cancel_addon_order', { p_order: cancelling.id })), 'Pedido cancelado.')) setCancelling(null) }}>
          O pedido de {cancelling.name} e a cobrança serão cancelados. Se você já pagou, espere a confirmação em vez de cancelar.
        </Confirm>
      )}
      {pix && <PixModal pix={pix} onClose={() => setPix(null)} />}
    </>
  )
}

// ------------------------------------------------------------------ indicação
export function ReferralPage() {
  usePageTitle('Indique e ganhe')
  const s = useSettings()
  const { client } = useAuth()
  const ws = useWorkspace()
  const q = useQuery({ queryKey: ['referrals', 'mine'], queryFn: () => fetchAs<{ earned_at: string | null }[]>(supabase.from('referrals').select('earned_at')) })
  if (!client) return null
  const link = `${location.origin}/?indicacao=${client.referral_code}`
  const off = s.referral_discount_percent
  const reward = s.referral_reward_cents
  return (
    <>
      <PageHeader title="Indique e ganhe" description={[
        reward && `A cada indicação que assina, você ganha ${brl(reward)} de crédito.`,
        off && `Quem chega pelo seu link tem ${off}% de desconto na primeira cobrança por Pix.`,
      ].filter(Boolean).join(' ')} />
      <Load query={ws}>{({ subscription }) => !subscription || !['active', 'past_due'].includes(subscription.status) ? (
        <Card><Empty title="O seu link vale a partir da assinatura" action={<ButtonLink to="/app/assinar">Ver planos</ButtonLink>}>Assine um plano para começar a indicar.</Empty></Card>
      ) : (
        <div className="space-y-6">
          <Panel title="Seu link">
            <p className="rounded-md bg-tint px-4 py-3 font-medium break-all">{link}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CopyButton text={link} />
              <ExternalButton icon={MessageCircle} href={`https://wa.me/?text=${encodeURIComponent(`Indico a ${s.platform_name} para fazer o seu site: ${link}`)}`}>Enviar no WhatsApp</ExternalButton>
              <span className="text-body">ou passe o código <b className="font-semibold text-ink">{client.referral_code}</b></span>
            </div>
          </Panel>
          <Load query={q}>{(list) => (
            <StatGrid className="grid-cols-2">
              <Stat label="Indicações que assinaram" value={list!.filter((r) => r.earned_at).length} />
              <Stat label="Crédito disponível" value={brl(client.credit_cents)} note={subscription.gateway_subscription_id
                ? 'Sua assinatura é cobrada no cartão. Fale com o suporte para usar o crédito.' : 'Descontado sozinho na próxima fatura.'} />
            </StatGrid>
          )}</Load>
        </div>
      )}</Load>
    </>
  )
}
