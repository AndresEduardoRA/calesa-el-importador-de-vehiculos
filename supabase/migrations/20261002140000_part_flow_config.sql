-- =============================================================================
-- 20261002140000 — Repuestos B2a: el flujo de repuestos, su base y su clave
-- -----------------------------------------------------------------------------
-- B2 de docs/repuestos-y-flujos.md (§1.1, §2, §4.3, §5.1, §5.4, §11.4, §12), la
-- parte de BASE. La pantalla (selector en /configuracion/flujos, gate por
-- clave, capacidades en flow-model) es B2b y no está acá.
--
-- QUÉ ENTRA
--   1. Cuatro tablas, SIN NINGUNA FILA (los valores de negocio los carga el
--      dueño desde la UI, en cada ambiente — §11.1):
--        part_states               las fases del flujo de repuestos
--        part_state_transitions    sus transiciones (sin lista de roles propia)
--        part_state_requirements   qué pide cada fase para entrar: documento o
--                                  dato, con la forma que A5a/A5b dejaron en
--                                  vehicle_state_requirements
--        part_state_allowed_roles  roles que pueden mover un ítem HASTA una fase
--   2. Once RPC de configuración con la MISMA firma y los mismos SQLSTATE que
--      las de vehículos (40001, 23505, 23514, 42501, y 23503/22023/23502 donde
--      las de vehículos los dan): create/update/reorder/delete_part_state,
--      add/remove_part_state_transition, add/remove_part_state_requirement,
--      set_part_state_requirement_blocking/_shape y set_part_state_allowed_roles.
--   3. El catálogo de campos evaluables del flujo de repuestos, VACÍO (ver más
--      abajo).
--   4. La clave flows.parts.write (módulo «Flujos»), concedida a owner y admin
--      por roles.key, y agregada al ARREGLO de claves protegidas del guardián
--      de A1 (quitársela al último rol que la tiene falla).
--   5. rbac_delete_role cuenta también las concesiones de repuestos.
--
-- NO HAY VALOR NUEVO DE log_action. Las RPC auditan con los verbos que ya
-- existen (state_created/updated/deleted, state_order_updated, transition_*,
-- state_requirement_*) y se distinguen por audit_logs.target_table
-- (part_states, part_state_transitions, part_state_requirements) — mismo
-- criterio que parts_catalog_* en B1: el verbo es el mismo, la tabla dice de
-- qué flujo. Consecuencia para B2b: getFlujosAudit() filtra sólo por acción, así
-- que una vez que la UI cree fases de repuestos el historial del flujo de
-- vehículos las mostraría mezcladas; B2b tiene que acotar cada historial por
-- target_table (no se toca acá: la UI de vehículos queda como está).
--
-- DECISIÓN — UNA FASE CON TRANSICIONES O REQUISITOS NO SE BORRA; da un mensaje
-- legible. delete_vehicle_state cascadea transiciones y requisitos (y la
-- pantalla cuenta cuántos se van antes de confirmar); acá las FK son RESTRICT y
-- delete_part_state cuenta antes de borrar y lo dice (23514, con los números y
-- la salida: quitarlos o jubilar la fase). Es el mismo patrón que
-- rbac_delete_role con las concesiones (§4.2), y el mismo SQLSTATE que el
-- «fase en uso» de vehículos. Un DELETE directo por la API (la RLS lo permite
-- con la clave) sale por el 23503 de la FK en vez de llevarse la configuración
-- puesta. Las concesiones de ROL de la fase (part_state_allowed_roles) sí van
-- en cascada: son la regla propia de la fase, no una entidad aparte, y sus
-- nombres quedan en la fila de auditoría. Cuando B3 cree part_items y el
-- historial, delete_part_state suma «ítems en la fase» y «ítems con esta fase
-- en su historial» ANTES del chequeo de la fase inicial, como
-- delete_vehicle_state.
--
-- DECISIÓN — EL CATÁLOGO DE CAMPOS NACE VACÍO. _part_state_requirement_fields()
-- tiene la forma de _vehicle_state_requirement_fields() ((field_key, label)) y
-- su espejo TS es PART_FLOW_FIELDS en configuracion/lib/flow-fields.ts, pero sin
-- ninguna clave. §2.3 fija las claves de repuestos (item.* y project.*), pero
-- cada clave tiene que tener su evaluador, y _part_item_field_is_set() necesita
-- part_items, que nace en B3. Con el catálogo vacío el trigger de forma rechaza
-- (23514) todo requisito de dato: nadie puede cargar «el proveedor es
-- obligatorio» antes de que algo lo evalúe y, cuando B3 llegue, empiece a
-- frenar ítems de golpe. Es §11.3 aplicado: los lectores toleran, la base
-- evalúa, y recién después la UI permite crearlo. B3 reemplaza la función con
-- las claves de §2.3 que dependen de part_items (item.*) junto con
-- _part_item_field_is_set(), en la misma migración; project.vehicle_arrived
-- entra con B5 y project.client_paid con B7. Los requisitos de DOCUMENTO sí
-- funcionan desde hoy.
--
-- DECISIÓN — part_state_allowed_roles SE ESCRIBE SÓLO POR RPC, SIN POLÍTICA DE
-- ESCRITURA. §5.1 anota rls:part_state_allowed_roles(…) para la clave, pero
-- una política por flows.parts.write dejaría insertar concesiones por PostgREST
-- sin la regla de dominancia (§4.5 del diseño RBAC), que §4.3 exige para
-- escribirlas: es el desvío de A7a (20261002110000), y §5.1 está desactualizado
-- en eso. La tabla es de lectura abierta a authenticated y la única puerta de
-- escritura es set_part_state_allowed_roles(), que además audita. A diferencia
-- de las tablas puente de vehículos acepta CUALQUIER rol, también los de
-- sistema (§4.3): no hay enum que lo cubra, así que no hay trigger de «sólo
-- roles no-sistema».
--
-- DECISIÓN — LAS TRANSICIONES SON SÓLO ALTA Y BAJA. No tienen lista de roles
-- propia (§4.3), así que no hay nada que editar: la política de UPDATE no
-- existe y authenticated no tiene GRANT UPDATE. La regla de roles vive en la
-- fase.
--
-- LECCIONES DE LOS PASOS ANTERIORES QUE ESTA MIGRACIÓN APLICA
--   · Toda tabla y función nueva lleva REVOKE explícito a anon: pg_default_acl
--     le deja privilegios pese al REVOKE … FROM PUBLIC (docs/PLAN.md, A5b-fix).
--     Y a authenticated se le revoca ALL antes de darle sólo lo que usa.
--   · Toda política lleva TO authenticated, nunca el PUBLIC implícito.
--   · El trigger que valida los formatos contra storage.buckets es SECURITY
--     DEFINER (A5b): authenticated no lee esa tabla, y un trigger común leería
--     NULL y rechazaría subconjuntos válidos.
--   · Las funciones nuevas no nombran tablas de la papelera en su cuerpo (la Red
--     2 las trataría como lectoras de vehículos): el texto de contexto va en
--     esta cabecera, que no es parte de ningún cuerpo.
--
-- LAS CLAVES (§5.4)
--   · permissions: ON CONFLICT (key) DO NOTHING, con su enforced_at real, en la
--     MISMA migración que crea lo que la hace cumplir.
--   · role_permissions: owner y admin por roles.key (sin UUIDs literales),
--     ON CONFLICT DO NOTHING, con el trigger del guardián deshabilitado alrededor
--     del INSERT — mismo patrón y misma razón que 20260912110000 y B1: este
--     INSERT sólo AGREGA una clave, nunca quita ninguna de las rbac.*. Asesor
--     ninguna.
--   · El guardián pasa a proteger dos claves: rbac_guard_permission_admin_exists
--     (CONSTRAINT TRIGGER diferido) y el chequeo amable de
--     rbac_set_role_permissions llevan 'flows.parts.write' en su arreglo
--     v_protected_keys (A1: sumarla es agregar un literal, no tocar la lógica).
--     Cuerpos de 20261001100000 sin una letra más.
--
-- REVERSIÓN: DROP de las cuatro tablas y de las funciones nuevas; DELETE de la
-- clave; rbac_delete_role y el guardián vuelven a 20261002110000 y
-- 20261001100000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

