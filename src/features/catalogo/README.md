# Feature: `catalogo`

## Propósito

Los orígenes `china`, `oficina` y `dealer` de `/vehiculos` (`?origen=`): el
**catálogo Oficina** son vehículos que ya están físicamente en la oficina,
listos para vender en plaza (foto, precio, disponibilidad, ubicación); China son
vehículos por importar; **Dealer** son las fichas de autos de dealers de EEUU
para cotizar la Compra dealer USA. El cuarto origen, `usa` (default), es
`features/vehiculos` — no vive acá, ver su propio README.

Esta feature aporta tres de los cuatro orígenes de `/vehiculos`, conmutados por
`?origen=`:

| `?origen=` | Qué es                                  | Tabla              | Dónde vive el código                                   |
| ---------- | --------------------------------------- | ------------------ | ------------------------------------------------------ |
| `oficina`  | Vehículos en plaza, listos para vender  | `office_vehicles`  | **esta feature**                                       |
| `dealer`   | Fichas de autos de dealers de EEUU (D2) | `dealer_vehicles`  | **esta feature**                                       |
| `china`    | Vehículos por importar desde China      | `catalog_vehicles` | `features/cotizaciones/china` (reutilizado, no movido) |

El nav lateral ya apuntaba a los dos primeros (`src/lib/layout/nav.ts`) desde
antes de que la ruta existiera: los enlaces daban 404 hasta esta feature.

**Qué NO es**: el inventario de importación. Eso es `public.vehicles`
(`features/vehiculos`), que gira alrededor de la subasta de Copart —`lot` es
NOT NULL— y de la logística. Un auto de oficina no tiene lote de subasta, por
eso `office_vehicles` es una tabla propia. El puente es opcional:
`office_vehicles.source_vehicle_id` enlaza al vehículo importado del que salió
la publicación, o queda NULL si se compró en plaza.

## Estructura de carpetas

```
features/catalogo/
├── actions/
│   ├── office-actions.ts              # 'use server' — CRUD + syncOfficeImages + refcount
│   ├── dealer-vehicles.ts             # 'use server' — fichas dealer: alta, edición, archivar, borrar, fotos por diff
│   └── publish-actions.ts             # 'use server' — vitrina web (is_public/destacado/override) por la RPC set_vehicle_showcase
├── queries/
│   ├── office-vehicles.ts             # 'server-only' — listado paginado y fichas
│   ├── catalog-categories.ts          # 'server-only' — categorías para el tab China
│   ├── dealer-vehicles.ts             # 'server-only' — una ficha por id (el `?dvid=` del drawer)
│   ├── dealer-vehicles.client.ts      # browser — una página de la lista por `search_dealer_vehicles` (cursor)
│   ├── dealer-vehicle-images.client.ts# browser — subida comprimida al bucket `dealer`
│   ├── office-vehicle-images.client.ts# browser — fotos + subida comprimida
│   └── office-vehicle-edit.client.ts  # browser — ficha completa al abrir el editor
├── lib/
│   ├── catalog-filters.ts             # FilterGroupDef declarativos: uno por origen (FilterShell)
│   ├── dealer-vehicle-limits.ts       # las cotas del catálogo dealer, en UN solo punto (paridad con el SQL)
│   ├── dealer-list.ts                 # lógica pura de «Cargar más»: qué pedir, cómo sumar, el tope de dibujo
│   ├── dealer-vehicle-draft.ts        # borrador del formulario ⇄ payload + validación (espeja los CHECK)
│   ├── dealer-prices.ts               # los dos precios (nuevo/usado): qué opciones hay y cuál entra al cotizador (D5)
│   ├── dealer-delete-message.ts       # el mensaje del borrado bloqueado por cotizaciones
│   ├── dealer-images.ts               # bucket `dealer` + naming por hash
│   ├── office-images.ts               # bucket `office` + naming por hash
│   ├── office-vehicle-draft.ts        # draft del formulario ⇄ payload
│   ├── web-visibility.ts              # espejo puro del WHERE de las vistas de `web`
│   └── quote-links.ts                 # chinaQuoteHref / officeQuoteHref / dealerQuoteHref → /cotizaciones/nuevo
├── components/
│   ├── catalogo-tabs.tsx              # conmutador USA / China / Oficina / Dealer (enlaces `?origen=`)
│   ├── dealer-catalog-client.tsx      # tab Dealer: lista con cursor, drawer por `?dvid=`, editor
│   ├── dealer-vehicle-card.tsx        # card del grid dealer
│   ├── dealer-price-summary.tsx       # «Nuevo US$ X · Usado US$ Y · al dd/mm/aaaa» (tarjeta, Resumen y el cotizador)
│   ├── dealer-quick-drawer/           # drawer de detalle (Resumen · Fotos · Cotizaciones) con Editar / Archivar / Borrar
│   ├── dealer-vehicle-modal.tsx       # editor de la ficha con las cuatro capas contra huérfanos
│   ├── office-catalog-client.tsx      # grid + drawer de detalle + editor + borrado
│   ├── office-vehicle-card.tsx        # card del grid
│   ├── office-quick-drawer/           # drawer de detalle (Resumen · Fotos), mismo esqueleto que vehiculos
│   ├── office-vehicle-modal.tsx       # editor CRUD con commit diferido
│   ├── china-catalog-client.tsx       # tab China: fetcher + drawer + editor de cotizaciones
│   └── china-quick-drawer/            # drawer de detalle (Resumen · Fotos)
└── types.ts
```

## Flujo de datos

Una sola ruta, `src/app/(dashboard)/vehiculos/page.tsx` (compartida con
`features/vehiculos`, el origen `usa`), Server Component delgado
(`dynamic = 'force-dynamic'`): `requireProfile()` + `getPerspective()` para
derivar `canManage`, `isQuotingReady()` (de `cotizaciones/queries/new-quote`)
para `quoteReady`, lee `?origen=`, `?q=`, `?estado=`, `?categoria=` y
`?page=`, y baja todo por props. No consulta Supabase directamente.

