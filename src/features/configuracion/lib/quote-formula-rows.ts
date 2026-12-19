import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'
import type { RATE_KEYS } from '@/features/configuracion/lib/quote-formula'
import type { ImportSource } from '@/types/database'

/**
 * Modelo de filas y precedentes de la pantalla de fórmula estilo planilla.
 *
 * Traducción a datos reales del prototipo de la planilla Excel de cotización
 * (clase `Component`: el mapa `EXPL` y la construcción de
 * `filas`/`banda`). De ahí salen el ORDEN de las bandas —que sigue el flujo real
 * de cálculo, CIF → impuestos → póliza → lado origen, no el de
 * `USA_FIELD_GROUPS`/`CHINA_FIELD_GROUPS`—, los títulos, las notas, las
 * descripciones cortas y las fórmulas de la barra.
 *
 * Es SÓLO el modelo: acá no se calcula nada ni se toca ningún componente. Los
 * nombres de valores calculados son los reales de los motores
 * (`QuoteComputed` / `ChinaComputed`), para que la grilla que se construya
 * encima lea el resultado sin traducir nombres a mano.
 *
 * Por qué vive en `configuracion/lib` y no importa los motores: hoy
 * `cotizaciones` importa `configuracion/lib/quote-formula` (ver
 * `build-quote-usa.ts`, `build-quote-china.ts`, `formula-preview.ts`), así que
 * importar los motores desde acá invertiría esa dirección. Los campos de
 * entrada del motor viajan como literales de string (`SampleUnitField`).
 *
 * Fuera de alcance a propósito:
 * - **Tipo de cambio**: `tco`/`tcp` son filas de SÓLO LECTURA. `RATE_KEYS` no se
 *   versiona y ya se edita en otro lado con guardado inmediato. La tercera
 *   columna vestigial de tipo de cambio (docs/PENDIENTES.md) no tiene fila: no entra
 *   a ningún cálculo de estas bandas ni está en `RATE_KEYS`.
 * - **Depreciación por año**: ya tiene su `DepreciationModal` en el wizard, con
 *   una dimensión `scope` que el prototipo no contempla.
 * - **`freight` y `fixed_costs`** no tienen fila calculada propia: `freight` es
 *   la identidad de `quote_flete` (que ya es una fila editable) y `fixed_costs`
 *   se absorbe en `cif`, cuyos tres componentes ya son filas.
 */

export type FormulaRowFormat = 'usd' | 'pct' | 'raw'

/** Los orígenes que tienen grilla: todos menos Oficina, que no versiona nada. */
export type FormulaGridSource = Exclude<ImportSource, 'office'>

type RateKey = (typeof RATE_KEYS)[number]

/**
 * Campo de `QuoteInputs` / `ChinaInputs` / `DealerInputs` que alimenta una fila
 * de la unidad de ejemplo. La grilla las aplica como
 * `{ ...defaultInputs(values, rates), ...sample }`. En Compra dealer USA el
 * contenedor además elige qué transporte y qué export híbrido entran.
 */
export type SampleUnitField =
  | 'auction'
  | 'fob_or_msrp'
  | 'crane'
  | 'transport'
  | 'dealer_price'
  | 'table_value'
  | 'container'

/**
 * Nombres de los valores intermedios, tal cual los devuelven los motores:
 * `QuoteComputed` (USA, y la póliza de China bajo `poliza.*`) y `ChinaComputed`
 * (`transfer`, `total_usd`, `total_bob`).
 *
 * Las dos únicas excepciones son subtotales que el motor no expone como un campo
 * suyo, y van marcados como derivados:
 * - `usa_side_costs` = `computed_total_usd − computed_tax_total −
 *   computed_policy` (definida una sola vez en
 *   `cotizaciones/lib/quote-total-derivation.ts#usaSideCosts`).
 * - `china_side_costs` = `parallel_total` + la compra de ejemplo (la compra
 *   también se paga al paralelo: ver `total_bob` en `build-quote-china.ts`).
 */
export type ComputedValueName =
  | 'fob_base'
  | 'insurance'
  | 'computed_cif'
  | 'computed_fees'
  | 'computed_transfer_usa'
  | 'computed_tax_ga'
  | 'computed_tax_iva'
  | 'computed_tax_ice'
  | 'computed_tax_total'
  | 'computed_policy'
  | 'computed_participation_guarantee'
  | 'computed_total_usd'
  | 'computed_total_bob'
  | 'transfer'
  | 'total_usd'
  | 'total_bob'
  | 'usa_side_costs'
  | 'china_side_costs'
  // Compra dealer USA (`DealerComputed`)
  | 'usa_side_usd'
  | 'nationalization_usd'
  | 'total_usd_blue'
  | 'dealer_transport'
  | 'dealer_hybrid_export'

