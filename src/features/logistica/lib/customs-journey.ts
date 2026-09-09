import type { DeclarationTaxStatus } from './tax-payment'

export type CustomsStepStatus = 'completo' | 'en_curso' | 'pendiente'

export interface CustomsStep {
  label: string
  status: CustomsStepStatus
  /** ISO/fecha de cuándo pasó, o `null` si todavía no. */
  at: string | null
}

/**
 * Los cuatro pasos de la declaración (`docs/rediseno/logistica.dc.html`,
 * pantalla "Declaración · detalle"). **No son los cinco del prototipo**
 * (`Armada · DUI aceptada · Tributos pagados · Levante verde · Cerrada`): esta
 * declaración no tiene un campo de "levante" ni uno de "cerrada" — el canal de
 * aforo (`aforoChannel`) dice qué tan estricta es la revisión, no si ya se hizo,
 * y no hay columna de cierre en `customs_declarations` (a propósito, ver su
 * `COMMENT`: "acá solo vive lo que no tiene otro lugar"). Inventar esos dos
 * hechos para completar el quinto paso habría sido la misma clase de heurística
 * frágil que ya dejó de usar `board-phases.ts` (ver su comentario "ANTES
 * derivaba de un rango de sort_order... se rompía en silencio").
 *
 * Los cuatro que sí son datos reales:
 * 1. **Armada** — siempre "pasó" en cuanto la declaración existe.
 * 2. **DUI aceptada** — `accepted_at` (columna real).
 * 3. **Tributos pagados** — `tax.status === 'pagado'`, fecha `tax.lastPaymentDate`
 *    (las dos de `logistics_customs_tax_status()`, la única definición de
 *    "pagada" del proyecto — no se reinterpreta acá).
 * 4. **Lista para cerrar** — no es un booleano de la BD: es "todos los
 *    vehículos activos pueden salir de nacionalización", que ya calcula
 *    `getEntityVehiclesReadiness()` para la tarjeta `Siguiente acción`. Se
 *    pasa como `allReady` para no volver a derivarlo acá.
 *
 * Mismo criterio que `deriveShipmentSteps`: el último paso queda `en_curso`
 * cuando se alcanza, nunca `completo` — no hay un quinto paso después del cual
 * "Lista para cerrar" sería un trámite ya superado.
 */
export function deriveCustomsSteps({
  createdAt,
  acceptedAt,
  tax,
  vehicleCount,
  allReady,
}: {
  createdAt: string
  acceptedAt: string | null
  tax: DeclarationTaxStatus
  vehicleCount: number
  /** Todos los vehículos activos (al menos uno) están listos para avanzar,
   *  según `getEntityVehiclesReadiness()`. */
  allReady: boolean
}): CustomsStep[] {
  const idx =
    tax.status === 'pagado'
      ? vehicleCount > 0 && allReady
        ? 3
        : 2
      : acceptedAt != null
        ? 1
        : 0

  const stage = (i: number, label: string, at: string | null): CustomsStep => ({
    label,
    at,
    status: idx > i ? 'completo' : idx === i ? 'en_curso' : 'pendiente',
  })

  return [
    stage(0, 'Armada', createdAt),
    stage(1, 'DUI aceptada', acceptedAt),
    stage(
      2,
      'Tributos pagados',
      tax.status === 'pagado' ? tax.lastPaymentDate : null,
    ),
    stage(3, 'Lista para cerrar', null),
  ]
}
