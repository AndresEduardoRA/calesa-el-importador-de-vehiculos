-- =============================================================================
-- 20260806220001 — RBAC: RPC de otorgamiento + invariante anti-bloqueo
-- -----------------------------------------------------------------------------
-- Implementa §4.5 (quién puede otorgar qué), §4.3 (roles de sistema) y §9.1/§9.2
-- (salvaguardas contra bloqueo) de docs/rbac/00-diseno-rbac.md.
--
-- Hasta acá las cuatro tablas del RBAC SOLO se escribían por migración: no hay
-- política de INSERT/UPDATE/DELETE para nadie y a `authenticated` se le concedió
-- únicamente SELECT. Esta migración construye la vía de escritura de la
-- aplicación, y NO cambia esa decisión: **las tablas siguen sin política de
-- escritura y sin GRANT de escritura**. La ausencia de política ES el
-- enforcement; estas seis funciones son la única puerta, y son SECURITY DEFINER.
--
-- QUÉ CREA
--
--   Helpers de lectura (los usa la UI y los usan las RPC):
--     · rbac_role_is_dominated_by_me(uuid) → boolean
--     · rbac_permission_admin_count()      → bigint
--
--   Helpers internos, SIN EXECUTE para nadie (solo los invocan las RPC, que
--   corren como `postgres`):
--     · rbac_permissions_i_lack(text[])          → text[]
--     · rbac_assert_permission(text)
--     · rbac_assert_dominates_keys(text[], text)
--     · rbac_assert_permission_admin_remains(boolean)
--
--   Las seis RPC — la puerta de escritura:
--     · rbac_create_role(...)          → uuid   gate: rbac.role.write
--     · rbac_update_role(...)          → void   gate: rbac.role.write
--     · rbac_delete_role(uuid)         → void   gate: rbac.role.write
--     · rbac_set_role_permissions(...) → void   gate: rbac.role.write
--     · rbac_grant_role(uuid, uuid)    → void   gate: rbac.user_role.write
--     · rbac_revoke_role(uuid, uuid)   → void   gate: rbac.user_role.write
--
--   El invariante anti-bloqueo de §9.1:
--     · rbac_capture_permission_admin_state() en cuatro triggers BEFORE de
--       SENTENCIA — anota si había administrador ANTES de la transacción;
--     · rbac_guard_permission_admin_exists() en CUATRO constraint triggers
--       DEFERRABLE INITIALLY DEFERRED (roles, role_permissions, user_roles,
--       profiles) — exige que siga habiéndolo DESPUÉS.
--
-- QUÉ NO HACE (a propósito)
--   · NO agrega políticas de escritura a las cuatro tablas. §4.5 sugiere
--     duplicar el gate de dominancia también en políticas RLS de
--     role_permissions/user_roles "para que no se pueda esquivar escribiendo la
--     tabla por PostgREST". No hace falta y sería más débil: sin GRANT de
--     escritura, PostgREST devuelve 42501 ANTES de evaluar RLS. Una política
--     agregaría superficie (y una fila de `meta` en el baseline) sin cerrar
--     nada que no esté ya cerrado.
--   · NO toca la lectura de las cuatro tablas. `rbac.role.read` sigue sin punto
--     de enforcement: las cuatro políticas de SELECT son `USING (true)` para
--     authenticated. Restringirlas mueve filas del baseline y es una decisión
--     de las Fases 4–7 (diferidas), no de esta sesión.
--   · NO toca set_user_role() ni set_user_blocked(). Siguen siendo la vía de
--     `usuarios`; rbac_grant_role() sobre un rol de sistema hace lo mismo por
--     el mismo camino (escribe profiles.role y deja que el sincronizador de la
--     Fase 1 haga el resto).
--   · NO crea la UI. Va en la sesión siguiente.
--
-- LA REGLA DE DOMINANCIA SE COMPARA CONTRA LOS PERMISOS **REALES**, NUNCA
-- CONTRA LA PERSPECTIVA. Ninguna de las seis RPC recibe un parámetro de
-- perspectiva: esa es la forma de garantizarlo (no hay nada que ignorar). El
-- razonamiento completo está en el comentario de rbac_permissions_i_lack().
--
-- Comportamiento observable esperado: ninguna fila preexistente del smoke se
-- mueve. Las tablas no cambian, las políticas no cambian, los datos no cambian
-- (solo `permissions.enforced_at` de las 3 claves rbac.*, que el smoke no mide).
-- Filas NUEVAS en el baseline: las 8 sondas de `anon_rpc` de las funciones
-- nuevas ejecutables + 1 assert nuevo.
--
-- Idempotente: create or replace function, drop trigger if exists + create.
--
-- REVERSIÓN:
--   drop trigger rbac_guard_permission_admin_{roles,role_permissions,user_roles,profiles};
--   drop trigger rbac_capture_permission_admin_{roles,role_permissions,user_roles,profiles};
--   drop function rbac_guard_permission_admin_exists, rbac_capture_permission_admin_state,
--                 rbac_create_role(...), rbac_update_role(...), rbac_delete_role(uuid),
--                 rbac_set_role_permissions(uuid, text[]),
--                 rbac_grant_role(uuid, uuid), rbac_revoke_role(uuid, uuid),
--                 rbac_assert_permission_admin_remains(boolean),
--                 rbac_assert_dominates_keys(text[], text), rbac_assert_permission(text),
--                 rbac_permissions_i_lack(text[]), rbac_permission_admin_count(),
--                 rbac_role_is_dominated_by_me(uuid);
--   Las tablas vuelven a escribirse solo por migración, que es de donde venían.
--   Los seis valores de log_action de 20260806220000 no se pueden quitar (los
--   enums de PostgreSQL no soportan DROP VALUE); quedan sin usar, que es
--   inofensivo.
-- =============================================================================


-- =============================================================================
-- 1. HELPERS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1.a — rbac_permissions_i_lack(text[]) : el motor de la dominancia
-- -----------------------------------------------------------------------------
-- Devuelve, ordenadas, las claves de p_keys que el llamante NO tiene. Array
-- vacío ⟺ domino ese conjunto.
--
-- §4.5 formula la dominancia como `R ⊑ yo ⟺ permisos(R) ⊆ permisos(yo)` y la
-- implementa con un `not exists`. Acá se devuelve la DIFERENCIA en vez de un
-- booleano por un motivo concreto: el mensaje de error puede nombrar las claves
-- exactas que faltan. "No podés editar ese rol" manda a alguien a leer el
-- código; "no podés editar ese rol porque contiene logistics.state_config.write
-- y vos no la tenés" se resuelve solo.
--
-- ⚠ LA PERSPECTIVA NO PARTICIPA DE ESTA COMPARACIÓN, Y ES DELIBERADO.
--
-- Se compara contra my_permissions() (permisos REALES), no contra
-- my_effective_permissions(perspectiva). Cuatro razones, cada una suficiente:
--
--   1. La perspectiva es simulación de UI, no un límite de seguridad (§6.4).
--      RLS evalúa siempre el rol real y las ~90 políticas viejas, set_user_role()
--      y set_user_blocked() también. Una RPC sensible a la perspectiva sería la
--      ÚNICA excepción del sistema de autorización, y una excepción en la capa
--      de autorización es un bug esperando a que alguien la encuentre.
--
--   2. No puede usarse para ELUDIR la regla —la intersección de §6.3 solo
--      restringe, así que una perspectiva manipulada solo puede ACHICAR el
--      conjunto y volver la dominancia más difícil— pero tampoco sirve para
--      ENDURECERLA: quien quiera saltarse el "endurecimiento" solo tiene que
--      borrar la cookie. Una regla que el atacante desactiva a voluntad no es
--      una regla.
--
--   3. Sí puede usarse para CONFUNDIR: un owner con la perspectiva "asesor"
--      activa dejaría de poder administrar roles, sin ninguna señal de por qué.
--      El arreglo natural que eso induce —"limpiemos la perspectiva antes de la
--      operación privilegiada"— es exactamente el camino de código que no se
--      quiere: uno donde un valor que controla el cliente decide qué enforcea
--      el servidor.
--
--   4. Mecánicamente, la perspectiva SOLO puede llegar por parámetro: vive en
--      una cookie HTTP, no está en el JWT ni en ningún GUC (§6.2/§6.4). La
--      forma más simple de garantizar que no participa no es ignorarla: es no
--      recibirla. Ninguna de las seis RPC la acepta.
--
-- Consecuencia para la UI, que hay que conocer al construirla: un owner en
-- perspectiva "asesor" no verá la pantalla de RBAC (la UI se dibuja con
-- my_effective_permissions()), pero si igual llamara la RPC, funcionaría. Es
-- exactamente lo que hoy pasa con set_user_role() y con toda la app.
CREATE OR REPLACE FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[])
RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_mine text[];
  v_out  text[];
begin
  -- Una sola llamada, materializada en una variable local: la lección medida en
  -- las Fases 2 y 3 (SECURITY DEFINER impide el inlining, así que una
  -- subconsulta correlacionada la re-evaluaría por fila).
  v_mine := public.my_permissions();

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_out
    from unnest(coalesce("p_keys", array[]::text[])) k
   where k <> all (v_mine);

  return v_out;
end;
$$;

ALTER FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) IS
'Las claves de p_keys que el llamante NO posee, ordenadas. Array vacío ⟺ las domina a todas. Es el motor de la regla de dominancia de §4.5; devuelve la diferencia en vez de un booleano para que los mensajes de error puedan nombrar la clave exacta que falta.

Compara contra my_permissions() (permisos REALES), nunca contra my_effective_permissions(): la perspectiva es simulación de UI (§6.4) y no participa de ninguna decisión de autorización. Ver el comentario extenso en 20260806220001.

