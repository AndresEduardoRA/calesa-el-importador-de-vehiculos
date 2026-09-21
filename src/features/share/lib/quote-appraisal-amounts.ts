// La TABLA ÚNICA DE MONTOS del informe de avalúo: la barra apilada, los
// porcentajes, los subtotales y los dos totales salen todos de acá, así el
// gráfico no puede contradecir a la tabla.
//
// Formas de presentación, igual que su vecino `quote-appraisal.ts`: las produce
// `cotizaciones` (ver cotizaciones/lib/quote-appraisal-amounts.ts) y las
// renderiza `share`. Sin dependencias de cotizaciones.

/**
 * A qué tipo de cambio se convierte un tramo. Es la conversión mixta que el
 * motor ya aplica (`build-quote-usa.ts#computeQuote`): lo de afuera al
 * paralelo, impuestos y póliza al oficial. Vive en la derivación, declarada
 * por tramo, y no enterrada en el render.
 */
export type RateBasis = 'parallel' | 'official' | 'customs'

/**
 * Cómo se expresa la columna de dólares del informe.
 *
 * - `nominal` — el monto en USD tal cual. Para USA/Oficina la suma de los
 *   tramos es siempre `computed_total_usd`, sin importar el modo. Para China
 *   sólo se usa en modo `'official'`: ahí el monto es
 *   `chinaNominalTotalUsd(china_snapshot)` (suma de los ocho componentes en
 *   dólares del snapshot), el total "oficial" que China gana desde que ese
 *   número se puede derivar retroactivamente (ver
 *   `china/lib/build-quote-china.ts`).
 * - `parallel-equivalent` — el monto en Bs reexpresado al paralelo. Es el
 *   único que usa China fuera de `'official'` (`'blue'`/`'unified'`/`'both'`):
 *   el motor de China no arma su total sumando dólares, calcula `total_bob` y
 *   después `total_usd = total_bob / paralelo`, así que los montos nominales
 *   de sus tramos NO sumarían ESE total.
 *
 * Antes reemplazaba a la señal `totalUsdOfficial == null` de
 * `QuoteAppraisalData` (China y Oficina no tenían un total oficial separado);
 * desde que China lo tiene, la señal por origen ya no alcanza — `usdBasis`
 * ahora puede variar POR COTIZACIÓN según su `exchangeMode` resuelto, no sólo
 * por origen.
 */
export type UsdBasis = 'nominal' | 'parallel-equivalent' | 'customs-equivalent'

/** Una línea del desglose de un tramo (o de la base imponible). */
export type AppraisalAmountLine = {
  label: string
  amountUsd: number
  hint?: string | undefined
  /** No suma al tramo; se muestra como referencia (ej. el valor de tabla). */
  informational?: boolean | undefined
}

/** Un tramo de la barra apilada. Su ancho y su porcentaje salen del monto. */
export type AppraisalTramo = {
  readonly key: string
  readonly label: string
  readonly note: string
  readonly rateBasis: RateBasis
  readonly amountUsd: number
  readonly amountBob: number
  /** Entero. Los tramos de una misma tabla suman exactamente 100. */
  readonly percent: number
  /** `'54.22%'` — derivado del MISMO monto que `percent`. */
  readonly width: string
  readonly items: readonly AppraisalAmountLine[]
}

/**
 * La base imponible (CIF) y su composición.
 *
 * NO es un tramo y por eso vive fuera de `tramos`: en el motor real
 * `cif = fobBase + insurance + freight + fixedCosts` solo alimenta los
 * impuestos y nunca entra a `totalUsd`. El flete, los gastos de puerto y
 * garaje y la utilidad se ven y se explican acá, sin fingir ser un costo que
 * se suma.
 */
export type AppraisalTaxBase = {
  readonly label: string
  readonly amountUsd: number
  readonly parts: readonly AppraisalAmountLine[]
  readonly note: string
}

