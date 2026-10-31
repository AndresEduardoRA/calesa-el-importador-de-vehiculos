import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import {
  HAS_KEY_OPTIONS,
  RUN_AND_DRIVE_OPTIONS,
  TRANSMISSION_OPTIONS,
} from '@/features/vehiculos/lib/form-fields'
import { sourceKeyFromUrl } from '@/features/vehiculos/lib/source-key'
import {
  IMAGE_URL_COLUMNS,
  MAX_VEHICLE_IMAGES,
  imagesToColumns,
  vehicleImageUrls,
} from '@/features/vehiculos/lib/vehicle-images'
import type { CopartScrapedData } from '@/features/vehiculos/lib/vehicle-auction/types'
import { DEFAULT_YARD_TZ, formatAuctionInstant } from '@/lib/dates'
import { phaseLockHint, type PhaseLock } from '@/lib/phase-lock'

/**
 * Actualizar un vehículo USA desde un scrape: los datos nuevos se MEZCLAN con la
 * fila guardada en vez de pisarla. Lógica pura (sin I/O ni React): la usa
 * `ScrapedVehicleModal` y la prueba `scrape-merge.test.ts`.
 *
 * Por qué hace falta: `updateVehicleFromForm` escribe TODAS las columnas del
 * formulario, y el formulario de una importación nacía sólo del scrape. Lo que
 * apibara no trae (cilindros, estado de la subasta, nota, zona del yard…) se
 * borraba, y lo que trae vacío vaciaba el guardado (con el VIN, el trigger H2
 * rechazaba el guardado en una fase que lo pide).
 *
 * Reglas (docs/DECISIONES.md, 2026-10-30, «Actualizar desde un scrape: mezclar»):
 *  - **Nunca vacía**: un valor del scrape vacío o ausente no entra; se conserva el
 *    guardado y el modal lo lista en `missing`.
 *  - **Gana el nuevo** por defecto, salvo `name` (protegido: el asesor lo ajusta).
 *  - Lo que el scrape nunca trae (`cylinders`, `sale_status`, `auction_note`…) no
 *    se toca: el formulario nace de lo guardado.
 *  - Fotos: se conservan las guardadas y las nuevas llenan los slots libres;
 *    ninguna guardada se descarta sin que aparezca en `photos.lost`.
 */

// ── Campos con regla ─────────────────────────────────────────────────────────

type FieldKind = 'text' | 'number' | 'select' | 'instant' | 'url'

export type MergeFieldKey =
  | 'lot'
  | 'name'
  | 'vin'
  | 'year'
  | 'color'
  | 'transmission'
  | 'mileage'
  | 'location'
  | 'drivetrain'
  | 'fuel_type'
  | 'engine_type'
  | 'body_style'
  | 'vehicle_type'
  | 'primary_damage'
  | 'secondary_damage'
  | 'title_code'
  | 'buy_now_price'
  | 'auction_end_at'
  | 'has_key'
  | 'run_and_drive'
  | 'source_url'

interface MergeField {
  key: MergeFieldKey
  label: string
  kind: FieldKind
  /** `protected`: si hay un valor guardado distinto, por defecto se conserva. */
  rule: 'wins' | 'protected'
  /** Opciones para mostrar el valor con su etiqueta (selects y sí/no). */
  options?: readonly { value: string; label: string }[]
  /** Otra clave del formulario que viaja con ésta (la fecha de calendario del remate). */
  companion?: keyof VehicleFormDefaults
}

