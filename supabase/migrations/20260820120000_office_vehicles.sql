-- =============================================================================
-- 20260820120000 — Catálogo Oficina: office_vehicles + imágenes + bucket
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- El nav ya ofrece "Catálogo → China / Oficina" (`src/lib/layout/nav.ts:64-67`,
-- commit 2b732c3) pero la mitad Oficina no existe en ninguna parte: no hay
-- tabla, no hay bucket y `/catalogo?origen=oficina` es un 404. Esta migración
-- crea el lado de datos de ese catálogo: vehículos que YA están físicamente en
-- la oficina, listos para vender —con foto, precio, disponibilidad y ubicación—
-- frente al catálogo China, que son vehículos por importar.
--
-- POR QUÉ NO ES UNA COLUMNA EN `public.vehicles`
--
-- `vehicles` (20260812012809_remote_schema.sql:5657) es el inventario de
-- IMPORTACIÓN y su forma lo dice: `lot` es NOT NULL (el lote de Copart), trae
-- doce columnas de subasta (`auction_*`, `sale_status`, `sale_flags`,
-- `source_url`, `last_scraped_at`, `yard_time_zone`) y toda la logística cuelga
-- de ella (`current_state_id`, `shipment_vehicles`,
-- `customs_declaration_vehicles`, `vehicle_documents`, y la RLS de
-- `can_access_vehicle_logistics()`). Un auto que ya está en la oficina no tiene
-- lote de subasta: meterlo ahí obligaría a inventar un `lot` falso y
-- contaminaría todos los listados, filtros y el pipeline logístico.
--
-- Además sus imágenes son CINCO COLUMNAS PLANAS (`image_url`..`image_url_5`,
-- ver `src/features/vehiculos/lib/vehicle-images.ts`) con URLs EXTERNAS de
-- Copart que nunca pasan por Storage. Para un catálogo de venta hace falta N
-- fotos propias, ordenables, subidas por nosotros.
--
-- El vínculo con importación no se pierde: `source_vehicle_id` es un FK
-- OPCIONAL a `vehicles`. Un auto que importamos nosotros y quedó en oficina
-- puede enlazar su origen; uno comprado en plaza simplemente lo deja en NULL.
-- `ON DELETE SET NULL` para que borrar el registro de importación no se lleve
-- por delante la publicación de venta.
--
-- PATRÓN: calco de `public.catalog_vehicles` + `public.catalog_vehicle_images`
-- (20260812012809_remote_schema.sql:4799 y :4783) — el otro catálogo, con la
-- misma forma: cabecera + tabla hija de imágenes ordenadas, baja lógica con
-- `is_active`, `sort_order` para el orden manual, `custom_fields jsonb` para
-- campos libres, mismas columnas de auditoría, mismo trigger `set_updated_at()`
-- y las mismas dos políticas (leer autenticado / gestionar admin-owner).
--
-- SEED: no lleva. A diferencia de `quote_depreciation_factors`, acá no hay
-- valores hardcodeados en el código que preservar: el catálogo Oficina arranca
-- vacío y se llena desde la UI.
--
-- Idempotente de punta a punta: `IF NOT EXISTS`, `DROP TRIGGER/POLICY IF EXISTS`
-- antes de cada `CREATE`, y `ON CONFLICT (id) DO NOTHING` en el bucket.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La tabla `office_vehicles`
-- -----------------------------------------------------------------------------
--
-- `brand` + `model` SEPARADOS, a diferencia de `catalog_vehicles` que solo tiene
-- un `description` largo: un catálogo de venta se filtra por marca, y derivarla
-- de un texto libre es adivinar. `title` es el nombre comercial que se publica
-- ("Toyota RAV4 2022 4x4"), `description` el texto largo.
--
-- Se reutilizan los DOS enums que ya existen en vez de inventar texto libre:
-- `public.transmission_type` (de `vehicles`) y `public.catalog_fuel_type` (del
-- catálogo China). Un catálogo nuevo con sus propios valores obligaría a la UI a
-- mantener dos vocabularios para lo mismo.
--
-- `price_usd` y `price_bob` conviven porque el negocio publica en ambas monedas
-- según el canal; ninguna es obligatoria (un vehículo puede estar cargado sin
-- precio todavía). NO se usa una columna `currency` + un `price` único: eso
-- obliga a convertir al comparar y a elegir tipo de cambio, que es justo lo que
-- acá no queremos decidir.
--
-- `status` es texto con CHECK y no un enum nuevo: el ciclo de venta local es
-- joven y va a cambiar (apartado, permuta, consignación…), y ampliar un CHECK es
-- un ALTER trivial mientras que ampliar un enum es irreversible. Convive con
-- `is_active`, que es otra cosa: `status` es el estado COMERCIAL del vehículo,
-- `is_active` es si la ficha se publica o no.
CREATE TABLE IF NOT EXISTS public.office_vehicles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),

  -- Origen opcional: el vehículo de importación del que salió esta publicación.
  source_vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,

  -- Identidad
  brand text NOT NULL,
  model text,
  year  integer,
  vin   text,
  plate text,
  color text,

  -- Ficha
  title       text NOT NULL,
  description text,
  note        text,
  condition   text,
  mileage_km  integer,

  -- Specs. Los dos enums vienen de `vehicles` y de `catalog_vehicles`.
  transmission public.transmission_type,
  fuel_type    public.catalog_fuel_type,
  engine_type  text,
  drivetrain   text,
  body_style   text,
  doors        integer,
  passengers   integer,

  -- Comercial
  price_usd        numeric(14,2),
  price_bob        numeric(14,2),
  min_price_usd    numeric(14,2),
  is_negotiable    boolean NOT NULL DEFAULT false,
  accepts_trade_in boolean NOT NULL DEFAULT false,

  -- Disponibilidad
  status               text NOT NULL DEFAULT 'available',
  reserved_for_lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  sold_at              timestamp with time zone,
  sold_price_usd       numeric(14,2),

  -- Ubicación y papeles
  location   text,
  has_plates boolean,

  -- Publicación
  is_active     boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0,
  published_at  timestamp with time zone,
  custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- Auditoría — mismas columnas que `catalog_vehicles`, pero nullable y con
  -- ON DELETE SET NULL (en `catalog_vehicles` `created_by` es NOT NULL sin
  -- acción, lo que impide dar de baja a un usuario que cargó catálogo).
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT office_vehicles_brand_not_empty CHECK (btrim(brand) <> ''),
  CONSTRAINT office_vehicles_title_not_empty CHECK (btrim(title) <> ''),

  -- Mismo rango y misma forma que `catalog_vehicles_year_chk`.
  CONSTRAINT office_vehicles_year_chk
    CHECK (year IS NULL OR (year >= 1900 AND year <= 2100)),

  -- Idéntico a `catalog_vehicles_condition_chk`, para que el vocabulario
  -- new/used sea uno solo entre los dos catálogos.
  CONSTRAINT office_vehicles_condition_chk
    CHECK (condition IS NULL OR condition IN ('new', 'used')),

  -- Espeja `vehicles_mileage_chk`.
  CONSTRAINT office_vehicles_mileage_chk
    CHECK (mileage_km IS NULL OR mileage_km >= 0),

  CONSTRAINT office_vehicles_doors_chk
    CHECK (doors IS NULL OR doors > 0),
  CONSTRAINT office_vehicles_passengers_chk
    CHECK (passengers IS NULL OR passengers > 0),

  CONSTRAINT office_vehicles_status_chk
    CHECK (status IN ('available', 'reserved', 'sold', 'withdrawn')),

  -- Los precios pueden faltar, pero un precio negativo es siempre un error de
  -- carga. No hay CHECK cruzado `min_price_usd <= price_usd` a propósito: bajar
  -- el precio de lista por debajo del piso interno mientras se negocia es un
  -- estado transitorio legítimo, y un constraint lo volvería un error duro.
  CONSTRAINT office_vehicles_prices_chk CHECK (
    (price_usd      IS NULL OR price_usd      >= 0) AND
    (price_bob      IS NULL OR price_bob      >= 0) AND
    (min_price_usd  IS NULL OR min_price_usd  >= 0) AND
    (sold_price_usd IS NULL OR sold_price_usd >= 0)
  )
);

