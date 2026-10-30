'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'
import { relativeTime } from '@/lib/utils'
import {
  fetchQuoteRevisions,
  type QuoteRevisionRow,
} from '@/features/cotizaciones/queries/quote-revisions.client'
import {
  quoteFieldLabel,
  quoteFieldValue,
} from '@/features/cotizaciones/lib/quote-field-labels'

/**
 * Historial de ediciones de la cotización: quién, cuándo y qué cambió.
 *
 * Fetch on-demand como el resto de tabs pesadas — el drawer abre sin ninguna
 * consulta porque `getQuotesList` ya trae el `QuoteDetail`.
 *
 * La RLS de `quote_revisions` limita la lectura al autor de la cotización y a
 * admin/owner, así que a un asesor ajeno la query le vuelve **vacía, sin
 * error**. Por eso el estado vacío no distingue "no hubo cambios" de "no podés
 * verlos": para quien no tiene permiso la tab ni siquiera se monta (ver
 * `quote-quick-drawer-body.tsx`).
 */
export function CambiosTab({
  quoteId,
  importSource,
}: {
  quoteId: string
  /** Para rotular las columnas que cambian de nombre según el origen. */
  importSource?: string | undefined
}) {
  const [rows, setRows] = useState<QuoteRevisionRow[] | null>(null)

  useEffect(() => {
    let alive = true
    fetchQuoteRevisions(quoteId)
      .then((r) => {
        if (alive) {
          setRows(r)
        }
      })
      .catch(() => {
        if (alive) {
          setRows([])
        }
      })
    return () => {
      alive = false
    }
  }, [quoteId])

  if (rows === null) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
        <Loader2 size={14} className="animate-spin" /> Cargando historial…
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-8 text-center text-sm text-(--color-ink-soft)">
        Esta cotización no se editó desde que se creó.
      </p>
    )
  }

  return (
    <ol className="space-y-3">
      {rows.map((rev) => {
        const fields = Object.entries(rev.changes)
        return (
          <li
            key={rev.id}
            className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
          >
            <p className="text-xs text-(--color-ink-faint)">
              <span className="font-medium text-(--color-ink-soft)">
                {rev.author?.full_name ?? 'Alguien'}
              </span>{' '}
              · {relativeTime(rev.changed_at)}
            </p>

            <ul className="mt-2 space-y-1">
              {fields.map(([field, change]) => (
                <li
                  key={field}
                  className="flex flex-wrap items-center gap-1.5 text-sm"
                >
                  <span className="text-(--color-ink-soft)">
                    {quoteFieldLabel(field, importSource)}
                  </span>
                  <span className="tabular-nums text-(--color-ink-faint) line-through">
                    {quoteFieldValue(field, change.from)}
                  </span>
                  <ArrowRight size={12} className="text-(--color-ink-faint)" />
                  <span className="font-medium tabular-nums">
                    {quoteFieldValue(field, change.to)}
                  </span>
                </li>
              ))}
            </ul>

            {rev.note ? (
              <p className="mt-2 text-xs text-(--color-ink-soft) italic">
                {rev.note}
              </p>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
