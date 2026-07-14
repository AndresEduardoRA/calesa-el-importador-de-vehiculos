import type { UserRole } from '@/types/database'
import {
  LayoutDashboard,
  Car,
  Users,
  Calculator,
  CalendarDays,
  Bell,
  Settings,
  UserCog,
  type LucideIcon,
  History,
  Target,
  Building2,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  roles?: UserRole[] // if omitted, visible to all roles
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Operación',
    items: [
      { href: '/dashboard', label: 'Resumen', icon: LayoutDashboard },
      { href: '/vehiculos', label: 'Vehículos', icon: Car },
      { href: '/leads', label: 'Leads', icon: Users },
      { href: '/oportunidades', label: 'Oportunidades', icon: Target },
      { href: '/cotizaciones', label: 'Cotizaciones', icon: Calculator },
      // { href: "/catalogo-china", label: "Catálogo China", icon: Ship },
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
      // { href: "/analiticas", label: "Analíticas", icon: BarChart3, roles: ["owner"] },
      {
        href: '/usuarios',
        label: 'Usuarios',
        icon: UserCog,
        roles: ['admin', 'owner'],
      },
      {
        href: '/contactos',
        label: 'Contactos',
        icon: Building2,
        roles: ['admin', 'owner'],
      },
      // { href: "/clientes", label: "Ventas", icon: ShoppingBag, roles: ["admin", "owner"] },
      // { href: "/configuracion", label: "Configuración", icon: Settings, roles: ["owner", "admin"] },
    ],
  },
]

export function visibleNav(role: UserRole) {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => !i.roles || i.roles.includes(role)),
  })).filter((s) => s.items.length > 0)
}

// Nav REDUCIDO para el Modo Live: solo Vehículos, Cotizaciones y Catálogo China
// (reutiliza los items existentes de NAV). Live restringe ADEMÁS de la
// perspectiva; estos 3 items no tienen `roles`, así que son visibles a todos.
const LIVE_HREFS = [
  '/vehiculos',
  '/cotizaciones',
  // "/catalogo-china"
]

export function liveNav() {
  const items = NAV.flatMap((s) => s.items).filter((i) =>
    LIVE_HREFS.includes(i.href),
  )
  return [{ section: 'Live', items }]
}