El vehículo abierto en el drawer de detalle vive en la URL —`?cvid=`/`?ctab=`
en China, `?ovid=`/`?otab=` en Oficina—, mismo patrón que `?vehiculo=`/`?vtab=`
en `vehiculos`: recargar, volver del menú o compartir el enlace reabre el
mismo detalle en el mismo tab.

El panel de filtros de ambos orígenes es `FilterShell` (`@/components/ui/filters`,
compartido con vehículos/leads/cotizaciones) — cada origen le pasa su propia
config declarativa desde `lib/catalog-filters.ts`
(`buildOfficeFilterGroups`/`buildChinaFilterGroups`), sin condicionales de
origen dentro del componente. `storageKey` varía por origen
(`catalogo-china`/`catalogo-oficina`) para que el filtro recordado de uno no
se cuele en el otro (`useFilterMemory` namespacea por esa clave).

- **Oficina** — `getOfficeVehicles({ q, status, page, includeInactive })` resuelve
  la página en el servidor (`count: 'exact'` + `.range()`), con la portada en el
  mismo viaje (`.limit(1, { referencedTable: 'office_vehicle_images' })`, sin
  N+1). `includeInactive` va atado a `canManage`: admin/owner ven también las
  fichas despublicadas. `OfficeCatalogClient` recibe las filas ya resueltas y
  solo pide al browser lo que es on-demand: las fotos al abrir el detalle y la
  ficha completa al abrir el editor. El campo `estado` de `FilterShell` es de
  un solo valor (radio), igual capacidad que tenía antes con `FilterBar`.
- **China** — la lista la pide el browser con `fetchCatalogVehicles`, el fetcher
  paginado que ya existe en `features/cotizaciones/china`. Reescribirlo como
  query `server-only` solo para esta página sería duplicarlo. `categoryId`
  llega a `ChinaCatalogClient` como prop derivada de `?categoria=` (antes era
  estado local del componente); el filtro de categoría vive ahora en el panel
  de `FilterShell` en vez de en pills siempre visibles arriba de la grilla.

Mutar: las actions hacen `revalidatePath('/vehiculos')` y el cliente
`router.refresh()` tras el `toast`.

### Vitrina web (`is_public`, `public_highlight`, `public_price_usd`)

Publicar una ficha en `elimportadordevehiculos.com` es un **tab propio**
(«Vitrina», `PublishToWebPanel` de `@/components/ui/publish-to-web`), no un
campo del editor: el editor guarda ~30 campos de una vez, así que con
`is_public` adentro corregir un kilometraje mandaría el vehículo a internet de
rebote.

**Quién publica: la clave `vehicles.showcase.write`, no `canManage`.** Las
tablas `catalog_vehicles` y `office_vehicles` son `FOR ALL` de admin/owner y esa
RLS **no se tocó**; `actions/publish-actions.ts` escribe por la RPC
`set_vehicle_showcase`, que valida la clave real y toca sólo las columnas de
vitrina (`is_public`, `public_highlight` y, en China, `public_price_usd` /
`public_price_note`). Por eso tiene su **propio flag**, `canPublish`, que viaja
aparte de `canManage` por `ChinaCatalogClient`/`OfficeCatalogClient` →
`*QuickDrawer` → `*QuickDrawerBody` y por `*VehicleTabs`: `canManage` sigue
habilitando editar la ficha, la compra China, el FOB y la ficha técnica;
`canPublish` sólo la pestaña Vitrina. Quien no lo pasa —el cotizador, que monta
`OfficeQuickDrawerBody` y el drawer de China— no la muestra. Lo calculan las
páginas con `getEffectivePermissions()` (perspectiva aplicada), así que el
drawer del listado y la ficha completa se comportan igual. Un asesor puede
publicar y no editar: la RPC es la única puerta.

La RPC rechaza un vehículo en la papelera con un mensaje que dice restaurarlo
(el `UPDATE` ya no devuelve cero filas mudas), y el recálculo del precio público
(`recalculate{China,Office}VehiclePublicPrice`) cae a `apply_vehicle_public_price`
cuando la RLS no deja escribir con el cliente del usuario, en vez de dejar el
precio viejo. No cambian `web_settings.show_*` ni la marca «vitrina» de las fases.

`lib/web-visibility.ts` espeja el `WHERE` de las dos vistas y es lo que
contesta «si publico esto, ¿se va a ver?»:

| Origen  | La vista además exige                                             |
| ------- | ----------------------------------------------------------------- |
| China   | `is_active`, la **categoría** activa, y `web_settings.show_china` |
| Oficina | `is_active`, `status = 'available'`, y `web_settings.show_office` |

De ahí que el badge del listado tenga **tres** estados y no dos: «En la web»,
«No se ve» (marcado público pero algo lo bloquea) y «Fuera de la web». Un
vehículo vendido o reservado sale del sitio **solo**, sin que nadie
despublique nada.

La asimetría de los `DEFAULT` es real y la UI la dice en vez de esconderla:
`catalog_vehicles.is_public` nace en `false` (China se publica de a uno) y
`office_vehicles.is_public` en `true` (Oficina nace dentro de la vitrina).

**Oficina no tiene override de precio** porque no tiene columna: su precio
público **es** `price_usd`, el mismo que edita el editor de precio del tab
Resumen. China sí lo tiene (`public_price_usd`/`public_price_note`), y el copy
dice lo que decidió `docs/precio-publico.md` §3 — es un override de la **base**
del cálculo futuro, no un precio paralelo.

