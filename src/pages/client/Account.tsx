import type { FormEvent } from 'react'
import { Input, PageHeader, Panel, FormActions, formValues } from '../../components/ui'
import { useAction, useAuth, usePageTitle } from '../../lib/context'
import { must, supabase } from '../../lib/supabase'

/** Usada pelo cliente e pelo admin (que não tem dados de empresa). */
export default function Account() {
  usePageTitle('Minha conta')
  const { profile, client } = useAuth()
  const { run, busy } = useAction()
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    void run(() => must(supabase.rpc('update_my_account', { p_name: v.name, p_phone: v.phone, p_company: v.company ?? '', p_document: v.document ?? '' })), 'Dados salvos.')
  }
  const changePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const password = String(new FormData(form).get('password'))
    if (await run(() => must(supabase.auth.updateUser({ password })), 'Senha alterada.')) form.reset()
  }
  return (
    <>
      <PageHeader title="Minha conta" />
      <div className="max-w-2xl space-y-6">
        <Panel title="Seus dados">
          <form onSubmit={save} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="Nome completo" name="name" required maxLength={120} autoComplete="name" defaultValue={client?.name ?? profile?.full_name} />
              <Input label="WhatsApp" name="phone" type="tel" maxLength={30} autoComplete="tel" defaultValue={(client ?? profile)?.phone ?? ''} />
              {client && <>
                <Input label="Empresa" name="company" maxLength={160} autoComplete="organization" defaultValue={client.company ?? ''} optional />
                <Input label="CPF ou CNPJ" name="document" maxLength={20} inputMode="numeric" defaultValue={client.document ?? ''} optional hint="Usado para identificar seus pagamentos." />
              </>}
              <Input label="E-mail" value={profile?.email ?? ''} readOnly disabled wrapClass="sm:col-span-2" hint="Para trocar o e-mail, fale com o suporte." />
            </div>
            <FormActions busy={busy} submit="Salvar" />
          </form>
        </Panel>
        <Panel title="Senha">
          <form onSubmit={changePassword} className="space-y-5">
            <Input label="Nova senha" name="password" type="password" minLength={8} required autoComplete="new-password" hint="Pelo menos 8 caracteres." />
            <FormActions busy={busy} submit="Alterar senha" />
          </form>
        </Panel>
      </div>
    </>
  )
}
