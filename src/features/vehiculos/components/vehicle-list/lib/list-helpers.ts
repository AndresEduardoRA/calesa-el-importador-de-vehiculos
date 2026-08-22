import { withReturnTo } from '@/lib/return-to'
import type { Vehicle } from '@/types/database'

/**
 * Con `returnTo`, el cotizador vuelve a la pantalla del vehículo al guardar;
 * sin él se comporta como siempre (aterriza en el detalle de la cotización).
 */
export function newQuoteHref(v: Vehicle, returnTo?: string): string {
  const params = new URLSearchParams({
    vehicle_id: v.id,
    vehicle_name: v.name,
    vehicle_lot: v.lot,
  })
  if (v.image_url) {
    params.set('vehicle_image', v.image_url)
  }
  return withReturnTo(`/cotizaciones/nuevo?${params.toString()}`, returnTo)
}
