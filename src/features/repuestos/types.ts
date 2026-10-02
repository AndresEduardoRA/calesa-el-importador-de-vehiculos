import type { PartsCatalogKey } from './lib/parts-catalogs'

/** Resultado de una server action de esta feature (mismo contrato que
 *  `ActionResult` de logística: `error` legible o `ok`). */
export interface ActionResult {
  ok?: boolean
  error?: string
}

/** Un valor de cualquiera de los cinco catálogos (misma forma en las cinco
 *  tablas). */
export interface PartsCatalogEntry {
  id: string
  name: string
  description: string | null
  sortOrder: number
  isActive: boolean
}

/** Un catálogo ya leído: sus valores en orden y, sólo para quien puede
 *  borrar, cuántas filas referencia cada uno (`id` → cantidad). */
export interface PartsCatalogData {
  key: PartsCatalogKey
  entries: PartsCatalogEntry[]
  referenceCounts: Record<string, number>
}

/** Lo que la feature necesita saber del usuario. Los componentes lo reciben
 *  por props y nunca comparan `role`. */
export interface PartsPermissions {
  /** `parts.catalog.write`: editar los catálogos. */
  canWriteCatalog: boolean
  /** Puede abrir `/configuracion/flujos` para armar las fases. */
  canConfigureFlow: boolean
}
