-- =============================================================================
-- 20260731110002 — Secreto del webhook de push fuera del código, en Vault
-- -----------------------------------------------------------------------------
-- Problema: el trigger "my_notifications" (creado en 20260731090000, línea
-- ~5040) tenía el header x-push-secret con el valor CRUDO incrustado en la
-- definición del trigger:
--
--   CREATE TRIGGER my_notifications ... EXECUTE FUNCTION
--     supabase_functions.http_request(
--       'https://cli-el-importador-de-vehiculos.vercel.app/api/push/webhook',
--       'POST',
--       '{"Content-type":"application/json","x-push-secret":"a78d000c..."}',
--       '{}', '5000');
--
-- Ese dump quedó versionado en git: cualquiera con acceso al repo (incluido
-- todo el historial, no solo HEAD) puede leer el secreto y forjar llamadas al
-- webhook. Sacarlo de este archivo no lo saca del historial — el valor viejo
-- YA NO ES CONFIABLE Y DEBE ROTARSE en el endpoint real (fuera del alcance de
-- una migración: ver nota de rotación al final).
--
-- Solución: el secreto se mueve a Supabase Vault (extensión "supabase_vault",
-- ya instalada — confirmado con \dx local) y el trigger pasa de usar la
-- función genérica supabase_functions.http_request() (que solo acepta
-- headers como argumento LITERAL del trigger, TG_ARGV, no permite lookup en
-- runtime) a una función propia que arma los headers leyendo
-- vault.decrypted_secrets en el momento de la llamada.
--
-- IMPORTANTE — qué NO hace esta migración:
--   · No cambia la URL del webhook (sigue apuntando al dominio de Vercel fijo
--     que ya tenía). Parametrizarla por entorno es una decisión aparte que
--     puede afectar producción; no se toca sin consultar.
--   · No inserta el secreto real de producción. El valor que este archivo
--     siembra en Vault es un placeholder de desarrollo local
--     ('local-dev-placeholder-rotate-in-prod') — cualquier otro valor
--     terminaría, otra vez, versionado en git en texto plano, que es
--     exactamente el problema que se está resolviendo.
--
-- ACCIÓN PENDIENTE FUERA DE ESTA MIGRACIÓN (hacerla en el SQL editor del
-- dashboard de producción, nunca en un archivo versionado):
--   1. Rotar el secreto en el servicio que recibe el webhook
--      (/api/push/webhook en el proyecto de Vercel) — el valor viejo quedó
--      expuesto en el historial de git y debe considerarse comprometido.
--   2. select vault.create_secret('<NUEVO_VALOR_ROTADO>',
--        'notifications_push_webhook_secret', 'x-push-secret del webhook de
--        push (rotado tras exposición en git, ver 20260731110002)');
--      (o vault.update_secret(...) si ya existe un secreto con ese nombre por
--      esta misma migración habiendo corrido antes en producción).
--
-- Idempotente: CREATE OR REPLACE FUNCTION + DROP TRIGGER IF EXISTS/CREATE
-- TRIGGER; el secreto se crea solo si el nombre no existe todavía (Vault no
-- tiene "ON CONFLICT" utilizable directo sobre vault.secrets vía función).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Secreto en Vault (placeholder local — ver nota de rotación arriba)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "vault"."secrets" WHERE "name" = 'notifications_push_webhook_secret'
  ) THEN
    PERFORM "vault"."create_secret"(
      'local-dev-placeholder-rotate-in-prod',
      'notifications_push_webhook_secret',
      'x-push-secret del webhook de push (public.notifications -> /api/push/webhook). ' ||
      'Placeholder de desarrollo: en producción reemplazar por el valor rotado, ' ||
      'nunca a través de una migración versionada.'
    );
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Función del trigger — arma el POST leyendo el secreto en runtime
-- -----------------------------------------------------------------------------
-- Espejo de supabase_functions.http_request() (mismo formato de payload y
-- registro en supabase_functions.hooks, para que el resto de la infraestructura
-- de Supabase que lee esa tabla siga funcionando igual), pero con el header
-- x-push-secret resuelto desde Vault en vez de hardcodeado.
CREATE OR REPLACE FUNCTION "public"."notify_push_webhook"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_secret text;
  v_url text := 'https://cli-el-importador-de-vehiculos.vercel.app/api/push/webhook';
  v_request_id bigint;
BEGIN
  SELECT "decrypted_secret" INTO v_secret
  FROM "vault"."decrypted_secrets"
  WHERE "name" = 'notifications_push_webhook_secret';

  SELECT "http_post" INTO v_request_id
  FROM "net"."http_post"(
    v_url,
    jsonb_build_object(
      'old_record', OLD,
      'record', NEW,
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA
    ),
    '{}'::jsonb,
    jsonb_build_object('Content-type', 'application/json', 'x-push-secret', v_secret),
    5000
  );

  INSERT INTO "supabase_functions"."hooks" ("hook_table_id", "hook_name", "request_id")
  VALUES (TG_RELID, TG_NAME, v_request_id);

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."notify_push_webhook"() OWNER TO "postgres";

-- -----------------------------------------------------------------------------
-- 3. Recrear el trigger apuntando a la nueva función
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS "my_notifications" ON "public"."notifications";
CREATE TRIGGER "my_notifications"
  AFTER INSERT ON "public"."notifications"
  FOR EACH ROW EXECUTE FUNCTION "public"."notify_push_webhook"();
