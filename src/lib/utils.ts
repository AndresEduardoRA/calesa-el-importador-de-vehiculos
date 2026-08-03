import type {
  FollowUpType,
  LeadType,
  NotificationType,
  PaymentMethod,
  UserRole,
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

// `bare` oculta el símbolo de moneda (para Modo Live) conservando el número.
export function fmtUsd(n: number | null | undefined, bare = false): string {
  if (n == null) {
    return '—'
  }
  return bare ? USD_BARE.format(n) : USD.format(n)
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

export const roleLabel: Record<UserRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  advisor: 'Asesor',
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
  shipment_eta_due: 'Embarque por llegar',
  general: 'General',
}

/** Readable contrast color (black/white) for a hex background. */
export function contrastText(hex: string): string {
  const h = hex.replace('#', '')
  if (h.length < 6) {
    return '#000'
  }
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#1a1a1a' : '#ffffff'
}
