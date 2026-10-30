'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { fmtBob, fmtUsd } from '@/lib/utils'
import {
  diffFormulaParams,
  type ParamDiffRow,
} from '@/features/cotizaciones/lib/formula-diff'
import {
  previewChinaFormula,
  previewDealerFormula,
  previewUsaFormula,
  type FormulaPreview,
} from '@/features/cotizaciones/lib/formula-preview'
import type {
  ChinaFormulaParams,
  DealerFormulaParams,
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import type { FormulaGridSource } from '@/features/configuracion/lib/quote-formula-rows'

type PublishResult = { error: string } | { ok: true; version: number }

function computePreview(
  source: FormulaGridSource,
  oldParams: Record<string, number>,
  newParams: Record<string, number>,
  rates: QuoteRates,
): FormulaPreview {
  switch (source) {
    case 'usa':
      return previewUsaFormula(
        oldParams as UsaFormulaParams,
        newParams as UsaFormulaParams,
        rates,
      )
    case 'china':
      return previewChinaFormula(
        oldParams as ChinaFormulaParams,
        newParams as ChinaFormulaParams,
        rates,
      )
    case 'dealer':
      return previewDealerFormula(
        oldParams as DealerFormulaParams,
        newParams as DealerFormulaParams,
        rates,
      )
  }
}

function DiffList({ rows }: { rows: ParamDiffRow[] }) {
  const changed = rows.filter((r) => r.changed)
  if (changed.length === 0) {
    return <p className="text-sm text-(--color-ink-faint)">Sin cambios.</p>
  }
  return (
    <ul className="space-y-1 text-xs">
      {changed.map((r) => (
        <li key={r.key} className="flex justify-between gap-3">
          <span className="text-(--color-ink-soft)">{r.key}</span>
          <span className="font-mono tabular-nums">
            {r.before ?? '—'} → <strong>{r.after}</strong>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Confirmación de publicar: nota obligatoria (visible desde que se abre, no
 * como error después de completar todo) + antes/después sobre la cotización
 * de referencia. Envía
 * `expectedPublishedId` tal cual: el chequeo optimista real lo hace la RPC
 * `quote_formula_publish`, esto sólo muestra su mensaje si falla.
 */
export function PublishConfirmModal({
  open,
  onClose,
  source,
  draftId,
  expectedPublishedId,
  oldParams,
  newParams,
  rates,
  onPublish,
  onDone,
}: {
  open: boolean
  onClose: () => void
  source: FormulaGridSource
  draftId: string
  expectedPublishedId: string
  oldParams: Record<string, number>
  newParams: Record<string, number>
  rates: QuoteRates | null
  onPublish: (
    draftId: string,
    expectedPublishedId: string,
    note: string,
  ) => Promise<PublishResult>
  onDone: () => void
}) {
  const router = useRouter()
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [staleError, setStaleError] = useState<string | null>(null)

  const diff = useMemo(
    () => diffFormulaParams(oldParams, newParams),
    [oldParams, newParams],
  )
  const preview = useMemo(
    () => (rates ? computePreview(source, oldParams, newParams, rates) : null),
    [source, oldParams, newParams, rates],
  )

  async function confirm() {
    if (!note.trim()) {
      return
    }
    setSaving(true)
    setStaleError(null)
    const res = await onPublish(draftId, expectedPublishedId, note.trim())
    setSaving(false)
    if ('error' in res) {
      // El error de `quote_formula_publish` por versión vigente cambiada es
      // el único que amerita "Recargar" en vez de sólo un toast: los demás
      // (nota vacía, permisos) se corrigen sin perder lo que se estaba
      // publicando.
      if (res.error.includes('cambió desde que se abrió')) {
        setStaleError(res.error)
        return
      }
      toast.error(res.error)
      return
    }
    toast.success(`Versión v${res.version} publicada`)
    onDone()
  }

  return (
    <Modal open={open} onClose={onClose} title="Publicar versión" size="md">
      <div className="space-y-4">
        {staleError ? (
          <div className="flex flex-col gap-2 rounded-lg border border-(--color-rust) px-3 py-2 text-sm text-(--color-rust)">
            <span className="flex items-start gap-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {staleError}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm self-start"
              onClick={() => router.refresh()}
            >
              Recargar
            </button>
          </div>
        ) : (
          <>
            <div>
              <label
                htmlFor="publish-note"
                className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)"
              >
                Nota (obligatoria) — por qué se publica este cambio
              </label>
              <textarea
                id="publish-note"
                autoFocus
                rows={2}
                className="input w-full"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: se ajustó el flete por el aumento de la naviera"
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
                Parámetros que cambian
              </p>
              <DiffList rows={diff} />
            </div>

            {preview && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
                  Antes / después, sobre una cotización de referencia
                </p>
                <dl className="space-y-1 rounded-lg bg-(--color-surface-2) px-3 py-2 text-xs">
                  <Row
                    label="Total USD"
                    before={fmtUsd(preview.before.totalUsd)}
                    after={fmtUsd(preview.after.totalUsd)}
                  />
                  <Row
                    label="Total Bs"
                    before={fmtBob(preview.before.totalBob)}
                    after={fmtBob(preview.after.totalBob)}
                  />
                  <Row
                    label="CIF"
                    before={fmtUsd(preview.before.cif)}
                    after={fmtUsd(preview.after.cif)}
                  />
                  <Row
                    label="Impuestos"
                    before={fmtUsd(preview.before.taxTotal)}
                    after={fmtUsd(preview.after.taxTotal)}
                  />
                </dl>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="btn btn-ghost">
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={!note.trim() || saving}
                className="btn btn-copper"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                Publicar
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function Row({
  label,
  before,
  after,
}: {
  label: string
  before: string
  after: string
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-(--color-ink-soft)">{label}</dt>
      <dd className="font-mono tabular-nums">
        <span className="text-(--color-ink-faint) line-through">{before}</span>
        {' → '}
        <strong>{after}</strong>
      </dd>
    </div>
  )
}
