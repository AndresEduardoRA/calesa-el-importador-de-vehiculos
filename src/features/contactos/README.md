# Contactos

## Propósito

Directorio de empresas y personas de logística (navieras, despachantes de
aduana, talleres, grúas, warehouses, casas de subasta) en
`/configuracion/contactos`. Vive en Configuración porque es catálogo, no
operación diaria: se administra poco y se consulta mucho, desde otras
features. Gate `requireRole('admin','owner')`, idéntico al resto de
`/configuracion/*` (`equipo`, `roles`). Tres pestañas: **Empresas**
(lista agrupada por rubro a la izquierda + ficha completa siempre visible a
la derecha, sin abrir nada — rediseño «1b», ver
`docs/rediseno/contactos-rediseno.md`), **Categorías** (catálogo compartido,
alta, activar/desactivar y «Se usa como») y **Cómo se usa** (contenido
estático, sin datos). Las tres, más la tab bar y el drawer de alta/edición,
comparten un mismo lenguaje visual: cards, bordes, chips y la misma escala de
espaciado/tipografía.

**«Se usa como»** (`contact_categories.purpose_key`,
docs/repuestos-y-flujos.md §3.3, paso A2): una categoría puede declararse la
fuente de un selector cableado por código —hoy `naviera`, `taller`,
`proveedor_repuestos`, `bodega_eeuu`, `courier`— para que otra feature pueda
preguntar "dame las empresas de la naviera" sin que el dato real (Maersk,
MSC…) deje de ser una fila configurable de `contact_companies`. Pensado para
que lo consuma A4 (tarjeta «Transporte» de vehículos).

## Estructura de carpetas

