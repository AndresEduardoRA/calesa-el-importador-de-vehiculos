'use client'

import type { PromotedMatch } from '@/features/buscador/lib/promote-exact-match'
import {
  catalogChinaRowId,
  catalogDealerRowId,
  catalogOfficeRowId,
  leadRowId,
  promotedRowId,
  vehicleRowId,
} from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchSection } from '@/features/buscador/components/global-search-section'
import { GlobalSearchLeadRow } from '@/features/buscador/components/global-search-lead-row'
import { GlobalSearchVehicleRow } from '@/features/buscador/components/global-search-vehicle-row'
import { GlobalSearchCatalogChinaRow } from '@/features/buscador/components/global-search-catalog-china-row'
import { GlobalSearchOfficeRow } from '@/features/buscador/components/global-search-office-row'
import { GlobalSearchCatalogDealerRow } from '@/features/buscador/components/global-search-catalog-dealer-row'
import type { GlobalSearchResult } from '@/features/buscador/types'

const HINT_CLASS = 'px-4 py-8 text-center text-sm text-(--color-ink-faint)'

/**
 * Decide el macro-estado y, cuando hay contenido, arma la fila promovida (si
 * existe) + las 5 secciones en orden fijo:
 * Leads → Vehículos → Catálogo China → Catálogo Oficina → Catálogo dealer.
 */
export function GlobalSearchResultsList({
  query,
  normalized,
  result,
  promoted,
  activeRowId,
  onNavigate,
}: {
  /** Término crudo, tal cual lo tipea el usuario. */
  query: string
  /** `normalizeSearchTerm(query)` — `null` si no llegó al piso de 3 caracteres. */
  normalized: string | null
  result: GlobalSearchResult
  promoted: PromotedMatch | null
  activeRowId: string | null
  onNavigate: () => void
}) {
  if (query.trim().length === 0) {
    return <p className={HINT_CLASS}>Buscá por nombre, lote, VIN o #número.</p>
  }

  if (normalized == null) {
    return <p className={HINT_CLASS}>Escribí al menos 3 caracteres.</p>
  }

  const anySectionFailed =
    result.leads.failed ||
    result.vehicles.failed ||
    result.catalogChina.failed ||
    result.catalogOffice.failed ||
    result.catalogDealer.failed

  const excludeLeadId = promoted?.kind === 'lead' ? promoted.item.id : null
  const excludeVehicleId =
    promoted?.kind === 'vehicle' ? promoted.item.id : null

  const allEmpty =
    result.leads.items.filter((l) => l.id !== excludeLeadId).length === 0 &&
    result.vehicles.items.filter((v) => v.id !== excludeVehicleId).length ===
      0 &&
    result.catalogChina.items.length === 0 &&
    result.catalogOffice.items.length === 0 &&
    result.catalogDealer.items.length === 0

  if (!promoted && allEmpty && !anySectionFailed) {
    // Mismo texto y componente para "no existe" y "existe pero está fuera de
    // alcance" — el payload no distingue esos dos casos, así que esta rama
    // tampoco tiene por qué hacerlo.
    return <p className={HINT_CLASS}>Sin resultados.</p>
  }

  return (
    <div className="space-y-1">
      {promoted && (
        <div className="px-1 pt-1">
          {promoted.kind === 'lead' ? (
            <GlobalSearchLeadRow
              item={promoted.item}
              active={promotedRowId(promoted) === activeRowId}
              promoted
              onNavigate={onNavigate}
            />
          ) : (
            <GlobalSearchVehicleRow
              item={promoted.item}
              active={promotedRowId(promoted) === activeRowId}
              promoted
              onNavigate={onNavigate}
            />
          )}
        </div>
      )}

      <GlobalSearchSection
        label="Leads"
        section={result.leads}
        excludeId={excludeLeadId}
        activeRowId={activeRowId}
        rowIdOf={(item) => leadRowId(item.id)}
        renderRow={(item, active) => (
          <GlobalSearchLeadRow
            item={item}
            active={active}
            onNavigate={onNavigate}
          />
        )}
      />

      <GlobalSearchSection
        label="Vehículos"
        section={result.vehicles}
        excludeId={excludeVehicleId}
        activeRowId={activeRowId}
        rowIdOf={(item) => vehicleRowId(item.id)}
        renderRow={(item, active) => (
          <GlobalSearchVehicleRow
            item={item}
            active={active}
            onNavigate={onNavigate}
          />
        )}
      />

      <GlobalSearchSection
        label="Catálogo China"
        section={result.catalogChina}
        activeRowId={activeRowId}
        rowIdOf={(item) => catalogChinaRowId(item.id)}
        renderRow={(item, active) => (
          <GlobalSearchCatalogChinaRow
            item={item}
            active={active}
            onNavigate={onNavigate}
          />
        )}
      />

      <GlobalSearchSection
        label="Catálogo Oficina"
        section={result.catalogOffice}
        activeRowId={activeRowId}
        rowIdOf={(item) => catalogOfficeRowId(item.id)}
        renderRow={(item, active) => (
          <GlobalSearchOfficeRow
            item={item}
            active={active}
            onNavigate={onNavigate}
          />
        )}
      />

      <GlobalSearchSection
        label="Catálogo dealer"
        section={result.catalogDealer}
        activeRowId={activeRowId}
        rowIdOf={(item) => catalogDealerRowId(item.id)}
        renderRow={(item, active) => (
          <GlobalSearchCatalogDealerRow
            item={item}
            active={active}
            onNavigate={onNavigate}
          />
        )}
      />
    </div>
  )
}