Helper interno: no tiene EXECUTE para authenticated ni para anon. La versión pública de la misma pregunta es rbac_role_is_dominated_by_me().';


-- -----------------------------------------------------------------------------
-- 1.b — rbac_role_is_dominated_by_me(uuid) : la versión pública
-- -----------------------------------------------------------------------------
-- Es la función que §4.5 nombra. La necesita la UI para deshabilitar (no
-- ocultar) las filas de roles que el editor no domina, con el motivo en el
-- tooltip (§8.2 ①).
--
-- No expone nada nuevo: my_role_context().is_selectable ya devuelve exactamente
-- este booleano para todo el catálogo, y las cuatro tablas del RBAC son
-- legibles por cualquier autenticado.
CREATE OR REPLACE FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid")
RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
  select "public"."rbac_permissions_i_lack"(
    coalesce(
      (select array_agg(rp."permission_key")
         from "public"."role_permissions" rp
        where rp."role_id" = "p_role_id"),
      array[]::text[]
    )
  ) = array[]::text[];
$$;

ALTER FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") IS
'La regla de dominancia de §4.5: ¿permisos(R) ⊆ permisos(yo)? Un rol inexistente o sin permisos devuelve true (el conjunto vacío está contenido en cualquiera), que es lo correcto: un rol vacío lo domina cualquiera.

Es la misma regla que my_role_context().is_selectable calcula para todo el catálogo; existe por separado para que la UI pregunte por un rol puntual. Devuelve la misma respuesta que aplican las seis RPC de escritura, así que la interfaz puede anticipar la denegación en vez de dejar que el servidor la produzca.';


-- -----------------------------------------------------------------------------
-- 1.c — rbac_permission_admin_count() : cuánta gente puede administrar permisos
-- -----------------------------------------------------------------------------
-- El corazón del invariante de §9.1. La definición de "capaz de administrar
-- permisos" es: **un perfil NO BLOQUEADO que posee rbac.role.write Y
-- rbac.user_role.write**.
--
-- 🔴 POR QUÉ `is_active` NO ENTRA EN LA CONDICIÓN, aunque §9.1 la pide.
--
-- §9.1 escribe el invariante como "al menos un profiles con is_active = true y
-- is_blocked = false". La medición P10 (docs/rbac/README.md) mostró que
-- `profiles.is_active` está muerta como escritura: ninguna función SQL la
-- asigna, ningún .ts la escribe, y hoy vale true para las 6 filas. Equivale a
-- `not is_blocked` **por accidente**, no por diseño. Apoyar el invariante en
-- ella tiene tres problemas, y ninguno es teórico:
--
--   1. NO MIDE LO QUE HAY QUE MEDIR. La garantía que se busca es "queda alguien
--      que PUEDE administrar permisos". `is_active = false` no impide nada:
--      no lo mira requireProfile(), no lo mira assert_not_blocked(), no lo mira
--      ninguna de las seis RPC de acá. Una persona con is_active = false entra
--      a la aplicación y administra permisos igual. Incluirla haría que el
--      invariante SUBESTIME el conjunto de administradores y aborte
--      transacciones legítimas diciendo que el sistema quedaría sin
--      administrador cuando sí lo tiene. `is_blocked`, en cambio, sí impide:
--      assert_not_blocked() frena las seis RPC.
--
--   2. HASTA `20260803140000` ERA AUTO-ESCRIBIBLE. Cualquier usuario se ponía
--      is_active = false a sí mismo por PostgREST (medido:
--      self_write,<cualquiera>,profiles.is_active=false,allowed). Hoy está
--      cerrado para advisor y admin, pero `profiles: owner editar` sigue sin
--      WITH CHECK propio, así que **un owner todavía puede escribírsela**. Un
--      invariante de seguridad no se apoya en una columna que el propio sujeto
--      controla.
--
--   3. PRODUCIRÍA UN FALLO INEXPLICABLE. Nadie escribe esa columna desde la UI;
--      el día que alguien la ponga en false a mano, el error saldría desde un
--      CONSTRAINT TRIGGER al COMMIT de una operación no relacionada.
--
-- ⚠ SI `is_active` ALGUNA VEZ RECIBE SEMÁNTICA REAL —o sea, si empieza a
-- impedir el acceso (requireProfile, assert_authenticated o un gate de login)—
-- HAY QUE VOLVER ACÁ Y SUMARLA. Las dos opciones de P10 (eliminarla, o darle
-- semántica con UI que la escriba) están abiertas; esta función es el punto que
-- hay que revisar en el segundo caso. Grep: `is_active` + `rbac_permission_admin_count`.
CREATE OR REPLACE FUNCTION "public"."rbac_permission_admin_count"()
RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
  select count(*)
    from "public"."profiles" p
   where not p."is_blocked"
     and exists (
       select 1
         from "public"."user_roles" ur
         join "public"."role_permissions" rp on rp."role_id" = ur."role_id"
        where ur."user_id" = p."id" and rp."permission_key" = 'rbac.role.write')
     and exists (
       select 1
         from "public"."user_roles" ur
         join "public"."role_permissions" rp on rp."role_id" = ur."role_id"
        where ur."user_id" = p."id" and rp."permission_key" = 'rbac.user_role.write');
$$;

ALTER FUNCTION "public"."rbac_permission_admin_count"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_permission_admin_count"() IS
'Cuántas personas pueden administrar permisos hoy: perfiles NO BLOQUEADOS que poseen rbac.role.write Y rbac.user_role.write (la unión de todos sus roles, §4.4). Es la magnitud que el invariante anti-bloqueo de §9.1 exige mantener en ≥ 1.

NO exige is_active = true, aunque §9.1 lo escriba así: P10 midió que esa columna no la escribe nadie y no impide nada (equivale a not is_blocked por accidente), y hasta 20260803140000 el propio usuario podía escribírsela. Un invariante de seguridad no se apoya en una columna sin semántica y controlable por el sujeto. El detalle está en el comentario de 20260806220001. Si is_active alguna vez pasa a impedir el acceso, hay que sumarla acá.

La UI la usa para el aviso permanente de §9.3 ("Solo N persona(s) puede(n) administrar permisos"). No expone nada: cualquier autenticado puede calcularla leyendo las cuatro tablas del RBAC, que son de lectura abierta.';


-- -----------------------------------------------------------------------------
-- 1.d — Los tres guardias que anteponen las RPC
-- -----------------------------------------------------------------------------
-- 42501 (insufficient_privilege) en los dos primeros: PostgREST lo traduce a
-- HTTP 403, no a 400. Es el mismo criterio de assert_not_blocked().
CREATE OR REPLACE FUNCTION "public"."rbac_assert_permission"("p_key" "text")
RETURNS void
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
begin
  if not ("p_key" = any (public.my_permissions())) then
    raise exception
      'Sin permisos: esta operación requiere la clave "%".', "p_key"
      using errcode = '42501',
            hint = 'Los permisos son la unión de los de todos tus roles (§4.4). Pedile a alguien que administre roles que te asigne uno que la contenga.';
  end if;
end;
$$;

ALTER FUNCTION "public"."rbac_assert_permission"("p_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") IS
'Gate de permiso para las RPC del RBAC: lanza 42501 (→ HTTP 403) si el llamante no posee p_key. Se compara contra my_permissions() —permisos reales—, nunca contra la perspectiva. Helper interno: sin EXECUTE para authenticated ni anon.';


CREATE OR REPLACE FUNCTION "public"."rbac_assert_dominates_keys"(
  "p_keys" "text"[], "p_action" "text"
) RETURNS void
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_lack text[];
begin
  v_lack := public.rbac_permissions_i_lack("p_keys");

  if array_length(v_lack, 1) is not null then
    raise exception
      'No podés %: implica permisos que vos no tenés (%). Regla de dominancia (§4.5): solo se pueden otorgar, quitar o modificar roles cuyo conjunto de permisos esté contenido en el propio.',
      "p_action", array_to_string(v_lack, ', ')
      using errcode = '42501',
            hint = 'No es una limitación de la interfaz: la misma regla se aplica en la base, en las seis RPC de escritura del RBAC.';
  end if;
end;
$$;

ALTER FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") IS
'La regla de dominancia de §4.5, con el mensaje que nombra las claves faltantes. p_action se interpola en "No podés <p_action>: …". Lanza 42501 (→ HTTP 403). Helper interno: sin EXECUTE para authenticated ni anon.';


-- El mensaje útil de §9.2.1, antes de que salte el CONSTRAINT TRIGGER de §9.1.
-- El trigger es la garantía; esto existe para que la persona entienda POR QUÉ
-- no puede, en vez de recibir un error de constraint al COMMIT.
--
-- Se llama al FINAL de la RPC, cuando los cambios ya están aplicados dentro de
-- la transacción: en una transacción de una sola RPC, ese estado es el estado
-- final, así que el veredicto coincide con el del trigger. Si alguien encadena
-- varias operaciones en una transacción propia, este chequeo puede rechazar un
-- estado intermedio que la última operación habría arreglado — para eso está el
-- trigger DIFERIDO, que es el que decide de verdad.
CREATE OR REPLACE FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean)
RETURNS void
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER SET "search_path" = "public"
    AS $$
begin
  if public.rbac_permission_admin_count() > 0 then
    return;
  end if;

  if "p_self" then
    -- §9.2.1, palabra por palabra.
    raise exception
      'Sos la única persona que puede administrar permisos. Asigná ese permiso a alguien más antes de quitártelo.'
      using errcode = '23514',
            hint = 'Administrar permisos requiere tener rbac.role.write Y rbac.user_role.write, y no estar bloqueado.';
  end if;

  raise exception
    'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos.'
    using errcode = '23514',
          hint = 'Hace falta al menos un usuario no bloqueado que tenga rbac.role.write Y rbac.user_role.write. Asignáselos a alguien antes de quitarlos de acá.';
