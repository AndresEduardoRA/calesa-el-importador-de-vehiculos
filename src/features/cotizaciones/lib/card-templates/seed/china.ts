import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * v1 de la plantilla CHINA. Traducción literal, fila por fila y color por
 * color, de `china/components/quote/client-quote-result-image.tsx` —
 * `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta».
 *
 * Mismo `definition` que sembró la migración
 * `20260917190000_quote_card_template_versions.sql` (columna `definition` de
 * la fila `import_source = 'china'`). La reconciliación byte a byte de las
 * dos copias (vía `pnpm gen:card-seed` + test de frescura) es trabajo
 * de una etapa posterior — no de ésta.
 */
export const CHINA_CARD_TEMPLATE_V1: QuoteCardDefinition = {
  schema: 1,
  source: 'china',
  width: 960,
  fontFamily: 'Arial, Helvetica, sans-serif',
  grid: 'grid',

  palette: {
    navy: '#17365D',
    red: '#C00000',
    yellow: '#FFFF00',
    green: '#92D050',
    cream: '#FCE4D6',
    gold: '#E7B717',
    maroon: '#953734',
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
      bg: 'navy',
      fg: 'white',
      fontSize: 24,
      fontWeight: 900,
      align: 'center',
      padding: [8, 14],
      letterSpacing: '0.01em',
    },
    tipoCambio: {
      bg: 'red',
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
      bg: 'green',
      fg: 'ink',
      fontSize: 17,
      fontWeight: 400,
      align: 'left',
      padding: [5, 10],
    },
    itemValue: {
      bg: 'green',
      fg: 'ink',
      fontSize: 17,
      fontWeight: 700,
      align: 'right',
      padding: [5, 10],
      tabularNums: true,
      wrap: false,
    },
    itemDescription: {
      bg: 'green',
      fg: 'ink',
      fontSize: 12.5,
      fontWeight: 700,
      align: 'left',
      padding: [5, 10],
      lineHeight: 1.2,
    },
    exchange: {
      bg: 'green',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
    },
    term: {
      bg: 'green',
      fg: 'ink',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.15,
    },
    totalLabel: {
      bg: 'navy',
      fg: 'white',
      fontSize: 18,
      fontWeight: 900,
      align: 'left',
      padding: [12, 10],
    },
    totalValue: {
      bg: 'navy',
      fg: 'yellow',
      fontSize: 18,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
    totalNote: {
      bg: 'navy',
      fg: 'white',
      fontSize: 14,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
      lineHeight: 1.25,
    },
    bobLabel: {
      bg: 'maroon',
      fg: 'white',
      fontSize: 16,
      fontWeight: 900,
      align: 'left',
      padding: [5, 10],
    },
    bobValue: {
      bg: 'maroon',
      fg: 'white',
      fontSize: 16,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
    logo: {
      bg: 'white',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 400,
      align: 'center',
      padding: [5, 10],
    },
    note: {
      bg: 'red',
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
          content: { kind: 'text', text: 'COTIZACIÓN ELECTRICOS CHINA' },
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
      id: 'primer-pago',
      band: 'green',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          content: { kind: 'text', text: 'Paralelo' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          content: { kind: 'text', text: '1er pago' },
        },
      ],
      rows: [
        {
          id: 'compra',
          hideWhen: [{ kind: 'zero', variable: 'purchase_china' }],
          cells: {
            label: { content: { kind: 'text', text: 'COMPRA EN CHINA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'purchase_china',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'Precio de compra en China' },
            },
          },
        },
        {
          id: 'docs-export',
          hideWhen: [{ kind: 'zero', variable: 'export_docs' }],
          cells: {
            label: {
              content: { kind: 'text', text: 'DOCUMENTOS DE EXPORTACIÓN' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'export_docs',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Documentos de exportacion China',
              },
            },
          },
        },
        {
          id: 'transferencia',
          hideWhen: [{ kind: 'zero', variable: 'transfer' }],
          cells: {
            label: { content: { kind: 'text', text: 'TRANSFERENCIA A CHINA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'transfer',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Comisión + 4% (transferencia a China)',
              },
            },
          },
        },
      ],
    },
    {
      id: 'segundo-pago',
      band: 'cream',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          override: { bg: 'cream' },
          content: { kind: 'text', text: 'Paralelo' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          override: { bg: 'cream' },
          content: { kind: 'text', text: '2do pago' },
        },
      ],
      rows: [
        {
          id: 'grua',
          hideWhen: [{ kind: 'zero', variable: 'crane' }],
          cells: {
            label: { content: { kind: 'text', text: 'GRUA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'crane',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'Traslado al puerto (China)' },
            },
          },
        },
        {
          id: 'maritimo',
          hideWhen: [{ kind: 'zero', variable: 'transport' }],
          cells: {
            label: { content: { kind: 'text', text: 'TRANSPORTE MARITIMO' } },
            value: {
              content: {
                kind: 'value',
                variable: 'transport',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'CHINA / CHILE - IQUIQUE' },
            },
          },
        },
        {
          id: 'desconsolidacion',
          hideWhen: [{ kind: 'zero', variable: 'deconsolidation' }],
          cells: {
            label: { content: { kind: 'text', text: 'DESCONSOLIDACION' } },
            value: {
              content: {
                kind: 'value',
                variable: 'deconsolidation',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Cargos de manipuleo / Contenedor',
              },
            },
          },
        },
        {
          id: 'terrestre',
          hideWhen: [{ kind: 'zero', variable: 'land_transport' }],
          cells: {
            label: { content: { kind: 'text', text: 'TRANSPORTE TERRESTRE' } },
            value: {
              content: {
                kind: 'value',
                variable: 'land_transport',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'CHILE - IQUIQUE / BOLIVIA - CBBA',
              },
            },
          },
        },
        {
          id: 'comision',
          hideWhen: [{ kind: 'zero', variable: 'logistics_commission' }],
          cells: {
            label: { content: { kind: 'text', text: 'COMISION' } },
            value: {
              content: {
                kind: 'value',
                variable: 'logistics_commission',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'Servicio de logistica' },
            },
          },
        },
        {
          id: 'docs-ingreso',
          hideWhen: [{ kind: 'zero', variable: 'entry_docs' }],
          cells: {
            label: { content: { kind: 'text', text: 'DOCUMENTOS DE INGRESO' } },
            value: {
              content: {
                kind: 'value',
                variable: 'entry_docs',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Facturas y documento de ingreso',
              },
            },
          },
        },
      ],
    },
    {
      id: 'poliza',
      band: 'gold',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          override: { bg: 'gold' },
          content: { kind: 'text', text: 'Oficial/Flex' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          override: { bg: 'gold' },
          content: { kind: 'text', text: '4 meses' },
        },
      ],
      rows: [
        {
          id: 'poliza',
          hideWhen: [{ kind: 'zero', variable: 'policy_usd' }],
          cells: {
            label: { content: { kind: 'text', text: 'PÓLIZA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'policy_usd',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Costo de la Póliza y gastos aduaneros',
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
          text: 'Todo con papeles, fuera de Aduana Nacional CBBA',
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
            content: { kind: 'text', text: 'TOTAL APROX. DÓLARES AMERICANOS:' },
          },
          {
            span: ['value', 'value'],
            style: 'totalValue',
            content: {
              kind: 'value',
              variable: 'total_usd_display',
              format: 'usd-prefix',
            },
          },
        ],
      },
      {
        id: 'bob',
        hideWhen: [{ kind: 'flagFalse', variable: 'show_bob' }],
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
            text: 'Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
          },
        },
      ],
    },
  ],
}
