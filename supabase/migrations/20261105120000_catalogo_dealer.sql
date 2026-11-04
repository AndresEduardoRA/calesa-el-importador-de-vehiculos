-- El catálogo de vehículos de «Compra dealer USA», parte D1: los datos (docs/catalogo-dealer.md §1 y §11).
--
-- Qué agrega:
--   · dealer_vehicles y dealer_vehicle_images: la ficha y sus fotos. Tabla propia (no catalog_vehicles con un origen: cada
--     lector de China tendría que filtrar), sin papelera (archivar es is_active = false; borrar, sólo sin cotizaciones).
--   · El bucket público `dealer` y sus tres políticas de storage.objects (todas TO authenticated, ninguna TO public).
--   · quotes.dealer_vehicle_id: el vínculo de una cotización dealer con su ficha (FK RESTRICT, sólo dealer, índice parcial).
--     Es columna COMPARTIDA de la pareja 20/40: quotes_check_dealer_pair() y update_dealer_quote_pair() se redefinen con
--     'dealer_vehicle_id' justo después de 'dealer_destination' (un cambio cada una; el resto de los cuerpos es el de
--     20261104120000, línea por línea).
--   · storage_object_refcount(): una rama 'dealer' (sólo se INSERTA; la función está en producción).
--   · search_dealer_vehicles(): la lista y la búsqueda con cursor (docs/catalogo-dealer.md §8).
--
-- Permisos (P2, respondida el 2026-11-04): leer, todo usuario autenticado; escribir (tablas, fotos y bucket), SÓLO dueño y admin,
-- con el mismo mecanismo que catalog_vehicles (get_my_role() = ANY (admin, owner); esquema:42383 y :42403, storage `catalog`).
-- NO hay clave nueva ni se toca permissions / role_permissions. Las políticas dealer suman NOT is_blocked, que las de China no
-- tienen (get_my_role() no mira el bloqueo): un admin o dueño bloqueado tampoco escribe. El asesor lee y vincula una ficha a su
-- cotización (quotes.dealer_vehicle_id por update_dealer_quote_pair) pero no la crea ni la edita.
--
-- Qué NO cambia: ninguna pantalla (dealer_vehicle_id queda siempre NULL desde la app hasta D3), ninguna otra función, ninguna
-- política de China ni de Oficina, ninguna vista de `web`. No hay relleno: las dealer de hoy quedan con el vínculo en NULL.
--
-- Despliegue: ANTES que el código y DESPUÉS de 20261104120000, 20261104130000 y 20261104140000. Código viejo contra la base nueva:
-- update_dealer_quote_pair exige claves exactas (22023) y el código viejo no manda dealer_vehicle_id, así que no guarda una
-- pareja; por eso migración y código viajan en la misma tanda. Los CREATE INDEX no son CONCURRENTLY (van dentro del BEGIN):
-- las tablas nuevas están vacías y el de quotes es parcial sobre una columna NULL en toda fila (milisegundos).
-- Rollback: DROP INDEX quotes_dealer_vehicle_idx; ALTER TABLE quotes DROP CONSTRAINT quotes_dealer_vehicle_chk, DROP CONSTRAINT
-- quotes_dealer_vehicle_fkey, DROP COLUMN dealer_vehicle_id; DROP TABLE dealer_vehicle_images, dealer_vehicles; DROP FUNCTION
-- search_dealer_vehicles(text, text, timestamptz, uuid, integer), dealer_vehicles_price_date(), dealer_vehicle_images_cap();
-- DELETE FROM storage.objects / storage.buckets WHERE id = 'dealer' (por la API: un DELETE SQL deja el archivo huérfano) y DROP
-- POLICY dealer_*_writer ON storage.objects; quotes_check_dealer_pair, update_dealer_quote_pair y storage_object_refcount
-- vuelven al cuerpo de 20261104120000 / 20261004130000 (la rama 'dealer' sale).

BEGIN;

