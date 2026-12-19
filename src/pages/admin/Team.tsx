import { useQuery } from '@tanstack/react-query'
import { Plus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar, Badge, Button, Card, Checkbox, Confirm, Empty, FormActions, Input, Load, Modal, PageHeader, Textarea, formValues } from '../../components/ui'
import { useAction, usePageTitle } from '../../lib/context'
import { fetchAs, must, publicUrl, supabase, uploadPublic } from '../../lib/supabase'
import type { TeamMember } from '../../lib/types'
import { Order } from './Catalog'

/** As pessoas que aparecem no site. Sem ninguém publicado, a seção não existe. */
export function TeamAdmin() {
  usePageTitle('Equipe')
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null)
  const [deleting, setDeleting] = useState<TeamMember | null>(null)
  const { run, busy } = useAction()
  const q = useQuery({ queryKey: ['team', 'all'], queryFn: () => fetchAs<TeamMember[]>(supabase.from('team_members').select('*').order('sort_order')) })
  return (
    <>
      <PageHeader title="Equipe" description="Quem cuida dos sites. Rosto e nome passam mais confiança que qualquer texto."><Button icon={Plus} onClick={() => setEditing('new')}>Nova pessoa</Button></PageHeader>
      <Load query={q}>{(list) => list!.length ? (
        <ul className="space-y-3">{list!.map((m, i) => (
          <li key={m.id}><Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-5">
            {m.photo_path ? <img src={publicUrl(m.photo_path)!} alt="" className="size-14 rounded-md object-cover" /> : <Avatar name={m.name} className="size-14! text-sm!" />}
            <div className="min-w-52 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{m.name}<Badge {...(m.published ? { label: 'Publicado', tone: 'good' } : { label: 'Rascunho', tone: 'neutral' })} /></p>
              <p className="text-[13px] text-muted">{m.role}</p>
            </div>
            <div className="flex items-center gap-1"><Order table="team_members" list={list!} index={i} name={m.name} />
              <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(m)}>Excluir</Button></div>
          </Card></li>
        ))}</ul>
      ) : <Card><Empty icon={Users} title="Ninguém cadastrado ainda">Comece por você: uma foto clara, o nome e uma frase sobre como trabalha. Enquanto estiver vazio, a seção fica escondida no site.</Empty></Card>}</Load>
      {editing && <MemberForm item={editing === 'new' ? undefined : editing} order={(q.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Excluir ${deleting.name}`} action="Excluir" busy={busy} onClose={() => setDeleting(null)}
          onConfirm={async () => { if (await run(async () => {
            await must(supabase.from('team_members').delete().eq('id', deleting.id))
            if (deleting.photo_path) await supabase.storage.from('public-assets').remove([deleting.photo_path])
          }, 'Pessoa excluída.')) setDeleting(null) }}>A pessoa sai do site e a foto é apagada.</Confirm>
      )}
    </>
  )
}

function MemberForm({ item, order, onClose }: { item?: TeamMember; order: number; onClose: () => void }) {
  const { run, busy } = useAction()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const photo = new FormData(e.currentTarget).get('photo') as File
    const ok = await run(async () => {
      const photo_path = v.remove_photo === 'on' ? null : photo.size ? await uploadPublic('equipe', photo) : item?.photo_path ?? null
      const row = { name: v.name, role: v.role, bio: v.bio, published: v.published === 'on', photo_path }
      await must(item ? supabase.from('team_members').update(row).eq('id', item.id) : supabase.from('team_members').insert({ ...row, sort_order: order }))
      if (item?.photo_path && item.photo_path !== photo_path) await supabase.storage.from('public-assets').remove([item.photo_path])
    }, 'Equipe salva.')
    if (ok) onClose()
  }
  return (
    <Modal title={item ? 'Editar pessoa' : 'Nova pessoa'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome" name="name" required maxLength={120} defaultValue={item?.name} />
        <Input label="O que faz" name="role" maxLength={120} placeholder="Ex.: Design e atendimento" defaultValue={item?.role} optional />
        <Textarea label="Uma frase da pessoa" name="bio" maxLength={300} rows={3} defaultValue={item?.bio} optional hint="Em primeira pessoa, como ela falaria com um cliente." />
        <Input label="Foto" name="photo" type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="py-1.5 text-sm" optional hint="Na vertical, com luz natural e fundo simples. Até 5 MB." />
        {item?.photo_path && <Checkbox name="remove_photo" label="Remover a foto atual" />}
        <Checkbox name="published" defaultChecked={item?.published} label="Publicar no site" hint="Confirme que a pessoa autorizou." />
        <FormActions busy={busy} submit="Salvar" onCancel={onClose} />
      </form>
    </Modal>
  )
}