-- ── part_states ──────────────────────────────────────────────────────────────
-- Sólo lo que el flujo de repuestos usa (§1.3): nombre y aspecto, orden,
-- inicial/final y jubilada. Ninguna de las seis columnas que sólo tienen
-- sentido para vehículos (logística, demora, vitrina, portal del cliente), ni
-- allowed_roles: los roles de repuestos viven en part_state_allowed_roles.
CREATE TABLE "public"."part_states" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "color" "text" DEFAULT '#6b7280'::"text" NOT NULL,
    "icon" "text",
    "is_initial" boolean DEFAULT false NOT NULL,
    "is_final" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_states_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_states_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_states" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_states" IS 'Fases del flujo de repuestos (§1.1 de docs/repuestos-y-flujos.md): las recorre cada ítem de repuesto, no el proyecto. Tabla propia, no una columna de vehicle_states. El dueño las carga desde /configuracion/flujos; ninguna migración inserta filas. Escritura: RPC *_part_state* y RLS por flows.parts.write.';

-- Nombre único sin distinguir mayúsculas ni espacios, como los catálogos de B1.
CREATE UNIQUE INDEX "part_states_name_key" ON "public"."part_states" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_states"
    ADD CONSTRAINT "part_states_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_states"
    ADD CONSTRAINT "part_states_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_states_upd" BEFORE UPDATE ON "public"."part_states" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── part_state_transitions ───────────────────────────────────────────────────
CREATE TABLE "public"."part_state_transitions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_state_id" "uuid" NOT NULL,
    "to_state_id" "uuid" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_state_transitions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_state_transitions_no_self_loop" CHECK (("from_state_id" <> "to_state_id")),
    CONSTRAINT "part_state_transitions_from_state_id_to_state_id_key" UNIQUE ("from_state_id", "to_state_id")
);

ALTER TABLE "public"."part_state_transitions" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_state_transitions" IS 'Transiciones permitidas entre fases del flujo de repuestos. Sin lista de roles propia (§4.3): la regla de quién mueve vive en la fase (part_state_allowed_roles). FK RESTRICT hacia las fases: delete_part_state cuenta y avisa en vez de llevarse la configuración en cascada.';

-- El UNIQUE cubre from_state_id; falta el lado de destino para «qué entra acá».
CREATE INDEX "part_state_transitions_to_state_id_idx" ON "public"."part_state_transitions" USING "btree" ("to_state_id");

ALTER TABLE "public"."part_state_transitions"
    ADD CONSTRAINT "part_state_transitions_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_transitions"
    ADD CONSTRAINT "part_state_transitions_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_transitions"
    ADD CONSTRAINT "part_state_transitions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- ── part_state_requirements ──────────────────────────────────────────────────
-- Tipos desde el día uno (§2.1): la misma forma que vehicle_state_requirements
-- después de A5a/A5b — kind, field_key, min/max de archivos y formatos —, con
-- document_type_id apuntando a part_document_types (el catálogo de tipos de
-- documento de repuestos, §1.1).
CREATE TABLE "public"."part_state_requirements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "state_id" "uuid" NOT NULL,
    "kind" "text" DEFAULT 'document'::"text" NOT NULL,
    "document_type_id" "uuid",
    "field_key" "text",
    "min_files" integer DEFAULT 1 NOT NULL,
    "max_files" integer,
    "allowed_mime_types" "text"[],
    "is_blocking" boolean DEFAULT true NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_state_requirements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_state_requirements_kind_check" CHECK (("kind" = ANY (ARRAY['document'::"text", 'field'::"text"]))),
    CONSTRAINT "part_state_requirements_document_type_id_check" CHECK ((("kind" = 'document'::"text") = ("document_type_id" IS NOT NULL))),
    CONSTRAINT "part_state_requirements_field_key_check" CHECK ((("kind" = 'field'::"text") = ("field_key" IS NOT NULL))),
    CONSTRAINT "part_state_requirements_min_files_check" CHECK (("min_files" >= 1)),
    CONSTRAINT "part_state_requirements_max_files_check" CHECK ((("max_files" IS NULL) OR ("max_files" >= "min_files"))),
    CONSTRAINT "part_state_requirements_allowed_mime_types_check" CHECK ((("allowed_mime_types" IS NULL) OR ("cardinality"("allowed_mime_types") > 0))),
    CONSTRAINT "part_state_requirements_state_doc_key" UNIQUE ("state_id", "document_type_id"),
    CONSTRAINT "part_state_requirements_state_field_key_key" UNIQUE ("state_id", "field_key")
);

ALTER TABLE "public"."part_state_requirements" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_state_requirements" IS 'Qué pide una fase del flujo de repuestos para ENTRAR: un documento aprobado (kind = document, con cantidad y formatos) o un dato cargado (kind = field, catálogo en _part_state_requirement_fields()). Misma forma que vehicle_state_requirements. FK RESTRICT hacia la fase y hacia part_document_types: borrar cualquiera de los dos cuenta y avisa. La validación del dato y de los formatos la hace el trigger trg_part_state_requirements_shape_guard (la política de escritura deja escribir directo).';
COMMENT ON COLUMN "public"."part_state_requirements"."kind" IS 'document: document_type_id manda. field: field_key manda (catálogo: _part_state_requirement_fields(), hoy vacío hasta B3).';
COMMENT ON COLUMN "public"."part_state_requirements"."min_files" IS 'Sólo document: cantidad mínima de archivos aprobados y vivos del tipo pedido.';
COMMENT ON COLUMN "public"."part_state_requirements"."max_files" IS 'Sólo document: tope de archivos aprobados y vivos. NULL = sin tope.';
COMMENT ON COLUMN "public"."part_state_requirements"."allowed_mime_types" IS 'Sólo document: subconjunto de storage.buckets(''vehicle-files'').allowed_mime_types (los documentos de repuestos viven en ese bucket bajo parts/, §5.1). NULL = lo que acepte el bucket.';

-- Para contar referencias desde part_document_types (B1: el borrado de un tipo
-- de documento cuenta toda FK que lo apunte) sin recorrer la tabla entera.
CREATE INDEX "part_state_requirements_document_type_id_idx" ON "public"."part_state_requirements" USING "btree" ("document_type_id");

ALTER TABLE "public"."part_state_requirements"
    ADD CONSTRAINT "part_state_requirements_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_requirements"
    ADD CONSTRAINT "part_state_requirements_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."part_document_types"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_requirements"
    ADD CONSTRAINT "part_state_requirements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- ── part_state_allowed_roles ─────────────────────────────────────────────────