interface FormulaRowBase {
  /** Id de fila. Es lo que referencian los `precedents` — nunca el label. */
  id: string
  label: string
  /** Columna "de dónde sale" del prototipo. */
  note?: string
  /** Explicación corta (`EXPL[id][0]`). */
  description: string
  /** Fórmula corta para la barra de fórmula (`EXPL[id][1]`). */
  formula: string
  /** Ids de fila DEL MISMO origen que alimentan esta fila. */
  precedents: readonly string[]
}

/** Tipo de cambio: se muestra, no se edita acá y no se versiona. */
export interface FormulaRateRow extends FormulaRowBase {
  kind: 'rate'
  rateKey: RateKey
}

/** Unidad de ejemplo: sandbox local, no persiste ni entra a la versión. */
export interface FormulaSampleRow extends FormulaRowBase {
  kind: 'sample'
  sampleField: SampleUnitField
  defaultValue: number
  /** Con opciones, la celda es un selector y no un monto (el contenedor de
   * Compra dealer USA). */
  options?: readonly { value: number; label: string }[]
}

/** Fila que edita un parámetro versionable. */
export interface FormulaParamRow extends FormulaRowBase {
  kind: 'param'
  settingKey: QuoteSettingKey
  format: FormulaRowFormat
  /**
   * Presente cuando lo editable es el %, y la columna de valor muestra este
   * valor calculado (seguro, GA, IVA, ICE, fees, transferencia, garantía).
   */
  computed?: ComputedValueName
}

/** Fila enteramente calculada. */
export interface FormulaComputedRow extends FormulaRowBase {
  kind: 'computed'
  computed: ComputedValueName
  subtotal?: boolean
}

export type FormulaRow =
  FormulaRateRow | FormulaSampleRow | FormulaParamRow | FormulaComputedRow

export interface FormulaBand {
  title: string
  note: string
  rows: readonly FormulaRow[]
}

// ── Bandas compartidas por los dos orígenes ────────────────────────────────

const RATE_BAND: FormulaBand = {
  title: 'Tipo de cambio',
  note: 'no se versiona: cambia varias veces por semana',
  rows: [
    {
      kind: 'rate',
      id: 'tco',
      label: 'Dólar oficial (TCO)',
      rateKey: 'quote_official_dollar',
      note: 'impuestos y póliza',
      description:
        'Lo fija el dueño cada día. Convierte impuestos y póliza a bolivianos.',
      formula: 'no entra a la versión de la fórmula',
      precedents: [],
    },
    {
      kind: 'rate',
      id: 'tcp',
      label: 'Dólar paralelo (TCP)',
      rateKey: 'quote_blue_dollar',
      note: 'todo lo que se paga afuera',
      description: 'Convierte a bolivianos todo lo que se paga afuera.',
      formula: 'no entra a la versión de la fórmula',
      precedents: [],
    },
  ],
}

/**
 * Banda CIF. `base` es la fila de la unidad de ejemplo de la que arranca todo:
 * el valor de tabla en USA y en Compra dealer USA, la compra en China.
 */
