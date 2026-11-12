/**
 * Las líneas de la tarjeta de cotización y el total que las suma
 * (docs/DECISIONES.md, 2026-11-11 «El total es la suma de las líneas
 * redondeadas»).
 *
 * La tarjeta muestra cada línea a dólar entero. Para que el total sea
 * EXACTAMENTE la suma de lo que se ve, los motores de USA, Compra dealer y
 * China arman su total sumando las líneas ya redondeadas con esta misma
 * función, y `formatInteger` (la tarjeta) redondea con ella: una sola regla,
 * no dos copias.
 *
 * Cada línea se redondea sobre el valor que recibe el card-context —el
 * `computed_*` a centavos, no el valor exacto—, así que el motor redondea el
 * mismo número que la tarjeta.
 */

/** La única regla de redondeo de una línea de la tarjeta (y del total que la suma). */
export function roundCardLine(value: number): number {
  return Math.round(value)
}

/** La suma de las líneas tal como las muestra la tarjeta. */
export function sumCardLines(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + roundCardLine(v), 0)
}

/** Lo que forma la fila «Nacionalización» de USA: póliza + los tres impuestos,
 * cada uno ya a centavos (las columnas `computed_*` de la cotización). */
export interface UsaNationalizationParts {
  computed_policy: number
  computed_tax_ga: number
  computed_tax_ice: number
  computed_tax_iva: number
}

/**
 * La fila «Nacionalización» de USA, sin redondear a entero: una sola fila en la
 * tarjeta. La leen el card-context y el motor (que la redondea una vez con
 * `roundCardLine` para el total).
 */
export function usaNationalizationLine(p: UsaNationalizationParts): number {
  return (
    p.computed_policy +
    p.computed_tax_ga +
    p.computed_tax_ice +
    p.computed_tax_iva
  )
}