⚠️ `is_active` **no** es «publicado»: es si la ficha se ofrece al cotizar. La
ficha decía «Publicado / Sin publicar» sobre esa columna y ahora dice «Activo
en el catálogo / Inactivo».

### Campos internos

`note` (observaciones) y `min_price_usd` (piso de negociación) **nunca** salen
en una lectura del catálogo: la ficha se abre delante del cliente. La regla la
sostiene el **tipo**, no la disciplina — `OfficeVehicleCard` deriva de
`Omit<OfficeVehicle, 'note' | 'min_price_usd'>`, así que cambiar el `SELECT` a
`*` y leer esos campos no compila. La única lectura que los trae es
`fetchOfficeVehicleForEdit`, on-demand al pulsar Editar.

⚠️ Es ocultamiento en la app, **no** un límite de seguridad: la política
`"office_vehicles: leer autenticado"` es `USING (true)`, así que cualquier
usuario autenticado puede leer esas columnas llamando a PostgREST directamente.
Es el mismo modelo que ya rige `vehicles` y `catalog_vehicles` en este repo
(usuario interno autenticado = confiable; `is_blocked` es la barrera real).
Cerrarlo de verdad sería trabajo de RLS —una vista sin esas columnas para quien
no sea admin/owner—, no de las queries.

### Imágenes y huérfanos

Bucket **`office`**: público, 5 MB, solo `webp/jpeg/png`. Público porque son
fotos de venta que se mandan por WhatsApp y pasan por el editor Konva de
`share`; una signed URL de 1 h se rompe al reabrir el mensaje al día siguiente.
Sin HEIC a propósito: se sirven en un `<img>` y Chrome no lo muestra.

Los objetos se nombran por **hash de contenido** (`@/lib/images/uploads`), así
que dos vehículos con la misma foto comparten objeto. Las cuatro capas que
evitan huérfanos, todas activas aquí:

1. **Commit diferido** — los `File` viven en el estado de `OfficeVehicleModal` y
   solo se suben al pulsar Guardar. Cancelar el formulario no deja **nada** en
   Storage; por eso no hace falta ni TTL ni un job de barrido.
2. **Compresión previa** — `compressImage` (WebP, 1280 px de lado mayor,
   calidad 0.72) deja una foto de celular en ~150 KB. Si el navegador no sabe
   decodificar el archivo (HEIC en Chrome), lanza con mensaje legible y no sube
   nada.
3. **Refcount al reemplazar/quitar** — `syncOfficeImages` borra del bucket solo
   los objetos que ya no referencia ninguna fila. Obligatorio con naming por
   hash. **Quién cuenta es la BD** desde `20260918160000`:
   `cleanupOrphanOfficeObjects` llama a `storage_object_refcount('office',
path)` en vez de contar con un `.eq('url', …)` propio — el mismo mapa que usa
   la purga de la papelera, y la única forma de que el conteo no dependa de
   que la policy de lectura de `office_vehicle_images` siga abierta
   (`docs/papelera-vehiculos.md` §4).
4. **Cascada al borrar** — para la papelera esto se mudó a la purga, que
   encola las rutas en `storage_gc_queue` dentro de la misma transacción que
   borra las filas (§4.1). `deleteOfficeVehicle` como borrado duro ya no
   existe: «Eliminar» manda a la papelera, y **mandar a la papelera no toca
   Storage** — restaurar tiene que devolver las fotos.

## Storage: los 8 buckets del repo (auditoría 2026-09-17)

Referencia cruzada, no propia de esta feature: documentada acá porque
`office` es el bucket que implementa las cuatro capas contra huérfanos (arriba)
y porque CLAUDE.md ya apunta a este README como ejemplo del patrón completo.
Cubre TODOS los caminos de subida del repo, auditados de punta a punta contra
un `grep` exhaustivo de `.storage.from(...).upload(...)` en `src/` (no hay
ninguno fuera de los 6 archivos de abajo).

| Camino (`upload()`)                                                                                                                                           | Bucket             | Foto / Documento | ¿Comprime?                                                                      | `contentType`                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `@/lib/supabase/avatar#uploadAvatar` (vía `resizeToWebp`)                                                                                                     | `avatars`          | Foto             | Sí — pipeline propio, mismo decode/canvas que `compressImage`, recorte cuadrado | `'image/webp'` fijo                                                                             |
| `cotizaciones/lib/catalog-images.ts` → `@/lib/images/uploads#uploadImageByHash` (llamado desde `cotizaciones/china/queries/catalog-vehicle-images.client.ts`) | `catalog`          | Foto             | Sí (`compressImage`)                                                            | condicional `file.type` (siempre presente: sale de `compressImage`)                             |
| `catalogo/lib/office-images.ts` → `uploadImageByHash` (`office-vehicle-images.client.ts`, esta feature)                                                       | `office`           | Foto             | Sí                                                                              | condicional `file.type`                                                                         |
| `configuracion/lib/web-article-cover-images.ts` → `uploadImageByHash` (`web-article-cover.client.ts`, portada + imágenes del cuerpo de guías)                 | `web-articles`     | Foto             | Sí                                                                              | condicional `file.type`                                                                         |
| `configuracion/lib/web-testimonial-photo-images.ts` → `uploadImageByHash` (`web-testimonial-photo.client.ts`)                                                 | `web-testimonials` | Foto             | Sí                                                                              | condicional `file.type`                                                                         |
| `logistica/queries/common-document-upload.client.ts#uploadDocumentObject`                                                                                     | `vehicle-files`    | Documento        | No (a propósito — comprimir destruye evidencia)                                 | condicional `file.type`, validado antes con `validateFile`                                      |
| `vehiculos/queries/vehicle-documents.client.ts#uploadVehicleDocument`                                                                                         | `vehicle-files`    | Documento        | No                                                                              | condicional `file.type`, validado antes                                                         |
| `cotizaciones/queries/quote-attachments.client.ts#uploadQuoteAttachment`                                                                                      | `quote-files`      | Documento        | No                                                                              | condicional `file.type`, validado antes (`validateFile` agregado en esta auditoría — ver abajo) |
| `catalogo/queries/catalog-vehicle-files.client.ts#uploadCatalogVehicleFile`                                                                                   | `catalog-files`    | Documento        | No                                                                              | incondicional `file.type` (seguro: `validateFile` ya garantiza no vacío)                        |

