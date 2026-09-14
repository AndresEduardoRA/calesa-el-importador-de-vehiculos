export interface ChinaCatalogDeleteGateQuote {
  kind: string
  office_vehicle_id: string | null
}

export interface ChinaCatalogDeleteGateResult {
  blocked: boolean
  reason: string | null
  /**
   * Cuántas cotizaciones de las recibidas se quedan sin ningún vehículo
   * vinculado si se borra este vehículo de catálogo (nunca incluye una final
   * bloqueante: si `blocked` es `true` este número no tiene uso en la UI).
   */
  orphanCount: number
}

export const CHINA_CATALOG_DELETE_BLOCKED_REASON =
  'Este vehículo tiene una cotización final sin vehículo de oficina vinculado; no se puede eliminar.'

/**
 * `quotes.catalog_vehicle_id` es `ON DELETE SET NULL`, y ese SET NULL
 * re-evalúa el CHECK `quotes_final_requires_vehicle`. A diferencia de
 * `officeVehicleDeleteGate` (`features/catalogo/lib/office-delete-gate.ts`):
 * para `import_source='china'` ese CHECK se satisface con `catalog_vehicle_id`
 * NOT NULL **o** `office_vehicle_id` NOT NULL. Una `kind='final'` que además
 * tenga `office_vehicle_id` vinculado sigue cumpliendo el CHECK después del
 * SET NULL — no bloquea. Solo bloquea una final SIN `office_vehicle_id`, sin
 * importar su `status` (mismo motivo que en `officeVehicleDeleteGate`: el
 * CHECK no mira `status`).
 *
 * Las preliminares nunca bloquean (el CHECK solo aplica a `kind='final'`),
 * pero una preliminar sin `office_vehicle_id` sí pierde su único vehículo —
 * se cuenta en `orphanCount` para que la confirmación avise antes de borrar.
 * Cuando `!blocked`, ninguna final entra en ese conteo (una final sin
 * `office_vehicle_id` habría bloqueado), así que no hace falta filtrar por
 * `kind` aparte.
 */
export function chinaCatalogVehicleDeleteGate(
  quotes: ChinaCatalogDeleteGateQuote[],
): ChinaCatalogDeleteGateResult {
  const hasBlockingFinal = quotes.some(
    (q) => q.kind === 'final' && q.office_vehicle_id == null,
  )
  const orphanCount = quotes.filter((q) => q.office_vehicle_id == null).length

  return {
    blocked: hasBlockingFinal,
    reason: hasBlockingFinal ? CHINA_CATALOG_DELETE_BLOCKED_REASON : null,
    orphanCount,
  }
}
