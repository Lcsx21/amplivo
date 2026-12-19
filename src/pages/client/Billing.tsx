import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, QrCode, Tag } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Acceptances, ContractText } from '../../components/Contract'
import { PixPayment } from '../../components/Shared'
import { Badge, Button, ButtonLink, Card, Checkbox, Confirm, Details, Empty, Input, Load, Modal, PageHeader, Panel, Stat, StatGrid, Table, Textarea, cx, formValues } from '../../components/ui'
import { useAction, usePageTitle, useSettings, useToast } from '../../lib/context'
import { brl, date, perCycle } from '../../lib/format'
import { INVOICE_STATUS, METHOD, PAYMENT_STATUS, SUBSCRIPTION_STATUS } from '../../lib/labels'
import { callFunction, errorText, fetchAs, must, supabase } from '../../lib/supabase'
import { forgetCode, keepCode, savedCode } from '../../lib/code'
import type { Acceptance, Cycle, Invoice, Payment, PixCharge, Plan } from '../../lib/types'
import { CycleToggle } from '../public/Home'
import { useProposal } from '../public/ProposalPage'
import { useWorkspace } from './ClientArea'

export function Billing() {
  usePageTitle('Financeiro')
  const [params, setParams] = useSearchParams()
  const q = useWorkspace()
  const s = useSettings()
  const { run, busy } = useAction()
  const [pix, setPix] = useState<PixCharge | null>(null)
  const [dialog, setDialog] = useState<'cancel' | 'card' | null>(null)
  const history = useQuery({
    queryKey: ['billing'],
    queryFn: async () => {
      const [invoices, payments] = await Promise.all([
        fetchAs<Invoice[]>(supabase.from('invoices').select('*').neq('status', 'void').order('due_date', { ascending: false })),
        fetchAs<Payment[]>(supabase.from('payments').select('*').order('created_at', { ascending: false })),
      ])
      return { invoices: invoices!, payments: payments! }
    },
  })
  const payPix = (invoice: Invoice) => run(async () => setPix((await callFunction<{ pix: PixCharge }>('pay-invoice', { invoice_id: invoice.id })).pix))
  const openCheckout = (name: string) => run(async () => { location.assign((await callFunction<{ redirect_url: string }>(name)).redirect_url) })
  const cancel = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { reason } = formValues(e.currentTarget)
    if (await run(() => must(supabase.rpc('request_cancellation', { p_reason: reason })), 'Pedido enviado. Nossa equipe vai confirmar.')) setDialog(null)
  }

  return (
    <>
      <PageHeader title="Financeiro" description="Seu plano, suas faturas e pagamentos." />
      {params.get('retorno') === 'cartao' && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-body"><b className="font-medium text-ink">Recebemos o seu retorno do Mercado Pago.</b> A confirmação chega direto do gateway e pode levar alguns minutos. Esta página mostra a situação atual.</p>
          <Button variant="ghost" size="sm" onClick={() => setParams({}, { replace: true })}>Entendi</Button>
        </Card>
      )}
      <Load query={q}>{({ subscription: sub, nextInvoice }) => !sub || sub.status === 'cancelled' ? (
        <Card className="mb-6"><Empty icon={CreditCard} title={sub ? 'Sua assinatura foi cancelada' : 'Você ainda não tem uma assinatura'} action={<ButtonLink to="/app/assinar">Ver planos</ButtonLink>}>
          {sub?.cancelled_at ? `Encerrada em ${date(sub.cancelled_at)}. Você pode assinar de novo quando quiser.` : 'Escolha um plano para começar o seu projeto.'}
        </Empty></Card>
      ) : (
        <div className="mb-6 space-y-6">
          <StatGrid>
            <Stat label="Plano" value={sub.plan.name} />
            <Stat label="Valor" value={brl(sub.amount_cents)} note={sub.cycle === 'yearly' ? 'por ano' : 'por mês'} />
            <Stat label="Próxima cobrança" value={date(nextInvoice?.due_date ?? sub.next_billing_at)} />
            <Stat label="Situação" value={<Badge {...SUBSCRIPTION_STATUS[sub.status]} />} />
          </StatGrid>
          <Panel title="Assinatura" action={
            <div className="flex flex-wrap gap-2">
              {sub.status === 'pending' && <ButtonLink size="sm" to={`/app/assinar?plano=${sub.plan_id}&ciclo=${sub.cycle}`}>Concluir pagamento</ButtonLink>}
              {s.card_enabled && ['active', 'past_due'].includes(sub.status) && <Button size="sm" variant="secondary" onClick={() => setDialog('card')}>{sub.gateway_subscription_id ? 'Atualizar forma de pagamento' : 'Pagar com cartão automático'}</Button>}
            </div>
          }>
            <Details rows={[
              ['Forma de pagamento', sub.method === 'manual' ? 'Combinada com a equipe' : METHOD[sub.method]],
              ['Cliente desde', date(sub.started_at)],
              ...(sub.discount_cents ? [['Desconto aplicado', brl(sub.discount_cents)] as [string, string]] : []),
            ]} />
            <div className="mt-5 border-t border-line pt-4">
              {sub.cancel_requested_at
                ? <p className="text-body">Você pediu o cancelamento em {date(sub.cancel_requested_at)}. Nossa equipe vai confirmar o encerramento.</p>
                : <button type="button" onClick={() => setDialog('cancel')} className="text-sm text-muted underline hover:text-bad">Solicitar cancelamento</button>}
            </div>
          </Panel>
          {sub.status !== 'pending' && <ContractPanel />}
        </div>
      )}</Load>
      <Load query={history}>{({ invoices, payments }) => (
        <div className="space-y-6">
          <Panel title="Faturas" flush>
            <Table head={['Fatura', 'Descrição', 'Vencimento', 'Valor', 'Situação', '']} empty={<Empty title="Nenhuma fatura ainda" />}>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td className="tnum font-medium">#{i.number}</td><td className="min-w-40">{i.description}
                    {i.discount_cents > 0 && <span className="block text-[13px] text-good">Desconto de {brl(i.discount_cents)}</span>}
                    {i.credit_cents > 0 && <span className="block text-[13px] text-good">Crédito de indicação de {brl(i.credit_cents)}</span>}</td><td className="tnum">{date(i.due_date)}</td><td className="tnum">{brl(i.amount_cents)}</td>
                  <td><Badge {...INVOICE_STATUS[i.status]} /></td>
                  <td className="text-right">{['open', 'overdue'].includes(i.status) && s.pix_enabled && (!i.subscription_id || (!q.data?.subscription?.gateway_subscription_id && q.data?.subscription?.status !== 'pending')) &&
                    <Button size="sm" icon={QrCode} busy={busy} onClick={() => payPix(i)}>Pagar com Pix</Button>}</td>
                </tr>
              ))}
            </Table>
          </Panel>
          <Panel title="Histórico de pagamentos" flush>
            <Table head={['Data', 'Valor', 'Forma', 'Situação']} empty={<Empty title="Nenhum pagamento ainda" />}>
              {payments.map((p) => (
                <tr key={p.id}><td className="tnum">{date(p.paid_at ?? p.created_at)}</td><td className="tnum">{brl(p.amount_cents)}</td><td>{p.method === 'manual' ? 'Registrado pela equipe' : METHOD[p.method]}</td><td><Badge {...PAYMENT_STATUS[p.status]} /></td></tr>
              ))}
            </Table>
          </Panel>
        </div>
      )}</Load>
      {pix && <PixModal pix={pix} onClose={() => setPix(null)} />}
      {dialog === 'card' && (
        <Confirm title="Forma de pagamento" action="Continuar no Mercado Pago" danger={false} busy={busy} onClose={() => setDialog(null)} onConfirm={() => openCheckout('update-card')}>
          Você vai cadastrar o cartão no ambiente seguro do Mercado Pago. A próxima cobrança já sai no novo cartão, e a forma atual só é desativada depois da confirmação.
        </Confirm>
      )}
      {dialog === 'cancel' && (
        <Modal title="Solicitar cancelamento" onClose={() => setDialog(null)}>
          <form onSubmit={cancel} className="space-y-4">
            <p className="text-body">Nossa equipe confirma o pedido e encerra as cobranças. Até lá, sua assinatura continua ativa.</p>
            <Textarea label="O que motivou o cancelamento?" name="reason" maxLength={2000} optional />
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setDialog(null)}>Manter assinatura</Button><Button type="submit" variant="danger" busy={busy}>Solicitar cancelamento</Button></div>
          </form>
        </Modal>
      )}
    </>
  )
}

