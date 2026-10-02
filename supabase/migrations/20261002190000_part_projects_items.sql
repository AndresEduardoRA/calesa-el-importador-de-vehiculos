-- =============================================================================
-- 20261002190000 — Repuestos B3a: proyectos, ítems, historial y notas
-- -----------------------------------------------------------------------------
-- B3 de docs/repuestos-y-flujos.md (§3.4, §5.1, §6.1–§6.3, §6.7, §6.8, §7, §12),
-- la parte de DATOS. El cambio de fase (change_part_item_state/s), el evaluador
-- de datos (_part_item_field_is_set) y el catálogo de campos son B3b y no están
-- acá.
--
-- QUÉ ENTRA
--   1. Cuatro tablas, SIN NINGUNA FILA:
--        part_projects            un proyecto por vehículo (vinculado o externo)
--        part_items               un repuesto (una fila del Excel)
--        part_item_state_history  cada cambio de fase de un ítem
--        part_item_notes          bitácora de un ítem (borrado suave)
--   2. RLS por clave (§6.7): leer con parts.project.read, escribir con
--      parts.project.write; el historial no se escribe por ninguna política.
--      `anon` sin ningún privilegio, toda política TO authenticated.
--   3. Las claves parts.project.write y parts.item.advance, concedidas a owner y
--      admin por roles.key (ON CONFLICT DO NOTHING), y la clave
--      parts.project.read que suma las tablas nuevas a su enforced_at.
--   4. Dos RPC de contactos (§3.4): parts_contact_options y parts_contact_names.
--   5. delete_part_project, la única puerta para borrar un proyecto.
--   6. Una guarda de trigger: un proyecto por vehículo, con mensaje legible.
--   7. delete_part_state suma lo que B2 dejó prometido para cuando existieran
--      los ítems: «repuestos en la fase» e «historial», antes de la fase inicial.
--
-- EL CLIENTE ES UN DATO PROPIO DEL PROYECTO (decisión #1 del §14, respondida por
-- el dueño el 2026-10-02): client_name y client_phone viven en part_projects, y
-- lead_id es un vínculo OPCIONAL (ON DELETE SET NULL) a leads. client_name es
-- obligatorio: quien no puede ver el lead vinculado (la RLS de leads manda, y
-- ninguna función de acá la saltea: ninguna lee leads) ve los datos propios, y
-- tienen que existir. client_phone es opcional. La protección de teléfono por
-- asesor de `leads` NO se aplica a este dato: cualquiera con parts.project.read
-- lo lee (queda escrito en la descripción de la clave y en DECISIONES).
--
-- NINGÚN COSTO EN part_items (§6.2). La RLS no puede esconder una columna: quien
-- tiene parts.project.read la leería directo por la API (fuga F6 de
-- docs/PLAN.md). `price` es el precio al CLIENTE; los costos van en tablas con
-- su propia política (B7).
--
-- parts.item.advance NO ES DECORATIVA AUNQUE SU RPC LLEGUE EN B3b. Si
-- part_items.current_state_id se pudiera escribir con la política de
-- parts.project.write, quien tiene esa clave movería un repuesto de fase por la
-- API, sin la clave de avanzar, sin historial y sin requisitos. Dos candados:
--   · authenticated no tiene GRANT UPDATE sobre current_state_id (ni sobre
--     project_id, ni sobre created_by): grants por columna, el mismo patrón de
--     tasks (20260912180000). La única puerta será la RPC de B3b (DEFINER).
--   · el INSERT sólo entra a una fase inicial y activa (§6.8): la política lo
--     exige. Las RPC DEFINER (B3b, el importador de B13) no pasan por RLS.
-- part_item_state_history no lleva política de escritura ni GRANT de escritura:
-- sólo la escribirá esa RPC.
--
-- UN PROYECTO POR VEHÍCULO, CON MENSAJE LEGIBLE. El índice único parcial
-- (vehicle_id IS NOT NULL) es la regla; el trigger BEFORE INSERT/UPDATE OF
-- vehicle_id la anticipa con un mensaje en castellano (23505) y es SECURITY
-- DEFINER para que no dependa de que quien escribe pueda LEER el otro proyecto.
-- No dice cuál es: no filtra nada. Dos altas simultáneas igual chocan con el
-- índice (23505 crudo): es el respaldo, no el camino normal.
--
-- BORRAR UN PROYECTO. Sin política ni GRANT de DELETE: la única puerta es
-- delete_part_project (parts.project.write, §5.1), que cuenta los repuestos,
-- rechaza con un mensaje legible (23514, como delete_parts_catalog_entry) y
-- audita. Las FK de los hijos hacia part_projects son RESTRICT y son el respaldo:
-- el día que B7 y B10 sumen compras, pagos y cotizaciones, la función atrapa el
-- 23503 y lo traduce, sin volver a tocarla. Cerrar (closed_at) archiva.
--
-- PAPELERA (§7). part_projects.vehicle_id es `queda` (TRASH_FOREIGN_KEYS):
-- ON DELETE SET NULL, y ninguna política de esta migración mira a `vehicles`,
-- así que un vehículo en la papelera NO esconde su proyecto, que conserva la foto
-- (vehicle_label, vin). Al purgarlo la FK pone vehicle_id en NULL y el proyecto
-- queda como externo. Ninguna función nueva nombra tablas de la papelera en su
-- cuerpo (la Red 2 las trataría como lectoras de vehículos): el texto de contexto
-- va en esta cabecera, que no es parte de ningún cuerpo.
--
-- LAS CLAVES (§5.4)
--   · permissions: ON CONFLICT (key) DO NOTHING, con su enforced_at real.
--     EXCEPCIÓN DOCUMENTADA: parts.item.advance entra ya (el pedido de B3a la
--     incluye) pero su punto de enforcement, las RPC de cambio de fase, es B3b.
--     Su enforced_at lo dice con todas las letras (precedente: rbac.role.read) y
--     B3b lo reemplaza junto con las RPC.
--   · role_permissions: owner y admin por roles.key (sin UUIDs literales), con el
--     trigger del guardián deshabilitado alrededor del INSERT — misma razón que
--     20260912110000 y B1: este INSERT sólo AGREGA claves. Asesor ninguna.
--
-- REVERSIÓN: DROP de las cuatro tablas y de las funciones nuevas; DELETE de las
-- dos claves y vuelta del enforced_at/description de parts.project.read;
-- delete_part_state vuelve a su cuerpo de 20261002150000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

