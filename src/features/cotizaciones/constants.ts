import {
  EXCHANGE_MODES_BY_SOURCE,
  type ExchangeMode,
} from '@/features/configuracion/lib/quote-settings'
import type { ImportSource } from '@/types/database'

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
 * Vocabulario visible de `quotes.exchange_mode`. Lo consumen los segmentados
 * del cotizador, los radios del ⚙, la vista previa de
 * `/configuracion/cotizacion` y el historial de cambios — antes cada uno traía
 * su propia copia literal de la lista.
 */
export const EXCHANGE_MODE_LABEL: Record<string, string> = {
  official: 'Oficial',
  blue: 'Paralelo',
  unified: 'Unificado',
  both: 'Ambos',
}

/**
 * Opciones `{ value, label }` de un segmentado/radio para ese origen, en el
 * orden que declara `EXCHANGE_MODES_BY_SOURCE` — que es quien decide qué modos
 * significan algo en cada origen (China solo tiene dos; ver su docblock).
 */
export function exchangeModeOptions(
  source: ImportSource,
): { value: ExchangeMode; label: string }[] {
  return EXCHANGE_MODES_BY_SOURCE[source].map((value) => ({
    value,
    label: EXCHANGE_MODE_LABEL[value] ?? value,
  }))
}

/**
 * Vocabulario visible de `quotes.import_source`. Única fuente: lo consumen el
 * badge del listado, el mini-detalle, el historial y las opciones del filtro,
 * que antes repetían el mismo ternario cada uno.
 *
 * Vive en `@/lib/import-source` (no acá) porque también lo consume
 * `components/ui/origin-tag.tsx`, compartido con `vehiculos` y `catalogo` —
 * re-exportado acá para no romper a quien ya lo importaba de este archivo.
 */
export { IMPORT_SOURCE_LABEL, IMPORT_SOURCE_BADGE } from '@/lib/import-source'
