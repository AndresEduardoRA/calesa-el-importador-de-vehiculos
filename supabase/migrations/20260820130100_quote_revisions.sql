-- =============================================================================
-- 20260820130100 — Historial de cambios de una cotización
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- Con la cotización ya editable (20260820130000), hace falta saber qué cambió,
-- quién lo cambió y cuándo. Hoy no queda ningún rastro: `log_quote_changes()`
-- (20260812012809_remote_schema.sql:1587) registra `quote_created` en INSERT,
-- pero su rama UPDATE sólo mira `new.view_count > old.view_count` — y
-- `view_count` no lo escribe NADIE en todo `src/`. O sea que la rama está
-- muerta y un UPDATE a una cotización no deja huella en ninguna parte.
--
-- POR QUÉ UNA TABLA PROPIA Y NO `public.audit_logs`
--
-- `audit_logs` es el registro global del sistema y ya tiene el molde correcto
-- (`old_data`/`new_data` jsonb, alimentado por triggers como
-- `log_lead_changes()` :1535). Pero no sirve para esto por tres razones:
--
--   1. VISIBILIDAD. Sus policies son "solo owner lee" (:8459) y "admin lee
--      no-owner" (:8449). Un asesor no puede leer NI EL HISTORIAL DE SU PROPIA
--      cotización. El historial acá tiene que verlo el autor, porque es una
--      herramienta de trabajo y no sólo de control.
--   2. FORMA. Guarda las filas ENTERAS (`to_jsonb(old)`, `to_jsonb(new)`). Con
--      56 columnas y dos jsonb grandes (`constants_snapshot` ~19 claves,
--      `china_snapshot` con `constants_used` de 18), cada edición pesaría 2-4 KB
--      aunque sólo se hubiera tocado `transport`. Y para pintar "qué cambió" en
--      el drawer habría que diffear en el cliente en cada render.
--   3. VOCABULARIO. Su columna `action` es el enum `log_action`, que no tiene
--      `quote_updated`. Agregarlo es un `ALTER TYPE ... ADD VALUE`, irreversible.
--
-- POR QUÉ DIFF Y NO UN SNAPSHOT COMPLETO POR VERSIÓN
--
-- La fila viva de `quotes` YA es el snapshot completo del cálculo: para eso
-- existen `constants_snapshot` y `china_snapshot`, que congelan las constantes
-- usadas para que cambiar la configuración global no reescriba el pasado. No
-- hace falta duplicar eso en cada versión. Guardando sólo `{campo: {from, to}}`:
--   · "qué cambió" sale gratis, es literalmente el contenido de la columna;
--   · un cambio de un solo número pesa unas decenas de bytes;
--   · si `constants_snapshot` sí cambió, entra como un campo más con su
--     from/to, sin trato especial;
--   · reconstruir un estado pasado = aplicar los diffs hacia atrás desde la
--     fila viva.
--
-- POR QUÉ TRIGGER Y NO UN SERVER ACTION
--
-- Porque la policy "quotes: editar" permite UPDATE por PostgREST directo a
-- cualquier autor. Un historial que dependa de que el código de la app se
-- acuerde de escribirlo se saltea justo en el caso que más importa auditar.
-- Es además el patrón ya establecido del repo (`log_lead_changes`,
-- `log_vehicle_changes`, `log_payment_changes`).
--
-- Idempotente: `IF NOT EXISTS` / `DROP ... IF EXISTS` antes de cada CREATE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La tabla
-- -----------------------------------------------------------------------------
--
-- `changed_by` es nullable y `ON DELETE SET NULL`: dar de baja a un usuario no
-- puede borrar ni bloquear el historial de lo que hizo. Mismo criterio que
-- `office_vehicles.created_by`.
--
-- `note` queda para un motivo escrito a mano ("corrijo el flete acordado con el
-- cliente"). El trigger no la llena; la deja para cuando la UI la pida.
CREATE TABLE IF NOT EXISTS public.quote_revisions (
  id         uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  quote_id   uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at timestamp with time zone NOT NULL DEFAULT now(),

  -- { "transport": { "from": 1200, "to": 1350 }, ... }
  changes    jsonb NOT NULL,

  note       text,

  CONSTRAINT quote_revisions_changes_not_empty CHECK (changes <> '{}'::jsonb)
);

ALTER TABLE public.quote_revisions OWNER TO postgres;

COMMENT ON TABLE public.quote_revisions IS
  'Historial de ediciones de una cotización. Una fila por UPDATE con contenido real, guardando sólo el diff {campo: {from, to}} — la fila viva de quotes ya es el snapshot completo del cálculo.';

COMMENT ON COLUMN public.quote_revisions.changes IS
  'Diff del UPDATE: { campo: { from: <valor viejo>, to: <valor nuevo> } }. Excluye contadores (favorites_count, reports_count, view_count, last_viewed_at) y updated_at.';

-- El drawer siempre pide el historial de UNA cotización, más reciente primero.
CREATE INDEX IF NOT EXISTS idx_quote_revisions_quote
  ON public.quote_revisions (quote_id, changed_at DESC);

-- -----------------------------------------------------------------------------
-- 2. El trigger que lo llena
-- -----------------------------------------------------------------------------
--
-- LA LISTA DE EXCLUSIÓN NO ES COSMÉTICA. Sin ella, cada favorito y cada reporte
-- generaría una revisión: `favorites_count` y `reports_count` los escriben
-- triggers de otras tablas (:4157, :4176) en cada toggle. La tabla se inundaría
-- de filas que no son ediciones, y la tab del drawer sería ilegible.
--
-- `reported_by`/`reported_at`/`report_reason` SÍ se auditan a propósito, a
-- diferencia de lo que hace el trigger de inmutabilidad de la migración
-- anterior: que alguien reporte una cotización es un evento real que vale la
-- pena tener en la línea de tiempo. Lo que no vale es el contador que lo
-- acompaña.
--
-- Si tras excluir el diff queda vacío, NO se inserta fila (y el CHECK de la
-- tabla lo respalda: una revisión sin cambios no tiene sentido).
CREATE OR REPLACE FUNCTION public.log_quote_revision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_ignored text[] := ARRAY[
    'updated_at', 'view_count', 'last_viewed_at',
    'favorites_count', 'reports_count'
  ];
  v_old  jsonb := to_jsonb(OLD);
  v_new  jsonb := to_jsonb(NEW);
  v_diff jsonb := '{}'::jsonb;
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(v_new) LOOP
    IF NOT (k = ANY (v_ignored))
       AND (v_old -> k) IS DISTINCT FROM (v_new -> k) THEN
      v_diff := v_diff || jsonb_build_object(
        k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k)
      );
    END IF;
  END LOOP;

  IF v_diff <> '{}'::jsonb THEN
    INSERT INTO public.quote_revisions (quote_id, changed_by, changes)
    VALUES (NEW.id, auth.uid(), v_diff);
  END IF;

  RETURN NULL;  -- AFTER trigger: el valor de retorno se ignora.