-- ── 1. La ficha ─────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.dealer_vehicles (
  id               uuid        DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
  title            text        NOT NULL,
  brand            text,
  model            text,
  year             integer,
  trim             text,
  mileage_mi       integer,
  vin              text,
  color            text,
  dealer_name      text,
  dealer_location  text,
  listing_url      text,
  vehicle_type     text        NOT NULL DEFAULT 'auto',
  dealer_price_usd numeric(14,2),
  dealer_price_at  date,
  note             text,
  is_active        boolean     NOT NULL DEFAULT true,
  -- La columna que sostiene la búsqueda. `coalesce` en CADA parte: con una NULL el `||` entero es NULL y la fila no se
  -- encontraría nunca. `concat_ws` no sirve: es STABLE y una columna generada exige IMMUTABLE.
  search_text      text GENERATED ALWAYS AS (public.f_unaccent(lower(
                     coalesce(title, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(model, '') || ' ' ||
                     coalesce(vin, '')   || ' ' || coalesce(dealer_name, '')))) STORED,
  created_by       uuid        NOT NULL REFERENCES public.profiles(id),
  updated_by       uuid        REFERENCES public.profiles(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dealer_vehicles_title_chk    CHECK (btrim(title) <> ''),
  CONSTRAINT dealer_vehicles_year_chk     CHECK (year IS NULL OR year BETWEEN 1900 AND 2100),
  CONSTRAINT dealer_vehicles_mileage_chk  CHECK (mileage_mi IS NULL OR mileage_mi >= 0),
  CONSTRAINT dealer_vehicles_url_chk      CHECK (listing_url IS NULL OR listing_url ~* '^https?://'),
  CONSTRAINT dealer_vehicles_type_chk     CHECK (vehicle_type IN ('moto', 'auto', 'usa_chile', 'hybrid')),
  CONSTRAINT dealer_vehicles_price_chk    CHECK (dealer_price_usd IS NULL OR dealer_price_usd > 0),
  CONSTRAINT dealer_vehicles_price_at_chk CHECK ((dealer_price_usd IS NULL) = (dealer_price_at IS NULL))
);

COMMENT ON TABLE public.dealer_vehicles IS
  'Catálogo de vehículos de las cotizaciones de Compra dealer USA (docs/catalogo-dealer.md). Una ficha da título, tipo, precio sugerido (dealer_price_usd con su fecha dealer_price_at) y fotos a la cotización que la vincula (quotes.dealer_vehicle_id, FK RESTRICT). No es raíz de la papelera: archivar = is_active false. Lectura: todo autenticado; escritura: sólo dueño y admin y sin bloqueo (mismo mecanismo que catalog_vehicles, sin clave de permiso).';

CREATE TABLE public.dealer_vehicle_images (
  id                uuid        DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
  dealer_vehicle_id uuid        NOT NULL REFERENCES public.dealer_vehicles(id) ON DELETE CASCADE,
  url               text        NOT NULL,
  sort_order        integer     NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.dealer_vehicle_images IS
  'Fotos de una ficha dealer (bucket público `dealer`). La de menor sort_order es la portada; hasta 12 por ficha (dealer_vehicle_images_cap). Entra en el mapa de storage_object_refcount.';

-- La fecha del precio se pone sola al escribir un precio nuevo, para que ningún camino (la pantalla, un PATCH directo) deje un
-- precio con la fecha de otro. Se puede corregir a mano: si el UPDATE cambia la fecha, se respeta.
CREATE FUNCTION public.dealer_vehicles_price_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF NEW.dealer_price_usd IS NULL THEN
    NEW.dealer_price_at := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.dealer_price_at := coalesce(NEW.dealer_price_at, current_date);
  ELSIF NEW.dealer_price_usd IS DISTINCT FROM OLD.dealer_price_usd
        AND NEW.dealer_price_at IS NOT DISTINCT FROM OLD.dealer_price_at THEN
    NEW.dealer_price_at := current_date;
  ELSIF NEW.dealer_price_at IS NULL THEN
    NEW.dealer_price_at := current_date;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_dealer_vehicles_price_date BEFORE INSERT OR UPDATE OF dealer_price_usd, dealer_price_at
  ON public.dealer_vehicles FOR EACH ROW EXECUTE FUNCTION public.dealer_vehicles_price_date();
CREATE TRIGGER trg_dealer_vehicles_upd BEFORE UPDATE ON public.dealer_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Tope de fotos por ficha (docs/catalogo-dealer.md §2, §8). Un guarda de orden de magnitud, no un contador exacto: dos altas
-- simultáneas pueden pasarse. Espejo en TypeScript: DEALER_VEHICLE_MAX_IMAGES (un test de paridad compara los dos).
CREATE FUNCTION public.dealer_vehicle_images_cap() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF (SELECT count(*) FROM public.dealer_vehicle_images WHERE dealer_vehicle_id = NEW.dealer_vehicle_id) >= 12 THEN
    RAISE EXCEPTION 'Una ficha dealer admite hasta 12 fotos' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_dealer_vehicle_images_cap BEFORE INSERT ON public.dealer_vehicle_images
  FOR EACH ROW EXECUTE FUNCTION public.dealer_vehicle_images_cap();

-- ── 2. Índices (cada uno con la consulta que lo usa: docs/catalogo-dealer.md §8) ─────────────────────────────────────
CREATE INDEX idx_dealer_vehicles_active_order    ON public.dealer_vehicles (created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_archived_order  ON public.dealer_vehicles (created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_search_active   ON public.dealer_vehicles USING gin (search_text extensions.gin_trgm_ops) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_search_archived ON public.dealer_vehicles USING gin (search_text extensions.gin_trgm_ops) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicle_images_vehicle   ON public.dealer_vehicle_images (dealer_vehicle_id, sort_order);
-- El refcount cuenta por el path del objeto; sin este índice leería la tabla entera. Es la misma expresión que usa su rama.
CREATE INDEX idx_dealer_vehicle_images_path      ON public.dealer_vehicle_images ((public.storage_path_from_public_url('dealer', url)));

-- ── 3. RLS: leer, todo autenticado; escribir, dueño y admin y sin bloqueo ────────────────────────────────────────────
ALTER TABLE public.dealer_vehicles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_vehicle_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "dealer_vehicles: leer" ON public.dealer_vehicles FOR SELECT TO authenticated USING (true);
CREATE POLICY "dealer_vehicles: insertar" ON public.dealer_vehicles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)
              AND created_by = auth.uid());
CREATE POLICY "dealer_vehicles: editar" ON public.dealer_vehicles FOR UPDATE TO authenticated
  USING      ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));
CREATE POLICY "dealer_vehicles: eliminar" ON public.dealer_vehicles FOR DELETE TO authenticated
  USING ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

CREATE POLICY "dealer_vehicle_images: leer" ON public.dealer_vehicle_images FOR SELECT TO authenticated USING (true);
CREATE POLICY "dealer_vehicle_images: insertar" ON public.dealer_vehicle_images FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));
CREATE POLICY "dealer_vehicle_images: editar" ON public.dealer_vehicle_images FOR UPDATE TO authenticated
  USING      ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));
