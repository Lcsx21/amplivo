import { useQuery } from '@tanstack/react-query'
import { Plus, Repeat } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Badge, Button, Card, Confirm, Empty, FormActions, Input, Load, MiniSelect, Modal, PageHeader, SearchInput, Select, Stat, StatGrid, Table, cx, formValues } from '../../components/ui'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { brl, centsToInput, date, matches, parseBrl, perCycle, today } from '../../lib/format'
import { INVOICE_STATUS, METHOD, PAYMENT_STATUS, SUBSCRIPTION_STATUS } from '../../lib/labels'
import { callFunction, fetchAs, must, supabase } from '../../lib/supabase'
import type { Client, Cycle, Invoice, Payment, Plan, Subscription } from '../../lib/types'
import { ExportButton } from './AdminArea'

const usePlans = () => useQuery({ queryKey: ['plans', 'all'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').order('sort_order')) })

// ------------------------------------------------------------------ financeiro
type Named = { client: Pick<Client, 'id' | 'name' | 'email'> }
interface Report { received: Sum; pending: Sum; overdue: Sum; cancelled: number; all_time: number; mrr: number }
interface Sum { total: number; count: number }

const shiftMonth = (n: number, end = false) => {
  const [y, m] = today().split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n + (end ? 1 : 0), end ? 0 : 1)).toISOString().slice(0, 10)
}
const RANGES: [string, () => [string, string]][] = [
  ['Este mês', () => [shiftMonth(0), shiftMonth(0, true)]], ['Mês passado', () => [shiftMonth(-1), shiftMonth(-1, true)]],
  ['Últimos 3 meses', () => [shiftMonth(-2), shiftMonth(0, true)]], ['Este ano', () => [`${today().slice(0, 4)}-01-01`, `${today().slice(0, 4)}-12-31`]],
]

export function Finance() {
  usePageTitle('Financeiro')
  const [[from, to], setRange] = useState(RANGES[0][1])
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices')
  const [status, setStatus] = useState('')
  const [paying, setPaying] = useState<(Invoice & Named) | null>(null)
  const { run, busy } = useAction()
  const valid = Boolean(from && to && from <= to)
  const report = useQuery({ queryKey: ['report', from, to], enabled: valid, placeholderData: (d) => d, queryFn: async () => (await must(supabase.rpc('finance_report', { p_from: from, p_to: to }))) as Report })
  const rows = useQuery({
    queryKey: ['finance-rows', from, to], enabled: valid, placeholderData: (d) => d,
    queryFn: async () => {
      const [invoices, payments] = await Promise.all([
        fetchAs<(Invoice & Named)[]>(supabase.from('invoices').select('*, client:clients(id, name, email)').gte('due_date', from).lte('due_date', to).order('due_date', { ascending: false })),
        fetchAs<(Payment & Named & { invoice: { number: number } | null })[]>(supabase.from('payments').select('*, client:clients(id, name, email), invoice:invoices(number)').gte('created_at', `${from}T00:00:00-03:00`).lte('created_at', `${to}T23:59:59-03:00`).order('created_at', { ascending: false })),
      ])
      return { invoices: invoices!, payments: payments! }
    },
  })
  const person = (c: Named['client']) => <Link to={`/admin/clientes/${c.id}`} className="font-medium hover:text-accent">{c.name}</Link>
  const register = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { paid_on } = formValues(e.currentTarget)
    if (await run(() => must(supabase.rpc('register_manual_payment', { p_invoice: paying!.id, p_paid_on: paid_on })), 'Pagamento registrado.')) setPaying(null)
  }

  return (
    <>
      <PageHeader title="Financeiro" />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {RANGES.map(([label, get]) => {
          const on = get().join() === [from, to].join()
          return <button key={label} type="button" aria-pressed={on} onClick={() => setRange(get())} className={cx('h-9 rounded-md border px-3 text-sm font-medium', on ? 'border-ink bg-ink text-page' : 'border-line bg-card hover:border-ink/30')}>{label}</button>
        })}
        <div className="flex items-center gap-2 text-sm text-muted">
          <input type="date" aria-label="De" value={from} onChange={(e) => setRange([e.target.value, to])} className="h-9 rounded-md border border-line bg-card px-2 text-ink" />até
          <input type="date" aria-label="Até" value={to} onChange={(e) => setRange([from, e.target.value])} className="h-9 rounded-md border border-line bg-card px-2 text-ink" />
        </div>
        {!valid && <span className="text-sm text-bad">A data final precisa ser depois da inicial.</span>}
      </div>
      <Load query={report}>{(r) => (
        <div className="space-y-6">
          <StatGrid className="grid-cols-2">
            <Stat label="Receita total, desde o início" value={brl(r.all_time)} />
            <Stat label="Receita recorrente mensal" value={brl(r.mrr)} />
          </StatGrid>
          <StatGrid>
            <Stat label="Pagamentos aprovados" value={brl(r.received.total)} note={`${r.received.count} no período`} />
            <Stat label="Pagamentos pendentes" value={brl(r.pending.total)} note={`${r.pending.count} a vencer`} />
            <Stat label="Pagamentos atrasados" value={brl(r.overdue.total)} note={`${r.overdue.count} em atraso`} />
            <Stat label="Assinaturas canceladas" value={r.cancelled} note="no período" />
          </StatGrid>
        </div>
      )}</Load>
      <div className="mt-8"><Load query={rows}>{({ invoices, payments }) => {
        const list = invoices.filter((i) => !status || i.status === status)
        return (
          <Card>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-5 py-2.5">
              {([['invoices', 'Faturas'], ['payments', 'Histórico de pagamentos']] as const).map(([t, l]) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cx('border-b-2 py-1.5 text-sm font-medium', tab === t ? 'border-accent' : 'border-transparent text-muted hover:text-ink')}>{l}</button>)}
              <div className="ml-auto flex gap-2">
                {tab === 'invoices' && <MiniSelect label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas</option>{Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</MiniSelect>}
                <ExportButton name={`${tab === 'invoices' ? 'faturas' : 'pagamentos'}-${from}-a-${to}`} rows={() => tab === 'invoices'
                  ? [['Fatura', 'Cliente', 'E-mail', 'Descrição', 'Vencimento', 'Pagamento', 'Valor', 'Situação'], ...list.map((i) => [i.number, i.client.name, i.client.email, i.description, date(i.due_date), date(i.paid_at), centsToInput(i.amount_cents), INVOICE_STATUS[i.status].label])]
                  : [['Data', 'Cliente', 'E-mail', 'Fatura', 'Forma', 'Valor', 'Situação'], ...payments.map((p) => [date(p.paid_at ?? p.created_at), p.client.name, p.client.email, p.invoice?.number ?? '', METHOD[p.method], centsToInput(p.amount_cents), PAYMENT_STATUS[p.status].label])]} />
              </div>
            </div>
            {tab === 'invoices' ? (
              <Table head={['Fatura', 'Cliente', 'Descrição', 'Vencimento', 'Valor', 'Situação', '']} empty={<Empty title="Nenhuma fatura com vencimento neste período" />}>
                {list.map((i) => (
                  <tr key={i.id}><td className="tnum">#{i.number}</td><td>{person(i.client)}</td><td className="min-w-40">{i.description}</td><td className="tnum">{date(i.due_date)}</td><td className="tnum whitespace-nowrap">{brl(i.amount_cents)}</td><td><Badge {...INVOICE_STATUS[i.status]} /></td>
                    <td className="text-right">{['open', 'overdue'].includes(i.status) && <Button size="sm" variant="secondary" onClick={() => setPaying(i)}>Registrar pagamento</Button>}</td></tr>
                ))}
              </Table>
            ) : (
              <Table head={['Data', 'Cliente', 'Fatura', 'Forma', 'Valor', 'Situação']} empty={<Empty title="Nenhum pagamento neste período" />}>
                {payments.map((p) => <tr key={p.id}><td className="tnum">{date(p.paid_at ?? p.created_at)}</td><td>{person(p.client)}</td><td className="tnum">{p.invoice ? `#${p.invoice.number}` : 'Sem fatura'}</td><td>{METHOD[p.method]}</td><td className="tnum whitespace-nowrap">{brl(p.amount_cents)}</td><td><Badge {...PAYMENT_STATUS[p.status]} /></td></tr>)}
              </Table>
            )}
          </Card>
        )
      }}</Load></div>
      {paying && (
        <Modal title="Registrar pagamento" onClose={() => setPaying(null)}>
          <form onSubmit={register} className="space-y-4">
            <p className="text-body">Use para valores recebidos fora do sistema, como transferência ou dinheiro. A fatura #{paying.number} de {paying.client.name}, no valor de <b className="text-ink">{brl(paying.amount_cents)}</b>, será marcada como paga.</p>
            <Input label="Data do pagamento" name="paid_on" type="date" required max={today()} defaultValue={today()} />
            <FormActions busy={busy} submit="Registrar" onCancel={() => setPaying(null)} />
          </form>
        </Modal>
      )}
    </>
  )
}

