import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { CheckCheck, Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import {
  OperationsBoard,
  LogisticsViewSwitch,
} from '@/features/logistica/components'
import { InboxGroup } from '@/features/logistica/components/inbox'
import {
  buildLogisticsFilterGroups,
  LOGISTICS_SORT,
} from '@/features/logistica/lib/logistics-filters'
import {
  getLogisticsDrawerContext,
  type LogisticsDrawerContext,
} from '@/features/logistica/queries/logistics-drawer-context'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import { getOperationsBoardData } from '@/features/logistica/queries/operations-board'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getDailyInbox,
  INBOX_ROWS_SHOWN,
} from '@/features/logistica/queries/daily-inbox'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'
import { requireProfile } from '@/features/auth/lib/auth'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Base para el link "Ver todos" de una columna del tablero: TODOS los params
 * del filtro activo (q, dias, embarque, aforo, docs, orden…) menos `page` (es
 * otra paginación) y `fase`/`vista` (`OperationsBoard` agrega su propia fase
 * y fuerza `vista=lista`). Así el destino muestra exactamente el mismo
 * conjunto que la columna, nunca un superconjunto.
 */
function buildVerMasBaseHref(sp: FilterSearchParams): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    if (value && key !== 'page' && key !== 'fase' && key !== 'vista') {
      params.set(key, value)
    }
  }
  params.set('vista', 'lista')
  return `/logistica?${params.toString()}`
}

/**
 * ¿Esta visita va a La cadena en vez de renderizarse acá? Devuelve el destino
 * (con la query preservada) o `null`.
 *
 * `sp.vista === 'lista'` se compara contra el param CRUDO y no contra la
 * variable `vista` de abajo, que cae a `'lista'` cuando no hay param: sin ese
 * cuidado, `/logistica` a secas se redirigiría a sí misma en bucle.
 */
function redirectedChainHref(sp: FilterSearchParams): string | null {
  if (!sp.q && sp.vista !== 'lista') {
    return null
  }
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    // `vista` es un control de esta pantalla, no del destino: La cadena no
    // tiene dos vistas entre las que elegir.
    if (value && key !== 'vista') {
      params.set(key, value)
    }
  }
  const qs = params.toString()
  return qs ? `/logistica/cadena?${qs}` : '/logistica/cadena'
}

/**
 * `/logistica` — **Bandeja del día** (§B.1, fase G6 del rediseño v2).
 *
 * Cuatro grupos por TIPO DE CAUSA, mutuamente excluyentes y exhaustivos sobre
 * el alcance del usuario. Quién va a cuál lo decide una sola función,
 * `assignInboxBucket()` (`lib/inbox-buckets.ts`); esta página solo dibuja.
 *
 * **Sin filtros, sin drawer, sin orden, sin paginación** — el único «más» es la
 * fila de desborde de cada grupo. Por eso la Bandeja NO monta `FilterShell`: un
 * panel de filtros sobre una pantalla que promete «esto es todo lo que espera
 * algo tuyo» invita a esconder trabajo sin querer.
 *
 * `?vista=tablero` sigue rindiendo el tablero, con su `FilterShell` intacto:
 * §D/G11 se lo lleva recién cuando G6 y G7 hayan demostrado sus dos
 * reemplazos, y esa ruta es su única entrada.
 */
export default async function LogisticaPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams

  // §A.2: dos de los tres params de esta ruta se mudaron a La cadena, que es
  // la pantalla que absorbió la lista paginada.
  //
  //  · `?q=` — el enlace del inicio de admin a un vehículo concreto
  //    (`admin-alert-display.ts`, `boardHref`). Tiene que seguir llevando al
  //    vehículo, y La cadena lo atiende mejor: además de encontrarlo, lo
  //    muestra en su fase.
  //  · `?vista=lista` — el que emite «Ver todos» de una columna del tablero.
  //
  // `?vista=tablero` NO se redirige: es la única entrada del tablero, y §D/G11
  // se lo lleva recién cuando G6 y G7 hayan demostrado sus dos reemplazos.
  const redirectTo = redirectedChainHref(sp)
  if (redirectTo) {
    permanentRedirect(redirectTo)
  }

  if (sp.vista === 'tablero') {
    return <TableroScreen sp={sp} />
  }

  return <BandejaScreen />
}

