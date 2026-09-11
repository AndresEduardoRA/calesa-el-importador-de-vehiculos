-- =============================================================================
-- 20260911100000 — Retención de `web_events` y anonimización de
-- `web_contact_requests`, con mecanismo real de `pg_cron`
-- -----------------------------------------------------------------------------
-- `/legales/privacidad` en elimportador-web (contenido en
-- `src/secciones/legales/contenido-privacidad.tsx`) ya declara los plazos:
--
--   "Los eventos de medición se conservan 12 meses desde que se generan, y
--   después se eliminan. Las solicitudes de contacto no se eliminan nunca
--   —es un registro comercial, no solo una medición—, pero a los 12 meses
--   se anonimiza el identificador de visitante en las que nunca llegaron a
--   vincularse con un contacto real."
--
-- y admite que "el mecanismo automático que los ejecute todavía no está
-- construido". Esta migración lo construye. Origen de la decisión:
-- elimportador-web/docs/LEGALES-BRIEF.md P-13/P-14 (respondidas 2026-09-10)
-- y elimportador-web/docs/PENDIENTES-CRM.md ítem 8. Ver docs/DECISIONES.md
-- (2026-09-11) y docs/web-publica.md §Retención de este repositorio.
--
-- LA ASIMETRÍA ES A PROPÓSITO, NO UN PLAZO ÚNICO:
--   · `web_events` — se BORRA (fila completa). Es medición agregada de
--     primera parte sin dato personal; pasados los 12 meses no tiene valor
--     de registro.
--   · `web_contact_requests` — NUNCA se borra ninguna fila. Es a la vez el
--     mecanismo del turno de asesores y un registro comercial. A los 12
--     meses se anonimiza (vacía) el `visitor_token` únicamente en las
--     solicitudes que NUNCA se vincularon a un lead (`lead_id IS NULL`).
--     Las vinculadas por `link_web_contact_to_lead` quedan intactas para
--     siempre: el trigger `trg_follow_ups_web_contact`
--     (`web_contact_confirm_on_follow_up`) las necesita así para confirmar
--     el contacto por seguimiento, y además son registro comercial (el
--     plazo que exige conservarlas el Código de Comercio boliviano queda
--     `[sin verificar]` en LEGALES-BRIEF.md — no se recorta acá).
--
-- POR QUÉ `visitor_token` SE REEMPLAZA POR UN CENTINELA Y NO POR NULL:
-- `web_contact_requests.visitor_token` es `text NOT NULL` con
-- `CHECK (visitor_token ~ '^[A-Za-z0-9_-]{16,64}$')` — a diferencia del
-- check gemelo de `web_events.visitor_token`, este no admite `IS NULL`.
-- Como esta migración es aditiva (no se toca esa constraint ni la
-- nulabilidad de la columna), "vaciar" el identificador significa
-- reemplazarlo por un valor fijo que cumple el formato y no identifica a
-- nadie: `'anonimizado_retencion_12m'`. Que muchas filas compartan ese
-- mismo valor no rompe nada: ninguna lógica asume `visitor_token` único
-- entre filas (la unicidad de verdad la da `id`/`ref_code`).
--
-- POR QUÉ LOS DOS JOBS QUEDAN ACTIVOS DESDE EL DÍA UNO:
-- A diferencia de los automatismos de subastas (`20260802130003`, que
-- quedaron `active = false` por el riesgo de procesar de golpe un backlog
-- viejo de meses), la superficie web (`20260901*`) tiene apenas ~10 días de
-- vida al momento de esta migración: no existe ninguna fila de +12 meses
-- todavía. La primera corrida de cada job no va a tocar nada — no hay
-- avalancha que temer.
--
-- HORARIOS: pg_cron interpreta en UTC; Bolivia es UTC−4. Las tres alertas de
-- logística (`20260802130003`) ya ocupan 12:00/12:10/12:20 UTC
-- (08:00/08:10/08:20 Bolivia); estos dos jobs van a las 07:00/07:10 UTC
-- (03:00/03:10 Bolivia) para no competir por horario y porque no hay ningún
-- humano esperando su resultado — pueden correr de madrugada.
--
-- Idempotente: `cron.schedule(job_name, ...)` hace upsert por nombre
-- (pg_cron 1.4+), así que re-aplicar esta migración reprograma en vez de
-- duplicar. No modifica ninguna política RLS ni ninguna función existente.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Las dos funciones de mantenimiento
-- -----------------------------------------------------------------------------
-- Sin parámetros y sin ruta caliente que las invoque (a diferencia de
-- `web_expire_stale_requests`, que además de por cron corre inline desde
-- `web.solicitar_asesor`): estas dos SOLO las llama `pg_cron`.

CREATE OR REPLACE FUNCTION "public"."web_purge_old_events"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_n integer;
begin
  with borrados as (
    delete from public.web_events
     where created_at < now() - interval '12 months'
    returning 1
  )
  select count(*) into v_n from borrados;
  return v_n;
end;
$$;

ALTER FUNCTION "public"."web_purge_old_events"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."web_purge_old_events"() IS 'Borra (fila completa) los eventos de medición con más de 12 meses, tal como lo declara /legales/privacidad. web_events no tiene valor de registro pasado ese plazo: es medición agregada de primera parte, sin dato personal. Job de pg_cron (web-purgar-eventos), no tiene ruta caliente. Ver docs/web-publica.md §Retención.';

REVOKE ALL ON FUNCTION "public"."web_purge_old_events"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."web_purge_old_events"() TO "service_role";


CREATE OR REPLACE FUNCTION "public"."web_anonymize_stale_contact_requests"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_n integer;
begin
  with anonimizadas as (
    update public.web_contact_requests
       set visitor_token = 'anonimizado_retencion_12m'
     where lead_id is null
       and visitor_token <> 'anonimizado_retencion_12m'
       and created_at < now() - interval '12 months'
    returning 1
  )
  select count(*) into v_n from anonimizadas;
  return v_n;
end;
$$;

ALTER FUNCTION "public"."web_anonymize_stale_contact_requests"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."web_anonymize_stale_contact_requests"() IS 'Vacía visitor_token (centinela fijo, no NULL: la columna es NOT NULL con CHECK de formato) en las solicitudes con más de 12 meses que NUNCA se vincularon a un lead (lead_id IS NULL). Las vinculadas por link_web_contact_to_lead no se tocan: son registro comercial y trg_follow_ups_web_contact las necesita intactas. Job de pg_cron (web-anonimizar-contactos), no tiene ruta caliente. Ver docs/web-publica.md §Retención.';

REVOKE ALL ON FUNCTION "public"."web_anonymize_stale_contact_requests"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."web_anonymize_stale_contact_requests"() TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. Programación
-- -----------------------------------------------------------------------------

-- 03:00 Bolivia
SELECT cron.schedule(
  'web-purgar-eventos',
  '0 7 * * *',
  $$SELECT public.web_purge_old_events();$$
);

-- 03:10 Bolivia
SELECT cron.schedule(
  'web-anonimizar-contactos',
  '10 7 * * *',
  $$SELECT public.web_anonymize_stale_contact_requests();$$
);
