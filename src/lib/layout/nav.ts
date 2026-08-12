import {
  LayoutDashboard,
  Car,
  Users,
  Calculator,
  CalendarDays,
  Bell,
  UserCog,
  type LucideIcon,
  History,
  ShieldCheck,
  Settings,
  Target,
  // Truck,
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
    section: 'Operación',
    items: [
      { href: '/dashboard', label: 'Inicio', icon: LayoutDashboard },
      { href: '/vehiculos', label: 'Vehículos', icon: Car },
      // { href: '/logistica', label: 'Logística', icon: Truck },
      { href: '/leads', label: 'Leads', icon: Users },
      { href: '/oportunidades', label: 'Oportunidades', icon: Target },
      { href: '/cotizaciones', label: 'Cotizaciones', icon: Calculator },
      { href: '/agenda', label: 'Agenda', icon: CalendarDays },
      { href: '/notificaciones', label: 'Notificaciones', icon: Bell },
    ],
  },
  {
    section: 'Administración',
    items: [
      {
        href: '/actividad',
        label: 'Actividad',
        icon: History,
        roles: ['owner', 'admin'],
      },
      {
        href: '/usuarios',
        label: 'Usuarios',
        icon: UserCog,
        roles: ['admin', 'owner'],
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
]

/**
 * Nav filtrado por la perspectiva activa (`roles.key`) **y** por los permisos
 * efectivos. Lookup con fallback: una key que no figure en ningún `roles` de
 * la lista —un rol aditivo, p. ej.— ve solo los items sin restricción, que es
 * la caída segura.
 *
 * Las dos restricciones por rol (`/actividad`, `/usuarios`) siguen expresadas
 * así porque las claves que les corresponden llegan con las Fases 4–7, hoy
 * diferidas. `/configuracion/roles` sí va por clave: la suya ya existe.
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

// Nav REDUCIDO para el Modo Live: solo Vehículos, Cotizaciones
// (reutiliza los items existentes de NAV). Live restringe ADEMÁS de la
// perspectiva; estos 3 items no tienen `roles`, así que son visibles a todos.
const LIVE_HREFS = ['/vehiculos', '/cotizaciones']

export function liveNav() {
  const items = NAV.flatMap((s) => s.items).filter((i) =>
    LIVE_HREFS.includes(i.href),
  )
  return [{ section: 'Live', items }]
}
