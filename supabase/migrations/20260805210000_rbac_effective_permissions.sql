-- =============================================================================
-- 20260805210000 — RBAC Fase 3: una sola puerta para el frontend
-- -----------------------------------------------------------------------------
-- Implementa §6.2, §6.3 y §7 Fase 3 de docs/rbac/00-diseno-rbac.md.
--
-- Qué hace: crea DOS funciones, ambas de solo lectura. No toca ninguna tabla,
-- ninguna política, ninguna función existente, ningún dato.
--
--   1. my_effective_permissions(p_perspective_role text default null) → text[]
--      El conjunto COMPLETO de permisos efectivos del usuario, ya intersectado
--      con la perspectiva activa. Es la única puerta del frontend.
--
--   2. my_role_context() → tabla (una fila por rol del catálogo)
--      Los roles que tengo asignados y los que puedo simular. Alimenta la
--      insignia de rol y el selector de perspectiva.
--
-- POR QUÉ UNA SOLA LLAMADA Y NO SIETE PREGUNTAS
--   §5.2 del diseño afirma que apilar has_permission() sobre my_permissions()
--   hace que "preguntar 7 claves cueste lo mismo que preguntar una". La Fase 2
--   MIDIÓ que es falso: PostgreSQL nunca hace inlining de una SECURITY DEFINER
--   y §3.2 obliga a que las dos lo sean, así que sin inlining no hay expresión
--   compartida que hoistear — 3 claves fueron 3 llamadas a my_permissions().
--   (El detalle está en docs/rbac/README.md, entrada 20260804190000+200000.)
--   Consecuencia de diseño para esta fase: el frontend pide el ARREGLO ENTERO
--   una vez, no una clave por llamada. Las dos funciones de acá invocan
--   my_permissions() exactamente UNA vez cada una, por construcción (variable
--   local en plpgsql, no una CTE que el planner pueda inlinear por fila).
--
-- EL INVARIANTE (§6.3): LA PERSPECTIVA SOLO PUEDE RESTRINGIR, NUNCA AMPLIAR
--
--       permisos_efectivos = permisos(yo) ∩ permisos(perspectiva)
--
--   La intersección se calcula SIEMPRE, acá, en SQL. Nunca se hace "si la
--   perspectiva es válida, usar sus permisos": eso pondría la garantía en manos
--   de una validación, y una validación puede tener un bug. Calculada así, el
--   peor caso de una cookie manipulada es auto-restringirse:
--     · perspectiva que no domino  → la intersección devuelve mis propios
--       permisos o menos. No pasa nada.
--     · rol inexistente / basura   → permisos(∅) = ∅ → intersección vacía →
--       el usuario se queda sin permisos en la UI hasta que cambie de
--       perspectiva. Ninguna vía amplía.
--   El clampeo de la cookie en getPerspective() sobrevive, pero baja de
--   garantía a cortesía de UX (y sigue siendo load-bearing para los ~20 call
--   sites que todavía comparan el rol de la perspectiva: son de las Fases 4–7,
--   diferidas).
--
-- POR QUÉ LA PERSPECTIVA ENTRA POR PARÁMETRO
--   Porque no hay de dónde leerla en la base. Vive en una cookie HTTP que lee
--   el servidor de Next.js: no está en el JWT (llevarla ahí obligaría a
--   reemitir el token en cada cambio de perspectiva, §6.4) y no está en ningún
--   GUC (pgrst.db_pre_request se evaluó y se descartó en §6.4: el header lo
--   controla igual el cliente, así que habría que intersectar server-side de
--   todos modos — la misma garantía con más partes móviles). Un parámetro
--   controlado por el cliente es aceptable JUSTO PORQUE la función intersecta:
--   el argumento no puede sumar nada que el llamante no tuviera ya.
--
-- Comportamiento observable esperado: SIN CAMBIOS. Las 42 filas de la sección
-- `perspective` del baseline (6 combinaciones rol×perspectiva × 7 claves) tienen
-- que salir idénticas; el punto 3 de esta migración lo verifica en línea y
-- aborta si alguna difiere. Filas nuevas en el baseline: solo las 2 sondas de
-- `anon_rpc` de las funciones nuevas y 1 assert nuevo.
--
-- Idempotente: create or replace function.
--
-- REVERSIÓN: drop function public.my_effective_permissions(text);
--            drop function public.my_role_context();
-- Ambas son aditivas y nada en la base las invoca (solo el frontend). Revertir
-- el frontend es `git revert` del commit.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. my_effective_permissions(text) — la única puerta del frontend
-- -----------------------------------------------------------------------------
-- plpgsql y no sql: hace falta una variable local para garantizar UNA sola
-- evaluación de my_permissions(). Con una CTE o una subconsulta, el planner
-- puede inlinearla y volver a llamarla — que es exactamente el error que §5.2
-- comete al asumir que se comparte sola.
--
-- SECURITY DEFINER SET search_path = public: obligatorio, como en toda función
-- de esta serie. Sin el SET, quien pueda crear objetos en algún esquema del
-- search_path secuestra la resolución de nombres. (Acota el riesgo sin
-- eliminarlo: `authenticated` tiene solo USAGE sobre public, no CREATE.)
--
-- ⚠ NO lleva assert_authenticated() ni assert_not_blocked(), por el mismo
-- motivo que my_permissions() (20260804200000): devuelve el conjunto vacío
-- —no lanza— para un llamante sin sesión o sin perfil. Un raise acá
-- convertiría una carga de página sin sesión en un 500 en vez de una
-- redirección al login.
CREATE OR REPLACE FUNCTION "public"."my_effective_permissions"(
  "p_perspective_role" "text" DEFAULT NULL
) RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_mine text[];
  v_role text := nullif(btrim(coalesce("p_perspective_role", '')), '');
  v_out  text[];
