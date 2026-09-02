import type { Vehicle } from '@/types/database'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'

/**
 * Mapea un `Vehicle` ya cargado a los defaults del formulario de edición
 * (`editDefaults` de `ScrapedVehicleModal`). Síncrono a propósito: las dos
 * superficies que editan un vehículo (detalle, drawer del listado) ya tienen
 * el `Vehicle` completo en memoria, así que no hace falta repetir el fetch
 * que sí necesita `fetchVehicleById` (usado por el cotizador para su propio
 * "editar vehículo vinculado", donde solo se tiene el id).
 */
export function vehicleToFormDefaults(v: Vehicle): VehicleFormDefaults {
  return {
    lot: v.lot ?? '',
    name: v.name ?? '',
    source_url: v.source_url ?? '',
    vin: v.vin ?? '',
    year: v.year != null ? String(v.year) : '',
    transmission: v.transmission ?? '',
    color: v.color ?? '',
    mileage: v.mileage != null ? String(v.mileage) : '',
    location: v.location ?? '',
    engine_type: v.engine_type ?? '',
    cylinders: v.cylinders ?? '',
    drivetrain: v.drivetrain ?? '',
    fuel_type:
      v.fuel_type?.toLowerCase() === 'gas' ? 'Gasolina' : (v.fuel_type ?? ''),
    has_key: v.has_key != null ? String(v.has_key) : '',
    title_code: v.title_code ?? '',
    run_and_drive: v.run_and_drive != null ? String(v.run_and_drive) : 'false',
    image_url: v.image_url ?? '',
    image_url_2: v.image_url_2 ?? '',
    image_url_3: v.image_url_3 ?? '',
    image_url_4: v.image_url_4 ?? '',
    image_url_5: v.image_url_5 ?? '',
    auction_date: v.auction_date ?? '',
    auction_end_at: v.auction_end_at ?? '',
    yard_time_zone: v.yard_time_zone ?? undefined,
    auction_note: v.auction_note ?? '',
    sale_status: v.sale_status ?? 'UNKNOWN',
    sale_flags: v.sale_flags ?? [],
    buy_now_price: v.buy_now_price != null ? String(v.buy_now_price) : '',
    estimated_retail_value:
      v.estimated_retail_value != null ? String(v.estimated_retail_value) : '',
    primary_damage: v.primary_damage ?? '',
    secondary_damage: v.secondary_damage ?? '',
    vehicle_type: v.vehicle_type ?? '',
    body_style: v.body_style ?? '',
  }
}
