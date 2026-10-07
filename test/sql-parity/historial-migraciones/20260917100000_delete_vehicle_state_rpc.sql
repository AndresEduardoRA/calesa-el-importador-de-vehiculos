-- =============================================================================
-- 20260917100000 — `delete_vehicle_state`: borrado real de una fase sin uso
-- -----------------------------------------------------------------------------
-- /configuracion/flujos borra hoy documentos de tipo (jubilar) y transiciones,
-- pero una fase (`vehicle_states`) sólo se puede jubilar (`is_active = false`,
-- y ni eso: ver más abajo) o editar. Esta migración agrega el borrado REAL,
-- gateado a que la fase nunca se haya usado.
--
-- REGLA DE NEGOCIO: se borra sólo si las CUATRO se cumplen a la vez
--
--   1. 0 vehículos con `current_state_id = la fase` (está vacía ahora).
--   2. 0 vehículos con `auction_auto_state_id = la fase` (RESTRICT — ver abajo).
--   3. 0 filas en `vehicle_state_history` con `from_state_id` NI `to_state_id`
--      apuntando a la fase (nadie pasó por acá nunca).
--   4. La fase no es la inicial (`is_initial`).
--
-- Si falta cualquiera, no se borra: la función rechaza con 23514 y un mensaje
-- que nombra el motivo y el número concreto, para que la pantalla pueda
-- explicarlo sin adivinar. Transiciones (`vehicle_state_transitions`) y
-- requisitos (`vehicle_state_requirements`) SÍ se van en cascada (`ON DELETE
-- CASCADE` en las dos FK) — el llamador cuenta cuántos antes de confirmar,
-- leyendo `FlowStateVM.incoming/outgoing/requirements`, que ya existen.
--
-- POR QUÉ `vehicle_state_history` SE CHEQUEA DE LOS DOS LADOS
--
--   `getFlujosData()` sólo cuenta `to_state_id` (`historyCounts`, "vehículos
--   que la tienen en su historial") porque eso es lo que la pantalla necesita
--   mostrar. Pero una fase puede tener historial SOLO como `from_state_id` y
--   nunca como `to_state_id` — el caso típico es la fase inicial: el primer
--   movimiento de cada vehículo sale DESDE ahí (`from_state_id` = inicial) y
--   nadie vuelve a entrar, así que `to_state_id` da 0 aunque miles de
--   vehículos hayan pasado por ahí. Las dos FK
--   (`vehicle_state_history_from_state_id_fkey` /
--   `..._to_state_id_fkey`) son `NO ACTION`: si se chequeara sólo `to`, el
--   `DELETE` de abajo fallaría igual por la FK de `from`, pero con el error
--   crudo de Postgres en vez de un mensaje en castellano con el número. Por
--   eso `countHistoryByState()` (`queries/flujos.ts`) se corrigió en la misma
--   tanda para que `historyCounts` ya cuente los dos lados: la RPC y la
--   pantalla tienen que estar de acuerdo en qué historial bloquea.
--
-- `auction_auto_state_id`: "NADIE LA CUENTA HOY" (verificado antes de esta
-- migración) — es la única de las cuatro FK que no tenía ningún camino de
-- lectura en la app. Se agrega `countAutoAssignByState()` en la misma tanda
-- (mismo patrón head-only que `countVehiclesByState`) para que el diálogo
-- pueda nombrar el número antes de que la RPC lo rechace por RESTRICT.
--
-- `update_vehicle_state` GANA `p_is_active`
--
--   El rechazo de la regla de negocio siempre ofrece jubilar en su lugar
--   (`is_active = false`), pero esa columna NO tenía ningún camino de
--   escritura desde la app — ni el patch de `updateState` ni la RPC la
--   exponían (dejado así a propósito en `20260912110000`, que dice
--   textualmente: "no se agrega ese botón acá [...] para cuando exista un
--   botón"). Ese botón es este. Se extiende `update_vehicle_state` con un
--   octavo parámetro `p_is_active` (patch parcial: NULL = no tocar, mismo
--   contrato que el resto), en vez de una RPC nueva, porque jubilar una fase
--   es editarla — no amerita su propio verbo de auditoría (mismo argumento
--   que ya usa el enum para no separar "renombrar" de `state_updated`).
--   En Postgres una lista de argumentos distinta es una función DISTINTA: un
--   `CREATE OR REPLACE` con un parámetro más dejaría DOS funciones
--   (`update_vehicle_state/7` y `/8`) y las llamadas por nombre de
--   PostgREST quedarían ambiguas — es el mismo problema, y la misma
--   solución, que ya dejó documentado `20260907150000` cuando agregó
--   `p_expected_updated_at`: `DROP FUNCTION` de la firma vieja de 7
--   parámetros, `CREATE FUNCTION` con los 8, y los `GRANT` se reemiten
--   (el `DROP` se los lleva puestos).
--
-- POR QUÉ NO HAY VALOR DE ENUM NUEVO
--
--   `log_action` YA tiene `state_deleted` desde el squash del 2026-09-07
--   (`20260907123007_remote_schema.sql`), con su etiqueta en
--   `action-labels.ts` ('Estado eliminado') y ya listado en
--   `FLUJOS_ACTIONS` (`queries/flujos-audit.ts`) — todo cableado, pero sin
--   ningún emisor: `20260907140001` sólo estrenó los emisores de los otros
--   cuatro valores que trajo el squash. Ningún `ALTER TYPE` hace falta acá.
--
-- CASCADA: SE AUDITA ANTES DEL DELETE, con los conteos de lo que se va con
-- ella (`transitions_removed`, `requirements_removed`) — mismo orden que
-- `remove_vehicle_state_transition` (la fila no se puede leer después).
--
-- CANDADO DE FILA: `SELECT ... FOR UPDATE` sobre la fase antes de leer nada,
-- para que dos borrados simultáneos de la MISMA fase se serialicen en vez de
-- que el segundo borre 0 filas en silencio (mismo espíritu que el `FOR
-- UPDATE` de `reorder_vehicle_states`, a una sola fila acá).
--
-- GATE: `has_permission('logistics.state_config.write')` — la misma clave que
-- las otras cinco RPC de esta pantalla.
--
-- REVERSIÓN: DROP FUNCTION de `delete_vehicle_state`. `update_vehicle_state`
-- puede volver a su versión de 7 parámetros con otro CREATE OR REPLACE (el
-- octavo parámetro tiene DEFAULT, así que ningún llamador se rompe si se
-- revierte). Ninguna tabla ni policy cambia.
-- =============================================================================


-- ── update_vehicle_state: +p_is_active (patch parcial, NULL = no tocar) ─────
-- DROP + CREATE, no CREATE OR REPLACE: ver "update_vehicle_state GANA
-- p_is_active" en la cabecera — un parámetro más es una función distinta.
DROP FUNCTION IF EXISTS "public"."update_vehicle_state"(
  "uuid", "text", "text", boolean, boolean, integer,
  timestamp with time zone);

CREATE FUNCTION "public"."update_vehicle_state"(
  "p_id" "uuid",
  "p_name" "text" DEFAULT NULL::"text",
  "p_color" "text" DEFAULT NULL::"text",
  "p_is_initial" boolean DEFAULT NULL::boolean,
  "p_is_final" boolean DEFAULT NULL::boolean,
  "p_sort_order" integer DEFAULT NULL::integer,
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone,
  "p_is_active" boolean DEFAULT NULL::boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_name       text;
  v_color      text;
  v_is_initial boolean;
  v_is_final   boolean;
  v_sort_order integer;
  v_is_active  boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_states where id = p_id;
  if not found then
    raise exception 'El estado % no existe.', p_id using errcode = '23503';
  end if;

  -- Bloqueo optimista. 40001 = serialization_failure, que es lo que esto es:
  -- dos escrituras concurrentes sobre la misma fila y la segunda perdió.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = '40001';
  end if;

  -- El patch es parcial: NULL significa "no lo toques", no "ponelo en NULL".
  v_name       := coalesce(nullif(btrim(coalesce(p_name, '')), ''), v_old.name);
  v_color      := coalesce(nullif(btrim(coalesce(p_color, '')), ''), v_old.color);
  v_is_initial := coalesce(p_is_initial, v_old.is_initial);
  v_is_final   := coalesce(p_is_final, v_old.is_final);
  v_sort_order := coalesce(p_sort_order, v_old.sort_order);
  v_is_active  := coalesce(p_is_active, v_old.is_active);

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_color = v_old.color
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active then
    return;
  end if;

  update public.vehicle_states
     set name       = v_name,
         color      = v_color,
         is_initial = v_is_initial,
         is_final   = v_is_final,
         sort_order = v_sort_order,
         is_active  = v_is_active,
         updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'name', v_old.name, 'color', v_old.color,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'sort_order', v_old.sort_order, 'is_active', v_old.is_active),
     jsonb_build_object(
       'name', v_name, 'color', v_color,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'sort_order', v_sort_order, 'is_active', v_is_active));
end;
$$;

ALTER FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) IS 'Edita un vehicle_states (patch parcial: NULL = no tocar) y audita state_updated con old_data/new_data del mismo juego de claves. p_expected_updated_at es bloqueo optimista: si no coincide con updated_at lanza 40001 en vez de pisar el cambio de otra pestana. p_is_active es el "jubilar" que 20260912110000 dejo sin camino de escritura. No audita si nada cambio. Gate: has_permission(logistics.state_config.write).';

