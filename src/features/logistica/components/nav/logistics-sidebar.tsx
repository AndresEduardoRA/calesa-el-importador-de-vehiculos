import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { LogisticsNavList } from './logistics-nav-list'
import type { LogisticsNavBadges } from '../../queries/nav-badges'

/**
 * La sidebar de logística: tres grupos, siete destinos (§D/G0).
 *
 * Reemplaza a `LogisticaSubNav`, la fila de pestañas que montaba cada página
 * por su cuenta. El cambio no es solo de forma: con siete destinos y dos
 * niveles de agrupación, una fila horizontal ya no entra, y el rótulo de grupo
 * («Trabajo», «Se agrupan en», «Respaldo») es parte de la información —dice
 * para qué sirve cada destino—, no un adorno.
 *
 * **No reusa el `Sidebar` del panel**, aunque se le parezca: ese llama
 * `useNotificationsContext()` y `useChatContext()`, y el layout de
 * `(logistica)` no monta esos providers a propósito (es su propia área de
 * trabajo, con chrome reducido). Lo que sí reusa es el idioma —`navLinkClass`,
 * el rótulo de sección, el marcado del badge—, que es lo que hace que las dos
 * se lean como la misma app.
 *
 * Server Component: los badges llegan resueltos por props y el estado activo
 * lo resuelve `LogisticsNavList`, que sí es cliente porque necesita
 * `usePathname()`.
 *
 * Escritorio solamente (`lg:`); abajo de eso navega `LogisticsMobileNav`.
 *
 * 240 px y no los 216 del prototipo: con «Declaraciones» y su «N vencidas» al
 * lado, 216 corta la etiqueta. Es además el ancho del `Sidebar` del panel, así
 * que entrar y salir de la sección no mueve el contenido de lugar.
 */
export function LogisticsSidebar({
  badges,
  permissions,
}: {
  badges: LogisticsNavBadges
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
          Logística
        </span>
      </div>

      <nav className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-8">
        <LogisticsNavList badges={badges} permissions={permissions} />
      </nav>
    </aside>
  )
}
