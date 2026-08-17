import {
  LayoutDashboard,
  Car,
  Users,
  Calculator,
  CalendarDays,
  UserCog,
  type LucideIcon,
  History,
  ShieldCheck,
  Settings,
  Truck,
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
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    // Vista del asesor. Los items de gestión (vehículos/leads/cotizaciones)
    // son exclusivos de esta perspectiva a propósito: admin y owner tienen su
    // propia vista en la sección "Panel".
    //
    // El asesor NO tiene "Inicio": su punto de entrada es /leads, y
    // `/dashboard` lo redirige ahí (ver app/(dashboard)/dashboard/page.tsx).
    // Oportunidades tampoco es un item propio: vive como vista conmutable
    // dentro de /leads (`?vista=oportunidades`).
    section: 'Operación',
    items: [
      { href: '/leads', label: 'Leads', icon: Users, roles: ['advisor'] },
      { href: '/vehiculos', label: 'Vehículos', icon: Car, roles: ['advisor'] },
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
        icon: Car,
        roles: ['admin', 'owner'],
      },
      {
        href: '/cotizaciones',
        label: 'Cotizaciones',
        icon: Calculator,
        roles: ['admin', 'owner'],
      },
      {
        href: '/usuarios',
        label: 'Usuarios',
        icon: UserCog,
        roles: ['admin', 'owner'],
      },
      {
        href: '/agenda',
        label: 'Agenda',
        icon: CalendarDays,
        roles: ['admin', 'owner'],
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
      {
        href: '/configuracion/roles',
        label: 'Roles y permisos',
        icon: ShieldCheck,
        permission: 'rbac.role.read',
      },
    ],
  },
  {
    // Separada del "Panel" a pedido: logística es su propia área, no una
    // tarea administrativa más.
    section: 'Logística',
    items: [
      {
        href: '/logistica',
        label: 'Logística',
        icon: Truck,
        roles: ['admin', 'owner'],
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
 * Las restricciones por rol (`/actividad`, `/usuarios`, etc.) siguen
 * expresadas así porque las claves que les corresponden llegan con las Fases
 * 4–7, hoy diferidas. `/configuracion/roles` sí va por clave: la suya ya
 * existe.
 *
 * Ocultar el item **no** es el control de acceso: la página lo repite con
 * `getEffectivePermissions()` antes de renderizar, y las RPC lo repiten en la
 * base. Esto solo evita mostrar un link que llevaría a una redirección.
 */
export function visibleNav(role: string, permissions: readonly string[] = []) {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter(
      (i) =>
        (!i.roles || i.roles.includes(role)) &&
        (!i.permission || permissions.includes(i.permission)),
    ),
  })).filter((s) => s.items.length > 0)
}

// Nav REDUCIDO para el Modo Live: solo Vehículos, Cotizaciones. Ignora a
// propósito los `roles`/`permission` de cada item —Live tiene su propio gate
// (`getLiveMode()`/`allowed`, ver perspective.ts)—, así que ambos siguen
// disponibles en Live sin importar qué perspectiva esté activa.
const LIVE_HREFS = ['/vehiculos', '/cotizaciones']

export function liveNav() {
  const items = NAV.flatMap((s) => s.items).filter((i) =>
    LIVE_HREFS.includes(i.href),
  )
  return [{ section: 'Live', items }]
}
