import {
  LayoutDashboard,
  Car,
  Users,
  Calculator,
  CalendarDays,
  type LucideIcon,
  History,
  Settings,
  Truck,
  Library,
  Ship,
  Building2,
  MessageCircle,
  Wallet,
  Wrench,
  Factory,
  Handshake,
} from 'lucide-react'
import type { PermissionKey } from '@/types/database'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  /** `roles.key` permitidas. Si se omite, el item es visible para todos. */
  roles?: string[]
  /**
   * Clave de permiso requerida. Es la forma **nueva** de restringir un item:
   * se resuelve por `getEffectivePermissions()` y no por el rol, así que un
   * rol aditivo que contenga la clave habilita el item sin tocar esta lista.
   */
  permission?: PermissionKey
  /**
   * Sub-items del acordeón. Si un hijo no declara `roles`/`permission`, hereda
   * de hecho el gate del padre: el padre se filtra primero y se lleva a sus
   * hijos con él.
   *
   * El padre conserva `href` solo como `key` de React y como fuente de
   * `icon`/`label` del `<summary>` —**no se renderiza como link** y **no**
   * participa del cálculo de "activo": eso lo decide únicamente
   * `isNavItemActive` sobre el `href` de cada hijo (ver `NavAccordion`). Un
   * hijo tampoco necesita compartir el prefijo de ruta del padre — pero
   * cuando varios hijos SÍ comparten un mismo path entre ellos (los tres de
   * `VEHICULOS_CHILDREN`, distinguidos solo por `?origen=`), hace falta que
   * cada uno lleve su query explícita para que `isNavItemActive` no marque
   * a más de uno a la vez (ver el comentario de esa función).
   */
  children?: NavItem[]
}

/**
 * Item de nav activo. `pathname` no incluye la query, así que los hrefs que la
 * llevan (`/vehiculos?origen=china`) necesitan comparar ambas partes: el path
 * exacto más todos los params del href presentes con el mismo valor en la URL
 * actual. Los hrefs sin query mantienen el match por prefijo de siempre, para
 * que `/leads/[id]` siga marcando "Leads".
 *
 * `origen` es la única excepción a "mismo valor": como el default (`usa`) no
 * se refleja en la URL (`/vehiculos` a secas), un `origen` ausente en `search`
 * cuenta como `usa`. Sin esto, entrar por la ruta por defecto no marcaría
 * activo a NINGÚN hijo de `VEHICULOS_CHILDREN` — los tres comparten el path
 * `/vehiculos` y solo se distinguen por ese param.
 */
export function isNavItemActive(
  href: string,
  pathname: string,
  search: string,
) {
  const [path = '', query] = href.split('?')
  if (!query) {
    return pathname === path || pathname.startsWith(`${path}/`)
  }
  const want = new URLSearchParams(query)
  const have = new URLSearchParams(search)
  return (
    pathname === path &&
    [...want].every(
      ([k, v]) => (k === 'origen' ? (have.get(k) ?? 'usa') : have.get(k)) === v,
    )
  )
}

