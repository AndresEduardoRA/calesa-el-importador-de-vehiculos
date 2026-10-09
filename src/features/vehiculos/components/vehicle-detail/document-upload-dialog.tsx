'use client'

import { useId, useRef, useState } from 'react'
import { Loader2, Paperclip } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import {
  validateUploadExpiry,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'
import {
  DocumentExpiryFields,
  useDocumentExpiryDraft,
} from '@/features/logistica/components/shared/document-expiry-fields'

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
  const draft = useDocumentExpiryDraft(typeExpiry.validityDays)
  const [error, setError] = useState<string | null>(null)

  function submit() {
    if (!file) {
      setError('Elegí el archivo.')
      return
    }
    const invalid = validateUploadExpiry(draft.expiresOn, draft.issuedOn)
    if (invalid || !draft.expiresOn) {
      setError(invalid)
      return
    }
    onUpload({ file, expiresOn: draft.expiresOn, issuedOn: draft.issuedOn })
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

        <DocumentExpiryFields
          draft={draft}
          typeExpiry={typeExpiry}
          onEdit={() => setError(null)}
        />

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
