# El catálogo de vehículos de «Compra dealer USA»

Diseño de un catálogo de vehículos para las cotizaciones dealer (`quotes.import_source = 'dealer'`), para que el título del
cotizador funcione igual que el de la cotización China. Hoy el cotizador dealer tiene un título libre
(`QuoteTitleField`, `dealer/components/quote/index.tsx:354-359`) y **ninguna foto en ningún lado**; el de China elige un
vehículo de un catálogo (`QuoteVehiclePostButton` → drawer, `china/components/quote/index.tsx:443-453`, :755-777) y de ahí
salen el título, el precio y las fotos. La entrada del 2026-11-04 de [DECISIONES.md](DECISIONES.md), «El tipo de vehículo de
Compra dealer USA», dejó esto como **pendiente**: «el catálogo de vehículos dealer (es la parte siguiente: no se empezó)».

**Decidido por el usuario antes del diseño:**

- En el cotizador dealer, el campo «Vehículo (título)» se reemplaza por lo mismo que usa China: `QuoteVehiclePostButton` →
  drawer con el catálogo (elegir, crear, desvincular), con el mismo comportamiento para un vehículo vinculado que ya no está
  disponible.
- Elegir un vehículo del catálogo llena: el **título**, las **fotos** (las de la tarjeta y las de Compartir), el **tipo de
  vehículo** (Moto / Auto Gasolina / USA → Chile / Híbrido: `constants_snapshot.vehicle_type`, la parte anterior) y un
  **precio dealer sugerido** que precarga «Precio del dealer».

**D5 (2026-11-06, decidido por el usuario):** la ficha pasa a tener **dos precios sugeridos, «Precio nuevo» y «Precio usado»**
(cualquiera puede faltar) con **una sola fecha**; en el cotizador, una ficha con los dos precios hace elegir Nuevo o Usado y la cotización
recuerda la condición. Diseño, decisiones y lo verificado en el §11, D5; las secciones de abajo llevan la marca **D5** donde cambiaron.

Esto es **diseño**: no hay migración ni código. Todo lo que dice «hoy» se leyó contra `supabase/migrations/` y `src/` el
2026-11-04, sobre `main` en `f0c1e3fd`. «esquema» es `supabase/migrations/20261007120000_esquema.sql`; «S» es
`supabase/migrations/20261007120002_storage_y_cron.sql`. El contenedor de la pareja se nombra en pies (20 / 40), como en la
pantalla desde el 2026-11-04; los identificadores siguen con 20 / 40.

**Reglas heredadas que este documento no discute** (`CLAUDE.md` y `.claude/rules/escala.md`): `anon` cerrado (cada tabla y
cada función con su `REVOKE ALL … FROM anon` estático y con firma completa; cada política con `TO` explícito, sin `public`);
conflicto de edición = `PT409`; ninguna lectura de Supabase desde un componente; la action revalida y el cliente no refresca
(salvo las excepciones del `CLAUDE.md`); un `.in()` de seguimiento se acota con los ids de la página; toda búsqueda con un
índice que la sostenga y ninguna respuesta truncada en silencio; las dependencias entre features van en un solo sentido y
nunca contra el barrel raíz de la otra.

---

## 0. Hechos del código que deciden el diseño

1. **Una dealer no puede tener vehículo.** `quotes_dealer_preventa_chk` exige `vehicle_id`, `catalog_vehicle_id` y
   `office_vehicle_id` en `NULL` (`20261030120000_compra_directa_usa.sql:38-48`); `dealerQuoteRow` los escribe en `null`
   (`dealer/lib/build-quote-dealer.ts:455-457`); y `catalog_vehicle_id` está entre las columnas de **identidad** de la pareja
   (`dealer/lib/dealer-pair-columns.ts:102-109`), las que la RPC nunca escribe.
2. **`catalog_vehicles` es China en todos sus lectores.** Vitrina: `'china' AS origen` (esquema:33993) con un `WHERE` sin
   filtro de origen (:34077); búsqueda: `search_catalog_vehicles`, «Catálogo China» (:19061-19115); papelera: es la raíz
   `'china'` (:2413-2441, los criterios C1–C6 de la purga masiva :23563-23600); unidades China: `china_units.catalog_vehicle_id`
   (:39801) y `create_china_units_from_quote` (:7330-7356); vitrina y precio público: `set_vehicle_showcase` (:22240) y
   `apply_vehicle_public_price` (:4224); `category_id NOT NULL` hacia `catalog_categories`, «catálogo de importación China»
   (:28303, :28247); costos `fob_usd` y `purchase_price_china` (:28306-28307); refcount de storage `'catalog'` (:22839).
   Oficina ya es una tabla propia por esa misma razón (`catalogo/README.md:22-30`).
3. **El catálogo China se gestiona por rol, no por clave.** RLS `admin/owner gestionar` y `leer autenticado` (esquema:42397-42417),
   `requireRole('admin','owner')` en `cotizaciones/catalog-actions.ts:75…384`. `canManageCatalog` sale del rol de la
   perspectiva (`app/(dashboard)/cotizaciones/nuevo/page.tsx:160`) y **`/editar` no lo pasa**: llega `false`
   (`components/new-quote-switcher.tsx:48`).
4. **Elegir en China pisa título y precio, también al editar** (`china/hooks/use-china-quote.ts:257-268`: `title`,
   `fob_or_msrp` y `purchase_china: null`). Lo derivado (tributos, transporte) sólo se sugiere si no es manual y **nunca al
   editar** una cotización guardada (:269-344, «esa cotización ya tiene un número que vio un cliente»). Desvincular sólo
   borra el vínculo (:349-358). `XCell` ya tiene el punto «Sugerido según el vehículo vinculado» (`components/ui/x-cell.tsx:44-49`,
   :339).
5. **Vínculo no disponible, en China.** Si `fetchCatalogVehicleById` vuelve vacío con la FK puesta, `linkedVehicleHidden` y el
   rótulo «Vehículo no disponible» (`lib/linked-vehicle-placeholder.ts:20-22`, `use-china-quote.ts:195-218`); el picker no
   dibuja la tarjeta fijada y **no hay cómo desvincular** (`catalog-picker-list.tsx:133-142`): la salida es elegir otro. Un
   modelo inactivo sí carga y se ve normal, sin etiqueta (`catalog-vehicles.client.ts:142-160`, sin filtro de `is_active`).
   **Montar el cotizador sólo lee la ficha** para el botón: los valores llegan por la URL (`catalogo/lib/quote-links.ts:10-40`).
6. **Las fotos se leen en vivo, en dos tiempos** (`cotizaciones/README.md:213-258`): la portada de cada fila con un embed
   (`queries/quote-select.ts:54-55`, :91, :97, `onlyCoverPhoto` :117-126) y todas las fotos al abrir Compartir
   (`queries/share-linked-vehicle.client.ts:27-69`). Para dealer: `resolveLinkedVehicle` cae en la rama USA
   (`lib/quote-linked-vehicle.ts:90-95`), `/compartir` le da `[]` (`lib/build-editor-quote.ts:41-58`), la lectura de Compartir
   sólo conoce china y office (`share-linked-vehicle.client.ts:27-35`) y «Las dos» deja a la hermana con `linkedVehicle: null`
   (`lib/share-dealer-pair.ts:66-71`). Ninguna plantilla de tarjeta usa imágenes.
7. **La lista China pagina por desplazamiento** (`CATALOG_VEHICLES_PAGE_SIZE = 10`, `count: 'exact'` + `.range()`,
   `catalog-vehicles.client.ts:11`, :68-75) y busca con `.or(ilike)` (:86-88). `search_catalog_vehicles` **no tiene índice
   trigram** aunque su comentario cite uno medido (esquema:19061-19106; los únicos `gin_trgm_ops` son de `leads` y `vehicles`,
   :36624-37380). **Ninguna lista del repo pagina por cursor compuesto**: el chat usa sólo `created_at`
   (`chat/queries/chat-realtime.client.ts:105-125`).
8. **El título libre de China vive dentro del drawer** (`catalog-tab.tsx:76-80`, un `QuoteTitleField` rotulado «Título»).
9. **El tipo vive en `constants_snapshot.vehicle_type`**, compartido por la pareja; cambiarlo va por `dealerVehicleTypeChange`
   (`dealer/lib/dealer-vehicle-type.ts:28-67`), que repone documentación y export a los de la fórmula y traslada el factor DP;
   un `update({ vehicle_type })` directo se salta todo eso. Los cuatro valores y sus rótulos: `usa/types.ts:4`,
   `lib/vehicle-type.ts:14-21`.
10. **Una columna compartida nueva en la pareja obliga a redefinir el trigger y la RPC** (`20261104120000_dealer_pareja.sql:57-134`
    y :204-344; la RPC exige claves exactas y rechaza con `22023`, :242-261). El test de paridad compara las listas contra el
    **catálogo**, en orden (`test/sql-parity/dealer-pair.sql-parity.test.ts:73-127`; el `SET` se lee con una regex que no admite
    casts ni `coalesce`, :49-56): sigue solo a la redefinición. Sólo su chequeo de `REVOKE` lee el texto de esa migración
    (:343-351).
11. **Un `ALTER TABLE public.quotes` nuevo necesita su entrada** en `DELIBERATE_QUOTE_ALTERS`
    (`src/features/china/lib/china-units-bodies.test.ts:70-87`; cada sentencia aparece una vez, :119-121), y ese mismo test
    prohíbe un `UPDATE public.quotes` en una migración: no hay relleno.
12. **`storage_object_refcount` ya está en producción**: se toca sólo insertando una rama (`china-documents-bodies.test.ts:20-28`),
    y el test fija cuál es su última definición (:409-420, sólo ve la forma entrecomillada `"public"."storage_object_refcount"`).
    La lista de buckets que cuenta el refcount está fija en `trash-purge.sql-parity.test.ts:255-266`.
13. **`/catalogo` es sólo una redirección** a `/vehiculos?origen=` (`app/(dashboard)/catalogo/page.tsx`). Los orígenes están
    fijos en tres lugares: `CatalogOrigin` (`catalogo/types.ts:67-77`), las pestañas (`catalogo-tabs.tsx:9-13`) y el menú
    (`lib/layout/nav.ts:84-86`). Un `?cvid=` a una fila fuera de la página cargada **no abre**
    (`china-catalog-client.tsx:95-103`), y es justo a donde enlaza el buscador.
14. **El buscador global** llama una RPC `SECURITY INVOKER` por sección bajo `Promise.allSettled`
    (`buscador/queries/global-search.ts:84-126`), 5 por sección (`lib/search-term.ts:27`). Reglas heredadas de
    `DECISIONES.md:115-122` y :200-207: piso de 3 letras (el trigrama no sirve con menos), sólo se busca por campos que el
    resultado muestra, y un índice de expresión sirve sólo si el `WHERE` repite la expresión carácter por carácter.
15. **Ni `get_my_role()` ni `has_permission` miran el bloqueo.** `get_my_role()` es `select role from profiles where id =
auth.uid()` (esquema:11084-11089) y `has_permission` lo dice en su comentario (:11414-11424): el bloqueo se aplica con
    `assert_not_blocked()` dentro de las RPC que mutan, con un `NOT COALESCE((SELECT p.is_blocked …), true)` explícito en la
    política (como `vehicles: insertar`, :45510) y, en la app, con `requireProfile()` (redirige a `/bloqueado`,
    `auth/lib/auth.ts:46`). Las políticas de `catalog_vehicles` y de `catalog_vehicle_images` **no lo ponen**: un admin o dueño
    bloqueado escribe China por la API. Dealer **sí** lo pone (decisión 11).
16. **Dealer no está en producción**: sus migraciones esperan en la tanda de [despliegue-repuestos.md](despliegue-repuestos.md)
    (:26-70). **Ningún e2e prueba hoy el selector de catálogo China ni el buscador global**; sólo hay specs vecinos
    (`cotizaciones-origen-fotos.spec.ts`, `vehiculo-cotizaciones-tab.spec.ts`).

---

## Decisiones

| #   | Decisión                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | §        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | **Tabla nueva** `dealer_vehicles` + `dealer_vehicle_images`, no `catalog_vehicles` con una columna de origen: cada lector del hecho 2 tendría que filtrar, y uno que lo olvide publica un dealer en la vitrina China o le crea unidades China.                                                                                                                                                                                                                                         | §1       |
| 2   | **No es raíz de la papelera.** Archivar (`is_active = false`) la saca de las listas sin romper nada; borrar, sólo sin cotizaciones (FK `RESTRICT`, `23503` traducido). El enlace «Papelera» no se muestra en el origen dealer.                                                                                                                                                                                                                                                         | §1, §9   |
| 3   | **La ficha:** título obligatorio + marca, modelo, año, versión, millas, VIN, color, dealer, ubicación, enlace, nota; **tipo** (los cuatro de USA, `NOT NULL`, `auto` por defecto); **precio sugerido en USD con su fecha de referencia** (los dos o ninguno; la fecha se pone sola al cambiar el precio y se puede corregir). **D5:** dos precios, nuevo y usado (cualquiera puede faltar), con una sola fecha: hay fecha si y sólo si hay algún precio.                               | §2       |
| 4   | **El vínculo va en `quotes.dealer_vehicle_id`** (FK, CHECK «sólo dealer», índice parcial), no en `constants_snapshot`. Es **columna compartida** de la pareja, en la misma posición en las cuatro listas, y entra por `DealerLinks` → `dealerQuoteRow`.                                                                                                                                                                                                                                | §3       |
| 5   | **Elegir** escribe vínculo, título y precio (si la ficha tiene) pisando lo escrito a mano, como China; el precio queda con el punto «sugerido» hasta que se toque. **D5:** con los dos precios el asesor elige Nuevo o Usado y la condición queda en `constants_snapshot.dealer_price_condition`. **El tipo** se aplica con la regla de la pill en un alta; **al editar no se cambia solo** (repondría documentación y export que un cliente ya vio): un aviso lo ofrece.              | §4       |
| 6   | **Desvincular** sólo borra el vínculo (y con él las fotos y, desde D5, la condición del precio); título, precio y tipo quedan.                                                                                                                                                                                                                                                                                                                                                         | §4       |
| 7   | **Lo guardado no se mueve:** título, precio y tipo son columnas de la cotización; las fotos se leen en vivo de la ficha, como China, y la FK `RESTRICT` asegura que la ficha no desaparezca.                                                                                                                                                                                                                                                                                           | §3, §5   |
| 8   | **Ficha archivada vinculada:** carga y se comporta como un inactivo de China (fijada arriba, con ✕ para desvincular) **más** una etiqueta «Archivada»; el vínculo se conserva al guardar y al recotizar; no se ofrece para elegir. El caso «oculta» es idéntico al de China (rótulo, vínculo conservado), hoy inalcanzable.                                                                                                                                                            | §4       |
| 9   | **Montar el cotizador nunca aplica la ficha:** sólo la lee para el botón. «Cotizar» desde la ficha pasa id, título, precio y tipo por la URL; «Cotizar de nuevo» (tarjeta, drawer y drawer del lead) lleva el vínculo. Un id viejo da `23503` y sale traducido.                                                                                                                                                                                                                        | §4       |
| 10  | **Fotos en un bucket público nuevo `dealer`** (material de venta, como `catalog`): escritura **y lectura `TO authenticated`** por el rol (dueño y admin) y sin bloqueo; ninguna política `TO public`; una rama `'dealer'` insertada en `storage_object_refcount`; las cuatro capas contra huérfanos como Oficina.                                                                                                                                                                      | §1, §5   |
| 11  | **Permisos (P2, respondida):** crear, editar, archivar y borrar fichas **sólo dueño y admin, por rol, con el mecanismo de `catalog_vehicles`** (`get_my_role() = ANY (admin, owner)` en RLS y storage, `requireRole('admin','owner')` en las actions). **Sin clave nueva**: no hay `vehicles.dealer.write`. Las políticas dealer suman `NOT is_blocked` (China no lo tiene). El asesor lee, elige y vincula una ficha a su cotización; no la crea ni la edita. Leer, todo autenticado. | §7       |
| 12  | **Pantallas:** pestaña «Dealer» en `/vehiculos?origen=dealer` (lista, drawer Resumen · Fotos · Cotizaciones, modal de alta y edición); el drawer lee la ficha **por id**, así `?dvid=` abre aunque no esté en la página (el de China no).                                                                                                                                                                                                                                              | §6       |
| 13  | **Buscador global:** sección «Catálogo dealer» servida por la misma RPC de la lista (límite 5), enlazada a `?dvid=`.                                                                                                                                                                                                                                                                                                                                                                   | §6       |
| 14  | **Vitrina pública: fuera del diseño** (P1, respondida el 2026-11-04: no).                                                                                                                                                                                                                                                                                                                                                                                                              | §6, §12  |
| 15  | **Escala:** una RPC `search_dealer_vehicles` en plpgsql con ramas estáticas (lista / búsqueda × activas / archivadas, unidas por `UNION ALL`), cursor como **comparación de fila con centinelas** que viaja como texto, dos btree parciales y dos GIN trigram parciales; tope de página en una constante con paridad SQL, tope de lo dibujado; medición a 50.000 rama por rama y con plan genérico.                                                                                    | §8       |
| 16  | **Compartir:** la ficha aporta **sólo las fotos** (lista blanca de una columna, `url`); el texto sigue siendo el resumen dealer de hoy. «Las dos» usa la ficha de la abierta para las dos versiones.                                                                                                                                                                                                                                                                                   | §5       |
| 17  | **Compatibilidad:** las dealer de hoy quedan con vínculo `NULL` y su título libre, que se edita dentro del drawer con el mismo rótulo «Vehículo (título)»; sin migración de datos.                                                                                                                                                                                                                                                                                                     | §10      |
| 18  | **Dónde vive el código: como Oficina.** El dominio (queries, actions, lib, modal, drawer) en `features/catalogo`; el cotizador importa submódulos, nunca el barrel (precedente `office/components/quote/index.tsx:30-33`).                                                                                                                                                                                                                                                             | §6       |
| 19  | **Orden:** D1 datos → D2 `/vehiculos` → D3 cotizador → D4 fotos, Compartir y buscador. Migración y código en la misma tanda (la RPC exige la columna nueva en `p_shared`: código viejo contra base nueva no guarda una pareja).                                                                                                                                                                                                                                                        | §10, §11 |

