'use client'

import { useId, useRef } from 'react'
import { Loader2, X } from 'lucide-react'
import { formatFileSize } from '../../../lib/item-documents'

/** Un archivo elegido que todavía no se subió, con su validación. */
export interface StagedFile {
  /** Clave estable para la lista (los nombres pueden repetirse). */
  key: string
  file: File
  /** Por qué no se puede subir (`null` = se puede). */
  error: string | null
}

/**
 * Los archivos elegidos para UN tipo de documento, antes de subirlos (capa 1 de
 * .claude/rules/imagenes.md, «commit diferido»): nada llega al bucket hasta apretar «Subir», y
 * «Cancelar» no deja nada. **El tipo está fijado de antemano** (se llega acá
 * desde un requisito o eligiendo el tipo primero): elegir el archivo y para qué
 * sirve en el mismo gesto es cómo un título de propiedad termina clasificado como
 * factura.
 *
 * Presentacional: elegir, quitar, subir y cancelar son del panel.
 */
export function DocumentUploadForm({
  typeName,
  accept,
  captionHint,
  staged,
  warning,
  uploading,
  onPick,
  onRemove,
  onSubmit,
  onCancel,
}: {
  typeName: string
  /** El `accept` del selector de archivos (el formato que pide el requisito). */
  accept: string
  /** Lo que pide el requisito, para recordarlo («PDF · 2 a 4»). */
  captionHint: string | null
  staged: readonly StagedFile[]
  /** Aviso (no bloqueante) de que se pasaría del tope. */
  warning: string | null
  uploading: boolean
  onPick: (files: File[]) => void
  onRemove: (key: string) => void
  onSubmit: () => void
  onCancel: () => void
}) {
  const inputId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadable = staged.filter((s) => s.error == null).length

  return (
    <form
      aria-label={`Agregar archivos a ${typeName}`}
      className="mt-2 space-y-2 rounded-lg border border-dashed border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[12.5px] font-medium text-(--color-ink)">
          Agregar archivos a «{typeName}»
          {captionHint && (
            <span className="ml-2 font-normal text-(--color-ink-faint)">
              {captionHint}
            </span>
          )}
        </p>
        <label htmlFor={inputId} className="sr-only">
          {`Elegir archivos de ${typeName}`}
        </label>
        <input
          id={inputId}
          ref={fileRef}
          type="file"
          multiple
          accept={accept}
          disabled={uploading}
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            if (files.length > 0) {
              onPick(files)
            }
            // Para poder volver a elegir el MISMO archivo después de quitarlo.
            e.target.value = ''
          }}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="btn btn-ghost btn-sm"
        >
          Elegir archivos…
        </button>
      </div>

      {staged.length > 0 && (
        <ul className="m-0 list-none space-y-1 p-0">
          {staged.map((s) => (
            <li
              key={s.key}
              data-staged-file
              className="flex flex-wrap items-center gap-x-2 text-[12.5px]"
            >
              <span className="min-w-0 flex-1 truncate">{s.file.name}</span>
              <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                {formatFileSize(s.file.size)}
              </span>
              {s.error && (
                <span role="alert" className="text-(--color-rust-ink)">
                  {s.error}
                </span>
              )}
              <button
                type="button"
                disabled={uploading}
                onClick={() => onRemove(s.key)}
                aria-label={`Quitar ${s.file.name}`}
                className="rounded p-0.5 text-(--color-ink-faint) hover:bg-(--color-surface) hover:text-(--color-ink)"
              >
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {warning && (
        <p role="status" className="m-0 text-[12px] text-(--color-copper-ink)">
          {warning}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={uploading}
          onClick={onCancel}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={uploading || uploadable === 0}
          className="btn btn-copper btn-sm"
        >
          {uploading && (
            <Loader2 size={13} className="animate-spin" aria-hidden />
          )}
          {uploadable > 1 ? `Subir ${uploadable} archivos` : 'Subir'}
        </button>
      </div>
    </form>
  )
}
