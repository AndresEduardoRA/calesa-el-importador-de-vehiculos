'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { missingVariablesInPreview } from '@/features/cotizaciones/lib/card-templates/diagnostics'
import { CardTemplatePreview } from './card-template-preview'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

type PublishResult = { error: string } | { ok: true; version: number }

/**
 * Confirmación de publicar — espejo de `PublishConfirmModal`, con la tarjeta
 * renderizada antes/después en vez de una tabla de números: acá el «después»
 * de una plantilla es literalmente una imagen (docs/plantillas-cotizacion.md
 * §11, guardarraíl 2). Publicar sin haber visto la tarjeta renderizada deja
 * de ser posible: esta es la única puerta de publicar del editor.
 */
export function CardTemplatePublishModal({
  open,
  onClose,
  draftId,
  expectedPublishedId,
  oldDefinition,
  oldVersion,
  newDefinition,
  previewContext,
  originLabel,
  usage,
  onPublish,
  onDone,
}: {
  open: boolean
  onClose: () => void
  draftId: string
  expectedPublishedId: string
  oldDefinition: QuoteCardDefinition
  oldVersion: number | null
  newDefinition: QuoteCardDefinition
  previewContext: CardContext | null
  originLabel: string
  usage: CardTemplateUsage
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

  const missing = useMemo(
    () =>
      previewContext
        ? missingVariablesInPreview(newDefinition, previewContext)
        : [],
    [newDefinition, previewContext],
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
      if (res.error.includes('cambió desde que')) {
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
    <Modal open={open} onClose={onClose} title="Publicar plantilla" size="2xl">
      <div className="space-y-4">
        {staleError ? (
          <div className="flex flex-col gap-2 rounded-lg border border-(--color-rust-ink)/40 px-3 py-2 text-sm text-(--color-rust-ink)">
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
                htmlFor="card-template-publish-note"
                className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)"
              >
                Nota (obligatoria) — qué cambió y por qué
              </label>
              <textarea
                id="card-template-publish-note"
                autoFocus
                rows={2}
                className="input w-full"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder='Ej: corrige "GRUA" → "Grúa" y "exportacion" → "exportación"'
              />
            </div>

            <p className="text-xs text-(--color-ink-faint)">
              {usage.total > 0 ? (
                <>
                  Las {usage.total}{' '}
                  {usage.total === 1
                    ? `cotización de ${originLabel} que existe hoy`
                    : `cotizaciones de ${originLabel} que existen hoy`}{' '}
                  no {usage.total === 1 ? 'cambia' : 'cambian'} al publicar:
                  cada una conserva la versión con la que se guardó por última
                  vez ({usage.onPublished} con la v{oldVersion ?? '—'}). Desde
                  que publiques, las nuevas —y las existentes cuando alguien las
                  vuelva a guardar— salen con la v
                  {oldVersion != null ? oldVersion + 1 : ' nueva'}.
                </>
              ) : (
                <>
                  Todavía no hay cotizaciones de {originLabel}: publicar no
                  cambia nada fuera del editor. Desde que publiques, las nuevas
                  salen con la v{oldVersion != null ? oldVersion + 1 : ' nueva'}
                  .
                </>
              )}
            </p>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-(--color-ink-soft)">
                  Vigente (lo que se exporta hoy)
                </p>
                <CardTemplatePreview
                  definition={oldDefinition}
                  context={previewContext}
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-(--color-ink-soft)">
                  Nueva (lo que se va a exportar después de publicar)
                </p>
                <CardTemplatePreview
                  definition={newDefinition}
                  context={previewContext}
                />
              </div>
            </div>

            {missing.length > 0 && (
              <div className="rounded-lg border border-(--color-amber-ink)/40 bg-amber-50 px-3 py-2 text-xs text-(--color-amber-ink) dark:bg-amber-500/15">
                Esta cotización de referencia no tiene{' '}
                {missing.length === 1 ? 'la variable' : 'las variables'}{' '}
                <span className="font-mono">{missing.join(', ')}</span> — en la
                tarjeta se ven como fila oculta o «—». No bloquea publicar:
                puede ser una cotización anterior a esos campos.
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
