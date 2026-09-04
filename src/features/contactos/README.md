# Contactos

## Propósito

Directorio de empresas y personas de logística (navieras, despachantes de
aduana, talleres, grúas, warehouses, casas de subasta) en
`/configuracion/contactos`. Vive en Configuración porque es catálogo, no
operación diaria: se administra poco y se consulta mucho, desde otras
features. Gate `requireRole('admin','owner')`, idéntico al resto de
`/configuracion/*` (`equipo`, `roles`). Tres pestañas: **Empresas**
(listado/filtro/alta/edición/borrado + drawer de detalle con personas y
referencias), **Categorías** (catálogo compartido, activar/desactivar) y
**Cómo se usa** (contenido estático, sin datos).

## Estructura de carpetas

```
contactos/
├── queries/
│   ├── empresas.ts                 # getEmpresasData, getContactCompanyUsage (server-only)
│   ├── personas.ts                 # getContactPeople — join a profiles para el vínculo de usuario
│   ├── profiles-search.ts          # searchProfiles — búsqueda liviana id/full_name/role
│   └── categorias.ts               # getCategoriasData — todas, activas e inactivas, con conteos
├── actions/
│   ├── form-helpers.ts             # s() — trim a null, copia local (no se importa de configuracion)
│   ├── empresa-actions.ts          # createEmpresa/updateEmpresa/deleteEmpresa/fetchEmpresaUsage
│   ├── persona-actions.ts          # fetchPersonas/createPersona/updatePersona/deletePersona
│   ├── profile-search-actions.ts   # searchContactProfiles — wrapper fino, lo importa el combobox directo
│   └── categoria-actions.ts        # createCategoria/setCategoriaActive
├── lib/
│   ├── contactos-filters.ts        # filtros 100% client-side del listado de empresas, con tests
│   └── category-colors.ts          # categoryColor(name) — mapa fijo, sin columna color en la BD
├── types.ts                        # RELATION_OPTIONS/VISIBILITY_OPTIONS (radio-cards del form de empresa)
└── components/
    ├── contactos-screen.tsx        # raíz: dueña de activeTab, arma el tab bar y reenvía props
    ├── contactos-tab-bar.tsx       # tabs subrayados, genérico (label + count opcional)
    ├── empresas-screen.tsx         # pestaña Empresas: estado, filtros, drawer, form
    ├── empresas-filters.tsx / empresas-table.tsx / empresas-card-list.tsx
    ├── empresa-form-drawer.tsx     # alta/edición de empresa (Drawer, controlado)
    ├── empresa-drawer/
    │   ├── empresa-drawer.tsx           # shell Drawer (título, footer editar/eliminar)
    │   ├── empresa-drawer-body.tsx      # arma los 3 DetailTabs: datos/personas/usado-en
    │   ├── datos-tab.tsx                # campos + categorías (lookup contra la lista completa)
    │   ├── personas-tab.tsx             # encargados de la empresa, fetch bajo demanda
    │   ├── persona-form-modal.tsx       # alta/edición de persona (Modal, no Drawer anidado)
    │   └── usado-en-tab.tsx             # conteo de referencias, mismo query que el borrado
    ├── profile-combobox.tsx        # vincular una persona a un usuario del sistema (SearchCombobox)
    ├── categorias-screen.tsx       # pestaña Categorías: tabla + alta inline + toggle
    └── como-se-usa-tab.tsx         # pestaña Cómo se usa: contenido estático
```

## Flujo de datos

`src/app/(dashboard)/configuracion/contactos/page.tsx` (Server Component):
`requireRole('admin','owner')` + `getEmpresasData()`/`getCategoriasData()`
en paralelo (`Promise.all`), pasa todo + las server actions bindeadas a
`ContactosScreen`. `ContactosScreen` (`'use client'`) es dueña de
`activeTab` sobre un array de tabs — agregar un cuarto tab es una entrada
más en ese array, no un rediseño — y renderiza `EmpresasScreen`/
`CategoriasScreen`/`ComoSeUsaTab` según cuál esté activo.

**`categorias`: lista completa, no solo activas**. `getEmpresasData()`
trae **todas** las categorías (activas e inactivas), porque ese mismo
array alimenta dos usos distintos: los **selectores** (chips de filtro del
listado, categorías elegibles del formulario de empresa — deben mostrar
solo activas) y el **lookup de badges** de una empresa ya guardada (debe
poder resolver una categoría ya asignada aunque se haya desactivado
después, o el badge desaparecería de fichas que la tenían). El split vive
en `empresas-screen.tsx` (`activeCategorias`, filtrado local con
`useMemo`) — pasado solo a `EmpresasFilters`/`EmpresaFormDrawer`; el resto
de los consumidores (`EmpresasTable`/`EmpresasCardList`/`EmpresaDrawer`)
sigue recibiendo la lista completa.

