'use client'

import { useRef, useState } from 'react'
import { Loader2, MoreHorizontal, Redo2, Undo2 } from 'lucide-react'
import { useClickOutside } from '@/hooks/use-click-outside'
import type { CardTemplateOriginEditor } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'

/**
 * Encabezado del editor (docs/rediseno/plantillas-tarjeta-plan.md §7.a,
 * commit 6 de §14): ←, kicker/título, ↶ ↷, chips de estado, Descartar
 * (local, se deshace) · Guardar borrador · Publicar. Reemplaza la barra de
 * estado y botones que vivían arriba de la vista previa en
 * `card-templates-admin.tsx` (`:231-312` antes de este commit).
 *
 * Responsive (§8, commit 12 de §14): por debajo de `sm`, "Descartar" y
 * "Publicar" se esconden detrás de un «⋯» propio (Descartar/Publicar no son
 * lo que se toca seguido; Guardar sí) — el mismo patrón de dos filas por
 * `flex-wrap` + `basis-full sm:hidden` de `guias/article-editor/
 * editor-header.tsx`, sin reimportarlo (`cotizaciones` no depende de
 * `configuracion`, CLAUDE.md «Dirección de dependencia»). Todo botón pasa a
 * `h-11`/`size-11` por debajo de `lg`.
 */
export function EditorHeader({
  publishedRow,
  usage,
  draftExists,
  editor,
  changedCount,
  errorCount,
  publishBlockedReason,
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
  /** §10 caso 1: "sin filas" bloquea SÓLO Publicar, nunca Guardar borrador
   *  — por eso es un motivo aparte de `errorCount`, no lo mismo. */
  publishBlockedReason?: string
  busy: boolean
  onBack: () => void
  onSaveDraft: () => void
  onOpenPublish: () => void
}) {
  const changed = editor.hasUnsavedChanges
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  useClickOutside(moreRef, () => setMoreOpen(false), {
    enabled: moreOpen,
    escape: true,
  })

  const publishTitle = !draftExists
    ? 'Guardá un borrador primero'
    : changed
      ? 'Guardá el borrador antes de publicar'
      : errorCount > 0
        ? 'Corregí los errores de validación primero'
        : publishBlockedReason
  const publishDisabled =
    !draftExists ||
    changed ||
    busy ||
    errorCount > 0 ||
    publishBlockedReason != null

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="relative inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) after:absolute after:-inset-4 after:content-[''] hover:text-(--color-copper)"
        >
          <span aria-hidden>←</span> Cotización
        </button>
        <div className="min-w-0 flex-1">
          <p className="kicker text-(--color-copper-ink)">
            Configuración · Cotización
          </p>
          <h1 className="truncate text-xl font-bold text-(--color-ink)">
            Plantillas de la tarjeta
          </h1>
        </div>

        {/* «⋯» de Descartar/Publicar, solo por debajo de `sm`: desde ahí
            los dos botones vuelven a mostrarse sueltos, más abajo. */}
        <div ref={moreRef} className="relative shrink-0 sm:hidden">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="Más acciones"
            aria-expanded={moreOpen}
            className="btn btn-ghost btn-sm size-11"
          >
            <MoreHorizontal size={16} />
          </button>
          {moreOpen && (
            <div className="absolute top-full right-0 z-10 mt-1 min-w-48 rounded-lg border border-(--color-line) bg-(--color-surface) p-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  editor.discardChanges()
                }}
                disabled={!changed}
                className="flex min-h-11 w-full items-center rounded-md px-2.5 text-left text-sm whitespace-nowrap text-(--color-ink-soft) hover:bg-(--color-surface-2) disabled:opacity-40"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  onOpenPublish()
                }}
                disabled={publishDisabled}
                title={publishTitle}
                className="flex min-h-11 w-full items-center rounded-md px-2.5 text-left text-sm whitespace-nowrap text-(--color-ink-soft) hover:bg-(--color-surface-2) disabled:opacity-40"
              >
                Publicar
              </button>
            </div>
          )}
        </div>

        {/* Corte de fila: solo por debajo de `sm` (mismo truco que guías). */}
        <div className="basis-full sm:hidden" aria-hidden />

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
              className="btn btn-ghost btn-sm size-11 disabled:opacity-40 lg:size-8"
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
              className="btn btn-ghost btn-sm size-11 disabled:opacity-40 lg:size-8"
            >
              <Redo2 size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={editor.discardChanges}
            disabled={!changed}
            className="btn btn-ghost btn-sm hidden h-11 disabled:opacity-40 sm:inline-flex lg:h-auto"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={!changed || busy || errorCount > 0}
            className="btn btn-secondary btn-sm h-11 disabled:opacity-40 lg:h-auto"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            Guardar borrador
          </button>
          <button
            type="button"
            onClick={onOpenPublish}
            disabled={publishDisabled}
            title={publishTitle}
            className="btn btn-copper btn-sm hidden h-11 disabled:opacity-40 sm:inline-flex lg:h-auto"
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