end;
$$;

ALTER FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) IS
'Regla §9.2.1: mensaje útil antes del error de constraint. Lanza si, con los cambios ya aplicados en la transacción, no queda ninguna persona capaz de administrar permisos. p_self elige la redacción (te lo estás quitando a vos / se lo estás quitando al último que lo tenía).

NO es la garantía: la garantía es el CONSTRAINT TRIGGER DEFERRABLE de §9.1, que valida el resultado al COMMIT y cubre también las vías que no pasan por estas RPC. Helper interno: sin EXECUTE para authenticated ni anon.';


-- =============================================================================
-- 2. EL INVARIANTE ANTI-BLOQUEO (§9.1)
-- =============================================================================
-- El escenario que evita: alguien se quita a sí mismo la capacidad de
-- administrar permisos —o vacía el último rol que la tiene, o lo borra, o
-- bloquea a la última persona que la tiene— y el sistema queda sin salida. Es
-- la única falla de este diseño que no se arregla desde la aplicación.
--
-- POR QUÉ UN CONSTRAINT TRIGGER DIFERIDO Y NO UN CHEQUEO POR OPERACIÓN
--   Porque valida el RESULTADO, no la intención:
--     · una operación legítima ("pasarle la administración a otra persona")
--       quita y agrega en la misma transacción, y pasa por un estado intermedio
--       inválido. Diferir al COMMIT permite ese swap;
--     · cubre las cuatro vías de bloqueo de una sola vez —quitarse el rol,
--       vaciar el rol, borrar el rol, bloquear al último administrador— y
--       también las que nadie previó: un DELETE directo, una migración futura,
--       el service_role.
--
-- LOS DOS INVARIANTES DIFERIDOS NO SE PISAN, Y EL ORDEN ES DELIBERADO
--   La Fase 1 ya dejó `rbac_assert_role_coherence_*` sobre user_roles y
--   profiles (profiles.role ⟺ rol primario). Los dos disparan al COMMIT y sobre
--   las mismas tablas. PostgreSQL ordena los triggers de un mismo evento de
--   fila POR NOMBRE, y estos se llaman `rbac_guard_permission_admin_*`:
--   'g' > 'a', así que **coherencia dispara primero**. Es el orden que se
--   quiere. Una transacción que rompe las dos cosas —por ejemplo
--   `delete from user_roles where user_id = <yo> and is_primary`— falla con
--   "el usuario quedaría con 0 roles primarios", que describe el error real,
--   en vez de con "el sistema quedaría sin administrador", que describe una
--   consecuencia. Los mensajes no se contradicen: el segundo solo se ve cuando
--   la estructura quedó bien y lo que falta es la capacidad.
--   Los dominios además son disjuntos: coherencia lee profiles.role vs
--   user_roles.is_primary; este lee user_roles ⋈ role_permissions y
--   profiles.is_blocked. Ninguno puede hacer fallar al otro.
--
-- EL REFUERZO SOBRE `owner` (§9.1)
--   El rol de sistema `owner` no puede perder rbac.role.read, rbac.role.write
--   ni rbac.user_role.write. §9.1 lo justifica diciendo que así "siempre existe
--   un rol que domina a todos los demás". Eso es más de lo que estas tres
--   claves compran (ver el cierre en docs/rbac/README.md), pero el refuerzo
--   vale igual por sí mismo: garantiza que el rol que TODA persona con poder
--   tiene asignado conserve la capacidad de reparar el sistema, y convierte el
--   caso "vaciaron el rol owner" —el ejemplo con el que §4.5 justifica pedir
--   dominancia al quitar— en imposible, no en improbable.
--
-- 🔴 EL INVARIANTE ES "NINGUNA TRANSACCIÓN QUITA AL ÚLTIMO ADMINISTRADOR", NO
--    "SIEMPRE TIENE QUE HABER UNO". La diferencia la encontró el primer
--    `supabase db reset` de esta sesión, y no es un matiz.
--
--    §9.1 lo escribe como un invariante absoluto ("existe al menos un
--    profiles…"). Escrito así es INSATISFACIBLE en el arranque: las migraciones
--    corren ANTES del seed, así que en un reset este archivo se aplica sobre
--    una base con CERO perfiles, y el primer INSERT de un usuario abortaría.
--    Peor: si un sistema alguna vez quedara sin administrador —por un
--    service_role, una restauración parcial, una migración con el trigger
--    deshabilitado—, un invariante absoluto BLOQUEARÍA LA REPARACIÓN, que es
--    exactamente lo contrario de lo que §9.4 necesita.
--
--    Se implementa entonces como transición: un trigger BEFORE de SENTENCIA
--    (rbac_capture_permission_admin_state) anota una sola vez por transacción
--    si había administrador ANTES de la primera escritura sobre estas tablas, y
--    el chequeo diferido solo exige el resultado ≥ 1 cuando la respuesta fue
--    que sí. Un sistema ya roto se puede arreglar; uno sano no se puede romper,
--    que es lo que §9.1 quiere decir.
--
--    Consecuencia declarada: la transacción del seed queda exenta (empieza
--    truncando profiles, así que "antes" es 0). Es correcto — el seed es código
--    del repositorio, no una operación de usuario — y de todos modos termina
--    creando al owner con las tres claves.
--
--    El GUC se fija con set_config(…, is_local => true): es transaccional, se
--    revierte solo al terminar y no viaja entre requests de PostgREST aunque la
--    conexión se reutilice.
--
-- NO SE MEMOIZA EL CHEQUEO EN SÍ. Un CONSTRAINT TRIGGER es obligatoriamente FOR
-- EACH ROW, así que un `set_role_permissions` que reemplaza 11 filas lo ejecuta
-- ~20 veces al COMMIT. Se evaluó cachear también el VEREDICTO y se descartó:
-- `SET CONSTRAINTS ALL IMMEDIATE` puede forzar una ronda temprana y otra al
-- COMMIT sobre estados distintos, y un caché opinaría sobre el estado viejo.
-- (La captura del "antes" no tiene ese problema: describe un instante anterior
-- a todas las escrituras, que no cambia.) Sobre tablas de decenas de filas, dos
-- EXISTS por disparo no se miden.
CREATE OR REPLACE FUNCTION "public"."rbac_capture_permission_admin_state"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
begin
  -- Una sola vez por transacción: la primera sentencia que toca alguna de las
  -- cuatro tablas ve el estado previo a TODAS las escrituras de esa transacción.
  if current_setting('rbac.admin_before', true) is null then
    perform set_config(
      'rbac.admin_before',
      case when public.rbac_permission_admin_count() > 0 then '1' else '0' end,
      true);
  end if;
  return null;
end;
$$;

ALTER FUNCTION "public"."rbac_capture_permission_admin_state"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_capture_permission_admin_state"() IS
'Anota una sola vez por transacción, en el GUC transaccional rbac.admin_before, si había alguien capaz de administrar permisos ANTES de la primera escritura sobre las tablas del RBAC. Lo consume rbac_guard_permission_admin_exists() para exigir el invariante de §9.1 solo cuando la transacción sería la que lo rompe.

Sin esto, el invariante escrito como absoluto es insatisfacible en el arranque (las migraciones corren antes del seed, con profiles vacía) y bloquearía la reparación de un sistema ya roto — lo contrario de lo que §9.4 necesita.';

DROP TRIGGER IF EXISTS "rbac_capture_permission_admin_roles" ON "public"."roles";
CREATE TRIGGER "rbac_capture_permission_admin_roles"
  BEFORE UPDATE OR DELETE ON "public"."roles"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();

DROP TRIGGER IF EXISTS "rbac_capture_permission_admin_role_permissions" ON "public"."role_permissions";
CREATE TRIGGER "rbac_capture_permission_admin_role_permissions"
  BEFORE INSERT OR UPDATE OR DELETE ON "public"."role_permissions"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();

DROP TRIGGER IF EXISTS "rbac_capture_permission_admin_user_roles" ON "public"."user_roles";
CREATE TRIGGER "rbac_capture_permission_admin_user_roles"
  BEFORE INSERT OR UPDATE OR DELETE ON "public"."user_roles"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();

DROP TRIGGER IF EXISTS "rbac_capture_permission_admin_profiles" ON "public"."profiles";
CREATE TRIGGER "rbac_capture_permission_admin_profiles"
  BEFORE UPDATE OF "is_blocked" OR DELETE ON "public"."profiles"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();
CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_missing text[];
begin
  -- (1) Refuerzo sobre el rol de sistema `owner`.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_missing
    from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
   where exists (select 1 from public.roles r where r."key" = 'owner' and r."is_system")
     and not exists (
       select 1
         from public.role_permissions rp
         join public.roles r on r."id" = rp."role_id"
        where r."key" = 'owner' and r."is_system" and rp."permission_key" = k);

  if array_length(v_missing, 1) is not null then
    raise exception
      'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
      array_to_string(v_missing, ', ')
      using errcode = '23514',
            hint = 'Si de verdad hace falta cambiarlo, se hace en una migración con el trigger rbac_guard_permission_admin_role_permissions deshabilitado, y se documenta por qué.';
  end if;

  -- (2) El invariante propiamente dicho, en su forma de TRANSICIÓN: solo se
  -- exige si antes de esta transacción SÍ había administrador. Un sistema que
  -- ya estaba sin administrador tiene que poder repararse (§9.4); uno sano no
  -- puede romperse. El default cuando el GUC no está fijado es '1' —enforcear—,
  -- que es el lado seguro.
  if coalesce(current_setting('rbac.admin_before', true), '1') = '0' then
    return null;
  end if;

  if public.rbac_permission_admin_count() = 0 then
    raise exception
      'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1).'
      using errcode = '23514',
            hint = 'Hace falta al menos un perfil no bloqueado que posea rbac.role.write Y rbac.user_role.write. Si el sistema ya quedó así, la salida está en docs/rbac/00-diseno-rbac.md §9.4 y requiere acceso de service_role o a la consola de Supabase.';
  end if;

  return null;
end;
$$;

ALTER FUNCTION "public"."rbac_guard_permission_admin_exists"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_guard_permission_admin_exists"() IS
'Invariante anti-bloqueo de §9.1, verificado al COMMIT sobre roles, role_permissions, user_roles y profiles: (1) el rol de sistema owner conserva rbac.role.read/write y rbac.user_role.write; (2) queda al menos una persona no bloqueada con rbac.role.write Y rbac.user_role.write.

Valida el RESULTADO y no la operación, así que un mismo trigger cubre las cuatro vías de bloqueo (quitarse el rol, vaciar el rol, borrar el rol, bloquear al último administrador) y las que nadie previó. DEFERRABLE INITIALLY DEFERRED es imprescindible: pasarle la administración a otra persona quita y agrega en la misma transacción.

No usa is_active: ver rbac_permission_admin_count(). Dispara DESPUÉS de rbac_assert_role_coherence_* (orden por nombre) para que un error de estructura se reporte como error de estructura.';


-- Cuatro triggers, uno por tabla. Cada uno es FOR EACH ROW (obligatorio en un
-- CONSTRAINT TRIGGER) pero la función ignora OLD/NEW: el chequeo es global.
-- Ignorarlos es además lo que evita la trampa de "record new is not assigned
-- yet" en los disparos de DELETE.

-- roles: DELETE. Borrar un rol arrastra sus role_permissions por cascada —lo
-- que ya dispara el trigger de esa tabla—, así que este es redundante por
-- diseño. Se pone igual porque §9.1 lo nombra y porque la redundancia acá es
-- gratis: el día que `roles` gane una columna que participe del cálculo, el
-- trigger ya está.
DROP TRIGGER IF EXISTS "rbac_guard_permission_admin_roles" ON "public"."roles";
CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_roles"
  AFTER UPDATE OR DELETE ON "public"."roles"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();

-- role_permissions: la vía de "vaciar el rol".
DROP TRIGGER IF EXISTS "rbac_guard_permission_admin_role_permissions" ON "public"."role_permissions";
CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_role_permissions"
  AFTER INSERT OR UPDATE OR DELETE ON "public"."role_permissions"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();

-- user_roles: la vía de "quitarse el rol".
DROP TRIGGER IF EXISTS "rbac_guard_permission_admin_user_roles" ON "public"."user_roles";
CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_user_roles"
  AFTER INSERT OR UPDATE OR DELETE ON "public"."user_roles"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();

-- profiles: la vía de "bloquear al último administrador" (set_user_blocked) y
-- la de borrarlo. El INSERT no puede quitar administradores, así que no se
-- cubre; el cambio de `role` tampoco hace falta acá, porque el sincronizador de
-- la Fase 1 lo convierte en escrituras sobre user_roles, que sí disparan.
DROP TRIGGER IF EXISTS "rbac_guard_permission_admin_profiles" ON "public"."profiles";
CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_profiles"
  AFTER UPDATE OF "is_blocked" OR DELETE ON "public"."profiles"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();


-- =============================================================================
-- 3. LAS SEIS RPC
-- =============================================================================
-- Todas comparten el mismo preámbulo, en este orden:
--
--   perform public.assert_authenticated();   -- ¿hay llamante Y tiene perfil?
--   perform public.assert_not_blocked();     -- ¿no está bloqueado?
--   perform public.rbac_assert_permission(<clave>);
--
-- Acá SÍ corresponden los dos assert_*: son funciones invocadas por usuarios
-- (§ el criterio de 20260803170000/20260803180000), no predicados de RLS ni
-- trabajos de pg_cron. El orden importa: "no hay sesión" y "tu cuenta está
-- bloqueada" son respuestas distintas y la segunda filtraría que el uid existe.
--
-- Y todas terminan escribiendo en audit_logs. Sin eso, la recuperación de §9.4
-- ③ es a ciegas: no habría forma de saber qué había antes de la operación
-- fatal. Por eso old_data lleva SIEMPRE el estado anterior completo, no un
-- resumen.


-- -----------------------------------------------------------------------------
-- 3.a — rbac_create_role : crear un rol
-- -----------------------------------------------------------------------------
-- Dominancia (§4.5, fila "Crear rol R"): el conjunto de claves con el que nace
-- el rol tiene que estar contenido en el mío. Sin esta condición, crear un rol
-- con permisos que no tengo y asignárselo a un cómplice es escalada directa.
--
-- is_system NO es parámetro: los roles creados desde la aplicación son SIEMPRE
-- aditivos (is_system = false). Un rol de sistema es aquel cuya `key` está
-- escrita literalmente en el código (11 fan-outs de notificación, §4.3): eso lo
-- decide una migración, no una pantalla. Y como rbac_roles_guard() hace
-- is_system inmutable, un rol creado por error con is_system = true no se
-- podría deshacer.
--
-- Consecuencia del guardarraíl is_primary ⟺ is_system: el rol nuevo solo puede
-- asignarse como SECUNDARIO. Es el mecanismo de P1/P3 — las capacidades extra
-- se suman, el rol base sigue siendo el enum.
CREATE OR REPLACE FUNCTION "public"."rbac_create_role"(
  "p_key"             "text",
  "p_name"            "text",
  "p_description"     "text"   DEFAULT NULL,
  "p_color"           "text"   DEFAULT NULL,
  "p_sort_order"      integer  DEFAULT 0,
  "p_permission_keys" "text"[] DEFAULT '{}'
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_key     text := lower(btrim(coalesce("p_key", '')));
  v_name    text := btrim(coalesce("p_name", ''));
  v_keys    text[];
  v_unknown text[];
  v_role_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_keys
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  if v_key = '' then
    raise exception 'La clave del rol es obligatoria.';
  end if;
  if v_name = '' then
    raise exception 'El nombre visible del rol es obligatorio.';
  end if;
  if exists (select 1 from public.roles r where r."key" = v_key) then
    raise exception 'Ya existe un rol con la clave "%".', v_key
      using hint = 'La clave es estable y única; el nombre visible sí puede repetirse.';
  end if;

  -- Claves que no están en el catálogo. La FK las rechazaría igual, pero con
  -- un mensaje que no dice cuál. §4.6: el catálogo es fijo por código.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_keys) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo se siembra por migración y la UI lo muestra en modo lectura (§4.6): un permiso es un punto de enforcement escrito en una política, no una fila que se pueda inventar.';
  end if;

  perform public.rbac_assert_dominates_keys(
    v_keys, format('crear el rol "%s"', v_name));

  insert into public.roles
    ("key", "name", "description", "color", "is_system", "sort_order", "created_by", "updated_by")
  values
    (v_key, v_name, nullif(btrim(coalesce("p_description", '')), ''), "p_color",
     false, coalesce("p_sort_order", 0), auth.uid(), auth.uid())
  returning "id" into v_role_id;

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select v_role_id, k, auth.uid() from unnest(v_keys) k;

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "new_data")
  values ('role_created', auth.uid(), 'roles', v_role_id,
          jsonb_build_object(
            'key', v_key, 'name', v_name,
            'description', nullif(btrim(coalesce("p_description", '')), ''),
            'color', "p_color", 'sort_order', coalesce("p_sort_order", 0),
            'is_system', false, 'permissions', to_jsonb(v_keys)));

  return v_role_id;