/** En el orden en que se muestran en el diff. */
export const MERGE_FIELDS: readonly MergeField[] = [
  { key: 'lot', label: 'Lote', kind: 'text', rule: 'wins' },
  { key: 'name', label: 'Nombre', kind: 'text', rule: 'protected' },
  { key: 'vin', label: 'VIN', kind: 'text', rule: 'wins' },
  { key: 'year', label: 'Año', kind: 'number', rule: 'wins' },
  { key: 'color', label: 'Color', kind: 'text', rule: 'wins' },
  {
    key: 'vehicle_type',
    label: 'Tipo de vehículo',
    kind: 'text',
    rule: 'wins',
  },
  { key: 'body_style', label: 'Carrocería', kind: 'text', rule: 'wins' },
  {
    key: 'transmission',
    label: 'Transmisión',
    kind: 'select',
    rule: 'wins',
    options: TRANSMISSION_OPTIONS,
  },
  { key: 'drivetrain', label: 'Tren motriz', kind: 'text', rule: 'wins' },
  { key: 'engine_type', label: 'Motor', kind: 'text', rule: 'wins' },
  { key: 'fuel_type', label: 'Combustible', kind: 'text', rule: 'wins' },
  { key: 'mileage', label: 'Kilometraje', kind: 'number', rule: 'wins' },
  { key: 'location', label: 'Ubicación', kind: 'text', rule: 'wins' },
  { key: 'title_code', label: 'Código de título', kind: 'text', rule: 'wins' },
  {
    key: 'run_and_drive',
    label: 'Run & Drive',
    kind: 'select',
    rule: 'wins',
    options: RUN_AND_DRIVE_OPTIONS,
  },
  {
    key: 'has_key',
    label: '¿Tiene llave?',
    kind: 'select',
    rule: 'wins',
    options: HAS_KEY_OPTIONS,
  },
  { key: 'primary_damage', label: 'Daño primario', kind: 'text', rule: 'wins' },
  {
    key: 'secondary_damage',
    label: 'Daño secundario',
    kind: 'text',
    rule: 'wins',
  },
  { key: 'buy_now_price', label: 'Compra ya', kind: 'number', rule: 'wins' },
  {
    key: 'auction_end_at',
    label: 'Remate',
    kind: 'instant',
    rule: 'wins',
    companion: 'auction_date',
  },
  { key: 'source_url', label: 'Enlace', kind: 'url', rule: 'wins' },
]

// ── Del scrape al formulario ─────────────────────────────────────────────────

/** Lo traído por el scrape como valores del formulario (strings). */
export function scrapedToFormValues(
  lot: string,
  data?: CopartScrapedData,
): VehicleFormDefaults {
  if (!data) {
    return { lot }
  }
  return {
    lot: data.lot ?? lot,
    name: data.name,
    vin: data.vin,
    year: data.year != null ? String(data.year) : undefined,
    color: data.color,
    transmission: data.transmission,
    mileage: data.mileage != null ? String(data.mileage) : undefined,
    location: data.location,
    engine_type: data.engine_type,
    cylinders: data.cylinders,
    drivetrain: data.drivetrain,
    fuel_type:
      data.fuel_type?.toLowerCase() === 'gas' ? 'gasolina' : data.fuel_type,
    has_key: data.has_key != null ? String(data.has_key) : undefined,
    title_code: data.title_code,
    run_and_drive:
      data.run_and_drive != null ? String(data.run_and_drive) : undefined,
    image_url: data.images?.[0],
    image_url_2: data.images?.[1],
    image_url_3: data.images?.[2],
    image_url_4: data.images?.[3],
    image_url_5: data.images?.[4],
    all_images: data.images,
    auction_date: data.auction_date,
    auction_end_at: data.auction_end_at,
    yard_time_zone: data.yard_time_zone,
    sale_status: data.sale_status,
    sale_flags: data.sale_flags,
    buy_now_price:
      data.buy_now_price != null ? String(data.buy_now_price) : undefined,
    estimated_retail_value:
      data.estimated_retail_value != null
        ? String(data.estimated_retail_value)
        : undefined,
    primary_damage: data.primary_damage,
    secondary_damage: data.secondary_damage,
    vehicle_type: data.vehicle_type,
    body_style: data.body_style,
  }
}

// ── Comparar y mostrar ───────────────────────────────────────────────────────

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

/** Vacío = nada que decir: ausente, en blanco. (El `0` de un odómetro ya no llega: `parse.ts` lo descarta.) */
function isBlank(v: unknown): boolean {
  return str(v) === ''
}

function normText(v: string): string {
  return v.replace(/\s+/g, ' ').toLowerCase()
}

/** ¿Es el mismo valor? Sin distinguir mayúsculas ni espacios; los instantes por instante, no por texto. */
function sameValue(kind: FieldKind, a: string, b: string): boolean {
  switch (kind) {
    case 'number':
      return Number(a) === Number(b)
    case 'instant': {
      const ta = new Date(a).getTime()
      const tb = new Date(b).getTime()
      return Number.isNaN(ta) || Number.isNaN(tb) ? a === b : ta === tb
    }
    case 'url': {
      const ka = sourceKeyFromUrl(a)
      const kb = sourceKeyFromUrl(b)
      return ka != null && ka === kb ? true : normText(a) === normText(b)
    }
    default:
      return normText(a) === normText(b)
  }
}

/** El valor tal como lo lee una persona. */
export function displayValue(
  field: Pick<MergeField, 'kind' | 'options'>,
  raw: string,
  yardTimeZone?: string,
): string {
  if (isBlank(raw)) {
    return '—'
  }
  if (field.kind === 'instant') {
    return formatAuctionInstant(raw, yardTimeZone || DEFAULT_YARD_TZ)
  }
  const option = field.options?.find((o) => o.value === raw)
  return option?.label ?? raw
}