**Preguntas para el usuario** (§12): **P1** vitrina pública, **P2** quién crea y edita, **P3** el precio sugerido que
envejece. **Las tres están respondidas (2026-11-04)**: P1 no, P2 sólo dueño y admin por rol (sin clave nueva), P3 sólo
«al dd/mm/aaaa».

---

## 1. Modelo de datos

> **D5 (2026-11-06):** el SQL de abajo es el de D1 tal como se aplicó. `20261105136000_dealer_precio_nuevo_usado.sql` suma
> `dealer_price_new_usd` y `dealer_price_used_usd`, rellena la primera desde `dealer_price_usd` (que queda obsoleta), ata la fecha a los
> dos precios y recrea `search_dealer_vehicles` con los dos en el `RETURNS TABLE` (§11, D5).

**Una sola migración** (`20261105120000_catalogo_dealer.sql`, la fecha es la del día que se escriba) con un único
`BEGIN … COMMIT`: cada archivo de migración extra obliga a volver a mover seis tests de posición (§11). Va **antes** del código
y **después** de las de la pareja.

```sql
BEGIN;

-- ── 1. Sin clave nueva (P2) ──────────────────────────────────────────────────────────────────────────────────────
-- La escritura es por ROL, como `catalog_vehicles` (esquema:42383, :42403; storage `catalog`, S:52-74): no hay
-- `INSERT INTO permissions` ni concesión en `role_permissions`. Cada política de abajo lleva el mismo predicado:
--   (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
--   AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)
-- La segunda línea es lo único que China no tenía (hecho 15): un admin o dueño bloqueado no escribe. Desde 20261105130000 China y Oficina también la tienen.

-- ── 2. La ficha ─────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.dealer_vehicles (
  id               uuid        DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
  title            text        NOT NULL,                  -- pasa a quotes.title al elegirla
  brand            text,
  model            text,
  year             integer,
  trim             text,                                  -- «versión»
  mileage_mi       integer,                               -- millas: es un auto de EEUU
  vin              text,
  color            text,
  dealer_name      text,
  dealer_location  text,
  listing_url      text,
  vehicle_type     text        NOT NULL DEFAULT 'auto',   -- moto | auto | usa_chile | hybrid (§2)
  dealer_price_usd numeric(14,2),                         -- el precio sugerido (§2)
  dealer_price_at  date,                                  -- fecha de referencia del precio
  note             text,
  is_active        boolean     NOT NULL DEFAULT true,     -- false = archivada
  -- La columna que sostiene la búsqueda (§8). `coalesce` en CADA parte: con una NULL el `||` entero es NULL y la fila
  -- no se encontraría nunca. `concat_ws` no sirve: es STABLE y una columna generada exige IMMUTABLE.
  search_text      text GENERATED ALWAYS AS (public.f_unaccent(lower(
                     coalesce(title, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(model, '') || ' ' ||
                     coalesce(vin, '')   || ' ' || coalesce(dealer_name, '')))) STORED,
  created_by       uuid        NOT NULL REFERENCES public.profiles(id),   -- como catalog_vehicles (esquema:39417-39449)
  updated_by       uuid        REFERENCES public.profiles(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dealer_vehicles_title_chk   CHECK (btrim(title) <> ''),
  CONSTRAINT dealer_vehicles_year_chk    CHECK (year IS NULL OR year BETWEEN 1900 AND 2100),
  CONSTRAINT dealer_vehicles_mileage_chk CHECK (mileage_mi IS NULL OR mileage_mi >= 0),
  CONSTRAINT dealer_vehicles_url_chk     CHECK (listing_url IS NULL OR listing_url ~* '^https?://'),
  CONSTRAINT dealer_vehicles_type_chk    CHECK (vehicle_type IN ('moto', 'auto', 'usa_chile', 'hybrid')),
  CONSTRAINT dealer_vehicles_price_chk   CHECK (dealer_price_usd IS NULL OR dealer_price_usd > 0),
  CONSTRAINT dealer_vehicles_price_at_chk CHECK ((dealer_price_usd IS NULL) = (dealer_price_at IS NULL))
);

CREATE TABLE public.dealer_vehicle_images (
  id                uuid        DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
  dealer_vehicle_id uuid        NOT NULL REFERENCES public.dealer_vehicles(id) ON DELETE CASCADE,
  url               text        NOT NULL,                 -- URL pública del bucket `dealer`
  sort_order        integer     NOT NULL DEFAULT 0,       -- la de menor orden es la portada
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- El precio y su fecha: la fecha se pone sola al escribir un precio nuevo, para que ningún camino (la pantalla, un PATCH
-- directo) deje un precio con la fecha de otro. Se puede corregir a mano: si el UPDATE cambia la fecha, se respeta.
CREATE FUNCTION public.dealer_vehicles_price_date() RETURNS trigger LANGUAGE plpgsql AS $$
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
END $$;
CREATE TRIGGER trg_dealer_vehicles_price_date BEFORE INSERT OR UPDATE OF dealer_price_usd, dealer_price_at
  ON public.dealer_vehicles FOR EACH ROW EXECUTE FUNCTION public.dealer_vehicles_price_date();
CREATE TRIGGER trg_dealer_vehicles_upd BEFORE UPDATE ON public.dealer_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();                  -- el de catalog_vehicles (esquema:38161)

-- Tope de fotos por ficha (§8). Un guarda de orden de magnitud, no un contador exacto: dos altas simultáneas pueden pasarse.
CREATE FUNCTION public.dealer_vehicle_images_cap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT count(*) FROM public.dealer_vehicle_images WHERE dealer_vehicle_id = NEW.dealer_vehicle_id) >= 12 THEN
    RAISE EXCEPTION 'Una ficha dealer admite hasta 12 fotos' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_dealer_vehicle_images_cap BEFORE INSERT ON public.dealer_vehicle_images
  FOR EACH ROW EXECUTE FUNCTION public.dealer_vehicle_images_cap();

-- ── 3. Índices (cada uno con la consulta que lo usa: §8) ────────────────────────────────────────────────────────
CREATE INDEX idx_dealer_vehicles_active_order   ON public.dealer_vehicles (created_at DESC, id DESC) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_archived_order ON public.dealer_vehicles (created_at DESC, id DESC) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicles_search_active   ON public.dealer_vehicles USING gin (search_text extensions.gin_trgm_ops) WHERE is_active;
CREATE INDEX idx_dealer_vehicles_search_archived ON public.dealer_vehicles USING gin (search_text extensions.gin_trgm_ops) WHERE NOT is_active;
CREATE INDEX idx_dealer_vehicle_images_vehicle   ON public.dealer_vehicle_images (dealer_vehicle_id, sort_order);
-- El refcount (más abajo) cuenta por el path del objeto; sin este índice leería la tabla entera. Es la misma expresión que usa.
CREATE INDEX idx_dealer_vehicle_images_path ON public.dealer_vehicle_images ((public.storage_path_from_public_url('dealer', url)));

-- ── 4. RLS: leer, todo autenticado; escribir, dueño y admin y sin bloqueo ─────────────────────────────────────────────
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
-- dealer_vehicle_images: las mismas cuatro, con el mismo predicado.

REVOKE ALL ON TABLE public.dealer_vehicles       FROM anon;
REVOKE ALL ON TABLE public.dealer_vehicle_images FROM anon;
-- (+ REVOKE ALL … FROM PUBLIC, anon de las tres funciones de trigger, con su firma completa)

-- ── 5. El bucket de fotos y sus políticas ───────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('dealer', 'dealer', true, 5242880, '{image/webp,image/jpeg,image/png}');          -- como `office`: fotos ya comprimidas

-- Todas TO authenticated. Ninguna TO public: las URL públicas sirven igual (el flag `public` del bucket habilita
-- /object/public/, medido en docs/web-publica.md:1100-1114 con web-testimonials) y la regla de anon no admite más excepciones
-- (test/sql-parity/anon-legacy.ts:136-165). SELECT hace falta para quien escribe: sin él, `remove()` borra con
-- DELETE … RETURNING, no ve la fila y devuelve [] sin error (los objetos huérfanos se acumularían en silencio). Ojo: `catalog`
-- tiene su SELECT `TO public` (legado); dealer NO lo copia.
-- No hay UPDATE: los objetos se nombran por hash de contenido y nunca se reescriben (`uploadImageByHash`, upsert:false).
CREATE POLICY dealer_select_writer ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'dealer' AND (SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));
-- dealer_insert_writer (INSERT … WITH CHECK) y dealer_delete_writer (DELETE … USING): el mismo predicado.

-- ── 6. storage_object_refcount: UNA rama más (ya está en producción: sólo se inserta; esquema:22827-22864) ──────────
CREATE OR REPLACE FUNCTION public.storage_object_refcount(p_bucket text, p_path text) RETURNS integer …
  -- cuerpo vigente + :
    when 'dealer' then
      select count(*) into v_n from public.dealer_vehicle_images
       where public.storage_path_from_public_url('dealer', url) = p_path;
REVOKE ALL ON FUNCTION public.storage_object_refcount(p_bucket text, p_path text) FROM PUBLIC;   -- y FROM anon (se repiten)

-- ── 7. El vínculo en la cotización ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.quotes ADD COLUMN dealer_vehicle_id uuid;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_fkey
  FOREIGN KEY (dealer_vehicle_id) REFERENCES public.dealer_vehicles(id) ON DELETE RESTRICT;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_vehicle_chk
  CHECK (dealer_vehicle_id IS NULL OR import_source = 'dealer');
-- Sirve a tres lectores: la pestaña Cotizaciones de la ficha (mismo orden que /cotizaciones, §6.1 de dealer-pareja.md),
-- el chequeo de la FK RESTRICT al borrar una ficha, y nada más. Parcial: casi todas las cotizaciones no lo tienen.
CREATE INDEX quotes_dealer_vehicle_idx ON public.quotes
  (dealer_vehicle_id, created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC)
  WHERE dealer_vehicle_id IS NOT NULL;

-- ── 8. La pareja: trigger y RPC redefinidos con la columna nueva (§3) ──────────────────────────────────────────
-- CREATE OR REPLACE con el cuerpo de 20261104120000 y UN cambio cada uno: 'dealer_vehicle_id' justo después de
-- 'dealer_destination' en v_shared, v_shared_keys y la lista del SET (`dealer_vehicle_id = r.dealer_vehicle_id,`).
-- Cabeceras idénticas (la de quotes_check_dealer_pair, DEFINER con search_path vacío; la de la RPC, INVOKER con
-- search_path = public) y los REVOKE repetidos.

-- ── 9. La búsqueda y la lista (§8) ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_dealer_vehicles(
  p_q                text        DEFAULT NULL,      -- NULL / vacío = la lista; 1–2 letras = nada; 3 o más = búsqueda
  p_status           text        DEFAULT 'active',  -- 'active' | 'archived' | 'all'
  p_after_created_at timestamptz DEFAULT NULL,      -- el cursor, tal cual lo devolvió la fila anterior
  p_after_id         uuid        DEFAULT NULL,
  p_limit            integer     DEFAULT 12
) RETURNS TABLE (id uuid, title text, brand text, model text, year integer, vehicle_type text,
                 dealer_price_usd numeric, dealer_price_at date, dealer_name text, is_active boolean,
                 created_at timestamptz, cover_url text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
DECLARE
  v_raw   constant text        := btrim(coalesce(p_q, ''));
  v_q     constant text        := public.search_pattern(p_q);
  v_limit constant integer     := greatest(1, least(coalesce(p_limit, 12), 50));          -- el tope (§8)
  v_at    constant timestamptz := coalesce(p_after_created_at, 'infinity'::timestamptz);  -- centinelas: sin `OR … IS NULL`
  v_id    constant uuid        := coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_act   constant boolean     := coalesce(p_status, 'active') IN ('active', 'all');
  v_arc   constant boolean     := coalesce(p_status, 'active') IN ('archived', 'all');
BEGIN
  IF coalesce(p_status, 'active') NOT IN ('active', 'archived', 'all') THEN
    RAISE EXCEPTION 'p_status: active, archived o all' USING ERRCODE = '22023';
  END IF;

  IF v_raw = '' THEN                                  -- la lista
    RETURN QUERY
    SELECT s.id, s.title, s.brand, s.model, s.year, s.vehicle_type, s.dealer_price_usd, s.dealer_price_at,
           s.dealer_name, s.is_active, s.created_at,
           (SELECT i.url FROM public.dealer_vehicle_images i              -- la portada: sólo de las filas que salen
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
  ELSIF char_length(v_raw) >= 3 THEN                  -- la búsqueda: la misma consulta con una línea más en cada rama
    --   AND d.search_text LIKE '%' || v_q || '%' ESCAPE '\'
    RETURN QUERY …;
  END IF;                                             -- 1–2 letras: ninguna fila (el piso del trigrama)
END $$;

REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) TO authenticated;

COMMIT;
```

> Este es el DDL de D1 tal como se escribió. **Desde `20261105135000_catalogo_dealer_tipo.sql` la RPC lleva un sexto argumento, `p_type text DEFAULT NULL`**
> (se soltó la firma de cinco y se creó la de seis, con su `REVOKE … FROM PUBLIC` y `FROM anon`), y dos índices parciales por tipo.
> El resto del cuerpo es el de arriba.

Detalles del SQL que el código y los tests tienen que respetar:

- Dentro de la función, **toda columna va calificada** (`d.`, `s.`, `i.`): `RETURNS TABLE` vuelve variables a `id`, `title`… y una
  referencia sin calificar es ambigua.
- Es `STABLE` e `INVOKER`: la RLS del que llama manda. Con `SET search_path` no se inlinea, pero una función plpgsql tampoco
  se inlinea nunca; las referencias llevan `public.` igual.
- Se escribe `p_status` y no «un booleano `p_include_archived`» (`search_catalog_vehicles` lo hace así, esquema:19061): con un
  `is_active OR (p_include_archived AND …)` el predicado del índice parcial no queda implicado y el índice no se usa (§8).
- El cursor es el `created_at` **como texto** que devolvió la última fila y su `id`. Un `Date` de JavaScript pierde los
  microsegundos y la página siguiente repetiría o saltaría filas (la misma lección que el token de la pareja,
  `dealer-pareja.md` §3.3).

### 1.1 ¿Tabla nueva o la de China con un origen? **Tabla nueva.**

Lo que cambiaría en cada lector de lo que hoy lee `catalog_vehicles`, con una columna `origin` o con una tabla aparte:

