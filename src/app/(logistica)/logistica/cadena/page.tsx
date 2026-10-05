import { Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { ChainList, ChainRibbon } from '@/features/logistica/components/chain'
import { buildLogisticsFilterGroups } from '@/features/logistica/lib/logistics-filters'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import { getChainScreenData } from '@/features/logistica/queries/chain-page'
import { getLogisticsNavBadges } from '@/features/logistica/queries/nav-badges'
import { LOGISTICS_LIST_PAGE_SIZE } from '@/features/logistica/queries/logistics-vehicles-list'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'
import { requireProfile } from '@/features/auth/lib/auth'
import { getRealPermissions } from '@/features/auth/lib/permissions'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * **La cadena** — los vehículos en importación agrupados por la fase donde
 * están parados.
 *
 * Es lo que reemplaza al `FolderGrid` en su uso «vehículos por fase»:
 * la misma información —fase y conteo— pero con las filas ya desplegadas, sin
 * un clic de por medio. `FolderGrid` sigue vivo para archivos.
 *
 * El gate de la sección (perspectiva admin/owner) lo hace el layout de
 * `(logistica)`; acá solo se pide el perfil para decidir si las filas pueden
 * avanzar de fase.
 */
export default async function CadenaPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  // Solo la primera página se renderiza en el servidor: el resto lo trae
  // «Cargar más» contra `/api/logistica/chain`. Un `?page=` en la URL sería
  // una segunda forma de paginar la misma pantalla.
  const filterOptionsPromise = getLogisticsFilterOptions()
  const dataPromise = getChainScreenData(sp, 1)

  const [data, filterOptions, profile, realPermissions] = await Promise.all([
    dataPromise,
    filterOptionsPromise,
    requireProfile(),
    getRealPermissions(),
  ])

  // «Avanzar» espeja las dos exenciones de `change_vehicle_state()` que valen
  // para cualquier arista: ser dueño o admin (por rol) o tener la clave
  // `logistics.state.transition.any` (R2, docs/flujos-por-origen.md §6.2). Un
  // rol que sólo figura en la lista de roles de alguna fase no ve el botón acá
  // (lo mueve desde la ficha, donde el `StateChanger` evalúa cada arista); la
  // RPC decide igual. Contra el rol y las claves REALES, el mismo criterio con
  // el que se elige el alcance.
  const canAdvance =
    profile.role === 'admin' ||
    profile.role === 'owner' ||
    realPermissions.has('logistics.state.transition.any')

  // Sólo cuando el filtro actual no dejó ninguna fila: `getLogisticsNavBadges()`
  // es `cache()` y el layout de la sección ya la pidió en este mismo request,
  // así que esto no paga una segunda consulta — sólo se usa para distinguir
  // "no hay nada en la cadena, con o sin filtro" de "el filtro no dejó nada".
  const chainBadges =
    data.groups.length === 0 && data.hasAnyAccessibleVehicle
      ? await getLogisticsNavBadges()
      : null

  return (
    <section className="section space-y-6">
      <PageHeader
        title="La cadena"
        subtitle={`${data.total} ${
          data.total === 1 ? 'vehículo' : 'vehículos'
        } en importación, agrupados por la fase donde están parados.`}
      />

      <ChainRibbon
        phases={data.ribbon}
        total={data.chainTotal}
        blocked={data.chainBlocked}
      />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={buildLogisticsFilterGroups(filterOptions)}
      >
        {data.groups.length === 0 ? (
          // Dos vacíos distintos, y la diferencia importa: sin acceso a NINGÚN
          // vehículo es un candado (el asesor no tiene leads propios ni
          // vehículos registrados), y sin filas bajo este filtro es neutro.
          // Confundirlos hace que un filtro angosto se lea como una cuenta sin
          // permisos.
          !data.hasAnyAccessibleVehicle ? (
            <EmptyState
              icon={<Lock size={32} />}
              title="Sin acceso a la logística"
              description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
            />
          ) : chainBadges?.chain ? (
            <EmptyState
              icon={<Truck size={32} />}
              title="Sin vehículos con este filtro"
              description="Ajustá los filtros para ver otros vehículos."
            />
          ) : (
            <EmptyState
              icon={<Truck size={32} />}
              title="Sin vehículos en la cadena"
              description="Cuando entre el primer vehículo a una fase de importación, va a aparecer acá."
            />
          )
        ) : (
          <ChainList
            initialGroups={data.groups}
            total={data.total}
            pageSize={LOGISTICS_LIST_PAGE_SIZE}
            canAdvance={canAdvance}
            avgDaysByPhase={data.avgDaysByPhase}
            onAdvance={changeVehicleStatePhase}
          />
        )}
      </FilterShell>
    </section>
  )
}
