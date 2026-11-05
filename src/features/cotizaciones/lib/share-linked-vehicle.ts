import {
  CATALOG_BODY_STYLE_LABEL,
  CATALOG_CONDITION_LABEL,
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_FUEL_TYPE_LABEL,
  CATALOG_TRANSMISSION_LABEL,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { ShareLinkedVehicle } from '@/features/share/quote-share'

/**
 * Adaptador por origen: de la fila del vehículo de catálogo a lo que Compartir
 * muestra (nombre, fotos y características). Es el equivalente, para el modal,
 * de lo que `buildEditorQuote` hace para `/compartir/[id]`. Puro.
 *
 * **Lista blanca de campos.** Las filas traen precios de compra, FOB, notas
 * internas, VIN y placa; nada de eso sale en un texto que se manda a un cliente.
 * Por eso las columnas que pide `queries/share-linked-vehicle.client.ts` son las
 * de estos tipos y ninguna más.
 */

interface PhotoRow {
  url: string | null
  sort_order: number
}

/** Columnas de `catalog_vehicles` que Compartir lee. */
export interface ShareChinaRow {
  description: string
  brand: string | null
  model: string | null
  year: number | null
  condition: string | null
  mileage_km: number | null
  fuel_type: string | null
  displacement_cc: number | null
  drivetrain: string | null
  transmission: string | null
  body_style: string | null
  dimensions: string | null
  images: PhotoRow[] | null
}

/** Columnas de `office_vehicles` que Compartir lee. */
export interface ShareOfficeRow {
  title: string
  brand: string
  model: string | null
  year: number | null
  color: string | null
  condition: string | null
  mileage_km: number | null
  transmission: string | null
  fuel_type: string | null
  engine_type: string | null
  drivetrain: string | null
  body_style: string | null
  doors: number | null
  passengers: number | null
  images: PhotoRow[] | null
}

/**
 * Columna de `dealer_vehicles` que Compartir lee: **sólo las fotos**. El texto de una Compra dealer USA sigue siendo
 * su resumen (`dealerShareSummaryOf`), así que la ficha no aporta ni una característica, y eso cierra de raíz la fuga
 * de lo que no sale a un cliente: el dealer, la ubicación, el enlace, el VIN, la nota y el precio sugerido
 * (docs/catalogo-dealer.md §5). El nombre lo pone quien llama, no esta lectura.
 */
export interface ShareDealerRow {
  images: PhotoRow[] | null
}

export type ShareLinkedVehicleSource =
  | { source: 'china'; row: ShareChinaRow }
  | { source: 'office'; row: ShareOfficeRow }
  | { source: 'dealer'; row: ShareDealerRow }

type Fact = ShareLinkedVehicle['facts'][number]

/** `label[value]` si hay valor; vacío si no — para armar la lista sin ramas. */
function fact(
  label: string,
  value: string | number | null | undefined,
): Fact[] {
  if (value == null) {
    return []
  }
  const text = String(value).trim()
  return text === '' ? [] : [{ label, value: text }]
}

function labelOf(
  map: Record<string, string>,
  value: string | null,
): string | null {
  return value == null ? null : (map[value] ?? value)
}

function km(value: number | null): string | null {
  return value == null ? null : `${value.toLocaleString('es-BO')} km`
}

/** Por `sort_order`; el orden de un embed anidado no está garantizado. */
function sortedPhotos(images: PhotoRow[] | null): string[] {
  return [...(images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => img.url)
    .filter(
      (url): url is string => typeof url === 'string' && url.trim() !== '',
    )
}

export function toShareLinkedVehicle(
  src: ShareLinkedVehicleSource,
): ShareLinkedVehicle {
  if (src.source === 'china') {
    const r = src.row
    return {
      name: r.description,
      photos: sortedPhotos(r.images),
      facts: [
        ...fact('Marca', r.brand),
        ...fact('Modelo', r.model),
        ...fact('Año', r.year),
        ...fact('Condición', labelOf(CATALOG_CONDITION_LABEL, r.condition)),
        // Sólo tiene sentido en usados: en 'new' se ignora aunque la columna
        // traiga un valor viejo (mismo criterio que la ficha del catálogo).
        ...fact(
          'Kilometraje',
          r.condition === 'used' ? km(r.mileage_km) : null,
        ),
        ...fact('Combustible', labelOf(CATALOG_FUEL_TYPE_LABEL, r.fuel_type)),
        ...fact(
          'Cilindrada',
          r.displacement_cc == null ? null : `${r.displacement_cc} cc`,
        ),
        ...fact('Tracción', labelOf(CATALOG_DRIVETRAIN_LABEL, r.drivetrain)),
        ...fact(
          'Transmisión',
          labelOf(CATALOG_TRANSMISSION_LABEL, r.transmission),
        ),
        ...fact('Carrocería', labelOf(CATALOG_BODY_STYLE_LABEL, r.body_style)),
        ...fact('Dimensiones', r.dimensions),
      ],
    }
  }

  if (src.source === 'dealer') {
    // Sólo las fotos: ni nombre ni características de la ficha (ver `ShareDealerRow`). El nombre vacío no se
    // muestra: `buildVehicleText` toma el resumen de la cotización cuando hay uno.
    return { name: '', photos: sortedPhotos(src.row.images), facts: [] }
  }

  const r = src.row
  return {
    name: r.title,
    photos: sortedPhotos(r.images),
    facts: [
      ...fact('Marca', r.brand),
      ...fact('Modelo', r.model),
      ...fact('Año', r.year),
      ...fact('Color', r.color),
      ...fact('Condición', labelOf(CATALOG_CONDITION_LABEL, r.condition)),
      ...fact('Kilometraje', km(r.mileage_km)),
      ...fact(
        'Transmisión',
        labelOf(CATALOG_TRANSMISSION_LABEL, r.transmission),
      ),
      ...fact('Combustible', labelOf(CATALOG_FUEL_TYPE_LABEL, r.fuel_type)),
      ...fact('Motor', r.engine_type),
      ...fact('Tracción', labelOf(CATALOG_DRIVETRAIN_LABEL, r.drivetrain)),
      ...fact('Carrocería', labelOf(CATALOG_BODY_STYLE_LABEL, r.body_style)),
      ...fact('Puertas', r.doors),
      ...fact('Pasajeros', r.passengers),
    ],
  }
}
