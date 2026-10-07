-- =============================================================================
-- Cierre estático de anon sobre las RPC que nacieron o se reemplazaron sin un
-- `REVOKE ALL … FROM anon` que el analizador pueda leer
-- (docs/DECISIONES.md, 2026-10-02 — «anon cerrado»).
-- =============================================================================
--
-- Por qué existe. `test/sql-parity/anon-grants.test.ts` (nuevo) exige, por
-- archivo, un REVOKE a `anon` junto a cada función creada. Estas 27 no lo
-- cumplían, por dos razones distintas y ninguna es un hueco visible en el stack
-- local (allí `anon` no recibe privilegios por defecto):
--
--   1. B1/B2a (20261002130000, 20261002140000) revocaban en un bucle `DO` con
--      `EXECUTE format(...)`: correcto en ejecución, ilegible para un análisis
--      estático.
--   2. Varias son `CREATE OR REPLACE` de funciones que ya existían
--      (20261001100000, 20261001150000, 20261001160000, 20261002110000,
--      20261002150000). Postgres conserva las ACL al reemplazar, así que su
--      estado depende de la migración ORIGINAL; las cuatro de 20261001150000
--      (set_state_requirement_blocking, remove_state_requirement,
--      logistics_chain_summary, logistics_document_coverage) sólo hicieron
--      `REVOKE … FROM PUBLIC`, que en un proyecto alojado NO alcanza a `anon`:
--      allí recibe EXECUTE como rol, por `ALTER DEFAULT PRIVILEGES`.
--
-- Qué hace. Un `REVOKE ALL … FROM PUBLIC` y otro `FROM anon`, estáticos y con
-- firma completa, sobre cada una. No toca a `authenticated` ni a
-- `service_role`: las 27 ya tienen su GRANT explícito (verificado en
-- `proacl` local), así que revocar PUBLIC no les quita el acceso a nadie.
-- Idempotente: sobre un `anon` ya cerrado es un no-op.
--
-- Ninguna de las 27 está en la lista de RPC que el sitio público llama como
-- anon (elimportador-web: registrar_evento, solicitar_asesor, portal_login,
-- portal_change_password, portal_snapshot, portal_document_path; y
-- get_registration_open, la lista blanca de rbac-smoke).
--
-- Desde esta migración el analizador es ESTRICTO (FIRST_GUARDED): un
-- `CREATE OR REPLACE` repite su REVOKE, y no hay `DO` dinámico para revocar.
-- =============================================================================

BEGIN;

REVOKE ALL ON FUNCTION "public"."_vehicle_field_is_set"(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_field_is_set"(uuid, text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."_vehicle_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."add_part_state_requirement"(uuid, text, uuid, text, boolean, text, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_part_state_requirement"(uuid, text, uuid, text, boolean, text, integer, integer, text[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."add_part_state_transition"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_part_state_transition"(uuid, uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"(uuid, uuid, text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."create_part_state"(text, text, text, boolean, boolean, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_part_state"(text, text, text, boolean, boolean, integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."create_parts_catalog_entry"(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_parts_catalog_entry"(text, text, text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."delete_part_state"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_state"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."delete_parts_catalog_entry"(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_parts_catalog_entry"(text, uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."get_parts_catalog_reference_counts"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."get_parts_catalog_reference_counts"(text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."logistics_chain_summary"(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."logistics_chain_summary"(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."logistics_document_coverage"(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."logistics_document_coverage"(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."logistics_inbox_facts"(boolean, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."logistics_inbox_facts"(boolean, date, integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."rbac_delete_role"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_delete_role"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"(uuid, text[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."remove_part_state_transition"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_part_state_transition"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."remove_state_requirement"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_state_requirement"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."reorder_part_states"(uuid[], timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reorder_part_states"(uuid[], timestamp with time zone) FROM "anon";
REVOKE ALL ON FUNCTION "public"."set_part_state_allowed_roles"(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_part_state_allowed_roles"(uuid, uuid[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"(uuid, boolean) FROM "anon";
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_shape"(uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_shape"(uuid, integer, integer, text[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."set_parts_catalog_entry_active"(text, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_parts_catalog_entry_active"(text, uuid, boolean) FROM "anon";
REVOKE ALL ON FUNCTION "public"."set_state_requirement_blocking"(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_state_requirement_blocking"(uuid, boolean) FROM "anon";
REVOKE ALL ON FUNCTION "public"."swap_parts_catalog_sort_order"(text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."swap_parts_catalog_sort_order"(text, uuid, uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."update_part_state"(uuid, jsonb, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_part_state"(uuid, jsonb, timestamp with time zone) FROM "anon";
REVOKE ALL ON FUNCTION "public"."update_parts_catalog_entry"(text, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_parts_catalog_entry"(text, uuid, text, text) FROM "anon";

COMMIT;
