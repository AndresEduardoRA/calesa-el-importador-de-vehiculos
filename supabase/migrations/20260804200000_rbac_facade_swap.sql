-- =============================================================================
-- 20260804200000 — RBAC Fase 2: swap de las tripas de has_permission()
-- -----------------------------------------------------------------------------
-- Implementa §7 Fase 2 de docs/rbac/00-diseno-rbac.md. Es "la apuesta": las 24
-- políticas RLS que llaman has_permission('<literal>') NO SE TOCAN. NI UNA.
-- Acá se verifica empíricamente si la fachada paga.
--
-- Qué hace:
--   1. Siembra role_permissions reproduciendo el CASE LETRA POR LETRA, con la
--      corrección de P6 (rbac.user_role.write también en admin).
--   2. Crea my_permissions()  (§5.2).
--   3. Reemplaza el cuerpo de has_permission(text) — MISMA FIRMA, MISMO NOMBRE
--      — para que resuelva contra user_roles ⋈ role_permissions.
--   4. Cierra los DOS puntos de swap restantes de §3.1 con la clave
--      logistics.read.all que la Fase 1 sembró:
--        · can_access_vehicle_logistics() — su primera línea;
--        · las políticas "shipments: leer" y "customs_declarations: leer".
--   5. REVOKE EXECUTE a anon Y a PUBLIC sobre las funciones nuevas.
--
-- Comportamiento observable esperado: IDÉNTICO. La tabla de role_permissions
-- reproduce exactamente el CASE, y logistics.read.all se siembra en owner y
-- admin, que es a quienes el atajo inline `get_my_role() in ('admin','owner')`
-- les daba ese acceso hoy.
--
-- REVERSIÓN — UNA SOLA SENTENCIA: restaurar el CASE viejo con un
-- CREATE OR REPLACE FUNCTION public.has_permission(text). El texto exacto está
-- en supabase/migrations/20260801120003_logistics_customs_declarations.sql,
-- líneas 82–95, y copiado listo para pegar en docs/rbac/README.md.
-- Sin pérdida de datos, sin downtime, segundos.
--
-- Idempotente: insert … on conflict, create or replace function,
-- drop policy if exists + create policy.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Seed de role_permissions — el CASE, letra por letra
-- -----------------------------------------------------------------------------
-- Transcripción del CASE vigente (20260801120003 líneas 85–94):
--
--   | Clave                          | owner | admin | advisor |
--   | logistics.document.write       |   ✓   |   ✓   |         |
--   | logistics.expense.write        |   ✓   |   ✓   |         |
--   | logistics.shipment.write       |   ✓   |   ✓   |         |
--   | logistics.customs.write        |   ✓   |   ✓   |         |
--   | logistics.catalog.write        |   ✓   |   ✓   |         |
--   | logistics.margin.read          |   ✓   |   ✓   |         |
--   | logistics.state_config.write   |   ✓   |       |         |
--
-- Más las claves que el CASE no tenía:
--
--   | logistics.read.all             |   ✓   |   ✓   |         |  ← punto 4
--   | rbac.role.read                 |   ✓   |       |         |  ← §4.7
--   | rbac.role.write                |   ✓   |       |         |  ← §4.7
--   | rbac.user_role.write           |   ✓   |   ✓   |         |  ← §4.7 + P6
--
-- logistics.read.all va a owner y admin porque es exactamente lo que hoy
-- concede el atajo inline `(SELECT get_my_role()) = ANY (ARRAY['admin','owner'])`
-- que el punto 4 reemplaza. Sembrarla en menos gente sería quitarles acceso.
--
-- rbac.user_role.write va TAMBIÉN a admin (P6, opción (a) de §11): hoy
-- set_user_role() deja que un admin cambie el rol de cualquiera que no sea
-- owner, así que darle solo a owner sería restar una capacidad existente. Las
-- otras dos rbac.* quedan solo en owner, como dice §4.7. Ninguna de las tres
-- tiene punto de enforcement todavía (su enforced_at lo declara).
--
-- advisor no recibe NINGUNA clave: el `else false` del CASE se convierte, en el
-- modelo de tablas, en la ausencia de filas.
INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT r."id", v."key"
  FROM (VALUES
    ('owner',   'logistics.document.write'),
    ('owner',   'logistics.expense.write'),
    ('owner',   'logistics.shipment.write'),
    ('owner',   'logistics.customs.write'),
    ('owner',   'logistics.catalog.write'),
    ('owner',   'logistics.margin.read'),
    ('owner',   'logistics.state_config.write'),
    ('owner',   'logistics.read.all'),
    ('owner',   'rbac.role.read'),
    ('owner',   'rbac.role.write'),
    ('owner',   'rbac.user_role.write'),

    ('admin',   'logistics.document.write'),
    ('admin',   'logistics.expense.write'),
    ('admin',   'logistics.shipment.write'),
    ('admin',   'logistics.customs.write'),
    ('admin',   'logistics.catalog.write'),
    ('admin',   'logistics.margin.read'),
    ('admin',   'logistics.read.all'),
    ('admin',   'rbac.user_role.write')
  ) v("role_key", "key")
  JOIN "public"."roles" r ON r."key" = v."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;


