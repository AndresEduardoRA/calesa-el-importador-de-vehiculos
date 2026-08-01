-- =============================================================================
-- 20260731110000 — Triggers de auth.users (registro de usuarios)
-- -----------------------------------------------------------------------------
-- Por qué faltaban: 20260731090000_remote_schema.sql es un dump declarativo
-- generado con `supabase db dump --schema public` — solo captura objetos del
-- schema `public`. Las FUNCIONES public.handle_new_user() y
-- public.block_signup_when_closed() sí quedaron en el dump (viven en public),
-- pero los TRIGGERS que las cuelgan de auth.users no, porque auth.users no es
-- `public`. Un `supabase db reset` de cero corre las funciones sin ejecutarlas
-- nunca: no se crea ningún `profiles` al insertar en auth.users, y el resto
-- del schema (vehicle_states.created_by, catalog_categories.created_by, etc.)
-- tiene FK a profiles. Esto es lo que rompía `supabase db reset` con
-- "vehicle_states_created_by_fkey ... not present in table profiles".
--
-- Nombres exactos: confirmados contra el dump completo (schema+datos) que
-- existió en la raíz del repo como remote_schema.sql antes de julio 2026
-- (ver historial de git, commit 031e7f3 y anteriores) — es el único lugar
-- donde estos triggers quedaron alguna vez versionados:
--   trg_block_signup_when_closed   BEFORE INSERT ON auth.users
--   trg_on_auth_user_created       AFTER  INSERT ON auth.users
--
-- Orden BEFORE/AFTER importa: block_signup corre primero y puede abortar el
-- INSERT (RAISE EXCEPTION) antes de que on_auth_user_created cree el profile.
--
-- Trampa evitada: block_signup_when_closed() bloquea si no encuentra
-- app_settings.registration_open = true (NULL-safe: NULL -> bloquea). El seed
-- (supabase/seed/01_base.sql) ya inserta app_settings con registration_open
-- = true ANTES de insertar usuarios, así que el orden actual es correcto y no
-- hizo falta reordenar nada.
--
-- Idempotente: CREATE OR REPLACE FUNCTION + DROP TRIGGER IF EXISTS/CREATE
-- TRIGGER (Postgres no tiene CREATE TRIGGER IF NOT EXISTS).
-- =============================================================================

DROP TRIGGER IF EXISTS "trg_block_signup_when_closed" ON "auth"."users";
CREATE TRIGGER "trg_block_signup_when_closed"
  BEFORE INSERT ON "auth"."users"
  FOR EACH ROW EXECUTE FUNCTION "public"."block_signup_when_closed"();

DROP TRIGGER IF EXISTS "trg_on_auth_user_created" ON "auth"."users";
CREATE TRIGGER "trg_on_auth_user_created"
  AFTER INSERT ON "auth"."users"
  FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_user"();