CREATE TABLE "public"."part_state_allowed_roles" (
    "state_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_state_allowed_roles_pkey" PRIMARY KEY ("state_id", "role_id")
);

ALTER TABLE "public"."part_state_allowed_roles" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_state_allowed_roles" IS 'Roles que pueden mover un ítem de repuesto HASTA esta fase (§4.3 de docs/repuestos-y-flujos.md). Sin filas = cualquiera que tenga parts.item.advance; con filas = además hay que tener uno de esos roles. Cualquier rol, también los de sistema. role_id ON DELETE RESTRICT: rbac_delete_role cuenta antes. Escritura sólo por set_part_state_allowed_roles() (dominancia + auditoría): sin política de escritura a propósito.';

CREATE INDEX "part_state_allowed_roles_role_id_idx" ON "public"."part_state_allowed_roles" USING "btree" ("role_id");

ALTER TABLE "public"."part_state_allowed_roles"
    ADD CONSTRAINT "part_state_allowed_roles_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."part_states"("id") ON DELETE CASCADE;

ALTER TABLE "public"."part_state_allowed_roles"
    ADD CONSTRAINT "part_state_allowed_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_allowed_roles"
    ADD CONSTRAINT "part_state_allowed_roles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios
-- -----------------------------------------------------------------------------
-- Lectura abierta a authenticated (la configuración del flujo no es secreta,
-- como vehicle_states); escritura por flows.parts.write en las tres tablas de
-- configuración, y por ninguna política en part_state_allowed_roles. Toda
-- política va TO authenticated.

ALTER TABLE "public"."part_states" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_state_transitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_state_requirements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."part_state_allowed_roles" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_states: leer" ON "public"."part_states" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "part_states: insertar" ON "public"."part_states" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_states: editar" ON "public"."part_states" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.parts.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_states: eliminar" ON "public"."part_states" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_transitions: leer" ON "public"."part_state_transitions" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "part_state_transitions: insertar" ON "public"."part_state_transitions" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_transitions: eliminar" ON "public"."part_state_transitions" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_requirements: leer" ON "public"."part_state_requirements" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "part_state_requirements: insertar" ON "public"."part_state_requirements" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_requirements: editar" ON "public"."part_state_requirements" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.parts.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_requirements: eliminar" ON "public"."part_state_requirements" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.parts.write'::"text") ));

CREATE POLICY "part_state_allowed_roles: leer" ON "public"."part_state_allowed_roles" FOR SELECT TO "authenticated"
  USING (true);

-- El default-ACL de public le da privilegios a anon y a authenticated en toda
-- tabla nueva y REVOKE … FROM PUBLIC no lo alcanza (docs/PLAN.md): se revoca a
-- las tres explícitamente y se da sólo lo que cada tabla usa.
REVOKE ALL ON TABLE "public"."part_states" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_states" FROM "anon";
REVOKE ALL ON TABLE "public"."part_states" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."part_states" TO "authenticated";
GRANT ALL ON TABLE "public"."part_states" TO "service_role";

REVOKE ALL ON TABLE "public"."part_state_transitions" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_state_transitions" FROM "anon";
REVOKE ALL ON TABLE "public"."part_state_transitions" FROM "authenticated";
GRANT SELECT, INSERT, DELETE ON TABLE "public"."part_state_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."part_state_transitions" TO "service_role";

REVOKE ALL ON TABLE "public"."part_state_requirements" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_state_requirements" FROM "anon";
REVOKE ALL ON TABLE "public"."part_state_requirements" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."part_state_requirements" TO "authenticated";
GRANT ALL ON TABLE "public"."part_state_requirements" TO "service_role";

