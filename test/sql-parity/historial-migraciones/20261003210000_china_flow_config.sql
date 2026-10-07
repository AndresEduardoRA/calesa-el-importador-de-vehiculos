-- =============================================================================
-- 20261003210000 — C1: el flujo China, su base y su clave
-- -----------------------------------------------------------------------------
-- C1 de docs/flujos-por-origen.md (§1.1, §3.2, §6.3, §6.6, §7.1, §10, §12). Es el
-- gemelo de B2a (20261002140000, el flujo de Repuestos) para el tercer flujo: las
-- fases de China y todo lo que hace falta para armarlas desde
-- /configuracion/flujos. NO hay todavía unidades que las recorran: `china_units`
-- nace en C2.
--
-- QUÉ ENTRA
--   1. Cuatro tablas, SIN NINGUNA FILA (las fases, las transiciones y lo que pide
--      cada una las carga el dueño desde la UI; §10.1):
--        china_unit_states              las fases del flujo China
--        china_unit_state_transitions   sus transiciones (sin lista de roles propia)
--        china_unit_state_requirements  qué pide cada fase para entrar: un DATO o una
--                                       ESPERA a una fase de Repuestos (§3.2)
--        china_unit_state_allowed_roles roles que pueden mover una unidad HASTA una fase
--   2. Doce RPC con la MISMA firma que sus gemelas de Repuestos (y de USA, las once
--      de configuración): create / update / reorder / delete_china_unit_state,
--      add / remove_china_unit_state_transition, add / remove_china_unit_state_requirement,
--      set_china_unit_state_requirement_blocking / _shape y
--      set_china_unit_state_allowed_roles; más add_china_unit_state_wait.
--   3. El catálogo de campos evaluables (`unit.*`), VACÍO: lo llena C2 con su evaluador,
--      como B2a y B3b hicieron con `item.*`.
--   4. La clave flows.china.write (módulo «Flujos»), concedida a owner y admin por
--      roles.key (decisión #5 de §14: el asesor, ninguna), y agregada al ARREGLO de
--      claves protegidas del guardián, en sus dos lugares.
--   5. rbac_delete_role cuenta también las concesiones de China, y delete_part_state
--      cuenta las fases de China que esperan a la fase que se borra.
--
-- DECISIÓN — UN REQUISITO DE DOCUMENTO NO EXISTE EN CHINA HASTA C5. El plan de C1 dice
-- «requisitos de dato y de espera desde el primer día; de documento no»: el tipo
-- «documento» necesita el catálogo china_document_types y los documentos de la unidad,
-- que nacen en C5. Así que la tabla de requisitos nace SIN las columnas de documento
-- (document_type_id, cantidad y formatos) y su CHECK de `kind` admite sólo `field` y
-- `wait`; C5 agrega las columnas y amplía el CHECK, aditivamente. Pedir un documento
-- por add_china_unit_state_requirement se rechaza con 22023 y un mensaje que dice por
-- qué y qué se puede pedir en su lugar (un DATO o una ESPERA). §7.1 describe la tabla
-- «con los tres tipos» porque habla del estado final; el plan de este paso manda.
--
-- DECISIÓN — UN REQUISITO DE DATO TAMPOCO SE PUEDE CARGAR TODAVÍA, y es a propósito: el
-- catálogo `unit.*` nace vacío (§12), así que el trigger de forma y la RPC rechazan con
-- 23514 todo `field_key`. Cargar «el contenedor es obligatorio» antes de que algo lo
-- evalúe sería empezar a frenar unidades de golpe el día que C2 llegue. La ESPERA sí
-- funciona desde hoy, igual que en E1: se guarda, se nombra en la bitácora y nadie la
-- evalúa todavía (no hay quien mueva una unidad).
--
-- DECISIÓN — BORRAR UNA FASE CASCADEA, COMO EN USA Y EN REPUESTOS. Las FK hacia
-- china_unit_states son CASCADE (transiciones y requisitos propios, concesiones de
-- rol); delete_china_unit_state cuenta lo que se va y lo deja en la fila de
-- auditoría. La única FK que RESTRICT-ea es la espera, que es configuración del OTRO
-- flujo (§3.2): china_unit_state_requirements.wait_part_state_id → part_states. Por eso
-- delete_part_state cuenta las fases de China que la esperan y lo dice, en vez de
-- dejar salir el 23503 crudo. Cuando nazca china_units (C2), delete_china_unit_state
-- suma «unidades en la fase» y «unidades con esta fase en su historial» ANTES del
-- chequeo de la inicial.
--
-- DECISIÓN — LA ESCRITURA DE LAS CONCESIONES ES SÓLO POR RPC y las transiciones son sólo
-- alta y baja: como en Repuestos (B2a), por la misma razón (dominancia de §4.5 del
-- diseño RBAC; no hay nada que editar en una transición).
--
-- NO HAY VALOR NUEVO DE log_action. Las RPC auditan con los verbos de siempre
-- (state_created/updated/deleted, state_order_updated, transition_*,
-- state_requirement_*) y se distinguen por audit_logs.target_table
-- (china_unit_states, china_unit_state_transitions, china_unit_state_requirements),
-- como B2a. getFlujosAudit('china') acota por esas tablas.
--
-- ES ADITIVA SOBRE LO QUE YA CORRE (§10.3), y lo que toca de lo existente es sólo
-- inserciones sobre el cuerpo vigente: delete_part_state (un bloque), rbac_delete_role
-- (un bloque) y los dos guardianes (un literal en el arreglo). Nada de eso está en
-- producción salvo rbac_delete_role y el guardián, que también reciben sólo
-- inserciones. `china-flow-bodies.test.ts` lo fija línea por línea. La sección
-- `state_transition` de rbac-smoke queda idéntica: los tres roles de sistema se
-- comportan igual con las tablas nuevas vacías.
--
-- LECCIONES DE LOS PASOS ANTERIORES QUE ESTA MIGRACIÓN APLICA
--   · Toda tabla y función nueva lleva REVOKE estático a anon con firma completa
--     (20261002160000); un CREATE OR REPLACE repite el suyo.
--   · Toda política lleva TO authenticated, nunca el PUBLIC implícito.
--   · Un conflicto de edición se levanta con PT409, nunca 40001.
--   · Las funciones nuevas no nombran tablas de la papelera en su cuerpo.
--
-- REVERSIÓN: DROP de las cuatro tablas y de las funciones nuevas; DELETE de la clave;
-- delete_part_state, rbac_delete_role y los dos guardianes vuelven a 20261003190000 /
-- 20261002140000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

-- ── china_unit_states ────────────────────────────────────────────────────────
-- Sólo lo que el flujo China usa hoy: nombre y aspecto, orden, inicial/final y
-- jubilada. `counts_as_parts_arrival` (C6) y `stale_after_days` (D1) llegan con su
-- paso, como columnas aditivas.
CREATE TABLE "public"."china_unit_states" (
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
    CONSTRAINT "china_unit_states_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_unit_states_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."china_unit_states" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_states" IS 'Fases del flujo China (§1.1 de docs/flujos-por-origen.md): las recorre cada unidad China vendida (china_units, desde C2). Tabla propia, gemela de part_states: no es una columna de vehicle_states. El dueño las carga desde /configuracion/flujos; ninguna migración inserta filas. Escritura: RPC *_china_unit_state* y RLS por flows.china.write.';

-- Nombre único sin distinguir mayúsculas ni espacios, como part_states.
CREATE UNIQUE INDEX "china_unit_states_name_key" ON "public"."china_unit_states" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."china_unit_states"
    ADD CONSTRAINT "china_unit_states_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_unit_states"
    ADD CONSTRAINT "china_unit_states_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_china_unit_states_upd" BEFORE UPDATE ON "public"."china_unit_states" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── china_unit_state_transitions ─────────────────────────────────────────────
CREATE TABLE "public"."china_unit_state_transitions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_state_id" "uuid" NOT NULL,
    "to_state_id" "uuid" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_unit_state_transitions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_unit_state_transitions_no_self_loop" CHECK (("from_state_id" <> "to_state_id")),
    CONSTRAINT "china_unit_state_transitions_from_state_id_to_state_id_key" UNIQUE ("from_state_id", "to_state_id")
);

ALTER TABLE "public"."china_unit_state_transitions" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_state_transitions" IS 'Transiciones permitidas entre fases del flujo China. Sin lista de roles propia (§6.3): la regla de quién mueve vive en la fase (china_unit_state_allowed_roles). FK CASCADE hacia las fases, como part_state_transitions: delete_china_unit_state las cuenta, las deja en la auditoría y se las lleva.';

-- El UNIQUE cubre from_state_id; falta el lado de destino para «qué entra acá».
CREATE INDEX "china_unit_state_transitions_to_state_id_idx" ON "public"."china_unit_state_transitions" USING "btree" ("to_state_id");

ALTER TABLE "public"."china_unit_state_transitions"
    ADD CONSTRAINT "china_unit_state_transitions_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_unit_state_transitions"
    ADD CONSTRAINT "china_unit_state_transitions_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_unit_state_transitions"
    ADD CONSTRAINT "china_unit_state_transitions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- ── china_unit_state_requirements ────────────────────────────────────────────
-- Dato o espera, no documento (ver la cabecera: el documento llega con C5). Una espera
-- (`kind = 'wait'`, §3.2) nombra una fase de Repuestos: wait_part_state_id.
CREATE TABLE "public"."china_unit_state_requirements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "state_id" "uuid" NOT NULL,
    "kind" "text" DEFAULT 'field'::"text" NOT NULL,
    "field_key" "text",
    "wait_part_state_id" "uuid",
    "is_blocking" boolean DEFAULT true NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_unit_state_requirements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_unit_state_requirements_kind_check" CHECK (("kind" = ANY (ARRAY['field'::"text", 'wait'::"text"]))),
    CONSTRAINT "china_unit_state_requirements_field_key_check" CHECK ((("kind" = 'field'::"text") = ("field_key" IS NOT NULL))),
    CONSTRAINT "china_unit_state_requirements_wait_check" CHECK ((("kind" = 'wait'::"text") = ("wait_part_state_id" IS NOT NULL))),
    CONSTRAINT "china_unit_state_requirements_state_field_key_key" UNIQUE ("state_id", "field_key")
);

