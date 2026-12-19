import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * v1 de la plantilla USA. Traducción literal de
 * `usa/components/quote/client-quote-result-image.tsx` —
 * `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta».
 *
 * `category`/`precioLabel`/`precioDesc`/`transporteDesc`/`totalNote` (antes
 * literales de `QUOTE_CATEGORIES`/ternarios en el builder) pasan a ser
 * `lookups` sobre `vehicle_type`/`kind`.
 */
export const USA_CARD_TEMPLATE_V1: QuoteCardDefinition = {
  schema: 1,
  source: 'usa',
  width: 960,
  fontFamily: 'Arial, Helvetica, sans-serif',
  grid: 'grid',

  palette: {
    teal: '#31869b',
    'teal-light': '#4BACC6',
    'pale-blue': '#daeef3',
    green: '#92d050',
    yellow: '#ffff99',
    orange: '#ffc000',
    'yellow-bright': '#FFFF00',
    maroon: '#963634',
    grid: '#1a1a1a',
    ink: '#1a1a1a',
    'ink-soft': '#111111',
    white: '#ffffff',
  },

  columns: [
    { id: 'label', width: 270, label: 'Concepto' },
    { id: 'value', width: 110, label: 'Monto' },
    { id: 'description', width: 290, label: 'Descripción' },
    { id: 'exchange', width: 95, label: 'Tipo de cambio' },
    { id: 'rate', width: 70, label: 'TC' },
    { id: 'term', width: 125, label: 'Plazo' },
  ],

  styles: {
    headerDate: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 15,
      fontWeight: 700,
      align: 'left',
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
    headerAdvisorLabel: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 15,
      fontWeight: 700,
      align: 'right',
      padding: [5, 10],
      wrap: false,
    },
    headerAdvisorValue: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 18,
      fontWeight: 700,
      align: 'center',
      padding: [5, 10],
      wrap: false,
    },
    title: {
      bg: 'teal',
      fg: 'white',
      fontSize: 24,
      fontWeight: 900,
      align: 'center',
      padding: [8, 14],
      letterSpacing: '0.01em',
    },
    tipoCambioHeader: {
      bg: 'teal',
      fg: 'white',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
    },
    plazosHeader: {
      bg: 'teal',
      fg: 'white',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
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
      fontSize: 16,
      fontWeight: 700,
      align: 'right',
      padding: [5, 10],
      tabularNums: true,
      wrap: false,
    },
    itemDescription: {
      bg: 'teal',
      fg: 'white',
      fontSize: 12.5,
      fontWeight: 700,
      align: 'left',
      padding: [5, 10],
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
    },
    totalLabel: {
      bg: 'yellow-bright',
      fg: 'ink-soft',
      fontSize: 19,
      fontWeight: 900,
      align: 'center',
      padding: [14, 10],
    },
    totalValue: {
      bg: 'yellow-bright',
      fg: 'ink-soft',
      fontSize: 19,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
    totalNote: {
      bg: 'pale-blue',
      fg: 'ink-soft',
      fontSize: 14,
      fontWeight: 700,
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
      bg: 'maroon',
      fg: 'white',
      fontSize: 14,
      fontWeight: 900,
      align: 'center',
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
    note: {
      bg: 'teal',
      fg: 'white',
      fontSize: 12.5,
      fontWeight: 700,
      align: 'left',
      padding: [5, 10],
      lineHeight: 1.35,
    },
    blank: {
      bg: 'white',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 400,
      align: 'left',
      padding: [5, 10],
    },
    garantiaLabel: {
      bg: 'pale-blue',
      fg: 'ink-soft',
      fontSize: 13,
      fontWeight: 800,
      align: 'center',
      padding: [5, 10],
    },
    garantiaValue: {
      bg: 'pale-blue',
      fg: 'ink-soft',
      fontSize: 16,
      fontWeight: 900,
      align: 'center',
      padding: [5, 10],
      tabularNums: true,
    },
  },

  lookups: {
    category: {
      by: 'vehicle_type',
      values: {
        auto: 'COTIZACIÓN VEHÍCULOS A GASOLINA EEUU - BOLVIA',
        moto: 'COTIZACIÓN MOTO EEUU - BOLIVIA',
        hybrid: 'COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS EEUU - BOL',
        usa_chile: 'COTIZACIÓN VEHÍCULOS EEUU - CHILE',
      },
      default: 'COTIZACIÓN',
    },
    precioLabel: {
      by: 'kind',
      values: { final: 'Precio', preliminary: 'Remate (costo aprox.)' },
      default: 'Remate (costo aprox.)',
    },
    precioDesc: {
      by: 'kind',
      values: {
        final: 'Costo adquirido en subasta Copart/IAAI',
        preliminary: 'Probabilidad de compra en subasta',
      },
      default: 'Probabilidad de compra en subasta',
    },
    transporteDesc: {
      by: 'vehicle_type',
      values: { usa_chile: 'USA - Chile' },
      default: 'USA - Chile / Chile - Bolivia (Cbba.)',
    },
    totalNote: {
      by: 'vehicle_type',
      values: { usa_chile: 'No incluye reparación' },
      default:
        'Todo con papeles, fuera de Aduana Nacional Cochabamba (No incluye reparación)',
    },
  },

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
          content: { kind: 'text', text: '{{category}}' },
        },
        {
          span: ['exchange', 'exchange'],
          style: 'headerAdvisorLabel',
          content: { kind: 'text', text: 'Asesor:' },
        },
        {
          span: ['rate', 'term'],
          style: 'headerAdvisorValue',
          content: { kind: 'text', text: '{{asesor}}' },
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
          style: 'tipoCambioHeader',
          content: { kind: 'text', text: 'Tipo $ Cambio' },
        },
        {
          span: ['term', 'term'],
          style: 'plazosHeader',
          content: { kind: 'text', text: 'Plazos Pagos' },
        },
      ],
    },
  ],

  groups: [
    {
      id: 'primer-pago',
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
          content: { kind: 'text', text: '2 días' },
        },
      ],
      rows: [
        {
          id: 'precio',
          hideWhen: [],
          cells: {
            label: { content: { kind: 'text', text: '{{precioLabel}}' } },
            value: {
              content: {
                kind: 'value',
                variable: 'auction',
                format: 'usd-suffix',
              },
            },
            description: { content: { kind: 'text', text: '{{precioDesc}}' } },
          },
        },
        {
          id: 'cuenta-especial',
          hideWhen: [
            { kind: 'flagFalse', variable: 'special_usa_account_enabled' },
            { kind: 'zero', variable: 'special_usa_account' },
          ],
          cells: {
            label: { content: { kind: 'text', text: 'Cuenta especial USA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'special_usa_account',
                format: 'usd-suffix',
              },
            },
            description: {
              content: { kind: 'text', text: 'Cargo adicional USA' },
            },
          },
        },
        {
          id: 'fees',
          hideWhen: [{ kind: 'zero', variable: 'fees' }],
          cells: {
            label: { content: { kind: 'text', text: 'Fees / Tarifa USA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'fees',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Comisión de subasta USA (aprox.)',
              },
            },
          },
        },
        {
          id: 'transferencia-usa',
          hideWhen: [{ kind: 'zero', variable: 'transfer_usa' }],
          cells: {
            label: { content: { kind: 'text', text: 'Transferencia a USA' } },
            value: {
              content: {
                kind: 'value',
                variable: 'transfer_usa',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Comisión giro {{transfer_percent|pct0}} %',
              },
            },
          },
        },
      ],
    },
    {
      id: 'segundo-pago',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          override: { bg: 'yellow' },
          content: { kind: 'text', text: 'Paralelo' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          override: { bg: 'yellow' },
          content: { kind: 'text', text: '7 días' },
        },
      ],
      rows: [
        {
          id: 'grua',
          hideWhen: [{ kind: 'zero', variable: 'crane' }],
          cells: {
            label: {
              content: { kind: 'text', text: 'Grúa' },
              override: { bg: 'yellow' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'crane',
                format: 'usd-suffix',
              },
              override: { bg: 'yellow' },
            },
            description: {
              content: { kind: 'text', text: 'Traslado al puerto (USA)' },
              override: { bg: 'teal-light', fg: 'ink' },
            },
          },
        },
        {
          id: 'hybrid-export',
          hideWhen: [
            { kind: 'flagFalse', variable: 'show_hybrid_export' },
            { kind: 'zero', variable: 'hybrid_export_cost' },
          ],
          cells: {
            label: {
              content: { kind: 'text', text: 'Costo Export. Hybrid' },
              override: { bg: 'yellow' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'hybrid_export_cost',
                format: 'usd-suffix',
              },
              override: { bg: 'yellow' },
            },
            description: {
              content: { kind: 'text', text: 'Trámite en USA' },
              override: { bg: 'teal-light', fg: 'ink' },
            },
          },
        },
        {
          id: 'transporte',
          hideWhen: [{ kind: 'zero', variable: 'transport' }],
          cells: {
            label: {
              content: { kind: 'text', text: 'Transporte' },
              override: { bg: 'yellow' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'transport',
                format: 'usd-suffix',
              },
              override: { bg: 'yellow' },
            },
            description: {
              content: { kind: 'text', text: '{{transporteDesc}}' },
              override: { bg: 'teal-light', fg: 'ink' },
            },
          },
        },
        {
          id: 'comision',
          hideWhen: [{ kind: 'zero', variable: 'commission' }],
          cells: {
            label: {
              content: { kind: 'text', text: 'Comisión' },
              override: { bg: 'yellow' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'commission',
                format: 'usd-suffix',
              },
              override: { bg: 'yellow' },
            },
            description: {
              content: { kind: 'text', text: 'Servicio de logística' },
              override: { bg: 'teal-light', fg: 'ink' },
            },
          },
        },
        {
          id: 'documentacion',
          hideWhen: [
            { kind: 'flagFalse', variable: 'show_documentation' },
            { kind: 'zero', variable: 'documentation' },
          ],
          cells: {
            label: {
              content: { kind: 'text', text: 'Documentación de ingreso' },
              override: { bg: 'yellow' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'documentation',
                format: 'usd-suffix',
              },
              override: { bg: 'yellow' },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Facturas y documentos de ingreso',
              },
              override: { bg: 'teal-light', fg: 'ink' },
            },
          },
        },
      ],
    },
    {
      id: 'poliza',
      hideWhenEmpty: true,
      aside: [
        {
          span: ['exchange', 'rate'],
          rowSpan: 'block',
          style: 'exchange',
          override: { bg: 'orange' },
          content: { kind: 'text', text: 'Oficial' },
        },
        {
          span: ['term', 'term'],
          rowSpan: 'block',
          style: 'term',
          override: { bg: 'orange' },
          content: { kind: 'text', text: '4 meses' },
        },
      ],
      rows: [
        {
          id: 'nacionalizacion',
          hideWhen: [
            { kind: 'flagFalse', variable: 'show_policy' },
            { kind: 'zero', variable: 'nationalization' },
          ],
          cells: {
            label: {
              content: { kind: 'text', text: 'Nacionalización' },
              override: { bg: 'orange' },
            },
            value: {
              content: {
                kind: 'value',
                variable: 'nationalization',
                format: 'usd-suffix',
              },
              override: { bg: 'orange' },
            },
            description: {
              content: { kind: 'text', text: 'Póliza y gastos aduaneros' },
            },
          },
        },
      ],
    },
  ],

  totals: {
    aside: [
      {
        span: ['description', 'description'],
        rowSpan: 'block',
        style: 'totalNote',
        content: { kind: 'text', text: '{{totalNote}}' },
      },
      {
        span: ['exchange', 'term'],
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
            text: 'Nota: Está es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día.',
          },
        },
      ],
    },
    {
      id: 'garantia',
      hideWhen: [
        { kind: 'flagFalse', variable: 'show_participation_guarantee' },
      ],
      cells: [
        {
          span: ['label', 'value'],
          style: 'blank',
          content: { kind: 'blank' },
        },
        {
          span: ['description', 'exchange'],
          style: 'garantiaLabel',
          content: { kind: 'text', text: 'GARANTÍA PARA LA PARTICIPACIÓN:' },
        },
        {
          span: ['rate', 'term'],
          style: 'garantiaValue',
          content: {
            kind: 'value',
            variable: 'garantia_value',
            format: 'usd-prefix',
          },
        },
      ],
    },
  ],
}
