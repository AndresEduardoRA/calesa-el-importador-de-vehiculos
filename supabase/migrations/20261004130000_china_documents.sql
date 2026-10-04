-- =============================================================================
-- 20261004130000 — China C5: documentos de la unidad
-- -----------------------------------------------------------------------------
-- C5 de docs/flujos-por-origen.md (§2.6, §6.3, §7.3, §9, §10.3, §12) y decisión #6
-- de §14: China tiene su PROPIO catálogo de tipos de documento. Una unidad China
-- puede tener archivos (un BL, una factura de la fábrica, el DUI) y una fase puede
-- pedirlos como requisito bloqueante. Hasta C4 un requisito de documento de China se
-- rechazaba (22023): no había catálogo de tipos ni dónde contar archivos.
--
-- QUÉ ENTRA
--   1. china_document_types: el catálogo propio (gemelo de part_document_types), con
--      sus seis RPC (alta, renombrar, desactivar, reordenar, contar referencias,
--      borrar) y la clave china.catalog.write.
--   2. china_unit_documents: los archivos de una unidad (mismo formato que
--      part_item_documents: estado pending/uploaded/approved/rejected, borrado suave,
--      revisión) y delete_china_unit_document, la única puerta del borrado suave.
--   3. china_unit_state_requirements gana el tipo `document` (columnas y CHECK de
--      kind, aditivos): document_type_id, min_files, max_files y allowed_mime_types.
--      El trigger de forma, las cuatro RPC de requisitos y change_china_unit_state
--      aprenden el tipo nuevo, con las MISMAS reglas que el flujo de repuestos (B6) y
--      que change_vehicle_state (A5b).
--   4. delete_china_unit suma «sin documentos» (§2.5): lo que C2 dejó a la FK.
--   5. La clave china.document.write y las políticas de storage.objects del bucket
--      vehicle-files POR PREFIJO:
--        · tres nuevas (insertar/modificar/borrar) para `china/…` con
--          china.document.write;
--        · las tres de logística (que ya existen y ESTÁN EN PRODUCCIÓN) ACOTADAS a
--          «ni `parts/` ni `china/`», para que logistics.document.write no suba ni
--          borre archivos de China.
--   6. storage_object_refcount suma china_unit_documents.storage_path a la rama de
--      vehicle-files (la columna entra en STORAGE_REFERENCE_COLUMNS).
--
-- ⚠ ESTA MIGRACIÓN CAMBIA POLÍTICAS DE STORAGE EN PRODUCCIÓN. Las políticas de
-- logística (`vehicle_files_{insert,update,delete}_logistics`) llevan años en la
-- base desplegada y la gente sube documentos todos los días. B6 ya las acotó a «no
-- `parts/`»; C5 las vuelve a tocar. Lo único que le quita a logistics.document.write
-- es el prefijo `china/`. Lo demás —subir, bajar y borrar un documento de USA— tiene
-- que dar EXACTAMENTE lo mismo, con cada rol: dueño, admin, asesor sin claves y un
-- rol adicional con sólo logistics.document.write. Eso se midió contra la base, no
-- leyendo la política: test/sql-parity/china-storage-probe.ts ejercita cada operación
-- con cada actor y fija el «antes» (ver docs/DECISIONES.md, C5).
--
-- ⚠ ANTES DE DESPLEGAR A PRODUCCIÓN — VERIFICACIÓN DE SOLO LECTURA. Si hoy hubiera un
-- objeto de vehicle-files cuyo nombre empieza con `china/`, logística dejaría de
-- poder modificarlo o borrarlo. Esta consulta tiene que devolver 0:
--
--     select count(*) as objetos_con_prefijo_china
--       from storage.objects
--      where bucket_id = 'vehicle-files'
--        and starts_with(name, 'china/');
--
-- Los nombres de vehicle-files salen de `${vehicleId}/${Date.now()}-${archivo}`
-- (vehiculos/queries/vehicle-documents.client.ts y sus equivalentes de logística):
-- empiezan con un uuid, así que 0 es lo esperado. Si diera más de 0, NO se
-- despliega: hay que mirar qué son esos objetos antes de decidir. (La misma consulta,
-- para `parts/`, es la de la cabecera de 20261002290000.)
--
-- LAS POLÍTICAS DE LOGÍSTICA SE ALTERAN, NO SE REEMPLAZAN. ALTER POLICY cambia la
-- expresión en una sola sentencia: no hay un instante sin política (con DROP + CREATE
-- lo hay) ni un nombre que cambie. El rol (TO authenticated) y el comando no se tocan.
-- Se parte de la expresión VIGENTE (la de 20261002290000) y se le INSERTA una
-- condición; nada de lo que decía se reescribe.
--
-- LA EXPRESIÓN. «No empieza con china/» se escribe
-- `NOT COALESCE(starts_with(name, 'china/'), false)`, igual que la de `parts/`:
--   · starts_with y no LIKE: sin comodines que escapar;
--   · el COALESCE es para el nombre NULO: storage.objects.name es nullable y con
--     un NOT starts_with(NULL, …) = NULL la política dejaría de dejar pasar algo que
--     hoy deja pasar. «Cada cosa que hoy se puede, se puede» no admite excepciones
--     por inverosímiles: la sonda lo mide;
--   · es EXACTO: `china/` con la barra y en minúsculas. `china-x/…`, `chinax.pdf` y
--     `China/…` son nombres de afuera y siguen en manos de logística. En UPDATE se
--     acota el nombre viejo (USING) y el nuevo (WITH CHECK): ni se mueve un objeto a
--     china/ ni se lo saca de ahí con la clave equivocada.
--
-- LA LECTURA NO CAMBIA. vehicle_files_select_auth sigue abierta a authenticated por
-- bucket: los archivos se sirven con URL firmada, que necesita ese SELECT. El recorte
-- por unidad lo hace la RLS de china_unit_documents (china.unit.read), igual que en
-- repuestos.
--
-- EL NOMBRE DE UN OBJETO DE CHINA es `china/{unidad}/{uuid}-{archivo}`. La tabla lo
-- verifica: china_unit_documents_storage_path_chk exige el prefijo y que el segundo
-- segmento sea el id de la propia unidad (un documento no puede apuntar al archivo de
-- otra unidad ni a uno de logística o de repuestos).
--
-- NO SE CREA UN BUCKET PROPIO: sería una fila de datos en storage.buckets. Por eso los
-- formatos admitidos y el tope de tamaño son los de vehicle-files.
--
-- BORRAR ES SUAVE Y NO TOCA STORAGE. Como en vehicle_documents y part_item_documents:
-- la fila queda con deleted_at, el objeto queda en el bucket y storage_object_refcount
-- lo sigue contando (un archivo aprobado que habilitó una fase es evidencia). No hay
-- DELETE directo sobre la tabla, y las FK hacia china_units y china_document_types son
-- RESTRICT: una unidad o un tipo con documentos no se borra. Así la «cascada al borrar
-- el registro» de CLAUDE.md no existe: no hay registro que se borre dejando objetos.
--
-- QUIÉN ESCRIBE QUÉ. Una sola clave para subir, aprobar, rechazar y borrar
-- (china.document.write, §6.3). Para que no se pueda falsear quién hizo qué, la tabla
-- no deja escribir uploaded_by / reviewed_by / reviewed_at / deleted_*: los pone un
-- trigger (con auth.uid()) y el borrado, la RPC. Los GRANT por columna lo hacen
-- cumplir.
--
-- LAS FUNCIONES QUE SE REDEFINEN no están en producción (son de C1 y C2, tanda sin
-- desplegar): se redefinen desde su cuerpo vigente en main y un test
-- (china/lib/china-documents-bodies.test.ts) fija qué se conserva línea por línea y
-- qué se agrega o se quita. storage_object_refcount SÍ está en producción: sólo gana
-- una línea.
--
-- PAPELERA. china_unit_documents no referencia ninguna raíz de la papelera (vehicles,
-- catalog_vehicles, office_vehicles, quotes): hereda china_units, que tampoco (sus FK
-- son `queda`). Ninguna función nueva nombra esas tablas.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con firma
-- completa en cada tabla y función de este archivo, incluidas las CREATE OR REPLACE.
-- Toda política nueva lleva TO authenticated.
--
-- DATOS: ninguno (ni tipos de documento ni documentos: los tipos los carga el dueño
-- desde /china/tipos-de-documento). Las claves de permiso entran con ON CONFLICT DO
-- NOTHING.
--
-- AUDITORÍA: el catálogo audita con los verbos de siempre (document_type_created /
-- _updated / _deleted) y se distingue por target_table = 'china_document_types', como
-- la configuración del flujo (§10.4). No hay valores nuevos de log_action.
--
-- REVERSIÓN: ALTER POLICY de las tres de logística con su expresión anterior (la de
-- 20261002290000, una por comando); DROP de las tres políticas *_china;
-- storage_object_refcount y las funciones redefinidas vuelven a sus cuerpos de
-- 20261002290000, 20261003210000 y 20261003230000; DROP de las columnas y constraints
-- nuevos de china_unit_state_requirements; DROP de las funciones, tablas y triggers
-- nuevos; DELETE de las dos claves y vuelta del enforced_at de china.unit.read.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. china_document_types: el catálogo propio
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."china_document_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_document_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_document_types_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);

