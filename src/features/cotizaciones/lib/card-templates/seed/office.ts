import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * v1 de la plantilla OFICINA. Traducción literal de
 * `office/components/quote/client-quote-result-image.tsx` —
 * `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta».
 */
export const OFFICE_CARD_TEMPLATE_V1: QuoteCardDefinition = {
  schema: 1,
  source: 'office',
  width: 960,
  fontFamily: 'Arial, Helvetica, sans-serif',
  grid: 'grid',

  palette: {
    green: '#1E6B3A',
    'green-light': '#E3F5E9',
    'green-dark': '#14512B',
    yellow: '#FFFF00',
    gray: '#D8D8D8',
    orange: '#F4B183',
    grid: '#1a1a1a',
    ink: '#1a1a1a',
    'ink-soft': '#111111',
    white: '#ffffff',
  },

  columns: [
    { id: 'label', width: 325, label: 'Concepto' },
    { id: 'value', width: 113, label: 'Monto' },
    { id: 'description', width: 309, label: 'Descripción' },
    { id: 'exchange', width: 72, label: 'Tipo de cambio' },
    { id: 'rate', width: 50, label: 'TC' },
    { id: 'term', width: 91, label: 'Plazo' },
  ],

  styles: {
    headerDate: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 15,
      fontWeight: 700,
      align: 'center',
      padding: [5, 10],
      wrap: false,
    },
    headerCategory: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 13,
      fontWeight: 700,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.2,
      wrap: true,
    },
    headerAdvisor: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 15,
      fontWeight: 700,
      align: 'left',
      padding: [5, 10],
      wrap: false,
    },
    title: {
      bg: 'green',
      fg: 'white',
      fontSize: 24,
      fontWeight: 900,
      align: 'center',
      padding: [8, 14],
      letterSpacing: '0.01em',
    },
    tipoCambio: {
      bg: 'green',
      fg: 'white',
      fontSize: 14,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
    },
    plazos: {
      bg: 'yellow',
      fg: 'ink-soft',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.15,
    },
    itemLabel: {
      bg: 'green-light',
      fg: 'ink',
      fontSize: 17,
      fontWeight: 400,
      align: 'left',
      padding: [5, 10],
    },
    itemValue: {
      bg: 'green-light',
      fg: 'ink',
      fontSize: 17,
      fontWeight: 700,
      align: 'right',
      padding: [5, 10],
      tabularNums: true,
      wrap: false,
    },
    itemDescription: {
      bg: 'green-light',
      fg: 'ink',
      fontSize: 12.5,
      fontWeight: 700,
      align: 'left',
      padding: [5, 10],
      lineHeight: 1.2,
    },
    exchange: {
      bg: 'green-light',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
    },
    term: {
      bg: 'green-light',
      fg: 'ink',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.15,
    },
    totalLabel: {
      bg: 'green-light',
      fg: 'ink-soft',
      fontSize: 18,
      fontWeight: 900,
      align: 'left',
      padding: [12, 10],
    },
    totalValue: {
      bg: 'green-light',
      fg: 'ink-soft',
      fontSize: 18,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
    totalNote: {
      bg: 'gray',
      fg: 'ink-soft',
      fontSize: 14,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.25,
    },
    logo: {
      bg: 'white',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 400,
      align: 'center',
      padding: [5, 10],
    },
    bobLabel: {
      bg: 'green-dark',
      fg: 'white',
      fontSize: 16,
      fontWeight: 900,
      align: 'left',
      padding: [5, 10],
    },
    bobValue: {
      bg: 'green-dark',
      fg: 'white',
      fontSize: 16,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
    note: {
      bg: 'green',
      fg: 'white',
      fontSize: 13,
      fontWeight: 700,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.3,
    },
    blank: {
      bg: 'white',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 400,
      align: 'left',
      padding: [5, 10],
    },
  },

  lookups: {},

  header: [
    {
      id: 'meta',
      cells: [
        {
          span: ['label', 'label'],
          style: 'headerDate',
          content: { kind: 'text', text: '{{date}}' },
        },
        {
          span: ['value', 'description'],
          style: 'headerCategory',
          content: { kind: 'text', text: 'VENTA EN OFICINA' },
        },
        {
          span: ['exchange', 'term'],
          style: 'headerAdvisor',
          content: { kind: 'text', text: 'Asesor: {{asesor}}' },
        },
      ],
    },
    {
      id: 'titulo',
      cells: [
        {
          span: ['label', 'description'],
          style: 'title',
          content: { kind: 'text', text: '{{title}}' },
        },
        {
          span: ['exchange', 'rate'],
          style: 'tipoCambio',
          content: { kind: 'text', text: 'Tipo $ Cambio' },
        },
        {
          span: ['term', 'term'],
          style: 'plazos',
          content: { kind: 'text', text: 'Plazos Pagos' },
        },
      ],
    },
  ],

  groups: [
    {
      id: 'contado',
      band: 'green-light',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'exchange'],
          rowSpan: 'block',
          style: 'exchange',
          content: { kind: 'text', text: 'Paralelo' },
        },
        {
          span: ['rate', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          content: { kind: 'value', variable: 'rate', format: 'rate' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          content: { kind: 'text', text: 'Contado' },
        },
      ],
      rows: [
        {
          id: 'precio-acordado',
          hideWhen: [],
          cells: {
            label: { content: { kind: 'text', text: 'PRECIO ACORDADO' } },
            value: {
              content: {
                kind: 'value',
                variable: 'agreed_price',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'Precio de venta del vehículo' },
            },
          },
        },
        {
          id: 'descuento',
          hideWhen: [{ kind: 'zero', variable: 'discount' }],
          cells: {
            label: { content: { kind: 'text', text: 'DESCUENTO' } },
            value: {
              content: {
                kind: 'value',
                variable: 'discount',
                format: 'usd-suffix',
              },
              override: { bg: 'orange' },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Rebaja aplicada, ya restada del total',
              },
            },
          },
        },
      ],
    },
  ],

  totals: {
    aside: [
      {
        span: ['description', 'exchange'],
        rowSpan: 'block',
        style: 'totalNote',
        content: {
          kind: 'text',
          text: 'Vehículo disponible en oficina, con papeles al día',
        },
      },
      {
        span: ['rate', 'term'],
        rowSpan: 'block',
        style: 'logo',
        content: { kind: 'logo' },
      },
    ],
    rows: [
      {
        id: 'usd',
        cells: [
          {
            span: ['label', 'label'],
            style: 'totalLabel',
            content: { kind: 'text', text: 'TOTAL DÓLARES:' },
          },
          {
            span: ['value', 'value'],
            style: 'totalValue',
            content: {
              kind: 'value',
              variable: 'total_usd',
              format: 'usd-prefix',
            },
          },
        ],
      },
      {
        id: 'bob-simple',
        hideWhen: [
          { kind: 'flagFalse', variable: 'show_bob' },
          { kind: 'flagTrue', variable: 'has_official_bob' },
        ],
        cells: [
          {
            span: ['label', 'label'],
            style: 'bobLabel',
            content: { kind: 'text', text: 'TOTAL BOLIVIANOS:' },
          },
          {
            span: ['value', 'value'],
            style: 'bobValue',
            content: {
              kind: 'value',
              variable: 'total_bob',
              format: 'bob-prefix',
            },
          },
        ],
      },
      {
        id: 'bob-paralelo',
        hideWhen: [
          { kind: 'flagFalse', variable: 'show_bob' },
          { kind: 'flagFalse', variable: 'has_official_bob' },
        ],
        cells: [
          {
            span: ['label', 'label'],
            style: 'bobLabel',
            content: { kind: 'text', text: 'TOTAL BOLIVIANOS (PARALELO):' },
          },
          {
            span: ['value', 'value'],
            style: 'bobValue',
            content: {
              kind: 'value',
              variable: 'total_bob',
              format: 'bob-prefix',
            },
          },
        ],
      },
      {
        id: 'bob-oficial',
        hideWhen: [
          { kind: 'flagFalse', variable: 'show_bob' },
          { kind: 'flagFalse', variable: 'has_official_bob' },
        ],
        cells: [
          {
            span: ['label', 'label'],
            style: 'bobLabel',
            content: { kind: 'text', text: 'TOTAL BOLIVIANOS (OFICIAL):' },
          },
          {
            span: ['value', 'value'],
            style: 'bobValue',
            content: {
              kind: 'value',
              variable: 'total_bob_official',
              format: 'bob-prefix',
            },
          },
        ],
      },
    ],
  },

  footer: [
    {
      id: 'disclaimer',
      cells: [
        {
          span: 'all',
          style: 'note',
          content: {
            kind: 'text',
            text: 'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
          },
        },
      ],
    },
  ],
}
