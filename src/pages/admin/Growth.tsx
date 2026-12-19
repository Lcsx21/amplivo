import { useQuery } from '@tanstack/react-query'
import { Inbox, MessageCircle, Plus, Sparkles, Ticket } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Badge, Button, ButtonLink, Card, Checkbox, Confirm, Empty, ExternalButton, FormActions, Input, Load, MiniSelect, Modal, PageHeader, Panel, SearchInput, Select, Table, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle, useToast } from '../../lib/context'
import { brl, centsToInput, date, dateTime, matches, parseBrl, whatsappLink } from '../../lib/format'
import { LEAD_STATUS, ORDER_STATUS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Addon, AddonOrder, Coupon, Lead, LeadStatus, OrderStatus, Settings } from '../../lib/types'
import { ExportButton } from './AdminArea'
import { Order } from './Catalog'
import { ClientForm } from './Clients'

// ------------------------------------------------------------------ interessados
export function Leads() {
  usePageTitle('Interessados')
  const [filter, setFilter] = useState<LeadStatus | 'open' | ''>('open')
  const [search, setSearch] = useState('')
  const q = useQuery({ queryKey: ['leads'], refetchInterval: 60_000, queryFn: () => fetchAs<Lead[]>(supabase.from('leads').select('*').order('created_at', { ascending: false })) })
  return (
    <>
      <PageHeader title="Interessados" description="Quem pediu orçamento pelo formulário do site.">
        {Boolean(q.data?.length) && <ExportButton name="interessados" rows={() => [['Data', 'Nome', 'E-mail', 'Telefone', 'Empresa', 'Interesse', 'Mensagem', 'Situação', 'Anotações'],
          ...q.data!.map((l) => [date(l.created_at), l.name, l.email, l.phone ?? '', l.company ?? '', l.interest, l.message, LEAD_STATUS[l.status].label, l.notes])]} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Buscar por nome, e-mail ou empresa" value={search} onChange={(e) => setSearch(e.target.value)} />
        <MiniSelect label="Situação" value={filter} onChange={(e) => setFilter(e.target.value as LeadStatus)}>
          <option value="open">Novos e em conversa</option><option value="">Todos</option>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </MiniSelect>
      </div>
      <Load query={q}>{(rows) => {
        const list = rows!.filter((l) => matches(search, l.name, l.email, l.company) && (!filter || (filter === 'open' ? ['new', 'contacted'].includes(l.status) : l.status === filter)))
        if (!list.length) return <Card><Empty icon={Inbox} title={rows!.length ? 'Ninguém nesta lista' : 'Nenhum pedido de orçamento ainda'}>{rows!.length ? 'Tente outra busca ou situação.' : 'Os pedidos enviados pelo site aparecem aqui, com aviso para você.'}</Empty></Card>
        return <ul className="space-y-4">{list.map((l) => <li key={l.id}><LeadCard l={l} /></li>)}</ul>
      }}</Load>
    </>
  )
}

function LeadCard({ l }: { l: Lead }) {
  const { run, busy } = useAction()
  const [dialog, setDialog] = useState<'client' | 'delete' | null>(null)
  const wa = whatsappLink(l.phone, `Olá, ${l.name.split(' ')[0]}! Recebi o seu pedido de orçamento pelo site.`)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    void run(() => must(supabase.from('leads').update({ status: v.status as LeadStatus, notes: v.notes }).eq('id', l.id)), 'Salvo.')
  }
  return (
    <Card className="grid gap-6 p-5 lg:grid-cols-[1.5fr_1fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-[19px]">{l.name}</h2><Badge {...LEAD_STATUS[l.status]} /></div>
        <p className="mt-1 text-[13px] break-words text-muted">{[l.company, l.email, l.phone, dateTime(l.created_at)].filter(Boolean).join(' · ')}</p>
        {l.interest && <p className="mt-3 font-medium">{l.interest}</p>}
        {l.message && <p className="mt-1.5 break-words whitespace-pre-line text-body">{l.message}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {wa && <ExternalButton size="sm" icon={MessageCircle} href={wa}>WhatsApp</ExternalButton>}
          <ExternalButton size="sm" href={`mailto:${l.email}`}>E-mail</ExternalButton>
          {l.client_id ? <Link to={`/admin/clientes/${l.client_id}`} className="self-center px-2 text-sm font-medium text-accent hover:underline">Abrir cliente</Link>
            : <Button size="sm" variant="secondary" onClick={() => setDialog('client')}>Cadastrar como cliente</Button>}
          {!l.client_id && <ButtonLink size="sm" variant="secondary" to={`/admin/propostas?lead=${l.id}`}>Fazer proposta</ButtonLink>}
          <Button size="sm" variant="ghost" onClick={() => setDialog('delete')}>Excluir</Button>
        </div>
      </div>
      <form key={l.status + l.notes} onSubmit={submit} className="space-y-3">
        <Select label="Situação" name="status" defaultValue={l.status}>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Textarea label="Anotações" name="notes" rows={2} maxLength={3000} defaultValue={l.notes} optional />
        <div className="flex justify-end"><Button type="submit" size="sm" busy={busy}>Salvar</Button></div>
      </form>
      {dialog === 'client' && <ClientForm initial={l} onClose={() => setDialog(null)} onCreated={(id) => must(supabase.from('leads').update({ client_id: id, status: 'won' }).eq('id', l.id))} />}
      {dialog === 'delete' && (
        <Confirm title={`Excluir o pedido de ${l.name}`} action="Excluir" busy={busy} onClose={() => setDialog(null)}
          onConfirm={() => run(() => must(supabase.from('leads').delete().eq('id', l.id)), 'Pedido excluído.')}>Os dados de contato e as anotações serão apagados.</Confirm>
      )}
    </Card>
  )
}

// ------------------------------------------------------------------ cupons e indicação
type CouponRow = Coupon & { subscriptions: { started_at: string | null }[] }

export function Coupons() {
  usePageTitle('Cupons e indicação')
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['coupons'], queryFn: () => fetchAs<CouponRow[]>(supabase.from('coupons').select('*, subscriptions(started_at)').order('created_at', { ascending: false })) })
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => must(supabase.from('admin_settings').select('*').single<Settings>()) })
  const uses = (c: CouponRow) => c.subscriptions.filter((s) => s.started_at).length
  return (
    <>
      <PageHeader title="Cupons e indicação" description="Descontos aplicados por código na hora de assinar."><Button icon={Plus} onClick={() => setEditing('new')}>Novo cupom</Button></PageHeader>
      <Load query={q}>{(list) => (
        <Card><Table head={['Código', 'Desconto', 'Vale para', 'Usos', 'Validade', 'Situação', '']} empty={<Empty icon={Ticket} title="Nenhum cupom criado">Crie um código e divulgue, ou envie um link que já aplica o desconto.</Empty>}>
          {list!.map((c) => (
            <tr key={c.id}>
              <td className="font-semibold">{c.code}</td><td className="tnum">{c.kind === 'percent' ? `${c.value}%` : brl(c.value)}</td>
              <td className="min-w-36">{c.duration === 'first' ? 'Primeira cobrança (Pix)' : 'Todas as cobranças'}</td>
              <td className="tnum">{uses(c)}{c.max_uses ? ` de ${c.max_uses}` : ''}</td><td className="tnum">{c.expires_at ? date(c.expires_at) : 'Sem prazo'}</td>
              <td><Badge {...(c.active ? { label: 'Ativo', tone: 'good' } : { label: 'Desativado', tone: 'neutral' })} /></td>
              <td><div className="flex justify-end gap-1">
                <CopyLink code={c.code} /><Button size="sm" variant="secondary" onClick={() => setEditing(c)}>Editar</Button>
              </div></td>
            </tr>
          ))}
        </Table></Card>
      )}</Load>
      <Load query={settings}>{(s) => (
        <Panel title="Indicação entre clientes" className="mt-6">
          <p className="mb-5 max-w-2xl text-body">Cada cliente ativo ganha um link próprio em "Indique e ganhe". O crédito entra quando a pessoa indicada paga pela primeira vez e sai na próxima fatura por Pix. Deixe os dois campos vazios para desligar.</p>
          <form key={`${s!.referral_reward_cents}-${s!.referral_discount_percent}`} className="grid items-start gap-5 sm:grid-cols-2" onSubmit={(e) => {
            e.preventDefault()
            const v = formValues(e.currentTarget)
            void run(async () => {
              await must(supabase.from('admin_settings').update({ referral_reward_cents: v.reward ? parseBrl(v.reward) : null, referral_discount_percent: v.percent ? Number(v.percent) : null }).eq('id', true))
            }, 'Indicação atualizada.')
          }}>
            <Input label="Crédito para quem indica (R$)" name="reward" inputMode="decimal" pattern="[\d.]*(,\d{1,2})?" title="Use o formato 50,00" placeholder="50,00" defaultValue={centsToInput(s!.referral_reward_cents)} optional />
            <Input label="Desconto para quem chega (%)" name="percent" type="number" min={1} max={90} placeholder="10" defaultValue={s!.referral_discount_percent ?? ''} optional hint="Na primeira cobrança, só por Pix." />
            <div className="flex justify-end sm:col-span-2"><Button type="submit" busy={busy}>Salvar indicação</Button></div>
          </form>
        </Panel>
      )}</Load>
      {editing && <CouponForm coupon={editing === 'new' ? undefined : editing} used={editing !== 'new' && uses(editing as CouponRow) > 0} onClose={() => setEditing(null)} />}
    </>
  )
}

