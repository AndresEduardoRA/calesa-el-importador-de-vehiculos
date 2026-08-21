export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  auto: 'Auto',
  moto: 'Moto',
  hybrid: 'Híbrido',
  usa_chile: 'USA → Chile',
}

// "reported" es un valor legacy de solo lectura: report_quote ya no cambia el
// status (solo suma reports_count); status hoy sólo es 'active'|'invalid'
// (vía set_quote_status, admin/owner).
export const STATUS_CLASS: Record<string, string> = {
  active: 'badge badge-pine',
  reported: 'badge badge-copper',
  invalid: 'badge badge-rust',
}

export const STATUS_LABEL: Record<string, string> = {
  active: 'Activa',
  reported: 'Reportada',
  invalid: 'Inválida',
}

export const KIND_LABEL: Record<string, string> = {
  preliminary: 'Preventa',
  final: 'Final',
}

/**
 * Vocabulario visible de `quotes.import_source`. Única fuente: lo consumen el
 * badge del listado, el mini-detalle, el historial y las opciones del filtro,
 * que antes repetían el mismo ternario cada uno.
 */
export const IMPORT_SOURCE_LABEL: Record<string, string> = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
}

/**
 * Clases del badge de origen.
 *
 * Se pintan con variables del tema y NO con `badge-pine`/`badge-copper`: esas
 * clases se usan en más de diez archivos del repo pero **no están definidas en
 * `globals.css`**, así que hasta ahora los badges "USA" y "China" se veían
 * idénticos. Es el mismo motivo por el que el badge preventa/final de
 * `quote-card.tsx` ya usaba variables. (Revivir las clases muertas del resto de
 * las features es un pase aparte.)
 */
export const IMPORT_SOURCE_BADGE: Record<string, string> = {
  usa: 'badge border-(--color-copper)/40 bg-(--color-copper-soft) text-(--color-copper)',
  china:
    'badge border-(--color-pine)/40 bg-(--color-pine-soft) text-(--color-pine)',
  office:
    'badge border-(--color-line-strong) bg-(--color-surface-3) text-(--color-ink-soft)',
}
