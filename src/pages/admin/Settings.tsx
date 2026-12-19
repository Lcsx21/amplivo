import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Badge, Button, Checkbox, Empty, Input, Load, PageHeader, Panel, Table, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle } from '../../lib/context'
import { dateTime, normalizeUrl } from '../../lib/format'
import type { Tone } from '../../lib/labels'
import { must, publicUrl, supabase, uploadPublic } from '../../lib/supabase'
import type { QuickAnswer, Settings } from '../../lib/types'
import { emailHtml } from '../../../supabase/functions/_shared/email'

const QUEUE: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Na fila', tone: 'warn' }, sending: { label: 'Enviando', tone: 'accent' }, sent: { label: 'Enviada', tone: 'good' },
  failed: { label: 'Falhou', tone: 'bad' }, expired: { label: 'Expirou', tone: 'neutral' },
}

export default function SettingsPage() {
  usePageTitle('Configurações')
  const q = useQuery({ queryKey: ['settings'], queryFn: () => must(supabase.from('admin_settings').select('*').single<Settings>()) })
  return (
    <>
      <PageHeader title="Configurações" description="Nome, marca, contatos e textos exibidos no site e no painel." />
      <Load query={q}>{(s) => <Form s={s!} />}</Load>
      <Queue />
    </>
  )
}