-- ── part_projects ────────────────────────────────────────────────────────────
CREATE TABLE "public"."part_projects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vehicle_id" "uuid",
    "vehicle_label" "text" NOT NULL,
    "vin" "text",
    "lead_id" "uuid",
    "client_name" "text" NOT NULL,
    "client_phone" "text",
    "vehicle_arrived_on" "date",
    "notes" "text",
    "closed_at" timestamp with time zone,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_projects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_projects_vehicle_label_not_empty" CHECK (("btrim"("vehicle_label") <> ''::"text")),
    CONSTRAINT "part_projects_vin_not_empty" CHECK ((("vin" IS NULL) OR ("btrim"("vin") <> ''::"text"))),
    CONSTRAINT "part_projects_client_name_not_empty" CHECK (("btrim"("client_name") <> ''::"text")),
    CONSTRAINT "part_projects_client_phone_not_empty" CHECK ((("client_phone" IS NULL) OR ("btrim"("client_phone") <> ''::"text")))
);

ALTER TABLE "public"."part_projects" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_projects" IS 'Un proyecto de repuestos por vehículo (§6.1 de docs/repuestos-y-flujos.md): el bloque de filas de un vehículo en el Excel. vehicle_id vincula a vehicles (ON DELETE SET NULL: papelera = queda, §7) o es NULL para un vehículo externo; vehicle_label y vin son la foto del vehículo (el dato, si es externo). El cliente es un dato PROPIO (client_name, client_phone) con un vínculo opcional a un lead (decisión #1, respondida por el dueño). Lectura: parts.project.read; escritura: parts.project.write; sin DELETE directo: delete_part_project. Sin ninguna fila de origen: no hay backfill.';
COMMENT ON COLUMN "public"."part_projects"."vehicle_id" IS 'Vehículo vinculado, o NULL (externo, o su vehículo se purgó). Único cuando no es nulo. ON DELETE SET NULL: un vehículo en la papelera NO esconde el proyecto (§7) y al purgarlo la FK lo deja como externo con su foto.';
COMMENT ON COLUMN "public"."part_projects"."vehicle_label" IS 'Cómo se llama el vehículo en pantalla. Para un externo es el dato; para un vinculado, la foto copiada al vincular, que se usa sólo cuando el vehículo no se puede leer (papelera o purgado). Puede quedar desactualizada; la acción «Actualizar datos del vehículo» (B4) la refresca.';
COMMENT ON COLUMN "public"."part_projects"."vin" IS 'VIN del vehículo (la foto, como vehicle_label). NULL si se desconoce.';
COMMENT ON COLUMN "public"."part_projects"."lead_id" IS 'Vínculo OPCIONAL al lead del CRM. ON DELETE SET NULL. Mostrar el lead pasa por la RLS de leads: quien no lo ve, ve client_name y client_phone. Ninguna función de repuestos lee leads.';
COMMENT ON COLUMN "public"."part_projects"."client_name" IS 'Nombre del cliente: dato PROPIO del proyecto (decisión #1). Obligatorio: es lo que ve quien no puede ver el lead vinculado.';
COMMENT ON COLUMN "public"."part_projects"."client_phone" IS 'Celular del cliente: dato PROPIO del proyecto, opcional. Lo lee CUALQUIERA con parts.project.read (la protección de teléfono por asesor de leads no se aplica acá, decisión #1; ver docs/DECISIONES.md).';
COMMENT ON COLUMN "public"."part_projects"."vehicle_arrived_on" IS 'Fecha de llegada del vehículo cargada a mano, sólo para externos (§8). B5 define cómo se combina con la del historial de logística.';
COMMENT ON COLUMN "public"."part_projects"."closed_at" IS 'Cerrar archiva el proyecto. No es borrar: borrar sólo se puede sin repuestos (delete_part_project).';

