-- =============================================================================
-- 20261002290000 — Repuestos B6: documentos de repuestos
-- -----------------------------------------------------------------------------
-- B6 de docs/repuestos-y-flujos.md (§2.2, §5.1, §6.4, §6.7, §12). Un repuesto
-- puede tener archivos (un DUI, una factura, fotos de la pieza) y una fase puede
-- pedirlos como requisito bloqueante. Hasta B5 el requisito de documento de
-- repuestos «no se cumplía nunca» porque no había dónde contar archivos.
--
-- QUÉ ENTRA
--   1. part_item_documents: la tabla de archivos de un repuesto (mismo formato
--      que vehicle_documents: estado pending/uploaded/approved/rejected, borrado
--      suave, revisión), con part_document_types como catálogo.
--   2. delete_part_item_document: la única puerta del borrado suave.
--   3. La clave parts.document.write, concedida a owner y admin.
--   4. Las políticas de storage.objects del bucket vehicle-files POR PREFIJO:
--        · tres nuevas (insertar/modificar/borrar) para `parts/…` con
--          parts.document.write;
--        · las tres de logística (que ya existen y están en producción) ACOTADAS a
--          «no `parts/`», para que logistics.document.write no suba ni borre
--          archivos de repuestos.
--   5. storage_object_refcount suma part_item_documents.storage_path a la rama de
--      vehicle-files (la columna entra en STORAGE_REFERENCE_COLUMNS).
--   6. change_part_item_state: la rama de documentos que B3b dejó como «nunca se
--      cumple» pasa a contar de verdad, con las mismas reglas que
--      change_vehicle_state (A5b). Es el ÚNICO cambio de ese cuerpo.
--
-- ⚠ ANTES DE DESPLEGAR A PRODUCCIÓN — VERIFICACIÓN DE SOLO LECTURA. Las políticas
-- de logística están en producción y la gente sube documentos todos los días. Lo
-- único que esta migración le quita a logistics.document.write es el prefijo
-- `parts/`; si hoy hubiera un objeto de vehicle-files cuyo nombre empieza así,
-- logística dejaría de poder modificarlo o borrarlo. Esta consulta tiene que
-- devolver 0:
--
--     select count(*) as objetos_con_prefijo_parts
--       from storage.objects
--      where bucket_id = 'vehicle-files'
--        and starts_with(name, 'parts/');
--
-- Los nombres de vehicle-files salen de `${vehicleId}/${Date.now()}-${archivo}`
-- (vehiculos/queries/vehicle-documents.client.ts, y sus equivalentes de
-- logística): empiezan con un uuid, así que 0 es lo esperado. Si diera más de 0,
-- NO se despliega: hay que mirar qué son esos objetos antes de decidir.
--
-- LAS POLÍTICAS DE LOGÍSTICA SE ALTERAN, NO SE REEMPLAZAN. ALTER POLICY cambia la
-- expresión de la política en una sola sentencia: no hay un instante sin política
-- (con DROP + CREATE lo hay si algún día se separa en dos migraciones) ni un
-- nombre que cambie. El rol (TO authenticated) y el comando no se tocan.
--
-- LA EXPRESIÓN. «No empieza con parts/» se escribe
-- `NOT COALESCE(starts_with(name, 'parts/'), false)`:
--   · starts_with y no LIKE: sin comodines que escapar, y lo que dice es lo que
--     hace;
--   · el COALESCE es para el nombre NULO. storage.objects.name es nullable, y con
--     un NOT starts_with(NULL, …) = NULL la política dejaría de dejar pasar algo
--     que hoy deja pasar. Nadie sube un objeto sin nombre (la Storage API siempre
--     lo pone), pero «cada cosa que hoy se puede, se puede» no admite excepciones
--     por inverosímiles: la sonda lo mide;
--   · es EXACTO: `parts/` con la barra y en minúsculas. `partsx.pdf`,
--     `parts-sonda/…` y `Parts/…` son nombres de afuera y siguen en manos de
--     logística. En UPDATE se acota el nombre viejo (USING) y el nuevo (WITH
--     CHECK): ni se mueve un objeto a parts/ ni se lo saca de ahí con la clave
--     equivocada.
--
-- LA LECTURA NO CAMBIA. vehicle_files_select_auth sigue abierta a authenticated por
-- bucket (§6.4): los archivos se sirven con URL firmada, que necesita ese SELECT.
--
-- EL NOMBRE DE UN OBJETO DE REPUESTOS es `parts/{proyecto}/{ítem}/{uuid}-{archivo}`.
-- La tabla lo verifica en parte: part_item_documents_storage_path_chk exige el
-- prefijo y que el tercer segmento sea el id del propio ítem (un documento no
-- puede apuntar al archivo de otro ítem ni a uno de logística). El proyecto no se
-- verifica (un CHECK no lee otras tablas) y no hace falta: sólo ordena el bucket.
--
-- NO SE CREA UN BUCKET PROPIO: sería una fila de datos en storage.buckets, fuera
-- de la excepción acordada (§6.4). Por eso los formatos admitidos y el tope de
-- tamaño son los de vehicle-files.
--
-- BORRAR ES SUAVE Y NO TOCA STORAGE. Como en vehicle_documents: la fila queda
-- con deleted_at, el objeto queda en el bucket y storage_object_refcount lo sigue
-- contando (conservador a propósito: un archivo aprobado que habilitó una fase es
-- evidencia). No hay DELETE directo sobre la tabla (ni GRANT ni política), y las
-- FK de part_item_documents hacia part_items y part_document_types son RESTRICT:
-- un repuesto o un tipo con documentos no se borra (delete_part_item atrapa el
-- 23503 y lo traduce; delete_parts_catalog_entry cuenta la referencia sola, sale
-- de pg_constraint). Así la «cascada al borrar el registro» de CLAUDE.md no
-- existe: no hay registro que se borre dejando objetos.
--
-- QUIÉN ESCRIBE QUÉ. Una sola clave para subir, aprobar, rechazar y borrar
-- (parts.document.write, §5.1). Para que no se pueda falsear quién hizo qué, la
-- tabla no deja escribir uploaded_by / reviewed_by / reviewed_at / deleted_*:
-- los pone un trigger (BEFORE INSERT/UPDATE, con auth.uid()) y el borrado, la
-- RPC. Los GRANT por columna (el patrón de part_items) lo hacen cumplir: el
-- cliente sólo puede insertar item/tipo/estado/archivo/notas y modificar
-- estado y notas.
--
-- PAPELERA. part_item_documents no referencia ninguna raíz de la papelera
-- (vehicles, catalog_vehicles, office_vehicles, quotes): hereda part_items, que
-- tampoco (part_projects.vehicle_id es `queda`). Ninguna función nueva nombra
-- esas tablas en su cuerpo.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con
-- firma completa en cada tabla y función de este archivo, incluidas las que son
-- CREATE OR REPLACE (change_part_item_state, storage_object_refcount). Toda
-- política nueva lleva TO authenticated.
--
-- DATOS: ninguno (ni catálogos ni documentos). Las claves de permiso entran con
-- ON CONFLICT DO NOTHING.
--
-- REVERSIÓN: ALTER POLICY de las tres de logística con su expresión anterior
-- (bucket_id = 'vehicle-files' AND has_permission('logistics.document.write'),
-- una por comando); DROP de las tres políticas *_parts; storage_object_refcount y
-- change_part_item_state vuelven a sus cuerpos de 20260918160000 y
-- 20261002220000; DROP de delete_part_item_document, de la tabla y de su trigger;
-- DELETE de la clave y vuelta del enforced_at de parts.project.read.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. part_item_documents
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_item_documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "item_id" "uuid" NOT NULL,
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
    CONSTRAINT "part_item_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_item_documents_status_chk" CHECK (("status" = ANY (ARRAY['pending'::"text", 'uploaded'::"text", 'approved'::"text", 'rejected'::"text"]))),
    CONSTRAINT "part_item_documents_storage_path_chk" CHECK ((("storage_path" IS NULL) OR ("starts_with"("storage_path", 'parts/'::"text") AND ("split_part"("storage_path", '/'::"text", 3) = ("item_id")::"text")))),
    CONSTRAINT "part_item_documents_file_chk" CHECK ((("status" = 'pending'::"text") OR ("storage_path" IS NOT NULL))),
    CONSTRAINT "part_item_documents_size_chk" CHECK ((("size_bytes" IS NULL) OR ("size_bytes" >= 0)))
);