function Form({ s }: { s: Settings }) {
  const { run, busy } = useAction()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const logo = new FormData(e.currentTarget).get('logo') as File
    const on = (k: string) => v[k] === 'on'
    const fd = new FormData(e.currentTarget)
    const chat_quick = [...fd.keys()].filter((k) => k.startsWith('quick_q_'))
      .map((k) => ({ q: String(fd.get(k)).trim(), a: String(fd.get(`quick_a_${k.slice(8)}`) ?? '').trim() })).filter((x) => x.q && x.a)
    void run(async () => {
      const logo_path = on('remove_logo') ? null : logo.size ? await uploadPublic('marca', logo) : s.logo_path
      await must(supabase.from('admin_settings').update({
        platform_name: v.platform_name, accent_color: v.accent_color, second_color: v.second_color, hero_title: v.hero_title, hero_text: v.hero_text, logo_path,
        whatsapp: v.whatsapp || null, contact_email: v.contact_email || null,
        instagram_url: normalizeUrl(v.instagram_url), facebook_url: normalizeUrl(v.facebook_url), linkedin_url: normalizeUrl(v.linkedin_url), youtube_url: normalizeUrl(v.youtube_url),
        legal_name: v.legal_name || null, legal_document: v.legal_document || null, legal_address: v.legal_address || null,
        card_enabled: on('card_enabled'), pix_enabled: on('pix_enabled'), email_enabled: on('email_enabled'), chat_enabled: on('chat_enabled'), chat_hours: v.chat_hours, chat_greeting: v.chat_greeting, chat_away_text: v.chat_away_text, chat_quick, whatsapp_enabled: on('whatsapp_enabled'),
        invoice_lead_days: Number(v.invoice_lead_days), reminder_days: Number(v.reminder_days), grace_days: Number(v.grace_days),
        terms: v.terms, privacy: v.privacy, contract: v.contract,
      }).eq('id', true))
      if (s.logo_path && s.logo_path !== logo_path) await supabase.storage.from('public-assets').remove([s.logo_path])
    }, 'Configurações salvas.')
  }
  const grid = 'grid gap-5 sm:grid-cols-2'
  return (
    <form onSubmit={submit} className="space-y-6">
      <Panel title="Marca"><div className={grid}>
        <Input label="Nome da plataforma" name="platform_name" required maxLength={60} defaultValue={s.platform_name} />
        <Input label="Cor de destaque" name="accent_color" type="color" defaultValue={s.accent_color} className="cursor-pointer p-1!" hint="Botões, links e gráficos." />
        <Input label="Segunda cor" name="second_color" type="color" defaultValue={s.second_color} className="cursor-pointer p-1!" hint="Só para o que precisa de atenção: botão principal do site, pendências e plano recomendado." />
        <div>
          <Input label="Logotipo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="py-1.5 text-sm" hint="Fundo transparente, na horizontal. Sem logotipo, o nome aparece em texto." />
          {s.logo_path && <div className="mt-3 flex items-center gap-4"><img key={s.logo_path} src={publicUrl(s.logo_path)!} alt="Logotipo atual" className="h-8 max-w-40 object-contain" /><Checkbox key={`r${s.logo_path}`} name="remove_logo" label="Remover" /></div>}
        </div>
      </div></Panel>
      <Panel title="Abertura do site"><div className="space-y-5">
        <Input label="Frase principal" name="hero_title" required maxLength={90} defaultValue={s.hero_title} hint="Diga o que só a sua agência faz. Até 90 letras." />
        <Textarea label="Texto de apoio" name="hero_text" rows={2} maxLength={240} defaultValue={s.hero_text} />
      </div></Panel>
      <Panel title="Contato e redes sociais"><div className={grid}>
        <Input label="WhatsApp comercial" name="whatsapp" type="tel" placeholder="(00) 00000-0000" defaultValue={s.whatsapp ?? ''} hint="Ativa o botão de WhatsApp no site e no suporte." />
        <Input label="E-mail de contato" name="contact_email" type="email" defaultValue={s.contact_email ?? ''} />
        <Input label="Instagram" name="instagram_url" placeholder="instagram.com/suamarca" defaultValue={s.instagram_url ?? ''} />
        <Input label="Facebook" name="facebook_url" defaultValue={s.facebook_url ?? ''} />
        <Input label="LinkedIn" name="linkedin_url" defaultValue={s.linkedin_url ?? ''} />
        <Input label="YouTube" name="youtube_url" defaultValue={s.youtube_url ?? ''} />
      </div></Panel>
      <Panel title="Dados comerciais"><div className={grid}>
        <Input label="Razão social" name="legal_name" defaultValue={s.legal_name ?? ''} />
        <Input label="CNPJ ou CPF" name="legal_document" defaultValue={s.legal_document ?? ''} hint="Aparece no rodapé do site." />
        <Input label="Endereço" name="legal_address" defaultValue={s.legal_address ?? ''} wrapClass="sm:col-span-2" />
      </div></Panel>
      <Panel title="Cobrança">
        <div className="mb-6 flex flex-wrap gap-x-8 gap-y-3"><Checkbox name="card_enabled" defaultChecked={s.card_enabled} label="Aceitar cartão de crédito" hint="Renova automaticamente." /><Checkbox name="pix_enabled" defaultChecked={s.pix_enabled} label="Aceitar Pix" hint="O cliente paga cada fatura." /></div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Input label="Gerar fatura com antecedência de" name="invoice_lead_days" type="number" min={0} max={30} required defaultValue={s.invoice_lead_days} hint="dias antes do vencimento" />
          <Input label="Enviar lembrete" name="reminder_days" type="number" min={0} max={30} required defaultValue={s.reminder_days} hint="dias antes do vencimento" />
          <Input label="Marcar como inadimplente após" name="grace_days" type="number" min={0} max={60} required defaultValue={s.grace_days} hint="dias de atraso" />
        </div>
      </Panel>
      <Panel title="Atendimento ao vivo"><div className="space-y-5">
        <Checkbox name="chat_enabled" defaultChecked={s.chat_enabled} label="Mostrar o balão de conversa no site e na área do cliente" hint="Para aparecer como disponível, ligue a chave em Suporte > Ao vivo." />
        <Input label="Horário de atendimento" name="chat_hours" maxLength={80} placeholder="Ex.: segunda a sexta, das 9h às 18h" defaultValue={s.chat_hours} optional hint="Aparece quando ninguém está disponível." />
        <Input label="Saudação" name="chat_greeting" required maxLength={200} defaultValue={s.chat_greeting} hint="Primeira frase que a pessoa vê ao abrir o chat." />
        <Textarea label="Resposta automática quando ninguém está disponível" name="chat_away_text" required maxLength={400} rows={2} defaultValue={s.chat_away_text} hint="Enviada uma vez a cada três horas por conversa, marcada como automática. O horário de atendimento entra no fim." />
        <QuickAnswers initial={s.chat_quick} />
      </div></Panel>
      <Panel title="Avisos automáticos"><div className="space-y-3">
        <Checkbox name="email_enabled" defaultChecked={s.email_enabled} label="Enviar por e-mail" hint="Depende da chave do Resend, configurada nas funções do Supabase." />
        <Checkbox name="whatsapp_enabled" defaultChecked={s.whatsapp_enabled} label="Enviar por WhatsApp" hint="Depende da API oficial da Meta, configurada nas funções do Supabase." />
      </div></Panel>
      <EmailPreview s={s} />
      <Panel title="Documentos"><div className="space-y-5">
        <Textarea label="Termos de serviço" name="terms" rows={10} defaultValue={s.terms} hint="Peça a revisão de um advogado antes de publicar." />
        <Textarea label="Política de privacidade" name="privacy" rows={10} defaultValue={s.privacy} />
        <Textarea label="Contrato de prestação de serviços" name="contract" rows={10} defaultValue={s.contract} optional hint="Com o texto preenchido, ninguém assina sem aceitar. Guardamos o texto aceito, a data, a hora e o IP. Vazio: não pede aceite. Peça a revisão de um advogado." />
      </div></Panel>
      <div className="sticky bottom-4 flex justify-end"><Button type="submit" size="lg" busy={busy} className="shadow-pop">Salvar configurações</Button></div>
    </form>
  )
}

