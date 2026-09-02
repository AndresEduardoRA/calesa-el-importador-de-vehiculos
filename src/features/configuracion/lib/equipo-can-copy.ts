import type { UserRole } from '@/types/database'

/**
 * Resumen fijo de lo que cada rol de sistema puede hacer, para la columna
 * "Puede" de `/configuracion/equipo`. Es una descripción estática de lo que
 * `requireRole()` ya aplica en toda la app (inventario/leads/cotizador
 * siguen gateados por el enum de rol, no por clave de permiso todavía) — si
 * esos `requireRole()` cambian, este diccionario se desalinea y hay que
 * actualizarlo a mano.
 */
export const ROLE_CAN_COPY: Record<UserRole, { full: string; short: string }> =
  {
    owner: {
      full: 'Todo: inventario, leads, cotizador, configuración y facturación.',
      short: 'Todo, incluida la configuración',
    },
    admin: {
      full: 'Inventario y leads de todo el equipo. No toca la configuración.',
      short: 'Inventario y leads del equipo',
    },
    advisor: {
      full: 'Solo sus leads, sus cotizaciones y su agenda.',
      short: 'Sus leads y cotizaciones',
    },
  }
