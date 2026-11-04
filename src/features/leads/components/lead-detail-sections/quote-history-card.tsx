'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { FileText, Pencil, Plus } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { useUrlState } from '@/hooks/use-url-state'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { QuoteQuickDrawer } from '@/features/cotizaciones/components/quote-quick-drawer'
import { prefillParamsForQuote } from '@/features/cotizaciones/list/lib/prefill-params'
import {
  dealerContainerLabel,
  pairSiblingOf,
} from '@/features/cotizaciones/lib/quote-pairs'
import {
  displayDefaultsFor,
  type QuotePresentationSettings,
} from '@/features/configuracion/lib/quote-settings'
import type { LeadQuoteHistoryItem } from '@/features/leads/queries/lead-quote-history'

/**
 * Cotizaciones de un lead. Cada fila abre el mismo `QuoteQuickDrawer` del
 * listado de cotizaciones, así que el CRUD por rol es exactamente el que ya
 * imponen la RPC y las policies: eliminar (creador o admin/owner, vía
 * `delete_quote`), invalidar/reactivar (admin/owner, vía `set_quote_status`),
 * reportar, comentar, adjuntar y compartir.
 *
 * "Editar" reusa el flujo existente "Cotizar de nuevo" — abre el cotizador con
 * los valores precargados — porque es el único camino de escritura que hay: no
 * existe una acción de UPDATE sobre `quotes`.
 */
export function QuoteHistoryCard({
  quoteHistory,
  newQuoteHref,
  currentUserId,
  currentUserRole,
  displayDefaults,
  advisor,
}: {
  quoteHistory: LeadQuoteHistoryItem[]
  newQuoteHref: string
  currentUserId: string
  currentUserRole: string
  /** Default por origen — el lead puede tener cotizaciones de los tres. */
  displayDefaults: QuotePresentationSettings
  advisor: { name: string | null; phone: string | null }
}) {
  const [selectedId, setSelectedId] = useUrlState('cot', { history: 'push' })
  // Vuelve a esta ficha con el tab y la cotización abierta tal como estaban.
  const returnTo = useCurrentReturnTo()
  const { defaults, labels } = displayDefaults

  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'

  const selected = selectedId
    ? (quoteHistory.find((q) => q.id === selectedId) ?? null)
    : null

  // La otra versión de una pareja dealer 20/40: el historial nunca parte una pareja entre dos páginas, así que
  // está en `quoteHistory`.
  const selectedSibling = selected
    ? pairSiblingOf(selected, quoteHistory)
    : null

  // El id puede quedar huérfano al cambiar de página o al eliminar: se limpia
  // en vez de consultar la cotización por separado.
  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileText size={16} className="text-(--color-copper)" />
          Cotizaciones
          {quoteHistory.length > 0 && (
            <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {quoteHistory.length}
            </span>
          )}
        </h2>
        <Link href={newQuoteHref} className="btn btn-primary btn-sm">
          <Plus size={13} /> Nueva cotización
        </Link>
      </div>
      {quoteHistory.length > 0 ? (
        <ul className="space-y-2">
          {quoteHistory.map((q) => {
            // Espeja la policy "quotes: editar" (y la RPC `delete_quote`):
            // creador de la cotización o admin/owner.
            const canEdit = currentUserId === q.created_by || isAdminOrOwner
            const resolvedExchangeMode =
              q.exchange_mode ??
              displayDefaultsFor(defaults, q.import_source).exchangeMode
            // Una pareja dealer 20/40 se recotiza entera: el historial no la parte, la hermana está en la lista.
            const prefillParams = prefillParamsForQuote(
              q,
              resolvedExchangeMode,
              pairSiblingOf(q, quoteHistory),
            )

            return (
              <li key={q.id} className="flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(q.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-left text-sm transition-colors hover:border-(--color-copper)"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {q.title ?? q.vehicle?.name ?? 'Sin título'}
                      {q.import_source === 'dealer' &&
                        dealerContainerLabel(q.dealer_container) && (
                          <span className="ml-1.5 badge text-[10px] tabular-nums">
                            {dealerContainerLabel(q.dealer_container)}
                          </span>
                        )}
                      {q.kind === 'final' && (
                        <span className="ml-1.5 badge badge-pine text-[10px]">
                          Final
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-(--color-ink-faint)">
                      {relativeTime(q.created_at)}
                      {q.vehicle ? ` · ${q.vehicle.name}` : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-sm font-semibold">
                      {fmtUsd(q.computed_total_usd_blue ?? 0)}
                    </p>
                    <p className="text-xs text-(--color-ink-soft)">
                      {fmtBob(q.computed_total_bob ?? 0)}
                    </p>
                  </div>
                </button>

                {canEdit && (
                  <Link
                    href={withReturnTo(
                      `/cotizaciones/nuevo?${prefillParams.toString()}`,
                      returnTo,
                    )}
                    title="Editar (abre el cotizador con estos valores)"
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    <Pencil size={13} />
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cotizaciones para este lead.
        </p>
      )}

      <QuoteQuickDrawer
        quote={selected}
        onClose={() => setSelectedId(null)}
        tabParam="cottab"
        historyParam="cothist"
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        // `selected` puede ser null (nada abierto): el origen no importa
        // entonces, así que 'usa' es sólo un placeholder inerte.
        exchangeMode={
          displayDefaultsFor(defaults, selected?.import_source ?? 'usa')
            .exchangeMode
        }
        showBob={
          displayDefaultsFor(defaults, selected?.import_source ?? 'usa').showBob
        }
        advisor={advisor}
        exchangeLabels={labels}
        pairSibling={selectedSibling}
        onSelectPair={setSelectedId}
      />
    </Card>
  )
}