/**
 * Un monto que se cobra aparte y NO suma a ningún total: hoy, la garantía de
 * participación (`auction * participation_guarantee_percent`, que el motor
 * marca «Separate charge; not included in totals»).
 *
 * El monto se llama `asideUsd` a propósito, y no `amountUsd`: si alguien mete
 * este objeto en el arreglo de tramos, el `reduce` sobre `amountUsd` deja de
 * compilar en vez de sumar de más en silencio. No hay ninguna propiedad
 * `amountUsd` que un barrido accidental pueda levantar.
 */
export type AppraisalAside = {
  readonly kind: 'aside'
  readonly label: string
  readonly caption: string
  readonly asideUsd: number
}

/**
 * La tabla única. `tramos` es `readonly` para que no se le pueda hacer `push`
 * de un `AppraisalAside`, y `aside` vive fuera del arreglo por la misma razón.
 */
export type AppraisalAmounts = {
  readonly usdBasis: UsdBasis
  readonly rates: {
    readonly parallel: number
    readonly official: number
    readonly customs: number
  }
  readonly tramos: readonly AppraisalTramo[]
  readonly totalUsd: number
  readonly totalBob: number
  /**
   * Centavos que el tramo mayor absorbió para que `Σ tramos === totalUsd` sea
   * exacto. Nace de que el motor redondea cada `computed_*` por separado
   * (`round(a) + round(b)` no siempre es `round(a + b)`). Se expone en vez de
   * taparse: un residuo grande es un bug, no un redondeo.
   */
  readonly residualUsd: number
  /**
   * Lo mismo en bolivianos, y por el mismo motivo. Se reporta aparte y no se
   * deriva del de dólares porque la conversión mixta lo produce por su cuenta:
   * el motor arma `computed_total_bob` desde los montos SIN redondear, y los
   * tramos parten de los ya redondeados.
   */
  readonly residualBob: number
  readonly taxBase: AppraisalTaxBase | null
  readonly aside: AppraisalAside | null
}

// ── Sumas ───────────────────────────────────────────────────────────────────

const CENTS = 100

/**
 * Suma los tramos en centavos enteros y no en flotantes.
 *
 * `0.1 + 0.2 !== 0.3`: sumar montos de dos decimales con `+` da
 * `59526.579999999994` donde la tabla dice `59526.58`. La derivación garantiza
 * que la suma **en centavos** es exactamente el total, así que sumar acá de la
 * misma forma es lo que hace verdadera la promesa de que los números no
 * divergen. Estas dos funciones son la manera correcta de sumar un
 * `AppraisalTramo[]`; sumar `amountUsd` a mano puede errar por un centavo.
 */
export function sumTramosUsd(tramos: readonly AppraisalTramo[]): number {
  return (
    tramos.reduce((acc, t) => acc + Math.round(t.amountUsd * CENTS), 0) / CENTS
  )
}

/** Igual que `sumTramosUsd`, en bolivianos. */
export function sumTramosBob(tramos: readonly AppraisalTramo[]): number {
  return (
    tramos.reduce((acc, t) => acc + Math.round(t.amountBob * CENTS), 0) / CENTS
  )
}

/**
 * La nota de conversión mixta del footer de la página 2: agrupa los tramos por
 * `rateBasis` y arma la oración a partir de eso. Se deriva de los tramos
 * reales, nunca se escribe a mano — China y Oficina tienen una composición
 * distinta de USA, y un string fijo por origen mentiría en esos casos.
 */
export function describeRateBasis(tramos: readonly AppraisalTramo[]): string {
  const byBasis = new Map<RateBasis, string[]>()
  for (const t of tramos) {
    const list = byBasis.get(t.rateBasis) ?? []
    list.push(t.label)
    byBasis.set(t.rateBasis, list)
  }
  const basisLabel = (b: RateBasis): string =>
    b === 'official' ? 'oficial' : b === 'customs' ? 'aduanero' : 'paralelo'
  if (byBasis.size <= 1) {
    const basis = tramos[0]?.rateBasis ?? 'parallel'
    return `Todos los montos están expresados al tipo de cambio ${basisLabel(basis)}.`
  }
  const parts = [...byBasis.entries()].map(
    ([basis, labels]) =>
      `${labels.join(' y ')} al tipo de cambio ${basisLabel(basis)}`,
  )
  return `${parts.join('; ')}.`
}
