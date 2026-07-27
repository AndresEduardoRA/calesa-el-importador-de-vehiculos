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

export function TransportModal({
  open,
  onClose,
  isChile,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  isChile: boolean
  onSelect: (price: number) => void
}) {
  const [loading, setLoading] = useState(false)
  const [route, setRoute] = useState<RouteWithRates | null>(null)

  // Al abrir (o cambiar destino), entra en estado de carga de inmediato
  // (durante el render); el efecto de abajo sólo dispara el fetch async.
  const [prevKey, setPrevKey] = useState(`${open}:${isChile}`)
  const key = `${open}:${isChile}`
  if (key !== prevKey) {
    setPrevKey(key)
    if (open) {
      setLoading(true)
      setRoute(null)
    }
  }

  const load = useCallback((chile: boolean) => {
    return fetchTransportRoute(chile ? 'usa_chile' : 'usa_bolivia').then(
      (data) => {
        setRoute(data)
        setLoading(false)
      },
    )
  }, [])

  useEffect(() => {
    if (open) {
      load(isChile)
    }
  }, [open, isChile, load])

  const title = isChile
    ? 'Precio de transporte hasta Chile'
    : 'Precio de transporte hasta Bolivia'

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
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
            routeKey={isChile ? 'usa_chile' : 'usa_bolivia'}
            defaultName={
              isChile ? 'Transporte USA → Chile' : 'Transporte USA → Bolivia'
            }
            originsLabel="Aplica desde:"
            onChanged={() => load(isChile)}
          />

          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en un precio disponible para aplicarlo.
          </p>

          <TransportRatesTable
            route={route}
            officeLabel="Precio oficina"
            clientLabel="Precio cliente"
            onSelect={(price) => {
              onSelect(price)
              onClose()
            }}
            onChanged={() => load(isChile)}
          />
        </div>
      )}
    </Modal>
  )
}