-- Un proyecto por vehículo; los externos (vehicle_id NULL) no compiten.
CREATE UNIQUE INDEX "part_projects_vehicle_id_key" ON "public"."part_projects" USING "btree" ("vehicle_id") WHERE ("vehicle_id" IS NOT NULL);
CREATE INDEX "part_projects_lead_id_idx" ON "public"."part_projects" USING "btree" ("lead_id");

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_projects_upd" BEFORE UPDATE ON "public"."part_projects" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── part_items ───────────────────────────────────────────────────────────────
-- Los nombres de las columnas siguen las claves de §2.3 (item.supplier →
-- supplier_company_id, item.workshop_arrived_at → workshop_arrived_at, …) para
-- que el evaluador de B3b no necesite renombrar nada. Ningún costo (§6.2).
CREATE TABLE "public"."part_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "description" "text" NOT NULL,
    "part_type_id" "uuid",
    "condition_id" "uuid",
    "quantity" integer DEFAULT 1 NOT NULL,
    "price" numeric(12,2),
    "current_state_id" "uuid" NOT NULL,
    "ordered_at" "date",
    "supplier_company_id" "uuid",
    "us_warehouse_company_id" "uuid",
    "courier_company_id" "uuid",
    "tracking_number" "text",
    "transport_mode_id" "uuid",
    "carrier_company_id" "uuid",
    "origin_port_id" "uuid",
    "destination_port_id" "uuid",
    "container_number" "text",
    "origin_country_id" "uuid",
    "departed_at" "date",
    "eta" "date",
    "workshop_company_id" "uuid",
    "workshop_arrived_at" "date",
    "ap_expires_at" "date",
    "origin_order" "text",
    "notes" "text",
    "surplus_at" timestamp with time zone,
    "surplus_note" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_items_description_not_empty" CHECK (("btrim"("description") <> ''::"text")),
    CONSTRAINT "part_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "part_items_price_check" CHECK ((("price" IS NULL) OR ("price" >= (0)::numeric)))
);

ALTER TABLE "public"."part_items" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_items" IS 'Un repuesto (una fila del Excel, §6.2). ES EL ÍTEM, no el proyecto, el que recorre el flujo de repuestos (§6.8): current_state_id apunta a part_states. NINGÚN COSTO vive acá (la RLS no esconde columnas): price es el precio al cliente; los costos van en tablas con su propia política (B7). Lectura: parts.project.read; alta y edición: parts.project.write. current_state_id, project_id y created_by NO se pueden actualizar directo (sin GRANT UPDATE por columna): la única puerta para mover de fase es la RPC de B3b, con parts.item.advance. Sin DELETE directo.';
COMMENT ON COLUMN "public"."part_items"."current_state_id" IS 'Fase actual (part_states). ON DELETE RESTRICT: un ítem nunca se va con su fase (delete_part_state cuenta y avisa). El alta sólo entra a una fase inicial y activa (política de INSERT); después sólo lo mueve la RPC de cambio de fase (B3b): authenticated no tiene GRANT UPDATE sobre esta columna.';
COMMENT ON COLUMN "public"."part_items"."price" IS 'Precio al CLIENTE de la fila. No es un costo (§6.2). Si es unitario o el total de la línea, y la moneda, los fija la decisión abierta #4 (B9/B10).';
COMMENT ON COLUMN "public"."part_items"."carrier_company_id" IS 'La NAVIERA (Maersk, MSC…; propósito `naviera`), con el mismo nombre que shipments.carrier_company_id y vehicle_transport.carrier_company_id. El transportista de paquetería (USPS, FedEx…) es courier_company_id.';
COMMENT ON COLUMN "public"."part_items"."courier_company_id" IS 'El transportista (USPS, FedEx…; propósito `courier`). La naviera es carrier_company_id.';
COMMENT ON COLUMN "public"."part_items"."ap_expires_at" IS 'Vencimiento AP. Qué es, y si tiene que avisar antes de vencer, es la decisión abierta #7; la columna existe igual.';
COMMENT ON COLUMN "public"."part_items"."origin_order" IS 'Orden de origen: la referencia del pedido en el proveedor (texto libre).';
COMMENT ON COLUMN "public"."part_items"."surplus_at" IS 'Marca de sobrante (stock, B8): cuándo pasó a stock. NULL = no es un sobrante.';