-- El DROP se lleva puestos los GRANT de la firma vieja: se reemiten para la
-- nueva, mismo reparto de siempre (authenticated + service_role).
REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) FROM "anon";

GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone, "p_is_active" boolean) TO "service_role";


-- ── Borrado real de una fase ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_vehicle_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_vehicle_count      integer;
  v_auto_assign_count  integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.vehicle_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_vehicle_count
    from public.vehicles where current_state_id = p_id;
  if v_vehicle_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) están en esta fase ahora mismo.',
      v_old.name, v_vehicle_count using errcode = '23514';
  end if;

  select count(*) into v_auto_assign_count
    from public.vehicles where auction_auto_state_id = p_id;
  if v_auto_assign_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) la usan como fase de autoclasificación de subasta.',
      v_old.name, v_auto_assign_count using errcode = '23514';
  end if;

  select count(*) into v_history_count
    from public.vehicle_state_history
   where from_state_id = p_id or to_state_id = p_id;
  if v_history_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) la tienen en su historial.',
      v_old.name, v_history_count using errcode = '23514';
  end if;

  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, todo vehículo nuevo entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.vehicle_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.vehicle_state_requirements
   where state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer
  -- (mismo orden que remove_vehicle_state_transition). Los conteos de lo que
  -- se va en cascada quedan en el jsonb porque después de esta transacción
  -- ya no hay ninguna fila de vehicle_state_transitions/_requirements que
  -- los cuente.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count));

  delete from public.vehicle_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") IS 'Borra de verdad un vehicle_states y audita state_deleted (valor de enum preexistente desde el squash, sin emisor hasta ahora). Sólo si: 0 vehiculos con current_state_id, 0 con auction_auto_state_id (RESTRICT), 0 filas de vehicle_state_history de cualquiera de los dos lados (from o to), y no es la fase inicial — si no, 23514 nombrando el motivo y el numero. Transiciones y requisitos se van en CASCADE (las FK ya lo hacen); sus conteos quedan en el jsonb de auditoria porque despues del delete ya no se pueden releer. FOR UPDATE sobre la fila antes de chequear nada, para serializar dos borrados simultaneos de la misma fase. Gate: has_permission(logistics.state_config.write).';


-- ── Grants ───────────────────────────────────────────────────────────────────
-- Mismo reparto que reorder_vehicle_states: REVOKE explícito de PUBLIC/anon
-- antes de los GRANT que sí queremos (una función nace con EXECUTE para
-- `anon` por `pg_default_acl` — ver docs/DECISIONES.md, "Buscador global
-- implementado").
REVOKE ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") FROM "anon";

GRANT ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") TO "service_role";
