import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PartsNavList } from './parts-nav-list'

/**
 * La sidebar de repuestos: la misma forma que `LogisticsSidebar`, sin badges.
 *
 * **No reusa el `Sidebar` del panel** por la misma razón que logística: ese
 * llama `useNotificationsContext()` y `useChatContext()`, y el layout de
 * `(repuestos)` no monta esos providers a propósito (chrome reducido). Reusa
 * el idioma —`navLinkClass`, el rótulo de grupo—, que es lo que hace que se
 * lea como la misma app. El enlace de vuelta al panel no es decorativo: sin él
 * y sin el `Sidebar` del panel, no habría salida.
 *
 * Server Component; el estado activo lo resuelve `PartsNavList` (cliente,
 * necesita `usePathname()`). Recibe permisos y no grupos: ver `PartsNavList`.
 * Escritorio solamente (`lg:`); abajo de eso
 * navega `PartsMobileNav`. Conserva los 240 px del `Sidebar` del panel.
 */
export function PartsSidebar({
  permissions,
}: {
  permissions: readonly string[]
}) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-(--color-line) bg-(--color-surface) lg:flex">
      <div className="flex items-center gap-2 px-4 pt-4 pb-5">
        <Link
          href="/dashboard"
          className="flex items-center gap-1.5 text-[12.5px] text-(--color-ink-soft) transition-colors hover:text-(--color-ink)"
        >
          <ArrowLeft size={15} className="shrink-0" />
          Panel
        </Link>
        <span className="ml-auto text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink) uppercase">
          Repuestos
        </span>
      </div>

      <nav className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-8">
        <PartsNavList permissions={permissions} />
      </nav>
    </aside>
  )
}
