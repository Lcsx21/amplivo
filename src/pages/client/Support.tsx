import { useQuery } from '@tanstack/react-query'
import { LifeBuoy, MessageCircle, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BackLink } from '../../components/Shell'
import { TicketThread } from '../../components/Shared'
import { Badge, Button, Card, Empty, ExternalButton, FormActions, Input, Load, Modal, PageHeader, Select, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle, useSettings } from '../../lib/context'
import { dateTime, whatsappLink } from '../../lib/format'
import { TICKET_CATEGORY, TICKET_STATUS } from '../../lib/labels'
import { fetchAs, must, supabase } from '../../lib/supabase'
import type { Ticket } from '../../lib/types'

export function Support() {
  usePageTitle('Suporte')
  const [creating, setCreating] = useState(false)
  const { run, busy } = useAction()
  const navigate = useNavigate()
  const wa = whatsappLink(useSettings().whatsapp)
  const q = useQuery({ queryKey: ['tickets'], queryFn: () => fetchAs<Ticket[]>(supabase.from('support_tickets').select('*').order('last_message_at', { ascending: false })) })
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    await run(async () => navigate(`/app/suporte/${await must(supabase.rpc('open_ticket', { p_subject: v.subject, p_category: v.category, p_body: v.body }))}`))
  }
  return (
    <>
      <PageHeader title="Suporte" description="Tire dúvidas e fale com a nossa equipe.">
        {wa && <ExternalButton icon={MessageCircle} href={wa}>WhatsApp</ExternalButton>}
        <Button icon={Plus} onClick={() => setCreating(true)}>Nova conversa</Button>
      </PageHeader>
      <Load query={q}>{(list) => (
        <Card>{list!.length ? (
          <ul className="divide-y divide-line">{list!.map((t) => (
            <li key={t.id}><Link to={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-surface">
              <span className="min-w-0"><span className="block font-medium">{t.subject}</span><span className="text-[13px] text-muted">{TICKET_CATEGORY[t.category]} · {dateTime(t.last_message_at)}</span></span>
              <Badge {...TICKET_STATUS[t.status]} />
            </Link></li>
          ))}</ul>
        ) : <Empty icon={LifeBuoy} title="Nenhuma conversa ainda">Abra uma conversa quando precisar. As respostas chegam aqui e nas suas notificações.</Empty>}</Card>
      )}</Load>
      {creating && (
        <Modal title="Nova conversa" onClose={() => setCreating(false)}>
          <form onSubmit={submit} className="space-y-4">
            <Input label="Assunto" name="subject" required minLength={3} maxLength={160} />
            <Select label="Tipo" name="category">{Object.entries(TICKET_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <Textarea label="Mensagem" name="body" required maxLength={5000} rows={6} />
            <FormActions busy={busy} submit="Enviar" onCancel={() => setCreating(false)} />
          </form>
        </Modal>
      )}
    </>
  )
}

export function SupportTicket() {
  usePageTitle('Suporte')
  return <><BackLink to="/app/suporte">Suporte</BackLink><TicketThread id={useParams().id!} admin={false} /></>
}
