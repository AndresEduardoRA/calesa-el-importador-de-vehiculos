-- =============================================================================
-- 20261003230000 — C2: las unidades China (datos)
-- -----------------------------------------------------------------------------
-- C2 de docs/flujos-por-origen.md (§2.1–§2.5, §3.2–§3.4, §6.3, §6.6, §7, §10, §12). C1
-- (20261003210000) dejó el FLUJO China —sus fases, transiciones, requisitos y la clave
-- de configurarlo— sin nadie que lo recorra. Este paso crea lo que lo recorre: la
-- unidad China, un vehículo físico vendido en una cotización China final, y todo lo
-- que hace falta para crearla, moverla y borrarla. SIN pantallas: llegan con C3.
--
-- QUÉ ENTRA
--   1. Cuatro tablas, sin ninguna fila:
--        china_quote_units        cuántas unidades cubre una venta China (§2.2; sin fila, 1)
--        china_units              la unidad
--        china_unit_transport     su transporte, 1:1 (PK = unit_id)
--        china_unit_state_history cada cambio de fase
--   2. Las claves china.unit.read, china.unit.write y china.unit.advance, concedidas a
--      dueño y admin por roles.key (decisión #5 de §14: el asesor, ninguna).
--   3. La cota: dos triggers que impiden crear más unidades de las vendidas y bajar la
--      cantidad por debajo de las creadas (enforce_china_unit_quote_cap,
--      enforce_quote_units_floor).
--   4. Las RPC: set_china_quote_units, create_china_units_from_quote, delete_china_unit,
--      change_china_unit_state y change_china_units_state.
--   5. El catálogo de datos evaluables `unit.*` (vacío desde C1: lo llena este paso) con su
--      evaluador, y la cuenta de una espera a los repuestos de la unidad con su lector
--      china_unit_waits.
--   6. delete_china_unit_state suma «unidades en la fase» y «unidades con esta fase en su
--      historial», que C1 dejó prometido para cuando existieran las unidades.
--
-- DECISIÓN — NO SE TOCA `quotes`. La cantidad de una venta no es un dato de la cotización
-- (decisión #9 de §14): vive en china_quote_units, una tabla propia y vacía, que sólo
-- escribe set_china_quote_units. Ninguna columna, CHECK ni trigger nuevo sobre `quotes`, y
-- enforce_final_quote_edit no se redefine ni se menciona en un cuerpo.
-- china-units-bodies.test.ts lo fija sobre el texto de esta migración y sobre el catálogo.
--
-- DECISIÓN — LA CONDICIÓN «MÁS DE UNA SÓLO EN UNA VENTA CHINA FINAL» LA EXIGE LA RPC, NO UN
-- CHECK. Una CHECK sobre china_quote_units no ve las columnas de `quotes`. La exige
-- set_china_quote_units al escribir y create_china_units_from_quote cada vez que crea, las
-- dos con la misma función pura (_china_quote_units_blocker). Escribir 1 siempre se puede
-- (sin fila ya vale 1), también para dejar INERTE una fila cuya cotización dejó de cumplir:
-- la RPC de creación la rechaza y no nace ninguna unidad. Una cotización «reportada» o
-- «invalidada» no crea unidades (§2.2 pide status = 'active') ni cubre más de una.
--
-- DECISIÓN — LA COTA SOBREVIVE A LA RPC. enforce_china_unit_quote_cap es un BEFORE INSERT
-- de china_units: toma la cotización con FOR UPDATE, cuenta y rechaza (23514). Está en el
-- INSERT y no sólo en la RPC para que ninguna otra vía de escritura —service_role, una RPC
-- futura, un psql— la saltee. Con el mismo candado serializa a dos que crean a la vez: gana
-- uno y el otro recibe 23514, no un reintento de PostgREST. set_china_quote_units toma el
-- MISMO candado, así que bajar N y crear no se cruzan.
--
-- DECISIÓN — enforce_quote_units_floor DEBE VER LA COTIZACIÓN AUNQUE ESTÉ EN LA PAPELERA, y
-- la purga de una cotización borra su fila de china_quote_units por CASCADE. Si el piso se
-- aplicara también a ese borrado, una cotización con 3 unidades no se podría purgar. El piso
-- distingue «alguien baja N» de «la cotización ya no existe» mirando la cotización misma (no
-- el orden en que Postgres dispara los dos disparadores de la FK, que depende de nombres
-- generados con OID). Por eso se clasifica `ve-la-papelera` en trash-readers.ts y no
-- `filtra` (§2.2 las ponía a las cuatro en `filtra`: el piso no puede filtrar deleted_at sin
-- dejar bajar N en una cotización en la papelera, que no es lo que se quiere proteger).
--
-- DECISIÓN — LAS UNIDADES NO SE ESCONDEN CON SU MODELO NI CON SU COTIZACIÓN (§2.5).
-- china_units.quote_id y catalog_vehicle_id son FK ON DELETE SET NULL: una unidad tiene plata
-- pagada y un auto en tránsito. Ninguna política suya mira a esas tablas. Ambas se clasifican
-- `queda` en TRASH_FOREIGN_KEYS, y china_quote_units.quote_id (CASCADE) también.
--
-- DECISIÓN — UNA ESPERA A LOS REPUESTOS DE LA UNIDAD NO PUEDE APLICAR TODAVÍA, y es literal
-- §3.3 («una unidad sin proyecto no espera»): el vínculo proyecto ↔ unidad
-- (part_projects.china_unit_id) es de C6, así que hasta entonces ninguna unidad tiene
-- proyecto. La rama de espera de change_china_unit_state, la etiqueta y china_unit_waits
-- están completas; lo que decide si una espera aplica y cuántos repuestos llegaron es UNA
-- función, _china_unit_parts_wait_facts, que hoy responde «no aplica» y que C6 reemplaza por
-- la cuenta real (sin tocar nada más). La sonda la reemplaza DENTRO de su transacción
-- para ejercitar la rama con números. Detalle: docs/DECISIONES.md, C2.
--
-- DECISIÓN — QUÉ DATOS SE PUEDEN PEDIR (`unit.*`). §2.3 y §9 nombran el catálogo sin
-- enumerarlo; se toma el espejo de lo que la unidad tiene: las siete columnas de su transporte
-- con las mismas etiquetas que `transport.*` de USA, más el VIN. No hay `unit.client_*`: el
-- cliente es NOT NULL desde el alta y su celular es sensible.
--
-- DECISIÓN — UNA VENTA SIN LEAD NO CREA UNIDADES. client_name es NOT NULL y §2.4 lo saca del
-- lead de la cotización; si la cotización no tiene lead no hay nombre, y la RPC no lo inventa:
-- rechaza con un mensaje que lo dice (23514). §2.4 no cubre el caso.
--
-- DECISIÓN — BORRAR UNA UNIDAD hoy sólo mira el historial: «sin documentos ni proyecto»
-- (§2.5) se agregan con C5 y C6, que crean esas tablas; mientras tanto la FK RESTRICT que
-- traigan es la red, y delete_china_unit atrapa el 23503 con un mensaje legible.
--
-- LECCIONES DE LOS PASOS ANTERIORES QUE ESTA MIGRACIÓN APLICA
--   · Toda tabla y función nueva lleva REVOKE estático a anon con firma completa
--     (20261002160000); un CREATE OR REPLACE repite el suyo.
--   · Toda política lleva TO authenticated, nunca el PUBLIC implícito.
--   · Un conflicto de edición se levanta con PT409, nunca 40001.
--   · Ningún cuerpo de esta migración nombra una raíz de la papelera salvo los cuatro
--     que trash-readers.ts clasifica; el texto de contexto va en esta cabecera.
--
-- REVERSIÓN: DROP de las cuatro tablas y de las funciones nuevas; DELETE de las tres
-- claves; _china_unit_state_requirement_fields vuelve a su cuerpo vacío y
-- delete_china_unit_state a su cuerpo de 20261003210000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

-- ── china_quote_units ────────────────────────────────────────────────────────
-- 1:1 con la cotización. Sin fila vale 1: ninguna cotización de hoy tiene que cambiar.
CREATE TABLE "public"."china_quote_units" (
    "quote_id" "uuid" NOT NULL,
    "units_count" integer NOT NULL,
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_quote_units_pkey" PRIMARY KEY ("quote_id"),
    CONSTRAINT "china_quote_units_units_count_check" CHECK (("units_count" >= 1))
);

ALTER TABLE "public"."china_quote_units" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_quote_units" IS 'Cuántas unidades cubre una venta China (docs/flujos-por-origen.md §2.2, decisión #9). 1:1 con la cotización; SIN FILA VALE 1. Lo anota quien crea las unidades (china.unit.write) con set_china_quote_units, la única vía de escritura. El monto de la cotización es POR UNIDAD: esta cantidad no multiplica ni divide nada. La declara quien crea las unidades, no la cierra el asesor: la base impide crear más unidades que N y bajar N por debajo de las creadas, no declararlo de más (queda la bitácora, china_quote_units_set). La condición «más de 1 sólo en una venta China final sin unidad de Oficina» la exige la RPC y no una CHECK. FK a quotes ON DELETE CASCADE: la purga de la cotización se lleva la fila.';
COMMENT ON COLUMN "public"."china_quote_units"."units_count" IS 'Cantidad de unidades de la venta (>= 1). Sin fila, 1. Una venta de varias es el caso por el que existe esta tabla: la cotización no tiene cantidad y el dueño prefirió no tocar quotes.';

ALTER TABLE "public"."china_quote_units"
    ADD CONSTRAINT "china_quote_units_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_quote_units"
    ADD CONSTRAINT "china_quote_units_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_china_quote_units_upd" BEFORE UPDATE ON "public"."china_quote_units" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── china_units ──────────────────────────────────────────────────────────────
-- NINGÚN PRECIO NI COSTO vive acá (§2.1): el precio está en la cotización con su RLS, y la RLS
-- no esconde una columna.
CREATE TABLE "public"."china_units" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "quote_id" "uuid",
    "catalog_vehicle_id" "uuid",
    "model_label" "text" NOT NULL,
    "vin" "text",
    "lead_id" "uuid",
    "client_name" "text" NOT NULL,
    "client_phone" "text",
    "current_state_id" "uuid" NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_units_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_units_model_label_not_empty" CHECK (("btrim"("model_label") <> ''::"text")),
    CONSTRAINT "china_units_vin_not_empty" CHECK ((("vin" IS NULL) OR ("btrim"("vin") <> ''::"text"))),
    CONSTRAINT "china_units_client_name_not_empty" CHECK (("btrim"("client_name") <> ''::"text")),
    CONSTRAINT "china_units_client_phone_not_empty" CHECK ((("client_phone" IS NULL) OR ("btrim"("client_phone") <> ''::"text")))
);

ALTER TABLE "public"."china_units" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_units" IS 'Una unidad China: un vehículo físico vendido en una cotización China final (docs/flujos-por-origen.md §2.1). ES LA UNIDAD, no el modelo, la que recorre el flujo China: current_state_id apunta a china_unit_states. Una cotización puede cubrir varias (china_quote_units). NINGÚN PRECIO NI COSTO vive acá. Lectura: china.unit.read; edición de los datos propios (vin, cliente, notas): china.unit.write, por columna. current_state_id, quote_id y catalog_vehicle_id NO se pueden actualizar directo (sin GRANT UPDATE por columna): mover es sólo de change_china_unit_state, con china.unit.advance. Alta sólo por create_china_units_from_quote y baja sólo por delete_china_unit: sin política ni GRANT de INSERT ni de DELETE.';
COMMENT ON COLUMN "public"."china_units"."quote_id" IS 'La cotización China final de la que nació. ON DELETE SET NULL: una unidad tiene plata pagada y un auto en tránsito, no se esconde ni se va con su cotización (§2.5). Índice NO único: una venta cubre hasta china_quote_units.units_count unidades; la cota la hace cumplir enforce_china_unit_quote_cap.';
COMMENT ON COLUMN "public"."china_units"."catalog_vehicle_id" IS 'El modelo del catálogo China que se vendió. ON DELETE SET NULL: la unidad sigue con su foto (model_label).';
COMMENT ON COLUMN "public"."china_units"."model_label" IS 'La foto del modelo al crear la unidad (marca, modelo, año). Se muestra cuando el modelo ya no se puede leer.';
COMMENT ON COLUMN "public"."china_units"."lead_id" IS 'Vínculo OPCIONAL al lead del CRM (de la cotización, al crear). ON DELETE SET NULL. Quien lo cambia después tiene que poder ver el lead (enforce_china_unit_lead_visible).';
COMMENT ON COLUMN "public"."china_units"."client_name" IS 'Nombre del cliente: dato PROPIO de la unidad (decisión #4 de §14), copiado del lead al crear. Obligatorio.';
COMMENT ON COLUMN "public"."china_units"."client_phone" IS 'Celular del cliente: dato propio, opcional. Se copia al crear SÓLO si quien crea la unidad puede ver el teléfono del lead (get_lead_phone: acceso activo en lead_advisors); si no, queda vacío. Lo lee cualquiera con china.unit.read.';
COMMENT ON COLUMN "public"."china_units"."current_state_id" IS 'Fase actual (china_unit_states). ON DELETE RESTRICT: una unidad nunca se va con su fase (delete_china_unit_state cuenta y avisa). La unidad nace en una fase inicial activa; después sólo la mueve change_china_unit_state: authenticated no tiene GRANT UPDATE sobre esta columna.';

CREATE INDEX "china_units_quote_id_idx" ON "public"."china_units" USING "btree" ("quote_id", "created_at", "id");
CREATE INDEX "china_units_catalog_vehicle_id_idx" ON "public"."china_units" USING "btree" ("catalog_vehicle_id");
CREATE INDEX "china_units_lead_id_idx" ON "public"."china_units" USING "btree" ("lead_id");
CREATE INDEX "china_units_current_state_id_idx" ON "public"."china_units" USING "btree" ("current_state_id");

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_current_state_id_fkey" FOREIGN KEY ("current_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_units"
    ADD CONSTRAINT "china_units_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_china_units_upd" BEFORE UPDATE ON "public"."china_units" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── china_unit_transport ─────────────────────────────────────────────────────
-- Tabla aparte y no columnas de la unidad (§2.1): Repuestos tiene que poder leer el
-- transporte de la unidad con la que viajan sus piezas (§5.4, C6) sin leer la fila de la
-- unidad (cliente, teléfono, notas), y una política no esconde columnas. Mismas columnas que
-- vehicle_transport. La fila nace en la primera edición, como la de un vehículo.
CREATE TABLE "public"."china_unit_transport" (
    "unit_id" "uuid" NOT NULL,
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
    CONSTRAINT "china_unit_transport_pkey" PRIMARY KEY ("unit_id")
);

ALTER TABLE "public"."china_unit_transport" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_transport" IS 'Naviera, puertos, contenedor, booking y fechas de transporte de UNA unidad China (docs/flujos-por-origen.md §2.1). 1:1 con china_units (PK = unit_id, ON DELETE CASCADE). Las mismas columnas que vehicle_transport. «Agrupable por contenedor» (§2.3) es una vista sobre container_number, no una entidad. Lectura: china.unit.read; escritura: china.unit.write. Sin DELETE: se va con la unidad.';

ALTER TABLE "public"."china_unit_transport"
    ADD CONSTRAINT "china_unit_transport_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "public"."china_units"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_unit_transport"
    ADD CONSTRAINT "china_unit_transport_carrier_company_id_fkey" FOREIGN KEY ("carrier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_unit_transport"
    ADD CONSTRAINT "china_unit_transport_origin_port_id_fkey" FOREIGN KEY ("origin_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_unit_transport"
    ADD CONSTRAINT "china_unit_transport_destination_port_id_fkey" FOREIGN KEY ("destination_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_unit_transport"
    ADD CONSTRAINT "china_unit_transport_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Para el SET NULL al borrar una empresa o un puerto, y para la futura agrupación por contenedor.
CREATE INDEX "china_unit_transport_carrier_company_id_idx" ON "public"."china_unit_transport" USING "btree" ("carrier_company_id");
CREATE INDEX "china_unit_transport_origin_port_id_idx" ON "public"."china_unit_transport" USING "btree" ("origin_port_id");
CREATE INDEX "china_unit_transport_destination_port_id_idx" ON "public"."china_unit_transport" USING "btree" ("destination_port_id");
CREATE INDEX "china_unit_transport_container_idx" ON "public"."china_unit_transport" USING "btree" (("lower"("btrim"("container_number")))) WHERE ("container_number" IS NOT NULL);

CREATE OR REPLACE TRIGGER "trg_china_unit_transport_upd" BEFORE UPDATE ON "public"."china_unit_transport" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── china_unit_state_history ─────────────────────────────────────────────────
CREATE TABLE "public"."china_unit_state_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "unit_id" "uuid" NOT NULL,
    "from_state_id" "uuid",
    "to_state_id" "uuid" NOT NULL,
    "changed_by" "uuid",
    "note" "text",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_unit_state_history_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."china_unit_state_history" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_state_history" IS 'Cada cambio de fase de una unidad China, con su nota (§2.1). Lo escribe SÓLO la RPC de alta de unidades (la entrada inicial, from_state_id NULL) y la de cambio de fase: sin política de escritura ni GRANT de escritura para authenticated. Lectura: china.unit.read. FK hacia las fases RESTRICT: delete_china_unit_state cuenta el historial antes de borrar. «Llegó a una fase» (§3.3) se calcula sobre esta tabla.';

CREATE INDEX "china_unit_state_history_unit_id_idx" ON "public"."china_unit_state_history" USING "btree" ("unit_id", "changed_at" DESC);
CREATE INDEX "china_unit_state_history_from_state_id_idx" ON "public"."china_unit_state_history" USING "btree" ("from_state_id");
CREATE INDEX "china_unit_state_history_to_state_id_idx" ON "public"."china_unit_state_history" USING "btree" ("to_state_id");

ALTER TABLE "public"."china_unit_state_history"
    ADD CONSTRAINT "china_unit_state_history_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "public"."china_units"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_unit_state_history"
    ADD CONSTRAINT "china_unit_state_history_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."china_unit_state_history"
    ADD CONSTRAINT "china_unit_state_history_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."china_unit_state_history"
    ADD CONSTRAINT "china_unit_state_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios
-- -----------------------------------------------------------------------------
-- Toda política va TO authenticated. Las unidades se leen con china.unit.read (C6 le suma
-- parts.project.read con un proyecto que la vincule, en políticas ADITIVAS); se editan por
-- columna con china.unit.write; no se insertan ni se borran por ninguna política: alta y
-- baja sólo por RPC. La cantidad de una venta la lee quien lee unidades o quien lee la
-- cotización (el EXISTS corre con la RLS de quien llama), y no la escribe nadie directo.

ALTER TABLE "public"."china_quote_units" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_units" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_unit_transport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_unit_state_history" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "china_quote_units: leer" ON "public"."china_quote_units" FOR SELECT TO "authenticated"
  USING (
    ( SELECT "public"."has_permission"('china.unit.read'::"text") )
    OR (EXISTS ( SELECT 1 FROM "public"."quotes" "q" WHERE ("q"."id" = "china_quote_units"."quote_id")))
  );

CREATE POLICY "china_units: leer" ON "public"."china_units" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.read'::"text") ));

CREATE POLICY "china_units: editar" ON "public"."china_units" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('china.unit.write'::"text") ));

CREATE POLICY "china_unit_transport: leer" ON "public"."china_unit_transport" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.read'::"text") ));

CREATE POLICY "china_unit_transport: insertar" ON "public"."china_unit_transport" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('china.unit.write'::"text") ));