ALTER TABLE "public"."part_item_documents" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_item_documents" IS 'Los archivos de un repuesto (§6.4 de docs/repuestos-y-flujos.md): mismo formato que vehicle_documents — estado pending/uploaded/approved/rejected, borrado suave, revisión — con part_document_types como catálogo. Los objetos viven en el bucket vehicle-files bajo parts/{proyecto}/{ítem}/… (políticas de storage por prefijo con parts.document.write). Lectura: parts.project.read (las borradas no se leen); alta y modificación de estado/notas: parts.document.write. uploaded_by, reviewed_* y deleted_* los ponen un trigger y la RPC delete_part_item_document, no el cliente (sin GRANT de esas columnas). Sin DELETE directo: borrar es suave y NO toca Storage. Lo cuenta el evaluador de change_part_item_state (aprobados y vivos, entre min_files y max_files del requisito) y storage_object_refcount.';
COMMENT ON COLUMN "public"."part_item_documents"."item_id" IS 'El repuesto. ON DELETE RESTRICT: un repuesto con documentos no se borra (delete_part_item atrapa el 23503); la «cascada al borrar el registro» de CLAUDE.md no existe porque el registro no se puede borrar.';
COMMENT ON COLUMN "public"."part_item_documents"."document_type_id" IS 'El tipo (part_document_types). ON DELETE RESTRICT: delete_parts_catalog_entry cuenta esta referencia y rechaza con un mensaje legible; desactivar el tipo en su lugar no toca lo que ya lo usa.';
COMMENT ON COLUMN "public"."part_item_documents"."status" IS 'pending (esperado, sin archivo; hoy nada lo crea) | uploaded (cargado, sin revisar) | approved (aprobado: es el único estado que cuenta para un requisito) | rejected. Cambiarlo a approved/rejected sella reviewed_by y reviewed_at (trigger).';
COMMENT ON COLUMN "public"."part_item_documents"."storage_path" IS 'Ruta en el bucket vehicle-files: parts/{proyecto}/{ítem}/{uuid}-{archivo}. NULL sólo mientras status = pending. El CHECK exige el prefijo parts/ y que el tercer segmento sea el id del propio ítem. Entra en el mapa de storage_object_refcount (STORAGE_REFERENCE_COLUMNS).';
COMMENT ON COLUMN "public"."part_item_documents"."mime_type" IS 'Formato tal como lo informó el navegador. NULL cuenta como válido para cualquier lista de formatos de un requisito (mismo criterio que vehicle_documents, A5b).';
COMMENT ON COLUMN "public"."part_item_documents"."uploaded_by" IS 'Quién lo subió. Lo pone el trigger part_item_documents_stamp con auth.uid(): el cliente no lo escribe.';
COMMENT ON COLUMN "public"."part_item_documents"."reviewed_by" IS 'Quién lo aprobó o rechazó, sellado por el trigger al cambiar status a approved/rejected (y vaciado si vuelve a otro estado).';
COMMENT ON COLUMN "public"."part_item_documents"."deleted_at" IS 'Borrado suave (delete_part_item_document), mismo patrón que vehicle_documents. La fila queda, el objeto de Storage también y storage_object_refcount lo sigue contando.';

