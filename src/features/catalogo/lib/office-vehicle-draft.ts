import type {
  CatalogFuelType,
  OfficeVehicle,
  TransmissionType,
} from '@/types/database'
import type { OfficeVehiclePayload } from '@/features/catalogo/actions/office-actions'
import type { OfficeCondition, OfficeStatus } from '@/features/catalogo/types'

export interface CustomField {
  key: string
  value: string
}

/**
 * Draft del formulario: TODO string, porque los `<input>` lo son. La conversión
 * a números/null vive en `draftToPayload`, en un solo lugar. Calco de
 * `src/features/cotizaciones/china/lib/catalog-vehicle-draft.ts`.
 */
export interface OfficeVehicleDraft {
  brand: string
  title: string
  model: string
  year: string
  vin: string
  plate: string
  color: string
  description: string
  note: string
  condition: '' | OfficeCondition
  mileage_km: string
  transmission: '' | TransmissionType
  fuel_type: '' | CatalogFuelType
  engine_type: string
  drivetrain: string
  body_style: string
  doors: string
  passengers: string
  price_usd: string
  price_bob: string
  min_price_usd: string
  is_negotiable: boolean
  accepts_trade_in: boolean
  status: OfficeStatus
  sold_price_usd: string
  location: string
  has_plates: boolean
  is_active: boolean
  sort_order: string
  custom_fields: CustomField[]
}

function customFieldsFromJson(cf: unknown): CustomField[] {
  if (!cf || typeof cf !== 'object' || Array.isArray(cf)) {
    return []
  }
  return Object.entries(cf as Record<string, unknown>).map(([key, value]) => ({
    key,
    value: String(value ?? ''),
  }))
}

/** Draft a partir de un vehículo existente, o vacío para el alta. */
export function draftFromOfficeVehicle(
  v: OfficeVehicle | null,
): OfficeVehicleDraft {
  return {
    brand: v?.brand ?? '',
    title: v?.title ?? '',
    model: v?.model ?? '',
    year: v?.year != null ? String(v.year) : '',
    vin: v?.vin ?? '',
    plate: v?.plate ?? '',
    color: v?.color ?? '',
    description: v?.description ?? '',
    note: v?.note ?? '',
    condition: (v?.condition as OfficeCondition | null) ?? '',
    mileage_km: v?.mileage_km != null ? String(v.mileage_km) : '',
    transmission: v?.transmission ?? '',
    fuel_type: v?.fuel_type ?? '',
    engine_type: v?.engine_type ?? '',
    drivetrain: v?.drivetrain ?? '',
    body_style: v?.body_style ?? '',
    doors: v?.doors != null ? String(v.doors) : '',
    passengers: v?.passengers != null ? String(v.passengers) : '',
    price_usd: v?.price_usd != null ? String(v.price_usd) : '',
    price_bob: v?.price_bob != null ? String(v.price_bob) : '',
    min_price_usd: v?.min_price_usd != null ? String(v.min_price_usd) : '',
    is_negotiable: v?.is_negotiable ?? false,
    accepts_trade_in: v?.accepts_trade_in ?? false,
    status: (v?.status as OfficeStatus | undefined) ?? 'available',
    sold_price_usd: v?.sold_price_usd != null ? String(v.sold_price_usd) : '',
    location: v?.location ?? '',
    has_plates: v?.has_plates ?? false,
    is_active: v?.is_active ?? true,
    sort_order: v?.sort_order != null ? String(v.sort_order) : '0',
    custom_fields: customFieldsFromJson(v?.custom_fields),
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

/**
 * Draft → payload de las acciones.
 *
 * `sold_at`, `reserved_for_lead_id`, `published_at` y `source_vehicle_id` no los
 * edita este formulario: se preservan del vehículo original (`prev`) para no
 * pisarlos con null al guardar. `sold_at` además lo estampa la acción cuando el
 * estado pasa a `sold` sin fecha.
 */
export function draftToOfficePayload(
  draft: OfficeVehicleDraft,
  prev: OfficeVehicle | null,
): OfficeVehiclePayload {
  // Nunca null: `custom_fields` es jsonb NOT NULL en la BD.
  const customFieldsObj =
    draft.custom_fields.length > 0
      ? Object.fromEntries(
          draft.custom_fields
            .filter((f) => f.key.trim())
            .map((f) => [f.key.trim(), f.value]),
        )
      : {}

  return {
    brand: draft.brand.trim(),
    title: draft.title.trim(),
    model: textOrNull(draft.model),
    year: numOrNull(draft.year),
    vin: textOrNull(draft.vin),
    plate: textOrNull(draft.plate),
    color: textOrNull(draft.color),
    description: textOrNull(draft.description),
    note: textOrNull(draft.note),
    condition: (draft.condition || null) as OfficeCondition | null,
    mileage_km: numOrNull(draft.mileage_km),
    transmission: (draft.transmission || null) as TransmissionType | null,
    fuel_type: (draft.fuel_type || null) as CatalogFuelType | null,
    engine_type: textOrNull(draft.engine_type),
    drivetrain: textOrNull(draft.drivetrain),
    body_style: textOrNull(draft.body_style),
    doors: numOrNull(draft.doors),
    passengers: numOrNull(draft.passengers),
    price_usd: numOrNull(draft.price_usd),
    price_bob: numOrNull(draft.price_bob),
    min_price_usd: numOrNull(draft.min_price_usd),
    is_negotiable: draft.is_negotiable,
    accepts_trade_in: draft.accepts_trade_in,
    status: draft.status,
    sold_price_usd: numOrNull(draft.sold_price_usd),
    location: textOrNull(draft.location),
    has_plates: draft.has_plates,
    is_active: draft.is_active,
    sort_order: numOrNull(draft.sort_order) ?? 0,
    custom_fields: customFieldsObj,
    // No editables acá: se conservan tal cual estaban.
    reserved_for_lead_id: prev?.reserved_for_lead_id ?? null,
    sold_at: prev?.sold_at ?? null,
    published_at: prev?.published_at ?? null,
    source_vehicle_id: prev?.source_vehicle_id ?? null,
  }
}
