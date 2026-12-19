import { Download } from 'lucide-react'
import { useState } from 'react'
import { dateTime } from '../lib/format'
import type { Acceptance } from '../lib/types'
import { Button, Details, Modal } from './ui'

export const ContractText = ({ text }: { text: string }) => (
  <div tabIndex={0} className="max-h-[50vh] overflow-y-auto rounded-md border border-line bg-surface p-5 leading-relaxed whitespace-pre-line text-body">{text}</div>
)

function download(a: Acceptance) {
  const proof = [`Aceito por: ${a.signer_name} (${a.signer_email})`, a.signer_document && `CPF ou CNPJ: ${a.signer_document}`, `Data e hora: ${dateTime(a.accepted_at)}`,
    `Contratação: ${a.summary}`, a.ip && `Endereço IP: ${a.ip}`, `SHA-256 do texto: ${a.sha256}`].filter(Boolean).join('\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', a.body, '\n\n----------\n', proof], { type: 'text/plain;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: 'contrato-aceito.txt' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Aceites registrados, com o texto exato que foi aceito. */
export function Acceptances({ list }: { list: Acceptance[] }) {
  const [open, setOpen] = useState<Acceptance | null>(null)
  return (
    <>
      <ul className="divide-y divide-line">{[...list].sort((a, b) => b.accepted_at.localeCompare(a.accepted_at)).map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div><p className="font-medium">Aceito em {dateTime(a.accepted_at)}</p><p className="text-[13px] text-muted">{a.summary}</p></div>
          <Button size="sm" variant="secondary" onClick={() => setOpen(a)}>Ver contrato</Button>
        </li>
      ))}</ul>
      {open && (
        <Modal wide title="Contrato aceito" onClose={() => setOpen(null)}>
          <div className="space-y-5">
            <ContractText text={open.body} />
            <Details rows={[
              ['Aceito por', `${open.signer_name} (${open.signer_email})`], ['CPF ou CNPJ', open.signer_document], ['Data e hora', dateTime(open.accepted_at)],
              ['Contratação', open.summary], ['Endereço IP', open.ip], ['Código do documento (SHA-256)', <span key="h" className="text-xs break-all">{open.sha256}</span>],
            ]} />
            <div className="flex justify-end"><Button variant="secondary" icon={Download} onClick={() => download(open)}>Baixar</Button></div>
          </div>
        </Modal>
      )}
    </>
  )
}
