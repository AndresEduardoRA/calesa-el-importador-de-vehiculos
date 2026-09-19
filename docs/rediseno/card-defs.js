/* Definiciones v1 reales, copiadas de
   src/features/cotizaciones/lib/card-templates/seed/{usa,china,office}.ts
   y los catálogos de lib/card-variables/*. Sólo datos. */
;(function () {
  const USA = {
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
        label: '1er pago',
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
              description: {
                content: { kind: 'text', text: '{{precioDesc}}' },
              },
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
        label: '2do pago',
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
        label: 'Póliza',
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

  const CHINA = {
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
        label: '1er pago',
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
              label: {
                content: { kind: 'text', text: 'TRANSFERENCIA A CHINA' },
              },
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
        label: '2do pago',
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
              label: {
                content: { kind: 'text', text: 'TRANSPORTE TERRESTRE' },
              },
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
              label: {
                content: { kind: 'text', text: 'DOCUMENTOS DE INGRESO' },
              },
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
        label: 'Póliza',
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
              content: {
                kind: 'text',
                text: 'TOTAL APROX. DÓLARES AMERICANOS:',
              },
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

  const OFFICE = {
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
      },
      totalLabel: {
        bg: 'yellow',
        fg: 'ink-soft',
        fontSize: 18,
        fontWeight: 900,
        align: 'center',
        padding: [12, 10],
      },
      totalValue: {
        bg: 'yellow',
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
        label: 'Contado',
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

  const USA_VARS = {
    date: ['Fecha', 'text'],
    title: ['Título', 'text'],
    asesor: ['Asesor', 'text'],
    vehicle_type: ['Tipo de vehículo', 'text'],
    kind: ['Tipo de cotización', 'text'],
    auction: ['Remate / Precio', 'money'],
    special_usa_account_enabled: ['Cuenta especial USA habilitada', 'flag'],
    special_usa_account: ['Cuenta especial USA', 'money'],
    fees: ['Fees / Tarifa USA', 'money'],
    transfer_percent: ['Porcentaje de giro', 'percent'],
    transfer_usa: ['Transferencia a USA', 'money'],
    crane: ['Grúa', 'money'],
    show_hybrid_export: ['Mostrar export. híbrido', 'flag'],
    hybrid_export_cost: ['Costo export. híbrido', 'money'],
    transport: ['Transporte', 'money'],
    commission: ['Comisión', 'money'],
    show_documentation: ['Mostrar documentación', 'flag'],
    documentation: ['Documentación de ingreso', 'money'],
    show_policy: ['Mostrar nacionalización', 'flag'],
    nationalization: ['Nacionalización', 'money'],
    blue_dollar: ['Dólar paralelo', 'rate'],
    official_dollar: ['Dólar oficial', 'rate'],
    total_usd_display: ['Total en dólares (según el modo)', 'money'],
    total_bob: ['Total en bolivianos', 'money'],
    show_bob: ['Mostrar total en bolivianos', 'flag'],
    hide_currency: ['Ocultar símbolo de moneda', 'flag'],
    exchange_mode: ['Modo de cambio', 'text'],
    show_participation_guarantee: ['Mostrar garantía de participación', 'flag'],
    garantia_value: ['Garantía de participación', 'money'],
  }
  const CHINA_VARS = {
    date: ['Fecha', 'text'],
    title: ['Título', 'text'],
    asesor: ['Asesor', 'text'],
    purchase_china: ['Compra en China', 'money'],
    export_docs: ['Documentos de exportación', 'money'],
    transfer: ['Transferencia a China', 'money'],
    crane: ['Grúa', 'money'],
    transport: ['Transporte marítimo', 'money'],
    deconsolidation: ['Desconsolidación', 'money'],
    land_transport: ['Transporte terrestre', 'money'],
    logistics_commission: ['Comisión de logística', 'money'],
    entry_docs: ['Documentos de ingreso', 'money'],
    policy_usd: ['Póliza', 'money'],
    tc_paralelo: ['TC paralelo', 'rate'],
    tc_oficial: ['TC oficial', 'rate'],
    total_usd: ['Total en dólares', 'money'],
    total_bob: ['Total en bolivianos', 'money'],
    total_usd_display: ['Total en dólares (según el modo)', 'money'],
    show_bob: ['Mostrar total en bolivianos', 'flag'],
    hide_currency: ['Ocultar símbolo de moneda', 'flag'],
    exchange_mode: ['Modo de cambio', 'text'],
  }
  const OFFICE_VARS = {
    date: ['Fecha', 'text'],
    title: ['Título', 'text'],
    asesor: ['Asesor', 'text'],
    agreed_price: ['Precio acordado', 'money'],
    discount: ['Descuento', 'money'],
    rate: ['TC de exhibición', 'rate'],
    total_usd: ['Total en dólares', 'money'],
    total_bob: ['Total en bolivianos', 'money'],
    total_bob_official: ['Total en bolivianos (oficial)', 'money'],
    has_official_bob: ['Tiene boliviano oficial', 'flag'],
    show_bob: ['Mostrar total en bolivianos', 'flag'],
    hide_currency: ['Ocultar símbolo de moneda', 'flag'],
    exchange_mode: ['Modo de cambio', 'text'],
  }

  window.CARD_DEFS = {
    usa: {
      label: 'USA',
      def: USA,
      vars: USA_VARS,
      quote: 'COT-2419 · Toyota RAV4 XLE Hybrid 2021',
      ctx: {
        date: 'jueves, 17 de septiembre de 2026',
        title: 'TOYOTA RAV4 XLE HYBRID 2021',
        asesor: 'D. B.',
        vehicle_type: 'hybrid',
        kind: 'preliminary',
        auction: 17450,
        special_usa_account_enabled: false,
        special_usa_account: 0,
        fees: 2269,
        transfer_percent: 0.04,
        transfer_usa: 789,
        crane: 1550,
        show_hybrid_export: true,
        hybrid_export_cost: 500,
        transport: 3600,
        commission: 500,
        show_documentation: true,
        documentation: 700,
        show_policy: true,
        nationalization: 7274,
        blue_dollar: 9.6,
        official_dollar: 6.96,
        total_usd_display: 33575,
        total_bob: 322320,
        show_bob: false,
        hide_currency: false,
        exchange_mode: 'blue',
        show_participation_guarantee: true,
        garantia_value: 2618,
      },
    },
    china: {
      label: 'China',
      def: CHINA,
      vars: CHINA_VARS,
      quote: 'COT-2402 · BYD Song Plus EV 2025',
      ctx: {
        date: 'martes, 15 de septiembre de 2026',
        title: 'BYD SONG PLUS EV 2025',
        asesor: 'M. Q.',
        purchase_china: 18500,
        export_docs: 450,
        transfer: 780,
        crane: 350,
        transport: 2900,
        deconsolidation: 620,
        land_transport: 1450,
        logistics_commission: 500,
        entry_docs: 700,
        policy_usd: 6800,
        tc_paralelo: 9.6,
        tc_oficial: 6.96,
        total_usd: 33050,
        total_usd_display: 33050,
        total_bob: 317280,
        show_bob: true,
        hide_currency: false,
        exchange_mode: 'both',
      },
    },
    office: {
      label: 'Oficina',
      def: OFFICE,
      vars: OFFICE_VARS,
      quote: 'COT-2437 · Nissan Kicks Advance 2022',
      ctx: {
        date: 'miércoles, 16 de septiembre de 2026',
        title: 'NISSAN KICKS ADVANCE 2022',
        asesor: 'L. F.',
        agreed_price: 24900,
        discount: 900,
        rate: 9.6,
        total_usd: 24000,
        total_bob: 230400,
        total_bob_official: 167040,
        has_official_bob: false,
        show_bob: true,
        hide_currency: false,
        exchange_mode: 'blue',
      },
    },
  }
})()