ALTER TABLE "public"."china_unit_state_requirements" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_state_requirements" IS 'Qué pide una fase del flujo China para ENTRAR: un dato cargado (kind = field, catálogo en _china_unit_state_requirement_fields(), vacío hasta C2) o una espera a una fase del flujo de Repuestos (kind = wait, §3.2). Los documentos llegan con C5 (columnas y CHECK de kind aditivos). FK CASCADE hacia la fase (se van con ella) y RESTRICT hacia part_states (la espera es configuración del otro flujo: delete_part_state cuenta y avisa). La validación del dato la hace el trigger trg_china_unit_state_requirements_shape_guard.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."kind" IS 'field: field_key manda (catálogo: _china_unit_state_requirement_fields(), hoy vacío hasta C2). wait: wait_part_state_id manda — una espera a una fase del flujo de Repuestos (docs/flujos-por-origen.md §3.2). Hasta C2 nadie la evalúa: se guarda, se nombra en la auditoría y todo lector la ignora. document llega con C5.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."wait_part_state_id" IS 'Sólo kind = wait: la fase de part_states que hay que esperar para entrar a esta fase. FK RESTRICT (la espera es configuración de otro flujo: no se borra la fase esperada, se jubila).';

ALTER TABLE "public"."china_unit_state_requirements"
    ADD CONSTRAINT "china_unit_state_requirements_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE CASCADE;