REVOKE ALL ON TABLE "public"."part_state_allowed_roles" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_state_allowed_roles" FROM "anon";
REVOKE ALL ON TABLE "public"."part_state_allowed_roles" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_state_allowed_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."part_state_allowed_roles" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Catálogo de campos evaluables (VACÍO) y trigger de forma
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."_part_state_requirement_fields"()
RETURNS TABLE ("field_key" "text", "label" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT NULL::text AS field_key, NULL::text AS label WHERE false
$$;

ALTER FUNCTION "public"."_part_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo de repuestos, con su etiqueta. Misma forma que _vehicle_state_requirement_fields() y espejo TS en PART_FLOW_FIELDS (configuracion/lib/flow-fields.ts). NACE VACÍO a propósito (docs/DECISIONES.md, B2a): cada clave necesita su evaluador, _part_item_field_is_set(), y éste necesita part_items, que nace en B3; con el catálogo vacío el trigger rechaza todo requisito de dato. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_state_requirement_fields"() TO "service_role";

CREATE OR REPLACE FUNCTION "public"."enforce_part_state_requirement_shape"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_bucket_mimes text[];
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._part_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo de repuestos.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  IF NEW.allowed_mime_types IS NOT NULL THEN
    SELECT b.allowed_mime_types INTO v_bucket_mimes
      FROM storage.buckets b WHERE b.id = 'vehicle-files';

    -- Bucket sin lista (o fila no encontrada) = acepta cualquier formato: no
    -- hay contra qué comparar, no se rechaza.
    IF v_bucket_mimes IS NOT NULL AND NOT (NEW.allowed_mime_types <@ v_bucket_mimes) THEN
      RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_part_state_requirement_shape"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_state_requirement_shape"() IS 'Valida part_state_requirements.field_key contra _part_state_requirement_fields() y allowed_mime_types contra storage.buckets(''vehicle-files''). SECURITY DEFINER (lección de A5b): authenticated no lee storage.buckets, y un trigger común leería NULL. Es la única puerta que no se puede saltear: la política de escritura deja insertar directo. docs/repuestos-y-flujos.md §2.4.';

REVOKE ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() TO "service_role";

CREATE TRIGGER "trg_part_state_requirements_shape_guard"
  BEFORE INSERT OR UPDATE ON "public"."part_state_requirements"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_state_requirement_shape"();

-- -----------------------------------------------------------------------------
-- 4. RPC de fases
-- -----------------------------------------------------------------------------
-- Gemelas de create/update/reorder/delete_vehicle_state. Mismos SQLSTATE; los
-- mensajes de lo que en vehículos sale como error crudo (duplicado) acá son
-- legibles, con el mismo código.

-- ── Alta ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."create_part_state"(
  "p_name" "text",
  "p_color" "text" DEFAULT NULL::"text",
  "p_description" "text" DEFAULT NULL::"text",
  "p_is_initial" boolean DEFAULT false,
  "p_is_final" boolean DEFAULT false,
  "p_sort_order" integer DEFAULT 0
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_name  text := nullif(btrim(coalesce(p_name, '')), '');
  v_color text := coalesce(nullif(btrim(coalesce(p_color, '')), ''), '#6b7280');
  v_desc  text := nullif(btrim(coalesce(p_description, '')), '');
  v_id    uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  begin
    insert into public.part_states
      (name, color, description, is_initial, is_final, sort_order, created_by)
    values
      (v_name, v_color, v_desc, coalesce(p_is_initial, false),
       coalesce(p_is_final, false), coalesce(p_sort_order, 0), auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya existe una fase de repuestos llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_created', auth.uid(), 'part_states', v_id,
     jsonb_build_object(
       'name', v_name,
       'color', v_color,
       'description', v_desc,
       'is_initial', coalesce(p_is_initial, false),
       'is_final', coalesce(p_is_final, false),
       'sort_order', coalesce(p_sort_order, 0)));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_part_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_part_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) IS 'Crea una part_states y audita state_created (target_table part_states). Vacío 23514; duplicado sin distinguir mayúsculas ni espacios 23505 con mensaje legible, también ante una carrera. Gemela de create_vehicle_state. Gate: flows.parts.write.';

-- ── Edición ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."update_part_state"(
  "p_id" "uuid",
  "p_patch" "jsonb",
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_unknown            text[];
  v_name               text;
  v_description        text;
  v_color              text;
  v_icon               text;
  v_is_initial         boolean;
  v_is_final           boolean;
  v_sort_order         integer;
  v_is_active          boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Los cambios de la fase deben ser un objeto.'
      using errcode = '22023';
  end if;

  select array_agg(k order by k) into v_unknown
    from jsonb_object_keys(p_patch) as k
   where k <> all(array[
     'name', 'description', 'color', 'icon', 'is_initial', 'is_final',
     'sort_order', 'is_active'
   ]::text[]);

  if v_unknown is not null then
    raise exception 'Campos no editables en la fase: %.', array_to_string(v_unknown, ', ')
      using errcode = '22023';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie puede cambiar la fila
  -- entre comparar updated_at y escribir el patch.
  select * into v_old
    from public.part_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  -- 40001 = serialization_failure: dos escrituras concurrentes sobre la misma
  -- fila y la segunda perdió. La redacción importa: la pantalla levanta el
  -- botón «Recargar» con /cambió en otra pestaña/i.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = '40001';
  end if;

  v_name := case when p_patch ? 'name'
    then nullif(btrim(coalesce(p_patch ->> 'name', '')), '')
    else v_old.name end;
  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  v_description := case when p_patch ? 'description'
    then nullif(btrim(coalesce(p_patch ->> 'description', '')), '')
    else v_old.description end;
  v_color := case when p_patch ? 'color'
    then nullif(btrim(coalesce(p_patch ->> 'color', '')), '')
    else v_old.color end;
  if v_color is null then
    raise exception 'El color de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;
  v_icon := case when p_patch ? 'icon'
    then nullif(btrim(coalesce(p_patch ->> 'icon', '')), '')
    else v_old.icon end;

  v_is_initial := case when p_patch ? 'is_initial'
    then (p_patch ->> 'is_initial')::boolean else v_old.is_initial end;
  v_is_final := case when p_patch ? 'is_final'
    then (p_patch ->> 'is_final')::boolean else v_old.is_final end;
  v_sort_order := case when p_patch ? 'sort_order'
    then (p_patch ->> 'sort_order')::integer else v_old.sort_order end;
  v_is_active := case when p_patch ? 'is_active'
    then (p_patch ->> 'is_active')::boolean else v_old.is_active end;

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_description is not distinct from v_old.description
     and v_color = v_old.color
     and v_icon is not distinct from v_old.icon
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active then
    return;
  end if;

  begin
    update public.part_states
       set name        = v_name,
           description = v_description,
           color       = v_color,
           icon        = v_icon,
           is_initial  = v_is_initial,
           is_final    = v_is_final,
           sort_order  = v_sort_order,
           is_active   = v_is_active,
           updated_by  = auth.uid()
     where id = p_id;
  exception when unique_violation then
    raise exception 'Ya existe una fase de repuestos llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'part_states', p_id,
     jsonb_build_object(
       'name', v_old.name, 'description', v_old.description,
       'color', v_old.color, 'icon', v_old.icon,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'sort_order', v_old.sort_order, 'is_active', v_old.is_active),
     jsonb_build_object(
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'sort_order', v_sort_order, 'is_active', v_is_active));
end;
$$;

ALTER FUNCTION "public"."update_part_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_part_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted los campos de negocio de part_states (name, description, color, icon, is_initial, is_final, sort_order, is_active); ausencia = no tocar y null explícito limpia los anulables. Campo fuera de la lista 22023; duplicado 23505; p_expected_updated_at distinto del actual 40001 (bloqueo optimista, con la fila ya bloqueada). Audita state_updated con juegos completos de old_data/new_data. Gemela de update_vehicle_state (patch jsonb). Gate: flows.parts.write.';

-- ── Reordenar ────────────────────────────────────────────────────────────────
-- Misma permutación de huecos que reorder_vehicle_states: ver su cabecera
-- (20260915140000) para el porqué de cada decisión.
CREATE OR REPLACE FUNCTION "public"."reorder_part_states"(
  "p_ids" "uuid"[],
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count     integer;
  v_found     integer;
  v_missing   uuid;
  v_max_upd   timestamptz;
  v_old_order text;
  v_new_order text;
  v_changed   integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  v_count := coalesce(array_length(p_ids, 1), 0);

  -- Menos de dos fases no es un reordenamiento: no hay nada que permutar.
  if v_count < 2 then
    return;
  end if;

  if (select count(distinct x) from unnest(p_ids) as x) <> v_count then
    raise exception 'La lista de fases a reordenar tiene ids repetidos.'
      using errcode = '23514';
  end if;

  -- Candado de fila ANTES de leer nada, en orden de id (dos arrastres con
  -- conjuntos que se solapan toman los candados en la misma secuencia).
  perform 1
     from public.part_states
    where id = any(p_ids)
    order by id
      for update;

  select count(*), max(updated_at)
    into v_found, v_max_upd
    from public.part_states
   where id = any(p_ids);

  if v_found <> v_count then
    select x into v_missing
      from unnest(p_ids) as x
     where not exists (
       select 1 from public.part_states ps where ps.id = x
     )
     limit 1;
    raise exception 'La fase % no existe.', v_missing using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_max_upd is distinct from p_expected_updated_at then
    raise exception
      'El orden de las fases cambió en otra pestaña o por otra persona mientras lo reordenabas. Recargá para ver el orden actual.'
      using errcode = '40001';
  end if;

  select string_agg(name, ' · ' order by sort_order, id)
    into v_old_order
    from public.part_states
   where id = any(p_ids);

  -- Permuta los sort_order que el conjunto ya ocupaba (no renumera).
  with destino as (
    select t.id, t.ord
      from unnest(p_ids) with ordinality as t(id, ord)
  ),
  huecos as (
    select sort_order,
           row_number() over (order by sort_order, id) as ord
      from public.part_states
     where id = any(p_ids)
  )
  update public.part_states ps
     set sort_order = huecos.sort_order,
         updated_by = auth.uid()
    from destino
    join huecos on huecos.ord = destino.ord
   where ps.id = destino.id
     and ps.sort_order is distinct from huecos.sort_order;

  get diagnostics v_changed = row_count;

  if v_changed = 0 then
    return;
  end if;

  select string_agg(ps.name, ' · ' order by t.ord)
    into v_new_order
    from unnest(p_ids) with ordinality as t(id, ord)
    join public.part_states ps on ps.id = t.id;

  insert into public.audit_logs
    (action, actor_id, target_table, old_data, new_data)
  values
    ('state_order_updated', auth.uid(), 'part_states',
     jsonb_build_object('order', v_old_order),
     jsonb_build_object('order', v_new_order));
end;
$$;

ALTER FUNCTION "public"."reorder_part_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."reorder_part_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) IS 'Reordena fases de repuestos en UNA transacción y UNA fila de auditoría (state_order_updated, sin target_id). Permuta los sort_order que esos ids ya ocupan en vez de renumerar. Lista incompleta = caso normal; ids repetidos 23514; id inexistente 23503; p_expected_updated_at es el MÁXIMO updated_at de las filas reordenadas (40001 si cambió), con FOR UPDATE ORDER BY id. Menos de dos ids: no-op. Gemela de reorder_vehicle_states. Gate: flows.parts.write.';

-- ── Borrar ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_part_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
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

  if v_transition_count > 0 or v_requirement_count > 0 then
    raise exception 'No se puede borrar «%»: tiene %. Quitalos primero, o jubilá la fase en su lugar: deja de ofrecerse y no toca lo configurado.',
      v_old.name,
      concat_ws(' y ',
        case when v_transition_count > 0
          then format('%s transición(es)', v_transition_count) end,
        case when v_requirement_count > 0
          then format('%s requisito(s)', v_requirement_count) end)
      using errcode = '23514';
  end if;

  select coalesce(jsonb_agg(r.name order by r.name), '[]'::jsonb)
    into v_extra_roles
    from public.part_state_allowed_roles g
    join public.roles r on r.id = g.role_id
   where g.state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer. Los
  -- roles concedidos se van en cascada y quedan acá, por nombre.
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
       'extra_roles', v_extra_roles));

  delete from public.part_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_part_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_state"("p_id" "uuid") IS 'Borra de verdad una part_states y audita state_deleted. Rechaza con 23514 y un mensaje legible si es la fase inicial o si tiene transiciones o requisitos (las FK son RESTRICT: se cuenta y se avisa en vez de llevarse la configuración en cascada — divergencia deliberada de delete_vehicle_state, ver docs/DECISIONES.md B2a). Los roles concedidos (part_state_allowed_roles) se van en cascada y quedan por nombre en la auditoría. Cuando nazca part_items (B3) suma «ítems en la fase» e historial antes del chequeo de la inicial. FOR UPDATE antes de chequear nada. Gate: flows.parts.write.';