// ── Fotos ────────────────────────────────────────────────────────────────────

export interface PhotoMerge {
  /** Las guardadas, en orden. */
  saved: string[]
  /** Por defecto: las guardadas en sus slots y las nuevas en los libres. */
  proposed: string[]
  /** Alternativa: las primeras 5 del scrape. */
  scrape: string[]
  /** Guardadas que la alternativa «scrape» descartaría. */
  lost: string[]
  /** Nuevas que la propuesta suma. */
  added: string[]
  /** Todas las que el selector «elegir 5» puede ofrecer: scrape + guardadas. */
  all: string[]
}

function unique(urls: readonly string[]): string[] {
  return [...new Set(urls.map((u) => u.trim()).filter(Boolean))]
}

/** `null` si no hay nada que mostrar: el scrape no trae fotos, o no suma ni descarta ninguna. */
export function mergePhotos(
  savedUrls: readonly string[],
  scrapedUrls: readonly string[],
): PhotoMerge | null {
  const saved = unique(savedUrls).slice(0, MAX_VEHICLE_IMAGES)
  const scraped = unique(scrapedUrls)
  if (scraped.length === 0) {
    return null
  }
  const room = MAX_VEHICLE_IMAGES - saved.length
  const proposed = [
    ...saved,
    ...scraped.filter((u) => !saved.includes(u)).slice(0, Math.max(room, 0)),
  ]
  const scrape = scraped.slice(0, MAX_VEHICLE_IMAGES)
  const lost = saved.filter((u) => !scrape.includes(u))
  const added = proposed.filter((u) => !saved.includes(u))
  if (lost.length === 0 && added.length === 0) {
    return null
  }
  return {
    saved,
    proposed,
    scrape,
    lost,
    added,
    all: unique([...scraped, ...saved]),
  }
}

/** `saved`: sólo las guardadas · `proposed`: guardadas + nuevas (por defecto) · `scrape`: las del scrape. */
export type PhotoChoice = 'saved' | 'proposed' | 'scrape'

/** Las 5 columnas del formulario (`''` en los huecos) para una lista de fotos. */
export function photoDefaults(urls: readonly string[]): VehicleFormDefaults {
  const cols = imagesToColumns([...urls])
  return Object.fromEntries(
    IMAGE_URL_COLUMNS.map((c) => [c, cols[c] ?? '']),
  ) as VehicleFormDefaults
}

// ── La mezcla ────────────────────────────────────────────────────────────────

export type Choice = 'saved' | 'new'

export interface FieldChange {
  key: MergeFieldKey
  label: string
  /** Lo guardado (`''` si estaba vacío: el scrape lo completa). */
  saved: string
  /** Lo que trae el scrape. */
  incoming: string
  savedLabel: string
  incomingLabel: string
  /** Qué queda por defecto en el formulario. */
  defaultChoice: Choice
  /** `name`: se conserva lo guardado salvo que la persona elija el nuevo. */
  protectedByDefault: boolean
  /** El cambio de VIN: puede ser otro vehículo. */
  identity: boolean
  /** El campo estaba vacío y el scrape lo llena (no hay nada que perder). */
  fills: boolean
}

export interface ScrapeMerge {
  /** El formulario de partida: lo guardado, con lo nuevo encima según `defaultChoice`. */
  merged: VehicleFormDefaults
  changes: FieldChange[]
  /** Etiquetas de los campos iguales. */
  unchanged: string[]
  /** Etiquetas de lo que el scrape no trajo y hay guardado: se conserva. */
  missing: string[]
  photos: PhotoMerge | null
}

