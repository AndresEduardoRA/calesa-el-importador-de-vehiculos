'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import { isDocumentInForce } from '@/features/logistica/lib/document-expiry'

/**
 * «Corregir vencimiento» de un documento aprobado (o «Cargar vencimiento», si no tenía). Paso 4 de
 * «chapería, llegadas y vencimientos»: el cambio lo audita la base con la fecha de antes y la de
 * después, y NO lo frena la permanencia de fase (H2, decisión D12: corregir es revisar). Por eso el
 * diálogo avisa lo que puede pasar con una fecha en el pasado en vez de impedirla.
 */
export function DocumentExpiryDialog({
  document,
  busy,
  onCancel,
  onSave,
}: {
  document: {
    document_type_name: string
    filename: string | null
    expires_on: string | null
  }
  busy: boolean
  onCancel: () => void
  onSave: (expiresOn: string | null) => void
}) {
  const [expiry, setExpiry] = useState<Date | null>(
    parseDateOnly(document.expires_on),
  )
  const expiresOn = expiry ? serializeDateOnly(expiry) : null
  const unchanged = expiresOn === document.expires_on

  return (
    <Modal
      open
      onClose={onCancel}
      title={
        document.expires_on ? 'Corregir vencimiento' : 'Cargar vencimiento'
      }
      size="sm"
    >
      <div className="space-y-4">
        <p className="m-0 text-sm">
          <span className="font-medium">{document.document_type_name}</span>
          {document.filename && (
            <span className="break-words text-(--color-ink-soft)">
              {' '}
              · {document.filename}
            </span>
          )}
        </p>
        <Field
          label="Vence el"
          hint="Vale todo ese día en hora de La Paz. Vacío = sin vencimiento."
        >
          <DateTimePicker
            mode="date"
            value={expiry}
            onChange={setExpiry}
            placeholder="Sin vencimiento"
          />
        </Field>
        <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-soft)">
          {!isDocumentInForce(expiresOn)
            ? 'Con esta fecha queda vencido: deja de contar para pasar de fase y, si la fase actual lo pide, el vehículo queda fuera de regla (no se mueve). '
            : ''}
          El cambio queda en la bitácora con la fecha de antes y la de después.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-copper btn-sm"
            disabled={busy || unchanged}
            onClick={() => onSave(expiresOn)}
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Guardar
          </button>
        </div>
      </div>
    </Modal>
  )
}