const VEHICULOS_CHILDREN: NavItem[] = [
  { href: '/vehiculos?origen=usa', label: 'USA', icon: Car },
  { href: '/vehiculos?origen=china', label: 'China', icon: Ship },
  { href: '/vehiculos?origen=oficina', label: 'Oficina', icon: Building2 },
  { href: '/vehiculos?origen=dealer', label: 'Dealer', icon: Handshake },
]

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    // Vista del asesor. Los items de gestión (vehículos/leads/cotizaciones)
    // son exclusivos de esta perspectiva a propósito: admin y owner tienen su
    // propia vista en la sección "Panel".
    //
    // Oportunidades no es un item propio: vive como vista conmutable dentro
    // de /leads (`?vista=oportunidades`).
    section: 'Operación',
    items: [
      { href: '/leads', label: 'Leads', icon: Users, roles: ['advisor'] },
      {
        href: '/vehiculos',
        label: 'Vehículos',
        icon: Library,
        roles: ['advisor'],
        children: VEHICULOS_CHILDREN,
      },
      {
        href: '/cotizaciones',
        label: 'Cotizaciones',
        icon: Calculator,
        roles: ['advisor'],
      },
      {
        href: '/agenda',
        label: 'Agenda',
        icon: CalendarDays,
        roles: ['advisor'],
      },
    ],
  },
  {
    // Sin `roles`/`permission` en su único item: el chat es para todo el
    // equipo, no una vista por perspectiva — por eso es su propia sección y
    // no un item más sumado a "Operación"/"Panel" (que si perdiera todos sus
    // demás items por rol quedaría con el título de esa sección solo para
    // mostrar Chat).
    section: 'Comunicación',
    items: [{ href: '/chat', label: 'Chat', icon: MessageCircle }],
  },
  {
    // Sección única para admin/owner (no hay una "Administración" aparte):
    // fusiona lo que les queda de Operación (Inicio, Agenda) con lo que antes
    // vivía en Administración.
    section: 'Panel',
    items: [
      {
        href: '/dashboard',
        label: 'Inicio',
        icon: LayoutDashboard,
        roles: ['admin', 'owner'],
      },
      {
        href: '/leads',
        label: 'Leads',
        icon: Users,
        roles: ['admin', 'owner'],
      },
      {
        href: '/vehiculos',
        label: 'Vehículos',
        icon: Library,
        roles: ['admin', 'owner'],
        children: VEHICULOS_CHILDREN,
      },
      {
        href: '/cotizaciones',
        label: 'Cotizaciones',
        icon: Calculator,
        roles: ['admin', 'owner'],
      },
      {
        href: '/agenda',
        label: 'Agenda',
        icon: CalendarDays,
        roles: ['admin', 'owner'],
      },
      {
        // ⚠ El PRIMER item exclusivo del dueño. Todos los demás items
        // "administrativos" son admin+owner; este no, y el filtro por
        // perspectiva de `visibleNav` no es lo que lo protege: la página
        // repite el chequeo contra el rol REAL y redirige
        // (`app/(dashboard)/finanzas/page.tsx`). Esconder el link nunca fue
        // control de acceso — acá es la primera vez que la diferencia importa.
        href: '/finanzas',
        label: 'Finanzas',
        icon: Wallet,
        roles: ['owner'],
      },
      {
        href: '/actividad',
        label: 'Actividad',
        icon: History,
        roles: ['owner', 'admin'],
      },
      {
        href: '/configuracion',
        label: 'Configuración',
        icon: Settings,
        roles: ['admin', 'owner'],
      },
    ],
  },
  {
    // Separada del "Panel" a pedido: logística es su propia área, no una
    // tarea administrativa más. Va por CLAVE, como Repuestos y China (H11 de la
    // auditoría de coherencia): `logistics.section.read`, la misma que pide el
    // layout de `(logistica)`. Dueño y admin la tienen por la concesión de la
    // migración; un rol aditivo sobre asesor que la contenga ve el ítem.
    section: 'Logística',
    items: [
      {
        href: '/logistica',
        label: 'Logística',
        icon: Truck,
        permission: 'logistics.section.read',
      },
    ],
  },
  {
    // Va por CLAVE y no por rol: es el primer item que usa `permission`.
    // Un rol aditivo sobre asesor con `parts.project.read` lo ve; owner y
    // admin lo tienen por la concesión de la migración, no por ser owner o
    // admin. Con la perspectiva en «asesor» `my_effective_permissions()` ya
    // no trae la clave, así que el item desaparece sin lógica propia.
    section: 'Repuestos',
    items: [
      {
        href: '/repuestos',
        label: 'Repuestos',
        icon: Wrench,
        permission: 'parts.project.read',
      },
    ],
  },
  {
    // Va por CLAVE, como Repuestos (docs/flujos-por-origen.md §2.7): `china.unit.read` la tienen
    // dueño y admin por la concesión de la migración y cualquier rol aditivo que la contenga. Con
    // la perspectiva en «asesor» `my_effective_permissions()` ya no trae la clave, así que el
    // item desaparece sin lógica propia.
    section: 'China',
    items: [
      {
        href: '/china',
        label: 'China',
        icon: Factory,
        permission: 'china.unit.read',
      },
    ],
  },
]

/**
 * Nav filtrado por la perspectiva activa (`roles.key`) **y** por los permisos
 * efectivos. Lookup con fallback: una key que no figure en ningún `roles` de
 * la lista —un rol aditivo, p. ej.— ve solo los items sin restricción, que es
 * la caída segura.
 *
 * Las restricciones por rol (`/actividad`, etc.) siguen
 * expresadas así porque las claves que les corresponden llegan con las Fases
 * 4–7, hoy diferidas. sí va por clave: la suya ya
 * existe.
 *
 * Ocultar el item **no** es el control de acceso: la página lo repite con
 * `getEffectivePermissions()` antes de renderizar, y las RPC lo repiten en la
 * base. Esto solo evita mostrar un link que llevaría a una redirección.
 */
function itemAllowed(
  item: NavItem,
  role: string,
  permissions: readonly string[],
) {
  return (
    (!item.roles || item.roles.includes(role)) &&
    (!item.permission || permissions.includes(item.permission))
  )
}

/** Filtra un nivel y baja a los `children`. Un padre que se queda sin hijos
 *  visibles se descarta: es un acordeón vacío, no un link. */
function filterItems(
  items: NavItem[],
  role: string,
  permissions: readonly string[],
): NavItem[] {
  return items
    .filter((i) => itemAllowed(i, role, permissions))
    .map((i) =>
      i.children
        ? { ...i, children: filterItems(i.children, role, permissions) }
        : i,
    )
    .filter((i) => !i.children || i.children.length > 0)
}

export function visibleNav(role: string, permissions: readonly string[] = []) {
  return NAV.map((s) => ({
    ...s,
    items: filterItems(s.items, role, permissions),
  })).filter((s) => s.items.length > 0)
}

// Nav REDUCIDO para el Modo Live: Cotizaciones y Vehículos (con USA/China/
// Oficina disponibles como hijos del acordeón Vehículos — ver
// VEHICULOS_CHILDREN, que liveNav() conserva tal cual).
// Ignora a propósito los `roles`/`permission` de cada item —Live tiene su
// propio gate (`getLiveMode()`/`allowed`, ver perspective.ts)—, así que siguen
// disponibles en Live sin importar qué perspectiva esté activa.
const LIVE_HREFS = ['/cotizaciones', '/vehiculos']

export function liveNav() {
  // Dedup por href: estos items están declarados dos veces en `NAV` (una en
  // "Operación" y otra en "Panel") y aplanar las secciones los traería
  // repetidos, con la misma `key` de React.
  const seen = new Set<string>()
  const items = NAV.flatMap((s) => s.items).filter((i) => {
    if (!LIVE_HREFS.includes(i.href) || seen.has(i.href)) {
      return false
    }
    seen.add(i.href)
    return true
  })
  return [{ section: 'Live', items }]
}
