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

/**
 * Cuántos días antes se avisa «Vence en N d» de un documento con fecha cuyo TIPO no vence (la fecha
 * es opcional en cualquier documento desde el paso 4). En un tipo que vence manda su propia ventana
 * (`expiry_warn_days`, paso 5): `warnWindowDays`.
 */
export const EXPIRY_WARN_DAYS = 30

/**
 * Lo que dice el catálogo de un tipo que vence (paso 5, `document_types.expiry_mode`,
 * `default_validity_days`, `expiry_warn_days`). `null` = el tipo no vence.
 *
 * - `renew`: «Renovar» — el equipo sube uno nuevo.
 * - `request`: «Pedir la renovación» — hay que avisarle a alguien del equipo.
 */
export type DocumentExpiryMode = 'renew' | 'request'

export interface DocumentTypeExpiry {
  mode: DocumentExpiryMode
  /** Vigencia sugerida en días, para prellenar «Vence el». `null` = se carga a mano. */
  validityDays: number | null
  /** Cuántos días antes avisar. `null` = sólo el día que vence. */
  warnDays: number | null
}

/** Las tres columnas del catálogo, como las devuelve la base (o `null` sin tipo). */
export function documentTypeExpiry(
  row:
    | {
        expiry_mode: string | null
        default_validity_days: number | null
        expiry_warn_days: number | null
      }
    | null
    | undefined,
): DocumentTypeExpiry | null {
  if (row?.expiry_mode !== 'renew' && row?.expiry_mode !== 'request') {
    return null
  }
  return {
    mode: row.expiry_mode,
    validityDays: row.default_validity_days,
    warnDays: row.expiry_warn_days,
  }
}

/**
 * La ventana de «Vence en N d»: la del tipo si vence (`null` = sólo el día que vence, 0), o los 30
 * días del paso 4 para una fecha cargada en un tipo que no vence.
 */
export function warnWindowDays(typeExpiry: DocumentTypeExpiry | null): number {
  return typeExpiry ? (typeExpiry.warnDays ?? 0) : EXPIRY_WARN_DAYS
}

/** `date` (`YYYY-MM-DD`) más `days` días, sin huso. */
export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * «Vence el» sugerido al subir un documento de un tipo que vence: la emisión (o, sin emisión, hoy en
 * La Paz) más la vigencia del tipo. `null` sin vigencia configurada: la fecha se carga a mano.
 */
export function suggestedExpiry(
  issuedOn: string | null,
  validityDays: number | null,
  today: string = boliviaToday(),
): string | null {
  if (validityDays == null) {
    return null
  }
  return addDays(issuedOn ?? today, validityDays)
}

/**
 * Lo que se pide al subir un documento de un tipo que vence (individual del paso 5, común de
 * embarque o de declaración): «Vence el» obligatorio y «Emitido el» opcional. Los mensajes son los
 * mismos en las tres subidas. `null` = válido. Un vencimiento ya pasado se acepta, como siempre:
 * se sube el papel que se tiene, y el aviso de «vencido» lo dice después.
 */
export function validateUploadExpiry(
  expiresOn: string | null,
  issuedOn: string | null,
): string | null {
  if (!expiresOn) {
    return 'Cargá la fecha de vencimiento: este tipo de documento vence.'
  }
  if (issuedOn && expiresOn < issuedOn) {
    return 'El vencimiento no puede ser anterior a la fecha de emisión.'
  }
  return null
}

/**
 * El rechazo del CHECK `vehicle_documents_expires_on_check` (el vencimiento no puede ser anterior a
 * la emisión), dicho como se lee. Cualquier otro error pasa tal cual.
 */
export function documentWriteError(message: string): string {
  return message.includes('vehicle_documents_expires_on_check')
    ? 'El vencimiento no puede ser anterior a la fecha de emisión del documento.'
    : message
}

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
 * - `ok`: vigente y faltan más de `warnDays` días («Vence el 12/11/2026»).
 * - `soon`: vigente y faltan `warnDays` o menos («Vence en N d»; `0` = vence hoy).
 * - `expired`: ya no cuenta («Vencido el 02/10/2026»).
 *
 * `warnDays` es la ventana del tipo (`warnWindowDays`); sin pasarla, los 30 días del paso 4.
 */
export type DocumentExpiryStatus =
  | { kind: 'none' }
  | { kind: 'ok'; expiresOn: string; daysLeft: number }
  | { kind: 'soon'; expiresOn: string; daysLeft: number }
  | { kind: 'expired'; expiresOn: string }

export function documentExpiryStatus(
  expiresOn: string | null,
  today: string = boliviaToday(),
  warnDays: number = EXPIRY_WARN_DAYS,
): DocumentExpiryStatus {
  if (expiresOn == null) {
    return { kind: 'none' }
  }
  if (!isDocumentInForce(expiresOn, today)) {
    return { kind: 'expired', expiresOn }
  }
  const daysLeft = daysBetween(today, expiresOn)
  return daysLeft <= warnDays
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

/** Un tipo de documento como lo necesita el cajón: su nombre y si vence. */
export interface DocumentTypeInfo {
  name: string
  expiry: DocumentTypeExpiry | null
}

/**
 * Los tipos de documento por id, juntando lo que la pantalla tenga a mano: el catálogo
 * (`document_types` activos), los requisitos de las fases y los documentos ya subidos (que traen su
 * tipo aunque esté jubilado). El primero que lo nombra, gana; los tres salen de las mismas columnas.
 */
export function documentTypeInfoMap({
  documentTypes = [],
  requirements = [],
  documents = [],
}: {
  documentTypes?: readonly {
    id: string
    name: string
    expiry_mode: string | null
    default_validity_days: number | null
    expiry_warn_days: number | null
  }[]
  requirements?: readonly {
    documentTypeId: string
    documentTypeName: string
    documentTypeExpiry?: DocumentTypeExpiry | null
  }[]
  documents?: readonly {
    document_type_id: string
    document_type_name: string
    document_type_expiry: DocumentTypeExpiry | null
  }[]
}): ReadonlyMap<string, DocumentTypeInfo> {
  const map = new Map<string, DocumentTypeInfo>()
  for (const t of documentTypes) {
    map.set(t.id, { name: t.name, expiry: documentTypeExpiry(t) })
  }
  for (const r of requirements) {
    if (!map.has(r.documentTypeId)) {
      map.set(r.documentTypeId, {
        name: r.documentTypeName,
        expiry: r.documentTypeExpiry ?? null,
      })
    }
  }
  for (const d of documents) {
    if (!map.has(d.document_type_id)) {
      map.set(d.document_type_id, {
        name: d.document_type_name,
        expiry: d.document_type_expiry,
      })
    }
  }
  return map
}

/** La mayor fecha entre los aprobados de un tipo: la que vence (y la que leen los avisos). */
export function latestApprovedExpiry(
  documents: readonly {
    document_type_id: string
    status: string
    expires_on: string | null
  }[],
  documentTypeId: string,
): string | null {
  let latest: string | null = null
  for (const d of documents) {
    if (
      d.document_type_id === documentTypeId &&
      d.status === 'approved' &&
      d.expires_on != null &&
      (latest == null || d.expires_on > latest)
    ) {
      latest = d.expires_on
    }
  }
  return latest
}
