-- =============================================================================
-- 20260914110000 — Cerrar los agujeros de `anon EXECUTE` (docs/ESTADO.md,
-- "Deuda abierta: anon tiene EXECUTE sobre casi todo public")
-- -----------------------------------------------------------------------------
-- Diagnóstico ya hecho, no se repite acá: `anon` no recibe el EXECUTE por
-- PUBLIC sino como entrada propia en la ACL (`pg_default_acl` con
-- grantor=postgres, schema=public, anon=X para FUNCTIONS), así que
-- `REVOKE ALL ... FROM PUBLIC` no le quita nada — hay que revocárselo A
-- `anon` explícitamente, función por función. Molde:
-- `20260914100000_search_catalog_vehicles_include_inactive.sql`.
--
-- Dos grupos, cerrados juntos acá:
--
-- 1) Las 9 confirmadas por ESTADO.md ejecutándose como `anon` sin ninguna
--    guarda (`assert_authenticated()` u otra) y sin necesidad de leer filas
--    para ser un problema — de lectura (`get_vehicle_estimate`,
--    `my_role_context`, `get_owner_id`) o de escritura sin límite
--    (`next_invoice_number`, las tres `web_*` de purga/anonimización,
--    `process_ended_auctions`, `seed_default_pipeline`).
--
--    Camino legítimo verificado ANTES de revocar (no asumido): se corrió
--    `pg_depend` sobre `pg_rewrite` — la misma técnica con la que ESTADO.md
--    encontró que `web.vehiculos_china` depende de
--    `catalog_body_style_label`, `catalog_drivetrain_label` y
--    `transmission_type_label` — contra las 9 funciones de este grupo, y
--    además se grepeó el texto de las 9 vistas de `web.*` (`ajustes`,
--    `asesores`, `faqs`, `guias`, `testimonios`, `vehiculos`,
--    `vehiculos_china`, `vehiculos_oficina`, `vehiculos_usa`) buscando sus
--    nombres. Cero coincidencias en ambos casos: ninguna de las 9 la
--    alcanza `anon` evaluado como invocante de una vista de `web`. Tampoco
--    hay un `.rpc(...)` de esta app que las llame sin sesión: los call
--    sites que existen en `src/` (`get_vehicle_estimate` en
--    `vehiculos/queries/vehicle-detail.ts`, `next_invoice_number` en
--    `cotizaciones/invoice-actions.ts`, `my_role_context` en
--    `auth/lib/roles.ts`) corren todos con el cliente de servidor
--    autenticado, nunca desde una ruta pública sin sesión. Las tres `web_*`
--    y `process_ended_auctions` son de cron/`service_role`: sin call site
--    en `src/` en absoluto. `seed_default_pipeline` y `get_owner_id`
--    tampoco tienen un `.rpc(...)` que las llame por fuera del propio SQL.
--    Ninguna de las 9 queda afuera de este REVOKE.
--
-- 2) Las 3 restantes del buscador global (`search_leads_scoped`,
--    `search_office_vehicles`, `search_vehicles_global`) que el FAIL de
--    assert 11a ya traía documentado desde ANTES de esta migración — el
--    mismo bloque BG cuya cuarta función hermana, `search_catalog_vehicles`,
--    recibió su REVOKE explícito en 20260914100000 porque de todos modos
--    necesitaba un DROP+CREATE. Estas tres no cambian de firma ni de
--    comportamiento, así que no habían tenido su propio REVOKE hasta ahora.
--    Son SECURITY INVOKER (assert 10 del smoke) con RLS `TO authenticated`
--    como defensa ya existente — una llamada como `anon` ya devuelve 0
--    filas (assert 11b) —, así que este REVOKE es config-only: cierra la
--    superficie sin cambiar comportamiento observable.
--
-- Sí quedan afuera (no las toca esta migración, a propósito):
-- `catalog_body_style_label`, `catalog_drivetrain_label` y
-- `transmission_type_label` — las tres que SÍ tiene que poder ejecutar
-- `anon` porque `web.vehiculos_china` las evalúa como invocante. Esas
-- necesitan la opción C de ESTADO.md (barrido + allowlist), no un REVOKE
-- puntual. Tampoco se toca `rbac_permission_admin_count` (en la tabla de
-- ESTADO.md pero fuera de la lista de 9 de esta migración) ni la causa raíz
-- (`pg_default_acl`, opción C) ni el barrido completo de las 193 rutinas de
-- `public` con allowlist (opción D): ambas quedan abiertas, ver ESTADO.md.
--
-- `authenticated` y `service_role` no se tocan: el proacl de las 12, antes
-- de este REVOKE, ya las tenía con EXECUTE (`authenticated=X/postgres,
-- service_role=X/postgres`) por el `ALTER DEFAULT PRIVILEGES` del squash —
-- no hace falta reemitir ese GRANT.
-- =============================================================================

BEGIN;

-- Grupo 1: las 9 confirmadas por ESTADO.md.
REVOKE ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."next_invoice_number"("p_series" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."web_purge_old_events"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."web_anonymize_stale_contact_requests"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."process_ended_auctions"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."my_role_context"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."get_owner_id"() FROM "anon";

-- Grupo 2: las 3 hermanas de search_catalog_vehicles que quedaron afuera
-- de 20260914100000.
REVOKE ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM "anon";

COMMIT;
