import type { InvoiceStatus, LeadStatus, Method, OrderStatus, PaymentStatus, ProjectStatus, RequestStatus, SubscriptionStatus, TicketCategory, TicketStatus } from './types'

export type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
type Map<K extends string> = Record<K, { label: string; tone: Tone }>

export const PROJECT_STATUS: Map<ProjectStatus> = {
  awaiting_briefing: { label: 'Aguardando briefing', tone: 'warn' },
  briefing_received: { label: 'Briefing recebido', tone: 'neutral' },
  in_development: { label: 'Em desenvolvimento', tone: 'accent' },
  in_review: { label: 'Em revisão', tone: 'accent' },
  awaiting_approval: { label: 'Aguardando aprovação', tone: 'warn' },
  published: { label: 'Publicado', tone: 'good' },
}
export const PROJECT_STEPS = Object.keys(PROJECT_STATUS) as ProjectStatus[]

export const SUBSCRIPTION_STATUS: Map<SubscriptionStatus> = {
  pending: { label: 'Aguardando pagamento', tone: 'warn' },
  active: { label: 'Ativa', tone: 'good' },
  past_due: { label: 'Em atraso', tone: 'bad' },
  suspended: { label: 'Suspensa', tone: 'neutral' },
  cancelled: { label: 'Cancelada', tone: 'neutral' },
}
export const INVOICE_STATUS: Map<InvoiceStatus> = {
  open: { label: 'Em aberto', tone: 'warn' },
  overdue: { label: 'Em atraso', tone: 'bad' },
  paid: { label: 'Paga', tone: 'good' },
  void: { label: 'Cancelada', tone: 'neutral' },
  refunded: { label: 'Devolvida', tone: 'neutral' },
}
export const PAYMENT_STATUS: Map<PaymentStatus> = {
  pending: { label: 'Pendente', tone: 'warn' },
  approved: { label: 'Aprovado', tone: 'good' },
  rejected: { label: 'Recusado', tone: 'bad' },
  refunded: { label: 'Devolvido', tone: 'neutral' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
}
export const REQUEST_STATUS: Map<RequestStatus> = {
  open: { label: 'Recebida', tone: 'warn' },
  in_progress: { label: 'Em andamento', tone: 'accent' },
  done: { label: 'Concluída', tone: 'good' },
  declined: { label: 'Não atendida', tone: 'neutral' },
}
export const TICKET_STATUS: Map<TicketStatus> = {
  open: { label: 'Aguardando resposta', tone: 'warn' },
  answered: { label: 'Respondido', tone: 'good' },
  closed: { label: 'Encerrado', tone: 'neutral' },
}
export const TICKET_CATEGORY: Record<TicketCategory, string> = {
  question: 'Dúvida', request: 'Solicitação', billing: 'Financeiro', technical: 'Problema técnico',
}
export const METHOD: Record<Method, string> = { card: 'Cartão de crédito', pix: 'Pix', manual: 'Manual' }
export const FILE_KIND = { logo: 'Logotipo', photo: 'Fotografias', material: 'Textos e materiais', attachment: 'Anexos' } as const
export const LEAD_STATUS: Map<LeadStatus> = {
  new: { label: 'Novo', tone: 'warn' },
  contacted: { label: 'Em conversa', tone: 'accent' },
  won: { label: 'Virou cliente', tone: 'good' },
  lost: { label: 'Não fechou', tone: 'neutral' },
}
export const ORDER_STATUS: Map<OrderStatus> = {
  awaiting_payment: { label: 'Aguardando pagamento', tone: 'warn' },
  paid: { label: 'Pago, a iniciar', tone: 'accent' },
  in_progress: { label: 'Em andamento', tone: 'accent' },
  done: { label: 'Concluído', tone: 'good' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
}
