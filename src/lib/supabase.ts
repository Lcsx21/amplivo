import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Vai no código de medição colado nos sites dos clientes. A chave publicável não dá acesso a dados. */
export const apiConfig = { url: url ?? '', key: key ?? '' }
export const isConfigured = Boolean(url && key)
export const supabase = createClient(url ?? 'http://localhost', key ?? 'nao-configurado')

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme o seu e-mail antes de entrar. Enviamos um link para a sua caixa de entrada.',
  user_already_exists: 'Já existe uma conta com este e-mail. Entre ou recupere a senha.',
  email_exists: 'Já existe uma conta com este e-mail.',
  weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  over_email_send_rate_limit: 'Muitas tentativas seguidas. Aguarde alguns minutos.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Aguarde alguns minutos.',
  '23505': 'Já existe um registro com estes dados.',
  '23503': 'Este item está em uso e não pode ser excluído.',
  '23514': 'Algum campo está com um valor inválido. Confira e tente de novo.',
  '42501': 'Você não tem permissão para fazer isso.',
  PGRST303: 'Sua sessão expirou. Entre novamente.',
}

/** Traduz qualquer erro para uma frase que o usuário entenda. */
export function errorText(e: unknown): string {
  const err = e as { code?: string; message?: string }
  if (err?.code && MESSAGES[err.code]) return MESSAGES[err.code]
  // P0001: exceções escritas por nós no banco, já em português.
  if (err?.code === 'P0001' && err.message) return err.message
  if (e instanceof UserFacingError) return e.message
  if (/fetch|network/i.test(err?.message ?? '')) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.'
  if (/mime type/i.test(err?.message ?? '')) return 'Este tipo de arquivo não é aceito.'
  if (/maximum allowed size/i.test(err?.message ?? '')) return 'O arquivo é grande demais.'
  console.error(e)
  return 'Algo deu errado. Tente de novo em instantes.'
}

export class UserFacingError extends Error {}

/** Desembrulha { data, error } do Supabase, lançando o erro. */
export async function must<R extends { data: unknown; error: unknown }>(p: PromiseLike<R>): Promise<R['data']> {
  const { data, error } = await p
  if (error) throw error
  return data
}

export async function callFunction<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const detail = await (error.context as Response | undefined)?.json?.().catch(() => null)
    throw detail?.error ? new UserFacingError(detail.error) : error
  }
  return data as T
}

export const publicUrl = (path: string | null) =>
  path ? supabase.storage.from('public-assets').getPublicUrl(path).data.publicUrl : null

const extension = (name: string) => (name.match(/\.([a-z0-9]{1,8})$/i)?.[1] ?? 'bin').toLowerCase()

export async function uploadPublic(folder: string, file: File): Promise<string> {
  const path = `${folder}/${crypto.randomUUID()}.${extension(file.name)}`
  await must(supabase.storage.from('public-assets').upload(path, file))
  return path
}

export async function uploadProjectFile(o: {
  projectId: string; userId: string; file: File; kind?: string; requestId?: string; visible?: boolean
}) {
  const path = `${o.projectId}/${crypto.randomUUID()}.${extension(o.file.name)}`
  await must(supabase.storage.from('project-files').upload(path, o.file))
  const { error } = await supabase.from('project_files').insert({
    project_id: o.projectId, change_request_id: o.requestId ?? null, kind: o.kind ?? 'attachment',
    storage_path: path, name: o.file.name.slice(-255), size_bytes: o.file.size,
    visible_to_client: o.visible ?? true, uploaded_by: o.userId,
  })
  if (error) {
    await supabase.storage.from('project-files').remove([path])
    throw error
  }
}

export async function downloadProjectFile(f: { storage_path: string; name: string }) {
  const { signedUrl } = (await must(
    supabase.storage.from('project-files').createSignedUrl(f.storage_path, 60, { download: f.name }),
  ))!
  location.assign(signedUrl)
}

/** Como must(), para consultas com relações, em que o formato é declarado por quem chama. */
export const fetchAs = <T>(p: PromiseLike<{ data: unknown; error: unknown }>) => must(p) as Promise<T>
