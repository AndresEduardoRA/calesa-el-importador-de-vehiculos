-- La pareja 20/40 Tn de la Compra dealer USA: los DATOS (docs/dealer-pareja.md §1, §1.2, §3.3 y §8, parte P1).
--
-- Una cotización dealer (`import_source = 'dealer'`) nace a la vez en su versión de 20 Tn y en la de 40 Tn: dos filas de
-- `quotes` iguales en todo lo que no depende del contenedor. Esta migración deja la base lista para eso; ninguna pantalla
-- la usa todavía (P2-P4), así que una dealer «suelta» (`dealer_pair_id` NULL) sigue siendo exactamente lo de hoy.
--
-- Qué cambia:
--   · quotes.dealer_pair_id (uuid, sin FK: lo genera la action y no cambia nunca) y quotes.dealer_destination (text: el
--     nombre del destino de transporte elegido, una foto sin FK), cada una con su CHECK (sólo existen en una dealer), y el
--     índice único (dealer_pair_id, dealer_container): como mucho un 20 y un 40 por pareja, y con él se lee la hermana.
--   · quotes_check_dealer_pair() y sus tres CONSTRAINT TRIGGER diferidos al commit (INSERT, UPDATE, DELETE, con WHEN para
--     que las sueltas y los otros orígenes no encolen nada): la pareja tiene 0 o 2 filas, una de 20 y una de 40, iguales en
--     las columnas compartidas, y `dealer_pair_id`/`dealer_container` de una fila emparejada no cambian. Error 23514.
--     SECURITY DEFINER: el chequeo no depende de la política de lectura de `quotes` y ve también las filas de la papelera.
--   · quotes_set_updated_at(): `updated_at` deja de moverse cuando el UPDATE sólo tocó contadores o moderación
--     (favorites_count, reports_count, view_count, last_viewed_at, reported_by, reported_at, report_reason), además de las
--     tres columnas de la papelera de siempre. Así `updated_at` es «la última edición de contenido» y sirve de token de
--     versión para el PT409 de la RPC de abajo. Vale para los cuatro orígenes: la función es de toda la tabla.
--   · update_dealer_quote_pair(): guarda las dos filas en una transacción, con bloqueo optimista (PT409) por `updated_at`.
--   · delete_quote() y set_quote_status(): sobre una fila emparejada actúan sobre las DOS (borrar e invalidar van siempre
--     juntas). Para cualquier otra cotización el cuerpo vigente queda intacto, línea por línea.
--
-- Qué NO cambia: las políticas de RLS y los GRANT de tabla (las columnas nuevas los heredan), `enforce_final_quote_edit`,
-- los triggers de auditoría y de revisiones, la papelera (una dealer no tiene ancla y nunca viaja en un lote), ni los datos.
-- Dealer todavía no está en producción: esta migración viaja en la misma tanda que sus migraciones anteriores.
--
-- Despliegue: ANTES del código (el listado de P2 ordena por `dealer_pair_id`). Código viejo contra la base nueva: no lee las
-- columnas nuevas y sus dealer sueltas cumplen todos los CHECK.
-- Rollback: DROP de los tres triggers y de quotes_check_dealer_pair(), DROP de update_dealer_quote_pair(), DROP INDEX
-- quotes_dealer_pair_container_key, DROP CONSTRAINT de los dos CHECK y DROP COLUMN de las dos columnas; y volver a los
-- cuerpos anteriores de quotes_set_updated_at(), delete_quote() y set_quote_status() (los de 20261007120000).

BEGIN;

-- ── Columnas, CHECK e índice ────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.quotes ADD COLUMN dealer_pair_id uuid;
ALTER TABLE public.quotes ADD COLUMN dealer_destination text;

ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_pair_chk
  CHECK (dealer_pair_id IS NULL OR import_source = 'dealer');
ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_destination_chk
  CHECK (dealer_destination IS NULL OR import_source = 'dealer');

COMMENT ON COLUMN public.quotes.dealer_pair_id IS
  'Identifica la pareja 20/40 Tn de una Compra dealer USA: igual en las dos filas, NULL = dealer suelta. Sin FK; lo genera la action y no cambia nunca. quotes_check_dealer_pair() exige 0 o 2 filas por pareja. docs/dealer-pareja.md §1.';