end;
$$;

ALTER FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) IS
'Crea un rol ADITIVO (is_system = false siempre) con su conjunto inicial de permisos, y devuelve su id. Gate: rbac.role.write. Dominancia (§4.5): las claves pedidas tienen que estar contenidas en las propias.

is_system no es parámetro a propósito: un rol de sistema es aquel cuya key está escrita literalmente en el código (§4.3) y eso lo decide una migración. Como rbac_roles_guard() lo hace inmutable, un rol creado con is_system = true por error sería irreversible.

Por el guardarraíl is_primary ⟺ is_system, el rol resultante solo puede asignarse como SECUNDARIO: es el mecanismo aditivo de P1/P3. El nombre visible ES el alias (§4.3): un rol llamado "Asesor de logística" con las claves de logística es, él mismo, el alias.

Audita role_created con el conjunto completo de claves, para que §9.4 ③ pueda reconstruir.';


-- -----------------------------------------------------------------------------
-- 3.b — rbac_update_role : editar los metadatos de un rol
-- -----------------------------------------------------------------------------
-- QUÉ SE PUEDE CAMBIAR Y QUÉ NO (§4.3, hecho cumplir EN LA BASE)
--
--   name, description, color, sort_order  → sí, también en los roles de sistema.
--   key                                   → NO, para nadie. No es parámetro.
--   is_system                             → NO, para nadie. No es parámetro.
--
-- Que `key` e `is_system` no sean parámetros no es la única barrera: es la
-- tercera. `rbac_roles_guard()` (Fase 1) rechaza en un trigger BEFORE cambiar
-- is_system de cualquier rol y la key de uno de sistema, y no hay GRANT de
-- UPDATE sobre la tabla para nadie. Tres capas, y la que decide es la del
-- trigger — la que ninguna vía de escritura puede esquivar.
--
-- Por qué `key` tampoco se puede cambiar en un rol ADITIVO, donde §4.3 no lo
-- prohíbe: la key es lo que empareja my_effective_permissions(p_perspective_role)
-- con el rol simulado, o sea lo que viaja en la cookie de perspectiva.
-- Renombrarla deja esas cookies apuntando a un rol inexistente, y el resultado
-- —intersección vacía, la persona se queda sin permisos en la UI— no se parece
-- en nada a la causa. La etiqueta visible es `name`, que sí se edita.
--
-- Dominancia: §4.5 no lista esta operación, porque el diseño no separa editar
-- metadatos de editar permisos. Se aplica igual. No protege de una escalada
-- —renombrar no mueve ninguna capacidad— pero impide que quien no domina el rol
-- `owner` lo renombre a "Asesor" o lo reordene: desfiguraría justamente la
-- pantalla con la que se auditan los permisos. Y no cuesta nada: no existe un
-- caso legítimo donde alguien deba renombrar un rol que no puede administrar.
--
-- SEMÁNTICA DE LOS PARÁMETROS (columna NOT NULL vs. columna nullable):
--   p_name        obligatorio (la columna es NOT NULL).
--   p_description NULL ⇒ se BORRA la descripción (la columna es nullable).
--   p_color       NULL ⇒ se BORRA el color (ídem).
--   p_sort_order  NULL ⇒ se CONSERVA el actual (la columna es NOT NULL, así que
--                 "borrar" no significa nada).
CREATE OR REPLACE FUNCTION "public"."rbac_update_role"(
  "p_role_id"     "uuid",
  "p_name"        "text",
  "p_description" "text"  DEFAULT NULL,
  "p_color"       "text"  DEFAULT NULL,
  "p_sort_order"  integer DEFAULT NULL
) RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_old  record;
  v_name text := btrim(coalesce("p_name", ''));
  v_keys text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_old from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  if v_name = '' then
    raise exception 'El nombre visible del rol es obligatorio.';
  end if;

  select coalesce(array_agg(rp."permission_key"), array[]::text[]) into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('editar el rol "%s"', v_old."name"));

  update public.roles r
     set "name"        = v_name,
         "description" = nullif(btrim(coalesce("p_description", '')), ''),
         "color"       = "p_color",
         "sort_order"  = coalesce("p_sort_order", v_old."sort_order"),
         "updated_by"  = auth.uid()
   where r."id" = "p_role_id";
  -- updated_at lo pone rbac_roles_guard() en el BEFORE, para todas las vías.

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_updated', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_old."key", 'name', v_old."name",
                             'description', v_old."description", 'color', v_old."color",
                             'sort_order', v_old."sort_order"),
          jsonb_build_object('key', v_old."key", 'name', v_name,
                             'description', nullif(btrim(coalesce("p_description", '')), ''),
                             'color', "p_color",
                             'sort_order', coalesce("p_sort_order", v_old."sort_order")));
