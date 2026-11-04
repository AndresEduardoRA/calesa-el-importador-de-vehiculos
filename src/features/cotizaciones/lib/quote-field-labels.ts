import {
  exchangeModeLabel,
  IMPORT_SOURCE_LABEL,
  KIND_LABEL,
  STATUS_LABEL,
} from '@/features/cotizaciones/constants'

/**
 * Nombre legible de cada columna de `quotes` que puede aparecer en el historial.
 *
 * `QUOTE_FIELD_LABEL` queda estático a propósito: sus textos identifican
 * columnas de un log de auditoría, no tipos de dólar visibles al cliente.
 *
 * Una columna que no esté acá se muestra con su nombre crudo: es preferible a
 * ocultar el cambio, y hace evidente qué falta etiquetar cuando se agrega una
 * columna nueva al cotizador.
 */
export const QUOTE_FIELD_LABEL: Record<string, string> = {
  kind: 'Tipo de cotización',
  status: 'Estado',
  title: 'Título',
  import_source: 'Origen',
  vehicle_id: 'Vehículo de inventario',
  catalog_vehicle_id: 'Vehículo de catálogo China',
  dealer_vehicle_id: 'Vehículo de catálogo dealer',
  office_vehicle_id: 'Vehículo de Oficina',
  lead_id: 'Cliente',
  reference_url: 'Link de referencia',

  auction: 'Subasta',
  fob_or_msrp: 'FOB / compra',
  dealer_container: 'Contenedor (pies)',
  dealer_destination: 'Destino del transporte',
  crane: 'Grúa',
  transport: 'Transporte',
  commission: 'Comisión',
  documentation: 'Documentación',
  hybrid_export_cost: 'Costo export. híbrido',
  special_usa_account: 'Cuenta especial USA',
  special_usa_account_enabled: 'Cuenta especial USA (activa)',

  blue_dollar: 'Dólar paralelo',
  official_dollar: 'Dólar oficial',
  unified_dollar: 'Dólar unificado',
  fees_percent: 'Fees (%)',
  transfer_percent: 'Transferencia (%)',

  participation_guarantee: 'Garantía de participación',
  participation_guarantee_percent: 'Garantía de participación (%)',
  show_participation_guarantee: 'Mostrar garantía',

  computed_fees: 'Fees',
  computed_transfer_usa: 'Transferencia USA',
  computed_cif: 'CIF',
  computed_tax_ga: 'GA',
  computed_tax_iva: 'IVA',
  computed_tax_ice: 'ICE',
  computed_tax_total: 'Impuestos',
  computed_policy: 'Póliza',
  computed_total_usd: 'Total USD',
  computed_total_bob: 'Total Bs',
  computed_total_usd_blue: 'Total USD paralelo',
  computed_total_unified: 'Total unificado',

  constants_snapshot: 'Constantes del cálculo',
  china_snapshot: 'Desglose China',
  formula_version_id: 'Versión de la fórmula',
  card_template_version_id: 'Versión de la plantilla de tarjeta',

  invoice_number: 'N° de invoice',
  invoice_url: 'URL del invoice',
  invoice_amount_usd: 'Monto del invoice',
  invoice_date: 'Fecha del invoice',

  exchange_mode: 'Modo de cambio',
  show_bob: 'Mostrar bolivianos',
  reported_by: 'Reportada por',
  reported_at: 'Fecha del reporte',
  report_reason: 'Motivo del reporte',
}

/**
 * Las columnas que una Compra dealer USA reusa de la subasta con otro nombre:
 * `auction` es el precio del dealer, `fob_or_msrp` el valor tabla (la base de
 * la póliza) y los fees son los del dealer. Sin esto el historial de una compra
 * directa hablaría de «Subasta».
 */
const DEALER_FIELD_LABEL: Record<string, string> = {
  auction: 'Precio del dealer',
  fob_or_msrp: 'Valor tabla',
  fees_percent: 'Fee / tax del dealer (%)',
  computed_fees: 'Fee / tax del dealer',
  computed_transfer_usa: 'Transferencia a USA',
  hybrid_export_cost: 'Export híbrido / eléctrico',
  computed_policy: 'Despacho (póliza)',
}

/** El rótulo de una columna; `source` afina los de las que cambian de nombre
 * según el origen de la cotización (hoy sólo Compra dealer USA). */
export function quoteFieldLabel(field: string, source?: string): string {
  if (source === 'dealer' && field in DEALER_FIELD_LABEL) {
    return DEALER_FIELD_LABEL[field] as string
  }
  return QUOTE_FIELD_LABEL[field] ?? field
}

/**
 * Valor legible de un campo del diff.
 *
 * Los jsonb (`constants_snapshot`, `china_snapshot`) no se despliegan: mostrar
 * dos objetos de 19 claves en una línea de historial es ruido. Se dice que
 * cambiaron y se deja el detalle para quien abra la cotización.
 */
export function quoteFieldValue(field: string, value: unknown): string {
  if (value == null || value === '') {
    return '—'
  }
  if (typeof value === 'object') {
    return '(actualizado)'
  }
  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No'
  }

  const s = String(value)
  if (field === 'kind') {
    return KIND_LABEL[s] ?? s
  }
  if (field === 'status') {
    return STATUS_LABEL[s] ?? s
  }
  if (field === 'exchange_mode') {
    // El historial es auditoría: no consulta settings para reinterpretar un
    // valor persistido. Sus nombres estables no son el copy de presentación.
    return ['official', 'blue', 'unified', 'both'].includes(s)
      ? exchangeModeLabel(s as Parameters<typeof exchangeModeLabel>[0])
      : s
  }
  if (field === 'import_source') {
    return IMPORT_SOURCE_LABEL[s] ?? s
  }
  // Los ids no se resuelven a nombre: haría falta una query por fila del
  // historial. Se muestra un fragmento, que alcanza para reconocer un cambio.
  if (field.endsWith('_id')) {
    return `${s.slice(0, 8)}…`
  }
  return s
}
