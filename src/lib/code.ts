const KEY = 'amplivo-codigo'
/** Guarda o código de um link ?cupom= ou ?indicacao= para usar na hora de assinar. */
export function captureCode(search: string) {
  const p = new URLSearchParams(search)
  const code = (p.get('indicacao') ?? p.get('cupom') ?? '').trim().toUpperCase()
  if (/^[A-Z0-9]{3,20}$/.test(code)) localStorage.setItem(KEY, code)
}
export const savedCode = () => localStorage.getItem(KEY) ?? ''
export const forgetCode = () => localStorage.removeItem(KEY)
export const keepCode = (code: string) => (code ? localStorage.setItem(KEY, code) : forgetCode())
