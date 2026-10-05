-- =============================================================================
-- 20261005110000 — H15 de docs/auditoria-coherencia.md: en `vehicles`, la
-- identidad (`id`, `created_by`), la papelera (`deleted_at`, `deleted_by`,
-- `trash_batch_id`) y lo que la app gobierna con una RPC (la subasta, el lead,
-- la vitrina pública y su precio base) ya no se escriben por la API
-- -----------------------------------------------------------------------------
-- El hueco: al cerrar H1 (20261004170000) `vehicles` quedó con `UPDATE` POR
-- COLUMNA, sacándole sólo `current_state_id`; el resto siguió como estaba. Y el
-- `INSERT` seguía con el privilegio de TABLA: nada impedía nacer ya borrado, con
-- vitrina, con lead o con subasta procesada. Lo que dejaba hacer la API a quien
-- ya podía editar la fila (el dueño, el admin y el asesor que la creó):
--   · `deleted_at` + `trash_batch_id` juntos (el CHECK `vehicles_trash_pair_chk`
--     sólo exige que estén los dos o ninguno; la FK, que el lote exista): mandar
--     un vehículo a la papelera sin pasar por `trash_vehicles` —sin lote propio,
--     sin hijos, sin el aviso de repuestos en curso— o dejarlo «restaurado» a
--     medias; `deleted_by` para atribuírselo a otro;
--   · `created_by` (el dueño y el admin: la política lo deja pasar con
--     `created_by = auth.uid() OR rol admin/owner`): reasignar un vehículo, que de
--     ahí en más lo edita otro asesor y deja de editarlo quien lo creó;
--   · `id`: mover la clave primaria (las rutas de Storage cuelgan de ella);
--   · `is_public`, `public_highlight`, `public_price_usd`, `public_price_note`,
--     `public_slug`: publicar en el sitio, destacar o fijar la base del precio sin
--     la clave `vehicles.showcase.write` (que sólo exige `set_vehicle_showcase`);
--   · `auction_auto_state_id`, `auction_processed_at`: elegir a qué fase mueve el
--     cron de fin de subasta (`process_ended_auctions`: exige la arista, pero no
--     el rol ni los requisitos de la fase) o hacer que lo vuelva a procesar o lo
--     salte;
--   · `current_lead_id`: vincular un vehículo a un lead sin pasar por
--     `link_vehicle_to_lead` (que aplica sus reglas de pertenencia).
--
-- Quién las escribe, medido contra el catálogo (todas las funciones de `public`,
-- con y sin comillas), `src/`, las edge functions, la seed, los fixtures y las
-- sondas (la tabla de escritores de H1 en docs/DECISIONES.md, 2026-10-04, y su
-- ampliación en la entrada de H15):
--   · `id`         — nadie. Lo da `uuid_generate_v4()` al insertar; el alta
--                    (`createVehicleFromForm`) no lo manda.
--   · `created_by` — sólo el alta (INSERT: `created_by: user.id`, y la política de
--                    INSERT exige `created_by = auth.uid()`). Nada lo cambia después.
--   · `deleted_at`, `deleted_by`, `trash_batch_id` — sólo la papelera:
--                    `trash_vehicles` (manda), `trash_restore` (restaura) y
--                    `_trash_purge_one` (borra).
--   · `current_lead_id` — `link_vehicle_to_lead`, `unlink_vehicle_from_lead`,
--                    `trash_vehicles` y `trash_restore`.
--   · `auction_processed_at` — `process_ended_auctions`.
--   · `auction_auto_state_id` — nadie lo escribe (sólo lo leen
--                    `process_ended_auctions` y `delete_vehicle_state`).
--   · `is_public`, `public_highlight`, `public_price_usd`, `public_price_note` —
--                    `set_vehicle_showcase` (la vitrina).
--   · `public_slug` — el trigger `vehicles_set_public_slug` (`NEW.public_slug :=`,
--                    que no pasa por privilegios de columna).
-- Todas las funciones son `SECURITY DEFINER` de `postgres` (no pasan por este
-- GRANT ni por RLS) y los triggers no chequean privilegios: esta migración no les
-- cambia el modo ni el cuerpo.
--
-- Lo que NO se cierra aunque se parezca: `public_price_{from,to}_usd`,
-- `public_price_version_id`, `_blue`, `_official` y `_at`. Las escribe por PATCH
-- `writePublicPrice` (cotizaciones/public-price-actions.ts) para quien ya podía
-- editar la fila, y cae a la RPC sólo si la RLS le da 0 filas: tienen un escritor
-- del cliente.
--
-- El cambio, dos candados del mismo mecanismo que H1 (privilegio de columna: la
-- política no ve OLD ni distingue lo escrito de lo que dejó el DEFAULT), ADITIVO:
-- ninguna política, función, tabla ni columna se toca:
--   (a) `REVOKE UPDATE (...)` de las trece columnas a `authenticated`. Un UPDATE
--       que NOMBRA una falla con 42501 aunque le ponga el mismo valor (el
--       privilegio se chequea contra las columnas del SET, no contra el cambio).
--   (b) El INSERT pasa de privilegio de TABLA a privilegio por columna, sin las
--       doce que no se escriben al nacer (las trece menos `created_by`, que sí
--       manda el alta y la política exige `= auth.uid()`). Nacen con su DEFAULT o
--       NULL: vivos, sin vitrina propia (`is_public` nace en `true`, el DEFAULT de
--       siempre), sin lead y sin subasta procesada. `current_state_id` se queda en
--       la lista: la política de INSERT de H1 (`current_state_id IS NULL`) sigue
--       siendo quien la gobierna, idéntica.
--
-- `trash_batch_id` no está en el título de H15 pero sí en su evidencia (el GRANT
-- que trae «id, created_by, deleted_at, deleted_by, trash_batch_id») y no se puede
-- dejar afuera: `deleted_at` sola no entra (el CHECK la ata a `trash_batch_id`),
-- pero con las dos juntas sí.
--
-- Sin tabla ni función nueva: no hay nada que `REVOKE … FROM anon` (el
-- `anon-grants` no tiene qué mirar acá). `anon` no tiene privilegio alguno sobre
-- `vehicles`, ni de tabla ni de columna.
--
-- El costo, a propósito (el mismo de H1): una columna NUEVA de `vehicles` no es
-- editable ni insertable por la API hasta que se le da su `GRANT`.
-- `vehicle-phase-writes.sql-parity.test.ts` nombra la lista exacta de las que no
-- lo son, por UPDATE y por INSERT.
-- =============================================================================