| Lector                                                                                                            | `catalog_vehicles` + `origin`                                                                                                                                                                                                                                                     | Tabla nueva                                                                                             |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **RLS** (esquema:42397-42417)                                                                                     | Una sola política por rol (`admin/owner`). Darle escritura al asesor exigiría mezclar rol y origen en la misma política: un descuido da al asesor escritura sobre `fob_usd` y `purchase_price_china` de China.                                                                    | Sus propias políticas, con el mismo predicado de rol (P2) y `NOT is_blocked`; las de China no se tocan. |
| **Storage** (S:52-74, bucket `catalog`)                                                                           | Las políticas del bucket están en producción y son por rol; las fotos dealer irían por prefijo, y hay que tocarlas con `ALTER POLICY` insertando la condición (como `logistics`, `CLAUDE.md`).                                                                                    | Un bucket y sus políticas; nada en producción se altera.                                                |
| **Categorías** (`category_id NOT NULL`, esquema:28303; picker anclado a la primera, `catalog-picker-list.tsx:50`) | Una categoría falsa «Dealer», o relajar el `NOT NULL` y cambiar `CatalogVehicleCard` y el picker de China.                                                                                                                                                                        | Sin categorías: la ficha no las tiene.                                                                  |
| **Búsqueda** (`search_catalog_vehicles`, esquema:19061)                                                           | Cambiar su firma (`DROP` + `CREATE`), el buscador y su sección «Catálogo China»; y su índice (que no existe) mezclaría las dos filas.                                                                                                                                             | Una RPC y dos GIN parciales propios; la de China queda como está.                                       |
| **Vitrina** (`web.vehiculos_china`, esquema:34077; `set_vehicle_showcase`, :22240)                                | El `WHERE` no mira origen: una fila dealer con `is_public = true` sale como China. La publicación va por id de tabla, así que un dealer se podría publicar por la RPC.                                                                                                            | Ninguna vista ni RPC de `web` la nombra. Publicarla sería agregar una vista (P1).                       |
| **Papelera** (raíz `'china'`, §1.2)                                                                               | La purga masiva (C1–C6, esquema:23563-23600) propondría fichas dealer; el conflicto de restauración compara `description`; los rótulos y rutas dicen «China».                                                                                                                     | No participa.                                                                                           |
| **Unidades China** (esquema:39801, :7330-7356)                                                                    | Lo frena sólo el origen de la cotización (`_china_quote_units_blocker`, :409-428); la FK deja crear una unidad apuntando a una ficha dealer.                                                                                                                                      | La FK no existe.                                                                                        |
| **Precio público y costos** (`public_price_*`, `purchase_price_china`)                                            | Cada alta/edición dispara `recalculateChinaVehiclePublicPrice` (`catalog-actions.ts:226,258`); las columnas de costo significan «China».                                                                                                                                          | Sin columnas de China. `dealer_price_usd` es el precio del dealer, no un costo de importación.          |
| **El vínculo en la cotización** (`quotes.catalog_vehicle_id`)                                                     | Usar esa columna rompe `quotes_dealer_preventa_chk` (:38-48) y vuelve «anclada» a una dealer: si la ficha se fuera a la papelera, la regla de la ancla propia (`papelera-vehiculos.md` §2.1, :442-456) **mandaría la cotización dealer a la papelera**, y una dealer nunca viaja. | Una columna propia que **no** es un ancla.                                                              |
| **El código de TypeScript**                                                                                       | `CatalogOrigin`, las pestañas, `chinaQuoteHref`, `OriginTag`, `shareLinkedVehicleKey`, el buscador: todos asumen `catalog_vehicles = China`.                                                                                                                                      | Se suma un caso a cada uno; ninguno cambia de significado.                                              |

**Lo que cuesta la tabla nueva**: sus políticas, su bucket, su rama de refcount, su RPC y su modal (§1.3). Es costo **de una vez**,
visible y probado por una sonda; el de la columna de origen es un riesgo **por lector** que no falla en ningún test: la
consulta sigue devolviendo lo correcto, sólo que también devuelve lo que no debía.

### 1.2 Por qué no es raíz de la papelera

Una raíz de la papelera lleva `deleted_at`, `deleted_by`, `trash_batch_id` con su CHECK, una política `RESTRICTIVE`, una rama en cada
función de la papelera —`_trash_preview` (esquema:1955), `_trash_traveling_quote_ids` (:2407), `trash_vehicles` (:24248),
`trash_restore` (:23887), `trash_restore_preview`, `_trash_purge_one`, `trash_bulk_candidates` (:23438), `quotes_reject_trashed_anchor`
(:16633)—, entradas en `test/sql-parity/manifest.ts` (`TRASH_TABLES`, `TRASH_FOREIGN_KEYS`, `STORAGE_REFERENCE_COLUMNS`),
`trash-readers.ts` y las sondas `trash-probe.ts` / `trash-children-probe.ts`, y los tipos y rutas de
`vehiculos/lib/trash.ts` (`TrashOrigin`, :10, :174, :191). Y para qué: **una ficha de catálogo dealer no es historia que haya que
poder restaurar**. Una cotización la nombra (esa es su única dependencia) y la FK `RESTRICT` ya impide perderla; para sacarla de
las listas está archivar, que se deshace con un clic y no necesita un lote, una vista previa ni una purga.

Si algún día hiciera falta, agregar la tabla como raíz es una parte nueva y su costo es el de la lista de arriba: no se compra
ahora.

### 1.3 Qué se reutiliza de China y qué se duplica

**Se reutiliza tal cual** (genéricos, sin una línea de China): `QuoteVehiclePostButton` (con una prop nueva, §4.1),
`QuoteTitleField`, `ListSearch` (debounce 350 ms, `components/ui/list-search.tsx:6`), `QuotePickerListShell`, `QuotePickerRow`,
`QuoteMasterDetail`, `Drawer`, `PhotoSwipeViewer`, `useReorderableList`, `compressImage` y `uploadImageByHash` /
`bucketPathFromPublicUrl` (`lib/images/`), la RPC `storage_object_refcount` (con su rama nueva), `lib/linked-vehicle-placeholder.ts`,
`coverPhotoUrl`, `XCell` con `suggested`, `VehicleTypePills` y las reglas de `lib/vehicle-type.ts`, `FilterShell`, `ShareLinkedVehicle`
(`share/quote-share.ts:10-16`) y su unión extensible `ShareLinkedVehicleSource` (`share-linked-vehicle.ts:62-64`).

**Se duplica, con su propia forma** (parecido pero no igual, y forzarlo a uno solo ataría a dos dominios):

| China                                                                                                             | Dealer                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog-vehicle-modal.tsx` (886 líneas: categoría, FOB, compra, dimensiones, qty/40HQ, ficha técnica de 9 enums) | `dealer-vehicle-modal.tsx` + `dealer-vehicle-draft.ts`: los campos del §2 y sus cuatro tipos; las fotos con `useReorderableList` y los mismos helpers de subida. |
| `catalog-picker-list.tsx` / `catalog-tab.tsx` / `quote-catalog-card.tsx` / `catalog-detail-body.tsx`              | Las de dealer: **cursor y «Cargar más» en lugar de páginas**, sin categorías, tarjeta con foto, título, año, tipo y precio sugerido con su fecha.                |
| `catalog-vehicles.client.ts` (offset, `.or(ilike)`)                                                               | `dealer-vehicles.client.ts` sobre `search_dealer_vehicles`.                                                                                                      |
| `cotizaciones/catalog-actions.ts` (`requireRole`)                                                                 | `catalogo/actions/dealer-vehicles.ts`, comprobando el rol con `requireRole('admin','owner')` (UX; la RLS es la que manda, como dice `catalog-actions.ts:65`).    |
| `lib/catalog-images.ts` (`CATALOG_BUCKET`)                                                                        | `lib/dealer-images.ts` (`DEALER_BUCKET = 'dealer'`) sobre el mismo `uploadImageByHash`.                                                                          |
| `china-quick-drawer` (Resumen · Ficha técnica · Fotos · Vitrina)                                                  | `dealer-quick-drawer` (Resumen · Fotos · Cotizaciones). Sin «Vitrina» (P1) ni «Ficha técnica».                                                                   |
| Categorías (`catalog-category-*.tsx`)                                                                             | No existe.                                                                                                                                                       |

---

## 2. La ficha

| Campo                                           | Para qué                                                                                                                                                                                                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title` (obligatorio)                           | Es **el título de la cotización**: lo que el asesor ve en la lista y lo que lleva el texto de Compartir. «Toyota RAV4 Hybrid 2024 · dealer de Miami».                                                                                                                 |
| `brand`, `model`, `year`, `trim`                | La identidad estructurada. El año deja de ser un texto dentro del título y permite mostrar «modelo (año)» bajo el título en la tarjeta de la cotización (`quote-card-vm.ts:360-367`).                                                                                 |
| `mileage_mi`                                    | Millas: el auto está en EEUU.                                                                                                                                                                                                                                         |
| `vin`, `color`                                  | Para reconocerlo y para no cargar dos veces el mismo auto; el VIN es **buscable** (§8).                                                                                                                                                                               |
| `dealer_name`, `dealer_location`, `listing_url` | De dónde sale el auto y cómo volver a mirarlo. **Nunca salen en Compartir** (§5): le dirían al cliente dónde comprarlo sin nosotros.                                                                                                                                  |
| `vehicle_type`                                  | Los cuatro valores de USA (`moto`, `auto`, `usa_chile`, `hybrid`), `NOT NULL` y `auto` por defecto: el mismo que el de partida de la cotización. Con las mismas pills (`VehicleTypePills`). Un test de paridad compara el CHECK con `VehicleType` (`usa/types.ts:4`). |
| `dealer_price_usd`, `dealer_price_at`           | El **precio sugerido** y la fecha en que se vio. **D5:** el precio pasa a ser dos, `dealer_price_new_usd` y `dealer_price_used_usd` (cualquiera puede faltar), con la misma fecha para los dos; `dealer_price_usd` queda obsoleta (se copió al nuevo).                |
| `note`                                          | Interna. No sale.                                                                                                                                                                                                                                                     |
| `is_active`                                     | `false` = archivada (§9).                                                                                                                                                                                                                                             |

**El precio sugerido.**

- **D5: dos precios, una fecha.** «Precio nuevo (USD)» y «Precio usado (USD)», cada uno `NULL` o `> 0`
  (`dealer_vehicles_price_new_chk` / `_used_chk`); la fecha existe si y sólo si hay al menos uno (`dealer_vehicles_price_at_chk`) y el
  trigger la pone en hoy cuando cambia **cualquiera** de los dos. El formulario rechaza un precio `≤ 0` y una fecha sin ningún precio
  (`invalidDealerPayload`, el espejo de los tres CHECK). Lo de abajo vale para cada uno de los dos.
- **Moneda: USD, siempre.** La celda «Precio del dealer» es USD (`quotes.auction`, el precio del dealer **antes** del fee y la
  transferencia, `dealer/components/quote/index.tsx:502-535`). No hay conversión que decidir: el tipo de cambio de la cotización
  se aplica después.
- **Fecha de referencia: `dealer_price_at`**, tipo `date`, la del día en que se escribió o se vio el precio. La pone el trigger
  al insertar o al cambiar el precio; se puede **corregir a mano** (si el UPDATE cambia la fecha, se respeta). Precio y fecha son
  **los dos o ninguno** (`dealer_vehicles_price_at_chk`): sin precio no hay fecha. La fecha es la del servidor en UTC
  (`current_date`): coincide con la de Bolivia hasta las 20:00.
- **Se muestra siempre «al dd/mm/aaaa»** junto al precio en la tarjeta y en el detalle (P3: sin aviso ni bloqueo por antigüedad).
- **No es el precio de la cotización.** Es una sugerencia que, al elegir la ficha, se copia a «Precio del dealer» (§4.2). Después
  de copiarse son dos números independientes.

**El tipo.** La ficha dice «esto es una moto» para que el cotizador arranque con la tabla DP, la documentación y el export de
una moto. Las reglas del tipo (qué pone en 0, qué repone) son las de `DECISIONES.md`, «El tipo de vehículo de Compra dealer
USA»; la ficha sólo lo propone.

**Fotos.** Hasta **12 por ficha** (`dealer_vehicle_images_cap`, `DEALER_VEHICLE_MAX_IMAGES` en TypeScript, un test de paridad entre
las dos): la lectura de Compartir trae las de una ficha, y «todas» tiene que tener un tope escrito (§8). La de menor
`sort_order` es la portada. Preset: `compressImage` con sus valores de hoy (1280 px de lado mayor, WebP, calidad 0,72;
`lib/images/compress.ts:17,20`, **no hay un preset con nombre**: se importa la función con sus valores por defecto, como China).

---

## 3. El vínculo en la cotización y la pareja

**Una columna, `quotes.dealer_vehicle_id`, y no una clave de `constants_snapshot`.** El tipo de vehículo sí vive en el snapshot
(`DECISIONES.md`, 2026-11-04) porque es un dato de cálculo sin integridad referencial. El vínculo es otra cosa: necesita una FK
(la ficha no puede desaparecer bajo una cotización), un embed de PostgREST para la portada (`dealerCover:dealer_vehicles(…)`, que
sólo existe sobre una columna con FK) y un índice para la pestaña Cotizaciones de la ficha. Un uuid dentro de un `jsonb` no da
ninguna de las tres.

**No es un ancla.** `quotes_dealer_preventa_chk` no cambia: sigue exigiendo las tres anclas de siempre en `NULL`
(`20261030120000:38-48`), porque una dealer sigue siendo sólo preventa y sin vehículo de inventario («cuando se compra, se crea el
vehículo USA y la final se cotiza ahí»). `dealer_vehicle_id` **no entra** en la regla de la ancla propia de la papelera
(`papelera-vehiculos.md` §2.1) ni en `quotes_reject_trashed_anchor` (esquema:16633): nada de lo que hace la papelera con una
cotización lo mira. El CHECK nuevo (`quotes_dealer_vehicle_chk`) sólo dice que únicamente una dealer lo lleva.

**Es columna compartida de la pareja.** Las dos versiones (20 y 40 pies) son del mismo auto: si una apuntara a una ficha y la otra a
otra, el título, el precio y las fotos de las dos tarjetas dirían cosas distintas. Entra a `DEALER_PAIR_SHARED_COLUMNS` (42 → 43 —
ningún test fija el número; sólo la prosa de `dealer-pareja.md` §1.1 lo dice— y a `DEALER_PAIR_WRITTEN_SHARED_COLUMNS`
automáticamente, porque es «compartida menos ciclo de vida»). Consecuencias, todas de la migración del §1 (paso 8):

- **`quotes_check_dealer_pair`** la compara con `IS DISTINCT FROM`, como a las otras 42, y falla con `23514` si las dos filas
  difieren.
- **`update_dealer_quote_pair`** la exige y la escribe en las dos: una clave más en `v_shared_keys`, una asignación más en el `SET`.
  La validación de claves exactas (`22023`, :242-247) vuelve a ser exacta con la clave nueva.
- **La posición importa**: `'dealer_vehicle_id'` va **justo después de `'dealer_destination'`** en `DEALER_PAIR_SHARED_COLUMNS`,
  en `v_shared`, en `v_shared_keys` y en el `SET` (los tests comparan arreglos ordenados, `dealer-pair.sql-parity.test.ts:73-127`),
  y la asignación se escribe exactamente `dealer_vehicle_id = r.dealer_vehicle_id,` (sin cast, la regex de :49-56 no lo lee).
  Las cabeceras de las dos funciones quedan idénticas (`quotes_check_dealer_pair`: `SECURITY DEFINER`, `search_path` vacío;
  `update_dealer_quote_pair`: `INVOKER`, `search_path = public`, firma `(uuid, timestamptz, jsonb, jsonb)`), con sus `REVOKE`
  repetidos: los tests las leen (`:212-219`, `:273-280`) y la red de `anon` no ve la migración original.
- **Entra por `DealerLinks` → `dealerQuoteRow`**, no por `dealerPairRows`: el test que cubre las claves de la fila lo exige
  (`dealer-pair-columns.test.ts:115-132`, :150-162: «lo único que `dealerPairRows` suma es la pareja y el destino»). `dealerQuoteRow`
  sigue escribiendo `catalog_vehicle_id: null`; `dealer_vehicle_id` es una clave más del mismo objeto.
- **La sonda y el test de paridad** se ajustan solos con el catálogo (la sonda arma `p_shared` desde la lista de TypeScript,
  `dealer-pair-probe.ts:125`); sólo se corre `gen:sql-snapshot`. El chequeo de `REVOKE` de `dealer-pair.sql-parity.test.ts:343-351`
  lee el texto de `20261104120000`, que sigue ahí con todo lo que busca; se agrega uno gemelo para la migración nueva.
- **`china-units-bodies.test.ts`**: entrada nueva en `DELIBERATE_QUOTE_ALTERS` con las tres sentencias exactas del §1 (paso 7),
  y el mismo test prohíbe un `UPDATE public.quotes`, así que **no hay relleno** (§10: no hace falta, las dealer de hoy quedan
  en `NULL`).
- **«Cambios»** (`quote_revisions`): `log_quote_revision` registra cada columna que cambió (esquema:11839-11856), así que
  `dealer_vehicle_id` aparece solo. Se le pone su rótulo en `lib/quote-field-labels.ts` («Vehículo de catálogo dealer»; hoy
  `catalog_vehicle_id` dice «Vehículo de catálogo China», :24) y el valor ya se muestra como un fragmento del id (:141-143).
- **Los selects** (`queries/quote-select.ts`): `dealer_vehicle_id` entra a `QUOTE_BASE_COLUMNS` (:17-38), de ahí a todos los
  derivados.