-- -----------------------------------------------------------------------------
-- 5. RPC de transiciones
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."add_part_state_transition"(
  "p_from_state_id" "uuid",
  "p_to_state_id" "uuid"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_from_name text;
  v_to_name   text;
  v_id        uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  select name into v_from_name from public.part_states where id = p_from_state_id;
  if not found then
    raise exception 'El estado de origen % no existe.', p_from_state_id
      using errcode = '23503';
  end if;

  select name into v_to_name from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'El estado de destino % no existe.', p_to_state_id
      using errcode = '23503';
  end if;

  if p_from_state_id = p_to_state_id then
    raise exception 'Una fase no puede pasar a sí misma: «%».', v_from_name
      using errcode = '23514';
  end if;

  begin
    insert into public.part_state_transitions (from_state_id, to_state_id, created_by)
    values (p_from_state_id, p_to_state_id, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'La transición «% → %» ya existe.', v_from_name, v_to_name
      using errcode = '23505';
  end;

  -- from_name/to_name van en el jsonb porque /actividad no hace joins; `name`
  -- es la clave que summarize() busca para resumir la fila en el listado.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('transition_created', auth.uid(), 'part_state_transitions', v_id,
     jsonb_build_object(
       'name', v_from_name || ' → ' || v_to_name,
       'from_state_id', p_from_state_id,
       'to_state_id', p_to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_part_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_part_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") IS 'Crea una part_state_transitions y audita transition_created con los nombres de las dos fases. Fase inexistente 23503; origen = destino 23514; duplicada 23505, las tres con mensaje legible. Gemela de add_vehicle_state_transition. Gate: flows.parts.write.';

CREATE OR REPLACE FUNCTION "public"."remove_part_state_transition"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old       record;
  v_from_name text;
  v_to_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_transitions where id = p_id;
  if not found then
    raise exception 'La transición % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_from_name from public.part_states where id = v_old.from_state_id;
  select name into v_to_name   from public.part_states where id = v_old.to_state_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('transition_deleted', auth.uid(), 'part_state_transitions', p_id,
     jsonb_build_object(
       'name', coalesce(v_from_name, '?') || ' → ' || coalesce(v_to_name, '?'),
       'from_state_id', v_old.from_state_id,
       'to_state_id', v_old.to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  delete from public.part_state_transitions where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_part_state_transition"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_part_state_transition"("p_id" "uuid") IS 'Borra una part_state_transitions y audita transition_deleted (antes del delete, con los nombres). Inexistente 23503. Gemela de remove_vehicle_state_transition. Gate: flows.parts.write.';

-- -----------------------------------------------------------------------------
-- 6. RPC de requisitos
-- -----------------------------------------------------------------------------
-- Gemelas de add_state_requirement / set_state_requirement_blocking /
-- set_state_requirement_shape / remove_state_requirement (A5a/A6). Un requisito
-- de DATO no se puede crear hoy: el catálogo está vacío y sale 23514, igual que
-- el trigger.

CREATE OR REPLACE FUNCTION "public"."add_part_state_requirement"(
  "p_state_id" "uuid",
  "p_kind" "text" DEFAULT 'document'::"text",
  "p_document_type_id" "uuid" DEFAULT NULL::"uuid",
  "p_field_key" "text" DEFAULT NULL::"text",
  "p_is_blocking" boolean DEFAULT false,
  "p_notes" "text" DEFAULT NULL::"text",
  "p_min_files" integer DEFAULT 1,
  "p_max_files" integer DEFAULT NULL::integer,
  "p_allowed_mime_types" "text"[] DEFAULT NULL::"text"[]
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;  -- nombre de documento O etiqueta de dato, según kind
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_doc_id     uuid;
  v_field_key  text;
  v_min_files  integer := coalesce(p_min_files, 1);
  v_max_files  integer := p_max_files;
  v_mimes      text[]  := p_allowed_mime_types;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  select name into v_state_name from public.part_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.part_document_types where id = v_doc_id;
    if not found then
      raise exception 'El tipo de documento % no existe.', v_doc_id
        using errcode = '23503';
    end if;

    if v_min_files < 1 then
      raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
    end if;
    if v_max_files is not null and v_max_files < v_min_files then
      raise exception 'El máximo no puede ser menor que el mínimo.'
        using errcode = '23514';
    end if;
    if v_mimes is not null and cardinality(v_mimes) = 0 then
      raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
        using errcode = '23514';
    end if;

    -- Un mismo tipo dos veces en la misma fase rompería el medidor
    -- aprobados/esperados.
    if exists (select 1 from public.part_state_requirements
                where state_id = p_state_id and document_type_id = v_doc_id) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;
  else
    v_doc_id    := null;
    v_field_key := p_field_key;

    if v_field_key is null then
      raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
    end if;

    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo de repuestos.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.part_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.part_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'part_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'document_type_id', v_doc_id,
       'document_type_name', case when p_kind = 'document' then v_doc_name end,
       'field_key', v_field_key,
       'field_label', case when p_kind = 'field' then v_doc_name end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes,
       'min_files', v_min_files, 'max_files', v_max_files,
       'allowed_mime_types', v_mimes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_part_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_part_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) IS 'Agrega un part_state_requirements de documento (contra part_document_types) o de dato (contra _part_state_requirement_fields(), hoy vacío: 23514) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. Gemela de add_state_requirement. Gate: flows.parts.write.';

CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_blocking"(
  "p_id" "uuid",
  "p_is_blocking" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.part_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_old.field_key;
  else
    select name into v_doc_name from public.part_document_types where id = v_old.document_type_id;
  end if;

  update public.part_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'part_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', p_is_blocking));
end;
$$;

ALTER FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea part_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento o dato, nunca NULL). Sin cambio real no escribe ni audita. Inexistente 23503. Gemela de set_state_requirement_blocking. Gate: flows.parts.write.';

CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_shape"(
  "p_id" "uuid",
  "p_min_files" integer,
  "p_max_files" integer DEFAULT NULL::integer,
  "p_allowed_mime_types" "text"[] DEFAULT NULL::"text"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
  v_min_files  integer := coalesce(p_min_files, 1);
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.kind <> 'document' then
    raise exception 'Este requisito pide un dato, no un documento: no tiene cantidad ni formato para editar.'
      using errcode = '22023';
  end if;

  if v_min_files < 1 then
    raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
  end if;
  if p_max_files is not null and p_max_files < v_min_files then
    raise exception 'El máximo no puede ser menor que el mínimo.' using errcode = '23514';
  end if;
  if p_allowed_mime_types is not null and cardinality(p_allowed_mime_types) = 0 then
    raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
      using errcode = '23514';
  end if;

  if v_old.min_files = v_min_files
     and v_old.max_files is not distinct from p_max_files
     and v_old.allowed_mime_types is not distinct from p_allowed_mime_types then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.part_states where id = v_old.state_id;
  select name into v_doc_name   from public.part_document_types where id = v_old.document_type_id;

  update public.part_state_requirements
     set min_files = v_min_files,
         max_files = p_max_files,
         allowed_mime_types = p_allowed_mime_types
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'part_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),
       'min_files', v_old.min_files, 'max_files', v_old.max_files,
       'allowed_mime_types', v_old.allowed_mime_types),
     jsonb_build_object(
       'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),
       'min_files', v_min_files, 'max_files', p_max_files,
       'allowed_mime_types', p_allowed_mime_types));
end;
$$;

ALTER FUNCTION "public"."set_part_state_requirement_shape"("uuid", integer, integer, "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_part_state_requirement_shape"("uuid", integer, integer, "text"[]) IS 'Reemplaza min_files/max_files/allowed_mime_types de un requisito kind = document ya creado y audita state_requirement_updated. Reemplazo completo, no patch: NULL es un valor real para max_files y formatos. Un requisito de dato 22023; min < 1, max < min, lista vacía 23514. No afecta a lo que ya entró a la fase: se evalúa sólo al entrar. Gemela de set_state_requirement_shape. Gate: flows.parts.write.';

CREATE OR REPLACE FUNCTION "public"."remove_part_state_requirement"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_state_name from public.part_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_old.field_key;
  else
    select name into v_doc_name from public.part_document_types where id = v_old.document_type_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'part_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.part_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") IS 'Borra un part_state_requirements y audita state_requirement_deleted con un nombre legible (documento o dato, nunca NULL). El insert de auditoría va ANTES del delete. Inexistente 23503. Gemela de remove_state_requirement. Gate: flows.parts.write.';

-- -----------------------------------------------------------------------------
-- 7. set_part_state_allowed_roles(): la concesión por fase
-- -----------------------------------------------------------------------------
-- Gemela de set_vehicle_state_allowed_roles (A7a): reemplazo completo del
-- conjunto, dominancia (§4.5 del diseño RBAC) sobre lo que CAMBIA — dar y
-- quitar tienen mensaje propio, con las claves que faltan —, idempotente.
-- Diferencia: acepta cualquier rol, también los de sistema (§4.3).

CREATE OR REPLACE FUNCTION "public"."set_part_state_allowed_roles"(
  "p_state_id" "uuid",
  "p_role_ids" "uuid"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state     public.part_states;
  v_new       uuid[];
  v_old       uuid[];
  v_role      public.roles;
  v_missing   uuid;
  v_old_names jsonb;
  v_new_names jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_state from public.part_states where id = p_state_id for update;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select coalesce(array_agg(distinct r order by r), array[]::uuid[])
    into v_new
    from unnest(coalesce(p_role_ids, array[]::uuid[])) r
   where r is not null;

  select r into v_missing
    from unnest(v_new) r
   where not exists (select 1 from public.roles x where x.id = r)
   limit 1;
  if v_missing is not null then
    raise exception 'El rol % no existe.', v_missing using errcode = '23503';
  end if;

  select coalesce(array_agg(g.role_id order by g.role_id), array[]::uuid[])
    into v_old
    from public.part_state_allowed_roles g
   where g.state_id = p_state_id;

  if v_old @> v_new and v_new @> v_old then
    return;  -- idempotente: nada cambia, nada se audita
  end if;

  -- Dominancia (§4.5 del diseño RBAC) sobre lo que cambia, ANTES de escribir.
  for v_role in
    select * from public.roles x
     where x.id = any(v_new) and not x.id = any(v_old)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés darle a «%» poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_state.name,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  for v_role in
    select * from public.roles x
     where x.id = any(v_old) and not x.id = any(v_new)
     order by x.name
  loop
    if not public.rbac_role_is_dominated_by_me(v_role.id) then
      raise exception 'No podés quitarle a «%» el poder de avance en «%»: ese rol tiene permisos que vos no tenés (%).',
        v_role.name, v_state.name,
        array_to_string(public.rbac_permissions_i_lack(
          (select array_agg(rp.permission_key) from public.role_permissions rp where rp.role_id = v_role.id)), ', ')
        using errcode = '42501',
              hint = 'Regla de dominancia (§4.5 del diseño RBAC): sólo se le da o se le quita poder de avance a un rol cuyos permisos estén contenidos en los tuyos. La base la aplica igual si se llama la RPC por fuera de la pantalla.';
    end if;
  end loop;

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_old_names from public.roles x where x.id = any(v_old);

  delete from public.part_state_allowed_roles g
   where g.state_id = p_state_id and not g.role_id = any(v_new);

  insert into public.part_state_allowed_roles (state_id, role_id, created_by)
  select p_state_id, r, auth.uid()
    from unnest(v_new) r
   where not r = any(v_old);

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_new_names from public.roles x where x.id = any(v_new);

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('state_updated', auth.uid(), 'part_states', p_state_id,
          jsonb_build_object('name', v_state.name, 'extra_roles', v_old_names),
          jsonb_build_object('name', v_state.name, 'extra_roles', v_new_names));
end;
$$;

ALTER FUNCTION "public"."set_part_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_part_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) IS 'Reemplaza COMPLETO el conjunto de roles que pueden mover un ítem de repuesto hasta esta fase (§4.3): sin filas, cualquiera con parts.item.advance; con filas, además uno de esos roles. Cualquier rol, también los de sistema. Dominancia (rbac_role_is_dominated_by_me) sobre cada rol que se agrega o se quita: 42501 con las claves que faltan, sin escribir nada. Rol inexistente 23503. Idempotente: sin cambios no escribe ni audita; con cambios audita state_updated (target_table part_states) con extra_roles por nombre. Única puerta de escritura de la tabla. Gemela de set_vehicle_state_allowed_roles. Gate: flows.parts.write.';

-- -----------------------------------------------------------------------------
-- 8. Grants de las RPC públicas
-- -----------------------------------------------------------------------------
-- REVOKE … FROM PUBLIC no alcanza: pg_default_acl le deja EXECUTE a anon. El
-- REVOKE a anon es explícito, y va ANTES de los GRANT que sí queremos.
DO $$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'public.create_part_state(text, text, text, boolean, boolean, integer)',
    'public.update_part_state(uuid, jsonb, timestamp with time zone)',
    'public.reorder_part_states(uuid[], timestamp with time zone)',
    'public.delete_part_state(uuid)',
    'public.add_part_state_transition(uuid, uuid)',
    'public.remove_part_state_transition(uuid)',
    'public.add_part_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[])',
    'public.set_part_state_requirement_blocking(uuid, boolean)',
    'public.set_part_state_requirement_shape(uuid, integer, integer, text[])',
    'public.remove_part_state_requirement(uuid)',
    'public.set_part_state_allowed_roles(uuid, uuid[])'
  ] loop
    execute format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    execute format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
    execute format('GRANT ALL ON FUNCTION %s TO authenticated', v_sig);
    execute format('GRANT ALL ON FUNCTION %s TO service_role', v_sig);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. rbac_delete_role(): precuenta también las concesiones de repuestos
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002110000 (A7a) con UN bloque nuevo después del de las
-- concesiones del flujo de vehículos. part_state_allowed_roles.role_id es ON
-- DELETE RESTRICT: sin este bloque, borrar un rol concedido en una fase de
-- repuestos saldría con el 23503 crudo de la FK, que no dice dónde está
-- concedido ni qué hacer — justo lo que A7a cerró para el otro flujo.

CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old         record;
  v_keys        text[];
  v_users       bigint;
  v_grants      text;
  v_part_grants text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_old from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  if v_old."is_system" then
    raise exception
      'El rol de sistema "%" no se puede borrar (§4.3): 11 funciones de fan-out de notificaciones nombran su key literalmente y dejarían de notificar en silencio.',
      v_old."key"
      using hint = 'Sí se le pueden quitar permisos y cambiar el nombre visible.';
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('borrar el rol "%s"', v_old."name"));

  select count(*) into v_users from public.user_roles ur where ur."role_id" = "p_role_id";
  if v_users > 0 then
    raise exception
      'El rol "%" está asignado a % persona(s): quitáselo a todas antes de borrarlo.',
      v_old."name", v_users
      using hint = 'user_roles.role_id es ON DELETE RESTRICT a propósito: borrar un rol asignado dejaría gente sin las capacidades que hoy usa, sin aviso.';
  end if;

  -- A7 (docs/repuestos-y-flujos.md §4.2): las dos tablas puente del flujo de
  -- vehículos también son ON DELETE RESTRICT. Se nombra cada fase y
  -- transición para que el mensaje diga dónde quitarlo.
  select string_agg(s.lugar, ', ' order by s.lugar)
    into v_grants
    from (
      select vs."name" as lugar
        from public.vehicle_state_allowed_roles g
        join public.vehicle_states vs on vs."id" = g."state_id"
       where g."role_id" = "p_role_id"
      union all
      select fs."name" || ' → ' || ts."name"
        from public.vehicle_state_transition_allowed_roles g
        join public.vehicle_state_transitions t on t."id" = g."transition_id"
        join public.vehicle_states fs on fs."id" = t."from_state_id"
        join public.vehicle_states ts on ts."id" = t."to_state_id"
       where g."role_id" = "p_role_id"
    ) s;
  if v_grants is not null then
    raise exception
      'El rol "%" puede mover vehículos en el flujo (%): quitale esas concesiones antes de borrarlo.',
      v_old."name", v_grants
      using hint = 'vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles referencian el rol con ON DELETE RESTRICT a propósito: borrarlo le quitaría en silencio a quien lo tiene el poder de avance que hoy usa.';
  end if;

  -- B2a (docs/repuestos-y-flujos.md §4.3): lo mismo para el flujo de
  -- repuestos, que concede por fase y no tiene tabla de transiciones.
  select string_agg(ps."name", ', ' order by ps."name")
    into v_part_grants
    from public.part_state_allowed_roles g
    join public.part_states ps on ps."id" = g."state_id"
   where g."role_id" = "p_role_id";
  if v_part_grants is not null then
    raise exception
      'El rol "%" puede mover repuestos en el flujo (%): quitale esas concesiones antes de borrarlo.',
      v_old."name", v_part_grants
      using hint = 'part_state_allowed_roles referencia el rol con ON DELETE RESTRICT a propósito: borrarlo le quitaría en silencio a quien lo tiene el poder de avance que hoy usa.';
  end if;

  -- old_data lleva el rol ENTERO más su lista de permisos: es lo que hace
  -- reconstruible la operación desde audit_logs (§9.4 ③).
  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data")
  values ('role_deleted', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_old."key", 'name', v_old."name",
                             'description', v_old."description", 'color', v_old."color",
                             'sort_order', v_old."sort_order", 'is_system', v_old."is_system",
                             'permissions', to_jsonb(v_keys)));

  delete from public.roles r where r."id" = "p_role_id";