BEGIN;

REVOKE UPDATE (
  "id", "created_by", "deleted_at", "deleted_by", "trash_batch_id",
  "auction_auto_state_id", "auction_processed_at", "current_lead_id",
  "is_public", "public_highlight", "public_slug", "public_price_usd", "public_price_note"
) ON TABLE "public"."vehicles" FROM "authenticated";

REVOKE INSERT ON TABLE "public"."vehicles" FROM "authenticated";

GRANT INSERT (
  "lot", "name", "year", "transmission", "color", "location", "auction_note",
  "image_url", "auction_date", "auction_end_at", "current_state_id", "created_by",
  "updated_by", "created_at", "updated_at", "image_url_2", "image_url_3",
  "image_url_4", "image_url_5", "mileage", "source_url", "engine_type", "drivetrain",
  "fuel_type", "title_code", "run_and_drive", "primary_damage", "secondary_damage",
  "estimated_retail_value", "cylinders", "has_key", "vehicle_type", "body_style",
  "buy_now_price", "port_id", "sale_status", "sale_flags", "yard_time_zone",
  "auction_instant_utc", "auction_end_utc", "last_scraped_at", "vin", "platform",
  "brand", "model", "public_price_from_usd", "public_price_to_usd",
  "public_price_version_id", "public_price_blue", "public_price_official",
  "public_price_at"
) ON TABLE "public"."vehicles" TO "authenticated";

COMMIT;
