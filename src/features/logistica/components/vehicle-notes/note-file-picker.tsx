'use client'

import { useId, useRef } from 'react'
import { Paperclip, X } from 'lucide-react'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import { validateVehicleDocumentFile } from '@/features/vehiculos/queries/vehicle-documents.client'
import { documentTypeExpiry, suggestedExpiry } from '../../lib/document-expiry'
import {
  NOTE_FILE_ACCEPT,
  type PendingNoteFile,
} from '../../lib/vehicle-note-view'

export interface NoteDocumentTypeOption {
  id: string
  name: string
  /** Paso 5: si el tipo vence (las columnas del catálogo). Sin ellas, no vence. */
  expiry_mode?: string | null
  default_validity_days?: number | null
  expiry_warn_days?: number | null
}

function typeExpiryOf(t: NoteDocumentTypeOption | undefined) {
  return t
    ? documentTypeExpiry({
        expiry_mode: t.expiry_mode ?? null,
        default_validity_days: t.default_validity_days ?? null,
        expiry_warn_days: t.expiry_warn_days ?? null,
      })
    : null
}

/**
 * Los archivos que va a llevar una nota, todavía sin subir: el botón «Adjuntar archivo» y,
 * por cada elegido, su nombre, su TIPO de documento (se elige archivo por archivo: cada uno
 * es un documento del vehículo y aparece también en *Documentos*), su «Vence el» opcional
 * (paso 4: vale todo ese día en La Paz) y quitarlo. Presentacional: el estado de la lista es
 * de quien lo monta.
 *
 * Paso 5: si el tipo elegido VENCE, «Vence el» pasa a ser obligatorio y se prellena con la
 * vigencia sugerida desde hoy en La Paz (el bloc no pide la emisión); quien monta el selector no
 * guarda mientras falte (`filesMissingExpiry`).
 *
 * Un formato o un tamaño que el bucket no acepta se avisa en la fila, pero no se bloquea el
 * guardado: la nota se guarda igual y el error de ese archivo lo dice después.
 */
export function NoteFilePicker({
  files,
  documentTypes,
  disabled,
  onChange,
}: {
  files: readonly PendingNoteFile[]
  documentTypes: readonly NoteDocumentTypeOption[]
  disabled: boolean
  onChange: (files: PendingNoteFile[]) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const baseId = useId()

  function pick(list: FileList | null) {
    if (!list || list.length === 0) {
      return
    }
    onChange([
      ...files,
      ...Array.from(list).map((file) => ({
        key: crypto.randomUUID(),
        file,
        documentTypeId: '',
        expiresOn: null,
      })),
    ])
    // Permite volver a elegir el mismo archivo después de quitarlo.
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={NOTE_FILE_ACCEPT}
        aria-label="Elegir archivos para la nota"
        onChange={(e) => pick(e.target.files)}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        className="btn btn-ghost min-h-10 sm:min-h-0"
      >
        <Paperclip size={14} aria-hidden /> Adjuntar archivo
      </button>

      {files.length > 0 && (
        <ul
          aria-label="Archivos que se van a adjuntar"
          className="m-0 list-none space-y-2 p-0"
        >
          {files.map((f) => {
            const problem = validateVehicleDocumentFile(f.file)
            const selectId = `${baseId}-${f.key}`
            const typeExpiry = typeExpiryOf(
              documentTypes.find((t) => t.id === f.documentTypeId),
            )
            return (
              <li
                key={f.key}
                className="rounded-md border border-(--color-line) bg-(--color-paper-soft) p-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-[13px] text-(--color-ink)">
                    {f.file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange(files.filter((x) => x.key !== f.key))
                    }
                    disabled={disabled}
                    aria-label={`Quitar ${f.file.name}`}
                    title="Quitar"
                    className="btn-icon btn-icon-danger -m-1 shrink-0"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
                <label
                  htmlFor={selectId}
                  className="mt-1 block text-[12px] text-(--color-ink-soft)"
                >
                  Tipo de documento
                </label>
                <select
                  id={selectId}
                  value={f.documentTypeId}
                  disabled={disabled}
                  onChange={(e) => {
                    const next = typeExpiryOf(
                      documentTypes.find((t) => t.id === e.target.value),
                    )
                    onChange(
                      files.map((x) =>
                        x.key === f.key
                          ? {
                              ...x,
                              documentTypeId: e.target.value,
                              // Paso 5: un tipo que vence llega con la fecha sugerida, si no
                              // se había cargado una.
                              expiresOn:
                                x.expiresOn ??
                                (next
                                  ? suggestedExpiry(null, next.validityDays)
                                  : null),
                            }
                          : x,
                      ),
                    )
                  }}
                  className="select mt-0.5 text-sm"
                >
                  <option value="">Elegí el tipo…</option>
                  {documentTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1.5 block text-[12px] text-(--color-ink-soft)">
                  {typeExpiry ? 'Vence el *' : 'Vence el (opcional)'}
                </span>
                <div className="mt-0.5">
                  <DateTimePicker
                    mode="date"
                    value={parseDateOnly(f.expiresOn)}
                    disabled={disabled}
                    placeholder={
                      typeExpiry ? 'Elegí la fecha' : 'Sin vencimiento'
                    }
                    onChange={(d) =>
                      onChange(
                        files.map((x) =>
                          x.key === f.key
                            ? {
                                ...x,
                                expiresOn: d ? serializeDateOnly(d) : null,
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </div>
                {typeExpiry && !f.expiresOn && (
                  <p className="m-0 mt-1 text-[12px] text-(--color-rust-ink)">
                    Este tipo vence: cargá «Vence el».
                  </p>
                )}
                {problem && (
                  <p className="m-0 mt-1 text-[12px] text-(--color-rust-ink)">
                    No se va a poder subir: {problem}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
