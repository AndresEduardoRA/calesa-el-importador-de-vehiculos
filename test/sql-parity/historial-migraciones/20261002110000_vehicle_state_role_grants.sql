-- =============================================================================
-- 20261002110000 — Roles adicionales en el flujo de vehículos (base)
-- -----------------------------------------------------------------------------
-- A7 de docs/repuestos-y-flujos.md (§4.1, §4.2, §12), la parte de base: las
-- dos tablas puente de la Fase 6 del RBAC (docs/rbac/00-diseno-rbac.md §Fase 6)
-- en su porción aditiva, la RPC de concesión por fase, la de reglas por
-- transición, la precuenta en rbac_delete_role y la rama aditiva en
-- change_vehicle_state. El inspector por transición es A7b y no está acá.
--
-- QUÉ CAMBIA
--
--   Un rol RBAC aditivo (no-sistema) concedido en una fase o en una transición
--   habilita a quien lo tiene a mover vehículos por ahí, ADEMÁS de lo que ya
--   decide el enum `allowed_roles`. Nada se quita: el enum sigue mandando
--   sobre dueño/admin/asesor y la exención de owner/admin por get_my_role()
--   queda igual.
--
--   Precedencia, la misma de hoy: si la transición tiene lista propia
--   (`allowed_roles IS NOT NULL`), mandan SUS filas puente; si no, las de la
--   fase destino. Para el estado inicial (vehículo sin fase) manda la fase.
--
-- COMPORTAMIENTO PRESERVADO (lo fija
-- src/features/vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts
-- contra test/sql-parity/state-transition-matrix.pre-a7.json, y lo mide
-- `scripts/rbac-smoke.sh --check`, sección state_transition): con las dos
-- tablas puente vacías —que es como quedan en producción: esta migración NO
-- tiene backfill— la matriz (transición × rol) de change_vehicle_state() es
-- idéntica a la de antes, mensajes y SQLSTATE incluidos. La rama nueva sólo
-- se evalúa cuando el rechazo de siempre ya iba a salir, y con las tablas
-- vacías su `exists` es falso: sale el mismo
-- 'Tu rol no tiene permiso para esta transición' (P0001).
--
-- DECISIÓN — sólo roles no-sistema, por TRIGGER (§4.2). Los roles de sistema
-- se siguen configurando con el enum `allowed_roles`. Cuando llegue la Fase 6
-- completa, rellena los de sistema en ESTAS mismas tablas y levanta el
-- trigger: no quedan dos pares de tablas.
--
-- DECISIÓN — sin políticas de escritura. §5.1 anota
-- `rls:vehicle_state_allowed_roles(all)` para la clave
-- logistics.state_config.write; no se hace así: una política FOR ALL por la
-- clave dejaría insertar concesiones por PostgREST sin pasar por la regla de
-- dominancia (§4.5 del diseño RBAC), que es justamente lo que §4.2 exige
-- para escribirlas. Las tablas son de LECTURA abierta a `authenticated`
-- (como vehicle_states: la configuración no es secreta) y la única puerta de
-- escritura son las dos RPC de abajo, que además auditan. Mismo criterio que
-- las cuatro tablas del RBAC (roles, role_permissions, user_roles,
-- permissions), que tampoco tienen política de escritura.
--
-- DECISIÓN — dominancia sobre lo que CAMBIA. Agregar o quitar una concesión
-- exige rbac_role_is_dominated_by_me(role_id) para ese rol; los roles que ya
-- estaban y siguen no se re-chequean (si no, quien no domina a un rol ya
-- concedido no podría editar nada más en esa fase). El enum `allowed_roles`
-- de la transición NO pasa por dominancia: es la misma columna que la fase
-- ya expone en update_vehicle_state() sin ese chequeo, y sus únicos valores
-- con efecto son de sistema (owner/admin están exentos; `advisor` no tiene
-- permisos, así que lo domina cualquiera).
--
-- DECISIÓN — filas puente en una transición SIN lista propia: se rechazan. Si
-- `allowed_roles` es NULL manda la fase (precedencia de arriba), así que esas
-- filas no tendrían ningún efecto y la pantalla mentiría.
--
-- AUDITORÍA. set_vehicle_state_allowed_roles audita `state_updated` con
-- `extra_roles` (nombres) en old_data/new_data; set_vehicle_transition_roles
-- audita `transition_updated` (valor nuevo, 20261002100000) con
-- `allowed_roles` y `extra_roles`. Los dos sólo si algo cambió. Llevan
-- nombres y no sólo uuids por la misma razón que el resto del historial de
-- flujos: /actividad no hace joins.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- CAMBIO VISIBLE EN LA UI — VERIFICACIÓN DE SOLO LECTURA PARA PRODUCCIÓN
-- ─────────────────────────────────────────────────────────────────────────────
-- Esta migración no cambia lo que DECIDE la base. Lo que cambia es el espejo
-- de TypeScript (vehiculos/lib/state-targets.ts, mismo commit), que pasa a la
-- regla real: hasta acá miraba sólo `vehicle_states.allowed_roles` del
-- destino, ignoraba la lista de la transición y la exención de owner/admin, y
-- trataba '{}' como «cualquiera» cuando la base lo trata como «nadie salvo
-- owner/admin». Las fases creadas desde la pantalla después del 2026-09-22
-- (update_vehicle_state() admite `allowed_roles` en el patch, y
-- add_vehicle_state_transition() crea transiciones con `allowed_roles` NULL,
-- que heredan de la fase) pueden tener listas distintas del seed, incluido
-- '{}'. Esta consulta lista, para la base donde se corra, qué pares
-- (arista, rol de sistema) cambian de visibilidad en «Cambiar estado». No
-- escribe nada; corre igual antes o después de aplicar (no lee las tablas
-- nuevas: en producción nacen vacías).
--
--   with sistema(rol) as (
--     select unnest(array['owner', 'admin', 'advisor']::user_role[])
--   ),
--   aristas as (
--     select fs.name as origen, ts.name as destino, ts.is_active,
--            ts.allowed_roles                           as lista_fase,
--            coalesce(t.allowed_roles, ts.allowed_roles) as lista_efectiva
--       from vehicle_state_transitions t
--       join vehicle_states fs on fs.id = t.from_state_id
--       join vehicle_states ts on ts.id = t.to_state_id
--     union all
--     select '(inicial)', s.name, s.is_active, s.allowed_roles, s.allowed_roles
--       from vehicle_states s
--      where s.is_initial
--   )
--   select a.origen, a.destino, r.rol,
--          case when x.ui_nueva then 'empieza a verlo' else 'deja de verlo' end as cambio,
--          a.lista_fase, a.lista_efectiva
--     from aristas a
--    cross join sistema r
--    cross join lateral (
--      select a.is_active and (cardinality(a.lista_fase) = 0 or r.rol = any(a.lista_fase))
--               as ui_vieja,
--             a.is_active and (r.rol in ('owner', 'admin') or r.rol = any(a.lista_efectiva))
--               as ui_nueva
--    ) x
--    where x.ui_vieja <> x.ui_nueva
--    order by r.rol, a.origen, a.destino;
--
--   Contra el seed local devuelve 14 filas: 13 de `advisor` que DEJAN de ver
--   un destino que el RPC ya les rechazaba —9 porque la fase destino tiene
--   allowed_roles = '{}' y 4 porque la transición trae su propia lista
--   {owner,admin} aunque la fase incluya al asesor (las tres que entran a
--   «En patio» y «Pago parcial → Reservado»)— y 1 de `admin` que EMPIEZA a
--   ver un destino que el RPC ya le aceptaba («En proceso de entrega →
--   Entregado», fase y transición {owner}: el admin está exento). Son los
--   mismos 14 casos que src/features/vehiculos/lib/state-targets.baseline.
--   test.ts encontraba en el espejo viejo. Ver docs/DECISIONES.md (A7).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Las dos tablas puente (nombres de la Fase 6)
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."vehicle_state_allowed_roles" (
  "state_id"   "uuid" NOT NULL,
  "role_id"    "uuid" NOT NULL,
  "created_by" "uuid",
  "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
  CONSTRAINT "vehicle_state_allowed_roles_pkey" PRIMARY KEY ("state_id", "role_id"),
  CONSTRAINT "vehicle_state_allowed_roles_state_id_fkey"
    FOREIGN KEY ("state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE CASCADE,
  CONSTRAINT "vehicle_state_allowed_roles_role_id_fkey"
    FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE RESTRICT,
  CONSTRAINT "vehicle_state_allowed_roles_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL
);

ALTER TABLE "public"."vehicle_state_allowed_roles" OWNER TO "postgres";

CREATE INDEX "vehicle_state_allowed_roles_role_id_idx"
  ON "public"."vehicle_state_allowed_roles" USING "btree" ("role_id");

COMMENT ON TABLE "public"."vehicle_state_allowed_roles" IS
  'Roles RBAC adicionales que pueden mover un vehículo HASTA esta fase, además del enum vehicle_states.allowed_roles. Manda sólo cuando la transición de entrada no tiene lista propia (allowed_roles NULL) o el vehículo no tiene fase (estado inicial). Hoy sólo roles no-sistema (trigger trg_vehicle_state_allowed_roles_not_system); la Fase 6 del RBAC rellena los de sistema en esta misma tabla. role_id ON DELETE RESTRICT: rbac_delete_role cuenta antes. Escritura sólo por set_vehicle_state_allowed_roles() (dominancia + auditoría). docs/repuestos-y-flujos.md §4.2.';

CREATE TABLE "public"."vehicle_state_transition_allowed_roles" (
  "transition_id" "uuid" NOT NULL,
  "role_id"       "uuid" NOT NULL,
  "created_by"    "uuid",
  "created_at"    timestamp with time zone DEFAULT "now"() NOT NULL,
  CONSTRAINT "vehicle_state_transition_allowed_roles_pkey" PRIMARY KEY ("transition_id", "role_id"),
  CONSTRAINT "vehicle_state_transition_allowed_roles_transition_id_fkey"
    FOREIGN KEY ("transition_id") REFERENCES "public"."vehicle_state_transitions"("id") ON DELETE CASCADE,
  CONSTRAINT "vehicle_state_transition_allowed_roles_role_id_fkey"
    FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE RESTRICT,
  CONSTRAINT "vehicle_state_transition_allowed_roles_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL
);

ALTER TABLE "public"."vehicle_state_transition_allowed_roles" OWNER TO "postgres";

CREATE INDEX "vehicle_state_transition_allowed_roles_role_id_idx"
  ON "public"."vehicle_state_transition_allowed_roles" USING "btree" ("role_id");

COMMENT ON TABLE "public"."vehicle_state_transition_allowed_roles" IS
  'Roles RBAC adicionales que pueden mover un vehículo por ESTA transición, además del enum vehicle_state_transitions.allowed_roles. Sólo tienen efecto si la transición tiene lista propia (allowed_roles no NULL); set_vehicle_transition_roles() rechaza filas sin ella. Hoy sólo roles no-sistema (trigger trg_vehicle_state_transition_allowed_roles_not_system). role_id ON DELETE RESTRICT: rbac_delete_role cuenta antes. Escritura sólo por set_vehicle_transition_roles() (dominancia + auditoría). docs/repuestos-y-flujos.md §4.2.';

-- -----------------------------------------------------------------------------
-- 2. Sólo roles no-sistema (trigger, §4.2)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_role public.roles;
begin
  select * into v_role from public.roles where id = new.role_id;
  -- Rol inexistente: que lo diga la FK (23503), no este trigger.
  if found and v_role.is_system then
    raise exception 'El rol de sistema «%» no se concede como rol adicional: dueño, administrador y asesor se configuran con los roles permitidos de la fase o de la transición.', v_role.name
      using errcode = '23514',
            hint = 'Las tablas puente de la Fase 6 del RBAC aceptan por ahora sólo roles no-sistema (docs/repuestos-y-flujos.md §4.2).';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() IS
  'Trigger de vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles: rechaza un rol de sistema (roles.is_system) con 23514. Es la restricción de la porción aditiva de la Fase 6 (docs/repuestos-y-flujos.md §4.2): la Fase 6 completa la levanta y rellena los de sistema en las mismas tablas.';

REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() FROM "anon";
GRANT ALL ON FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"() TO "service_role";

CREATE TRIGGER "trg_vehicle_state_allowed_roles_not_system"
  BEFORE INSERT OR UPDATE OF "role_id" ON "public"."vehicle_state_allowed_roles"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"();

CREATE TRIGGER "trg_vehicle_state_transition_allowed_roles_not_system"
  BEFORE INSERT OR UPDATE OF "role_id" ON "public"."vehicle_state_transition_allowed_roles"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_vehicle_state_role_grant_not_system"();

-- -----------------------------------------------------------------------------
-- 3. RLS: lectura abierta, sin escritura directa (ver DECISIÓN en la cabecera)
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."vehicle_state_allowed_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."vehicle_state_transition_allowed_roles" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_state_allowed_roles: leer" ON "public"."vehicle_state_allowed_roles"
  FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "vehicle_state_transition_allowed_roles: leer" ON "public"."vehicle_state_transition_allowed_roles"
  FOR SELECT TO "authenticated" USING (true);

-- El default-ACL de public le da ALL a anon y a authenticated en toda tabla
-- nueva; REVOKE … FROM PUBLIC no alcanza (docs/PLAN.md, 20261001170000).
REVOKE ALL ON TABLE "public"."vehicle_state_allowed_roles" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."vehicle_state_allowed_roles" FROM "anon";
REVOKE ALL ON TABLE "public"."vehicle_state_allowed_roles" FROM "authenticated";
GRANT SELECT ON TABLE "public"."vehicle_state_allowed_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_allowed_roles" TO "service_role";

REVOKE ALL ON TABLE "public"."vehicle_state_transition_allowed_roles" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."vehicle_state_transition_allowed_roles" FROM "anon";
REVOKE ALL ON TABLE "public"."vehicle_state_transition_allowed_roles" FROM "authenticated";
GRANT SELECT ON TABLE "public"."vehicle_state_transition_allowed_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_transition_allowed_roles" TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. set_vehicle_state_allowed_roles(): la concesión por fase
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_vehicle_state_allowed_roles"(
  "p_state_id" "uuid",
  "p_role_ids" "uuid"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state    public.vehicle_states;
  v_new      uuid[];
  v_old      uuid[];
  v_role     public.roles;
  v_missing  uuid;
  v_old_names jsonb;
  v_new_names jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar el flujo de vehículos.'
      using errcode = '42501';
  end if;

  select * into v_state from public.vehicle_states where id = p_state_id for update;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select coalesce(array_agg(distinct r order by r), array[]::uuid[])
    into v_new
    from unnest(coalesce(p_role_ids, array[]::uuid[])) r
   where r is not null;

  select r into v_missing
    from unnest(v_new) r
   where not exists (select 1 from public.roles x where x.id = r)
   limit 1;
  if v_missing is not null then
    raise exception 'El rol % no existe.', v_missing using errcode = '23503';
  end if;

  select coalesce(array_agg(g.role_id order by g.role_id), array[]::uuid[])
    into v_old
    from public.vehicle_state_allowed_roles g
   where g.state_id = p_state_id;

  if v_old @> v_new and v_new @> v_old then
    return;  -- idempotente: nada cambia, nada se audita
  end if;

  -- Dominancia (§4.5 del diseño RBAC) sobre lo que cambia, ANTES de escribir.
  for v_role in
    select * from public.roles x
     where x.id = any(v_new) and not x.id = any(v_old)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés darle a «%» poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_state.name,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  for v_role in
    select * from public.roles x
     where x.id = any(v_old) and not x.id = any(v_new)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés quitarle a «%» el poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_state.name,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_old_names from public.roles x where x.id = any(v_old);

  delete from public.vehicle_state_allowed_roles g
   where g.state_id = p_state_id and not g.role_id = any(v_new);

  -- Un rol de sistema lo rechaza el trigger (23514), no esta función.
  insert into public.vehicle_state_allowed_roles (state_id, role_id, created_by)
  select p_state_id, r, auth.uid()
    from unnest(v_new) r
   where not r = any(v_old);

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_new_names from public.roles x where x.id = any(v_new);

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('state_updated', auth.uid(), 'vehicle_states', p_state_id,
          jsonb_build_object('name', v_state.name, 'extra_roles', v_old_names),
          jsonb_build_object('name', v_state.name, 'extra_roles', v_new_names));
end;
$$;

ALTER FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) IS
  'Reemplaza COMPLETO el conjunto de roles adicionales (no-sistema) que pueden mover un vehículo hasta esta fase cuando la transición de entrada no tiene lista propia. Gate: logistics.state_config.write. Dominancia (rbac_role_is_dominated_by_me) sobre cada rol que se agrega o se quita, 42501 con las claves que faltan. Un rol de sistema lo rechaza el trigger (23514). Idempotente: sin cambios no escribe ni audita; con cambios audita state_updated con extra_roles (nombres). docs/repuestos-y-flujos.md §4.2 (A7).';