ALTER TABLE "public"."part_item_documents"
    ADD CONSTRAINT "part_item_documents_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."part_items"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_item_documents"
    ADD CONSTRAINT "part_item_documents_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."part_document_types"("id") ON DELETE RESTRICT;
ALTER TABLE "public"."part_item_documents"
    ADD CONSTRAINT "part_item_documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_item_documents"
    ADD CONSTRAINT "part_item_documents_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_item_documents"
    ADD CONSTRAINT "part_item_documents_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Los documentos vivos de un ítem (la lista del drawer) y los aprobados de un
-- (ítem, tipo) (lo que cuenta el evaluador). La FK al tipo es RESTRICT: sin
-- índice, borrar un tipo recorre la tabla.
CREATE INDEX "part_item_documents_item_alive_idx" ON "public"."part_item_documents" USING "btree" ("item_id") WHERE ("deleted_at" IS NULL);
CREATE INDEX "part_item_documents_approved_idx" ON "public"."part_item_documents" USING "btree" ("item_id", "document_type_id") WHERE (("status" = 'approved'::"text") AND ("deleted_at" IS NULL));
CREATE INDEX "part_item_documents_type_idx" ON "public"."part_item_documents" USING "btree" ("document_type_id");

-- Quién subió y quién revisó, sin que el cliente pueda falsearlo (los GRANT por
-- columna de abajo le impiden escribir esas columnas; esto las llena).
CREATE OR REPLACE FUNCTION "public"."stamp_part_item_document"() RETURNS "trigger"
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