/** Aceite de quem já assina: contrato publicado ou alterado depois da contratação. */
function ContractPanel() {
  const s = useSettings()
  const { run, busy } = useAction()
  const [reading, setReading] = useState(false)
  const { data } = useQuery({ queryKey: ['contracts'], queryFn: () => fetchAs<Acceptance[]>(supabase.from('contract_acceptances').select('*')) })
  if (!data || (!data.length && !s.contract)) return null
  const pending = Boolean(s.contract) && !data.some((a) => a.version === s.contract_version)
  return (
    <Panel title="Contrato" action={pending && <Button size="sm" onClick={() => setReading(true)}>Ler e aceitar</Button>}>
      {pending && <p className={cx('text-body', data.length > 0 && 'mb-4')}>{data.length ? 'O contrato foi atualizado. Leia e aceite a nova versão.' : 'Falta o seu aceite no contrato de prestação de serviços.'}</p>}
      {data.length > 0 && <Acceptances list={data} />}
      {reading && (
        <Modal wide title="Contrato" onClose={() => setReading(false)}>
          <ContractText text={s.contract} />
          <p className="mt-4 text-[13px] text-muted">Ao aceitar, registramos seu nome, e-mail, data, hora e endereço IP junto com o texto do contrato.</p>
          <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setReading(false)}>Agora não</Button>
            <Button busy={busy} onClick={async () => { if (await run(() => must(supabase.rpc('accept_contract', { p_version: s.contract_version })), 'Contrato aceito.')) setReading(false) }}>Aceitar contrato</Button></div>
        </Modal>
      )}
    </Panel>
  )
}

