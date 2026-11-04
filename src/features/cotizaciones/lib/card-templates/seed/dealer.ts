import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * v1 de la plantilla COMPRA DEALER USA (`dealer`). Réplica del bloque de la
 * hoja COTIZACIÓN del Excel oficial, filas 80-111: «1 VEHÍCULO CONTENEDOR DE
 * 20 PIES» / «2 VEHÍCULOS CONTENEDOR DE 40 PIES», los nueve rubros con su
 * descripción, el tipo de cambio y el plazo por bloque (paralelo 2 días ·
 * paralelo 7 días · oficial 4 meses) y el total en dólares.
 *
 * Mismo aspecto que la tarjeta USA (es la misma hoja y la misma familia de
 * cotización), sin lo que una compra dealer no tiene: ni remate, ni cuenta
 * especial, ni garantía de participación. El título del contenedor sale de un
 * `lookup` sobre `container`.
 */
export const DEALER_CARD_TEMPLATE_V1: QuoteCardDefinition = {
  schema: 1,
  source: 'dealer',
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
  },

  lookups: {
    containerTitle: {
      by: 'container',
      values: {
        '20': '1 VEHÍCULO CONTENEDOR DE 20 PIES',
        '40': '2 VEHÍCULOS CONTENEDOR DE 40 PIES',
      },
      default: 'CONTENEDOR',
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
          content: {
            kind: 'text',
            text: 'COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL',
          },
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
          content: { kind: 'text', text: '{{containerTitle}}' },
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
            label: { content: { kind: 'text', text: 'Precio Dealer' } },
            value: {
              content: {
                kind: 'value',
                variable: 'dealer_price',
                format: 'usd-suffix',
              },
            },
            description: {
              content: {
                kind: 'text',
                text: 'Costo de la compra en dealer USA',
              },
            },
          },
        },
        {
          id: 'fees',
          hideWhen: [{ kind: 'zero', variable: 'fees' }],
          cells: {
            label: { content: { kind: 'text', text: 'Fees y/o tax' } },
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
                text: 'Tarifas del dealer USA, aprox.',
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
                text: 'Comisión giro {{transfer_percent|pct0}}%',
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
              content: { kind: 'text', text: 'Traslado al puerto USA' },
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
              content: { kind: 'text', text: 'Export. Hybrid o Electric' },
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
              content: {
                kind: 'text',
                text: 'USA - Chile / Chile - Bolivia Cbba.',
              },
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
          hideWhen: [{ kind: 'zero', variable: 'documentation' }],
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
                text: 'Facturas y documento de ingreso',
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
          content: { kind: 'text', text: '4 meses (aprox.)' },
        },
      ],
      rows: [
        {
          id: 'nacionalizacion',
          hideWhen: [{ kind: 'zero', variable: 'nationalization' }],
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
        content: {
          kind: 'text',
          text: 'Todo con papeles, fuera de Aduana Nacional Cochabamba',
        },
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
            content: { kind: 'text', text: 'TOTAL DÓLARES (APROX.):' },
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
            text: 'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.',
          },
        },
      ],
    },
  ],
}

/**
 * v2 de la plantilla COMPRA DEALER USA. Como el Excel (hoja COTIZACIÓN,
 * filas 80-94): arriba de toda la tarjeta va el contenedor («1 VEHÍCULO
 * CONTENEDOR DE 20 PIES» / «2 VEHÍCULOS CONTENEDOR DE 40 PIES») en una caja de
 * fondo blanco, borde negro grueso y texto negro en negrita, centrada sobre las
 * columnas centrales (`value`–`description`, las mismas de la categoría de la
 * fila de abajo: desde después de la fecha hasta antes de «Asesor»), con el
 * resto de la fila en blanco y sin borde. Donde antes estaba el contenedor, el
 * banner pasa a llevar el título que escribe el asesor. Todo lo demás es el de
 * la v1 tal cual — se deriva de ella para que no pueda divergir.
 */
export const DEALER_CARD_TEMPLATE_V2: QuoteCardDefinition = {
  ...DEALER_CARD_TEMPLATE_V1,
  styles: {
    ...DEALER_CARD_TEMPLATE_V1.styles,
    containerBox: {
      bg: 'white',
      fg: 'ink-soft',
      fontSize: 18,
      fontWeight: 700,
      align: 'center',
      padding: [6, 10],
      lineHeight: 1.2,
      wrap: true,
      borderWidth: 3,
    },
    containerGap: {
      bg: 'white',
      fg: 'ink',
      fontSize: 14,
      fontWeight: 400,
      align: 'center',
      padding: [6, 10],
      borderWidth: 0,
    },
  },
  header: [
    {
      id: 'contenedor',
      cells: [
        {
          span: ['label', 'label'],
          style: 'containerGap',
          content: { kind: 'blank' },
        },
        {
          span: ['value', 'description'],
          style: 'containerBox',
          content: { kind: 'text', text: '{{containerTitle}}' },
        },
        {
          span: ['exchange', 'term'],
          style: 'containerGap',
          content: { kind: 'blank' },
        },
      ],
    },
    ...DEALER_CARD_TEMPLATE_V1.header.map((row) =>
      row.id === 'titulo'
        ? {
            ...row,
            cells: row.cells.map((cell) =>
              cell.style === 'title'
                ? {
                    ...cell,
                    content: { kind: 'text' as const, text: '{{title}}' },
                  }
                : cell,
            ),
          }
        : row,
    ),
  ],
}
