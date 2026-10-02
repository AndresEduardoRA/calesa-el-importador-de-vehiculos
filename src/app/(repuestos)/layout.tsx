import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { ProfileProvider } from '@/features/auth/components/profile-provider'
import { getVisitedInit } from '@/lib/visited-queries'
import {
  PartsMobileNav,
  PartsSidebar,
} from '@/features/repuestos/components/nav'

/**
 * Route group de repuestos: la misma forma que `(logistica)` —chrome propio
 * reducido, sin `Sidebar` ni `TopbarApp`—, con una diferencia que es el punto
 * de la sección: **entra por clave, no por rol**.
 *
 * ⚠ El gate de `src/proxy.ts` se salta con un header de prefetch, así que la
 * autorización de verdad la hace `requireProfile()` **acá, en el layout** —
 * igual que en `(logistica)` y `(editor)`. Ninguna página del group lo llama
 * por su cuenta. Sacarlo de acá deja todas las rutas sin autenticación.
 *
 * `getEffectivePermissions().has('parts.project.read')`: un rol aditivo sobre
 * asesor que tenga la clave entra; owner y admin entran porque la migración
 * se la concede, no por serlo. Sin la clave, `notFound()` en todas las rutas
 * del group de una vez (el catálogo, la hoja de pedidos y lo que venga), y el
 * ítem de la nav principal tampoco aparece (`NAV` lo filtra por la misma
 * clave). La perspectiva simulada se aplica sola: `getEffectivePermissions()`
 * ya viene intersectada con ella, así que un owner simulando asesor no ve la
 * sección en vez de verla vacía.
 *
 * Es fidelidad de simulación **y** de acceso a la vez, pero el límite de
 * seguridad real sigue siendo RLS (`parts.project.read` en cada tabla) y las
 * RPC: esto solo evita mostrar una sección que no va a devolver nada.
 *
 * Qué se descartó al salir de `(dashboard)`, y por qué no hace falta: lo mismo
 * que en `(logistica)` — `LiveProvider` (la sección no usa `useLive`) y
 * `NotificationsProvider` (solo lo exigía el `Sidebar` del panel). Se replica
 * `ProfileProvider`: el historial de «visitado» de los listados se guarda por
 * perfil, y la hoja de pedidos va a tener los suyos.
 *
 * `PartsMobileNav` no es un extra: por debajo de `lg` la sidebar no se
 * muestra, y sin su cajón la sección quedaría sin navegación.
 *
 * `ThemeProvider`, `NuqsAdapter` y `Toaster` viven en el layout raíz.
 */
export default async function RepuestosLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await requireProfile()
  const permissions = await getEffectivePermissions()
  if (!permissions.has('parts.project.read')) {
    notFound()
  }

  const { entries: initialVisited, ttlHours: visitedTtlHours } =
    await getVisitedInit()
  // Strings, no grupos de nav: los grupos llevan íconos (componentes) y no
  // pueden cruzar a un Client Component. Cada lista resuelve los suyos.
  const permissionKeys = [...permissions]

  return (
    <ProfileProvider
      profileId={profile.id}
      initialVisited={initialVisited}
      visitedTtlHours={visitedTtlHours}
    >
      <div className="flex min-h-screen">
        <PartsSidebar permissions={permissionKeys} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* En escritorio la cabecera queda casi vacía a propósito: la nav y
              la vuelta al panel viven en la sidebar. El `ml-auto` mantiene el
              tema a la derecha cuando el disparador de móvil no se renderiza
              (`lg:hidden` lo saca del flujo, no lo deja invisible). */}
          <header className="flex shrink-0 items-center gap-2 border-b border-(--color-line) bg-(--color-surface) px-4 py-2.5 sm:px-6">
            <PartsMobileNav permissions={permissionKeys} />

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