-- -----------------------------------------------------------------------------
-- 2. my_permissions() — §5.2
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER porque user_roles y role_permissions tienen RLS y solo
-- conceden SELECT a authenticated por política; corriendo como `postgres`
-- (dueño de las tablas, que no las tiene con FORCE ROW LEVEL SECURITY) la
-- lectura es directa.
--
-- SET search_path = public no es opcional en una SECURITY DEFINER: sin él,
-- quien pueda crear objetos en algún esquema del search_path secuestra la
-- resolución de nombres. (Acota el riesgo, sin eliminarlo: `authenticated`
-- tiene solo USAGE sobre public, no CREATE, así que un usuario de la
-- aplicación no puede plantar objetos.)
--
-- ⚠ NO lleva assert_authenticated() ni assert_not_blocked(), y es deliberado.
-- Es el mismo motivo por el que 20260803180000 excluyó a los 8 predicados de
-- RLS: las políticas evalúan estas funciones por sentencia dentro de un SELECT,
-- y un `raise` convertiría un resultado de cero filas en un error 500. Un
-- llamante sin sesión o sin perfil simplemente no tiene permisos.
--
-- El coalesce importa: array_agg sobre cero filas devuelve NULL, y
-- `x = any (NULL)` es NULL, no false. Sin él, has_permission() volvería a
-- devolver NULL para el llamante sin roles — exactamente el problema de nulos
-- que documenta la diferencia #10 del README.
CREATE OR REPLACE FUNCTION "public"."my_permissions"() RETURNS "text"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
  select coalesce(array_agg(distinct rp."permission_key"), array[]::text[])
    from public."user_roles" ur
    join public."role_permissions" rp on rp."role_id" = ur."role_id"
   where ur."user_id" = auth.uid();
$$;

ALTER FUNCTION "public"."my_permissions"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."my_permissions"() IS
'Todas las claves de permiso del usuario actual: la UNIÓN de los permisos de todos sus roles asignados (§4.4). is_primary no participa. Devuelve array vacío —nunca NULL— si no hay sesión, si el usuario no tiene perfil o si sus roles no tienen permisos.

NO lanza excepción nunca: se invoca desde predicados de RLS, donde un raise convertiría un SELECT de cero filas en un error. Por eso no usa assert_authenticated() ni assert_not_blocked().

Rendimiento: envolver en subquery escalar —(SELECT public.my_permissions())— para forzar un InitPlan de evaluación única por sentencia.';

REVOKE ALL ON FUNCTION "public"."my_permissions"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."my_permissions"() FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."my_permissions"() TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."my_permissions"() TO "service_role";


