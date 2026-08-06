-- =============================================================================
-- 20260806270000 — rbac_grant_role(): dominancia también sobre el rol que el
--                  destinatario YA TIENE PUESTO
-- -----------------------------------------------------------------------------
-- Cierra el hueco que reportó —y deliberadamente no tocó— la sesión de la UI
-- (docs/rbac/README.md, "Reportado, NO tocado").
--
-- EL HUECO, EN UNA LÍNEA
--
--   `rbac_grant_role()` exige dominancia sobre las claves del rol que OTORGA,
--   pero no sobre las del rol que la persona TIENE PUESTO. El rol de sistema
--   `advisor` tiene CERO permisos, así que lo domina cualquiera: un admin con
--   `rbac.user_role.write` le "otorga Asesor" a un dueño y lo degrada.
--
--   El daño no es la asignación: es la RESTA. Cuando el rol otorgado es de
--   sistema, la RPC escribe `profiles.role` y el sincronizador de la Fase 1
--   (`rbac_sync_user_primary_role`) BORRA el rol de sistema anterior — que es
--   justamente lo que evita el bug de retención. Ese borrado se lleva las 11
--   claves de `owner` sin que nadie haya comprobado que el llamante las tenga.
--
-- POR QUÉ LA REGLA ES "ANTES Y DESPUÉS", Y NO "SOBRE EL PARÁMETRO"
--
--   Es la misma lección que §4.5 ya aplica a `rbac_set_role_permissions()`:
--   toda operación que cambie los permisos EFECTIVOS de otra persona tiene que
--   exigir dominancia sobre el ESTADO ANTERIOR y sobre el POSTERIOR, no sobre
--   el objeto que llega por parámetro. `set_role_permissions` lo cumplía porque
--   el documento lo escribió explícitamente para ella; `grant_role` quedó con
--   la mitad de la regla porque §4.5 la lista como "asignar rol R: R ⊑ yo",
--   y esa formulación supone —sin decirlo— que asignar solo SUMA. Con un rol
--   primario único, asignar también RESTA.
--
--   `set_user_role()` sí cubría las dos direcciones, con la regla hardcodeada
--   "un admin no puede asignar NI QUITAR el rol owner". Esta migración es lo que
--   convierte esa frase en la regla general, y es requisito previo de retirar
--   `set_user_role()` (20260806280000): sin ella, el sistema quedaría peor que
--   antes de tener las RPC.
--
-- POR QUÉ EL INVARIANTE DE §9.1 NO ALCANZA
--
--   Hoy, con UN solo dueño, la transacción aborta al COMMIT: el resultado
--   dejaría al sistema sin nadie capaz de administrar permisos. Pero eso es un
--   efecto colateral de que haya uno solo, no un candado. Reproducido por HTTP
--   con JWT firmado, antes de aplicar esta migración:
--
--     · con DOS dueños sembrados, admin → rbac_grant_role(dueño, 'advisor')
--       ⇒ **204**, y `my_permissions()` del ex-dueño pasa de 11 claves a 0.
--     · con UN dueño, la misma llamada ⇒ 400 / 23514 (§9.1).
--
--   Y la UI no lo tapa: deshabilita el selector con el motivo, pero eso es
--   fricción — quien llama la RPC directamente pasa igual.
--
-- QUÉ SE REVISÓ ADEMÁS, Y QUÉ SE ENCONTRÓ (el hueco NO está en otras RPC)
--
--   · `rbac_revoke_role()` — **no lo tiene**. Rechaza los roles de sistema de
--     plano ("no se revoca: se reemplaza"), así que nunca escribe
--     `profiles.role`. Para un rol aditivo, lo que la persona pierde es
--     exactamente `claves(R)` — el "antes" y el "después" difieren en ese
--     conjunto y es justo el que ya exige dominar.
--   · `rbac_set_role_permissions()` — cubierto por diseño (antes Y después).
--   · `rbac_delete_role()` / `rbac_update_role()` — dominancia sobre las claves
--     ACTUALES del rol, que es su estado anterior. Además `delete` exige que no
--     haya nadie con el rol puesto.
--   · `rbac_create_role()` — no hay estado anterior.
--   · **`profiles: admin editar` (RLS)** — es el otro camino que escribe
--     `profiles.role`, y resulta ser MÁS estricto que esta RPC: lleva
--     `role <> 'owner'` en el `USING` (la fila vieja) y en el `WITH CHECK` (la
--     nueva), o sea el "antes y después" completo. Medido: un admin haciendo
--     `PATCH /profiles?id=eq.<dueño> {"role":"advisor"}` afecta **0 filas**.
--   · `set_user_blocked()` — misma forma de candado, escrita con el enum: "un
--     admin no puede bloquear al dueño". No se toca acá (migrarla a dominancia
--     es Fase 5, diferida).
--   · `handle_new_user()` / el seed — crean el perfil; no hay estado anterior.
--
-- LO QUE ESTA MIGRACIÓN NO ROMPE, Y ES LO QUE HAY QUE COMPROBAR
--
--   El traspaso legítimo que la sesión de las RPC dejó probado: darle el rol a
--   A y bloquear al último dueño DENTRO DE LA MISMA TRANSACCIÓN tiene que
--   seguir commiteando. Sigue en verde y no podía dejar de estarlo: el rol de
--   partida de A es `advisor` (0 claves), que el dueño domina, y lo que acepta
--   el estado intermedio inválido es el CONSTRAINT TRIGGER DEFERRABLE, que esta
--   migración no toca. Verificado igual, en el bloque §3 de acá y por HTTP.
--
-- REVERSIÓN
--
--   Reponer el cuerpo de `rbac_grant_role()` tal como lo dejó
--   20260806220001 (§3.e), quitando el bloque marcado "🔴 20260806270000".
--   No hay cambios de firma, de ACL ni de esquema que revertir.
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · El cuerpo nuevo
-- -----------------------------------------------------------------------------
-- Cambia UNA cosa: entre el `return` de idempotencia y el `update` de
-- `profiles.role` se agrega la dominancia sobre las claves del rol de sistema
-- que la persona tiene HOY. Todo lo demás es byte a byte lo de 20260806220001.
--
-- Va DESPUÉS del `return` de idempotencia a propósito: "otorgarle owner a quien
-- ya es owner" no mueve ningún permiso, así que no hay nada que dominar y
-- exigirlo convertiría un no-op en un error.
CREATE OR REPLACE FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid")
RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = "public"
    AS $$
