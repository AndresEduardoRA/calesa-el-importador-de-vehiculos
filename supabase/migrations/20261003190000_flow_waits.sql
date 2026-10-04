-- =============================================================================
-- 20261003190000 — E1: las esperas existen y los lectores las toleran
-- -----------------------------------------------------------------------------
-- docs/flujos-por-origen.md §3.2, §9, §10.3, §12 (E1). Una ESPERA es un requisito
-- más para entrar a una fase (`kind = 'wait'`) que nombra una fase del OTRO flujo:
-- «este vehículo no entra a "Entregado" mientras a sus repuestos les falte llegar
-- a "Instalado"». Este paso sólo la hace EXISTIR:
--
--   · las columnas wait_part_state_id (vehicle_state_requirements) y
--     wait_vehicle_state_id (part_state_requirements), FK RESTRICT;
--   · el CHECK de `kind` ampliado a document | field | wait y el que ata `wait`
--     a su columna;
--   · los triggers de forma (una espera no trae cantidad ni formato);
--   · el conteo en delete_vehicle_state y delete_part_state («la fase X espera a
--     ésta»), porque la FK RESTRICT daría un 23503 crudo;
--   · la auditoría con nombre en set_*_requirement_blocking y remove_*_requirement;
--   · add_vehicle_state_wait y add_part_state_wait, sin pantalla (llega en E3).
--
-- NADIE LA EVALÚA TODAVÍA (eso es E2): ni change_vehicle_state ni
-- change_part_item_state(s) ni la cadena ni la bandeja la miran. Una espera
-- insertada a mano no cambia ningún número ni frena a nadie. Ya la ignoran, sin
-- tocarlos, todos los lectores SQL que había: filtran `kind = 'document'` /
-- `'field'` o hacen join al catálogo de tipos (logistics_chain_summary,
-- logistics_document_coverage, logistics_inbox_facts, logistics_document_task_facts,
-- change_vehicle_state, change_part_item_state, el evaluador de documentos de
-- repuestos). La sonda `flow-waits-probe.ts` lo mide con la RPC real.
--
-- ES ADITIVA SOBRE LO QUE YA CORRE (§10.3). Cada función que redefine parte de su
-- cuerpo vigente en `main` —no de producción— y recibe SÓLO inserciones: ninguna
-- línea vigente cambia ni se mueve (flow-waits-bodies.test.ts lo fija línea por
-- línea, con las líneas agregadas como lista literal). Cada una repite su
-- `REVOKE ALL … FROM PUBLIC` y `FROM anon` estático con firma completa.
--
-- Sin backfill, sin UUIDs literales, sin datos: la tabla no tiene ninguna espera y
-- las dos columnas nacen NULL. No hay `log_action` nuevo: la configuración de un
-- flujo audita con los verbos de siempre (state_requirement_created / _updated /
-- _deleted) y se distingue por target_table, como B2a.
--
-- NO SE TOCA (decidido, ver docs/DECISIONES.md E1): set_state_requirement_shape y
-- su gemela siguen rechazando lo que no sea un documento con 22023; para una
-- espera el texto dice «pide un dato», que no es exacto, pero la pantalla de E3 no
-- ofrece editar la forma de una espera y nadie más la llama.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Columnas, FK RESTRICT, CHECK de `kind` ampliado y unicidad
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."vehicle_state_requirements"
  ADD COLUMN "wait_part_state_id" "uuid";

ALTER TABLE "public"."part_state_requirements"
  ADD COLUMN "wait_vehicle_state_id" "uuid";

-- RESTRICT, no CASCADE: la espera es configuración del OTRO flujo, y quien borra
-- la fase esperada puede no tener la clave para tocarla (§3.2). El mensaje legible
-- lo da delete_*_state; la FK es la red de abajo (un DELETE directo da 23503).
ALTER TABLE "public"."vehicle_state_requirements"
  ADD CONSTRAINT "vehicle_state_requirements_wait_part_state_id_fkey"
  FOREIGN KEY ("wait_part_state_id") REFERENCES "public"."part_states"("id") ON DELETE RESTRICT;

