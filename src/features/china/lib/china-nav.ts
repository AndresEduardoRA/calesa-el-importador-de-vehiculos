import {
  Container,
  FileText,
  ListChecks,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionKey } from '@/types/database'

export interface ChinaNavItem {
  href: string
  label: string
  icon: LucideIcon
  /** Clave que tiene que estar en los permisos efectivos. Sin ella, el item
   *  es para todo el que entra a la sección. */
  permission?: PermissionKey
}

export interface ChinaNavGroup {
  /** El rótulo del grupo, textual. */
  label: string
  items: ChinaNavItem[]
}

/**
 * La navegación de `(china)`: «Trabajo» y «Configuración», como `PARTS_NAV` (docs/flujos-por-origen.md
 * §2.7): «Unidades» (la hoja) y «Contenedores» (C4), y en «Configuración» «Tipos de documento» (C5, el
 * catálogo propio, con `china.catalog.write`) y «Flujo de fases». «Flujo de fases» lleva a la pestaña China de `/configuracion/flujos` y sólo
 * lo ve quien tiene `flows.china.write`: es el enlace por el que llega alguien cuyo rol aditivo no ve
 * el hub de Configuración. No es una ruta de esta sección, así que **no se enciende nunca**
 * (`isChinaNavActive` compara la ruta propia).
 *
 * Vive en `lib/` y no junto a la sidebar porque lo consumen las dos puntas: el `<aside>` de
 * escritorio y el cajón de móvil.
 */
export const CHINA_NAV: ChinaNavGroup[] = [
  {
    label: 'Trabajo',
    items: [
      { href: '/china', label: 'Unidades', icon: ListChecks },
      { href: '/china/contenedores', label: 'Contenedores', icon: Container },
    ],
  },
  {
    label: 'Configuración',
    items: [
      {
        href: '/china/tipos-de-documento',
        label: 'Tipos de documento',
        icon: FileText,
        permission: 'china.catalog.write',
      },
      {
        href: '/configuracion/flujos?flujo=china',
        label: 'Flujo de fases',
        icon: Workflow,
        permission: 'flows.china.write',
      },
    ],
  },
]

/** Los grupos con sólo los items que los permisos dejan ver; un grupo que se
 *  queda sin items se descarta. */
export function visibleChinaNav(
  permissions: readonly string[],
  groups: readonly ChinaNavGroup[] = CHINA_NAV,
): ChinaNavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || permissions.includes(item.permission),
      ),
    }))
    .filter((group) => group.items.length > 0)
}

/**
 * Qué item se enciende. `/china` va por igualdad estricta (si no, «Unidades» se encendería también en
 * `/china/contenedores`), salvo la ficha: `/china/unidades/[id]` sigue siendo parte de «Unidades».
 * Un href con query (el enlace a Configuración) nunca se enciende.
 */
export function isChinaNavActive(href: string, pathname: string): boolean {
  if (href.includes('?')) {
    return false
  }
  if (href === '/china') {
    return pathname === '/china' || pathname.startsWith('/china/unidades/')
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}
