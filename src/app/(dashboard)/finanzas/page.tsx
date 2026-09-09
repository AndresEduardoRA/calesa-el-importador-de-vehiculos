import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { FinanzasScreen } from '@/features/finanzas/components/finanzas-screen'
import {
  MONTH_PARAM,
  sanitizeMonthParam,
} from '@/features/finanzas/lib/month-param'

export const dynamic = 'force-dynamic'

/**
 * `/finanzas` — **la primera ruta exclusiva del dueño**. Hasta acá todo lo
 * "administrativo" era admin+owner (`/actividad`, `/configuracion`,
 * `/logistica`), así que este guard es el primero que tiene que **negarle a un
 * admin de verdad**, no solo esconderle el link del nav.
 *
 * Son dos condiciones y las dos son necesarias:
 *
 * 1. **`profile.role !== 'owner'` → fuera.** Es el rol **real**, el mismo que
 *    lee `get_my_role()` en la base. Un admin que escriba la URL a mano cae
 *    acá, antes de que se dispare ninguna consulta.
 * 2. **Perspectiva ≠ owner → fuera.** Un dueño "viendo como admin" no ve esta
 *    pantalla, igual que no ve el item en el nav (`visibleNav` filtra por
 *    perspectiva). Sin esta segunda condición, simular admin ocultaría el link
 *    pero la URL seguiría abriendo la pantalla, que es exactamente la
 *    incoherencia que el modo perspectiva existe para no tener.
 *
 * **Por qué por rol y no por clave de permiso**: hoy no existe ninguna clave
 * que distinga dueño de admin — las 11 de `permissions` las tiene admin salvo
 * tres de RBAC/config, y ninguna habla de finanzas. Crear una sería una
 * migración, que está fuera de alcance. El precedente de un gate por rol real
 * ya existe en la base: `get_analytics()` levanta 'Acceso denegado' si
 * `get_my_role() <> 'owner'`.
 *
 * ⚠ **El guard de ruta es el único candado de esta pantalla.** Las RLS de
 * `sales` y `vehicle_payments` dejan leer a admin+owner, y las de
 * `vehicle_expenses` piden `logistics.read.all`, que admin tiene. O sea: lo
 * que protege la exclusividad es este `redirect`, no la base. Si alguna vez se
 * quiere que sea un límite de datos y no de navegación, hace falta una
 * migración con su propia clave de permiso.
 */
export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<{ [MONTH_PARAM]?: string }>
}) {
  const profile = await requireProfile()
  const { role } = await getPerspective()

  if (profile.role !== 'owner' || role !== 'owner') {
    redirect('/dashboard')
  }

  const { month, currentMonth } = sanitizeMonthParam(
    (await searchParams)[MONTH_PARAM],
  )

  return (
    <section className="section">
      <FinanzasScreen month={month} currentMonth={currentMonth} />
    </section>
  )
}