**La FK es `ON DELETE RESTRICT`**, no `SET NULL`, a diferencia de `catalog_vehicle_id` (esquema:41325-41329). Con `SET NULL`, borrar
una ficha dejaría una dealer sin sus fotos y sin aviso; con `RESTRICT` el borrado falla (`23503`) y la action lo traduce:
«Esta ficha está en N cotizaciones: archivala». La cotización conserva título, precio y tipo copiados, pero sus fotos son las de la
ficha: por eso la ficha no se borra mientras la nombran (§5, §9).

---

## 4. El cotizador

### 4.1 El botón y el drawer

El campo «Vehículo (título)» (`QuoteTitleField`, `dealer/components/quote/index.tsx:354-359`) se reemplaza por
`QuoteVehiclePostButton`, el de China. Props que dealer le pasa: `title` (el de la cotización), `vehicleName` (el título de la ficha
vinculada, que sale como segunda línea sólo si difiere), `imageUrl` (la portada de la ficha: **China no la pasa y dealer sí**, porque
las fotos son el punto de este diseño), `placeholder` («Selecciona del catálogo dealer») y `onClick`. **Una prop nueva** (`tag?: string`,
una píldora neutra a la derecha, usada por «Archivada»): hoy el botón sólo sabe de «Ya cotizado» (`warning`) y «Cotizado (n)»
(`quotedCount`), que no aplican acá.

El `onClick` abre un `Drawer` «Catálogo dealer» (`size="lg"`, como el de China, `china/.../index.tsx:755-777`) con:

- **El título libre**, dentro del drawer, con el rótulo «**Vehículo (título)**» (el de hoy; el de China dice «Título»,
  `catalog-tab.tsx:76-80`): así las dealer de hoy, sin ficha, siguen teniendo dónde escribirlo (§10) y los diez usos del campo en los
  e2e sólo suman abrir el drawer (§11).
- **La búsqueda** (`ListSearch`) con el piso de 3 letras: con 1 o 2 no consulta y muestra «Escribí al menos 3 letras».
- **El «+»** para crear una ficha desde acá, sólo para dueño y admin (por rol, como China).
- **La lista** (la RPC con cursor, §8) con «Cargar más»; la ficha vinculada va **fijada arriba**, con ✕ para desvincular y ✎ para
  editarla (dueño y admin), y se saca de las filas de abajo (la lista puede mostrar una menos o una más: no se cuentan páginas).
- **El detalle** (`QuoteMasterDetail`): todas las fotos (`PhotoSwipeViewer`), tipo, precio con su fecha, dealer, millas, VIN, nota.
- **«Elegir»** en el detalle.

Una ficha recién creada desde el «+» **no se elige sola**: igual que en China (`use-china-quote.ts:366-368`, `refreshSelectedVehicle`
no hace nada si el id no es el actual). Aparece arriba de la lista, por ser la más nueva, y se elige con un clic.

### 4.2 Elegir: qué pasa con lo escrito a mano

Una función pura, **`dealerVehicleSelection(state, ficha, { editing, … })`**, con test, devuelve el parche del estado: así la regla
vive en un solo lugar y se prueba sin React.