ALTER TABLE "public"."china_document_types" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_document_types" IS 'Tipos de documento de una unidad China (BL, factura de la fábrica, DUI…), aparte de document_types (USA) y de part_document_types (Repuestos): decisión #6 de docs/flujos-por-origen.md §14. El dueño carga los valores desde /china/tipos-de-documento; ninguna migración los inserta. Lectura: china.unit.read; escritura: china.catalog.write. Es el catálogo de china_unit_documents y de los requisitos de documento de china_unit_state_requirements (FK RESTRICT: un tipo en uso no se borra, se desactiva).';

CREATE UNIQUE INDEX "china_document_types_name_key" ON "public"."china_document_types" USING "btree" (("lower"("btrim"("name"))));

ALTER TABLE "public"."china_document_types"
    ADD CONSTRAINT "china_document_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_document_types"
    ADD CONSTRAINT "china_document_types_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_china_document_types_upd" BEFORE UPDATE ON "public"."china_document_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."china_document_types" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "china_document_types: leer" ON "public"."china_document_types" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.unit.read'::"text") ));

CREATE POLICY "china_document_types: insertar" ON "public"."china_document_types" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('china.catalog.write'::"text") ));

CREATE POLICY "china_document_types: editar" ON "public"."china_document_types" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.catalog.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('china.catalog.write'::"text") ));

CREATE POLICY "china_document_types: eliminar" ON "public"."china_document_types" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('china.catalog.write'::"text") ));

-- anon no recibe ningún privilegio (el default-ACL de un proyecto alojado le daría, y
-- REVOKE … FROM PUBLIC no lo alcanza: docs/PLAN.md «pg_default_acl»).
REVOKE ALL ON TABLE "public"."china_document_types" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_document_types" FROM "anon";
REVOKE ALL ON TABLE "public"."china_document_types" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."china_document_types" TO "authenticated";
GRANT ALL ON TABLE "public"."china_document_types" TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. china_unit_documents: los archivos de una unidad
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."china_unit_documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "unit_id" "uuid" NOT NULL,
    "document_type_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "storage_path" "text",
    "filename" "text",
    "mime_type" "text",
    "size_bytes" bigint,
    "notes" "text",
    "uploaded_by" "uuid",
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "deleted_by" "uuid",
    CONSTRAINT "china_unit_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_unit_documents_status_chk" CHECK (("status" = ANY (ARRAY['pending'::"text", 'uploaded'::"text", 'approved'::"text", 'rejected'::"text"]))),
    CONSTRAINT "china_unit_documents_storage_path_chk" CHECK ((("storage_path" IS NULL) OR ("starts_with"("storage_path", 'china/'::"text") AND ("split_part"("storage_path", '/'::"text", 2) = ("unit_id")::"text")))),
    CONSTRAINT "china_unit_documents_file_chk" CHECK ((("status" = 'pending'::"text") OR ("storage_path" IS NOT NULL))),
    CONSTRAINT "china_unit_documents_size_chk" CHECK ((("size_bytes" IS NULL) OR ("size_bytes" >= 0)))
);