end;
$$;

ALTER FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) IS
'Edita los metadatos de un rol: name, description, color y sort_order. Gate: rbac.role.write. Dominancia (§4.5, extendida): no se edita un rol cuyos permisos no se posean.

Lo que NO se puede cambiar, para nadie y en ningún rol: `key` e `is_system`. No son parámetros, y además rbac_roles_guard() los bloquea en un trigger BEFORE (§4.3). En los roles de SISTEMA sí se puede cambiar todo lo demás: nombre visible, descripción, color y orden.

`key` tampoco es editable en los roles aditivos, donde §4.3 no lo prohíbe: es la clave con la que my_effective_permissions() empareja la perspectiva, o sea lo que viaja en la cookie. Renombrarla deja esas cookies apuntando a un rol inexistente y la intersección devuelve vacío — un efecto que no se parece a su causa. La etiqueta visible es `name`.

Parámetros: p_name obligatorio; p_description y p_color en NULL BORRAN el valor (columnas nullable); p_sort_order en NULL lo CONSERVA (columna NOT NULL).';


-- -----------------------------------------------------------------------------
-- 3.c — rbac_delete_role : borrar un rol
-- -----------------------------------------------------------------------------
-- §4.5, fila "Borrar rol R": `R ⊑ yo` **y** `not R.is_system`.
--
-- Los roles de sistema no se borran (§4.3) y el motivo no es de seguridad: 11
-- funciones SQL de fan-out nombran sus literales para elegir destinatarios de
-- notificación. Borrar `admin` no rompe ninguna política — deja de notificar
-- EN SILENCIO, porque `insert … select … where role in ('admin','owner')`
-- simplemente no devuelve filas. rbac_roles_guard() lo impide igual en un
-- trigger; acá se anticipa con el mensaje que explica la causa.
--
-- user_roles.role_id es ON DELETE RESTRICT: un rol con usuarios no se borra.
-- Se cuenta antes para poder decir cuántos son, en vez de dejar salir un 23503.
CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid")
RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_old   record;
  v_keys  text[];
  v_users bigint;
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

COMMENT ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") IS
'Borra un rol aditivo. Gate: rbac.role.write. Dominancia (§4.5) + no is_system + sin usuarios asignados.

Los roles de sistema no se borran (§4.3): 11 funciones de fan-out nombran sus literales y borrarlos deja de notificar EN SILENCIO. rbac_roles_guard() lo impide igual; acá se anticipa con el motivo.

Un rol asignado no se borra (user_roles.role_id es ON DELETE RESTRICT): se cuenta antes para decir a cuántas personas, en vez de dejar salir un 23503 sin contexto. Sus role_permissions sí se van por cascada.

Audita role_deleted con el rol completo y su lista de permisos: es lo que hace reconstruible el estado anterior (§9.4 ③).';


-- -----------------------------------------------------------------------------
-- 3.d — rbac_set_role_permissions : la matriz rol × permiso
-- -----------------------------------------------------------------------------
-- Reemplazo COMPLETO del conjunto, no un diff. Es el contrato natural de la
-- pantalla de §8.2 ② (una grilla de toggles con guardado explícito) y es
-- idempotente: reenviar el mismo conjunto no cambia nada ni audita de más.
--
-- 🔴 DOMINANCIA **ANTES Y DESPUÉS** (§4.5). Las dos condiciones son necesarias
-- y ninguna implica a la otra:
--
--   · "antes"  — sin ella, un admin **vacía el rol owner**. No gana nada para
--     sí mismo: destruye el sistema. Es denegación de servicio, no escalada, y
--     es igual de fatal. Es el caso que el documento usa para justificar que la
--     regla simple ("no otorgar lo que no tengo") está incompleta.
--   · "después" — sin ella, un admin le agrega una clave que no tiene a un rol
--     vacío que él mismo creó (que sí domina) y se la da a un cómplice. La
--     condición "después" lo detiene: el rol resultante ya no está dominado.
--
-- REFUERZO SOBRE `owner` (§9.1): las tres claves rbac.* son intocables en ese
-- rol. Acá se anticipa con un mensaje claro; el CONSTRAINT TRIGGER es el que
-- decide y cubre también las vías que no pasan por esta función.
CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"(
  "p_role_id" "uuid", "p_permission_keys" "text"[]
) RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role    record;
  v_before  text[];
  v_after   text[];
  v_unknown text[];
  v_added   text[];
  v_removed text[];
  v_missing text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_after
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_before
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_after) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo es fijo por código (§4.6): se siembra por migración y la UI lo muestra en modo lectura.';
  end if;

  -- Las DOS condiciones de §4.5, en el orden en que ayudan a entender el error.
  perform public.rbac_assert_dominates_keys(
    v_before, format('modificar los permisos del rol "%s"', v_role."name"));
  perform public.rbac_assert_dominates_keys(
    v_after, format('dejar al rol "%s" con esos permisos', v_role."name"));

  -- Refuerzo de §9.1 sobre el rol owner, anticipado.
  if v_role."key" = 'owner' and v_role."is_system" then
    select coalesce(array_agg(k order by k), array[]::text[]) into v_missing
      from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
     where k <> all (v_after);

    if array_length(v_missing, 1) is not null then
      raise exception
        'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
        array_to_string(v_missing, ', ')
        using errcode = '23514';
    end if;
  end if;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_added
    from unnest(v_after) k where k <> all (v_before);
  select coalesce(array_agg(k order by k), array[]::text[]) into v_removed
    from unnest(v_before) k where k <> all (v_after);

  if array_length(v_added, 1) is null and array_length(v_removed, 1) is null then
    return;  -- idempotente: nada que hacer, nada que auditar.
  end if;

  delete from public.role_permissions rp
   where rp."role_id" = "p_role_id" and rp."permission_key" <> all (v_after);

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select "p_role_id", k, auth.uid() from unnest(v_added) k;

  -- El mensaje útil de §9.2.1 antes del error de constraint. p_self = false:
  -- vaciar un rol no es "quitarme algo a mí", aunque el efecto me alcance.
  perform public.rbac_assert_permission_admin_remains(false);

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_permissions_changed', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_before)),
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_after),
                             'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)));
end;
$$;

ALTER FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) IS
'Reemplaza COMPLETO el conjunto de permisos de un rol (no es un diff). Gate: rbac.role.write. Idempotente: reenviar el mismo conjunto no escribe ni audita.

Dominancia ANTES y DESPUÉS (§4.5), y las dos condiciones son necesarias: sin la de "antes" un admin puede VACIAR el rol owner —no escala, pero destruye el sistema—; sin la de "después" puede agregarle a un rol vacío propio una clave que no tiene y dársela a un cómplice.

Refuerzo de §9.1: el rol de sistema owner no puede quedarse sin rbac.role.read, rbac.role.write ni rbac.user_role.write. Acá se anticipa con un mensaje claro; el CONSTRAINT TRIGGER diferido es el que decide.

Audita role_permissions_changed con el conjunto anterior completo más added/removed.';