REVOKE ALL ON FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_vehicle_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. set_vehicle_transition_roles(): la regla de una transición
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_vehicle_transition_roles"(
  "p_id" "uuid",
  "p_allowed_roles" "public"."user_role"[],
  "p_role_ids" "uuid"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_tr        public.vehicle_state_transitions;
  v_label     text;
  v_from_name text;
  v_to_name   text;
  v_enum_new  public.user_role[];
  v_enum_same boolean;
  v_new       uuid[];
  v_old       uuid[];
  v_role      public.roles;
  v_missing   uuid;
  v_old_names jsonb;
  v_new_names jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar el flujo de vehículos.'
      using errcode = '42501';
  end if;

  select * into v_tr from public.vehicle_state_transitions where id = p_id for update;
  if not found then
    raise exception 'La transición % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_from_name from public.vehicle_states where id = v_tr.from_state_id;
  select name into v_to_name   from public.vehicle_states where id = v_tr.to_state_id;
  v_label := coalesce(v_from_name, '?') || ' → ' || coalesce(v_to_name, '?');

  -- NULL = «usar la regla de la fase». Si no, sin duplicados y en el orden
  -- del enum (owner, admin, advisor), que es como está escrito el seed.
  if p_allowed_roles is null then
    v_enum_new := null;
  else
    select coalesce(array_agg(distinct r order by r), array[]::public.user_role[])
      into v_enum_new
      from unnest(p_allowed_roles) r
     where r is not null;
  end if;

  select coalesce(array_agg(distinct r order by r), array[]::uuid[])
    into v_new
    from unnest(coalesce(p_role_ids, array[]::uuid[])) r
   where r is not null;

  if v_enum_new is null and cardinality(v_new) > 0 then
    raise exception 'La transición «%» usa la regla de la fase: para darle roles adicionales propios, primero tiene que tener su propia lista de roles permitidos.', v_label
      using errcode = '22023',
            hint = 'Sin lista propia (allowed_roles NULL) mandan los roles adicionales de la fase destino; filas en la transición no tendrían efecto.';
  end if;

  select r into v_missing
    from unnest(v_new) r
   where not exists (select 1 from public.roles x where x.id = r)
   limit 1;
  if v_missing is not null then
    raise exception 'El rol % no existe.', v_missing using errcode = '23503';
  end if;

  select coalesce(array_agg(g.role_id order by g.role_id), array[]::uuid[])
    into v_old
    from public.vehicle_state_transition_allowed_roles g
   where g.transition_id = p_id;

  -- Mismo CONJUNTO (no misma escritura) = sin cambio.
  v_enum_same := (v_tr.allowed_roles is null and v_enum_new is null)
              or (v_tr.allowed_roles is not null and v_enum_new is not null
                  and v_tr.allowed_roles @> v_enum_new and v_enum_new @> v_tr.allowed_roles);

  if v_enum_same and v_old @> v_new and v_new @> v_old then
    return;  -- idempotente: nada cambia, nada se audita
  end if;

  -- Dominancia (§4.5 del diseño RBAC) sobre las concesiones que cambian,
  -- ANTES de escribir. El enum no pasa por acá (ver cabecera).
  for v_role in
    select * from public.roles x
     where x.id = any(v_new) and not x.id = any(v_old)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés darle a «%» poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_label,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  for v_role in
    select * from public.roles x
     where x.id = any(v_old) and not x.id = any(v_new)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés quitarle a «%» el poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_label,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_old_names from public.roles x where x.id = any(v_old);

  if not v_enum_same then
    update public.vehicle_state_transitions
       set allowed_roles = v_enum_new
     where id = p_id;
  end if;

  delete from public.vehicle_state_transition_allowed_roles g
   where g.transition_id = p_id and not g.role_id = any(v_new);

  -- Un rol de sistema lo rechaza el trigger (23514), no esta función.
  insert into public.vehicle_state_transition_allowed_roles (transition_id, role_id, created_by)
  select p_id, r, auth.uid()
    from unnest(v_new) r
   where not r = any(v_old);

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_new_names from public.roles x where x.id = any(v_new);

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('transition_updated', auth.uid(), 'vehicle_state_transitions', p_id,
          jsonb_build_object(
            'name', v_label,
            'from_state_id', v_tr.from_state_id, 'to_state_id', v_tr.to_state_id,
            'from_name', v_from_name, 'to_name', v_to_name,
            'allowed_roles', to_jsonb(v_tr.allowed_roles),
            'extra_roles', v_old_names),
          jsonb_build_object(
            'name', v_label,
            'from_state_id', v_tr.from_state_id, 'to_state_id', v_tr.to_state_id,
            'from_name', v_from_name, 'to_name', v_to_name,
            'allowed_roles', to_jsonb(v_enum_new),
            'extra_roles', v_new_names));
