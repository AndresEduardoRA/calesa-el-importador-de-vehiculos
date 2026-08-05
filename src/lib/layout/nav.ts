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
  Target,
  Truck,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  /** `roles.key` permitidas. Si se omite, el item es visible para todos. */
  roles?: string[]
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Operación',
    items: [
      { href: '/dashboard', label: 'Inicio', icon: LayoutDashboard },
      { href: '/vehiculos', label: 'Vehículos', icon: Car },
      { href: '/logistica', label: 'Logística', icon: Truck },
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
    ],
  },
]

/**
 * Nav filtrado por la perspectiva activa (`roles.key`). Lookup con fallback:
 * una key que no figure en ningún `roles` de la lista —un rol aditivo, p. ej.—
 * ve solo los items sin restricción, que es la caída segura.
 *
 * Estas dos restricciones (`/actividad`, `/usuarios`) siguen expresadas por rol
 * y no por clave de permiso porque las claves que les corresponden llegan con
 * las Fases 4–7, hoy diferidas.
 */
export function visibleNav(role: string) {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => !i.roles || i.roles.includes(role)),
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
