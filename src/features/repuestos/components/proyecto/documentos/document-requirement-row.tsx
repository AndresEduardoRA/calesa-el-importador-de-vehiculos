'use client'

import { Check, Circle } from 'lucide-react'
import {
  formatProgress,
  formatRequirementCaption,
  type DocumentRequirement,
  type RequirementProgress,
} from '../../../lib/item-documents'

/**
 * El encabezado de un requisito de documento: el tipo, **lo que pide**
 * («PDF · 2 a 4»), cuánto hay aprobado y —con permiso— el botón de agregar. Los
 * archivos y el formulario de subida van como `children`, debajo.
 *
 * Presentacional.
 */
export function DocumentRequirementRow({
  requirement,
  progress,
  canWrite,
  formOpen,
  onAdd,
  children,
}: {
  requirement: DocumentRequirement
  progress: RequirementProgress
  canWrite: boolean
  /** El formulario de este tipo está abierto: el botón sobra. */
  formOpen: boolean
  onAdd: () => void
  children?: React.ReactNode
}) {
  const caption = formatRequirementCaption(requirement)
  const statusTone = progress.met
    ? 'text-(--color-pine-ink)'
    : progress.exceeded
      ? 'text-(--color-rust-ink)'
      : 'text-(--color-ink-soft)'
  return (
    <li
      data-requirement-type={requirement.documentTypeId}
      data-requirement-met={progress.met ? 'true' : 'false'}
      className="rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="shrink-0">
          {progress.met ? (
            <Check size={14} className="text-(--color-pine-ink)" />
          ) : (
            <Circle size={14} className="text-(--color-ink-faint)" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[13px] font-medium text-(--color-ink)">
            {requirement.documentTypeName}
            {!requirement.isBlocking && (
              <span className="ml-2 text-[11.5px] font-normal text-(--color-ink-faint)">
                (opcional)
              </span>
            )}
          </p>
          <p
            data-requirement-caption
            className="m-0 text-[12px] text-(--color-ink-faint)"
          >
            {caption}
          </p>
        </div>
        <span
          data-requirement-progress
          className={`tabular text-[12.5px] ${statusTone}`}
        >
          {formatProgress(requirement, progress)}
          {progress.toReview > 0 && (
            <span className="ml-2 text-(--color-copper-ink)">
              · {progress.toReview} por revisar
            </span>
          )}
        </span>
        {canWrite && !formOpen && (
          <button
            type="button"
            onClick={onAdd}
            aria-label={`Agregar archivos a ${requirement.documentTypeName}`}
            className="btn btn-ghost btn-sm"
          >
            Agregar
          </button>
        )}
      </div>
      {children}
    </li>
  )
}