-- RESTRICT, no CASCADE: quien borra la fase esperada puede no tener la clave para tocar
-- el flujo China (§3.2). El mensaje legible lo da delete_part_state; la FK es la red.
ALTER TABLE "public"."china_unit_state_requirements"
    ADD CONSTRAINT "china_unit_state_requirements_wait_part_state_id_fkey" FOREIGN KEY ("wait_part_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."china_unit_state_requirements"
    ADD CONSTRAINT "china_unit_state_requirements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Una fase no espera dos veces a la misma fase. Parcial: las filas de dato (wait_part_state_id
-- nulo) no entran.
CREATE UNIQUE INDEX "china_unit_state_requirements_state_wait_key"
  ON "public"."china_unit_state_requirements" ("state_id", "wait_part_state_id")
  WHERE "wait_part_state_id" IS NOT NULL;

-- Para el conteo de delete_part_state y para el RESTRICT: «qué fases de China esperan a ésta».
CREATE INDEX "china_unit_state_requirements_wait_part_state_id_idx"
  ON "public"."china_unit_state_requirements" ("wait_part_state_id")
  WHERE "wait_part_state_id" IS NOT NULL;

-- ── china_unit_state_allowed_roles ───────────────────────────────────────────
CREATE TABLE "public"."china_unit_state_allowed_roles" (
    "state_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_unit_state_allowed_roles_pkey" PRIMARY KEY ("state_id", "role_id")
);

ALTER TABLE "public"."china_unit_state_allowed_roles" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_state_allowed_roles" IS 'Roles que pueden mover una unidad China HASTA esta fase (§6.3 de docs/flujos-por-origen.md). Sin filas = cualquiera que tenga china.unit.advance (C2); con filas = además hay que tener uno de esos roles. Cualquier rol, también los de sistema, y sin exención por rol. role_id ON DELETE RESTRICT: rbac_delete_role cuenta antes. Escritura sólo por set_china_unit_state_allowed_roles() (dominancia + auditoría): sin política de escritura a propósito.';

CREATE INDEX "china_unit_state_allowed_roles_role_id_idx" ON "public"."china_unit_state_allowed_roles" USING "btree" ("role_id");

ALTER TABLE "public"."china_unit_state_allowed_roles"
    ADD CONSTRAINT "china_unit_state_allowed_roles_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE CASCADE;

ALTER TABLE "public"."china_unit_state_allowed_roles"
    ADD CONSTRAINT "china_unit_state_allowed_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."china_unit_state_allowed_roles"
    ADD CONSTRAINT "china_unit_state_allowed_roles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios
-- -----------------------------------------------------------------------------
-- Lectura abierta a authenticated (la configuración del flujo no es secreta, como
-- vehicle_states y part_states; §7.3); escritura por flows.china.write en las tres tablas
-- de configuración, y por ninguna política en china_unit_state_allowed_roles.

ALTER TABLE "public"."china_unit_states" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_unit_state_transitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_unit_state_requirements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."china_unit_state_allowed_roles" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "china_unit_states: leer" ON "public"."china_unit_states" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "china_unit_states: insertar" ON "public"."china_unit_states" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_states: editar" ON "public"."china_unit_states" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.china.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_states: eliminar" ON "public"."china_unit_states" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_transitions: leer" ON "public"."china_unit_state_transitions" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "china_unit_state_transitions: insertar" ON "public"."china_unit_state_transitions" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_transitions: eliminar" ON "public"."china_unit_state_transitions" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_requirements: leer" ON "public"."china_unit_state_requirements" FOR SELECT TO "authenticated"
  USING (true);

CREATE POLICY "china_unit_state_requirements: insertar" ON "public"."china_unit_state_requirements" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_requirements: editar" ON "public"."china_unit_state_requirements" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.china.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_requirements: eliminar" ON "public"."china_unit_state_requirements" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('flows.china.write'::"text") ));

CREATE POLICY "china_unit_state_allowed_roles: leer" ON "public"."china_unit_state_allowed_roles" FOR SELECT TO "authenticated"
  USING (true);

-- El default-ACL de public le da privilegios a anon y a authenticated en toda tabla nueva
-- y REVOKE … FROM PUBLIC no lo alcanza: se revoca a las tres explícitamente y se da sólo lo
-- que cada tabla usa.
REVOKE ALL ON TABLE "public"."china_unit_states" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_states" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_states" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."china_unit_states" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_states" TO "service_role";

REVOKE ALL ON TABLE "public"."china_unit_state_transitions" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_state_transitions" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_state_transitions" FROM "authenticated";
GRANT SELECT, INSERT, DELETE ON TABLE "public"."china_unit_state_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_state_transitions" TO "service_role";

