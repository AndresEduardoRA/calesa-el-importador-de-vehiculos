-- =============================================================================
-- 20261001130000 — vehicle_transport (A3 de docs/repuestos-y-flujos.md §12)
-- -----------------------------------------------------------------------------
-- Separa naviera/puertos/contenedor/booking/fechas del VEHÍCULO en una tabla
-- propia 1:1, en vez de seguir leyéndolos de `shipments`. Dos motivos (§3.1):
--   1. La política del 2026-09-23 (src/features/logistica/README.md) prohíbe
--      proyectar `shipments`/`shipment_vehicles` en pantallas nuevas.
--   2. El modelo de `shipments` es un EMBARQUE (agrupa N vehículos); el de
--      repuestos y la futura tarjeta de vehículo necesitan el TRANSPORTE de
--      UN vehículo. Son entidades distintas, no un filtro del mismo dato.
-- `vehicles.port_id` NO se toca: nada lo escribe hoy y qué significa en
-- producción es una decisión abierta del diseño (#5), fuera de este paso.
--
-- DETERMINISMO DEL BACKFILL (pedido explícito: no asumir, verificar)
--   `shipment_vehicles_active_vehicle_uq` (remote_schema.sql, índice único
--   parcial sobre vehicle_id WHERE removed_at IS NULL) YA garantiza a lo sumo
--   un embarque activo por vehículo en toda la base, hoy. El backfill de abajo
--   no se apoya solo en eso: usa DISTINCT ON con ORDER BY added_at DESC como
--   cinturón de seguridad explícito, en vez de dejar que un ON CONFLICT mudo
--   dependa de un orden arbitrario de la query. docs/DECISIONES.md
--   (2026-10-01) deja escrita la verificación.
--
-- CONCESIÓN DEL PERMISO NUEVO — INSERT...SELECT, no por roles.key
--   `logistics.transport.write` no se siembra con la lista literal
--   (role_key, permission_key) VALUES (...) que usan 20260907130000 y
--   20260912110000 — esa lista solo cubre a los 3 roles de sistema. El
--   diseño pide expresamente que la reciba TODO rol que hoy tenga
--   `logistics.shipment.write`, incluidos roles aditivos que solo existen en
--   producción: por eso el INSERT selecciona sobre `role_permissions`, no
--   sobre `roles`. Sin precedente en el repo (se verificó con grep), pero es
--   fiel al documento de diseño (§5.4).
--
--   Hace falta deshabilitar `rbac_guard_permission_admin_role_permissions`
--   alrededor del INSERT, igual que 20260912110000 (ver su cabecera, "POR QUÉ
--   EL INSERT DE ROLE_PERMISSIONS DESHABILITA UN TRIGGER"): `supabase db
--   reset` aplica un INSERT de una fila NUEVA en role_permissions en un punto
--   donde el GUC transaccional `rbac.admin_before` todavía no está seteado, y
--   el CONSTRAINT TRIGGER (DEFERRED) la rechaza con "ningún administrador de
--   permisos" aunque la fila no toque ninguna clave rbac.*. Es exactamente el
--   mismo escenario (fila nueva, vía migración, no vía seed), así que se
--   envuelve igual. Es seguro: este INSERT solo AGREGA una clave nueva, nunca
--   quita ninguna de las 3 rbac.*.
--
--   `logistics.transport.write` NO entra al arreglo `v_protected_keys` de
--   rbac_guard_permission_admin_exists()/rbac_set_role_permissions(): el
--   diseño (§5.4) solo pide ese refuerzo para `logistics.state_config.write`
--   y, más adelante, `flows.parts.write`. No se toca esa función acá.
--
-- PAPELERA (docs/papelera-vehiculos.md §2.2)
--   Hijo RESTRICTIVE de `vehicles`, mismo patrón que `vehicle_documents`/
--   `shipment_vehicles`. Un embarque de un vehículo ya en la papelera se
--   backfillea igual (no se filtra por deleted_at) y la RESTRICTIVE ya lo
--   esconde — es el caso que pide el diseño.
-- =============================================================================

BEGIN;

SET search_path = '';

-- ── 1. Tabla ──────────────────────────────────────────────────────────────
-- PK en vehicle_id (no un id propio): el 1:1 con vehicles es estructural, no
-- solo una convención de la app. Sin created_by: el diseño (§3.1) solo lista
-- updated_by — nadie "crea" esta fila a mano, nace del backfill o de la
-- tarjeta de A4 al tocar el primer campo.
CREATE TABLE "public"."vehicle_transport" (
    "vehicle_id" "uuid" NOT NULL,
    "carrier_company_id" "uuid",
    "origin_port_id" "uuid",
    "destination_port_id" "uuid",
    "container_number" "text",
    "booking_reference" "text",
    "departed_at" "date",
    "eta" "date",
    "notes" "text",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vehicle_transport_pkey" PRIMARY KEY ("vehicle_id")
);

ALTER TABLE "public"."vehicle_transport" OWNER TO "postgres";

COMMENT ON TABLE "public"."vehicle_transport" IS 'Naviera, puertos, contenedor, booking y fechas de transporte de UN vehículo. 1:1 con vehicles (PK = vehicle_id). No vive en shipments/shipment_vehicles (esas tablas modelan el EMBARQUE, que agrupa N vehículos; la política del 2026-09-23 prohíbe además proyectarlas en pantallas nuevas). Backfillada una vez desde el embarque activo de cada vehículo (docs/repuestos-y-flujos.md §3.1); después de esa migración, la verdad es esta tabla — editar un embarque en las rutas de mantenimiento no se sincroniza acá.';

ALTER TABLE "public"."vehicle_transport"
    ADD CONSTRAINT "vehicle_transport_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;

ALTER TABLE "public"."vehicle_transport"
    ADD CONSTRAINT "vehicle_transport_carrier_company_id_fkey" FOREIGN KEY ("carrier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."vehicle_transport"
    ADD CONSTRAINT "vehicle_transport_origin_port_id_fkey" FOREIGN KEY ("origin_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."vehicle_transport"
    ADD CONSTRAINT "vehicle_transport_destination_port_id_fkey" FOREIGN KEY ("destination_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."vehicle_transport"
    ADD CONSTRAINT "vehicle_transport_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_vehicle_transport_upd" BEFORE UPDATE ON "public"."vehicle_transport" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── 2. RLS ────────────────────────────────────────────────────────────────
-- Mismo gate que el resto de logística por vehículo (vehicle_documents,
-- remote_schema.sql:15542-15554), sin "deleted_at is null" propio: esta tabla
-- no tiene borrado suave.
ALTER TABLE "public"."vehicle_transport" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_transport: leer" ON "public"."vehicle_transport" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('logistics.read.all'::"text") ) OR "public"."can_access_vehicle_logistics"("vehicle_id"));

CREATE POLICY "vehicle_transport: insertar" ON "public"."vehicle_transport" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('logistics.transport.write'::"text") ));

CREATE POLICY "vehicle_transport: editar" ON "public"."vehicle_transport" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('logistics.transport.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('logistics.transport.write'::"text") ));

CREATE POLICY "vehicle_transport: eliminar" ON "public"."vehicle_transport" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('logistics.transport.write'::"text") ));

-- Papelera (docs/papelera-vehiculos.md §2.2): hijo RESTRICTIVE de vehicles.
-- Texto EXACTO que exige trash-policies.sql-parity.test.ts (alias = primera
-- letra del padre).
CREATE POLICY "vehicle_transport: vehículo fuera de la papelera" ON "public"."vehicle_transport"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS ( SELECT 1 FROM "public"."vehicles" "v" WHERE (("v"."id" = "vehicle_transport"."vehicle_id") AND ("v"."deleted_at" IS NULL)))));

GRANT ALL ON TABLE "public"."vehicle_transport" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_transport" TO "service_role";

-- Tabla nueva ⇒ pg_default_acl le suma "anon" al ACL por default. La RLS de
-- arriba ya la deja sin filas, pero se revoca explícito (mismo patrón que
-- 20260915120000/20260917160000) para no sumar otra fila a esa deuda.
REVOKE ALL ON TABLE "public"."vehicle_transport" FROM "anon";

-- ── 3. Permiso logistics.transport.write ─────────────────────────────────
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES (
  'logistics.transport.write', 'logistics', 'transport', 'write',
  'Editar el transporte del vehículo',
  'Editar naviera, puertos, contenedor, booking y fechas de transporte de un vehículo (vehicle_transport).',
  'rls:vehicle_transport(insert,update,delete)', 35
)
ON CONFLICT ("key") DO NOTHING;

-- Concesión por INSERT...SELECT desde quien HOY tiene logistics.shipment.write
-- (incluidos roles aditivos que solo existen en producción) — ver cabecera.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "rp"."role_id", 'logistics.transport.write'
FROM "public"."role_permissions" "rp"
WHERE "rp"."permission_key" = 'logistics.shipment.write'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

-- ── 4. Backfill desde el embarque activo de cada vehículo ────────────────
-- No se filtra por vehicles.deleted_at: un vehículo ya en la papelera se
-- backfillea igual (§2 ya lo oculta con la RESTRICTIVE). arrived_at no se
-- copia (es una fase del flujo de vehículos, no un dato — §8 del diseño).
-- container_number arranca NULL (shipments no tiene esa columna).
-- departure_at/eta son timestamptz ancladas a medianoche de Bolivia
-- (docs/DECISIONES.md 2026-09-09); se castean a date en esa misma zona,
-- igual que logistics_inbox_facts().
INSERT INTO "public"."vehicle_transport"
  ("vehicle_id", "carrier_company_id", "origin_port_id", "destination_port_id", "booking_reference", "departed_at", "eta")
SELECT DISTINCT ON ("sv"."vehicle_id")
  "sv"."vehicle_id",
  "s"."carrier_company_id",
  "s"."origin_port_id",
  "s"."destination_port_id",
  "s"."reference",
  ("s"."departure_at" AT TIME ZONE 'America/La_Paz')::date,
  ("s"."eta" AT TIME ZONE 'America/La_Paz')::date
FROM "public"."shipment_vehicles" "sv"
JOIN "public"."shipments" "s" ON "s"."id" = "sv"."shipment_id"
WHERE "sv"."removed_at" IS NULL
ORDER BY "sv"."vehicle_id", "sv"."added_at" DESC
ON CONFLICT ("vehicle_id") DO NOTHING;

COMMIT;