-- -----------------------------------------------------------------------------
-- 3.e — rbac_grant_role : asignarle un rol a alguien
-- -----------------------------------------------------------------------------
-- 🔴 EL PUNTO MÁS DELICADO DE ESTA MIGRACIÓN: EL BUG DE RETENCIÓN.
--
-- La Fase 1 encontró que degradar el rol primario a secundario dejaba a un
-- admin pasado a advisor CONSERVANDO sus permisos, porque los permisos son la
-- UNIÓN de los de todos los roles (§4.4) y una unión no resta. Se resolvió
-- haciendo que rbac_sync_user_primary_role() BORRE el rol de sistema anterior
-- en vez de degradarlo.
--
-- Esta RPC podría reintroducir la misma clase de problema por otra vía, y por
-- eso NO escribe user_roles cuando el rol es de sistema:
--
--   · rol de SISTEMA  → es un cambio de ROL BASE. Se escribe `profiles.role` y
--     se deja que el sincronizador de la Fase 1 haga el trabajo: borra el rol
--     de sistema anterior e inserta el nuevo como primario. Un solo camino,
--     el mismo que usan set_user_role(), handle_new_user(), el seed y cualquier
--     PATCH directo. La persona queda con los permisos del rol nuevo MÁS sus
--     roles aditivos, nunca con residuos del anterior.
--
--     (Además, escribir user_roles directamente ni siquiera funcionaría: el
--     índice único parcial user_roles_one_primary_per_user_idx no es diferible,
--     así que insertar un segundo primario falla en el acto. Duplicar la lógica
--     de borrar-y-insertar acá sería una segunda implementación del mismo
--     invariante, que es exactamente como se reintroducen estos bugs.)
--
--   · rol ADITIVO → una fila en user_roles con is_primary = false. Los roles
--     aditivos SOBREVIVEN al cambio de rol base, que es el punto de P1.
--
-- AUTOASIGNACIÓN. Prohibida para los roles de sistema, que es la regla vigente
-- de set_user_role() ("No puedes cambiar tu propio rol", §11 P7). Permitida
-- para los aditivos, porque la dominancia la vuelve un no-op de permisos: si
-- domino R, permisos(R) ⊆ permisos(yo) y la unión no agrega nada. Lo único que
-- cambia es qué insignia se muestra.
CREATE OR REPLACE FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid")
RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role   record;
  v_target record;
  v_keys   text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  select p."id", p."role", p."full_name" into v_target
    from public.profiles p where p."id" = "p_user_id";
  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('asignar el rol "%s"', v_role."name"));

  if v_role."is_system" then
    -- Cambio de rol base.
    if "p_user_id" = auth.uid() then
      raise exception 'No puedes cambiar tu propio rol'
        using hint = 'Es la misma regla que set_user_role() (§11 P7). Los roles aditivos sí podés asignártelos: la dominancia los vuelve un no-op de permisos.';
    end if;

    if v_target."role"::text = v_role."key" then
      return;  -- idempotente
    end if;

    -- Una sola escritura. El sincronizador de la Fase 1 borra el rol de sistema
    -- anterior e inserta el nuevo: sin residuo, sin retención de permisos.
    update public.profiles p
       set "role" = v_role."key"::public.user_role
     where p."id" = "p_user_id";

    insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
    values ('user_role_granted', auth.uid(), 'profiles', "p_user_id",
            jsonb_build_object('role', v_target."role", 'is_primary', true),
            jsonb_build_object('role', v_role."key", 'is_primary', true,
                               'permissions', to_jsonb(v_keys)));
    return;
  end if;

  -- Rol aditivo.
  insert into public.user_roles ("user_id", "role_id", "is_primary", "granted_by")
  values ("p_user_id", "p_role_id", false, auth.uid())
  on conflict ("user_id", "role_id") do nothing;

  if not found then
    return;  -- idempotente: ya lo tenía.
  end if;

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "new_data")
  values ('user_role_granted', auth.uid(), 'profiles', "p_user_id",
          jsonb_build_object('role', v_role."key", 'is_primary', false,
                             'permissions', to_jsonb(v_keys)));
end;
$$;

ALTER FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") IS
'Le asigna un rol a una persona. Gate: rbac.user_role.write. Dominancia (§4.5): no se otorga un rol con permisos que no se poseen — con el seed vigente, eso reproduce exactamente el candado hardcodeado de set_user_role() (un admin no puede otorgar owner). Idempotente.

Rol de SISTEMA ⇒ es un cambio de ROL BASE, y se hace escribiendo profiles.role: el sincronizador de la Fase 1 borra el rol de sistema anterior e inserta el nuevo. NO se escribe user_roles a mano, para no reintroducir el bug de retención de permisos que la Fase 1 cerró (la unión no resta) ni duplicar la lógica del invariante; además el índice único parcial de rol primario no es diferible y rechazaría un segundo primario.

Rol ADITIVO ⇒ fila con is_primary = false. Sobrevive a los cambios de rol base, que es el punto de P1/P3.

Autoasignación: prohibida para los roles de sistema (regla vigente de set_user_role, §11 P7); permitida para los aditivos, donde la dominancia la vuelve un no-op de permisos.';


