import { fmtBob, fmtUsd } from '@/lib/utils'
import { fmtCellPercent } from '@/features/cotizaciones/lib/formula-cell-format'
import type {
  QuoteComputed,
  QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type {
  ChinaComputed,
  ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'

/**
 * De dónde sale cada total de `/configuracion/cotizacion`, paso por paso.
 *
 * La regla que mantiene honesta a esta pantalla: **ningún número se escribe a
 * mano ni se recalcula acá**. Cada operando es un campo de `QuoteInputs` /
 * `ChinaInputs` (el objeto EXACTO que se le pasó al motor) y cada resultado es
 * un campo de `QuoteComputed` / `ChinaComputed` (lo que el motor devolvió).
 * Por eso el builder recibe los `inputs` y no los `values` del borrador: los
 * `??` de `defaultInputs` pueden diferir del draft —`participation_guarantee_percent`
 * cae en `0.15` cuando falta— y leer el draft mostraría un porcentaje que el
 * motor no usó.
 *
 * Consecuencia buscada: al editar un parámetro se mueve solo, y no se puede
 * desincronizar del cálculo real. Reemplaza al resumen narrado que vivía abajo
 * de la grilla, que contaba lo mismo pero con un FOB fijo y lejos de los
 * números que describía.
 */

/**
 * - `input`   — campo de `QuoteInputs`/`ChinaInputs`: el número exacto que se
 *               le dio al motor (param del borrador, unidad de ejemplo o TC).
 * - `engine`  — campo del resultado del motor.
 * - `derived` — los DOS únicos subtotales que el motor no expone como campo
 *               propio, ya declarados en `configuracion/lib/quote-formula-rows.ts`:
 *               `usa_side_costs` y `china_side_costs`. Nada más puede serlo.
 */
export type DerivationOrigin = 'input' | 'engine' | 'derived'

export interface DerivationValueToken {
  kind: 'value'
  formatted: string
  value: number
  origin: DerivationOrigin
  /** Nombre literal de la fuente: `computed_cif`, `ga_percent`, `auction`… */
  source: string
  /** Rótulo corto entre paréntesis, cuando el número no se explica solo. */
  hint?: string
}

export interface DerivationOpToken {
  kind: 'op'
  text: '+' | '×' | '÷' | '(' | ')'
}

export type DerivationToken = DerivationValueToken | DerivationOpToken

export interface DerivationStep {
  id: string
  label: string
  /** La línea de la cuenta. Vacía cuando el paso es sólo una nota. */
  line: readonly DerivationToken[]
  /**
   * Ausente cuando la línea no cierra en un `=`. Es el caso de las dos patas
   * del total en bolivianos: ver el docblock de `bobLegs`.
   */
  result?: DerivationValueToken
  /** Lo no obvio del paso, en castellano. Siempre presente. */
  note: string
}

export interface DerivationTotal {
  id: 'usd' | 'bob' | 'guarantee'
  title: string
  formatted: string
  currency: 'usd' | 'bob'
  /** `warn` = la garantía: se muestra siempre, pero nunca suma. */
  tone?: 'default' | 'warn'
  steps: readonly DerivationStep[]
}

export interface QuoteTotalsDerivation {
  source: 'usa' | 'china'
  totals: readonly DerivationTotal[]
}

export interface UsaDerivationInput {
  source: 'usa'
  inputs: QuoteInputs
  computed: QuoteComputed
}

export interface ChinaDerivationInput {
  source: 'china'
  inputs: ChinaInputs
  computed: ChinaComputed
}

export type TotalsDerivationInput = UsaDerivationInput | ChinaDerivationInput

// ── Los dos subtotales derivados ────────────────────────────────────────────

/**
 * Lo que se paga del lado de Estados Unidos. El motor no lo expone: sale de
 * restarle al total en dólares los impuestos y la póliza. Definido acá una sola
 * vez — lo consume también `formula-grid.tsx` para la fila `usa_side_costs` de
 * la grilla.
 */
export function usaSideCosts(computed: QuoteComputed): number {
  return (
    computed.computed_total_usd -
    computed.computed_tax_total -
    computed.computed_policy
  )
}

/**
 * Lo que se paga al paralelo en China: los gastos (`parallel_total`) más la
 * compra, que también se paga al paralelo (ver `total_bob` en
 * `build-quote-china.ts`).
 */
export function chinaSideCosts(computed: ChinaComputed): number {
  return computed.parallel_total + computed.snapshot.purchase_china
}

// ── Formateo ────────────────────────────────────────────────────────────────

/**
 * Reparte los sumandos de una suma en enteros que suman EXACTAMENTE el total
 * redondeado (reparto por resto mayor, mismo criterio que
 * `largestRemainderPercents` en `quote-appraisal-amounts.ts`).
 *
 * Hace falta porque `fmtUsd` redondea a enteros: `round(a) + round(b)` no tiene
 * por qué dar `round(a + b)`, y una cadena que no cierra a la vista arruina
 * justamente lo que este panel viene a explicar.
 *
 * **El total nunca se ajusta, sólo los sumandos.** Contrapartida asumida: un
 * sumando puede quedar 1 USD distinto del mismo número mostrado en la celda de
 * la grilla (que formatea cada valor por su cuenta). Se prefiere eso a mostrar
 * una suma que no da.
 */
export function formatAdditiveUsd(
  parts: readonly number[],
  total: number,
): number[] {
  const rounded = parts.map((p) => Math.round(p))
  if (rounded.length === 0) {
    return rounded
  }
  const drift = Math.round(total) - rounded.reduce((acc, n) => acc + n, 0)
  if (drift === 0) {
    return rounded
  }
  // Las partes que más perdieron al redondear (o más ganaron, si hay que
  // restar) absorben el resto, de a 1 USD.
  const step = Math.sign(drift)
  const byRemainder = parts
    .map((p, i) => ({ i, rest: p - (rounded[i] ?? 0) }))
    .sort((a, b) => (step > 0 ? b.rest - a.rest : a.rest - b.rest))
  for (let k = 0; k < Math.abs(drift); k++) {
    const target = byRemainder[k % byRemainder.length]
    if (target) {
      rounded[target.i] = (rounded[target.i] ?? 0) + step
    }
  }
  return rounded
}

function op(text: DerivationOpToken['text']): DerivationOpToken {
  return { kind: 'op', text }
}

function token(
  origin: DerivationOrigin,
  value: number,
  source: string,
  formatted: string,
  hint?: string,
): DerivationValueToken {
  return {
    kind: 'value',
    formatted,
    value,
    origin,
    source,
    ...(hint != null ? { hint } : {}),
  }
}

/** Monto en dólares que viene del motor. */
function engine(
  value: number,
  source: string,
  hint?: string,
): DerivationValueToken {
  return token('engine', value, source, fmtUsd(value), hint)
}

/** Monto en bolivianos que viene del motor. */
function engineBob(
  value: number,
  source: string,
  hint?: string,
): DerivationValueToken {
  return token('engine', value, source, fmtBob(value), hint)
}

/** Monto en dólares que se le dio al motor. */
function given(
  value: number,
  source: string,
  hint?: string,
): DerivationValueToken {
  return token('input', value, source, fmtUsd(value), hint)
}

/** Porcentaje, tal cual se lo pasaron al motor. */
function percent(value: number, source: string): DerivationValueToken {
  return token('input', value, source, fmtCellPercent(value))
}

/** Factor DP de gasolina: no es plata ni porcentaje, es un multiplicador. */
function factor(value: number, source: string): DerivationValueToken {
  return token('input', value, source, String(value))
}

/** Tipo de cambio. `fmtNum` redondearía 12,6 a 13. */
function rate(
  value: number,
  source: string,
  hint: string,
): DerivationValueToken {
  return token('input', value, source, value.toFixed(2), hint)
}

interface AdditivePart {
  value: number
  source: string
  origin: DerivationOrigin
  hint?: string
}

/**
 * Línea de suma cuyos sumandos, ya formateados, dan exactamente el total.
 * Los sumandos en cero se descartan: no cambian la suma y ensucian la cuenta.
 */
function additiveLine(
  parts: readonly AdditivePart[],
  total: number,
): DerivationToken[] {
  const visible = parts.filter((p) => p.value !== 0)
  const used = visible.length > 0 ? visible : parts.slice(0, 1)
  const amounts = formatAdditiveUsd(
    used.map((p) => p.value),
    total,
  )
  const line: DerivationToken[] = []
  used.forEach((part, i) => {
    if (i > 0) {
      line.push(op('+'))
    }
    line.push(
      token(
        part.origin,
        part.value,
        part.source,
        fmtUsd(amounts[i] ?? 0),
        part.hint,
      ),
    )
  })
  return line
}

// ── USA ─────────────────────────────────────────────────────────────────────

function usaBaseStep(
  inputs: QuoteInputs,
  computed: QuoteComputed,
): DerivationStep {
  // Misma condición que `computeQuote`: `fob_or_msrp > 0 ? fob_or_msrp : auction`.
  const usesAuction = !(inputs.fob_or_msrp > 0)
  const base = usesAuction
    ? given(inputs.auction, 'auction', 'remate')
    : given(inputs.fob_or_msrp, 'fob_or_msrp', 'valor tabla')

  const note =
    usesAuction && inputs.auction <= 0
      ? 'La unidad de ejemplo no tiene ni valor de tabla ni remate, así que la base es cero y todo lo que sigue da cero. No es un error: en esta cadena el motor no divide por nada.'
      : usesAuction
        ? 'No hay valor de tabla cargado, así que el motor toma el remate como base. El factor DP de gasolina se aplica antes que todo lo demás.'
        : 'El factor DP de gasolina se aplica antes que todo lo demás. Si el valor de tabla estuviera en cero, la base sería el remate.'

  return {
    id: 'fob_base',
    label: 'Base FOB, ya ajustada',
    line: [
      base,
      op('×'),
      factor(inputs.gasoline_dp_factor, 'gasoline_dp_factor'),
    ],
    result: engine(computed.breakdown.fob_base, 'breakdown.fob_base'),
    note,
  }
}

function usaUsdSteps(
  inputs: QuoteInputs,
  computed: QuoteComputed,
): DerivationStep[] {
  const cifBase: DerivationToken[] = [
    op('('),
    engine(computed.computed_cif, 'computed_cif'),
    op('+'),
    engine(computed.computed_tax_ga, 'computed_tax_ga'),
    op(')'),
  ]
  const sideCosts = usaSideCosts(computed)
  const specialOn = inputs.special_usa_account_enabled === true
  const special = specialOn ? (inputs.special_usa_account ?? 0) : 0

  return [
    usaBaseStep(inputs, computed),
    {
      id: 'insurance',
      label: 'Seguro',
      line: [
        engine(computed.breakdown.fob_base, 'breakdown.fob_base'),
        op('×'),
        percent(inputs.sure_percent, 'sure_percent'),
      ],
      result: engine(computed.breakdown.insurance, 'breakdown.insurance'),
      note: 'Sale del FOB YA ajustado por el factor DP, no del valor original.',
    },
    {
      id: 'cif',
      label: 'CIF — base imponible',
      line: additiveLine(
        [
          {
            value: computed.breakdown.fob_base,
            source: 'breakdown.fob_base',
            origin: 'engine',
          },
          {
            value: computed.breakdown.insurance,
            source: 'breakdown.insurance',
            origin: 'engine',
            hint: 'seguro',
          },
          {
            value: computed.breakdown.freight,
            source: 'breakdown.freight',
            origin: 'engine',
            hint: 'flete',
          },
          {
            value: computed.breakdown.fixed_costs,
            source: 'breakdown.fixed_costs',
            origin: 'engine',
            hint: 'costos fijos',
          },
        ],
        computed.computed_cif,
      ),
      result: engine(computed.computed_cif, 'computed_cif'),
      note: 'El vehículo puesto en Bolivia, antes de impuestos. Los costos fijos son tres: gastos PTO, gastos garaje y utilidad.',
    },
    {
      id: 'ga',
      label: 'GA',
      line: [
        engine(computed.computed_cif, 'computed_cif'),
        op('×'),
        percent(inputs.ga_percent, 'ga_percent'),
      ],
      result: engine(computed.computed_tax_ga, 'computed_tax_ga'),
      note: 'El primer impuesto, y el único que sale del CIF solo.',
    },
    {
      id: 'ice',
      label: 'ICE',
      line: [...cifBase, op('×'), percent(inputs.ice_percent, 'ice_percent')],
      result: engine(computed.computed_tax_ice, 'computed_tax_ice'),
      note: 'Acá está la parte que casi nadie ve: el ICE NO sale del CIF solo, sale del CIF con el GA ya sumado.',
    },
    {
      id: 'iva',
      label: 'IVA',
      line: [...cifBase, op('×'), percent(inputs.iva_percent, 'iva_percent')],
      result: engine(computed.computed_tax_iva, 'computed_tax_iva'),
      note: 'Misma base que el ICE: CIF más GA.',
    },
    {
      id: 'taxes',
      label: 'Impuestos',
      line: additiveLine(
        [
          {
            value: computed.computed_tax_ga,
            source: 'computed_tax_ga',
            origin: 'engine',
            hint: 'GA',
          },
          {
            value: computed.computed_tax_ice,
            source: 'computed_tax_ice',
            origin: 'engine',
            hint: 'ICE',
          },
          {
            value: computed.computed_tax_iva,
            source: 'computed_tax_iva',
            origin: 'engine',
            hint: 'IVA',
          },
        ],
        computed.computed_tax_total,
      ),
      result: engine(computed.computed_tax_total, 'computed_tax_total'),
      note: 'Los tres juntos. Se convierten al tipo de cambio oficial.',
    },
    {
      id: 'policy',
      label: 'Póliza',
      line: additiveLine(
        [
          {
            value: inputs.policy_garage_invoice,
            source: 'policy_garage_invoice',
            origin: 'input',
            hint: 'garaje',
          },
          {
            value: inputs.policy_agencia,
            source: 'policy_agencia',
            origin: 'input',
            hint: 'agencia',
          },
          {
            value: inputs.policy_gas_and_sao,
            source: 'policy_gas_and_sao',
            origin: 'input',
            hint: 'gas y SAO',
          },
          {
            value: inputs.policy_sales_invoice,
            source: 'policy_sales_invoice',
            origin: 'input',
            hint: 'ventas',
          },
          {
            value: inputs.policy_storage,
            source: 'policy_storage',
            origin: 'input',
            hint: 'almacenaje',
          },
        ],
        computed.computed_policy,
      ),
      result: engine(computed.computed_policy, 'computed_policy'),
      note: 'Gastos fijos de despacho. Van APARTE de los impuestos: no son un porcentaje de nada.',
    },
    {
      id: 'usa_side',
      label: 'Lado Estados Unidos',
      line: additiveLine(
        [
          {
            value: inputs.auction,
            source: 'auction',
            origin: 'input',
            hint: 'remate',
          },
          {
            value: computed.computed_fees,
            source: 'computed_fees',
            origin: 'engine',
            hint: 'fees',
          },
          {
            value: computed.computed_transfer_usa,
            source: 'computed_transfer_usa',
            origin: 'engine',
            hint: 'giro',
          },
          {
            value: inputs.crane,
            source: 'crane',
            origin: 'input',
            hint: 'grúa',
          },
          {
            value: inputs.transport,
            source: 'transport',
            origin: 'input',
            hint: 'transporte',
          },
          {
            value: inputs.commission,
            source: 'commission',
            origin: 'input',
            hint: 'comisión',
          },
          {
            value: inputs.documentation,
            source: 'documentation',
            origin: 'input',
            hint: 'documentación',
          },
          {
            value: inputs.hybrid_export_cost,
            source: 'hybrid_export_cost',
            origin: 'input',
            hint: 'híbrido',
          },
          {
            value: special,
            source: 'special_usa_account',
            origin: 'input',
            hint: 'cuenta especial',
          },
        ],
        sideCosts,
      ),
      result: token('derived', sideCosts, 'usa_side_costs', fmtUsd(sideCosts)),
      note: specialOn
        ? 'Todo lo que se paga en Estados Unidos; se convierte al paralelo. La cuenta especial está encendida: suma acá Y entra a la base de la comisión por giro (remate + fees + cuenta especial). Nunca toca el CIF.'
        : 'Todo lo que se paga en Estados Unidos; se convierte al paralelo. El motor no lo expone como campo propio: sale de restarle al total en dólares los impuestos y la póliza.',
    },
    {
      id: 'total_usd',
      label: 'Total en dólares',
      line: additiveLine(
        [
          {
            value: sideCosts,
            source: 'usa_side_costs',
            origin: 'derived',
            hint: 'lado EE.UU.',
          },
          {
            value: computed.computed_tax_total,
            source: 'computed_tax_total',
            origin: 'engine',
            hint: 'impuestos',
          },
          {
            value: computed.computed_policy,
            source: 'computed_policy',
            origin: 'engine',
            hint: 'póliza',
          },
        ],
        computed.computed_total_usd,
      ),
      result: engine(computed.computed_total_usd, 'computed_total_usd'),
      note: 'Es el total expresado a dólar oficial. En la vista previa, el modo Paralelo muestra otro número — ver el bloque de modos.',
    },
  ]
}

/**
 * Las dos patas del total en bolivianos.
 *
 * Se muestran en DÓLARES con su tipo de cambio al lado, sin `=` y sin monto en
 * bolivianos. No es pereza: `fmtBob` redondea a enteros, y multiplicar dos
 * montos redondeados por dos tasas distintas puede dar una suma que no cierra
 * contra `computed_total_bob` — que es el número que el motor guarda y el que
 * manda. Así la pantalla no puede mostrar una suma que no da.
 */
function bobLegs(
  parallelUsd: DerivationValueToken,
  officialUsd: readonly DerivationToken[],
  blueDollar: number,
  officialDollar: number,
  closingNote: string,
): DerivationStep[] {
  return [
    {
      id: 'leg_parallel',
      label: 'Al tipo de cambio paralelo',
      line: [parallelUsd, op('×'), rate(blueDollar, 'blue_dollar', 'paralelo')],
      note: 'Los gastos del lado del origen se convierten al paralelo.',
    },
    {
      id: 'leg_official',
      label: 'Al tipo de cambio oficial',
      line: [
        ...officialUsd,
        op('×'),
        rate(officialDollar, 'official_dollar', 'oficial'),
      ],
      note: 'Los impuestos y la póliza se convierten al oficial.',
    },
    {
      id: 'two_rates',
      label: 'Por qué son dos',
      line: [],
      note: closingNote,
    },
  ]
}

function usaGuaranteeStep(
  inputs: QuoteInputs,
  computed: QuoteComputed,
): DerivationStep {
  return {
    id: 'guarantee',
    label: 'Garantía de participación',
    line: [
      given(inputs.auction, 'auction', 'remate'),
      op('×'),
      percent(
        inputs.participation_guarantee_percent,
        'participation_guarantee_percent',
      ),
    ],
    result: engine(
      computed.computed_participation_guarantee,
      'computed_participation_guarantee',
    ),
    note:
      inputs.auction > 0
        ? 'Se calcula sobre el REMATE, no sobre el FOB, y nunca entra a ningún total: es informativa.'
        : 'Está en cero porque no hay remate cargado en la unidad de ejemplo: es un porcentaje del remate, no del FOB. La tarjeta que ve el cliente esconde esta línea cuando da cero; acá se muestra igual, justamente para que se vea por qué.',
  }
}

// ── China ───────────────────────────────────────────────────────────────────

function chinaUsdSteps(
  inputs: ChinaInputs,
  computed: ChinaComputed,
): DerivationStep[] {
  const { poliza } = computed
  const cifBase: DerivationToken[] = [
    op('('),
    engine(poliza.computed_cif, 'poliza.computed_cif'),
    op('+'),
    engine(poliza.computed_tax_ga, 'poliza.computed_tax_ga'),
    op(')'),
  ]
  const sideCosts = chinaSideCosts(computed)

  return [
    {
      id: 'fob_base',
      label: 'Compra, ya ajustada',
      line: [
        given(inputs.fob_or_msrp, 'fob_or_msrp', 'compra en China'),
        op('×'),
        factor(inputs.gasoline_dp_factor, 'gasoline_dp_factor'),
      ],
      result: engine(poliza.breakdown.fob_base, 'poliza.breakdown.fob_base'),
      note: 'El factor DP de gasolina se aplica antes que todo lo demás. China corre el mismo motor de póliza que USA, pero con SUS propios porcentajes.',
    },
    {
      id: 'insurance',
      label: 'Seguro',
      line: [
        engine(poliza.breakdown.fob_base, 'poliza.breakdown.fob_base'),
        op('×'),
        percent(inputs.sure_percent, 'sure_percent'),
      ],
      result: engine(poliza.breakdown.insurance, 'poliza.breakdown.insurance'),
      note: 'Sale de la base YA ajustada por el factor DP, no del valor original.',
    },
    {
      id: 'cif',
      label: 'CIF — base imponible',
      line: additiveLine(
        [
          {
            value: poliza.breakdown.fob_base,
            source: 'poliza.breakdown.fob_base',
            origin: 'engine',
          },
          {
            value: poliza.breakdown.insurance,
            source: 'poliza.breakdown.insurance',
            origin: 'engine',
            hint: 'seguro',
          },
          {
            value: poliza.breakdown.freight,
            source: 'poliza.breakdown.freight',
            origin: 'engine',
            hint: 'flete',
          },
          {
            value: poliza.breakdown.fixed_costs,
            source: 'poliza.breakdown.fixed_costs',
            origin: 'engine',
            hint: 'costos fijos',
          },
        ],
        poliza.computed_cif,
      ),
      result: engine(poliza.computed_cif, 'poliza.computed_cif'),
      note: 'La compra puesta en Bolivia, antes de impuestos. Los costos fijos son tres: gastos PTO, gastos garaje y utilidad.',
    },
    {
      id: 'ga',
      label: 'GA',
      line: [
        engine(poliza.computed_cif, 'poliza.computed_cif'),
        op('×'),
        percent(inputs.ga_percent, 'ga_percent'),
      ],
      result: engine(poliza.computed_tax_ga, 'poliza.computed_tax_ga'),
      note: 'El primer impuesto, y el único que sale del CIF solo.',
    },
    {
      id: 'ice',
      label: 'ICE',
      line: [...cifBase, op('×'), percent(inputs.ice_percent, 'ice_percent')],
      result: engine(poliza.computed_tax_ice, 'poliza.computed_tax_ice'),
      note: 'El ICE NO sale del CIF solo, sale del CIF con el GA ya sumado.',
    },
    {
      id: 'iva',
      label: 'IVA',
      line: [...cifBase, op('×'), percent(inputs.iva_percent, 'iva_percent')],
      result: engine(poliza.computed_tax_iva, 'poliza.computed_tax_iva'),
      note: 'Misma base que el ICE: CIF más GA.',
    },
    {
      id: 'poliza_usd',
      label: 'Impuestos + póliza',
      line: additiveLine(
        [
          {
            value: poliza.computed_tax_total,
            source: 'poliza.computed_tax_total',
            origin: 'engine',
            hint: 'impuestos',
          },
          {
            value: poliza.computed_policy,
            source: 'poliza.computed_policy',
            origin: 'engine',
            hint: 'póliza',
          },
        ],
        computed.poliza_usd,
      ),
      result: engine(computed.poliza_usd, 'poliza_usd'),
      note: 'La única parte que se paga al tipo de cambio oficial.',
    },
    {
      id: 'transfer',
      label: 'Transferencia',
      line: [
        op('('),
        given(inputs.fob_or_msrp, 'fob_or_msrp', 'compra'),
        op('+'),
        given(inputs.export_docs, 'export_docs', 'docs. de exportación'),
        op(')'),
        op('×'),
        percent(inputs.transfer_percent, 'transfer_percent'),
      ],
      result: engine(computed.transfer, 'transfer'),
      note: 'Sale de la compra MÁS los documentos de exportación, no de la compra sola.',
    },
    {
      id: 'china_side',
      label: 'Lado China',
      line: additiveLine(
        [
          {
            value: inputs.fob_or_msrp,
            source: 'fob_or_msrp',
            origin: 'input',
            hint: 'compra',
          },
          {
            value: inputs.export_docs,
            source: 'export_docs',
            origin: 'input',
            hint: 'docs. exportación',
          },
          {
            value: computed.transfer,
            source: 'transfer',
            origin: 'engine',
            hint: 'transferencia',
          },
          {
            value: inputs.crane,
            source: 'crane',
            origin: 'input',
            hint: 'grúa',
          },
          {
            value: inputs.transport,
            source: 'transport',
            origin: 'input',
            hint: 'transporte',
          },
          {
            value: inputs.logistics_commission,
            source: 'logistics_commission',
            origin: 'input',
            hint: 'comisión',
          },
          {
            value: inputs.entry_docs,
            source: 'entry_docs',
            origin: 'input',
            hint: 'docs. ingreso',
          },
        ],
        sideCosts,
      ),
      result: token(
        'derived',
        sideCosts,
        'china_side_costs',
        fmtUsd(sideCosts),
      ),
      note: 'La compra también se paga al paralelo, así que va junto con los gastos.',
    },
    {
      id: 'total_usd',
      label: 'Total en dólares',
      line: [
        engineBob(computed.total_bob, 'total_bob'),
        op('÷'),
        rate(inputs.blue_dollar, 'blue_dollar', 'paralelo'),
      ],
      result: engine(computed.total_usd, 'total_usd'),
      note: 'Ojo: en China el total en dólares NO es una suma. El motor arma primero el total en bolivianos y después lo divide por el paralelo — por eso acá "oficial" y "paralelo" dan el mismo número.',
    },
  ]
}

// ── Entrada única ───────────────────────────────────────────────────────────

const TWO_RATES_NOTE =
  'No es un solo tipo de cambio aplicado a todo: son dos montos en dólares, cada uno convertido con el suyo, y recién ahí sumados. Las patas se muestran en dólares con su tasa al lado porque el total de arriba es el que devuelve el motor, no la suma de dos redondeos.'

export function buildTotalsDerivation(
  input: TotalsDerivationInput,
): QuoteTotalsDerivation {
  if (input.source === 'china') {
    const { inputs, computed } = input
    return {
      source: 'china',
      totals: [
        {
          id: 'usd',
          title: 'Total USD (paralelo)',
          formatted: fmtUsd(computed.total_usd),
          currency: 'usd',
          steps: chinaUsdSteps(inputs, computed),
        },
        {
          id: 'bob',
          title: 'Total Bs',
          formatted: fmtBob(computed.total_bob),
          currency: 'bob',
          steps: bobLegs(
            token(
              'derived',
              chinaSideCosts(computed),
              'china_side_costs',
              fmtUsd(chinaSideCosts(computed)),
              'lado China',
            ),
            [engine(computed.poliza_usd, 'poliza_usd')],
            inputs.blue_dollar,
            inputs.official_dollar,
            `${TWO_RATES_NOTE} China no tiene garantía de participación: no hay subasta.`,
          ),
        },
      ],
    }
  }

  const { inputs, computed } = input
  return {
    source: 'usa',
    totals: [
      {
        id: 'usd',
        title: 'Total USD (oficial)',
        formatted: fmtUsd(computed.computed_total_usd),
        currency: 'usd',
        steps: usaUsdSteps(inputs, computed),
      },
      {
        id: 'bob',
        title: 'Total Bs',
        formatted: fmtBob(computed.computed_total_bob),
        currency: 'bob',
        steps: bobLegs(
          token(
            'derived',
            usaSideCosts(computed),
            'usa_side_costs',
            fmtUsd(usaSideCosts(computed)),
            'lado EE.UU.',
          ),
          [
            op('('),
            engine(computed.computed_tax_total, 'computed_tax_total'),
            op('+'),
            engine(computed.computed_policy, 'computed_policy'),
            op(')'),
          ],
          inputs.blue_dollar,
          inputs.official_dollar,
          TWO_RATES_NOTE,
        ),
      },
      {
        id: 'guarantee',
        title: 'Aparte — no suma',
        formatted: fmtUsd(computed.computed_participation_guarantee),
        currency: 'usd',
        tone: 'warn',
        steps: [usaGuaranteeStep(inputs, computed)],
      },
    ],
  }
}