ALTER FUNCTION "public"."stamp_part_item_document"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."stamp_part_item_document"() IS 'BEFORE INSERT OR UPDATE de part_item_documents: pone uploaded_by con auth.uid() al insertar, y sella reviewed_by/reviewed_at cuando el estado pasa a approved o rejected (los vacía si vuelve a otro). El cliente no puede escribir esas columnas (sin GRANT). SECURITY INVOKER: usa la identidad de quien llama. docs/repuestos-y-flujos.md §6.4.';

REVOKE ALL ON FUNCTION "public"."stamp_part_item_document"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."stamp_part_item_document"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."stamp_part_item_document"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."stamp_part_item_document"() TO "service_role";

CREATE TRIGGER "trg_part_item_documents_stamp" BEFORE INSERT OR UPDATE ON "public"."part_item_documents" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_item_document"();
CREATE TRIGGER "trg_part_item_documents_upd" BEFORE UPDATE ON "public"."part_item_documents" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- RLS (§6.7): leer con parts.project.read (las borradas no se leen), escribir con
-- parts.document.write. Sin política de DELETE: borrar es la RPC.
ALTER TABLE "public"."part_item_documents" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_item_documents: leer" ON "public"."part_item_documents" FOR SELECT TO "authenticated"
    USING ((("deleted_at" IS NULL) AND ( SELECT "public"."has_permission"('parts.project.read'::"text") AS "has_permission")));