ALTER TABLE public.office_vehicles OWNER TO postgres;

COMMENT ON TABLE public.office_vehicles IS
  'Catálogo Oficina: vehículos que ya están físicamente en la oficina y se venden en plaza. Independiente de public.vehicles (inventario de importación por subasta), con vínculo opcional vía source_vehicle_id. Gestiona admin/owner; asesores solo leen.';

COMMENT ON COLUMN public.office_vehicles.source_vehicle_id IS
  'Vehículo de importación del que salió esta publicación, si lo hubo. NULL = comprado en plaza. ON DELETE SET NULL: borrar el registro de importación no borra la publicación de venta.';

COMMENT ON COLUMN public.office_vehicles.title IS
  'Nombre comercial que se publica (ej. "Toyota RAV4 2022 4x4"). `description` es el texto largo.';

COMMENT ON COLUMN public.office_vehicles.note IS
  'INTERNO — nunca se publica. Las queries de lectura del catálogo no seleccionan esta columna.';

COMMENT ON COLUMN public.office_vehicles.min_price_usd IS
  'INTERNO — piso de negociación, nunca se publica. Las queries de lectura del catálogo no seleccionan esta columna.';

COMMENT ON COLUMN public.office_vehicles.condition IS
  'new | used (nuevo | usado). NULL = sin especificar. Mismo vocabulario que catalog_vehicles.condition.';

