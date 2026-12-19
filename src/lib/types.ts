export type Role = 'client' | 'admin'
export type Cycle = 'monthly' | 'yearly'
export type Method = 'card' | 'pix' | 'manual'
export type SubscriptionStatus = 'pending' | 'active' | 'past_due' | 'suspended' | 'cancelled'
export type ProjectStatus =
  'awaiting_briefing' | 'briefing_received' | 'in_development' | 'in_review' | 'awaiting_approval' | 'published'
export type InvoiceStatus = 'open' | 'overdue' | 'paid' | 'void' | 'refunded'
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'refunded' | 'cancelled'
export type RequestStatus = 'open' | 'in_progress' | 'done' | 'declined'
export type TicketStatus = 'open' | 'answered' | 'closed'
export type TicketCategory = 'question' | 'request' | 'billing' | 'technical'

export interface Profile { id: string; role: Role; email: string; full_name: string; phone: string | null }
export interface Client {
  id: string; profile_id: string | null; name: string; company: string | null; email: string
  phone: string | null; document: string | null; status: 'active' | 'suspended'; created_at: string
  referral_code: string; credit_cents: number
}
export interface Plan {
  id: string; name: string; description: string; price_monthly_cents: number | null; price_yearly_cents: number | null
  features: string[]; conditions: string; highlighted: boolean; active: boolean; sort_order: number
  monthly_requests: number | null
}
export interface Subscription {
  id: string; client_id: string; plan_id: string; status: SubscriptionStatus; cycle: Cycle; method: Method
  list_price_cents: number; discount_cents: number; amount_cents: number; started_at: string | null
  next_billing_at: string | null; cancel_requested_at: string | null; cancel_reason: string | null
  cancelled_at: string | null; gateway_subscription_id: string | null; gateway_pending_id: string | null; created_at: string
}
export interface Invoice {
  id: string; number: number; client_id: string; subscription_id: string | null; description: string
  amount_cents: number; status: InvoiceStatus; due_date: string; paid_at: string | null; created_at: string
  discount_cents: number; credit_cents: number
}
export interface Payment {
  id: string; invoice_id: string | null; client_id: string; amount_cents: number; method: Method
  status: PaymentStatus; gateway: string; paid_at: string | null; created_at: string
}
export interface Project {
  id: string; client_id: string; subscription_id: string | null; name: string; status: ProjectStatus
  due_date: string | null; preview_url: string | null; published_url: string | null; domain: string | null
  domain_status: string | null; hosting_status: string | null; approved_at: string | null
  published_at: string | null; created_at: string; tracking_key: string; domain_expires_on: string | null
  site_status: 'up' | 'down' | null; site_checked_at: string | null; site_down_since: string | null; site_error: string | null
}
export interface Proposal {
  id: string; token: string; lead_id: string | null; name: string; email: string; phone: string | null; title: string; message: string
  plan_id: string; cycle: Cycle; price_cents: number; valid_until: string; status: 'open' | 'accepted' | 'cancelled'
  sent_at: string | null; viewed_at: string | null; accepted_at: string | null; client_id: string | null; subscription_id: string | null; created_at: string
}
export interface PublicProposal {
  title: string; name: string; message: string; plan_id: string; plan_name: string; plan_description: string; features: string[]
  conditions: string; cycle: Cycle; price_cents: number; valid_until: string; state: 'open' | 'accepted' | 'expired' | 'cancelled'
}
export interface Briefing {
  project_id: string; status: 'draft' | 'submitted'; contact_name: string; company: string; segment: string
  about: string; offerings: string; colors: string; visual_style: string; reference_sites: string; whatsapp: string
  instagram: string; email: string; address: string; content_notes: string; extra: string; submitted_at: string | null
}
export interface ProjectUpdate { id: string; project_id: string; title: string; body: string; created_at: string }
export interface ProjectFile {
  id: string; project_id: string; change_request_id: string | null; kind: 'logo' | 'photo' | 'material' | 'attachment' | 'preview'
  storage_path: string; name: string; size_bytes: number; visible_to_client: boolean; uploaded_by: string | null; created_at: string
}
export interface ChangeRequest {
  id: string; project_id: string; title: string; description: string; status: RequestStatus
  admin_response: string | null; created_at: string; resolved_at: string | null
}
export interface PortfolioItem {
  id: string; title: string; client_name: string; category: string; image_path: string | null
  description: string; url: string | null; published: boolean; sort_order: number
  before_path: string | null; challenge: string; solution: string; result: string; gallery: string[]
}
export interface Ticket {
  id: string; client_id: string; subject: string; category: TicketCategory; status: TicketStatus
  last_message_at: string; created_at: string
}
export interface Notification { id: string; type: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }
export interface Settings {
  platform_name: string; logo_path: string | null; accent_color: string; second_color: string; hero_title: string; hero_text: string
  instagram_url: string | null; facebook_url: string | null; linkedin_url: string | null; youtube_url: string | null
  whatsapp: string | null; contact_email: string | null; legal_name: string | null; legal_document: string | null; legal_address: string | null
  card_enabled: boolean; pix_enabled: boolean; invoice_lead_days: number; reminder_days: number; grace_days: number
  email_enabled: boolean; whatsapp_enabled: boolean; terms: string; privacy: string
  contract: string; contract_version: string; referral_reward_cents: number | null; referral_discount_percent: number | null
  plan_comparison: ComparisonRow[]; chat_enabled: boolean; chat_hours: string
  chat_greeting: string; chat_away_text: string; chat_quick: QuickAnswer[]
}
/** Uma linha da tabela que compara os planos. values: id do plano → texto da célula. */
export interface ComparisonRow { label: string; values: Record<string, string> }
export interface PixCharge { invoice_id: string; code: string; image: string; amount_cents: number; expires_at: string | null }
export type LeadStatus = 'new' | 'contacted' | 'won' | 'lost'
export interface Lead {
  id: string; name: string; email: string; phone: string | null; company: string | null; interest: string
  message: string; status: LeadStatus; notes: string; client_id: string | null; created_at: string
}
export interface Testimonial {
  id: string; client_name: string; role: string; company: string; quote: string; photo_path: string | null; published: boolean; sort_order: number
}
export interface TeamMember { id: string; name: string; role: string; bio: string; photo_path: string | null; published: boolean; sort_order: number }
export interface ChatMessage { id: number; from_admin: boolean; auto?: boolean; body: string; created_at: string }
export interface QuickAnswer { q: string; a: string }
export interface LiveChatRow {
  id: string; client_id: string | null; name: string; email: string; page: string; status: 'open' | 'closed'
  last_message_at: string; last_from_admin: boolean; visitor_online_at: string; visitor_read_at: string
  visitor_typing_at: string | null; admin_read_at: string | null; created_at: string
}
export interface Coupon {
  id: string; code: string; kind: 'percent' | 'fixed'; value: number; duration: 'first' | 'always'
  active: boolean; expires_at: string | null; max_uses: number | null
}
export interface Addon { id: string; name: string; description: string; price_cents: number; active: boolean; sort_order: number }
export type OrderStatus = 'awaiting_payment' | 'paid' | 'in_progress' | 'done' | 'cancelled'
export interface AddonOrder {
  id: string; client_id: string; invoice_id: string; name: string; amount_cents: number; note: string; status: OrderStatus; created_at: string
}
export interface PreviewComment {
  id: string; project_id: string; file_id: string; x: number; y: number; body: string; author_id: string | null
  from_admin: boolean; resolved_at: string | null; created_at: string
}
export interface Task {
  id: string; project_id: string; title: string; assignee: string; due_date: string | null; done_at: string | null; sort_order: number
}
export interface Acceptance {
  id: string; version: string; sha256: string; body: string; summary: string; signer_name: string; signer_email: string
  signer_document: string | null; ip: string | null; accepted_at: string
}