ALTER TABLE "public"."china_unit_documents" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_unit_documents" IS 'Los archivos de una unidad China (docs/flujos-por-origen.md §2.6): mismo formato que part_item_documents y vehicle_documents — estado pending/uploaded/approved/rejected, borrado suave, revisión — con china_document_types como catálogo. Los objetos viven en el bucket vehicle-files bajo china/{unidad}/… (políticas de storage por prefijo con china.document.write). Lectura: china.unit.read (las borradas no se leen); alta y modificación de estado/notas: china.document.write. uploaded_by, reviewed_* y deleted_* los ponen un trigger y la RPC delete_china_unit_document, no el cliente (sin GRANT de esas columnas). Sin DELETE directo: borrar es suave y NO toca Storage. Lo cuenta el evaluador de change_china_unit_state (aprobados y vivos, entre min_files y max_files del requisito) y storage_object_refcount.';
COMMENT ON COLUMN "public"."china_unit_documents"."unit_id" IS 'La unidad. ON DELETE RESTRICT: una unidad con documentos no se borra (delete_china_unit lo cuenta y rechaza con un mensaje legible); la «cascada al borrar el registro» de CLAUDE.md no existe porque el registro no se puede borrar.';
COMMENT ON COLUMN "public"."china_unit_documents"."document_type_id" IS 'El tipo (china_document_types). ON DELETE RESTRICT: delete_china_document_type cuenta esta referencia y rechaza con un mensaje legible; desactivar el tipo en su lugar no toca lo que ya lo usa.';
COMMENT ON COLUMN "public"."china_unit_documents"."status" IS 'pending (esperado, sin archivo; hoy nada lo crea) | uploaded (cargado, sin revisar) | approved (aprobado: es el único estado que cuenta para un requisito) | rejected. Cambiarlo a approved/rejected sella reviewed_by y reviewed_at (trigger).';
COMMENT ON COLUMN "public"."china_unit_documents"."storage_path" IS 'Ruta en el bucket vehicle-files: china/{unidad}/{uuid}-{archivo}. NULL sólo mientras status = pending. El CHECK exige el prefijo china/ y que el segundo segmento sea el id de la propia unidad. Entra en el mapa de storage_object_refcount (STORAGE_REFERENCE_COLUMNS).';
COMMENT ON COLUMN "public"."china_unit_documents"."mime_type" IS 'Formato tal como lo informó el navegador. NULL cuenta como válido para cualquier lista de formatos de un requisito (mismo criterio que vehicle_documents, A5b).';
COMMENT ON COLUMN "public"."china_unit_documents"."uploaded_by" IS 'Quién lo subió. Lo pone el trigger china_unit_documents_stamp con auth.uid(): el cliente no lo escribe.';
COMMENT ON COLUMN "public"."china_unit_documents"."reviewed_by" IS 'Quién lo aprobó o rechazó, sellado por el trigger al cambiar status a approved/rejected (y vaciado si vuelve a otro estado).';
COMMENT ON COLUMN "public"."china_unit_documents"."deleted_at" IS 'Borrado suave (delete_china_unit_document), mismo patrón que vehicle_documents. La fila queda, el objeto de Storage también y storage_object_refcount lo sigue contando.';

ALTER TABLE "public"."china_unit_documents"
    ADD CONSTRAINT "china_unit_documents_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "public"."china_units"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."china_unit_documents"
    ADD CONSTRAINT "china_unit_documents_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."china_document_types"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."china_unit_documents"
    ADD CONSTRAINT "china_unit_documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."china_unit_documents"
    ADD CONSTRAINT "china_unit_documents_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."china_unit_documents"
    ADD CONSTRAINT "china_unit_documents_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Los documentos vivos de una unidad (la lista de la ficha) y los aprobados de un
-- (unidad, tipo) (lo que cuenta el evaluador). La FK al tipo es RESTRICT: sin índice,
-- borrar un tipo recorre la tabla. La FK a la unidad también: delete_china_unit cuenta
-- por unit_id (todas las filas, también las borradas suave).
CREATE INDEX "china_unit_documents_unit_idx" ON "public"."china_unit_documents" USING "btree" ("unit_id");
CREATE INDEX "china_unit_documents_unit_alive_idx" ON "public"."china_unit_documents" USING "btree" ("unit_id") WHERE ("deleted_at" IS NULL);
CREATE INDEX "china_unit_documents_approved_idx" ON "public"."china_unit_documents" USING "btree" ("unit_id", "document_type_id") WHERE (("status" = 'approved'::"text") AND ("deleted_at" IS NULL));
CREATE INDEX "china_unit_documents_type_idx" ON "public"."china_unit_documents" USING "btree" ("document_type_id");

-- Quién subió y quién revisó, sin que el cliente pueda falsearlo (los GRANT por
-- columna de abajo le impiden escribir esas columnas; esto las llena).
CREATE OR REPLACE FUNCTION "public"."stamp_china_unit_document"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    new.uploaded_by := auth.uid();
    if new.status in ('approved', 'rejected') then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status in ('approved', 'rejected') then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    else
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."stamp_china_unit_document"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."stamp_china_unit_document"() IS 'BEFORE INSERT OR UPDATE de china_unit_documents: pone uploaded_by con auth.uid() al insertar, y sella reviewed_by/reviewed_at cuando el estado pasa a approved o rejected (los vacía si vuelve a otro). El cliente no puede escribir esas columnas (sin GRANT). SECURITY INVOKER: usa la identidad de quien llama. docs/flujos-por-origen.md §2.6.';

REVOKE ALL ON FUNCTION "public"."stamp_china_unit_document"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."stamp_china_unit_document"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."stamp_china_unit_document"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."stamp_china_unit_document"() TO "service_role";

CREATE TRIGGER "trg_china_unit_documents_stamp" BEFORE INSERT OR UPDATE ON "public"."china_unit_documents" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_china_unit_document"();
CREATE TRIGGER "trg_china_unit_documents_upd" BEFORE UPDATE ON "public"."china_unit_documents" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- RLS (§7.3): leer con china.unit.read (las borradas no se leen), escribir con
-- china.document.write. Sin política de DELETE: borrar es la RPC.
ALTER TABLE "public"."china_unit_documents" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "china_unit_documents: leer" ON "public"."china_unit_documents" FOR SELECT TO "authenticated"
    USING ((("deleted_at" IS NULL) AND ( SELECT "public"."has_permission"('china.unit.read'::"text") AS "has_permission")));