COMMENT ON COLUMN public.quotes.dealer_destination IS
  'Nombre del destino de transporte elegido en la tabla de tarifas dealer (foto del nombre, sin FK: las tarifas se editan y se borran). Igual en las dos filas de la pareja. docs/dealer-pareja.md §4.';

-- Como mucho un 20 y un 40 por pareja; también es el índice con el que se lee la hermana.
CREATE UNIQUE INDEX quotes_dealer_pair_container_key
  ON public.quotes (dealer_pair_id, dealer_container)
  WHERE dealer_pair_id IS NOT NULL;

-- ── Exactamente un 20 y un 40, iguales en lo compartido ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.quotes_check_dealer_pair() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  -- Lo que las dos filas de una pareja tienen que compartir. Se espeja en TypeScript
  -- (DEALER_PAIR_SHARED_COLUMNS) y un test de paridad impide que se separen. NO está acá lo que cambia con el
  -- contenedor: transport, hybrid_export_cost y computed_total_usd / _bob / _usd_blue.
  v_shared constant text[] := ARRAY[
    'created_by', 'created_at', 'kind', 'status',
    'lead_id', 'title', 'formula_version_id', 'card_template_version_id',
    'exchange_mode', 'show_bob',
    'auction', 'fob_or_msrp', 'fees_percent', 'transfer_percent', 'crane',
    'commission', 'documentation', 'blue_dollar', 'official_dollar',
    'computed_fees', 'computed_transfer_usa', 'computed_cif',
    'computed_tax_ga', 'computed_tax_iva', 'computed_tax_ice', 'computed_tax_total',
    'computed_policy', 'constants_snapshot', 'dealer_destination',
    'participation_guarantee', 'participation_guarantee_percent', 'show_participation_guarantee',
    'special_usa_account_enabled', 'special_usa_account', 'china_snapshot', 'discount_usd',
    'invoice_number', 'invoice_url', 'invoice_amount_usd', 'invoice_date',
    'deleted_at', 'trash_batch_id'
  ];
  v_pair  uuid;
  v_count integer;
  v_a     public.quotes;
  v_b     public.quotes;
  v_ja    jsonb;
  v_jb    jsonb;
  k       text;
BEGIN
  IF tg_op = 'DELETE' THEN
    v_pair := OLD.dealer_pair_id;
  ELSE
    v_pair := NEW.dealer_pair_id;
    -- Una fila emparejada no cambia de pareja ni de contenedor: el 20 no se vuelve 40. (IF anidados: en un INSERT, OLD no
    -- está asignado y un AND no garantiza el orden de evaluación.)
    IF tg_op = 'UPDATE' THEN
      IF OLD.dealer_pair_id IS NOT NULL
         AND (OLD.dealer_pair_id IS DISTINCT FROM NEW.dealer_pair_id
              OR OLD.dealer_container IS DISTINCT FROM NEW.dealer_container) THEN
        RAISE EXCEPTION 'Una cotización dealer en pareja no puede cambiar de pareja ni de contenedor'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  SELECT count(*) INTO v_count FROM public.quotes WHERE dealer_pair_id = v_pair;

  -- 0 = se borró entera (delete_quote, o el borrado en bloque de un fixture).
  IF v_count = 0 THEN
    RETURN NULL;
  END IF;

  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Una cotización dealer en pareja no puede quedar sola ni distinta de su par'
      USING ERRCODE = '23514', DETAIL = format('la pareja tiene %s fila(s), no 2', v_count);
  END IF;

  SELECT * INTO v_a FROM public.quotes WHERE dealer_pair_id = v_pair AND dealer_container = 20;
  SELECT * INTO v_b FROM public.quotes WHERE dealer_pair_id = v_pair AND dealer_container = 40;
  IF v_a.id IS NULL OR v_b.id IS NULL THEN
    RAISE EXCEPTION 'Una cotización dealer en pareja no puede quedar sola ni distinta de su par'
      USING ERRCODE = '23514', DETAIL = 'la pareja no tiene una de 20 Tn y una de 40 Tn';
  END IF;

  v_ja := to_jsonb(v_a);
  v_jb := to_jsonb(v_b);
  FOREACH k IN ARRAY v_shared LOOP
    -- jsonb, no «=»: varias de estas columnas pueden ser NULL en las dos (lead_id, title, exchange_mode…).
    IF (v_ja -> k) IS DISTINCT FROM (v_jb -> k) THEN
      RAISE EXCEPTION 'Una cotización dealer en pareja no puede quedar sola ni distinta de su par'
        USING ERRCODE = '23514', DETAIL = format('la columna %s difiere entre la de 20 Tn y la de 40 Tn', k);
    END IF;
  END LOOP;

  RETURN NULL;  -- AFTER trigger: el valor de retorno se ignora.
