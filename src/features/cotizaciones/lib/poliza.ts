/**
 * Resuelve la compra (FOB/MSRP) que produce un total de póliza objetivo
 * (inverso del cálculo de póliza). Compartido por los wizards USA y China.
 *
 * Devuelve el nuevo FOB/MSRP, o `null` si no se puede resolver (impuestos o
 * factor DP no positivos, o resultado negativo).
 */
export function solvePurchaseFromPoliza(input: {
  newTotal: number
  policyTotal: number
  gaPercent: number
  ivaPercent: number
  icePercent: number
  gasolineDpFactor: number
  flete: number
  gtoPto: number
  gtoGarage: number
  utility: number
  surePercent: number
}): number | null {
  const {
    newTotal,
    policyTotal,
    gaPercent,
    ivaPercent,
    icePercent,
    gasolineDpFactor,
    flete,
    gtoPto,
    gtoGarage,
    utility,
    surePercent,
  } = input

  const T = gaPercent + (1 + gaPercent) * (icePercent + ivaPercent)
  if (T <= 0 || gasolineDpFactor <= 0) {
    return null
  }
  const targetCif = (newTotal - policyTotal) / T
  const cifFixed = flete + gtoPto + gtoGarage + utility
  const newFob = (targetCif - cifFixed) / (1 + surePercent) / gasolineDpFactor
  return newFob >= 0 ? newFob : null
}