| Campo del cotizador                                  | Al elegir una ficha                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dealer_vehicle_id`                                  | La ficha. Siempre.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Título                                               | El de la ficha. **Pisa lo escrito**, como China (`use-china-quote.ts:261-262`). Se sigue pudiendo editar después sin desvincular.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| «Precio del dealer»                                  | **D5:** con un solo precio entra ese sin preguntar; con los dos, el de la condición que el asesor eligió en el detalle («Elegir nuevo» / «Elegir usado»: un clic en la tarjeta de una ficha con los dos precios abre el detalle en vez de elegir), y la condición queda en el estado y en `constants_snapshot.dealer_price_condition`. El de la ficha **si tiene**; si no, no se toca. **Pisa lo escrito**, como China pisa la compra (:263-265). La celda queda con el punto «sugerido» (`XCell suggested`) hasta que el asesor la toca; si se edita, el punto desaparece. En un estado `priceSuggested` del hook, gemelo de `transportSuggested` de China. |
| Tipo de vehículo, **en una cotización nueva**        | El de la ficha, **por `dealerVehicleTypeChange`** (la misma función que una pill): repone documentación y export a los de la fórmula y traslada el factor DP entre `usa_moto` y `usa`. Si el tipo ya es el mismo, no se toca nada. Lo que el asesor hubiera escrito a mano en documentación o export se pierde, **como al tocar una pill**: el botón está arriba del formulario, así que se elige antes de escribir.                                                                                                                                                                                                                                         |
| Tipo de vehículo, **editando una guardada**          | **No cambia solo.** Un aviso («La ficha es una moto; esta cotización está como Auto Gasolina») ofrece aplicarlo, y recién ahí corre `dealerVehicleTypeChange`. Cambiarlo solo repondría documentación y export de una cotización que un cliente ya vio: es lo que China evita con «editar una cotización ya guardada nunca recalcula un tributo solo» (:269-273).                                                                                                                                                                                                                                                                                            |
| Todo lo demás (fee, transferencia, grúa, DP, póliza) | **Nada.** La ficha no sabe nada de eso.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**El año de la ficha no elige el factor DP**, aunque la fila de años de la pantalla (`dpTable`, `index.tsx:471-489`) lo permitiría.
Queda como punto de extensión: sería una sugerencia más, con su punto.

### 4.3 Desvincular

`dealer_vehicle_id = null`, el estado de «sugerido» se apaga y (D5) la condición del precio se borra: dice cuál de los precios de la ficha
se usó, y sin ficha no hay cuál. **Título, precio y tipo se quedan** (China: `use-china-quote.ts:349-358`,
no toca título ni precio). Con eso las fotos desaparecen de la cotización: ya no hay ficha de donde leerlas. Si el asesor se
arrepiente, vuelve a elegirla.

### 4.4 Una ficha vinculada que ya no está disponible

China (hecho 5) tiene dos caminos y dealer **los respeta**:

- **La ficha carga pero está archivada** — el equivalente de un «inactivo» de China, el único camino alcanzable en dealer: aparece
  **fijada arriba con su ✕** para desvincular, como cualquier vínculo que carga. A diferencia de China, que no marca nada, el botón
  del cotizador lleva la etiqueta **«Archivada»** (la prop `tag` del §4.1): el asesor tiene que saber que está cotizando sobre una ficha
  que ya nadie va a actualizar. El vínculo **se conserva al guardar** (nada lo borra solo), **se conserva en «Cotizar de nuevo»** (el
  asesor decide si desvincula) y **no se ofrece** en la lista de elegir (que muestra «Activas» por defecto, §8).
- **La lectura vuelve vacía con el vínculo puesto** — el caso «oculta» de China (`linkedVehicleHidden`): rótulo «Vehículo no
  disponible» (`unavailableLinkedVehicleLabel(false)`, :20-22; no hay papelera, así que nunca «en la papelera»), vínculo conservado
  y la salida es elegir otra ficha. **Hoy es inalcanzable**: la FK es `RESTRICT` y la lectura es `USING (true)`. Queda escrito para
  que el día que alguien le ponga un filtro a la lectura la pantalla no se rompa.

### 4.5 Montar, editar, «Cotizar» y «Cotizar de nuevo»

**Montar nunca aplica la ficha** (como China, `use-china-quote.ts:197-217`): si el prefill trae `dealer_vehicle_id`, el hook la lee
(`fetchDealerVehicleById`, por id) sólo para dibujar el botón y las fotos; los valores (título, precio, tipo) ya vienen en el prefill,
de la cotización o de la ficha, según el origen:

- **«Cotizar» desde la ficha** (el drawer de `/vehiculos?origen=dealer`): `dealerQuoteHref(ficha, returnTo?)`, gemela de `chinaQuoteHref`
  (`catalogo/lib/quote-links.ts:10-24`): `source=dealer`, `dealer_vehicle_id`, `title`, `dealer_price` (si hay) y `vehicle_type`. **D5:** con
  `dealer_price` viaja `dealer_price_condition`; una ficha con los dos precios ofrece «Cotizar a precio nuevo» y «Cotizar a precio usado». Un
  tipo que llega **sin sus montos** (documentación, export) pasa por la regla de la pill desde los defaults de la fórmula: la regla
  de «elegir una pill» queda en un solo lugar (`dealerVehicleTypeChange`), no se duplica en el parseo del prefill.
- **Editar** (`/cotizaciones/[id]/editar`): `buildDealerEditPrefill` (`dealer-prefill.ts:281-299`) agrega `dealer_vehicle_id`.
- **«Cotizar de nuevo»**: `buildDealerPrefillParams` (`dealer-prefill.ts:120-204`) y `dealerPrefillFromParams` (:208-272) llevan el
  vínculo; `prefillParamsForQuote` (`list/lib/prefill-params.ts:226-247`) lo llama desde la tarjeta, el drawer
  (`quote-quick-drawer-footer.tsx:74`) y el historial del lead (`leads/…/lead-detail-sections/quote-history-card.tsx:102`). **El drawer
  del lead** (`leads/…/lead-quick-drawer/cotizaciones-tab.tsx`) hoy sólo pasa título y cliente; D3 comprueba que su query trae la
  columna (viene de `QUOTE_BASE_COLUMNS`) y que lleva el vínculo. `DealerPrefill` (`dealer/types.ts:16`) gana el campo.
- Un `dealer_vehicle_id` viejo, inventado o de una ficha borrada: la lectura vuelve vacía y el botón dice «Vehículo no disponible»; si
  igual llega a guardarse, la FK da `23503` y la action lo traduce (no un error crudo).

**Quién puede crear o editar fichas desde el drawer.** Hoy `canManageCatalog` sale del **rol** (`nuevo/page.tsx:160`) y `/editar`
no lo pasa (hecho 3): en edición ni un admin ve el «+». Dealer usa **el mismo criterio de rol** (P2: dueño y admin) y lo
resuelve en las dos páginas: `nuevo/page.tsx` ya lo calcula y `editar/page.tsx` pasa a calcularlo igual (perfil con rol
`admin` u `owner`) y se lo pasa al cotizador dealer. Así el «+» y el ✎ aparecen también al editar. China no se toca.

**Validación.** `dealerQuoteError` (`build-quote-dealer.ts:508-563`) sigue exigiendo título (:512-514); el mensaje «Poné un título…»
pasa a «Elegí un vehículo del catálogo o escribí un título», porque el campo ahora vive dentro del drawer.

**Comentarios que quedan viejos** y se corrigen en D3: `build-quote-dealer.ts:420-421` y `build-editor-quote.ts:41` («Compra dealer
USA no tiene vehículo»), el comentario de `quotes_dealer_preventa_chk` (`20261030120000:50`: sigue siendo cierto que no tiene
**ancla**; ya no que no tiene ficha).

### 4.6 Lo guardado no se mueve

- **Título, precio y tipo** son columnas de la cotización (`title`, `auction`, `constants_snapshot.vehicle_type`): si después alguien
  edita la ficha —otro precio, otro título, otro tipo— ninguna cotización guardada cambia, ni sus totales, ni la tarjeta, ni el texto
  de Compartir. Reabrirla en `/editar` muestra lo guardado, no lo de la ficha.
- **Las fotos sí son en vivo**, como las de China: se leen de la ficha cada vez. Editar las fotos de una ficha cambia las fotos que
  muestran las cotizaciones que la nombran. Es lo que el usuario pidió («las fotos de la tarjeta y Compartir») y lo que ya hace China;
  copiar las fotos a la cotización duplicaría objetos de storage por cada cotización y reabriría la capa 3 del `CLAUDE.md`. La FK
  `RESTRICT` asegura que la ficha no desaparezca.
- **Lo único que se lee en vivo y puede sorprender**: el nombre bajo el título en la tarjeta (el de la ficha) y la portada.

---

## 5. Fotos: la tarjeta, Compartir y el editor

Las fotos viajan en dos tiempos, como las de China (`cotizaciones/README.md:213-258`):

**1 · En el listado, UNA foto de portada por fila, en la misma query.**

- `QUOTE_DETAIL_SELECT` y `QUOTE_LINKS_COVER_SELECT` embeben `dealerCover:dealer_vehicles(title, year,
images:dealer_vehicle_images(url, sort_order))` (`queries/quote-select.ts:54-66`, :91), y `COVER_EMBEDS` suma `'dealerCover.images'`
  (:97): **sin eso cada cotización dealer arrastra todas las fotos de su ficha** en cada fila del listado. `onlyCoverPhoto`
  (:117-126) las acota a una por fila padre, como a las de China y Oficina.
- `resolveLinkedVehicle` (`lib/quote-linked-vehicle.ts`) gana la rama dealer: hoy cae en la de USA (:90-95) y devuelve `coverUrl: null`.
  Con la rama, `toQuoteCardVM` (`quote-card-vm.ts:360-377`) pinta la foto y la línea «modelo (año)» bajo el título cuando difiere.
  Esa línea ya excluye sólo `import_source === 'usa'`, así que dealer la recibe sin tocar nada más.
- **Las dos filas de la pareja** llevan la misma ficha (columna compartida): las dos tarjetas muestran la misma portada.
- **La lectura del listado se mide otra vez**: se agrega un embed a la consulta más caliente de la aplicación (`/cotizaciones`). El
  criterio de §8 lo exige: antes/después de `scripts/medicion-dealer-pareja-listado.sql`, con el plan de la página 1 y los bytes por fila.

**2 · Al abrir Compartir: todas las fotos.** Lista blanca, **sólo `url` y `sort_order`**: el texto de Compartir sigue siendo el
resumen dealer de hoy (`dealerShareSummaryOf`, `hooks/use-share-linked-vehicle.ts:76-83`), así que la ficha **no aporta ni una
característica**. Eso deja la whitelist en una columna y cierra de raíz la fuga de lo que no debe salir: `dealer_name`,
`dealer_location`, `listing_url`, `vin`, `note` **y `dealer_price_usd`** (el precio que le pagamos al dealer; desde D5 también
`dealer_price_new_usd` y `dealer_price_used_usd`, que los tests de fuga buscan).

- `shareLinkedVehicleKey` y `fetchShareLinkedVehicle` (`queries/share-linked-vehicle.client.ts:27-69`) ganan el caso
  `dealer` (`dealer:<id>`); `ShareLinkedVehicleSource` (`lib/share-linked-vehicle.ts:62-64`) gana `'dealer'` y `toShareLinkedVehicle`
  devuelve sólo las fotos ordenadas. La rama nueva **lee `error`** (las dos de hoy toman `{ data }` y ignoran un fallo), y lo lanza: el
  hook ya lo convierte en «sin fotos».
- **«Las dos»** (`lib/share-dealer-pair.ts:66-71`) pone `linkedVehicle: null` en la hermana: con fotos eso dejaría a la otra
  versión sin ellas. Como el vínculo es compartido, la hermana reutiliza el `linkedVehicle` de la cotización abierta.
- **`/compartir/[id]`**: `QUOTE_SHARE_SELECT` suma el embed completo de la ficha y `buildEditorQuote` deja de dar `[]` a dealer
  (`lib/build-editor-quote.ts:41-58`, :66-71, :89).
- **La vista previa del cotizador** no cambia: ninguna plantilla de tarjeta usa imágenes (hecho 6).

**Bucket y capas contra huérfanos** (`CLAUDE.md`, «Las cuatro capas»; Oficina las implementa, `catalogo/README.md:206`):

1. **Commit diferido**: los `File` viven en el estado del modal y se suben al guardar.
2. **Rollback**: si la fila falla tras subir, `remove([path])`.
3. **Refcount**: antes de borrar un objeto, `storage_object_refcount('dealer', path)`. La rama nueva cuenta
   `dealer_vehicle_images` (dos fichas pueden compartir un objeto: se nombra por hash de contenido).
4. **Cascada**: borrar una ficha (sólo sin cotizaciones) lee las URL **antes** del `DELETE`, las imágenes caen por `CASCADE`, y cada
   objeto pasa por el refcount después. No es raíz de la papelera, así que no pasa por `storage_gc_queue`.

La rama del refcount **sólo se inserta**: `china-documents-bodies.test.ts:20-28` exige que lo que decía no se reescriba, y :409-420
fija cuál es su última definición (sólo ve la forma entrecomillada). D1 lo actualiza a propósito: la nueva pasa a ser la última y la
de C5 la anterior; si se escribiera sin comillas el test **no la vería y quedaría en verde sin proteger nada**.

---

## 6. Pantallas

### 6.1 `/vehiculos?origen=dealer`

`/catalogo` es sólo una redirección (hecho 13): la pantalla es `/vehiculos` con un cuarto origen.

- **`CatalogOrigin`** gana `'dealer'` (`catalogo/types.ts:67-77`, `asCatalogOrigin`), **`CatalogoTabs`** una pestaña «Dealer»
  (`catalogo-tabs.tsx:9-13`) y **`VEHICULOS_CHILDREN`** una entrada del menú (`lib/layout/nav.ts:84-86`).
- Una rama `origen === 'dealer'` en `app/(dashboard)/vehiculos/page.tsx` (hoy `china` :84-117 y `oficina` :119-167): `FilterShell`
  con `storageKey="catalogo-dealer"` y el `NewDealerVehicleButton` sólo para dueño y admin. Filtros: **estado**
  (Activas · Archivadas · Todas), **tipo** (los cuatro, selección única; `?tipo=`, el `p_type` de la RPC desde `20261105135000`) y, desde
  D6 (`20261105138000`), **marca, modelo, año, millas, precio, «con precio nuevo / usado», dealer, ubicación y color**. Todos se resuelven
  en el servidor dentro de cada rama, nunca en el navegador sobre una página ya paginada. Las opciones de los de texto salen de
  `dealer_filter_facets()` (valores distintos por saltos de índice, de todas las fichas), no de «las últimas N filas» como la faceta de
  China (`catalog-filter-options.ts`, un corte silencioso). Con filtros y sin fichas, el vacío dice «Ninguna ficha con esos filtros» y ofrece
  **«Quitar filtros»** (todos menos el estado). Detalle en D6.
- **Sin enlace «Papelera»** en este origen (`vehiculos/page.tsx:75-81` lo muestra en los tres de hoy): una ficha no va a la papelera.
- **La lista se lee desde el navegador**, como la de China (`china-catalog-client.tsx`), con la **misma función** que usa el drawer del
  cotizador (`dealer-vehicles.client.ts` → `search_dealer_vehicles`): una sola forma de leer, una sola constante de tope. Los
  filtros y `q` viven en la URL (nuqs, `shallow: false`, `CLAUDE.md`); «Cargar más» acumula en el estado del cliente.
- **Tope de lo dibujado**: 120 filas (`DEALER_VEHICLES_RENDER_CAP`). Pasado ese número el botón dice «Hay más: afiná la búsqueda»: no se
  trunca en silencio ni se dibujan miles de tarjetas.

### 6.2 El drawer y el modal

- **`?dvid=<id>`** abre el drawer (`dealer-quick-drawer`: Resumen · Fotos · Cotizaciones). **Lee la ficha por id** (`getDealerVehicle`,
  server, en la página), así abre aunque no esté en la página cargada: el `?cvid=` de China no (hecho 13), y es justo el enlace que
  genera el buscador.
- **Resumen**: tipo, precio con su fecha (D5: los dos, «Nuevo · Usado · al dd/mm/aaaa», `DealerPriceSummary`), dealer y ubicación, millas, VIN, enlace, nota, quién la cargó. Acciones, sólo para dueño y admin:
  **Editar**, **Archivar / Desarchivar** y **Borrar** (confirmación; si tiene cotizaciones, el mensaje dice cuántas y propone archivar).
  Para todos: **«Cotizar»** (`dealerQuoteHref`).
- **Fotos**: las de la ficha, `PhotoSwipeViewer`, y, para dueño y admin, el orden y el alta (las cuatro capas).
- **Cotizaciones**: las cotizaciones que la nombran. Reutiliza `CotizacionesTab` (`vehiculos/components/vehicle-detail-sections/`) y
  `fetchQuotesByLink` (`vehiculos/queries/vehicle-quotes.client.ts:29`), cuyo tipo `QuoteLink` gana `'dealer_vehicle_id'`. Hoy esa consulta
  ordena sólo por `created_at` (:82) y pagina con `.range()` de a 10, así que una pareja podría partirse entre dos páginas: para esta
  columna se ordena como `/cotizaciones` (`created_at desc, dealer_pair_id desc nulls last, dealer_container, id desc`, el orden que sostiene
  `quotes_dealer_vehicle_idx`) y se corta con `keepPairsTogether` (`cotizaciones/lib/quote-pairs.ts:41-64`). Cuenta 2: cada contenedor es una
  cotización (`dealer-pareja.md` §9).
- **El modal** (`dealer-vehicle-modal`): alta y edición, con los campos del §2. Valida en cliente y en la action; las fotos siguen las
  cuatro capas.
- **Actions** (`catalogo/actions/dealer-vehicles.ts`, `'use server'`): `createDealerVehicle`, `updateDealerVehicle`,
  `setDealerVehicleActive`, `deleteDealerVehicle`, `syncDealerVehicleImages`. Cada una comprueba el rol con `requireRole('admin','owner')` (UX; la RLS es la que manda) y revalida
  `/vehiculos`; el drawer lee del servidor, así que revalida. **La lista se lee desde el navegador**, así que tras mutar se vuelve a
  pedir con un `refreshToken` (el caso (a)/(d) de `CLAUDE.md`: una lectura de cliente que ninguna revalidación alcanza). Una ficha
  que ya no existe (`VEHICLE_GONE`, como `updateVehicle` de China, `catalog-actions.ts:17-18,255-257`) y un `23503` salen con mensaje.
- Quien no es dueño ni admin (el asesor) **ve todo, elige y vincula**, pero no ve «+», ✎, archivar ni borrar.

### 6.3 El buscador global

Una sección más, **«Catálogo dealer»**, con la misma RPC (`search_dealer_vehicles(p_q, 'active', null, null, 5)`), en
`global-search.ts:84-126` (suma una consulta al `Promise.allSettled`: si cae, las otras cuatro siguen) y un tipo y una fila nuevos
(`global-search-catalog-dealer-row.tsx`, hermana de `global-search-catalog-china-row.tsx`). Enlaza a
`/vehiculos?origen=dealer&dvid=<id>` (`buscador/lib/result-href.ts:22` tiene `catalogChinaHref`).

- Piso de 3 letras: el panel ya lo impone (`SEARCH_SECTION_SIZE` y el piso en `lib/search-term.ts`) y la RPC también.
- **Sólo activas**: el buscador no recibe `includeInactive` (el de China lo usa, `global-search.ts:102-106`): una ficha archivada se
  encuentra desde `/vehiculos`, no desde el buscador. Es un filtro de pantalla, no una frontera (§8).
- Sólo se busca por campos que el resultado muestra o que cualquier autenticado ya puede leer (regla de `DECISIONES.md:115-117`): la
  ficha es `USING (true)` para todos, así que `vin` y `dealer_name` no abren un oráculo.

### 6.4 La vitrina pública

**Fuera del diseño.** Ninguna vista de `web` nombra a las fichas dealer y ninguna RPC de publicación las admite. Si no está claro, va
como pregunta (P1): publicar fichas dealer sería una vista `web.vehiculos_dealer`, su rama en `set_vehicle_showcase`, un precio público
que hoy no tienen y su lugar en la unión `web.vehiculos`.

---

## 7. Permisos

| Quién                                    | Qué puede                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Todo usuario autenticado**             | Leer las fichas (activas y archivadas) y sus fotos; **elegir** una en el cotizador y **vincularla** a su cotización; «Cotizar» desde la ficha; verla en el buscador.                  |
| **Dueño y admin** (`get_my_role()`)      | Además: crear, editar, archivar, desarchivar, borrar (sin cotizaciones) y gestionar las fotos. Es el mismo mecanismo que `catalog_vehicles` y su bucket `catalog`.                    |
| **El asesor**                            | Lee, elige y vincula (`quotes.dealer_vehicle_id`, `update_dealer_quote_pair`). **No** crea ni edita una ficha ni sus fotos: la RLS le devuelve 42501 / cero filas.                    |
| **Un usuario bloqueado** (cualquier rol) | Nada de lo que escribe: el bloqueo está en la política (`NOT is_blocked`). Al diseñarlo era más estricto que China (hecho 15); desde `20261105130000` China y Oficina hacen lo mismo. |
| **`anon`**                               | Nada: ni las tablas, ni la RPC, ni el bucket por la API (las URL públicas de las fotos sí, como las de `catalog` y `office`).                                                         |

**Respuesta a P2 (2026-11-04).** Crear, editar y archivar fichas lo hacen **sólo dueño y admin**, igual que el catálogo China:
**no hay clave nueva** (`vehicles.dealer.write` se descartó) y nada se siembra en `permissions` ni `role_permissions`. El
mecanismo que se replica es el de `catalog_vehicles`: `get_my_role() = ANY (admin, owner)` en las políticas de tabla
(esquema:42383, :42403) y de storage (S:52-74), y `requireRole('admin','owner')` en las actions
(`cotizaciones/catalog-actions.ts:75…384`). El asesor, que encuentra los autos y cotiza, usa lo que carga el dueño o el admin.
La única diferencia con China es `NOT is_blocked` en las políticas dealer: no se toca la de China.

**Editar una ficha es colectivo:** dueño o admin editan las de otros (a diferencia de `vehicles: insertar`, que pide
`created_by` propio en el alta; el INSERT dealer sí lo pide, `created_by = auth.uid()`); `updated_by` deja el rastro. Sin
Actividad (`audit_logs`), como `catalog_vehicles` y `office_vehicles`: sólo `vehicles`, `leads`, `quotes` y pagos tienen trigger
de auditoría (esquema:38532-38567).

**Una política de storage no se escribe sólo para escribir.** El bucket `dealer` tiene SELECT para dueño y admin porque
`remove()` borra con `DELETE … RETURNING` y sin SELECT devolvería `[]` sin error (inferido de las reglas de RLS de Postgres; **la sonda
de D1 lo confirma** contra el stack local, con lectura y borrado, antes de confiar en la inferencia).

`rbac-smoke` barre toda tabla con RLS de `public`: las dos tablas nuevas agregan filas a `docs/rbac/baseline.csv`, y su
README pide una entrada en el historial del baseline. No hay clave nueva en la matriz de roles.

---

## 8. Escala

Todo cumple `.claude/rules/escala.md`. Cómo, y qué se mide.

**Cada búsqueda tiene su índice** (la tabla del hecho de cada consulta):

| Consulta                                                       | Índice que la sostiene                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lista de activas, sin término (el drawer, `/vehiculos`)        | `idx_dealer_vehicles_active_order (created_at DESC, id DESC) WHERE is_active`                                                                                                                                                                                                                    |
| Lista de archivadas                                            | `idx_dealer_vehicles_archived_order … WHERE NOT is_active`                                                                                                                                                                                                                                       |
| Búsqueda en activas / en archivadas (3 letras o más)           | `idx_dealer_vehicles_search_active` / `_archived`: GIN `gin_trgm_ops` **parciales**, sobre `search_text`                                                                                                                                                                                         |
| Lista con tipo, sin término (`p_type`)                         | `idx_dealer_vehicles_type_active_order` / `_archived_order (vehicle_type, created_at DESC, id DESC) WHERE is_active / NOT is_active`: sin ellos un tipo **raro** recorre por el cursor las fichas de los demás (medido a 50.000: 5.043 descartadas por 12 devueltas, `DECISIONES.md` 2026-11-06) |
| Lista con marca, modelo, dealer, ubicación o color (D6)        | `idx_dealer_vehicles_{brand,model,dealer_name,dealer_location,color}_{active,archived}_order (col, created_at DESC, id DESC)`, parciales: un valor lee ≈ lo que devuelve con cualquier frecuencia (un valor por igualdad: un `= ANY` de un elemento no usa el orden)                             |
| Lista con año o millas (D6)                                    | `idx_dealer_vehicles_{year,mileage}_{active,archived} (col)`, parciales: un rango raro va por el índice + top-N; uno común, por el orden + filtro                                                                                                                                                |
| Lista con precio (D6)                                          | `idx_dealer_vehicles_price_new` / `_price_used ((col)::double precision)`, de expresión y **no** parciales: con RLS el operador de `numeric` no usa estadísticas (no es leakproof) y las de la expresión de un índice parcial se ignoran                                                         |
| Las opciones de los filtros de texto (`dealer_filter_facets`)  | los mismos cinco pares de texto, por saltos: lee tantas entradas como valores distintos hay                                                                                                                                                                                                      |
| La portada de cada fila                                        | `idx_dealer_vehicle_images_vehicle (dealer_vehicle_id, sort_order)`, una vez por fila **que sale** (el outer del `UNION ALL`)                                                                                                                                                                    |
| Una ficha por id (el drawer, `?dvid=`)                         | la clave primaria                                                                                                                                                                                                                                                                                |
| Las cotizaciones de una ficha y el chequeo de la FK `RESTRICT` | `quotes_dealer_vehicle_idx`, parcial; sirve a los dos                                                                                                                                                                                                                                            |
| El refcount de un objeto                                       | `idx_dealer_vehicle_images_path`, la misma expresión que el `WHERE` de la rama (un índice de expresión sirve sólo si el `WHERE` la repite, `DECISIONES.md:200-207`)                                                                                                                              |
| La portada en `/cotizaciones`                                  | la PK de `dealer_vehicles` e `idx_dealer_vehicle_images_vehicle` (el embed)                                                                                                                                                                                                                      |

Ningún `.in()` de seguimiento es nuevo: las portadas viajan dentro de la RPC o del embed, no en una segunda consulta armada con
ids.

**Por qué la RPC es así (decisión 15).** Cada rasgo existe por algo que se mide:

- **Dos ramas estáticas (activas / archivadas), no un `is_active OR (p_include_archived AND …)`.** Un índice parcial `WHERE is_active`
  sólo se usa si el `WHERE` de la consulta **implica** su predicado; `is_active OR …` no lo implica y el índice no se usa. Con
  `UNION ALL` de dos ramas, cada una implica el suyo; con `p_status = 'active'` la segunda es un `One-Time Filter: false` y no
  corre.
- **Cursor como comparación de fila con centinelas**, `(created_at, id) < (coalesce(p_after_created_at, 'infinity'), coalesce(p_after_id,
'ffffffff-…'))`, no `p_after IS NULL OR (…)`. PostgREST usa sentencias preparadas y plpgsql cachea planes: **después de la quinta
  llamada pasan a un plan genérico**, y un `OR` de parámetros opcionales le quita el índice a un plan genérico. La comparación de fila es un único
  predicado de índice (todas las columnas del índice van en el mismo sentido).
- **Lista y búsqueda en dos ramas `IF`**, no una consulta con `q IS NULL OR …`, por la misma razón.
- **«Archivadas» es un filtro de pantalla, no una frontera.** La lectura es `USING (true)`: cualquiera con sesión puede pedir las
  archivadas por la API. No hay un rol en la RPC (el `get_my_role()` de `search_catalog_vehicles` es un candado de papel sobre una tabla
  que se lee entera). Se dice así en el comentario de la función.
- **`SET plan_cache_mode TO 'force_custom_plan'` en la función** (agregado al medir D1). Los dos puntos de arriba protegen el índice **del orden**;
  el del **trigrama** lo pierde igual: con el término como parámetro, el plan genérico no puede usar el GIN (la selectividad de un `LIKE`
  con parámetro es un valor por defecto) y elige el índice de orden con el término como filtro. Medido a 50.000 fichas con la RPC entera
  en una misma sesión: un VIN parcial tarda 1,4 ms las cinco primeras llamadas y **~28 ms desde la sexta**, leyendo las 44.939 activas.
  Con el plan a medida siempre, cada llamada ve su término literal y usa el GIN (1,4 ms las doce). El costo: un término común pasa de
  0,3 ms (orden + filtro, para en 12) a 3,4 ms (lee todas las coincidencias). Se eligió la garantía del peor caso. Resultados en
  `DECISIONES.md`, 2026-11-04.
- **Piso de 3 letras** (hecho 14): con 1 o 2 la RPC devuelve nada y la pantalla ni consulta.
- **El tope de página, en un solo punto**: `DEALER_VEHICLES_MAX_PAGE = 50` en `features/catalogo/lib/dealer-vehicle-limits.ts`, que
  vive en la RPC como `least(…, 50)`; un test de paridad lee el literal del cuerpo de la función y lo compara con la constante. El
  tamaño de página que piden la lista y el drawer es `DEALER_VEHICLES_PAGE_SIZE = 12` (+1 para saber si hay más, nunca `> MAX_PAGE`). El tope
  de lo dibujado, `DEALER_VEHICLES_RENDER_CAP = 120`, y el de fotos, `DEALER_VEHICLE_MAX_IMAGES = 12`, viven en el mismo archivo.
- **Nada se trunca en silencio**: se pide `PAGE_SIZE + 1`; si vuelve la fila extra hay más y el botón lo dice; pasado el tope de
  dibujo, el botón dice «afiná la búsqueda». Una ficha **1001** aparece (la sonda siembra 1005 y las pagina todas).

**Lo que el cursor acota y lo que no (dicho sin rodeos).** El cursor acota **la lista sin término**: cada página lee ≈ las filas que
devuelve, en cualquier posición. **No acota la búsqueda**: un término amplio («toyota») lee **todas las coincidencias** del trigrama
para ordenarlas y quedarse con las primeras 12 (un Bitmap Index Scan sobre el GIN, un Bitmap Heap Scan y un top-N), y las
páginas siguientes descartan con el cursor las ya vistas. Es la misma forma que `search_vehicles_global` (esquema:19751-19775) y la
única posible con un índice trigram. Lo que el documento se compromete a **medir y a mostrar**, no a prometer: para la búsqueda, el criterio
de `escala.md` (**filas leídas ≈ devueltas**) **no se cumple por diseño** y se reemplaza por «Bitmap sobre el GIN esperado, **sin Seq
Scan**, `Rows Removed by Filter` explicado, filas leídas ≈ coincidencias», con un término raro (un VIN parcial), uno común y uno
ausente. El criterio estricto se exige a la lista.

**La medición** (`scripts/medicion-catalogo-dealer.sql`, `.claude/rules/escala.md` §3), **dentro de `BEGIN … ROLLBACK`**:

1. Siembra con `generate_series` **50.000 fichas** (≥ 10× lo esperado) con formas reales: unas 200 combinaciones de marca y modelo, VIN de 17
   caracteres, unos 60 dealers, años 2005–2025, 10 % archivadas, **tres fotos en promedio** (150.000 filas de imágenes) y 5.000 parejas
   dealer (10.000 cotizaciones) apuntando a las fichas con la forma de `medicion-dealer-pareja-listado.sql`. `ANALYZE` justo después de
   sembrar (sin estadísticas el planificador elige un Seq Scan por una tabla «vacía»). Lecturas primero, escrituras al final (en un script
   en `ROLLBACK`, las versiones muertas quedan en el índice y un Index Only Scan visita el heap).
2. Se mide **como `authenticated`** (`set local role authenticated` + claims), no como `postgres`.
3. `EXPLAIN (ANALYZE, BUFFERS)` de **cada rama, en línea** (el `EXPLAIN` de la llamada a la RPC sólo muestra «Function Scan»; precedente
   `scripts/medicion-papelera-lookup.sql:150-190`), **dos veces**: con plan a medida y con `plan_cache_mode = force_generic_plan`, que es
   el que gobierna después de cinco llamadas: página 1, una página al medio (cursor en la ficha 25.000), la última, archivadas, y la búsqueda
   con los tres términos. Aprobado: **Index Scan / Bitmap sobre el índice esperado, sin Seq Scan, `Rows Removed by Filter` en 0 para la lista,
   buffers de una decena de páginas** (los números por rama, no el total).
4. Se reportan **antes y después**: filas leídas, buffers, bytes que viajan (`octet_length(to_jsonb)`) y cuántas de una muestra de fichas
   **que existen** encuentra la búsqueda. El «antes» de `/cotizaciones` se mide **antes** de agregar el embed (§5).
5. Además: la consulta de la pestaña Cotizaciones de una ficha (Index Scan sobre `quotes_dealer_vehicle_idx`, sin Sort), el borrado de una
   ficha con cotizaciones (el chequeo de la FK por el mismo índice) y `storage_object_refcount('dealer', path)` (Index Scan sobre
   `idx_dealer_vehicle_images_path`).
6. **No hay relleno** (ningún dato existente se migra), así que la regla 5 de `escala.md` §3 no aplica.

**Hecha en D1** (2026-11-04, 50.000 fichas, 150.000 fotos, 5.000 parejas): la lista lee 12 para devolver 12 (Index Scan, `Rows Removed by Filter`
0, 58-66 buffers) en cualquier posición del cursor y con los dos planes; la búsqueda usa el GIN (VIN parcial 1 fila / 253 buffers / 1,2 ms,
ausente 0,4 ms, «toyota» 2.237 coincidencias / 3,4 ms); la forma de China sobre las mismas filas hacía Seq Scan de 50.000 (137 ms). Encontró
500 de 500 fichas de la muestra. El plan genérico de la búsqueda **no** servía y se fijó el plan a medida (arriba). Detalle, planes y
matices en [`DECISIONES.md`](DECISIONES.md).

**Fotos.** Preset: `compressImage` con sus valores de hoy (1280 px, WebP 0,72), aplicado a **fotos** y nunca a documentos
(`CLAUDE.md`, «Imágenes subidas»). Tope de 12 por ficha (§2). El objeto se nombra por hash de contenido (`uploadImageByHash`): dos
fichas pueden compartir un objeto y por eso el refcount cuenta.

**Ninguna RPC nueva sin su `REVOKE … FROM anon` con firma completa.** Hay **dos**: `search_dealer_vehicles` (desde `20261105138000` con
dieciocho argumentos, `p_type` y los doce de los filtros de ficha; las de cinco y seis se soltaron, con dos sobrecargas PostgREST no sabría
cuál llamar) y `dealer_filter_facets()` (D6), más las tres funciones de trigger (sin `EXECUTE` para `anon` y sin entrar a `verify:leaks`
F10, que sólo marca las `SECURITY DEFINER`: las nuevas son `INVOKER`), y sus entradas en `MANIFEST_FUNCTIONS`. `anon-grants.test.ts` lo
vigila sobre toda la carpeta de migraciones.

---

## 9. Ciclo de vida

| Operación                                  | Qué pasa                                                                                                                                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Crear**                                  | El modal, sólo dueño y admin. Las fotos se suben al guardar (capa 1). No se elige sola (§4.1).                                                                                                                                                   |
| **Editar la ficha**                        | Gana la última escritura, como China (no hay `p_expected_*`; `updated_at` lo mueve el trigger). Cambiar precio o título **no mueve ninguna cotización guardada** (§4.6). Cambiar las fotos sí cambia lo que muestran.                            |
| **Archivar / desarchivar**                 | `is_active`. Sale de «Activas» y no se ofrece para elegir; sigue legible, y las cotizaciones que la nombran siguen mostrando sus fotos. Se deshace con un clic. **No toca ninguna cotización.**                                                  |
| **Borrar**                                 | Sólo dueño y admin y sólo **sin cotizaciones**: la FK `RESTRICT` falla con `23503` y el mensaje dice cuántas y propone archivar. Lee las URL **antes** del `DELETE`; las imágenes caen por `CASCADE`; cada objeto pasa por el refcount (capa 4). |
| **Una cotización que la nombra**           | Sin cambios aunque la ficha se archive o se edite (§4.6). «Cotizar de nuevo» conserva el vínculo. Desvincular desde el cotizador la deja sin fotos.                                                                                              |
| **Papelera**                               | No participa (§1.2). Una dealer nunca va a la papelera y la ficha tampoco.                                                                                                                                                                       |
| **Borrar una cotización** (`delete_quote`) | Sin cambios: la FK es de la cotización hacia la ficha y el borrado de la cotización no la toca. La ficha puede quedar sin cotizaciones y borrarse después.                                                                                       |

---

## 10. Compatibilidad y despliegue

**Las dealer existentes** (pareja y sueltas) **no tienen ficha**: `dealer_vehicle_id` es `NULL`, ninguna migración de datos y el CHECK
nuevo no las toca. Siguen funcionando: el botón muestra su título como encabezado y sin segunda línea, el drawer tiene el campo
«Vehículo (título)» (§4.1) y se editan como siempre. Pueden vincularse a una ficha **editándolas** (elegir pisa título y precio: §4.2).
Las sueltas, que se abren en el modo de siempre con su selector de contenedor, ganan el mismo botón y guardan con `updateDealerQuote`
(`dealerQuoteRow` es el mismo).

**Despliegue.** Dealer todavía no está en producción (hecho 16), así que el catálogo **viaja en la misma tanda** que dealer y su pareja.
La migración va **antes** que el código **y después** de `20261104120000` y `20261104130000`. Los dos sentidos del desfase fallan, y por eso va
junta:

- **Código viejo contra la base nueva**: la RPC `update_dealer_quote_pair` exige claves exactas (`22023`, `20261104120000:242-247`) y el código
  viejo no manda `dealer_vehicle_id`: **no puede guardar la edición de ninguna pareja**. (El alta, un `insert` directo, sigue andando.)
- **Código nuevo contra la base vieja**: el `insert` escribe una columna que no existe y la RPC rechaza la clave de más.

Su **caja** en `despliegue-repuestos.md` (junto a las de la pareja, :26-70) lleva: la advertencia de orden, una consulta previa de sólo
lectura (que la tabla `dealer_vehicles` y la columna no existan), las de verificación
(`has_function_privilege('anon', 'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)',
'execute')` en `false`; el bucket `dealer` público; **ninguna** política `TO public` sobre `storage.objects` para `dealer`; los cuatro
índices) y el rollback al pie de la cabecera de la migración (soltar la FK, la columna, las tablas y las políticas; las dos funciones de la
pareja vuelven al cuerpo de `20261104120000`).

---

## 11. Plan de ejecución

Orden: **D1 → D2 → D3 → D4**. **La ficha no se puede elegir desde el cotizador hasta D3**, y las fotos no llegan a la tarjeta hasta D4: D1
y D2 se prueban con fichas sembradas por `e2e/fixtures/db.ts`, así que ningún estado a medias llega a un usuario. D2 va antes que D3 porque
**hay que poder crear una ficha antes de poder elegirla**; D4 va al final porque agrega un embed a la consulta más caliente de la
aplicación y conviene medirlo con todo lo demás ya en su lugar.

**Criterio común de terminado** (vale para las cuatro y no se repite abajo; es el de la pareja):

- migración aplicada con `supabase db reset` limpio con la CLI instalada (nunca `pnpm dlx`);
- `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings; `pnpm test` verde; `pnpm gen:sql-snapshot`
  regenerado;