CREATE INDEX "part_items_project_id_idx" ON "public"."part_items" USING "btree" ("project_id");
CREATE INDEX "part_items_current_state_id_idx" ON "public"."part_items" USING "btree" ("current_state_id");
-- Las FK a empresas: para el SET NULL al borrar una empresa y para
-- parts_contact_names, que pregunta «¿la referencia algún ítem?».
CREATE INDEX "part_items_supplier_company_id_idx" ON "public"."part_items" USING "btree" ("supplier_company_id");
CREATE INDEX "part_items_us_warehouse_company_id_idx" ON "public"."part_items" USING "btree" ("us_warehouse_company_id");
CREATE INDEX "part_items_courier_company_id_idx" ON "public"."part_items" USING "btree" ("courier_company_id");
CREATE INDEX "part_items_carrier_company_id_idx" ON "public"."part_items" USING "btree" ("carrier_company_id");
CREATE INDEX "part_items_workshop_company_id_idx" ON "public"."part_items" USING "btree" ("workshop_company_id");
-- Las FK a catálogos propios: B1 cuenta toda FK que apunte a un catálogo para
-- frenar el borrado de un valor en uso, sin recorrer la tabla entera.
CREATE INDEX "part_items_part_type_id_idx" ON "public"."part_items" USING "btree" ("part_type_id");
CREATE INDEX "part_items_condition_id_idx" ON "public"."part_items" USING "btree" ("condition_id");
CREATE INDEX "part_items_transport_mode_id_idx" ON "public"."part_items" USING "btree" ("transport_mode_id");
CREATE INDEX "part_items_origin_country_id_idx" ON "public"."part_items" USING "btree" ("origin_country_id");

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."part_projects"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_current_state_id_fkey" FOREIGN KEY ("current_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_condition_id_fkey" FOREIGN KEY ("condition_id") REFERENCES "public"."part_conditions"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_transport_mode_id_fkey" FOREIGN KEY ("transport_mode_id") REFERENCES "public"."part_transport_modes"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_origin_country_id_fkey" FOREIGN KEY ("origin_country_id") REFERENCES "public"."part_origin_countries"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_supplier_company_id_fkey" FOREIGN KEY ("supplier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_us_warehouse_company_id_fkey" FOREIGN KEY ("us_warehouse_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_courier_company_id_fkey" FOREIGN KEY ("courier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_carrier_company_id_fkey" FOREIGN KEY ("carrier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_workshop_company_id_fkey" FOREIGN KEY ("workshop_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_origin_port_id_fkey" FOREIGN KEY ("origin_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_destination_port_id_fkey" FOREIGN KEY ("destination_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_items_upd" BEFORE UPDATE ON "public"."part_items" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── part_item_state_history ──────────────────────────────────────────────────
CREATE TABLE "public"."part_item_state_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "from_state_id" "uuid",
    "to_state_id" "uuid" NOT NULL,
    "changed_by" "uuid",
    "note" "text",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_item_state_history_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."part_item_state_history" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_item_state_history" IS 'Cada cambio de fase de un ítem de repuesto (§6.3), con su nota. Lo escribirá SÓLO la RPC de cambio de fase (B3b): no tiene política de escritura ni GRANT de escritura para authenticated. from_state_id NULL = primera entrada. Lectura: parts.project.read. FK hacia las fases RESTRICT: delete_part_state cuenta el historial antes de borrar.';

CREATE INDEX "part_item_state_history_item_id_idx" ON "public"."part_item_state_history" USING "btree" ("item_id", "changed_at" DESC);
CREATE INDEX "part_item_state_history_from_state_id_idx" ON "public"."part_item_state_history" USING "btree" ("from_state_id");
CREATE INDEX "part_item_state_history_to_state_id_idx" ON "public"."part_item_state_history" USING "btree" ("to_state_id");

ALTER TABLE "public"."part_item_state_history"
    ADD CONSTRAINT "part_item_state_history_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."part_items"("id") ON DELETE CASCADE;

ALTER TABLE "public"."part_item_state_history"
    ADD CONSTRAINT "part_item_state_history_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_item_state_history"
    ADD CONSTRAINT "part_item_state_history_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_item_state_history"
    ADD CONSTRAINT "part_item_state_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- ── part_item_notes ──────────────────────────────────────────────────────────
CREATE TABLE "public"."part_item_notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "item_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "happened_on" "date" DEFAULT (("now"() AT TIME ZONE 'America/La_Paz'::"text"))::"date" NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "deleted_by" "uuid",
    CONSTRAINT "part_item_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_item_notes_body_not_empty" CHECK (("btrim"("body") <> ''::"text"))
);

ALTER TABLE "public"."part_item_notes" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_item_notes" IS 'Bitácora de un ítem de repuesto (§6.3): donde aterrizan los ~280 comentarios de celda del Excel. happened_on es la fecha del hecho (por defecto hoy en la zona de Bolivia). Borrado SUAVE (deleted_at): la política de lectura NO lo filtra (un UPDATE de deleted_at con RETURNING fallaría contra una SELECT que lo esconde); los lectores filtran deleted_at IS NULL. Lectura: parts.project.read; alta y edición: parts.project.write.';

CREATE INDEX "part_item_notes_item_id_idx" ON "public"."part_item_notes" USING "btree" ("item_id", "happened_on");

ALTER TABLE "public"."part_item_notes"
    ADD CONSTRAINT "part_item_notes_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."part_items"("id") ON DELETE CASCADE;

ALTER TABLE "public"."part_item_notes"
    ADD CONSTRAINT "part_item_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_item_notes"
    ADD CONSTRAINT "part_item_notes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_item_notes"
    ADD CONSTRAINT "part_item_notes_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_item_notes_upd" BEFORE UPDATE ON "public"."part_item_notes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios (§6.7)
-- -----------------------------------------------------------------------------
-- Toda política va TO authenticated. Las cuatro tablas leen con
-- parts.project.read; las tres editables escriben con parts.project.write; el
-- historial no se escribe por ninguna política. Sin política de DELETE en
-- ninguna (ver la cabecera).

ALTER TABLE "public"."part_projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_item_state_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_item_notes" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_projects: leer" ON "public"."part_projects" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_projects: insertar" ON "public"."part_projects" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.project.write'::"text") ));

CREATE POLICY "part_projects: editar" ON "public"."part_projects" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.project.write'::"text") ));

CREATE POLICY "part_items: leer" ON "public"."part_items" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

-- Un repuesto nuevo entra a una fase inicial y activa (§6.8). part_states se lee
-- abierto a authenticated, así que el EXISTS no depende de quién escribe. Las
-- RPC DEFINER (B3b, B13) no pasan por RLS y pueden insertar en otra fase.
CREATE POLICY "part_items: insertar" ON "public"."part_items" FOR INSERT TO "authenticated"
  WITH CHECK (
    ( SELECT "public"."has_permission"('parts.project.write'::"text") )
    AND (EXISTS ( SELECT 1 FROM "public"."part_states" "s" WHERE (("s"."id" = "part_items"."current_state_id") AND "s"."is_initial" AND "s"."is_active")))
  );

CREATE POLICY "part_items: editar" ON "public"."part_items" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.project.write'::"text") ));

CREATE POLICY "part_item_state_history: leer" ON "public"."part_item_state_history" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_item_notes: leer" ON "public"."part_item_notes" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_item_notes: insertar" ON "public"."part_item_notes" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.project.write'::"text") ));

CREATE POLICY "part_item_notes: editar" ON "public"."part_item_notes" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.project.write'::"text") ));

-- El default-ACL de public le da privilegios a anon y a authenticated en toda
-- tabla nueva y REVOKE … FROM PUBLIC no lo alcanza (docs/PLAN.md): se revoca a
-- las tres explícitamente y se da sólo lo que cada tabla usa.
REVOKE ALL ON TABLE "public"."part_projects" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_projects" FROM "anon";
REVOKE ALL ON TABLE "public"."part_projects" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE ON TABLE "public"."part_projects" TO "authenticated";
GRANT ALL ON TABLE "public"."part_projects" TO "service_role";

REVOKE ALL ON TABLE "public"."part_items" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_items" FROM "anon";
REVOKE ALL ON TABLE "public"."part_items" FROM "authenticated";
GRANT SELECT, INSERT ON TABLE "public"."part_items" TO "authenticated";
-- UPDATE por columna, y SIN current_state_id, project_id, id, created_by ni
-- created_at: mover de fase es sólo de la RPC de B3b. Una columna nueva de
-- part_items no se puede editar hasta que se agregue acá, a propósito.
GRANT UPDATE ("description") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("part_type_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("condition_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("quantity") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("price") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("ordered_at") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("supplier_company_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("us_warehouse_company_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("courier_company_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("tracking_number") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("transport_mode_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("carrier_company_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("origin_port_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("destination_port_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("container_number") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("origin_country_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("departed_at") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("eta") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("workshop_company_id") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("workshop_arrived_at") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("ap_expires_at") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("origin_order") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("surplus_at") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("surplus_note") ON TABLE "public"."part_items" TO "authenticated";
GRANT UPDATE ("updated_by") ON TABLE "public"."part_items" TO "authenticated";
GRANT ALL ON TABLE "public"."part_items" TO "service_role";

REVOKE ALL ON TABLE "public"."part_item_state_history" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_item_state_history" FROM "anon";
REVOKE ALL ON TABLE "public"."part_item_state_history" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_item_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."part_item_state_history" TO "service_role";

REVOKE ALL ON TABLE "public"."part_item_notes" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_item_notes" FROM "anon";
REVOKE ALL ON TABLE "public"."part_item_notes" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE ON TABLE "public"."part_item_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."part_item_notes" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Un proyecto por vehículo, con mensaje legible
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_part_project_vehicle_unique"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.vehicle_id is not null
     and exists (
       select 1 from public.part_projects p
        where p.vehicle_id = new.vehicle_id and p.id <> new.id
     ) then
    raise exception 'Ese vehículo ya tiene un proyecto de repuestos. Cada vehículo tiene uno solo: abrí el que existe en vez de crear otro.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_project_vehicle_unique"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_project_vehicle_unique"() IS 'Anticipa el índice único parcial part_projects_vehicle_id_key con un mensaje en castellano (23505) cuando otro proyecto ya tiene ese vehículo. SECURITY DEFINER para no depender de que quien escribe pueda leer el otro proyecto; el mensaje no dice cuál es. No cubre dos altas simultáneas: ésas chocan con el índice (23505 crudo), que es el respaldo. docs/repuestos-y-flujos.md §6.1.';

REVOKE ALL ON FUNCTION "public"."enforce_part_project_vehicle_unique"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_project_vehicle_unique"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_project_vehicle_unique"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_project_vehicle_unique"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_part_projects_vehicle_unique" BEFORE INSERT OR UPDATE OF "vehicle_id" ON "public"."part_projects"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_project_vehicle_unique"();

-- -----------------------------------------------------------------------------
-- 4. delete_part_project: la única puerta para borrar un proyecto
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."delete_part_project"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_item_count integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.write') then
    raise exception 'No tenés permiso para editar proyectos de repuestos.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de contar: dos borrados simultáneos se serializan y un
  -- repuesto que entra mientras tanto no se cuela entre el conteo y el delete.
  select * into v_old from public.part_projects where id = p_id for update;
  if not found then
    raise exception 'El proyecto % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_item_count from public.part_items where project_id = p_id;
  if v_item_count > 0 then
    raise exception 'No se puede borrar el proyecto «%»: tiene % repuesto(s). Cerralo para archivarlo.',
      v_old.vehicle_label, v_item_count using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('part_project_deleted', auth.uid(), 'part_projects', p_id,
     jsonb_build_object(
       'vehicle_label', v_old.vehicle_label,
       'vin', v_old.vin,
       'client_name', v_old.client_name,
       'vehicle_id', v_old.vehicle_id,
       'lead_id', v_old.lead_id,
       'closed_at', v_old.closed_at));

  begin
    delete from public.part_projects where id = p_id;
  exception when foreign_key_violation then
    -- Cotizaciones, compras o pagos (B7, B10): las FK RESTRICT de esos hijos lo
    -- frenan sin que esta función los conozca.
    raise exception 'No se puede borrar el proyecto «%»: todavía tiene datos que dependen de él. Cerralo para archivarlo.',
      v_old.vehicle_label using errcode = '23514';
  end;
end;
$$;

ALTER FUNCTION "public"."delete_part_project"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_project"("p_id" "uuid") IS 'Borra de verdad un proyecto de repuestos y audita part_project_deleted (target_table part_projects). Sólo si no tiene repuestos: con ellos rechaza con 23514 y un mensaje legible (la FK part_items.project_id es RESTRICT y es el respaldo; atrapa también el 23503 de los hijos futuros: compras, pagos, cotizaciones). Es la única puerta: part_projects no tiene política ni GRANT de DELETE. FOR UPDATE antes de contar. Gate: parts.project.write. docs/repuestos-y-flujos.md §5.1, §6.1.';

REVOKE ALL ON FUNCTION "public"."delete_part_project"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_project"("uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_project"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_project"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. RPC de contactos (§3.4)
-- -----------------------------------------------------------------------------
-- contact_categories/contact_companies/contact_company_categories son de RLS
-- admin/owner: quien trabaja en repuestos no las lee directo, y una política de
-- lectura extra expondría teléfono, email y notas. Dos RPC DEFINER que devuelven
-- SÓLO id y nombre. Mismo diseño que las gemelas de la tarjeta «Transporte»
-- (20261001140000), con parts.project.read como gate.

CREATE OR REPLACE FUNCTION "public"."parts_contact_options"("p_purpose" "text")
RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_category_id uuid;
  v_options jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  select cc.id into v_category_id
    from public.contact_categories cc
   where cc.is_active and cc.purpose_key = p_purpose
   limit 1;

  if v_category_id is null then
    select coalesce(
             jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name),
             '[]'::jsonb
           )
      into v_options
      from public.contact_companies c
     where c.visibility = 'shared';

    return jsonb_build_object('options', v_options, 'hasMarkedCategory', false);
  end if;

  select coalesce(
           jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name),
           '[]'::jsonb
         )
    into v_options
    from public.contact_companies c
    join public.contact_company_categories ccc on ccc.company_id = c.id
   where c.visibility = 'shared'
     and ccc.category_id = v_category_id;

  return jsonb_build_object('options', v_options, 'hasMarkedCategory', true);
end;
$$;

ALTER FUNCTION "public"."parts_contact_options"("p_purpose" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."parts_contact_options"("p_purpose" "text") IS 'Opciones del selector de empresa por propósito (proveedor_repuestos, bodega_eeuu, courier, naviera, taller) para quien trabaja en repuestos, con parts.project.read. Devuelve SÓLO id y nombre de empresas COMPARTIDAS (jsonb {options, hasMarkedCategory}, la misma forma que vehicle_transport_contact_options): jamás teléfono, email ni notas. Categoría ACTIVA con ese purpose_key -> sus empresas; sin ninguna marcada -> todas las compartidas con hasMarkedCategory=false para el aviso de §3.3. docs/repuestos-y-flujos.md §3.4.';

REVOKE ALL ON FUNCTION "public"."parts_contact_options"("text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_options"("text") FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_options"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_options"("text") TO "service_role";

CREATE OR REPLACE FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[])
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  -- Sólo empresas que algún repuesto referencia Y que vienen en p_ids: no es una
  -- forma de volcar el directorio. Sigue nombrando una empresa que pasó a
  -- privada después de usarse (§3.4).
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any (coalesce(p_ids, '{}'::uuid[]))
       and exists (
         select 1
           from public.part_items i
          where i.supplier_company_id = c.id
             or i.us_warehouse_company_id = c.id
             or i.courier_company_id = c.id
             or i.carrier_company_id = c.id
             or i.workshop_company_id = c.id
       )
     order by c.name;
end;
$$;

ALTER FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que algún repuesto referencia como proveedor, bodega EEUU, transportista, naviera o taller, con parts.project.read. Acotada a los ids de la página y a empresas en uso por repuestos: no devuelve teléfono, email ni notas y no vuelca el directorio. Sigue mostrando el nombre de una empresa que pasó a privada. docs/repuestos-y-flujos.md §3.4.';

REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. delete_part_state: lo que B2 dejó prometido para cuando existieran ítems
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002150000 más dos chequeos ANTES del de la fase inicial, en el
-- mismo orden y con el mismo SQLSTATE (23514) que delete_vehicle_state: repuestos
-- parados en la fase, y repuestos que la tienen en su historial. Las FK de
-- part_items y del historial hacia part_states son RESTRICT: sin estos chequeos
-- la RPC daría un 23503 crudo.

CREATE OR REPLACE FUNCTION "public"."delete_part_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_item_count         integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_extra_roles        jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.part_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_item_count
    from public.part_items where current_state_id = p_id;
  if v_item_count > 0 then
    raise exception 'No se puede borrar «%»: % repuesto(s) están en esta fase ahora mismo.',
      v_old.name, v_item_count using errcode = '23514';
  end if;

  select count(distinct item_id) into v_history_count
    from public.part_item_state_history
   where from_state_id = p_id or to_state_id = p_id;
  if v_history_count > 0 then
    raise exception 'No se puede borrar «%»: % repuesto(s) la tienen en su historial.',
      v_old.name, v_history_count using errcode = '23514';
  end if;

  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, todo repuesto nuevo entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.part_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.part_state_requirements
   where state_id = p_id;

  select coalesce(jsonb_agg(r.name order by r.name), '[]'::jsonb)
    into v_extra_roles
    from public.part_state_allowed_roles g
    join public.roles r on r.id = g.role_id
   where g.state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer, y los
  -- conteos de lo que se va en cascada tampoco (mismo orden y mismas claves que
  -- delete_vehicle_state). Los roles concedidos quedan por nombre.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'part_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count,
       'extra_roles', v_extra_roles));

  delete from public.part_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_part_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_state"("p_id" "uuid") IS 'Borra de verdad una part_states y audita state_deleted (target_table part_states). Rechaza con 23514 y un mensaje legible si hay repuestos parados en la fase, si hay repuestos que la tienen en su historial, o si es la fase inicial (en ese orden, como delete_vehicle_state). Transiciones, requisitos y concesiones de rol se van en CASCADE (las FK lo hacen); sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría porque después del delete ya no se pueden releer. Las FK de part_items y del historial hacia part_states son RESTRICT: un repuesto nunca se va con su fase. FOR UPDATE antes de chequear nada. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."delete_part_state"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_state"("uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_state"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_state"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. Claves de permiso
-- -----------------------------------------------------------------------------
-- parts.project.read ya existe (B1): se le suman las tablas y RPC nuevas a su
-- enforced_at y se avisa en su descripción que incluye el celular del cliente.
-- Es un UPDATE de metadatos del catálogo (precedente: 20260912110000), idempotente.
UPDATE "public"."permissions"
   SET "description" = 'Entrar a la sección Repuestos y leer sus catálogos y sus proyectos: proyectos, repuestos, historial de fases y notas de cada repuesto, y el nombre de las empresas que los repuestos referencian. Incluye el nombre y el celular del cliente de cada proyecto: la protección de teléfono por asesor de Leads no se aplica a ese dato. Cada paso siguiente de la sección suma sus tablas a esta misma clave.',
       "enforced_at" = 'rls:part_conditions(select), rls:part_transport_modes(select), rls:part_types(select), rls:part_origin_countries(select), rls:part_document_types(select), rls:part_projects(select), rls:part_items(select), rls:part_item_state_history(select), rls:part_item_notes(select), fn:parts_contact_options, fn:parts_contact_names'
 WHERE "key" = 'parts.project.read';

INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.project.write', 'parts', 'project', 'write',
    'Crear y editar proyectos y repuestos',
    'Crear y editar proyectos de repuestos, sus repuestos y las notas de cada repuesto, y borrar un proyecto que no tiene repuestos. No mueve un repuesto de fase: eso es parts.item.advance.',
    'rls:part_projects(insert,update), rls:part_items(insert,update), rls:part_item_notes(insert,update), fn:delete_part_project',
    220
  ),
  (
    'parts.item.advance', 'parts', 'item', 'advance',
    'Mover repuestos de fase',
    'Mover un repuesto de una fase a otra del flujo de repuestos, solo o por lote, con las reglas de la fase (roles que pueden moverlo hasta ahí y requisitos para entrar).',
    'pendiente: su punto de enforcement, fn:change_part_item_state y fn:change_part_items_state, llega con B3b. Mientras tanto part_items.current_state_id no se puede escribir directo (authenticated no tiene GRANT UPDATE de la columna): nadie mueve un repuesto de fase por la API.',
    230
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales), como 20260912110000 y B1.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.project.write'),
  ('owner', 'parts.item.advance'),
  ('admin', 'parts.project.write'),
  ('admin', 'parts.item.advance')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
