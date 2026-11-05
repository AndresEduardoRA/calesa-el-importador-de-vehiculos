'use client'

import { useEffect, useMemo, useState } from 'react'
import { toShareLinkedVehicle } from '@/features/cotizaciones/lib/share-linked-vehicle'
import {
  fetchShareLinkedVehicle,
  shareLinkedVehicleKey,
} from '@/features/cotizaciones/queries/share-linked-vehicle.client'
import { dealerShareSummaryOf } from '@/features/cotizaciones/dealer/lib/build-quote-dealer-export-data'
import type {
  ShareLinkedVehicle,
  ShareSummary,
} from '@/features/share/quote-share'
import type { QuoteDetail, QuoteWithLinks } from '@/features/cotizaciones/types'

type LinkRef = Pick<
  QuoteDetail,
  | 'import_source'
  | 'catalog_vehicle_id'
  | 'office_vehicle_id'
  | 'dealer_vehicle_id'
>

/**
 * Las fotos completas y las características del vehículo de catálogo de una
 * cotización China u Oficina, para el modal Compartir; de una Compra dealer USA con ficha vinculada,
 * sólo las fotos.
 *
 * Con `requested` en `false` no pide nada: la card se repite N veces por página
 * y el listado sólo trae la portada, así que esto se pide recién cuando alguien
 * abre Compartir (mismo gate que los adjuntos y la plantilla). USA y las
 * cotizaciones sin vehículo de catálogo (o sin ficha dealer) nunca piden nada.
 *
 * Devuelve la cotización con `linkedVehicle` (y `summary`, la de una compra
 * directa) puesto —lista para pasarle a
 * `ShareModal`— y `pending` mientras la lectura está en curso.
 */
export function useShareLinkedVehicle<Q extends LinkRef & QuoteWithLinks>(
  quote: Q,
  requested: boolean,
): {
  shareQuote: Q & {
    linkedVehicle: ShareLinkedVehicle | null
    summary: ShareSummary | null
  }
  pending: boolean
} {
  const key = shareLinkedVehicleKey(quote)
  const {
    import_source,
    catalog_vehicle_id,
    office_vehicle_id,
    dealer_vehicle_id,
  } = quote
  const [loaded, setLoaded] = useState<{
    key: string
    value: ShareLinkedVehicle | null
  } | null>(null)

  useEffect(() => {
    if (!requested || key == null) {
      return
    }
    let canceled = false
    fetchShareLinkedVehicle({
      import_source,
      catalog_vehicle_id,
      office_vehicle_id,
      dealer_vehicle_id,
    })
      .then((src) => ({ key, value: src ? toShareLinkedVehicle(src) : null }))
      // Un fallo de lectura deja Compartir sin fotos ni características, igual que
      // un vehículo escondido: el resto del modal sigue sirviendo.
      .catch(() => ({ key, value: null }))
      .then((result) => {
        if (!canceled) {
          setLoaded(result)
        }
      })
    return () => {
      canceled = true
    }
  }, [
    requested,
    key,
    import_source,
    catalog_vehicle_id,
    office_vehicle_id,
    dealer_vehicle_id,
  ])

  const value = loaded?.key === key ? loaded.value : null
  // El texto de una Compra dealer USA sale del resumen de la propia cotización
  // (contenedor, rubros y total); la ficha, si la hay, sólo aporta las fotos.
  const shareQuote = useMemo(
    () => ({
      ...quote,
      linkedVehicle: value,
      summary: dealerShareSummaryOf(quote),
    }),
    [quote, value],
  )

  return {
    shareQuote,
    pending: requested && key != null && loaded?.key !== key,
  }
}
