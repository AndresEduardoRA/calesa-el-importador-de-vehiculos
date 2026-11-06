/**
 * Invariante 3 de la red del bloqueo (docs/DECISIONES.md, 2026-11-05, «las sesiones y el cierre de las lecturas DEFINER»):
 * toda función `SECURITY DEFINER` de `public`/`web`/`graphql_public` que `authenticated` puede ejecutar llama a
 * `assert_not_blocked()` o a `caller_is_blocked()`, o está clasificada acá con su motivo.
 *
 * POR QUÉ UNA DECISIÓN HUMANA. Una `DEFINER` corre como `postgres` y salta la RLS, así que el candado RESTRICTIVE de las
 * tablas no la toca: si no mira el bloqueo ella, nadie lo mira. Una sonda no puede ejercitar cada función con sus parámetros,
 * así que la red es de proceso (la misma idea que `trash-readers.ts`): nadie agrega una `DEFINER` ejecutable por
 * `authenticated` sin que `bloqueo-api.sql-parity.test.ts` lo obligue a decidir.
 *
 * El test falla si:
 *   - una `DEFINER` sin guarda del catálogo no está acá (clasificala, o ponele la guarda);
 *   - una de acá ya no existe, ya no es `DEFINER`, ya no es ejecutable por `authenticated` o ya llama al guardia (sacala).
 *
 * LAS CATEGORÍAS
 *   guarda-propia      — mira `profiles.is_blocked` por su cuenta (o delega en una función que sí), sin llamar al ayudante.
 *   ayudante           — es el guardia o el predicado del candado.
 *   vitrina            — es de la vitrina (`web`): la ejecuta `anon` y un bloqueado ve lo mismo que cualquiera.
 *   rol                — contesta qué rol o qué permisos tiene QUIEN LLAMA (o el sistema de roles). Las usan las políticas
 *                        RLS como INVOKER, así que no se les puede quitar el EXECUTE, y la pantalla `/bloqueado` no las pide.
 *                        No leen datos de negocio.
 *   oraculo-booleano   — contesta sí o no sobre un id («¿puedo ver este lead?», «¿soy miembro de este chat?»). Las usan las
 *                        políticas RLS como INVOKER. Un bloqueado que conozca un id sólo aprende que existe y si estaba a su
 *                        alcance antes del bloqueo. Pendiente de decisión: docs/PLAN.md.
 *
 * Las de LECTURA que devuelven datos de negocio NO entran acá: llevan la guarda de `20261105150000_bloqueo_api_lecturas.sql`
 * (`BLOQUEO_READ_RPCS` en `bloqueo-api-probe.ts`) y la sonda mide que un bloqueado reciba NULL, `false` o cero filas.
 */
export type BloqueoDefinerKind =
  'guarda-propia' | 'ayudante' | 'vitrina' | 'rol' | 'oraculo-booleano'

export interface BloqueoDefinerDecision {
  kind: BloqueoDefinerKind
  why: string
}

const oraculo = (why: string): BloqueoDefinerDecision => ({
  kind: 'oraculo-booleano',
  why,
})
const rol = (why: string): BloqueoDefinerDecision => ({ kind: 'rol', why })

