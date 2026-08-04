-- =============================================================================
-- 20260803140000 — Cierre de la escalada de privilegios en public.profiles
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Reescribe el WITH CHECK de "profiles: admin editar" para que exprese la
--     MISMA condición que su USING (el llamante es admin, no se está editando
--     a sí mismo, y la fila resultante no es owner).
--   · Agrega is_active al candado de "profiles: editar propio", junto a role
--     e is_blocked, que ya estaban.
--
-- Ninguna otra política de profiles se toca. Ninguna tabla, función o columna
-- cambia. Es exclusivamente un endurecimiento de dos WITH CHECK.
--
-- -----------------------------------------------------------------------------
-- EL BUG (preexistente; medido y congelado por la Fase 0 del plan RBAC)
--
-- PostgreSQL evalúa un UPDATE con RLS en dos tiempos:
--   · USING      → sobre la fila VIEJA, decide qué filas son editables.
--   · WITH CHECK → sobre la fila NUEVA, decide si el resultado se acepta.
-- Y combina con OR los USING entre sí, y con OR los WITH CHECK entre sí, de
-- TODAS las políticas permisivas aplicables al comando — **sin importar si el
-- USING de esa misma política coincidió o no**. Son dos disyunciones
-- independientes, no pares.
--
-- Las tres políticas UPDATE de profiles eran:
--
--   editar propio  USING      (id = auth.uid())
--                  WITH CHECK (id = uid AND role = <actual> AND is_blocked = <actual>)
--   admin editar   USING      (get_my_role() = 'admin' AND id <> uid AND role <> 'owner')
--                  WITH CHECK (role <> 'owner')            ← sin control de rol
--   owner editar   USING      (get_my_role() = 'owner')
--                  WITH CHECK  —  (Postgres reusa el USING cuando falta)
--
-- El control de rol de "admin editar" vivía SOLO en su USING. Su WITH CHECK,
-- `role <> 'owner'`, es cierto para CUALQUIER llamante que no esté escribiendo
-- el valor 'owner'. Al entrar en el OR, satisfacía la disyunción siempre y
-- anulaba el candado de "editar propio" — que era justamente el que impedía
-- que alguien se cambiara el rol o se desbloqueara.
--
-- Explotación medida (docs/rbac/baseline.csv, sección self_write):
--   · un advisor pasa el USING por `id = auth.uid()` de "editar propio";
--   · pasa el WITH CHECK por el término huérfano de "admin editar";
--   · resultado: `PATCH /rest/v1/profiles?id=eq.<yo>` con `{"role":"admin"}`
--     lo asciende a admin. Con `{"is_blocked":false}` se desbloquea. Con
--     `{"is_active":false}` se saca de get_owner_id(), de get_analytics() y de
--     los 9 fan-outs de notificación, en silencio.
--   Lo único que seguía bloqueado era `role = 'owner'`: ahí los tres términos
--   del OR dan falso.
--
-- -----------------------------------------------------------------------------
-- POR QUÉ ESTO NO ROMPE NINGÚN CAMINO DE LA APLICACIÓN
--
-- Los cambios legítimos de rol y de bloqueo NO pasan por estas políticas: van
-- por set_user_role() y set_user_blocked(), que son SECURITY DEFINER y por lo
-- tanto ni ven RLS. Las únicas escrituras a profiles desde el frontend son
-- auto-ediciones de datos de perfil (features/perfil/actions/actions.ts:
-- full_name, phone, handle, avatar_url, bio, address y las redes), que siguen
-- pasando exactamente igual.
--
-- La capacidad de "admin edita la fila de otro por RLS" se CONSERVA idéntica:
-- el WITH CHECK nuevo repite las tres condiciones del USING, así que el caso
-- legítimo (admin editando a un no-owner que no es él mismo) sigue dando
-- verdadero en ambos lados.
--
-- -----------------------------------------------------------------------------
-- CAMBIOS DE COMPORTAMIENTO OBSERVABLE (deliberados, son el objeto de esta
-- migración; el baseline se regenera y el diff queda documentado en
-- docs/rbac/README.md)
--
--   1. advisor / admin ya NO pueden escribirse `role` en su propia fila.
--   2. advisor / admin ya NO pueden escribirse `is_blocked`. Esto ALINEA RLS
--      con la regla que set_user_blocked() ya tenía escrita a mano
--      ("No puedes bloquearte a ti mismo").
--   3. NADIE puede escribirse `is_active` en su propia fila vía "editar
--      propio". (El owner conserva la capacidad por "owner editar", que no se
--      toca — ver la nota de alcance al final.)
--
-- Nadie pierde una capacidad que el producto le diera: las tres eran
-- accesibles solo por PostgREST directo, ninguna tiene UI.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. "profiles: admin editar" — el WITH CHECK recupera su control de rol
-- -----------------------------------------------------------------------------
-- Las tres condiciones son las mismas del USING, aplicadas ahora a la fila
-- resultante:
--   · get_my_role() = 'admin'  → no depende de la fila; es el control que
--     faltaba y el que cierra el agujero para todo llamante no-admin.
--   · id <> auth.uid()         → un admin no se edita a sí mismo por esta vía.
--     Sobre la fila nueva impide además reapuntar el id a uno mismo.
--   · role <> 'owner'          → un admin no puede promover a nadie a owner.
--     Ya estaba; se conserva palabra por palabra.
drop policy if exists "profiles: admin editar" on "public"."profiles";

