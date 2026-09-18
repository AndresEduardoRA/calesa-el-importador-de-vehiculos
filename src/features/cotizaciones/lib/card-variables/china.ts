import type { ChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import type { CardVariableMeta } from './types'

/**
 * Catálogo de variables que una plantilla CHINA puede nombrar
 * (docs/plantillas-cotizacion.md §4.2). `satisfies Record<keyof
 * ChinaCardContext, …>` es el primer candado: agregar una clave al contexto
 * sin catalogarla no compila, y viceversa.
 *
 * ESPEJO del allowlist SQL de `validate_quote_card_definition` (origen
 * `china`) en
 * `supabase/migrations/20260917190000_quote_card_template_versions.sql` — los
 * dos tienen que nombrar exactamente el mismo conjunto de variables, ver
 * `card-variables.test.ts`.
 */
export const CHINA_CARD_VARIABLES = {
  date: {
    label: 'Fecha',
    kind: 'text',
    description: 'Fecha de la cotización, ya formateada para Bolivia.',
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
  purchase_china: {
    label: 'Compra en China',
    kind: 'money',
    description:
      'Precio pagado al proveedor chino (china_snapshot.purchase_china).',
  },
  export_docs: {
    label: 'Documentos de exportación',
    kind: 'money',
    description:
      'Documentos de exportación en China (china_snapshot.export_docs).',
  },
  transfer: {
    label: 'Transferencia a China',
    kind: 'money',
    description: 'Comisión + 4% de la transferencia (china_snapshot.transfer).',
  },
  crane: {
    label: 'Grúa',
    kind: 'money',
    description: 'Traslado al puerto en China (china_snapshot.crane).',
  },
  transport: {
    label: 'Transporte marítimo',
    kind: 'money',
    description: 'China / Chile - Iquique (china_snapshot.transport).',
  },
  deconsolidation: {
    label: 'Desconsolidación',
    kind: 'money',
    description:
      'Cargos de manipuleo / contenedor (china_snapshot.deconsolidation).',
  },
  land_transport: {
    label: 'Transporte terrestre',
    kind: 'money',
    description:
      'Chile - Iquique / Bolivia - Cbba. (china_snapshot.land_transport).',
  },
  logistics_commission: {
    label: 'Comisión',
    kind: 'money',
    description: 'Servicio de logística (china_snapshot.logistics_commission).',
  },
  entry_docs: {
    label: 'Documentos de ingreso',
    kind: 'money',
    description: 'Facturas y documento de ingreso (china_snapshot.entry_docs).',
  },
  policy_usd: {
    label: 'Póliza',
    kind: 'money',
    description:
      'Costo de la póliza y gastos aduaneros (china_snapshot.policy_usd).',
  },
  tc_paralelo: {
    label: 'Tipo de cambio paralelo',
    kind: 'rate',
    description:
      'Tipo de cambio paralelo del snapshot (china_snapshot.tc_paralelo).',
  },
  tc_oficial: {
    label: 'Tipo de cambio oficial',
    kind: 'rate',
    description:
      'Tipo de cambio oficial del snapshot (china_snapshot.tc_oficial).',
  },
  total_usd: {
    label: 'Total en dólares (paralelo)',
    kind: 'money',
    description:
      'Total en dólares al tipo de cambio paralelo (china_snapshot.total_usd).',
  },
  total_bob: {
    label: 'Total en bolivianos',
    kind: 'money',
    description: 'Total en bolivianos (china_snapshot.total_bob).',
  },
  total_usd_display: {
    label: 'Total en dólares (según el modo)',
    kind: 'money',
    description:
      'El total que corresponde al modo de cambio elegido: nominal (suma de componentes) en modo oficial, total_usd en el resto.',
  },
  show_bob: {
    label: 'Mostrar total en bolivianos',
    kind: 'flag',
    description: 'Si la fila de total en bolivianos se muestra.',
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
} as const satisfies Record<keyof ChinaCardContext, CardVariableMeta>
