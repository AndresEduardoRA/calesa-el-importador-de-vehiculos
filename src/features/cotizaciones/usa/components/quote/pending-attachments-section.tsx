'use client'

import { useRef, useState } from 'react'
import { FileText, Paperclip, Plus, Trash2, Upload } from 'lucide-react'
import type { PendingAttachment } from '../../types'

const KIND_LABEL: Record<PendingAttachment['kind'], string> = {
  invoice: 'Factura',
  other: 'Otro',
}

/** `1.2 MB` — el tamaño es el único dato útil de un archivo aún sin subir. */
function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Adjuntos elegidos en el wizard, todavía sin subir.
 *
 * Presentacional puro: no toca Storage. La subida ocurre en `useQuoteSave`,
 * cuando ya hay id de cotización — así nunca queda un archivo huérfano si
 * el usuario cancela.
 */
export function PendingAttachmentsSection({
  pending,
  onAdd,
  onRemove,
}: {
  pending: PendingAttachment[]
  onAdd: (file: File, kind: PendingAttachment['kind']) => void
  onRemove: (id: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)

  const [kind, setKind] = useState<PendingAttachment['kind']>('invoice')

  const handleSelectFile = () => {
    fileRef.current?.click()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]

    if (file) {
      onAdd(file, kind)
    }

    // Permite volver a seleccionar el mismo archivo después de quitarlo.
    if (fileRef.current) {
      fileRef.current.value = ''
    }
  }

  return (
    <section className="rounded-xl border border-(--color-line) bg-(--color-surface) p-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--color-surface-2)">
              <Paperclip size={15} className="text-(--color-ink-soft)" />
            </div>

            <div>
              <h3 className="font-semibold leading-tight">Adjuntos</h3>

              <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                Documentos asociados a esta cotización
              </p>
            </div>
          </div>
        </div>

        {pending.length > 0 && (
          <span className="badge shrink-0">{pending.length}</span>
        )}
      </div>

      {/* Archivos */}
      <div className="mt-4">
        {pending.length === 0 ? (
          <button
            type="button"
            onClick={handleSelectFile}
            className="
              group
              flex
              w-full
              flex-col
              items-center
              justify-center
              gap-2
              rounded-lg
              border
              border-dashed
              border-(--color-line)
              px-4
              py-6
              text-center
              transition-colors
              hover:border-(--color-copper)
              hover:bg-(--color-surface-2)
            "
          >
            <div
              className="
                flex
                h-10
                w-10
                items-center
                justify-center
                rounded-full
                bg-(--color-surface-2)
                transition-colors
                group-hover:bg-(--color-copper)
                group-hover:text-white
              "
            >
              <Upload size={17} />
            </div>

            <div>
              <p className="text-sm font-medium">Agregar un documento</p>

              <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                Selecciona una factura u otro archivo
              </p>
            </div>
          </button>
        ) : (
          <ul className="space-y-2">
            {pending.map((a) => (
              <li
                key={a.id}
                className="
                  group
                  flex
                  min-w-0
                  items-center
                  gap-3
                  rounded-lg
                  border
                  border-(--color-line)
                  bg-(--color-surface-2)
                  px-3
                  py-2.5
                "
              >
                {/* Icono */}
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-(--color-surface)">
                  <FileText size={16} className="text-(--color-ink-soft)" />
                </div>

                {/* Información */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.file.name}</p>

                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-(--color-ink-faint)">
                    <span>{KIND_LABEL[a.kind]}</span>
                    <span>·</span>
                    <span>{formatSize(a.file.size)}</span>
                  </div>
                </div>

                {/* Eliminar */}
                <button
                  type="button"
                  onClick={() => onRemove(a.id)}
                  className="btn btn-icon btn-icon-danger shrink-0 opacity-70 transition-opacity hover:opacity-100"
                  title={`Quitar ${a.file.name}`}
                  aria-label={`Quitar ${a.file.name}`}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Agregar otro */}
      {pending.length > 0 && (
        <div className="mt-3 border-t border-(--color-line) pt-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {/* Tipo */}
            <div className="flex min-w-0 items-center gap-2">
              <label
                htmlFor="pending-attachment-kind"
                className="shrink-0 text-xs font-medium text-(--color-ink-soft)"
              >
                Tipo
              </label>

              <select
                id="pending-attachment-kind"
                value={kind}
                onChange={(e) =>
                  setKind(e.target.value as PendingAttachment['kind'])
                }
                className="select h-9 w-auto text-sm"
              >
                <option value="invoice">Factura</option>
                <option value="other">Otro</option>
              </select>
            </div>

            {/* Separador */}
            <div className="hidden h-5 w-px bg-(--color-line) sm:block" />

            {/* Botón agregar */}
            <button
              type="button"
              onClick={handleSelectFile}
              className="
                btn
                flex-1
                justify-center
                sm:flex-none
              "
            >
              <Plus size={15} />
              Agregar documento
            </button>
          </div>
        </div>
      )}

      {/* Input real, oculto */}
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
        onChange={handleFileChange}
        className="sr-only"
      />

      {/* Estado informativo */}
      {pending.length > 0 && (
        <p className="mt-3 text-xs text-(--color-ink-faint)">
          Los archivos se subirán al guardar la cotización.
        </p>
      )}
    </section>
  )
}