CREATE POLICY "china_unit_documents: insertar" ON "public"."china_unit_documents" FOR INSERT TO "authenticated"
    WITH CHECK (( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission"));
CREATE POLICY "china_unit_documents: editar" ON "public"."china_unit_documents" FOR UPDATE TO "authenticated"
    USING (( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission"))
    WITH CHECK (( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission"));

REVOKE ALL ON TABLE "public"."china_unit_documents" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."china_unit_documents" FROM "anon";
REVOKE ALL ON TABLE "public"."china_unit_documents" FROM "authenticated";
GRANT SELECT ON TABLE "public"."china_unit_documents" TO "authenticated";
GRANT INSERT ("unit_id", "document_type_id", "status", "storage_path", "filename", "mime_type", "size_bytes", "notes") ON TABLE "public"."china_unit_documents" TO "authenticated";
GRANT UPDATE ("status") ON TABLE "public"."china_unit_documents" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."china_unit_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."china_unit_documents" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. delete_china_unit_document: la única puerta del borrado suave
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.document.write') then
    raise exception 'No tenés permiso para gestionar documentos de unidades China.'
      using errcode = '42501';
  end if;

  update public.china_unit_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'El documento % no existe: puede que ya lo hayan borrado.', p_document_id
      using errcode = '23503';
  end if;
end;
$$;

ALTER FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") IS 'Borrado SUAVE de un documento de una unidad China: deleted_at/deleted_by y nada más. NO toca Storage (el objeto queda y storage_object_refcount lo sigue contando: un archivo aprobado que habilitó una fase es evidencia). Única puerta: china_unit_documents no tiene DELETE ni GRANT de las columnas deleted_*. Documento inexistente o ya borrado 23503. SECURITY DEFINER para no depender de que la política de lectura siga abierta (la RLS esconde las borradas). Gate: china.document.write. docs/flujos-por-origen.md §2.6.';

REVOKE ALL ON FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit_document"("p_document_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. RPC del catálogo china_document_types
-- -----------------------------------------------------------------------------
-- Gemelas de las seis RPC genéricas de /repuestos/catalogos (B1), con un solo
-- catálogo: la puerta «bonita» (mensaje en castellano, auditoría, swap de orden,
-- borrado seguro). Las políticas de escritura por china.catalog.write quedan como
-- defensa en profundidad; una escritura directa por PostgREST pasa la RLS pero no deja
-- auditoría ni valida el orden, y la UI usa siempre las RPC.

CREATE OR REPLACE FUNCTION "public"."create_china_document_type"(
  "p_name" "text",
  "p_description" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_sort_order  integer;
  v_id          uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre no puede estar vacío.' using errcode = '23514';
  end if;

  begin
    select coalesce(max(sort_order), 0) + 10 into v_sort_order from public.china_document_types;

    insert into public.china_document_types (name, description, sort_order, is_active, created_by)
    values (v_name, v_description, v_sort_order, true, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya existe «%» en los tipos de documento de China.', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('document_type_created', auth.uid(), 'china_document_types', v_id,
     jsonb_build_object(
       'name', v_name, 'description', v_description, 'sort_order', v_sort_order));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") IS 'Da de alta un tipo de documento de China (is_active = true, sort_order = max + 10) y audita document_type_created con target_table china_document_types. Valida vacío (23514) y duplicado sin distinguir mayúsculas ni espacios (23505) con mensaje en castellano, también ante una carrera. Gemela de create_parts_catalog_entry. Gate: china.catalog.write.';

CREATE OR REPLACE FUNCTION "public"."update_china_document_type"(
  "p_id" "uuid",
  "p_name" "text",
  "p_description" "text" DEFAULT NULL::"text"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old         public.china_document_types;
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre no puede estar vacío.' using errcode = '23514';
  end if;

  select * into v_old from public.china_document_types where id = p_id for update;
  if not found then
    raise exception 'El tipo de documento % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  if v_old.name = v_name and v_old.description is not distinct from v_description then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  begin
    update public.china_document_types
       set name = v_name, description = v_description, updated_by = auth.uid()
     where id = p_id;
  exception when unique_violation then
    raise exception 'Ya existe «%» en los tipos de documento de China.', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'china_document_types', p_id,
     jsonb_build_object('name', v_old.name, 'description', v_old.description),
     jsonb_build_object('name', v_name, 'description', v_description));
end;
$$;

ALTER FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") IS 'Cambia nombre y descripción de un tipo de documento de China (description NULL la borra) y audita document_type_updated con el antes y el después. Sin cambio real no escribe ni audita. Mismas validaciones que la alta. Gemela de update_parts_catalog_entry. Gate: china.catalog.write.';

CREATE OR REPLACE FUNCTION "public"."set_china_document_type_active"(
  "p_id" "uuid",
  "p_is_active" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old public.china_document_types;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_document_types where id = p_id for update;
  if not found then
    raise exception 'El tipo de documento % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  if v_old.is_active = p_is_active then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  update public.china_document_types
     set is_active = p_is_active, updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'china_document_types', p_id,
     jsonb_build_object('name', v_old.name, 'is_active', v_old.is_active),
     jsonb_build_object('name', v_old.name, 'is_active', p_is_active));
end;
$$;

ALTER FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) IS 'Desactiva (false) o reactiva (true) un tipo de documento de China y audita document_type_updated. No chequea referencias: desactivar no destruye nada, el tipo sigue siendo válido para lo que ya lo usa y sólo deja de ofrecerse al subir un archivo nuevo. Gemela de set_parts_catalog_entry_active. Gate: china.catalog.write.';

CREATE OR REPLACE FUNCTION "public"."swap_china_document_type_sort_order"(
  "p_id_a" "uuid",
  "p_id_b" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_a public.china_document_types;
  v_b public.china_document_types;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  if p_id_a = p_id_b then
    return;
  end if;

  -- Un solo candado, en orden de id: dos swaps cruzados no se esperan el uno al otro.
  perform 1 from public.china_document_types where id in (p_id_a, p_id_b) order by id for update;
  select * into v_a from public.china_document_types where id = p_id_a;
  select * into v_b from public.china_document_types where id = p_id_b;

  if v_a.id is null or v_b.id is null then
    raise exception 'El tipo de documento no existe: puede que ya lo hayan borrado.'
      using errcode = '23503';
  end if;

  update public.china_document_types set sort_order = v_b.sort_order, updated_by = auth.uid() where id = p_id_a;
  update public.china_document_types set sort_order = v_a.sort_order, updated_by = auth.uid() where id = p_id_b;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'china_document_types', p_id_a,
     jsonb_build_object('name', v_a.name, 'sort_order', v_a.sort_order),
     jsonb_build_object('name', v_a.name, 'sort_order', v_b.sort_order)),
    ('document_type_updated', auth.uid(), 'china_document_types', p_id_b,
     jsonb_build_object('name', v_b.name, 'sort_order', v_b.sort_order),
     jsonb_build_object('name', v_b.name, 'sort_order', v_a.sort_order));
end;
$$;

ALTER FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") IS 'Intercambia sort_order entre dos tipos de documento de China (mover arriba/abajo) y audita document_type_updated por cada uno. Swap y no un número suelto: nunca genera un orden duplicado que no existiera ya. Gemela de swap_parts_catalog_sort_order. Gate: china.catalog.write.';

-- Cuántas filas referencian cada tipo. Usa el mismo armado por pg_constraint que los
-- catálogos de repuestos (toda FK de una sola columna hacia la tabla, sin importar su
-- ON DELETE): hoy son china_unit_documents.document_type_id y
-- china_unit_state_requirements.document_type_id, y la que nazca después se cuenta sola.
CREATE OR REPLACE FUNCTION "public"."get_china_document_type_reference_counts"()
RETURNS TABLE("entry_id" "uuid", "reference_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_sql text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  v_sql := public._parts_catalog_reference_sql('china_document_types');
  if v_sql is null then
    return;
  end if;

  return query execute
    'select r.entry_id, sum(r.reference_count)::bigint from (' || v_sql || ') r group by r.entry_id';
end;
$$;

ALTER FUNCTION "public"."get_china_document_type_reference_counts"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_china_document_type_reference_counts"() IS 'Cuenta cuántas filas referencian cada tipo de documento de China, incluidas las que RLS oculta (borrado suave). Sólo expone agregados a china.catalog.write; delete_china_document_type vuelve a comprobarlo bajo candado. Gemela de get_parts_catalog_reference_counts.';

CREATE OR REPLACE FUNCTION "public"."delete_china_document_type"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old   public.china_document_types;
  v_sql   text;
  v_count bigint := 0;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.catalog.write') then
    raise exception 'No tenés permiso para editar los tipos de documento de China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_document_types where id = p_id for update;
  if not found then
    raise exception 'El tipo de documento % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  v_sql := public._parts_catalog_reference_sql('china_document_types');
  if v_sql is not null then
    execute 'select coalesce(sum(r.reference_count), 0)::bigint from (' || v_sql || ') r where r.entry_id = $1'
      into v_count using p_id;
  end if;
  if v_count > 0 then
    raise exception 'No se puede borrar «%»: está en uso (% referencia(s)). Podés desactivarlo en su lugar: deja de ofrecerse y no toca lo que ya lo usa.',
      v_old.name, v_count using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('document_type_deleted', auth.uid(), 'china_document_types', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'description', v_old.description,
       'sort_order', v_old.sort_order,
       'is_active', v_old.is_active));

  delete from public.china_document_types where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_china_document_type"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_china_document_type"("p_id" "uuid") IS 'Borra físicamente un tipo de documento de China sólo cuando ninguna FK de ninguna tabla lo referencia (cuenta todas las filas, también las de borrado suave) y audita document_type_deleted. Mismo patrón que delete_parts_catalog_entry: la lista de referencias sale de pg_constraint. Gate: china.catalog.write.';

REVOKE ALL ON FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_china_document_type"("p_name" "text", "p_description" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_china_document_type"("p_id" "uuid", "p_name" "text", "p_description" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_document_type_active"("p_id" "uuid", "p_is_active" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."swap_china_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_china_document_type_reference_counts"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."get_china_document_type_reference_counts"() FROM "anon";
GRANT ALL ON FUNCTION "public"."get_china_document_type_reference_counts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_china_document_type_reference_counts"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_china_document_type"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_document_type"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_document_type"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_document_type"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. china_unit_state_requirements: el tipo `document`
-- -----------------------------------------------------------------------------
-- Columnas y CHECK aditivos (C1 los dejó para este paso). Defaults constantes: no
-- reescriben la tabla ni piden UPDATE. Las filas de dato y de espera que ya existan
-- siguen siendo válidas (document_type_id NULL, min 1, sin tope ni formato).

ALTER TABLE "public"."china_unit_state_requirements"
    ADD COLUMN "document_type_id" "uuid",
    ADD COLUMN "min_files" integer DEFAULT 1 NOT NULL,
    ADD COLUMN "max_files" integer,
    ADD COLUMN "allowed_mime_types" "text"[];

ALTER TABLE "public"."china_unit_state_requirements"
    DROP CONSTRAINT "china_unit_state_requirements_kind_check";

ALTER TABLE "public"."china_unit_state_requirements"
    ADD CONSTRAINT "china_unit_state_requirements_kind_check" CHECK (("kind" = ANY (ARRAY['field'::"text", 'wait'::"text", 'document'::"text"]))),
    ADD CONSTRAINT "china_unit_state_requirements_document_type_id_check" CHECK ((("kind" = 'document'::"text") = ("document_type_id" IS NOT NULL))),
    ADD CONSTRAINT "china_unit_state_requirements_min_files_check" CHECK (("min_files" >= 1)),
    ADD CONSTRAINT "china_unit_state_requirements_max_files_check" CHECK ((("max_files" IS NULL) OR ("max_files" >= "min_files"))),
    ADD CONSTRAINT "china_unit_state_requirements_allowed_mime_types_check" CHECK ((("allowed_mime_types" IS NULL) OR ("cardinality"("allowed_mime_types") > 0))),
    ADD CONSTRAINT "china_unit_state_requirements_state_doc_key" UNIQUE ("state_id", "document_type_id");

-- RESTRICT: un tipo pedido por una fase no se borra (delete_china_document_type cuenta
-- esta referencia y avisa; la FK es la red). Índice para ese conteo.
ALTER TABLE "public"."china_unit_state_requirements"
    ADD CONSTRAINT "china_unit_state_requirements_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."china_document_types"("id") ON DELETE RESTRICT;

CREATE INDEX "china_unit_state_requirements_document_type_id_idx" ON "public"."china_unit_state_requirements" USING "btree" ("document_type_id");

COMMENT ON TABLE "public"."china_unit_state_requirements" IS 'Qué pide una fase del flujo China para ENTRAR: un documento aprobado (kind = document, con cantidad y formatos), un dato cargado (kind = field, catálogo en _china_unit_state_requirement_fields(): las claves unit.* desde C2) o una espera a una fase del flujo de Repuestos (kind = wait, §3.2). Los documentos llegaron con C5 (columnas y CHECK de kind aditivos). FK CASCADE hacia la fase (se van con ella), RESTRICT hacia part_states (la espera es configuración del otro flujo: delete_part_state cuenta y avisa) y RESTRICT hacia china_document_types (borrar un tipo en uso cuenta y avisa). La validación del dato y de los formatos la hace el trigger trg_china_unit_state_requirements_shape_guard.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."kind" IS 'document: document_type_id manda. field: field_key manda (catálogo: _china_unit_state_requirement_fields(), las claves unit.* desde C2). wait: wait_part_state_id manda — una espera a una fase del flujo de Repuestos (docs/flujos-por-origen.md §3.2); change_china_unit_state la evalúa desde C2, pero ninguna unidad puede tener proyecto de repuestos hasta C6, así que hasta entonces no aplica.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."document_type_id" IS 'Sólo kind = document: el tipo (china_document_types) que hay que tener aprobado para entrar a esta fase. FK RESTRICT.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."min_files" IS 'Sólo document: cantidad mínima de archivos aprobados y vivos del tipo pedido.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."max_files" IS 'Sólo document: tope de archivos aprobados y vivos. NULL = sin tope.';
COMMENT ON COLUMN "public"."china_unit_state_requirements"."allowed_mime_types" IS 'Sólo document: subconjunto de storage.buckets(''vehicle-files'').allowed_mime_types (los documentos de China viven en ese bucket bajo china/, §2.6). NULL = lo que acepte el bucket.';

-- El trigger de forma, con la validación de los formatos contra el bucket y la regla de
-- que una espera no tiene cantidad ni formato (las dos de la gemela de Repuestos).
CREATE OR REPLACE FUNCTION "public"."enforce_china_unit_state_requirement_shape"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_bucket_mimes text[];
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._china_unit_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo China.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  -- Una espera no tiene cantidad ni formato (docs/flujos-por-origen.md §3.2). Los
  -- defaults ya lo cumplen; esto es para quien inserta directo (la política de
  -- escritura deja insertar, y este trigger es la única puerta que no se saltea).
  IF NEW.kind = 'wait' AND (
       NEW.min_files <> 1 OR NEW.max_files IS NOT NULL OR NEW.allowed_mime_types IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.'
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

ALTER FUNCTION "public"."enforce_china_unit_state_requirement_shape"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() IS 'Valida china_unit_state_requirements.field_key contra _china_unit_state_requirement_fields(), allowed_mime_types contra storage.buckets(''vehicle-files'') y que una espera (kind = wait) no traiga cantidad ni formato. SECURITY DEFINER (lección de A5b): authenticated no lee storage.buckets, y un trigger común leería NULL. Que la fase esperada exista lo hace la FK; que kind = wait y wait_part_state_id vayan juntos, y kind = document y document_type_id, los CHECK. Es la única puerta que no se puede saltear: la política de escritura deja insertar directo. docs/flujos-por-origen.md §2.6, §3.2.';

REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_china_unit_state_requirement_shape"() TO "service_role";

-- ── add_china_unit_state_requirement ─────────────────────────────────────────
-- El cuerpo de C1 con la rama de documento de add_part_state_requirement: lo que C1
-- rechazaba (22023) ahora se valida y se guarda.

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

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.china_document_types where id = v_doc_id;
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

    -- Un mismo tipo dos veces en la misma fase rompería el medidor aprobados/esperados.
    if exists (select 1 from public.china_unit_state_requirements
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

    select label into v_doc_name from public._china_unit_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo China.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.china_unit_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.china_unit_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'china_unit_state_requirements', v_id,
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

ALTER FUNCTION "public"."add_china_unit_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_china_unit_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) IS 'Agrega un china_unit_state_requirements de documento (contra china_document_types) o de dato (contra _china_unit_state_requirement_fields()) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. La espera tiene su RPC (add_china_unit_state_wait). Gemela de add_part_state_requirement. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_china_unit_state_requirement"("uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]) TO "service_role";

-- ── set_china_unit_state_requirement_blocking ────────────────────────────────
-- El cuerpo de C1 con UNA rama más: un documento se nombra por su tipo.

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
  elsif v_old.kind = 'document' then
    select name into v_doc_name from public.china_document_types where id = v_old.document_type_id;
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

COMMENT ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea china_unit_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento, dato o espera a una fase de Repuestos, nunca NULL). Sin cambio real no escribe ni audita. Inexistente 23503. Gemela de set_part_state_requirement_blocking. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

-- ── set_china_unit_state_requirement_shape ───────────────────────────────────
-- Lo que C1 rechazaba siempre («no pide un documento») ahora edita la cantidad y los
-- formatos de un requisito de documento, con las reglas de set_part_state_requirement_shape.

CREATE OR REPLACE FUNCTION "public"."set_china_unit_state_requirement_shape"(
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

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  select * into v_old from public.china_unit_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.kind <> 'document' then
    raise exception 'Este requisito no pide un documento: no tiene cantidad ni formato para editar.'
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

  select name into v_state_name from public.china_unit_states where id = v_old.state_id;
  select name into v_doc_name   from public.china_document_types where id = v_old.document_type_id;

  update public.china_unit_state_requirements
     set min_files = v_min_files,
         max_files = p_max_files,
         allowed_mime_types = p_allowed_mime_types
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'china_unit_state_requirements', p_id,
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

ALTER FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) IS 'Reemplaza min_files/max_files/allowed_mime_types de un requisito kind = document ya creado y audita state_requirement_updated. Reemplazo completo, no patch: NULL es un valor real para max_files y formatos. Un requisito de dato o de espera 22023; min < 1, max < min, lista vacía 23514. No afecta a lo que ya entró a la fase: se evalúa sólo al entrar. Gemela de set_part_state_requirement_shape. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_unit_state_requirement_shape"("p_id" "uuid", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) TO "service_role";

-- ── remove_china_unit_state_requirement ──────────────────────────────────────
-- El cuerpo de C1 con una rama más y el id del tipo en la auditoría (C1 lo dejaba NULL).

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
  elsif v_old.kind = 'document' then
    select name into v_doc_name from public.china_document_types where id = v_old.document_type_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'china_unit_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.china_unit_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") IS 'Borra un china_unit_state_requirements y audita state_requirement_deleted con un nombre legible (documento, dato o espera a una fase de Repuestos, nunca NULL). El insert de auditoría va ANTES del delete. Inexistente 23503. Gemela de remove_part_state_requirement. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_china_unit_state_requirement"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. change_china_unit_state: la rama de documentos
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261003230000 (C2) con la cuenta real de documentos de
-- change_part_item_state (B6 + E2) y los mismos ocho mensajes combinados. La cuenta es
-- la de change_vehicle_state (A5b): un requisito se cumple si la cantidad de archivos
-- APROBADOS, VIVOS, del tipo pedido y de un formato admitido está entre min_files y
-- max_files. Subido-sin-aprobar no cuenta; pasarse del tope también deja el requisito
-- sin cumplir. Un archivo con mime_type NULL cuenta para CUALQUIER lista de formatos.
-- change_china_units_state llama a ésta por unidad.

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
  v_missing_docs   text;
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
  -- DOCUMENTOS (C5) — la cuenta real, con las MISMAS reglas que change_vehicle_state
  -- (A5b) y change_part_item_state (B6): un requisito se cumple si la cantidad de
  -- archivos APROBADOS, VIVOS, del tipo pedido y de un formato admitido está entre
  -- min_files y max_files. Subido-sin-aprobar no cuenta; pasarse del tope también
  -- deja el requisito sin cumplir. Un archivo con mime_type NULL cuenta para
  -- CUALQUIER lista de formatos: no se lo excluye por falta de dato, sólo si su
  -- mime_type está presente Y no está en la lista.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (req.allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.china_unit_state_requirements req
      join public.china_document_types dt on dt.id = req.document_type_id
      left join public.china_unit_documents pd
             on pd.unit_id = p_unit_id
            and pd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Misma prioridad que en vehículos cuando varias faltas aplican a la
             -- vez: tope excedido, después formato, después cantidad.
             when max_files is not null and n_matching > max_files
               then format(' (hay %s, máx. %s)', n_matching, max_files)
             when allowed_mime_types is not null
               then format(' (sólo %s)', array_to_string(allowed_mime_types, '/'))
             when min_files > 1
               then format(' (%s de %s)', n_matching, min_files)
             else ''
           end,
           ', ' order by doc_name
         )
    into v_missing_docs
    from doc_reqs
   where n_matching < min_files or (max_files is not null and n_matching > max_files);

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
    if v_missing_docs is not null and v_missing_fields is not null then
      raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_fields, v_missing_waits;
    elsif v_missing_docs is not null then
      raise exception 'Faltan documentos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_waits;
    elsif v_missing_fields is not null then
      raise exception 'Faltan datos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_fields, v_missing_waits;
    else
      raise exception 'Faltan esperas obligatorias para "%": %', v_dest.name, v_missing_waits;
    end if;
  end if;

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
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

COMMENT ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UNA unidad China a otra fase del flujo China. La secuencia y los mensajes de change_part_item_state (destino inexistente, inactivo, transición inexistente y requisitos: P0001): sesión y bloqueo; china.unit.advance (42501); la unidad FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino: documentos (C5: la cuenta de archivos aprobados, vivos y de formato admitido de china_unit_documents entre min_files y max_files, con las mismas reglas que change_vehicle_state — un mime_type NULL cuenta —), datos (_china_unit_field_is_set) y esperas a Repuestos (_china_unit_parts_wait_facts, que hoy no aplica a ninguna unidad). Después, en la misma transacción: UPDATE de current_state_id, china_unit_state_history con la nota y auditoría china_unit_state_changed. Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: china.unit.advance. docs/flujos-por-origen.md §2.2, §2.6, §6.3.';

REVOKE ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_china_unit_state"("p_unit_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. delete_china_unit: «sin documentos» (§2.5)
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261003230000 con UNA cuenta más. Cuenta TODAS las filas, también las
-- borradas suave: la FK RESTRICT las ve igual, y un archivo borrado es respaldo.

CREATE OR REPLACE FUNCTION "public"."delete_china_unit"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old       record;
  v_history   integer;
  v_documents integer;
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

  -- Ni se borra una unidad con documentos (C5, §2.5): son evidencia, y los de borrado suave
  -- también cuentan (la fila y el archivo se conservan).
  select count(*) into v_documents
    from public.china_unit_documents d
   where d.unit_id = p_id;
  if v_documents > 0 then
    raise exception 'No se puede borrar la unidad «%»: tiene % %. Los documentos son respaldo y se conservan; seguí su flujo hasta una fase final.',
      v_old.model_label, v_documents,
      case when v_documents = 1 then 'documento' else 'documentos' end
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
    -- Un proyecto de repuestos (C6): su FK RESTRICT lo frena sin que esta función lo conozca
    -- todavía.
    raise exception 'No se puede borrar la unidad «%»: todavía tiene datos que dependen de ella.',
      v_old.model_label using errcode = '23514';
  end;
end;
$$;

COMMENT ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") IS 'Borra de verdad una unidad China y audita china_unit_deleted. Sólo si no tiene más historial que el de su alta (23514, con el número de movimientos) y ningún documento (C5: 23514, con la cantidad; los de borrado suave también cuentan); el proyecto de repuestos (C6) se suma con su paso, y mientras tanto su FK RESTRICT es la red (se atrapa el 23503 con un mensaje legible). Su transporte e historial se van en CASCADE. Borrar devuelve su lugar a la venta: la cota cuenta las unidades que existen. Es la única puerta: china_units no tiene política ni GRANT de DELETE. FOR UPDATE antes de contar. Gate: china.unit.write. docs/flujos-por-origen.md §2.5.';

REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. storage_object_refcount: la rama de vehicle-files suma china_unit_documents
-- -----------------------------------------------------------------------------
-- ESTÁ EN PRODUCCIÓN. Cuerpo vigente (20261002290000) con UNA línea más. Cuenta TODAS las
-- filas, también las borradas suave: conservador a propósito.

CREATE OR REPLACE FUNCTION "public"."storage_object_refcount"("p_bucket" "text", "p_path" "text")
 RETURNS integer
 LANGUAGE "plpgsql"
 STABLE
 SECURITY DEFINER
 SET "search_path" TO 'public'
AS $$
declare
  v_n integer;
begin
  if p_path is null or p_path = '' then
    raise exception 'storage_object_refcount: hace falta un path.';
  end if;

  case p_bucket
    when 'catalog' then
      select count(*) into v_n from public.catalog_vehicle_images
       where public.storage_path_from_public_url('catalog', url) = p_path;
    when 'office' then
      select count(*) into v_n from public.office_vehicle_images
       where public.storage_path_from_public_url('office', url) = p_path;
    when 'catalog-files' then
      select count(*) into v_n from public.catalog_vehicle_files
       where storage_path = p_path;
    when 'vehicle-files' then
      select (select count(*) from public.vehicle_documents where storage_path = p_path)
           + (select count(*) from public.vehicle_expenses  where receipt_storage_path = p_path)
           + (select count(*) from public.part_item_documents where storage_path = p_path)
           + (select count(*) from public.china_unit_documents where storage_path = p_path)
        into v_n;
    when 'quote-files' then
      select (select count(*) from public.quote_attachments where storage_path = p_path)
           + (select count(*) from public.quote_invoices   where storage_path = p_path)
        into v_n;
    else
      raise exception 'storage_object_refcount: el bucket % no está en el mapa de referencias (docs/papelera-vehiculos.md §4.2). Decidí quién lo referencia antes de barrerlo.', p_bucket;
  end case;

  return v_n;
end;
$$;

ALTER FUNCTION "public"."storage_object_refcount"("text", "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."storage_object_refcount"("text", "text") IS 'Cuántas filas de public referencian todavía el objeto `p_bucket/p_path` (docs/papelera-vehiculos.md §4.2). El mapa vive acá y en ningún otro lado: lo usan los cleanupOrphan* de las actions (capa 3 de CLAUDE.md), el rollback de la subida de documentos de repuestos y de China y la edge function trash-storage-gc antes de borrar (capa 4). Cuenta TODAS las filas —las de otros lotes de la papelera, que pueden restaurarse, y las borradas suave, que siguen siendo evidencia—: conservador a propósito, porque equivocarse para arriba cuesta un objeto de más y para abajo una foto rota o un DUI perdido. vehicle-files suma vehicle_documents, vehicle_expenses, (B6) part_item_documents y (C5) china_unit_documents. SECURITY DEFINER para que el conteo no dependa de que una policy de lectura siga abierta. Un bucket fuera del mapa levanta excepción, nunca devuelve 0.';

REVOKE ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 9. Storage: políticas del bucket vehicle-files por prefijo
-- -----------------------------------------------------------------------------

-- Logística, acotada a «ni parts/ ni china/». ALTER, no DROP + CREATE (ver cabecera).
-- Se parte de la expresión vigente (20261002290000) y se le INSERTA la condición de china/.
ALTER POLICY "vehicle_files_insert_logistics" ON "storage"."objects"
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND (NOT COALESCE("starts_with"("name", 'china/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

ALTER POLICY "vehicle_files_update_logistics" ON "storage"."objects"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND (NOT COALESCE("starts_with"("name", 'china/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")))
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND (NOT COALESCE("starts_with"("name", 'china/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

ALTER POLICY "vehicle_files_delete_logistics" ON "storage"."objects"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND (NOT COALESCE("starts_with"("name", 'china/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

-- China: sólo china/, sólo con china.document.write.
CREATE POLICY "vehicle_files_insert_china" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated"
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'china/'::"text") AND ( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission")));

CREATE POLICY "vehicle_files_update_china" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'china/'::"text") AND ( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission")))
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'china/'::"text") AND ( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission")));

CREATE POLICY "vehicle_files_delete_china" ON "storage"."objects" AS PERMISSIVE FOR DELETE TO "authenticated"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'china/'::"text") AND ( SELECT "public"."has_permission"('china.document.write'::"text") AS "has_permission")));

-- -----------------------------------------------------------------------------
-- 10. Claves de permiso
-- -----------------------------------------------------------------------------
-- china.unit.read suma las dos tablas nuevas a su enforced_at (UPDATE de metadatos del
-- catálogo, idempotente; precedente: B6 con parts.project.read).
UPDATE "public"."permissions"
   SET "enforced_at" = 'rls:china_units(select), rls:china_unit_transport(select), rls:china_unit_state_history(select), rls:china_quote_units(select), rls:china_unit_documents(select), rls:china_document_types(select), fn:china_unit_waits'
 WHERE "key" = 'china.unit.read';

INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'china.document.write', 'china', 'document', 'write',
    'Gestionar documentos de unidades China',
    'Subir, aprobar, rechazar y borrar los archivos de una unidad China (un BL, una factura de la fábrica, el DUI). Los archivos viven en china/ del bucket de documentos: esta clave no toca nada fuera de ese prefijo, y logistics.document.write no toca nada dentro de él.',
    'rls:china_unit_documents(insert,update), fn:delete_china_unit_document, storage:vehicle-files(china/: insert,update,delete)',
    430
  ),
  (
    'china.catalog.write', 'china', 'catalog', 'write',
    'Editar tipos de documento China',
    'Crear, renombrar, ordenar, desactivar y borrar los tipos de documento de las unidades China desde /china/tipos-de-documento. Es el catálogo propio de China: no toca el de USA (logistics.catalog.write) ni el de Repuestos (parts.catalog.write).',
    'rls:china_document_types(insert,update,delete), fn:create_china_document_type, fn:update_china_document_type, fn:set_china_document_type_active, fn:swap_china_document_type_sort_order, fn:get_china_document_type_reference_counts, fn:delete_china_document_type',
    440
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales): dueño y admin; el asesor, ninguna (§14 #5).
-- Con el trigger del guardián deshabilitado alrededor: este INSERT sólo AGREGA claves, nunca
-- quita ninguna de las rbac.* — mismo patrón y misma razón que B1, B6, C1 y C2.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'china.document.write'),
  ('owner', 'china.catalog.write'),
  ('admin', 'china.document.write'),
  ('admin', 'china.catalog.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