function CopyLink({ code }: { code: string }) {
  const toast = useToast()
  return <Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(`${location.origin}/?cupom=${code}`).then(() => toast('Link copiado. Quem abrir já entra com o cupom.'), () => toast('Não foi possível copiar.', true))}>Copiar link</Button>
}

function CouponForm({ coupon, used, onClose }: { coupon?: Coupon; used: boolean; onClose: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const [kind, setKind] = useState(coupon?.kind ?? 'percent')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const value = kind === 'percent' ? Number(v.value) : parseBrl(v.value)
    if (!value || (kind === 'percent' && (value > 90 || !Number.isInteger(value)))) return toast(kind === 'percent' ? 'O desconto vai de 1% a 90%, sem casas decimais.' : 'Confira o valor. Use o formato 50,00.', true)
    const row = {
      code: v.code.toUpperCase(), kind, value, duration: v.duration as Coupon['duration'], active: v.active === 'on',
      expires_at: v.expires_at || null, max_uses: v.max_uses ? Number(v.max_uses) : null,
    }
    if (await run(() => must(coupon ? supabase.from('coupons').update(row).eq('id', coupon.id) : supabase.from('coupons').insert(row)), 'Cupom salvo.')) onClose()
  }
  return (
    <Modal title={coupon ? `Editar ${coupon.code}` : 'Novo cupom'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Código" name="code" required pattern="[A-Za-z0-9]{3,20}" title="De 3 a 20 letras e números, sem espaços" maxLength={20} defaultValue={coupon?.code} className="uppercase" hint="De 3 a 20 letras e números, sem espaços ou acentos." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Tipo de desconto" value={kind} onChange={(e) => setKind(e.target.value as Coupon['kind'])}><option value="percent">Porcentagem</option><option value="fixed">Valor em reais</option></Select>
          <Input key={kind} label={kind === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'} name="value" required inputMode="decimal" defaultValue={coupon?.kind !== kind ? '' : kind === 'percent' ? coupon.value : centsToInput(coupon.value)} />
        </div>
        <Select label="Vale para" name="duration" defaultValue={coupon?.duration ?? 'first'} hint="No cartão, o Mercado Pago cobra sempre o mesmo valor. Por isso, o desconto só na primeira vale para Pix.">
          <option value="first">Só a primeira cobrança (Pix)</option><option value="always">Todas as cobranças</option>
        </Select>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Validade" name="expires_at" type="date" defaultValue={coupon?.expires_at ?? ''} optional />
          <Input label="Limite de usos" name="max_uses" type="number" min={1} defaultValue={coupon?.max_uses ?? ''} optional />
        </div>
        <Checkbox name="active" defaultChecked={coupon?.active ?? true} label="Cupom ativo" />
        {used && <p className="text-[13px] text-muted">Quem já assinou com este cupom mantém o desconto contratado.</p>}
        <FormActions busy={busy} submit="Salvar cupom" onCancel={onClose} />
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ serviços extras
export function AddonsAdmin() {
  usePageTitle('Serviços extras')
  const [editing, setEditing] = useState<Addon | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Addon | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['addons', 'all'], queryFn: () => fetchAs<Addon[]>(supabase.from('addons').select('*').order('sort_order')) })
  const orders = useQuery({ queryKey: ['addon-orders'], queryFn: () => fetchAs<(AddonOrder & { client: { id: string; name: string } })[]>(supabase.from('addon_orders').select('*, client:clients(id, name)').order('created_at', { ascending: false })) })
  return (
    <>
      <PageHeader title="Serviços extras" description="Trabalhos avulsos que o cliente contrata pelo painel, sem mexer na assinatura."><Button icon={Plus} onClick={() => setEditing('new')}>Novo serviço</Button></PageHeader>
      <div className="space-y-6">
        <Load query={orders}>{(list) => (
          <Panel title="Pedidos" flush><Table head={['Serviço', 'Cliente', 'Pedido em', 'Valor', 'Situação', '']} empty={<Empty title="Nenhum pedido ainda" />}>
            {list!.map((o) => (
              <tr key={o.id}>
                <td className="min-w-44"><span className="font-medium">{o.name}</span>{o.note && <span className="block max-w-sm text-[13px] break-words whitespace-pre-line text-muted">{o.note}</span>}</td>
                <td><Link to={`/admin/clientes/${o.client.id}`} className="hover:text-accent">{o.client.name}</Link></td><td className="tnum">{date(o.created_at)}</td><td className="tnum">{brl(o.amount_cents)}</td>
                <td><Badge {...ORDER_STATUS[o.status]} /></td>
                <td className="text-right">{o.status === 'awaiting_payment'
                  ? <Link to="/admin/financeiro" className="text-[13px] text-muted underline hover:text-ink">Dar baixa no Financeiro</Link>
                  : o.status !== 'cancelled' && <MiniSelect label={`Situação de ${o.name}`} value={o.status} disabled={busy} onChange={(e) => run(() => must(supabase.from('addon_orders').update({ status: e.target.value as OrderStatus }).eq('id', o.id)), 'Pedido atualizado.')}>
                    {(['paid', 'in_progress', 'done'] as const).map((s) => <option key={s} value={s}>{ORDER_STATUS[s].label}</option>)}
                  </MiniSelect>}</td>
              </tr>
            ))}
          </Table></Panel>
        )}</Load>
        <Load query={q}>{(list) => (
          <Panel title="Serviços oferecidos" flush>{list!.length ? (
            <ul className="divide-y divide-line">{list!.map((a, i) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-52 flex-1"><p className="flex items-center gap-2 font-semibold">{a.name}{!a.active && <Badge label="Oculto" tone="neutral" />}</p><p className="text-body">{a.description}</p></div>
                <p className="tnum font-medium">{brl(a.price_cents)}</p>
                <div className="flex items-center gap-1"><Order table="addons" list={list!} index={i} name={a.name} />
                  <Button size="sm" variant="secondary" onClick={() => setEditing(a)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(a)}>Excluir</Button></div>
              </li>
            ))}</ul>
          ) : <Empty icon={Sparkles} title="Nenhum serviço cadastrado">Logotipo, textos, fotos, páginas a mais: o que você cadastrar aqui aparece no painel do cliente.</Empty>}</Panel>
        )}</Load>
      </div>
      {editing && <AddonForm addon={editing === 'new' ? undefined : editing} order={(q.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Excluir ${deleting.name}`} action="Excluir" busy={busy} onClose={() => setDeleting(null)}
          onConfirm={async () => { if (await run(() => must(supabase.from('addons').delete().eq('id', deleting.id)), 'Serviço excluído.')) setDeleting(null) }}>O serviço sai do painel dos clientes. Os pedidos já feitos continuam registrados.</Confirm>
      )}
    </>
  )
}

function AddonForm({ addon, order, onClose }: { addon?: Addon; order: number; onClose: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const price = parseBrl(v.price)
    if (!price || price < 100) return toast('Confira o preço. Use o formato 350,00.', true)
    const row = { name: v.name, description: v.description, price_cents: price, active: v.active === 'on' }
    if (await run(() => must(addon ? supabase.from('addons').update(row).eq('id', addon.id) : supabase.from('addons').insert({ ...row, sort_order: order })), 'Serviço salvo.')) onClose()
  }
  return (
    <Modal title={addon ? 'Editar serviço' : 'Novo serviço extra'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome" name="name" required maxLength={80} defaultValue={addon?.name} />
        <Textarea label="O que está incluído" name="description" maxLength={600} rows={3} defaultValue={addon?.description} optional />
        <Input label="Preço (R$)" name="price" required inputMode="decimal" placeholder="350,00" defaultValue={centsToInput(addon?.price_cents)} hint="Pago uma vez só." />
        <Checkbox name="active" defaultChecked={addon?.active ?? true} label="Oferecer aos clientes" />
        <FormActions busy={busy} submit="Salvar serviço" onCancel={onClose} />
      </form>
    </Modal>
  )
}
