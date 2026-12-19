import { Menu, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink, Logo, ThemeToggle } from '../../components/ui'
import { useAuth, useSettings } from '../../lib/context'
import { whatsappLink } from '../../lib/format'

export function PublicLayout({ children, hasPortfolio }: { children: ReactNode; hasPortfolio?: boolean }) {
  const [open, setOpen] = useState(false)
  const { profile } = useAuth()
  const s = useSettings()
  const links = [['Início', '/#inicio'], ['Serviços', '/#servicos'], ['Como funciona', '/#como-funciona'], ['Planos', '/#planos'],
    ...(hasPortfolio ? [['Portfólio', '/#portfolio']] : []), ['FAQ', '/#faq'], ['Orçamento', '/#orcamento']]
  const actions = profile
    ? <ButtonLink to={profile.role === 'admin' ? '/admin' : '/app'} variant="dark">Abrir meu painel</ButtonLink>
    : <><ButtonLink to="/entrar" variant="ghost">Entrar</ButtonLink><ButtonLink to="/#planos" onClick={() => setOpen(false)}>Assinar um plano</ButtonLink></>
  const socials = ([['Instagram', s.instagram_url], ['Facebook', s.facebook_url], ['LinkedIn', s.linkedin_url], ['YouTube', s.youtube_url]] as const).filter(([, u]) => u)
  const wa = whatsappLink(s.whatsapp)

  return (
    <div className="min-h-dvh">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-card focus:p-3">Pular para o conteúdo</a>
      <header className="sticky top-0 z-40 bg-page/94 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-6 px-5">
          <Logo />
          <nav aria-label="Principal" className="hidden gap-6 text-sm font-medium text-body lg:flex">
            {links.map(([l, h]) => <Link key={h} to={h} className="hover:text-ink">{l}</Link>)}
          </nav>
          <div className="flex items-center gap-1"><ThemeToggle /><div className="hidden gap-1 lg:flex">{actions}</div>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Fechar menu' : 'Abrir menu'} className="-mr-2 grid size-11 place-items-center lg:hidden">{open ? <X className="size-5" /> : <Menu className="size-5" />}</button></div>
        </div>
        {open && (
          <div className="border-t border-line bg-page px-5 pb-6 lg:hidden">
            <nav aria-label="Principal" className="divide-y divide-line">
              {links.map(([l, h]) => <Link key={h} to={h} onClick={() => setOpen(false)} className="block py-3.5 font-medium">{l}</Link>)}
            </nav>
            <div className="mt-4 grid gap-2">{actions}</div>
          </div>
        )}
      </header>
      <main id="conteudo">{children}</main>
      <footer>
        <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-14 sm:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-body">Sites, landing pages e páginas de vendas por assinatura.</p>
          </div>
          <div className="space-y-2 text-sm text-body">
            <p className="font-medium text-ink">Contato</p>
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="block hover:text-ink">WhatsApp</a>}
            {s.contact_email && <a href={`mailto:${s.contact_email}`} className="block break-all hover:text-ink">{s.contact_email}</a>}
            {socials.map(([n, u]) => <a key={n} href={u!} target="_blank" rel="noreferrer" className="block hover:text-ink">{n}</a>)}
            {!wa && !s.contact_email && !socials.length && <Link to="/entrar" className="block hover:text-ink">Suporte pelo painel</Link>}
          </div>
          <div className="space-y-2 text-sm text-body">
            <p className="font-medium text-ink">Legal</p>
            <Link to="/termos" className="block hover:text-ink">Termos de serviço</Link>
            <Link to="/privacidade" className="block hover:text-ink">Política de privacidade</Link>
            {s.contract && <Link to="/contrato" className="block hover:text-ink">Contrato</Link>}
          </div>
        </div>
        <div className="border-t border-line"><p className="mx-auto max-w-[1200px] px-5 py-5 text-[13px] text-muted">
          © {new Date().getFullYear()} {[s.legal_name || s.platform_name, s.legal_document, s.legal_address].filter(Boolean).join(' · ')}
        </p></div>
      </footer>
    </div>
  )
}
