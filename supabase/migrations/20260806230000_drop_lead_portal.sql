-- =============================================================================
-- 20260806230000 — Eliminación del portal de clientes
-- -----------------------------------------------------------------------------
-- El portal de clientes se borró del frontend en `c74af7b` ("refactor: remove
-- cliente pages and related components"), junto con el grupo de rutas
-- `(public)/`, las páginas `/cliente/*` y `src/lib/client-session.ts`. Lo que
-- quedó fue toda su infraestructura de base de datos: **una superficie de
-- autenticación paralela a GoTrue que ya no protege nada**.
--
-- Esta migración la elimina.
--
-- LO QUE HACÍA EL PORTAL, Y POR QUÉ NINGUNA PIEZA SIGUE CONECTADA
--
--   1. `prepare_lead()` (trigger BEFORE INSERT en `leads`) generaba una
--      contraseña de 8 caracteres en CADA alta de lead y guardaba su bcrypt en
--      `leads.portal_password_hash`, con vencimiento a 3 días.
--   2. `rotate_lead_portal_password(uuid)` la regeneraba a pedido y devolvía el
--      texto plano al asesor.
--   3. `authenticate_lead(text, text)` la validaba con `crypt()` y devolvía el
--      uuid del lead. **Era la única función del schema que autentica**, sin
--      `auth.uid()` por diseño, y escribía en `audit_logs` con
--      `actor_lead_id` — el único uso de esa columna en todo el schema.
--
--   El eslabón 3 no tiene llamante desde `c74af7b`: ni un `.ts`, ni una ruta,
--   ni otra función, ni un trigger, ni una política. Sin él, 1 y 2 producen una
--   credencial que nadie puede canjear. Verificado además que **no existe la
--   ruta `/login`** a la que apuntaba el mensaje de WhatsApp del asesor (el
--   único login es `/(auth)/auth/login`, y no hay rewrite en `next.config.ts`
--   ni en `proxy.ts`): el enlace daba 404.
--
--   El frontend que quedaba enganchado a 2 —el botón "Generar contraseña de
--   portal" del detalle de lead, su componente `PortalPassword` y la acción
--   `rotatePortalPassword()`— se elimina en el mismo commit que esta migración.
--
-- QUÉ SE ELIMINA, EN ORDEN DE DEPENDENCIA
--
--   §1  trigger `trg_prepare_lead` → función `prepare_lead()`
--   §2  `authenticate_lead(text, text)`
--   §3  `rotate_lead_portal_password(uuid)`
--   §4  `log_lead_changes()` y `create_lead()`: pierden la resta de las dos
--       columnas de sus payloads (`to_jsonb(…) - 'portal_password_hash' - …`).
--   §5  `leads.portal_password_hash`, `leads.portal_password_expires_at`
--   §6  `audit_logs.actor_lead_id` + su FK `audit_logs_actor_lead_id_fkey`
--
-- QUÉ **NO** SE ELIMINA, Y POR QUÉ
--
--   · **Los valores `lead_password_changed` y `lead_viewed_profile` del enum
--     `log_action`.** PostgreSQL no tiene `ALTER TYPE … DROP VALUE`: la única
--     forma de sacarlos es recrear el tipo entero y reescribir la columna
--     `audit_logs.action` (más su índice `idx_audit_action`). Eso es una
--     reescritura completa de la tabla de auditoría a cambio de nada: una
--     etiqueta de enum sin filas no concede ningún permiso ni abre ninguna
--     superficie. Y en remoto puede haber filas históricas que la harían
--     fallar. **Quedan huérfanos, deliberadamente.** Es el mismo costo que
--     documenta la sección REVERSIÓN de `20260806220000`.
--
--   · **La vista `leads_safe`.** El encabezado del encargo la daba por
--     afectada, pero su definición enumera las columnas una por una y **nunca
--     nombró las dos del portal**, así que no depende de ellas: `pg_depend` no
--     devuelve ninguna fila para (`leads.portal_password_*`, vista). No hace
--     falta recrearla y no se la toca. §7 lo verifica en vez de asumirlo.
--
-- DATOS: verificado antes de escribir esta migración, no asumido
--
--   · `leads`: 10 de 10 filas con `portal_password_hash`. Son bcrypt de
--     contraseñas de un portal inexistente, todas con vencimiento a 3 días del
--     alta. No hay nada que preservar. §5 informa el conteo por `NOTICE` antes
--     de borrar, para que quede en el log de la aplicación en remoto.
--   · `audit_logs.actor_lead_id`: **0 filas no nulas** de 13. Y aunque las
--     hubiera, no se pierde información: `authenticate_lead()` insertaba
--     `(action, actor_lead_id, target_table, target_id)` con **el mismo uuid
--     del lead en `actor_lead_id` y en `target_id`**, así que `target_id`
--     conserva el dato. §6 informa el conteo por `NOTICE`.
--
-- Comportamiento observable esperado en el baseline de RBAC: **una sola línea
-- menos**, la sonda `anon_rpc,anon,rotate_lead_portal_password` de
-- `scripts/rbac-smoke.sql`, que desaparece porque desaparece la función que
-- sondea. Ninguna política, ningún `GRANT` de tabla y ninguna otra sección se
-- mueven. El detalle está en `docs/rbac/README.md`.
--
-- REVERSIÓN: este archivo es un borrado irreversible desde el schema. Los
-- cuerpos de las cinco funciones tal como estaban antes viven en
-- `20260803180000_anon_execute_lockdown.sql` (las tres con guardias) y en
-- `20260731090000_remote_schema.sql` (`prepare_lead`, `authenticate_lead`).
-- Los hashes borrados no son recuperables, pero tampoco tienen uso.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · El trigger que generaba la contraseña en cada alta de lead
-- -----------------------------------------------------------------------------
-- Orden obligado: el trigger antes que su función. `prepare_lead()` no hacía
-- NADA más que las dos asignaciones del portal (cuerpo completo verificado con
-- `pg_get_functiondef`), así que se va entera; no hay lógica que rescatar.

DROP TRIGGER IF EXISTS "trg_prepare_lead" ON "public"."leads";
DROP FUNCTION IF EXISTS "public"."prepare_lead"();

-- -----------------------------------------------------------------------------
-- §2 · La superficie de autenticación paralela
-- -----------------------------------------------------------------------------
-- `authenticate_lead()` es la razón de ser de esta migración. Sin llamante
-- desde `c74af7b`, seguía siendo una función `SECURITY DEFINER` que compara
-- contraseñas y escribe en la tabla de auditoría sin `auth.uid()`.
--
-- `20260803170000` la excluyó explícitamente de `assert_not_blocked()` ("no
-- tiene auth.uid() por diseño… la función quedó huérfana — candidata a
-- eliminarse") y `20260803180000` le revocó el `EXECUTE` de `anon`. Esto cierra
-- el ciclo: en vez de blindar una puerta que no lleva a ningún lado, se tapia.

DROP FUNCTION IF EXISTS "public"."authenticate_lead"("p_phone" "text", "p_password" "text");

-- -----------------------------------------------------------------------------
-- §3 · El generador de contraseñas a pedido
-- -----------------------------------------------------------------------------
-- Contrapartida de §2: sin verificador, emitir credenciales no tiene sentido.

DROP FUNCTION IF EXISTS "public"."rotate_lead_portal_password"("p_lead_id" "uuid");

-- -----------------------------------------------------------------------------
-- §4 · Las dos funciones que sobreviven y excluían las columnas
-- -----------------------------------------------------------------------------
-- Ambas restaban las dos claves de un `to_jsonb()` para que las contraseñas no
-- viajaran al payload de auditoría ni a la respuesta de `create_lead()`. Al
-- desaparecer las columnas, esa resta es un no-op: `jsonb - 'clave inexistente'`
-- devuelve el mismo jsonb. Se las limpia igual, porque dejar la resta convierte
-- una precaución con motivo en una línea sin explicación.
--
-- Los cuerpos se regeneraron desde `pg_get_functiondef()` de la base local y
-- **el único cambio es quitar los operadores `- '…'`**. Todo lo demás —los
-- guardias, los gates de rol, el manejo de duplicados, la validación de
-- `p_origin`— queda byte a byte igual.

CREATE OR REPLACE FUNCTION "public"."log_lead_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values (
      'lead_created', new.created_by, 'leads', new.id, to_jsonb(new)
    );
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values (
      'lead_updated', auth.uid(), 'leads', new.id, to_jsonb(old), to_jsonb(new)
    );
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type", "p_address" "text" DEFAULT NULL::"text", "p_age" integer DEFAULT NULL::integer, "p_notes" "text" DEFAULT NULL::"text", "p_city" "text" DEFAULT NULL::"text", "p_country" "text" DEFAULT 'Bolivia'::"text", "p_gender" "text" DEFAULT NULL::"text", "p_origin" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_caller_p public.profiles;
  v_existing public.leads;
  v_new_lead public.leads;
begin
  if v_caller is null then raise exception 'No autenticado'; end if;
  select * into v_caller_p from public.profiles where id = v_caller;
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  if p_origin is not null and p_origin not in
     ('facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista') then
    raise exception 'Origen inválido: %', p_origin;
  end if;

  select * into v_existing from public.leads
   where primary_phone = p_primary_phone and deleted_at is null limit 1;
  if found then return public.notify_duplicate_lead_attempt(v_existing.id, v_caller); end if;

  begin
    insert into public.leads
      (full_name, primary_phone, type, address, age, notes, city, country, gender, origin, created_by)
    values
      (p_full_name, p_primary_phone, p_type, p_address, p_age, p_notes, p_city, p_country, p_gender,
       p_origin::public.lead_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true, 'lead', to_jsonb(v_new_lead));
end; $$;

-- -----------------------------------------------------------------------------
-- §5 · Las dos columnas de `leads`
-- -----------------------------------------------------------------------------
-- Después de §1 y §3 nadie las escribe; después de §2 nadie las lee.
-- Sin `CASCADE`: si quedara una dependencia que este análisis no vio, el DROP
-- tiene que fallar y no arrastrarla en silencio.

DO $$
DECLARE
  v_hash int;
  v_exp  int;
BEGIN
  SELECT count("portal_password_hash"), count("portal_password_expires_at")
    INTO v_hash, v_exp
    FROM "public"."leads";
  RAISE NOTICE 'drop_lead_portal: se descartan % hash(es) y % vencimiento(s) de contraseña de portal (credenciales de un portal inexistente; nada que preservar)', v_hash, v_exp;
END
$$;

ALTER TABLE "public"."leads" DROP COLUMN IF EXISTS "portal_password_hash";
ALTER TABLE "public"."leads" DROP COLUMN IF EXISTS "portal_password_expires_at";

-- -----------------------------------------------------------------------------
-- §6 · `audit_logs.actor_lead_id` y su FK
-- -----------------------------------------------------------------------------
-- Único escritor: `authenticate_lead()`, eliminada en §2. Ningún otro lugar del
-- schema —función, trigger, política o vista— la nombra. `DROP COLUMN` se lleva
-- `audit_logs_actor_lead_id_fkey` con ella, así que no hace falta soltarla
-- aparte.
--
-- Es también la última referencia del schema que trataba a un lead como
-- "actor": de acá en adelante, quien actúa en `audit_logs` es siempre un
-- `profiles.id` (`actor_id`), que es lo que la app asume en todos lados.

DO $$
DECLARE
  v_n int;
BEGIN
  SELECT count("actor_lead_id") INTO v_n FROM "public"."audit_logs";
  IF v_n > 0 THEN
    RAISE NOTICE 'drop_lead_portal: % fila(s) de audit_logs tenían actor_lead_id. El uuid NO se pierde: authenticate_lead() escribía el mismo valor en target_id.', v_n;
  ELSE
    RAISE NOTICE 'drop_lead_portal: ninguna fila de audit_logs usaba actor_lead_id.';
  END IF;
END
$$;

ALTER TABLE "public"."audit_logs" DROP COLUMN IF EXISTS "actor_lead_id";

-- -----------------------------------------------------------------------------
-- §7 · Verificación dentro de la propia migración
-- -----------------------------------------------------------------------------
-- Lo que más fácil se rompe acá es el alta de leads (`trg_prepare_lead` era un
-- BEFORE INSERT sobre `leads`) y la vista `leads_safe`, de la que cuelgan todos
-- los listados de clientes. Se comprueban acá, no solo desde afuera: si algo de
-- esto no se cumple, la migración aborta y la transacción de la CLI revierte
-- todo el archivo.

DO $$
DECLARE
  v_cols text[];
BEGIN
  -- Las cinco piezas eliminadas, efectivamente ausentes.
  IF EXISTS (SELECT 1 FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public'
                AND p.proname IN ('authenticate_lead','rotate_lead_portal_password','prepare_lead')) THEN
    RAISE EXCEPTION 'drop_lead_portal: quedó viva alguna función del portal';
  END IF;

  IF EXISTS (SELECT 1 FROM "information_schema"."columns"
              WHERE table_schema = 'public'
                AND ((table_name = 'leads' AND column_name LIKE 'portal_password%')
                  OR (table_name = 'audit_logs' AND column_name = 'actor_lead_id'))) THEN
    RAISE EXCEPTION 'drop_lead_portal: quedó viva alguna columna del portal';
  END IF;

  -- `leads_safe` sobrevive con sus 17 columnas. Es la comprobación que convierte
  -- "la vista no dependía de las columnas" de suposición en hecho medido.
  SELECT array_agg(column_name::text ORDER BY ordinal_position) INTO v_cols
    FROM "information_schema"."columns"
   WHERE table_schema = 'public' AND table_name = 'leads_safe';

  IF v_cols IS DISTINCT FROM ARRAY[
      'id','full_name','primary_phone','phone_visible','type','address','age','notes',
      'created_by','last_follow_up_at','created_at','updated_at','creator_seq',
      'city','country','gender','origin'] THEN
    RAISE EXCEPTION 'drop_lead_portal: leads_safe cambió de forma: %', v_cols;
  END IF;

  -- Y sigue siendo consultable (una vista puede existir y estar rota si perdió
  -- una columna base; esto lo ejecuta de verdad).
  PERFORM count(*) FROM "public"."leads_safe";

  RAISE NOTICE 'drop_lead_portal: OK — portal eliminado, leads_safe intacta (17 columnas).';
END
$$;
