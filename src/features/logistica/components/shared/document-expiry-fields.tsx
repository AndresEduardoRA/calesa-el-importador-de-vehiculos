'use client'

import { useState } from 'react'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  suggestedExpiry,
  type DocumentTypeExpiry,
} from '../../lib/document-expiry'

export interface DocumentExpiryDraft {
  issuedOn: string | null
  expiresOn: string | null
  changeIssued: (next: string | null) => void
  changeExpires: (next: string | null) => void
  /** Vuelve a la vigencia sugerida de otro tipo (o del mismo, tras subir). Conserva «Emitido el». */
  reset: (validityDays: number | null, keepIssued?: boolean) => void
}

/**
 * El estado de «Emitido el» / «Vence el» al subir un documento de un tipo que vence (paso 5): «Vence
 * el» arranca con la vigencia sugerida del tipo, contada desde la emisión o, sin emisión, desde hoy
 * en La Paz. Mientras nadie la corrija a mano, cambiar la emisión la recalcula; corregida a mano, ya
 * no la pisa. Lo comparten la subida individual (vehiculos) y la común de embarque y declaración.
 */
export function useDocumentExpiryDraft(
  validityDays: number | null,
): DocumentExpiryDraft {
  const [issuedOn, setIssuedOn] = useState<string | null>(null)
  const [expiresOn, setExpiresOn] = useState<string | null>(() =>
    suggestedExpiry(null, validityDays),
  )
  const [touched, setTouched] = useState(false)
  const [days, setDays] = useState(validityDays)

  return {
    issuedOn,
    expiresOn,
    changeIssued(next) {
      setIssuedOn(next)
      if (!touched) {
        setExpiresOn(suggestedExpiry(next, days))
      }
    },
    changeExpires(next) {
      setExpiresOn(next)
      setTouched(true)
    },
    reset(nextDays, keepIssued = true) {
      const issued = keepIssued ? issuedOn : null
      if (!keepIssued) {
        setIssuedOn(null)
      }
      setDays(nextDays)
      setTouched(false)
      setExpiresOn(suggestedExpiry(issued, nextDays))
    },
  }
}

/**
 * Los dos campos de fecha de una subida de un tipo que vence. Presentacional: el estado es del
 * `useDocumentExpiryDraft` de quien lo usa, que también valida con `validateUploadExpiry`.
 */
export function DocumentExpiryFields({
  draft,
  typeExpiry,
  onEdit,
}: {
  draft: DocumentExpiryDraft
  typeExpiry: DocumentTypeExpiry
  /** Para que quien muestra un error lo limpie al tocar una fecha. */
  onEdit?: () => void
}) {
  return (
    <>
      <Field label="Emitido el (opcional)">
        <DateTimePicker
          mode="date"
          value={parseDateOnly(draft.issuedOn)}
          onChange={(d) => {
            draft.changeIssued(d ? serializeDateOnly(d) : null)
            onEdit?.()
          }}
          placeholder="Sin fecha de emisión"
        />
      </Field>

      <Field
        label="Vence el *"
        hint={
          typeExpiry.validityDays != null
            ? `Sugerida: ${typeExpiry.validityDays} días desde la emisión (o desde hoy, sin emisión). Vale todo ese día en hora de La Paz.`
            : 'Este tipo vence: cargá la fecha del papel. Vale todo ese día en hora de La Paz.'
        }
      >
        <DateTimePicker
          mode="date"
          value={parseDateOnly(draft.expiresOn)}
          onChange={(d) => {
            draft.changeExpires(d ? serializeDateOnly(d) : null)
            onEdit?.()
          }}
          placeholder="Elegí la fecha"
        />
      </Field>
    </>
  )
}
