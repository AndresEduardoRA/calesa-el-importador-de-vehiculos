import {
  BarChart3,
  Files,
  Inbox,
  Search,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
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
}

export interface LogisticsNavGroup {
  /** El rótulo del prototipo, textual. */
  label: string
  items: LogisticsNavItem[]
}

/**
 * Los cinco destinos visibles de logística. Las agrupaciones operativas
 * conservan sus rutas directas para mantenimiento, pero no forman parte de la
 * navegación ni de ninguna otra superficie de descubrimiento de la app.
 *
 * El badge de Archivos (`files`, G9) es la suma de sus tres grupos visibles —
 * mismo criterio que el de la Bandeja (`inbox`), que es la suma de sus dos.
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
    label: 'Respaldo',
    items: [
      {
        href: '/logistica/archivos',
        label: 'Archivos',
        icon: Files,
        badge: 'files',
      },
      { href: '/logistica/medicion', label: 'Medición', icon: BarChart3 },
    ],
  },
]

/**
 * Qué ítem se enciende.
 *
 * **No se usa `isNavItemActive`** (`lib/layout/nav.ts`): ese hace prefix match,
 * y con `/logistica` como ítem encendería también en cualquier sub-ruta. Acá
 * `/logistica` va por igualdad estricta y el resto por prefijo, que es lo que
 * hace falta para que `/logistica/archivos/tipo/<id>` siga encendiendo
 * Archivos.
 *
 * `/logistica/vehiculo/[id]` no enciende ninguno, y está bien: es detalle, y
 * §A.1 le niega ítem de nav a propósito. Las rutas que G11 retiró
 * (`/logistica/fase/**`, `/logistica/panel`, `/logistica/nacionalizacion`)
 * tampoco encienden nada porque redirigen antes de renderizarse.
 */
export function isLogisticsNavActive(href: string, pathname: string): boolean {
  if (href === '/logistica') {
    return pathname === '/logistica'
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}