- **los seis tests de posición de migración ajustados** (cada migración nueva suma 1): `at(-N)` en `cerrar-purga-directa`,
  `papelera-auditoria-notas`, `aviso-vencimientos-sin-fecha` y `fuera-de-regla-vencidos`, y las dos listas explícitas de
  `documentos-vencidos` y `documentos-renovacion` (más sus comentarios largos);
- `pnpm verify:demo` verde; `rbac-smoke --check` sin diferencias, o con baseline nueva y su fila en el historial;
- la suite e2e completa sobre la app compilada (`pnpm test:e2e`) en verde, con el log de la corrida en su propio archivo, cuando la parte
  toca pantallas o lo que ellas leen;
- README de `catalogo`, `cotizaciones` (y `share`, `buscador`, `leads` donde se toquen) y entrada en `DECISIONES.md`;
- commit `tipo(scope): descripción` y `git status` limpio a la vista.

### D1 · Datos _(costo M)_

La migración del §1 completa; tipos y alias (`pnpm gen:types`, `database.ts`); `dealer_vehicle_id` en `DealerLinks` y `dealerQuoteRow` (siempre
`null` todavía) y en las listas de la pareja; `DELIBERATE_QUOTE_ALTERS`; `MANIFEST_*` (tablas con política, funciones),
`STORAGE_REFERENCE_COLUMNS` (`'dealer_vehicle_images.url': { kind: 'en-el-mapa', bucket: 'dealer' }`), la lista de buckets de
`trash-purge.sql-parity.test.ts`, los dos guardianes de `storage_object_refcount` (`china-documents-bodies.test.ts`); entradas de `trash-readers.ts` sólo si
el test las pide (no agrega ninguna `DEFINER` que lea una raíz); caja de despliegue. **Ninguna pantalla cambia.**

_Terminado_:

- **`test/sql-parity/dealer-catalog-probe.ts`**, en `gen:sql-snapshot`, dentro de `BEGIN … ROLLBACK`, y su lector
  **`dealer-catalog.sql-parity.test.ts`** (el snapshot no guarda lo que la sonda mide; precedente `dealer-pair-probe.ts`):
  - RLS (P2, por rol): leer lo hace cualquier autenticado y no `anon`; escribir (insertar, editar, borrar, tablas y fotos), **sólo dueño y
    admin** y sin bloqueo. El asesor (activo), el asesor bloqueado y un admin bloqueado **no** escriben; el asesor **sí puede vincular** una
    ficha a su cotización con `update_dealer_quote_pair` (y no puede crearla ni editarla);
  - **storage**: dueño y admin suben, leen y **borran de verdad** (la sonda confirma que sin SELECT `remove()` no borra); el asesor, un
    bloqueado y `anon` no escriben;
  - el trigger de la fecha: precio nuevo pone hoy, una fecha corregida a mano se respeta, sin precio no hay fecha;
  - el tope de 12 fotos (`23514`);
  - una pareja con fichas distintas falla (`23514` al commit) y con la misma pasa; `update_dealer_quote_pair` con la columna `dealer_vehicle_id` en `p_shared` pasa y sin ella da `22023`;
  - **borrar una ficha con cotización da `23503`**; sin cotización, borra y las imágenes caen;
  - la RPC: el cursor no repite ni salta (se siembran **1005** y se pagina entera: la ficha 1001 aparece), archivadas, `p_status` inválido da
    `22023`, 1–2 letras no devuelven nada, y el tope de página;
  - el refcount cuenta `dealer`.
- `dealer-pair.sql-parity.test.ts` verde con la lista de 43 y con el `REVOKE` de la migración nueva; `china-units-bodies.test.ts` verde con su entrada.
- Un test de paridad entre el CHECK de `vehicle_type`, el tope de la RPC (`least(…, 50)`), el tope de fotos del trigger y las constantes de TypeScript.
- La medición del §8 (puntos 1 a 6, **sin** el embed de `/cotizaciones`) reportada en `DECISIONES.md`.
- **`cotizacion-dealer-pareja`, `cotizacion-compra-directa` y `compartir-dealer-pareja` verdes sin cambios.**

### D2 · `/vehiculos?origen=dealer` _(costo L)_

El origen, la pestaña y el menú; la lista con cursor, el tope de dibujo y «Cargar más»; el drawer por id; el modal con fotos (las cuatro capas);
archivar, desarchivar y borrar; «Cotizar»; los filtros; sin «Papelera». `catalogo/actions/dealer-vehicles.ts`,
`queries/dealer-vehicles.ts` (+ `.client.ts`), `lib/dealer-vehicle-limits.ts`, `lib/dealer-images.ts`, `lib/quote-links.ts`
(`dealerQuoteHref`). En los fixtures: `seedDealerVehicle`, `cleanupDealerVehicles` (borra **primero** las cotizaciones: la FK `RESTRICT`).

_Terminado_: **`e2e/catalogo-dealer.spec.ts`**, a 1280 y a 390 px:

- la pestaña «Dealer» aparece en las tabs y en el menú, y el origen dealer no muestra «Papelera»;
- **crear una ficha con dos fotos** (dueño o admin): aparece primera en la lista y `?dvid=` la reabre al recargar;
- `?dvid=` de una ficha **fuera de la primera página abre** (el `?cvid=` de China no);
- **editar el precio** deja la fecha de hoy; corregir la fecha a mano se respeta; las cotizaciones guardadas no se mueven;
- **archivar** la saca de «Activas» y la pone en «Archivadas»; desarchivar la devuelve;
- **borrar sin cotizaciones** la borra y limpia el objeto de storage si nadie más lo referencia; **con una cotización** da el mensaje que cuenta
  cuántas y propone archivar, y la ficha sigue;
- **paginación por cursor**: con 130 fichas sembradas, «Cargar más» llega al tope de 120 y el botón pasa a «afiná la búsqueda»;
- **búsqueda**: encuentra por VIN parcial y por marca, sin distinguir acentos; con 2 letras muestra la ayuda y no consulta;
- un admin (o el dueño) ve «+», ✎, archivar y borrar; un **asesor** ve la lista y el drawer pero ninguno de los cuatro;
- «Cotizar» abre el cotizador con título, precio y tipo en la URL (D3 verifica el efecto).

**Hecha en D2** (2026-11-04): `e2e/catalogo-dealer.spec.ts` (18 casos, cada uno en `chromium` y en `movil`; sumado al `testMatch` del segundo) cubre cada punto de arriba
más los estados que la parte exige: lista vacía (sin fichas y sin resultados, con mensajes distintos), error de carga con «Reintentar», `?dvid=` de una
ficha que no existe o con un id inválido, una foto que falla a mitad de camino (al crear y al editar: ni ficha, ni foto asentada, ni objeto huérfano) y el borrado
bloqueado por cotizaciones. La lista pide **una sola vez** a Supabase por página y la respuesta de 12 fichas con portada pesa **~6 KB** (el criterio era < 30 KB). Lo
que se hizo distinto o se dejó fuera, y por qué (detalle en [`DECISIONES.md`](DECISIONES.md), 2026-11-04):

- ~~**Sin filtro por tipo** (el §6.1 lo nombra)~~ — **hecho el 2026-11-06** con `20261105135000_catalogo_dealer_tipo.sql`: `p_type` y dos índices parciales por tipo
  (`DECISIONES.md`, 2026-11-06). Filtrar en el navegador una lista paginada por cursor escondería fichas sin avisar, así que va dentro de cada rama de la RPC.