/** O mesmo modelo usado no envio, com a marca salva. */
function EmailPreview({ s }: { s: Settings }) {
  const html = emailHtml({ name: s.platform_name, color: s.accent_color, second: s.second_color, logoUrl: publicUrl(s.logo_path), site: location.origin, contact: s.contact_email, legal: [s.legal_name, s.legal_document, s.legal_address] },
    { title: 'A prévia do seu site está pronta', body: 'Confira e aprove para publicarmos, ou peça ajustes.', link: `${location.origin}/app/projeto` })
  return (
    <Panel title="Como o cliente recebe os e-mails">
      <p className="mb-4 text-body">Exemplo com o logotipo e a cor já salvos. Cada aviso troca só o título, o texto e o destino do botão.</p>
      <iframe title="Exemplo de e-mail" sandbox="" srcDoc={html} className="h-[500px] w-full rounded-md border border-line bg-white" />
    </Panel>
  )
}

function Queue() {
  const q = useQuery({ queryKey: ['queue'], queryFn: () => must(supabase.from('message_queue').select('id, channel, recipient, subject, status, last_error, created_at').order('created_at', { ascending: false }).limit(20)) })
  return (
    <Panel title="Últimas mensagens automáticas" flush className="mt-6"><Load query={q}>{(rows) => (
      <Table head={['Quando', 'Canal', 'Para', 'Mensagem', 'Situação']} empty={<Empty title="Nenhuma mensagem ainda" />}>
        {rows!.map((m) => <tr key={m.id}><td className="tnum whitespace-nowrap">{dateTime(m.created_at)}</td><td>{m.channel === 'email' ? 'E-mail' : 'WhatsApp'}</td><td>{m.recipient}</td><td className="min-w-48">{m.subject}</td>
          <td><Badge {...QUEUE[m.status]} />{m.last_error && m.status !== 'sent' && <span className="block max-w-60 truncate text-[13px] text-muted" title={m.last_error}>{m.last_error}</span>}</td></tr>)}
      </Table>
    )}</Load></Panel>
  )
}

/** Perguntas prontas do chat. Cada linha tem uma chave própria para os campos não trocarem de lugar ao remover. */
function QuickAnswers({ initial }: { initial: QuickAnswer[] }) {
  const [rows, setRows] = useState(() => initial.map((x, i) => ({ key: i, ...x })))
  const [next, setNext] = useState(initial.length)
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-medium">Perguntas prontas</legend>
      <p className="text-[13px] text-muted">Aparecem como botões no chat. A resposta sai na hora, marcada como automática. Até 8.</p>
      {rows.map((r, i) => (
        <div key={r.key} className="grid gap-3 rounded-md border border-line p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-start">
          <Input label={`Pergunta ${i + 1}`} name={`quick_q_${r.key}`} required maxLength={60} defaultValue={r.q} />
          <Textarea label="Resposta" name={`quick_a_${r.key}`} required maxLength={600} rows={2} defaultValue={r.a} />
          <Button type="button" variant="ghost" size="sm" className="sm:mt-7" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remover</Button>
        </div>
      ))}
      {rows.length < 8 && <Button type="button" variant="secondary" size="sm" onClick={() => { setRows([...rows, { key: next, q: '', a: '' }]); setNext(next + 1) }}>Adicionar pergunta</Button>}
    </fieldset>
  )
}