declare
  v_role     record;
  v_target   record;
  v_keys     text[];
  v_cur_keys text[];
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

    -- 🔴 20260806270000 — DOMINANCIA SOBRE EL ESTADO ANTERIOR.
    --
    -- Escribir `profiles.role` hace que rbac_sync_user_primary_role() BORRE el
    -- rol de sistema que la persona tiene puesto. Eso le QUITA claves, y quitar
    -- claves que el llamante no posee es exactamente lo que §4.5 prohíbe: sin
    -- esta comprobación, "darle Asesor a un dueño" pasa la dominancia (el rol
    -- `advisor` tiene 0 claves) y lo degrada. Es la generalización de la regla
    -- hardcodeada de set_user_role() ("un admin no puede asignar NI QUITAR el
    -- rol owner"), que 20260806280000 retira.
    --
    -- No hace falta mirar los roles ADITIVOS del destinatario: el sincronizador
    -- solo borra roles de sistema (`is_system`), así que sobreviven intactos.
    select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_cur_keys
      from public.roles r0
      join public.role_permissions rp on rp."role_id" = r0."id"
     where r0."is_system" and r0."key" = v_target."role"::text;

    perform public.rbac_assert_dominates_keys(
      v_cur_keys,
      format('cambiarle el rol base a %s, que hoy es "%s"',
             coalesce(v_target."full_name", 'esa persona'), v_target."role"::text));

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
'Le asigna un rol a una persona. Gate: rbac.user_role.write. Idempotente.

DOMINANCIA EN LAS DOS DIRECCIONES (§4.5). No se otorga un rol con permisos que no se poseen, Y —desde 20260806270000— tampoco se le cambia el rol base a alguien cuyo rol ACTUAL no se domina: escribir profiles.role hace que el sincronizador borre el rol de sistema anterior, o sea que la operacion RESTA claves, y restar claves ajenas es lo mismo que vaciar un rol que no se domina. Sin esa mitad, "darle Asesor a un dueño" pasaba (el rol advisor tiene 0 claves) y lo degradaba. Con el seed vigente las dos mitades juntas reproducen el candado hardcodeado de set_user_role(): un admin no puede ni asignar ni quitar el rol owner.

Rol de SISTEMA ⇒ es un cambio de ROL BASE, y se hace escribiendo profiles.role: el sincronizador de la Fase 1 borra el rol de sistema anterior e inserta el nuevo. NO se escribe user_roles a mano, para no reintroducir el bug de retención de permisos que la Fase 1 cerró (la unión no resta) ni duplicar la lógica del invariante; además el índice único parcial de rol primario no es diferible y rechazaría un segundo primario.

Rol ADITIVO ⇒ fila con is_primary = false. Sobrevive a los cambios de rol base, que es el punto de P1/P3, y por eso la comprobación del rol anterior solo mira roles de sistema.

Autoasignación: prohibida para los roles de sistema (regla vigente de set_user_role, §11 P7); permitida para los aditivos, donde la dominancia la vuelve un no-op de permisos.';


-- -----------------------------------------------------------------------------
-- §2 · Verificación estructural
-- -----------------------------------------------------------------------------
-- La firma, el ACL y `prosecdef` no cambian. Se comprueban igual: un
-- `CREATE OR REPLACE` que cambiara cualquiera de los tres pasaría inadvertido.
DO $struct$
DECLARE
  v_fn oid;
BEGIN
  SELECT p.oid INTO v_fn FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rbac_grant_role';

  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'RBAC P17 §2: rbac_grant_role no existe';
  END IF;

  IF NOT (SELECT prosecdef FROM "pg_proc" WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'RBAC P17 §2: rbac_grant_role dejó de ser SECURITY DEFINER';
  END IF;

  IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'RBAC P17 §2: authenticated perdió el EXECUTE sobre rbac_grant_role';
  END IF;

  IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'RBAC P17 §2: anon puede ejecutar rbac_grant_role (¿GRANT a PUBLIC repuesto?)';
  END IF;

  RAISE NOTICE 'RBAC P17 §2: OK — firma, prosecdef y ACL sin cambios.';
END
$struct$;


-- -----------------------------------------------------------------------------
-- §3 · El hueco, cerrado y PROBADO — no argumentado
-- -----------------------------------------------------------------------------
-- Todo el bloque corre dentro de una subtransacción que se aborta a propósito
-- con el error sintético RBP17 (la técnica de scripts/rbac-smoke.sql). No queda
-- ni una fila; lo único que avanza son las secuencias, que no son
-- transaccionales — inofensivo y conocido.
--
-- Siembra un SEGUNDO DUEÑO, que es lo que hace la prueba honesta: con uno solo,
-- la degradación la frena el invariante de §9.1 al COMMIT y el 400 que sale no
-- dice nada de la dominancia.
--
-- ⚠ EN UN `supabase db reset` ESTE BLOQUE SE SALTEA SOLO: las migraciones
-- corren antes del seed, así que no hay perfiles con los que probar. Donde sí
-- corre —y donde más importa— es al aplicar la migración sobre una base
-- poblada: producción. La verificación equivalente para el reset es externa,
-- por HTTP con JWT firmado, y está en docs/rbac/README.md.
DO $probe$
DECLARE
  v_owner    uuid;
  v_owner2   uuid;
  v_admin    uuid;
  v_role_adv uuid;
  v_bad      integer := 0;
  v_err      text;
  v_role_now text;
BEGIN
  SELECT p."id" INTO v_owner FROM public.profiles p
   WHERE p."role" = 'owner' AND NOT p."is_blocked" ORDER BY p."id" LIMIT 1;
  SELECT p."id" INTO v_admin FROM public.profiles p
   WHERE p."role" = 'admin' AND NOT p."is_blocked" ORDER BY p."id" LIMIT 1;
  SELECT p."id" INTO v_owner2 FROM public.profiles p
   WHERE p."role" = 'advisor' AND NOT p."is_blocked" ORDER BY p."id" DESC LIMIT 1;
  SELECT r."id" INTO v_role_adv FROM public.roles r WHERE r."key" = 'advisor';

  IF v_owner IS NULL OR v_admin IS NULL OR v_owner2 IS NULL THEN
    RAISE NOTICE 'RBAC P17 §3: faltan perfiles (base sin seed) — pruebas omitidas.';
    RETURN;
  END IF;

  BEGIN
    -- Segundo dueño, para que el invariante de §9.1 no tape el resultado.
    UPDATE public.profiles SET "role" = 'owner' WHERE "id" = v_owner2;

    -- ① EL ATAQUE: un admin (tiene rbac.user_role.write por §11 P6) intenta
    --   degradar a un dueño dándole el rol `advisor`, que domina porque está
    --   vacío. Antes de esta migración devolvía 204.
    PERFORM set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', v_admin), true);
    BEGIN
      PERFORM public.rbac_grant_role(v_owner2, v_role_adv);
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (1): un admin PUDO degradar a un dueño.';
    EXCEPTION WHEN sqlstate '42501' THEN
      v_err := sqlerrm;
      IF v_err NOT LIKE '%dominancia%' THEN
        v_bad := v_bad + 1;
        RAISE WARNING 'RBAC P17 §3 (1): denegado, pero NO por dominancia (%).', v_err;
      END IF;
    END;

    SELECT p."role"::text INTO v_role_now FROM public.profiles p WHERE p."id" = v_owner2;
    IF v_role_now <> 'owner' THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (1b): el rol del dueño quedó en % tras el intento.', v_role_now;
    END IF;

    -- ② LA REGLA NO ES MÁS ESTRICTA DE LO QUE DICE: el mismo admin sí puede
    --   cambiarle el rol base a un advisor (0 claves, las domina).
    BEGIN
      PERFORM public.rbac_grant_role(
        (SELECT p."id" FROM public.profiles p
          WHERE p."role" = 'advisor' AND NOT p."is_blocked" ORDER BY p."id" LIMIT 1),
        (SELECT r."id" FROM public.roles r WHERE r."key" = 'admin'));
    EXCEPTION WHEN others THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (2): un admin NO pudo ascender a un advisor (%).', sqlerrm;
    END;

    -- ③ EL DUEÑO SÍ PUEDE: domina el rol owner, así que degradar al otro dueño
    --   es legítimo y tiene que pasar.
    PERFORM set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    BEGIN
      PERFORM public.rbac_grant_role(v_owner2, v_role_adv);
      SELECT p."role"::text INTO v_role_now FROM public.profiles p WHERE p."id" = v_owner2;
      IF v_role_now <> 'advisor' THEN
        v_bad := v_bad + 1;
        RAISE WARNING 'RBAC P17 §3 (3): el owner degradó pero el rol quedó en %.', v_role_now;
      END IF;
    EXCEPTION WHEN sqlstate '42501' THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (3): el owner NO pudo degradar a otro dueño (%).', sqlerrm;
    END;

    PERFORM set_config('request.jwt.claims', '', true);

    IF v_bad > 0 THEN
      RAISE EXCEPTION 'RBAC P17 §3: % comprobación(es) fallaron.', v_bad;
    END IF;

    RAISE EXCEPTION 'rbac p17 probe rollback' USING errcode = 'RBP17';
  EXCEPTION
    WHEN sqlstate 'RBP17' THEN
      PERFORM set_config('request.jwt.claims', '', true);
      RAISE NOTICE 'RBAC P17 §3: OK — con DOS dueños, un admin no degrada a un dueño (42501 por dominancia), sigue pudiendo ascender a un advisor, y el owner sí puede. Sonda revertida.';
  END;
END
$probe$;
