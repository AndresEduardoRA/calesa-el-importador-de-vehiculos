export interface DocumentProgress {
  approved: number
  expected: number
}

/**
 * Aprobados/esperados sobre los requisitos de todas las etapas hasta la
 * actual inclusive (§2.4.5 del rediseño de logística) — mismo criterio que
 * `DocumentChecklistPanel` (F4, `vehiculos/components/vehicle-detail`),
 * reimplementado acá como dato puro: la lista y el drawer trabajan sobre
 * filas de Supabase, no sobre las props ya resueltas del panel, así que no
 * hay `LogisticsStep[]` para reusar — y no hace falta: el "candado" de F4
 * tampoco depende de `step.status`, solo compara `sort_order`.
 *
 * `requirements` es el catálogo completo (bloqueantes y no), sin filtrar por
 * `is_blocking` — igual que `requirementsByState` de F4, lo esperado incluye
 * los no bloqueantes.
 */
export function computeDocumentProgress({
  requirements,
  approvedTypeIds,
  stateSortOrder,
  currentSortOrder,
}: {
  requirements: { state_id: string; document_type_id: string }[]
  approvedTypeIds: Set<string>
  stateSortOrder: Map<string, number>
  currentSortOrder: number | null
}): DocumentProgress {
  if (currentSortOrder == null) {
    return { approved: 0, expected: 0 }
  }

  let expected = 0
  let approved = 0
  for (const req of requirements) {
    const sortOrder = stateSortOrder.get(req.state_id)
    if (sortOrder == null || sortOrder > currentSortOrder) {
      continue
    }
    expected += 1
    if (approvedTypeIds.has(req.document_type_id)) {
      approved += 1
    }
  }
  return { approved, expected }
}