// ------------------------------------------------------------------ assinaturas
type SubRow = Subscription & Named & { plan: Plan; invoices: Pick<Invoice, 'status' | 'due_date'>[] }
const nextCharge = (s: SubRow) => s.invoices.filter((i) => ['open', 'overdue'].includes(i.status)).map((i) => i.due_date).sort()[0] ?? s.next_billing_at

export function Subscriptions() {
  usePageTitle('Assinaturas')
  const [params] = useSearchParams()
  const [search, setSearch] = useState(params.get('busca') ?? '')
  const [filter, setFilter] = useState(params.get('filtro') === 'cancelamento' ? 'cancel' : '')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<SubRow | null>(null)
  const [acting, setActing] = useState<{ s: SubRow; action: keyof typeof ACTIONS } | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => fetchAs<SubRow[]>(supabase.from('subscriptions').select('*, client:clients(id, name, email), plan:plans(*), invoices(status, due_date)').order('created_at', { ascending: false })),
  })
  const apply = async () => {
    const { s, action } = acting!
    const ok = await run(async () => {
      if (action === 'dismiss') await must(supabase.from('subscriptions').update({ cancel_requested_at: null, cancel_reason: null }).eq('id', s.id))
      // Com vínculo no gateway, a cobrança precisa mudar lá também.
      else if (s.gateway_subscription_id || s.gateway_pending_id) await callFunction('manage-subscription', { subscription_id: s.id, action })
      else await must(supabase.from('subscriptions').update({ status: ({ suspend: 'suspended', resume: 'active', cancel: 'cancelled' } as const)[action] }).eq('id', s.id))
    }, ACTIONS[action].done)
    if (ok) setActing(null)
  }
  return (
    <>
      <PageHeader title="Assinaturas"><Button icon={Plus} onClick={() => setCreating(true)}>Nova assinatura</Button></PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Buscar por cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
        <MiniSelect label="Filtrar" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Todas</option><option value="cancel">Pediram cancelamento</option>{Object.entries(SUBSCRIPTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </MiniSelect>
      </div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((s) => matches(search, s.client.name, s.client.email) && (!filter || (filter === 'cancel' ? s.cancel_requested_at && s.status !== 'cancelled' : s.status === filter)))
        return (
          <Card><Table head={['Cliente', 'Plano', 'Valor', 'Próxima cobrança', 'Forma', 'Situação', '']} empty={<Empty icon={Repeat} title={rows!.length ? 'Nenhuma assinatura encontrada' : 'Nenhuma assinatura ainda'}>{rows!.length ? 'Tente outra busca ou filtro.' : 'As contratações feitas pelo site aparecem aqui.'}</Empty>}>
            {list.map((s) => (
              <tr key={s.id}>
                <td><Link to={`/admin/clientes/${s.client.id}`} className="font-medium hover:text-accent">{s.client.name}</Link>
                  {s.cancel_requested_at && s.status !== 'cancelled' && <span className="block max-w-64 text-[13px] text-bad">Pediu cancelamento em {date(s.cancel_requested_at)}{s.cancel_reason && `: "${s.cancel_reason}"`}</span>}</td>
                <td>{s.plan.name}</td>
                <td className="tnum whitespace-nowrap">{brl(s.amount_cents)}{perCycle(s.cycle)}{s.discount_cents > 0 && <span className="block text-[13px] text-muted">desconto de {brl(s.discount_cents)}</span>}</td>
                <td className="tnum">{['active', 'past_due'].includes(s.status) ? date(nextCharge(s)) : '–'}</td><td>{METHOD[s.method]}</td><td><Badge {...SUBSCRIPTION_STATUS[s.status]} /></td>
                <td><div className="flex justify-end gap-1">
                  {['active', 'past_due'].includes(s.status) && <><Button size="sm" variant="ghost" onClick={() => setEditing(s)}>Alterar</Button><Button size="sm" variant="ghost" onClick={() => setActing({ s, action: 'suspend' })}>Suspender</Button></>}
                  {s.status === 'suspended' && <Button size="sm" variant="ghost" onClick={() => setActing({ s, action: 'resume' })}>Reativar</Button>}
                  {s.cancel_requested_at && s.status !== 'cancelled' && <Button size="sm" variant="ghost" onClick={() => setActing({ s, action: 'dismiss' })}>Manter</Button>}
                  {s.status !== 'cancelled' && <Button size="sm" variant="ghost" className="text-bad!" onClick={() => setActing({ s, action: 'cancel' })}>Cancelar</Button>}
                </div></td>
              </tr>
            ))}
          </Table></Card>
        )
      }}</Load>
      {creating && <NewSubscription onClose={() => setCreating(false)} />}
      {editing && <EditSubscription s={editing} onClose={() => setEditing(null)} />}
      {acting && <Confirm title={ACTIONS[acting.action].title} action={ACTIONS[acting.action].title} danger={['cancel', 'suspend'].includes(acting.action)} busy={busy} onClose={() => setActing(null)} onConfirm={apply}>
        <b className="text-ink">{acting.s.client.name}, plano {acting.s.plan.name}.</b> {ACTIONS[acting.action].text}</Confirm>}
    </>
  )
}
const ACTIONS = {
  suspend: { title: 'Suspender assinatura', text: 'As cobranças param até você reativar. O cliente será avisado.', done: 'Assinatura suspensa.' },
  resume: { title: 'Reativar assinatura', text: 'As cobranças voltam a ser geradas.', done: 'Assinatura reativada.' },
  cancel: { title: 'Cancelar assinatura', text: 'As cobranças são encerradas e as faturas em aberto, canceladas. Não dá para desfazer: para voltar, será preciso criar outra assinatura.', done: 'Assinatura cancelada.' },
  dismiss: { title: 'Manter assinatura', text: 'O pedido de cancelamento será arquivado e a assinatura continua como está. Combine isso com o cliente antes.', done: 'Assinatura mantida.' },
}