**Ningún camino de foto subía sin comprimir.** El único agujero real era
`quote-attachments.client.ts`: no validaba tipo/tamaño, así que un archivo sin
MIME reconocible por el navegador llegaba a `.upload()` sin `contentType` —
inofensivo mientras `quote-files` no tuviera `allowed_mime_types`, pero
hubiera roto el día que la tuviera. Se le agregó el mismo `validateFile`
(mismo MIME set que `vehicle-files`/`catalog-files`: PDF + JPEG/PNG/WEBP/
HEIC/HEIF) **antes** de la migración de abajo, en el mismo commit.

**`allowed_mime_types`**: `office`, `web-articles`, `web-testimonials`,
`vehicle-files` y `catalog-files` ya lo tenían. `avatars`/`catalog` (mismo
trío `webp/jpeg/png` que los otros buckets de fotos — el `png` cubre el caso
raro en que `canvas.toBlob('image/webp', …)` cae a PNG en un navegador sin
soporte de codificación WebP, documentado en `canvasToBlob`) y `quote-files`
(mismo set que `vehicle-files`/`catalog-files`) lo recibieron en
`20260917140000_storage_mime_allowlist_avatars_catalog_quote_files.sql`.
`file_size_limit` no se tocó: no es parte de esta migración.

**Gates de HEIC cerrados.** Cinco caminos de foto tenían un pre-chequeo
`file.type.startsWith('image/')` corriendo ANTES de `compressImage`/
`resizeToWebp`: avatar, `office-vehicle-modal.tsx`, `catalog-vehicle-modal.tsx`
(China), portada de guías y foto de testimonio. Un HEIC de iPhone sin
asociación de MIME en el SO (típico en Chrome/Windows sin el codec pack) llega
con `file.type === ''`, y `''.startsWith('image/')` es `false` — dos de esos
cinco caminos (office, China) descartaban el archivo **en silencio**, sin
ningún mensaje; los otros tres mostraban un genérico ("no es una imagen") en
vez del mensaje específico de HEIC que da `decodeImageFile`. Los cinco gates
ahora solo rechazan cuando el navegador informa un MIME no-imagen **con
certeza** (`file.type && !file.type.startsWith('image/')`), dejando pasar los
de tipo vacío hasta `compressImage`, que es quien de verdad sabe si puede
decodificarlos. `profile-form.tsx` también tenía un `catch {}` sin binding que
reemplazaba cualquier error de `resizeToWebp` (incluido el de HEIC) por un
mensaje genérico — pasó a `catch (err)` con `err.message` si es `Error`, igual
que ya hacían los otros cuatro caminos de foto.

**1280 px / calidad 0.72, medido de nuevo.** No hay fotos reales de vehículos
disponibles en este entorno (sin acceso a producción ni al celular del
dueño): se midió corriendo el `compressImage` **real** (código idéntico,
ejecutado en Chromium headless vía Playwright, no una aproximación) contra 4
imágenes sintéticas construidas para estresar los casos pedidos — foto de
celular grande (4032×3024 + ruido de sensor simulado), render limpio (áreas
planas), una con texto/patente legible, y una oscura (bajo tono, riesgo de
banding):

| Fuente                  | 1280/0.72 (actual) | 1440/0.78 | 1600/0.80 | 1920/0.82 |
| ----------------------- | ------------------ | --------- | --------- | --------- |
| Foto de celular (ruido) | 91 kB              | 176 kB    | 235 kB    | 379 kB    |
| Render limpio           | 5.9 kB             | 7.1 kB    | 8.5 kB    | 10.8 kB   |
| Texto/patente legible   | 12.3 kB            | 35.9 kB   | 58.5 kB   | 126.3 kB  |
| Oscura                  | 4.0 kB             | 6.0 kB    | 7.8 kB    | 17.2 kB   |

Lectura visual (inspeccionando cada salida): en las 4 fuentes, 1280/0.72 no
mostró pérdida visible frente a los tres candidatos más grandes — ni el texto
de la patente se degrada, ni la imagen oscura banding perceptible — mientras
el peso sube entre 2× y 10× según la fuente. **Con baja confianza** por ser
fuentes sintéticas (texto vectorial nítido, ruido uniforme, no el detalle real
de una foto de vehículo), la lectura es que **1280/0.72 sigue alcanzando** —
resultado válido según el propio criterio de esta tarea. Si el dueño quiere
subir el margen para el editor Konva/la vitrina pública (usos que no existían
cuando se fijó 1280/0.72), 1440/0.78 es un paso moderado (~2× peso) sin saltar
al 4× de 1920/0.82. No se tocaron `IMAGE_MAX_SIDE`/`IMAGE_QUALITY` en
`@/lib/images/compress`: es una decisión de producto, no de código, y necesita
fotos reales para confirmarse con confianza alta.

## Catálogo dealer (D1 datos · D2 pantalla · D3 cotizador · D4 fotos, Compartir y buscador · D5 precio nuevo y usado)