END;
$$;

COMMENT ON FUNCTION public.quotes_check_dealer_pair() IS
  'Trigger diferido al commit sobre quotes: una cotización dealer con dealer_pair_id tiene 0 o 2 filas, una de 20 y una de 40 Tn, iguales en las columnas compartidas (23514). SECURITY DEFINER para no depender de la política de lectura de quotes y ver también la papelera. docs/dealer-pareja.md §1.1.';

REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM anon;

-- Tres triggers, no uno: un WHEN no puede mirar NEW en un DELETE ni OLD en un INSERT. El WHEN se evalúa al momento de la fila
-- (no al commit): una suelta y los otros orígenes no encolan nada.
CREATE CONSTRAINT TRIGGER trg_quotes_dealer_pair_ins
  AFTER INSERT ON public.quotes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.dealer_pair_id IS NOT NULL)
  EXECUTE FUNCTION public.quotes_check_dealer_pair();

CREATE CONSTRAINT TRIGGER trg_quotes_dealer_pair_upd
  AFTER UPDATE ON public.quotes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.dealer_pair_id IS NOT NULL OR NEW.dealer_pair_id IS NOT NULL)
  EXECUTE FUNCTION public.quotes_check_dealer_pair();

CREATE CONSTRAINT TRIGGER trg_quotes_dealer_pair_del
  AFTER DELETE ON public.quotes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.dealer_pair_id IS NOT NULL)
  EXECUTE FUNCTION public.quotes_check_dealer_pair();

-- ── `updated_at` como token de versión ──────────────────────────────────────────────────────────────────────────────

-- Mismo cuerpo que el de 20261007120000; sólo crece la lista de columnas que no cuentan como una edición (la de
-- log_quote_revision y enforce_final_quote_edit más los tres campos heredados del reporte). Las tres de la papelera siguen
-- ahí, literales (trash-triggers.sql-parity.test.ts). Un UPDATE que no cambia nada sigue moviendo `updated_at`, como hoy.
CREATE OR REPLACE FUNCTION public.quotes_set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if (new.deleted_at is distinct from old.deleted_at
      or new.deleted_by is distinct from old.deleted_by
      or new.trash_batch_id is distinct from old.trash_batch_id
      or new.favorites_count is distinct from old.favorites_count
      or new.reports_count is distinct from old.reports_count
      or new.view_count is distinct from old.view_count
      or new.last_viewed_at is distinct from old.last_viewed_at
      or new.reported_by is distinct from old.reported_by
      or new.reported_at is distinct from old.reported_at
      or new.report_reason is distinct from old.report_reason)
     and (to_jsonb(new) - array['deleted_at', 'deleted_by', 'trash_batch_id',
                                'favorites_count', 'reports_count', 'view_count', 'last_viewed_at',
                                'reported_by', 'reported_at', 'report_reason', 'updated_at']::text[])
       = (to_jsonb(old) - array['deleted_at', 'deleted_by', 'trash_batch_id',
                                'favorites_count', 'reports_count', 'view_count', 'last_viewed_at',
                                'reported_by', 'reported_at', 'report_reason', 'updated_at']::text[]) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

COMMENT ON FUNCTION public.quotes_set_updated_at() IS
  'set_updated_at() de quotes, que no pisa updated_at cuando el UPDATE sólo tocó las columnas de la papelera (deleted_at, deleted_by, trash_batch_id; docs/papelera-vehiculos.md §5) o contadores y moderación (favorites_count, reports_count, view_count, last_viewed_at, reported_by, reported_at, report_reason): updated_at = última edición de contenido, el token de versión de update_dealer_quote_pair (docs/dealer-pareja.md §1.2).';

REVOKE ALL ON FUNCTION public.quotes_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quotes_set_updated_at() FROM anon;