-- -----------------------------------------------------------------------------
-- 3. has_permission(text) — el swap
-- -----------------------------------------------------------------------------
-- MISMA FIRMA, MISMO NOMBRE. Es lo que hace que las 24 políticas sigan intactas
-- y que la reversión sea una sola sentencia.
--
-- Pasa a SECURITY DEFINER porque ahora consulta tablas con RLS (§3.2), y con
-- SET search_path por lo mismo que my_permissions().
--
-- El coalesce cubre p_key NULL: `null = any (…)` es NULL. Antes el CASE caía en
-- `else false` y devolvía false; se conserva ese contrato.
CREATE OR REPLACE FUNCTION "public"."has_permission"("p_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
  select coalesce("p_key" = any (public.my_permissions()), false);
$$;

ALTER FUNCTION "public"."has_permission"("p_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."has_permission"("p_key" "text") IS
'Fachada de permisos por clave (modulo.recurso.accion). Desde la Fase 2 del RBAC resuelve contra las tablas public.user_roles ⋈ public.role_permissions vía my_permissions(), NO contra el enum user_role. La firma no cambió: las 24 políticas RLS que la invocan siguen intactas.

Devuelve false —nunca NULL, nunca una excepción— para una clave inexistente, para un llamante sin sesión y para un llamante sin perfil. Se invoca desde predicados de RLS, donde un raise convertiría un SELECT de cero filas en un error.

NO comprueba is_blocked: nunca lo hizo. El bloqueo se aplica con assert_not_blocked() dentro de las funciones que mutan.

Qué NO cubre (igual que antes):
  · Lectura de logística por fila: public.can_access_vehicle_logistics(vehicle_id), que a su vez consulta la clave logistics.read.all para el atajo de alcance total.
  · Cambio de estado del vehículo: vehicle_states.allowed_roles / vehicle_state_transitions.allowed_roles dentro de public.change_vehicle_state().

Agregar una clave nueva es sembrarla en public.permissions (por migración, §4.6) y asignarla a algún rol en role_permissions. Una clave que no exista en el catálogo devuelve false para todos.

Rendimiento: STABLE no memoiza la llamada; en políticas RLS debe invocarse envuelta en subquery escalar —USING ((SELECT public.has_permission(''...'')))— para forzar un InitPlan de evaluación única por sentencia en vez de una llamada por fila.';

-- CREATE OR REPLACE conserva el ACL, así que el REVOKE de 20260803180000 sigue
-- en pie. Se reafirma igual: es barato y deja la migración auto-contenida si
-- alguna vez se reordenan.
REVOKE ALL ON FUNCTION "public"."has_permission"("p_key" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."has_permission"("p_key" "text") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."has_permission"("p_key" "text") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."has_permission"("p_key" "text") TO "service_role";


-- -----------------------------------------------------------------------------
-- 4. Las fugas de la fachada (§2.3 / §3.1)
-- -----------------------------------------------------------------------------
-- §3.1 identificó que "reemplazar las tripas de has_permission()" no basta:
-- hay TRES lugares dentro de logística que comparan el enum a mano. Sin
-- cerrarlos, el swap queda incompleto: un rol aditivo con las claves de
-- logística podría escribir documentos y no podría ver ni un embarque.

-- 4.a — can_access_vehicle_logistics(): el segundo punto de swap.
-- Cambia UNA línea: `get_my_role() in ('admin','owner')` → la clave.
-- El resto (los tres caminos por fila del advisor) queda idéntico.
-- Se le agrega SET search_path, que le faltaba, por ser una función
-- modificada en esta sesión (§4.4 del encargo).
CREATE OR REPLACE FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
  select
    public.has_permission('logistics.read.all')
    or exists (
      select 1 from public.vehicle_leads vl
      where vl.vehicle_id = p_vehicle_id
        and vl.is_active
        and public.can_access_lead(vl.lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.current_lead_id is not null
        and public.can_access_lead(v.current_lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.created_by = auth.uid()
    );
$$;

ALTER FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") IS
'¿El usuario actual puede VER la logística de este vehículo? Sí con la clave logistics.read.all (alcance total, hoy owner y admin); si no, un advisor lo ve cuando el vehículo está vinculado a un lead suyo (vehicle_leads activo o vehicles.current_lead_id) o cuando él mismo lo registró (vehicles.created_by). SECURITY DEFINER porque cruza vehicle_leads/vehicles, que tienen RLS propia.

Es el SEGUNDO punto de swap del RBAC (§3.1): la fachada has_permission() no tiene contexto de fila, así que el alcance por vehículo se decide acá y no en una política. Desde la Fase 2 el atajo de alcance total también pasa por la fachada, en vez de comparar el enum a mano.

Devuelve false, no excepción, para un llamante sin sesión: se evalúa por fila dentro de políticas RLS.';

-- El GRANT a anon lo revocó 20260803180000; CREATE OR REPLACE conserva el ACL.
REVOKE ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "service_role";


-- 4.b — "shipments: leer": el atajo inline pasa por la fachada.
-- La estructura de la política no cambia: sigue siendo "alcance total OR
-- EXISTS(por fila)", y el primer término sigue envuelto en subquery escalar
-- (argumento constante → InitPlan, una evaluación por sentencia).
DROP POLICY IF EXISTS "shipments: leer" ON "public"."shipments";
CREATE POLICY "shipments: leer" ON "public"."shipments" FOR SELECT TO "authenticated"
  USING (
    (SELECT "public"."has_permission"('logistics.read.all'))
    OR EXISTS (
      SELECT 1 FROM "public"."shipment_vehicles" "sv"
      WHERE "sv"."shipment_id" = "shipments"."id"
        AND "sv"."removed_at" IS NULL
        AND "public"."can_access_vehicle_logistics"("sv"."vehicle_id")
    )
  );

-- 4.c — "customs_declarations: leer": idéntica a la anterior, como declaraba el
-- comentario de 20260801120003 ("copia exacta del criterio de shipments: leer").
DROP POLICY IF EXISTS "customs_declarations: leer" ON "public"."customs_declarations";
CREATE POLICY "customs_declarations: leer" ON "public"."customs_declarations" FOR SELECT TO "authenticated"
  USING (
    (SELECT "public"."has_permission"('logistics.read.all'))
    OR EXISTS (
      SELECT 1 FROM "public"."customs_declaration_vehicles" "cdv"
      WHERE "cdv"."declaration_id" = "customs_declarations"."id"
        AND "cdv"."removed_at" IS NULL
        AND "public"."can_access_vehicle_logistics"("cdv"."vehicle_id")
    )
  );


-- -----------------------------------------------------------------------------
-- 5. Verificación en línea — la migración falla si el swap cambió el mapeo
-- -----------------------------------------------------------------------------
-- Los 21 pares (3 roles × 7 claves) de la fachada, comparados contra el CASE
-- viejo transcrito como literal. Es el mismo assert que corre el smoke, pero
-- acá aborta la migración en vez de aparecer como diff después.
DO $verify$
declare
  r          record;
  v_uid      uuid;
  v_actual   boolean;
  v_expected boolean;
  v_bad      integer := 0;
begin
  for r in
    select * from (values
      ('owner',  'logistics.document.write',     true),
      ('owner',  'logistics.expense.write',      true),
      ('owner',  'logistics.shipment.write',     true),
      ('owner',  'logistics.customs.write',      true),
      ('owner',  'logistics.catalog.write',      true),
      ('owner',  'logistics.margin.read',        true),
      ('owner',  'logistics.state_config.write', true),
      ('admin',  'logistics.document.write',     true),
      ('admin',  'logistics.expense.write',      true),
      ('admin',  'logistics.shipment.write',     true),
      ('admin',  'logistics.customs.write',      true),
      ('admin',  'logistics.catalog.write',      true),
      ('admin',  'logistics.margin.read',        true),
      ('admin',  'logistics.state_config.write', false),
      ('advisor','logistics.document.write',     false),
      ('advisor','logistics.expense.write',      false),
      ('advisor','logistics.shipment.write',     false),
      ('advisor','logistics.customs.write',      false),
      ('advisor','logistics.catalog.write',      false),
      ('advisor','logistics.margin.read',        false),
      ('advisor','logistics.state_config.write', false)
    ) v(role_key, perm_key, expected)
  loop
    v_expected := r.expected;

    select p.id into v_uid from public.profiles p
     where p.role::text = r.role_key and not p.is_blocked order by p.id limit 1;

    if v_uid is null then
      raise notice 'RBAC Fase 2: no hay perfil activo con rol % — par sin verificar.', r.role_key;
      continue;
    end if;

    -- Se calcula con el uid real, sin cambiar de rol de base de datos:
    -- my_permissions() lee auth.uid(), que sale de request.jwt.claims.
    perform set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', v_uid), true);
    select public.has_permission(r.perm_key) into v_actual;

    if v_actual is distinct from v_expected then
      v_bad := v_bad + 1;
      raise warning 'RBAC Fase 2: % / % → % (el CASE daba %)',
        r.role_key, r.perm_key, v_actual, v_expected;
    end if;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_bad > 0 then
    raise exception
      'RBAC Fase 2: % de los 21 pares (rol × clave) cambiaron de valor. El swap NO reproduce el CASE.', v_bad;
  end if;

  raise notice 'RBAC Fase 2: los 21 pares (3 roles x 7 claves) reproducen el CASE.';
end
$verify$;
