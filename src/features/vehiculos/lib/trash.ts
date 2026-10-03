/**
 * Tipos y helpers puros de la papelera (docs/papelera-vehiculos.md), sin I/O.
 * Compartidos por los tres orígenes: `vehiculos` (USA) los usa directo,
 * `catalogo` (Oficina) y `cotizaciones` (China) los importan desde acá — es
 * el mismo sentido que ya usa `cotizaciones` para el resto de `vehiculos`
 * (CLAUDE.md, "Dirección de dependencia entre features"); no hay ciclo
 * porque `vehiculos` no importa nada de esas dos features.
 */

export type TrashOrigin = 'usa' | 'china' | 'oficina'

export interface TrashRootRef {
  origin: TrashOrigin
  id: string
}

export interface TrashBlocker {
  code: string
  message: string
}

export interface TrashWarning {
  code: string
  message: string
  count?: number
  distinct_leads?: number
  /** `repuestos_en_curso`: hasta tres repuestos con su fase, y «y N más». */
  summary?: string
}

export interface TrashPreviewQuote {
  id: string
  kind: string
  status: string
  lead_id: string | null
  import_source: string
  has_invoice: boolean
}

export interface TrashPreviewLink {
  kind: 'vehicle_leads' | 'reserved_for_lead_id' | 'opportunities'
}

export interface TrashPreviewRoot {
  origin: TrashOrigin
  id: string
  exists: boolean
  allowed: boolean
  blockers: TrashBlocker[]
  warnings: TrashWarning[]
  quotes: TrashPreviewQuote[]
  links: TrashPreviewLink[]
}

export interface TrashPreview {
  roots: TrashPreviewRoot[]
  fingerprint: string
}

/**
 * Un vehículo que un lote dejó afuera, y por qué. Hoy sólo se informa el caso de
 * los repuestos en curso (docs/papelera-vehiculos.md §7); el resto de las
 * exclusiones de un lote siguen en silencio (§9).
 */
export interface TrashExcludedRoot {
  origin: TrashOrigin
  id: string
  code: 'repuestos_en_curso'
  label: string | null
  message: string
}

export interface TrashVehiclesResult {
  batch_id: string
  kind: 'single' | 'bulk'
  purge_after: string
  roots: TrashPreviewRoot[]
  quote_ids: string[]
  /**
   * Vacío fuera de un lote. Ausente contra una base que todavía no tiene la
   * migración 20261002380000 (B11): quien lo lea tolera ambas.
   */
  excluded?: TrashExcludedRoot[]
}

export interface TrashRestoreConflict {
  blocking: boolean
  reason: string
}

export interface TrashRestorePreviewRoot {
  origin: TrashOrigin
  id: string
  label: string | null
  conflict: TrashRestoreConflict | null
  advisory: string | null
}

export interface TrashRestorePreviewLink {
  kind: 'vehicle_leads' | 'reserved_for_lead_id' | 'opportunities'
  origin: TrashOrigin
  root_id: string
  lead_id: string | null
  opportunity_id: string | null
  will_relink: boolean
  reason: string | null
}

export interface TrashRestorePreview {
  batch: {
    id: string
    kind: 'single' | 'bulk' | 'legacy'
    status: 'trashed' | 'restored' | 'purged'
    created_at: string
    purge_after: string
    note: string | null
  }
  roots: TrashRestorePreviewRoot[]
  links: TrashRestorePreviewLink[]
  quotes_elsewhere: { quote_id: string; other_batch_id: string }[]
}

export interface TrashRestoreResult {
  restored: number
  restored_usa: string[]
  restored_china: string[]
  restored_oficina: string[]
  skipped: { origin: TrashOrigin; id: string; reason: string }[]
  fully_restored: boolean
  alreadyRestored?: boolean
}

export const TRASH_ORIGIN_LABEL: Record<TrashOrigin, string> = {
  usa: 'USA',
  china: 'China',
  oficina: 'Oficina',
}

/** Texto legible para el destino de un root en el listado de la papelera. */
export function trashOriginRoute(origin: TrashOrigin, id: string): string {
  if (origin === 'usa') {
    return `/vehiculos/${id}`
  }
  if (origin === 'china') {
    return `/vehiculos/china/${id}`
  }
  return `/vehiculos/oficina/${id}`
}

/** Días enteros que faltan para la purga (nunca negativo en la UI). */
export function daysUntil(iso: string): number {
  const ms = new Date(iso).getTime() - Date.now()
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)))
}

/**
 * Borrado por lotes (docs/papelera-vehiculos.md §9, etapa 8): candidatos
 * automáticos por origen. Sólo lectura — `trash_bulk_candidates` nunca marca
 * nada; la confirmación humana sigue yendo por `sendToTrash(roots, { kind:
 * 'bulk' })`, la misma RPC `trash_vehicles` de la etapa 5.
 */
export interface TrashBulkCandidate {
  origin: TrashOrigin
  id: string
  label: string | null
  identity: string | null
  reason: string
}

/** Los márgenes vigentes de §9, tal cual los define la función SQL — la UI
 * los muestra sin duplicarlos: "¿por qué no me propone éste?" se contesta
 * mirando la pantalla, no leyendo código. */
export interface TrashBulkMargins {
  max_roots: number
  recently_restored_days: number
  auction_days?: number
  created_days?: number
  quote_days?: number
  activity_days?: number
  scrape_days?: number
  contact_days?: number
  updated_days?: number
}

export interface TrashBulkCandidates {
  origin: TrashOrigin
  generated_at: string
  margins: TrashBulkMargins
  total_matched: number
  truncated: boolean
  candidates: TrashBulkCandidate[]
}