function PriceFields({ plans, plan, cycle, defaults }: { plans: Plan[]; plan?: string; cycle?: Cycle; defaults?: { list: number; discount: number } }) {
  const [planId, setPlan] = useState(plan ?? plans[0]?.id)
  const [c, setCycle] = useState<Cycle>(cycle ?? 'monthly')
  const table = (id: string, cy: Cycle) => { const p = plans.find((x) => x.id === id); return cy === 'yearly' ? p?.price_yearly_cents : p?.price_monthly_cents }
  const [price, setPrice] = useState(centsToInput(defaults?.list ?? table(planId, c)))
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Plano" name="plan_id" value={planId} onChange={(e) => { setPlan(e.target.value); setPrice(centsToInput(table(e.target.value, c))) }}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Select label="Cobrança" name="cycle" value={c} disabled={Boolean(cycle)} onChange={(e) => { const cy = e.target.value as Cycle; setCycle(cy); setPrice(centsToInput(table(planId, cy))) }}><option value="monthly">Mensal</option><option value="yearly">Anual</option></Select>
        <Input label="Valor (R$)" name="price" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} />
        <Input label="Desconto (R$)" name="discount" inputMode="decimal" defaultValue={defaults?.discount ? centsToInput(defaults.discount) : ''} placeholder="0,00" hint="Abatido em todas as cobranças." />
      </div>
    </>
  )
}
function readPrice(v: Record<string, string>) {
  const list = parseBrl(v.price), discount = v.discount ? parseBrl(v.discount) : 0
  return list && discount !== null && discount < list ? { list, discount } : null
}
const BAD_PRICE = 'Confira o valor e o desconto. O desconto precisa ser menor que o valor.'

