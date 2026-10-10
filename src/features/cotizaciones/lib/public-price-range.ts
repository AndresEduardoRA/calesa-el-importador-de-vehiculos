/**
 * El rango de precio público: piso y techo sobre una base + una holgura,
 * redondeados a una grilla que crece con la magnitud. Puro — sin I/O, sin
 * motor de cotización adentro — porque es exactamente lo que
 * `docs/precio-publico.md` §4 pide que sea testeable en el borde sin levantar
 * la base ni el motor.
 *
 * El ancla es el piso, no el centro: `defaultInputs`/`defaultChinaInputs`
 * arrancan `crane`/`transport`/`hybrid_export_cost` en 0, así que la base es
 * un MÍNIMO, nunca un promedio. Centrar el rango prometería un precio que el
 * negocio no va a cobrar. Ver el docblock del §4 para la justificación
 * completa.
 */

const GRID_STEP_SMALL = 100
const GRID_STEP_MEDIUM = 500
const GRID_STEP_LARGE = 1000

const GRID_MEDIUM_FLOOR = 10000
const GRID_LARGE_FLOOR = 30000

/** Escalón de la grilla, según la magnitud del valor mismo (no de la base
 * original): un valor < 10.000 usa 100, [10.000, 30.000) usa 500, >= 30.000
 * usa 1.000. */
function gridStep(value: number): number {
  if (value < GRID_MEDIUM_FLOOR) {
    return GRID_STEP_SMALL
  }
  if (value < GRID_LARGE_FLOOR) {
    return GRID_STEP_MEDIUM
  }
  return GRID_STEP_LARGE
}

function floorToGrid(value: number): number {
  const step = gridStep(value)
  return Math.floor(value / step) * step
}

function ceilToGrid(value: number): number {
  const step = gridStep(value)
  return Math.ceil(value / step) * step
}

export interface PublicPriceRange {
  from: number
  to: number
}

/**
 * `desde = piso_a_la_grilla(base)`, `hasta = techo_a_la_grilla(base × (1 +
 * holgura))` — cada extremo redondeado con SU PROPIA magnitud, no con la de
 * `base`: es lo que rompe la razón fija `hasta / desde = 1 + holgura` que de
 * otro modo despejaría la holgura de una sola fila (doc §4, "Regla que
 * acompaña al redondeo").
 *
 * Holgura 0 es «precio único» (docs/precio-publico.md §4): `hasta = desde`,
 * el piso redondeado a la grilla — no la base exacta, así que el redondeo
 * sigue siendo parte de la defensa. Sin este caso, `techo(base)` quedaba un
 * escalón por encima de `piso(base)` y el «0» publicaba un rango de un
 * escalón. Con holgura > 0 el cálculo no cambia.
 *
 * Devuelve `null` — «sin precio», nunca 0 — si la base o la holgura no son
 * utilizables, o si el resultado no es finito o no finito. `base <= 0` cubre
 * tanto "no hay base" como una base negativa (nunca debería llegar acá, pero
 * el guard es la última línea antes de escribir en la BD).
 */
export function computePublicPriceRange(
  base: number,
  slack: number,
): PublicPriceRange | null {
  if (!Number.isFinite(base) || base <= 0) {
    return null
  }
  if (!Number.isFinite(slack) || slack < 0) {
    return null
  }

  const from = floorToGrid(base)
  const to = slack === 0 ? from : ceilToGrid(base * (1 + slack))

  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    from <= 0 ||
    to < from
  ) {
    return null
  }

  return { from, to }
}