end;
$$;

ALTER FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") IS 'Borra un rol aditivo. Gate: rbac.role.write. Dominancia (§4.5) + no is_system + sin usuarios asignados + sin concesiones en el flujo de vehículos ni en el de repuestos.

Los roles de sistema no se borran (§4.3): 11 funciones de fan-out nombran sus literales y borrarlos deja de notificar EN SILENCIO. rbac_roles_guard() lo impide igual; acá se anticipa con el motivo.

Un rol asignado no se borra (user_roles.role_id es ON DELETE RESTRICT): se cuenta antes para decir a cuántas personas, en vez de dejar salir un 23503 sin contexto. Lo mismo, desde A7 (docs/repuestos-y-flujos.md §4.2), con las concesiones de vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles, y desde B2a con las de part_state_allowed_roles: el mensaje nombra cada fase (y transición, en vehículos) donde está concedido. Sus role_permissions sí se van por cascada.

Audita role_deleted con el rol completo y su lista de permisos: es lo que hace reconstruible el estado anterior (§9.4 ③).';

-- (El ACL de rbac_delete_role no cambia: CREATE OR REPLACE conserva los grants.)

-- -----------------------------------------------------------------------------
-- 10. La clave flows.parts.write y el guardián
-- -----------------------------------------------------------------------------

