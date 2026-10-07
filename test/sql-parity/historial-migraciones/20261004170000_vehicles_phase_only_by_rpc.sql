-- =============================================================================
-- 20261004170000 — H1 de docs/auditoria-coherencia.md: la fase de un vehículo USA
-- sólo cambia por `change_vehicle_state`
-- -----------------------------------------------------------------------------
-- El hueco (sondas a4, d4 y x1 de la auditoría): `vehicles` conserva el
-- `GRANT ALL` del volcado (20260907123007_remote_schema.sql:17345) y su política
-- de UPDATE (`"vehicles: editar"`, :15703) no distingue columnas. Resultado:
-- `PATCH /rest/v1/vehicles` con `current_state_id` pasaba para el dueño, el admin
-- y el asesor que creó el vehículo —sin grafo, sin roles, sin requisitos, sin
-- esperas y sin historial— y un `INSERT` podía nacer en cualquier fase. China
-- (`china_units`) y Repuestos (`part_items`) ya lo tenían cerrado.
--
-- Esta migración copia el precedente de `part_items` (B3a, docs/DECISIONES.md
-- 2026-10-02) con dos candados:
--
--   (a) UPDATE por columna. `authenticated` pierde el `GRANT UPDATE` de TABLA y
--       recibe uno por cada columna salvo `current_state_id`. Ni el dueño: la
--       política de UPDATE no puede distinguir columnas (no ve OLD), así que lo
--       único que lo cierra es el privilegio. El resto de las columnas queda
--       exactamente como estaba —incluidas `id`, `created_by`, `deleted_*` y
--       `trash_batch_id`, que tampoco tendrían por qué escribirse por PATCH, pero
--       recortarlas es otra decisión y no es la de H1—. Un UPDATE que NOMBRA
--       `current_state_id` falla con 42501 aunque le ponga el mismo valor: el
--       privilegio se chequea contra las columnas del SET, no contra el cambio.
--       Ninguna action de `src/` la manda (inventario en DECISIONES).
--   (b) INSERT sin fase. La política de INSERT suma `current_state_id IS NULL`.
--       A diferencia de `part_items` (que nace en una fase inicial y activa),
--       el alta de un vehículo USA ya nace sin fase —`createVehicleFromForm` no
--       manda la columna— y la primera la pone `change_vehicle_state` (rama
--       `current_state_id IS NULL`: exige que el destino sea inicial, aplica el
--       rol de la fase y deja su fila de historial). Permitir nacer en una
--       inicial se saltaría las tres cosas.
--
-- Lo que NO cambia y sigue escribiendo la fase: las funciones `SECURITY DEFINER`
-- (dueñas: `postgres`, no pasan por GRANT ni por RLS) — `change_vehicle_state` y
-- `process_ended_auctions` (el cron de fin de subasta, que exige la arista y
-- escribe su propio historial) —, la seed y los fixtures de e2e (`postgres`).
-- El cuerpo de `change_vehicle_state` no se toca. `"vehicles: editar"` tampoco.
--
-- El costo, a propósito: una columna NUEVA de `vehicles` no es editable por la
-- API hasta que se le da su `GRANT UPDATE`. `vehicle-phase-writes.sql-parity.test.ts`
-- nombra la lista exacta de las que no lo son.
--
-- Sin tabla ni función nueva: no hay nada que `REVOKE … FROM anon` (el
-- `anon-grants` no tiene qué mirar acá). `anon` no tiene privilegio alguno sobre
-- `vehicles`, ni de tabla ni de columna.
-- =============================================================================

BEGIN;

REVOKE UPDATE ON TABLE "public"."vehicles" FROM "authenticated";

GRANT UPDATE (
  "id", "lot", "name", "year", "transmission", "color", "location", "auction_note",
  "image_url", "auction_date", "auction_end_at", "auction_auto_state_id",
  "auction_processed_at", "current_lead_id", "created_by", "updated_by", "deleted_at",
  "deleted_by", "created_at", "updated_at", "image_url_2", "image_url_3", "image_url_4",
  "image_url_5", "mileage", "source_url", "engine_type", "drivetrain", "fuel_type",
  "title_code", "run_and_drive", "primary_damage", "secondary_damage",
  "estimated_retail_value", "cylinders", "has_key", "vehicle_type", "body_style",
  "buy_now_price", "port_id", "sale_status", "sale_flags", "yard_time_zone",
  "auction_instant_utc", "auction_end_utc", "last_scraped_at", "vin", "is_public",
  "public_slug", "public_price_usd", "public_price_note", "public_highlight", "platform",
  "brand", "model", "public_price_from_usd", "public_price_to_usd",
  "public_price_version_id", "public_price_blue", "public_price_official",
  "public_price_at", "trash_batch_id"
) ON TABLE "public"."vehicles" TO "authenticated";

ALTER POLICY "vehicles: insertar" ON "public"."vehicles"
  WITH CHECK (
    (
      ("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"]))
      AND (NOT ( SELECT "profiles"."is_blocked"
                   FROM "public"."profiles"
                  WHERE ("profiles"."id" = "auth"."uid"())))
      AND ("created_by" = "auth"."uid"())
      AND ("current_state_id" IS NULL)
    )
  );

COMMIT;
