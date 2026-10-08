import { boliviaToday } from '@/lib/dates'

/**
 * El vencimiento de un documento del vehículo (paso 4 de «chapería, llegadas y vencimientos»,
 * docs/diseno-chaperia-llegadas-vencimientos.md §13). La regla vive en la base —una línea en cada
 * copia de la cuenta de aprobados, `20261008150000`— y esto es su espejo: un documento con
 * `expires_on` anterior a HOY EN LA PAZ no cuenta (cuenta como si faltara). Vale todo el día D.
 *
 * Las fechas son `YYYY-MM-DD` (columnas `date`) y se comparan como texto: el orden lexicográfico de
 * ese formato es el cronológico, y así no entra ningún huso horario en la cuenta.
 */

/** Cuántos días antes se avisa «Vence en N d». Fijo en este paso: la ventana por tipo es del paso 5. */
export const EXPIRY_WARN_DAYS = 30

/**
 * ¿Cuenta hoy? El espejo de
 * `and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)`.
 * Sin fecha, cuenta como siempre.
 */
export function isDocumentInForce(
  expiresOn: string | null,
  today: string = boliviaToday(),
): boolean {
  return expiresOn == null || expiresOn >= today
}

/**
 * El mismo predicado como filtro de PostgREST (`.or(…)`), para las lecturas que ya piden sólo los
 * aprobados vivos y cuentan en TypeScript: la vista previa del lote, la lista de logística y la
 * lista de vehículos de un embarque o una declaración.
 */
export function inForceDocumentFilter(today: string = boliviaToday()): string {
  return `expires_on.is.null,expires_on.gte.${today}`
}

/** Días de `from` a `to` (fechas `YYYY-MM-DD`); negativo si `to` es anterior. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return Math.round(ms / 86_400_000)
}

/** `12/11/2026`, como lo dice la pantalla. Sin `Date`: no hay huso que corra el día. */
export function formatExpiryDate(expiresOn: string): string {
  const [y, m, d] = expiresOn.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Cómo está el vencimiento de UN documento, para pintarlo:
 *
 * - `none`: sin fecha.
 * - `ok`: vigente y faltan más de `EXPIRY_WARN_DAYS` días («Vence el 12/11/2026»).
 * - `soon`: vigente y faltan `EXPIRY_WARN_DAYS` o menos («Vence en N d»; `0` = vence hoy).
 * - `expired`: ya no cuenta («Vencido el 02/10/2026»).
 */
export type DocumentExpiryStatus =
  | { kind: 'none' }
  | { kind: 'ok'; expiresOn: string; daysLeft: number }
  | { kind: 'soon'; expiresOn: string; daysLeft: number }
  | { kind: 'expired'; expiresOn: string }

export function documentExpiryStatus(
  expiresOn: string | null,
  today: string = boliviaToday(),
): DocumentExpiryStatus {
  if (expiresOn == null) {
    return { kind: 'none' }
  }
  if (!isDocumentInForce(expiresOn, today)) {
    return { kind: 'expired', expiresOn }
  }
  const daysLeft = daysBetween(today, expiresOn)
  return daysLeft <= EXPIRY_WARN_DAYS
    ? { kind: 'soon', expiresOn, daysLeft }
    : { kind: 'ok', expiresOn, daysLeft }
}

/**
 * Los aprobados y vivos de un tipo que ya vencieron SIN un reemplazo vigente: lo que la carátula del
 * cajón Documentos cuenta como «vencido». Un tipo cuyo vencido ya tiene otro aprobado vigente no
 * suma (el requisito está cubierto), y uno por revisar o rechazado tampoco (no contaba de todos
 * modos). Se cuenta por TIPO, que es como la persona piensa el documento.
 */
export function expiredDocumentTypeCount(
  documents: readonly {
    document_type_id: string
    status: string
    expires_on: string | null
  }[],
  today: string = boliviaToday(),
): number {
  const expired = new Set<string>()
  const inForce = new Set<string>()
  for (const d of documents) {
    if (d.status !== 'approved') {
      continue
    }
    if (isDocumentInForce(d.expires_on, today)) {
      inForce.add(d.document_type_id)
    } else {
      expired.add(d.document_type_id)
    }
  }
  let n = 0
  for (const typeId of expired) {
    if (!inForce.has(typeId)) {
      n++
    }
  }
  return n
}
