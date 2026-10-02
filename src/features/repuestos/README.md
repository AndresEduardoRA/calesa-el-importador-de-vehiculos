# Repuestos

## Propósito

La sección **Repuestos**: el seguimiento de los repuestos que se compran para
cada vehículo (hoy un Excel). Diseño completo en
[`docs/repuestos-y-flujos.md`](../../../docs/repuestos-y-flujos.md); este
README describe **lo que existe** y se va completando paso a paso (§12, bloque B).

**Estado: B1 + B2 completo (B2a la base, B2b la pantalla) y B3a (la base de
proyectos e ítems).** Existen la sección (`(repuestos)`, con layout, sidebar y
nav móvil), los **cinco catálogos propios** y su pantalla (`/repuestos/catalogos`),
las claves de permiso (`parts.project.read`, `parts.project.write`,
`parts.item.advance`, `parts.catalog.write` y `flows.parts.write`),
`/repuestos` con su estado vacío, el **flujo**: cuatro tablas, once RPC y su
pantalla, la pestaña Repuestos de `/configuracion/flujos?flujo=repuestos` (ver
«El flujo», abajo), y **la base de los proyectos y los ítems**: cuatro tablas,
RLS por clave, dos RPC de contactos y `delete_part_project` (ver «Proyectos e
ítems», abajo). **Todavía no hay ninguna pantalla ni action de proyectos o
ítems** (B4) ni el cambio de fase (B3b) ni cotizador: `/repuestos` es una guía de
lo que falta dejar listo.

## Acceso: por clave, no por rol

A diferencia de `(logistica)` (que exige admin/owner), **la sección entra por
`getEffectivePermissions().has('parts.project.read')`**. Un rol aditivo sobre
asesor que tenga esa clave entra; owner y admin entran porque la migración
`20261002130000` se la concede (por `roles.key`), no por serlo.

| Clave                 | Qué hace hoy                                                                                                                                                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts.project.read`  | Entrar a la sección (`notFound()` en el layout si falta), mostrar el ítem «Repuestos» de la nav principal y leer los catálogos y, desde B3a, los proyectos, ítems, historial y notas (**incluido el celular del cliente**). |
| `parts.project.write` | **Base (B3a):** crear y editar proyectos, repuestos y notas (RLS), y borrar un proyecto sin repuestos (`delete_part_project`). Sin pantalla todavía (B4).                                                                   |
| `parts.item.advance`  | **Base (B3a), sin RPC todavía:** mover un repuesto de fase. Su `enforced_at` dice «pendiente»: `change_part_item_state(s)` es B3b. Mientras tanto nadie mueve por la API.                                                   |
| `parts.catalog.write` | Crear, renombrar, ordenar, desactivar y borrar valores de los catálogos. Sin ella, `/repuestos/catalogos` es de solo lectura.                                                                                               |
| `flows.parts.write`   | Configurar el flujo de repuestos (módulo «Flujos» de la matriz): entrar y editar la pestaña Repuestos de `/configuracion/flujos`, y ver su enlace en la sidebar.                                                            |

Sin `parts.project.read`: `notFound()` en **todas** las rutas del group (el
layout lo hace una vez) y el ítem de la nav principal no aparece (`NAV` lo
filtra por la misma clave, es el primer ítem que usa `NavItem.permission`). La
perspectiva simulada se aplica sola: `getEffectivePermissions()` viene
intersectada con ella. Es fidelidad de UI; el límite real es RLS y las RPC.

## Estructura de carpetas

```
repuestos/
├── actions/
│   └── catalog-actions.ts          # create/update/setActive/swap/delete → RPC *_parts_catalog_* ('use server')
├── queries/
│   ├── parts-permissions.ts        # getPartsPermissions (botones) + denyUnlessCanWritePartsCatalog (actions)
│   └── parts-catalogs.ts           # getPartsCatalogs: los 5 catálogos + referencias por valor (server-only)
├── lib/
│   ├── parts-catalogs.ts           # PARTS_CATALOGS: clave, tabla, título y descripción de cada catálogo
│   ├── parts-catalogs.sql-parity.test.ts  # lista TS = lista cerrada de la base; gates de RPC y RLS
│   ├── catalog-entries.ts          # splitEntries / swapNeighborId / countLoadedCatalogs (puros, con tests)
│   └── parts-nav.ts                # PARTS_NAV ('Trabajo', 'Configuración'), isPartsNavActive, visiblePartsNav
├── types.ts                        # ActionResult, PartsCatalogEntry/Data, PartsPermissions
└── components/
    ├── nav/                        # PartsSidebar (escritorio) · PartsMobileNav (cajón < lg) · PartsNavList
    ├── catalogos/                  # CatalogosScreen (dueña del estado) → CatalogCard → CatalogEntryRow/Form
    └── pedidos/pedidos-empty-state.tsx  # guía de /repuestos mientras no hay nada cargado
