-- =============================================================================
-- 20261002130000 — Repuestos B1: catálogos propios y claves de la sección
-- -----------------------------------------------------------------------------
-- B1 de docs/repuestos-y-flujos.md (§5.1, §5.4, §6.6, §6.7, §10.1, §12).
--
-- QUÉ ENTRA
--   1. Cinco catálogos con la forma de siempre (id, name único no vacío,
--      description, sort_order, is_active, auditoría): part_conditions,
--      part_transport_modes, part_types, part_origin_countries y
--      part_document_types. SIN NINGÚN VALOR: los carga el dueño desde
--      /repuestos/catalogos en cada ambiente (§6.6, "Ninguna migración inserta
--      sus valores").
--   2. RLS: leer con parts.project.read, escribir con parts.catalog.write
--      (§6.7). `anon` sin ningún privilegio (REVOKE explícito: el
--      pg_default_acl le suma privilegios a toda tabla nueva pese al REVOKE
--      … FROM PUBLIC; ver docs/PLAN.md).
--   3. Seis RPC genéricas, parametrizadas por catálogo, que son la puerta
--      "bonita" (mensaje en castellano, auditoría, swap de orden, borrado
--      seguro): create / update / set_active / swap / delete /
--      reference_counts. Genéricas y no 5 × 6 funciones porque las cinco
--      tablas son idénticas; el catálogo viaja como `p_catalog` y se resuelve
--      contra una lista cerrada (`_parts_catalog_meta`), nunca se concatena
--      lo que manda el cliente.
--   4. Las dos claves, parts.project.read y parts.catalog.write, en la MISMA
--      migración que crea las políticas que las hacen cumplir (§5.4: nunca
--      una clave "pendiente" que la matriz ofrezca sin proteger nada), y su
--      concesión a owner y admin por roles.key (respuesta #2 del dueño: las
--      claves de costos van sólo a owner, pero éstas no son de costos).
--
-- BORRAR = EL PATRÓN DE document_types (delete_document_type): sólo si nada
-- referencia la fila. Acá "nada referencia" se calcula leyendo pg_constraint
-- (toda FK de una sola columna hacia la tabla del catálogo, sin importar su
-- ON DELETE), así que cuando B2/B3/B6 sumen part_items.condition_id,
-- part_state_requirements.document_type_id, etc., el borrado se frena solo y
-- con mensaje legible — sin volver a tocar esta función. Cuenta TODAS las
-- filas (corre como DEFINER, sin RLS): una referencia oculta por borrado
-- suave sigue siendo una referencia. Desactivar (is_active = false) es la baja
-- que no rompe nada: el valor deja de ofrecerse en selectores futuros pero
-- sigue siendo válido para lo que ya lo usa.
--
-- NOMBRE ÚNICO SIN MAYÚSCULAS NI ESPACIOS: índice único sobre
-- lower(btrim(name)). "Usado" y "usado " son el mismo valor. Las RPC chequean
-- primero (mensaje legible) y atrapan unique_violation por si dos personas
-- crean a la vez; nadie ve un 23505 crudo.
--
-- DOS PUERTAS DE ESCRITURA, COMO document_types: las políticas de escritura
-- por parts.catalog.write (defensa en profundidad, y es lo que dice
-- enforced_at) más las RPC. Una escritura directa por PostgREST pasa la RLS
-- pero no deja auditoría ni valida el orden; la UI usa siempre las RPC.
--
-- POR QUÉ SE DESHABILITA UN TRIGGER AL SEMBRAR: ver el encabezado de
-- 20260912110000 ("POR QUÉ EL INSERT DE ROLE_PERMISSIONS DESHABILITA UN
-- TRIGGER"). Este INSERT sólo AGREGA claves, nunca quita una rbac.*.
--
-- REVERSIÓN: DROP de las 5 tablas y las funciones; DELETE de las dos claves.
-- =============================================================================

-- ── part_conditions ─────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE "public"."part_conditions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_conditions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_conditions_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_conditions" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_conditions" IS 'Condiciones del repuesto (nuevo original, marca reemplazo, usado…). El dueño carga los valores desde /repuestos/catalogos; ninguna migración los inserta.';

CREATE UNIQUE INDEX "part_conditions_name_key" ON "public"."part_conditions" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_conditions"
    ADD CONSTRAINT "part_conditions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_conditions"
    ADD CONSTRAINT "part_conditions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_conditions_upd" BEFORE UPDATE ON "public"."part_conditions" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_conditions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_conditions: leer" ON "public"."part_conditions" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_conditions: insertar" ON "public"."part_conditions" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_conditions: editar" ON "public"."part_conditions" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_conditions: eliminar" ON "public"."part_conditions" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

GRANT ALL ON TABLE "public"."part_conditions" TO "authenticated";
GRANT ALL ON TABLE "public"."part_conditions" TO "service_role";
REVOKE ALL ON TABLE "public"."part_conditions" FROM "anon";

-- ── part_transport_modes ─────────────────────────────────────────────────────────────────
CREATE TABLE "public"."part_transport_modes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_transport_modes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_transport_modes_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_transport_modes" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_transport_modes" IS 'Vías de transporte de un repuesto (aéreo, marítimo, compra local…). El dueño carga los valores desde /repuestos/catalogos; ninguna migración los inserta.';

CREATE UNIQUE INDEX "part_transport_modes_name_key" ON "public"."part_transport_modes" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_transport_modes"
    ADD CONSTRAINT "part_transport_modes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_transport_modes"
    ADD CONSTRAINT "part_transport_modes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_transport_modes_upd" BEFORE UPDATE ON "public"."part_transport_modes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_transport_modes" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_transport_modes: leer" ON "public"."part_transport_modes" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_transport_modes: insertar" ON "public"."part_transport_modes" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_transport_modes: editar" ON "public"."part_transport_modes" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_transport_modes: eliminar" ON "public"."part_transport_modes" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

GRANT ALL ON TABLE "public"."part_transport_modes" TO "authenticated";
GRANT ALL ON TABLE "public"."part_transport_modes" TO "service_role";
REVOKE ALL ON TABLE "public"."part_transport_modes" FROM "anon";

-- ── part_types ─────────────────────────────────────────────────────────────────
CREATE TABLE "public"."part_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_types_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_types" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_types" IS 'Tipos de pieza (para el tamaño de caja del cotizador). El dueño carga los valores desde /repuestos/catalogos; ninguna migración los inserta.';

CREATE UNIQUE INDEX "part_types_name_key" ON "public"."part_types" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_types"
    ADD CONSTRAINT "part_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_types"
    ADD CONSTRAINT "part_types_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_types_upd" BEFORE UPDATE ON "public"."part_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_types" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_types: leer" ON "public"."part_types" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_types: insertar" ON "public"."part_types" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_types: editar" ON "public"."part_types" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_types: eliminar" ON "public"."part_types" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

GRANT ALL ON TABLE "public"."part_types" TO "authenticated";
GRANT ALL ON TABLE "public"."part_types" TO "service_role";
REVOKE ALL ON TABLE "public"."part_types" FROM "anon";

-- ── part_origin_countries ─────────────────────────────────────────────────────────────────
CREATE TABLE "public"."part_origin_countries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_origin_countries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_origin_countries_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_origin_countries" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_origin_countries" IS 'Países de origen de un repuesto. El dueño carga los valores desde /repuestos/catalogos; ninguna migración los inserta.';

CREATE UNIQUE INDEX "part_origin_countries_name_key" ON "public"."part_origin_countries" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_origin_countries"
    ADD CONSTRAINT "part_origin_countries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_origin_countries"
    ADD CONSTRAINT "part_origin_countries_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_origin_countries_upd" BEFORE UPDATE ON "public"."part_origin_countries" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_origin_countries" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_origin_countries: leer" ON "public"."part_origin_countries" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_origin_countries: insertar" ON "public"."part_origin_countries" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_origin_countries: editar" ON "public"."part_origin_countries" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_origin_countries: eliminar" ON "public"."part_origin_countries" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

GRANT ALL ON TABLE "public"."part_origin_countries" TO "authenticated";
GRANT ALL ON TABLE "public"."part_origin_countries" TO "service_role";
REVOKE ALL ON TABLE "public"."part_origin_countries" FROM "anon";

-- ── part_document_types ─────────────────────────────────────────────────────────────────
CREATE TABLE "public"."part_document_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_document_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_document_types_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."part_document_types" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_document_types" IS 'Tipos de documento de un repuesto (factura, guía, comprobante…), aparte de document_types, que es el de los vehículos. El dueño carga los valores desde /repuestos/catalogos; ninguna migración los inserta.';

CREATE UNIQUE INDEX "part_document_types_name_key" ON "public"."part_document_types" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."part_document_types"
    ADD CONSTRAINT "part_document_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."part_document_types"
    ADD CONSTRAINT "part_document_types_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_part_document_types_upd" BEFORE UPDATE ON "public"."part_document_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_document_types" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_document_types: leer" ON "public"."part_document_types" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.project.read'::"text") ));

CREATE POLICY "part_document_types: insertar" ON "public"."part_document_types" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_document_types: editar" ON "public"."part_document_types" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

CREATE POLICY "part_document_types: eliminar" ON "public"."part_document_types" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.catalog.write'::"text") ));

GRANT ALL ON TABLE "public"."part_document_types" TO "authenticated";
GRANT ALL ON TABLE "public"."part_document_types" TO "service_role";
REVOKE ALL ON TABLE "public"."part_document_types" FROM "anon";

-- ── Helper interno: catálogo → tabla ────────────────────────────────────────
-- Lista CERRADA. Todo lo que llega de `p_catalog` pasa por acá antes de
-- tocar SQL dinámico; si no está en el CASE, es 22023. `title` es el nombre
-- del catálogo en plural, para mensajes sin género gramatical ("Ya existe
-- «Usado» en Condiciones del repuesto").
CREATE OR REPLACE FUNCTION "public"."_parts_catalog_meta"(
  "p_catalog" "text",
  OUT "tbl" "text",
  OUT "title" "text"
) RETURNS "record"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
begin
  select m.tbl, m.title into tbl, title
    from (values
      ('conditions',      'part_conditions',      'Condiciones del repuesto'),
      ('transport_modes', 'part_transport_modes', 'Vías de transporte'),
      ('types',           'part_types',           'Tipos de pieza'),
      ('origin_countries','part_origin_countries','Países de origen'),
      ('document_types',  'part_document_types',  'Tipos de documento de repuestos')
    ) as m(key, tbl, title)
   where m.key = p_catalog;

  if tbl is null then
    raise exception 'Catálogo de repuestos desconocido: %.', coalesce(p_catalog, '(vacío)')
      using errcode = '22023';
  end if;
end;
$$;

ALTER FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") IS 'Resuelve la clave de un catálogo de repuestos (conditions | transport_modes | types | origin_countries | document_types) a su tabla y a su título en plural. Lista cerrada: es lo único que deja pasar texto del cliente al SQL dinámico de las RPC parts_catalog. Interna: sólo la llaman esas RPC.';

REVOKE ALL ON FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_parts_catalog_meta"("p_catalog" "text") TO "service_role";


-- ── Alta ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."create_parts_catalog_entry"(
  "p_catalog" "text",
  "p_name" "text",
  "p_description" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta        record;
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_sort_order  integer;
  v_id          uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  if v_name is null then
    raise exception 'El nombre no puede estar vacío.' using errcode = '23514';
  end if;

  begin
    execute format('select coalesce(max(sort_order), 0) + 10 from public.%I', v_meta.tbl)
      into v_sort_order;

    execute format(
      'insert into public.%I (name, description, sort_order, is_active, created_by)
       values ($1, $2, $3, true, auth.uid()) returning id', v_meta.tbl)
      into v_id using v_name, v_description, v_sort_order;
  exception when unique_violation then
    raise exception 'Ya existe «%» en %.', v_name, v_meta.title using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('parts_catalog_created', auth.uid(), v_meta.tbl, v_id,
     jsonb_build_object(
       'name', v_name, 'description', v_description, 'sort_order', v_sort_order));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_parts_catalog_entry"("p_catalog" "text", "p_name" "text", "p_description" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_parts_catalog_entry"("p_catalog" "text", "p_name" "text", "p_description" "text") IS 'Da de alta un valor en uno de los cinco catálogos de repuestos (is_active = true, sort_order = max + 10) y audita parts_catalog_created. Valida vacío (23514) y duplicado sin distinguir mayúsculas ni espacios (23505) con mensaje en castellano, también ante una carrera. Gate: parts.catalog.write.';


-- ── Editar nombre y descripción ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."update_parts_catalog_entry"(
  "p_catalog" "text",
  "p_id" "uuid",
  "p_name" "text",
  "p_description" "text" DEFAULT NULL::"text"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta        record;
  v_old         jsonb;
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  if v_name is null then
    raise exception 'El nombre no puede estar vacío.' using errcode = '23514';
  end if;

  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_meta.tbl)
    into v_old using p_id;
  if v_old is null then
    raise exception 'El valor % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  if v_old ->> 'name' = v_name
     and (v_old ->> 'description') is not distinct from v_description then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  begin
    execute format(
      'update public.%I set name = $2, description = $3, updated_by = auth.uid() where id = $1',
      v_meta.tbl)
      using p_id, v_name, v_description;
  exception when unique_violation then
    raise exception 'Ya existe «%» en %.', v_name, v_meta.title using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('parts_catalog_updated', auth.uid(), v_meta.tbl, p_id,
     jsonb_build_object('name', v_old ->> 'name', 'description', v_old ->> 'description'),
     jsonb_build_object('name', v_name, 'description', v_description));
end;
$$;

ALTER FUNCTION "public"."update_parts_catalog_entry"("p_catalog" "text", "p_id" "uuid", "p_name" "text", "p_description" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_parts_catalog_entry"("p_catalog" "text", "p_id" "uuid", "p_name" "text", "p_description" "text") IS 'Cambia nombre y descripción de un valor de catálogo de repuestos (description NULL la borra) y audita parts_catalog_updated con el antes y el después. Sin cambio real no escribe ni audita. Mismas validaciones que la alta. Gate: parts.catalog.write.';


-- ── Desactivar / reactivar ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."set_parts_catalog_entry_active"(
  "p_catalog" "text",
  "p_id" "uuid",
  "p_is_active" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta record;
  v_old  jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_meta.tbl)
    into v_old using p_id;
  if v_old is null then
    raise exception 'El valor % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  if (v_old ->> 'is_active')::boolean = p_is_active then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  execute format('update public.%I set is_active = $2, updated_by = auth.uid() where id = $1', v_meta.tbl)
    using p_id, p_is_active;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('parts_catalog_updated', auth.uid(), v_meta.tbl, p_id,
     jsonb_build_object('name', v_old ->> 'name', 'is_active', (v_old ->> 'is_active')::boolean),
     jsonb_build_object('name', v_old ->> 'name', 'is_active', p_is_active));
end;
$$;

ALTER FUNCTION "public"."set_parts_catalog_entry_active"("p_catalog" "text", "p_id" "uuid", "p_is_active" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_parts_catalog_entry_active"("p_catalog" "text", "p_id" "uuid", "p_is_active" boolean) IS 'Desactiva (false) o reactiva (true) un valor de catálogo de repuestos y audita parts_catalog_updated. No chequea referencias: desactivar no destruye nada, el valor sigue siendo válido para lo que ya lo usa y sólo deja de ofrecerse en selectores nuevos. Gate: parts.catalog.write.';


-- ── Reordenar (swap de dos filas) ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."swap_parts_catalog_sort_order"(
  "p_catalog" "text",
  "p_id_a" "uuid",
  "p_id_b" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta record;
  v_a    jsonb;
  v_b    jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  if p_id_a = p_id_b then
    return;
  end if;

  -- Un solo candado, en orden de id: dos swaps cruzados no se esperan el uno
  -- al otro (mismo criterio que cualquier lock multi-fila).
  execute format('select 1 from public.%I where id in ($1, $2) order by id for update', v_meta.tbl)
    using p_id_a, p_id_b;
  execute format('select to_jsonb(t) from public.%I t where id = $1', v_meta.tbl)
    into v_a using p_id_a;
  execute format('select to_jsonb(t) from public.%I t where id = $1', v_meta.tbl)
    into v_b using p_id_b;

  if v_a is null or v_b is null then
    raise exception 'El valor no existe: puede que ya lo hayan borrado.'
      using errcode = '23503';
  end if;

  execute format('update public.%I set sort_order = $2, updated_by = auth.uid() where id = $1', v_meta.tbl)
    using p_id_a, (v_b ->> 'sort_order')::integer;
  execute format('update public.%I set sort_order = $2, updated_by = auth.uid() where id = $1', v_meta.tbl)
    using p_id_b, (v_a ->> 'sort_order')::integer;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('parts_catalog_updated', auth.uid(), v_meta.tbl, p_id_a,
     jsonb_build_object('name', v_a ->> 'name', 'sort_order', (v_a ->> 'sort_order')::integer),
     jsonb_build_object('name', v_a ->> 'name', 'sort_order', (v_b ->> 'sort_order')::integer)),
    ('parts_catalog_updated', auth.uid(), v_meta.tbl, p_id_b,
     jsonb_build_object('name', v_b ->> 'name', 'sort_order', (v_b ->> 'sort_order')::integer),
     jsonb_build_object('name', v_b ->> 'name', 'sort_order', (v_a ->> 'sort_order')::integer));
end;
$$;

ALTER FUNCTION "public"."swap_parts_catalog_sort_order"("p_catalog" "text", "p_id_a" "uuid", "p_id_b" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."swap_parts_catalog_sort_order"("p_catalog" "text", "p_id_a" "uuid", "p_id_b" "uuid") IS 'Intercambia sort_order entre dos valores de un catálogo de repuestos (mover arriba/abajo) y audita parts_catalog_updated por cada uno. Swap y no un número suelto: nunca genera un orden duplicado que no existiera ya. Gate: parts.catalog.write.';


-- ── Cuántas filas referencian cada valor ────────────────────────────────────
-- Lee pg_constraint: toda FK de una sola columna que apunte a la tabla del
-- catálogo, sin importar su ON DELETE (una FK en CASCADE también es una
-- referencia: borrar el valor se llevaría esas filas puestas). Hoy no hay
-- ninguna; B2/B3/B6 las suman y esto las cuenta sin tocarse.
CREATE OR REPLACE FUNCTION "public"."_parts_catalog_reference_sql"(
  "p_tbl" "text"
) RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select string_agg(
           format('select %I as entry_id, count(*)::bigint as reference_count from %s where %I is not null group by %I',
                  a.attname, c.conrelid::regclass::text, a.attname, a.attname),
           ' union all ' order by c.conrelid::regclass::text, a.attname)
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f'
     and c.confrelid = ('public.' || quote_ident(p_tbl))::regclass
     and array_length(c.conkey, 1) = 1;
$$;

ALTER FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") IS 'Arma el SELECT que cuenta, por valor, las filas que lo referencian desde cualquier FK de una columna hacia la tabla del catálogo. NULL si ninguna tabla la referencia. Interna: la usan get_parts_catalog_reference_counts y delete_parts_catalog_entry.';

REVOKE ALL ON FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_parts_catalog_reference_sql"("p_tbl" "text") TO "service_role";


CREATE OR REPLACE FUNCTION "public"."get_parts_catalog_reference_counts"(
  "p_catalog" "text"
) RETURNS TABLE("entry_id" "uuid", "reference_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta record;
  v_sql  text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  v_sql := public._parts_catalog_reference_sql(v_meta.tbl);
  if v_sql is null then
    return;
  end if;

  return query execute
    'select r.entry_id, sum(r.reference_count)::bigint from (' || v_sql || ') r group by r.entry_id';
end;
$$;

ALTER FUNCTION "public"."get_parts_catalog_reference_counts"("p_catalog" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_parts_catalog_reference_counts"("p_catalog" "text") IS 'Cuenta cuántas filas referencian cada valor de un catálogo de repuestos, incluidas las que RLS oculta (borrado suave, papelera). Sólo expone agregados a parts.catalog.write; delete_parts_catalog_entry vuelve a comprobarlo bajo candado.';


-- ── Borrar ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_parts_catalog_entry"(
  "p_catalog" "text",
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_meta  record;
  v_old   jsonb;
  v_sql   text;
  v_count bigint := 0;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.catalog.write') then
    raise exception 'No tenés permiso para editar los catálogos de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_meta from public._parts_catalog_meta(p_catalog);

  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_meta.tbl)
    into v_old using p_id;
  if v_old is null then
    raise exception 'El valor % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  v_sql := public._parts_catalog_reference_sql(v_meta.tbl);
  if v_sql is not null then
    execute 'select coalesce(sum(r.reference_count), 0)::bigint from (' || v_sql || ') r where r.entry_id = $1'
      into v_count using p_id;
  end if;
  if v_count > 0 then
    raise exception 'No se puede borrar «%»: está en uso (% referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
      v_old ->> 'name', v_count using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('parts_catalog_deleted', auth.uid(), v_meta.tbl, p_id,
     jsonb_build_object(
       'name', v_old ->> 'name',
       'description', v_old ->> 'description',
       'sort_order', (v_old ->> 'sort_order')::integer,
       'is_active', (v_old ->> 'is_active')::boolean));

  execute format('delete from public.%I where id = $1', v_meta.tbl) using p_id;
end;
$$;

ALTER FUNCTION "public"."delete_parts_catalog_entry"("p_catalog" "text", "p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_parts_catalog_entry"("p_catalog" "text", "p_id" "uuid") IS 'Borra físicamente un valor de catálogo de repuestos sólo cuando ninguna FK de ninguna tabla lo referencia (cuenta todas las filas, también las de borrado suave) y audita parts_catalog_deleted. Mismo patrón que delete_document_type, pero la lista de referencias sale de pg_constraint y por eso se actualiza sola cuando nacen part_items y compañía. Gate: parts.catalog.write.';


-- ── Grants de las RPC públicas ───────────────────────────────────────────────
-- REVOKE … FROM PUBLIC no alcanza: pg_default_acl le deja EXECUTE a anon.
DO $$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'public.create_parts_catalog_entry(text, text, text)',
    'public.update_parts_catalog_entry(text, uuid, text, text)',
    'public.set_parts_catalog_entry_active(text, uuid, boolean)',
    'public.swap_parts_catalog_sort_order(text, uuid, uuid)',
    'public.get_parts_catalog_reference_counts(text)',
    'public.delete_parts_catalog_entry(text, uuid)'
  ] loop
    execute format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    execute format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
    execute format('GRANT ALL ON FUNCTION %s TO authenticated', v_sig);
    execute format('GRANT ALL ON FUNCTION %s TO service_role', v_sig);
  end loop;
end;
$$;


-- ── Claves de permiso ────────────────────────────────────────────────────────
-- enforced_at dice sólo lo que HOY las hace cumplir (§5.4). Lo que sume cada
-- paso siguiente (B3: part_projects/part_items, B6: documentos…) se agrega
-- al texto en su migración, junto a su política.
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.project.read', 'parts', 'project', 'read',
    'Ver repuestos',
    'Entrar a la sección Repuestos y leer sus catálogos (condiciones, vías, tipos de pieza, países de origen, tipos de documento). Cada paso siguiente de la sección suma sus tablas a esta misma clave.',
    'rls:part_conditions(select), rls:part_transport_modes(select), rls:part_types(select), rls:part_origin_countries(select), rls:part_document_types(select)',
    200
  ),
  (
    'parts.catalog.write', 'parts', 'catalog', 'write',
    'Editar catálogos de repuestos',
    'Crear, renombrar, ordenar, desactivar y borrar valores de los catálogos de repuestos (condiciones, vías, tipos de pieza, países de origen, tipos de documento) desde /repuestos/catalogos.',
    'rls:part_conditions(insert,update,delete), rls:part_transport_modes(insert,update,delete), rls:part_types(insert,update,delete), rls:part_origin_countries(insert,update,delete), rls:part_document_types(insert,update,delete), fn:create_parts_catalog_entry, fn:update_parts_catalog_entry, fn:set_parts_catalog_entry_active, fn:swap_parts_catalog_sort_order, fn:get_parts_catalog_reference_counts, fn:delete_parts_catalog_entry',
    210
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales), como 20260912110000.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.project.read'),
  ('owner', 'parts.catalog.write'),
  ('admin', 'parts.project.read'),
  ('admin', 'parts.catalog.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
