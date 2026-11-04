# Feature: `catalogo`

## Propósito

Los orígenes `china` y `oficina` de `/vehiculos` (`?origen=`): el **catálogo
Oficina** son vehículos que ya están físicamente en la oficina, listos para
vender en plaza (foto, precio, disponibilidad, ubicación); China son
vehículos por importar. El tercer origen, `usa` (default), es
`features/vehiculos` — no vive acá, ver su propio README.

Esta feature aporta dos de los tres orígenes de `/vehiculos`, conmutados por
`?origen=`:

| `?origen=` | Qué es                                 | Tabla              | Dónde vive el código                                   |
| ---------- | -------------------------------------- | ------------------ | ------------------------------------------------------ |
| `oficina`  | Vehículos en plaza, listos para vender | `office_vehicles`  | **esta feature**                                       |
| `china`    | Vehículos por importar desde China     | `catalog_vehicles` | `features/cotizaciones/china` (reutilizado, no movido) |

El nav lateral ya apuntaba a ambos (`src/lib/layout/nav.ts`) desde antes de que
la ruta existiera: los dos enlaces daban 404 hasta esta feature.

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
│   └── publish-actions.ts             # 'use server' — vitrina web (is_public/destacado/override) por la RPC set_vehicle_showcase
├── queries/
│   ├── office-vehicles.ts             # 'server-only' — listado paginado y fichas
│   ├── catalog-categories.ts          # 'server-only' — categorías para el tab China
│   ├── office-vehicle-images.client.ts# browser — fotos + subida comprimida
│   └── office-vehicle-edit.client.ts  # browser — ficha completa al abrir el editor
├── lib/
│   ├── catalog-filters.ts             # FilterGroupDef declarativos: uno por origen (FilterShell)
│   ├── office-images.ts               # bucket `office` + naming por hash
│   ├── office-vehicle-draft.ts        # draft del formulario ⇄ payload
│   ├── web-visibility.ts              # espejo puro del WHERE de las vistas de `web`
│   └── quote-links.ts                 # chinaQuoteHref / officeQuoteHref → /cotizaciones/nuevo
├── components/
│   ├── catalogo-tabs.tsx              # conmutador USA / China / Oficina (enlaces `?origen=`)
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

## Catálogo dealer — los datos (D1)

El catálogo de vehículos de **Compra dealer USA** (`dealer_vehicles` + `dealer_vehicle_images`, bucket público
`dealer`) tiene hoy **sólo la capa de datos**; no hay pantalla, query ni action todavía (D2 en adelante). Diseño y plan:
[`docs/catalogo-dealer.md`](../../../docs/catalogo-dealer.md). Es una tabla propia, **no** `catalog_vehicles` con un
origen: cada lector de China tendría que filtrar.

- **Permisos (P2, respondida el 2026-11-04).** Leer, todo usuario autenticado. Crear, editar, archivar y borrar fichas y
  fotos, **sólo dueño y admin y sin bloqueo**: el mismo mecanismo que `catalog_vehicles` (`get_my_role() = ANY (admin,
owner)` en las políticas de tabla y de storage), más `NOT is_blocked`, que las de China no tienen. **No hay clave de
  permiso nueva.** El asesor lee, elige y vincula una ficha a su cotización; no la crea ni la edita.
- **No es raíz de la papelera**: archivar es `is_active = false`; borrar sólo sin cotizaciones (FK `RESTRICT`).
- **`search_dealer_vehicles`** (lista y búsqueda con cursor `(created_at, id)`, ramas activas/archivadas, piso de 3
  letras, tope `DEALER_VEHICLES_MAX_PAGE` en `lib/dealer-vehicle-limits.ts`) con sus índices medidos a 50.000 fichas
  (`scripts/medicion-catalogo-dealer.sql`, `docs/DECISIONES.md`).
- **Fotos**: bucket `dealer`, con una rama `'dealer'` en `storage_object_refcount`; las cuatro capas contra huérfanos
  llegan con D2.

## Componentes y hooks principales

| Componente            | Rol                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CatalogoTabs`        | Conmutador China/Oficina. Enlaces `?origen=` reales, no estado local: el nav lateral apunta ahí y el back del navegador tiene que funcionar. Preserva `?q=`, el único filtro común a ambos — el resto (`estado`/`categoria`) no aplica al otro origen y se descarta a propósito al cambiar de tab.                                                                                                                                             |
| `OfficeCatalogClient` | Dueño del estado del tab Oficina: grid, drawer de detalle, editor y confirmación de borrado (`useConfirm`). Recibe las filas resueltas por la página.                                                                                                                                                                                                                                                                                          |
| `OfficeVehicleCard`   | Card del grid: portada, título, precio, pill de estado, badge "Sin publicar". Sin botones propios — es un `<button onClick={onOpen}>`; Editar/Eliminar viven en el drawer que abre.                                                                                                                                                                                                                                                            |
| `OfficeQuickDrawer`   | Drawer de detalle (Resumen · Fotos), mismo esqueleto (`Drawer`, `DetailTabs`) que el de `vehiculos`. Tag de origen "Oficina" en el header, "Cotizar" en el footer. Su cuerpo solo acepta `OfficeVehicleCard`, así que no puede filtrar campos internos (`note`/`min_price_usd`).                                                                                                                                                               |
| `OfficeVehicleModal`  | Editor CRUD. Calco de `CatalogVehicleModal` (China): drag&drop de ficheros, reorden con `useReorderableList`, "hacer principal", y **commit diferido**. El padre lo monta condicionalmente, así que cada apertura es un montaje nuevo y no necesita resincronizar el draft. Independiente del drawer de detalle — uno ve, el otro edita.                                                                                                       |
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