CREATE POLICY "part_item_documents: insertar" ON "public"."part_item_documents" FOR INSERT TO "authenticated"
    WITH CHECK (( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission"));
CREATE POLICY "part_item_documents: editar" ON "public"."part_item_documents" FOR UPDATE TO "authenticated"
    USING (( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission"))
    WITH CHECK (( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission"));

-- Privilegios (anon no recibe ninguno; el default-ACL de un proyecto alojado le
-- daría, y REVOKE … FROM PUBLIC no lo alcanza: docs/PLAN.md «pg_default_acl»).
REVOKE ALL ON TABLE "public"."part_item_documents" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_item_documents" FROM "anon";
REVOKE ALL ON TABLE "public"."part_item_documents" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_item_documents" TO "authenticated";
GRANT INSERT ("item_id", "document_type_id", "status", "storage_path", "filename", "mime_type", "size_bytes", "notes") ON TABLE "public"."part_item_documents" TO "authenticated";
GRANT UPDATE ("status") ON TABLE "public"."part_item_documents" TO "authenticated";
GRANT UPDATE ("notes") ON TABLE "public"."part_item_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."part_item_documents" TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. delete_part_item_document: la única puerta del borrado suave
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.document.write') then
    raise exception 'No tenés permiso para gestionar documentos de repuestos.'
      using errcode = '42501';
  end if;

  update public.part_item_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'El documento % no existe: puede que ya lo hayan borrado.', p_document_id
      using errcode = '23503';
  end if;
end;
$$;

ALTER FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") IS 'Borrado SUAVE de un documento de repuesto: deleted_at/deleted_by y nada más. NO toca Storage (el objeto queda y storage_object_refcount lo sigue contando: un archivo aprobado que habilitó una fase es evidencia). Única puerta: part_item_documents no tiene DELETE ni GRANT de las columnas deleted_*. Documento inexistente o ya borrado 23503. SECURITY DEFINER para no depender de que la política de lectura siga abierta (la RLS esconde las borradas). Gate: parts.document.write. docs/repuestos-y-flujos.md §6.4.';

REVOKE ALL ON FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_item_document"("p_document_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. storage_object_refcount: la rama de vehicle-files suma part_item_documents
-- -----------------------------------------------------------------------------
-- Cuerpo de 20260918160000 con UNA línea más. Cuenta TODAS las filas, también las
-- borradas suave: conservador a propósito.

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
COMMENT ON FUNCTION "public"."storage_object_refcount"("text", "text") IS 'Cuántas filas de public referencian todavía el objeto `p_bucket/p_path` (docs/papelera-vehiculos.md §4.2). El mapa vive acá y en ningún otro lado: lo usan los cleanupOrphan* de las actions (capa 3 de CLAUDE.md), el rollback de la subida de documentos de repuestos y la edge function trash-storage-gc antes de borrar (capa 4). Cuenta TODAS las filas —las de otros lotes de la papelera, que pueden restaurarse, y las borradas suave, que siguen siendo evidencia—: conservador a propósito, porque equivocarse para arriba cuesta un objeto de más y para abajo una foto rota o un DUI perdido. vehicle-files suma vehicle_documents, vehicle_expenses y (B6) part_item_documents. SECURITY DEFINER para que el conteo no dependa de que una policy de lectura siga abierta. Un bucket fuera del mapa levanta excepción, nunca devuelve 0.';

REVOKE ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. change_part_item_state: la cuenta real de documentos
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002220000 (PT409) con UN bloque reemplazado: la consulta de
-- documentos. Una prueba de texto (repuestos/lib/part-item-documents.sql-parity)
-- fija que el resto no cambió. change_part_items_state llama a ésta por ítem.

CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(
  "p_item_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item           public.part_items;
  v_dest           public.part_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_docs   text;
  v_missing_fields text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos del mismo ítem
  -- se serializan acá, y el segundo relee el ítem ya movido.
  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'Repuesto no encontrado';
  end if;

  -- PT409 (HTTP 409): otro movimiento (u otra pestaña) ganó. NO es 40001:
  -- PostgREST reintenta toda transacción que termina en 40001 y un
  -- p_expected_state_id viejo no se resuelve solo (la petición quedaba colgada
  -- 60 s). Ver la cabecera de esta migración.
  if p_expected_state_id is not null
     and v_item.current_state_id is distinct from p_expected_state_id then
    raise exception
      'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = 'PT409';
  end if;

  select * into v_dest from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.part_state_transitions t
     where t.from_state_id = v_item.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§4.3). Sin filas = cualquiera con la clave; con
  -- filas = además uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.part_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.part_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover repuestos hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DOCUMENTOS (B6) — la cuenta real, con las MISMAS reglas que
  -- change_vehicle_state (A5b): un requisito se cumple si la cantidad de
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
      from public.part_state_requirements req
      join public.part_document_types dt on dt.id = req.document_type_id
      left join public.part_item_documents pd
             on pd.item_id = p_item_id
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

  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no
  -- bloquea (no hay etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._part_item_field_is_set(p_item_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  select name into v_from_name from public.part_states where id = v_item.current_state_id;

  update public.part_items
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_state_changed', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('state_id', v_item.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'project_id', v_item.project_id)
  );
end;
$$;

REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";

COMMENT ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UN repuesto a otra fase del flujo de repuestos. Secuencia de §2.2 con los códigos de change_vehicle_state (destino inexistente, inactivo, transición inexistente y requisitos: los mismos mensajes, P0001): sesión y bloqueo; parts.item.advance (42501); el ítem FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino (documentos: la cuenta de archivos aprobados, vivos y de formato admitido de part_item_documents entre min_files y max_files, con las mismas reglas que change_vehicle_state — un mime_type NULL cuenta —; datos: _part_item_field_is_set). Después, en la misma transacción: UPDATE de current_state_id, part_item_state_history con la nota y auditoría part_item_state_changed. Sin notificación (§13). Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: parts.item.advance. docs/repuestos-y-flujos.md §2.2, §4.3, §6.8.';

-- -----------------------------------------------------------------------------
-- 5. Storage: políticas del bucket vehicle-files por prefijo
-- -----------------------------------------------------------------------------

-- Logística, acotada a «no parts/». ALTER, no DROP + CREATE (ver cabecera).
ALTER POLICY "vehicle_files_insert_logistics" ON "storage"."objects"
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

ALTER POLICY "vehicle_files_update_logistics" ON "storage"."objects"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")))
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

ALTER POLICY "vehicle_files_delete_logistics" ON "storage"."objects"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND (NOT COALESCE("starts_with"("name", 'parts/'::"text"), false)) AND ( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")));

-- Repuestos: sólo parts/, sólo con parts.document.write.
CREATE POLICY "vehicle_files_insert_parts" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated"
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'parts/'::"text") AND ( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission")));

CREATE POLICY "vehicle_files_update_parts" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'parts/'::"text") AND ( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission")))
    WITH CHECK ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'parts/'::"text") AND ( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission")));

CREATE POLICY "vehicle_files_delete_parts" ON "storage"."objects" AS PERMISSIVE FOR DELETE TO "authenticated"
    USING ((("bucket_id" = 'vehicle-files'::"text") AND "starts_with"("name", 'parts/'::"text") AND ( SELECT "public"."has_permission"('parts.document.write'::"text") AS "has_permission")));

-- -----------------------------------------------------------------------------
-- 6. Claves de permiso
-- -----------------------------------------------------------------------------
-- parts.project.read suma la tabla nueva a su enforced_at (UPDATE de metadatos del
-- catálogo, idempotente; precedente: B3a).
UPDATE "public"."permissions"
   SET "enforced_at" = 'rls:part_conditions(select), rls:part_transport_modes(select), rls:part_types(select), rls:part_origin_countries(select), rls:part_document_types(select), rls:part_projects(select), rls:part_items(select), rls:part_item_state_history(select), rls:part_item_notes(select), rls:part_item_documents(select), fn:parts_contact_options, fn:parts_contact_names'
 WHERE "key" = 'parts.project.read';

INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'parts.document.write', 'parts', 'document', 'write',
    'Gestionar documentos de repuestos',
    'Subir, aprobar, rechazar y borrar los archivos de un repuesto (un DUI, una factura, fotos de la pieza). Los archivos viven en parts/ del bucket de documentos: esta clave no toca nada fuera de ese prefijo, y logistics.document.write no toca nada dentro de él.',
    'rls:part_item_documents(insert,update), fn:delete_part_item_document, storage:vehicle-files(parts/: insert,update,delete)',
    240
  )
ON CONFLICT ("key") DO NOTHING;

-- Concesión por roles.key (sin UUIDs literales), como B3a: owner y admin.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'parts.document.write'),
  ('admin', 'parts.document.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
