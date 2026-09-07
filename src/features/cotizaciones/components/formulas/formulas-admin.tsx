'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePrompt } from '@/components/ui/use-confirm'
import { OriginTabs } from './origin-tabs'
import { FormulaGrid } from './formula-grid'
import { FormulaDraftNotice } from './formula-draft-notice'
import { FormulaHistoryList } from './formula-history-list'
import { PublishConfirmModal } from './publish-confirm-modal'
import { OfficeEmptyState } from './office-empty-state'
import { diffFormulaParams } from '@/features/cotizaciones/lib/formula-diff'
import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'
import type { QuoteRates } from '@/features/configuracion/lib/quote-formula'
import type { ImportSource } from '@/types/database'

type SaveDraftResult = { error: string } | { ok: true; draftId: string }
type PublishResult = { error: string } | { ok: true; version: number }

export function FormulasAdmin({
  history,
  rates,
  onSaveDraft,
  onPublish,
  onRevert,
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
  onRevert: (targetVersionId: string, note: string) => Promise<PublishResult>
}) {
  const router = useRouter()
  const { promptText, dialog: promptDialog } = usePrompt()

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
    if (!publishedRow) {
      return
    }
    const res = await run(() => onSaveDraft(active, values, publishedRow.id))
    if (res) {
      toast.success('Borrador guardado')
    }
  }

  async function revert(row: FormulaVersionHistoryRow) {
    const note = await promptText(
      `Vas a publicar una versión NUEVA con los valores de la v${row.version}; la versión que está publicada ahora no se reactiva, queda archivada tal cual. Esto no deshace nada de lo publicado después de la v${row.version}, sólo vuelve a esos números. Escribí por qué revertís:`,
      {
        title: 'Revertir versión',
        placeholder: 'Motivo del revert',
        confirmLabel: 'Revertir',
      },
    )
    if (!note) {
      return
    }
    const res = await run(() => onRevert(row.id, note))
    if (res) {
      toast.success(`Revertido: nueva versión v${res.version}`)
    }
  }

  if (active === 'office') {
    return (
      <div className="space-y-6">
        <OriginTabs
          active={active}
          dirty={dirtyByOrigin}
          onChange={setActive}
        />
        <FormulaDraftNotice
          source={active}
          draftRow={draftRow}
          publishedRow={publishedRow}
        />
        <OfficeEmptyState />
        <FormulaHistoryList rows={rows} onRevert={revert} />
        {promptDialog}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <OriginTabs active={active} dirty={dirtyByOrigin} onChange={setActive} />

      <FormulaDraftNotice
        source={active}
        draftRow={draftRow}
        publishedRow={publishedRow}
      />

      {!publishedRow ? (
        <p className="text-sm text-(--color-rust)">
          No hay una versión publicada para este origen. Contactá a soporte.
        </p>
      ) : (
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
              {/* Dos valores fijos (hay publicada / no la hay, ya cubierto
               * por el `!publishedRow` de arriba) — no un enum chico de los
               * que cubre `badge-pine`, así que va con las variables del
               * tema directas, no `badge badge-pine`. */}
              <span className="flex items-center gap-1.5 rounded-full border border-(--color-pine-ink)/35 bg-(--color-pine-soft) px-2.5 py-1 text-xs font-medium text-(--color-pine-ink)">
                <span className="h-1.5 w-1.5 rounded-full bg-(--color-pine)" />v
                {publishedRow.version} publicada
              </span>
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
                Descartar
              </button>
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
            values={values}
            onChange={(key, v) => setValues((prev) => ({ ...prev, [key]: v }))}
            disabled={busy}
            rates={rates}
          />
        </>
      )}

      <FormulaHistoryList rows={rows} onRevert={revert} />
      {promptDialog}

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
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