-- ── Guardar la pareja: las dos filas o ninguna, con control de concurrencia ────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_dealer_quote_pair(
  p_pair_id             uuid,
  p_expected_updated_at timestamptz,
  p_shared              jsonb,
  p_per_container       jsonb
) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  -- Lo que se escribe igual en las dos filas (DEALER_PAIR_SHARED_COLUMNS menos created_by, created_at, kind, status,
  -- deleted_at y trash_batch_id, que una edición nunca toca) y lo que lleva cada contenedor. Nunca se escribe
  -- import_source, kind, dealer_container, dealer_pair_id, created_by ni created_at.
  v_shared_keys constant text[] := ARRAY[
    'lead_id', 'title', 'formula_version_id', 'card_template_version_id',
    'exchange_mode', 'show_bob',
    'auction', 'fob_or_msrp', 'fees_percent', 'transfer_percent', 'crane',
    'commission', 'documentation', 'blue_dollar', 'official_dollar',
    'computed_fees', 'computed_transfer_usa', 'computed_cif',
    'computed_tax_ga', 'computed_tax_iva', 'computed_tax_ice', 'computed_tax_total',
    'computed_policy', 'constants_snapshot', 'dealer_destination',
    'participation_guarantee', 'participation_guarantee_percent', 'show_participation_guarantee',
    'special_usa_account_enabled', 'special_usa_account', 'china_snapshot', 'discount_usd',
    'invoice_number', 'invoice_url', 'invoice_amount_usd', 'invoice_date'
  ];
  v_container_keys constant text[] := ARRAY[
    'transport', 'hybrid_export_cost', 'computed_total_usd', 'computed_total_bob', 'computed_total_usd_blue'
  ];
  v_row     record;
  v_locked  integer := 0;
  v_max     timestamptz;
  v_c       text;
  v_ids     jsonb;
  v_updated timestamptz;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  IF p_shared IS NULL OR jsonb_typeof(p_shared) <> 'object'
     OR NOT (p_shared ?& v_shared_keys)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_shared) AS k WHERE k <> ALL (v_shared_keys)) THEN
    RAISE EXCEPTION 'p_shared tiene que traer exactamente las columnas compartidas de la pareja'
      USING ERRCODE = '22023';
  END IF;

  IF p_per_container IS NULL OR jsonb_typeof(p_per_container) <> 'object'
     OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_per_container) AS k) IS DISTINCT FROM ARRAY['20', '40'] THEN
    RAISE EXCEPTION 'p_per_container tiene que traer la clave 20 y la clave 40'
      USING ERRCODE = '22023';
  END IF;
  FOREACH v_c IN ARRAY ARRAY['20', '40'] LOOP
    IF jsonb_typeof(p_per_container -> v_c) <> 'object'
       OR NOT ((p_per_container -> v_c) ?& v_container_keys)
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_per_container -> v_c) AS k WHERE k <> ALL (v_container_keys)) THEN
      RAISE EXCEPTION 'p_per_container.% tiene que traer exactamente las columnas por contenedor', v_c
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Las dos filas, en orden de id (el mismo de delete_quote: sin abrazo mortal). Como invocador, la política de UPDATE
  -- «quotes: editar» (autor o admin/owner) es la que autoriza: una fila que no la pasa no se bloquea ni se devuelve.
  FOR v_row IN
    SELECT id, updated_at FROM quotes WHERE dealer_pair_id = p_pair_id ORDER BY id FOR UPDATE
  LOOP
    v_locked := v_locked + 1;
    v_max := greatest(v_max, v_row.updated_at);
  END LOOP;

  IF v_locked = 0 THEN
    -- «quotes: leer» es USING (true): si la pareja existe, lo que falta es permiso; nunca sale como conflicto.
    IF EXISTS (SELECT 1 FROM quotes WHERE dealer_pair_id = p_pair_id) THEN
      RAISE EXCEPTION 'sin permiso para editar esta cotización' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  IF v_locked <> 2 THEN
    RAISE EXCEPTION 'la pareja de cotizaciones dealer no está completa (% fila(s))', v_locked;
  END IF;

  -- PT409 (no 40001): un updated_at viejo no se resuelve reintentando. Las dos filas comparten updated_at (se escriben en
  -- la misma transacción y los contadores ya no lo mueven), así que alcanza un token.
  IF v_max IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'La cotización cambió en otra pestaña o por otra persona desde que la abriste. Recargá para ver la versión actual.'
      using errcode = 'PT409';
  END IF;

  -- UNA sola sentencia: las columnas compartidas salen de la misma fila `r` (iguales por construcción; el trigger diferido
  -- sólo lo confirma) y las cinco por contenedor, de la clave de cada fila.
  UPDATE quotes q SET
    lead_id                         = r.lead_id,
    title                           = r.title,
    formula_version_id              = r.formula_version_id,
    card_template_version_id        = r.card_template_version_id,
    exchange_mode                   = r.exchange_mode,
    show_bob                        = r.show_bob,
    auction                         = r.auction,
    fob_or_msrp                     = r.fob_or_msrp,
    fees_percent                    = r.fees_percent,
    transfer_percent                = r.transfer_percent,
    crane                           = r.crane,
    commission                      = r.commission,
    documentation                   = r.documentation,
    blue_dollar                     = r.blue_dollar,
    official_dollar                 = r.official_dollar,
    computed_fees                   = r.computed_fees,
    computed_transfer_usa           = r.computed_transfer_usa,
    computed_cif                    = r.computed_cif,
    computed_tax_ga                 = r.computed_tax_ga,
    computed_tax_iva                = r.computed_tax_iva,
    computed_tax_ice                = r.computed_tax_ice,
    computed_tax_total              = r.computed_tax_total,
    computed_policy                 = r.computed_policy,
    constants_snapshot              = r.constants_snapshot,
    dealer_destination              = r.dealer_destination,
    participation_guarantee         = r.participation_guarantee,
    participation_guarantee_percent = r.participation_guarantee_percent,
    show_participation_guarantee    = r.show_participation_guarantee,
    special_usa_account_enabled     = r.special_usa_account_enabled,
    special_usa_account             = r.special_usa_account,
    china_snapshot                  = r.china_snapshot,
    discount_usd                    = r.discount_usd,
    invoice_number                  = r.invoice_number,
    invoice_url                     = r.invoice_url,
    invoice_amount_usd              = r.invoice_amount_usd,
    invoice_date                    = r.invoice_date,
    transport                       = (p_per_container -> q.dealer_container::text ->> 'transport')::numeric,
    hybrid_export_cost              = (p_per_container -> q.dealer_container::text ->> 'hybrid_export_cost')::numeric,
    computed_total_usd              = (p_per_container -> q.dealer_container::text ->> 'computed_total_usd')::numeric,
    computed_total_bob              = (p_per_container -> q.dealer_container::text ->> 'computed_total_bob')::numeric,
    computed_total_usd_blue         = (p_per_container -> q.dealer_container::text ->> 'computed_total_usd_blue')::numeric
  FROM jsonb_populate_record(NULL::public.quotes, p_shared) AS r
  WHERE q.dealer_pair_id = p_pair_id;

  SELECT jsonb_object_agg(dealer_container::text, id), max(updated_at)
    INTO v_ids, v_updated
    FROM quotes WHERE dealer_pair_id = p_pair_id;

  RETURN jsonb_build_object('ids', v_ids, 'updated_at', v_updated);