function cifBand(base: {
  id: 'tabla' | 'compra'
  /** Cómo se nombra en las descripciones ("el valor de tabla"). */
  noun: string
  /** Cómo se nombra dentro de una fórmula corta ("valor tabla"). */
  short: string
}): FormulaBand {
  return {
    title: 'CIF · vehículo puesto en Bolivia',
    note: 'base imponible',
    rows: [
      {
        kind: 'param',
        id: 'dp',
        label: 'Factor DP gasolina',
        settingKey: 'quote_gasoline_dp_factor',
        format: 'raw',
        note: `multiplica ${base.noun}`,
        description: `Lo primero que se aplica: castiga ${base.noun} según el año de la unidad.`,
        formula: `= ${base.short} × factor`,
        precedents: [base.id],
      },
      {
        kind: 'computed',
        id: 'fobAj',
        label: 'FOB ajustado',
        computed: 'fob_base',
        note: `${base.short} × factor DP`,
        // El motor USA cae al remate cuando no hay FOB cargado
        // (`fob_or_msrp > 0 ? fob_or_msrp : auction`). No va como precedente:
        // pintaría la traza sobre un camino que sólo existe como fallback.
        description: `${base.noun.charAt(0).toUpperCase()}${base.noun.slice(1)} ya depreciado. Es la base de todo el CIF.`,
        formula: `= ${base.short} × factor DP`,
        precedents: [base.id, 'dp'],
      },
      {
        kind: 'param',
        id: 'seguro',
        label: 'Seguro',
        settingKey: 'quote_sure_percent',
        format: 'pct',
        computed: 'insurance',
        note: 'sobre el FOB ya ajustado',
        description: `Se calcula sobre el FOB YA ajustado, no sobre ${base.noun} original.`,
        formula: '= FOB ajustado × %',
        precedents: ['fobAj'],
      },
      {
        kind: 'param',
        id: 'flete',
        label: 'Flete marítimo',
        settingKey: 'quote_flete',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo que entra directo al CIF.',
        formula: 'suma al CIF',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'gtoPto',
        label: 'Gastos puerto',
        settingKey: 'quote_gto_pto',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo que entra directo al CIF.',
        formula: 'suma al CIF',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'gtoGarage',
        label: 'Gastos garaje',
        settingKey: 'quote_gto_garage',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo que entra directo al CIF.',
        formula: 'suma al CIF',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'utilidad',
        label: 'Utilidad',
        settingKey: 'quote_utility',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo que entra directo al CIF.',
        formula: 'suma al CIF',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'cif',
        label: 'Valor CIF',
        computed: 'computed_cif',
        subtotal: true,
        note: 'suma de todo lo de arriba',
        description:
          'El vehículo puesto en Bolivia, antes de impuestos. Es la base imponible.',
        formula: '= FOB ajustado + seguro + flete + fijos',
        precedents: [
          'fobAj',
          'seguro',
          'flete',
          'gtoPto',
          'gtoGarage',
          'utilidad',
        ],
      },
    ],
  }
}

/** Banda de impuestos. Cambian las claves, no la mecánica: el IVA y el ICE
 * salen del CIF + GA en los dos orígenes. */
function taxBand(keys: {
  ga: QuoteSettingKey
  iva: QuoteSettingKey
  ice: QuoteSettingKey
}): FormulaBand {
  return {
    title: 'Impuestos de importación',
    note: 'el IVA y el ICE salen del CIF + GA',
    rows: [
      {
        kind: 'param',
        id: 'ga',
        label: 'GA · gravamen arancelario',
        settingKey: keys.ga,
        format: 'pct',
        computed: 'computed_tax_ga',
        note: 'sobre el CIF',
        description: 'Único impuesto que sale del CIF solo.',
        formula: '= CIF × %',
        precedents: ['cif'],
      },
      {
        kind: 'param',
        id: 'iva',
        label: 'IVA',
        settingKey: keys.iva,
        format: 'pct',
        computed: 'computed_tax_iva',
        note: 'sobre CIF + GA',
        description:
          'No sale del CIF solo: sale del CIF más el GA ya sumado. Es el error clásico de la planilla.',
        formula: '= (CIF + GA) × %',
        precedents: ['cif', 'ga'],
      },
      {
        kind: 'param',
        id: 'ice',
        label: 'ICE',
        settingKey: keys.ice,
        format: 'pct',
        computed: 'computed_tax_ice',
        note: 'sobre CIF + GA',
        description:
          'Igual que el IVA: sobre el CIF más el GA, no sobre el CIF.',
        formula: '= (CIF + GA) × %',
        precedents: ['cif', 'ga'],
      },
      {
        kind: 'computed',
        id: 'imp',
        label: 'Total impuestos',
        computed: 'computed_tax_total',
        subtotal: true,
        note: 'al cambio oficial',
        description:
          'Los tres impuestos juntos. Se convierten a bolivianos al cambio OFICIAL.',
        formula: '= GA + IVA + ICE',
        precedents: ['ga', 'iva', 'ice'],
      },
    ],
  }
}

/** Los cinco gastos de despacho son las mismas claves compartidas en los dos
 * orígenes, con su propio valor cada uno. */