end;
$$;

ALTER FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) IS
  'Fija la regla de una transición: su lista propia de roles de sistema (allowed_roles; NULL = usar la regla de la fase destino) y sus roles adicionales (no-sistema). Con allowed_roles NULL no admite roles adicionales (22023): no tendrían efecto. Gate: logistics.state_config.write. Dominancia (rbac_role_is_dominated_by_me) sobre cada rol adicional que se agrega o se quita, 42501 con las claves que faltan; el enum no pasa por dominancia (misma columna que update_vehicle_state expone en la fase). Un rol de sistema como adicional lo rechaza el trigger (23514). Idempotente por conjunto; con cambios audita transition_updated. docs/repuestos-y-flujos.md §4.2 (A7).';

REVOKE ALL ON FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_vehicle_transition_roles"("p_id" "uuid", "p_allowed_roles" "public"."user_role"[], "p_role_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. rbac_delete_role(): precuenta de concesiones
-- -----------------------------------------------------------------------------
-- Cuerpo de 20260907123007_remote_schema.sql:4707 (nunca redefinido desde
-- entonces), con UN bloque nuevo después del de usuarios asignados. Sin él,
-- borrar un rol concedido en el flujo saldría con el 23503 crudo de la FK
-- (ON DELETE RESTRICT), que no dice dónde está concedido ni qué hacer.

CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old    record;
  v_keys   text[];
  v_users  bigint;
  v_grants text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_old from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  if v_old."is_system" then
    raise exception
      'El rol de sistema "%" no se puede borrar (§4.3): 11 funciones de fan-out de notificaciones nombran su key literalmente y dejarían de notificar en silencio.',
      v_old."key"
      using hint = 'Sí se le pueden quitar permisos y cambiar el nombre visible.';
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('borrar el rol "%s"', v_old."name"));

  select count(*) into v_users from public.user_roles ur where ur."role_id" = "p_role_id";
  if v_users > 0 then
    raise exception
      'El rol "%" está asignado a % persona(s): quitáselo a todas antes de borrarlo.',
      v_old."name", v_users
      using hint = 'user_roles.role_id es ON DELETE RESTRICT a propósito: borrar un rol asignado dejaría gente sin las capacidades que hoy usa, sin aviso.';
  end if;

  -- A7 (docs/repuestos-y-flujos.md §4.2): las dos tablas puente del flujo de
  -- vehículos también son ON DELETE RESTRICT. Se nombra cada fase y
  -- transición para que el mensaje diga dónde quitarlo.
  select string_agg(s.lugar, ', ' order by s.lugar)
    into v_grants
    from (
      select vs."name" as lugar
        from public.vehicle_state_allowed_roles g
        join public.vehicle_states vs on vs."id" = g."state_id"
       where g."role_id" = "p_role_id"
      union all
      select fs."name" || ' → ' || ts."name"
        from public.vehicle_state_transition_allowed_roles g
        join public.vehicle_state_transitions t on t."id" = g."transition_id"
        join public.vehicle_states fs on fs."id" = t."from_state_id"
        join public.vehicle_states ts on ts."id" = t."to_state_id"
       where g."role_id" = "p_role_id"
    ) s;
  if v_grants is not null then
    raise exception
      'El rol "%" puede mover vehículos en el flujo (%): quitale esas concesiones antes de borrarlo.',
      v_old."name", v_grants
      using hint = 'vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles referencian el rol con ON DELETE RESTRICT a propósito: borrarlo le quitaría en silencio a quien lo tiene el poder de avance que hoy usa.';
  end if;

  -- old_data lleva el rol ENTERO más su lista de permisos: es lo que hace
  -- reconstruible la operación desde audit_logs (§9.4 ③).
  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data")
  values ('role_deleted', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_old."key", 'name', v_old."name",
                             'description', v_old."description", 'color', v_old."color",
                             'sort_order', v_old."sort_order", 'is_system', v_old."is_system",
                             'permissions', to_jsonb(v_keys)));

  delete from public.roles r where r."id" = "p_role_id";
