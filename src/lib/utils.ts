import type {
  FollowUpType,
  LeadType,
  NotificationType,
  PaymentMethod,
} from '@/types/database'

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

/** Angosta un valor de query string al literal de un enum, si es un valor válido. */
export function asEnum<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
): T | undefined {
  return value != null && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined
}

export function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const BOB = new Intl.NumberFormat('es-BO', {
  style: 'currency',
  currency: 'BOB',
  maximumFractionDigits: 0,
})

const USD_BARE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

// Formateadores con decimales fijos (mínimo = máximo), uno por cantidad. El de
// 0 decimales es el de arriba, para que el caso de siempre no cambie de camino.
const USD_FIXED = new Map<number, Intl.NumberFormat>()
const USD_BARE_FIXED = new Map<number, Intl.NumberFormat>()

function usdFixed(decimals: number, bare: boolean): Intl.NumberFormat {
  const cache = bare ? USD_BARE_FIXED : USD_FIXED
  let fmt = cache.get(decimals)
  if (!fmt) {
    const digits = {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }
    fmt = new Intl.NumberFormat(
      'en-US',
      bare ? digits : { style: 'currency', currency: 'USD', ...digits },
    )
    cache.set(decimals, fmt)
  }
  return fmt
}

// `bare` oculta el símbolo de moneda (para Modo Live) conservando el número.
// `decimals` fija la cantidad de decimales; por defecto 0, como siempre.
export function fmtUsd(
  n: number | null | undefined,
  bare = false,
  decimals = 0,
): string {
  if (n == null) {
    return '—'
  }
  if (decimals === 0) {
    return bare ? USD_BARE.format(n) : USD.format(n)
  }
  return usdFixed(decimals, bare).format(n)
}

export function fmtBob(n: number | null | undefined, bare = false): string {
  if (n == null) {
    return '—'
  }
  return bare ? fmtNum(n) : BOB.format(n)
}

export function fmtNum(n: number | null | undefined): string {
  if (n == null) {
    return '—'
  }
  return new Intl.NumberFormat('es-BO', { maximumFractionDigits: 0 }).format(n)
}

export { fmtDate, fmtDateTime, relativeTime } from '@/lib/dates'

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

/**
 * Etiqueta larga de un rol, por `roles.key`.
 *
 * **Lookup con fallback, no `Record<UserRole, …>` exhaustivo** (RBAC Fase 3):
 * un mapa exhaustivo rompe la compilación en cuanto `UserRole` deje de ser una
 * unión de 3 literales, y no tiene nada que decir de un rol aditivo. Para roles
 * que no estén acá, usar `roleLabelOf(key, name)` con el `roles.name` de la BD.
 */
export const roleLabel: Record<string, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  advisor: 'Asesor',
}

/** `roleLabel` con caída al nombre que trae la BD, y a la key como último recurso. */
export function roleLabelOf(key: string, name?: string | null): string {
  return roleLabel[key] ?? name ?? key
}

export const leadTypeLabel: Record<LeadType, string> = {
  lead: 'Lead',
  prospect: 'Prospecto',
  client: 'Cliente',
}

export const followUpTypeLabel: Record<FollowUpType, string> = {
  meeting: 'Reunión',
  call: 'Llamada',
  whatsapp: 'WhatsApp',
  email: 'Email',
  visit: 'Visita',
  note: 'Nota',
  other: 'Otro',
}

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  check: 'Cheque',
  other: 'Otro',
}

export const notificationTypeLabel: Record<NotificationType, string> = {
  auction_ended: 'Subasta terminada',
  auction_ending_soon: 'Subasta por terminar',
  vehicle_state_changed: 'Estado de vehículo',
  lead_state_changed: 'Estado de lead',
  lead_inactive: 'Lead inactivo',
  payment_confirmed: 'Pago confirmado',
  follow_up_reminder: 'Recordatorio',
  lead_shared: 'Lead compartido',
  // Alertas de logística (20260802130001). Este Record es exhaustivo sobre
  // NotificationType: agregar un valor al enum sin su label no compila.
  expense_over_budget: 'Gasto sobre lo previsto',
  customs_tax_due: 'Tributos por vencer',
  vehicle_stalled: 'Vehículo trabado',
  china_unit_stalled: 'Unidad China trabada',
  shipment_eta_due: 'Embarque por llegar',
  general: 'General',
  // Contactos de la web pública (20260901005000_web_enums.sql).
  web_contact_assigned: 'Contacto web asignado',
  web_contact_expiring: 'Contacto web por vencer',
  web_contact_lost: 'Contacto web perdido',
  // Paso 5 de chapería, llegadas y vencimientos (20261008160000): el aviso diario de un documento que
  // vence y «Pedir la renovación».
  document_expiring: 'Documento por vencer',
  document_renewal_requested: 'Renovación pedida',
}

/**
 * Luma perceptual (ITU-R BT.601) de un hex de 6 dígitos, en [0,1]. Asume un
 * input ya válido — el llamador filtra los hex cortos/malformados antes.
 */
export function luma(hex: string): number {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Readable contrast color (black/white) for a hex background. */
export function contrastText(hex: string): string {
  const h = hex.replace('#', '')
  if (h.length < 6) {
    return '#000'
  }
  return luma(hex) > 0.6 ? '#1a1a1a' : '#ffffff'
}
