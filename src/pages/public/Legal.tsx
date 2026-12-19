import { usePageTitle, useSettings } from '../../lib/context'
import { PublicLayout } from './PublicLayout'

export default function Legal({ kind }: { kind: 'terms' | 'privacy' | 'contract' }) {
  const title = { terms: 'Termos de serviço', privacy: 'Política de privacidade', contract: 'Contrato de prestação de serviços' }[kind]
  usePageTitle(title)
  const text = useSettings()[kind]
  return (
    <PublicLayout>
      <article className="mx-auto min-h-[60vh] max-w-3xl px-5 py-20">
        <h1 className="text-4xl">{title}</h1>
        <div className="mt-8 leading-relaxed whitespace-pre-line text-body">{text || 'Este documento ainda não foi publicado. Para dúvidas, fale com a nossa equipe.'}</div>
      </article>
    </PublicLayout>
  )
}
