/**
 * Los cinco catálogos propios de repuestos (docs/repuestos-y-flujos.md §6.6).
 *
 * La clave (`key`) es la que acepta `_parts_catalog_meta()` en la base: lista
 * cerrada, y esta tabla es su espejo en TypeScript. Las dos se comparan en
 * `parts-catalogs.sql-parity.test.ts` contra el snapshot del catálogo — si una
 * cambia sin la otra, falla.
 *
 * Ninguna migración inserta valores: estas definiciones sólo describen para
 * qué sirve cada lista, no qué contiene.
 */
export const PARTS_CATALOG_KEYS = [
  'conditions',
  'transport_modes',
  'types',
  'origin_countries',
  'document_types',
] as const

export type PartsCatalogKey = (typeof PARTS_CATALOG_KEYS)[number]

export interface PartsCatalogDef {
  key: PartsCatalogKey
  /** Tabla de la base (para el test de paridad y para la actividad). */
  table: string
  /** Título de la lista, en plural. Es el mismo que usan los mensajes de la
   *  base («Ya existe «Usado» en Condiciones del repuesto»). */
  title: string
  /** Cómo se llama un valor, en minúscula y singular, para botones y
   *  mensajes: «Agregar condición». */
  singular: string
  /** Para qué sirve, en una línea. */
  description: string
}

export const PARTS_CATALOGS: readonly PartsCatalogDef[] = [
  {
    key: 'conditions',
    table: 'part_conditions',
    title: 'Condiciones del repuesto',
    singular: 'condición',
    description: 'Estado de la pieza al comprarla: nuevo original, usado…',
  },
  {
    key: 'transport_modes',
    table: 'part_transport_modes',
    title: 'Vías de transporte',
    singular: 'vía',
    description: 'Cómo viaja el repuesto: aéreo, marítimo, compra local…',
  },
  {
    key: 'types',
    table: 'part_types',
    title: 'Tipos de pieza',
    singular: 'tipo de pieza',
    description: 'Clasifica la pieza y define el tamaño de caja al cotizar.',
  },
  {
    key: 'origin_countries',
    table: 'part_origin_countries',
    title: 'Países de origen',
    singular: 'país',
    description: 'De dónde sale el repuesto.',
  },
  {
    key: 'document_types',
    table: 'part_document_types',
    title: 'Tipos de documento de repuestos',
    singular: 'tipo de documento',
    description:
      'Qué archivos se adjuntan a un repuesto: factura, guía, comprobante…',
  },
]

export function isPartsCatalogKey(value: unknown): value is PartsCatalogKey {
  return (
    typeof value === 'string' &&
    (PARTS_CATALOG_KEYS as readonly string[]).includes(value)
  )
}

export function partsCatalogDef(key: PartsCatalogKey): PartsCatalogDef {
  const def = PARTS_CATALOGS.find((c) => c.key === key)
  if (!def) {
    throw new Error(`Catálogo de repuestos desconocido: ${key}`)
  }
  return def
}