export function mergeScrapeOntoStored(
  stored: VehicleFormDefaults,
  incoming: VehicleFormDefaults,
): ScrapeMerge {
  const yardTz = stored.yard_time_zone
  let merged: VehicleFormDefaults = { ...stored }
  const changes: FieldChange[] = []
  const unchanged: string[] = []
  const missing: string[] = []

  for (const field of MERGE_FIELDS) {
    const saved = str(stored[field.key])
    const next = str(incoming[field.key])
    if (isBlank(next)) {
      if (!isBlank(saved) && field.key !== 'lot' && field.key !== 'name') {
        missing.push(field.label)
      }
      continue
    }
    if (!isBlank(saved) && sameValue(field.kind, saved, next)) {
      unchanged.push(field.label)
      continue
    }
    const fills = isBlank(saved)
    const protectedByDefault = field.rule === 'protected' && !fills
    const defaultChoice: Choice = protectedByDefault ? 'saved' : 'new'
    changes.push({
      key: field.key,
      label: field.label,
      saved,
      incoming: next,
      savedLabel: displayValue(field, saved, yardTz),
      incomingLabel: displayValue(field, next, yardTz),
      defaultChoice,
      protectedByDefault,
      identity: field.key === 'vin' && !fills,
      fills,
    })
    if (defaultChoice === 'new') {
      merged = withValue(merged, field, next, incoming)
    }
  }

  const photos = mergePhotos(
    vehicleImageUrls({
      image_url: stored.image_url ?? null,
      image_url_2: stored.image_url_2 ?? null,
      image_url_3: stored.image_url_3 ?? null,
      image_url_4: stored.image_url_4 ?? null,
      image_url_5: stored.image_url_5 ?? null,
    }),
    incoming.all_images ?? [],
  )
  if (photos) {
    merged = { ...merged, ...photoDefaults(photos.proposed) }
  }
  // El selector «elegir 5» ofrece las nuevas y las guardadas, estén o no en el scrape.
  merged = {
    ...merged,
    all_images: photos ? photos.all : stored.all_images,
  }

  return { merged, changes, unchanged, missing, photos }
}

function withValue(
  base: VehicleFormDefaults,
  field: MergeField,
  value: string,
  source: VehicleFormDefaults,
): VehicleFormDefaults {
  const next: VehicleFormDefaults = { ...base, [field.key]: value }
  if (field.companion) {
    // La fecha de calendario del remate viaja con el instante.
    ;(next as Record<string, unknown>)[field.companion] =
      source[field.companion]
  }
  return next
}

/**
 * Pone `choice` en un campo de `base` (el formulario vivo, con lo que la persona ya
 * tocó): sólo cambia ese campo (y su compañero), el resto queda como está.
 */
export function applyChoice(
  base: VehicleFormDefaults,
  change: FieldChange,
  choice: Choice,
  stored: VehicleFormDefaults,
  incoming: VehicleFormDefaults,
): VehicleFormDefaults {
  const field = MERGE_FIELDS.find((f) => f.key === change.key)!
  const source = choice === 'saved' ? stored : incoming
  return withValue(base, field, str(source[field.key]), source)
}

/** Idem para las fotos. */
export function applyPhotoChoice(
  base: VehicleFormDefaults,
  photos: PhotoMerge,
  choice: PhotoChoice,
): VehicleFormDefaults {
  return {
    ...base,
    ...photoDefaults(photos[choice]),
  }
}

// ── VIN y la fase ────────────────────────────────────────────────────────────

function normVin(v: string | null | undefined): string {
  return (v ?? '').trim().toUpperCase()
}

/**
 * El aviso que hay que dar ANTES de guardar si el VIN final difiere del guardado y
 * la fase actual lo pide (`vehicle.vin` bloqueante, H2). La base sólo rechaza
 * vaciarlo; cambiarlo a otro no vacío lo acepta, pero es el dato que identifica al
 * vehículo y la fase lo exige. `null` = nada que avisar.
 */
export function vinChangeWarning(
  lock: PhaseLock | null | undefined,
  savedVin: string | null | undefined,
  finalVin: string | null | undefined,
): string | null {
  const saved = normVin(savedVin)
  const final = normVin(finalVin)
  if (!lock || !lock.fieldKeys.includes('vehicle.vin') || !saved) {
    return null
  }
  if (final === saved) {
    return null
  }
  if (!final) {
    return phaseLockHint(lock.phaseName)
  }
  return `El VIN cambia de ${saved} a ${final} y el vehículo está en «${lock.phaseName}», que pide el VIN. La base lo acepta; confirmá que es el mismo vehículo.`
}

/**
 * El formulario vivo como defaults: lo que la persona ya tiene escrito, para
 * rearmar el formulario (que usa `defaultValue`) sin perderlo cuando cambia una
 * elección del diff. `sale_flags` es un campo repetido; el resto, un valor por nombre.
 */
export function formDataToDefaults(
  fd: FormData,
  allImages?: string[] | undefined,
): VehicleFormDefaults {
  const out: Record<string, unknown> = {}
  for (const key of new Set(fd.keys())) {
    out[key] =
      key === 'sale_flags'
        ? fd.getAll(key).map(String)
        : String(fd.get(key) ?? '')
  }
  if (allImages) {
    out['all_images'] = allImages
  }
  return out as VehicleFormDefaults
}