- **Sin la pestaña «Cotizaciones» del drawer** (el §6.2 la nombra; este §11 la asigna a D4 con `keepPairsTogether`): llegó en D4.
- **Las fotos se asientan antes de tocar la ficha** (no después, como Oficina) y con un diff; el alta es todo o nada (§5).
- **La pestaña Fotos del drawer** lleva «Gestionar fotos» (abre el editor), como China y Oficina: el orden y el alta se hacen en el editor, no en la pestaña.
- **«Cotizar» no se ofrece para una ficha archivada** (coherente con la decisión 8: no se ofrece para elegir).
- **Sin «visitado»** (`VisitedKind` está en la base) y **sin preset de miniatura con nombre**: `compressImage` con sus valores de hoy, como China.

### D3 · El cotizador _(costo L)_

`QuoteVehiclePostButton` con la prop `tag`; el drawer (`dealer/components/quote/catalog-tab.tsx`, `catalog-picker-list.tsx`,
`dealer-catalog-card.tsx`); en `use-dealer-quote.ts`, `selectDealerVehicle` / `unlinkDealerVehicle`, `selectedVehicle`,
`linkedVehicleHidden` y `priceSuggested`; `dealerVehicleSelection` (pura, con test); el aviso de tipo al editar; guardado en las
dos filas y en la suelta (`updateDealerQuotePair`, `saveDealerQuotePair`, `updateDealerQuote`); prefill, `/editar` y «Cotizar de nuevo»
(tarjeta, drawer y **drawer del lead**); el rol (dueño/admin) en `nuevo/page.tsx` y `editar/page.tsx`; el rótulo de «Cambios»; la traducción de `23503`; el mensaje de
validación y los comentarios viejos (§4.5).

_Terminado_: **`e2e/cotizacion-dealer-catalogo.spec.ts`**, a 1280 y a 390 px:

- **elegir una ficha llena título y «Precio del dealer»** (con el punto «sugerido») **y el tipo** (la pill pasa a Moto y la tabla DP a la de
  motos); guardar crea **dos filas con el mismo `dealer_vehicle_id`**, el `vehicle_type` en el snapshot y el `auction` de la ficha;
- **pisa lo escrito a mano**: con un precio tipeado, elegir una ficha con precio lo reemplaza; una ficha **sin precio** no toca el precio;
- tocar la celda de precio apaga el punto «sugerido»;
- **al editar una guardada**, elegir una ficha cambia título y precio y **no** toca documentación ni export; con un tipo distinto aparece el
  aviso, y aplicarlo corre la regla de la pill;
- **desvincular** deja el título, el precio y el tipo, y guardar escribe `dealer_vehicle_id = null`;
- **ficha archivada vinculada**: el botón lleva «Archivada», guardar **conserva** el vínculo, no aparece en la lista de elegir y se puede
  desvincular; «Cotizar de nuevo» lo conserva;
- **lo guardado no se mueve**: editar la ficha (precio y título) después de cotizar no cambia la cotización, y `/editar` muestra lo guardado;
- **crear una ficha desde el «+»** (admin o dueño) la deja arriba de la lista y **sin elegir**;
- un **asesor** elige y vincula pero no ve «+» ni ✎, **también en `/editar`** (China no lo pasa ahí: este caso lo fija);
- **una dealer suelta de hoy** sin ficha se sigue editando con su título libre dentro del drawer, y se puede vincular;
- **«Cotizar» desde `/vehiculos`** abre el cotizador con la ficha vinculada, **sin que el montaje pise** lo que traía la URL; «Cotizar de nuevo»
  (tarjeta, drawer y drawer del lead) lleva el vínculo;
- **dos pestañas**: la segunda en guardar recibe el aviso de conflicto (`PT409`) también con el vínculo cambiado;
- un `dealer_vehicle_id` inventado en la URL muestra «Vehículo no disponible» y no rompe la pantalla.

**Specs que se adaptan** (el campo ya no es un `textbox` de la pantalla sino un botón que abre el drawer; el rótulo «Vehículo (título)» se
conserva dentro): `cotizacion-compra-directa.spec.ts:97,549,620` y `cotizacion-dealer-pareja.spec.ts:130,457,609,666,818,828,863`. Los
`fill` suman abrir el drawer (un helper); los `toHaveValue` pasan a leer el texto del botón.

**Hecha en D3** (2026-11-04): `e2e/cotizacion-dealer-catalogo.spec.ts` (23 casos, cada uno en `chromium` y en `movil`; sumado al `testMatch` del segundo) cubre cada punto de arriba más los
estados que la parte exige: ficha archivada vinculada, `dealer_vehicle_id` inventado (y uno que no es uuid), lista vacía / sin resultados / 2 letras / error de carga con «Reintentar», lectura de la
ficha vinculada que falla, el `23503` traducido, el PT409 con el vínculo cambiado y **un solo pedido extra** al montar con una ficha vinculada (ninguno a la lista; uno al abrir el drawer). Los dos
specs que el §11 listaba (`cotizacion-compra-directa`, `cotizacion-dealer-pareja`) abren el drawer con un helper (`e2e/fixtures/dealer-catalog-drawer.ts`) sin aflojar nada. Las seis specs del
pedido juntas: **147 verdes, 32 omitidos** (los casos marcados «sólo móvil» / «sólo escritorio»), 0 rojos. Detalle y lo que el recorrido encontró en
[`DECISIONES.md`](DECISIONES.md), 2026-11-04. Lo que se hizo distinto o se dejó fuera:

- **Elegir pisa título y precio, el tipo no al editar** (§4.2) tal cual; el aviso vive **debajo de las pills del formulario** (no dentro del drawer), con «Aplicar X» y «Dejarlo así».
- **Sin punto «sugerido» al montar**, tampoco con el «Cotizar» de una ficha: no se puede distinguirlo de «Cotizar de nuevo» y un punto que miente es peor que ninguno. Lo lleva sólo elegir.
- **El caso «oculta» tiene «Desvincular»** (§4.4 lo quería idéntico al de China, sin salida). Un id que no es uuid se descarta al parsear la URL.
- **`canManageDealerCatalog`** es una prop aparte de `canManageCatalog` (el «+» de China), calculada con la perspectiva en `/nuevo` y en `/editar`.
- **Una lectura de la ficha vinculada que falla** tiene su propio rótulo («No se pudo leer la ficha vinculada»): no es «no disponible».
- **«Cotizar de nuevo» del drawer del lead lleva el vínculo y el título, no los montos** (como ya hacía). Su enlace no navega con un clic en e2e (`onClose` le gana): el spec comprueba el `href`. **Pendiente a mirar**, no arreglado.
- **No se tocó el comentario de `quotes_dealer_preventa_chk`** en `20261030120000` (cambiaría el sha256 de una migración ya aplicada); los otros dos comentarios viejos sí.
- **La lista del drawer es el mismo hook que `/vehiculos`** (`useDealerVehicleList`, extraído de `DealerCatalogClient`).
- **D4 sin empezar** al cierre de D3: las fotos de la ficha sólo se veían en el botón del cotizador y en el drawer. Llegaron a la tarjeta, a Compartir y a `/compartir/[id]` en D4 (abajo).

### D4 · Fotos, Compartir y buscador _(costo M)_

El embed `dealerCover` (`QUOTE_DETAIL_SELECT`, `QUOTE_LINKS_COVER_SELECT`, `QUOTE_SHARE_SELECT`) y `'dealerCover.images'` en `COVER_EMBEDS`;
la rama dealer de `resolveLinkedVehicle`, `shareLinkedVehicleKey`/`fetchShareLinkedVehicle`/`toShareLinkedVehicle` y `buildEditorQuote`; «Las dos»
con la ficha de la abierta; `fetchQuotesByLink` con `dealer_vehicle_id` y la pestaña Cotizaciones de la ficha con `keepPairsTogether`; la sección
del buscador.

_Terminado_:

- **`e2e/cotizaciones-dealer-fotos.spec.ts`**: la portada en la tarjeta y en el drawer de las **dos** versiones de una pareja; el placeholder
  sin fotos (nunca un `<img>` roto); una ficha archivada igual muestra su portada; Compartir una versión trae **todas** las fotos y **ni el
  dealer, ni la ubicación, ni el enlace, ni el VIN, ni la nota, ni el precio**; «Las dos» trae fotos en las dos versiones; `/compartir/[id]`
  también; la pestaña Cotizaciones de la ficha muestra las dos de una pareja juntas;
- **`e2e/buscador-dealer.spec.ts`** (el primer e2e del buscador global): con 3 letras aparece «Catálogo dealer», con 5 como máximo; la fila abre
  `/vehiculos?origen=dealer&dvid=<id>` aunque la ficha no esté en la primera página; con 2 letras no consulta;
- la **medición antes/después de `/cotizaciones`** con el embed (el plan de la página 1 sigue en Index Scan sobre `quotes_list_order_idx`; los
  bytes por fila) reportada en `DECISIONES.md`.

**Hecha en D4** (2026-11-05): **`e2e/cotizaciones-dealer-fotos.spec.ts`** (13 casos, los de Compartir en escritorio y uno propio de 390 px, el resto en `chromium` y en `movil`; sumado al `testMatch` del segundo)
y **`e2e/buscador-dealer.spec.ts`** (7 casos, escritorio: el primer e2e del buscador global) cubren cada punto de arriba y más: la portada se elige por `sort_order` (la fila de menor orden se siembra **en medio**), la tarjeta
y el drawer de las dos versiones, el placeholder, una dealer sin ficha, una ficha archivada, la página del listado **sin las otras fotos ni ningún dato interno** (en el payload), Compartir desde la de 20, la de 40 y
el drawer con **ni el dealer, ni la ubicación, ni el enlace, ni el VIN, ni la nota, ni el precio** buscados en el DOM, en cada respuesta de red de `dealer_vehicles` y en el HTML de `/compartir/[id]`, la pestaña de la ficha con
el corte de página **en medio de una pareja**, y del lado del buscador: 5 filas como máximo con 6 coincidencias, ninguna **archivada**, 2 letras **sin un solo pedido** al servidor, Enter, la ficha **fuera de la primera
página** que abre por `?dvid=`, y que el precio sugerido, el dealer y el VIN no viajen en la respuesta. Más tests unitarios (`quote-select`, `quote-linked-vehicle`, `share-linked-vehicle`, `share-dealer-pair`,
`build-editor-quote.dealer`, `share`). La medición (`scripts/medicion-dealer-fotos-listado.sql`, 50.000 fichas, 150.000 fotos, 5.000 parejas) está en [`DECISIONES.md`](DECISIONES.md), 2026-11-05: **la página 1 sigue en
Index Scan sobre `quotes_list_order_idx` (36 → 56 buffers, 0,3 → 0,4 ms, sin Seq Scan), el embed no suma un pedido por fila y la página de 20 crece de 2 a 4 KB**; una página profunda paga el embed también por las filas que
salta (anotado en [`PLAN.md`](PLAN.md)). Lo que se hizo distinto o se dejó fuera, y por qué:

- **La pestaña Cotizaciones pagina por desplazamiento** (el §6.2), no por cursor: como `/cotizaciones` y las demás pestañas de ficha; `keepPairsTogether` la deja de 9 a 11 filas. Cada fila dice su contenedor.
- **`QUOTE_SHARE_SELECT` suma `dealerImages` (sólo `url` y `sort_order`)**, no «el embed completo de la ficha»: lo completo pondría el VIN, el dealer y el precio en el payload del editor.
- **`buildVehicleText` hace mandar al `summary` sobre el `linkedVehicle`** (hasta D4 nunca venían juntos): el texto de una Compra dealer sigue siendo su resumen y la ficha aporta sólo las fotos.
- **Las fotos no salen en la imagen de Compartir** (ninguna plantilla de tarjeta usa imágenes: hecho 6): se ven en la pestaña «Fotos» del modal y en el panel del editor. «Las dos» las tiene en las dos versiones (la hermana hereda las de la abierta, sólo si nombran la misma ficha).
- **El buscador copia al resultado sólo lo que la fila muestra**: la RPC devuelve también el precio sugerido y el dealer, que no salen del servidor.
- **No se arregló «Cotizar de nuevo» del drawer del lead** (sigue como lo dejó D3; va aparte).

**Verificado en D4** (2026-11-05, sobre `supabase db reset` limpio con la CLI instalada; la parte no agrega migración, así que `gen:types`, `gen:sql-snapshot` y los seis tests de posición no se mueven): `pnpm typecheck`, `pnpm run lint` y `pnpm build` en
0 errores y 0 warnings; **`pnpm test` 7.855 verdes** (1 omitido); **`rbac-smoke --check` idéntico** al baseline; **`pnpm verify:demo` OK (los 7)**; las **seis specs de la parte** (`cotizaciones-dealer-fotos`, `buscador-dealer`, `compartir-dealer-pareja`,
`cotizaciones-dealer-pareja-listado`, `catalogo-dealer`, `cotizacion-dealer-catalogo`): 126 verdes y 14 omitidos, **1 rojo** (`catalogo-dealer`, «archivar la saca de Activas…», `movil`), que **no se reprodujo**: solo, en los dos proyectos, y con el
spec entero (38/38), pasó; y **la suite completa `pnpm test:e2e` desde la base reseteada, 535 verdes y 38 omitidos en 22,6 min, 0 rojos** (el caso anterior incluido). El recorrido con capturas a 1280 y 390 px (la tarjeta y el drawer de una pareja con
portada y sin fotos, la imagen **descargada** de «Las dos», el buscador) no encontró nada que corregir; la imagen de Compartir **no lleva** ni el VIN, ni el dealer, ni el precio sugerido (ni foto alguna: ninguna plantilla las usa).

### D5 · Precio nuevo y precio usado _(2026-11-06)_

**Pedido** (el usuario, 2026-11-06): la ficha tiene «Precio nuevo» y «Precio usado» en USD en vez del único `dealer_price_usd`; cualquiera
puede faltar, pero el formulario exige al menos uno si se carga fecha. En el cotizador, al vincular una ficha con los dos precios el asesor
elige Nuevo o Usado y ese precio precarga «Precio del dealer»; con uno solo entra ese sin preguntar; sin precio, nada. La cotización recuerda
la condición, igual para las dos versiones de la pareja, y respeta la regla de China (elegir pisa el precio; al editar, lo derivado no se
recalcula solo). Lo dispara «PRECIOS DEALER USA.xlsx» (la parte que sigue, `PLAN.md`): por modelo, «Precio nuevo (USD)» y «Precio usado
(USD)»; 70 modelos: 54 con sólo nuevo, 16 con los dos, ninguno con sólo usado.

**Decisiones** (las tres primeras con el visto bueno del usuario):

1. **El `dealer_price_usd` de hoy pasa a `dealer_price_new_usd`.** 0 fichas en la base local y 0 en producción (dealer no está desplegado);
   el precio único de un dealer es su precio de lista. **La columna vieja se queda** (migración aditiva), sin lector ni escritor y con un
   `COMMENT` de obsoleta; se borra en una migración aparte antes de desplegar la tanda (`PLAN.md`).
2. **`dealer_price_at` sigue siendo una sola fecha** para los dos precios: hay fecha si y sólo si hay algún precio, y se pone en hoy al
   cambiar cualquiera de los dos (se puede corregir a mano, como antes).
3. **La condición vive en `quotes.constants_snapshot.dealer_price_condition`** (`'new' | 'used'`; sin la clave = sin condición), no en una
   columna. Es un dato de presentación sin integridad referencial, como `vehicle_type`, `policy_manual` o `hybrid_export_removed`, y el
   snapshot **ya es columna compartida de la pareja**: las dos versiones la llevan igual por construcción (`dealerPairRows` usa los mismos
   `links`) y el trigger diferido lo confirma. Por eso **el §0, hecho 10, no aplica**: ni `quotes_check_dealer_pair` ni
   `update_dealer_quote_pair` se redefinen, ni hay entrada nueva en `DELIBERATE_QUOTE_ALTERS`. Una columna haría falta sólo para filtrar
   o indexar por condición, y nadie lo pidió. Una cotización anterior no tiene la clave: abre sin condición y no rompe.
4. **Desvincular borra la condición** (dice cuál de los precios de la ficha se usó; sin ficha no hay cuál). Título, precio y tipo se quedan.
   El servidor la escribe sólo si hay `dealer_vehicle_id` (`dealerQuoteRow`), y `dealerPrefillFromParams` sólo la acepta con una ficha.
5. **Editar a mano «Precio del dealer» no borra la condición** (apaga el punto «sugerido», como siempre).
6. **Dónde se ve la condición: en el cotizador** (alta, «Cotizar de nuevo» y `/editar`). La tarjeta, Compartir, la tasación y el drawer de la
   cotización no cambian: ninguno leía el precio de la ficha.

**Datos** (`20261105136000_dealer_precio_nuevo_usado.sql`, un `BEGIN … COMMIT`):

