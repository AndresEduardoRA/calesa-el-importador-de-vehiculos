/**
 * Lista aplanada de filas navegables por teclado, en el orden fijo en que se
 * renderizan: la fila promovida primero (si existe), después Leads →
 * Vehículos → Catálogo China → Catálogo Oficina → Catálogo dealer, cada sección en el orden que
 * ya trae su RPC (el orden de las secciones no
 * depende de la cantidad de resultados).
 *
 * Los `rowId` acá son el mismo id que usan las filas (`GlobalSearchRowShell`)
 * para su `id` de DOM: es el contrato que conecta el índice de teclado con
 * `aria-activedescendant`. Si `promoted` existe, esa entidad se excluye de su
 * sección normal — tanto acá como en `GlobalSearchSection` — para no
 * duplicarla ni visualmente ni en la navegación.
 */
import {
  catalogChinaHref,
  catalogDealerHref,
  catalogOfficeHref,
  leadHref,
  vehicleHref,
} from '@/features/buscador/lib/result-href'
import type { PromotedMatch } from '@/features/buscador/lib/promote-exact-match'
import type { GlobalSearchResult } from '@/features/buscador/types'

export interface FlatSearchRow {
  rowId: string
  href: string
}

export function promotedRowId(promoted: PromotedMatch): string {
  return `promoted-${promoted.kind}-${promoted.item.id}`
}
export function leadRowId(id: string): string {
  return `lead-${id}`
}
export function vehicleRowId(id: string): string {
  return `vehicle-${id}`
}
export function catalogChinaRowId(id: string): string {
  return `catalog-china-${id}`
}
export function catalogOfficeRowId(id: string): string {
  return `catalog-office-${id}`
}

export function catalogDealerRowId(id: string): string {
  return `catalog-dealer-${id}`
}

export function flattenNavigableRows(
  result: GlobalSearchResult,
  promoted: PromotedMatch | null,
): FlatSearchRow[] {
  const excludeId = promoted?.item.id ?? null
  const excludeKind = promoted?.kind ?? null

  const rows: FlatSearchRow[] = []

  if (promoted) {
    rows.push({
      rowId: promotedRowId(promoted),
      href:
        promoted.kind === 'lead'
          ? leadHref(promoted.item.id)
          : vehicleHref(promoted.item.id),
    })
  }

  for (const lead of result.leads.items) {
    if (excludeKind === 'lead' && lead.id === excludeId) {
      continue
    }
    rows.push({ rowId: leadRowId(lead.id), href: leadHref(lead.id) })
  }

  for (const vehicle of result.vehicles.items) {
    if (excludeKind === 'vehicle' && vehicle.id === excludeId) {
      continue
    }
    rows.push({
      rowId: vehicleRowId(vehicle.id),
      href: vehicleHref(vehicle.id),
    })
  }

  for (const item of result.catalogChina.items) {
    rows.push({
      rowId: catalogChinaRowId(item.id),
      href: catalogChinaHref(item.id),
    })
  }

  for (const item of result.catalogOffice.items) {
    rows.push({
      rowId: catalogOfficeRowId(item.id),
      href: catalogOfficeHref(item.id),
    })
  }

  for (const item of result.catalogDealer.items) {
    rows.push({
      rowId: catalogDealerRowId(item.id),
      href: catalogDealerHref(item.id),
    })
  }

  return rows
}