```

Rutas (en `src/app/(repuestos)/`): `layout.tsx` (el gate), `repuestos/page.tsx`
y `repuestos/catalogos/page.tsx`.

## Flujo de datos

- `layout.tsx`: `requireProfile()` + `getEffectivePermissions()`; baja los
  **permisos como strings** a la sidebar y al cajón móvil, y cada lista resuelve
  sus grupos con `visiblePartsNav(permisos)`. No se pasan los grupos porque
  llevan el ícono de cada item como componente (`LucideIcon`) y Next no deja
  cruzar eso de Server a Client Component («Functions cannot be passed directly
  to Client Components»): lo encontró el e2e, no los tests de unidad. Monta
  `ProfileProvider` (el historial de «visitado» es por perfil) pero **no** el
  chrome del panel (`Sidebar`, `TopbarApp`, notificaciones, chat): la sección es
  su propia área de trabajo, como logística. El enlace de vuelta al panel vive
  en la sidebar y, en móvil, en el cajón.
- `/repuestos/catalogos`: `getPartsCatalogs(canWrite)` lee las 5 tablas (RLS:
  `parts.project.read`) y, solo si puede escribir, las referencias por valor
  (`get_parts_catalog_reference_counts`). `CatalogosScreen` corre las actions,
  muestra el error **en la tarjeta del catálogo donde ocurrió** y refresca con
  `toast` + `router.refresh()`.
- `/repuestos`: cuenta cuántos catálogos tienen algún valor activo y compone
  `PedidosEmptyState`, que manda a `/repuestos/catalogos` y a
  `/configuracion/flujos?flujo=repuestos` a quien puede, y dice quién lo hace a
  quien no (en vez de un enlace que daría 404).

## Los catálogos (§6.6)

Cinco tablas con la misma forma: `part_conditions` (condición),
`part_transport_modes` (vía), `part_types` (tipo de pieza, para el tamaño de
caja), `part_origin_countries` y `part_document_types` (aparte de
`document_types`, que es el de los vehículos). `id`, `name`, `description`,
`sort_order`, `is_active` y auditoría.

- **Ninguna migración inserta valores.** Los carga el dueño desde la UI, en
  cada ambiente.
- **Nombre único sin distinguir mayúsculas ni espacios** (índice único sobre
  `lower(btrim(name))`). Vacío o repetido da un mensaje legible desde la RPC,
  nunca el `23505` crudo — también cuando dos personas crean a la vez.
- **Desactivar** (`is_active = false`) oculta el valor de los selectores futuros
  sin borrarlo y sin romper lo que ya lo usa. Es reversible.
- **Borrar** sigue el patrón de `delete_document_type`: solo si nada lo
  referencia. La diferencia es que la lista de referencias sale de
  `pg_constraint` (toda FK de una columna hacia la tabla del catálogo, también
  las que cuentan filas con borrado suave), así que cuando `part_items` y
  compañía nazcan, el borrado se frena **solo**. La pantalla esconde «Eliminar»
  donde la base lo rechazaría y dice cuántas referencias hay.
- **Seis RPC genéricas** (`create_/update_/set_..._active/swap_.../delete_parts_catalog_entry`
  y `get_parts_catalog_reference_counts`), parametrizadas por `p_catalog`. La
  clave se resuelve contra una lista cerrada (`_parts_catalog_meta`) antes de
  tocar SQL dinámico; `PARTS_CATALOGS` es su espejo y el test de
  `sql-parity` los compara. Todas piden `parts.catalog.write` y auditan con
  `parts_catalog_created|updated|deleted` (visibles en `/actividad`).
- Además de las RPC hay políticas RLS de escritura por `parts.catalog.write`
  (defensa en profundidad, como `document_types`); una escritura directa pasa
  la RLS pero no deja auditoría — la UI usa siempre las RPC.

## El flujo (B2a la base, B2b la pantalla)

Cada repuesto (no el proyecto) recorrerá un flujo propio de fases (§1.1, §6.8).
Lo que existe hoy:

- **Cuatro tablas, sin ninguna fila** (el dueño carga las fases desde la UI):
  `part_states`, `part_state_transitions` (sin lista de roles propia),
  `part_state_requirements` (documento o dato, con la misma forma que
  `vehicle_state_requirements`) y `part_state_allowed_roles` (§4.3: roles que
  pueden mover un ítem hasta una fase; cualquier rol, también los de sistema).
- **Once RPC `*_part_state*`** con la misma firma y los mismos SQLSTATE que las
  de vehículos (`create/update/reorder/delete_part_state`,
  `add/remove_part_state_transition`, `add/remove_part_state_requirement`,
  `set_part_state_requirement_blocking`/`_shape`, `set_part_state_allowed_roles`),
  todas con `flows.parts.write`. Lo fija
  `configuracion/lib/flow-config-twins.sql-parity.test.ts`.
- **`part_state_allowed_roles` se escribe sólo por RPC**, con dominancia (§4.5),
  sin política de escritura: es el desvío de A7a.
- **Borrar una fase cascadea** transiciones, requisitos y roles concedidos,
  como vehículos (`20261002150000`, B2b): el diálogo cuenta lo que se va y la
  auditoría guarda los conteos. Rechaza la fase inicial y, desde B3a, una fase
  con repuestos parados en ella o con repuestos que la tienen en su historial
  (23514, en ese orden y con el mismo SQLSTATE que `delete_vehicle_state`); las
  FK de `part_items` y del historial hacia `part_states` son `RESTRICT`: un
  repuesto nunca se va con su fase.
- **El catálogo de datos evaluables nace vacío** (`_part_state_requirement_fields()`,
  espejo `PART_FLOW_FIELDS` en `configuracion/lib/flow-fields.ts`): por ahora sólo
  hay requisitos de documento, y la pantalla no ofrece «Dato». **B3b** lo llena
  junto con el evaluador (`_part_item_field_is_set`): B3a creó `part_items`, pero
  una clave sin evaluador frenaría ítems de golpe.
- **La pantalla** es la pestaña **Repuestos** de `/configuracion/flujos`
  (`?flujo=repuestos`), de la feature `configuracion`: la misma pantalla que
  vehículos, con la tabla de capacidades por flujo (`FLOW_CAPABILITIES`). Sin
  logística, demora, vitrina, portal ni «cuenta como llegada»; roles sólo por
  fase y sin exención (§4.3), con el aviso «nadie puede mover hasta acá». Entra
  quien tiene `flows.parts.write` (o es dueño/admin, en solo lectura); el
  enlace «Flujo de fases» de la sidebar sólo aparece con esa clave. Los tipos de
  documento que piden las fases se siguen cargando acá, en `/repuestos/catalogos`.

## Proyectos e ítems (B3a: sólo la base)

Un **proyecto** es un vehículo para el que se compran repuestos; un **ítem** es
un repuesto (una fila del Excel) y **es el ítem el que recorre el flujo**, no el
proyecto (§6.8). Lo que existe hoy es la base de datos; no hay queries, actions
ni pantallas (B4).

- **Cuatro tablas, sin ninguna fila**: `part_projects`, `part_items`,
  `part_item_state_history` y `part_item_notes` (borrado suave). Migración
  `20261002190000`; el verbo `part_project_deleted` va en `20261002180000`.
- **RLS por clave** (§6.7): leer con `parts.project.read`, escribir con
  `parts.project.write`. Toda política es `TO authenticated`; `anon` no tiene
  ningún privilegio. **Ninguna de las cuatro tiene DELETE directo**, y el
  historial no tiene escritura alguna.
- **El cliente es un dato propio** (decisión #1, respondida por el dueño):
  `client_name` (obligatorio) y `client_phone` (opcional) viven en el proyecto;
  `lead_id` es un vínculo opcional (`ON DELETE SET NULL`). **Quién ve
  `client_phone`: cualquiera con `parts.project.read`** — hoy owner y admin, y
  cualquier rol aditivo que reciba la clave. La protección de teléfono por asesor
  de `leads` no se aplica a este dato. El lead vinculado se muestra **por la RLS
  de leads**: quien no lo ve, ve los datos propios; ninguna función de repuestos
  lee `leads` (lo mide la sonda).
- **Ningún costo en `part_items`** (§6.2): `price` es el precio **al cliente**.
  Los costos son B7, con su propia política.
- **`parts.item.advance` no es decorativa**: `current_state_id`, `project_id` y
  `created_by` **no se pueden actualizar directo** (UPDATE por columna, el patrón
  de `tasks`), el alta sólo entra a una fase **inicial y activa** (política de
  INSERT) y el historial no se escribe por la API. La única puerta para mover de
  fase será la RPC de B3b. Consecuencia: **una columna nueva de `part_items` no es
  editable hasta que se le da su `GRANT UPDATE`**; el test nombra las que faltan.
- **Un proyecto por vehículo, con mensaje legible**: un trigger `SECURITY DEFINER`
  (`trg_part_projects_vehicle_unique`) da «Ese vehículo ya tiene un proyecto de
  repuestos…» (23505) sin decir cuál es; el índice único parcial es el respaldo
  ante dos altas simultáneas.
- **Borrar un proyecto: `delete_part_project`** (`parts.project.write`). Con
  repuestos rechaza con un mensaje legible (23514); la FK `part_items.project_id`
  es `RESTRICT` y es el respaldo, y la función traduce también el 23503 de los
  hijos futuros (compras, pagos, cotizaciones). Cerrar (`closed_at`) archiva.
- **Papelera (§7)**: `part_projects.vehicle_id` es `SET NULL` y está clasificada
  `queda` en `TRASH_FOREIGN_KEYS`. Un vehículo en la papelera **no esconde su
  proyecto**, que conserva la foto (`vehicle_label`, `vin`); restaurar no toca
  nada y al purgarlo `vehicle_id` pasa a `NULL`. `trash-readers.ts` no cambió:
  ninguna función nueva nombra una tabla de la papelera.
- **RPC de contactos (§3.4)**: `parts_contact_options(p_purpose)` y
  `parts_contact_names(p_ids)`, gate `parts.project.read` (sin ella, 42501).
  Devuelven **sólo `id` y nombre** de empresas compartidas (nunca teléfono, email
  ni notas); `names` se acota a los ids de la página y a empresas que algún
  repuesto usa, y sigue nombrando una empresa que pasó a privada.
- Lo que **no** está: `change_part_item_state(s)`, `_part_item_field_is_set` y el
  catálogo de campos (B3b); `create_parts_contact`; cualquier DELETE de ítems,
  notas o historial (B8/B13 lo decidirán).
- **Antes de B4** (cuando los ítems puedan existir): `deletePort` y
  `deleteEmpresa` tienen que sumar `part_items` a su conteo de impacto (las FK a
  puertos y empresas son `SET NULL`, como las de `vehicle_transport`).

## ## Dependencias

- **De otras features**: `auth` (`requireProfile`, `getEffectivePermissions`,
  `ProfileProvider`), `configuracion` solo por enlace (`/configuracion/flujos`).
  Ninguna importación contra el barrel de otra feature.
- **Compartido** (`src/components`, `src/lib`): `Drawer`, `Modal`/`useConfirm`,
  `Field`/`PageHeader`, `navLinkClass`, `ThemeToggle`, `lib/layout/nav.ts` (el
  ítem «Repuestos» con `permission: 'parts.project.read'`).
- Nadie depende de `repuestos` todavía.

## Tests

- `lib/parts-catalogs.sql-parity.test.ts`: la lista de catálogos de la base es
  la de TypeScript; cada RPC pide candados de sesión y luego
  `parts.catalog.write`, es `SECURITY DEFINER` con `search_path` fijo y no deja
  llegar `p_catalog` al SQL dinámico sin pasar por la lista cerrada; las
  políticas leen con `parts.project.read` y escriben con `parts.catalog.write`.
- `lib/part-projects.sql-parity.test.ts` (B3a): un `describe` por caso del pedido,
  apoyado en la sonda `test/sql-parity/part-projects-probe.ts` (actores reales, RPC
  reales, dentro de un `BEGIN … ROLLBACK`): sin `parts.project.read` no se lee
  ninguna fila; con read pero sin write no se crea ni se edita; un segundo
  proyecto para el mismo vehículo; borrar con repuestos; el vehículo en la
  papelera (antes, dentro, restaurado y purgado); contactos sin teléfono, email ni
  notas; el lead vinculado por la RLS de leads.
- `lib/catalog-entries.test.ts`, `lib/parts-nav.test.ts`,
  `components/catalogos/catalog-card.test.tsx`.
- E2E (`e2e/repuestos-seccion.spec.ts`): owner, asesor sin la clave y asesor con
  un rol aditivo que solo tiene `parts.project.read`; el cajón móvil a 390 px.
- E2E (`e2e/repuestos-flujo.spec.ts`, B2b): el owner arma las doce fases con sus
  transiciones por el selector `?flujo=repuestos` y borra una viendo cuántas
  transiciones se van; un rol aditivo que solo tiene `flows.parts.write` entra,
  ve sólo la pestaña Repuestos y edita (390 px, sin scroll de lado); un asesor
  sin ninguna de las dos claves recibe 404.

## Puntos de extensión

- **Un catálogo nuevo**: migración (tabla + RLS + fila en `_parts_catalog_meta`),
  entrada en `PARTS_CATALOGS` y en `getPartsCatalogs`; el test de paridad
  avisa si falta alguna.
- **Más rutas de la sección** (B3 en adelante): una página en
  `src/app/(repuestos)/` hereda el gate del layout; el ítem de nav va en
  `PARTS_NAV` (con `permission` si lleva clave propia). El enlace a
  `/configuracion/flujos?flujo=repuestos` ya está (con `flows.parts.write`, B2b);
  el de `/configuracion/cotizacion` se suma con `parts.quote_config.write` (B9).
- **`getPartsPermissions().canConfigureFlow`** es la clave `flows.parts.write`
  (desde B2b), la misma que gatea la pestaña Repuestos de
  `/configuracion/flujos`.