end;
$$;

ALTER FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") IS 'Borra un rol aditivo. Gate: rbac.role.write. Dominancia (§4.5) + no is_system + sin usuarios asignados + sin concesiones en el flujo de vehículos.

Los roles de sistema no se borran (§4.3): 11 funciones de fan-out nombran sus literales y borrarlos deja de notificar EN SILENCIO. rbac_roles_guard() lo impide igual; acá se anticipa con el motivo.

Un rol asignado no se borra (user_roles.role_id es ON DELETE RESTRICT): se cuenta antes para decir a cuántas personas, en vez de dejar salir un 23503 sin contexto. Lo mismo, desde A7 (docs/repuestos-y-flujos.md §4.2), con las concesiones de vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles: el mensaje nombra cada fase y transición. Sus role_permissions sí se van por cascada.

Audita role_deleted con el rol completo y su lista de permisos: es lo que hace reconstruible el estado anterior (§9.4 ③).';

-- -----------------------------------------------------------------------------
-- 7. change_vehicle_state(): rama aditiva (misma firma)
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261001160000 (A5b) sin una letra cambiada salvo el gate de rol
-- y la variable que recuerda de dónde sale la regla.

CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
  v_missing_docs   text;
  v_missing_fields text;
  v_grants_from_transition boolean := false;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if v_vehicle.current_state_id is not null then
    select * into v_transition
      from public.vehicle_state_transitions
      where from_state_id = v_vehicle.current_state_id and to_state_id = p_to_state_id;
    if not found then
      raise exception 'Transición no permitida entre esos estados';
    end if;
    v_allowed_roles := coalesce(v_transition.allowed_roles, v_dest.allowed_roles);
    v_grants_from_transition := v_transition.allowed_roles is not null;
  else
    if not v_dest.is_initial then
      raise exception 'Este estado no puede ser el estado inicial del vehículo';
    end if;
    v_allowed_roles := v_dest.allowed_roles;
  end if;

  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles.
  -- A7 (docs/repuestos-y-flujos.md §4.2): o tener un rol adicional concedido
  -- donde manda la regla — en la transición si tiene lista propia, si no en
  -- la fase destino (el mismo `coalesce` de arriba, ahora para las tablas
  -- puente). Los roles son los REALES de auth.uid(): la perspectiva es
  -- simulación de UI y no llega a la base. Con las dos tablas vacías (así
  -- nacen en producción) el `exists` es falso y el rechazo es el de siempre.
  if v_caller_role not in ('owner', 'admin') then
    if not (v_caller_role = any(v_allowed_roles)) then
      if not exists (
        select 1
          from public.user_roles ur
         where ur.user_id = auth.uid()
           and case
                 when v_grants_from_transition then exists (
                   select 1 from public.vehicle_state_transition_allowed_roles g
                    where g.transition_id = v_transition.id and g.role_id = ur.role_id)
                 else exists (
                   select 1 from public.vehicle_state_allowed_roles g
                    where g.state_id = p_to_state_id and g.role_id = ur.role_id)
               end
      ) then
        raise exception 'Tu rol no tiene permiso para esta transición';
      end if;
    end if;
  end if;

  -- Requisitos bloqueantes del estado destino: documentos (cantidad y
  -- formato) y datos (A5b, docs/repuestos-y-flujos.md §2.2). Sólo al ENTRAR
  -- a la fase destino — rechazar un documento o vaciar un dato después no
  -- hace retroceder a nadie, igual que siempre.
  --
  -- doc_reqs cuenta, por requisito, los vehicle_documents aprobados y vivos
  -- cuyo mime_type matchea `allowed_mime_types` (NULL en la columna O en el
  -- requisito = cuenta igual — ver DECISIÓN de mime_type NULL en la cabecera
  -- de esta migración). Para un requisito de la forma de hoy (min_files = 1,
  -- max_files NULL, allowed_mime_types NULL) el CASE de abajo da siempre ''
  -- y el WHERE se reduce a «n_matching < 1», exactamente el `not exists` que
  -- change_vehicle_state usaba antes de A5b — el mensaje para ese caso queda
  -- byte a byte igual.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (req.allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
      left join public.vehicle_documents vd
             on vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Prioridad cuando varias faltas aplican a la vez: tope
             -- excedido primero (es el único caso donde SUBIR más empeora
             -- las cosas), después formato (la causa más probable de un
             -- conteo en cero), después cantidad.
             when max_files is not null and n_matching > max_files
               then format(' (hay %s, máx. %s)', n_matching, max_files)
             when allowed_mime_types is not null
               then format(' (sólo %s)', array_to_string(allowed_mime_types, '/'))
             when min_files > 1
               then format(' (%s de %s)', n_matching, min_files)
             else ''
           end,
           ', ' order by doc_name
         )
    into v_missing_docs
    from doc_reqs
   where n_matching < min_files or (max_files is not null and n_matching > max_files);

  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.vehicle_state_requirements req
    join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._vehicle_field_is_set(p_vehicle_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;

  insert into public.vehicle_state_history
    (vehicle_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'vehicle_state_changed', auth.uid(), 'vehicles', p_vehicle_id,
    jsonb_build_object('state_id', v_vehicle.current_state_id),
    jsonb_build_object('state_id', p_to_state_id, 'note', p_note)
  );

  perform public.notify_vehicle_state_change(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id);
end;
$$;

ALTER FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS
  'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. Con las tablas puente vacías la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7).';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. Catálogo: dónde se hace cumplir logistics.state_config.write
-- -----------------------------------------------------------------------------
-- Metadatos de la fila de `permissions` (mismo tipo de UPDATE que 20260912110000
-- y A1). Idempotente: no agrega dos veces.

UPDATE public.permissions
   SET enforced_at = enforced_at || ', fn:set_vehicle_state_allowed_roles, fn:set_vehicle_transition_roles'
 WHERE key = 'logistics.state_config.write'
   AND position('fn:set_vehicle_transition_roles' in enforced_at) = 0;

COMMIT;
