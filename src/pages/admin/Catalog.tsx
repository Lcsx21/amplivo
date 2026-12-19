import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Images, Plus, Quote, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Avatar, Badge, Button, Card, Checkbox, Confirm, Empty, FormActions, Input, Load, Modal, PageHeader, Textarea, formValues } from '../../components/ui'
import { comparisonOf } from '../../lib/comparison'
import { useAction, usePageTitle, useSettings, useToast } from '../../lib/context'
import { brl, centsToInput, normalizeUrl, parseBrl } from '../../lib/format'
import { fetchAs, must, publicUrl, supabase, uploadPublic } from '../../lib/supabase'
import type { ComparisonRow, Plan, PortfolioItem, Testimonial } from '../../lib/types'

type SortTable = 'plans' | 'portfolio' | 'testimonials' | 'addons' | 'team_members'
interface Sortable { id: string; sort_order: number }
/** Troca a posição de dois itens e renumera a lista. */
async function reorder(table: SortTable, list: Sortable[], index: number, delta: number) {
  const next = [...list]
  ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
  for (const [i, item] of next.entries()) {
    if (item.sort_order !== i + 1) await must(supabase.from(table).update({ sort_order: i + 1 }).eq('id', item.id))
  }
}
export function Order({ table, list, index, name }: { table: SortTable; list: Sortable[]; index: number; name: string }) {
  const { run, busy } = useAction()
  return (
    <div className="flex">
      {([[-1, ArrowUp, 'Subir'], [1, ArrowDown, 'Descer']] as const).map(([d, Icon, label]) => (
        <button key={label} type="button" aria-label={`${label} ${name}`} disabled={busy || !list[index + d]} onClick={() => run(() => reorder(table, list, index, d))}
          className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink disabled:opacity-30"><Icon className="size-4" /></button>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ planos
export function PlansAdmin() {
  usePageTitle('Planos')
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [comparing, setComparing] = useState(false)
  const [deleting, setDeleting] = useState<Plan | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['plans', 'all'], queryFn: () => fetchAs<Plan[]>(supabase.from('plans').select('*').order('sort_order')) })
  return (
    <>
      <PageHeader title="Planos" description="O que você muda aqui aparece na hora no site. Assinaturas em vigor mantêm o valor contratado.">{(q.data?.length ?? 0) > 1 && <Button variant="secondary" onClick={() => setComparing(true)}>Tabela comparativa</Button>}<Button icon={Plus} onClick={() => setEditing('new')}>Novo plano</Button></PageHeader>
      <Load query={q}>{(list) => list!.length ? (
        <ul className="space-y-3">{list!.map((p, i) => (
          <li key={p.id}><Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
            <div className="min-w-52 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{p.name}{!p.active && <Badge label="Oculto" tone="neutral" />}{p.highlighted && <Badge label="Recomendado" tone="accent" />}</p>
              <p className="mt-0.5 text-body">{p.description}</p>
              <p className="mt-1 text-[13px] text-muted">{p.features.length} benefícios</p>
            </div>
            <div className="tnum text-right">
              {p.price_monthly_cents && <p className="font-medium">{brl(p.price_monthly_cents)}<span className="font-normal text-muted">/mês</span></p>}
              {p.price_yearly_cents && <p className="font-medium">{brl(p.price_yearly_cents)}<span className="font-normal text-muted">/ano</span></p>}
              {!p.price_monthly_cents && !p.price_yearly_cents && <Badge label="Sem preço" tone="warn" />}
            </div>
            <div className="flex items-center gap-1">
              <Order table="plans" list={list!} index={i} name={p.name} />
              <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>Editar</Button>
              <Button size="sm" variant="ghost" onClick={() => setDeleting(p)}>Excluir</Button>
            </div>
          </Card></li>
        ))}</ul>
      ) : <Card><Empty title="Nenhum plano cadastrado">Crie o primeiro plano para começar a vender.</Empty></Card>}</Load>
      {comparing && q.data && <ComparisonForm plans={q.data.filter((p) => p.active)} onClose={() => setComparing(false)} />}
      {editing && <PlanForm plan={editing === 'new' ? undefined : editing} order={(q.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Excluir o plano ${deleting.name}`} action="Excluir" busy={busy} onClose={() => setDeleting(null)}
          onConfirm={async () => { if (await run(() => must(supabase.from('plans').delete().eq('id', deleting.id)), 'Plano excluído.')) setDeleting(null) }}>
          Planos que já tiveram assinatura não podem ser excluídos, para preservar o histórico. Nesse caso, edite o plano e desmarque "Mostrar no site".
        </Confirm>
      )}
    </>
  )
}

function PlanForm({ plan, order, onClose }: { plan?: Plan; order: number; onClose: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const monthly = v.monthly ? parseBrl(v.monthly) : null, yearly = v.yearly ? parseBrl(v.yearly) : null
    if ((v.monthly && !monthly) || (v.yearly && !yearly)) return toast('Confira os preços. Use o formato 199,90.', true)
    const row = {
      name: v.name, description: v.description, price_monthly_cents: monthly, price_yearly_cents: yearly, conditions: v.conditions, monthly_requests: v.monthly_requests ? Number(v.monthly_requests) : null,
      features: v.features.split('\n').map((f) => f.trim()).filter(Boolean), active: v.active === 'on', highlighted: v.highlighted === 'on',
    }
    const ok = await run(async () => {
      if (row.highlighted) await must(supabase.from('plans').update({ highlighted: false }).neq('id', plan?.id ?? '00000000-0000-0000-0000-000000000000'))
      await must(plan ? supabase.from('plans').update(row).eq('id', plan.id) : supabase.from('plans').insert({ ...row, sort_order: order }))
    }, 'Plano salvo.')
    if (ok) onClose()
  }
  return (
    <Modal wide title={plan ? 'Editar plano' : 'Novo plano'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome" name="name" required maxLength={60} defaultValue={plan?.name} />
        <Input label="Descrição curta" name="description" maxLength={300} defaultValue={plan?.description} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Preço mensal (R$)" name="monthly" inputMode="decimal" placeholder="199,90" defaultValue={centsToInput(plan?.price_monthly_cents)} optional />
          <Input label="Preço anual (R$)" name="yearly" inputMode="decimal" placeholder="1.990,00" defaultValue={centsToInput(plan?.price_yearly_cents)} optional hint="Valor total cobrado uma vez por ano." />
        </div>
        <Input label="Alterações por mês" name="monthly_requests" type="number" min={1} max={1000} placeholder="Sem limite" defaultValue={plan?.monthly_requests ?? ''} optional hint="Quantos pedidos de alteração o cliente pode abrir. Ele vê o contador no painel. Vazio: sem limite." />
        <Textarea label="Benefícios" name="features" rows={7} defaultValue={plan?.features.join('\n')} hint="Um por linha." />
        <Textarea label="Condições comerciais" name="conditions" rows={3} maxLength={2000} defaultValue={plan?.conditions} optional hint="Aparecem em letras menores no cartão do plano." />
        <div className="space-y-3">
          <Checkbox name="active" defaultChecked={plan?.active ?? true} label="Mostrar no site" />
          <Checkbox name="highlighted" defaultChecked={plan?.highlighted} label="Marcar como recomendado" hint="Só um plano por vez." />
        </div>
        <FormActions busy={busy} submit="Salvar plano" onCancel={onClose} />
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ tabela que compara os planos
function ComparisonForm({ plans, onClose }: { plans: Plan[]; onClose: () => void }) {
  const { run, busy } = useAction()
  const saved = useSettings().plan_comparison
  const [rows, setRows] = useState<(ComparisonRow & { key: string })[]>(() => comparisonOf(saved, plans).map((r) => ({ ...r, key: crypto.randomUUID() })))
  const change = (key: string, patch: Partial<ComparisonRow>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const save = async (plan_comparison: ComparisonRow[], text: string) => {
    if (await run(() => must(supabase.from('admin_settings').update({ plan_comparison }).eq('id', true)), text)) onClose()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save(rows.filter((r) => r.label.trim()).map(({ label, values }) => ({ label: label.trim(), values: Object.fromEntries(plans.map((p) => [p.id, (values[p.id] ?? '').trim()]).filter(([, v]) => v)) })), 'Tabela salva.')
  }
  return (
    <Modal wide title="Tabela comparativa" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="mb-5 text-body">Escreva "Sim" para mostrar o sinal de incluído, ou "Não". Uma célula vazia aparece como "Sob consulta".</p>
        <ul className="space-y-5">{rows.map((r, i) => (
          <li key={r.key} className="border-b border-line pb-5">
            <div className="flex items-end gap-2">
              <Input wrapClass="flex-1" label={`Item ${i + 1}`} value={r.label} maxLength={60} onChange={(e) => change(r.key, { label: e.target.value })} />
              <button type="button" aria-label={`Remover ${r.label || 'item'}`} onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))} className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface hover:text-bad"><Trash2 className="size-4" /></button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">{plans.map((p) => <Input key={p.id} label={p.name} aria-label={`${r.label}: ${p.name}`} value={r.values[p.id] ?? ''} maxLength={120} onChange={(e) => change(r.key, { values: { ...r.values, [p.id]: e.target.value } })} />)}</div>
          </li>
        ))}</ul>
        <div className="mt-5 flex flex-wrap gap-2"><Button variant="secondary" size="sm" icon={Plus} disabled={rows.length >= 40} onClick={() => setRows((l) => [...l, { key: crypto.randomUUID(), label: '', values: {} }])}>Adicionar item</Button>
          {saved?.length > 0 && <Button variant="ghost" size="sm" busy={busy} onClick={() => save([], 'A tabela voltou a seguir os benefícios dos planos.')}>Voltar ao automático</Button>}</div>
        <FormActions busy={busy} submit="Salvar tabela" onCancel={onClose} />
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ portfólio
export function PortfolioAdmin() {
  usePageTitle('Portfólio')
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<PortfolioItem | 'new' | null>(null)
  // Vindo de um projeto publicado, o formulário já abre com os dados dele.
  const from = params.get('projeto')
  const source = useQuery({ queryKey: ['portfolio-source', from], enabled: Boolean(from), queryFn: () => fetchAs<{ name: string; published_url: string | null; client: { name: string; company: string | null } } | null>(supabase.from('projects').select('name, published_url, client:clients(name, company)').eq('id', from!).maybeSingle()) })
  const [deleting, setDeleting] = useState<PortfolioItem | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['portfolio', 'all'], queryFn: () => fetchAs<PortfolioItem[]>(supabase.from('portfolio').select('*').order('sort_order')) })
  return (
    <>
      <PageHeader title="Portfólio" description="Os projetos publicados aparecem no site e na vitrine do topo da página."><Button icon={Plus} onClick={() => setEditing('new')}>Novo item</Button></PageHeader>
      <Load query={q}>{(list) => list!.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{list!.map((p, i) => (
          <li key={p.id}><Card className="overflow-hidden">
            <div className="aspect-[16/10] border-b border-line bg-surface">{p.image_path && <img src={publicUrl(p.image_path)!} alt="" className="size-full object-cover object-top" />}</div>
            <div className="p-4">
              <p className="flex items-center justify-between gap-2 font-medium">{p.title}<Badge {...(p.published ? { label: 'Publicado', tone: 'good' } : { label: 'Rascunho', tone: 'neutral' })} /></p>
              <p className="text-[13px] text-muted">{[p.client_name, p.category].filter(Boolean).join(' · ') || 'Sem categoria'}</p>
              <div className="mt-3 flex items-center justify-between">
                <Order table="portfolio" list={list!} index={i} name={p.title} />
                <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setDeleting(p)}>Excluir</Button><Button size="sm" variant="secondary" onClick={() => setEditing(p)}>Editar</Button></div>
              </div>
            </div>
          </Card></li>
        ))}</ul>
      ) : <Card><Empty icon={Images} title="Nenhum projeto no portfólio">Enquanto estiver vazio, a seção fica escondida no site e o topo mostra layouts de demonstração.</Empty></Card>}</Load>
      {editing && <PortfolioForm item={editing === 'new' ? undefined : editing} order={(q.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />}
      {from && source.data && q.data && <PortfolioForm order={q.data.length + 1} onClose={() => setParams({}, { replace: true })}
        initial={{ title: source.data.client.company || source.data.name, client_name: source.data.client.company || source.data.client.name, url: source.data.published_url }} />}
      {deleting && (
        <Confirm title={`Excluir ${deleting.title}`} action="Excluir" busy={busy} onClose={() => setDeleting(null)}
          onConfirm={async () => { if (await run(async () => {
            await must(supabase.from('portfolio').delete().eq('id', deleting.id))
            const files = [deleting.image_path, deleting.before_path, ...deleting.gallery].filter((f) => f !== null)
            if (files.length) await supabase.storage.from('public-assets').remove(files)
          }, 'Item excluído.')) setDeleting(null) }}>O projeto sai do site e as imagens são apagadas.</Confirm>
      )}
    </>
  )
}

function PortfolioForm({ item, initial = item, order, onClose }: { item?: PortfolioItem; initial?: Partial<PortfolioItem>; order: number; onClose: () => void }) {
  const { run, busy } = useAction()
  const toast = useToast()
  const [removed, setRemoved] = useState<string[]>([])
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const form = new FormData(e.currentTarget)
    const image = form.get('image') as File, before = form.get('before') as File
    const added = (form.getAll('gallery') as File[]).filter((f) => f.size)
    const kept = (item?.gallery ?? []).filter((g) => !removed.includes(g))
    if (kept.length + added.length > 12) return toast('A galeria aceita até 12 imagens.', true)
    if (v.published === 'on' && !image.size && !item?.image_path) return toast('Para publicar, envie uma imagem de apresentação.', true)
    const ok = await run(async () => {
      const image_path = image.size ? await uploadPublic('portfolio', image) : item?.image_path ?? null
      const before_path = v.remove_before === 'on' ? null : before.size ? await uploadPublic('portfolio', before) : item?.before_path ?? null
      const gallery = [...kept]
      for (const f of added) gallery.push(await uploadPublic('portfolio', f))
      const row = { title: v.title, client_name: v.client_name, category: v.category, description: v.description, url: normalizeUrl(v.url), published: v.published === 'on', image_path, before_path, gallery, challenge: v.challenge, solution: v.solution, result: v.result }
      await must(item ? supabase.from('portfolio').update(row).eq('id', item.id) : supabase.from('portfolio').insert({ ...row, sort_order: order }))
      const old = [item?.image_path !== image_path && item?.image_path, item?.before_path !== before_path && item?.before_path, ...removed].filter((f) => typeof f === 'string')
      if (old.length) await supabase.storage.from('public-assets').remove(old)
    }, 'Portfólio salvo.')
    if (ok) onClose()
  }
  return (
    <Modal wide title={item ? 'Editar item' : 'Novo item do portfólio'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome do projeto" name="title" required maxLength={120} defaultValue={initial?.title} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Cliente" name="client_name" maxLength={120} defaultValue={initial?.client_name} optional />
          <Input label="Categoria" name="category" maxLength={60} placeholder="Ex.: Landing page" defaultValue={item?.category} optional />
        </div>
        <Input label="Imagem de apresentação" name="image" type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="py-1.5 text-sm" hint={`Captura da tela inicial do site, de preferência na horizontal. Até 5 MB.${item?.image_path ? ' Deixe vazio para manter a atual.' : ''}`} />
        <Textarea label="Descrição" name="description" maxLength={600} rows={3} defaultValue={item?.description} optional />
        <Input label="Link do site" name="url" placeholder="www.exemplo.com.br" defaultValue={initial?.url ?? ''} optional />
        <div><Input label="Imagem do site antigo" name="before" type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="py-1.5 text-sm" optional hint="Ativa a comparação de antes e depois. Use uma captura no mesmo formato da imagem de apresentação." />
          {item?.before_path && <div className="mt-2"><Checkbox name="remove_before" label="Remover a imagem do site antigo" /></div>}</div>
        <fieldset className="space-y-4 border-t border-line pt-5">
          <legend className="sr-only">Página do projeto</legend>
          <div><h3 className="text-base">Página do projeto</h3><p className="mt-1 text-[13px] text-muted">Cada item do portfólio tem uma página própria. Só aparece o que você preencher.</p></div>
          <Textarea label="O desafio" name="challenge" maxLength={2000} rows={3} defaultValue={item?.challenge} optional />
          <Textarea label="A solução" name="solution" maxLength={2000} rows={3} defaultValue={item?.solution} optional />
          <Textarea label="O resultado" name="result" maxLength={2000} rows={3} defaultValue={item?.result} optional hint="Use só números que você consegue comprovar." />
          {item && item.gallery.length > 0 && <ul className="flex flex-wrap gap-2">{item.gallery.filter((g) => !removed.includes(g)).map((g, i) => (
            <li key={g} className="relative"><img src={publicUrl(g)!} alt={`Imagem ${i + 1} da galeria`} className="h-20 w-28 rounded-md border border-line object-cover object-top" />
              <button type="button" aria-label={`Remover imagem ${i + 1}`} onClick={() => setRemoved((l) => [...l, g])} className="absolute top-1 right-1 grid size-7 place-items-center rounded-md bg-card text-bad shadow-card"><Trash2 className="size-3.5" /></button></li>
          ))}</ul>}
          <Input label="Galeria" name="gallery" multiple type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="py-1.5 text-sm" optional hint="Até 12 imagens do site. Até 5 MB cada." />
        </fieldset>
        <Checkbox name="published" defaultChecked={item?.published} label="Publicar no site" hint="Confirme que o cliente autorizou a divulgação." />
        <FormActions busy={busy} submit="Salvar" onCancel={onClose} />
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ depoimentos
export function TestimonialsAdmin() {
  usePageTitle('Depoimentos')
  const [editing, setEditing] = useState<Testimonial | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Testimonial | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['testimonials', 'all'], queryFn: () => fetchAs<Testimonial[]>(supabase.from('testimonials').select('*').order('sort_order')) })
  return (
    <>
      <PageHeader title="Depoimentos" description="O que os clientes dizem, com nome e empresa. Os publicados aparecem no site."><Button icon={Plus} onClick={() => setEditing('new')}>Novo depoimento</Button></PageHeader>
      <Load query={q}>{(list) => list!.length ? (
        <ul className="space-y-3">{list!.map((t, i) => (
          <li key={t.id}><Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-5">
            {t.photo_path ? <img src={publicUrl(t.photo_path)!} alt="" className="size-12 rounded-full object-cover" /> : <Avatar name={t.client_name} className="size-12! text-sm!" />}
            <div className="min-w-60 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{t.client_name}<Badge {...(t.published ? { label: 'Publicado', tone: 'good' } : { label: 'Rascunho', tone: 'neutral' })} /></p>
              <p className="text-[13px] text-muted">{[t.role, t.company].filter(Boolean).join(', ')}</p>
              <p className="mt-1 line-clamp-2 text-body">{t.quote}</p>
            </div>
            <div className="flex items-center gap-1"><Order table="testimonials" list={list!} index={i} name={t.client_name} />
              <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(t)}>Excluir</Button></div>
          </Card></li>
        ))}</ul>
      ) : <Card><Empty icon={Quote} title="Nenhum depoimento cadastrado">Peça uma frase aos clientes que já tiveram o site entregue. Enquanto não houver nenhum, a seção fica escondida no site.</Empty></Card>}</Load>
      {editing && <TestimonialForm item={editing === 'new' ? undefined : editing} order={(q.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Excluir o depoimento de ${deleting.client_name}`} action="Excluir" busy={busy} onClose={() => setDeleting(null)}
          onConfirm={async () => { if (await run(async () => {
            await must(supabase.from('testimonials').delete().eq('id', deleting.id))
            if (deleting.photo_path) await supabase.storage.from('public-assets').remove([deleting.photo_path])
          }, 'Depoimento excluído.')) setDeleting(null) }}>O texto sai do site e a foto é apagada.</Confirm>
      )}
    </>
  )
}

function TestimonialForm({ item, order, onClose }: { item?: Testimonial; order: number; onClose: () => void }) {
  const { run, busy } = useAction()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const photo = new FormData(e.currentTarget).get('photo') as File
    const ok = await run(async () => {
      const photo_path = v.remove_photo === 'on' ? null : photo.size ? await uploadPublic('depoimentos', photo) : item?.photo_path ?? null
      const row = { client_name: v.client_name, role: v.role, company: v.company, quote: v.quote, published: v.published === 'on', photo_path }
      await must(item ? supabase.from('testimonials').update(row).eq('id', item.id) : supabase.from('testimonials').insert({ ...row, sort_order: order }))
      if (item?.photo_path && item.photo_path !== photo_path) await supabase.storage.from('public-assets').remove([item.photo_path])
    }, 'Depoimento salvo.')
    if (ok) onClose()
  }
  return (
    <Modal title={item ? 'Editar depoimento' : 'Novo depoimento'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Textarea label="Depoimento" name="quote" required maxLength={600} rows={4} defaultValue={item?.quote} hint="Use as palavras do cliente." />
        <Input label="Nome do cliente" name="client_name" required maxLength={120} defaultValue={item?.client_name} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Cargo" name="role" maxLength={120} defaultValue={item?.role} optional />
          <Input label="Empresa" name="company" maxLength={120} defaultValue={item?.company} optional />
        </div>
        <Input label="Foto" name="photo" type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="py-1.5 text-sm" optional hint="Quadrada, até 5 MB. Sem foto, aparecem as iniciais." />
        {item?.photo_path && <Checkbox name="remove_photo" label="Remover a foto atual" />}
        <Checkbox name="published" defaultChecked={item?.published} label="Publicar no site" hint="Confirme que o cliente autorizou o uso do nome, da foto e do texto." />
        <FormActions busy={busy} submit="Salvar" onCancel={onClose} />
      </form>
    </Modal>
  )
}