ALTER TABLE "public"."part_state_requirements"
  ADD CONSTRAINT "part_state_requirements_wait_vehicle_state_id_fkey"
  FOREIGN KEY ("wait_vehicle_state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE RESTRICT;

-- La única relajación del diseño (§3.2): `kind` admite `wait`. Las filas de hoy no
-- cambian, y las dos equivalencias de A5a ((kind = 'document') = (document_type_id
-- IS NOT NULL) y la de `field`) aceptan una fila `wait` tal cual: ambos son nulos.
ALTER TABLE "public"."vehicle_state_requirements"
  DROP CONSTRAINT "vehicle_state_requirements_kind_check";
ALTER TABLE "public"."vehicle_state_requirements"
  ADD CONSTRAINT "vehicle_state_requirements_kind_check"
  CHECK (("kind" = ANY (ARRAY['document'::"text", 'field'::"text", 'wait'::"text"])));

ALTER TABLE "public"."part_state_requirements"
  DROP CONSTRAINT "part_state_requirements_kind_check";
ALTER TABLE "public"."part_state_requirements"
  ADD CONSTRAINT "part_state_requirements_kind_check"
  CHECK (("kind" = ANY (ARRAY['document'::"text", 'field'::"text", 'wait'::"text"])));

-- `kind = 'wait'` ⇔ la columna wait_* no es nula. Cada tabla tiene hoy UNA (el otro
-- flujo con el que se vincula); cuando C6 agregue `wait_china_state_id` a las de
-- repuestos, el CHECK pasa a «exactamente una».
ALTER TABLE "public"."vehicle_state_requirements"
  ADD CONSTRAINT "vehicle_state_requirements_wait_check"
  CHECK ((("kind" = 'wait'::"text") = ("wait_part_state_id" IS NOT NULL)));
ALTER TABLE "public"."part_state_requirements"
  ADD CONSTRAINT "part_state_requirements_wait_check"
  CHECK ((("kind" = 'wait'::"text") = ("wait_vehicle_state_id" IS NOT NULL)));

-- Una fase no espera dos veces a la misma fase. Parcial: las filas de documento y
-- de dato (wait_* nulo) no entran.
CREATE UNIQUE INDEX "vehicle_state_requirements_state_wait_key"
  ON "public"."vehicle_state_requirements" ("state_id", "wait_part_state_id")
  WHERE "wait_part_state_id" IS NOT NULL;
CREATE UNIQUE INDEX "part_state_requirements_state_wait_key"
  ON "public"."part_state_requirements" ("state_id", "wait_vehicle_state_id")
  WHERE "wait_vehicle_state_id" IS NOT NULL;

-- Para el conteo de delete_*_state y para el RESTRICT: «qué fases esperan a ésta».
CREATE INDEX "vehicle_state_requirements_wait_part_state_id_idx"
  ON "public"."vehicle_state_requirements" ("wait_part_state_id")
  WHERE "wait_part_state_id" IS NOT NULL;
CREATE INDEX "part_state_requirements_wait_vehicle_state_id_idx"
  ON "public"."part_state_requirements" ("wait_vehicle_state_id")
  WHERE "wait_vehicle_state_id" IS NOT NULL;

COMMENT ON COLUMN "public"."vehicle_state_requirements"."kind" IS
  'document: document_type_id manda. field: field_key manda (catálogo: _vehicle_state_requirement_fields()). wait: wait_part_state_id manda — una espera a una fase del flujo de Repuestos (docs/flujos-por-origen.md §3.2). Hasta E2 nadie la evalúa: se guarda, se nombra en la auditoría y todo lector la ignora.';
COMMENT ON COLUMN "public"."vehicle_state_requirements"."wait_part_state_id" IS
  'Sólo kind = wait: la fase de part_states que hay que esperar para entrar a esta fase. FK RESTRICT (la espera es configuración de otro flujo: no se borra la fase esperada, se jubila).';
COMMENT ON COLUMN "public"."part_state_requirements"."kind" IS
  'document: document_type_id manda. field: field_key manda (catálogo: _part_state_requirement_fields()). wait: wait_vehicle_state_id manda — una espera a una fase del flujo de USA (docs/flujos-por-origen.md §3.2). Hasta E2 nadie la evalúa: se guarda, se nombra en la auditoría y todo lector la ignora.';
COMMENT ON COLUMN "public"."part_state_requirements"."wait_vehicle_state_id" IS
  'Sólo kind = wait: la fase de vehicle_states que hay que esperar para entrar a esta fase. FK RESTRICT (la espera es configuración de otro flujo: no se borra la fase esperada, se jubila).';

-- -----------------------------------------------------------------------------
-- 2. Triggers de forma: una espera no trae cantidad ni formato
-- -----------------------------------------------------------------------------
-- Cuerpo vigente (A5b / B2a) con UNA inserción. Test línea por línea:
-- flow-waits-bodies.test.ts.

CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_bucket_mimes text[];
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._vehicle_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo de vehículos.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  -- E1 (docs/flujos-por-origen.md §3.2): una espera no tiene cantidad ni formato.
  -- Los defaults ya lo cumplen; esto es para quien inserta directo (la política
  -- «gestionar» es FOR ALL, y este trigger es la única puerta que no se saltea).
  -- Que la fase esperada exista lo hace la FK; que `kind = 'wait'` y la columna
  -- wait_* vayan juntas, el CHECK.
  IF NEW.kind = 'wait' AND (
       NEW.min_files <> 1 OR NEW.max_files IS NOT NULL OR NEW.allowed_mime_types IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.allowed_mime_types IS NOT NULL THEN
    SELECT b.allowed_mime_types INTO v_bucket_mimes
      FROM storage.buckets b WHERE b.id = 'vehicle-files';

    -- v_bucket_mimes NULL (bucket sin lista, o fila no encontrada) = acepta
    -- cualquier formato: no hay nada contra qué comparar, no se rechaza.
    IF v_bucket_mimes IS NOT NULL AND NOT (NEW.allowed_mime_types <@ v_bucket_mimes) THEN
      RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."enforce_vehicle_state_requirement_shape"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_vehicle_state_requirement_shape"() IS
  'Valida vehicle_state_requirements.field_key contra _vehicle_state_requirement_fields(), allowed_mime_types contra storage.buckets(''vehicle-files'') y que una espera (kind = wait) no traiga cantidad ni formato. SECURITY DEFINER desde A5b: como authenticated no tiene SELECT sobre storage.buckets (RLS sin policies), un trigger plain leía NULL y rechazaba subconjuntos válidos. NULL del bucket = acepta cualquier formato. Ver docs/repuestos-y-flujos.md §2.4, docs/flujos-por-origen.md §3.2 y docs/DECISIONES.md (A5b, E1).';

REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_requirement_shape"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_requirement_shape"() FROM "anon";
GRANT ALL ON FUNCTION "public"."enforce_vehicle_state_requirement_shape"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vehicle_state_requirement_shape"() TO "service_role";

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

  -- E1 (docs/flujos-por-origen.md §3.2): una espera no tiene cantidad ni formato.
  -- Los defaults ya lo cumplen; esto es para quien inserta directo (la política
  -- «gestionar» es FOR ALL, y este trigger es la única puerta que no se saltea).
  -- Que la fase esperada exista lo hace la FK; que `kind = 'wait'` y la columna
  -- wait_* vayan juntas, el CHECK.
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

ALTER FUNCTION "public"."enforce_part_state_requirement_shape"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_state_requirement_shape"() IS
  'Valida part_state_requirements.field_key contra _part_state_requirement_fields(), allowed_mime_types contra storage.buckets(''vehicle-files'') y que una espera (kind = wait) no traiga cantidad ni formato. SECURITY DEFINER (lección de A5b): authenticated no lee storage.buckets, y un trigger común leería NULL. Es la única puerta que no se puede saltear: la política de escritura deja insertar directo. docs/repuestos-y-flujos.md §2.4, docs/flujos-por-origen.md §3.2.';

REVOKE ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() FROM "anon";
GRANT ALL ON FUNCTION "public"."enforce_part_state_requirement_shape"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Auditoría con nombre: set_*_requirement_blocking y remove_*_requirement
-- -----------------------------------------------------------------------------
-- Cuerpo vigente con UNA rama `elsif` (el `coalesce` de A5a, ahora con tres ramas):
-- sin ella, una espera salía en la bitácora como «? → fase». Test línea por línea:
-- flow-waits-bodies.test.ts.

CREATE OR REPLACE FUNCTION "public"."set_state_requirement_blocking"(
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de Repuestos' into v_doc_name
      from public.part_states ox where ox.id = v_old.wait_part_state_id;
  else
    select name into v_doc_name from public.document_types where id = v_old.document_type_id;
  end if;

  update public.vehicle_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', p_is_blocking));
end;
$$;

ALTER FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea vehicle_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento, campo de dato o espera a una fase de Repuestos, nunca NULL). Gate: has_permission(logistics.state_config.write).';

REVOKE ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

CREATE OR REPLACE FUNCTION "public"."remove_state_requirement"(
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de Repuestos' into v_doc_name
      from public.part_states ox where ox.id = v_old.wait_part_state_id;
  else
    select name into v_doc_name from public.document_types where id = v_old.document_type_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.vehicle_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") IS 'Borra un vehicle_state_requirements y audita state_requirement_deleted con un nombre legible (documento, campo de dato o espera a una fase de Repuestos, nunca NULL). El insert de auditoria va ANTES del delete. Gate: has_permission(logistics.state_config.write).';

REVOKE ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO "service_role";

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
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de USA' into v_doc_name
      from public.vehicle_states ox where ox.id = v_old.wait_vehicle_state_id;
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

COMMENT ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea part_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento, dato o espera a una fase de USA, nunca NULL). Sin cambio real no escribe ni audita. Inexistente 23503. Gemela de set_state_requirement_blocking. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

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
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de USA' into v_doc_name
      from public.vehicle_states ox where ox.id = v_old.wait_vehicle_state_id;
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

COMMENT ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") IS 'Borra un part_state_requirements y audita state_requirement_deleted con un nombre legible (documento, dato o espera a una fase de USA, nunca NULL). El insert de auditoría va ANTES del delete. Inexistente 23503. Gemela de remove_state_requirement. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. Una fase que otro flujo espera no se borra
-- -----------------------------------------------------------------------------
-- delete_vehicle_state ya corre en producción: su cuerpo vigente (20260917100000)
-- recibe sólo inserciones. delete_part_state parte del de 20261002190000. El chequeo
-- va DESPUÉS de los de siempre (vehículos en la fase, historial, fase inicial), así
-- que con ninguna espera cargada el mensaje de cada caso es el de hoy. Test línea
-- por línea: flow-waits-bodies.test.ts.

CREATE OR REPLACE FUNCTION "public"."delete_vehicle_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_vehicle_count      integer;
  v_auto_assign_count  integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_wait_count         integer;
  v_wait_names         text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.vehicle_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_vehicle_count
    from public.vehicles where current_state_id = p_id;
  if v_vehicle_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) están en esta fase ahora mismo.',
      v_old.name, v_vehicle_count using errcode = '23514';
  end if;

  select count(*) into v_auto_assign_count
    from public.vehicles where auction_auto_state_id = p_id;
  if v_auto_assign_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) la usan como fase de autoclasificación de subasta.',
      v_old.name, v_auto_assign_count using errcode = '23514';
  end if;

  select count(*) into v_history_count
    from public.vehicle_state_history
   where from_state_id = p_id or to_state_id = p_id;
  if v_history_count > 0 then
    raise exception 'No se puede borrar «%»: % vehículo(s) la tienen en su historial.',
      v_old.name, v_history_count using errcode = '23514';
  end if;

  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, todo vehículo nuevo entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  -- E1 (docs/flujos-por-origen.md §3.2): una fase que otro flujo ESPERA no se borra.
  -- La FK de part_state_requirements.wait_vehicle_state_id es RESTRICT y daría un 23503 crudo; acá se
  -- cuenta y se dice cuál es. No cascadea: la espera es configuración del otro
  -- flujo y quien borra esta fase puede no tener la clave para tocarla.
  select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)
    into v_wait_count, v_wait_names
    from public.part_state_requirements wr
    join public.part_states ow on ow.id = wr.state_id
   where wr.wait_vehicle_state_id = p_id;
  if v_wait_count = 1 then
    raise exception 'No se puede borrar «%»: la fase % del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.',
      v_old.name, v_wait_names using errcode = '23514';
  elsif v_wait_count > 1 then
    raise exception 'No se puede borrar «%»: % fases del flujo Repuestos esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',
      v_old.name, v_wait_count, v_wait_names using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.vehicle_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.vehicle_state_requirements
   where state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer
  -- (mismo orden que remove_vehicle_state_transition). Los conteos de lo que
  -- se va en cascada quedan en el jsonb porque después de esta transacción
  -- ya no hay ninguna fila de vehicle_state_transitions/_requirements que
  -- los cuente.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count));

  delete from public.vehicle_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") IS 'Borra de verdad un vehicle_states y audita state_deleted. Sólo si: 0 vehiculos con current_state_id, 0 con auction_auto_state_id (RESTRICT), 0 filas de vehicle_state_history de cualquiera de los dos lados, no es la fase inicial, y ninguna fase del flujo de Repuestos la espera (E1: la FK de part_state_requirements.wait_vehicle_state_id es RESTRICT) — si no, 23514 nombrando el motivo y el numero. Transiciones y requisitos propios se van en CASCADE; sus conteos quedan en el jsonb de auditoria. FOR UPDATE sobre la fila antes de chequear nada. Gate: has_permission(logistics.state_config.write).';