-- enforced_at dice lo que HOY hace cumplir la clave (§5.4). part_state_allowed_roles
-- no lleva política de escritura: sólo la función.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES (
  'flows.parts.write', 'flows', 'parts', 'write',
  'Configurar el flujo de repuestos',
  'Definir qué documentos o datos bloquean cada fase del flujo de repuestos, y administrar las fases mismas (crear, renombrar, reordenar, jubilar, borrar), sus transiciones y qué roles pueden mover un repuesto hasta cada una. Agrupada en el módulo «Flujos» junto con "Configurar el flujo de vehículos" (logistics.state_config.write): las dos gobiernan /configuracion/flujos, una pestaña cada una.',
  'rls:part_states(insert,update,delete), rls:part_state_transitions(insert,delete), rls:part_state_requirements(insert,update,delete), fn:create_part_state, fn:update_part_state, fn:reorder_part_states, fn:delete_part_state, fn:add_part_state_transition, fn:remove_part_state_transition, fn:add_part_state_requirement, fn:set_part_state_requirement_blocking, fn:set_part_state_requirement_shape, fn:remove_part_state_requirement, fn:set_part_state_allowed_roles',
  75
)
ON CONFLICT ("key") DO NOTHING;

-- La descripción de la clave de vehículos (A1) la anunciaba como «aún sin nacer».
UPDATE "public"."permissions"
   SET "description" = replace("description", '(flows.parts.write, aún sin nacer)', '(flows.parts.write)')
 WHERE "key" = 'logistics.state_config.write';