**Drawer de empresa con 3 tabs bajo demanda**: `EmpresaDrawerBody` arma
`DetailTabs` con `key={empresa.id}` (remonta al cambiar de empresa,
resetea el estado de sus tabs). `usado-en-tab.tsx` y `personas-tab.tsx`
fetchean su propio contenido al montarse, vía una action pasada por props
desde la página — no llegan precargados en el prop `empresas` de la
pantalla, porque son datos de una sola empresa a la vez, no de todo el
listado. `personas-tab.tsx` además recarga su lista local tras cada
mutación (`reload()`): el `key={empresa.id}` del padre solo protege contra
cambiar de empresa, no contra editar/borrar una persona de la empresa ya
abierta.

## Componentes principales

- **`contactos-screen.tsx` / `contactos-tab-bar.tsx`** — shell de tabs de
  nivel superior. El tab bar es genérico (no sabe nada de empresas ni
  categorías), reusable si se necesita en otra pantalla.
- **`empresas-screen.tsx`** — orquestador de la pestaña Empresas: filtros
  client-side (`lib/contactos-filters.ts`), tabla/tarjetas responsive
  (`useMediaQuery`), drawer de detalle y drawer de alta/edición,
  `useConfirm()` propio para el borrado con mensaje dinámico de impacto
  (`fetchEmpresaUsage` antes de confirmar).
- **`empresa-drawer/personas-tab.tsx` + `persona-form-modal.tsx`** — CRUD
  de encargados de una empresa. El formulario es un `Modal` (no otro
  `Drawer` anidado — sin precedente de `Drawer` dentro de `Drawer` en el
  proyecto, sí de `Modal` sobre un `Drawer` ya abierto, ej.
  `configuracion/equipo/importer-modal.tsx`).
- **`profile-combobox.tsx`** — vincula opcionalmente una persona a un
  usuario del sistema (`profile_id`). Sin `UNIQUE` en esa columna: el
  mismo usuario puede quedar vinculado a más de una persona, a propósito
  (verificado en vivo, sin bloquear).
- **`categorias-screen.tsx`** — catálogo compartido: alta inline (nombre +
  descripción, sin modal) y `Switch` de activar/desactivar. Sin editar
  nombre ni eliminar — el diseño no lo pide.
- **`como-se-usa-tab.tsx`** — contenido estático (flujo de 3 pasos + 4
  reglas de negocio), sin queries ni actions.

## Dependencias

- Depende de `auth` (`requireRole`) y de `configuracion` solo como host de
  ruta (vive bajo `/configuracion/contactos`, mismo patrón que `equipo`/
  `roles`) — no importa nada más de esa feature.
- **`@/components/ui`** — `Drawer`, `Modal`, `DetailTabs`, `DataTable`,
  `SearchCombobox`, `SegmentedControl`, `Switch`, `TagPill`, `ListSearch`,
  `use-confirm`.
- **Consumida por `logistica`** (`shipment-form-modal.tsx` selecciona de
  `contact_companies` para `carrier_company_id`; el formulario de DUI, para
  `broker_company_id`) y por **`vehiculos`** (`expense-form-modal.tsx`,
  `contact_company_id` de un gasto externo). **Esta integración ya existía
  antes de esta feature**: las columnas y los selectores en
  `logistica`/`vehiculos` ya apuntaban a `contact_companies` desde su
  propio schema — lo que agregó `contactos` es la pantalla de
  administración de esas filas (crear/editar/desactivar), no la
  integración en sí.
- **Fuera de alcance de este frente, a propósito**: un editor de
  artes/plantillas para contactos (en la línea del editor Konva de
  `share`) o mensajería/chat integrado — si algún prototipo de rediseño
  los insinúa en otras pantallas, son iniciativas aparte, no parte de lo
  construido acá.

## Puntos de extensión

- **Selector de categorías para personas**: `contact_person_categories`
  existe en el schema y tiene seed (9 filas), pero ninguna UI de esta
  feature escribe ahí — el formulario de persona no lo pide, a propósito.
  El conteo "Personas" de `categorias-screen.tsx` refleja solo esas filas
  del seed hasta que se agregue ese selector.
- **Edición de nombre/descripción/borrado de una categoría existente**: el
  diseño de `categorias-screen.tsx` solo ofrece alta y activar/desactivar
  — si hace falta editar una categoría ya creada, es una action nueva
  (`updateCategoria`) más un affordance en la fila, sin tocar el resto.
- **"Cómo se usa" es contenido estático**: si cambia una regla real (ej.
  la política RLS, o qué pasa al borrar), hay que actualizar el copy a
  mano en `como-se-usa-tab.tsx` — no hay una fuente única que lo derive.