export function NewSubscription({ clientId, onClose }: { clientId?: string; onClose: () => void }) {
  const plans = usePlans()
  const toast = useToast()
  const { run, busy } = useAction()
  const clients = useQuery({ queryKey: ['client-options'], enabled: !clientId, queryFn: () => must(supabase.from('clients').select('id, name, email').order('name')) })
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const p = readPrice(v)
    if (!p) return toast(BAD_PRICE, true)
    if (await run(() => must(supabase.rpc('create_manual_subscription', {
      p_client: clientId ?? v.client_id, p_plan: v.plan_id, p_cycle: v.cycle, p_price_cents: p.list, p_discount_cents: p.discount, p_first_due: v.first_due,
    })), 'Assinatura criada.')) onClose()
  }
  return (
    <Modal title="Nova assinatura" onClose={onClose}>
      <Load query={plans}>{(list) => (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-body">A assinatura começa ativa e o projeto é aberto na hora. A primeira fatura fica em aberto até o pagamento.</p>
          {!clientId && <Select label="Cliente" name="client_id" required defaultValue=""><option value="" disabled>Selecione</option>{clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}</Select>}
          <PriceFields plans={list!} />
          <Input label="Primeiro vencimento" name="first_due" type="date" required defaultValue={today()} />
          <FormActions busy={busy} submit="Criar assinatura" onCancel={onClose} />
        </form>
      )}</Load>
    </Modal>
  )
}

function EditSubscription({ s, onClose }: { s: SubRow; onClose: () => void }) {
  const plans = usePlans()
  const toast = useToast()
  const { run, busy } = useAction()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const p = readPrice(v)
    if (!p) return toast(BAD_PRICE, true)
    const patch = { plan_id: v.plan_id, list_price_cents: p.list, discount_cents: p.discount }
    if (await run(() => (s.gateway_subscription_id
      ? callFunction('manage-subscription', { subscription_id: s.id, action: 'change', ...patch })
      : must(supabase.from('subscriptions').update(patch).eq('id', s.id))), 'Assinatura alterada.')) onClose()
  }
  return (
    <Modal title="Alterar assinatura" onClose={onClose}>
      <Load query={plans}>{(list) => (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-body">{s.client.name}. O novo valor vale a partir da próxima fatura gerada; as que já estão em aberto não mudam.</p>
          <PriceFields plans={list!} plan={s.plan_id} cycle={s.cycle} defaults={{ list: s.list_price_cents, discount: s.discount_cents }} />
          <FormActions busy={busy} submit="Salvar" onCancel={onClose} />
        </form>
      )}</Load>
    </Modal>
  )
}

