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
│   └── publish-actions.ts             # 'use server' — vitrina web (is_public/destacado/override)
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
rebote. Escribe `actions/publish-actions.ts` — actions angostas con
`.select()` + comprobación de fila, porque un `UPDATE` rechazado por la RLS
vuelve sin error y sin filas.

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
   hash.
4. **Cascada al borrar** — `deleteOfficeVehicle` lee las URLs **antes** del
   `DELETE` (el FK es `ON DELETE CASCADE`) y pasa esas URLs por el refcount
   después.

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
- `@/features/cotizaciones/china` — fetcher y editor del catálogo China.
- `@/features/cotizaciones/catalog-actions#deleteVehicle` y
  `@/features/cotizaciones/lib/china-catalog-delete-gate` — borrado de un
  vehículo del catálogo China y su gate (`ChinaVehicleDeleteButton`, en la
  ficha completa y en `ChinaQuickDrawer`). Viven en `cotizaciones`, no acá,
  porque la propia action de borrado ya vive ahí (dirección de dependencia:
  ver CLAUDE.md). A diferencia del gate de Oficina, el de China también
  necesita `office_vehicle_id` de cada cotización, no solo `kind`/`status` —
  el CHECK que evita que se rompa el borrado se satisface distinto para
  `import_source='china'`.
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