```
contactos/
├── queries/
│   ├── empresas.ts                 # getEmpresasData, getContactCompanyUsage (server-only)
│   ├── personas.ts                 # getContactPeople — join a profiles para el vínculo de usuario
│   ├── profiles-search.ts          # searchProfiles — búsqueda liviana id/full_name/role
│   ├── categorias.ts               # getCategoriasData — todas, activas e inactivas, con conteos
│   └── contact-options.ts          # getContactOptionsByPurpose — opciones de un selector por propósito
├── actions/
│   ├── form-helpers.ts             # s() — trim a null, copia local (no se importa de configuracion)
│   ├── empresa-actions.ts          # createEmpresa/updateEmpresa/deleteEmpresa/fetchEmpresaUsage
│   ├── persona-actions.ts          # fetchPersonas/createPersona/updatePersona/deletePersona
│   ├── profile-search-actions.ts   # searchContactProfiles — wrapper fino, lo importa el combobox directo
│   └── categoria-actions.ts        # createCategoria/updateCategoria/deleteCategoria/setCategoriaActive/setCategoriaPurpose
├── lib/
│   ├── contactos-filters.ts        # filtros 100% client-side del listado de empresas, con tests
│   ├── category-colors.ts          # categoryColor(name) — mapa fijo, sin columna color en la BD
│   └── contact-category-purpose.ts # vocabulario de "Se usa como" + resolveContactOptionsByPurpose (puro, con tests)
├── types.ts                        # RELATION_OPTIONS/VISIBILITY_OPTIONS (radio-cards del form de empresa)
└── components/
    ├── contactos-screen.tsx        # raíz: dueña de activeTab, arma el tab bar y reenvía props
    ├── contactos-tab-bar.tsx       # tabs subrayados, genérico (label + count opcional)
    ├── empresas-screen.tsx         # pestaña Empresas: estado, filtros, URL (`?empresa=`),
    │                               # decide escritorio (lista + ficha) vs. móvil (apilado)
    ├── empresas-list/
    │   ├── empresas-list-column.tsx     # columna izquierda: buscador, chips, grupos por rubro
    │   ├── grupo-header.tsx             # cabecera de grupo: punto de color + nombre + conteo
    │   └── empresa-row.tsx              # fila de la lista (iniciales, nombre, subtítulo, chevron)
    ├── empresas-card-list.tsx      # equivalente en tarjetas para el listado apilado de móvil
    ├── empresa-ficha/
    │   ├── empresa-ficha.tsx            # shell: header + barra de contacto + 2 paneles
    │   ├── ficha-header.tsx             # nombre, chips de rubro/relación/visibilidad, editar/menú
    │   ├── contacto-bar.tsx             # teléfono/WhatsApp/email + «Copiar datos»
    │   ├── encargados-panel.tsx         # lista de encargados + «Sumar» (abre `persona-form-modal`)
    │   ├── persona-row.tsx              # fila de encargado (solo lectura, acciones llamar/WhatsApp)
    │   └── donde-aparece-panel.tsx      # uso visible en gastos de vehículos + nota interna
    ├── como-funciona-panel.tsx     # panel «¿Cómo funciona?» colapsable de la pestaña Empresas
    ├── empresa-form-drawer/
    │   ├── empresa-form-drawer.tsx      # alta/edición de empresa (Drawer, controlado)
    │   └── encargados-field.tsx         # encargados dentro del form (alta/baja sin «Guardar»)
    ├── empresa-drawer/
    │   └── persona-form-modal.tsx       # alta/edición de una persona (Modal, no Drawer anidado)
    ├── profile-combobox.tsx        # vincular persona a usuario (botón + drawer de SearchCombobox)
    ├── categorias-screen.tsx       # pestaña Categorías: tabla + alta inline + editar/eliminar + toggle + "Se usa como"
    ├── categoria-edit-modal.tsx    # Modal de edición (nombre, descripción, orden) de una categoría
    └── como-se-usa-tab.tsx         # pestaña Cómo se usa: contenido estático (versión larga)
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
`useMemo`) — pasado solo a `EmpresaFormDrawer`; el resto de los
consumidores (`EmpresasListColumn`/`EmpresasCardList`/`EmpresaFicha`) sigue
recibiendo la lista completa.

**Empresa seleccionada en la URL (`?empresa=<id>`)**: sobrevive al refresh
y es compartible (`useUrlState`, `history: 'push'`). Sin parámetro, se
selecciona la primera del primer rubro (derivado de la lista completa, sin
escribirlo en la URL). En escritorio, `empresas-screen.tsx` renderiza lista

- ficha lado a lado; en móvil (`useMediaQuery('(max-width: 767px)')`) se
  apilan y se navega entre ellas — el drawer de **consulta** que existía
  antes del rediseño se borró en los dos anchos, tocar una fila lleva
  siempre a `EmpresaFicha`. El de **alta/edición** (`EmpresaFormDrawer`) es
  independiente de esa selección y sigue siendo un `Drawer` propio.

**`DondeAparecePanel` fetchea bajo demanda, `EncargadosPanel` no**:
`getEmpresasData()` ya trae los encargados embebidos (`empresa.people`,
join contra `contact_people`), pero **no** los conteos de uso —
esos piden `onFetchUsage(companyId)` al montarse (una acción por props, no
una query nueva de la pantalla: es la misma que ya usaba el borrado para
el mensaje de impacto). `EmpresaFicha` remonta con `key={empresa.id}` al
cambiar de empresa, así que `DondeAparecePanel` arranca con estado fresco
en cada una. La query cuenta encargados, gastos, fichas de transporte de
vehículo y, desde B3b, **repuestos** (`part_items`, por las cinco FK de empresa:
proveedor, bodega EEUU, transportista, naviera y taller: todas `ON DELETE SET
NULL`); `Dónde aparece` muestra gastos, transporte y repuestos porque embarques
y declaraciones no se proyectan acá «por ahora» (decisión del dueño del 2026-10-05, que
revocó la política de UI del 2026-09-23 para el resto de la aplicación). El conteo de repuestos lo hace la
RLS de `part_items`: quien no tenga `parts.project.read` ve 0 (el borrado nunca
se frena, sólo se avisa) — el mismo límite que `vehicle_transport` con
`logistics.read.all`. Suma también `partQuotes`: las **cotizaciones de
repuestos** que la tienen de bodega de origen (`part_quotes.warehouse_company_id`,
`ON DELETE SET NULL`; lo cuenta la RLS de `part_quotes`, con `parts.quote.write` o
`parts.cost.read`). `Dónde aparece` las muestra y el aviso de borrado las nombra:
borrar la empresa deja esas cotizaciones con la bodega sin elegir.

**Una empresa que es proveedor de compras de repuestos NO se borra (B8).** A
diferencia de todo lo anterior (`SET NULL` + aviso), la FK
`part_purchases.supplier_company_id` es `ON DELETE RESTRICT`: el historial de
compras es plata gastada y «a quién» es parte de ella, así que no se pierde en
silencio. `getContactCompanyUsage` suma `partPurchases`, que sale de la RPC
`part_company_purchase_count` (`DEFINER`, devuelve **sólo un entero**, gate
`can_access_contact_company`): leer `part_purchases` pide `parts.cost.read` y
quien borra empresas —admin/owner— puede no tenerla. `handleDeleteClick` lo
dice **antes de confirmar** («No se puede eliminar «X»: es el proveedor de N
compra(s)…») en vez de ofrecer un «Eliminar» que no puede cumplir, `Dónde aparece`
muestra «Compras de repuestos» y la base lo vuelve a frenar con un trigger
`BEFORE DELETE` de mensaje legible (no el 23503 crudo). Quien resuelve el bloqueo
cambia el proveedor de esas compras en la hoja de compras de `repuestos`
(`parts.cost.write`). Ver `docs/DECISIONES.md`, B8.

## Componentes principales

- **`contactos-screen.tsx` / `contactos-tab-bar.tsx`** — shell de tabs de
  nivel superior. El tab bar es genérico (no sabe nada de empresas ni
  categorías), reusable si se necesita en otra pantalla; sus pestañas
  llevan 44px de área táctil real en móvil (`min-h-11`).
- **`empresas-screen.tsx`** — orquestador de la pestaña Empresas: decide
  escritorio (lista + ficha lado a lado) vs. móvil (apiladas, navegación
  con "← Empresas") vía `useMediaQuery`, sostiene la selección en la URL
  (`?empresa=`), el panel de ayuda colapsable (`ComoFuncionaPanel`) y el
  drawer de alta/edición, con `useConfirm()` propio para el borrado con
  mensaje dinámico de impacto (`fetchEmpresaUsage` antes de confirmar).
- **`empresas-list/`** — columna izquierda de escritorio: buscador propio,
  chips de visibilidad y grupos por rubro (`groupEmpresasByCategoria`),
  con el punto de color de `GrupoHeader` — el mismo dibujo que usa
  `categorias-screen.tsx` para el mismo dato.
- **`empresa-ficha/`** — la ficha completa a la derecha (o pantalla
  apilada en móvil): cabecera con chips y menú de acciones, barra de
  contacto, y dos paneles lado a lado (Encargados / Dónde aparece + nota
  interna). Nunca se abre como drawer de solo lectura — es la pantalla
  misma.
- **`empresa-form-drawer/` + `empresa-drawer/persona-form-modal.tsx`** —
  alta/edición de empresa (`Drawer`, tres zonas: identidad, contacto,
  encargados) y de una persona (`Modal`, no otro `Drawer` anidado — sin
  precedente de `Drawer` dentro de `Drawer` en el proyecto, sí de `Modal`
  sobre un `Drawer` ya abierto, ej. `configuracion/equipo/importer-modal.tsx`).
- **`profile-combobox.tsx`** — vincula opcionalmente una persona a un
  usuario del sistema (`profile_id`): el botón abre un drawer y lista los
  perfiles desde el primer momento, con búsqueda incremental. La pila común
  de overlays permite que funcione dentro de `PersonaFormModal` sin que
  Escape cierre la capa de abajo. Sin `UNIQUE` en esa columna: el
  mismo usuario puede quedar vinculado a más de una persona, a propósito
  (verificado en vivo, sin bloquear).
- **`categorias-screen.tsx`** — catálogo compartido: alta inline (nombre +
  descripción, sin modal), `Switch` de activar/desactivar y el `<select>`
  de «Se usa como» (`CategoriaPurposeSelect`) y una columna de acciones
  con editar y eliminar. Un conteo en cero (empresas o personas) se
  atenúa en vez de pesar igual que uno real, mismo tratamiento que los
  conteos de `DondeAparecePanel`.
  - **Editar** (`updateCategoria` + `CategoriaEditModal`): nombre,
    descripción y orden; un nombre repetido (`23505`) vuelve como error
    inline en el modal. Un orden vacío no se toca.
  - **Eliminar** (`deleteCategoria` + `useConfirm`): el diálogo cuenta
    cuántas empresas y personas pierden la categoría (la FK es `CASCADE`:
    se borran las asignaciones, no ellas). **Una categoría con «Se usa
    como» no se elimina**: los selectores cableados por código caerían al
    fallback de «todas las empresas» en silencio, así que hay que
    desmarcarla antes. La UI lo anticipa con un toast y la action lo
    re-chequea. Desactivar sigue siendo la salida que no pierde nada.
  - **«Se usa como»**: un `<select>` por fila con los 5 propósitos +
    `—` (desmarcar). `onSetPurpose` (acción `setCategoriaPurpose`) hace el
    `UPDATE`; si el `UNIQUE` de `contact_categories_purpose_key_chk` lo
    rechaza (`23505`, otra categoría ya lo tiene), la action busca cuál es
    y devuelve un mensaje que la nombra — nunca el error crudo de Postgres.
    Éxito y error van por `toast` (patrón de `empresas-screen.tsx`), no por
    el mensaje inline que usa el alta.
  - **`canEdit`** (prop de `CategoriasScreen`, hoy siempre `true`): deja el
    `<select>` deshabilitado con un `title` explicando el motivo cuando es
    `false`. No hay hoy ningún visitante real que llegue a esta pantalla
    sin poder editarla (`requireRole('admin','owner')` + la misma RLS
    simétrica para los dos) — el prop es defensivo, para cuando una RBAC
    más granular toque `contactos` (ver docs/DECISIONES.md, 2026-10-01).
  - El vocabulario (valores, etiquetas, y `resolveContactOptionsByPurpose`
    — la función pura que arma las opciones de un selector por propósito:
    la categoría activa marcada acota a sus empresas compartidas; sin
    ninguna, caen todas las compartidas) vive en
    `lib/contact-category-purpose.ts`, con tests puros y un
    `.sql-parity.test.ts` que fija que el CHECK de la base admite
    exactamente esos 5 valores. `queries/contact-options.ts` es el único
    punto de I/O: junta las tres tablas y llama a la función pura.
- **`como-se-usa-tab.tsx`** — contenido estático (flujo de 3 pasos + 4
  reglas de negocio), sin queries ni actions. Es la versión larga de lo
  que `ComoFuncionaPanel` resume corto en la pestaña Empresas — si un
  párrafo quedara duplicado casi literal entre ambos, se recorta del
  panel, no de acá.

## Dependencias

- Depende de `auth` (`requireRole`) y de `configuracion` solo como host de
  ruta (vive bajo `/configuracion/contactos`, mismo patrón que `equipo`/
  `roles`) — no importa nada más de esa feature.
- **`configuracion`, una query** (T1): `getContactCompanyUsage` suma `flowOffers`
  —en cuántos flujos se ofrece la empresa como naviera— con
  `configuracion/queries/flow-offer-impact#getOfferingFlows`, para el panel «Dónde
  aparece» y el aviso de borrar (la FK de la oferta es `CASCADE`: sale de esa oferta, y
  si era la única de una lista, ese selector vuelve a ofrecer todas). Dirección
  `contactos → configuracion`, hacia lo que `configuracion` expone a propósito; no se
  invierte.