begin
  -- Una sola llamada. Todo lo que sigue opera sobre el array ya materializado.
  v_mine := public.my_permissions();

  -- Sin perspectiva ("sin simular") los permisos efectivos son los míos.
  if v_role is null then
    return v_mine;
  end if;

  -- La intersección, siempre. Un rol inexistente no aporta ninguna fila, así
  -- que el resultado es el array vacío: el peor caso es auto-restringirse.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_out
    from (
      select unnest(v_mine) as k
      intersect
      select rp."permission_key"
        from public."role_permissions" rp
        join public."roles" r on r."id" = rp."role_id"
       where r."key" = v_role
    ) s;

  return v_out;
end;
$$;

ALTER FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") IS
'Permisos efectivos del usuario actual, ya intersectados con la perspectiva simulada: permisos(yo) ∩ permisos(perspectiva). Es la ÚNICA puerta por la que el frontend resuelve "¿puedo hacer X?" desde la Fase 3 del RBAC; reemplaza las 7 llamadas a has_permission() y el mapa ROLE_GATE que las duplicaba en TypeScript.

p_perspective_role = NULL (o cadena vacía) → "sin simular": devuelve my_permissions() tal cual.

LA PERSPECTIVA SOLO PUEDE RESTRINGIR, NUNCA AMPLIAR (§6.3), y se cumple por construcción, no por validación: la intersección se calcula siempre. Una cookie manipulada con un rol que el llamante no domina devuelve como mucho sus propios permisos; con un rol inexistente o basura devuelve el array vacío. Por eso es seguro que el parámetro lo controle el cliente. La perspectiva llega por parámetro porque vive en una cookie HTTP: no está en el JWT ni en ningún GUC (§6.4).

Devuelve array vacío —nunca NULL, nunca una excepción— para un llamante sin sesión o sin perfil.

Rendimiento: invoca my_permissions() exactamente UNA vez (variable local en plpgsql). Es la corrección práctica de §5.2, que asume un inlining que SECURITY DEFINER impide: una carga de página que antes hacía 7 RPC de has_permission() hace ahora 1.

NO es un límite de seguridad: la perspectiva es simulación de UI. RLS evalúa siempre el rol real (§6.4).';

