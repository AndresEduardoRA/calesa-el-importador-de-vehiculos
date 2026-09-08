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
 * Los siete destinos de la nav de logística, en los tres grupos del prototipo
 * (`docs/rediseno-v2/Logística Rediseño.dc.html`, `navTrabajo` / `navGrupos` /
 * `navRespaldo`). El agrupamiento, el orden y el copy salen de ahí tal cual;
 * los colores, de los tokens del repo.
 *
 * **Un ítem del prototipo sigue sin número a propósito** (ver
 * `getLogisticsNavBadges`): Archivos. Su `14` es «falta y bloquea», una cifra
 * que hoy no existe —la construye G9— y un `0` inventado se leería como «no
 * hay nada que hacer». El de la Bandeja ya existe: es la suma de sus cuatro
 * grupos, o sea el mismo número que su subtítulo.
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
      {
        href: '/logistica/embarques',
        label: 'Embarques',
        icon: Ship,
        badge: 'shipments',
      },
      {
        href: '/logistica/declaraciones',
        label: 'Declaraciones',
        icon: FileStack,
        badge: 'overdueDeclarations',
        urgent: true,
      },
    ],
  },
  {
    label: 'Respaldo',
    items: [
      { href: '/logistica/archivos', label: 'Archivos', icon: Files },
      { href: '/logistica/medicion', label: 'Medición', icon: BarChart3 },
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
 * Archivos.
 *
 * `/logistica/vehiculo/[id]` y `/logistica/fase/**` no encienden ninguno, y
 * está bien: el primero es detalle (§A.1 le niega ítem de nav a propósito) y el
 * segundo es una ruta en retirada.
 */
export function isLogisticsNavActive(href: string, pathname: string): boolean {
  if (href === '/logistica') {
    return pathname === '/logistica'
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}
