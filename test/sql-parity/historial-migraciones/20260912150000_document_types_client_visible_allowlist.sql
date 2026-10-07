-- =============================================================================
-- 20260912150000 — document_types.is_client_visible_allowed
-- -----------------------------------------------------------------------------
-- vehicle_documents.is_client_visible era una casilla libre por fila: nada
-- impedía marcar como visible-para-el-cliente un documento de un tipo que
-- jamás debería llegar al portal (ej. «Factura de compra (subasta)» o
-- «Comprobante de retiro de subasta», que exponen el costo de adquisición del
-- vehículo — la variable que determina el margen real). Esta migración agrega
-- un flag por TIPO de documento y lo hace cumplir con un trigger, para que el
-- rechazo valga también contra un PATCH directo de PostgREST, no solo contra
-- la UI del CRM.
--
-- Los 4 tipos permitidos (Título de propiedad, Evidencia fotográfica
-- post-reparación, RUAT, Checklist de alistamiento) se resuelven por
-- document_types.name en tiempo de ejecución, no por uuid: el nombre es
-- editable desde /configuracion (mismo motivo que ⚠ en
-- 20260907160000_uncovered_phase_document_requirements.sql).
--
-- ORDEN MIGRACIONES/SEED. En `supabase db reset` todas las migraciones corren
-- ANTES que los seeds (supabase/config.toml), y seed/01_base.sql arranca con
-- TRUNCATE ... CASCADE que se lleva puesto document_types completo; recién
-- seed/02_catalogos.sql reinserta las 15 filas. En un reset limpio, al momento
-- en que ESTA migración corre, solo «Checklist de alistamiento» existe (la
-- insertó 20260907160000) — los otros 3 nombres todavía no. Por eso el bloque
-- de abajo primero INSERTa (ON CONFLICT (name) DO NOTHING, no-op en cualquier
-- entorno donde el nombre ya exista con su propio uuid real) antes de
-- verificar por nombre: sin esto, el guard de "más de un nombre no matchea"
-- vería 3 ausencias espurias en cada reset y abortaría la migración — y con
-- ella, supabase db reset — en cualquier máquina. En un reset limpio esas
-- filas placeholder de todos modos se pisan segundos después por el
-- TRUNCATE + reinsert del seed (ver el ESPEJO en supabase/seed/02_catalogos.sql).
-- =============================================================================

BEGIN;

ALTER TABLE public.document_types
  ADD COLUMN is_client_visible_allowed boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.document_types.is_client_visible_allowed IS
  'Si un documento de este tipo puede tener vehicle_documents.is_client_visible = true. Lo hace cumplir trg_vehicle_documents_client_visible_guard.';

-- Garantiza que las 4 filas permitidas existan antes del guard de nombres de
-- abajo (ver nota de orden migraciones/seed). No-op donde el nombre ya existe.
INSERT INTO public.document_types (id, name, description, sort_order) VALUES
  ('e1000000-0000-0000-0000-000000000001', 'Título de propiedad', 'Título del vehículo emitido en el país de origen. Sin él no se embarca.', 10),
  ('e1000000-0000-0000-0000-000000000004', 'Evidencia fotográfica post-reparación', 'Fotos del vehículo terminado, para control de calidad y respaldo ante el cliente.', 40),
  ('e1000000-0000-0000-0000-000000000007', 'RUAT', 'Registro Único para la Administración Tributaria Municipal: placa y empadronamiento.', 70),
  ('e1000000-0000-0000-0000-000000000015', 'Checklist de alistamiento', 'Control previo a la entrega: registro de que se hizo el alistamiento final.', 150)
ON CONFLICT (name) DO NOTHING;

DO $$
DECLARE
  v_target text;
  v_missing int := 0;
  v_names text[] := ARRAY[
    'Título de propiedad',
    'Evidencia fotográfica post-reparación',
    'RUAT',
    'Checklist de alistamiento'
  ];
BEGIN
  FOREACH v_target IN ARRAY v_names LOOP
    IF NOT EXISTS (SELECT 1 FROM public.document_types WHERE name = v_target) THEN
      v_missing := v_missing + 1;
      RAISE NOTICE 'document_types.name no encontrado, no se marcó is_client_visible_allowed: %', v_target;
    END IF;
  END LOOP;

  IF v_missing > 1 THEN
    RAISE EXCEPTION 'Más de un document_types.name no matchea (%): revisar antes de continuar, no adivinar equivalencias.', v_missing;
  END IF;

  UPDATE public.document_types
  SET is_client_visible_allowed = true
  WHERE name = ANY(v_names);
END $$;

-- Backfill: apagar is_client_visible en filas ya cargadas de un tipo no
-- permitido. No asumir 0 filas.
DO $$
DECLARE
  v_count int;
BEGIN
  WITH turned_off AS (
    UPDATE public.vehicle_documents vd
    SET is_client_visible = false
    FROM public.document_types dt
    WHERE vd.document_type_id = dt.id
      AND vd.is_client_visible = true
      AND dt.is_client_visible_allowed = false
    RETURNING vd.id
  )
  SELECT count(*) INTO v_count FROM turned_off;

  RAISE NOTICE 'Backfill vehicle_documents.is_client_visible: % fila(s) apagadas por tipo no permitido', v_count;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_vehicle_document_client_visible()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_allowed boolean;
BEGIN
  SELECT dt.is_client_visible_allowed INTO v_allowed
  FROM public.document_types dt
  WHERE dt.id = NEW.document_type_id;

  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Este tipo de documento no admite is_client_visible = true (document_type_id=%)', NEW.document_type_id;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_vehicle_document_client_visible() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_document_client_visible() IS
  'Bloquea vehicle_documents.is_client_visible = true cuando document_types.is_client_visible_allowed = false. Ver docs/DECISIONES.md (2026-09-12).';

REVOKE ALL ON FUNCTION public.enforce_vehicle_document_client_visible() FROM PUBLIC;
GRANT ALL ON FUNCTION public.enforce_vehicle_document_client_visible() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_vehicle_document_client_visible() TO service_role;

CREATE TRIGGER trg_vehicle_documents_client_visible_guard
  BEFORE INSERT OR UPDATE ON public.vehicle_documents
  FOR EACH ROW
  WHEN (NEW.is_client_visible IS TRUE)
  EXECUTE FUNCTION public.enforce_vehicle_document_client_visible();

COMMIT;