interface CodeResult { code: string; message: string; recurring: number; first: number }
/** Campo único para cupom e código de indicação. */
function CodeField({ applied, check, onApply }: { applied: string; check: { data?: CodeResult; error: unknown; isFetching: boolean }; onApply: (code: string) => void }) {
  if (applied) return (
    <div className={cx('rounded-md p-3 text-sm', check.error ? 'bg-bad/8 text-bad' : 'bg-tint')}>
      <div className="flex items-center gap-2"><Tag className="size-4 shrink-0" aria-hidden /><b className="min-w-0 flex-1 truncate font-semibold">{applied}</b>
        <button type="button" onClick={() => onApply('')} className="underline">Remover</button></div>
      <p role="status" className="mt-1">{check.error ? errorText(check.error) : check.data?.message ?? 'Conferindo o código.'}</p>
    </div>
  )
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); onApply(formValues(e.currentTarget).code.replace(/\s/g, '').toUpperCase()) }}>
      <Input label="Cupom ou código de indicação" name="code" optional maxLength={20} autoComplete="off" wrapClass="min-w-0 flex-1" className="uppercase" />
      <Button type="submit" variant="secondary">Aplicar</Button>
    </form>
  )
}

export function PixModal({ pix, onClose }: { pix: PixCharge; onClose: () => void }) {
  const qc = useQueryClient()
  const close = () => { void qc.invalidateQueries(); onClose() }
  return <Modal title="Pagar com Pix" onClose={close}><PixPayment pix={pix} onPaid={close} /></Modal>
}