- `dealer_price_new_usd` y `dealer_price_used_usd` (`numeric(14,2)`, `NULL` o `> 0` cada una).
- El relleno, **antes** de redefinir el trigger: el viejo dispara sólo con `UPDATE OF dealer_price_usd, dealer_price_at`, así que copiar no
  mueve ninguna fecha. Es idempotente.
- `dealer_vehicles_price_at_chk` pasa a «fecha si y sólo si hay algún precio».
- `dealer_vehicles_price_date()` y su trigger, con los dos precios.
- `search_dealer_vehicles` recreada con **la misma firma** (`DROP` + `CREATE`: el tipo de retorno no cambia con `OR REPLACE`). Devuelve los
  dos precios donde devolvía uno, y el cuerpo es el de `20261105135000` salvo esas líneas: **ni la paginación ni la búsqueda cambian**.
- `ANALYZE` de las dos columnas.

La red:

- la sonda y `dealer-catalog.sql-parity.test.ts` cubren la fecha con los dos precios, los cuatro casos `≤ 0` y que la RPC devuelve los dos;
- los tres CHECK de precio están en el manifest, fijados contra su definición deparseada (el espejo de `invalidDealerPayload`);
- un describe propio lee el texto de la migración: aditiva (sin `DROP COLUMN`, sin `public.quotes`, sin políticas), los `REVOKE`/`GRANT`
  con la firma completa, y el diff del cuerpo de la RPC contra `20261105135000`.

**Medición del relleno** (`scripts/medicion-relleno-precio-dealer.sql`, `escala.md` §3.5): el script vuelve, dentro de su `BEGIN …
ROLLBACK`, al estado de antes de la migración, siembra 50.000 fichas (~70 % con precio) y repite los pasos de la migración tal cual:

- **34.890 copiadas en 3,7 s**, con un lock de la tabla mientras dura (en producción son 0 filas);
- 0 fechas movidas y 0 filas en `audit_logs`;
- la segunda pasada actualiza 0 filas;
- la lista sigue en Index Scan sobre `idx_dealer_vehicles_active_order`: 12 fichas leídas para 12 devueltas.

`medicion-catalogo-dealer.sql` a 50.000, con las columnas nuevas: la búsqueda sigue en Bitmap sobre el GIN sin Seq Scan, y la página de 12
pesa 5,7 KB (D2: ~6 KB).

**Pantallas.**

- _La ficha_:
  - el modal pide «Precio nuevo (USD)», «Precio usado (USD)» y «Visto el» (una fecha para los dos);
  - la tarjeta, el Resumen del drawer y el selector del cotizador muestran los dos con su fecha (`DealerPriceSummary`, un componente para
    los cuatro lugares, con el texto en `--color-copper-ink`);
  - con los dos precios, «Cotizar» se vuelve «Cotizar a precio nuevo» y «Cotizar a precio usado» (`QuoteButton` gana `label`), y la URL
    lleva `dealer_price` y `dealer_price_condition`.
- _El cotizador_:
  - un clic en la tarjeta de una ficha con los dos precios **abre el detalle** en vez de elegir, y el detalle ofrece «Elegir nuevo · US$ X» y
    «Elegir usado · US$ Y»; con uno o ninguno se elige como siempre;
  - bajo «Precio del dealer», con la ficha vinculada y sus dos precios, un control **Nuevo / Usado** muestra la condición guardada al
    reabrir (ninguna marcada en una cotización anterior). Cambiarla pisa el precio con el de la ficha y lo deja «sugerido», también al
    editar: es una elección del asesor, como volver a elegir;
  - sin los dos precios, un texto dice «Precio nuevo/usado de la ficha»;
  - el punto y el rótulo «Sugerido por la ficha» nombran la condición.
- Las reglas viven en funciones puras con test:
  - `catalogo/lib/dealer-prices.ts`: `dealerPriceOptions`, `dealerPriceFor` (sin precios, ninguno; con uno, ese; con los dos, el pedido o
    ninguno: la pantalla no elige por el asesor) e `isDealerPriceCondition`;
  - `dealerVehicleSelection` (con `condition`), `dealerPriceConditionChange`, `dealerVehicleUnlink`;
  - `storedDealerPriceCondition`, y la ida y vuelta de `dealer-prefill.ts`.

**Lo que no se tocó**:

- la tarjeta y el texto de Compartir (no leen la ficha), y el buscador global (copia sólo lo que muestra; la RPC devuelve los dos precios y
  no salen del servidor: `buscador-dealer.spec.ts` lo busca en la red, con los nombres de las columnas);
- la paginación y la búsqueda del catálogo;
- la columna vieja.

_Verificado_ (2026-11-06, sobre `supabase db reset` limpio con la CLI instalada; `gen:types` y `gen:sql-snapshot` regenerados; los seis tests de posición, +1):

- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings, y **`pnpm test` con 8.187 verdes**;
- `rbac-smoke --check` idéntico al baseline y **`pnpm verify:demo` OK (los 7)**;
- las cinco specs tocadas: 131 verdes y 6 omitidos;
- **la suite completa `pnpm test:e2e`: 628 verdes, 40 omitidos, 0 rojos (29,1 min)**, con `cotizacion-compra-directa` y
  `cotizaciones-dealer-fotos` adentro.

Detalle en [`DECISIONES.md`](DECISIONES.md), 2026-11-06.

### D6 · Filtros de ficha _(2026-11-06)_

**Pedido** (el usuario, 2026-11-06): el panel de `/vehiculos?origen=dealer` filtra, además de Estado y Tipo, por los campos de la ficha:
marca y modelo (varios), año, millas y precio (rangos), «con precio nuevo / con precio usado», dealer, ubicación y color (varios). Todo en
el servidor, dentro de la lista por cursor. **Decidido por el usuario:** los valores de texto se filtran **tal cual están escritos** (sin
normalizar mayúsculas ni columnas derivadas; las opciones sólo recortan espacios y descartan vacíos), y **sólo `/vehiculos`**: el drawer
de elegir del cotizador y el buscador global no mandan los parámetros nuevos, y su resultado y su plan no cambian.

**Decisiones:**

1. **La RPC** (`20261105138000_dealer_filtros_ficha.sql`): los doce parámetros nuevos al final, todos `DEFAULT NULL` (`p_brands`,
   `p_models`, `p_dealers`, `p_locations`, `p_colors` como `text[]`; `p_year_min/max` y `p_mileage_min/max` `integer`; `p_price_min/max`
   `numeric`; `p_price_condition` `new | used`). `DROP` de la de seis + `CREATE`; las mismas dos ramas, `INVOKER`, `force_custom_plan`.
   Guardas `22023`: un rango invertido, millas o precio negativos, una condición fuera de `new | used`, un valor vacío en un array. Con todo
   `NULL` (o los arrays vacíos) el resultado **y el plan** son los de hoy (sección FN de la medición).
   - **Un valor va por igualdad y varios por `= ANY`**: en Postgres 17 un `col = ANY('{x}')` de un elemento no usa el orden de un índice
     `(col, created_at DESC, id DESC)` (medido con `EXPLAIN`: cae al índice de orden + filtro); la igualdad sí. Cada array se parte en
     `DECLARE` (`v_brand` / `v_brands`).
2. **Los índices**, sin uno por combinación (son nueve filtros combinables):
   - **texto**: un par parcial `(col, created_at DESC, id DESC)` por columna. Un valor, común o raro, lee lo que devuelve;
   - **año y millas**: un par parcial `(col)`. Un rango raro va por el índice + top-N; uno común, por el orden + filtro;
   - **precio**: dos índices de **expresión** `((col)::double precision)`, **no** parciales. Con RLS (aunque la política sea `USING (true)`)
     Postgres usa las estadísticas de una columna sólo con un operador _leakproof_, y los de `numeric` no lo son. Comparado como `numeric`, un
     rango común leía 20.166 fichas por un BitmapOr (estimaba 1) y uno raro 8.462 por el orden (estimaba 16.272). Y el planificador ignora las
     estadísticas de la expresión de un índice **parcial**: el primer intento con un par activas/archivadas volvió a estimar a ciegas. La RPC
     compara el precio en `double precision`, que para `numeric(14,2)` da exactamente lo mismo (la sonda lo prueba con bordes y decimales);
   - **el límite, medido y dicho**: con **varios valores** o con un **rango que cae en ~0,2–1,5 % de las fichas** ningún índice da el
     orden. El planificador prefiere entonces el orden + filtro, porque supone el heap en caché, y lee hasta ~2.500 fichas a 50.000 (1,3 ms).
     Un `random_page_cost` más bajo no lo cambia (medido).
3. **El precio**: sin condición, el rango se cumple si **cualquiera** de los dos precios cae adentro («hay una forma de comprarlo en ese
   rango»); con «con precio nuevo», sólo el nuevo y la ficha tiene que tenerlo; con «usado», lo mismo con el usado. Sin precio nunca entra
   en un rango; los bordes entran. El rótulo del rango lo dice («Precio (nuevo o usado)» / «Precio nuevo» / «Precio usado»). Lo fija
   `dealerPriceMatches` (`catalogo/lib/dealer-filters.ts`, con test) y la sonda corre los mismos 13 casos contra la RPC.
4. **Las facetas**: `dealer_filter_facets()` (INVOKER), una fila con los valores distintos de cada columna de **todas** las fichas, por saltos
   sobre los dos índices de texto. **No dependen del estado ni de los otros filtros**: toda opción existe en alguna ficha, una selección no
   pierde su opción ni su chip al cambiar de estado, y la llamada no cambia con la URL. **Los modelos van todos** (con buscador), no acotados a
   la marca: acotarlos pediría otro par de índices `(brand, model)`, facetas que dependen de la URL y modelos «huérfanos» al sacar una marca.
   Marca + modelo es AND: Toyota + Civic da el vacío con «Quitar filtros». `getDealerFilterOptions` (`catalogo/queries/dealer-filter-options.ts`)
   recorta, descarta vacíos, quita repetidos y ordena en español (`cleanFacetValues`); **no** junta mayúsculas.
5. **Los params**: reusa `estado`, `tipo`, `marca`, `anio_min`, `anio_max`; nuevos `modelo`, `millas_min`, `millas_max`, `precio_min`,
   `precio_max`, `con_precio` (`new | used`; **no** `condicion`, que en China es la condición del vehículo), `dealer`, `ubicacion`, `color`.
   Los multi viajan en CSV y una ubicación lleva coma («Houston, TX»): el `value` de cada opción lleva la coma como `%2C` y el `%` como
   `%25` (`encodeDealerFilterValue`), el `label` el texto tal cual.

**Estados no felices:**

- `parseDealerFilters` (`catalog-filters.ts`, con test) descarta lo inválido antes de la RPC: año entero 1900–2100, millas entero ≥ 0, precio
  finito ≥ 0, `con_precio` de la lista; un valor de texto **sólo si es una opción** de las facetas. **Un rango invertido se da vuelta**
  («2020 – 2015» es 2015–2020; la RPC igual lo rechazaría con `22023`).
- **Facetas caídas**: `console.error`, el panel sale sin marca, modelo, dealer, ubicación ni color, y esos filtros **no se aplican** (sin
  opción no hay chip: sería un filtro invisible). Nunca se toma por «no hay».
- **Vacío con filtros** (cualquiera menos el estado, el tipo incluido): «Ninguna ficha con esos filtros», con una descripción por estado; con
  búsqueda, «Sin resultados» + «… con los filtros puestos». **Un solo «Quitar filtros»** (reemplaza el «Quitar filtro» del tipo): borra todos
  los params de filtro menos `estado` y `q` (`DEALER_CLEARABLE_FILTER_PARAMS`). El estado solo ya tiene su vacío sin botón.
- 1–2 letras con filtros: igual que hoy (no consulta). Error de la RPC: igual que hoy («Reintentar»).

**La lista**: `useDealerVehicleList` y `fetchDealerVehiclesPage` ganan `filters` opcional. La clave de la consulta incluye los filtros como
texto en un orden fijo (`dealerFiltersKey`): cambiar cualquiera vuelve a la primera página, y un objeto **nuevo con los mismos valores**
(cada render del servidor baja uno, p. ej. al abrir el drawer con `?dvid=`) no vuelve a pedir ni pierde lo cargado con «Cargar más». Sólo
viajan los parámetros con valor (`dealerFiltersToRpcArgs`): sin filtros el pedido es el de siempre. Se sigue pidiendo 12 + 1, sin `count`.

**La red** (`test/sql-parity`):

- la sonda siembra valores propios: tres raras (una archivada con un color que sólo tiene ella), la más vieja de todas con una marca y un
  color propios, y las ocho fichas de la paridad del precio;
- pagina **entero** cada uno de 36 filtros (solos, varios, combinados con tipo, estado y búsqueda) y lo compara con el conteo de la tabla. Los
  conteos de la siembra se calculan aparte en el test, desde la misma fórmula;
- prueba las guardas, `anon` (42501), el bloqueado (lee), las facetas (los `DISTINCT` de la tabla, la más vieja, la sólo archivada, la coma)
  y los 16 índices;
- `dealer-catalog.sql-parity.test.ts` además lee el cuerpo: cada predicado en las cuatro consultas después del tipo, el reparto un valor / varios,
  el precio en `double precision`, y un diff del cuerpo contra `20261105136000` (sólo cambia la línea del sexto argumento, que ahora sigue con
  una coma).

**La medición** (`scripts/medicion-catalogo-dealer.sql`, secciones FN, FI, FC, FS, FB, FA, FF, FR, FM, FG, FX; 50.000 fichas con una
siembra nueva: 40 marcas con Zipf, de 3 a 12 modelos por marca, ~300 dealers, 61 ubicaciones, 14 colores, años, millas y precios con cola,
nulos en cada columna, y valores raros y «sólo de las tres más viejas»), **antes** (sin la migración) y **después**, como `authenticated`:

- una marca de 3 fichas: de un **Seq Scan de 50.000** a **3 leídas** (18 buffers);
- un modelo, un dealer o un color raros: de **44.940** (o un Seq Scan) a **3**;
- millas raras: de 5.960 a 124; un precio raro: de 4.769 a 104;
- una marca común en una página profunda: de 94 a 12;
- la lista sin filtros: el mismo plan, 12 leídas y 63 buffers;
- las facetas: 1.419 entradas leídas para 713 valores, 11 KB; la forma de China perdía la marca y el color de las fichas más viejas. Los
  números finos están en `DECISIONES.md`.

**Lo que no se tocó**: el drawer del cotizador y el buscador global (no pasan filtros); la búsqueda por término; las columnas (nada derivado).

**Observación**, sin normalizar como se pidió: las facetas muestran por separado valores que sólo difieren en mayúsculas («TOYOTA» /
«Toyota»). Y el importador (`dealer-import.ts`, `cleanText`) colapsa los espacios internos, mientras que el modal sólo recorta los costados:
«Mercedes Benz» y «Mercedes Benz» pueden convivir.

_Verificado_ (2026-11-06, sobre `supabase db reset` limpio; `gen:types` y `gen:sql-snapshot` regenerados; los seis tests de posición, +1):

- `pnpm typecheck` y `pnpm run lint` en 0, y `pnpm test` con 8.448 verdes;
- los tres specs (`catalogo-dealer`, `buscador-dealer`, `cotizacion-dealer-catalogo`), `chromium` y `movil`: 117 verdes y 0 rojos.

Detalle en [`DECISIONES.md`](DECISIONES.md), 2026-11-06.

---

## 12. Preguntas para el usuario

**Respondidas por el usuario el 2026-11-04.** El diseño de arriba ya las incorpora.

- **P1 · ¿Las fichas dealer salen en la vitrina pública del sitio?** **Respuesta: no** (se queda la recomendación). No son inventario propio (el dealer
  las vende cuando quiere), no tienen un precio público calculado, y sumarlas es una vista `web.vehiculos_dealer` más una rama en
  `set_vehicle_showcase` y su lugar en la unión `web.vehiculos`. Se puede agregar después sin tocar nada de esto.
- **P2 · ¿Quién crea, edita y archiva fichas?** **Respuesta: sólo dueño y admin, como el catálogo China.** No se crea `vehicles.dealer.write` para el
  asesor: se usa exactamente el mismo mecanismo que hoy protege la escritura de `catalog_vehicles` y sus imágenes (RLS por rol, el bucket y
  `requireRole('admin','owner')`). Como ese mecanismo es un **rol** y no una clave, no hay clave que conceder. El asesor lee y vincula una ficha a su
  cotización (`quotes.dealer_vehicle_id` y `update_dealer_quote_pair` siguen funcionando para él), pero no la crea ni la edita. (La recomendación
  original era una clave nueva concedida también al asesor; se descartó.)
- **P3 · El precio sugerido envejece: ¿se avisa cuando es viejo?** **Respuesta: sólo «al dd/mm/aaaa» junto al precio**, sin aviso ni bloqueo por antigüedad
  (se queda la recomendación). Un precio de hace tres semanas no es un error: es una referencia, y el asesor lo ve con su fecha.
