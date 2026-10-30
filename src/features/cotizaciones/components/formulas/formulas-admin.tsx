'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtDateTime } from '@/lib/dates'
import { OriginTabs } from './origin-tabs'
import { FormulaGrid } from './formula-grid'
import { FormulaDraftNotice } from './formula-draft-notice'
import { FormulaViewingNotice } from './formula-viewing-notice'
import { FormulaHistoryList } from './formula-history-list'
import { PublishConfirmModal } from './publish-confirm-modal'
import { OfficeEmptyState } from './office-empty-state'
import { diffFormulaParams } from '@/features/cotizaciones/lib/formula-diff'
import { resolveViewedRow } from '@/features/cotizaciones/lib/formula-view-selection'
import { STATUS_BADGE, STATUS_LABEL } from './formula-history-status'
import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'
import type { QuoteRates } from '@/features/configuracion/lib/quote-formula'
import type { ImportSource } from '@/types/database'
import { IMPORT_SOURCES } from '@/lib/import-source'

type SaveDraftResult = { error: string } | { ok: true; draftId: string }
type PublishResult = { error: string } | { ok: true; version: number }

export function FormulasAdmin({
  history,
  rates,
  onSaveDraft,
  onPublish,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  history: Record<ImportSource, FormulaVersionHistoryRow[]>
  rates: QuoteRates | null
  onSaveDraft: (
    source: ImportSource,
    params: Record<string, number>,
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
  const { confirm, dialog: confirmDialog } = useConfirm()

  const [active, setActive] = useState<ImportSource>('usa')
  const [busy, setBusy] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)

  const rows = history[active]
  const publishedRow = rows.find((r) => r.status === 'published') ?? null
  const draftRow = rows.find((r) => r.status === 'draft') ?? null
  const baseParams = (draftRow?.params ?? publishedRow?.params ?? {}) as Record<
    string,
    number
  >

  // Los valores locales del editor se resincronizan con el servidor cuando
  // cambia el origen o cuando el borrador/publicada que los alimenta cambió
  // de verdad (después de un guardado exitoso) — nunca en cada tecla. Mismo
  // patrón que `roles-admin.tsx` para sus permisos marcados.
  const signature = `${active}:${draftRow?.id ?? 'none'}:${JSON.stringify(baseParams)}`
  const [syncedFrom, setSyncedFrom] = useState(signature)
  const [values, setValues] = useState<Record<string, number>>(baseParams)
  if (signature !== syncedFrom) {
    setSyncedFrom(signature)
    setValues(baseParams)
  }

  const changedParams = diffFormulaParams(baseParams, values).filter(
    (d) => d.changed,
  )
  const changed = changedParams.length > 0

  // La existencia de un borrador ya viene del servidor (`history`), así que
  // el punto de cada tab se lee de ahí en vez de espejarlo en estado local
  // (eso es lo que se perdía al cambiar de origen). Para el origen activo se
  // suma `changed`: cambios locales todavía no guardados como borrador.
  const dirtyByOrigin: Partial<Record<ImportSource, boolean>> =
    Object.fromEntries(
      (Object.keys(history) as ImportSource[]).map((source) => {
        const hasDraft = history[source].some((r) => r.status === 'draft')
        return [source, source === active ? hasDraft || changed : hasDraft]
      }),
    )

  // Versión activa PARA VER, independiente del buffer de edición de arriba.
  // `'draft'` es un sentinel de "modo edición" — no el id de una fila — a
  // propósito: publicar promueve la fila del borrador in-place (mismo id,
  // pasa a `status: 'published'`), así que si acá se guardara ese id la
  // pantalla se congelaría sola justo después de publicar. Con el sentinel,
  // publicar no mueve la selección. Se resetea a `'draft'` sólo al cambiar de
  // origen (mismo patrón de resync-en-render que `syncedFrom` arriba).
  const [viewOrigin, setViewOrigin] = useState<ImportSource>(active)
  const [viewMode, setViewMode] = useState<string>('draft')
  if (viewOrigin !== active) {
    setViewOrigin(active)
    setViewMode('draft')
  }

  const viewedRow = resolveViewedRow(rows, viewMode)
  const isEditing = viewMode === 'draft'
  const gridValues = isEditing ? values : (viewedRow?.params ?? {})
  const gridOnChange = isEditing
    ? (key: string, v: number) => setValues((prev) => ({ ...prev, [key]: v }))
    : (_key: string, _value: number) => {}
  const historySelectedId = isEditing
    ? (draftRow?.id ?? publishedRow?.id ?? null)
    : (viewedRow?.id ?? null)

  function selectVersion(row: FormulaVersionHistoryRow) {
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
    return res as Exclude<T, { error: string }>
  }

  async function saveDraft() {
    if (!publishedRow) {
      return
    }
    const res = await run(() => onSaveDraft(active, values, publishedRow.id))
    if (res) {
      toast.success('Borrador guardado')
    }
  }

  async function loadIntoDraft(row: FormulaVersionHistoryRow) {
    if (!publishedRow) {
      return
    }
    // Sólo interrumpe con una confirmación si hay algo que perder — ni
    // borrador guardado ni ediciones sin guardar es el caso de "cargar una
    // versión vieja sin borrador previo", que no debe pedir nada.
    if (draftRow || changed) {
      const lost = draftRow
        ? diffFormulaParams(publishedRow.params, draftRow.params).filter(
            (d) => d.changed,
          ).length
        : changedParams.length
      const message = draftRow
        ? `Vas a reemplazar el borrador guardado (${lost} cambio${lost === 1 ? '' : 's'} sin publicar respecto a la v${publishedRow.version}, creado ${fmtDateTime(draftRow.createdAt)} por ${draftRow.createdBy?.fullName ?? 'alguien'}) por los valores de la v${row.version}. Esto no publica nada: vas a poder revisar y editar antes de publicar.`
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
    const lost = diffFormulaParams(publishedRow.params, draftRow.params).filter(
      (d) => d.changed,
    ).length
    const message = `Vas a borrar el borrador (creado ${fmtDateTime(draftRow.createdAt)} por ${draftRow.createdBy?.fullName ?? 'alguien'}), con ${lost} cambio${lost === 1 ? '' : 's'} respecto a la v${publishedRow.version} publicada.${changed ? ' También se pierden tus ediciones sin guardar en pantalla.' : ''} Esta acción no se puede deshacer.`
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

  if (active === 'office') {
    return (
      <div className="space-y-6">
        <OriginTabs
          origins={IMPORT_SOURCES}
          active={active}
          dirty={dirtyByOrigin}
          onChange={setActive}
        />
        {isEditing && (
          <FormulaDraftNotice
            source={active}
            draftRow={draftRow}
            publishedRow={publishedRow}
          />
        )}
        {!isEditing && viewedRow && (
          <FormulaViewingNotice
            source={active}
            viewedRow={viewedRow}
            publishedRow={publishedRow}
          />
        )}
        <OfficeEmptyState />
        <FormulaHistoryList
          rows={rows}
          selectedId={historySelectedId}
          isEditingSelected={isEditing}
          onSelect={selectVersion}
          onLoadIntoDraft={loadIntoDraft}
        />
        {confirmDialog}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <OriginTabs
        origins={IMPORT_SOURCES}
        active={active}
        dirty={dirtyByOrigin}
        onChange={setActive}
      />

      {isEditing && (
        <FormulaDraftNotice
          source={active}
          draftRow={draftRow}
          publishedRow={publishedRow}
        />
      )}
      {!isEditing && viewedRow && (
        <FormulaViewingNotice
          source={active}
          viewedRow={viewedRow}
          publishedRow={publishedRow}
        />
      )}

      {!viewedRow ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin versiones para este origen.
        </p>
      ) : isEditing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!publishedRow && (
                <p className="text-sm text-(--color-rust)">
                  No hay una versión publicada para este origen. Contactá a
                  soporte.
                </p>
              )}
              {!changed && publishedRow && (
                <p className="text-xs text-(--color-ink-faint)">
                  {draftRow
                    ? 'Borrador guardado, sin cambios pendientes'
                    : 'Editando sobre la versión publicada'}
                </p>
              )}
              {publishedRow && (
                // Dos valores fijos (hay publicada / no la hay, ya cubierto
                // por el `!publishedRow` de arriba) — no un enum chico de los
                // que cubre `badge-pine`, así que va con las variables del
                // tema directas, no `badge badge-pine`.
                <span className="flex items-center gap-1.5 rounded-full border border-(--color-pine-ink)/35 bg-(--color-pine-soft) px-2.5 py-1 text-xs font-medium text-(--color-pine-ink)">
                  <span className="h-1.5 w-1.5 rounded-full bg-(--color-pine)" />
                  v{publishedRow.version} publicada
                </span>
              )}
              {changed && (
                // Mismo ámbar que ya fijó `formula-grid-table.tsx` para
                // "se edita"/trazado — no un tono nuevo.
                <span
                  className="flex items-center gap-1.5 rounded-full border border-(--color-amber) px-2.5 py-1 text-xs font-medium text-(--viz-status-warn)"
                  style={{
                    background:
                      'color-mix(in oklab, var(--color-amber) 10%, var(--color-card-bg))',
                  }}
                >
                  {changedParams.length} cambios sin publicar
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setValues(baseParams)}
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
                disabled={!changed || busy}
                className="btn btn-secondary btn-sm disabled:opacity-40"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                Guardar borrador
              </button>
              <button
                type="button"
                onClick={() => setPublishOpen(true)}
                disabled={!draftRow || changed || busy}
                title={
                  !draftRow
                    ? 'Guardá un borrador primero'
                    : changed
                      ? 'Guardá el borrador antes de publicar'
                      : undefined
                }
                className="btn btn-copper btn-sm disabled:opacity-40"
              >
                Publicar
              </button>
            </div>
          </div>

          <FormulaGrid
            key={active}
            source={active}
            values={gridValues}
            onChange={gridOnChange}
            disabled={busy}
            rates={rates}
          />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={STATUS_BADGE[viewedRow.status]}>
                {viewedRow.version != null ? `v${viewedRow.version}` : ''}{' '}
                {STATUS_LABEL[viewedRow.status]}
              </span>
              <p className="text-xs text-(--color-ink-faint)">
                Registro histórico de solo lectura.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewMode('draft')}
              className="btn btn-ghost btn-sm"
            >
              Volver a editar el borrador
            </button>
          </div>

          <FormulaGrid
            key={active}
            source={active}
            values={gridValues}
            onChange={gridOnChange}
            disabled={busy}
            rates={rates}
            readOnly
          />
        </>
      )}

      <FormulaHistoryList
        rows={rows}
        selectedId={historySelectedId}
        isEditingSelected={isEditing}
        onSelect={selectVersion}
        onLoadIntoDraft={loadIntoDraft}
      />
      {confirmDialog}

      {publishedRow && draftRow && (
        <PublishConfirmModal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          source={active}
          draftId={draftRow.id}
          expectedPublishedId={publishedRow.id}
          oldParams={publishedRow.params}
          newParams={draftRow.params}
          rates={rates}
          onPublish={onPublish}
          onDone={() => {
            setPublishOpen(false)
          }}
        />
      )}
    </div>
  )
}