create policy "profiles: admin editar"
  on "public"."profiles"
  for update
  to "authenticated"
  using (
    ("public"."get_my_role"() = 'admin'::"public"."user_role")
    and ("id" <> "auth"."uid"())
    and ("role" <> 'owner'::"public"."user_role")
  )
  with check (
    ("public"."get_my_role"() = 'admin'::"public"."user_role")
    and ("id" <> "auth"."uid"())
    and ("role" <> 'owner'::"public"."user_role")
  );

comment on policy "profiles: admin editar" on "public"."profiles" is
  'Un admin edita filas de otros usuarios que no sean owner. El WITH CHECK '
  'repite las tres condiciones del USING A PROPOSITO: Postgres combina con OR '
  'los WITH CHECK de todas las politicas permisivas, asi que un WITH CHECK sin '
  'control de rol se convierte en un comodin que anula el candado de "editar '
  'propio". Ver 20260803140000.';

-- -----------------------------------------------------------------------------
-- 2. "profiles: editar propio" — is_active se suma al candado
-- -----------------------------------------------------------------------------
-- Se conserva la forma exacta que ya tenía (una subconsulta por columna
-- fijada). No están correlacionadas con la fila que se actualiza, así que el
-- planner las promueve a InitPlan: una lectura por PK de profiles, evaluada
-- una vez por sentencia. La subconsulta lee el valor VIEJO —el snapshot de la
-- sentencia no incluye la fila que ella misma está modificando—, que es
-- precisamente lo que hace que "= <actual>" signifique "sin cambiar".
--
-- is_active se fija por la misma razón que las otras dos: get_owner_id(),
-- get_analytics() y los 9 fan-outs de notificacion filtran por
-- `is_active and not is_blocked`, de modo que escribirla es sacarse del
-- sistema sin que nadie lo note. Ver docs/rbac/README.md, P10.
drop policy if exists "profiles: editar propio" on "public"."profiles";

create policy "profiles: editar propio"
  on "public"."profiles"
  for update
  to "authenticated"
  using ("id" = "auth"."uid"())
  with check (
    ("id" = "auth"."uid"())
    and ("role" = (select "p"."role"
                     from "public"."profiles" "p"
                    where "p"."id" = "auth"."uid"()))
    and ("is_blocked" = (select "p"."is_blocked"
                           from "public"."profiles" "p"
                          where "p"."id" = "auth"."uid"()))
    and ("is_active" = (select "p"."is_active"
                          from "public"."profiles" "p"
                         where "p"."id" = "auth"."uid"()))
  );

comment on policy "profiles: editar propio" on "public"."profiles" is
  'Cada usuario edita sus propios datos de perfil. role, is_blocked e '
  'is_active quedan fijados a su valor actual: se cambian solo por '
  'set_user_role() / set_user_blocked(), que son SECURITY DEFINER. Ver '
  '20260803140000.';

-- =============================================================================
-- ALCANCE: lo que esta migración NO toca, y por qué
--
--   · "profiles: owner editar" sigue sin WITH CHECK propio, así que un owner
--     conserva escritura total sobre cualquier fila, incluida la suya. No es
--     una escalada (el owner ya está arriba de todo), pero sí es la vía por la
--     que un owner puede desactivarse o desbloquearse a sí mismo. Cerrarlo
--     toca el invariante anti-bloqueo de §9.1 del plan RBAC y es una decisión
--     aparte.
--   · "profiles: insert trigger" (TO public WITH CHECK (true)) y
--     "profiles: anon leer (página /asesores)" quedan como están: los dos son
--     hallazgos de la Fase 0 con decisión de producto pendiente. Ver
--     docs/rbac/README.md.
--   · change_vehicle_state() sigue sin mirar is_blocked. Es una función en uso
--     diario y merece su propia migración con su propia verificación.
-- =============================================================================