COMMENT ON COLUMN public.office_vehicles.status IS
  'Estado COMERCIAL: available | reserved | sold | withdrawn. Distinto de is_active, que es si la ficha se publica. Texto con CHECK y no enum: el ciclo de venta local todavía va a crecer.';

COMMENT ON COLUMN public.office_vehicles.is_active IS
  'Baja lógica / despublicar. El catálogo solo lee is_active = true; el editor las ve todas.';

COMMENT ON COLUMN public.office_vehicles.custom_fields IS
  'Campos personalizados libres { etiqueta: valor }. Mismo contrato que catalog_vehicles.custom_fields.';

COMMENT ON COLUMN public.office_vehicles.has_plates IS
  'Si el vehículo ya está placado/nacionalizado en Bolivia.';

-- Sostiene el listado por defecto: `WHERE is_active ORDER BY sort_order`.
CREATE INDEX IF NOT EXISTS idx_office_vehicles_active_sort
  ON public.office_vehicles (is_active, sort_order);

-- Filtro por disponibilidad ("solo disponibles") del catálogo.
CREATE INDEX IF NOT EXISTS idx_office_vehicles_status
  ON public.office_vehicles (status);

-- Para responder "¿este vehículo importado ya está publicado?" desde la ficha
-- de `vehicles`. Parcial: la enorme mayoría de las filas lo tiene en NULL.
CREATE INDEX IF NOT EXISTS idx_office_vehicles_source
  ON public.office_vehicles (source_vehicle_id)
  WHERE source_vehicle_id IS NOT NULL;

-- Mismo trigger que `catalog_vehicles` y el resto de las tablas del repo.
DROP TRIGGER IF EXISTS trg_office_vehicles_upd ON public.office_vehicles;

CREATE TRIGGER trg_office_vehicles_upd
  BEFORE UPDATE ON public.office_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Reutiliza el trigger del catálogo China: `custom_fields` nunca queda NULL
-- aunque un cliente mande null explícito.
DROP TRIGGER IF EXISTS trg_office_custom_fields_default ON public.office_vehicles;

CREATE TRIGGER trg_office_custom_fields_default
  BEFORE INSERT OR UPDATE ON public.office_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.normalize_catalog_custom_fields();

