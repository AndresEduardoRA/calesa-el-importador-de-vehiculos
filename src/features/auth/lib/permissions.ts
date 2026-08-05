import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getPerspective } from '@/lib/layout/perspective'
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
    const { role } = await getPerspective()

    const { data } = await supabase.rpc('my_effective_permissions', {
      p_perspective_role: role,
    })

    // `data` es null si la RPC falló (sin sesión, error de red). Un conjunto
    // vacío es la degradación correcta: la UI se ve sin permisos, nunca de más.
    return new Set((data ?? []) as PermissionKey[])
  },
)