function PlanCheckout() {
  usePageTitle('Assinar')
  const [params] = useSearchParams()
  const s = useSettings()
  const ws = useWorkspace()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { run, busy } = useAction()
  const [cycle, setCycle] = useState<Cycle>(params.get('ciclo') === 'yearly' ? 'yearly' : 'monthly')
  const [planId, setPlanId] = useState(params.get('plano'))
  const [chosen, setMethod] = useState<'card' | 'pix' | null>(null)
  const [pix, setPix] = useState<PixCharge | null>(null)
  const method = chosen ?? (s.card_enabled ? 'card' : s.pix_enabled ? 'pix' : null)
  const toast = useToast()
  const [code, setCode] = useState(savedCode)
  const [accepted, setAccepted] = useState<string | null>(null)
  const check = useQuery({
    queryKey: ['code', code, planId, cycle, method], enabled: Boolean(code && planId && method), retry: false,
    queryFn: async () => (await must(supabase.rpc('check_code', { p_code: code, p_plan: planId, p_cycle: cycle, p_method: method }))) as CodeResult,
  })
  const discount = code && !check.error ? check.data : undefined
  useEffect(() => keepCode(code), [code])
  const plans = useQuery({ queryKey: ['plans', 'active'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').eq('active', true).order('sort_order')) })

  const price = (p: Plan) => (cycle === 'yearly' ? p.price_yearly_cents : p.price_monthly_cents)
  const submit = () => s.contract && accepted !== s.contract_version ? toast('Para continuar, leia e aceite o contrato.', true) : run(async () => {
    const r = await callFunction<{ redirect_url?: string; pix?: PixCharge }>('checkout', { plan_id: planId, cycle, method, code: discount?.code, contract_version: accepted ?? undefined })
    if (r.redirect_url) location.assign(r.redirect_url)
    else if (r.pix) setPix(r.pix)
  })
  const done = () => { forgetCode(); void qc.invalidateQueries(); navigate('/app/briefing') }

  if (pix) return <Card className="mx-auto max-w-lg p-8"><PixPayment pix={pix} onPaid={done} /></Card>
  return (
    <>
      <PageHeader title="Escolha o seu plano" description="Você pode revisar tudo antes de pagar." />
      <Load query={ws}>{({ subscription }) => subscription && !['cancelled', 'pending'].includes(subscription.status) ? (
        <Card><Empty title={`Você já assina o plano ${subscription.plan.name}`} action={<ButtonLink to="/app/suporte">Falar com o suporte</ButtonLink>}>Para trocar de plano, fale com a nossa equipe. Cuidamos da mudança sem interromper o seu site.</Empty></Card>
      ) : (
        <Load query={plans}>{(list) => {
          const plan = list!.find((p) => p.id === planId)
          const value = plan && price(plan)
          if (!list!.some((p) => p.price_monthly_cents || p.price_yearly_cents)) return (
            <Card><Empty title="Os planos ainda não estão disponíveis para contratação online" action={<ButtonLink to="/app/suporte">Falar com a equipe</ButtonLink>}>Conte o que você precisa e combinamos a melhor opção.</Empty></Card>
          )
          return (
            <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
              <div>
                {list!.some((p) => p.price_yearly_cents) && <div className="mb-5"><CycleToggle cycle={cycle} onChange={setCycle} /></div>}
                <div role="radiogroup" aria-label="Plano" className="space-y-3">
                  {list!.map((p) => {
                    const v = price(p)
                    return (
                      <label key={p.id} className={cx('flex cursor-pointer gap-4 rounded-lg border bg-card p-5 transition', planId === p.id && v ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-ink/30', !v && 'cursor-not-allowed opacity-60')}>
                        <input type="radio" name="plan" disabled={!v} checked={planId === p.id && Boolean(v)} onChange={() => setPlanId(p.id)} className="mt-1 size-4 accent-accent" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap justify-between gap-x-4"><b className="font-semibold">{p.name}</b><span className="font-medium">{v ? <>{brl(v)}<span className="font-normal text-muted">{perCycle(cycle)}</span></> : 'Indisponível neste período'}</span></span>
                          <span className="mt-1 block text-body">{p.description}</span>
                          <span className="mt-2 block text-[13px] text-muted">{p.features.join(' · ')}</span>
                          {p.conditions && <span className="mt-2 block text-[13px] whitespace-pre-line text-muted">{p.conditions}</span>}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
              <Panel title="Pagamento" className="lg:sticky lg:top-24">
                {!method ? <p className="text-body">O pagamento online está desativado no momento. Fale com o suporte.</p> : (
                  <>
                    <MethodPicker method={method} onChange={setMethod} />
                    <div className="mt-5 border-t border-line pt-5"><CodeField applied={code} check={check} onApply={setCode} /></div>
                    <div className="my-5 space-y-1.5 border-t border-line pt-5">
                      {Boolean(value && discount?.first) && <p className="flex justify-between text-good"><span>Desconto na primeira cobrança</span><span className="tnum">– {brl(discount!.first)}</span></p>}
                      {Boolean(value && discount?.recurring) && <p className="flex justify-between text-good"><span>Desconto em todas as cobranças</span><span className="tnum">– {brl(discount!.recurring)}</span></p>}
                      <p className="flex items-baseline justify-between">
                        <span className="text-body">{discount?.first ? 'Primeira cobrança' : cycle === 'yearly' ? 'Total por ano' : 'Total por mês'}</span>
                        <span className="text-2xl font-semibold tracking-tight">{value ? brl(value - (discount ? discount.first + discount.recurring : 0)) : '–'}</span>
                      </p>
                      {Boolean(value && discount?.first) && <p className="text-right text-[13px] text-muted">Depois, {brl(value!)}{perCycle(cycle)}</p>}
                    </div>
                    <ContractConsent accepted={accepted} onChange={setAccepted} />
                    <Button size="lg" className="w-full" busy={busy} disabled={!value} onClick={submit}>{method === 'pix' ? 'Gerar Pix' : 'Continuar para o pagamento'}</Button>
                    <p className="mt-3 text-[13px] text-muted">{value ? `O pagamento é processado pelo Mercado Pago. Sua assinatura é ativada quando ele for confirmado.${method === 'card' ? ' Se já tem conta no Mercado Pago, use a que tem o mesmo e-mail do seu cadastro aqui.' : ''}` : 'Selecione um plano para continuar.'}</p>
                  </>
                )}
              </Panel>
            </div>
          )
        }}</Load>
      )}</Load>
    </>
  )
}

/** Cartão ou Pix, conforme o que está ligado nas configurações. */
function MethodPicker({ method, onChange }: { method: 'card' | 'pix'; onChange: (m: 'card' | 'pix') => void }) {
  const s = useSettings()
  return (
    <div role="radiogroup" aria-label="Forma de pagamento" className="space-y-2">
      {([['card', CreditCard, 'Cartão de crédito', 'Renova automaticamente'], ['pix', QrCode, 'Pix', 'Você paga cada fatura pelo painel']] as const)
        .filter(([m]) => (m === 'card' ? s.card_enabled : s.pix_enabled)).map(([m, Icon, label, hint]) => (
          <label key={m} className={cx('flex cursor-pointer items-center gap-3 rounded-md border p-3', method === m ? 'border-accent ring-1 ring-accent' : 'border-line')}>
            <input type="radio" name="method" checked={method === m} onChange={() => onChange(m)} className="size-4 accent-accent" />
            <span className="flex-1"><span className="block text-sm font-medium">{label}</span><span className="block text-[13px] text-muted">{hint}</span></span>
            <Icon className="size-5 text-muted" strokeWidth={1.5} aria-hidden />
          </label>
        ))}
    </div>
  )
}

/** Aceite do contrato, quando há contrato. Guarda a versão lida. */
function ContractConsent({ accepted, onChange }: { accepted: string | null; onChange: (v: string | null) => void }) {
  const s = useSettings()
  const [reading, setReading] = useState(false)
  if (!s.contract) return null
  return (
    <div className="mb-5">
      <Checkbox checked={accepted === s.contract_version} onChange={(e) => onChange(e.target.checked ? s.contract_version : null)}
        label={<>Li e aceito o <button type="button" onClick={() => setReading(true)} className="font-medium text-accent underline">contrato de prestação de serviços</button></>}
        hint="Registramos a data, a hora e o endereço IP do aceite." />
      {reading && <Modal wide title="Contrato" onClose={() => setReading(false)}>
        <ContractText text={s.contract} />
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setReading(false)}>Fechar</Button><Button onClick={() => { onChange(s.contract_version); setReading(false) }}>Li e aceito</Button></div>
      </Modal>}
    </div>
  )
}

export function Subscribe() {
  const token = useSearchParams()[0].get('proposta')
  return token ? <ProposalCheckout token={token} /> : <PlanCheckout />
}

/** Contratação pelo link de uma proposta: plano, período e preço já vêm combinados. */
function ProposalCheckout({ token }: { token: string }) {
  usePageTitle('Contratar a proposta')
  const s = useSettings()
  const ws = useWorkspace()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const { run, busy } = useAction()
  const q = useProposal(token)
  const [chosen, setMethod] = useState<'card' | 'pix' | null>(null)
  const [pix, setPix] = useState<PixCharge | null>(null)
  const [accepted, setAccepted] = useState<string | null>(null)
  const method = chosen ?? (s.card_enabled ? 'card' : s.pix_enabled ? 'pix' : null)
  const p = q.data

  const submit = () => s.contract && accepted !== s.contract_version ? toast('Para continuar, leia e aceite o contrato.', true) : run(async () => {
    const r = await callFunction<{ redirect_url?: string; pix?: PixCharge }>('checkout', { plan_id: p!.plan_id, cycle: p!.cycle, method, proposal: token, contract_version: accepted ?? undefined })
    if (r.redirect_url) location.assign(r.redirect_url)
    else if (r.pix) setPix(r.pix)
  })
  if (pix) return <Card className="mx-auto max-w-lg p-8"><PixPayment pix={pix} onPaid={() => { void qc.invalidateQueries(); navigate('/app/briefing') }} /></Card>
  return (
    <>
      <PageHeader title="Contratar a proposta" description={p?.title} />
      <Load query={ws}>{({ subscription }) => subscription && !['cancelled', 'pending'].includes(subscription.status) ? (
        <Card><Empty title={`Você já assina o plano ${subscription.plan.name}`} action={<ButtonLink to="/app/suporte">Falar com o suporte</ButtonLink>}>Para trocar de plano, fale com a nossa equipe.</Empty></Card>
      ) : q.isPending ? <Card className="p-6"><p className="text-body">Carregando a proposta.</p></Card>
        : !p || p.state === 'expired' || p.state === 'cancelled' ? (
          <Card><Empty title={!p ? 'Proposta não encontrada' : p.state === 'expired' ? 'Esta proposta venceu' : 'Esta proposta foi cancelada'} action={<ButtonLink to="/app/suporte">Falar com a equipe</ButtonLink>}>
            {!p ? 'Confira se o link está completo.' : 'Peça uma nova proposta para a nossa equipe.'}</Empty></Card>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
            <Card className="p-6">
              <h2 className="text-xl">Plano {p.plan_name}</h2>
              {p.plan_description && <p className="mt-1 text-body">{p.plan_description}</p>}
              {p.features.length > 0 && <p className="mt-3 text-[13px] text-muted">{p.features.join(' · ')}</p>}
              {p.message && <p className="mt-5 border-t border-line pt-5 whitespace-pre-line text-body">{p.message}</p>}
            </Card>
            <Panel title="Pagamento" className="lg:sticky lg:top-24">
              {!method ? <p className="text-body">O pagamento online está desativado no momento. Fale com o suporte.</p> : (
                <>
                  <MethodPicker method={method} onChange={setMethod} />
                  <p className="my-5 flex items-baseline justify-between border-t border-line pt-5">
                    <span className="text-body">{p.cycle === 'yearly' ? 'Total por ano' : 'Total por mês'}</span>
                    <span className="text-2xl font-semibold tracking-tight">{brl(p.price_cents)}</span>
                  </p>
                  <ContractConsent accepted={accepted} onChange={setAccepted} />
                  <Button size="lg" className="w-full" busy={busy} onClick={submit}>{method === 'pix' ? 'Gerar Pix' : 'Continuar para o pagamento'}</Button>
                  <p className="mt-3 text-[13px] text-muted">O pagamento é processado pelo Mercado Pago. Sua assinatura é ativada quando ele for confirmado.</p>
                </>
              )}
            </Panel>
          </div>
        )}</Load>
    </>
  )
}
