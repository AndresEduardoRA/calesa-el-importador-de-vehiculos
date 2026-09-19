'use client'

import { Loader2, Redo2, Undo2 } from 'lucide-react'
import type { CardTemplateOriginEditor } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'

/**
 * Encabezado del editor (docs/rediseno/plantillas-tarjeta-plan.md §7.a,
 * commit 6 de §14): ←, kicker/título, ↶ ↷, chips de estado, Descartar
 * (local, se deshace) · Guardar borrador · Publicar. Reemplaza la barra de
 * estado y botones que vivían arriba de la vista previa en
 * `card-templates-admin.tsx` (`:231-312` antes de este commit).
 */
export function EditorHeader({
  publishedRow,
  usage,
  draftExists,
  editor,
  changedCount,
  errorCount,
  busy,
  onBack,
  onSaveDraft,
  onOpenPublish,
}: {
  publishedRow: CardTemplateVersionHistoryRow | null
  usage: CardTemplateUsage
  draftExists: boolean
  editor: CardTemplateOriginEditor
  changedCount: number
  errorCount: number
  busy: boolean
  onBack: () => void
  onSaveDraft: () => void
  onOpenPublish: () => void
}) {
  const changed = editor.hasUnsavedChanges

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="relative inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) after:absolute after:-inset-4 after:content-[''] hover:text-(--color-copper)"
          >
            <span aria-hidden>←</span> Cotización
          </button>
          <div>
            <p className="kicker text-(--color-copper-ink)">
              Configuración · Cotización
            </p>
            <h1 className="text-xl font-bold text-(--color-ink)">
              Plantillas de la tarjeta
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={editor.undo}
              disabled={!editor.canUndo}
              title={
                editor.undoLabel
                  ? `Deshacer: ${editor.undoLabel} (Ctrl+Z)`
                  : 'Deshacer (Ctrl+Z)'
              }
              className="btn btn-ghost btn-sm disabled:opacity-40"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={editor.redo}
              disabled={!editor.canRedo}
              title={
                editor.redoLabel
                  ? `Rehacer: ${editor.redoLabel} (Ctrl+Mayús+Z)`
                  : 'Rehacer (Ctrl+Mayús+Z)'
              }
              className="btn btn-ghost btn-sm disabled:opacity-40"
            >
              <Redo2 size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={editor.discardChanges}
            disabled={!changed}
            className="btn btn-ghost btn-sm disabled:opacity-40"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={!changed || busy || errorCount > 0}
            className="btn btn-secondary btn-sm disabled:opacity-40"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            Guardar borrador
          </button>
          <button
            type="button"
            onClick={onOpenPublish}
            disabled={!draftExists || changed || busy || errorCount > 0}
            title={
              !draftExists
                ? 'Guardá un borrador primero'
                : changed
                  ? 'Guardá el borrador antes de publicar'
                  : errorCount > 0
                    ? 'Corregí los errores de validación primero'
                    : undefined
            }
            className="btn btn-copper btn-sm disabled:opacity-40"
          >
            Publicar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!changed && (
          <p className="text-xs text-(--color-ink-faint)">
            {draftExists
              ? 'Borrador guardado, sin cambios pendientes'
              : 'Editando sobre la versión publicada'}
          </p>
        )}
        {publishedRow && (
          <span className="badge badge-pine">
            v{publishedRow.version} publicada ·{' '}
            {usage.total === 1 ? '1 cotización' : `${usage.total} cotizaciones`}
          </span>
        )}
        {changed && (
          <span className="badge border-(--color-amber-ink)/40 bg-amber-50 text-(--color-amber-ink) dark:bg-amber-500/15">
            {changedCount} cambio{changedCount === 1 ? '' : 's'} sin guardar
          </span>
        )}
        {errorCount > 0 && (
          <span className="text-xs font-medium text-(--color-rust-ink)">
            {errorCount} error{errorCount === 1 ? '' : 'es'} de validación
          </span>
        )}
      </div>
    </header>
  )
}