-- El default interno de PostgreSQL concede EXECUTE a PUBLIC en toda función
-- nueva, y `anon` es parte de PUBLIC: revocar solo a anon no cierra nada. Es la
-- lección medida de 20260803180000. Las ALTER DEFAULT PRIVILEGES de esa
-- migración ya deberían cubrirlo; se revoca explícito igual y el punto 4
-- verifica el ACL efectivo consultándolo, en vez de asumirlo.
REVOKE ALL ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. my_role_context() — insignia de rol + selector de perspectiva
-- -----------------------------------------------------------------------------
-- Una fila por rol del catálogo, con tres banderas calculadas para el llamante.
-- Existe para que el layout resuelva con UNA llamada dos cosas que hoy están
-- hardcodeadas en TypeScript:
--
--   · la insignia (§3.4 del encargo): el rol aditivo asignado de mayor
--     sort_order, con caída al rol base. Sale de is_assigned + is_system.
--   · el selector de perspectiva (§6.2): "los roles que domino", que reemplaza
--     el retículo hardcodeado ALLOWED de perspective-shared.ts. Sale de
--     is_selectable.
--
-- is_selectable ES la regla de dominancia de §4.5 —permisos(R) ⊆ permisos(yo)—
-- la misma que gobernará grant_role()/set_role_permissions() cuando lleguen con
-- la UI. No es un criterio nuevo inventado para el switcher.
--
-- Con el seed vigente reproduce EXACTAMENTE el retículo ALLOWED que reemplaza:
--     advisor → {advisor}                  (∅ ⊆ ∅)
--     admin   → {advisor, admin}           (owner tiene 3 claves que admin no)
--     owner   → {advisor, admin, owner}    (perms(admin) ⊂ perms(owner))
-- Un owner sigue pudiendo simular advisor SIN tener ese rol asignado, que es
-- requisito explícito (§6.2): la perspectiva existe para que el dueño vea lo
-- que ve su equipo.
--
-- ORDEN: sort_order ascendente (advisor=10, admin=20, owner=30), que es el
-- mismo orden bajo→alto que tenía ALLOWED. El switcher cicla en ese orden.
CREATE OR REPLACE FUNCTION "public"."my_role_context"()
RETURNS TABLE (
  "role_key"      "text",
  "role_name"     "text",
  "role_color"    "text",
  "sort_order"    integer,
  "is_system"     boolean,
  "is_assigned"   boolean,
  "is_primary"    boolean,
  "is_selectable" boolean
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_perms text[];
begin
  -- Una sola llamada, igual que arriba y por el mismo motivo.
  v_perms := public.my_permissions();

  return query
    select
      r."key",
      r."name",
      r."color",
      r."sort_order",
      r."is_system",
      (ur."user_id" is not null),
      coalesce(ur."is_primary", false),
      -- Dominancia (§4.5): no existe en R ninguna clave que yo no tenga.
      not exists (
        select 1
          from public."role_permissions" rp
         where rp."role_id" = r."id"
           and rp."permission_key" <> all (v_perms)
      )
      from public."roles" r
      left join public."user_roles" ur
             on ur."role_id" = r."id"
            and ur."user_id" = auth.uid()
     order by r."sort_order", r."key";
end;
$$;

ALTER FUNCTION "public"."my_role_context"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."my_role_context"() IS
'Una fila por rol del catálogo, con tres banderas calculadas para el usuario actual: is_assigned (lo tengo), is_primary (es mi rol base, el que espeja profiles.role) e is_selectable (lo domino ⇒ puedo adoptarlo como perspectiva).

is_selectable es la regla de dominancia de §4.5: permisos(R) ⊆ permisos(yo). Con el seed vigente reproduce exactamente el retículo hardcodeado ALLOWED que reemplaza (advisor⊆admin⊆owner), incluido el requisito de que un owner pueda simular advisor sin tener ese rol asignado.

Alimenta dos cosas del layout con una sola llamada: la insignia de rol (el rol aditivo asignado de mayor sort_order, con caída al rol base) y el selector de perspectiva.

Orden: sort_order ascendente, el mismo bajo→alto que tenía ALLOWED. Devuelve cero filas solo si el catálogo de roles está vacío; para un llamante sin sesión devuelve el catálogo entero con is_assigned/is_primary en false e is_selectable solo en los roles sin permisos.

Rendimiento: invoca my_permissions() exactamente UNA vez (variable local en plpgsql), no una por rol.';

REVOKE ALL ON FUNCTION "public"."my_role_context"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."my_role_context"() FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."my_role_context"() TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."my_role_context"() TO "service_role";


-- -----------------------------------------------------------------------------
-- 3. Verificación en línea — la matriz de perspectiva, contra el baseline
-- -----------------------------------------------------------------------------
-- Las 42 combinaciones (6 pares rol real × perspectiva) × (7 claves de la
-- fachada) recalculadas por la vía nueva y comparadas contra la fórmula vieja
-- transcrita como literal:
--
--     effective[k] = has_permission(k) [rol REAL]  AND  ROLE_GATE[k] ∋ perspectiva
--
-- que es lo que hacía getLogisticsPermissions() en TypeScript y lo que mide la
-- sección `perspective` del baseline. Si alguna difiere, la migración aborta:
-- es el mismo criterio que la Fase 2 aplicó a sus 21 pares.
DO $verify$
declare
  c          record;
  k          record;
  v_uid      uuid;
  v_perms    text[];
  v_new      boolean;
  v_real     boolean;
  v_gate     boolean;
  v_expected boolean;
  v_bad      integer := 0;
  v_total    integer := 0;
begin
  for c in
    select * from (values
      (1,'advisor','advisor'),
      (2,'admin',  'advisor'),
      (3,'admin',  'admin'),
      (4,'owner',  'advisor'),
      (5,'owner',  'admin'),
      (6,'owner',  'owner')
    ) v(ord, real_role, perspective) order by v.ord
  loop
    select p."id" into v_uid
      from public."profiles" p
     where p."role"::text = c.real_role and not p."is_blocked"
     order by p."id" limit 1;

    if v_uid is null then
      raise notice 'RBAC Fase 3: no hay perfil activo con rol % — combinación sin verificar.', c.real_role;
      continue;
    end if;

    perform set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', v_uid), true);

    -- La vía nueva: UNA llamada para las 7 claves.
    v_perms := public.my_effective_permissions(c.perspective);

    for k in
      select * from (values
        (1,'logistics.document.write',     'canWriteDocuments'),
        (2,'logistics.expense.write',      'canWriteExpenses'),
        (3,'logistics.shipment.write',     'canWriteShipments'),
        (4,'logistics.customs.write',      'canWriteCustoms'),
        (5,'logistics.catalog.write',      'canWriteCatalog'),
        (6,'logistics.margin.read',        'canReadMargin'),
        (7,'logistics.state_config.write', 'canConfigStates')
      ) v(ord, key, ts_field) order by v.ord
    loop
      v_new  := k.key = any (v_perms);

      -- La vía vieja, transcrita: has_permission() contra el rol REAL…
      v_real := public.has_permission(k.key);
      -- …AND ROLE_GATE[k] ∋ perspectiva (el mapa de TypeScript que se borra).
      v_gate := c.perspective = any (
        case k.ts_field when 'canConfigStates' then array['owner']
                        else array['admin','owner'] end);
      v_expected := coalesce(v_real, false) and v_gate;

      v_total := v_total + 1;
      if v_new is distinct from v_expected then
        v_bad := v_bad + 1;
        raise warning 'RBAC Fase 3: real=% perspectiva=% clave=% → % (ROLE_GATE daba %)',
          c.real_role, c.perspective, k.key, v_new, v_expected;
      end if;
    end loop;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_bad > 0 then
    raise exception
      'RBAC Fase 3: % de % combinaciones (rol real x perspectiva x clave) cambiaron de valor. La RPC NO reproduce ROLE_GATE.', v_bad, v_total;
  end if;

  raise notice 'RBAC Fase 3: las % combinaciones de la matriz de perspectiva reproducen ROLE_GATE.', v_total;
end
$verify$;


-- -----------------------------------------------------------------------------
-- 4. Verificación en línea — el ACL efectivo, consultado y no asumido
-- -----------------------------------------------------------------------------
-- has_function_privilege() resuelve la pertenencia a PUBLIC, así que detecta el
-- caso que hizo fracasar el primer intento de 20260803180000: un REVOKE a anon
-- que deja intacto el término `=X/postgres` de PUBLIC.
DO $acl$
declare
  f       record;
  v_bad   integer := 0;
begin
  for f in
    select * from (values
      ('public.my_effective_permissions(text)'),
      ('public.my_role_context()')
    ) v(sig)
  loop
    if has_function_privilege('anon', f.sig, 'EXECUTE') then
      v_bad := v_bad + 1;
      raise warning 'RBAC Fase 3: anon PUEDE ejecutar % — el REVOKE no cerró (¿término de PUBLIC?).', f.sig;
    end if;
    if not has_function_privilege('authenticated', f.sig, 'EXECUTE') then
      v_bad := v_bad + 1;
      raise warning 'RBAC Fase 3: authenticated NO puede ejecutar % — el GRANT no llegó.', f.sig;
    end if;
  end loop;

  if v_bad > 0 then
    raise exception 'RBAC Fase 3: % comprobación(es) de ACL fallaron.', v_bad;
  end if;

  raise notice 'RBAC Fase 3: ACL verificado — anon no ejecuta ninguna de las 2 funciones nuevas; authenticated sí.';
end
$acl$;
