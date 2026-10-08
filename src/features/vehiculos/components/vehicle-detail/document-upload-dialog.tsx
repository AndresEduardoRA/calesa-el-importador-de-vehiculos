'use client'

import { useId, useRef, useState } from 'react'
import { Loader2, Paperclip } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  suggestedExpiry,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'

/**
 * Subir un documento de un tipo que VENCE (paso 5 de «chapería, llegadas y vencimientos»): «Vence el»
 * es obligatorio y viene prellenado con la vigencia sugerida del tipo, desde «Emitido el» o, si no se
 * carga, desde hoy en La Paz. Si se corrige a mano, cambiar la emisión ya no la pisa.
 *
 * Lo abren los botones de un gesto del cajón (Subir / Reemplazar del checklist, el paso guiado: el
 * archivo ya viene elegido) y «Renovar» (sin archivo: se elige acá). Un tipo que no vence no pasa por
 * acá: sube con un gesto, como siempre.
 */
export function DocumentUploadDialog({
  title,
  documentTypeName,
  typeExpiry,
  initialFile,
  accept,
  busy,
  onCancel,
  onUpload,
}: {
  title: string
  documentTypeName: string
  typeExpiry: DocumentTypeExpiry
  /** El archivo que ya se eligió con el botón de un gesto. Sin él, se elige acá. */
  initialFile: File | null
  accept?: string
  busy: boolean
  onCancel: () => void
  onUpload: (choice: {
    file: File
    expiresOn: string
    issuedOn: string | null
  }) => void
}) {
  const fileId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(initialFile)
  const [issuedOn, setIssuedOn] = useState<string | null>(null)
  const [expiresOn, setExpiresOn] = useState<string | null>(() =>
    suggestedExpiry(null, typeExpiry.validityDays),
  )
  const [expiryTouched, setExpiryTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function changeIssued(next: string | null) {
    setIssuedOn(next)
    if (!expiryTouched) {
      setExpiresOn(suggestedExpiry(next, typeExpiry.validityDays))
    }
    setError(null)
  }

  function submit() {
    if (!file) {
      setError('Elegí el archivo.')
      return
    }
    if (!expiresOn) {
      setError('Cargá la fecha de vencimiento: este tipo de documento vence.')
      return
    }
    if (issuedOn && expiresOn < issuedOn) {
      setError('El vencimiento no puede ser anterior a la fecha de emisión.')
      return
    }
    onUpload({ file, expiresOn, issuedOn })
  }

  return (
    <Modal open onClose={onCancel} title={title} size="sm">
      <div className="space-y-4">
        <p className="m-0 text-sm font-medium">{documentTypeName}</p>

        <div>
          <label htmlFor={fileId} className="label">
            Archivo
          </label>
          <input
            ref={fileRef}
            id={fileId}
            type="file"
            {...(accept ? { accept } : {})}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null)
              setError(null)
            }}
            className="sr-only"
            tabIndex={-1}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="btn btn-ghost btn-sm"
            >
              <Paperclip size={13} aria-hidden />{' '}
              {file ? 'Cambiar archivo' : 'Elegir archivo'}
            </button>
            {file && (
              <span className="min-w-0 break-words text-[13px] text-(--color-ink-soft)">
                {file.name}
              </span>
            )}
          </div>
        </div>

        <Field label="Emitido el (opcional)">
          <DateTimePicker
            mode="date"
            value={parseDateOnly(issuedOn)}
            onChange={(d) => changeIssued(d ? serializeDateOnly(d) : null)}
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
            value={parseDateOnly(expiresOn)}
            onChange={(d) => {
              setExpiresOn(d ? serializeDateOnly(d) : null)
              setExpiryTouched(true)
              setError(null)
            }}
            placeholder="Elegí la fecha"
          />
        </Field>

        {error && (
          <p role="alert" className="m-0 text-[12.5px] text-(--color-rust-ink)">
            {error}
          </p>
        )}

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
            disabled={busy}
            onClick={submit}
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Subir
          </button>
        </div>
      </div>
    </Modal>
  )
}