-- -----------------------------------------------------------------------------
-- 3.f — rbac_revoke_role : quitarle un rol a alguien
-- -----------------------------------------------------------------------------
-- §4.5 pide dominancia también para revocar, y el motivo es el mismo que para
-- editar: sin ella un admin le quita el rol `owner` al dueño. No escala, pero
-- destruye el sistema.
--
-- Un rol de SISTEMA no se revoca: se REEMPLAZA. Revocarlo dejaría a la persona
-- sin rol primario y sin profiles.role coherente, y el error saldría del
-- CONSTRAINT TRIGGER de coherencia al COMMIT ("quedaría con 0 roles
-- primarios") — técnicamente correcto e inútil para quien lo lee. Se rechaza
-- antes, diciendo qué hacer en su lugar.
--
-- AUTORREVOCACIÓN: permitida, con el freno de §9.2.1. Es el mecanismo con el
-- que alguien le pasa la administración a otra persona, y el diseño lo
-- contempla explícitamente ("podés quitarte roles, salvo el último que te da
-- rbac.*"). Es la respuesta a §11 P7: la regla dura de set_user_role() se
-- conserva para el rol BASE y se reemplaza por la fina para los aditivos.
CREATE OR REPLACE FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid")
RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role   record;
  v_keys   text[];
  v_exists boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  if not exists (select 1 from public.profiles p where p."id" = "p_user_id") then
    raise exception 'Usuario no encontrado';
  end if;

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('quitar el rol "%s"', v_role."name"));

  if v_role."is_system" then
    raise exception
      'El rol de sistema "%" es el rol base de la persona y no se revoca: se reemplaza.', v_role."key"
      using hint = 'Asignale otro rol de sistema con rbac_grant_role(): el sincronizador quita el anterior y deja el nuevo, sin residuos.';
  end if;

  select exists (
    select 1 from public.user_roles ur
     where ur."user_id" = "p_user_id" and ur."role_id" = "p_role_id"
  ) into v_exists;

  if not v_exists then
    return;  -- idempotente: no lo tenía.
  end if;

  delete from public.user_roles ur
   where ur."user_id" = "p_user_id" and ur."role_id" = "p_role_id";

  -- §9.2.1 con la redacción que corresponda.
  perform public.rbac_assert_permission_admin_remains("p_user_id" = auth.uid());

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data")
  values ('user_role_revoked', auth.uid(), 'profiles', "p_user_id",
          jsonb_build_object('role', v_role."key", 'is_primary', false,
                             'permissions', to_jsonb(v_keys)));
end;
$$;

ALTER FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") IS
'Le quita un rol aditivo a una persona. Gate: rbac.user_role.write. Dominancia (§4.5): sin ella un admin podría quitarle el rol owner al dueño — no escala, pero destruye el sistema. Idempotente.

Un rol de SISTEMA no se revoca: se reemplaza con rbac_grant_role(), porque revocarlo dejaría a la persona sin rol primario y el error saldría del invariante de coherencia al COMMIT, con un mensaje que no dice qué hacer.

Autorrevocación permitida, con el freno de §9.2.1: no podés quitarte el último rol que te da rbac.*. Es el mecanismo para pasarle la administración a otra persona, y es la respuesta a §11 P7 — la regla dura de set_user_role() se conserva para el rol base y se reemplaza por la fina para los aditivos.

Audita user_role_revoked con las claves que la persona pierde por esta vía.';


-- =============================================================================
-- 4. `enforced_at`: las 3 claves rbac.* dejan de estar pendientes
-- =============================================================================
-- §4.6: cada permiso declara DÓNDE se aplica, y esa columna es lo que hace
-- honesta la posición "el catálogo no se administra desde la UI". Hasta ahora
-- las tres decían "pendiente: se aplicará en las RPC de otorgamiento (§4.5)".
-- Dos ya no lo están.
--
-- `rbac.role.read` SIGUE PENDIENTE, y se dice con todas las letras: las cuatro
-- políticas de SELECT del RBAC son `USING (true)` para authenticated, así que
-- hoy esa clave no impide leer nada. Restringirlas mueve filas del baseline y
-- es una decisión de las Fases 4–7. Declararlo es exactamente lo que §4.6 pide
-- para no producir "un toggle que parece proteger algo y no protege nada".
UPDATE "public"."permissions"
   SET "enforced_at" = 'fn:rbac_create_role; fn:rbac_update_role; fn:rbac_delete_role; fn:rbac_set_role_permissions'
 WHERE "key" = 'rbac.role.write';

UPDATE "public"."permissions"
   SET "enforced_at" = 'fn:rbac_grant_role; fn:rbac_revoke_role'
 WHERE "key" = 'rbac.user_role.write';

UPDATE "public"."permissions"
   SET "enforced_at" = 'pendiente: la lectura del catálogo RBAC es abierta a authenticated (roles/permissions/role_permissions/user_roles: leer, USING true). Esta clave hoy solo gobierna qué muestra la UI; su punto de enforcement llega si las Fases 4-7 restringen esas 4 políticas.'
 WHERE "key" = 'rbac.role.read';


-- =============================================================================
-- 5. PRIVILEGIOS DE EJECUCIÓN
-- =============================================================================
-- La lección medida de 20260803180000: hay que revocar a PUBLIC **además** de a
-- anon. PostgreSQL concede EXECUTE a PUBLIC por defecto en toda función nueva y
-- `anon` es parte de PUBLIC, así que un `REVOKE … FROM anon` deja intacto el
-- término `=X/postgres` y no cierra nada. Las ALTER DEFAULT PRIVILEGES de esa
-- migración ya deberían cubrirlo; se revoca explícito igual, y el punto 6.a
-- VERIFICA el ACL efectivo consultándolo en vez de asumirlo.
--
-- Los cuatro helpers internos no reciben EXECUTE de nadie: los invocan las RPC,
-- que corren como `postgres`. Menos puertas, menos superficie.

REVOKE ALL ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."rbac_capture_permission_admin_state"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_capture_permission_admin_state"() FROM "anon", "authenticated";

-- Las dos de lectura que la UI sí necesita.
REVOKE ALL ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_permission_admin_count"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_permission_admin_count"() FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_permission_admin_count"() TO "authenticated", "service_role";

-- Las seis RPC de escritura.
REVOKE ALL ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM "anon";
GRANT EXECUTE ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "authenticated", "service_role";


-- =============================================================================
-- 6. VERIFICACIONES EN LÍNEA — la migración falla si alguna no se cumple
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 6.a — El ACL efectivo, consultado y no asumido
-- -----------------------------------------------------------------------------
-- has_function_privilege() resuelve la pertenencia a PUBLIC, así que detecta el
-- caso que hizo fracasar el primer intento de 20260803180000.
DO $acl$
declare
  f     record;
  v_bad integer := 0;
begin
  for f in
    select * from (values
      ('public.rbac_permissions_i_lack(text[])',                            false),
      ('public.rbac_assert_permission(text)',                               false),
      ('public.rbac_assert_dominates_keys(text[],text)',                    false),
      ('public.rbac_assert_permission_admin_remains(boolean)',              false),
      ('public.rbac_guard_permission_admin_exists()',                       false),
      ('public.rbac_capture_permission_admin_state()',                      false),
      ('public.rbac_role_is_dominated_by_me(uuid)',                         true),
      ('public.rbac_permission_admin_count()',                              true),
      ('public.rbac_create_role(text,text,text,text,integer,text[])',       true),
      ('public.rbac_update_role(uuid,text,text,text,integer)',              true),
      ('public.rbac_delete_role(uuid)',                                     true),
      ('public.rbac_set_role_permissions(uuid,text[])',                     true),
      ('public.rbac_grant_role(uuid,uuid)',                                 true),
      ('public.rbac_revoke_role(uuid,uuid)',                                true)
    ) v(sig, authenticated_expected)
  loop
    if has_function_privilege('anon', f.sig, 'EXECUTE') then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13: anon PUEDE ejecutar % — el REVOKE no cerró (¿término de PUBLIC?).', f.sig;
    end if;

    if has_function_privilege('authenticated', f.sig, 'EXECUTE') <> f.authenticated_expected then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13: authenticated tiene EXECUTE sobre % = % y se esperaba %.',
        f.sig, not f.authenticated_expected, f.authenticated_expected;
    end if;
  end loop;

  if v_bad > 0 then
    raise exception 'RBAC P13: % comprobación(es) de ACL fallaron.', v_bad;
  end if;

  raise notice 'RBAC P13: ACL verificado — anon no ejecuta ninguna de las 14 funciones nuevas; authenticated ejecuta las 8 públicas y ninguna de las 6 internas.';
end
$acl$;


-- -----------------------------------------------------------------------------
-- 6.b — El estado de partida
-- -----------------------------------------------------------------------------
-- ⚠ En un `supabase db reset` este archivo se aplica ANTES del seed, sobre una
-- base con CERO perfiles: no hay administrador porque no hay nadie, y eso no es
-- una violación. Por eso el chequeo de la población se exige solo cuando ya hay
-- perfiles; el del rol `owner` se exige siempre, porque role_permissions viene
-- sembrado desde la Fase 2 y no depende de que existan usuarios.
DO $inv$
declare
  v_n       bigint;
  v_people  bigint;
  v_missing text[];
begin
  select count(*) into v_people from public.profiles;
  v_n := public.rbac_permission_admin_count();

  if v_people = 0 then
    raise notice 'RBAC P13: base sin perfiles (arranque). El invariante de §9.1 se evaluará cuando el seed cree el primer usuario.';
  elsif v_n = 0 then
    raise exception
      'RBAC P13: hay % perfil(es) pero ninguno puede administrar permisos (no bloqueado con rbac.role.write Y rbac.user_role.write). El invariante de §9.1 nacería violado.', v_people;
  else
    raise notice 'RBAC P13: % de % persona(s) pueden administrar permisos.', v_n, v_people;
  end if;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_missing
    from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
   where not exists (
     select 1 from public.role_permissions rp
       join public.roles r on r."id" = rp."role_id"
      where r."key" = 'owner' and rp."permission_key" = k);

  if array_length(v_missing, 1) is not null then
    raise exception 'RBAC P13: el rol owner no tiene %.', array_to_string(v_missing, ', ');
  end if;

  raise notice 'RBAC P13: el rol owner conserva las 3 claves rbac.*.';
end
$inv$;


-- -----------------------------------------------------------------------------
-- 6.c — Dominancia y retención, PROBADAS de verdad (no argumentadas)
-- -----------------------------------------------------------------------------
-- Todo el bloque corre dentro de una subtransacción que se aborta a propósito
-- con el error sintético RBP13 — la misma técnica de scripts/rbac-smoke.sql.
-- No queda ni una fila; lo único que avanza son las secuencias (nextval no es
-- transaccional), que es inofensivo y conocido.
--
-- Se prueban las dos cosas que el encargo pide demostrar y que ningún chequeo
-- estructural puede sustituir:
--
--   ① DOMINANCIA — un admin no puede tocar el rol owner (asignarlo, vaciarlo,
--     renombrarlo) y un owner sí.
--   ② RETENCIÓN — cambiarle el rol base a alguien que además tiene un rol
--     aditivo lo deja EXACTAMENTE con los permisos del rol nuevo más los del
--     aditivo, sin residuos del anterior. Es la clase de bug que la Fase 1
--     encontró; acá se verifica que las RPC nuevas no la reintroduzcan.
--
-- ⚠ EN UN `supabase db reset` ESTE BLOQUE SE SALTEA SOLO, y hay que saberlo:
-- las migraciones corren antes del seed, así que no hay perfiles con los que
-- probar y sale por el `return` de arriba dejando un NOTICE. Donde sí corre
-- —y donde más importa— es al aplicar la migración sobre una base poblada:
-- producción. Si alguna de estas comprobaciones fallara ahí, el despliegue
-- aborta. La verificación equivalente para el reset es externa: por HTTP con
-- JWT firmado, documentada en docs/rbac/README.md.
--
-- ⚠ UN DETALLE QUE HACE FALTA PARA QUE ESTA PRUEBA PRUEBE LO QUE DICE.
--   Con el seed vigente, `admin` NO tiene rbac.role.write (solo
--   rbac.user_role.write, decisión de §11 P6). Si se le pidiera a un admin que
--   vacíe el rol owner, lo frenaría el GATE DE PERMISO —42501, sí, pero por la
--   clave faltante— y la dominancia no llegaría a evaluarse nunca: la prueba
--   pasaría sin probar nada. Por eso el bloque le da primero al admin un rol
--   aditivo que contiene rbac.role.write, y recién entonces mide. Así el 42501
--   que sale es, verificado contra el texto del mensaje, el de la dominancia.
DO $probe$
declare
  v_owner    uuid;
  v_admin    uuid;
  v_advisor  uuid;
  v_role_own uuid;
  v_role_adv uuid;
  v_role_adm uuid;
  v_rw       uuid;
  v_extra    uuid;
  v_adm_keys text[];
  v_perms    text[];
  v_bad      integer := 0;
  v_err      text;
  v_sqlst    text;
  v_msg      text;
begin
  select p."id" into v_owner   from public.profiles p where p."role" = 'owner'   and not p."is_blocked" order by p."id" limit 1;
  select p."id" into v_admin   from public.profiles p where p."role" = 'admin'   and not p."is_blocked" order by p."id" limit 1;
  select p."id" into v_advisor from public.profiles p where p."role" = 'advisor' and not p."is_blocked" order by p."id" limit 1;
  select r."id" into v_role_own from public.roles r where r."key" = 'owner';
  select r."id" into v_role_adm from public.roles r where r."key" = 'admin';
  select r."id" into v_role_adv from public.roles r where r."key" = 'advisor';

  if v_owner is null or v_admin is null or v_advisor is null then
    raise notice 'RBAC P13: faltan perfiles de alguno de los 3 roles — pruebas 6.c omitidas.';
    return;
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_adm_keys
    from public.role_permissions rp where rp."role_id" = v_role_adm;

  begin
    -- =====================================================================
    -- ① DOMINANCIA — un admin contra el rol owner
    -- =====================================================================

    -- ①.0 Con lo que el admin tiene HOY (rbac.user_role.write y nada más):
    --     otorgar el rol owner cae por DOMINANCIA, no por el gate de permiso.
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);
    begin
      perform public.rbac_grant_role(v_advisor, v_role_own);
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (1.0): un admin PUDO otorgar el rol owner.';
    exception when sqlstate '42501' then
      v_err := sqlerrm;
      if v_err not like '%dominancia%' then
        v_bad := v_bad + 1;
        raise warning 'RBAC P13 (1.0): denegado, pero NO por dominancia (%).', v_err;
      end if;
    end;

    -- ①.1 El owner le presta al admin un rol aditivo con rbac.role.write, para
    --     que el gate deje de ser lo que frena y la dominancia quede expuesta.
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    v_rw := public.rbac_create_role(
      'probe_role_writer', 'Sonda: administra roles',
      'Rol de prueba de la migración; la sonda entera se revierte.',
      null, 1, array['rbac.role.write']);
    perform public.rbac_grant_role(v_admin, v_rw);

    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin), true);

    -- ①.2 Vaciar el rol owner. Es el caso con el que §4.5 justifica que la
    --     regla simple ("no otorgar lo que no tengo") está incompleta.
    begin
      perform public.rbac_set_role_permissions(v_role_own, array[]::text[]);
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (1.2): un admin con rbac.role.write PUDO vaciar el rol owner.';
    exception when sqlstate '42501' then
      v_err := sqlerrm;
      if v_err not like '%dominancia%' then
        v_bad := v_bad + 1;
        raise warning 'RBAC P13 (1.2): denegado, pero NO por dominancia (%).', v_err;
      end if;
    end;

    -- ①.3 Modificar (renombrar) el rol owner.
    begin
      perform public.rbac_update_role(v_role_own, 'Renombrado por un admin');
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (1.3): un admin con rbac.role.write PUDO renombrar el rol owner.';
    exception when sqlstate '42501' then
      v_err := sqlerrm;
      if v_err not like '%dominancia%' then
        v_bad := v_bad + 1;
        raise warning 'RBAC P13 (1.3): denegado, pero NO por dominancia (%).', v_err;
      end if;
    end;

    -- ①.4 Y sí puede con lo que domina. Si esto fallara, la regla sería más
    --     restrictiva de lo que dice y la pantalla no serviría para nada.
    begin
      perform public.rbac_update_role(v_rw, 'Sonda: administra roles (renombrada)');
    exception when others then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (1.4): un admin NO pudo editar un rol que sí domina (%).', sqlerrm;
    end;

    -- =====================================================================
    -- ② EL OWNER HACE LO QUE AL ADMIN SE LE NEGÓ
    -- =====================================================================
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_owner), true);

    -- ②.1 Renombrar el rol owner: permitido (es un rol de sistema, pero §4.3
    --     autoriza name/description/color/sort_order).
    begin
      perform public.rbac_update_role(v_role_own, 'Dueño (renombrado por el owner)');
    exception when others then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (2.1): el owner NO pudo renombrar su propio rol (%).', sqlerrm;
    end;

    -- ②.2 Vaciarlo sigue siendo imposible INCLUSO para el owner, y no por
    --     dominancia (se domina a sí mismo) sino por el refuerzo de §9.1.
    begin
      perform public.rbac_set_role_permissions(v_role_own, array[]::text[]);
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (2.2): el owner PUDO vaciar su propio rol — el refuerzo de §9.1 no frenó.';
    exception when sqlstate '23514' then
      v_err := sqlerrm;
      if v_err not like '%9.1%' then
        v_bad := v_bad + 1;
        raise warning 'RBAC P13 (2.2): denegado, pero NO por el refuerzo de §9.1 (%).', v_err;
      end if;
    end;

    -- ②.3 Editar permisos de un rol que domina: quitar una clave del rol admin
    --     y reponerla. Prueba las dos direcciones de la dominancia (antes y
    --     después) sobre un caso legítimo.
    --     ⚠ NO se prueba quitándole claves al rol OWNER: eso dejaría al propio
    --     owner sin ellas, y reponerlas fallaría por la condición "después" —
    --     es el caso huérfano que §4.5 anota como sacrificio del modelo.
    begin
      perform public.rbac_set_role_permissions(
        v_role_adm, (select array_agg(k) from unnest(v_adm_keys) k where k <> 'logistics.catalog.write'));
      perform public.rbac_set_role_permissions(v_role_adm, v_adm_keys);
    exception when others then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (2.3): el owner NO pudo editar los permisos del rol admin (%).', sqlerrm;
    end;

    -- ②.4 Otorgar el rol owner: permitido.
    begin
      perform public.rbac_grant_role(v_advisor, v_role_own);
    exception when others then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (2.4): el owner NO pudo otorgar el rol owner (%).', sqlerrm;
    end;

    if (select p."role"::text from public.profiles p where p."id" = v_advisor) <> 'owner' then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (2.4): el rol base no quedó en owner.';
    end if;

    -- =====================================================================
    -- ③ RETENCIÓN — cambiar el rol base no deja residuos del anterior
    -- =====================================================================
    perform public.rbac_grant_role(v_advisor, v_role_adv);

    v_extra := public.rbac_create_role(
      'probe_logistica', 'Sonda de logística',
      'Rol de prueba de la migración; se revierte.',
      '#123456', 5, array['logistics.expense.write', 'logistics.margin.read']);
    perform public.rbac_grant_role(v_advisor, v_extra);

    select coalesce(array_agg(distinct rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_perms
      from public.user_roles ur
      join public.role_permissions rp on rp."role_id" = ur."role_id"
     where ur."user_id" = v_advisor;

    if v_perms <> array['logistics.expense.write', 'logistics.margin.read'] then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.1): asesor + rol aditivo -> % (se esperaban las 2 claves de la sonda).', v_perms;
    end if;

    -- Ascenso a admin: gana las de admin y CONSERVA el aditivo.
    perform public.rbac_grant_role(v_advisor, v_role_adm);

    select coalesce(array_agg(distinct rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_perms
      from public.user_roles ur
      join public.role_permissions rp on rp."role_id" = ur."role_id"
     where ur."user_id" = v_advisor;

    if not ('rbac.user_role.write' = any (v_perms)) then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.2): tras el ascenso a admin NO tiene rbac.user_role.write. Permisos: %.', v_perms;
    end if;
    if not ('logistics.margin.read' = any (v_perms)) then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.2): el rol ADITIVO no sobrevivió al cambio de rol base. Permisos: %.', v_perms;
    end if;

    -- Vuelta a asesor: pierde TODO lo de admin y conserva SOLO el aditivo.
    -- Es exactamente el bug de retención que encontró la Fase 1, medido por la
    -- vía nueva.
    perform public.rbac_grant_role(v_advisor, v_role_adv);

    select coalesce(array_agg(distinct rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_perms
      from public.user_roles ur
      join public.role_permissions rp on rp."role_id" = ur."role_id"
     where ur."user_id" = v_advisor;

    if v_perms <> array['logistics.expense.write', 'logistics.margin.read'] then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.3): RETENCION — al volver a asesor quedó con % en vez de solo las 2 claves del rol aditivo.', v_perms;
    end if;

    if (select p."role"::text from public.profiles p where p."id" = v_advisor) <> 'advisor' then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.4): profiles.role no volvió a advisor.';
    end if;
    if (select count(*) from public.user_roles ur where ur."user_id" = v_advisor and ur."is_primary") <> 1 then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (3.4): el usuario no quedó con exactamente 1 rol primario.';
    end if;

    -- =====================================================================
    -- ④ Un rol de SISTEMA no se revoca: se reemplaza (mensaje útil antes de
    --    que el invariante de coherencia hable de "0 roles primarios").
    -- =====================================================================
    begin
      perform public.rbac_revoke_role(v_advisor, v_role_adv);
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (4): se pudo REVOCAR un rol de sistema; la persona quedaría sin rol primario.';
    exception when others then
      if sqlerrm not like '%no se revoca%' then
        v_bad := v_bad + 1;
        raise warning 'RBAC P13 (4): falló por otro motivo (%).', sqlerrm;
      end if;
    end;

    -- ⑤ El aditivo sí se revoca, y deja a la persona con lo que corresponde.
    perform public.rbac_revoke_role(v_advisor, v_extra);

    select coalesce(array_agg(distinct rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_perms
      from public.user_roles ur
      join public.role_permissions rp on rp."role_id" = ur."role_id"
     where ur."user_id" = v_advisor;

    if array_length(v_perms, 1) is not null then
      v_bad := v_bad + 1;
      raise warning 'RBAC P13 (5): tras revocar el aditivo, el asesor quedó con % en vez de ninguno.', v_perms;
    end if;

    perform set_config('request.jwt.claims', '', true);
    raise exception 'rbac p13 rollback' using errcode = 'RBP13';
  exception
    when sqlstate 'RBP13' then
      null;
    when others then
      v_sqlst := sqlstate; v_msg := sqlerrm;
      perform set_config('request.jwt.claims', '', true);
      raise exception 'RBAC P13: la sonda 6.c falló de forma inesperada (% — %).', v_sqlst, v_msg;
  end;

  perform set_config('request.jwt.claims', '', true);

  if v_bad > 0 then
    raise exception 'RBAC P13: % comprobación(es) de dominancia/retención fallaron.', v_bad;
  end if;

  raise notice 'RBAC P13: verificadas la dominancia (3 denegaciones a un admin CON rbac.role.write + 1 operación permitida sobre un rol que sí domina + las 4 del owner), el refuerzo de §9.1 sobre el rol owner, la retención (rol base cambiado 4 veces, aditivo intacto, cero residuo) y "un rol de sistema no se revoca".';
end
$probe$;
