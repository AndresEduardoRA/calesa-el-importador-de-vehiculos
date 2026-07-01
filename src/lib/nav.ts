import type { UserRole } from "@/types/database";
import {
  LayoutDashboard,
  Car,
  Users,
  Calculator,
  CalendarDays,
  Bell,
  Settings,
  UserCog,
  BarChart3,
  type LucideIcon,
  History,
  Target,
  Ship,
  Building2,
  ShoppingBag,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: UserRole[]; // if omitted, visible to all roles
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Operación",
    items: [
      { href: "/dashboard", label: "Resumen", icon: LayoutDashboard },
      { href: "/vehiculos", label: "Vehículos", icon: Car },
      { href: "/leads", label: "Leads", icon: Users },
      { href: "/oportunidades", label: "Oportunidades", icon: Target },
      { href: "/cotizaciones", label: "Cotizaciones", icon: Calculator },
      { href: "/catalogo-china", label: "Catálogo China", icon: Ship },
      { href: "/agenda", label: "Agenda", icon: CalendarDays },
      { href: "/notificaciones", label: "Notificaciones", icon: Bell },
    ],
  },
  {
    section: "Administración",
    items: [
      { href: "/actividad", label: "Actividad", icon: History, roles: ["owner", "admin"] },
      { href: "/analiticas", label: "Analíticas", icon: BarChart3, roles: ["owner"] },
      { href: "/usuarios", label: "Usuarios", icon: UserCog, roles: ["admin", "owner", "admin"] },
      { href: "/contactos", label: "Contactos", icon: Building2, roles: ["admin", "owner"] },
      { href: "/clientes", label: "Ventas", icon: ShoppingBag, roles: ["admin", "owner"] },
      { href: "/configuracion", label: "Configuración", icon: Settings, roles: ["owner", "admin"] },
    ],
  },
];

export function visibleNav(role: UserRole) {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => !i.roles || i.roles.includes(role)),
  })).filter((s) => s.items.length > 0);
}
