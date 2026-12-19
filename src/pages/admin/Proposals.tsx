import { useQuery } from '@tanstack/react-query'
import { FileText, Mail, MessageCircle, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CopyButton } from '../../components/Shared'
import { Badge, Button, Card, Confirm, Empty, ExternalButton, FormActions, Input, Load, Modal, PageHeader, Select, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { brl, date, dateTime, parseBrl, perCycle, today, whatsappLink } from '../../lib/format'
import type { Tone } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Cycle, Lead, Plan, Proposal, SubscriptionStatus } from '../../lib/types'

type Row = Proposal & { plan: { name: string }; subscription: { status: SubscriptionStatus } | null }
const linkOf = (token: string) => `${location.origin}/proposta/${token}`
const open = (p: Proposal) => p.status === 'open' && p.valid_until >= today()

function stateOf(p: Row): { label: string; tone: Tone } {
  if (p.status === 'cancelled') return { label: 'Cancelada', tone: 'neutral' }
  if (p.status === 'accepted') return p.subscription?.status === 'active' ? { label: 'Paga', tone: 'good' } : { label: 'Aceita, aguardando pagamento', tone: 'accent' }
  if (p.valid_until < today()) return { label: 'Vencida', tone: 'neutral' }
  return p.viewed_at ? { label: `Aberta em ${dateTime(p.viewed_at)}`, tone: 'accent' } : { label: p.sent_at ? 'Enviada, ainda não aberta' : 'Ainda não enviada', tone: 'warn' }
}

export function ProposalsAdmin() {
  usePageTitle('Propostas')
  const [params, setParams] = useSearchParams()
  const leadId = params.get('lead')
  const [creating, setCreating] = useState(false)
  const q = useQuery({ queryKey: ['proposals'], queryFn: () => fetchAs<Row[]>(supabase.from('proposals').select('*, plan:plans(name), subscription:subscriptions(status)').order('created_at', { ascending: false })) })
  const close = () => { setCreating(false); if (leadId) setParams({}) }
  return (
    <>
      <PageHeader title="Propostas" description="Monte a oferta com o preço combinado e mande o link. A pessoa aceita, cria a conta e paga por Pix ou cartão.">
        <Button icon={Plus} onClick={() => setCreating(true)}>Nova proposta</Button>
      </PageHeader>
      <Load query={q}>{(rows) => rows.length ? (
        <ul className="space-y-3">{rows.map((p) => <li key={p.id}><ProposalCard p={p} /></li>)}</ul>
      ) : <Card><Empty icon={FileText} title="Nenhuma proposta ainda" action={<Button icon={Plus} onClick={() => setCreating(true)}>Nova proposta</Button>}>Crie uma aqui ou a partir de um pedido de orçamento, em Interessados.</Empty></Card>}</Load>
      {(creating || leadId) && <ProposalForm leadId={leadId} onClose={close} />}
    </>
  )
}

