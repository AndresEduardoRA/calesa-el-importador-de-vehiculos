import type { DealerVehicle } from '@/types/database'
import {
  DEALER_VEHICLE_TYPES,
  type DealerVehicleType,
} from '@/features/catalogo/lib/dealer-vehicle-limits'

/**
 * Draft del formulario de una ficha dealer: TODO string, porque los `<input>`
 * lo son. La conversión a números/null vive en `dealerDraftToPayload`, y los
 * mismos chequeos que el servidor, en `invalidDealerPayload` (la base sigue
 * siendo la fuente de verdad: esto sólo cambia un error de Postgres por un
 * mensaje que se entiende).
 */
export interface DealerVehicleDraft {
  title: string
  brand: string
  model: string
  year: string
  trim: string
  mileage_mi: string
  vin: string
  color: string
  dealer_name: string
  dealer_location: string
  listing_url: string
  vehicle_type: DealerVehicleType
  dealer_price_new_usd: string
  dealer_price_used_usd: string
  /** `YYYY-MM-DD` (un `<input type="date">`), o vacío. Una fecha para los dos precios. */
  dealer_price_at: string
  note: string
}

/** Lo que viaja a las actions. Sin `is_active`: archivar es su propia acción. */
export interface DealerVehiclePayload {
  title: string
  brand: string | null
  model: string | null
  year: number | null
  trim: string | null
  mileage_mi: number | null
  vin: string | null
  color: string | null
  dealer_name: string | null
  dealer_location: string | null
  listing_url: string | null
  vehicle_type: DealerVehicleType
  dealer_price_new_usd: number | null
  dealer_price_used_usd: number | null
  dealer_price_at: string | null
  note: string | null
}

export function isDealerVehicleType(v: unknown): v is DealerVehicleType {
  return (DEALER_VEHICLE_TYPES as readonly string[]).includes(v as string)
}

/** Draft a partir de una ficha existente, o vacío para el alta (tipo `auto`, como la base). */
export function dealerDraftFromVehicle(
  v: DealerVehicle | null,
): DealerVehicleDraft {
  return {
    title: v?.title ?? '',
    brand: v?.brand ?? '',
    model: v?.model ?? '',
    year: v?.year != null ? String(v.year) : '',
    trim: v?.trim ?? '',
    mileage_mi: v?.mileage_mi != null ? String(v.mileage_mi) : '',
    vin: v?.vin ?? '',
    color: v?.color ?? '',
    dealer_name: v?.dealer_name ?? '',
    dealer_location: v?.dealer_location ?? '',
    listing_url: v?.listing_url ?? '',
    vehicle_type: isDealerVehicleType(v?.vehicle_type)
      ? v.vehicle_type
      : 'auto',
    dealer_price_new_usd:
      v?.dealer_price_new_usd != null ? String(v.dealer_price_new_usd) : '',
    dealer_price_used_usd:
      v?.dealer_price_used_usd != null ? String(v.dealer_price_used_usd) : '',
    dealer_price_at: v?.dealer_price_at ?? '',
    note: v?.note ?? '',
  }
}

function numOrNull(v: string): number | null {
  const t = v.trim()
  if (!t) {
    return null
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function textOrNull(v: string): string | null {
  return v.trim() || null
}

export function dealerDraftToPayload(
  draft: DealerVehicleDraft,
): DealerVehiclePayload {
  return {
    title: draft.title.trim(),
    brand: textOrNull(draft.brand),
    model: textOrNull(draft.model),
    year: numOrNull(draft.year),
    trim: textOrNull(draft.trim),
    mileage_mi: numOrNull(draft.mileage_mi),
    vin: textOrNull(draft.vin),
    color: textOrNull(draft.color),
    dealer_name: textOrNull(draft.dealer_name),
    dealer_location: textOrNull(draft.dealer_location),
    listing_url: textOrNull(draft.listing_url),
    vehicle_type: draft.vehicle_type,
    dealer_price_new_usd: numOrNull(draft.dealer_price_new_usd),
    dealer_price_used_usd: numOrNull(draft.dealer_price_used_usd),
    dealer_price_at: textOrNull(draft.dealer_price_at),
    note: textOrNull(draft.note),
  }
}

/**
 * Espeja los CHECK de `dealer_vehicles` (título, año, millas, enlace, tipo, cada
 * precio > 0 y «fecha sólo si hay algún precio»). Devuelve el motivo, o `null`.
 * Un precio sin fecha pasa: la pone el trigger. Lo usan el modal (antes de subir
 * nada) y la action (la que no se puede saltear).
 */
export function invalidDealerPayload(p: DealerVehiclePayload): string | null {
  if (!p.title.trim()) {
    return 'El título es obligatorio'
  }
  if (
    p.year != null &&
    (!Number.isInteger(p.year) || p.year < 1900 || p.year > 2100)
  ) {
    return 'El año debe estar entre 1900 y 2100'
  }
  if (
    p.mileage_mi != null &&
    (!Number.isInteger(p.mileage_mi) || p.mileage_mi < 0)
  ) {
    return 'Las millas deben ser un número entero, no negativo'
  }
  if (p.listing_url != null && !/^https?:\/\//i.test(p.listing_url)) {
    return 'El enlace debe empezar con http:// o https://'
  }
  if (!isDealerVehicleType(p.vehicle_type)) {
    return 'Tipo de vehículo inválido'
  }
  if (p.dealer_price_new_usd != null && !(p.dealer_price_new_usd > 0)) {
    return 'El precio nuevo debe ser mayor a cero'
  }
  if (p.dealer_price_used_usd != null && !(p.dealer_price_used_usd > 0)) {
    return 'El precio usado debe ser mayor a cero'
  }
  if (p.dealer_price_at != null) {
    if (p.dealer_price_new_usd == null && p.dealer_price_used_usd == null) {
      return 'La fecha del precio necesita al menos un precio'
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dealer_price_at)) {
      return 'La fecha del precio no es válida'
    }
  }
  return null
}

/** `2026-11-04` → `04/11/2026`, sin pasar por `Date` (una fecha sin hora no tiene huso). */
export function fmtDealerPriceDate(date: string | null | undefined): string {
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})/.exec(date) : null
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}