function policyBand(): FormulaBand {
  const fixed = (
    id: string,
    label: string,
    settingKey: QuoteSettingKey,
    description: string,
  ): FormulaParamRow => ({
    kind: 'param',
    id,
    label,
    settingKey,
    format: 'usd',
    description,
    formula: 'suma a la póliza',
    precedents: [],
  })
  return {
    title: 'Póliza · gastos de despacho',
    note: 'al cambio oficial',
    rows: [
      fixed(
        'polGaraje',
        'Factura garaje',
        'quote_policy_garage_invoice',
        'Gasto fijo de despacho. Todos juntos forman la póliza.',
      ),
      fixed(
        'polAgencia',
        'Agencia',
        'quote_policy_agencia',
        'Gasto fijo de despacho.',
      ),
      fixed(
        'polGasSao',
        'Gas y SAO',
        'quote_policy_gas_and_sao',
        'Gasto fijo de despacho.',
      ),
      fixed(
        'polVenta',
        'Factura de venta',
        'quote_policy_sales_invoice',
        'Gasto fijo de despacho.',
      ),
      fixed(
        'polAlmacenaje',
        'Almacenaje',
        'quote_policy_storage',
        'Gasto fijo de despacho.',
      ),
      {
        kind: 'computed',
        id: 'pol',
        label: 'Total póliza',
        computed: 'computed_policy',
        subtotal: true,
        note: 'suma de los 5',
        description:
          'La póliza: gastos de despacho. También va al cambio OFICIAL.',
        formula: '= suma de los 5 gastos fijos',
        precedents: [
          'polGaraje',
          'polAgencia',
          'polGasSao',
          'polVenta',
          'polAlmacenaje',
        ],
      },
    ],
  }
}

// ── USA ─────────────────────────────────────────────────────────────────────

