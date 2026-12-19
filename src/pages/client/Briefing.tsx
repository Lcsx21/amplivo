import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { FileList, UploadButton } from '../../components/Shared'
import { Badge, Button, Card, Confirm, Input, PageHeader, Panel, Textarea, cx } from '../../components/ui'
import { useAction, useAuth, usePageTitle } from '../../lib/context'
import { date, dateTime } from '../../lib/format'
import { FILE_KIND } from '../../lib/labels'
import { errorText, must, supabase } from '../../lib/supabase'
import type { Briefing } from '../../lib/types'
import { WithProject, type MyProject } from './ClientArea'

type Key = Exclude<keyof Briefing, 'project_id' | 'status' | 'submitted_at'>
const KEYS: Key[] = ['contact_name', 'company', 'segment', 'about', 'offerings', 'colors', 'visual_style', 'reference_sites', 'whatsapp', 'instagram', 'email', 'address', 'content_notes', 'extra']
// Mesma lista validada no banco, em submit_briefing().
const REQUIRED: Partial<Record<Key, string>> = {
  contact_name: 'Seu nome', company: 'Nome da empresa', segment: 'Segmento', about: 'Descrição da empresa', offerings: 'Serviços ou produtos',
  visual_style: 'Estilo visual', whatsapp: 'WhatsApp', email: 'E-mail',
}
const STYLES = ['Minimalista', 'Moderno', 'Elegante', 'Divertido', 'Clássico', 'Ousado', 'Natural', 'Tecnológico']

export default function BriefingPage() {
  usePageTitle('Briefing')
  return <WithProject>{(p) => <Form key={p.id + p.briefing.status} p={p} />}</WithProject>
}