- **`@/components/ui`** — `Drawer`, `Modal`, `DataTable`, `SearchCombobox`,
  `Switch`, `TagPill`, `ListSearch`, `EmptyState`, `use-confirm`.
- **Consumida por las rutas directas de mantenimiento de `logistica`** (sus
  formularios conservan los catálogos de naviera/despachante) y por
  **`vehiculos`** (`expense-form-modal.tsx`,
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
- **"Cómo se usa" es contenido estático**: si cambia una regla real (ej.
  la política RLS, o qué pasa al borrar), hay que actualizar el copy a
  mano en `como-se-usa-tab.tsx` — no hay una fuente única que lo derive.
- **`getContactOptionsByPurpose` asume acceso admin/owner**: lee
  `contact_categories`/`contact_companies` directo con el cliente de
  servidor normal, válido sólo donde el consumidor esté detrás de
  `requireRole('admin','owner')`. A4 (tarjeta «Transporte» en
  `/vehiculos/usa/[id]`, abierta a cualquier perfil autenticado) necesitó
  exactamente esto y resolvió el gap con una RPC `SECURITY DEFINER` propia,
  `vehicle_transport_contact_options` (`supabase/migrations/20261001140000_vehicle_transport_contact_rpcs.sql`),
  en vez de tocar esta query: replica en SQL la MISMA regla que
  `resolveContactOptionsByPurpose` (categoría activa con el propósito →
  sus compartidas; si no, todas las compartidas), gateada por
  `logistics.transport.write` en vez de un rol. Si un consumidor nuevo
  necesita esto para OTRO propósito desde una pantalla no admin/owner, el
  patrón a copiar es ese, no esta función.