CREATE POLICY "dealer_vehicle_images: eliminar" ON public.dealer_vehicle_images FOR DELETE TO authenticated
  USING ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

REVOKE ALL ON TABLE public.dealer_vehicles       FROM anon;
REVOKE ALL ON TABLE public.dealer_vehicle_images FROM anon;
REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM anon;
REVOKE ALL ON FUNCTION public.dealer_vehicle_images_cap() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dealer_vehicle_images_cap() FROM anon;

-- ── 4. El bucket de fotos y sus políticas ────────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('dealer', 'dealer', true, 5242880, '{image/webp,image/jpeg,image/png}');

-- Todas TO authenticated y por rol. Ninguna TO public: las URL públicas sirven igual (el flag `public` del bucket habilita
-- /object/public/) y la regla de anon no admite más excepciones (test/sql-parity/anon-legacy.ts). `catalog` tiene además un SELECT
-- TO public heredado: dealer NO lo copia. SELECT hace falta para quien escribe: sin él, `remove()` borra con DELETE … RETURNING,
-- no ve la fila y devuelve [] sin error. No hay UPDATE: los objetos se nombran por hash de contenido y nunca se reescriben.
CREATE POLICY dealer_select_writer ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'dealer'
         AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

CREATE POLICY dealer_insert_writer ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'dealer'
         AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