El catálogo de vehículos de **Compra dealer USA** (`dealer_vehicles` + `dealer_vehicle_images`, bucket público
`dealer`). Diseño y plan: [`docs/catalogo-dealer.md`](../../../docs/catalogo-dealer.md). Es una tabla propia, **no**
`catalog_vehicles` con un origen: cada lector de China tendría que filtrar. **D2 (la pantalla) y D3 (el cotizador elige y
vincula fichas: [`cotizaciones`](../cotizaciones/README.md#compra-dealer-usa-dealer)) y **D4** (las fotos llegan a la tarjeta, al
drawer y a Compartir; la pestaña Cotizaciones de la ficha; el buscador global) están hechas.**

- **Permisos (P2, respondida el 2026-11-04).** Leer, todo usuario autenticado. Crear, editar, archivar y borrar fichas y
  fotos, **sólo dueño y admin y sin bloqueo**: el mismo mecanismo que `catalog_vehicles` (`get_my_role() = ANY (admin,
owner)` en las políticas de tabla y de storage), más `NOT is_blocked` (China y Oficina también lo tienen desde
  `20261105130000_catalogo_bloqueo.sql`, 2026-11-05). **No hay clave de
  permiso nueva.** El asesor lee, elige y vincula una ficha a su cotización; no la crea ni la edita. En la pantalla,
  `canManage` sale del rol de la **perspectiva** (`getPerspective`, como China) y decide si se ven «+», Editar, Archivar
  y Borrar; las actions comprueban el rol real con `requireRole('admin','owner')` (UX: manda la RLS).
- **No es raíz de la papelera**: archivar es `is_active = false`; borrar sólo sin cotizaciones (FK `RESTRICT`). El origen
  dealer **no muestra el enlace «Papelera»**.
- **`search_dealer_vehicles`** (lista y búsqueda con cursor `(created_at, id)`, ramas activas/archivadas, piso de 3
  letras, tope `DEALER_VEHICLES_MAX_PAGE` en `lib/dealer-vehicle-limits.ts`) con sus índices medidos a 50.000 fichas
  (`scripts/medicion-catalogo-dealer.sql`, `docs/DECISIONES.md`).
- **Dos precios sugeridos, una fecha (D5, 2026-11-06).** `dealer_price_new_usd` y `dealer_price_used_usd` (USD, cada uno
  `NULL` o `> 0`; cualquiera puede faltar) con **una** `dealer_price_at`: hay fecha si y sólo si hay algún precio, y el trigger la
  pone en hoy cuando cambia cualquiera de los dos (se corrige a mano). `dealer_price_usd` se copió al nuevo
  en `20261105136000` y se borró en `20261105137000`. El formulario exige cada precio `> 0` y al menos uno si hay
  fecha (`lib/dealer-vehicle-draft.ts#invalidDealerPayload`, espejo de los tres CHECK). Las reglas de «qué precio entra» viven en
  `lib/dealer-prices.ts` (`dealerPriceOptions`, `dealerPriceFor`, `DealerPriceCondition`), que también usa el cotizador; los
  cuatro lugares que muestran los precios usan `components/dealer-price-summary.tsx` («Nuevo US$ X · Usado US$ Y · al
  dd/mm/aaaa»). Diseño y decisiones: `docs/catalogo-dealer.md` §11, D5.

### La pantalla (`/vehiculos?origen=dealer`)

- **La lista se lee desde el navegador** (`DealerCatalogClient` → `hooks/use-dealer-vehicle-list` →
  `fetchDealerVehiclesPage`), con el **mismo hook** que usa el drawer del cotizador dealer (D3): una sola forma de leer y de
  paginar. **Un pedido a Supabase por página** (la portada viaja dentro de la RPC; nada de
  conteos exactos: se pide `limit + 1` y la fila de más dice que hay otra página). Una respuesta de 12 fichas con portada
  pesa ~6 KB (`e2e/catalogo-dealer.spec.ts` exige < 30 KB y exactamente un pedido).
- **«Cargar más» por cursor**, con el `created_at` **como texto** (un `Date` pierde los microsegundos). Las cotas están en
  `lib/dealer-vehicle-limits.ts` y nada más: página de 12, tope de la RPC de 50, **tope de dibujo de 120**
  (`DEALER_VEHICLES_RENDER_CAP`), 12 fotos por ficha, piso de búsqueda de 3 letras. Llegado a 120 el botón desaparece y
  dice «Hay más fichas: afiná la búsqueda»: ni se trunca en silencio ni se dibujan miles de tarjetas. La lógica
  (`lib/dealer-list.ts`) es pura y tiene su test.
- **Tras mutar**, la lista —que ninguna revalidación alcanza porque se lee del navegador— se vuelve a pedir con un
  `refreshToken`. Las actions revalidan `/vehiculos` y el drawer (que lo lee el servidor) se actualiza solo: **no hay
  `router.refresh()`** salvo en «Reintentar» de una lectura de ficha fallida.
- **El drawer lo lee el servidor, por id** (`getDealerVehicle` en la página): `?dvid=` abre aunque la ficha esté en la
  página 40 (el `?cvid=` de China no abre fuera de la página cargada). Por eso `dvid` se escribe **sin `shallow`**; entre
  el clic y la respuesta el drawer abre en «Cargando ficha…». Un `dvid` que no existe, que fue borrado o que ni es un
  uuid muestra un aviso, se limpia de la URL y no rompe nada; una **lectura que falla** (distinto de «no existe») ofrece
  «Reintentar». Una ficha que acabo de borrar con el drawer abierto no dispara ese aviso.
- **Estados**: cargando · lista vacía **sin fichas** («Todavía no hay fichas dealer», con «Nueva ficha» para dueño/admin;
  «No hay fichas archivadas» en ese filtro) **y sin resultados** («Ninguna ficha dealer coincide con …»: distinto a
  propósito) · 1–2 letras («Escribí al menos 3 letras», sin consultar) · error de carga con «Reintentar» · «Cargar más»
  que falla (reintenta sin perder lo ya cargado).
- **Filtros**: el estado (Activas · Archivadas · Todas, el `p_status` de la RPC), el **tipo** (Moto · Auto Gasolina · USA →
  Chile · Híbrido / Eléctrico, selección única, `?tipo=`, el `p_type` desde `20261105135000`) y, desde D6 (`20261105138000`), los
  **filtros de ficha**: marca y modelo (varios, `marca`/`modelo`), año (`anio_min`/`anio_max`), millas (`millas_min`/`millas_max`), precio
  (`precio_min`/`precio_max`), «con precio nuevo / usado» (`con_precio=new|used`), dealer, ubicación y color (varios,
  `dealer`/`ubicacion`/`color`).
  - **Todos se resuelven en el servidor**, dentro de cada rama de la consulta por cursor (filtrarlos en el cliente sobre una lista ya
    paginada escondería fichas sin avisar), y los sostienen pares de índices parciales (más los dos de expresión del precio).
  - **Validación**: `asDealerType` valida el tipo; `parseDealerFilters` (`lib/catalog-filters.ts`) el resto. Lo inválido se descarta, un
    rango invertido se da vuelta y un valor de texto queda sólo si es una opción.
  - **La clave de consulta** de `useDealerVehicleList` incluye el tipo y los filtros (`dealerFiltersKey`, en un orden fijo): cambiar
    cualquiera vuelve a la primera página, y un objeto nuevo con los mismos valores no vuelve a pedir. Sólo viajan los parámetros con valor
    (`dealerFiltersToRpcArgs`).
  - **Las opciones** de los de texto salen de `dealer_filter_facets()` (`queries/dealer-filter-options.ts`): los valores distintos de todas
    las fichas, por saltos de índice, sin traer filas. Si falla, `console.error`, esos grupos no salen y esos filtros no se aplican.
  - **Tal cual está escrito**: se filtra por igualdad exacta contra lo guardado, sin normalizar mayúsculas.
  - **Una coma en un valor** («Houston, TX») viaja como `%2C` en el `value` de la opción (`encodeDealerFilterValue`), porque los multi van
    en CSV.
  - **El precio**: el rango mira cualquiera de los dos precios, o sólo el de «con precio» si se eligió uno (`dealerPriceMatches`).
  - **El vacío**: con filtros y sin fichas dice «Ninguna ficha con esos filtros», con un solo **«Quitar filtros»** que borra todos menos el
    estado y la búsqueda (`DEALER_CLEARABLE_FILTER_PARAMS`).
  - Diseño y medición: `docs/catalogo-dealer.md` D6.
- **La pestaña «Cotizaciones» del drawer (D4)** monta `CotizacionesTab` de `vehiculos` con `link = { column:
'dealer_vehicle_id', id }` (`fetchQuotesByLink`): ordena como `/cotizaciones` (el orden que sostiene
  `quotes_dealer_vehicle_idx`) y **no parte una pareja 20/40 entre dos páginas** (`keepPairsTogether` sobre la ventana de
  `pairWindow`: páginas de 9 a 11 filas; `total` sigue contando cotizaciones). Cada fila dice su contenedor. La sesión
  (modo de cambio del origen dealer, quién mira, el asesor) la baja la página (`quotes: DealerQuotesContext`).
- **Las fotos de la ficha viajan a las cotizaciones (D4)**: la portada en la tarjeta y el drawer de `/cotizaciones` (embed
  `dealerCover`, lista blanca de título, año y fotos, una por fila), todas las fotos en Compartir (sólo `url`; el dealer, la
  ubicación, el enlace, el VIN, la nota y los precios sugeridos **no salen**) y en `/compartir/[id]`. Una ficha archivada
  conserva su portada. Detalle: [`cotizaciones`](../cotizaciones/README.md#el-vehículo-de-una-cotización-china-oficina-o-dealer-portada-en-el-listado-el-resto-al-abrir-compartir).
- **El buscador global (D4)** ofrece la sección «Catálogo dealer» con esta misma RPC (`buscador/README.md`).
- **«Cotizar»** (`dealerQuoteHref`) abre el cotizador dealer con `dealer_vehicle_id`, `title`, `dealer_price`,
  `dealer_price_condition` y `vehicle_type` en la URL (los nombres que ya lee `dealerPrefillFromParams`); el cotizador los
  consume (D3) y vincula la ficha **sin aplicarla** al montar: lo que trae la URL no se pisa. **Con los dos precios (D5)** el
  drawer ofrece «Cotizar a precio nuevo» y «Cotizar a precio usado» (`QuoteButton` con `label`); con uno, ese sin preguntar;
  sin precio, el «Cotizar» de siempre sin precio. Una ficha **archivada** no ofrece «Cotizar». Con
  `returnTo`, guardar vuelve a la ficha de donde se salió.
- **Sin «visitado»**: `VisitedKind` está respaldado por la base (`visited_items`); sumarle un tipo es una migración que D2
  no pide.

### Carga masiva desde el Excel de precios dealer

`pnpm importar:precios-dealer` carga `dealer_vehicles` desde `scripts/datos/precios-dealer-usa.csv` (la tabla `brand, model, trim, year, price_new,
price_used, vehicle_type` que salió de «PRECIOS DEALER USA.xlsx»: 68 filas → 66 fichas). Es un script y no una migración: son datos de negocio, y un `db reset`
sigue dando el catálogo vacío. La lógica pura (leer el CSV, fusionar las filas de una misma ficha, planear crear / actualizar / sin cambios) vive en
`lib/dealer-import.ts` con su test; el script (`scripts/importar-precios-dealer.ts`) sólo lee, imprime y escribe. **Idempotente** por clave natural (marca, modelo,
versión, año, sin distinguir mayúsculas): una ficha existente sólo cambia los precios que difieren y su fecha, nunca fotos, notas, tipo ni título. Escribe con el
cliente de servicio (un script no tiene sesión), así que reproduce lo que hacen las actions: el autor es owner/admin activo y cada fila pasa por
`invalidDealerPayload`. En producción se corre después de las migraciones: `docs/despliegue-repuestos.md` §5, punto 8.

### Las fotos y las cuatro capas contra huérfanos

El editor (`DealerVehicleModal`) y las actions (`actions/dealer-vehicles.ts`) las implementan **con un orden distinto al de
Oficina**, para que una foto que falla nunca deje una ficha a medias:

1. **Commit diferido**: los `File` viven en el estado del modal y se suben al guardar; cancelar no deja nada en el bucket.
2. **Rollback**: las fotos se suben **antes** de tocar la ficha. Si una falla, las que ya subieron se descartan
   (`discardDealerUploads`, con refcount) y **no se guarda nada**; el modal sigue abierto con las fotos para reintentar. Si
   la ficha no se asienta, igual. (Oficina guarda la ficha primero y avisa «error en imágenes».)
3. **Refcount**: antes de borrar un objeto, `storage_object_refcount('dealer', path)`; dos fichas pueden compartir un objeto.
4. **Cascada al borrar**: se leen las URL antes del `DELETE`, las imágenes caen por `CASCADE` y cada objeto pasa por el
   refcount.

`syncImages` asienta las fotos con un **diff** (borra las que se van, inserta las nuevas, reordena las que se quedan), no
con «borrar todo y reinsertar»; **sólo acepta URL del bucket `dealer`** (la RLS no mira qué dice `url`) y rechaza más de 12. El **alta es todo o nada**: si las fotos no se asientan, la ficha recién creada se borra. Preset: `compressImage` con sus
valores de hoy (1280 px, WebP 0,72), el mismo que China y Oficina; no hay un preset de miniatura con nombre: la portada de
la tarjeta es la foto guardada.

Los gestos de foto (quitar, hacer principal) se ven siempre en pantallas táctiles (`@media (hover: none)`): en China y
Oficina sólo aparecen con el mouse encima.

## Componentes y hooks principales

| Componente            | Rol                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CatalogoTabs`        | Conmutador USA/China/Oficina/Dealer. Enlaces `?origen=` reales, no estado local: el nav lateral apunta ahí y el back del navegador tiene que funcionar. Preserva `?q=`, el único filtro común a ambos — el resto (`estado`/`categoria`) no aplica al otro origen y se descarta a propósito al cambiar de tab.                                                                                                                                  |
| `OfficeCatalogClient` | Dueño del estado del tab Oficina: grid, drawer de detalle, editor y confirmación de borrado (`useConfirm`). Recibe las filas resueltas por la página.                                                                                                                                                                                                                                                                                          |
| `OfficeVehicleCard`   | Card del grid: portada, título, precio, pill de estado, badge "Sin publicar". Sin botones propios — es un `<button onClick={onOpen}>`; Editar/Eliminar viven en el drawer que abre.                                                                                                                                                                                                                                                            |
| `OfficeQuickDrawer`   | Drawer de detalle (Resumen · Fotos), mismo esqueleto (`Drawer`, `DetailTabs`) que el de `vehiculos`. Tag de origen "Oficina" en el header, "Cotizar" en el footer. Su cuerpo solo acepta `OfficeVehicleCard`, así que no puede filtrar campos internos (`note`/`min_price_usd`).                                                                                                                                                               |
| `OfficeVehicleModal`  | Editor CRUD. Calco de `CatalogVehicleModal` (China): drag&drop de ficheros, reorden con `useReorderableList`, "hacer principal", y **commit diferido**. El padre lo monta condicionalmente, así que cada apertura es un montaje nuevo y no necesita resincronizar el draft. Independiente del drawer de detalle — uno ve, el otro edita.                                                                                                       |
| `DealerCatalogClient` | Dueño del estado del tab Dealer: la lista con cursor, el drawer (por `?dvid=`), el editor y los avisos. Ver «La pantalla» arriba.                                                                                                                                                                                                                                                                                                              |
| `DealerQuickDrawer`   | Drawer de detalle (Resumen · Fotos · Cotizaciones, la de `vehiculos`). Footer: «Cotizar» para todos (con los dos precios, «Cotizar a precio nuevo» / «a precio usado»); Editar, Archivar/Desarchivar y Borrar sólo para `canManage`. El borrado bloqueado por cotizaciones deja el mensaje (con cuántas) dentro del footer.                                                                                                                    |
| `DealerVehicleModal`  | Editor de la ficha (campos del §2 del diseño, `VehicleTypePills`, precio nuevo y usado con su fecha) con las cuatro capas contra huérfanos.                                                                                                                                                                                                                                                                                                    |
| `ChinaCatalogClient`  | Tab China sobre lo que ya existe: `fetchCatalogVehicles` y `CatalogVehicleModal`, más un `ChinaQuickDrawer` propio para el detalle.                                                                                                                                                                                                                                                                                                            |
| `ChinaQuickDrawer`    | Drawer de detalle (Resumen · Fotos) para un `CatalogVehicleCard`. Mismo esqueleto que `OfficeQuickDrawer`/el de `vehiculos`; no reutiliza `CatalogDetailBody` (esa sigue siendo del maestro-detalle del cotizador). Eliminar vive en su footer (`ChinaVehicleDeleteButton`, calco del de Oficina): pide el gate de borrado para ese vehículo recién al abrirse (`catalog-vehicle-quote-flags.client.ts`), no precalculado para toda la grilla. |

**Por qué el tab China no reutiliza `CatalogPickerList`**: ese componente es un
_picker_ del cotizador — vive dentro de `QuotePickerListShell` y su API gira
alrededor de `selectedVehicle` / `onSelect` / `onUnlink`, es decir "vincular este
vehículo a la cotización". Fuera de una cotización esos controles no significan
nada, así que la grilla de navegación es propia (~40 líneas). Lo que sí se
reutiliza tal cual es el fetcher y el editor completo; el detalle de solo
lectura es un `ChinaQuickDrawer` propio (ver más abajo), no `CatalogDetailBody`.

## Dependencias

- `@/lib/images/compress` y `@/lib/images/uploads` — helpers compartidos de
  compresión y subida content-addressed (los usa también el catálogo China).
- `@/features/auth/lib/auth` — `requireProfile`, `checkAdminOrOwner`.
- `@/lib/layout/perspective` — `getPerspective()` para `canManage`.
- `@/features/auth/lib/permissions` — `getEffectivePermissions()` para `canPublish`
  (`vehicles.showcase.write`, perspectiva aplicada).
- `@/features/cotizaciones/china` — fetcher y editor del catálogo China.
- `@/features/cotizaciones/components/vehicle-type-pills` y `lib/vehicle-type` — las pills y los rótulos de los cuatro tipos
  de USA, que usa el editor y la tarjeta dealer (submódulos, no el barrel: precedente `office/components/quote`).
- **La pestaña «Cotizaciones» de las fichas completas** (`/vehiculos/china/[id]`,
  `/vehiculos/oficina/[id]`) es el `CotizacionesTab` de `vehiculos`
  (`vehiculos/components/vehicle-detail-sections/cotizaciones-tab.tsx`),
  el mismo de la ficha de USA, filtrado por `catalog_vehicle_id` /
  `office_vehicle_id`. **La compone la página** y entra por `extraTabs` de
  `ChinaVehicleTabs`/`OfficeVehicleTabs`: `catalogo` no lo importa. Antes había
  un `CatalogLinkQuotesTab` propio (lista con enlace a `/cotizaciones?quote=`),
  ya borrado junto con su `catalog-link-quotes.client.ts`. Elegir una
  cotización abre su detalle en la misma pestaña (`?vcot=`), con Compartir, PDF y
  las acciones por rol; ni el `?returnTo=` de la ficha ni `?vtab=` se tocan (ver
  `e2e/vehiculo-cotizaciones-tab.spec.ts`).
- **La pestaña «Cotizaciones» del drawer dealer (D4)** sí la importa `catalogo`: `DealerQuickDrawerBody` monta
  `vehiculos/components/vehicle-detail-sections/cotizaciones-tab` (submódulo, nunca el barrel) y `fetchQuotesByLink` de
  `vehiculos` gana la columna `dealer_vehicle_id`. Es el sentido de siempre: `catalogo → vehiculos → cotizaciones`
  (`cotizaciones/lib/quote-pairs` aporta `keepPairsTogether`, `pairWindow` y el orden de `/cotizaciones`).
- `@/features/vehiculos/lib/trash`, `@/features/vehiculos/actions/
trash-actions` y `@/features/vehiculos/components/trash/use-trash-confirm` —
  «Eliminar» de China y de Oficina (`ChinaVehicleDeleteButton`,
  `OfficeVehicleDeleteButton`, `OfficeCatalogClient`) manda a la papelera con
  el mismo mecanismo que USA (docs/papelera-vehiculos.md), en vez del borrado
  duro + gate por cotización final que había antes (`china-catalog-
delete-gate.ts`/`office-delete-gate.ts`, borrados). Es composición de UI, no
  una dependencia de datos: `vehiculos` no importa nada de `catalogo`, así
  que no hay ciclo (CLAUDE.md, "Dirección de dependencia entre features").
- `@/features/cotizaciones/queries/new-quote#isQuotingReady` — gate del botón
  "Cotizar" de los dos drawers (todo-o-nada, no por origen: ver su docblock).
- `@/features/cotizaciones/types#CatalogVehicleCard` — tipo que consume
  `chinaQuoteHref` y el `ChinaQuickDrawer`.
- `@/lib/return-to` (`withReturnTo`) y `@/hooks/use-return-to`
  (`useCurrentReturnTo`) — el "Cotizar" de ambos drawers vuelve al catálogo al
  guardar, mismo patrón que `vehiculos`.
- UI compartida: `Modal`, `Card`, `Field`, `SegmentedControl`, `Switch`,
  `FilterShell` (`@/components/ui/filters`, mismo componente que
  vehículos/leads/cotizaciones), `PaginationBar`, `SimplePagination`,
  `EmptyState`, `PhotoSwipeViewer`, `useReorderableList`, `useConfirm`,
  `Drawer`, `DetailTabs`, `OriginTag`, `QuoteButton` (los cuatro últimos son
  el esqueleto de los quick-drawers).
- Migración: `supabase/migrations/20260820120000_office_vehicles.sql`.

## Puntos de extensión

- **Vender de verdad**: hoy `status`/`sold_at`/`sold_price_usd` se editan a
  mano. El paso natural es enlazar con `leads` (`reserved_for_lead_id` ya
  existe) y con `sales`.
- **Precio público de China**: hoy `public_price_usd` es el número tal cual.
  El rango derivado de la fórmula está diseñado en `docs/precio-publico.md` y
  todavía no implementado (faltan `public_price_from_usd`/`_to_usd` y el
  sello).
- **Compartir**: `features/share` podría generar imagen/texto de una ficha de
  oficina como ya lo hace con cotizaciones y vehículos.
- **`source_vehicle_id`**: no hay UI que lo setee. Lo natural es un botón
  "Publicar en oficina" desde la ficha del vehículo importado.
- **Barrido de red**: no hay `office-gc`. Con las cuatro capas de arriba no
  queda huérfano que barrer; si aparece deriva, el precedente es
  `supabase/functions/avatar-gc`.
