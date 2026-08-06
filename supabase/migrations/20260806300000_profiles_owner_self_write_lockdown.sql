-- =============================================================================
-- 20260806300000 — `profiles: owner editar` recupera un `WITH CHECK` propio
-- -----------------------------------------------------------------------------
-- Cierra lo último que quedó anotado de `20260803140000`: **un owner todavía se
-- escribe `role`, `is_blocked` e `is_active` en su propia fila**, por PostgREST,
-- sin pasar por ninguna RPC.
--
-- POR QUÉ PASA — el `WITH CHECK` ausente no es "sin control": es un comodín
--
--   `profiles: owner editar` declara solo `USING (get_my_role() = 'owner')`.
--   Cuando una política no declara `WITH CHECK`, PostgreSQL **reusa su `USING`**
--   como `WITH CHECK`. Y `get_my_role() = 'owner'` no habla de la fila: es
--   verdadero para cualquier fila que un owner intente escribir, incluida la
--   suya.
--
--   Ahí entra la trampa que ya costó una escalada en este proyecto
--   (`20260803140000`): **los `WITH CHECK` de todas las políticas permisivas
--   aplicables se combinan con `OR`**, independientemente de si su `USING`
--   coincidió. Un `WITH CHECK` sin control de fila anula a los demás. El
--   candado de `profiles: editar propio` —`role`, `is_blocked` e `is_active`
--   iguales a los actuales— es correcto y no sirve de nada para el owner,
--   porque el `OR` se satisface por el otro lado.
--
-- LAS TRES POLÍTICAS DE `UPDATE` SOBRE `profiles`, Y SU COMBINACIÓN EFECTIVA
--
--   Las tres son PERMISIVAS y `TO authenticated`. No hay ninguna restrictiva,
--   así que no hay ningún `AND` que rescate nada.
--
--   | Política                 | USING                                              | WITH CHECK                                          |
--   | ------------------------ | -------------------------------------------------- | --------------------------------------------------- |
--   | `profiles: admin editar` | admin ∧ id≠uid ∧ role≠owner                        | admin ∧ id≠uid ∧ role≠owner                         |
--   | `profiles: editar propio`| id=uid                                             | id=uid ∧ role,is_blocked,is_active sin cambio       |
--   | `profiles: owner editar` | owner                                              | **ausente ⇒ reusa `owner`**                         |
--
--   Efectivo hoy:
--     USING      = (admin ∧ id≠uid ∧ role≠owner) ∨ (id=uid) ∨ (owner)
--     WITH CHECK = (admin ∧ id≠uid ∧ role≠owner) ∨ (id=uid ∧ nada crítico cambió) ∨ (owner)
--
--   Para un owner sobre su PROPIA fila, el tercer término vale `true` sin mirar
--   la fila ⇒ el `OR` da `true` para cualquier escritura. Medido en el baseline,
--   sección `self_write`: `owner,profiles.role=advisor`, `…role=admin`,
--   `…is_blocked=true` e `…is_active=false` salen los cuatro en `allowed`,
--   mientras que para admin y advisor salen en `rls_deny`.
--
-- QUÉ PUEDE ESCRIBIRSE UN OWNER SOBRE SU PROPIA FILA, Y QUÉ NO
--
--   **Sí**: las 19 columnas de perfil que edita la pantalla `/perfil`
--   (`full_name`, `avatar_url`, `handle`, `phone`, `bio`, `address`, las 6
--   redes, `website`, `email`…). No cambia nada para ellas.
--
--   **No, y cada una por su propio motivo:**
--
--   · `role` — "no podés cambiar tu propio rol" es la regla vigente del sistema
--     (§11 P7): la tenía `set_user_role()`, la tiene `rbac_grant_role()`, y
--     `profiles: editar propio` ya la aplica a advisor y admin. El owner era la
--     única excepción, y no por decisión: por un `WITH CHECK` que falta. Con dos
--     dueños, además, autodegradarse ya no lo frena el invariante de §9.1.
--
--   · `is_blocked` (y sus satélites) — §9.2.2: "no podés bloquearte a vos
--     mismo", que `set_user_blocked()` aplica desde siempre. El `PATCH` directo
--     era la vuelta. Y hay algo peor que autobloquearse: `profiles: owner
--     editar` **no mira `is_blocked`**, así que un owner ya bloqueado se
--     DESBLOQUEABA solo con un `PATCH`. El invariante de §9.1 lee esa columna;
--     un invariante de seguridad no puede apoyarse en un valor que el propio
--     sujeto escribe.
--
--   · `is_active` — es la razón declarada por la que
--     `rbac_permission_admin_count()` NO la incluye, aunque §9.1 la pida
--     (20260806220001, diferencia #2, motivo 2). Cerrarla acá es lo que deja
--     abierta la opción de darle semántica más adelante.
--
--   Los satélites `blocked_at`, `blocked_by` y `blocked_reason` **quedan
--   escribibles**: sin poder mover `is_blocked` son metadatos de un estado que
--   no se puede cambiar, y meterlos en el candado obligaría a que
--   `set_user_blocked()` —que los escribe— siga funcionando, cosa que hace
--   porque es `SECURITY DEFINER` de `postgres` y `profiles` no tiene
--   `FORCE ROW LEVEL SECURITY`. No se agregan para no ampliar la condición más
--   allá de lo que el motivo justifica.
--
-- 🔴 `is_active` SIGUE SIENDO UNA COLUMNA MUERTA, Y ESO NO SE ARREGLA ACÁ
--
--   P10 la midió: **nadie la escribe** (ninguna función SQL la asigna, ningún
--   `.ts` la escribe sobre `profiles`) y **cinco funciones la exigen**
--   (`get_owner_id`, `get_analytics` y los fan-outs piden
--   `is_active and not is_blocked`), o sea que hoy equivale a `not is_blocked`
--   **por accidente**. Esta migración la vuelve consistente —ya no la escribe
--   nadie, ni siquiera su dueño— pero sigue siendo una columna que PARECE un
--   control de acceso sin serlo. Las dos salidas (retirarla, o cablearla con UI
--   y semántica propia) siguen abiertas y son otra sesión. Ver docs/rbac/README.md.
--
-- POR QUÉ NO ALCANZABA CON TOCAR SOLO ESTA POLÍTICA — y por qué acá sí alcanza
--
--   Agregarle un `WITH CHECK` a una política permisiva no cierra nada si otra
--   permisiva admite la misma escritura. Se verificó término por término:
--   para un owner sobre su propia fila, `profiles: admin editar` da `false`
--   (no es admin) y `profiles: editar propio` da `false` en cuanto cambia
--   cualquiera de las tres columnas. El único término que decía `true` era el
--   de esta política. Con el `WITH CHECK` nuevo, el `OR` completo da `false`.
--   Está comprobado en §3, no solo razonado.
--
-- REVERSIÓN
--
--     drop policy if exists "profiles: owner editar" on "public"."profiles";
--     create policy "profiles: owner editar" on "public"."profiles"
--       for update to "authenticated"
--       using ("public"."get_my_role"() = 'owner'::"public"."user_role");
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · La política
-- -----------------------------------------------------------------------------
-- El `USING` se conserva palabra por palabra: qué filas puede TOCAR un owner no
-- cambia. Lo que cambia es qué puede DEJAR escrito en la suya.
--
-- La forma `id <> auth.uid() OR (…)` es deliberada: sobre filas ajenas la
-- política sigue siendo exactamente la de antes, y el candado se aplica solo
-- donde el sujeto y el objeto son la misma persona. Las subconsultas leen el
-- valor ACTUAL —en READ COMMITTED una subconsulta ve el snapshot del inicio de
-- la sentencia, o sea la fila vieja—, que es la misma técnica que ya usa
-- `profiles: editar propio` desde `20260803140000`.
drop policy if exists "profiles: owner editar" on "public"."profiles";

create policy "profiles: owner editar"
  on "public"."profiles"
  for update
  to "authenticated"
  using (
    "public"."get_my_role"() = 'owner'::"public"."user_role"
  )
  with check (
    ("public"."get_my_role"() = 'owner'::"public"."user_role")
    and (
      ("id" <> "auth"."uid"())
      or (
        ("role" = (select p."role" from "public"."profiles" p where p."id" = "auth"."uid"()))
        and ("is_blocked" = (select p."is_blocked" from "public"."profiles" p where p."id" = "auth"."uid"()))
        and ("is_active" = (select p."is_active" from "public"."profiles" p where p."id" = "auth"."uid"()))
      )
    )
  );


-- -----------------------------------------------------------------------------
-- §2 · Que no aparezca una cuarta política de UPDATE sin que nadie lo note
-- -----------------------------------------------------------------------------
-- Es la comprobación que corresponde al mecanismo que se está arreglando: el
-- candado vale mientras el `OR` no gane un término nuevo. Si mañana alguien
-- agrega una política permisiva de `UPDATE` sobre `profiles`, esta migración
-- —re-aplicada, o el próximo despliegue— no la va a frenar, pero el `NOTICE`
-- deja el conteo escrito y el smoke deja las filas.
DO $shape$
DECLARE
  v_perm  integer;
  v_restr integer;
  v_names text;
BEGIN
  SELECT count(*) FILTER (WHERE polpermissive),
         count(*) FILTER (WHERE NOT polpermissive),
         string_agg(polname, ', ' ORDER BY polname)
    INTO v_perm, v_restr, v_names
    FROM "pg_policy"
   WHERE polrelid = 'public.profiles'::regclass AND polcmd = 'w';

  IF v_perm <> 3 OR v_restr <> 0 THEN
    RAISE WARNING
      'RBAC P17 §2: profiles tiene % política(s) permisiva(s) y % restrictiva(s) de UPDATE (se esperaban 3 y 0): %. Los WITH CHECK permisivos se combinan con OR — revisar la combinación efectiva antes de confiar en este candado.',
      v_perm, v_restr, v_names;
  ELSE
    RAISE NOTICE 'RBAC P17 §2: 3 políticas permisivas de UPDATE sobre profiles, 0 restrictivas — la combinación evaluada en §3 es la completa.';
  END IF;
END
$shape$;


-- -----------------------------------------------------------------------------
-- §3 · El candado, PROBADO contra la combinación real de políticas
-- -----------------------------------------------------------------------------
-- No se comprueba el texto de la política: se ejecutan los `UPDATE` como el
-- owner, con RLS activa, dentro de una subtransacción abortada con RBP17.
-- Razonar sobre el `OR` fue justamente lo que falló en `20260803140000`.
--
-- `set local role authenticated` + `request.jwt.claims` reproduce exactamente lo
-- que hace PostgREST. Sin el `set role`, la sesión sería `postgres` —dueño de la
-- tabla, y `profiles` no tiene FORCE ROW LEVEL SECURITY— y la prueba no
-- evaluaría ni una política.
--
-- ⚠ En un `supabase db reset` este bloque se saltea solo: no hay perfiles.
DO $probe$
DECLARE
  v_owner uuid;
  v_other uuid;
  v_bad   integer := 0;
  v_n     integer;
BEGIN
  SELECT p."id" INTO v_owner FROM public.profiles p
   WHERE p."role" = 'owner' AND NOT p."is_blocked" ORDER BY p."id" LIMIT 1;
  SELECT p."id" INTO v_other FROM public.profiles p
   WHERE p."role" = 'advisor' ORDER BY p."id" LIMIT 1;

  IF v_owner IS NULL OR v_other IS NULL THEN
    RAISE NOTICE 'RBAC P17 §3: base sin perfiles (arranque) — pruebas omitidas.';
    RETURN;
  END IF;

  BEGIN
    PERFORM set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', v_owner), true);
    SET LOCAL role authenticated;

    -- ① Las tres columnas del candado, sobre la propia fila: denegadas.
    BEGIN
      UPDATE public.profiles SET "is_active" = false WHERE "id" = v_owner;
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (1): el owner PUDO escribirse is_active.';
    EXCEPTION WHEN sqlstate '42501' THEN NULL;
    END;

    BEGIN
      UPDATE public.profiles SET "is_blocked" = true WHERE "id" = v_owner;
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (2): el owner PUDO bloquearse a sí mismo.';
    EXCEPTION WHEN sqlstate '42501' THEN NULL;
    END;

    BEGIN
      UPDATE public.profiles SET "role" = 'advisor' WHERE "id" = v_owner;
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (3): el owner PUDO autodegradarse.';
    EXCEPTION WHEN sqlstate '42501' THEN NULL;
    END;

    -- ② Lo que NO es el candado sigue funcionando: /perfil no se rompe.
    BEGIN
      UPDATE public.profiles SET "full_name" = "full_name", "phone" = "phone",
             "bio" = "bio", "avatar_url" = "avatar_url"
       WHERE "id" = v_owner;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        v_bad := v_bad + 1;
        RAISE WARNING 'RBAC P17 §3 (4): el owner no pudo editar su propio perfil (% filas).', v_n;
      END IF;
    EXCEPTION WHEN sqlstate '42501' THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (4): el owner no pudo editar su propio perfil (42501).';
    END;

    -- ③ Sobre filas AJENAS no cambia nada: sigue pudiendo todo.
    BEGIN
      UPDATE public.profiles SET "is_active" = false, "is_blocked" = true, "role" = 'admin'
       WHERE "id" = v_other;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        v_bad := v_bad + 1;
        RAISE WARNING 'RBAC P17 §3 (5): el owner perdió la escritura sobre filas ajenas (% filas).', v_n;
      END IF;
    EXCEPTION WHEN sqlstate '42501' THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3 (5): el owner perdió la escritura sobre filas ajenas (42501).';
    END;

    RESET role;
    PERFORM set_config('request.jwt.claims', '', true);

    IF v_bad > 0 THEN
      RAISE EXCEPTION 'RBAC P17 §3: % comprobación(es) fallaron.', v_bad;
    END IF;

    RAISE EXCEPTION 'rbac p17 probe rollback' USING errcode = 'RBP17';
  EXCEPTION
    WHEN sqlstate 'RBP17' THEN
      RESET role;
      PERFORM set_config('request.jwt.claims', '', true);
      RAISE NOTICE 'RBAC P17 §3: OK — el owner ya no se escribe role/is_blocked/is_active en su propia fila, conserva el resto de su perfil y sigue pudiendo escribir las ajenas. Sonda revertida.';
  END;
END
$probe$;
