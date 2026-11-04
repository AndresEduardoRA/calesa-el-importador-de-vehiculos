import type { DealerCardContext } from '@/features/cotizaciones/lib/card-context/dealer'
import type { CardVariableMeta } from './types'

/**
 * Catálogo de variables que una plantilla COMPRA DEALER USA puede nombrar
 * (docs/plantillas-cotizacion.md §4.2). ESPEJO del allowlist SQL de
 * `validate_quote_card_definition` (origen `dealer`) — ver `card-variables.test.ts`.
 */
export const DEALER_CARD_VARIABLES = {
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
  container: {
    label: 'Contenedor (pies)',
    kind: 'text',
    description: '20 (1 vehículo) o 40 (2 vehículos) — decide el título.',
  },
  dealer_price: {
    label: 'Precio del dealer',
    kind: 'money',
    description: 'Costo de la compra en el dealer de EE. UU.',
  },
  fees: {
    label: 'Fees y/o tax',
    kind: 'money',
    description: 'Tarifas del dealer (aprox.), ya calculadas.',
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
    description:
      'Falso si el vehículo no es híbrido ni eléctrico (el tipo de vehículo no es Híbrido / Eléctrico).',
  },
  hybrid_export_cost: {
    label: 'Costo export. híbrido',
    kind: 'money',
    description: 'Trámite de exportación en USA, por vehículo.',
  },
  transport: {
    label: 'Transporte',
    kind: 'money',
    description: 'USA - Chile / Chile - Bolivia (Cbba.), por vehículo.',
  },
  commission: {
    label: 'Comisión',
    kind: 'money',
    description: 'Servicio de logística.',
  },
  documentation: {
    label: 'Documentación de ingreso',
    kind: 'money',
    description: 'Facturas y documento de ingreso.',
  },
  nationalization: {
    label: 'Nacionalización',
    kind: 'money',
    description: 'Póliza y gastos aduaneros (o la póliza manual).',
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
      'Oficial: la suma nominal. Resto: el total en dólar paralelo (el del Excel).',
  },
  total_bob: {
    label: 'Total en bolivianos',
    kind: 'money',
    description: 'Lado EE. UU. al paralelo + nacionalización al oficial.',
  },
  show_bob: {
    label: 'Mostrar total en bolivianos',
    kind: 'flag',
    description: 'Default true.',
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
} as const satisfies Record<keyof DealerCardContext, CardVariableMeta>
