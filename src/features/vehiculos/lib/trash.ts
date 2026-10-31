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

/**
 * H10 (docs/auditoria-coherencia.md): una espera de un repuesto a una fase de su
 * vehículo USA «no aplica» si el vehículo está en la papelera (docs/flujos-por-origen.md
 * §3.3), así que mandarlo allá le apaga esas esperas a sus repuestos. Una fila por
 * (fase de Repuestos que lleva la espera, fase del vehículo esperada), con cuántos
 * repuestos en curso dejan de esperar. Es lo que devuelve `vehicle_trash_wait_preview`.
 */
export interface TrashWaitLift {
  /** La fase de Repuestos que lleva la espera. */
  stateName: string
  /** La fase del vehículo que esa espera esperaba. */
  waitStateName: string
  /** Cuántos repuestos en curso dejan de esperar. */
  items: number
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
  /**
   * Aditivo (H10): `trash_preview` no lo trae, lo completa `previewTrash` con una llamada
   * aparte a `vehicle_trash_wait_preview`. Ausente = nada que decir (no hay esperas que se
   * apaguen, el llamante no lee Repuestos, el root no es de USA o la consulta falló). Es
   * información, no un bloqueo ni entra en el `fingerprint`.
   */
  waitLifts?: TrashWaitLift[]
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

/**
 * Lo que vuelve con una raíz USA al restaurarla (`trash_restore_preview`, desde
 * 20261031120000): las cotizaciones que este lote marcó ancladas a ella, las suyas que
 * quedaron en otro lote (no vuelven), documentos y pagos vivos, y si vuelve a verse en
 * la web. Sin montos.
 */
export interface TrashRestoreReturns {
  quotes: number
  quotes_elsewhere: number
  documents: number
  payments: number
  web: boolean
}

export interface TrashRestorePreviewRoot {
  origin: TrashOrigin
  id: string
  label: string | null
  /** Sólo USA. Ausente contra una base sin 20261031120000. */
  lot?: string | null
  conflict: TrashRestoreConflict | null
  advisory: string | null
  /** Sólo USA (`null` en China y Oficina). Ausente contra una base sin 20261031120000. */
  returns?: TrashRestoreReturns | null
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

/**
 * La frase de una espera que se apaga por la papelera (H10), con la concordancia de
 * singular/plural: «1 repuesto de «X» deja de esperar…», «3 repuestos de «X» dejan de
 * esperar…».
 */
export function waitLiftSentence(lift: TrashWaitLift): string {
  const one = lift.items === 1
  return `${lift.items} repuesto${one ? '' : 's'} de «${lift.stateName}» ${one ? 'deja' : 'dejan'} de esperar que el vehículo llegue a «${lift.waitStateName}» mientras esté en la papelera.`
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

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * Las frases de «qué vuelve» de una raíz al restaurarla, para el modal. Los números
 * salen de `trash_restore_preview` (nada fijo): una línea por cosa que no es cero, la
 * web si vuelve a publicarse, y lo que NO vuelve (cotizaciones en otro lote). Sin
 * `returns` (China, Oficina o una base vieja) no dice nada.
 */
export function restoreReturnLines(
  returns: TrashRestoreReturns | null | undefined,
): { comesBack: string[]; staysBehind: string[] } {
  if (!returns) {
    return { comesBack: [], staysBehind: [] }
  }
  const comesBack: string[] = []
  if (returns.quotes > 0) {
    comesBack.push(plural(returns.quotes, 'cotización', 'cotizaciones'))
  }
  if (returns.documents > 0) {
    comesBack.push(plural(returns.documents, 'documento', 'documentos'))
  }
  if (returns.payments > 0) {
    comesBack.push(plural(returns.payments, 'pago', 'pagos'))
  }
  if (comesBack.length === 0) {
    comesBack.push('No tiene cotizaciones, documentos ni pagos.')
  }
  if (returns.web) {
    comesBack.push('Vuelve a publicarse en la web.')
  }
  const staysBehind: string[] = []
  if (returns.quotes_elsewhere > 0) {
    const one = returns.quotes_elsewhere === 1
    staysBehind.push(
      `${plural(returns.quotes_elsewhere, 'cotización suya quedó', 'cotizaciones suyas quedaron')} en otro lote de la papelera y no ${one ? 'vuelve' : 'vuelven'} con él.`,
    )
  }
  return { comesBack, staysBehind }
}

/**
 * Lo que `vehicle_trash_lookup` le dice al cotizador sobre un lote pegado que está en
 * la papelera. Discriminado a propósito: a quien no puede restaurarlo le llega SÓLO que
 * existe — ni el lote de la papelera, ni el vehículo, ni su nombre.
 */
export type TrashedListing =
  | { canRestore: false }
  | {
      canRestore: true
      batchId: string
      vehicleId: string
      name: string
      lot: string
      imageUrl: string | null
      /** Cuántos MÁS en la papelera coinciden con lo pegado (se eligió uno). */
      extraMatches?: number
    }
