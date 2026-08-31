import type {
  CatalogVehicle,
  CatalogFuelType,
  CatalogDrivetrain,
  CatalogBodyStyle,
  TransmissionType,
} from '@/types/database'

export interface CustomField {
  key: string
  value: string
}

/** `condition` es `text` libre en la BD; el form ofrece 'new'/'used' o sin elegir. */
type DraftCondition = '' | 'new' | 'used'

export interface VehicleDraft {
  category_id: string
  description: string
  model: string
  fob_usd: string
  purchase_price_china: string
  dimensions: string
  qty_per_40hq: string
  condition: DraftCondition
  year: string
  fuel_type: '' | CatalogFuelType
  brand: string
  displacement_cc: string
  drivetrain: '' | CatalogDrivetrain
  transmission: '' | TransmissionType
  body_style: '' | CatalogBodyStyle
  mileage_km: string
  custom_fields: CustomField[]
  note: string
  is_active: boolean
  sort_order: string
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

/** Construye el draft del formulario a partir de un vehículo del catálogo (o vacío). */
export function draftFromVehicle(
  v: CatalogVehicle | null,
  defaultCategoryId: string,
): VehicleDraft {
  return {
    category_id: v?.category_id ?? defaultCategoryId,
    description: v?.description ?? '',
    model: v?.model ?? '',
    fob_usd: v?.fob_usd != null ? String(v.fob_usd) : '',
    purchase_price_china:
      v?.purchase_price_china != null ? String(v.purchase_price_china) : '',
    dimensions: v?.dimensions ?? '',
    qty_per_40hq: v?.qty_per_40hq != null ? String(v.qty_per_40hq) : '',
    condition: (v?.condition as 'new' | 'used' | null) ?? '',
    year: v?.year != null ? String(v.year) : '',
    fuel_type: (v?.fuel_type as CatalogFuelType | null) ?? '',
    brand: v?.brand ?? '',
    displacement_cc:
      v?.displacement_cc != null ? String(v.displacement_cc) : '',
    drivetrain: (v?.drivetrain as CatalogDrivetrain | null) ?? '',
    transmission: (v?.transmission as TransmissionType | null) ?? '',
    body_style: (v?.body_style as CatalogBodyStyle | null) ?? '',
    mileage_km: v?.mileage_km != null ? String(v.mileage_km) : '',
    custom_fields: customFieldsFromJson(v?.custom_fields),
    note: v?.note ?? '',
    is_active: v?.is_active ?? true,
    sort_order: v?.sort_order != null ? String(v.sort_order) : '0',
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

/** Mapea el draft del formulario al payload que esperan las acciones de catálogo. */
export function draftToPayload(draft: VehicleDraft) {
  // Nunca null: custom_fields es jsonb NOT NULL en DB (default '{}' solo
  // aplica si la clave se omite, no si llega null).
  const customFieldsObj =
    draft.custom_fields.length > 0
      ? Object.fromEntries(
          draft.custom_fields
            .filter((f) => f.key.trim())
            .map((f) => [f.key.trim(), f.value]),
        )
      : {}

  // Defensivo, no solo de UI: garantiza la limpieza sin importar cómo llegó
  // el draft a este estado (no depende de que el onChange del modal haya
  // corrido). "Km solo si usado" y "cilindrada sin sentido en eléctrico" son
  // reglas de formulario, no CHECK — ver 20260901050000_catalog_ficha_tecnica.sql.
  const mileageKm =
    draft.condition === 'used' ? numOrNull(draft.mileage_km) : null
  const displacementCc =
    draft.fuel_type === 'electric' ? null : numOrNull(draft.displacement_cc)

  return {
    category_id: draft.category_id,
    description: draft.description.trim(),
    model: draft.model.trim() || null,
    fob_usd: numOrNull(draft.fob_usd),
    purchase_price_china: numOrNull(draft.purchase_price_china),
    dimensions: draft.dimensions.trim() || null,
    qty_per_40hq: numOrNull(draft.qty_per_40hq),
    condition: (draft.condition || null) as 'new' | 'used' | null,
    year: numOrNull(draft.year),
    fuel_type: (draft.fuel_type || null) as CatalogFuelType | null,
    brand: draft.brand.trim() || null,
    displacement_cc: displacementCc,
    drivetrain: (draft.drivetrain || null) as CatalogDrivetrain | null,
    transmission: (draft.transmission || null) as TransmissionType | null,
    body_style: (draft.body_style || null) as CatalogBodyStyle | null,
    mileage_km: mileageKm,
    custom_fields: customFieldsObj,
    note: draft.note.trim() || null,
    is_active: draft.is_active,
    sort_order: numOrNull(draft.sort_order) ?? 0,
  }
}
