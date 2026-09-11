'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import type { NotificationRow } from '@/types/database'
import { confirmWebContact } from '../actions'
import type { WebContactRequestSummary } from '../queries/web-contact-requests.client'
import { LinkWebContactLeadModal } from './link-web-contact-lead-modal'

/**
 * Acciones de la notificación `web_contact_assigned`: confirmar el contacto
 * (señal manual) o vincular la solicitud a un lead (señal por seguimiento,
 * se cierra sola con el primer `follow_up` vía `trg_follow_ups_web_contact`).
 * Ver `docs/web-publica.md#confirmación-del-contacto--sin-api-de-whatsapp`.
 */
export function WebContactActions({
  notification,
  summary,
  loaded,
  onConfirmed,
  onLinked,
}: {
  notification: NotificationRow
  summary: WebContactRequestSummary | undefined
  loaded: boolean
  onConfirmed: () => void
  onLinked: (leadId: string) => void
}) {
  const [linking, setLinking] = useState(false)
  const [pending, startTransition] = useTransition()

  if (notification.type !== 'web_contact_assigned') {
    return null
  }

  if (!loaded) {
    return null
  }

  if (!summary) {
    return (
      <p className="mt-1.5 text-xs text-(--color-ink-faint)">
        Reasignada a otro asesor
      </p>
    )
  }

  if (summary.status === 'contacted') {
    return (
      <span className="badge badge-pine mt-1.5 inline-block">Contactado</span>
    )
  }

  const refCode = summary.ref_code

  function handleConfirm() {
    startTransition(async () => {
      const res = await confirmWebContact(refCode)
      if (res.error) {
        toast.error(res.error)
        return
      }
      toast.success('Contacto confirmado')
      onConfirmed()
    })
  }

  return (
    <div className="mt-1.5 flex items-center gap-3">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          handleConfirm()
        }}
        disabled={pending}
        className="text-xs font-medium text-(--color-copper) hover:underline disabled:opacity-50"
      >
        Contacté
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setLinking(true)
        }}
        className="text-xs font-medium text-(--color-copper) hover:underline"
      >
        Vincular a lead
      </button>

      {linking && (
        <LinkWebContactLeadModal
          refCode={refCode}
          onClose={() => setLinking(false)}
          onLinked={onLinked}
        />
      )}
    </div>
  )
}