REVOKE ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_state"("p_id" "uuid") TO "service_role";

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
  v_wait_count         integer;
  v_wait_names         text;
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

COMMENT ON FUNCTION "public"."delete_part_state"("p_id" "uuid") IS 'Borra de verdad una part_states y audita state_deleted (target_table part_states). Rechaza con 23514 y un mensaje legible si hay repuestos parados en la fase, si hay repuestos que la tienen en su historial, si es la fase inicial, o si una fase del flujo de USA la espera (E1: la FK de vehicle_state_requirements.wait_part_state_id es RESTRICT) — en ese orden, como delete_vehicle_state. Transiciones, requisitos propios y concesiones de rol se van en CASCADE; sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría. Las FK de part_items y del historial hacia part_states son RESTRICT: un repuesto nunca se va con su fase. FOR UPDATE antes de chequear nada. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_state"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. add_vehicle_state_wait y add_part_state_wait
-- -----------------------------------------------------------------------------
-- RPC aparte y no una firma nueva de add_state_requirement: ésa está en producción,
-- y otra firma es DROP + CREATE con sus grants y dos sobrecargas posibles; una RPC
-- aditiva no toca a nadie y la pantalla ya recibe las acciones por props (§3.2).
-- Los dos nombres de la fase esperada comparten argumento (`p_wait_state_id`) para
-- que el trío de C1 (`add_china_unit_state_wait`) tenga la MISMA firma. is_blocking
-- nace en false, como add_state_requirement: una regla nueva no frena a nadie hasta
-- que alguien la marca (la pantalla de E3 lo pasa explícito).

