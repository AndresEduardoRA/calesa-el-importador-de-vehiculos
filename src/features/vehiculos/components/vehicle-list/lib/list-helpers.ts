import type { Vehicle } from '@/types/database'

export function newQuoteHref(v: Vehicle): string {
  const params = new URLSearchParams({
    vehicle_id: v.id,
    vehicle_name: v.name,
    vehicle_lot: v.lot,
  })
  if (v.image_url) {
    params.set('vehicle_image', v.image_url)
  }
  return `/cotizaciones/nuevo?${params.toString()}`
}
