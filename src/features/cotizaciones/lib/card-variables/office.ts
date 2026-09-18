import type { OfficeCardContext } from '@/features/cotizaciones/lib/card-context/office'
import type { CardVariableMeta } from './types'

/**
 * Catálogo de variables que una plantilla OFICINA puede nombrar
 * (docs/plantillas-cotizacion.md §4.2). ESPEJO del allowlist SQL de
 * `validate_quote_card_definition` (origen `office`) — ver `card-variables.test.ts`.
 */
export const OFFICE_CARD_VARIABLES = {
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
  agreed_price: {
    label: 'Precio acordado',
    kind: 'money',
    description: 'Precio de venta del vehículo.',
  },
  discount: {
    label: 'Descuento',
    kind: 'money',
    description: 'Rebaja aplicada, ya restada del total.',
  },
  rate: {
    label: 'Tipo de cambio',
    kind: 'rate',
    description:
      'officeDisplayRate: oficial si exchange_mode === "official", paralelo si no.',
  },
  total_usd: {
    label: 'Total en dólares',
    kind: 'money',
    description: 'Total en dólares.',
  },
  total_bob: {
    label: 'Total en bolivianos',
    kind: 'money',
    description: 'total_usd × rate, redondeado.',
  },
  total_bob_official: {
    label: 'Total en bolivianos (oficial)',
    kind: 'money',
    description: 'total_usd × dólar oficial, redondeado — siempre calculado.',
  },
  show_bob: {
    label: 'Mostrar total en bolivianos',
    kind: 'flag',
    description: 'Default true.',
  },
  has_official_bob: {
    label: 'Hay boliviano oficial',
    kind: 'flag',
    description:
      'exchange_mode === "both": desdobla el total en paralelo + oficial.',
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
} as const satisfies Record<keyof OfficeCardContext, CardVariableMeta>
