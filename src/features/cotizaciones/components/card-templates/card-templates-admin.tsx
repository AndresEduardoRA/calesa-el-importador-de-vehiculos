'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtDateTime } from '@/lib/dates'
import { OriginTabs } from '@/features/cotizaciones/components/formulas/origin-tabs'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { CardTemplateEditor } from './card-template-editor'
import { CardTemplatePreview } from './card-template-preview'
import { CardTemplateHistoryList } from './card-template-history-list'
import { CardTemplateDraftNotice } from './card-template-draft-notice'
import { CardTemplateViewingNotice } from './card-template-viewing-notice'
import { CardTemplatePublishModal } from './card-template-publish-modal'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type { ImportSource } from '@/types/database'

type SaveDraftResult = { error: string } | { ok: true; draftId: string }
type PublishResult = { error: string } | { ok: true; version: number }

/**
 * Editor visual de plantillas de tarjeta — espejo de `FormulasAdmin`, con la
 * definición completa (columnas/grupos/totales/colores) en vez de una grilla
 * de params, y una vista previa en vivo contra una cotización real en vez de
 * un antes/después numérico (docs/plantillas-cotizacion.md §11).
 */
export function CardTemplatesAdmin({
  history,
  previewContexts,
  variablesBySource,
  onSaveDraft,
  onPublish,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  history: Record<ImportSource, CardTemplateVersionHistoryRow[]>
  previewContexts: Record<ImportSource, CardContext | null>
  variablesBySource: Record<ImportSource, Record<string, CardVariableMeta>>
  onSaveDraft: (
    source: ImportSource,
    definition: QuoteCardDefinition,
    expectedPublishedId: string,
    label?: string,
    note?: string,
  ) => Promise<SaveDraftResult>
  onPublish: (
    draftId: string,
    expectedPublishedId: string,
    note: string,
  ) => Promise<PublishResult>
  onLoadIntoDraft: (
    targetVersionId: string,
    expectedPublishedId: string,
  ) => Promise<SaveDraftResult>
  onDiscardDraft: (
    draftId: string,
    expectedPublishedId: string,
  ) => Promise<{ error: string } | { ok: true }>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()

  const [active, setActive] = useState<ImportSource>('usa')
  const [busy, setBusy] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)

  const rows = history[active]
  const publishedRow = rows.find((r) => r.status === 'published') ?? null
  const draftRow = rows.find((r) => r.status === 'draft') ?? null
  const baseDefinition = (draftRow?.definition ?? publishedRow?.definition) as
    QuoteCardDefinition | undefined

  // Mismo patrón que `FormulasAdmin`: el estado local se resincroniza con el
  // servidor sólo cuando cambia el origen o cuando el borrador/publicada que
  // lo alimenta cambió DE VERDAD (después de un guardado exitoso) — nunca en
  // cada tecla.
  const signature = `${active}:${draftRow?.id ?? 'none'}:${JSON.stringify(baseDefinition)}`
  const [syncedFrom, setSyncedFrom] = useState(signature)
  const [definition, setDefinition] = useState(baseDefinition)
  if (signature !== syncedFrom) {
    setSyncedFrom(signature)
    setDefinition(baseDefinition)
  }

  const changedEntries = definition
    ? diffCardDefinition(baseDefinition, definition)
    : []
  const changed = changedEntries.length > 0

  const dirtyByOrigin: Partial<Record<ImportSource, boolean>> =
    Object.fromEntries(
      (Object.keys(history) as ImportSource[]).map((source) => {
        const hasDraft = history[source].some((r) => r.status === 'draft')
        return [source, source === active ? hasDraft || changed : hasDraft]
      }),
    )

  const [viewOrigin, setViewOrigin] = useState<ImportSource>(active)
  const [viewMode, setViewMode] = useState<string>('draft')
  if (viewOrigin !== active) {
    setViewOrigin(active)
    setViewMode('draft')
  }

  const isEditing = viewMode === 'draft'
  const viewedRow = isEditing
    ? null
    : (rows.find((r) => r.id === viewMode) ?? null)
  const historySelectedId = isEditing
    ? (draftRow?.id ?? publishedRow?.id ?? null)
    : (viewedRow?.id ?? null)

  const variables = variablesBySource[active]
  const validation = definition
    ? validateCardDefinition(definition, Object.keys(variables), active)
    : { errors: [], warnings: [] }
  const previewContext = previewContexts[active]

  function selectVersion(row: CardTemplateVersionHistoryRow) {
    setViewMode(row.status === 'draft' ? 'draft' : row.id)
  }

  async function run<T extends { error: string } | { ok: true }>(
    fn: () => Promise<T>,
  ): Promise<Exclude<T, { error: string }> | null> {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if ('error' in res) {
      toast.error(res.error)
      return null
    }
    router.refresh()
    return res as Exclude<T, { error: string }>
  }

  async function saveDraft() {
    if (!definition || !publishedRow) {
      return
    }
    const res = await run(() =>
      onSaveDraft(active, definition, publishedRow.id),
    )
    if (res) {
      toast.success('Borrador guardado')
    }
  }

  async function loadIntoDraft(row: CardTemplateVersionHistoryRow) {
    if (!publishedRow) {
      return
    }
    if (draftRow || changed) {
      const lost = draftRow
        ? diffCardDefinition(publishedRow?.definition, draftRow.definition)
            .length
        : changedEntries.length
      const message = draftRow
        ? `Vas a reemplazar el borrador guardado (${lost} campo${lost === 1 ? '' : 's'} distinto${lost === 1 ? '' : 's'} de la v${publishedRow?.version}, creado ${fmtDateTime(draftRow.createdAt)} por ${draftRow.createdBy?.fullName ?? 'alguien'}) por la v${row.version}. Esto no publica nada: vas a poder revisar y editar antes de publicar.`
        : `Tenés ${lost} cambio${lost === 1 ? '' : 's'} sin guardar en el editor que se van a perder al cargar la v${row.version}. Esto no publica nada: vas a poder revisar y editar antes de publicar.`

      const ok = await confirm(message, {
        title: 'Cargar versión en el borrador',
        confirmLabel: 'Cargar y descartar lo actual',
      })
      if (!ok) {
        return
      }
    }
    const res = await run(() => onLoadIntoDraft(row.id, publishedRow.id))
    if (res) {
      toast.success(`Cargada la v${row.version} en el borrador`)
      setViewMode('draft')
    }
  }

  async function discardDraft() {
    if (!draftRow || !publishedRow) {
      return
    }
    const lost = diffCardDefinition(
      publishedRow?.definition,
      draftRow.definition,
    ).length
    const message = `Vas a borrar el borrador (creado ${fmtDateTime(draftRow.createdAt)} por ${draftRow.createdBy?.fullName ?? 'alguien'}), con ${lost} campo${lost === 1 ? '' : 's'} distinto${lost === 1 ? '' : 's'} de la v${publishedRow?.version ?? '—'} publicada.${changed ? ' También se pierden tus ediciones sin guardar en pantalla.' : ''} Esta acción no se puede deshacer.`
    const ok = await confirm(message, {
      title: 'Descartar borrador',
      confirmLabel: 'Descartar borrador',
    })
    if (!ok) {
      return
    }
    const res = await run(() => onDiscardDraft(draftRow.id, publishedRow.id))
    if (res) {
      toast.success('Borrador descartado')
    }
  }

  return (
    <div className="space-y-6">
      <OriginTabs active={active} dirty={dirtyByOrigin} onChange={setActive} />

      {isEditing && draftRow && (
        <CardTemplateDraftNotice
          draftDefinition={draftRow.definition}
          publishedDefinition={publishedRow?.definition ?? null}
          publishedVersion={publishedRow?.version ?? null}
        />
      )}
      {!isEditing && viewedRow && (
        <CardTemplateViewingNotice
          viewedRow={viewedRow}
          publishedRow={publishedRow}
        />
      )}

      {!definition ? (
        <p className="text-sm text-(--color-rust)">
          No hay ninguna versión publicada para este origen. Contactá a soporte.
        </p>
      ) : isEditing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!changed && (
                <p className="text-xs text-(--color-ink-faint)">
                  {draftRow
                    ? 'Borrador guardado, sin cambios pendientes'
                    : 'Editando sobre la versión publicada'}
                </p>
              )}
              {publishedRow && (
                <span className="flex items-center gap-1.5 rounded-full border border-(--color-pine-ink)/35 bg-(--color-pine-soft) px-2.5 py-1 text-xs font-medium text-(--color-pine-ink)">
                  <span className="h-1.5 w-1.5 rounded-full bg-(--color-pine)" />
                  v{publishedRow.version} publicada
                </span>
              )}
              {changed && (
                <span
                  className="flex items-center gap-1.5 rounded-full border border-(--color-amber) px-2.5 py-1 text-xs font-medium text-(--viz-status-warn)"
                  style={{
                    background:
                      'color-mix(in oklab, var(--color-amber) 10%, var(--color-card-bg))',
                  }}
                >
                  {changedEntries.length} cambios sin guardar
                </span>
              )}
              {validation.errors.length > 0 && (
                <span className="text-xs font-medium text-(--color-rust)">
                  {validation.errors.length} error
                  {validation.errors.length === 1 ? '' : 'es'} de validación
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDefinition(baseDefinition)}
                disabled={!changed}
                className="btn btn-ghost btn-sm disabled:opacity-40"
              >
                Descartar cambios
              </button>
              {draftRow && (
                <button
                  type="button"
                  onClick={discardDraft}
                  disabled={busy}
                  className="btn btn-ghost btn-sm text-(--color-rust) disabled:opacity-40"
                >
                  Descartar borrador
                </button>
              )}
              <button
                type="button"
                onClick={saveDraft}
                disabled={!changed || busy || validation.errors.length > 0}
                className="btn btn-secondary btn-sm disabled:opacity-40"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                Guardar borrador
              </button>
              <button
                type="button"
                onClick={() => setPublishOpen(true)}
                disabled={
                  !draftRow || changed || busy || validation.errors.length > 0
                }
                title={
                  !draftRow
                    ? 'Guardá un borrador primero'
                    : changed
                      ? 'Guardá el borrador antes de publicar'
                      : validation.errors.length > 0
                        ? 'Corregí los errores de validación primero'
                        : undefined
                }
                className="btn btn-copper btn-sm disabled:opacity-40"
              >
                Publicar
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-(--color-ink-soft)">
              Vista previa en vivo
            </p>
            <CardTemplatePreview
              definition={definition}
              context={previewContext}
            />
          </div>

          <CardTemplateEditor
            definition={definition}
            variables={variables}
            validation={validation}
            onChange={setDefinition}
          />
        </>
      ) : (
        viewedRow && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-(--color-ink-faint)">
                Registro histórico de solo lectura.
              </p>
              <button
                type="button"
                onClick={() => setViewMode('draft')}
                className="btn btn-ghost btn-sm"
              >
                Volver a editar el borrador
              </button>
            </div>
            <CardTemplatePreview
              definition={viewedRow.definition}
              context={previewContext}
            />
          </div>
        )
      )}

      <CardTemplateHistoryList
        rows={rows}
        selectedId={historySelectedId}
        isEditingSelected={isEditing}
        onSelect={selectVersion}
        onLoadIntoDraft={loadIntoDraft}
      />
      {confirmDialog}

      {publishedRow && draftRow && (
        <CardTemplatePublishModal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          draftId={draftRow.id}
          expectedPublishedId={publishedRow.id}
          oldDefinition={publishedRow.definition}
          newDefinition={draftRow.definition}
          previewContext={previewContext}
          onPublish={onPublish}
          onDone={() => {
            setPublishOpen(false)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
