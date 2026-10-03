import {
  Book,
  Calculator,
  Container,
  FileSpreadsheet,
  ListChecks,
  Package,
  Receipt,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionKey } from '@/types/database'

export interface PartsNavItem {
  href: string
  label: string
  icon: LucideIcon
  /** Clave que tiene que estar en los permisos efectivos. Sin ella, el item
   *  es para todo el que entra a la sección. */
  permission?: PermissionKey
}

export interface PartsNavGroup {
  /** El rótulo del grupo, textual. */
  label: string
  items: PartsNavItem[]
}

/**
 * La navegación de `(repuestos)`: «Trabajo» y «Configuración», como los
 * grupos de `LOGISTICS_NAV` (docs/repuestos-y-flujos.md §10.1).
 *
 * «Contenedores» y «Stock» (B8) los ve todo el que entra a la sección: la lectura
 * es de `parts.project.read`; marcar «llegó» pide `parts.item.advance` y las salidas
 * del stock `parts.project.write`, y sin ellas la pantalla es de sólo lectura.
 * «Compras» (B7) sólo la ve quien tiene `parts.cost.read`: los costos no son para
 * todo el que entra a la sección. «Catálogos» lo ve todo el que entra a la sección: sin `parts.catalog.write`
 * se abre en solo lectura. «Flujo de fases» lleva a la pestaña Repuestos de
 * `/configuracion/flujos` (B2b) y sólo lo ve quien tiene `flows.parts.write`:
 * es el enlace por el que llega alguien cuyo rol aditivo no ve el hub de
 * Configuración. «Cotizador» (B9) lleva a `/configuracion/cotizacion`, donde esa
 * persona ve sólo la sección de repuestos, y sólo lo ve quien tiene
 * `parts.quote_config.write`. Ninguno de los dos es una ruta de esta
 * sección, así que **no se enciende nunca** (`isPartsNavActive` compara la ruta
 * propia).
 *
 * Vive en `lib/` y no junto a la sidebar porque lo consumen las dos puntas: el
 * `<aside>` de escritorio y el cajón de móvil.
 */
export const PARTS_NAV: PartsNavGroup[] = [
  {
    label: 'Trabajo',
    items: [
      { href: '/repuestos', label: 'Pedidos', icon: ListChecks },
      // B8: la hoja de llegada marítima y los sobrantes. Los dos se leen con
      // `parts.project.read` (el de entrar a la sección); mover pide sus claves.
      {
        href: '/repuestos/contenedores',
        label: 'Contenedores',
        icon: Container,
      },
      { href: '/repuestos/stock', label: 'Stock', icon: Package },
      // B10: el cotizador (la planilla «REPUESTO <vehículo>»). Lleva costos y arma
      // repuestos al aceptar: sólo con `parts.quote.write`. Sin proyecto, su primer paso
      // es elegirlo o crearlo.
      {
        href: '/cotizaciones-repuestos/nuevo',
        label: 'Cotizar repuestos',
        icon: FileSpreadsheet,
        permission: 'parts.quote.write',
      },
      // B7: los costos no los ve cualquiera con `parts.project.read`.
      {
        href: '/repuestos/compras',
        label: 'Compras',
        icon: Receipt,
        permission: 'parts.cost.read',
      },
    ],
  },
  {
    label: 'Configuración',
    items: [
      { href: '/repuestos/catalogos', label: 'Catálogos', icon: Book },
      {
        href: '/configuracion/flujos?flujo=repuestos',
        label: 'Flujo de fases',
        icon: Workflow,
        permission: 'flows.parts.write',
      },
      {
        href: '/configuracion/cotizacion',
        label: 'Cotizador',
        icon: Calculator,
        permission: 'parts.quote_config.write',
      },
    ],
  },
]

/** Los grupos con sólo los items que los permisos dejan ver; un grupo que se
 *  queda sin items se descarta. */
export function visiblePartsNav(
  permissions: readonly string[],
  groups: readonly PartsNavGroup[] = PARTS_NAV,
): PartsNavGroup[] {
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
 * Qué item se enciende. `/repuestos` va por igualdad estricta (si no,
 * «Pedidos» se encendería también en `/repuestos/catalogos`); el resto por
 * prefijo, para que `/repuestos/proyectos/[id]` siga siendo parte de «Pedidos»
 * cuando exista — ése lo agrega B4 con su propia regla.
 */
export function isPartsNavActive(href: string, pathname: string): boolean {
  if (href === '/repuestos') {
    return pathname === '/repuestos'
  }
  // El cotizador son dos rutas (`/nuevo` y `/[id]`): el item se enciende en las dos.
  if (href.startsWith('/cotizaciones-repuestos')) {
    return (
      pathname === '/cotizaciones-repuestos' ||
      pathname.startsWith('/cotizaciones-repuestos/')
    )
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}