export const BLOQUEO_DEFINER_UNGUARDED: Record<string, BloqueoDefinerDecision> =
  {
    // ── Ya miran el bloqueo por su cuenta ───────────────────────────────────
    'public.create_lead': {
      kind: 'guarda-propia',
      why: "Lee `profiles.is_blocked` de quien llama y levanta 'Usuario bloqueado'.",
    },
    'public.update_lead_phone': {
      kind: 'guarda-propia',
      why: "Lee `profiles.is_blocked` de quien llama y levanta 'Usuario bloqueado'.",
    },
    'public.check_lead_phone': {
      kind: 'guarda-propia',
      why: "Lee `profiles.is_blocked` de quien llama y levanta 'Usuario bloqueado'.",
    },
    'public.delete_vehicle': {
      kind: 'guarda-propia',
      why: 'Delega todo en `trash_vehicles`, que llama a `assert_not_blocked()`.',
    },

    // ── Los ayudantes del candado ───────────────────────────────────────────
    'public.assert_not_blocked': {
      kind: 'ayudante',
      why: 'Es el guardia de las RPC que escriben.',
    },
    'public.assert_authenticated': {
      kind: 'ayudante',
      why: 'Sólo exige una sesión; no lee ni escribe datos.',
    },
    'public.caller_is_blocked': {
      kind: 'ayudante',
      why: 'Es el predicado del candado RESTRICTIVE.',
    },

    // ── La vitrina ──────────────────────────────────────────────────────────
    'web.registrar_evento': {
      kind: 'vitrina',
      why: 'La llama el sitio público con `anon`: un bloqueado puede lo mismo que cualquier visitante.',
    },
    'web.solicitar_asesor': {
      kind: 'vitrina',
      why: 'La llama el sitio público con `anon`: un bloqueado puede lo mismo que cualquier visitante.',
    },
    'public.get_registration_open': {
      kind: 'vitrina',
      why: 'La pantalla de registro la pide sin sesión: un booleano público.',
    },

    // ── Rol y permisos de quien llama ───────────────────────────────────────
    'public.get_my_role': rol(
      'Dice el rol de quien llama (`/bloqueado` y `requireProfile` lo necesitan). No se toca: con NULL abriría cuatro RPC (docs/DECISIONES.md, 2026-11-05).',
    ),
    'public.has_permission': rol(
      'Un booleano sobre los permisos de quien llama; lo evalúan las políticas RLS como INVOKER.',
    ),
    'public.my_permissions': rol(
      'Los permisos de quien llama; lo llaman `has_permission` y las políticas.',
    ),
    'public.my_effective_permissions': rol(
      'Los permisos efectivos de quien llama (la pantalla de roles).',
    ),
    'public.my_role_context': rol(
      'Los roles y la dominancia de quien llama (la pantalla de roles).',
    ),
    'public.rbac_role_is_dominated_by_me': rol(
      'Un booleano sobre los permisos de quien llama y los de un rol.',
    ),
    'public.rbac_permission_admin_count': rol(
      'Cuántos administradores de permisos quedan; ya lee `is_blocked` para no contar a un bloqueado.',
    ),

    // ── Oráculos booleanos sobre un id ──────────────────────────────────────
    'public.can_access_contact_company': oraculo(
      '¿Veo esta empresa de contactos? Política RLS de contactos.',
    ),
    'public.can_access_contact_person': oraculo(
      '¿Veo esta persona de contactos? Política RLS de contactos.',
    ),
    'public.can_access_event': oraculo(
      '¿Veo este evento? Políticas RLS de agenda.',
    ),
    'public.can_see_event_directly': oraculo(
      '¿Veo este evento directo? Vista `events_agenda`.',
    ),
    'public.can_access_lead': oraculo(
      '¿Veo este lead? Políticas RLS de leads y de sus hijas.',
    ),
    'public.can_see_lead_directly': oraculo(
      '¿Veo este lead directo? Políticas RLS de leads.',
    ),
    'public.can_write_lead': oraculo(
      '¿Escribo este lead? Políticas RLS de leads.',
    ),
    'public.is_lead_owner': oraculo(
      '¿Soy dueño de este lead? Políticas RLS de leads.',
    ),
    'public.is_lead_dormant': oraculo(
      '¿Este lead está dormido (3 meses sin seguimiento)? Sin lectura de datos del lead.',
    ),
    'public.can_access_task': oraculo(
      '¿Veo esta tarea? Políticas RLS de tareas.',
    ),
    'public.can_see_task_directly': oraculo(
      '¿Veo esta tarea directa? Políticas RLS de tareas.',
    ),
    'public.is_standalone_task': oraculo(
      '¿Esta tarea no cuelga de nada? Políticas RLS de tareas.',
    ),
    'public.can_see_quote_directly': oraculo(
      '¿Veo esta cotización? Política de INSERT de chat_messages.',
    ),
    'public.can_see_vehicle_directly': oraculo(
      '¿Veo este vehículo? Políticas RLS de la cadena.',
    ),
    'public.can_access_vehicle_logistics': oraculo(
      '¿Veo la logística de este vehículo? Políticas RLS de la cadena y las funciones de hechos.',
    ),
    'public.customs_declaration_in_full_scope': oraculo(
      '¿Esta declaración queda a mi alcance? Políticas RLS de aduana.',
    ),
    'public.is_chat_member': oraculo(
      '¿Soy miembro de esta conversación? Políticas RLS del chat.',
    ),
    'public.is_chat_conversation_creator': oraculo(
      '¿Creé esta conversación? Políticas RLS del chat.',
    ),
    'public.reply_target_in_conversation': oraculo(
      '¿Este mensaje es de esta conversación? CHECK del chat.',
    ),
    'public.is_event_creator': oraculo(
      '¿Creé este evento? Políticas RLS de agenda.',
    ),
    'public.is_event_recipient': oraculo(
      '¿Soy destinatario de este evento? Políticas RLS de agenda.',
    ),
    'public.owns_pipeline': oraculo(
      '¿Soy dueño de este embudo? Políticas RLS de oportunidades.',
    ),
  }

/**
 * Invariante 3 (b): toda función `SECURITY DEFINER` que `anon` puede ejecutar, clasificada. Las guardas del bloqueo dejan pasar
 * cuando no hay `auth.uid()` (el GC de Storage con `service_role`, pg_cron), y `anon` no tiene `auth.uid()`: una de las trece
 * funciones de lectura (o `get_lead_phone(s)`, o `caller_is_blocked`) ejecutable por `anon` quedaría abierta sin que la guarda la
 * frenara. Hoy `anon` ejecuta sólo la vitrina: la pantalla de registro y los dos RPC del sitio público.
 *
 * El test falla si una DEFINER que `anon` ejecuta no está acá, o si una de acá ya no existe o `anon` ya no la ejecuta. Y
 * comprueba aparte que ninguna de las trece, `caller_is_blocked` ni `set_user_blocked` esté en la lista.
 */
export const BLOQUEO_DEFINER_ANON: Record<string, { why: string }> = {
  'public.get_registration_open': {
    why: 'La pantalla de registro la pide sin sesión (un booleano público); `verify:leaks` F10 la tiene en su lista del sitio público.',
  },
  'web.registrar_evento': {
    why: 'La vitrina registra eventos de navegación con `anon`; no lee datos de la aplicación.',
  },
  'web.solicitar_asesor': {
    why: 'El formulario de contacto de la vitrina, con `anon`: escribe la solicitud y asigna asesor sin sesión.',
  },
}