-- Concesión por roles.key (sin UUIDs literales), como 20260912110000 y B1.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'flows.parts.write'),
  ('admin', 'flows.parts.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

-- ── Guardián: rbac_guard_permission_admin_exists() ──────────────────────────
-- Cuerpo de 20261001100000 con 'flows.parts.write' en v_protected_keys.
CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_missing         text[];
  v_protected_keys  text[] := array['logistics.state_config.write', 'flows.parts.write'];
  v_orphaned_keys   text[];
begin
  -- (1) Refuerzo sobre el rol de sistema `owner`. Sin cambios.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_missing
    from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
   where exists (select 1 from public.roles r where r."key" = 'owner' and r."is_system")
     and not exists (
       select 1
         from public.role_permissions rp
         join public.roles r on r."id" = rp."role_id"
        where r."key" = 'owner' and r."is_system" and rp."permission_key" = k);

  if array_length(v_missing, 1) is not null then
    raise exception
      'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
      array_to_string(v_missing, ', ')
      using errcode = '23514',
            hint = 'Si de verdad hace falta cambiarlo, se hace en una migración con el trigger rbac_guard_permission_admin_role_permissions deshabilitado, y se documenta por qué.';
  end if;

  -- (2) Refuerzo sobre el ARREGLO de claves protegidas (§9.1, extendido en
  -- 20260912110000/20260912120000 para logistics.state_config.write sola;
  -- generalizado en 20261001100000; desde 20261002140000 (B2a) también
  -- flows.parts.write — sumarla fue agregar un literal a v_protected_keys).
  -- ABSOLUTO, como (1) — nunca se salta por el GUC de transición de (3) —:
  -- §9.4 es exclusivamente sobre el lockout de rbac.*, se repara reasignando
  -- el ROL owner vía user_roles, nunca toca role_permissions, así que no
  -- necesita (ni puede pedir) pasar por acá.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_orphaned_keys
    from unnest(v_protected_keys) k
   where not exists (
     select 1 from public.role_permissions where permission_key = k);

  if array_length(v_orphaned_keys, 1) is not null then
    raise exception
      'Esta operación dejaría a todos los roles sin: % (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.',
      array_to_string(v_orphaned_keys, ', ')
      using errcode = '23514',
            hint = 'Dejá cada clave listada en al menos un rol antes de confirmar este cambio.';
  end if;

  -- (3) El invariante propiamente dicho, en su forma de TRANSICIÓN. Sin cambios.
  if coalesce(current_setting('rbac.admin_before', true), '1') = '0' then
    return null;
  end if;

  if public.rbac_permission_admin_count() = 0 then
    raise exception
      'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1).'
      using errcode = '23514',
            hint = 'Hace falta al menos un perfil no bloqueado que posea rbac.role.write Y rbac.user_role.write. Si el sistema ya quedó así, la salida está en docs/rbac/00-diseno-rbac.md §9.4 y requiere acceso de service_role o a la consola de Supabase.';
  end if;

  return null;
end;
$$;

-- ── Guardián: el chequeo amable de rbac_set_role_permissions() ──────────────
-- Cuerpo de 20261001100000 con 'flows.parts.write' en v_protected_keys.
CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role           record;
  v_before         text[];
  v_after          text[];
  v_unknown        text[];
  v_added          text[];
  v_removed        text[];
  v_missing        text[];
  v_protected_keys text[] := array['logistics.state_config.write', 'flows.parts.write'];
  v_orphaned_keys  text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_after
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_before
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_after) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo es fijo por código (§4.6): se siembra por migración y la UI lo muestra en modo lectura.';
  end if;

  -- Las DOS condiciones de §4.5, en el orden en que ayudan a entender el error.
  perform public.rbac_assert_dominates_keys(
    v_before, format('modificar los permisos del rol "%s"', v_role."name"));
  perform public.rbac_assert_dominates_keys(
    v_after, format('dejar al rol "%s" con esos permisos', v_role."name"));

  -- Refuerzo de §9.1 sobre el rol owner, anticipado.
  if v_role."key" = 'owner' and v_role."is_system" then
    select coalesce(array_agg(k order by k), array[]::text[]) into v_missing
      from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
     where k <> all (v_after);

    if array_length(v_missing, 1) is not null then
      raise exception
        'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
        array_to_string(v_missing, ', ')
        using errcode = '23514';
    end if;
  end if;

  -- Refuerzo de §9.1 sobre el ARREGLO de claves protegidas: análogo al de
  -- owner de arriba, pero sin atarlo a un rol fijo. Generalizado en
  -- 20261001100000 (antes solo cubría logistics.state_config.write); desde
  -- 20261002140000 (B2a) también flows.parts.write. La dominancia de §4.5
  -- exige que quien otorga un permiso ya lo tenga, así que perderlo de TODOS
  -- los roles lo volvería irrecuperable por la app (mismo mecanismo que
  -- rbac.*, de alcance menor). Mensaje amigable acá; el CONSTRAINT TRIGGER
  -- reafirma lo mismo al COMMIT si esto se saltea por otro camino.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_orphaned_keys
    from unnest(v_protected_keys) k
   where k = any (v_before)
     and not (k = any (v_after))
     and not exists (
       select 1 from public.role_permissions rp
        where rp."role_id" <> "p_role_id"
          and rp."permission_key" = k);

  if array_length(v_orphaned_keys, 1) is not null then
    raise exception
      'Esta operación dejaría a todos los roles sin: % (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.',
      array_to_string(v_orphaned_keys, ', ')
      using errcode = '23514',
            hint = 'Dejá cada clave listada en al menos un rol (owner o admin) antes de confirmar este cambio.';
  end if;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_added
    from unnest(v_after) k where k <> all (v_before);
  select coalesce(array_agg(k order by k), array[]::text[]) into v_removed
    from unnest(v_before) k where k <> all (v_after);

  if array_length(v_added, 1) is null and array_length(v_removed, 1) is null then
    return;  -- idempotente: nada que hacer, nada que auditar.
  end if;

  delete from public.role_permissions rp
   where rp."role_id" = "p_role_id" and rp."permission_key" <> all (v_after);

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select "p_role_id", k, auth.uid() from unnest(v_added) k;

  -- El mensaje útil de §9.2.1 antes del error de constraint. p_self = false:
  -- vaciar un rol no es "quitarme algo a mí", aunque el efecto me alcance.
  perform public.rbac_assert_permission_admin_remains(false);

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_permissions_changed', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_before)),
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_after),
                             'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)));
end;
$$;

-- (Los ACL de las dos funciones del guardián no cambian: CREATE OR REPLACE
-- conserva los grants.)

COMMIT;
