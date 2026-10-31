'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { TransportRouteMeta } from '@/features/cotizaciones/components/transport-route-meta'
import { TransportRatesDealerTable } from '@/features/cotizaciones/dealer/components/quote/transport-rates-dealer-table'
import type { DealerContainer } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  loadTransportRoute,
  type RouteWithRates,
} from '@/features/cotizaciones/queries/transport-routes.client'

type RouteState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; route: RouteWithRates | null }

/**
 * Ayuda de la celda «Transporte» del cotizador dealer: los destinos de la ruta
 * `dealer` con su precio para 20 y para 40 Tn. Un clic aplica el precio del
 * contenedor de la cotización. Cambiar de contenedor después NO repone el
 * destino: el transporte vuelve a la fórmula, igual que el export híbrido
 * (`setContainer` en `use-dealer-quote.ts`).
 */
export function DealerTransportModal({
  open,
  onClose,
  container,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  container: DealerContainer
  onSelect: (price: number) => void
}) {
  const { canEdit } = useQuoteDefaults()
  const [state, setState] = useState<RouteState>({ status: 'loading' })

  // Al abrir, entra en estado de carga de inmediato (durante el render); el
  // efecto de abajo sólo dispara el fetch y aplica el resultado async.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setState({ status: 'loading' })
    }
  }

  const load = useCallback(() => {
    return loadTransportRoute('dealer').then(({ route, failed }) => {
      setState(failed ? { status: 'failed' } : { status: 'ready', route })
    })
  }, [])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  const route = state.status === 'ready' ? state.route : null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Precio de transporte · dealer USA"
      size="md"
    >
      {state.status === 'loading' ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : state.status === 'failed' ? (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-dashed border-(--color-line) p-4 text-center text-sm"
        >
          <p className="text-(--color-ink-soft)">
            No se pudieron cargar las tarifas de transporte.
          </p>
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => {
              setState({ status: 'loading' })
              load()
            }}
          >
            Reintentar
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {(canEdit || (route?.origins ?? []).length > 0) && (
            <TransportRouteMeta
              route={route}
              routeKey="dealer"
              defaultName="Transporte dealer USA"
              originsLabel="Sale desde:"
              onChanged={load}
            />
          )}

          {route ? (
            <>
              <p className="text-xs text-(--color-ink-faint)">
                Cotizas con contenedor de {container} Tn: haz clic en un precio
                de la columna resaltada para aplicarlo.
              </p>
              <TransportRatesDealerTable
                route={route}
                container={container}
                onSelect={(price) => {
                  onSelect(price)
                  onClose()
                }}
                onChanged={load}
              />
              {route.note && (
                <p className="text-xs text-(--color-ink-faint)">{route.note}</p>
              )}
            </>
          ) : (
            !canEdit && (
              <p className="rounded-lg border border-dashed border-(--color-line) p-4 text-center text-sm text-(--color-ink-faint)">
                Sin tarifas cargadas.
              </p>
            )
          )}
        </div>
      )}
    </Modal>
  )
}