CREATE POLICY "china_unit_transport: editar" ON "public"."china_unit_transport" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('china.unit.write'::"text") ));

CREATE POLICY "china_unit_state_history: leer" ON "public"."china_unit_state_history" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.read'::"text") ));

-- El default-ACL de public le da privilegios a anon y a authenticated en toda tabla nueva y
-- REVOKE … FROM PUBLIC no lo alcanza: se revoca a las tres explícitamente y se da sólo lo que
-- cada tabla usa.
REVOKE ALL ON TABLE "public"."china_quote_units" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_quote_units" FROM "anon";
REVOKE ALL ON TABLE "public"."china_quote_units" FROM "authenticated";
GRANT SELECT ON TABLE "public"."china_quote_units" TO "authenticated";
GRANT ALL ON TABLE "public"."china_quote_units" TO "service_role";

REVOKE ALL ON TABLE "public"."china_units" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_units" FROM "anon";
REVOKE ALL ON TABLE "public"."china_units" FROM "authenticated";
GRANT SELECT ON TABLE "public"."china_units" TO "authenticated";
-- UPDATE por columna, y SIN current_state_id, quote_id, catalog_vehicle_id, model_label, id,
-- created_by ni created_at: mover de fase es sólo de la RPC; la venta y el modelo no se
-- reasignan. Una columna nueva de china_units no se puede editar hasta que se agregue acá.
GRANT UPDATE ("vin") ON TABLE "public"."china_units" TO "authenticated";
GRANT UPDATE ("lead_id") ON TABLE "public"."china_units" TO "authenticated";
GRANT UPDATE ("client_name") ON TABLE "public"."china_units" TO "authenticated";
GRANT UPDATE ("client_phone") ON TABLE "public"."china_units" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."china_units" TO "authenticated";
GRANT UPDATE ("updated_by") ON TABLE "public"."china_units" TO "authenticated";
GRANT ALL ON TABLE "public"."china_units" TO "service_role";

