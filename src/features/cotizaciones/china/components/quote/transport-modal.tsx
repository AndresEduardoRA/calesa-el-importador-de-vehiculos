'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { TransportRatesTable } from '@/features/cotizaciones/components/transport-rates-table'
import { TransportRouteMeta } from '@/features/cotizaciones/components/transport-route-meta'
import {
  fetchTransportRoute,
  type RouteWithRates,
} from '@/features/cotizaciones/queries/transport-routes.client'
import type { PriceType } from '@/features/cotizaciones/types'

export function ChinaTransportModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  onSelect: (price: number) => void
}) {
  const [priceType, setPriceType] = useState<PriceType>('client')
  const [loading, setLoading] = useState(false)
  const [route, setRoute] = useState<RouteWithRates | null>(null)

  // Al abrir, entra en estado de carga de inmediato (durante el render);
  // el efecto de abajo sólo dispara el fetch y aplica el resultado async.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setLoading(true)
      setRoute(null)
    }
  }

  const load = useCallback(() => {
    return fetchTransportRoute('china').then((data) => {
      setRoute(data)
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  const selectedLabel =
    priceType === 'office' ? 'Precio de transporte' : 'Para vendedores'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Precio de transporte (China)"
      size="sm"
    >
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <TransportRouteMeta
            route={route}
            routeKey="china"
            defaultName="Transporte China"
            originsLabel="Origen:"
            onChanged={load}
          />

          {/* Selector de tarifa */}
          <div>
            <p className="mb-1.5 text-xs text-(--color-ink-soft)">
              Tipo de tarifa:
            </p>

            <div
              className="inline-flex rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1"
              role="group"
              aria-label="Tipo de tarifa"
            >
              <button
                type="button"
                onClick={() => setPriceType('office')}
                className={[
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  priceType === 'office'
                    ? 'bg-(--color-copper) text-white shadow-sm'
                    : 'text-(--color-ink-soft) hover:text-(--color-ink)',
                ].join(' ')}
              >
                Oficina
              </button>

              <button
                type="button"
                onClick={() => setPriceType('client')}
                className={[
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  priceType === 'client'
                    ? 'bg-(--color-copper) text-white shadow-sm'
                    : 'text-(--color-ink-soft) hover:text-(--color-ink)',
                ].join(' ')}
              >
                Cliente
              </button>
            </div>
          </div>

          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en una fila para aplicar el {selectedLabel.toLowerCase()}.
          </p>

          <TransportRatesTable
            route={route}
            priceType={priceType}
            officeLabel="Precio de transporte"
            clientLabel="Para vendedores"
            hideUnavailable
            onSelect={(price) => {
              onSelect(price)
              onClose()
            }}
            onChanged={load}
          />

          {route?.note && (
            <p className="text-xs text-(--color-ink-faint)">{route.note}</p>
          )}
        </div>
      )}
    </Modal>
  )
}