function Form({ p }: { p: MyProject }) {
  const { user, client } = useAuth()
  const qc = useQueryClient()
  const { run, busy } = useAction()
  const [v, setV] = useState(() => Object.fromEntries(KEYS.map((k) => [k, p.briefing[k] ?? ''])) as Record<Key, string>)
  const [state, setState] = useState<{ kind: 'saved' | 'dirty' | 'saving' | 'error'; text?: string }>({ kind: 'saved' })
  const [confirming, setConfirming] = useState(false)
  const [showMissing, setShowMissing] = useState(false)
  const latest = useRef(v)
  const dirty = useRef(false)
  const sent = p.briefing.status === 'submitted'
  const locked = sent || client?.status !== 'active'
  const missing = (Object.keys(REQUIRED) as Key[]).filter((k) => !v[k].trim())

  const save = async () => {
    if (!dirty.current) return
    dirty.current = false
    setState({ kind: 'saving' })
    const { error } = await supabase.from('project_briefings').update(latest.current).eq('project_id', p.id)
    if (error) { dirty.current = true; setState({ kind: 'error', text: errorText(error) }); throw error }
    setState({ kind: dirty.current ? 'dirty' : 'saved', text: new Date().toISOString() })
  }
  const saveRef = useRef(save)
  saveRef.current = save

  // Salva sozinho depois de uma pausa na digitação e ao sair da página.
  useEffect(() => {
    if (locked || state.kind !== 'dirty') return
    const t = setTimeout(() => saveRef.current().catch(() => {}), 1500)
    return () => clearTimeout(t)
  }, [v, state.kind, locked])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => {
      removeEventListener('beforeunload', warn)
      if (dirty.current) void saveRef.current().then(() => qc.invalidateQueries({ queryKey: ['workspace'] }), () => {})
    }
  }, [qc])

  const set = (k: Key, value: string) => {
    latest.current = { ...latest.current, [k]: value }
    dirty.current = true
    setV(latest.current)
    setState({ kind: 'dirty' })
  }
  const bind = (k: Key) => ({
    name: k, value: v[k], disabled: locked, optional: !REQUIRED[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
    'aria-invalid': showMissing && missing.includes(k) || undefined,
    className: cx(showMissing && missing.includes(k) && 'border-bad!'),
  }) satisfies Partial<ComponentProps<'input'>> & { optional: boolean }
  const styles = v.visual_style.split(', ').filter(Boolean)

  const files = (kind: keyof typeof FILE_KIND, hint: string) => {
    const list = p.files.filter((f) => f.kind === kind && !f.change_request_id)
    return (
      <div className="py-4 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-medium">{FILE_KIND[kind]}</p><p className="text-[13px] text-muted">{hint}</p></div>
          {client?.status === 'active' && <UploadButton projectId={p.id} kind={kind} label="Enviar" name={`Enviar ${FILE_KIND[kind].toLowerCase()}`} />}
        </div>
        {list.length > 0 && <div className="mt-2"><FileList files={list} canDelete={(f) => !locked && f.uploaded_by === user?.id} /></div>}
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Briefing" description={sent
        ? `Enviado em ${date(p.briefing.submitted_at)}. Precisa corrigir algo? Fale com o suporte.`
        : 'Quanto mais detalhes, mais o site fica com a cara do seu negócio. Suas respostas são salvas automaticamente.'}>
        <Badge {...(sent ? { label: 'Enviado', tone: 'good' } : { label: 'Rascunho', tone: 'warn' })} />
      </PageHeader>
      <div className="space-y-6">
        <Panel title="Sobre o negócio">
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="Seu nome" maxLength={120} {...bind('contact_name')} />
            <Input label="Nome da empresa" maxLength={160} {...bind('company')} />
            <Input label="Segmento do negócio" maxLength={120} placeholder="Ex.: padaria artesanal" wrapClass="sm:col-span-2" {...bind('segment')} />
            <Textarea label="Descrição da empresa" maxLength={5000} hint="O que faz, há quanto tempo, para quem e o que tem de diferente." wrapClass="sm:col-span-2" {...bind('about')} />
            <Textarea label="Serviços ou produtos" maxLength={5000} hint="Liste o que deve aparecer no site, do mais importante para o menos." wrapClass="sm:col-span-2" {...bind('offerings')} />
          </div>
        </Panel>
        <Panel title="Aparência">
          <div className="space-y-5">
            <fieldset disabled={locked}>
              <legend className="mb-2 text-sm font-medium">Estilo visual</legend>
              <div className={cx('flex flex-wrap gap-2 rounded-md', showMissing && missing.includes('visual_style') && 'outline-2 outline-offset-4 outline-bad')}>
                {STYLES.map((s) => {
                  const on = styles.includes(s)
                  return <button key={s} type="button" aria-pressed={on} onClick={() => set('visual_style', (on ? styles.filter((x) => x !== s) : [...styles, s]).join(', '))}
                    className={cx('h-9 rounded-full border px-4 text-sm transition-colors disabled:opacity-60', on ? 'border-ink bg-ink text-page' : 'border-line hover:border-ink/30')}>{s}</button>
                })}
              </div>
            </fieldset>
            <Input label="Cores desejadas" maxLength={500} placeholder="Ex.: verde-escuro e creme, como na fachada" {...bind('colors')} />
            <Textarea label="Sites de referência" maxLength={2000} rows={3} hint="Cole links de sites que você gosta e diga o que chama a sua atenção." {...bind('reference_sites')} />
          </div>
        </Panel>
        <Panel title="Contato que vai aparecer no site">
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="WhatsApp" type="tel" maxLength={30} {...bind('whatsapp')} />
            <Input label="E-mail" type="email" maxLength={254} {...bind('email')} />
            <Input label="Instagram" maxLength={120} placeholder="@suaempresa" {...bind('instagram')} />
            <Input label="Endereço" maxLength={500} hint="Se você atende em um local físico." {...bind('address')} />
          </div>
        </Panel>
        <Panel title="Materiais">
          <div className="divide-y divide-line">
            {files('logo', 'De preferência em SVG, PDF ou PNG com fundo transparente.')}
            {files('photo', 'Fotos do espaço, dos produtos, da equipe ou dos trabalhos.')}
            {files('material', 'Textos prontos, catálogo, tabela de preços. Até 25 MB por arquivo.')}
          </div>
        </Panel>
        <Panel title="Textos e informações adicionais">
          <div className="space-y-5">
            <Textarea label="Textos" maxLength={10000} rows={5} hint="Se já tem frases ou textos prontos, cole aqui." {...bind('content_notes')} />
            <Textarea label="Mais alguma coisa?" maxLength={5000} {...bind('extra')} />
          </div>
        </Panel>
      </div>

      {!locked && (
        <Card className="sticky bottom-22 mt-6 flex flex-wrap items-center justify-between gap-4 p-4 shadow-pop">
          <p role="status" className={cx('text-sm', state.kind === 'error' ? 'text-bad' : 'text-body')}>
            {showMissing && missing.length > 0 ? <span className="text-bad">Falta preencher: {missing.map((k) => REQUIRED[k]).join(', ')}.</span>
              : state.kind === 'error' ? `Não foi salvo. ${state.text}`
              : state.kind === 'saving' ? 'Salvando…' : state.kind === 'dirty' ? 'Alterações ainda não salvas'
              : state.text ? `Salvo às ${dateTime(state.text).slice(-5)}` : 'Rascunho salvo'}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" busy={state.kind === 'saving'} disabled={state.kind === 'saved'} onClick={() => run(save, 'Rascunho salvo.')}>Salvar rascunho</Button>
            <Button onClick={() => { if (missing.length) setShowMissing(true); else setConfirming(true) }}>Enviar briefing</Button>
          </div>
        </Card>
      )}
      {confirming && (
        <Confirm title="Enviar o briefing" action="Enviar" danger={false} busy={busy} onClose={() => setConfirming(false)}
          onConfirm={() => run(async () => { await save(); await must(supabase.rpc('submit_briefing', { p_project: p.id })) }, 'Briefing enviado. Nossa equipe já foi avisada.').then((done) => done && setConfirming(false))}>
          Depois do envio, as respostas ficam travadas e começamos a trabalhar no seu site. Você ainda poderá enviar arquivos.
        </Confirm>
      )}
    </>
  )
}
