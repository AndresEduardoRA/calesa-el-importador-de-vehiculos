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
