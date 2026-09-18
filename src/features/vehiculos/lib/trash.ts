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

export interface TrashVehiclesResult {
  batch_id: string
  kind: 'single' | 'bulk'
  purge_after: string
  roots: TrashPreviewRoot[]
  quote_ids: string[]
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