REVOKE ALL ON TABLE "public"."china_unit_transport" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_transport" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_transport" FROM "authenticated";
GRANT SELECT, INSERT ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("carrier_company_id") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("origin_port_id") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("destination_port_id") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("container_number") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("booking_reference") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("departed_at") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("eta") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT UPDATE ("updated_by") ON TABLE "public"."china_unit_transport" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_transport" TO "service_role";

REVOKE ALL ON TABLE "public"."china_unit_state_history" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_state_history" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_state_history" FROM "authenticated";
GRANT SELECT ON TABLE "public"."china_unit_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_state_history" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. La cota: más unidades que las vendidas no se crean, y N no baja de las creadas
-- -----------------------------------------------------------------------------

-- Qué le impide a una cotización cubrir más de una unidad o crear unidades China (§2.2).
-- Pura: recibe las columnas que decide y no lee nada. NULL = nada lo impide. La papelera la
-- mira cada RPC por su cuenta (no es una propiedad de la venta sino de la fila).
CREATE OR REPLACE FUNCTION "public"."_china_quote_units_blocker"(
  "p_import_source" "text",
  "p_kind" "text",
  "p_status" "text",
  "p_office_vehicle_id" "uuid"
) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE
    WHEN p_import_source IS DISTINCT FROM 'china'
      THEN 'no es una venta China (sólo esas crean unidades China)'
    WHEN p_kind IS DISTINCT FROM 'final'
      THEN 'todavía es preliminar: las unidades se crean cuando la venta es final'
    WHEN p_status = 'invalid'
      THEN 'está invalidada'
    WHEN p_status IS DISTINCT FROM 'active'
      THEN 'está reportada'
    WHEN p_office_vehicle_id IS NOT NULL
      THEN 'es de una unidad de Oficina (ya tiene un vehículo físico y no viaja desde China)'
  END
$$;

