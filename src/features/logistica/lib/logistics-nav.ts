import {
  BarChart3,
  FileStack,
  Files,
  Inbox,
  Search,
  Ship,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionKey } from '@/types/database'
import type { LogisticsNavBadges } from '../queries/nav-badges'

/** Qué número lleva el ítem, o `null` si el prototipo no le pone ninguno. */
export type LogisticsBadgeKey = keyof LogisticsNavBadges

export interface LogisticsNavItem {
  href: string
  label: string
  icon: LucideIcon
  badge?: LogisticsBadgeKey
  /** `true` pinta el número en rojo: no es decoración, es que ese número
   *  cuenta cosas vencidas. */
  urgent?: boolean
  /** Clave que, además de `logistics.section.read` (la de la sección), pide
   *  este ítem para verse. Sin ella, el ítem es de toda la sección. */
  permission?: PermissionKey
}

export interface LogisticsNavGroup {
  /** El rótulo del prototipo, textual. */
  label: string
  items: LogisticsNavItem[]
}

/**
 * Los siete destinos de la nav de logística, en los tres grupos del prototipo
 * (`navTrabajo` / `navGrupos` / `navRespaldo`). El agrupamiento, el orden y
 * el copy salen de ahí tal cual; los colores, de los tokens del repo.
 *
 * «Se agrupan en» —Embarques y Declaraciones— es el grupo que la política del
 * 2026-09-23 había sacado de la nav y la revocación del 2026-10-05 devolvió. Va
 * entre «Trabajo» y «Respaldo»: `LogisticsNavList` elige cómo dibuja el badge
 * por la POSICIÓN del grupo (píldora, texto, cifra tenue), así que el orden de
 * este arreglo no es solo de lectura.
 *
 * El badge de Archivos (`files`, G9) es la suma de sus tres grupos visibles —
 * mismo criterio que el de la Bandeja (`inbox`), que es la suma de sus dos.
 * «Embarques» no lleva badge; «Declaraciones» lleva las vencidas, en rojo, y
 * sólo cuando hay (`urgent`).
 *
 * Vive en `lib/` y no junto a la sidebar porque lo consumen las dos puntas: el
 * `<aside>` de escritorio y el cajón de móvil.
 */
export const LOGISTICS_NAV: LogisticsNavGroup[] = [
  {
    label: 'Trabajo',
    items: [
      {
        href: '/logistica',
        label: 'Bandeja del día',
        icon: Inbox,
        badge: 'inbox',
      },
      {
        href: '/logistica/cadena',
        label: 'La cadena',
        icon: Workflow,
        badge: 'chain',
      },
      { href: '/logistica/donde-esta', label: '¿Dónde está?', icon: Search },
    ],
  },
  {
    label: 'Se agrupan en',
    items: [
      { href: '/logistica/embarques', label: 'Embarques', icon: Ship },
      {
        href: '/logistica/declaraciones',
        label: 'Declaraciones',
        icon: FileStack,
        badge: 'customsOverdue',
        urgent: true,
      },
    ],
  },
  {
    label: 'Respaldo',
    items: [
      {
        href: '/logistica/archivos',
        label: 'Archivos',
        icon: Files,
        badge: 'files',
      },
      {
        href: '/logistica/medicion',
        label: 'Medición',
        icon: BarChart3,
        // Agregados de toda la operación (tiempos por fase, throughput,
        // cobertura): sólo con el alcance «todos».
        permission: 'logistics.read.all',
      },
    ],
  },
]

/**
 * Qué ítem se enciende.
 *
 * **No se usa `isNavItemActive`** (`lib/layout/nav.ts`): ese hace prefix match,
 * y con `/logistica` como ítem encendería también en `/logistica/embarques` y
 * en las otras cinco sub-rutas — dos ítems iluminados a la vez. Acá
 * `/logistica` va por igualdad estricta y el resto por prefijo, que es lo que
 * hace falta para que `/logistica/archivos/tipo/<id>` siga encendiendo
 * Archivos, y `/logistica/embarques/grupo` y `/logistica/declaraciones/<id>`
 * sus listas.
 *
 * `/logistica/vehiculo/[id]` no enciende ninguno, y está bien: es detalle, y
 * §A.1 le niega ítem de nav a propósito. Las rutas que G11 retiró
 * (`/logistica/fase/**`, `/logistica/panel`, `/logistica/nacionalizacion`)
 * tampoco encienden nada porque redirigen antes de renderizarse.
 */
/**
 * El menú de la sección para quien mira (H11, la sección se abre por clave):
 * cada ítem con su `permission`, si la lleva. Las claves son las EFECTIVAS
 * (con la perspectiva), igual que el gate del layout. Los grupos se conservan
 * aunque queden vacíos de algún ítem: `LogisticsNavList` dibuja el badge según
 * la posición del grupo.
 */
export function visibleLogisticsNav(
  permissions: readonly string[],
): LogisticsNavGroup[] {
  return LOGISTICS_NAV.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.permission || permissions.includes(item.permission),
    ),
  }))
}

export function isLogisticsNavActive(href: string, pathname: string): boolean {
  if (href === '/logistica') {
    return pathname === '/logistica'
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}