function ProposalCard({ p }: { p: Row }) {
  const { run, busy } = useAction()
  const [dialog, setDialog] = useState<'cancel' | 'delete' | null>(null)
  const state = stateOf(p)
  const link = linkOf(p.token)
  const wa = whatsappLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Preparei a proposta "${p.title}". Ela vale até ${date(p.valid_until)}: ${link}`)
  return (
    <Card className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 p-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="text-[17px]">{p.title}</h2><Badge {...state} /></div>
        <p className="mt-1 text-[13px] break-words text-muted">{[p.name, p.email, p.phone].filter(Boolean).join(' · ')}</p>
        <p className="mt-2"><b className="font-semibold">{p.plan.name}</b>, <span className="tnum">{brl(p.price_cents)}{perCycle(p.cycle)}</span>
          <span className="text-body"> · {open(p) || p.status !== 'open' ? `válida até ${date(p.valid_until)}` : `venceu em ${date(p.valid_until)}`}</span></p>
        {p.client_id && <Link to={`/admin/clientes/${p.client_id}`} className="mt-2 inline-block text-sm font-medium text-accent hover:underline">Abrir cliente</Link>}
      </div>
      <div className="flex flex-wrap gap-2">
        {open(p) && <>
          <CopyButton text={link} />
          <Button variant="secondary" icon={Mail} busy={busy} onClick={() => run(() => must(supabase.rpc('send_proposal', { p_id: p.id })), `Proposta enviada para ${p.email}.`)}>Enviar por e-mail</Button>
          {wa && <ExternalButton icon={MessageCircle} href={wa}>WhatsApp</ExternalButton>}
          <ExternalButton href={link}>Ver como o cliente</ExternalButton>
          <Button variant="ghost" onClick={() => setDialog('cancel')}>Cancelar</Button>
        </>}
        {p.status !== 'accepted' && !open(p) && <Button variant="ghost" onClick={() => setDialog('delete')}>Excluir</Button>}
      </div>
      {dialog === 'cancel' && <Confirm title="Cancelar a proposta" action="Cancelar proposta" busy={busy} onClose={() => setDialog(null)}
        onConfirm={() => run(() => must(supabase.from('proposals').update({ status: 'cancelled' }).eq('id', p.id)), 'Proposta cancelada.')}>O link deixa de aceitar contratação. Quem abrir verá que a proposta foi cancelada.</Confirm>}
      {dialog === 'delete' && <Confirm title="Excluir a proposta" action="Excluir" busy={busy} onClose={() => setDialog(null)}
        onConfirm={() => run(() => must(supabase.from('proposals').delete().eq('id', p.id)), 'Proposta excluída.')}>Ela some da lista e o link para de funcionar.</Confirm>}
    </Card>
  )
}

function ProposalForm({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const plans = useQuery({ queryKey: ['plans', 'all'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').order('sort_order')) })
  const lead = useQuery({ queryKey: ['lead', leadId], enabled: Boolean(leadId), queryFn: () => fetchAs<Lead | null>(supabase.from('leads').select('*').eq('id', leadId!).maybeSingle()) })
  const [planId, setPlanId] = useState('')
  const [cycle, setCycle] = useState<Cycle>('monthly')
  const plan = plans.data?.find((p) => p.id === planId)
  const listed = plan && (cycle === 'yearly' ? plan.price_yearly_cents : plan.price_monthly_cents)
  const until = new Date(Date.parse(`${today()}T12:00:00Z`) + 15 * 86_400_000).toISOString().slice(0, 10)

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const price = parseBrl(v.price)
    if (!price || price < 100) return toast('Informe o valor, a partir de R$ 1,00.', true)
    if (v.valid_until < today()) return toast('A validade precisa ser hoje ou depois.', true)
    void run(async () => {
      await must(supabase.from('proposals').insert({
        lead_id: leadId, name: v.name, email: v.email.toLowerCase(), phone: v.phone || null, title: v.title, message: v.message,
        plan_id: v.plan_id, cycle: v.cycle as Cycle, price_cents: price, valid_until: v.valid_until,
      }))
      if (leadId) await supabase.from('leads').update({ status: 'contacted' }).eq('id', leadId).eq('status', 'new')
      onClose()
    }, 'Proposta criada. Copie o link ou envie por e-mail.')
  }
  const l = lead.data
  return (
    <Modal wide title="Nova proposta" onClose={onClose}>
      {(leadId && lead.isPending) || plans.isPending ? <p className="text-body">Carregando.</p> : (
        <form key={l?.id ?? 'nova'} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Input label="Nome" name="name" required minLength={2} maxLength={120} defaultValue={l?.name} />
          <Input label="E-mail" name="email" type="email" required maxLength={254} defaultValue={l?.email} hint="Para onde vai o link, se enviar por e-mail." />
          <Input label="WhatsApp" name="phone" type="tel" maxLength={30} defaultValue={l?.phone ?? ''} optional />
          <Input label="Título" name="title" required minLength={2} maxLength={120} defaultValue={l ? `Site para ${l.company || l.name}` : ''} placeholder="Ex.: Site para a Padaria da Ana" />
          <Select label="Plano" name="plan_id" required value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="" disabled>Selecione</option>{plans.data!.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? '' : ' (fora do site)'}</option>)}
          </Select>
          <Select label="Período" name="cycle" value={cycle} onChange={(e) => setCycle(e.target.value as Cycle)}><option value="monthly">Mensal</option><option value="yearly">Anual</option></Select>
          <Input label={cycle === 'yearly' ? 'Valor por ano (R$)' : 'Valor por mês (R$)'} name="price" required inputMode="decimal" placeholder="0,00"
            hint={listed ? `No site: ${brl(listed)}${perCycle(cycle)}. Pode ser diferente aqui.` : 'Vale só para quem aceitar esta proposta.'} />
          <Input label="Válida até" name="valid_until" type="date" required min={today()} defaultValue={until} />
          <Textarea label="Mensagem" name="message" maxLength={3000} rows={5} optional wrapClass="sm:col-span-2"
            placeholder="O que está incluído, prazo de entrega e o que mais foi combinado." hint="Aparece junto com os itens do plano." />
          <div className="sm:col-span-2"><FormActions busy={busy} submit="Criar proposta" onCancel={onClose} /></div>
        </form>
      )}
    </Modal>
  )
}