CREATE OR REPLACE FUNCTION "public"."add_vehicle_state_wait"(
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select name into v_state_name from public.vehicle_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select name into v_wait_name from public.part_states where id = p_wait_state_id;
  if not found then
    raise exception 'La fase % del flujo Repuestos no existe.', p_wait_state_id
      using errcode = '23503';
  end if;

  v_label := 'Espera a «' || v_wait_name || '» de Repuestos';

  if exists (select 1 from public.vehicle_state_requirements
              where state_id = p_state_id and wait_part_state_id = p_wait_state_id) then
    raise exception '«%» de Repuestos ya es una espera de «%».', v_wait_name, v_state_name
      using errcode = '23505';
  end if;

  insert into public.vehicle_state_requirements
    (state_id, kind, wait_part_state_id, is_blocking, notes, created_by)
  values
    (p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'vehicle_state_requirements', v_id,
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

ALTER FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de USA una espera (vehicle_state_requirements, kind = wait) a una fase del flujo de Repuestos y audita state_requirement_created con nombre legible. Autenticado y no bloqueado, gate has_permission(logistics.state_config.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. Hasta E2 nadie la evalúa. docs/flujos-por-origen.md §3.2.';

REVOKE ALL ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") TO "service_role";

CREATE OR REPLACE FUNCTION "public"."add_part_state_wait"(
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

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select name into v_state_name from public.part_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select name into v_wait_name from public.vehicle_states where id = p_wait_state_id;
  if not found then
    raise exception 'La fase % del flujo USA no existe.', p_wait_state_id
      using errcode = '23503';
  end if;

  v_label := 'Espera a «' || v_wait_name || '» de USA';

  if exists (select 1 from public.part_state_requirements
              where state_id = p_state_id and wait_vehicle_state_id = p_wait_state_id) then
    raise exception '«%» de USA ya es una espera de «%».', v_wait_name, v_state_name
      using errcode = '23505';
  end if;

  insert into public.part_state_requirements
    (state_id, kind, wait_vehicle_state_id, is_blocking, notes, created_by)
  values
    (p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'part_state_requirements', v_id,
     jsonb_build_object(
       'name', v_label || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', 'wait',
       'wait_state_id', p_wait_state_id,
       'wait_state_name', v_wait_name,
       'wait_flow', 'USA',
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de Repuestos una espera (part_state_requirements, kind = wait) a una fase del flujo de USA y audita state_requirement_created con nombre legible. Autenticado y no bloqueado, gate has_permission(flows.parts.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. Hasta E2 nadie la evalúa. Gemela de add_vehicle_state_wait. docs/flujos-por-origen.md §3.2.';

REVOKE ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") TO "service_role";

COMMIT;
