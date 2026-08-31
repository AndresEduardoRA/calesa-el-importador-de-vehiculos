'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePrompt } from '@/components/ui/use-confirm'
import { OriginTabs } from './origin-tabs'
import { FormulaEditor } from './formula-editor'
import { FormulaWalkthrough } from './formula-walkthrough'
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

  const changed = diffFormulaParams(baseParams, values).some((d) => d.changed)
  const dirtyByOrigin: Partial<Record<ImportSource, boolean>> = {
    [active]: changed,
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
        <OfficeEmptyState />
        <FormulaHistoryList rows={rows} onRevert={revert} />
        {promptDialog}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <OriginTabs active={active} dirty={dirtyByOrigin} onChange={setActive} />

      {!publishedRow ? (
        <p className="text-sm text-(--color-rust)">
          No hay una versión publicada para este origen. Contactá a soporte.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-(--color-ink-faint)">
              {changed
                ? 'Cambios sin guardar en el borrador'
                : draftRow
                  ? 'Borrador guardado, sin cambios pendientes'
                  : 'Editando sobre la versión publicada'}
            </p>
            <div className="flex gap-2">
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

          <FormulaEditor
            source={active}
            values={values}
            onChange={(key, v) => setValues((prev) => ({ ...prev, [key]: v }))}
            disabled={busy}
          />

          <FormulaWalkthrough source={active} values={values} rates={rates} />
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