ALTER FUNCTION "public"."_china_quote_units_blocker"("p_import_source" "text", "p_kind" "text", "p_status" "text", "p_office_vehicle_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_quote_units_blocker"("p_import_source" "text", "p_kind" "text", "p_status" "text", "p_office_vehicle_id" "uuid") IS 'La condición de §2.2 «sólo una venta China final, activa y sin unidad de Oficina cubre unidades China»: devuelve el motivo en castellano (sin punto) si la cotización no la cumple, o NULL. Pura (no lee nada): la comparten set_china_quote_units y create_china_units_from_quote para que no puedan divergir. La papelera no entra: la mira cada RPC sobre la fila. Interna: sin EXECUTE para authenticated.';

REVOKE ALL ON FUNCTION "public"."_china_quote_units_blocker"("text", "text", "text", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_quote_units_blocker"("text", "text", "text", "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_quote_units_blocker"("text", "text", "text", "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_quote_units_blocker"("text", "text", "text", "uuid") TO "service_role";

-- BEFORE INSERT en china_units. SECURITY DEFINER: cuenta las unidades de la venta, que
-- quien inserta puede no leer. El FOR UPDATE sobre la cotización serializa a dos que crean a
-- la vez y es EL MISMO que toma set_china_quote_units.
CREATE OR REPLACE FUNCTION "public"."enforce_china_unit_quote_cap"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_deleted_at timestamptz;
  v_n          integer;
  v_have       integer;
begin
  if new.quote_id is null then
    return new;
  end if;

  select q.deleted_at into v_deleted_at
    from public.quotes q
   where q.id = new.quote_id
     for update;
  if not found then
    -- La FK lo rechaza con su propio mensaje.
    return new;
  end if;

  if v_deleted_at is not null then
    raise exception 'La cotización de esta venta está en la papelera: restaurala antes de crear unidades.'
      using errcode = '23514';
  end if;

  v_n := coalesce(
    (select cq.units_count from public.china_quote_units cq where cq.quote_id = new.quote_id),
    1);
  select count(*) into v_have from public.china_units u where u.quote_id = new.quote_id;

  if v_have + 1 > v_n then
    raise exception 'Esta venta cubre % % y ya tiene %',
      v_n, case when v_n = 1 then 'unidad' else 'unidades' end, v_have
      using errcode = '23514';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_china_unit_quote_cap"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_china_unit_quote_cap"() IS 'BEFORE INSERT en china_units: una venta no tiene más unidades que las que cubre (china_quote_units.units_count; sin fila, 1). Toma la cotización con FOR UPDATE —el mismo candado que set_china_quote_units—, cuenta las unidades que ya tiene y rechaza con 23514 («Esta venta cubre 3 unidades y ya tiene 3»); dos altas simultáneas se serializan y la segunda recibe el rechazo. Está en el INSERT y no sólo en la RPC para que ninguna otra vía de escritura (service_role, una RPC futura, un psql) la saltee. No deja crear sobre una cotización en la papelera. Una unidad sin cotización (quote_id NULL) no tiene cota. SECURITY DEFINER: cuenta unidades que quien inserta puede no leer. docs/flujos-por-origen.md §2.2.';

REVOKE ALL ON FUNCTION "public"."enforce_china_unit_quote_cap"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_quote_cap"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_quote_cap"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_china_unit_quote_cap"() TO "service_role";

CREATE TRIGGER "trg_china_units_quote_cap"
  BEFORE INSERT ON "public"."china_units"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_china_unit_quote_cap"();

-- BEFORE UPDATE OF units_count OR DELETE en china_quote_units: N no baja por debajo de las
-- unidades creadas, y borrar la fila (que es bajarlo a 1) tampoco. SECURITY DEFINER: quien
-- baja la cantidad puede no leer unidades. Mira la cotización misma para distinguir «alguien
-- baja N» de «la cotización ya no existe» (la purga se lleva la fila por CASCADE y las
-- unidades pierden su quote_id por SET NULL, en un orden que no se puede suponer).
CREATE OR REPLACE FUNCTION "public"."enforce_quote_units_floor"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_floor integer;
  v_have  integer;
begin
  if tg_op = 'UPDATE' then
    if new.units_count >= old.units_count then
      return new;
    end if;
    v_floor := new.units_count;
  else
    v_floor := 1;
  end if;

  perform 1 from public.quotes q where q.id = old.quote_id for update;
  if not found then
    -- La cotización ya no existe: es la purga llevándose su fila. No hay nada que proteger.
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  select count(*) into v_have from public.china_units u where u.quote_id = old.quote_id;
  if v_have > v_floor then
    raise exception 'Ya hay % unidades de esta venta; borrá las que sobren antes de bajar la cantidad', v_have
      using errcode = '23514';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

ALTER FUNCTION "public"."enforce_quote_units_floor"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_quote_units_floor"() IS 'BEFORE UPDATE OF units_count OR DELETE en china_quote_units: no deja bajar la cantidad de una venta —ni borrar la fila, que es bajarla a 1— por debajo de las unidades ya creadas (23514: «Ya hay 3 unidades de esta venta; borrá las que sobren antes de bajar la cantidad»). Subirla no se mira. Toma la cotización con FOR UPDATE (el candado de enforce_china_unit_quote_cap) y, si la cotización ya no existe —la purga se lleva la fila por CASCADE—, deja pasar: purgar una cotización con unidades tiene que poder. SECURITY DEFINER: quien baja N puede no leer unidades. docs/flujos-por-origen.md §2.2.';

REVOKE ALL ON FUNCTION "public"."enforce_quote_units_floor"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_quote_units_floor"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_quote_units_floor"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_quote_units_floor"() TO "service_role";

CREATE TRIGGER "trg_china_quote_units_floor"
  BEFORE UPDATE OF "units_count" OR DELETE ON "public"."china_quote_units"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_quote_units_floor"();

-- Un lead sólo se vincula si quien escribe lo puede ver (como enforce_part_project_lead_visible,
-- B4a): una FK no mira la RLS, y distinguir «ese uuid existe» de «no existe» sería un oráculo
-- sobre leads ajenos. SECURITY INVOKER a propósito: la consulta pasa por la RLS de leads de
-- quien llama. Sólo mira cuando lead_id cambia; quitar el vínculo siempre se puede. La RPC de
-- alta corre como DEFINER y no pasa por acá con otra identidad: copia el lead de la cotización.
CREATE OR REPLACE FUNCTION "public"."enforce_china_unit_lead_visible"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.lead_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.lead_id is not distinct from old.lead_id then
    return new;
  end if;

  if not exists (select 1 from public.leads l where l.id = new.lead_id) then
    raise exception 'No podés vincular ese lead: no existe o no tenés acceso a él.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_china_unit_lead_visible"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_china_unit_lead_visible"() IS 'Trigger de china_units: el lead que se vincula (lead_id) tiene que ser visible para quien escribe, por la RLS de leads. SECURITY INVOKER a propósito (una DEFINER saltearía esa RLS). «No existe» y «existe pero no lo ves» dan el mismo mensaje y SQLSTATE (42501). Sólo mira cuando lead_id cambia; quitar el vínculo siempre se puede. Gemelo de enforce_part_project_lead_visible. docs/flujos-por-origen.md §2.4.';

REVOKE ALL ON FUNCTION "public"."enforce_china_unit_lead_visible"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_lead_visible"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_lead_visible"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_china_unit_lead_visible"() TO "service_role";

CREATE TRIGGER "trg_china_units_lead_visible"
  BEFORE INSERT OR UPDATE OF "lead_id" ON "public"."china_units"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_china_unit_lead_visible"();

-- -----------------------------------------------------------------------------
-- 4. El catálogo de datos `unit.*` y su evaluador
-- -----------------------------------------------------------------------------
-- Misma forma que _part_state_requirement_fields(): (field_key, label) en un VALUES. Cada
-- clave tiene su rama en _china_unit_field_is_set(). El espejo TS es CHINA_FLOW_FIELDS
-- (configuracion/lib/flow-fields.ts) y china-flow-config.sql-parity.test.ts compara las dos
-- listas por pares y exige que cada clave tenga su rama. Los prefijos no se pisan con
-- `transport.*` ni `vehicle.*` (USA) ni con `item.*` ni `project.*` (Repuestos).

CREATE OR REPLACE FUNCTION "public"."_china_unit_state_requirement_fields"()
RETURNS TABLE ("field_key" "text", "label" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  VALUES
    ('unit.vin',               'VIN'),
    ('unit.carrier',           'Naviera'),
    ('unit.origin_port',       'Puerto de origen'),
    ('unit.destination_port',  'Puerto de destino'),
    ('unit.container_number',  'Contenedor'),
    ('unit.booking_reference', 'Booking / BL'),
    ('unit.departed_at',       'Fecha de salida'),
    ('unit.eta',               'Llegada estimada')
$$;

ALTER FUNCTION "public"."_china_unit_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo China, con su etiqueta: las ocho claves unit.* (el VIN y las siete columnas de china_unit_transport; docs/flujos-por-origen.md §2.3, §9). Misma forma que _part_state_requirement_fields() y espejo TS en CHINA_FLOW_FIELDS (configuracion/lib/flow-fields.ts). Cada clave tiene su rama en _china_unit_field_is_set(). Nació vacío en C1 (con el catálogo vacío el trigger rechaza todo requisito de dato) y se llenó en C2, en la misma migración que el evaluador. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() TO "service_role";

-- Los textos de C1 que decían «vacío hasta C2». Sólo metadatos: ningún cuerpo cambia.
COMMENT ON COLUMN "public"."china_unit_state_requirements"."kind" IS 'field: field_key manda (catálogo: _china_unit_state_requirement_fields(), las claves unit.* desde C2). wait: wait_part_state_id manda — una espera a una fase del flujo de Repuestos (docs/flujos-por-origen.md §3.2); change_china_unit_state la evalúa desde C2, pero ninguna unidad puede tener proyecto de repuestos hasta C6, así que hasta entonces no aplica. document llega con C5.';

COMMENT ON TABLE "public"."china_unit_state_requirements" IS 'Qué pide una fase del flujo China para ENTRAR: un dato cargado (kind = field, catálogo en _china_unit_state_requirement_fields(): las claves unit.* desde C2) o una espera a una fase del flujo de Repuestos (kind = wait, §3.2). Los documentos llegan con C5 (columnas y CHECK de kind aditivos). FK CASCADE hacia la fase (se van con ella) y RESTRICT hacia part_states (la espera es configuración del otro flujo: delete_part_state cuenta y avisa). La validación del dato la hace el trigger trg_china_unit_state_requirements_shape_guard.';

-- Verdadero si la fuente no es nula y, si es texto, no está en blanco. Una FK cuya fila
-- apuntada se borró (ON DELETE SET NULL: empresas y puertos) deja el dato sin cargar sola.
-- Una clave que no existe da false. El transporte de la unidad se lee con LEFT JOIN: una
-- unidad sin fila de transporte no tiene ninguno de esos datos.
--
-- SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman las dos RPC de cambio de
-- fase, que son DEFINER — mismo cierre que _part_item_field_is_set (B3b): la superficie es
-- cero y no hace falta reimplementar la RLS de china_units.
CREATE OR REPLACE FUNCTION "public"."_china_unit_field_is_set"("p_unit_id" "uuid", "p_field_key" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'unit.vin'               THEN NULLIF(BTRIM(u.vin), '') IS NOT NULL
      WHEN 'unit.carrier'           THEN t.carrier_company_id IS NOT NULL
      WHEN 'unit.origin_port'       THEN t.origin_port_id IS NOT NULL
      WHEN 'unit.destination_port'  THEN t.destination_port_id IS NOT NULL
      WHEN 'unit.container_number'  THEN NULLIF(BTRIM(t.container_number), '') IS NOT NULL
      WHEN 'unit.booking_reference' THEN NULLIF(BTRIM(t.booking_reference), '') IS NOT NULL
      WHEN 'unit.departed_at'       THEN t.departed_at IS NOT NULL
      WHEN 'unit.eta'               THEN t.eta IS NOT NULL
      ELSE false
    END
    FROM public.china_units u
    LEFT JOIN public.china_unit_transport t ON t.unit_id = u.id
    WHERE u.id = p_unit_id
  ), false)
$$;

ALTER FUNCTION "public"."_china_unit_field_is_set"("p_unit_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_field_is_set"("p_unit_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de una unidad China está cargado —no nulo y, si es texto, no en blanco— para un requisito kind = field del flujo China: el VIN (china_units) o una columna de china_unit_transport. Catálogo de claves en _china_unit_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_china_unit_state y change_china_units_state (DEFINER), así que no es un oráculo de datos de unidades ajenas. docs/flujos-por-origen.md §2.3.';

REVOKE ALL ON FUNCTION "public"."_china_unit_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_unit_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_field_is_set"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. Una unidad espera a sus repuestos (§3.4)
-- -----------------------------------------------------------------------------
-- LA CUENTA ES UNA SOLA FUNCIÓN y hoy responde «no aplica». La regla (§3.3, §3.4) es la de
-- _vehicle_parts_wait_facts: de los repuestos EN CURSO (`surplus_at IS NULL`) del proyecto
-- abierto vinculado a la unidad, cuántos llegaron a la fase esperada, cuántos terminaron sin
-- llegar (no frenan) y cuántos siguen pendientes; sin proyecto, con el proyecto cerrado o sin
-- repuestos en curso la espera no aplica y se cumple. El vínculo proyecto ↔ unidad es de C6
-- (part_projects.china_unit_id): hasta entonces ninguna unidad tiene proyecto, y «sin
-- proyecto» es exactamente lo que esta función dice. C6 la reemplaza (CREATE OR REPLACE, misma
-- firma y mismas columnas) y con eso se enciende la rama de espera de change_china_unit_state,
-- la etiqueta y china_unit_waits, que están completas y probadas desde ahora.
--
-- SIN GATE, como _vehicle_parts_wait_facts: es el cálculo de las RPC de cambio de fase
-- (DEFINER), que tienen que frenar aunque quien mueve la unidad no lea repuestos. Sin EXECUTE
-- para authenticated: sólo la llaman funciones DEFINER.

CREATE OR REPLACE FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid")
RETURNS TABLE ("applies" boolean, "total" integer, "arrived" integer, "ended" integer, "pending" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT false, 0, 0, 0, 0
$$;

ALTER FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid") IS 'La cuenta de una espera de una unidad China a sus repuestos (docs/flujos-por-origen.md §3.4): de los repuestos EN CURSO del proyecto abierto de la unidad, cuántos llegaron a la fase p_part_state_id, cuántos terminaron sin llegar (no frenan) y cuántos siguen pendientes; applies = false si la unidad no tiene proyecto, está cerrado o no tiene repuestos en curso. Una sola fila. HOY SIEMPRE «no aplica»: el vínculo proyecto ↔ unidad (part_projects.china_unit_id) es de C6, así que ninguna unidad tiene proyecto; C6 la reemplaza por la cuenta real. SIN GATE: es el cálculo de change_china_unit_state (DEFINER); por eso sólo la llaman funciones DEFINER y authenticated no tiene EXECUTE. El lector con el gate de quien mira es china_unit_waits.';

REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") TO "service_role";

-- El lector: por unidad (acotado a los ids que se le pasan) y por espera configurada que
-- APLICA, la fase que la lleva, la esperada, si bloquea, los números y el texto. Sólo
-- números: nunca descripciones, precios ni proveedores (§3.6). SECURITY DEFINER porque lee
-- repuestos ajenos a quien mira; el gate es china.unit.read. Una espera que no aplica no
-- devuelve fila: el lector la lee como «cumplida».
CREATE OR REPLACE FUNCTION "public"."china_unit_waits"("p_unit_ids" "uuid"[])
RETURNS TABLE (
  "unit_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "total" integer,
  "arrived" integer,
  "ended" integer,
  "pending" integer,
  "label" "text"
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT u.id,
         r.id,
         r.state_id,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         public._parts_wait_label(ps.name, f.total, f.arrived, f.ended)
    FROM public.china_units u
    JOIN public.china_unit_state_requirements r ON r.kind = 'wait'
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._china_unit_parts_wait_facts(u.id, r.wait_part_state_id) f
   WHERE u.id = ANY (COALESCE(p_unit_ids, ARRAY[]::uuid[]))
     AND f.applies
     AND public.has_permission('china.unit.read')
   -- El orden de las esperas de una misma fase es el de la base (el de `string_agg … order by
   -- ps.name` de change_china_unit_state): los lectores de TypeScript lo conservan.
   ORDER BY u.id, r.state_id, ps.name, r.id
$$;

ALTER FUNCTION "public"."china_unit_waits"("p_unit_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_unit_waits"("p_unit_ids" "uuid"[]) IS 'Las esperas de las unidades China que se le pasan a sus repuestos (docs/flujos-por-origen.md §3.4, §3.6): por unidad y por requisito kind = wait que APLICA, la fase que lleva la espera (state_id), la fase de repuestos esperada, si bloquea, los números (total de repuestos en curso, llegaron, terminaron sin llegar, pendientes) y el texto del motivo. Se cumple cuando pending = 0. SÓLO NÚMEROS: nunca descripciones, precios ni proveedores. Una espera que no aplica no devuelve fila (hoy ninguna aplica: C6 trae el vínculo con los proyectos). SECURITY DEFINER porque lee repuestos ajenos a quien mira; gate: china.unit.read (sin ella, ninguna fila). Acotada a los ids que se le pasan (CLAUDE.md, «Acotar una query de seguimiento…»).';

REVOKE ALL ON FUNCTION "public"."china_unit_waits"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_unit_waits"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."china_unit_waits"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_unit_waits"("uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. RPC: la cantidad de una venta, las unidades y su cambio de fase
-- -----------------------------------------------------------------------------

-- ── set_china_quote_units ────────────────────────────────────────────────────
-- LA ÚNICA VÍA DE ESCRITURA de china_quote_units (authenticated no tiene INSERT, UPDATE ni
-- DELETE). La clave es la de quien crea las unidades: corregir N no exige ser admin ni dueño.
-- Escribir 1 siempre se puede (sin fila ya vale 1, y es cómo se deja inerte una fila que dejó
-- de cumplir); más de 1 exige la condición de §2.2. Un valor igual al vigente no escribe ni
-- audita. Toma la cotización con FOR UPDATE: el mismo candado que la cota de las altas.
CREATE OR REPLACE FUNCTION "public"."set_china_quote_units"(
  "p_quote_id" "uuid",
  "p_units_count" integer
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_quote   record;
  v_old     integer;
  v_blocker text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para anotar cuántas unidades cubre una venta China.'
      using errcode = '42501';
  end if;

  if p_units_count is null or p_units_count < 1 then
    raise exception 'Una venta cubre al menos 1 unidad.'
      using errcode = '23514';
  end if;

  select q.import_source, q.kind, q.status, q.office_vehicle_id, q.deleted_at
    into v_quote
    from public.quotes q
   where q.id = p_quote_id
     for update;
  if not found then
    raise exception 'La cotización % no existe.', p_quote_id
      using errcode = '23503';
  end if;

  if v_quote.deleted_at is not null then
    raise exception 'La cotización está en la papelera: restaurala antes de tocar sus unidades.'
      using errcode = '23514';
  end if;

  if p_units_count > 1 then
    v_blocker := public._china_quote_units_blocker(
      v_quote.import_source, v_quote.kind, v_quote.status, v_quote.office_vehicle_id);
    if v_blocker is not null then
      raise exception 'No se puede cubrir más de una unidad: la cotización %.', v_blocker
        using errcode = '23514';
    end if;
  end if;

  select cq.units_count into v_old
    from public.china_quote_units cq
   where cq.quote_id = p_quote_id;

  if v_old is null then
    -- Sin fila ya vale 1: escribirlo no cambia nada.
    if p_units_count = 1 then
      return;
    end if;
    insert into public.china_quote_units (quote_id, units_count, updated_by)
    values (p_quote_id, p_units_count, auth.uid());
  else
    if v_old = p_units_count then
      return;
    end if;
    -- El piso (enforce_quote_units_floor) rechaza bajar por debajo de las unidades creadas.
    update public.china_quote_units
       set units_count = p_units_count, updated_by = auth.uid()
     where quote_id = p_quote_id;
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('china_quote_units_set', auth.uid(), 'china_quote_units', p_quote_id,
     jsonb_build_object('units_count', coalesce(v_old, 1)),
     jsonb_build_object('units_count', p_units_count));
end;
$$;

ALTER FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) IS 'Anota cuántas unidades cubre una venta China (china_quote_units; sin fila vale 1) y audita china_quote_units_set con el valor anterior y el nuevo. LA ÚNICA vía de escritura de la tabla. Gate: china.unit.write (42501): quien crea las unidades declara N, no hace falta ser admin ni dueño. Más de 1 sólo en una venta China final, activa y sin unidad de Oficina (23514, con el motivo); escribir 1 siempre se puede. Cotización inexistente 23503, en la papelera 23514. Bajar N por debajo de las unidades creadas lo rechaza enforce_quote_units_floor (23514). Un valor igual al vigente no escribe ni audita. Toma la cotización con FOR UPDATE (el candado de las altas). docs/flujos-por-origen.md §2.2.';

-- ── create_china_units_from_quote ────────────────────────────────────────────
-- N unidades de una venta en UNA transacción (todo o nada). Las de una misma venta nacen
-- iguales —mismo modelo, cliente y fase— y se distinguen por lo que se les carga después.
-- Devuelve los ids creados, en orden de alta. Rechaza con los tres números si se pide más de lo
-- que falta (§2.2): un doble clic no duplica nada y no hace falta un PT409.
CREATE OR REPLACE FUNCTION "public"."create_china_units_from_quote"(
  "p_quote_id" "uuid",
  "p_count" integer,
  "p_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "uuid"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_quote     record;
  v_blocker   text;
  v_catalog   record;
  v_lead      record;
  v_state     public.china_unit_states;
  v_initials  integer;
  v_label     text;
  v_phone     text;
  v_n         integer;
  v_have      integer;
  v_left      integer;
  v_id        uuid;
  v_ids       uuid[] := ARRAY[]::uuid[];
  v_i         integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para crear unidades China.'
      using errcode = '42501';
  end if;

  if p_count is null or p_count < 1 then
    raise exception 'La cantidad de unidades a crear tiene que ser al menos 1.'
      using errcode = '23514';
  end if;

  -- La venta, con candado: el mismo que toman set_china_quote_units y la cota del INSERT.
  select q.import_source, q.kind, q.status, q.catalog_vehicle_id, q.office_vehicle_id,
         q.lead_id, q.deleted_at
    into v_quote
    from public.quotes q
   where q.id = p_quote_id
     for update;
  if not found then
    raise exception 'La cotización % no existe.', p_quote_id
      using errcode = '23503';
  end if;

  if v_quote.deleted_at is not null then
    raise exception 'La cotización está en la papelera: restaurala antes de crear unidades.'
      using errcode = '23514';
  end if;

  v_blocker := public._china_quote_units_blocker(
    v_quote.import_source, v_quote.kind, v_quote.status, v_quote.office_vehicle_id);
  if v_blocker is not null then
    raise exception 'No se pueden crear unidades China: la cotización %.', v_blocker
      using errcode = '23514';
  end if;

  select cv.brand, cv.model, cv.year, cv.description, cv.deleted_at
    into v_catalog
    from public.catalog_vehicles cv
   where cv.id = v_quote.catalog_vehicle_id;
  if not found then
    raise exception 'La cotización no tiene un modelo del catálogo China: no hay qué crear.'
      using errcode = '23514';
  end if;
  if v_catalog.deleted_at is not null then
    raise exception 'El modelo de esta venta está en la papelera: restauralo antes de crear unidades.'
      using errcode = '23514';
  end if;

  -- El cliente: dato propio con vínculo al lead de la cotización (§2.4, decisión #4).
  if v_quote.lead_id is null then
    raise exception 'La cotización no tiene un cliente (lead) vinculado: vinculalo antes de crear unidades, porque cada unidad lleva el nombre de su cliente.'
      using errcode = '23514';
  end if;
  select l.full_name, l.primary_phone into v_lead
    from public.leads l
   where l.id = v_quote.lead_id;
  if not found then
    raise exception 'El cliente (lead) de la cotización ya no existe: vinculá otro antes de crear unidades.'
      using errcode = '23514';
  end if;

  -- El celular sólo viaja si quien crea lo puede ver: get_lead_phone lo devuelve entero a quien
  -- tiene acceso activo al lead y enmascarado a los demás (también dueño y admin). Una RPC
  -- DEFINER que lo copiara sin mirar eso se lo mostraría a todo el que ve unidades.
  v_phone := public.get_lead_phone(v_quote.lead_id);
  if v_phone is distinct from v_lead.primary_phone then
    v_phone := null;
  end if;

  -- Cuántas cubre la venta, cuántas tiene y cuántas se pueden crear.
  v_n := coalesce(
    (select cq.units_count from public.china_quote_units cq where cq.quote_id = p_quote_id),
    1);
  select count(*) into v_have from public.china_units u where u.quote_id = p_quote_id;
  v_left := v_n - v_have;

  if v_left <= 0 then
    raise exception 'Esta venta ya tiene %',
      case when v_n = 1 then 'su unidad' else 'sus ' || v_n || ' unidades' end
      using errcode = '23514';
  end if;
  if p_count > v_left then
    raise exception 'Esta venta cubre % % y ya tiene %: se puede crear % más',
      v_n, case when v_n = 1 then 'unidad' else 'unidades' end, v_have, v_left
      using errcode = '23514';
  end if;

  -- La fase: inicial y activa; si hay más de una inicial, p_state_id es obligatorio.
  if p_state_id is null then
    select count(*) into v_initials
      from public.china_unit_states s
     where s.is_initial and s.is_active;
    if v_initials = 0 then
      raise exception 'El flujo China no tiene una fase inicial activa: configurala en Configuración → Flujos antes de crear unidades.'
        using errcode = '23514';
    elsif v_initials > 1 then
      raise exception 'Hay más de una fase inicial activa: elegí en cuál entran las unidades.'
        using errcode = '23502';
    end if;
    select * into v_state
      from public.china_unit_states s
     where s.is_initial and s.is_active;
  else
    select * into v_state from public.china_unit_states s where s.id = p_state_id;
    if not found then
      raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
    end if;
    if not (v_state.is_initial and v_state.is_active) then
      raise exception 'La fase «%» no es una fase inicial activa: las unidades nuevas sólo entran por una.', v_state.name
        using errcode = '23514';
    end if;
  end if;

  v_label := nullif(btrim(concat_ws(' ', nullif(btrim(v_catalog.brand), ''), nullif(btrim(v_catalog.model), ''))), '');
  if v_label is null then
    v_label := btrim(v_catalog.description);
  end if;
  if v_catalog.year is not null then
    v_label := v_label || ' ' || v_catalog.year;
  end if;

  for v_i in 1 .. p_count loop
    insert into public.china_units
      (quote_id, catalog_vehicle_id, model_label, lead_id, client_name, client_phone,
       current_state_id, created_by, updated_by)
    values
      (p_quote_id, v_quote.catalog_vehicle_id, v_label, v_quote.lead_id, v_lead.full_name,
       v_phone, v_state.id, auth.uid(), auth.uid())
    returning id into v_id;

    insert into public.china_unit_state_history
      (unit_id, from_state_id, to_state_id, changed_by, note)
    values
      (v_id, null, v_state.id, auth.uid(), null);

    insert into public.audit_logs
      (action, actor_id, target_table, target_id, new_data)
    values
      ('china_unit_created', auth.uid(), 'china_units', v_id,
       jsonb_build_object(
         'name', v_label,
         'quote_id', p_quote_id,
         'state_id', v_state.id,
         'state_name', v_state.name,
         'ordinal', v_have + v_i,
         'units_count', v_n));

    v_ids := v_ids || v_id;
  end loop;

  return v_ids;
end;
$$;

ALTER FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") IS 'Crea p_count unidades China de una venta, en UNA transacción (todo o nada), y devuelve sus ids en orden de alta. Gate: china.unit.write (42501). La cotización (FOR UPDATE) tiene que existir (23503), estar fuera de la papelera, ser import_source = china, kind = final, status = active, no tener office_vehicle_id y tener modelo del catálogo (fuera de la papelera) y lead (23514, con el motivo). p_count entre 1 y lo que falta (N de china_quote_units, o 1 sin fila, menos las que ya tiene): si no, 23514 con los números («Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más»; «Esta venta ya tiene sus 3 unidades»), así que un doble clic no duplica nada. La fase es inicial y activa; con más de una inicial p_state_id es obligatorio (23502). Cada unidad copia la foto del modelo (marca, modelo, año) y el cliente del lead; el celular sólo si quien crea lo puede ver (get_lead_phone). Escribe la unidad, su entrada del historial y la auditoría china_unit_created, una fila por unidad. docs/flujos-por-origen.md §2.2, §2.4.';

-- ── delete_china_unit ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_china_unit"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old     record;
  v_history integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para borrar unidades China.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de contar: dos borrados simultáneos se serializan y un movimiento
  -- que entra mientras tanto no se cuela entre el conteo y el delete.
  select u.id, u.model_label, u.client_name, u.vin, u.quote_id, u.current_state_id
    into v_old
    from public.china_units u
   where u.id = p_id
     for update;
  if not found then
    raise exception 'La unidad % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  -- Sólo se borra una unidad que no se movió: su historial es el de su alta (una entrada).
  select count(*) into v_history
    from public.china_unit_state_history h
   where h.unit_id = p_id;
  if v_history > 1 then
    raise exception 'No se puede borrar la unidad «%»: ya se movió de fase (% %). Seguí su flujo hasta una fase final.',
      v_old.model_label, v_history - 1,
      case when v_history - 1 = 1 then 'movimiento' else 'movimientos' end
      using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('china_unit_deleted', auth.uid(), 'china_units', p_id,
     jsonb_build_object(
       'name', v_old.model_label,
       'client_name', v_old.client_name,
       'vin', v_old.vin,
       'quote_id', v_old.quote_id,
       'state_id', v_old.current_state_id));

  begin
    delete from public.china_units where id = p_id;
  exception when foreign_key_violation then
    -- Documentos (C5) o un proyecto de repuestos (C6): sus FK RESTRICT lo frenan sin que esta
    -- función los conozca todavía.
    raise exception 'No se puede borrar la unidad «%»: todavía tiene datos que dependen de ella.',
      v_old.model_label using errcode = '23514';
  end;
end;
$$;

ALTER FUNCTION "public"."delete_china_unit"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") IS 'Borra de verdad una unidad China y audita china_unit_deleted. Sólo si no tiene más historial que el de su alta (23514, con el número de movimientos); documentos (C5) y proyecto de repuestos (C6) se suman con su paso, y mientras tanto sus FK RESTRICT son la red (se atrapa el 23503 con un mensaje legible). Su transporte e historial se van en CASCADE. Borrar devuelve su lugar a la venta: la cota cuenta las unidades que existen. Es la única puerta: china_units no tiene política ni GRANT de DELETE. FOR UPDATE antes de contar. Gate: china.unit.write. docs/flujos-por-origen.md §2.5.';

-- ── change_china_unit_state ──────────────────────────────────────────────────
-- Misma secuencia que change_part_item_state (con el PT409 de 20261002220000 y la rama de
-- espera de E2), con la clave china.unit.advance, el candado de fila y el chequeo optimista:
--     autenticado y no bloqueado ........................ (los de siempre)
--     china.unit.advance ................................ 42501
--     la unidad existe (FOR UPDATE) ..................... P0001  'Unidad no encontrada'
--     p_expected_state_id vs. la fase actual ............ PT409
--     la fase destino existe ............................ P0001  'Estado destino no encontrado'
--     la fase destino está activa ....................... P0001  'El estado "X" está inactivo…'
--     existe la transición actual → destino ............. P0001  'Transición no permitida…'
--     roles de la fase destino (SIN exención) ........... 42501
--     requisitos bloqueantes del destino ................ P0001  'Faltan datos/esperas…'
--     UPDATE + historial + auditoría .................... (una transacción)
-- Los roles de la fase son 42501 y no hay exención por dueño ni admin (§6.3): se mira user_roles
-- de auth.uid() —los roles REALES, no la perspectiva simulada de la UI—; sin filas, cualquiera
-- con la clave. Los documentos llegan con C5: este paso no tiene la rama.
CREATE OR REPLACE FUNCTION "public"."change_china_unit_state"(
  "p_unit_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_unit           public.china_units;
  v_dest           public.china_unit_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_fields text;
  v_missing_waits  text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.advance') then
    raise exception 'No tenés permiso para mover unidades China de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos de la misma unidad se
  -- serializan acá, y el segundo relee la unidad ya movida.
  select * into v_unit from public.china_units where id = p_unit_id for update;
  if not found then
    raise exception 'Unidad no encontrada';
  end if;

  -- PT409 (HTTP 409): otro movimiento (u otra pestaña) ganó. NO es 40001: PostgREST reintenta
  -- toda transacción que termina en 40001 y un p_expected_state_id viejo no se resuelve solo
  -- (la petición quedaba colgada 60 s). La redacción importa: la pantalla levanta «Recargar»
  -- con /cambió en otra pestaña/i.
  if p_expected_state_id is not null
     and v_unit.current_state_id is distinct from p_expected_state_id then
    raise exception
      'La unidad cambió en otra pestaña o por otra persona mientras la movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = 'PT409';
  end if;

  select * into v_dest from public.china_unit_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.china_unit_state_transitions t
     where t.from_state_id = v_unit.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§6.3). Sin filas = cualquiera con la clave; con filas = además
  -- uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.china_unit_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.china_unit_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover unidades hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no bloquea (no hay
  -- etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.china_unit_state_requirements req
    join public._china_unit_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._china_unit_field_is_set(p_unit_id, req.field_key);

  -- ESPERAS (docs/flujos-por-origen.md §3.2, §3.4): el destino puede esperar a una fase de
  -- Repuestos. Se cumple cuando NINGUNO de los repuestos en curso del proyecto de la unidad
  -- sigue pendiente de llegar a ella (un «PERDIDO» no frena); sin proyecto, cerrado o sin
  -- repuestos en curso no aplica y se cumple. Hoy ninguna unidad tiene proyecto (C6), así que
  -- ninguna espera aplica. Corre como DEFINER y cuenta TODO: el motivo trae sólo números.
  select string_agg(
           public._parts_wait_label(ps.name, w.total, w.arrived, w.ended),
           ', ' order by ps.name
         )
    into v_missing_waits
    from public.china_unit_state_requirements req
    join public.part_states ps on ps.id = req.wait_part_state_id
   cross join lateral public._china_unit_parts_wait_facts(p_unit_id, req.wait_part_state_id) w
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'wait'
     and w.applies
     and w.pending > 0;

  if v_missing_waits is not null then
    if v_missing_fields is not null then
      raise exception 'Faltan datos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_fields, v_missing_waits;
    else
      raise exception 'Faltan esperas obligatorias para "%": %', v_dest.name, v_missing_waits;
    end if;
  end if;

  if v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  select name into v_from_name from public.china_unit_states where id = v_unit.current_state_id;

  update public.china_units
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_unit_id;

  insert into public.china_unit_state_history
    (unit_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_unit_id, v_unit.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'china_unit_state_changed', auth.uid(), 'china_units', p_unit_id,
    jsonb_build_object('state_id', v_unit.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'quote_id', v_unit.quote_id)
  );
end;
$$;

ALTER FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UNA unidad China a otra fase del flujo China. La secuencia y los mensajes de change_part_item_state (destino inexistente, inactivo, transición inexistente y requisitos: P0001): sesión y bloqueo; china.unit.advance (42501); la unidad FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino: datos (_china_unit_field_is_set) y esperas a Repuestos (_china_unit_parts_wait_facts, que hoy no aplica a ninguna unidad). Los documentos llegan con C5. Después, en la misma transacción: UPDATE de current_state_id, china_unit_state_history con la nota y auditoría china_unit_state_changed. Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: china.unit.advance. docs/flujos-por-origen.md §2.2, §6.3.';

-- ── change_china_units_state ─────────────────────────────────────────────────
-- Llama a change_china_unit_state() por cada unidad: una sola implementación de la secuencia,
-- así que el lote y la unidad sola no pueden divergir. Cada llamada va en su propio sub-bloque
-- (savepoint): lo que falla se deshace entero y no frena a las demás. Los fallos de LLAMADA
-- (sesión, bloqueo, sin la clave, lista de esperadas de otra longitud) son una excepción; los
-- de unidad viajan como filas (unit_id, ok, error_code, reason), en el orden de entrada.
CREATE OR REPLACE FUNCTION "public"."change_china_units_state"(
  "p_unit_ids" "uuid"[],
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_ids" "uuid"[] DEFAULT NULL::"uuid"[]
) RETURNS TABLE ("unit_id" "uuid", "ok" boolean, "error_code" "text", "reason" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count integer := coalesce(cardinality(p_unit_ids), 0);
  v_i     integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.advance') then
    raise exception 'No tenés permiso para mover unidades China de fase.'
      using errcode = '42501';
  end if;

  if v_count = 0 then
    return;
  end if;

  if p_expected_state_ids is not null
     and cardinality(p_expected_state_ids) is distinct from v_count then
    raise exception 'La lista de fases esperadas tiene que tener un elemento por cada unidad, en el mismo orden (o ir vacía).'
      using errcode = '22023';
  end if;

  -- Todos los candados de fila de una vez y en orden de id: dos lotes con unidades en común y
  -- distinto orden de entrada no se pueden trabar entre sí.
  perform 1
     from public.china_units u
    where u.id = any (p_unit_ids)
    order by u.id
      for update;

  for v_i in 1 .. v_count loop
    unit_id := p_unit_ids[v_i];
    begin
      perform public.change_china_unit_state(
        p_unit_ids[v_i],
        p_to_state_id,
        p_note,
        case when p_expected_state_ids is null then null else p_expected_state_ids[v_i] end);
      ok := true;
      error_code := null;
      reason := null;
    exception when others then
      ok := false;
      error_code := sqlstate;
      reason := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

ALTER FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) IS 'Mueve varias unidades China a una misma fase, evaluando CADA unidad por separado con change_china_unit_state (la misma secuencia y los mismos mensajes) y devolviendo una fila por unidad, en el orden de entrada: (unit_id, ok, error_code, reason), con error_code = SQLSTATE y reason = el mensaje. Las que fallan no frenan a las demás: cada unidad corre en su propio sub-bloque, así que es atómica por sí misma. p_expected_state_ids, si se pasa, es PARALELO a p_unit_ids (la fase esperada de cada unidad; un elemento NULL = sin chequeo); otra longitud da 22023. Bloquea todas las unidades antes, en orden de id. Los fallos de llamada (sesión, bloqueo, china.unit.advance 42501, longitud 22023) son una excepción; una lista vacía devuelve cero filas. Es el «Marcar llegó» de C4 y el mover por lote de la hoja de C3. Gate: china.unit.advance. docs/flujos-por-origen.md §2.3.';

-- -----------------------------------------------------------------------------
-- 7. delete_china_unit_state: lo que C1 dejó prometido para cuando existieran las unidades
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261003210000 más dos chequeos ANTES del de la fase inicial, en el mismo orden y
-- con el mismo SQLSTATE (23514) que delete_part_state: unidades paradas en la fase, y unidades
-- que la tienen en su historial. Las FK de china_units y del historial hacia china_unit_states
-- son RESTRICT: sin estos chequeos la RPC daría un 23503 crudo. Nada más cambia.
CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_unit_count         integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_extra_roles        jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.china_unit_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_unit_count
    from public.china_units where current_state_id = p_id;
  if v_unit_count > 0 then
    raise exception 'No se puede borrar «%»: % unidad(es) están en esta fase ahora mismo.',
      v_old.name, v_unit_count using errcode = '23514';
  end if;

  select count(distinct unit_id) into v_history_count
    from public.china_unit_state_history
   where from_state_id = p_id or to_state_id = p_id;
  if v_history_count > 0 then
    raise exception 'No se puede borrar «%»: % unidad(es) la tienen en su historial.',
      v_old.name, v_history_count using errcode = '23514';
  end if;

  -- C6 suma acá las fases de Repuestos que esperan a ésta.
  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, toda unidad nueva entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.china_unit_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.china_unit_state_requirements
   where state_id = p_id;

  select coalesce(jsonb_agg(r.name order by r.name), '[]'::jsonb)
    into v_extra_roles
    from public.china_unit_state_allowed_roles g
    join public.roles r on r.id = g.role_id
   where g.state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer, y los
  -- conteos de lo que se va en cascada tampoco (mismo orden y mismas claves que
  -- delete_part_state). Los roles concedidos quedan por nombre.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'china_unit_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count,
       'extra_roles', v_extra_roles));

  delete from public.china_unit_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") IS 'Borra de verdad una china_unit_states y audita state_deleted (target_table china_unit_states). Rechaza con 23514 y un mensaje legible si hay unidades paradas en la fase, si hay unidades que la tienen en su historial, o si es la fase inicial (en ese orden, como delete_part_state). Transiciones, requisitos y concesiones de rol se van en CASCADE (las FK lo hacen); sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría porque después del delete ya no se pueden releer. Las FK de china_units y del historial hacia china_unit_states son RESTRICT: una unidad nunca se va con su fase. FOR UPDATE antes de chequear nada. Gemela de delete_part_state. Gate: flows.china.write.';

-- -----------------------------------------------------------------------------
-- 8. Claves de permiso
-- -----------------------------------------------------------------------------
-- enforced_at dice lo que HOY hace cumplir cada clave (§6.3). china.document.write y
-- china.catalog.write llegan con C5, en el módulo china como éstas.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'china.unit.read', 'china', 'unit', 'read',
    'Ver unidades China',
    'Entrar a la sección China y leer las unidades vendidas (modelo, VIN, fase, transporte, historial de fases) y cuántas unidades cubre cada venta. Incluye el nombre y el celular del cliente de cada unidad: la protección de teléfono por asesor de Leads no se aplica a ese dato. Cada paso siguiente de la sección suma sus tablas a esta misma clave.',
    'rls:china_units(select), rls:china_unit_transport(select), rls:china_unit_state_history(select), rls:china_quote_units(select), fn:china_unit_waits',
    400
  ),
  (
    'china.unit.write', 'china', 'unit', 'write',
    'Crear y editar unidades China',
    'Crear las unidades de una venta China final (de a una o de a varias), anotar cuántas unidades cubre la venta, borrar una unidad que no se movió, y editar los datos propios de cada unidad (VIN, cliente, notas) y su transporte. No mueve una unidad de fase: eso es china.unit.advance.',
    'rls:china_units(update), rls:china_unit_transport(insert,update), fn:create_china_units_from_quote, fn:set_china_quote_units, fn:delete_china_unit, fn:flow_transport_options',
    410
  ),
  (
    'china.unit.advance', 'china', 'unit', 'advance',
    'Mover unidades China de fase',
    'Mover una unidad China de una fase a otra del flujo China, sola o por lote, con las reglas de la fase: los roles que pueden moverla hasta ahí —sin exención por dueño ni admin: si la fase restringe roles, hace falta uno de ellos— y los requisitos para entrar.',
    'fn:change_china_unit_state, fn:change_china_units_state',
    420
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales): dueño y admin; el asesor, ninguna (§14 #5).
-- Con el trigger del guardián deshabilitado alrededor: este INSERT sólo AGREGA claves, nunca
-- quita ninguna de las rbac.* — mismo patrón y misma razón que B1, B2a y C1.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'china.unit.read'),
  ('owner', 'china.unit.write'),
  ('owner', 'china.unit.advance'),
  ('admin', 'china.unit.read'),
  ('admin', 'china.unit.write'),
  ('admin', 'china.unit.advance')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

-- -----------------------------------------------------------------------------
-- 9. Privilegios de las RPC
-- -----------------------------------------------------------------------------
-- Estático y con firma completa (20261002160000): la red de tests no decide un EXECUTE armado
-- con format().

REVOKE ALL ON FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_quote_units"("p_quote_id" "uuid", "p_units_count" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_china_units_state"("p_unit_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) TO "service_role";

-- delete_china_unit_state ya tenía sus ACL desde C1 y un CREATE OR REPLACE las conserva; se
-- repiten igual (la red estática no ve la migración original).
REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "service_role";

COMMIT;