REVOKE ALL ON TABLE "public"."china_unit_state_requirements" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_state_requirements" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_state_requirements" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."china_unit_state_requirements" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_state_requirements" TO "service_role";

REVOKE ALL ON TABLE "public"."china_unit_state_allowed_roles" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_state_allowed_roles" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_state_allowed_roles" FROM "authenticated";
GRANT SELECT ON TABLE "public"."china_unit_state_allowed_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_state_allowed_roles" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Catálogo de campos evaluables (VACÍO) y trigger de forma
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."_china_unit_state_requirement_fields"()
RETURNS TABLE ("field_key" "text", "label" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT NULL::text AS field_key, NULL::text AS label WHERE false
$$;

ALTER FUNCTION "public"."_china_unit_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo China (las claves unit.*, §2.3), con su etiqueta. Misma forma que _part_state_requirement_fields() y espejo TS en CHINA_FLOW_FIELDS (configuracion/lib/flow-fields.ts). NACE VACÍO a propósito (docs/DECISIONES.md, C1): cada clave necesita su evaluador y éste necesita china_units, que nace en C2; con el catálogo vacío el trigger rechaza todo requisito de dato. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_state_requirement_fields"() TO "service_role";

CREATE OR REPLACE FUNCTION "public"."enforce_china_unit_state_requirement_shape"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._china_unit_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo China.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_china_unit_state_requirement_shape"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() IS 'Valida china_unit_state_requirements.field_key contra _china_unit_state_requirement_fields(). Que la fase esperada exista lo hace la FK; que kind = wait y wait_part_state_id vayan juntos, el CHECK. Es la única puerta que no se puede saltear: la política de escritura deja insertar directo. Sin cantidad ni formatos: no hay documentos hasta C5. docs/flujos-por-origen.md §3.2.';

REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() TO "service_role";

CREATE TRIGGER "trg_china_unit_state_requirements_shape_guard"
  BEFORE INSERT OR UPDATE ON "public"."china_unit_state_requirements"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_china_unit_state_requirement_shape"();

-- -----------------------------------------------------------------------------
-- 4. RPC de fases
-- -----------------------------------------------------------------------------
-- Gemelas de create/update/reorder/delete_part_state (que son gemelas de las de
-- vehículos). Mismos SQLSTATE y mismos mensajes, con «China» donde decía «repuestos».

-- ── Alta ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_china_unit_state(p_name text, p_color text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_is_initial boolean DEFAULT false, p_is_final boolean DEFAULT false, p_sort_order integer DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_name  text := nullif(btrim(coalesce(p_name, '')), '');
  v_color text := coalesce(nullif(btrim(coalesce(p_color, '')), ''), '#6b7280');
  v_desc  text := nullif(btrim(coalesce(p_description, '')), '');
  v_id    uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  begin
    insert into public.china_unit_states
      (name, color, description, is_initial, is_final, sort_order, created_by)
    values
      (v_name, v_color, v_desc, coalesce(p_is_initial, false),
       coalesce(p_is_final, false), coalesce(p_sort_order, 0), auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya existe una fase de China llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_created', auth.uid(), 'china_unit_states', v_id,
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

ALTER FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) IS 'Crea una china_unit_states y audita state_created (target_table china_unit_states). Vacío 23514; duplicado sin distinguir mayúsculas ni espacios 23505 con mensaje legible, también ante una carrera. Gemela de create_part_state. Gate: flows.china.write.';

-- ── Edición ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_china_unit_state(p_id uuid, p_patch jsonb, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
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
    from public.china_unit_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  -- PT409 (HTTP 409): dos escrituras concurrentes sobre la misma fila y la
  -- segunda perdió. NO es 40001: PostgREST reintenta toda transacción que
  -- termina en 40001 y, como un p_expected_* viejo no se resuelve solo, la
  -- petición quedaba colgada 60 s sin que el mensaje llegara.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = 'PT409';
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
    update public.china_unit_states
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
    raise exception 'Ya existe una fase de China llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'china_unit_states', p_id,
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

ALTER FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted los campos de negocio de china_unit_states (name, description, color, icon, is_initial, is_final, sort_order, is_active); ausencia = no tocar y null explícito limpia los anulables. Campo fuera de la lista 22023; duplicado 23505; p_expected_updated_at distinto del actual PT409 (bloqueo optimista, con la fila ya bloqueada). Audita state_updated con juegos completos de old_data/new_data. Gemela de update_part_state. Gate: flows.china.write.';

-- ── Reordenar ────────────────────────────────────────────────────────────────
-- Misma permutación de huecos que reorder_vehicle_states: ver su cabecera
-- (20260915140000) para el porqué de cada decisión.
CREATE OR REPLACE FUNCTION public.reorder_china_unit_states(p_ids uuid[], p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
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
     from public.china_unit_states
    where id = any(p_ids)
    order by id
      for update;

  select count(*), max(updated_at)
    into v_found, v_max_upd
    from public.china_unit_states
   where id = any(p_ids);

  if v_found <> v_count then
    select x into v_missing
      from unnest(p_ids) as x
     where not exists (
       select 1 from public.china_unit_states ps where ps.id = x
     )
     limit 1;
    raise exception 'La fase % no existe.', v_missing using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_max_upd is distinct from p_expected_updated_at then
    raise exception
      'El orden de las fases cambió en otra pestaña o por otra persona mientras lo reordenabas. Recargá para ver el orden actual.'
      using errcode = 'PT409';
  end if;

  select string_agg(name, ' · ' order by sort_order, id)
    into v_old_order
    from public.china_unit_states
   where id = any(p_ids);

  -- Permuta los sort_order que el conjunto ya ocupaba (no renumera).
  with destino as (
    select t.id, t.ord
      from unnest(p_ids) with ordinality as t(id, ord)
  ),
  huecos as (
    select sort_order,
           row_number() over (order by sort_order, id) as ord
      from public.china_unit_states
     where id = any(p_ids)
  )
  update public.china_unit_states ps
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
    join public.china_unit_states ps on ps.id = t.id;

  insert into public.audit_logs
    (action, actor_id, target_table, old_data, new_data)
  values
    ('state_order_updated', auth.uid(), 'china_unit_states',
     jsonb_build_object('order', v_old_order),
     jsonb_build_object('order', v_new_order));
end;
$$;

ALTER FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) IS 'Reordena fases de China en UNA transacción y UNA fila de auditoría (state_order_updated, sin target_id). Permuta los sort_order que esos ids ya ocupan en vez de renumerar. Lista incompleta = caso normal; ids repetidos 23514; id inexistente 23503; p_expected_updated_at es el MÁXIMO updated_at de las filas reordenadas (PT409 si cambió), con FOR UPDATE ORDER BY id. Menos de dos ids: no-op. Gemela de reorder_part_states. Gate: flows.china.write.';

-- ── Borrar ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"(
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

  -- C2 suma acá «unidades en la fase» y «unidades con esta fase en su historial», ANTES
  -- del chequeo de la inicial, como delete_part_state (y las FK de china_units y del
  -- historial nacen RESTRICT: una unidad nunca se va en cascada con su fase). C6 suma
  -- las fases de Repuestos que esperan a ésta.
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

COMMENT ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") IS 'Borra de verdad una china_unit_states y audita state_deleted (target_table china_unit_states). Rechaza sólo si es la fase inicial (23514). Transiciones, requisitos y concesiones de rol se van en CASCADE (las FK lo hacen); sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría porque después del delete ya no se pueden releer. Cuando nazca china_units (C2) suma «unidades en la fase» e historial antes del chequeo de la inicial. FOR UPDATE antes de chequear nada. Gemela de delete_part_state. Gate: flows.china.write.';

-- -----------------------------------------------------------------------------
-- 5. RPC de transiciones
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.add_china_unit_state_transition(p_from_state_id uuid, p_to_state_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_from_name text;
  v_to_name   text;
  v_id        uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  select name into v_from_name from public.china_unit_states where id = p_from_state_id;
  if not found then
    raise exception 'El estado de origen % no existe.', p_from_state_id
      using errcode = '23503';
  end if;

  select name into v_to_name from public.china_unit_states where id = p_to_state_id;
  if not found then
    raise exception 'El estado de destino % no existe.', p_to_state_id
      using errcode = '23503';
  end if;

  if p_from_state_id = p_to_state_id then
    raise exception 'Una fase no puede pasar a sí misma: «%».', v_from_name
      using errcode = '23514';
  end if;

  begin
    insert into public.china_unit_state_transitions (from_state_id, to_state_id, created_by)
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
    ('transition_created', auth.uid(), 'china_unit_state_transitions', v_id,
     jsonb_build_object(
       'name', v_from_name || ' → ' || v_to_name,
       'from_state_id', p_from_state_id,
       'to_state_id', p_to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") IS 'Crea una china_unit_state_transitions y audita transition_created con los nombres de las dos fases. Fase inexistente 23503; origen = destino 23514; duplicada 23505, las tres con mensaje legible. Gemela de add_part_state_transition. Gate: flows.china.write.';

CREATE OR REPLACE FUNCTION public.remove_china_unit_state_transition(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_old       record;
  v_from_name text;
  v_to_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_unit_state_transitions where id = p_id;
  if not found then
    raise exception 'La transición % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_from_name from public.china_unit_states where id = v_old.from_state_id;
  select name into v_to_name   from public.china_unit_states where id = v_old.to_state_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('transition_deleted', auth.uid(), 'china_unit_state_transitions', p_id,
     jsonb_build_object(
       'name', coalesce(v_from_name, '?') || ' → ' || coalesce(v_to_name, '?'),
       'from_state_id', v_old.from_state_id,
       'to_state_id', v_old.to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  delete from public.china_unit_state_transitions where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") IS 'Borra una china_unit_state_transitions y audita transition_deleted (antes del delete, con los nombres). Inexistente 23503. Gemela de remove_part_state_transition. Gate: flows.china.write.';

-- -----------------------------------------------------------------------------
-- 6. RPC de requisitos
-- -----------------------------------------------------------------------------
-- Gemelas de add_part_state_requirement / set_part_state_requirement_blocking /
-- set_part_state_requirement_shape / remove_part_state_requirement. Con la misma firma
-- aunque no haya documentos todavía (la pantalla recibe las acciones por props y las
-- mismas funciones puras de forma); lo que no aplica se rechaza diciendo por qué.

CREATE OR REPLACE FUNCTION "public"."add_china_unit_state_requirement"(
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
  v_label      text;
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_field_key  text;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  select name into v_state_name from public.china_unit_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  -- Los documentos de una unidad China llegan con C5: sin el catálogo de tipos ni los
  -- documentos de la unidad no hay qué pedir. 22023 (el tipo de requisito no es válido
  -- todavía), con lo que sí se puede pedir en su lugar. p_document_type_id y los tres
  -- argumentos de cantidad y formato existen por la firma gemela y no se miran.
  if p_kind = 'document' then
    raise exception 'Una fase de China todavía no puede pedir un documento: los documentos de las unidades China no existen aún. Pedí un dato o una espera a una fase de otro flujo.'
      using errcode = '22023';
  end if;

  v_field_key := p_field_key;

  if v_field_key is null then
    raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
  end if;

  select label into v_label from public._china_unit_state_requirement_fields()
   where field_key = v_field_key;
  if not found then
    raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo China.', v_field_key
      using errcode = '23514';
  end if;

  if exists (select 1 from public.china_unit_state_requirements
              where state_id = p_state_id and field_key = v_field_key) then
    raise exception '«%» ya es requisito de «%».', v_label, v_state_name
      using errcode = '23505';
  end if;

  insert into public.china_unit_state_requirements
    (state_id, kind, field_key, is_blocking, notes, created_by)
  values
    (p_state_id, p_kind, v_field_key, coalesce(p_is_blocking, false), v_notes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'china_unit_state_requirements', v_id,
     jsonb_build_object(
       'name', v_label || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'field_key', v_field_key,
       'field_label', v_label,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_china_unit_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_china_unit_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) IS 'Agrega un china_unit_state_requirements de dato (contra _china_unit_state_requirement_fields(), hoy vacío: 23514) y audita state_requirement_created con nombre legible. Un documento se rechaza con 22023 y dice por qué (llegan con C5); tipo desconocido 22023, identificador exigido 23502, fase inexistente 23503, duplicado 23505. La espera tiene su RPC (add_china_unit_state_wait). Misma firma que add_part_state_requirement (la cantidad y los formatos no se miran). Gate: flows.china.write.';

CREATE OR REPLACE FUNCTION "public"."set_china_unit_state_requirement_blocking"(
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

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_unit_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.china_unit_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._china_unit_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- Una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de Repuestos' into v_doc_name
      from public.part_states ox where ox.id = v_old.wait_part_state_id;
  end if;

  update public.china_unit_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'china_unit_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', p_is_blocking));
end;
$$;

ALTER FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea china_unit_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (dato o espera a una fase de Repuestos, nunca NULL). Sin cambio real no escribe ni audita. Inexistente 23503. Gemela de set_part_state_requirement_blocking. Gate: flows.china.write.';

CREATE OR REPLACE FUNCTION "public"."set_china_unit_state_requirement_shape"(
  "p_id" "uuid",
  "p_min_files" integer,
  "p_max_files" integer DEFAULT NULL::integer,
  "p_allowed_mime_types" "text"[] DEFAULT NULL::"text"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.china_unit_state_requirements where id = p_id) then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  -- La cantidad y los formatos son de los requisitos de documento, que llegan con C5:
  -- hasta entonces ningún requisito de China los tiene. Un dato o una espera no tienen
  -- qué editar (la misma 22023 que dan sus gemelas).
  raise exception 'Este requisito no pide un documento: no tiene cantidad ni formato para editar.'
    using errcode = '22023';
end;
$$;

ALTER FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) IS 'Edita cantidad y formatos de un requisito de documento. En China no hay requisitos de documento hasta C5: inexistente 23503 y todo lo demás 22023 («no pide un documento»), como sus gemelas ante un dato. Misma firma que set_part_state_requirement_shape. Gate: flows.china.write.';

CREATE OR REPLACE FUNCTION "public"."remove_china_unit_state_requirement"(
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

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_unit_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_state_name from public.china_unit_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._china_unit_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- Una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de Repuestos' into v_doc_name
      from public.part_states ox where ox.id = v_old.wait_part_state_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'china_unit_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', null, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.china_unit_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") IS 'Borra un china_unit_state_requirements y audita state_requirement_deleted con un nombre legible (dato o espera a una fase de Repuestos, nunca NULL). El insert de auditoría va ANTES del delete. Inexistente 23503. Gemela de remove_part_state_requirement. Gate: flows.china.write.';

-- ── La espera ────────────────────────────────────────────────────────────────
-- Gemela de add_part_state_wait (E1): la misma firma, con el argumento de la fase
-- esperada llamado p_wait_state_id en los tres flujos para que la pantalla no adapte nada.
CREATE OR REPLACE FUNCTION "public"."add_china_unit_state_wait"(
  "p_state_id" "uuid",
  "p_wait_state_id" "uuid",
  "p_is_blocking" boolean DEFAULT false,
  "p_notes" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state_name text;
  v_wait_name  text;
  v_label      text;
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  select name into v_state_name from public.china_unit_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select name into v_wait_name from public.part_states where id = p_wait_state_id;
  if not found then
    raise exception 'La fase % del flujo Repuestos no existe.', p_wait_state_id
      using errcode = '23503';
  end if;

  v_label := 'Espera a «' || v_wait_name || '» de Repuestos';

  if exists (select 1 from public.china_unit_state_requirements
              where state_id = p_state_id and wait_part_state_id = p_wait_state_id) then
    raise exception '«%» de Repuestos ya es una espera de «%».', v_wait_name, v_state_name
      using errcode = '23505';
  end if;

  insert into public.china_unit_state_requirements
    (state_id, kind, wait_part_state_id, is_blocking, notes, created_by)
  values
    (p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'china_unit_state_requirements', v_id,
     jsonb_build_object(
       'name', v_label || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', 'wait',
       'wait_state_id', p_wait_state_id,
       'wait_state_name', v_wait_name,
       'wait_flow', 'Repuestos',
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de China una espera (china_unit_state_requirements, kind = wait) a una fase del flujo de Repuestos y audita state_requirement_created con nombre legible. Autenticado y no bloqueado, gate has_permission(flows.china.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. Hasta C2 nadie la evalúa. Gemela de add_part_state_wait. docs/flujos-por-origen.md §3.2.';

-- -----------------------------------------------------------------------------
-- 7. Roles concedidos en una fase
-- -----------------------------------------------------------------------------
-- Gemela de set_part_state_allowed_roles (B2a): cualquier rol, también los de sistema,
-- sin trigger de «sólo roles no-sistema» (no hay enum que los cubra); dominancia (§4.5
-- del diseño RBAC) sobre lo que cambia, y una fila de auditoría.

CREATE OR REPLACE FUNCTION public.set_china_unit_state_allowed_roles(p_state_id uuid, p_role_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_state     public.china_unit_states;
  v_new       uuid[];
  v_old       uuid[];
  v_role      public.roles;
  v_missing   uuid;
  v_old_names jsonb;
  v_new_names jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  select * into v_state from public.china_unit_states where id = p_state_id for update;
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
    from public.china_unit_state_allowed_roles g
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

  delete from public.china_unit_state_allowed_roles g
   where g.state_id = p_state_id and not g.role_id = any(v_new);

  insert into public.china_unit_state_allowed_roles (state_id, role_id, created_by)
  select p_state_id, r, auth.uid()
    from unnest(v_new) r
   where not r = any(v_old);

  select coalesce(jsonb_agg(x.name order by x.name), '[]'::jsonb)
    into v_new_names from public.roles x where x.id = any(v_new);

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('state_updated', auth.uid(), 'china_unit_states', p_state_id,
          jsonb_build_object('name', v_state.name, 'extra_roles', v_old_names),
          jsonb_build_object('name', v_state.name, 'extra_roles', v_new_names));
end;
$$;

ALTER FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) IS 'Reemplaza el conjunto de roles que pueden mover una unidad China hasta una fase (china_unit_state_allowed_roles). Idempotente: el mismo conjunto no escribe ni audita. Dominancia sobre lo que se agrega y lo que se quita (42501, con la lista de permisos que faltan); rol inexistente 23503; fase inexistente 23503. Audita state_updated con extra_roles por nombre. Cualquier rol, también los de sistema. Gemela de set_part_state_allowed_roles. Gate: flows.china.write.';

-- -----------------------------------------------------------------------------
-- 8. Privilegios de las RPC
-- -----------------------------------------------------------------------------
-- Estático y con firma completa (20261002160000): la red de tests no decide un EXECUTE
-- armado con format().

REVOKE ALL ON FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_china_unit_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reorder_china_unit_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_transition"("p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_wait"("uuid", "uuid", boolean, "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_allowed_roles"("p_state_id" "uuid", "p_role_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 9. delete_part_state(): cuenta las fases de China que esperan a la que se borra
-- -----------------------------------------------------------------------------
-- Cuerpo vigente (E1, 20261003190000) con UN bloque nuevo después del de las fases de
-- USA que esperan: la FK china_unit_state_requirements.wait_part_state_id es RESTRICT y,
-- sin él, borrar una fase de Repuestos que China espera saldría con el 23503 crudo.
-- Test línea por línea: china-flow-bodies.test.ts.

CREATE OR REPLACE FUNCTION public.delete_part_state(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_old                record;
  v_item_count         integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_wait_count         integer;
  v_wait_names         text;
  v_china_wait_count   integer;
  v_china_wait_names   text;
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

  -- E1 (docs/flujos-por-origen.md §3.2): una fase que otro flujo ESPERA no se borra.
  -- La FK de vehicle_state_requirements.wait_part_state_id es RESTRICT y daría un 23503 crudo; acá se
  -- cuenta y se dice cuál es. No cascadea: la espera es configuración del otro
  -- flujo y quien borra esta fase puede no tener la clave para tocarla.
  select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)
    into v_wait_count, v_wait_names
    from public.vehicle_state_requirements wr
    join public.vehicle_states ow on ow.id = wr.state_id
   where wr.wait_part_state_id = p_id;
  if v_wait_count = 1 then
    raise exception 'No se puede borrar «%»: la fase % del flujo USA espera a ésta. Quitá esa espera o jubilá esta fase.',
      v_old.name, v_wait_names using errcode = '23514';
  elsif v_wait_count > 1 then
    raise exception 'No se puede borrar «%»: % fases del flujo USA esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',
      v_old.name, v_wait_count, v_wait_names using errcode = '23514';
  end if;

  -- C1 (docs/flujos-por-origen.md §3.2): lo mismo para una fase de China que espera a
  -- ésta. La FK de china_unit_state_requirements.wait_part_state_id es RESTRICT y daría
  -- un 23503 crudo; acá se cuenta y se dice cuál es. Tampoco cascadea.
  select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)
    into v_china_wait_count, v_china_wait_names
    from public.china_unit_state_requirements wr
    join public.china_unit_states ow on ow.id = wr.state_id
   where wr.wait_part_state_id = p_id;
  if v_china_wait_count = 1 then
    raise exception 'No se puede borrar «%»: la fase % del flujo China espera a ésta. Quitá esa espera o jubilá esta fase.',
      v_old.name, v_china_wait_names using errcode = '23514';
  elsif v_china_wait_count > 1 then
    raise exception 'No se puede borrar «%»: % fases del flujo China esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',
      v_old.name, v_china_wait_count, v_china_wait_names using errcode = '23514';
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

-- Un CREATE OR REPLACE repite su REVOKE (las ACL se conservan, pero la red estática no
-- ve la migración original).
REVOKE ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 10. rbac_delete_role(): precuenta también las concesiones de China
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002140000 (B2a) con UN bloque nuevo después del de las concesiones de
-- repuestos. china_unit_state_allowed_roles.role_id es ON DELETE RESTRICT: sin este
-- bloque, borrar un rol concedido en una fase de China saldría con el 23503 crudo de la
-- FK, que no dice dónde está concedido ni qué hacer. rbac_delete_role está en
-- producción: sólo inserciones (china-flow-bodies.test.ts).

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
  v_china_grants text;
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

  -- C1 (docs/flujos-por-origen.md §6.3): lo mismo para el flujo China, que concede
  -- por fase como Repuestos.
  select string_agg(cs."name", ', ' order by cs."name")
    into v_china_grants
    from public.china_unit_state_allowed_roles g
    join public.china_unit_states cs on cs."id" = g."state_id"
   where g."role_id" = "p_role_id";
  if v_china_grants is not null then
    raise exception
      'El rol "%" puede mover unidades China en el flujo (%): quitale esas concesiones antes de borrarlo.',
      v_old."name", v_china_grants
      using hint = 'china_unit_state_allowed_roles referencia el rol con ON DELETE RESTRICT a propósito: borrarlo le quitaría en silencio a quien lo tiene el poder de avance que hoy usa.';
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

COMMENT ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") IS 'Borra un rol aditivo. Gate: rbac.role.write. Dominancia (§4.5) + no is_system + sin usuarios asignados + sin concesiones en el flujo de vehículos, en el de repuestos ni en el de China.

Los roles de sistema no se borran (§4.3): 11 funciones de fan-out nombran sus literales y borrarlos deja de notificar EN SILENCIO. rbac_roles_guard() lo impide igual; acá se anticipa con el motivo.

Un rol asignado no se borra (user_roles.role_id es ON DELETE RESTRICT): se cuenta antes para decir a cuántas personas, en vez de dejar salir un 23503 sin contexto. Lo mismo, desde A7 (docs/repuestos-y-flujos.md §4.2), con las concesiones de vehicle_state_allowed_roles y vehicle_state_transition_allowed_roles, desde B2a con las de part_state_allowed_roles y desde C1 con las de china_unit_state_allowed_roles: el mensaje nombra cada fase (y transición, en vehículos) donde está concedido. Sus role_permissions sí se van por cascada.

Audita role_deleted con el rol completo y su lista de permisos: es lo que hace reconstruible el estado anterior (§9.4 ③).';

REVOKE ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 11. La clave flows.china.write y el guardián
-- -----------------------------------------------------------------------------

-- enforced_at dice lo que HOY hace cumplir la clave (§6.3). china_unit_state_allowed_roles
-- no lleva política de escritura: sólo la función. set_flow_rule y set_flow_transport_offer
-- ya la pedían para el flujo `china` desde F1 y T1, cuando la clave todavía no existía.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES (
  'flows.china.write', 'flows', 'china', 'write',
  'Configurar el flujo China',
  'Definir qué datos o esperas a otro flujo bloquean cada fase del flujo China, y administrar las fases mismas (crear, renombrar, reordenar, jubilar, borrar), sus transiciones y qué roles pueden mover una unidad hasta cada una; y encender o apagar las reglas del flujo y editar su oferta de transporte. Agrupada en el módulo «Flujos» junto con "Configurar el flujo de vehículos" (logistics.state_config.write) y "Configurar el flujo de repuestos" (flows.parts.write): las tres gobiernan /configuracion/flujos, una pestaña cada una.',
  'rls:china_unit_states(insert,update,delete), rls:china_unit_state_transitions(insert,delete), rls:china_unit_state_requirements(insert,update,delete), fn:create_china_unit_state, fn:update_china_unit_state, fn:reorder_china_unit_states, fn:delete_china_unit_state, fn:add_china_unit_state_transition, fn:remove_china_unit_state_transition, fn:add_china_unit_state_requirement, fn:set_china_unit_state_requirement_blocking, fn:set_china_unit_state_requirement_shape, fn:remove_china_unit_state_requirement, fn:add_china_unit_state_wait, fn:set_china_unit_state_allowed_roles, fn:set_flow_rule, fn:set_flow_transport_offer',
  76
)
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales): dueño y admin; el asesor, ninguna (§14 #5).
-- Con el trigger del guardián deshabilitado alrededor: este INSERT sólo AGREGA una clave,
-- nunca quita ninguna de las rbac.* — mismo patrón y misma razón que B1 y B2a.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'flows.china.write'),
  ('admin', 'flows.china.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

-- ── Guardián: rbac_guard_permission_admin_exists() ──────────────────────────
-- Cuerpo de 20261002140000 con 'flows.china.write' en v_protected_keys: sumarla es
-- agregar un literal, no tocar la lógica (A1). Está en producción: sólo ese literal.
CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_missing         text[];
  v_protected_keys  text[] := array['logistics.state_config.write', 'flows.parts.write', 'flows.china.write'];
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

REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() TO "service_role";

-- ── Guardián: el chequeo amable de rbac_set_role_permissions() ──────────────
-- Cuerpo de 20261002140000 con 'flows.china.write' en v_protected_keys.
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
  v_protected_keys text[] := array['logistics.state_config.write', 'flows.parts.write', 'flows.china.write'];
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

REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) TO "service_role";

COMMIT;