-- -----------------------------------------------------------------------------
-- 2. La tabla `office_vehicle_images`
-- -----------------------------------------------------------------------------
--
-- Calco literal de `catalog_vehicle_images` (:4783): tabla hija con `url` +
-- `sort_order`, no un array ni cinco columnas fijas como `vehicles`. La portada
-- es la fila con `sort_order = 0`.
--
-- Igual que el original, NO lleva `UNIQUE (office_vehicle_id, sort_order)`: la
-- escritura es un "borrar todo y reinsertar en orden" (ver `syncOfficeImages`),
-- y un UNIQUE haría fallar cualquier reordenamiento intermedio.
CREATE TABLE IF NOT EXISTS public.office_vehicle_images (
  id                uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  office_vehicle_id uuid NOT NULL
    REFERENCES public.office_vehicles(id) ON DELETE CASCADE,
  url               text NOT NULL,
  sort_order        integer NOT NULL DEFAULT 0,
  created_at        timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.office_vehicle_images OWNER TO postgres;

COMMENT ON TABLE public.office_vehicle_images IS
  'Imágenes (múltiples, ordenadas) de cada vehículo del catálogo Oficina. sort_order = 0 es la portada. Los objetos viven en el bucket público `office`, nombrados por hash de contenido.';

COMMENT ON COLUMN public.office_vehicle_images.url IS
  'URL pública del objeto en el bucket `office`. El ON DELETE CASCADE se lleva la fila, pero NO el objeto de Storage: eso lo hace deleteOfficeVehicle leyendo las URLs antes del DELETE.';

-- Espeja `idx_cvi_vehicle`: sostiene el `ORDER BY sort_order` por vehículo.
CREATE INDEX IF NOT EXISTS idx_ovi_vehicle
  ON public.office_vehicle_images (office_vehicle_id, sort_order);

-- Sostiene el refcount de la limpieza de huérfanos, que pregunta "¿alguna fila
-- referencia todavía esta URL?" antes de borrar el objeto del bucket.
CREATE INDEX IF NOT EXISTS idx_ovi_url
  ON public.office_vehicle_images (url);

-- -----------------------------------------------------------------------------
-- 3. Permisos y RLS
-- -----------------------------------------------------------------------------
--
-- Copia literal del bloque de `catalog_vehicles` / `catalog_vehicle_images`
-- (:8477-8492). El asesor LEE el catálogo (lo necesita para vender) pero no lo
-- edita; admin/owner gestionan.
--
-- Se decide contra el enum `user_role` vía `get_my_role()` y no contra el
-- catálogo RBAC por claves, igual que el catálogo China: hoy ninguna clave de
-- `public.permissions` cubre catálogo. No existe `is_admin()` en este schema.
--
-- Este es el candado REAL. Las server actions repiten el chequeo con
-- `checkAdminOrOwner()` para poder devolver `{ error }` al cliente, y la UI
-- oculta los botones según la perspectiva; ninguna de esas dos capas es una
-- barrera de seguridad por sí sola.
GRANT ALL ON TABLE public.office_vehicles TO authenticated;
GRANT ALL ON TABLE public.office_vehicles TO service_role;
REVOKE ALL ON TABLE public.office_vehicles FROM anon;

GRANT ALL ON TABLE public.office_vehicle_images TO authenticated;
GRANT ALL ON TABLE public.office_vehicle_images TO service_role;
REVOKE ALL ON TABLE public.office_vehicle_images FROM anon;

ALTER TABLE public.office_vehicles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_vehicle_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "office_vehicles: leer autenticado" ON public.office_vehicles;

CREATE POLICY "office_vehicles: leer autenticado"
  ON public.office_vehicles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "office_vehicles: admin/owner gestionar" ON public.office_vehicles;

CREATE POLICY "office_vehicles: admin/owner gestionar"
  ON public.office_vehicles
  TO authenticated
  USING (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
  WITH CHECK (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]));

DROP POLICY IF EXISTS "office_vehicle_images: leer autenticado" ON public.office_vehicle_images;