export const USA_FORMULA_BANDS: readonly FormulaBand[] = [
  RATE_BAND,
  {
    title: 'Unidad de ejemplo',
    note: 'no se guarda: sirve para ver el efecto de cada cambio',
    rows: [
      {
        kind: 'sample',
        id: 'remate',
        label: 'Precio de remate',
        sampleField: 'auction',
        defaultValue: 32900,
        note: 'lo carga el asesor',
        description:
          'Dato de la unidad, no de la fórmula. Está acá para ver el efecto de cada cambio.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
      {
        kind: 'sample',
        id: 'tabla',
        label: 'Valor tabla (FOB / MSRP)',
        sampleField: 'fob_or_msrp',
        defaultValue: 41610,
        note: 'FOB de tabla del año',
        description:
          'El FOB de tabla del año y modelo. De acá arranca todo el lado CIF.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
      {
        kind: 'sample',
        id: 'grua',
        label: 'Grúa',
        sampleField: 'crane',
        defaultValue: 1350,
        note: 'subasta → puerto',
        description: 'Traslado desde la subasta al puerto.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
      {
        kind: 'sample',
        id: 'transporte',
        label: 'Transporte',
        sampleField: 'transport',
        defaultValue: 3700,
        note: 'USA – Chile – Bolivia',
        description: 'Tramo USA – Chile – Bolivia.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
    ],
  },
  cifBand({ id: 'tabla', noun: 'el valor de tabla', short: 'valor tabla' }),
  taxBand({
    ga: 'quote_ga_percent',
    iva: 'quote_iva_percent',
    ice: 'quote_ice_percent',
  }),
  policyBand(),
  {
    title: 'Lado Estados Unidos',
    note: 'al cambio paralelo',
    rows: [
      {
        kind: 'param',
        id: 'fees',
        label: 'Fees / tarifa USA',
        settingKey: 'quote_fees_percent',
        format: 'pct',
        computed: 'computed_fees',
        note: 'sobre el remate',
        description: 'Porcentaje sobre el remate: lo que cobra la subasta.',
        formula: '= remate × %',
        precedents: ['remate'],
      },
      {
        kind: 'param',
        id: 'transfer',
        label: 'Transferencia a USA',
        settingKey: 'quote_transfer_percent',
        format: 'pct',
        computed: 'computed_transfer_usa',
        note: 'sobre remate + fees',
        description:
          'Comisión por girar la plata. Sale del remate MÁS el fee ya calculado.',
        formula: '= (remate + fees) × %',
        precedents: ['remate', 'fees'],
      },
      {
        kind: 'param',
        id: 'comision',
        label: 'Comisión',
        settingKey: 'quote_commission',
        format: 'usd',
        note: 'servicio de logística',
        description: 'Monto fijo del servicio de logística.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'documentacion',
        label: 'Documentación de ingreso',
        settingKey: 'quote_documentation',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo por facturas y documentos de ingreso.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'hibrido',
        label: 'Costo export. híbrido / eléctrico',
        settingKey: 'quote_hybrid_export_cost',
        format: 'usd',
        note: 'solo híbrido o eléctrico',
        description: 'Solo se suma si la unidad es híbrida o eléctrica.',
        formula: 'condicional por tipo de unidad',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'cuentaUsa',
        label: 'Cuenta especial USA',
        settingKey: 'quote_special_usa_account',
        format: 'usd',
        note: 'solo si está activada',
        description: 'Solo se suma si la cotización activa la cuenta especial.',
        formula: 'condicional por cotización',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'origen',
        label: 'Total lado Estados Unidos',
        computed: 'usa_side_costs',
        subtotal: true,
        note: 'incluye remate, grúa y transporte',
        description:
          'Todo lo que se paga afuera. Se convierte a bolivianos al cambio PARALELO.',
        formula: '= remate + fees + transferencia + fijos',
        precedents: [
          'remate',
          'fees',
          'transfer',
          'grua',
          'transporte',
          'comision',
          'documentacion',
          'hibrido',
          'cuentaUsa',
        ],
      },
    ],
  },
  {
    title: 'Aparte',
    note: 'nunca se suma a ningún total',
    rows: [
      {
        kind: 'param',
        id: 'garantia',
        label: 'Garantía de participación',
        settingKey: 'quote_participation_guarantee_percent',
        format: 'pct',
        computed: 'computed_participation_guarantee',
        note: 'sobre el remate, se recupera',
        description:
          'Se muestra aparte y NUNCA se suma al total: es plata que se recupera.',
        formula: '= remate × %',
        precedents: ['remate'],
      },
    ],
  },
  {
    title: 'Total',
    note: 'pie de la planilla: no hay nada editable acá',
    rows: [
      {
        kind: 'computed',
        id: 'totalUsd',
        label: 'Total en dólares',
        computed: 'computed_total_usd',
        subtotal: true,
        note: 'sin la garantía',
        description:
          'La unidad puesta en Bolivia, en dólares. La garantía de participación queda afuera.',
        formula: '= lado origen + impuestos + póliza',
        precedents: ['origen', 'imp', 'pol'],
      },
      {
        kind: 'computed',
        id: 'totalBob',
        label: 'Total en bolivianos',
        computed: 'computed_total_bob',
        subtotal: true,
        note: 'cada parte con su tipo de cambio',
        description:
          'No es un solo tipo de cambio aplicado a todo: el lado de origen va al paralelo y los impuestos más la póliza al oficial.',
        formula: '= lado origen × paralelo + (impuestos + póliza) × oficial',
        precedents: ['origen', 'imp', 'pol', 'tcp', 'tco'],
      },
    ],
  },
]

// ── China ───────────────────────────────────────────────────────────────────

export const CHINA_FORMULA_BANDS: readonly FormulaBand[] = [
  RATE_BAND,
  {
    title: 'Unidad de ejemplo',
    note: 'no se guarda: sirve para ver el efecto de cada cambio',
    rows: [
      {
        kind: 'sample',
        id: 'compra',
        label: 'Compra en China',
        sampleField: 'fob_or_msrp',
        defaultValue: 27500,
        note: 'precio pactado en China',
        description:
          'Dato de la unidad: el precio pactado con el proveedor chino.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
    ],
  },
  cifBand({ id: 'compra', noun: 'la compra en China', short: 'compra' }),
  taxBand({
    ga: 'quote_china_ga_percent',
    iva: 'quote_china_iva_percent',
    ice: 'quote_china_ice_percent',
  }),
  policyBand(),
  {
    title: 'Lado China',
    note: 'al cambio paralelo',
    rows: [
      {
        kind: 'param',
        id: 'docsExport',
        label: 'Documentos de exportación',
        settingKey: 'quote_china_export_docs',
        format: 'usd',
        note: '1er pago',
        description: 'Documentos de exportación del lado chino.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'transfer',
        label: 'Transferencia a China',
        settingKey: 'quote_transfer_percent',
        format: 'pct',
        computed: 'transfer',
        note: 'sobre compra + documentos',
        // El prototipo la calcula sobre la compra sola; el motor real
        // (`build-quote-china.ts`) suma los documentos de exportación antes de
        // aplicar el %. Manda el motor.
        description:
          'Comisión por girar la plata. Sale de la compra MÁS los documentos de exportación.',
        formula: '= (compra + documentos de exportación) × %',
        precedents: ['compra', 'docsExport'],
      },
      {
        kind: 'param',
        id: 'gruaChina',
        label: 'Grúa',
        settingKey: 'quote_china_crane',
        format: 'usd',
        note: '2do pago',
        description:
          'Traslado en China hasta el puerto. A diferencia de USA, acá es un parámetro de la fórmula, no un dato de la unidad.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'desconsolidacion',
        label: 'Desconsolidación',
        settingKey: 'quote_china_deconsolidation',
        format: 'usd',
        note: '2do pago',
        description: 'Monto fijo del servicio de desconsolidación.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'transporteTerrestre',
        label: 'Transporte terrestre',
        settingKey: 'quote_china_land_transport',
        format: 'usd',
        note: '2do pago',
        description: 'Monto fijo del tramo de transporte terrestre.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'comisionLogistica',
        label: 'Comisión',
        settingKey: 'quote_china_logistics_commission',
        format: 'usd',
        note: '2do pago',
        description: 'Monto fijo del servicio de logística.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'docsIngreso',
        label: 'Documentos de ingreso',
        settingKey: 'quote_china_entry_docs',
        format: 'usd',
        note: 'facturas y documentos',
        description: 'Facturas y documentos de ingreso.',
        formula: 'suma al lado de origen',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'origen',
        label: 'Total lado China',
        computed: 'china_side_costs',
        subtotal: true,
        note: 'incluye la compra',
        description:
          'Todo lo que se paga afuera. Se convierte a bolivianos al cambio PARALELO.',
        formula: '= compra + documentos + transferencia + fijos',
        precedents: [
          'compra',
          'docsExport',
          'transfer',
          'gruaChina',
          'desconsolidacion',
          'transporteTerrestre',
          'comisionLogistica',
          'docsIngreso',
        ],
      },
    ],
  },
  {
    title: 'Total',
    note: 'pie de la planilla: no hay nada editable acá',
    rows: [
      {
        kind: 'computed',
        id: 'totalBob',
        label: 'Total en bolivianos',
        computed: 'total_bob',
        subtotal: true,
        note: 'cada parte con su tipo de cambio',
        description:
          'No es un solo tipo de cambio aplicado a todo: el lado de China va al paralelo y los impuestos más la póliza al oficial.',
        formula: '= lado origen × paralelo + (impuestos + póliza) × oficial',
        precedents: ['origen', 'imp', 'pol', 'tcp', 'tco'],
      },
      {
        kind: 'computed',
        id: 'totalUsd',
        label: 'Total en dólares',
        computed: 'total_usd',
        subtotal: true,
        note: 'el total en bolivianos, al paralelo',
        description:
          'China no arma el total en dólares sumando: parte del total en bolivianos y lo expresa al cambio paralelo.',
        formula: '= total en bolivianos ÷ paralelo',
        precedents: ['totalBob', 'tcp'],
      },
    ],
  },
]

/** Oficina no versiona nada: una venta en plaza no importa nada, y el prototipo
 * tampoco le dibuja filas. */
export const OFFICE_FORMULA_BANDS: readonly FormulaBand[] = []

// ── Compra dealer USA ──────────────────────────────────────────────────────

/**
 * Hoja COTIZACIÓN del Excel oficial, filas 80-111. La póliza es la de USA (CIF,
 * impuestos y despacho, con las mismas claves en su propia serie); lo propio es
 * el lado Estados Unidos, con transporte y export híbrido POR CONTENEDOR. Los
 * dos contenedores son filas editables —una por clave—; el de la unidad de
 * ejemplo decide cuál entra a la suma.
 */
export const DEALER_FORMULA_BANDS: readonly FormulaBand[] = [
  RATE_BAND,
  {
    title: 'Unidad de ejemplo',
    note: 'no se guarda: sirve para ver el efecto de cada cambio',
    rows: [
      {
        kind: 'sample',
        id: 'contenedor',
        label: 'Contenedor',
        sampleField: 'container',
        defaultValue: 20,
        options: [
          { value: 20, label: '20 pies · 1 vehículo' },
          { value: 40, label: '40 pies · 2 vehículos' },
        ],
        note: 'elige transporte y export',
        description:
          'Con 20 pies viaja un vehículo solo; con 40 pies viajan dos y cada uno paga la mitad del contenedor.',
        formula: 'lo elige el asesor en la cotización',
        precedents: [],
      },
      {
        kind: 'sample',
        id: 'precio',
        label: 'Precio del dealer',
        sampleField: 'dealer_price',
        defaultValue: 65000,
        note: 'lo carga el asesor',
        description:
          'Dato de la unidad, no de la fórmula. Está acá para ver el efecto de cada cambio.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
      {
        kind: 'sample',
        id: 'tabla',
        label: 'Valor tabla',
        sampleField: 'table_value',
        defaultValue: 52000,
        note: 'base de la póliza',
        description:
          'El valor de tabla del año y modelo. Si la cotización no lo tiene, la póliza sale del precio del dealer.',
        formula: 'lo carga el asesor en la cotización',
        precedents: [],
      },
    ],
  },
  cifBand({ id: 'tabla', noun: 'el valor tabla', short: 'valor tabla' }),
  taxBand({
    ga: 'quote_ga_percent',
    iva: 'quote_iva_percent',
    ice: 'quote_ice_percent',
  }),
  policyBand(),
  {
    title: 'Nacionalización',
    note: 'al cambio oficial',
    rows: [
      {
        kind: 'computed',
        id: 'nacionalizacion',
        label: 'Nacionalización',
        computed: 'nationalization_usd',
        subtotal: true,
        note: 'impuestos + póliza',
        description:
          'Lo que cuesta nacionalizar el vehículo. Es lo único que va al cambio OFICIAL. En la cotización se puede fijar a mano.',
        formula: '= impuestos + póliza',
        precedents: ['imp', 'pol'],
      },
    ],
  },
  {
    title: 'Lado Estados Unidos',
    note: 'al cambio paralelo',
    rows: [
      {
        kind: 'param',
        id: 'fees',
        label: 'Fee / tax del dealer',
        settingKey: 'quote_dealer_fees_percent',
        format: 'pct',
        computed: 'computed_fees',
        note: 'sobre el precio · depende del estado',
        description:
          'Porcentaje sobre el precio del dealer. Cambia según el estado donde se compra.',
        formula: '= precio × %',
        precedents: ['precio'],
      },
      {
        kind: 'param',
        id: 'transfer',
        label: 'Transferencia',
        settingKey: 'quote_transfer_percent',
        format: 'pct',
        computed: 'computed_transfer_usa',
        note: 'sobre precio + fee',
        description:
          'Comisión por girar la plata. Sale del precio MÁS el fee ya calculado.',
        formula: '= (precio + fee) × %',
        precedents: ['precio', 'fees'],
      },
      {
        kind: 'param',
        id: 'grua',
        label: 'Grúa',
        settingKey: 'quote_dealer_crane',
        format: 'usd',
        note: 'dealer → puerto',
        description:
          'Traslado del dealer al puerto. En la cotización sube si el dealer está lejos.',
        formula: 'suma al lado Estados Unidos',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'transporte20',
        label: 'Transporte · 20 pies',
        settingKey: 'quote_dealer_transport_20',
        format: 'usd',
        note: 'por vehículo',
        description: 'Flete por vehículo con contenedor de 20 pies.',
        formula: 'entra si el contenedor es de 20 pies',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'transporte40',
        label: 'Transporte · 40 pies',
        settingKey: 'quote_dealer_transport_40',
        format: 'usd',
        note: 'por vehículo',
        description:
          'Flete por vehículo con contenedor de 40 pies (la mitad del contenedor).',
        formula: 'entra si el contenedor es de 40 pies',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'transporte',
        label: 'Transporte del ejemplo',
        computed: 'dealer_transport',
        note: 'según el contenedor',
        description:
          'El transporte del contenedor elegido en la unidad de ejemplo.',
        formula: '= transporte del contenedor',
        precedents: ['contenedor', 'transporte20', 'transporte40'],
      },
      {
        kind: 'param',
        id: 'export20',
        label: 'Export híbrido / eléctrico · 20 pies',
        settingKey: 'quote_dealer_hybrid_export_20',
        format: 'usd',
        note: 'por vehículo',
        description:
          'Trámite de exportación de un híbrido o eléctrico con contenedor de 20 pies. En la cotización se quita si no aplica.',
        formula: 'entra si el contenedor es de 20 pies',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'export40',
        label: 'Export híbrido / eléctrico · 40 pies',
        settingKey: 'quote_dealer_hybrid_export_40',
        format: 'usd',
        note: 'por vehículo',
        description:
          'Lo mismo con contenedor de 40 pies. En la cotización se quita si no aplica.',
        formula: 'entra si el contenedor es de 40 pies',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'export',
        label: 'Export híbrido del ejemplo',
        computed: 'dealer_hybrid_export',
        note: 'según el contenedor',
        description:
          'El export híbrido del contenedor elegido en la unidad de ejemplo.',
        formula: '= export del contenedor',
        precedents: ['contenedor', 'export20', 'export40'],
      },
      {
        kind: 'param',
        id: 'comision',
        label: 'Comisión',
        settingKey: 'quote_dealer_commission',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo del servicio.',
        formula: 'suma al lado Estados Unidos',
        precedents: [],
      },
      {
        kind: 'param',
        id: 'documentacion',
        label: 'Documentación',
        settingKey: 'quote_dealer_documentation',
        format: 'usd',
        note: 'monto fijo',
        description: 'Monto fijo por facturas y documentos.',
        formula: 'suma al lado Estados Unidos',
        precedents: [],
      },
      {
        kind: 'computed',
        id: 'origen',
        label: 'Total lado Estados Unidos',
        computed: 'usa_side_usd',
        subtotal: true,
        note: 'incluye el precio del dealer',
        description:
          'Todo lo que se paga afuera. Se convierte a bolivianos al cambio PARALELO.',
        formula:
          '= precio + fee + transferencia + grúa + transporte + export + comisión + documentación',
        precedents: [
          'precio',
          'fees',
          'transfer',
          'grua',
          'transporte',
          'export',
          'comision',
          'documentacion',
        ],
      },
    ],
  },
  {
    title: 'Total',
    note: 'pie de la planilla: no hay nada editable acá',
    rows: [
      {
        kind: 'computed',
        id: 'totalBob',
        label: 'Total en bolivianos',
        computed: 'total_bob',
        subtotal: true,
        note: 'cada parte con su tipo de cambio',
        description:
          'El lado Estados Unidos va al paralelo y la nacionalización al oficial.',
        formula: '= lado EE. UU. × paralelo + nacionalización × oficial',
        precedents: ['origen', 'nacionalizacion', 'tcp', 'tco'],
      },
      {
        kind: 'computed',
        id: 'totalUsdBlue',
        label: 'Total en dólares (paralelo)',
        computed: 'total_usd_blue',
        subtotal: true,
        note: 'lo que lee el Excel',
        description:
          'El total en bolivianos expresado en dólar paralelo, redondeado a dólar entero como el Excel.',
        formula: '= total Bs ÷ paralelo',
        precedents: ['totalBob', 'tcp'],
      },
      {
        kind: 'computed',
        id: 'totalUsd',
        label: 'Total en dólares (suma nominal)',
        computed: 'total_usd',
        subtotal: true,
        note: 'la lectura «oficial»',
        description:
          'La suma en dólares sin convertir: lado Estados Unidos más nacionalización.',
        formula: '= lado EE. UU. + nacionalización',
        precedents: ['origen', 'nacionalizacion'],
      },
    ],
  },
]

export const FORMULA_BANDS_BY_SOURCE: Record<
  ImportSource,
  readonly FormulaBand[]
> = {
  usa: USA_FORMULA_BANDS,
  china: CHINA_FORMULA_BANDS,
  office: OFFICE_FORMULA_BANDS,
  dealer: DEALER_FORMULA_BANDS,
}

const flattenRows = (bands: readonly FormulaBand[]): readonly FormulaRow[] =>
  bands.flatMap((band) => band.rows)

/** Las mismas filas de `USA_FORMULA_BANDS`, aplanadas y en orden. */
export const USA_FORMULA_ROWS = flattenRows(USA_FORMULA_BANDS)
export const CHINA_FORMULA_ROWS = flattenRows(CHINA_FORMULA_BANDS)
export const DEALER_FORMULA_ROWS = flattenRows(DEALER_FORMULA_BANDS)

export const FORMULA_ROWS_BY_SOURCE: Record<
  ImportSource,
  readonly FormulaRow[]
> = {
  usa: USA_FORMULA_ROWS,
  china: CHINA_FORMULA_ROWS,
  office: [],
  dealer: DEALER_FORMULA_ROWS,
}

export function findFormulaRow(
  source: ImportSource,
  id: string,
): FormulaRow | undefined {
  return FORMULA_ROWS_BY_SOURCE[source].find((row) => row.id === id)
}

/** Como `findFormulaRow`, pero por `settingKey` — para presentar una clave de
 * `params` (ej. un diff borrador/publicada) con su etiqueta y formato. */
export function findFormulaParamRow(
  source: ImportSource,
  settingKey: string,
): FormulaParamRow | undefined {
  return FORMULA_ROWS_BY_SOURCE[source].find(
    (row): row is FormulaParamRow =>
      row.kind === 'param' && row.settingKey === settingKey,
  )
}

/**
 * Valores de arranque de la unidad de ejemplo, derivados de las propias filas
 * `kind: 'sample'` — no hay una segunda lista que mantener en sincronía.
 *
 * No persiste ni se versiona: es el sandbox del ejemplo en vivo, y es hoy la
 * única fuente de ese ejemplo. El `REFERENCE_FOB_USD` fijo de
 * `cotizaciones/lib/formula-preview.ts` quedó acotado al antes/después de
 * publicar, que necesita un caso idéntico entre las dos corridas.
 */
export function defaultSampleUnit(
  source: ImportSource,
): Partial<Record<SampleUnitField, number>> {
  const out: Partial<Record<SampleUnitField, number>> = {}
  for (const row of FORMULA_ROWS_BY_SOURCE[source]) {
    if (row.kind === 'sample') {
      out[row.sampleField] = row.defaultValue
    }
  }
  return out
}