CREATE POLICY dealer_delete_writer ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'dealer'
         AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- ── 5. storage_object_refcount: UNA rama más (en producción: sólo se inserta; el resto es el cuerpo vigente) ──────────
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
    when 'dealer' then
      select count(*) into v_n from public.dealer_vehicle_images
       where public.storage_path_from_public_url('dealer', url) = p_path;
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

COMMENT ON FUNCTION public.storage_object_refcount(p_bucket text, p_path text) IS 'Cuántas filas de public referencian todavía el objeto `p_bucket/p_path` (docs/papelera-vehiculos.md §4.2). El mapa vive acá y en ningún otro lado: lo usan los cleanupOrphan* de las actions (capa 3 de CLAUDE.md), el rollback de la subida de documentos de repuestos y de China y la edge function trash-storage-gc antes de borrar (capa 4). Cuenta TODAS las filas —las de otros lotes de la papelera, que pueden restaurarse, y las borradas suave, que siguen siendo evidencia—: conservador a propósito, porque equivocarse para arriba cuesta un objeto de más y para abajo una foto rota o un DUI perdido. vehicle-files suma vehicle_documents, vehicle_expenses, (B6) part_item_documents y (C5) china_unit_documents; dealer (catálogo dealer, D1) cuenta dealer_vehicle_images. SECURITY DEFINER para que el conteo no dependa de que una policy de lectura siga abierta. Un bucket fuera del mapa levanta excepción, nunca devuelve 0.';

REVOKE ALL ON FUNCTION public.storage_object_refcount(p_bucket text, p_path text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storage_object_refcount(p_bucket text, p_path text) FROM anon;

-- ── 6. El vínculo en la cotización ───────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.quotes ADD COLUMN dealer_vehicle_id uuid;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_fkey
  FOREIGN KEY (dealer_vehicle_id) REFERENCES public.dealer_vehicles(id) ON DELETE RESTRICT;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_chk
  CHECK (dealer_vehicle_id IS NULL OR import_source = 'dealer');

COMMENT ON COLUMN public.quotes.dealer_vehicle_id IS
  'La ficha del catálogo dealer (dealer_vehicles) que una cotización dealer vincula: de ella salen las fotos (en vivo; título, precio y tipo se copian a la cotización). Columna COMPARTIDA de la pareja 20/40. FK RESTRICT: una ficha con cotizaciones no se borra, se archiva. NO es un ancla (quotes_dealer_preventa_chk no cambia ni la papelera la mira). docs/catalogo-dealer.md §3.';

-- Sirve a tres lectores: la pestaña Cotizaciones de la ficha (el orden de /cotizaciones), el chequeo de la FK RESTRICT al borrar
-- una ficha y nada más. Parcial: casi ninguna cotización lo tiene.
CREATE INDEX quotes_dealer_vehicle_idx ON public.quotes
  (dealer_vehicle_id, created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC)
  WHERE dealer_vehicle_id IS NOT NULL;

-- ── 7. La pareja: trigger y RPC con la columna nueva (un cambio cada uno; el resto es el cuerpo de 20261104120000) ───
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
    'computed_policy', 'constants_snapshot', 'dealer_destination', 'dealer_vehicle_id',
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
  'Trigger diferido al commit sobre quotes: una cotización dealer con dealer_pair_id tiene 0 o 2 filas, una de 20 y una de 40 Tn, iguales en las columnas compartidas (23514; dealer_vehicle_id entre ellas). SECURITY DEFINER para no depender de la política de lectura de quotes y ver también la papelera. docs/dealer-pareja.md §1.1.';

REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM anon;
REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM authenticated;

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
    'computed_policy', 'constants_snapshot', 'dealer_destination', 'dealer_vehicle_id',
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
    dealer_vehicle_id               = r.dealer_vehicle_id,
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
  'Guarda las dos cotizaciones de una pareja dealer (20 y 40 Tn) en una sola sentencia, con bloqueo optimista por updated_at (PT409). p_shared = las columnas compartidas (con dealer_vehicle_id), iguales en las dos; p_per_container = {"20": {…}, "40": {…}} con transport, hybrid_export_cost y los tres computed_total_*. INVOKER: la política «quotes: editar» autoriza. docs/dealer-pareja.md §3.3.';

REVOKE ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) FROM anon;
GRANT ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb) TO service_role;