END;
$$;

COMMENT ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) IS
  'Guarda las dos cotizaciones de una pareja dealer (20 y 40 Tn) en una sola sentencia, con bloqueo optimista por updated_at (PT409). p_shared = las columnas compartidas, iguales en las dos; p_per_container = {"20": {…}, "40": {…}} con transport, hybrid_export_cost y los tres computed_total_*. INVOKER: la política «quotes: editar» autoriza. docs/dealer-pareja.md §3.3.';

REVOKE ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) FROM anon;
GRANT ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) TO service_role;

-- ── Borrar e invalidar: siempre la pareja junta ─────────────────────────────────────────────────────────────────────

-- El cuerpo de 20261007120000, sin tocar una línea: sólo se suma una variable, `dealer_pair_id` en el SELECT inicial y el
-- bloque de la pareja, que termina en RETURN antes de los chequeos de siempre.
CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_role    text;
  v_owner   uuid;
  v_trashed timestamptz;
  v_pair    uuid;
  v_stop    smallint;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by, deleted_at, dealer_pair_id INTO v_owner, v_trashed, v_pair FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  IF v_trashed IS NOT NULL THEN
    RAISE EXCEPTION
      'Esta cotización está en la papelera con su vehículo: se restaura o se purga con ese lote, no se elimina suelta.';
  END IF;

  -- La pareja 20/40 de una compra dealer (docs/dealer-pareja.md §8): se borran las DOS, nunca una sola (el trigger diferido
  -- lo impediría en el commit). Se bloquean en orden de id, como update_dealer_quote_pair, y los chequeos de abajo se
  -- hacen sobre las dos nombrando el contenedor que frena. El autor y el estado son compartidos: alcanza con mirar una fila.
  IF v_pair IS NOT NULL THEN
    PERFORM 1 FROM quotes WHERE dealer_pair_id = v_pair ORDER BY id FOR UPDATE;

    SELECT q.dealer_container INTO v_stop
      FROM quotes q
     WHERE q.dealer_pair_id = v_pair
       AND EXISTS (SELECT 1 FROM public.quote_invoices i WHERE i.quote_id = q.id)
     ORDER BY q.dealer_container
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION
        'No se puede eliminar una cotización con comprobantes emitidos (la de % Tn).', v_stop;
    END IF;

    SELECT q.dealer_container INTO v_stop
      FROM quotes q
     WHERE q.dealer_pair_id = v_pair
       AND EXISTS (
         SELECT 1 FROM public.chat_messages m
          WHERE m.quote_id = q.id AND m.deleted_at IS NULL
       )
     ORDER BY q.dealer_container
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION
        'No se puede eliminar una cotización referenciada en un chat (la de % Tn).', v_stop;
    END IF;

    DELETE FROM quotes WHERE dealer_pair_id = v_pair;
    RETURN;
  END IF;

  -- SIN filtrar por `voided_at`, a propósito: el FK es ON DELETE RESTRICT sobre
  -- TODAS las filas. Filtrar por vigentes dejaría pasar el caso «todos anulados»
  -- y el usuario vería el error de FK en crudo. No lo "arregles" de vuelta.
  IF EXISTS (
    SELECT 1 FROM public.quote_invoices WHERE quote_id = p_quote_id
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización con comprobantes emitidos.';
  END IF;

  -- Mismo razonamiento que el guard de arriba, para chat_messages.quote_id
  -- (20260905040000): sin este chequeo, el FK RESTRICT abortaría el DELETE
  -- con un error crudo de Postgres en vez de un mensaje legible.
  IF EXISTS (
    SELECT 1 FROM public.chat_messages
    WHERE quote_id = p_quote_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización referenciada en un chat.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$$;

COMMENT ON FUNCTION public.delete_quote(uuid) IS
  'Borra una cotización si el llamante es su autor o admin/owner Y no tiene ningún comprobante emitido (vigente o anulado) NI está referenciada en un chat vivo: ambos FK (quote_invoices, chat_messages.quote_id) son RESTRICT. Sobre una dealer emparejada (dealer_pair_id) borra las DOS (20 y 40 Tn) y los chequeos miran las dos.';

REVOKE ALL ON FUNCTION public.delete_quote(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_quote(uuid) FROM anon;

CREATE OR REPLACE FUNCTION public.set_quote_status(p_quote_id uuid, p_status text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
  v_pair uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select role into v_role from profiles where id = v_uid;
  if v_role not in ('owner', 'admin') then
    raise exception 'sin permiso para cambiar estado de cotización';
  end if;
  if p_status not in ('active', 'invalid') then
    raise exception 'estado inválido: %', p_status;
  end if;
  -- La pareja 20/40 de una compra dealer (docs/dealer-pareja.md §8): `status` es compartido, así que se cambian las DOS en
  -- una sola sentencia (cambiar una sola moriría en el commit, por quotes_check_dealer_pair).
  select dealer_pair_id into v_pair from quotes where id = p_quote_id and deleted_at is null;
  if v_pair is not null then
    perform 1 from quotes where dealer_pair_id = v_pair order by id for update;
    update quotes set status = p_status, updated_at = now()
     where dealer_pair_id = v_pair and deleted_at is null;
    return;
  end if;
  update quotes set status = p_status, updated_at = now()
   where id = p_quote_id and deleted_at is null;
  if not found then raise exception 'cotización no encontrada'; end if;
end;
$$;

COMMENT ON FUNCTION public.set_quote_status(uuid, text) IS
  'Invalida o reactiva una cotización (sólo admin/owner). Sobre una dealer emparejada (dealer_pair_id) cambia las DOS (20 y 40 Tn): status es compartido. docs/dealer-pareja.md §8.';

REVOKE ALL ON FUNCTION public.set_quote_status(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_quote_status(uuid, text) FROM anon;

COMMIT;
