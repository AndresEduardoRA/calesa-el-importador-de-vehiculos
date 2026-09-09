import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { CheckCheck, Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { InboxGroup } from '@/features/logistica/components/inbox'
import { SetupGuide } from '@/features/logistica/components/setup-guide'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getLogisticsSetupStatus } from '@/features/logistica/queries/setup-status'
import {
  getDailyInbox,
  INBOX_ROWS_SHOWN,
} from '@/features/logistica/queries/daily-inbox'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'
import { requireProfile } from '@/features/auth/lib/auth'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * ¿Esta visita va a La cadena en vez de renderizarse acá? Devuelve el destino
 * (con la query preservada) o `null`.
 *
 * Se compara contra el param CRUDO y no contra ninguna variable derivada: si
 * `vista` cayera a un valor por defecto, `/logistica` a secas se redirigiría a
 * sí misma en bucle.
 */
function redirectedChainHref(sp: FilterSearchParams): string | null {
  if (!sp.q && sp.vista !== 'lista' && sp.vista !== 'tablero') {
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
 * `/logistica` — **Bandeja del día** (fase G6 del rediseño).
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
 * Desde G11 esta ruta **no renderiza ninguna otra cosa**: el tablero kanban se
 * retiró y `?vista=tablero`, que era su única entrada, es un 308 más a La
 * cadena.
 */
export default async function LogisticaPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams

  // §A.2: los tres params de esta ruta se mudaron a La cadena, que es la
  // pantalla que absorbió tanto la lista paginada como el agrupado por fase.
  //
  //  · `?q=` — el enlace del inicio de admin a un vehículo concreto
  //    (`admin-alert-display.ts`, `boardHref`). Tiene que seguir llevando al
  //    vehículo, y La cadena lo atiende mejor: además de encontrarlo, lo
  //    muestra en su fase.
  //  · `?vista=lista` — el que emitía «Ver todos» de una columna del tablero.
  //  · `?vista=tablero` — la única entrada que tenía el tablero. G11 lo retiró
  //    (§A.3: Avanzar individual en la Bandeja + lote en embarque/DUI +
  //    `StateChanger` para las salidas no lineales), así que este redirect es
  //    la red para marcadores y pestañas abiertas.
  const redirectTo = redirectedChainHref(sp)
  if (redirectTo) {
    permanentRedirect(redirectTo)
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

  // La guía sólo se calcula cuando ya se sabe que hoy no hay nada pendiente:
  // es la única rama donde "no ocupa lugar cuando la bandeja tiene trabajo
  // del día" se cumple por construcción, y evita pagar dos `head: true` de
  // más en el camino feliz (bandeja con trabajo real).
  const setupStatus =
    data.hasAnyAccessibleVehicle && data.visibleTotal === 0
      ? await getLogisticsSetupStatus()
      : null
  const setupIncomplete =
    setupStatus != null &&
    !(
      setupStatus.hasPorts &&
      setupStatus.hasCarriers &&
      setupStatus.hasShipments
    )

  return (
    <section className="section space-y-6">
      <PageHeader title="Bandeja del día" subtitle={subtitleFor(data)} />

      {data.visibleTotal === 0 ? (
        <div className="flex flex-col gap-4">
          {setupIncomplete && setupStatus && (
            <SetupGuide
              status={setupStatus}
              canCreateShipment={permissions.canWriteShipments}
            />
          )}
          <InboxEmptyState data={data} />
        </div>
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