END;
$$;

ALTER FUNCTION public.log_quote_revision() OWNER TO postgres;

COMMENT ON FUNCTION public.log_quote_revision() IS
  'Escribe una fila en quote_revisions con el diff de cada UPDATE a quotes. Excluye contadores para que dar favorito o reportar no genere revisiones.';

DROP TRIGGER IF EXISTS trg_quote_revisions ON public.quotes;

CREATE TRIGGER trg_quote_revisions
  AFTER UPDATE ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.log_quote_revision();

-- -----------------------------------------------------------------------------
-- 3. RLS
-- -----------------------------------------------------------------------------
--
-- Lectura: el AUTOR de la cotización y admin/owner. Más estrecha que
-- "quotes: leer" (que es USING (true), cualquier autenticado ve cualquier
-- cotización) porque el historial expone cómo se movieron los números durante
-- una negociación, y eso es del asesor que la llevó.
--
-- Escritura: NADIE. Sólo el trigger, que es SECURITY DEFINER y por lo tanto
-- ignora estas policies. Sin UPDATE ni DELETE: un historial que se puede editar
-- no es un historial. Mismo criterio que "audit_logs: nadie inserta directo".
ALTER TABLE public.quote_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quote_revisions: leer autor y admin" ON public.quote_revisions;
CREATE POLICY "quote_revisions: leer autor y admin"
  ON public.quote_revisions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quotes q
      WHERE q.id = quote_revisions.quote_id
        AND q.created_by = auth.uid()
    )
    OR public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
  );

DROP POLICY IF EXISTS "quote_revisions: nadie inserta directo" ON public.quote_revisions;
CREATE POLICY "quote_revisions: nadie inserta directo"
  ON public.quote_revisions FOR INSERT TO authenticated
  WITH CHECK (false);

REVOKE ALL ON TABLE public.quote_revisions FROM anon;
GRANT SELECT ON TABLE public.quote_revisions TO authenticated;
GRANT ALL ON TABLE public.quote_revisions TO service_role;