CREATE POLICY "office_vehicle_images: leer autenticado"
  ON public.office_vehicle_images
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "office_vehicle_images: admin/owner gestionar" ON public.office_vehicle_images;

CREATE POLICY "office_vehicle_images: admin/owner gestionar"
  ON public.office_vehicle_images
  TO authenticated
  USING (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
  WITH CHECK (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]));

-- -----------------------------------------------------------------------------
-- 4. El bucket `office`
-- -----------------------------------------------------------------------------
--
-- PÚBLICO, como `catalog` y a diferencia de `quote-files`/`vehicle-files`. El
-- criterio no es "imagen vs documento" sino a quién tiene que llegar el archivo:
-- estas fotos son MATERIAL DE VENTA. Se mandan por WhatsApp a clientes que no
-- tienen sesión, y pasan por el editor Konva de `share`, que ya sufre con CORS
-- y el canvas "tainted" (ver src/features/share/editor/lib/canvas-src.ts). Una
-- signed URL de 1 h se rompe cuando el cliente reabre el mensaje al día
-- siguiente, que es exactamente el caso de uso. Los documentos sensibles (DUI,
-- título) siguen privados en `vehicle-files`; ahí el criterio es el opuesto y
-- está bien.
--
-- BUCKET PROPIO Y NO UN PREFIJO DENTRO DE `catalog`: la limpieza de huérfanos
-- del catálogo China cuenta referencias contra `catalog_vehicle_images`
-- ÚNICAMENTE (src/features/cotizaciones/catalog-actions.ts:18). Meter una
-- segunda tabla en el mismo bucket convierte ese refcount en un borrado erróneo
-- esperando a pasar. Separarlos también permite el límite chico de acá.
--
-- 5 MB y no 10 como `catalog`: acá las imágenes se comprimen SIEMPRE en el
-- cliente antes de subir (`src/lib/images/compress.ts`, WebP 1280 px) y quedan
-- en ~150 KB. 5 MB es margen de sobra y a la vez un tope real que ataja una
-- subida sin comprimir.
--
-- SIN HEIC, a diferencia de `vehicle-files`. Este bucket sirve imágenes que se
-- renderizan en un `<img>` y Chrome no muestra HEIC: aceptarlo dejaría fotos
-- invisibles en el catálogo. El cliente rechaza con un mensaje claro lo que no
-- pueda decodificar, que es preferible a guardar un archivo que no se ve.
-- (En `vehicle-files` HEIC sí entra porque ahí el archivo es EVIDENCIA que se
-- descarga, no material que se muestra.)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'office', 'office', true, 5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Políticas de storage.objects para `office`
-- -----------------------------------------------------------------------------
--
-- Calco de las cuatro de `catalog` (20260812012809_remote_schema.sql:11186-11225),
-- quedándose con la variante `(SELECT public.get_my_role())` —la que fuerza
-- InitPlan y se evalúa una vez por query en vez de una por fila—. El dump trae
-- los dos sabores por duplicado (`catalog_delete_admin` y
-- `catalog_delete_admin_owner`, etc.); acá se escribe una sola vez de cada una.
--
-- SELECT `TO public` sin más condición: es lo que hace público al bucket de
-- verdad. El `public = true` de storage.buckets por sí solo no alcanza.
DROP POLICY IF EXISTS "office_select_public" ON storage.objects;

CREATE POLICY "office_select_public"
  ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'office');

DROP POLICY IF EXISTS "office_insert_admin_owner" ON storage.objects;

CREATE POLICY "office_insert_admin_owner"
  ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'office'
    AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
  );

DROP POLICY IF EXISTS "office_update_admin_owner" ON storage.objects;

CREATE POLICY "office_update_admin_owner"
  ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'office'
    AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
  )
  WITH CHECK (
    bucket_id = 'office'
    AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
  );

DROP POLICY IF EXISTS "office_delete_admin_owner" ON storage.objects;

CREATE POLICY "office_delete_admin_owner"
  ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'office'
    AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
  );
