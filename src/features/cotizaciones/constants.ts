export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  auto: 'Auto',
  moto: 'Moto',
  hybrid: 'Híbrido',
  usa_chile: 'USA → Chile',
}

// "reported" es un valor legacy de solo lectura: report_quote ya no cambia el
// status (solo suma reports_count); status hoy sólo es 'active'|'invalid'
// (vía set_quote_status, admin/owner). "hidden" también existe en datos viejos.
//
// **Fuente única del vocabulario visible de `quotes.status`.** Hasta F12
// convivían tres tablas —esta, la del tab Cotizaciones del drawer de lead y la
// del tab del detalle de vehículo— que se contradecían: "Reportada" salía azul
// acá y roja en los otros dos. Mientras las clases `badge-*` no pintaban nada
// la contradicción era invisible; ahora no.
//
// `active` va SIN color a propósito: es el estado por defecto de casi todas
// las cotizaciones. Pintarlo de verde llena el listado de un color que deja de
// significar algo y compite con el badge preventa/final, que sí es pine.
export const STATUS_CLASS: Record<string, string> = {
  active: 'badge',
  reported: 'badge badge-rust',
  hidden: 'badge',
  invalid: 'badge badge-rust',
}

export const STATUS_LABEL: Record<string, string> = {
  active: 'Activa',
  reported: 'Reportada',
  hidden: 'Oculta',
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
 * Clases del badge de origen. `badge-copper`/`badge-pine` de `globals.css`:
 * hasta F0 no estaban definidas y este objeto reescribía el patrón a mano para
 * que "USA" y "China" no se vieran idénticos. Ya existen, y encima resuelven el
 * modo oscuro (los tokens `-ink`), cosa que la copia a mano no hacía.
 */
export const IMPORT_SOURCE_BADGE: Record<string, string> = {
  usa: 'badge badge-copper',
  china: 'badge badge-pine',
  office:
    'badge border-(--color-line-strong) bg-(--color-surface-3) text-(--color-ink-soft)',
}