-- ── 8. La lista y la búsqueda (docs/catalogo-dealer.md §8) ──────────────────────────────────────────────────────────
-- `SET plan_cache_mode TO 'force_custom_plan'`: una función plpgsql planifica a medida sus primeras 5 llamadas por conexión y,
-- desde la 6.ª, puede pasar al plan GENÉRICO. Con el término de la búsqueda como parámetro, el genérico no puede usar el GIN
-- trigram (la selectividad de un LIKE con parámetro es un valor por defecto) y elige el índice de orden con el término como
-- filtro: para un VIN parcial o un término ausente recorre las 45.000 activas (medido a 50.000 fichas: de 1,4 ms a ~30 ms por
-- llamada desde la 6.ª; docs/DECISIONES.md, 2026-11-04). PostgREST reusa la conexión, así que es el caso normal. Con el plan a
-- medida cada llamada ve su término literal y usa el GIN; planificar cuesta décimas de milisegundo.
CREATE OR REPLACE FUNCTION public.search_dealer_vehicles(
  p_q                text        DEFAULT NULL,
  p_status           text        DEFAULT 'active',
  p_after_created_at timestamptz DEFAULT NULL,
  p_after_id         uuid        DEFAULT NULL,
  p_limit            integer     DEFAULT 12
) RETURNS TABLE (id uuid, title text, brand text, model text, year integer, vehicle_type text,
                 dealer_price_usd numeric, dealer_price_at date, dealer_name text, is_active boolean,
                 created_at timestamptz, cover_url text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    SET plan_cache_mode TO 'force_custom_plan'
    AS $$
DECLARE
  v_raw   constant text        := btrim(coalesce(p_q, ''));
  v_q     constant text        := public.search_pattern(p_q);
  v_limit constant integer     := greatest(1, least(coalesce(p_limit, 12), 50));
  v_at    constant timestamptz := coalesce(p_after_created_at, 'infinity'::timestamptz);
  v_id    constant uuid        := coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_act   constant boolean     := coalesce(p_status, 'active') IN ('active', 'all');
  v_arc   constant boolean     := coalesce(p_status, 'active') IN ('archived', 'all');
BEGIN
  IF coalesce(p_status, 'active') NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'p_status: active, archived o all' USING ERRCODE = '22023';
  END IF;

  IF v_raw = '' THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  ELSIF char_length(v_raw) >= 3 THEN
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i
             WHERE i.dealer_vehicle_id = s.id ORDER BY i.sort_order, i.id LIMIT 1)
      FROM (
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_act AND d.is_active
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
        UNION ALL
        (SELECT d.* FROM public.dealer_vehicles d
          WHERE v_arc AND NOT d.is_active
            AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
            AND (d.created_at, d.id) < (v_at, v_id)
          ORDER BY d.created_at DESC, d.id DESC LIMIT v_limit)
      ) s
     ORDER BY s.created_at DESC, s.id DESC LIMIT v_limit;
  END IF;
END
$$;

COMMENT ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) IS
  'La lista y la búsqueda del catálogo dealer, con cursor (created_at, id): p_q vacío = la lista, 1-2 letras = nada, 3 o más = búsqueda por search_text (trigrama). p_status: active, archived o all (otro valor 22023); «archivadas» es un filtro de pantalla, no una frontera: la lectura de la tabla es para todo autenticado. El cursor es el created_at TAL CUAL lo devolvió la fila anterior (como texto) y su id. Tope de página 50 (DEALER_VEHICLES_MAX_PAGE). SECURITY INVOKER: manda la RLS de quien llama. Dos ramas estáticas (activas / archivadas) para que cada una implique el predicado de su índice parcial. plan_cache_mode = force_custom_plan: con un plan genérico el término de la búsqueda es un parámetro, el GIN no se usa y un término raro o ausente recorre todas las fichas. docs/catalogo-dealer.md §8.';

REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) TO authenticated;

COMMIT;