async function BandejaScreen() {
  const [data, permissions, profile] = await Promise.all([
    getDailyInbox(),
    getLogisticsPermissions(),
    requireProfile(),
  ])

  // ⚠ No hay clave de `has_permission()` para «transicionar de estado», y acá
  // no se inventa una: `change_vehicle_state()` lo gobierna con
  // `vehicle_states.allowed_roles` / `vehicle_state_transitions.allowed_roles`,
  // donde owner y admin siempre pueden. Mismo booleano que La cadena y que el
  // `canDrag` del tablero, y contra el rol REAL.
  const canAdvance = profile.role === 'admin' || profile.role === 'owner'

  return (
    <section className="section space-y-6">
      <PageHeader title="Bandeja del día" subtitle={subtitleFor(data)} />

      {data.visibleTotal === 0 ? (
        <InboxEmptyState data={data} />
      ) : (
        <div className="flex flex-col gap-5.5">
          {data.groups.map((group) => (
            <InboxGroup
              key={group.id}
              group={group}
              rowsShown={INBOX_ROWS_SHOWN}
              canWriteDocuments={permissions.canWriteDocuments}
              canAdvance={canAdvance}
              onAdvance={changeVehicleStatePhase}
            />
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * El subtítulo del prototipo dice «Están ordenadas por lo que cuesta dejarlas
 * para mañana». §B.1 marca ⚠ que ese orden **no tiene fuente**: no hay ningún
 * campo de costo por día ni de severidad. Así que se dice lo que la pantalla
 * hace de verdad —agrupar por causa, y dentro de cada grupo por antigüedad—
 * en vez de prometer una plata que nadie calculó.
 */
function subtitleFor(data: Awaited<ReturnType<typeof getDailyInbox>>): string {
  if (data.countsFailed) {
    return 'No se pudieron contar los pendientes. Las filas de abajo pueden estar incompletas.'
  }
  if (data.visibleTotal === 0) {
    return 'Nada espera algo tuyo hoy.'
  }
  const n = data.visibleTotal
  return `${n} ${n === 1 ? 'cosa espera' : 'cosas esperan'} algo tuyo. Están agrupadas por lo que las frena, y dentro de cada grupo, por antigüedad.`
}

/**
 * Tres vacíos distintos, y la diferencia importa.
 *
 * · **Sin acceso a ningún vehículo** — candado. Es el asesor sin leads propios
 *   ni vehículos registrados (§E.3). Hoy inalcanzable: el layout de
 *   `(logistica)` no deja entrar a ningún asesor. Vive igual para que la
 *   distinción sobreviva si ese gate se relaja.
 * · **Sin vehículos en la cadena** — no hay nada que importar todavía.
 * · **Nada pendiente** — y este es el que §D/G6 pide que sea una RESPUESTA y no
 *   un hueco: los vehículos siguen ahí, se dice cuántos y qué les pasa. Sale de
 *   los dos buckets silenciosos de la partición, que existen justamente para
 *   poder contestar esto sin inventar un número.
 */
function InboxEmptyState({
  data,
}: {
  data: Awaited<ReturnType<typeof getDailyInbox>>
}) {
  if (!data.hasAnyAccessibleVehicle) {
    return (
      <EmptyState
        icon={<Lock size={32} />}
        title="Sin acceso a la logística"
        description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
      />
    )
  }

  if (data.scopeTotal === 0) {
    return (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos en la cadena"
        description="Cuando entre el primer vehículo a una fase de importación, va a aparecer acá."
      />
    )
  }

  const resting = data.nothingPending
  const retired = data.outOfChain
  const parts = [
    resting > 0
      ? `${resting} ${resting === 1 ? 'vehículo sigue' : 'vehículos siguen'} su curso sin esperar nada`
      : null,
    retired > 0
      ? `${retired} ${retired === 1 ? 'está' : 'están'} en una fase jubilada`
      : null,
  ].filter(Boolean)

  return (
    <EmptyState
      icon={<CheckCheck size={32} />}
      title="Nada espera algo tuyo hoy"
      {...(parts.length > 0
        ? {
            description: `${parts.join(' y ')}. Ninguno está trabado, vencido ni listo para avanzar.`,
          }
        : {})}
      action={
        <Link
          href="/logistica/cadena"
          className="text-sm font-medium text-(--color-copper-ink) hover:underline"
        >
          Ver los {data.scopeTotal} de la cadena
        </Link>
      }
    />
  )
}

async function TableroScreen({ sp }: { sp: FilterSearchParams }) {
  // Las opciones del panel se LANZAN antes de esperar nada más: si se pidieran
  // recién al renderizar el `FilterShell`, sería un viaje de ida y vuelta de
  // más.
  const filterOptionsPromise = getLogisticsFilterOptions()
  const drawerContext = await getLogisticsDrawerContext()
  const boardPromise = getOperationsBoardData(sp)
  const filterOptions = await filterOptionsPromise

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Vehículos en la cadena de importación, por fase, en tablero."
      />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={buildLogisticsFilterGroups(filterOptions)}
        sort={LOGISTICS_SORT}
        toolbarExtra={<LogisticsViewSwitch vista="tablero" />}
      >
        <Tablero dataPromise={boardPromise} sp={sp} context={drawerContext} />
      </FilterShell>
    </section>
  )
}

async function Tablero({
  dataPromise,
  sp,
  context,
}: {
  dataPromise: ReturnType<typeof getOperationsBoardData>
  sp: FilterSearchParams
  context: LogisticsDrawerContext
}) {
  const data = await dataPromise
  const totalVehicles = Object.values(data.totalByState).reduce(
    (sum, n) => sum + n,
    0,
  )

  if (totalVehicles === 0) {
    return !data.hasAnyAccessibleVehicle ? (
      <EmptyState
        icon={<Lock size={32} />}
        title="Sin acceso a la logística"
        description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
      />
    ) : (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos en esta fase"
        description="Ajustá los filtros, o esperá a que haya movimiento en la cadena logística."
      />
    )
  }

  return (
    <OperationsBoard
      states={data.states}
      transitions={data.transitions}
      vehiclesByState={data.vehiclesByState}
      totalByState={data.totalByState}
      blockedReasons={data.blockedReasons}
      canDrag={data.canDrag}
      onChangeState={changeVehicleStatePhase}
      verMasBaseHref={buildVerMasBaseHref(sp)}
      context={context}
    />
  )
}
