import 'server-only'
import { getPerspective } from '@/lib/layout/perspective'

/**
 * ¿Puede quien mira ver las fórmulas de cotización armadas (la grilla de
 * celdas y el historial de versiones por origen)?
 *
 * No gobierna parámetros aislados que tengan una superficie explícita y
 * acotada, como FACTOR DP GASOLINA en `/configuracion/cotizacion`: esa tarjeta
 * recibe sólo dos números y reutiliza el permiso de escritura del ⚙.
 *
 * **No es una clave de RBAC — a propósito.** El admin sigue pudiendo
 * *escribir* fórmula: cada ⚙ del cotizador (impuestos, costos, póliza) sigue
 * publicando una versión nueva al tocar una celda, sin pasar por acá ni por
 * ningún permiso. Esto es una restricción de **presentación**: qué muestra
 * `/configuracion` y `/configuracion/cotizacion`, no qué puede escribir la
 * base. Ver docs/DECISIONES.md (2026-09-15).
 *
 * Dos condiciones, ninguna de más — mismo criterio que `/finanzas`
 * (`app/(dashboard)/finanzas/page.tsx`), la otra pantalla que gatea por rol
 * real + perspectiva en vez de por clave de permiso:
 *
 *   1. `realRole === 'owner'` — el rol de verdad. Un admin sigue sin verlas
 *      aunque la cookie de perspectiva diga cualquier cosa.
 *   2. `role === 'owner'` — la perspectiva activa. Un dueño simulando admin
 *      (o asesor) tampoco las ve: la UI tiene que ser coherente con lo que el
 *      nav y el resto de la app le muestran en esa perspectiva.
 *
 * En la práctica alcanzaría con la (2) sola —`getPerspective()` sólo deja
 * elegir perspectivas que el usuario domina, y nadie que no sea dueño real
 * domina 'owner'—, pero se escriben las dos explícitas para no depender de
 * ese invariante en silencio.
 */
export async function canSeeQuoteFormulas(): Promise<boolean> {
  const { role, realRole } = await getPerspective()
  return realRole === 'owner' && role === 'owner'
}
