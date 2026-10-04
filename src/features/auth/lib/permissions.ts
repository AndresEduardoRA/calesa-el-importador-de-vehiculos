import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getPerspective } from '@/lib/layout/perspective'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { PermissionKey } from '@/types/database'

/**
 * **La única puerta del frontend para decidir "¿puedo hacer X?"**
 *
 * Devuelve el conjunto de permisos efectivos del usuario actual, ya
 * intersectado con la perspectiva simulada:
 *
 *     permisos_efectivos = permisos(yo) ∩ permisos(perspectiva)
 *
 * La intersección **se calcula en SQL**, dentro de
 * `my_effective_permissions()`. Eso es lo que hace que el invariante
 * _"la perspectiva solo puede restringir, nunca ampliar"_ se cumpla por
 * construcción y no por disciplina de este archivo: una cookie manipulada con
 * un rol que el usuario no domina devuelve como mucho sus propios permisos, y
 * una con un rol inexistente devuelve el conjunto vacío (el peor caso es
 * auto-restringirse). Ver docs/rbac/00-diseno-rbac.md §6.3.
 *
 * **Una sola llamada, no una por clave.** Antes de la Fase 3 esto eran 7 RPC
 * `has_permission` en paralelo más el mapa `ROLE_GATE` duplicando el `CASE` de
 * SQL en TypeScript. §5.2 del diseño suponía que preguntar 7 claves costaba lo
 * mismo que preguntar una; la Fase 2 midió que es falso (`SECURITY DEFINER`
 * impide el inlining, así que 7 claves son 7 resoluciones). Por eso acá se pide
 * el arreglo completo de una vez.
 *
 * `React.cache()` la reduce además a **una llamada por request**, aunque la
 * invoquen varios Server Components — el mismo patrón de `getCurrentProfile()`.
 *
 * ⚠ **No es un límite de seguridad.** La perspectiva es simulación de UI: RLS
 * evalúa siempre el rol real, así que un owner en perspectiva "asesor" puede
 * escribir llamando la RPC directa. Es deliberado (§6.4). El candado real son
 * las políticas RLS y los gates de las funciones `SECURITY DEFINER`.
 */
export const getEffectivePermissions = cache(
  async (): Promise<ReadonlySet<PermissionKey>> => {
    const supabase = await createClient()
    const { role, simulating } = await getPerspective()

    // 🔴 "Sin simular" se pasa como NULL, no como el rol base.
    //
    // Hasta acá se mandaba siempre `role`, que sin cookie es el rol base. Con
    // los tres roles del seed daba igual —los permisos de una persona SON los
    // de su rol base, y `X ∩ X = X`—, pero deja de dar igual con el primer rol
    // aditivo, que es justo lo que la UI de RBAC permite crear: un asesor con
    // "Asesor de logística" tiene las claves de logística y su rol base
    // `advisor` no tiene ninguna, así que la intersección le devolvía **el
    // conjunto vacío**. Los permisos que se le acababan de otorgar
    // desaparecían de la UI sin ninguna señal de por qué.
    //
    // `my_effective_permissions(NULL)` devuelve `my_permissions()` tal cual, y
    // es exactamente lo que §8.2 ④ del diseño llama "Sin simular".
    const args: { p_perspective_role?: string } = simulating
      ? { p_perspective_role: role }
      : {}

    // Un fallo de la RPC NO es «sin permisos»: `readWithRetry` registra, reintenta
    // una vez ante 502/503/504 o error de red, y lanza si sigue fallando —lo
    // muestra el error boundary—. Un conjunto vacío sólo sale de una respuesta
    // exitosa que de verdad venga vacía (la perspectiva sin permisos, o un rol
    // inexistente en la cookie), y ese caso sí degrada sin registrar nada.
    const data = await readWithRetry('my_effective_permissions', () =>
      supabase.rpc('my_effective_permissions', args),
    )

    return new Set((data ?? []) as PermissionKey[])
  },
)

/**
 * Los permisos REALES de la persona, sin la perspectiva simulada: lo que mira el
 * servidor. Lo necesita el espejo de las reglas que la base resuelve con
 * `has_permission()` —hoy el gate de `change_vehicle_state()` con
 * `logistics.state.transition.any`—, que nunca se entera de la perspectiva.
 *
 * Sin simular, es exactamente `getEffectivePermissions()` (la misma llamada,
 * cacheada una vez); simulando, `my_effective_permissions(NULL)` devuelve
 * `my_permissions()` tal cual, que es «sin simular» (§8.2 ④ del diseño).
 */
export const getRealPermissions = cache(
  async (): Promise<ReadonlySet<PermissionKey>> => {
    const { simulating } = await getPerspective()
    if (!simulating) {
      return getEffectivePermissions()
    }
    const supabase = await createClient()
    const data = await readWithRetry('my_effective_permissions', () =>
      supabase.rpc('my_effective_permissions', {}),
    )
    return new Set((data ?? []) as PermissionKey[])
  },
)
