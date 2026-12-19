import { ArrowUpRight, Check, Copy, MessageCircle, MousePointerClick, PencilLine, Rocket, Share2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BrowserFrame } from '../../components/Concepts'
import { useImage } from '../../components/Preview'
import { Bars, Button, ExternalButton, Modal } from '../../components/ui'
import { useAuth, useToast } from '../../lib/context'
import type { MyProject } from './ClientArea'

/** Marca guardada neste navegador, para mostrar cada momento uma vez só. */
function useOnce(key: string): [boolean, () => void] {
  const [seen, setSeen] = useState(() => { try { return Boolean(localStorage.getItem(key)) } catch { return false } })
  return [seen, () => { try { localStorage.setItem(key, '1') } catch { /* sem armazenamento: volta na próxima visita */ } setSeen(true) }]
}

// ------------------------------------------------------------------ boas-vindas
const STEPS = [
  [PencilLine, 'Conte sobre o seu negócio', 'O briefing pede textos, cores e referências. Ele salva sozinho, então dá para parar e voltar.'],
  [MousePointerClick, 'Marque o que quer mudar', 'Quando a prévia chegar, clique na própria tela do site e escreva o comentário ali.'],
  [Rocket, 'Aprove e vá para o ar', 'Com a sua aprovação, publicamos. Depois você acompanha as visitas e pede ajustes por aqui.'],
] as const

export function Welcome({ project }: { project?: MyProject }) {
  const { user } = useAuth()
  const [seen, close] = useOnce(`amplivo-boas-vindas-${user?.id}`)
  if (seen || (project && !['awaiting_briefing', 'briefing_received'].includes(project.status))) return null
  return (
    <section aria-labelledby="boas-vindas" className="rounded-lg border border-line bg-card p-5 shadow-card sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div><h2 id="boas-vindas" className="display text-[28px]">Como vai funcionar</h2><p className="mt-2 text-body">Três passos, e o resto é com a gente.</p></div>
        <Button variant="secondary" size="sm" onClick={close}>Entendi</Button>
      </div>
      <ol className="mt-7 grid items-end gap-3 md:grid-cols-3">
        {STEPS.map(([Icon, title, text], i) => (
          <li key={title} className="flex h-full flex-col justify-end">
            <div className={['bg-tint md:h-24', 'bg-tint-2 md:h-32', 'bg-accent text-on-accent md:h-40'][i] + ' flex h-24 animate-grow items-end justify-between rounded-md p-4'} style={{ animationDelay: `${i * 90}ms` }}>
              <span className="display tnum text-[44px]">{i + 1}</span><Icon className="size-7" strokeWidth={1.75} aria-hidden />
            </div>
            <div className="md:min-h-[136px]"><h3 className="mt-4 text-lg">{title}</h3><p className="mt-1.5 text-body">{text}</p></div>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ------------------------------------------------------------------ compartilhar
function ShareOptions({ url }: { url: string }) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const text = `Meu site está no ar: ${url}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500) }
    catch { toast(`Copie o endereço: ${url}`) }
  }
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <ExternalButton variant="spark" size="lg" icon={MessageCircle} href={`https://wa.me/?text=${encodeURIComponent(text)}`}>Enviar no WhatsApp</ExternalButton>
      {'share' in navigator && <Button variant="outline" size="lg" icon={Share2} onClick={() => void navigator.share({ title: 'Meu site está no ar', url }).catch(() => {})}>Outros apps</Button>}
      <Button variant="outline" size="lg" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copiado' : 'Copiar endereço'}</Button>
    </div>
  )
}
export function ShareButton({ url }: { url: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button icon={Share2} onClick={() => setOpen(true)}>Compartilhar</Button>
      {open && <Modal title="Compartilhar o site" onClose={() => setOpen(false)}><div className="rounded-md bg-accent p-6 text-on-accent"><ShareOptions url={url} /></div></Modal>}
    </>
  )
}

// ------------------------------------------------------------------ site no ar
const RECENT = 30 * 86_400_000
export function Celebration({ p }: { p: MyProject }) {
  const [seen, close] = useOnce(`amplivo-no-ar-${p.id}`)
  // Só para publicações recentes: ninguém é surpreendido por um site que já está no ar há meses.
  const [recent] = useState(() => Boolean(p.published_at) && Date.now() - Date.parse(p.published_at!) < RECENT)
  return p.status === 'published' && p.published_url && recent && !seen ? <OnAir p={p} url={p.published_url} onClose={close} /> : null
}
function OnAir({ p, url, onClose }: { p: MyProject; url: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  const shot = p.files.find((f) => f.kind === 'preview')
  const address = url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return (
    <dialog ref={ref} aria-labelledby="no-ar" onCancel={(e) => { e.preventDefault(); onClose() }} className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-accent p-0 text-on-accent">
      <div className="relative isolate flex min-h-full flex-col items-center justify-center overflow-hidden px-5 py-16 text-center">
        <Bars className="-z-10" />
        <button type="button" onClick={onClose} aria-label="Fechar" className="absolute top-4 right-4 grid size-11 place-items-center rounded-full hover:bg-white/15"><X className="size-5" /></button>
        <h2 id="no-ar" className="display animate-rise text-[52px] sm:text-[92px]">Seu site está no ar.</h2>
        <p className="mt-4 text-lg break-all opacity-90">{address}</p>
        {shot && <div className="mt-9 w-full max-w-2xl animate-rise" style={{ animationDelay: '250ms' }}><BrowserFrame address={address}><Shot path={shot.storage_path} /></BrowserFrame></div>}
        <div className="mt-9"><ShareOptions url={url} /></div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 font-medium">
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">Abrir site<ArrowUpRight className="size-4" aria-hidden /></a>
          <button type="button" onClick={onClose} className="underline-offset-4 hover:underline">Ir para o painel</button>
        </div>
      </div>
    </dialog>
  )
}
function Shot({ path }: { path: string }) {
  const { data } = useImage(path)
  return <div className="aspect-[16/9] bg-surface">{data && <img src={data} alt="Tela do seu site" className="size-full object-cover object-top" />}</div>
}
