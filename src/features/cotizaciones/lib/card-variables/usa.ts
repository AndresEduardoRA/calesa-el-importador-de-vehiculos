import type { UsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import type { CardVariableMeta } from './types'

/**
 * Catálogo de variables que una plantilla USA puede nombrar
 * (docs/plantillas-cotizacion.md §4.2). ESPEJO del allowlist SQL de
 * `validate_quote_card_definition` (origen `usa`) — ver `card-variables.test.ts`.
 */
export const USA_CARD_VARIABLES = {
  date: {
    label: 'Fecha',
    kind: 'text',
    description: 'Fecha de la cotización, ya formateada.',
  },
  title: {
    label: 'Título',
    kind: 'text',
    description: 'Título del vehículo, en mayúsculas.',
  },
  asesor: {
    label: 'Asesor',
    kind: 'text',
    description: 'Nombre del asesor, formateado a iniciales.',
  },
  vehicle_type: {
    label: 'Tipo de vehículo',
    kind: 'text',
    description:
      'auto | moto | hybrid | usa_chile — decide categoría y filas opcionales.',
  },
  kind: {
    label: 'Tipo de cotización',
    kind: 'text',
    description:
      'preliminary | final — decide el rótulo/descripción del precio.',
  },
  auction: {
    label: 'Remate / Precio',
    kind: 'money',
    description: 'Costo adquirido o probable en subasta Copart/IAAI.',
  },
  special_usa_account_enabled: {
    label: 'Cuenta especial USA habilitada',
    kind: 'flag',
    description: 'Si el cargo de cuenta especial USA aplica.',
  },
  special_usa_account: {
    label: 'Cuenta especial USA',
    kind: 'money',
    description: 'Cargo adicional de cuenta especial USA.',
  },
  fees: {
    label: 'Fees / Tarifa USA',
    kind: 'money',
    description: 'Comisión de subasta USA (aprox.), ya calculada.',
  },
  transfer_percent: {
    label: 'Porcentaje de giro',
    kind: 'percent',
    description: 'Porcentaje de comisión de la transferencia a USA.',
  },
  transfer_usa: {
    label: 'Transferencia a USA',
    kind: 'money',
    description: 'Comisión de giro a USA, ya calculada.',
  },
  crane: {
    label: 'Grúa',
    kind: 'money',
    description: 'Traslado al puerto (USA).',
  },
  show_hybrid_export: {
    label: 'Mostrar export. híbrido',
    kind: 'flag',
    description: 'Si el vehículo es híbrido (vehicle_type === "hybrid").',
  },
  hybrid_export_cost: {
    label: 'Costo export. híbrido',
    kind: 'money',
    description: 'Trámite de exportación en USA para híbridos.',
  },
  transport: {
    label: 'Transporte',
    kind: 'money',
    description: 'USA - Chile / Chile - Bolivia (Cbba.).',
  },
  commission: {
    label: 'Comisión',
    kind: 'money',
    description: 'Servicio de logística.',
  },
  show_documentation: {
    label: 'Mostrar documentación',
    kind: 'flag',
    description: 'vehicle_type ∈ {auto, hybrid}.',
  },
  documentation: {
    label: 'Documentación de ingreso',
    kind: 'money',
    description: 'Facturas y documentos de ingreso.',
  },
  show_policy: {
    label: 'Mostrar nacionalización',
    kind: 'flag',
    description: 'vehicle_type !== "usa_chile".',
  },
  nationalization: {
    label: 'Nacionalización',
    kind: 'money',
    description: 'Póliza + GA + ICE + IVA, ya sumados.',
  },
  blue_dollar: {
    label: 'Dólar paralelo',
    kind: 'rate',
    description: 'Tipo de cambio paralelo.',
  },
  official_dollar: {
    label: 'Dólar oficial',
    kind: 'rate',
    description: 'Tipo de cambio oficial.',
  },
  total_usd_display: {
    label: 'Total en dólares (según el modo)',
    kind: 'money',
    description:
      'Oficial: total_usd_official ?? total_usd_blue. Resto: total_usd_blue.',
  },
  total_bob: {
    label: 'Total en bolivianos',
    kind: 'money',
    description: 'Total en bolivianos.',
  },
  show_bob: {
    label: 'Mostrar total en bolivianos',
    kind: 'flag',
    description: 'Default: exchange_mode === "both".',
  },
  hide_currency: {
    label: 'Ocultar símbolo de moneda',
    kind: 'flag',
    description: 'Modo Live: oculta $/Bs, conserva el número.',
  },
  exchange_mode: {
    label: 'Modo de cambio',
    kind: 'text',
    description:
      'official | blue | unified | both — elegido para esta cotización.',
  },
  show_participation_guarantee: {
    label: 'Mostrar garantía de participación',
    kind: 'flag',
    description: 'Default true; false la oculta.',
  },
  garantia_value: {
    label: 'Garantía de participación',
    kind: 'money',
    description: 'Valor precalculado, o auction * 0.15 redondeado.',
  },
} as const satisfies Record<keyof UsaCardContext, CardVariableMeta>
