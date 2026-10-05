import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { ProfileProvider } from '@/features/auth/components/profile-provider'
import { getVisitedInit } from '@/lib/visited-queries'
import {
  LogisticsMobileNav,
  LogisticsSidebar,
} from '@/features/logistica/components/nav'
import { FlowExplainerButton } from '@/features/logistica/components/flow-explainer'
import { getLogisticsNavBadges } from '@/features/logistica/queries/nav-badges'
import { getLogisticsReadsAll } from '@/features/logistica/lib/vehicle-scope'

/**
 * Route group de logística: chrome propio reducido — sin `Sidebar` ni
 * `TopbarApp`. Logística es su propia área de trabajo y no necesita el chrome
 * completo del panel; lo que sí necesita es todo lo demás igual, empezando por
 * el guard.
 *
 * ⚠ El gate de `src/proxy.ts` se salta con un header de prefetch, así que la
 * autorización de verdad la hace `requireProfile()` **acá, en el layout** —
 * igual que en `(editor)`. Ninguna página del group lo llama por su cuenta:
 * heredaban el de `(dashboard)` y ahora heredan este. Sacarlo de acá deja
 * todas las rutas sin autenticación.
 *
 * **La sección se abre por CLAVE, no por rol** (H11, `20261005200000`):
 * entra quien tiene `logistics.section.read` entre sus claves efectivas —con
 * la perspectiva, como China y Repuestos—, y cada ítem del menú puede pedir
 * otra (Medición pide `logistics.read.all`; `visibleLogisticsNav`). Dueño y
 * admin la tienen por su rol; un asesor sin claves de logística, ni real ni
 * simulado, no entra: `notFound()` acá cubre todas las rutas del group de una
 * vez — ninguna página repite este chequeo, salvo Medición por su clave. Lo
 * que cada pantalla muestra lo recorta el ALCANCE (`logistics.read.all` o los
 * vehículos propios, `lib/vehicle-scope.ts`), y lo que deja hacer, la clave de
 * escritura de cada acción. Es **fidelidad de simulación, no un límite de
 * seguridad**: RLS, las RPC y las actions siguen evaluando las claves reales.
 *
 * Qué se descartó al salir de `(dashboard)`, y por qué no hace falta:
 * - `LiveProvider` y compañía — logística no usa `useLive` en ningún lado.
 * - `NotificationsProvider` — solo era obligatorio porque `Sidebar` llama
 *   `useNotificationsContext()`, y acá no se monta el `Sidebar`.
 *
 * Lo que sí se replica es `ProfileProvider`: el historial de "visitado" de los
 * listados se guarda por perfil, y logística tiene listados propios.
 * - `getEffectivePermissions()` / `getDisplayRole()` / `getHelpLinks()` —
 *   alimentaban el chrome. Los permisos que la feature sí usa los pide ella
 *   misma (`getLogisticsPermissions()`), y la perspectiva simulada se sigue
 *   aplicando porque `getEffectivePermissions()` la lee server-side.
 *
 * `ThemeProvider`, `NuqsAdapter` y `Toaster` viven en el layout raíz, así que
 * se heredan igual.
 *
 * **La nav de la sección vive acá desde G0**, en una sidebar de tres grupos
 * (`LogisticsSidebar`), y ya no en una fila de pestañas que cada página montaba
 * por su cuenta. Los rótulos «Trabajo», «Se agrupan en» y «Respaldo» explican
 * los tres grupos. El enlace
 * de vuelta al panel se mudó a la cabecera de esa sidebar, y no es decorativo:
 * sin él, y sin el `Sidebar` del panel, no habría salida.
 *
 * `LogisticsMobileNav` no es un extra: por debajo de `lg` la sidebar no se
 * muestra, y sin su cajón la sección quedaría sin ninguna navegación —peor que
 * la fila de pestañas que reemplaza, que al menos scrolleaba—.
 */
export default async function LogisticaLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await requireProfile()
  const permissions = await getEffectivePermissions()
  if (!permissions.has('logistics.section.read')) {
    notFound()
  }

  const [
    { entries: initialVisited, ttlHours: visitedTtlHours },
    badges,
    readsAll,
  ] = await Promise.all([
    getVisitedInit(),
    getLogisticsNavBadges(),
    getLogisticsReadsAll(),
  ])
  // Strings, no grupos de nav: los grupos llevan íconos (componentes) y no
  // pueden cruzar a un Client Component. Mismo criterio que `(china)`.
  const permissionKeys = [...permissions]

  return (
    <ProfileProvider
      profileId={profile.id}
      initialVisited={initialVisited}
      visitedTtlHours={visitedTtlHours}
    >
      <div className="flex min-h-screen">
        <LogisticsSidebar badges={badges} permissions={permissionKeys} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* En escritorio la cabecera queda casi vacía a propósito: la nav
              y la vuelta al panel viven en la sidebar. El `ml-auto` es lo que
              mantiene el tema a la derecha cuando el disparador de móvil no se
              renderiza (`lg:hidden` lo saca del flujo, no lo deja invisible). */}
          <header className="flex shrink-0 items-center gap-2 border-b border-(--color-line) bg-(--color-surface) px-4 py-2.5 sm:px-6">
            <LogisticsMobileNav badges={badges} permissions={permissionKeys} />
            <FlowExplainerButton badges={badges} scoped={!readsAll} />

            <div className="ml-auto">
              <ThemeToggle />
            </div>
          </header>

          <main className="flex-1 px-4 py-6 sm:px-6">
            <div className="mx-auto w-full space-y-6">{children}</div>
          </main>
        </div>
      </div>
    </ProfileProvider>
  )
}
