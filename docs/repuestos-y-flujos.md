# Repuestos y flujos configurables

Diseño de cuatro cambios que se piden juntos porque se tocan entre sí:

1. `/configuracion/flujos` gobierna a los vehículos **y** a un módulo nuevo de
   repuestos (hoy un Excel).
2. Un requisito para entrar a una fase puede ser un **documento** (con tipos de
   archivo y cantidad admitidos) o un **dato** (naviera, puerto de
   origen/destino, contenedor…).
3. Navieras y puertos quedan conectados al vehículo y al repuesto.
4. `/configuracion/roles` arma roles con permisos por módulo (logística,
   flujos, repuestos…).

Esto es **diseño, no implementación**. No hay migración, ni componentes, ni
actions: el SQL que aparece es ilustrativo (predicados sueltos, no DDL) y vive
sólo en este documento. Todo lo que dice «hoy» fue leído contra
`supabase/migrations/` y `src/` el 2026-10-01, no contra la memoria ni contra la
base de producción.

**Decisiones ya tomadas que este documento no discute**:

- Cada vehículo es un **proyecto de repuestos**: se vincula a `vehicles` si
  existe; si no, admite un vehículo externo con datos mínimos.
- Los permisos nuevos son **aditivos** sobre dueño/admin/asesor; las Fases 4–7
  del RBAC siguen diferidas (`docs/rbac/README.md`, «Alcance acotado»).
  Repuestos, por nacer nuevo, se hace cumplir **por clave** desde el primer día.
- Las listas del Excel pasan a **catálogos configurables**, no a enums ni
  CHECKs.
- Rutas: sección propia de repuestos (misma forma que `(logistica)`, con su
  layout y sidebar) con su detalle de vehículo, `/cotizaciones-repuestos/nuevo`,
  y la configuración del cotizador en `/configuracion/cotizacion`.
- Migraciones: producción tiene datos reales y local es de ejemplo. Sólo
  estructura, cero UUIDs literales, aditivas. Única excepción de datos: filas de
  catálogo imprescindibles (claves de permiso), idempotentes y referenciando
  roles por `key`. Todo backfill sale de `INSERT … SELECT` sobre filas
  existentes y es no-op la segunda vez.

---

## 0. El modelo en una página

Palabras que el resto del documento usa con significado preciso:

- **Flujo**: un grafo de fases con sus transiciones y requisitos. Hay dos:
  **vehículos** (el de hoy) y **repuestos** (nuevo).
- **Fase**: una fila de `vehicle_states` (flujo de vehículos) o de
  `part_states` (flujo de repuestos).
- **Requisito**: condición para **entrar** a una fase. Es de tipo `document`
  (archivos aprobados de un tipo, con formatos y cantidad) o `field` (un dato
  cargado).
- **Proyecto**: un vehículo para el que se compran repuestos
  (`part_projects`). Equivale al bloque de filas de un vehículo en el Excel.
- **Ítem**: un repuesto (`part_items`). Equivale a una fila del Excel. **Es el
  ítem el que recorre el flujo de repuestos**, no el proyecto.
- **Concesión de rol**: fila que habilita a un rol a mover algo hasta una fase
  (o por una transición).

Las cinco preguntas que este diseño tenía que contestar:

| Pregunta                                                              | Respuesta                                                                                                                                            | Dónde |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| ¿Un motor de flujo compartido o dos?                                  | **Un motor, dos catálogos de fases**: mismo modelo de requisito y de roles, misma pantalla, mismo contrato de RPC; tablas de fases separadas.        | §1    |
| ¿El flujo de repuestos lo recorre cada repuesto, el proyecto o ambos? | **Cada repuesto** (como el Excel). El estado del proyecto se **deriva** de sus ítems; los hechos del proyecto entran como datos en los requisitos.   | §6.8  |
| ¿Qué pasa con un proyecto cuando su vehículo va a la papelera?        | **Se queda visible**: el vínculo es de tipo «queda» (`SET NULL` al purgar) y el proyecto conserva una foto mínima del vehículo.                      | §7    |
| ¿Cómo se conecta «llegada del vehículo» con su fase logística?        | Una fase del flujo de vehículos se marca como «llegada para repuestos»; la fecha sale del historial de esa fase, la estimada de `vehicle_transport`. | §8    |
| ¿XCell se extrae a `src/components` o se adapta?                      | **Se extrae el núcleo de presentación** a `src/components/ui/`; cotizaciones conserva un envoltorio con las props de hoy.                            | §9.4  |

### 0.1 Hechos del código que deciden el diseño

- `change_vehicle_state()` (`20260907123007_remote_schema.sql:1098-1184`) usa
  `coalesce(v_transition.allowed_roles, v_dest.allowed_roles)` (`:1130`),
  exime a owner/admin por `get_my_role()`, y evalúa sólo requisitos
  **bloqueantes** del estado destino como «existe al menos un
  `vehicle_documents` aprobado y vivo de ese tipo». El rechazo es un `P0001`
  sin código: `Faltan documentos obligatorios para "%": %` (`:1162`), y la UI
  lo muestra tal cual (`logistica/components/chain/advance-cell.tsx:22-23`).
- `vehicle_state_requirements` (`remote_schema.sql:10801`) es sólo
  `state_id + document_type_id NOT NULL + is_blocking + notes`, con
  `UNIQUE(state_id, document_type_id)`. Su política
  `"vehicle_state_requirements: gestionar"` es `FOR ALL` por
  `logistics.state_config.write` (`:15662`): la RPC no es la única puerta de
  escritura.
- **45 archivos de `src/`** (43 sin contar tests) leen `vehicle_states`, y una
  decena de funciones/vistas SQL vivas lo hacen dando por hecho que toda fila es
  una fase de vehículo (cadena, bandeja, explicador, portal, vitrina web).
- `vehicle_states.allowed_roles` y `vehicle_state_transitions.allowed_roles`
  son `user_role[]` (el enum de 3 valores). **Todas** las transiciones sembradas
  traen su propia lista (`supabase/seed/01_base.sql:469+`,
  `02_catalogos.sql:130-141`, casi todas `{owner,admin}`), así que la casilla
  «Los asesores también pueden» del inspector
  (`flujos/flow-inspector.tsx:600-631`) no tiene efecto sobre ellas — el propio
  texto lo advierte («cuando la transición de entrada no define una regla más
  específica»), pero la pantalla no dice cuáles la definen.
- `shipments` une naviera y puertos (`remote_schema.sql:10427`), no tiene
  columna de contenedor, y la política del 2026-09-23
  (`src/features/logistica/README.md`, **revocada el 2026-10-05**) prohibía volver a
  proyectarlo en cualquier UI. Cada vehículo tiene a lo sumo un embarque activo
  (`shipment_vehicles_active_vehicle_uq`, `:13104`).
- `contact_categories` no tiene `key` (sólo `name` único) y tanto categorías
  como empresas son de admin/owner por rol (`:14709`, `:14716-14730`,
  `can_access_contact_company` en `:620`).
- `permissions` es «FIJO POR CÓDIGO» (`:9807`), sin política de escritura; la
  matriz de `/configuracion/roles` agrupa por la columna `module`
  (`roles/permission-matrix.tsx:47`) con etiquetas en
  `configuracion/lib/roles-ui.ts:8-11`.
- `NavItem.permission` existe (`src/lib/layout/nav.ts:30`) y **ningún ítem lo
  usa** todavía.
- `XCell` importa `useLive`, `useQuoteDefaults`, `isVersionedQuoteSetting`,
  `IMPORT_SOURCE_LABEL` y `QuoteDefaultModal`
  (`cotizaciones/components/x-cell.tsx:6-13`); su ⚙ sólo sabe escribir
  `app_settings` y `quote_formula_versions`.

---

## 1. El motor de flujo: uno, con dos catálogos de fases

### 1.1 Qué se comparte y qué no

| Pieza                                                                             | Vehículos                                                   | Repuestos                                                                                    | ¿Compartido?                                   |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Fases                                                                             | `vehicle_states`                                            | `part_states`                                                                                | No (tablas separadas)                          |
| Transiciones                                                                      | `vehicle_state_transitions`                                 | `part_state_transitions`                                                                     | No                                             |
| Requisitos                                                                        | `vehicle_state_requirements`                                | `part_state_requirements`                                                                    | **Mismo modelo** (§2), tablas separadas        |
| Historial                                                                         | `vehicle_state_history`                                     | `part_item_state_history`                                                                    | No                                             |
| Tipos de documento                                                                | `document_types`                                            | `part_document_types`                                                                        | No (permisos y explorador de archivos propios) |
| Concesiones de rol                                                                | `vehicle_state_allowed_roles`, `…_transition_allowed_roles` | `part_state_allowed_roles`                                                                   | **Mismo modelo** (§4)                          |
| RPC de configuración (crear, editar, reordenar, borrar, transiciones, requisitos) | las de hoy                                                  | `*_part_state*` con la misma firma y los mismos códigos (`PT409`, `23505`, `23514`, `42501`) | **Mismo contrato**                             |
| RPC de cambio de fase                                                             | `change_vehicle_state`                                      | `change_part_item_state(s)`                                                                  | Misma secuencia (§2.2), evaluador por entidad  |
| Modelo TS                                                                         | `configuracion/lib/flow-model.ts`                           | el mismo, con capacidades por flujo (§1.3)                                                   | **Sí**                                         |
| Pantalla                                                                          | `FlujosScreen`                                              | la misma, con `?flujo=repuestos`                                                             | **Sí**                                         |

**El contrato del conflicto de edición concurrente (`PT409`).** Toda RPC con bloqueo
optimista —un valor esperado (`p_expected_updated_at`, `p_expected_state_id`, …) que se
compara con el actual— levanta, si no coinciden, **SQLSTATE `PT409`** con el mensaje
«… cambió en otra pestaña o por otra persona … Recargá …». **Nunca `40001`**:
PostgREST reintenta toda transacción que termina en `40001`, y un valor esperado viejo
no se resuelve reintentando, así que la petición colgaba 60 s y el mensaje no llegaba
(medido, B3b). `PTxyz` sale como HTTP `xyz` sin reintento: 409, en milisegundos. Es el
mismo contrato en las RPC de vehículos y en sus gemelas de repuestos, y lo fija
`src/lib/db-conflict.sql-parity.test.ts` (ninguna función de `public` levanta `40001`).
En la app se reconoce con `isConflictError`/`conflictFlag` de `src/lib/db-conflict.ts`,
no leyendo la redacción. Un `40001` que genere Postgres por sí mismo bajo aislamiento
fuerte sigue siendo transitorio y se reintenta. Detalle y mediciones: `docs/DECISIONES.md`,
«Conflictos de edición concurrente».

`FlujosScreen` ya recibe sus 14 acciones por props desde la página
(`flujos-screen.tsx:62-101`): la página pasa las de vehículos o las de repuestos
según el flujo. No hace falta un despachador genérico en SQL.

### 1.2 Alternativa descartada: una columna `flow` en `vehicle_states`

Compartiría tablas y RPC de configuración, pero:

1. **45 archivos de `src/`** y una decena de funciones SQL vivas leen
   `vehicle_states` asumiendo que toda fila es una fase de vehículo. Cada uno
   tendría que filtrar por flujo **antes** de que exista la primera fase de
   repuestos, y uno olvidado muestra «COMPRANDO» en el filtro de estados de
   `/vehiculos` sin que ningún test lo note.
2. **6 columnas sólo tienen sentido para vehículos** (`is_logistics_phase`,
   `stale_after_days`, `is_public_listing`, `is_client_visible`,
   `client_label`, `client_description`) y harían falta CHECKs para que una
   fase de repuestos no las active.
3. `vehicles.current_state_id`, `vehicles.auction_auto_state_id` y
   `vehicle_state_history` podrían apuntar a una fase de repuestos sin un
   trigger o una FK compuesta que lo impida.
4. La sección `state_transition` de `scripts/rbac-smoke.sh` enumera todas las
   transiciones: las de repuestos aparecerían en la baseline de vehículos.
5. **El evaluador es por entidad igual**: los documentos y los datos de un
   repuesto viven en otras tablas. Compartir la tabla de fases no ahorra el
   código que de verdad importa.
6. El nombre mentiría para siempre (`vehicle_states` con fases de repuestos).

Tablas separadas son aditivas por construcción: ningún lector de hoy cambia.
El costo es duplicar ~10 RPC de configuración delgadas; se mitiga con el mismo
contrato y con tests de paridad (§11.4).

### 1.3 Capacidades por flujo

`flow-model.ts` recibe el flujo y una tabla de capacidades que decide qué
secciones muestra el inspector:

| Sección del inspector                         | Vehículos                                           | Repuestos                         |
| --------------------------------------------- | --------------------------------------------------- | --------------------------------- |
| Nombre y aspecto, orden, transiciones         | sí                                                  | sí                                |
| Qué pide para entrar (documento o dato)       | sí                                                  | sí                                |
| Quién puede mover hasta acá                   | enum + roles adicionales, por fase y por transición | roles (cualquiera), sólo por fase |
| Participación en logística, alerta por demora | sí                                                  | no                                |
| Vitrina del sitio público, portal del cliente | sí                                                  | no                                |
| «Cuenta como llegada para repuestos»          | sí (§8)                                             | no                                |

Las validaciones de `buildFlowChecks` (sin salida, orden duplicado,
inalcanzable, acumula, sin requisito, sólo avisan) aplican a los dos; «umbral»
sólo a vehículos.

---

## 2. Requisitos: documento o dato

### 2.1 Modelo

Las dos tablas de requisitos (`vehicle_state_requirements`, que se altera, y
`part_state_requirements`, que nace así) tienen:

| Columna                | Tipo                                                        | Regla                                                                                   |
| ---------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `kind`                 | `text not null default 'document'`, CHECK `document\|field` | Los tipos son cableado de código (cada uno tiene su evaluador), no una lista del Excel. |
| `document_type_id`     | pasa a admitir NULL                                         | CHECK: no nulo ⇔ `kind = 'document'`. Es **la única relajación** de todo el diseño.     |
| `field_key`            | `text null`                                                 | CHECK: no nulo ⇔ `kind = 'field'`. `UNIQUE(state_id, field_key)`.                       |
| `min_files`            | `int not null default 1`, CHECK `≥ 1`                       | Sólo documentos.                                                                        |
| `max_files`            | `int null`, CHECK `≥ min_files`                             | `NULL` = sin tope.                                                                      |
| `allowed_mime_types`   | `text[] null`                                               | `NULL` = lo que acepte el bucket. Si no, subconjunto del bucket (§2.4).                 |
| `is_blocking`, `notes` | las de hoy                                                  | Sin cambios.                                                                            |

**Los formatos y la cantidad van en el requisito, no en el tipo de
documento**, como lo pidió el dueño («un documento con tipos de archivo y
cantidad admitidos»). La subida no necesita saber para qué requisito es un
archivo: el filtro se aplica al evaluar. La pantalla de subida sí ayuda: muestra
lo que pide la próxima fase («PDF · 2 a 4 archivos»).

Las filas existentes quedan con `kind = 'document'`, `min_files = 1`,
`max_files = NULL`, `allowed_mime_types = NULL` por los `DEFAULT` de las
columnas nuevas (sin `UPDATE`), lo que reproduce exactamente la regla de hoy.

### 2.2 Cómo evalúa la base cada tipo

Secuencia de `change_vehicle_state` y `change_part_item_state` (la de
vehículos conserva su firma y su orden):

1. autenticado y no bloqueado;
2. (repuestos) `has_permission('parts.item.advance')`, si no `42501`; la fila
   del ítem se toma `FOR UPDATE` y, si se pasa `p_expected_state_id` distinto
   del actual, `PT409` (el conflicto de edición concurrente; ver §1.1);
3. destino existe y está activo;
4. transición `actual → destino` existe (o el destino es inicial si no hay
   estado);
5. roles (§4);
6. **requisitos bloqueantes del destino**, según su tipo;
7. actualizar, historial con nota, `audit_logs`, notificación (vehículos).

**Documento** — se cumple si la cantidad de archivos **aprobados**, **vivos**,
del tipo pedido y con un formato admitido está entre `min_files` y
`max_files`:

```sql
-- ilustrativo
select count(*) from vehicle_documents vd          -- part_item_documents en repuestos
 where vd.vehicle_id = :vehiculo
   and vd.document_type_id = r.document_type_id
   and vd.status = 'approved' and vd.deleted_at is null
   and (r.allowed_mime_types is null or vd.mime_type = any(r.allowed_mime_types));
-- cumple: count >= r.min_files and (r.max_files is null or count <= r.max_files)
```

Subido-sin-aprobar no cuenta (igual que hoy: aprobar desbloquea, subir no).
Pasarse de `max_files` también deja el requisito sin cumplir, con un motivo
explícito («hay 6, se admiten hasta 4»): el tope es parte de lo que la fase
pide, y la pantalla de subida lo advierte antes.

**Dato** — se cumple si `_vehicle_field_is_set(:vehiculo, r.field_key)` (o
`_part_item_field_is_set(:item, r.field_key)`) devuelve verdadero: la fuente no
es nula y, si es texto, no está en blanco. Una FK cuya fila apuntada se borró
(`ON DELETE SET NULL`) deja el dato sin cargar.

**No bloqueante** — no frena: sigue siendo aviso en el progreso de documentos y
en el inspector, como hoy.

**Cuándo** — se evalúa al **entrar** a la fase. Rechazar un documento después no
hace retroceder a nadie (igual que hoy). _(Desde H2, 2026-10-04, la base además
rechaza **vaciar** ese dato o **quitar** ese documento mientras la entidad siga en
la fase: `docs/DECISIONES.md`, «H2 de la auditoría de coherencia». Y desde H3, 2026-10-05, quien
queda **fuera de regla** —un requisito agregado o vuelto bloqueante con gente adentro, un documento
rechazado, el transporte heredado que vacía otro flujo— se lista en el inspector de la fase y en su
ficha: `docs/DECISIONES.md`, «H3 de la auditoría de coherencia».)_

### 2.3 Catálogo de datos evaluables

Fijo por código: cada clave tiene una fuente concreta y su evaluador. Las claves
llevan prefijo de origen para que se lean solas en la auditoría.

**Flujo de vehículos** (`_vehicle_field_is_set`):

| Clave                         | Etiqueta          | Fuente                                  |
| ----------------------------- | ----------------- | --------------------------------------- |
| `transport.carrier`           | Naviera           | `vehicle_transport.carrier_company_id`  |
| `transport.origin_port`       | Puerto de origen  | `vehicle_transport.origin_port_id`      |
| `transport.destination_port`  | Puerto de destino | `vehicle_transport.destination_port_id` |
| `transport.container_number`  | Contenedor        | `vehicle_transport.container_number`    |
| `transport.booking_reference` | Booking / BL      | `vehicle_transport.booking_reference`   |
| `transport.departed_at`       | Fecha de salida   | `vehicle_transport.departed_at`         |
| `transport.eta`               | Llegada estimada  | `vehicle_transport.eta`                 |
| `vehicle.vin`                 | VIN               | `vehicles.vin`                          |
| `vehicle.current_lead`        | Cliente vinculado | `vehicles.current_lead_id`              |

**Flujo de repuestos** (`_part_item_field_is_set`). Las 14 filas `item.*` entraron
en **B3b**; `project.vehicle_arrived` entró con **B5** (la regla es una sola, §8,
y depende del historial de logística) y `project.client_paid` entró con **B7** (depende
de `part_project_payments`):

| Clave                                                                                 | Etiqueta                                               | Fuente                                   |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------- |
| `item.supplier`, `item.courier`, `item.carrier`, `item.workshop`, `item.us_warehouse` | Proveedor, transportista, naviera, taller, bodega EEUU | FK a `contact_companies` del ítem        |
| `item.tracking_number`, `item.container_number`                                       | Tracking, contenedor                                   | texto del ítem                           |
| `item.transport_mode`                                                                 | Vía                                                    | `part_items.transport_mode_id`           |
| `item.origin_port`, `item.destination_port`                                           | Puertos                                                | FK a `ports`                             |
| `item.departed_at`, `item.eta`, `item.workshop_arrived_at`                            | Fechas                                                 | fechas del ítem                          |
| `item.price`                                                                          | Precio al cliente                                      | `part_items.price`                       |
| `project.client_paid`                                                                 | El cliente pagó                                        | existe un `part_project_payments` (§6.5) |
| `project.vehicle_arrived`                                                             | Llegó el vehículo                                      | derivado (§8)                            |

Agregar una clave es código: una rama en el evaluador SQL, su etiqueta en
`configuracion/lib/flow-fields.ts` y una migración. Un dato «igual a X» (por
ejemplo, vía = marítimo) **no** es un requisito: las bifurcaciones por vía se
modelan con transiciones, no con predicados.

### 2.4 Validación

- **Trigger `BEFORE INSERT OR UPDATE`** en las dos tablas de requisitos, no
  sólo la RPC: la política `FOR ALL` permite escribir directo por la API. Valida
  `field_key` contra la función de catálogo del flujo (una función `IMMUTABLE`
  dentro de un CHECK no se re-evalúa cuando cambia la lista; un trigger sí se
  comporta como la regla que dice ser).
- **Formatos**: `allowed_mime_types` tiene que ser subconjunto de
  `storage.buckets.allowed_mime_types` de `vehicle-files` (hoy PDF + JPEG, PNG,
  WebP, HEIC/HEIF; `20260907130000:167`). El trigger lo lee de ahí: una sola
  fuente. Admitir xlsx o docx sería un `UPDATE` de la fila del bucket, fuera de
  la excepción de datos acordada; si hace falta, es una decisión aparte.
- La pantalla ofrece los formatos agrupados («PDF», «Imágenes») y nunca uno que
  el bucket rechazaría.

### 2.5 Mensajes y espejos

- Para los requisitos con la forma de hoy (`document`, `min_files = 1`, sin tope
  ni formatos), **el mensaje queda byte a byte igual**:
  `Faltan documentos obligatorios para "X": A, B`. Lo leen
  `advance-cell.tsx` y la sección `state_transition` de `rbac-smoke`.
- Los casos nuevos agregan detalle al nombre (`Fotos de carga (1 de 4)`,
  `DUI (sólo PDF)`, `Fotos (hay 6, máx. 4)`) y, si faltan datos, una segunda
  oración: `Faltan datos obligatorios: Naviera, Contenedor` (o, si sólo faltan
  datos, `Faltan datos obligatorios para "X": …`).
- Espejos TS que replican la regla: `logistica/lib/state-transition.ts`
  (`computeTransitionBlock`), `logistica/lib/document-progress.ts`,
  `configuracion/lib/flow-model.ts`. Un test de `sql-parity` fija que las claves
  de `flow-fields.ts` sean exactamente las de la función de catálogo.

### 2.6 Lectores que hay que tocar antes de que la UI cree requisitos de dato

Hoy toda fila de requisito es un documento. Con `document_type_id` nulo:

- **`logistics_chain_summary`** — su CTE `blocked`
  (`20260907170000_chain_summary.sql:341-362`) compara
  `vd.document_type_id = r.document_type_id`: un requisito de dato nunca
  encuentra documento y el vehículo queda **bloqueado para siempre**.
- **`logistics_document_coverage`**, **`logistics_inbox_facts`**,
  **`logistics_document_task_facts`** — contarían requisitos de dato como
  documentos esperados que nunca se aprueban.
- **Auditoría** — `set_state_requirement_blocking` arma el nombre con
  `v_doc_name || ' → ' || …` sin `coalesce`
  (`20260907150000:260,263`): con un dato, el nombre auditado sería `NULL`.
- **TS** — los lectores de `vehicle_state_requirements`:
  `logistica/queries/{transition-context,bulk-transition,logistics-vehicles-list,flow-explainer.client}.ts`,
  `logistica/components/flow-explainer/phase-detail-modal.tsx`,
  `dashboard/{queries/admin-operations,lib/admin-work-queue}.ts`,
  `vehiculos/queries/{vehicle-logistics,vehicle-logistics-reference}.ts`,
  `vehiculos/components/vehicle-detail/document-history-panel.tsx`,
  `configuracion/queries/flujos.ts`, `actividad/lib/target-table-labels.tsx`.
- **Firmas** — `add_state_requirement` gana parámetros: va con `DROP` + `CREATE`
  - grants. Un `CREATE OR REPLACE` con otra firma deja dos sobrecargas ambiguas.

Por eso el plan (§12) separa: primero los lectores toleran filas de dato
(**A5a**), después la base las evalúa (**A5b**), y recién después la UI permite
crearlas (**A6**).

---

## 3. Navieras, puertos y contenedor: a nivel vehículo e ítem

### 3.1 `vehicle_transport` (1:1 con `vehicles`)

| Columna                                           | Tipo / FK                                               |
| ------------------------------------------------- | ------------------------------------------------------- |
| `vehicle_id`                                      | PK, FK → `vehicles` `ON DELETE CASCADE`                 |
| `carrier_company_id`                              | FK → `contact_companies` `ON DELETE SET NULL` (naviera) |
| `origin_port_id`, `destination_port_id`           | FK → `ports` `ON DELETE SET NULL`                       |
| `container_number`, `booking_reference`           | `text`                                                  |
| `departed_at`, `eta`                              | `date`                                                  |
| `notes`, `updated_by`, `created_at`, `updated_at` |                                                         |

- **Tabla nueva y no columnas en `vehicles`**: el backfill tiene que ser
  `INSERT … SELECT` (columnas nuevas en `vehicles` pedirían un `UPDATE`), y
  `vehicles` carga triggers de auditoría y políticas que no hace falta tocar.
- **Backfill**: `INSERT … SELECT` desde `shipment_vehicles` activos
  (`removed_at is null`) ⋈ `shipments`, `ON CONFLICT (vehicle_id) DO NOTHING`.
  Es determinista porque hay a lo sumo un embarque activo por vehículo.
  `reference` → `booking_reference` (la UI lo rotula «Referencia (booking /
  BL)»); `departure_at`/`eta` se convierten a `date` en la zona de Bolivia
  (`docs/DECISIONES.md`, entrada 2026-09-09 «se anclan a medianoche de Bolivia»). `container_number` arranca vacío:
  `shipments` no tiene esa columna. `arrived_at` no se copia: la llegada es una
  fase, no un dato.
- **Después del backfill, la verdad es `vehicle_transport`**. Editar un embarque
  en las rutas de mantenimiento no se sincroniza (es aceptado: esas rutas sólo
  existen para limpiar agrupaciones).
- **RLS**: `SELECT` como `vehicle_documents` (`logistics.read.all` o
  `can_access_vehicle_logistics(vehicle_id)`); escritura con
  `logistics.transport.write`. Hijo **restrictiva** de la papelera (§7).
- `vehicles.port_id` **no se toca**: todavía lo leen el filtro «Puerto» de
  `/vehiculos` (`vehiculos/lib/vehicles-filters.ts`,
  `queries/vehicles-list.ts:167`), la vista `quote_picker_vehicles` y
  `deletePort`. Qué significa en producción es la decisión abierta #5.
- `deletePort` (`configuracion/actions/port-actions.ts:67`) y `deleteEmpresa`
  (`contactos/actions/empresa-actions.ts`) suman las FK nuevas a su conteo de
  impacto. Las FK a empresas van con `ON DELETE SET NULL`, como
  `shipments.carrier_company_id` y `vehicle_expenses.contact_company_id`.

### 3.2 En el ítem

`part_items` lleva las mismas columnas (naviera, puertos, contenedor, salida,
llegada estimada) más las propias del Excel (tracking, transportista, vía,
bodega EEUU). No hay una tabla de «envíos» de repuestos: la hoja «llegada
marítima» es **una vista agrupada por contenedor** (`/repuestos/contenedores`,
§10), no una entidad. Así no se reconstruye un `shipments` paralelo.

### 3.3 Qué empresa es naviera, taller, proveedor…

`contact_categories` gana `purpose_key text null unique`, con CHECK sobre
`naviera | taller | proveedor_repuestos | bodega_eeuu | courier`. Es cableado de
código (qué selector se alimenta de qué categoría), no una lista del Excel: los
valores (Maersk, MSC, USPS, FedEx, el taller de turno…) siguen siendo filas
configurables de `contact_companies`.

- Se marca desde `/configuracion/contactos` → Categorías («Se usa como: —
  / Naviera / Taller / …»). La migración no siembra nada: la categoría
  «Naviera» que existe en local (`supabase/seed/02_catalogos.sql:363`) se marca
  desde la UI en cada ambiente.
- Un selector sin categoría marcada muestra todas las empresas compartidas con
  el aviso «Marcá qué categoría son las navieras en Contactos».

### 3.4 Cómo ve las empresas quien trabaja en repuestos

Las tablas de contactos son de admin/owner **por rol** (categorías, empresas y
el vínculo empresa↔categoría vía `can_access_contact_company`). Una política de
lectura extra sobre `contact_companies` no alcanza (no podría filtrar por
categoría) y expondría teléfono, email y notas. En su lugar, tres RPC
`SECURITY DEFINER`:

| RPC                                          | Gate                  | Devuelve / hace                                                                                         |
| -------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------- |
| `parts_contact_options(p_purpose)`           | `parts.project.read`  | `id, name` de las empresas **compartidas** de la categoría con ese propósito.                           |
| `parts_contact_names(p_ids uuid[])`          | `parts.project.read`  | `id, name` sólo de empresas referenciadas por filas de repuestos; acotada a los ids de la página.       |
| `create_parts_contact(p_purpose, p_name, …)` | `parts.catalog.write` | Alta rápida de una empresa compartida, ya vinculada a la categoría del propósito (falla si no hay una). |

Editar o borrar empresas sigue siendo de `/configuracion/contactos`. Si el dueño
pasa una empresa a privada, deja de ofrecerse en los selectores, pero los ítems
que ya la referencian siguen mostrando su nombre por `parts_contact_names`.

### 3.5 Lo que no se hace

Ninguna pantalla de Repuestos lee, nombra ni enlaza `shipments`,
`customs_declarations` ni sus rutas. La única lectura de `shipments` es el
backfill único de §3.1, dentro de la migración. (La política del 2026-09-23 que lo
exigía para toda la aplicación se revocó el 2026-10-05; esta sección sigue valiendo para
Repuestos porque el transporte del repuesto sale de `vehicle_transport`.)

---

## 4. Roles por fase

### 4.1 Hoy

- El enum `user_role` sólo tiene `owner`, `admin`, `advisor`. Un rol RBAC
  aditivo (por ejemplo, «Encargado de repuestos» sobre asesor) **no puede
  habilitar una transición**.
- La Fase 6 del RBAC (`docs/rbac/00-diseno-rbac.md:1186`) ya diseñó las tablas
  puente `vehicle_state_allowed_roles` y
  `vehicle_state_transition_allowed_roles`, y sigue diferida.
- El espejo TS `vehiculos/lib/state-targets.ts:43-48` ignora la lista de la
  transición y trata `'{}'` como «cualquiera». Es la divergencia ya documentada
  en `00-diseno-rbac.md` §2.6 (punto 6 de la línea 50): a un asesor la UI le
  ofrece destinos que el RPC rechaza.

### 4.2 Vehículos: una porción de la Fase 6, aditiva

- Se crean **ya** las dos tablas puente, **con los nombres de la Fase 6**, FK
  real a `roles` (`ON DELETE RESTRICT`), pero en esta porción **sólo aceptan
  roles no-sistema** (trigger: `roles.is_system = false`). Cuando llegue la Fase
  6 completa, rellena los roles de sistema en esas mismas tablas y levanta la
  restricción; no quedan dos pares de tablas.
- El enum `allowed_roles` **sigue mandando** sobre dueño/admin/asesor, y la
  exención de owner/admin por `get_my_role()` queda igual. No hay backfill.
- **Precedencia**, la misma de hoy: si la transición tiene lista propia (su
  `allowed_roles` no es `NULL`), mandan sus filas puente; si no, las de la fase.

```sql
-- ilustrativo: rama nueva dentro de change_vehicle_state, después de las dos de hoy
or exists (select 1 from user_roles ur
             join <puente> g on g.role_id = ur.role_id
            where ur.user_id = auth.uid()
              and <puente> = case when t.allowed_roles is not null
                                  then vehicle_state_transition_allowed_roles (t.id)
                                  else vehicle_state_allowed_roles (destino.id) end)
```

- **Por qué hace falta tocar las transiciones**: como todas las sembradas traen
  su lista, una concesión sólo a nivel fase no aplicaría a ninguna. El
  inspector muestra cada transición de entrada con su regla efectiva y permite
  editar su lista (asesor + roles adicionales) o volver a «usar la regla de la
  fase» (`allowed_roles = NULL` y sin filas puente). RPC nueva:
  `set_vehicle_transition_roles(p_id, p_allowed_roles user_role[] /* null */, p_role_ids uuid[])`.
  Esto agranda un poco el conjunto que la Fase 6 tendrá que verificar (hoy esas
  columnas «sólo se escriben por migración»); cada cambio queda auditado.
- **Escribir una concesión exige dominancia**:
  `rbac_role_is_dominated_by_me(role_id)`. Sin eso, quien tiene
  `logistics.state_config.write` podría dar poder de avance a un rol que no
  domina, salteando §4.5 del diseño RBAC.
- `rbac_delete_role` (`remote_schema.sql:4707`) cuenta concesiones antes de
  borrar y devuelve un mensaje claro en vez del `23503` crudo de la FK.
- **Espejo TS**: `resolveStateTargets` pasa a la regla real (`coalesce`
  transición/fase, exención de owner/admin, roles adicionales). Es el paso 4 de
  la Fase 6 adelantado porque esta porción toca la misma función, y es **el
  único cambio visible para quien ya usa el sistema**: un asesor deja de ver
  destinos que el RPC ya le rechazaba. Se anuncia como tal. «Qué roles tengo»
  sale de la misma fuente que `getEffectivePermissions()` (perspectiva
  incluida); el servidor usa siempre los roles reales.
- Alcance real: un rol adicional sobre asesor mueve vehículos desde
  `/vehiculos/usa/[id]`. La sección `(logistica)` sigue cerrada a todo lo que no
  sea admin/owner (`(logistica)/layout.tsx:68-71`); abrirla es otra decisión.

### 4.3 Repuestos

- `part_state_allowed_roles(state_id, role_id)`, cualquier rol (también los de
  sistema), FK `ON DELETE RESTRICT`, escritura con dominancia.
- **Sin filas = cualquiera que tenga `parts.item.advance`**. Con filas = además
  hay que tener uno de esos roles. No hay exención por rol: repuestos se hace
  cumplir por clave.
- Las transiciones de repuestos **no** tienen lista propia: la regla vive en la
  fase. La lista por transición de vehículos existe por herencia y §0.1 muestra
  lo confusa que resulta.
- La pantalla advierte si una fase queda restringida a roles que nadie con la
  clave tiene («nadie puede mover hasta acá»).

---

## 5. Catálogo de permisos

### 5.1 Claves nuevas y dónde se hace cumplir cada una

| Clave                                   | Módulo    | Nombre en la matriz                  | Dónde se hace cumplir (base)                                                                                                                                                                                                                                                                                                                | Gate en TS                                                                |
| --------------------------------------- | --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `logistics.state_config.write` (existe) | **flows** | Configurar el flujo de vehículos     | lo de hoy + `rls:vehicle_state_allowed_roles(all)`, `rls:vehicle_state_transition_allowed_roles(all)`, `fn:set_vehicle_state_allowed_roles`, `fn:set_vehicle_transition_roles`                                                                                                                                                              | pestaña vehículos de `/configuracion/flujos`, `denyUnlessCanConfigStates` |
| `flows.parts.write`                     | flows     | Configurar el flujo de repuestos     | `rls:part_states(insert,update,delete)`, `rls:part_state_transitions(insert,delete)`, `rls:part_state_requirements(insert,update,delete)`, `fn:create_part_state`, `fn:update_part_state`, `fn:reorder_part_states`, `fn:delete_part_state`, `fn:*_part_state_transition`, `fn:*_part_state_requirement`, `fn:set_part_state_allowed_roles` | pestaña repuestos de `/configuracion/flujos`, sus actions                 |
| `logistics.transport.write`             | logistics | Editar el transporte del vehículo    | `rls:vehicle_transport(insert,update,delete)`                                                                                                                                                                                                                                                                                               | tarjeta «Transporte»                                                      |
| `parts.project.read`                    | parts     | Ver repuestos                        | `rls:part_projects(select)`, `rls:part_items(select)`, `rls:part_item_state_history(select)`, `rls:part_item_notes(select)`, `rls:part_item_documents(select)`, `rls:part_*` catálogos `(select)`, `rls:vehicle_transport(select, con proyecto)`, `fn:parts_contact_options`, `fn:parts_contact_names`                                      | layout `(repuestos)`, ítem de nav, tarjeta «Repuestos» de la ficha        |
| `parts.project.write`                   | parts     | Crear y editar proyectos y repuestos | `rls:part_projects(insert,update)`, `rls:part_items(insert,update)`, `rls:part_item_notes(insert,update)`, `fn:delete_part_project`                                                                                                                                                                                                         | botones y actions de alta/edición                                         |
| `parts.item.advance`                    | parts     | Mover repuestos de fase              | `fn:change_part_item_state`, `fn:change_part_items_state`                                                                                                                                                                                                                                                                                   | botón «Avanzar», mover por lote                                           |
| `parts.document.write`                  | parts     | Gestionar documentos de repuestos    | `rls:part_item_documents(insert,update,delete)`, `storage:vehicle-files (prefijo parts/)`                                                                                                                                                                                                                                                   | subir, aprobar, rechazar                                                  |
| `parts.cost.read`                       | parts     | Ver costos de repuestos              | `rls:part_purchases(select)`, `rls:part_project_payments(select)`, `rls:part_quotes(select)`, `rls:part_quote_lines(select)`                                                                                                                                                                                                                | `/repuestos/compras`, columnas de costo                                   |
| `parts.cost.write`                      | parts     | Registrar compras y pagos            | `rls:part_purchases(insert,update,delete)`, `rls:part_project_payments(insert,update,delete)`                                                                                                                                                                                                                                               | formularios de compra y pago                                              |
| `parts.quote.write`                     | parts     | Cotizar repuestos                    | `rls:part_quotes(select,update,delete)`, `rls:part_quote_lines(all)`, la lectura de la configuración, `fn:create_part_quote`, `fn:accept_part_quote`; aceptar además pide `parts.project.write`                                                                                                                                             | `/cotizaciones-repuestos/*`                                               |
| `parts.quote_config.write`              | parts     | Configurar el cotizador de repuestos | `rls:part_quote_settings(select,insert)`, `rls:part_logistics_brackets(select,insert,update,delete)`, `rls:part_type_box_rates(select,insert,update,delete)`, `rls:part_box_sizes(select,insert,update,delete)`, `rls:part_types(select)`                                                                                                   | sección «Repuestos» de `/configuracion/cotizacion`                        |
| `parts.catalog.write`                   | parts     | Editar catálogos de repuestos        | `rls:part_conditions(…)`, `rls:part_transport_modes(…)`, `rls:part_types(…)`, `rls:part_origin_countries(…)`, `rls:part_document_types(…)` + sus RPC, `fn:create_parts_contact`                                                                                                                                                             | `/repuestos/catalogos`                                                    |

**Dos correcciones de B2a a la fila de `flows.parts.write`.**
`part_state_allowed_roles` **no** lleva política de escritura: una política por la
clave dejaría insertar concesiones por PostgREST sin la regla de dominancia que
§4.3 exige para escribirlas (el desvío de A7a), así que su única puerta es
`set_part_state_allowed_roles`. Y `part_state_transitions` sólo tiene alta y baja,
sin política de UPDATE: no tienen lista de roles propia, no hay nada que editar.

`part_quotes` y `part_quote_lines` se leen con `parts.quote.write` **o**
`parts.cost.read`: llevan costos. Las fases de repuestos (`part_states` y
compañía) se leen abiertas a `authenticated`, como `vehicle_states`: la
configuración no es secreta.

### 5.2 El módulo «Flujos» y la clave vieja

La matriz agrupa por `permissions.module`, y su único consumidor es esa
agrupación. Para que exista el grupo **Flujos** con «Configurar el flujo de
vehículos» y «Configurar el flujo de repuestos», la fila de
`logistics.state_config.write` cambia `module` a `flows` y su `name`, con un
`UPDATE` de metadatos del catálogo (precedente: `20260912110000` ya le cambió
`name`, `description` y `enforced_at`). **La clave no cambia**: renombrarla
obligaría a tocar todas sus políticas, sus RPC y el guardián del RBAC.

Esa fila rompe la convención `clave = módulo.recurso.acción`, y queda escrito en
su `description` y en DECISIONES. Se descarta agrupar con un mapa en TS
(`roles-ui.ts`) porque dejaría dos fuentes de verdad sobre a qué módulo
pertenece una clave.

`MODULE_LABEL` suma `flows: 'Flujos'` y `parts: 'Repuestos'`. `PermissionKey`
(`src/types/database.ts:53-64`) suma las claves nuevas.

### 5.3 Gates de página que dejan de ser sólo por rol

Si no, una clave nueva tenida por un rol aditivo sobre asesor nunca llega a su
pantalla:

| Página                      | Hoy                                               | Pasa a                                                                                                                               |
| --------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/configuracion/flujos`     | `notFound()` salvo admin/owner (`page.tsx:45-51`) | entra admin/owner o quien tenga `logistics.state_config.write` o `flows.parts.write`; cada pestaña se muestra/escribe según su clave |
| `/configuracion/cotizacion` | `requireRole('admin','owner')` (`page.tsx:36`)    | entra también quien tenga `parts.quote_config.write`; las tarjetas del cotizador de vehículos siguen sólo para admin/owner           |
| Hub `/configuracion`        | `requireRole`                                     | sin cambios: quien sólo configura repuestos llega por los enlaces del sidebar de `(repuestos)`                                       |
| Sección `(repuestos)`       | —                                                 | `getEffectivePermissions().has('parts.project.read')`, no por rol (a diferencia de `(logistica)`)                                    |

### 5.4 Siembra y guardián

- Las filas de `permissions` se insertan con `ON CONFLICT (key) DO NOTHING` y
  `enforced_at` real, en **la misma migración que crea su punto de
  enforcement** (nunca una clave «pendiente» que la matriz ofrezca sin proteger
  nada).
- Concesiones por `roles.key` (`owner`, `admin`), `ON CONFLICT DO NOTHING`, con
  el trigger `rbac_guard_permission_admin_role_permissions` deshabilitado
  alrededor del `INSERT`, como en `20260912110000` (su cabecera explica por
  qué). Propuesta: owner y admin todas, asesor ninguna; los costos son la
  decisión abierta #2.
- `logistics.transport.write` no se siembra por rol sino por `INSERT … SELECT`
  a cada rol que hoy tiene `logistics.shipment.write`: quien gestionaba
  embarques gestiona el transporte del vehículo, incluidos los roles aditivos.
- El guardián (`rbac_guard_permission_admin_exists`) pasa a un **arreglo de
  claves protegidas** («al menos un rol conserva cada una»), partiendo del
  cuerpo de `20260912120000` y con el chequeo antes del retorno anticipado de
  `rbac.admin_before` (ése fue el bug que arregló esa migración). Entran
  `logistics.state_config.write` y `flows.parts.write`. Mismo cambio en el
  chequeo amable de `rbac_set_role_permissions`. Nota: el riesgo «si ningún rol
  conserva la clave, nadie puede volver a otorgarla» vale para **todas** las
  claves por la regla de dominancia; el arreglo deja preparada la extensión.

---

## 6. Modelo de datos de repuestos

Todas las tablas nuevas: `REVOKE ALL … FROM anon` (el default-ACL deja
`EXECUTE`/privilegios a `anon` pese a `REVOKE … FROM PUBLIC`, ver
`docs/PLAN.md` «pg_default_acl»), y `created_by`/`updated_by`/`created_at`/
`updated_at` donde haya edición.

### 6.1 `part_projects` — un proyecto por vehículo

| Columna                                  | Regla                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `vehicle_id`                             | FK → `vehicles` `ON DELETE SET NULL`; único cuando no es nulo (un proyecto por vehículo)                      |
| `vehicle_label`, `vin`                   | `vehicle_label` NOT NULL. Para externos son el dato; para vinculados, la foto copiada al vincular (§7).       |
| `lead_id`, `client_name`, `client_phone` | cliente; cuál es obligatorio y si `client_phone` existe lo define la decisión abierta #1                      |
| `vehicle_arrived_on`                     | `date`, manual, sólo para externos (§8)                                                                       |
| `notes`, `closed_at`                     | cerrar archiva; borrar sólo si no tiene ítems, cotizaciones, compras ni pagos (FK `RESTRICT` desde los hijos) |

**`kind` (B8)**: `vehicle` (el de siempre) o `loose_sale` — una **venta suelta**, un
proyecto _sin vehículo_ (`vehicle_id`, `vin` y `vehicle_arrived_on` nulos, por `CHECK`)
adonde va un sobrante que se vende a otra persona; sus pantallas dicen «Venta suelta» en
vez del vehículo. El tipo no cambia después de crear.

Para un vehículo vinculado, la pantalla muestra siempre los datos vivos del
vehículo mientras se pueda leer; la foto sólo se usa cuando no (papelera o
purgado). Puede quedar desactualizada; la acción «Actualizar datos del
vehículo» la refresca.

### 6.2 `part_items` — un repuesto (una fila del Excel)

Descripción, `part_type_id`, `condition_id` (nuevo original / marca reemplazo /
usado), cantidad, **precio al cliente**, `current_state_id` → `part_states`,
fecha de pedido, proveedor, bodega EEUU, transportista, tracking, vía, naviera,
puertos, contenedor, país de origen, fecha de salida, llegada estimada, taller
destino, llegada a taller, vencimiento AP, orden de origen, observaciones,
`surplus_at`/`surplus_note` (stock).

**Ningún costo vive en `part_items`**. La RLS no puede esconder una columna:
quien tiene `parts.project.read` la leería directo por la API (es la fuga F6 de
`docs/PLAN.md`). Los costos van en tablas con su propia política (§6.5).

### 6.3 Historial y bitácora

- `part_item_state_history`: `item_id` (CASCADE), `from_state_id`,
  `to_state_id`, `changed_by`, `note`, `changed_at`. Lo escribe sólo la RPC de
  cambio de fase.
- `part_item_notes`: `item_id`, `body`, `happened_on date`, autor, borrado
  suave. Es la bitácora del ítem: en el Excel, los ~280 comentarios de celda hacían
  de bitácora del estado; no se importan (decisión #3 de §14, B13 descartado), así
  que arranca vacía y la llena el equipo.
- El drawer del ítem muestra una sola línea de tiempo: transiciones (con su
  nota) y notas sueltas, por fecha. Una nota sólo la modifica o la borra su autor
  (`trg_part_item_notes_author`, B4b) y un repuesto sólo se borra si no tiene
  historial ni notas (`delete_part_item`, B4b).

### 6.4 Documentos de ítems

- `part_item_documents`, mismo formato que `vehicle_documents` (estado
  pending/uploaded/approved/rejected, borrado suave, revisión), con
  `part_document_types`.
- **Bucket `vehicle-files` con prefijo `parts/{proyecto}/{ítem}/…`**. Políticas
  de `storage.objects` nuevas por prefijo con `parts.document.write`, y las de
  logística (`remote_schema.sql:18587-18622`) se acotan a «no `parts/`» para que
  `logistics.document.write` no borre archivos de repuestos. La lectura del
  bucket ya es abierta por bucket y se sirve con URL firmada.
- `storage_object_refcount` (`20260918160000:241`) suma
  `part_item_documents.storage_path` en la rama de `vehicle-files`, y la columna
  entra en `STORAGE_REFERENCE_COLUMNS` como `en-el-mapa`.
- No se crea un bucket propio: sería una fila de datos en `storage.buckets`
  fuera de la excepción acordada.
- Las cuatro capas contra huérfanos de CLAUDE.md aplican: commit diferido,
  rollback si la fila falla, refcount al reemplazar. **No se comprimen
  documentos**, sólo fotos.

### 6.5 Compras y pagos

- `part_purchases`: proyecto, ítem (opcional, `SET NULL`), proveedor, fecha de
  compra, cantidad, costo unitario, total, notas. Es la hoja «compras
  realizadas».
- `part_project_payments`: proyecto, fecha de pago del cliente, monto, notas.
- Las dos con `parts.cost.read` para leer y `parts.cost.write` para escribir.
  El margen del proyecto (precio de los ítems menos compras) se calcula en una
  query con esas mismas claves.

### 6.6 Las listas del Excel, convertidas

| Desplegable del Excel                                                                | Pasa a                                                                                   |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Estado (COMPRANDO … ENTREGADO CLIENTE, PERDIDO)                                      | fases de `part_states`, cargadas por el dueño en `/configuracion/flujos?flujo=repuestos` |
| Taller, proveedor, bodega EEUU, transportista (USPS, FedEx…), naviera (Maersk, MSC…) | empresas de `contact_companies` según el `purpose_key` de su categoría (§3.3)            |
| Vía (aéreo / marítimo / compra en Arica)                                             | `part_transport_modes`                                                                   |
| País de origen                                                                       | `part_origin_countries`                                                                  |
| Condición del repuesto                                                               | `part_conditions`                                                                        |
| Tipo de pieza (para el tamaño de caja)                                               | `part_types`                                                                             |

Los catálogos propios tienen la forma de siempre (`id`, `name` único no vacío,
`description`, `sort_order`, `is_active`, auditoría) y se editan en
`/repuestos/catalogos`. **Ninguna migración inserta sus valores**.

### 6.7 Resumen de RLS

| Tabla                                                | Leer                                             | Escribir                             |
| ---------------------------------------------------- | ------------------------------------------------ | ------------------------------------ |
| `part_projects`, `part_items`, `part_item_notes`     | `parts.project.read`                             | `parts.project.write`                |
| `part_item_state_history`                            | `parts.project.read`                             | nadie directo (`false`); sólo la RPC |
| `part_item_documents`                                | `parts.project.read`                             | `parts.document.write`               |
| `part_purchases`, `part_project_payments`            | `parts.cost.read`                                | `parts.cost.write`                   |
| `part_quotes`, `part_quote_lines`                    | `parts.quote.write` o `parts.cost.read`          | `parts.quote.write`                  |
| catálogos `part_*`                                   | `parts.project.read`                             | `parts.catalog.write`                |
| `part_states`, transiciones, requisitos, concesiones | `authenticated`                                  | `flows.parts.write`                  |
| `part_quote_settings`, tramos, cajas, tamaños        | `parts.quote_config.write` o `parts.quote.write` | `parts.quote_config.write`           |

Las políticas usan `(SELECT has_permission('…'))`, como el resto del repo.

### 6.8 ¿Quién recorre el flujo? Cada ítem

En el Excel, las piezas de un mismo vehículo están en estados distintos a la vez
(una ENTREGADO TALLER, otra RUTA AEREA), y los comentarios cuelgan del estado de
**cada fila**. Un flujo a nivel proyecto duplicaría esa información o la
contradiría. Entonces:

- **El ítem recorre el flujo**: `change_part_item_state(p_item_id,
p_to_state_id, p_note, p_expected_state_id)` y una versión por lote
  `change_part_items_state(p_item_ids, …)` que evalúa cada ítem por separado y
  devuelve ok/motivo por ítem (los que fallan no frenan a los demás).
- **El proyecto no tiene flujo**: su estado se **deriva** (conteo por fase,
  fase más atrasada entre los ítems no finales, «completo» cuando todos están en
  una fase final, cerrado si `closed_at`). Nunca contradice a sus ítems.
- **Los hechos del proyecto** (el cliente pagó, el vehículo llegó) entran como
  datos `project.*` en los requisitos de los ítems (§2.3). Por ejemplo, RUTA
  TALLER puede pedir `project.vehicle_arrived`.
- Un ítem nuevo entra en la fase inicial del flujo; si hay más de una fase
  inicial, el alta pide elegir.

---

## 7. Papelera

`part_projects.vehicle_id` se clasifica en `TRASH_FOREIGN_KEYS`
(`test/sql-parity/manifest.ts`) como **`queda`**, con `ON DELETE SET NULL`.

- **El proyecto no se esconde** cuando su vehículo va a la papelera: tiene plata
  pagada y piezas en tránsito, y esconderlo sería perder el rastro de stock
  real. Mientras el vehículo está en la papelera, la política raíz de
  `vehicles` lo hace ilegible; el proyecto lo muestra como «Vehículo no
  disponible» con su foto (`vehicle_label`, `vin`).
- **Restaurar**: no hay nada que hacer; el vínculo nunca se cortó.
- **Purgar**: la FK pone `vehicle_id` en `NULL` y el proyecto queda como
  vehículo externo con su foto. `_trash_purge_one` sólo aborta ante FK
  `NO ACTION`, así que `SET NULL` es compatible.
- **Aviso al mandar a la papelera**: `_trash_preview` agrega la advertencia
  `repuestos_en_curso` cuando el vehículo tiene ítems fuera de una fase final.
  Efectos que hay que nombrar (y documentar en `docs/papelera-vehiculos.md` §7):
  - un asesor **no puede** mandar ese vehículo a la papelera (`trash_vehicles`
    rechaza al asesor ante cualquier advertencia,
    `20260918140000:390-403`), y su mensaje gana «repuestos en curso»;
  - el borrado **por lotes** lo excluye en silencio, igual que con las demás
    advertencias.

  Era la decisión abierta #8; **respondida por el dueño el 2026-10-03: sí** (§14).
  **Hecho en B11**: por rol y no por clave, el lote lo excluye para todos los roles
  que pueden hacerlo y el resultado lo dice (`excluded`), y el mensaje del asesor nombra
  los repuestos; el detalle está en `docs/papelera-vehiculos.md` §7, «Repuestos en curso».

- `vehicle_transport` es hijo **restrictiva**: FK `ON DELETE CASCADE`, política
  `"vehicle_transport: vehículo fuera de la papelera"` con el `EXISTS … vehicles
v …` exacto que exige `trash-policies.sql-parity.test.ts`, entrada en
  `TRASH_TABLES.usa` y `MANIFEST_POLICIES`, fixture en
  `trash-children-probe.ts` y mención en `scripts/papelera-etapa0-medicion.sql`.
- Las funciones `SECURITY DEFINER` nuevas que nombren `vehicles` (el evaluador
  de repuestos, por `project.vehicle_arrived`) se clasifican en
  `trash-readers.ts` como `filtra`. Las tablas de repuestos no son de la
  papelera, así que tocar `_trash_preview` no obliga a reclasificar nada más.

---

## 8. «Llegada del vehículo» y su fase logística

- **Qué fase cuenta**: `vehicle_states.counts_as_parts_arrival boolean not null
default false`, con índice único parcial (a lo sumo una fase marcada). Se
  marca desde el inspector del flujo de vehículos («Cuenta como llegada del
  vehículo para repuestos»). Entra en la lista de claves de
  `update_vehicle_state` (`20260922110000:62-66`) y en sus dos conjuntos de
  auditoría. Como un índice único parcial no se puede diferir, la RPC desmarca la
  anterior antes de marcar la nueva, en la misma transacción.
- **La fecha**: la primera entrada del historial (`vehicle_state_history`) a
  **esa fase exacta**. No se usa «esa o cualquier posterior por `sort_order`»
  porque reordenar fases movería fechas pasadas. Si el vehículo ya está más
  adelante, en una fase que no es final, sin haber pasado por ella, se muestra
  «pasó, sin fecha registrada». **Si terminó en una fase final** (Subasta
  perdida, Cancelado) **sin haber pasado por ella, no llegó**: «no llegó
  (terminó en X)», y no cumple `project.vehicle_arrived`. Corrección posterior a
  B5; el esquema no distingue una final que es entrega (Entregado) de una que
  no, y el caso se resuelve del lado seguro (ver `docs/DECISIONES.md`).
- **La estimada**: `vehicle_transport.eta`.
- **Cómo se lee**: `part_projects_vehicle_status(p_project_ids uuid[])`,
  `SECURITY INVOKER`, acotada a los ids de la página. Lee `vehicles` (abierta a
  `authenticated` salvo papelera, `remote_schema.sql:15715`),
  `vehicle_state_history` y `vehicle_states` (abiertas), y `vehicle_transport`
  gracias a una **política aditiva de SELECT**: quien tiene
  `parts.project.read` lee la fila de transporte de un vehículo **si un proyecto
  lo vincula**. Al ser `INVOKER`, la papelera se respeta sola y no entra en
  `trash-readers.ts`.
- **Vehículo externo**: la fecha es `part_projects.vehicle_arrived_on`, manual.
- **Como requisito**: `project.vehicle_arrived` usa la misma regla (vinculado:
  historial o «pasó, sin fecha»; terminó sin llegar: no se cumple; vehículo
  ilegible o externo: la fecha manual; sin nada: no se cumple).
- Avisar al equipo de repuestos cuando el vehículo llega (extender
  `notify_vehicle_state_change`) queda fuera de alcance (§13).

---

## 9. Cotizador de repuestos

### 9.1 Configuración (`/configuracion/cotizacion`, sección «Repuestos»)

- `part_quote_settings`: **sólo se agrega**; la vigente es la última fila.
  Guarda el factor de importados (el ×1,15 del Excel), el recargo de locales
  (el +4 %) y el **redondeo de los locales** (`local_rounding`: `none` | `integer`;
  la planilla redondea a entero: 114,4 → 114; 280,8 → 281). Así no hay que sembrar una fila singleton y queda la historia de
  quién cambió qué. Sin ninguna fila, el cotizador muestra «Falta configurar el
  cotizador de repuestos», como hace hoy el de vehículos sin fórmula publicada.
- `part_logistics_brackets`: `min_cost`, `max_cost`, `amount`, `currency`, `is_active`, con
  `EXCLUDE USING gist (numrange(min_cost, max_cost, '(]') WITH &&) WHERE
(is_active)`. Un `EXCLUDE` sobre un solo rango no necesita `btree_gist` (que
  no está instalado). El límite superior pertenece al tramo, como en el Excel
  (100 → 30; 100,01 → siguiente tramo). **Implementado con la moneda por fila**
  (decisión #9): como mezclar `currency WITH =` con el rango sí pediría `btree_gist`, hay
  **un `EXCLUDE` por moneda** (`WHERE is_active AND currency = 'USD'`, y otro para `'BOB'`),
  y un trigger `BEFORE` dice el solape en castellano nombrando el tramo en conflicto.
- `part_type_box_rates`: `part_type_id` → monto de la caja, con su `currency`; una por
  (tipo, moneda).
- `part_box_sizes` (planillas reales): la lista configurable de **tamaños de caja
  estándar** (en la planilla 20, 40, 50, 60, 100, 150, 200), cada uno con su moneda. La
  caja de una línea sale de `part_type_box_rates` si el tipo tiene monto en la moneda de la
  cotización; si no, se elige un tamaño de esta lista (o se escribe).
- Gate `parts.quote_config.write`. Los valores (tabla 0–100 → 30, 101–300 → 40, 301–500 →
  70, 501–700 → 80, 701–1000 → 100, 1001–2000 → 200, 2001–3000 → 300, 3001–4000 → 400,
  4001–5000 → 500, 5001–6000 → 600; cajas por tipo, tamaños, factores y redondeo)
  **se cargan desde la UI**, no por migración.
- **No** se usa `app_settings`: su `UPDATE` es sólo del owner por rol
  (`remote_schema.sql:14562`) y `update_quote_constants` está fijado por tests
  a `QUOTE_SETTING_TYPES`; ya se rompió tres veces por copiar un cuerpo viejo
  (DECISIONES 2026-09-20).

### 9.2 Cotizaciones

- `part_quotes`: proyecto (FK `RESTRICT`), **una moneda** (USD por defecto), estado
  (`draft` | `accepted` | `cancelled`), notas y **`config_snapshot jsonb`** con TODO lo que el
  cálculo usa: factor, recargo, redondeo, y los tramos, cajas por tipo y tamaños **de esa
  moneda**. Lo arma `create_part_quote` (la única puerta de alta). Cambiar la configuración
  después no altera una cotización guardada (mismo principio que
  `quotes.constants_snapshot`). Sin configuración en la moneda: «Falta configurar en BOB».
- `part_quote_lines`: bloque (`import` | `local`, CHECK de código: cada bloque
  tiene su fórmula), descripción, tipo, condición, cantidad (informativa), costo,
  logística y caja **(cada una con el valor sugerido y el usado)**, total, orden, y el ítem
  que creó al aceptarse.
- **Aceptar** (`accept_part_quote`) crea un `part_items` por línea en la fase inicial, con
  precio = total de la línea y la moneda de la cotización. Pide `parts.quote.write` y
  `parts.project.write`. Es idempotente: una segunda aceptación da `PT409` y no duplica.
- **La bodega de origen** (`part_quotes.warehouse_company_id`, migración `20261003100000`): una
  empresa de Contactos con propósito `bodega_eeuu` (§3.3, `parts_contact_options`), opcional,
  `ON DELETE SET NULL`. El encabezado la muestra como la planilla, en mayúsculas («MIAMI»), y no
  como una etiqueta fija «Bodega EEUU». Sin backfill: lo que ya existe queda «Sin bodega elegida».
- `/cotizaciones-repuestos/nuevo?proyecto=…` respeta `returnTo` (CLAUDE.md
  «Volver al contexto anterior»); sin proyecto, el primer paso es elegirlo o
  crearlo.
- **La pantalla (B10b) es la planilla.** Encabezado (año, marca, modelo, versión, VIN, origen:
  la bodega de EEUU elegida); bloque importado (Repuesto · Costo · Costo × factor · Logística · Tamaño de caja ·
  Total) y bloque local (Repuesto · Costo · Logística · Tamaño de caja · Total · Total + recargo),
  cada uno con su total abajo y una fila nueva al final; al costado, de sólo lectura, los tramos,
  los tamaños de caja y las cajas por tipo de la foto de la cotización. Teclado de Excel (Tab y
  Enter avanzan, Esc cancela). Quien cotiza ve los costos de sus cotizaciones; las compras y el
  margen siguen siendo sólo de `parts.cost.read` (§14 #2). Sin `parts.quote.write`, `/nuevo` es 404;
  `/[id]` se abre con `parts.quote.write` o `parts.cost.read`, y **sin ninguna de las dos es 404:
  ni los totales** (la base no devuelve la cotización, y los precios que le conciernen están en los
  repuestos una vez aceptada).

### 9.3 Cálculo (confirmado con las planillas reales)

- **Importado**: `total = costo × factor + logística(tramo del costo) +
caja(tipo de pieza)`. Conserva los centavos: `25 × 1,15 + 30 + 20 = 78,75`.
- **Local** («en Arica o puesto en Santa Cruz»): `total = (costo +
logística(tramo) + caja(tipo)) × (1 + recargo)`, **redondeado a entero** según
  `part_quote_settings.local_rounding` (la planilla: 110 → 114; 270 → 281).
- **La caja** sale del monto del tipo (en la moneda de la cotización) y, si no lo tiene, de
  un tamaño estándar (`part_box_sizes`).
- **Una moneda por cotización**: nada se convierte (`docs/DECISIONES.md`, B10).
- Motor puro en `repuestos/quote/lib/`, sin I/O, con tests que reproducen filas
  reales del Excel escritas como números (sin datos de clientes).
- Cada valor calculado se puede pisar a mano en su celda (logística, caja); la
  celda muestra «modificado» y permite volver al valor por defecto. **Cada línea guarda lo
  sugerido y lo usado.** Por encima del último tramo no hay valor por defecto: la celda pide
  el monto, y el total queda vacío hasta que se escriba. **Un costo 0 sí tiene logística**: el
  tramo más bajo incluye su límite inferior (el «0 – 100» de la planilla incluye el 0; una pieza
  que trae el cliente, «Prov. Cliente», cuesta 0 y paga logística y caja): costo 0 → 30.

### 9.4 XCell: se extrae, no se adapta

Importar el XCell de cotizaciones desde repuestos sería importar otra feature y
arrastrar `QuoteDefaultModal`, que sólo sabe escribir `app_settings` y
`quote_formula_versions`. Como pasa a usarlo una segunda feature, va a
`src/components/` (CLAUDE.md, «Qué vive fuera de features»):

- **Núcleo** `src/components/ui/x-cell.tsx`: valor, formato, colores, edición,
  revertir, valor secundario, `disabledReason`, `suggested`. No puede importar
  `@/features/*`: recibe `live: boolean` y un `settingsSlot?: ReactNode` (y
  `formulaSettingsSlot?`) por props. Gana `decimals`, porque `usd` hoy tiene 0
  decimales (`src/lib/utils.ts:30-34`) y un repuesto de 23,50 se vería como 24.
- **Envoltorio de cotizaciones** (`cotizaciones/components/x-cell.tsx`): mismo
  nombre y mismas props que hoy; llama a `useLive()` y `useQuoteDefaults()` y
  arma el ⚙ con `QuoteDefaultModal`. Los 6 archivos que lo usan no cambian.
- **Envoltorio de repuestos**: su ⚙ abre la edición del tramo o de la caja si
  el usuario tiene `parts.quote_config.write`.
- `FormulaGrid` **no** se reutiliza: está atado a los motores USA/China y a su
  modelo de filas y bandas; la configuración de repuestos es una tabla simple de
  tramos y cajas.

---

## 10. Rutas y pantallas

### 10.1 La sección `(repuestos)`

Misma forma que `(logistica)`: `src/app/(repuestos)/layout.tsx` con
`requireProfile()` + `getEffectivePermissions().has('parts.project.read')`
(si no, `notFound()`), `RepuestosSidebar` (Server Component) +
`RepuestosMobileNav` (Drawer debajo de `lg`), con su modelo de navegación en
`repuestos/lib/parts-nav.ts` (grupos «Trabajo» y «Configuración», como
`LOGISTICS_NAV`). El sidebar enlaza a `/configuracion/flujos?flujo=repuestos` y
a `/configuracion/cotizacion` para quien tenga esas claves.

### 10.2 Pantallas nuevas

| Ruta                                     | Qué es                                                                                                                                                                                                                                                                  | Clave                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `/repuestos`                             | «Pedidos»: la hoja principal. Filas = ítems agrupados por vehículo con fila separadora; filtros en la URL (nuqs + `FilterShell`) por cliente y VIN (las dos macros del Excel), fase, taller, proveedor, vía, contenedor, transportista, fechas; mover de fase por lote. | `parts.project.read`                    |
| `/repuestos/proyectos/[id]`              | Detalle del vehículo-proyecto: cabecera (vehículo vinculado o externo, cliente), tarjeta «Llegada del vehículo» (§8), ítems, cotizaciones, compras y pagos (si `parts.cost.read`), documentos. Drawer de ítem con `?item=` y su línea de tiempo.                        | `parts.project.read`                    |
| `/repuestos/contenedores`                | «Llegada marítima»: ítems agrupados por contenedor y fecha, con el checklist «llegó / no llegó» = mover por lote con nota.                                                                                                                                              | `parts.project.read` (+ `item.advance`) |
| `/repuestos/stock`                       | Sobrantes (`surplus_at`).                                                                                                                                                                                                                                               | `parts.project.read`                    |
| `/repuestos/compras`                     | Compras realizadas y pagos de clientes.                                                                                                                                                                                                                                 | `parts.cost.read`                       |
| `/repuestos/catalogos`                   | Condiciones, vías, tipos de pieza, países, tipos de documento.                                                                                                                                                                                                          | `parts.catalog.write`                   |
| ~~`/repuestos/importar`~~                | ~~Importación del Excel (§12 B13).~~ **Descartada** (decisión #3 de §14): los proyectos se cargan a mano.                                                                                                                                                               | —                                       |
| `/cotizaciones-repuestos/nuevo`, `/[id]` | Cotizador (§9). Vive en el grupo `(repuestos)`, con su layout.                                                                                                                                                                                                          | `parts.quote.write`                     |

El alta de proyecto es un modal desde `/repuestos`: vehículo del inventario
(`SearchCombobox`) o «vehículo externo» (etiqueta + VIN).

### 10.3 Pantallas existentes que cambian

| Pantalla                                          | Cambio                                                                                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/configuracion/flujos`                           | Selector «Vehículos / Repuestos» (`?flujo=`); requisitos de documento o dato; roles por fase y por transición (§4); marca de llegada (§8); gate por clave (§5.3). |
| `/configuracion/cotizacion`                       | Sección «Repuestos»: factores, tramos, cajas; gate por clave.                                                                                                     |
| `/configuracion/roles`                            | Grupos «Flujos» y «Repuestos» en la matriz (sin cambios de componente: salen de `module`).                                                                        |
| `/configuracion/contactos` → Categorías           | «Se usa como» (`purpose_key`).                                                                                                                                    |
| `/logistica/vehiculo/[id]`, `/vehiculos/usa/[id]` | Tarjeta «Transporte» (`vehicle_transport`), editable con `logistics.transport.write`. Tarjeta «Repuestos» (enlace al proyecto o «crear proyecto»).                |
| Subida de documentos del vehículo                 | Muestra formatos y cantidad que pide la próxima fase.                                                                                                             |
| Nav principal (`src/lib/layout/nav.ts`)           | Ítem «Repuestos» con `permission: 'parts.project.read'`: el primer uso real de ese campo.                                                                         |

**Ninguna pantalla de Repuestos menciona, filtra ni enlaza embarques o
declaraciones.** (La política del 2026-09-23 que lo exigía para toda la aplicación se
revocó el 2026-10-05: el menú de Logística y las fichas vuelven a enlazarlos; Repuestos
no los necesita y sigue sin tocarlos.)

---

## 11. Estrategia de migración

### 11.1 Cómo cumple cada pieza las reglas

| Regla                                             | Cómo se cumple                                                                                                                                                                                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sólo estructura                                   | Tablas, columnas, constraints, índices, políticas, funciones y triggers. Los valores de negocio (fases de repuestos, catálogos, tramos, factores, propósitos de categorías) se cargan desde la UI.                                                                              |
| Cero UUIDs literales                              | Las claves de permiso y los roles se referencian por `key`; ningún catálogo se siembra.                                                                                                                                                                                         |
| Aditivas                                          | Todo es nuevo salvo: `DROP NOT NULL` de `vehicle_state_requirements.document_type_id` (acotado por CHECK), el `UPDATE` de metadatos de `logistics.state_config.write` (§5.2) y `CREATE OR REPLACE`/`DROP + CREATE` de funciones que cambian. Ninguna borra datos.               |
| Excepción de datos                                | Sólo filas de `permissions` y `role_permissions` (`ON CONFLICT DO NOTHING`, roles por `key`).                                                                                                                                                                                   |
| Backfills `INSERT … SELECT`, no-op la segunda vez | Hay dos: `vehicle_transport` desde embarques activos (§3.1) y las concesiones de `logistics.transport.write` desde `logistics.shipment.write` (§5.4). Ambos `ON CONFLICT DO NOTHING`. Las columnas nuevas con `DEFAULT` constante no reescriben la tabla ni necesitan `UPDATE`. |

### 11.2 Requisitos técnicos de cada migración

- Los valores nuevos de `log_action` van en **su propia migración anterior**
  (un valor agregado con `ALTER TYPE … ADD VALUE` no se puede usar en la misma
  transacción que lo agrega: `55P04`; ver la cabecera de `20260907140000`).
- `REVOKE ALL FROM anon` en tablas y RPC nuevas; los helpers internos
  (`_vehicle_field_is_set`, `_part_item_field_is_set`, funciones de catálogo)
  además sin `EXECUTE` para `authenticated` cuando sólo los llaman RPC.
- Funciones que cambian de firma: `DROP` + `CREATE` + grants.
- Después de cada una: `pnpm gen:types`, ajustar `src/types/database.ts`
  (alias + `PermissionKey`), `pnpm typecheck`, `pnpm gen:sql-snapshot`.

### 11.3 Orden y compatibilidad

1. **Los lectores toleran lo nuevo** (filas de dato, columnas nuevas) antes de
   que exista.
2. **La base lo evalúa**.
3. **Recién después la UI permite crearlo**.

Cada paso se despliega solo y es compatible con el código anterior: la base va
primero y la UI de antes sigue funcionando contra ella. Repuestos queda detrás
de `parts.project.read`, que al nacer sólo tienen owner y admin.

### 11.4 La red de tests

- **`sql-parity`**: paridad del catálogo de campos (TS ↔ SQL); `TRASH_FOREIGN_KEYS`,
  `TRASH_TABLES.usa`, `MANIFEST_POLICIES`, sonda de hijos y script de medición
  para `vehicle_transport`; `trash-readers.ts` para el evaluador de repuestos;
  `STORAGE_REFERENCE_COLUMNS` y la rama de `vehicle-files` de
  `storage_object_refcount`; las funciones nuevas en `MANIFEST_FUNCTIONS` con
  sus gates (sondas de texto: cada RPC de repuestos nombra su clave).
- **`scripts/rbac-smoke.sh --check`**: enumera tablas con RLS y buckets de forma
  dinámica, así que cada paso que agrega tablas, políticas o claves regenera la
  baseline (`docs/rbac/baseline.csv`, `baseline-policies.sql`) y suma una fila
  al historial de `docs/rbac/README.md`. La sección `state_transition` tiene que
  quedar **idéntica** en todo el bloque A: es la prueba de que el cambio es
  aditivo.

---

## 12. Plan de ejecución

Pasos chicos, cada uno con su commit. **Criterio común de terminado** (vale
para todos y no se repite abajo):

- migración aplicada con `supabase db reset` limpio; si hay backfill, aplicarlo
  dos veces deja los mismos conteos;
- `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint`, `pnpm build` en 0
  errores / 0 warnings; `pnpm test` verde; `pnpm gen:sql-snapshot` regenerado;
- `rbac-smoke --check` sin diferencias, o con baseline nueva y fila en el
  historial si el paso cambió el catálogo o las políticas;
- README de la feature actualizado; entrada en `docs/DECISIONES.md` cuando el
  paso decide algo;
- commit `tipo(scope): descripción` y `git status` limpio a la vista.

### A — Base sobre vehículos

**A1 · Módulo «Flujos» en la matriz.** `UPDATE` de metadatos de
`logistics.state_config.write` (`module = 'flows'`, nombre nuevo); guardián con
arreglo de claves protegidas (sólo esa clave por ahora); `MODULE_LABEL` con
`flows` y `parts`.
_Terminado_: `/configuracion/roles` muestra «Flujos» con esa clave y
«Logística» sin ella; los permisos efectivos de los tres roles no cambian
(`rbac-smoke`); quitarle la clave al último rol que la tiene sigue fallando.

**A2 · Propósito de las categorías de contactos.** `purpose_key` con CHECK y
UNIQUE; «Se usa como» en Categorías; helper de selector con fallback.
_Terminado_: marcar «Naviera» desde la UI persiste; una segunda categoría no
puede tomar el mismo propósito (mensaje legible); la migración no tiene
`INSERT` ni `UPDATE` de datos.

**A3 · `vehicle_transport`.** Tabla, FKs, RLS, política restrictiva de
papelera, clave `logistics.transport.write` con su concesión por
`INSERT … SELECT`, backfill desde embarques activos, red de `sql-parity`,
conteos de `deletePort` y `deleteEmpresa`.
_Terminado_: `count(vehicle_transport)` = `count(shipment_vehicles where
removed_at is null)` tras `db reset`; segunda aplicación no cambia el conteo; la
sonda de hijos muestra la fila oculta con el vehículo en la papelera; quien
tenía `logistics.shipment.write` (incluido un rol aditivo de prueba) tiene la
clave nueva.

**A4 · Tarjeta «Transporte».** En `/logistica/vehiculo/[id]` y
`/vehiculos/usa/[id]`: naviera (por propósito), puertos, contenedor, booking,
salida, llegada estimada.
_Terminado_: sin la clave es de sólo lectura; `grep` en los componentes nuevos
no encuentra `embarque`, `shipment` ni `/logistica/embarques`; README de
`logistica` y `vehiculos` describen la tarjeta.

**A5a · Requisitos con tipo: schema y lectores tolerantes.** Columnas nuevas,
`DROP NOT NULL` + CHECKs, trigger de validación, función de catálogo de campos
de vehículos, `coalesce` en la auditoría, los 4 lectores SQL y los lectores TS
de §2.6 filtran `kind = 'document'` donde cuentan documentos.
_Terminado_: con el seed, cadena, bandeja, explicador, dashboard y flujos dan
los mismos números (tests existentes verdes); un requisito de dato insertado a
mano en local no rompe ninguna pantalla ni deja vehículos «bloqueados»;
`state_transition` de `rbac-smoke` idéntica.

**A5b · Requisitos con tipo: evaluación.** `change_vehicle_state` (misma firma)
evalúa cantidad, formatos y datos; `_vehicle_field_is_set`; los lectores SQL
cuentan los datos faltantes como bloqueo; espejos TS; test de paridad del
catálogo.
_Terminado_: test que fija el mensaje byte a byte para requisitos con la forma
de hoy; tests del espejo para cantidad, formato, tope y dato; en local, un
requisito bloqueante «Naviera» frena el avance hasta llenar la tarjeta y la
cadena muestra «Falta: Naviera»; `state_transition` idéntica.

**A6 · UI de requisitos.** `state-requirements-section` agrega documento (con
formatos y cantidad) o dato; la subida de documentos muestra lo que pide la
próxima fase.
_Terminado_: crear, editar y quitar los dos tipos desde la UI, con entrada
legible en «Historial»; no se puede elegir un formato que el bucket rechaza;
tests de componente.

**A7 · Roles adicionales en el flujo de vehículos.** Tablas puente (nombres de
la Fase 6, sólo roles no-sistema), RPC de concesión con dominancia,
`set_vehicle_transition_roles`, precuenta en `rbac_delete_role`, rama aditiva en
`change_vehicle_state`, inspector por transición, `resolveStateTargets` con la
regla real.
_Estado_: base y espejo en `c74e0ef8`; inspector por transición (A7b) en el
commit siguiente — ver `docs/DECISIONES.md`.
_Terminado_: en SQL, la matriz transición × 3 roles de sistema es idéntica a la
baseline; el único cambio visible (el asesor deja de ver destinos que el RPC le
rechazaba) está cubierto por un test del espejo contra esa matriz y anunciado en
DECISIONES; un rol adicional concedido en una transición mueve un vehículo desde
`/vehiculos/usa/[id]` y sin concesión no; conceder un rol no dominado da
`42501`; borrar un rol con concesiones da mensaje claro.

**A8 · Extracción de XCell.** Núcleo a `src/components/ui/`, envoltorio en
cotizaciones, `decimals`.
_Estado_: hecho — ver `docs/DECISIONES.md` (2026-10-02). Son 5 los archivos
que importan XCell, no 6: los cinco quedan sin diff.
_Terminado_: los archivos que usan XCell sin diff; tests verdes; los
cotizadores USA, China y Oficina se ven y se comportan igual (captura
antes/después, modo Live incluido).

### B — Repuestos

**B1 · Sección y catálogos.** `src/features/repuestos/` con README y su fila en
el índice de CLAUDE.md; grupo `(repuestos)` con layout, sidebar y nav móvil;
catálogos propios y `part_document_types`; claves `parts.project.read` y
`parts.catalog.write`; `/repuestos/catalogos`; `/repuestos` con estado vacío.
_Estado_: hecho — ver `docs/DECISIONES.md` (2026-10-02). El ítem «Repuestos» de
la nav principal (con `permission: 'parts.project.read'`) entró acá y no en B4:
sin él la sección no tiene entrada. Los enlaces del sidebar a
`/configuracion/flujos?flujo=repuestos` y `/configuracion/cotizacion` se suman
con sus claves (B2 y B9).
_Terminado_: sin `parts.project.read`, `notFound()`; con ella, la sección abre y
los catálogos sólo se editan con `parts.catalog.write`; la migración no inserta
valores de catálogo.

**B2 · Flujo de repuestos.** `part_states`, transiciones, requisitos (con tipos
desde el día uno), `part_state_allowed_roles`, RPC de configuración, clave
`flows.parts.write` protegida por el guardián, selector en
`/configuracion/flujos` y gate por clave, `flow-model` con capacidades.
_Estado_: **hecho** — B2a (la base: las cuatro tablas, las once RPC, la clave y el
guardián) y B2b (la pantalla: selector `?flujo=repuestos`, gate por clave,
capacidades en `flow-model`); ver `docs/DECISIONES.md`, 2026-10-02. Una decisión
de B2a se **revirtió** en B2b: `delete_part_state` **cascadea** transiciones,
requisitos y concesiones como `delete_vehicle_state` (migración `20261002150000`);
el diálogo cuenta lo que se va. «Fase con ítems» se rechaza desde B3a, que creó
`part_items`. El catálogo de datos evaluables de repuestos **nació vacío** (sólo
había requisitos de documento y la pantalla no ofrecía «Dato») y **B3b lo llenó**
con las claves `item.*`.
_Terminado_: en local se arman las fases del Excel con sus transiciones desde la
UI; los tests de la pestaña vehículos siguen verdes sin cambios; un usuario con
un rol aditivo que sólo tiene `flows.parts.write` entra a
`/configuracion/flujos` y ve sólo la pestaña repuestos; quitarle la clave al
último rol falla.

**B3 · Proyectos e ítems.** `part_projects`, `part_items`, historial, notas, RLS
por clave, `change_part_item_state(s)` con `_part_item_field_is_set`, RPC de
contactos (§3.4), claves `parts.project.write` y `parts.item.advance`,
`TRASH_FOREIGN_KEYS` (`queda`) y `trash-readers.ts`.
_Estado_: **hecho** — B3a (la parte de datos: las cuatro tablas, la RLS por clave,
las claves `parts.project.write` y `parts.item.advance`, las RPC de contactos,
`delete_part_project`, `TRASH_FOREIGN_KEYS` y su sonda de comportamiento) y B3b
(el cambio de fase: `change_part_item_state(s)`, `_part_item_field_is_set`, el
catálogo de campos con las claves `item.*`, y `parts.item.advance` con
`enforced_at` real); ver `docs/DECISIONES.md`, 2026-10-02. B3b dejó dos cosas
para después, a propósito: el requisito de **documento** de repuestos no se
cumplía nunca hasta que B6 creó `part_item_documents` (B6 reemplazó esa rama), y
`project.vehicle_arrived` (B5) y `project.client_paid` (B7) no entran al catálogo
todavía. `deletePort` y la ficha de una empresa ya cuentan `part_items` en su
mensaje de impacto.
_Terminado_: sin `parts.project.read` no se lee ninguna fila; mover sin
`parts.item.advance` da `42501`; requisitos de documento y de dato bloquean; dos
movimientos del mismo ítem con el mismo `p_expected_state_id` → el segundo da
`PT409` (el criterio decía `40001`; cambió, ver §1.1); mandar el vehículo a la papelera no esconde el proyecto.

**B4 · Pantallas de trabajo.** `/repuestos` (vista Excel con filtros y mover por
lote), `/repuestos/proyectos/[id]` con drawer de ítem y línea de tiempo, alta de
proyecto (inventario o externo), ítem de nav con `permission`.
_Estado_: **hecho** — B4a (`/repuestos` con sus filtros y el movimiento por lote, el alta
de proyecto, el cierre del lead de B3a y los conteos por fase en `/configuracion/flujos`) y
B4b (`/repuestos/proyectos/[id]`: la cabecera, el estado derivado, la hoja editable como el
Excel, el drawer con su línea de tiempo y `returnTo`; `delete_part_item` y la autoría de las
notas, migración `20261002260000`); ver `docs/DECISIONES.md`, B4a y B4b. B4b corrigió el orden
de las columnas de B4a por el real de la hoja y sacó de ellas el tipo, la condición, la
cantidad, el transportista, la naviera, los puertos y el país de origen (viven en el drawer).
El ítem de nav ya estaba desde B1.
_Terminado_: filtrar por cliente y por VIN sobrevive a recargar y a compartir el
enlace (B4a); volver desde el drawer y desde la ficha respeta `returnTo` (B4b); la
perspectiva simulada de asesor no ve el ítem de nav (B4a). B4b además: un proyecto con
tres repuestos se carga sólo con el teclado; mover uno bloqueado por un requisito muestra el
motivo; una nota se carga con fecha propia; sin `parts.project.write` todo es de sólo lectura
y sin `parts.item.advance` no se mueve.

**B5 · Llegada del vehículo.** Marca en `vehicle_states` + inspector,
`part_projects_vehicle_status`, política aditiva de lectura de
`vehicle_transport`, tarjeta en el proyecto, dato `project.vehicle_arrived`.
_Estado_: **hecho** — la migración `20261002270000` (la marca con su índice único parcial,
`update_vehicle_state` con **sólo inserciones** sobre el cuerpo vigente y un test que fija el
resto, la regla `part_projects_vehicle_status`, la clave en el catálogo y su rama del evaluador, y
la política aditiva), la casilla del inspector, la llegada en la fila separadora de `/repuestos` y
la tarjeta «Llegada del vehículo» del proyecto (no una columna: ver `docs/DECISIONES.md`, B5), y
de paso **`/repuestos` oculta los proyectos cerrados por defecto**, con «Incluir cerrados»
(`?cerrados=1`). El filtro de la papelera de la regla está **escrito en el cuerpo** porque el
evaluador corre como `postgres`; ver DECISIONES.
_Terminado_: marcar una segunda fase desmarca la primera; mover un vehículo a la
fase marcada muestra la fecha en su proyecto; reordenar fases no cambia la
fecha; un externo usa la fecha manual; un requisito
`project.vehicle_arrived` bloquea hasta la llegada.

**B6 · Documentos de ítems.** `part_item_documents`, políticas de storage por
prefijo (y las de logística acotadas), refcount, `STORAGE_REFERENCE_COLUMNS`,
clave `parts.document.write`, subida con las cuatro capas.
_Estado_: **hecho** — la migración `20261002290000` (la tabla con sus GRANT por columna y el
trigger que sella quién subió y revisó, `delete_part_item_document`, la clave, las seis
políticas de `storage.objects`, el refcount y la cuenta real de documentos en
`change_part_item_state`, que reemplaza la rama «nunca se cumple» de B3b), el panel de documentos
del drawer con lo que pide la próxima fase («PDF · 2 a 4»), el indicador de la hoja, la subida
desde el navegador con las cuatro capas y la ruta `/api/repuestos/documento-url`; ver
`docs/DECISIONES.md`, B6. La tabla no lleva `url`, `issued_at`, `received_at` ni
`is_client_visible` (son de la logística aduanera y del portal), y el encabezado de la migración
trae la consulta de solo lectura que tiene que dar 0 en producción antes del deploy.
_Terminado_: con sólo `logistics.document.write` no se sube ni se borra en
`parts/`, y con sólo `parts.document.write` no se toca nada fuera de `parts/`;
`storage_object_refcount` cuenta los objetos de `parts/`; tests de purga verdes.

**B7 · Compras y pagos.** `part_purchases`, `part_project_payments`, claves
`parts.cost.*`, `/repuestos/compras`, sección en el proyecto, dato
`project.client_paid`.
_Estado_: **hecho** — la migración `20261002300000` (las dos tablas con su moneda, la columna
`part_items.price_currency`, la RPC `part_projects_margin`, las claves `parts.cost.read` y
`parts.cost.write` sembradas **sólo en owner**, y la rama `project.client_paid` del evaluador), la
hoja «compras realizadas» editable celda por celda, la sección «Compras y pagos» del proyecto,
`/repuestos/compras` agrupada por vehículo y la columna «Moneda» de la hoja de repuestos; ver
`docs/DECISIONES.md`, B7. El margen es **por moneda** y nunca resta monedas distintas; el total
convertido, aparte y marcado como aproximado, usa el tipo de cambio paralelo de la app.
_Terminado_: sin `parts.cost.read`, ninguna llamada a la API devuelve un costo
(test de RLS); con ella, el margen del proyecto cuadra con compras y precios; el
requisito «el cliente pagó» bloquea hasta registrar un pago.

**B8 · Contenedores y stock.** `/repuestos/contenedores` y `/repuestos/stock`.
_Estado_: **hecho** — la migración `20261002320000` (`part_projects.kind` para la venta suelta, el stock
cerrado por RPC —`mark_part_item_surplus` y `move_part_item_to_project`, que mueve las compras ligadas con
el repuesto—, `part_container_groups`, el proveedor de compras que ya no se borra en silencio y la rama de
`project.vehicle_arrived` en una venta suelta; los verbos de `log_action` van en `20261002310000`), la hoja
de llegada marítima con «Marcar llegó» por lote y el resultado ítem por ítem, la hoja de stock con sus dos
salidas, el filtro «Incluir stock» (`?stock=1`) y «Venta suelta» en todas las pantallas; ver
`docs/DECISIONES.md`, B8. Las dos salidas del stock que decidió el dueño (#6) son _una_ operación: mover el
repuesto a otro proyecto.
_Terminado_: marcar «llegó» en un contenedor mueve todos sus ítems y deja la
nota en cada historial; un ítem pasado a stock aparece en `/repuestos/stock` y
sale del listado principal por defecto.

**B9 · Configuración del cotizador.** `part_quote_settings`,
`part_logistics_brackets`, `part_type_box_rates`, clave
`parts.quote_config.write`, sección en `/configuracion/cotizacion` con gate por
clave.
_Estado_: **hecho** — la migración `20261002330000` (las tres tablas, **sin ningún valor**; la
moneda **por fila**, USD por defecto; un `EXCLUDE` de rangos activos por moneda más un trigger que
rechaza el solape nombrando el tramo en conflicto; la clave concedida a owner y admin por
`roles.key`; y `part_types` legible también con la clave nueva), la sección «Repuestos» de
`/configuracion/cotizacion` con las tablas de tramos y de cajas editadas celda por celda con
`XCell`, el gate por clave de la página y la tarjeta «Falta configurar el cotizador de repuestos»
(el componente y su test; la ruta del cotizador llega en B10); ver `docs/DECISIONES.md`, B9. Lo que
le toca resolver a B10 al combinar esto con líneas en BOB está escrito ahí.
_Terminado_: un tramo que se solapa se rechaza; sin configuración el cotizador
muestra la tarjeta «falta configurar»; un usuario con sólo la clave entra a
`/configuracion/cotizacion` y ve sólo la sección de repuestos; la migración no
trae valores.

**B10 · Cotizador.** `part_quotes` (con `config_snapshot`), `part_quote_lines`,
motor puro, `/cotizaciones-repuestos/nuevo` y `/[id]` con XCell, `returnTo`,
aceptar → ítems.
_Estado_: **hecho** — la base (las migraciones `20261002340000` —`part_quote_accepted`—, `20261002350000`
—B9: `local_rounding` y `part_box_sizes`— y `20261002360000` —las dos tablas con la foto de la configuración,
la clave `parts.quote.write` para owner y admin, la lectura de la configuración para quien cotiza,
`create_part_quote` y `accept_part_quote`, idempotente con `PT409`—), el motor puro en `repuestos/quote/lib/`
con las filas reales de las planillas escritas como números, y la **pantalla (B10b)**: `/cotizaciones-repuestos/nuevo`
y `/[id]` como la planilla «REPUESTO <vehículo>.xlsx» (bloques importado y local con `XCell`, teclado de Excel,
referencia lateral de sólo lectura, `returnTo`, aceptar con vista previa y los repuestos resaltados en el
proyecto) y la sección «Cotizaciones» del proyecto. Con la migración `20261002370000` (aceptar crea los
repuestos en el orden de las líneas); ver `docs/DECISIONES.md`, B10 y B10b.
_Terminado_: el motor reproduce tres filas reales del Excel (importado y local)
escritas como números; cambiar tramos o cajas después no altera una cotización
guardada; aceptar crea un ítem por línea en la fase inicial con su precio; al
guardar se vuelve al proyecto de origen.

**B11 · Aviso en la papelera.** `repuestos_en_curso` en `_trash_preview`,
mensaje del asesor, `docs/papelera-vehiculos.md` §7.
_Estado_: **hecho** — la migración `20261002380000` reemplaza `_trash_preview` y `trash_vehicles` (en
producción) desde su cuerpo vigente, sólo agregando; sonda `trash-parts-probe.ts`, que también fija lo que
no cambió contra un golden pre-B11; e2e `repuestos-papelera.spec.ts`. Ver `docs/DECISIONES.md`, B11.
_Terminado_: sonda: con ítems no finales hay aviso, con todos finales no; el
asesor recibe un mensaje que nombra los repuestos; el lote lo excluye; tests de
papelera verdes.

**B12 · Tarjeta «Repuestos» en la ficha del vehículo.**
_Estado_: **hecho** — sin migración; `queries/vehicle-parts-card.ts` y `components/vehiculo/vehicle-parts-card.tsx`
en las dos fichas (escritorio y teléfono); ver `docs/DECISIONES.md`, B12 y el README de `repuestos`.
_Terminado_: visible sólo con `parts.project.read`; enlaza al proyecto; sin
proyecto, ofrece crearlo a quien tiene `parts.project.write`.

**B13 · Importador del Excel** — **DESCARTADO** (dueño, 2026-10-03, decisión
abierta #3: no se importa nada del Excel; los proyectos se cargan a mano). No se
construye: ni la lectura del archivo, ni la RPC por lotes con `source_ref`, ni
`/repuestos/importar`, ni la dependencia que leía `.xlsx`. Lo que el plan original
le pedía queda sin dueño a propósito: no hay historial ni comentarios de celda que
aterrizar en `part_item_notes` (§6.3), y los ítems siempre nacen en una fase
inicial por la política de alta (§6.8). _Se conserva el texto original abajo sólo
como registro de lo que se descartó._

~~Lectura del archivo en el navegador (los archivos nunca pasan por el repo ni por
el servidor como archivo), RPC por lotes con `source_ref` único (hoja + fila) en
`part_items`, vínculo por VIN contra los vehículos visibles, fases por nombre.
_Terminado_: importar dos veces el mismo archivo no duplica; las filas con fase
desconocida se informan y no se importan; ningún archivo de clientes queda en el
repo ni en un bucket.~~

---

## 13. Hallazgos colaterales y fuera de alcance

- **La casilla «Los asesores también pueden» del inspector no tenía efecto** en
  las transiciones que traen su propia lista, que son todas las sembradas
  (`flow-inspector.tsx:600-631` frente a `02_catalogos.sql:130-141`). **Resuelto
  en A7b**: el inspector muestra la regla efectiva por transición y la casilla
  de la fase se reemplazó por «Regla de la fase», que dice en cuántas entradas
  manda.
- **`resolveStateTargets` diverge del RPC**: ya documentado en
  `docs/rbac/00-diseno-rbac.md` §2.6; A7 lo corrige como paso 4 de la Fase 6
  adelantado.
- **`change_vehicle_state` no bloquea la fila** (`src/features/logistica/README.md`,
  pendientes): repuestos nace con `FOR UPDATE` y `p_expected_state_id`;
  vehículos queda como está.
- **Rutas de mantenimiento de embarques**: editar ahí ya no se refleja en
  `vehicle_transport` (§3.1).
- **Fuera de alcance**: alertas por demora en las fases de repuestos
  (`stale_after_days`), aviso al equipo de repuestos cuando llega el vehículo,
  abrir `(logistica)` a roles aditivos, el resto de la Fase 6 (rellenar roles de
  sistema y dejar de leer el enum), y una vista consolidada de márgenes de
  repuestos.

---

## 14. Decisiones abiertas para el dueño

Sólo lo que el código no deja decidir. Cada una dice qué paso de §12 bloquea.

1. **El cliente del proyecto.** ¿Es un lead del CRM (con la protección de
   teléfono por asesor que tiene `leads`, lo que deja a quien trabaja en
   repuestos sin ver clientes que no son suyos) o un dato propio del proyecto
   (nombre y celular, visibles para todo el que ve repuestos, como hoy en el
   Excel)? Recomendación: dato propio, con vínculo opcional a un lead.
   _Bloquea B3._
   **Respondida (dueño, 2026-10-02): el cliente del proyecto es un dato
   propio, con vínculo opcional a un lead.** B3 modela `client_name` y
   `client_phone` en `part_projects` y deja `lead_id` anulable; la protección de
   teléfono por asesor de `leads` no se aplica a ese dato.
2. **Qué roles de sistema reciben las claves al sembrar.** Propuesta: owner y
   admin todas, asesor ninguna. ¿Los costos (`parts.cost.read` y
   `parts.cost.write`) también para admin, o sólo para el dueño?
   _Bloquea B1 (primeras claves) y B7 (costos)._
   **Respondida (dueño, 2026-10-02): las claves `parts.cost.*` se siembran
   sólo en `owner`; el admin no recibe nada por migración y se le dan después
   desde la matriz de `/configuracion/roles`.** Las demás claves de repuestos
   (las de B1 incluidas) siguen la propuesta: `owner` y `admin`, asesor ninguna.
   Además, **«Entregado» lo pueden marcar dueño y admin**, como ya permite la
   base desde A7a (la transición «En proceso de entrega → Entregado» es
   `{owner,admin}`); no hay nada que cambiar.
   **Precisada para las cotizaciones (dueño, 2026-10-03, B10): quien cotiza
   (`parts.quote.write`) ve los costos de sus cotizaciones** —costo, logística y
   caja de cada línea—; **las compras y el margen siguen siendo sólo de
   `parts.cost.read`**. Es lo que ya hace la base (las dos tablas de cotizaciones se
   leen con una de las dos claves, F19 de `pnpm verify:leaks`; ninguna da una compra,
   un pago ni el margen), así que no hay nada que cambiar: queda dicho.
3. **Alcance de la importación del Excel.** ¿Todo el historial (también
   ENTREGADO CLIENTE y PERDIDO) o sólo lo abierto? ¿Con los ~280 comentarios
   como bitácora? Si van los comentarios, hace falta una dependencia que lea
   `.xlsx` en el navegador (un CSV pierde los comentarios de celda).
   _Bloquea B13._
   **Respondida (dueño, 2026-10-03): no se importa nada del Excel; los proyectos
   se cargan a mano.** B13 sale del plan (§12, «descartado»): no hay importador,
   ni `/repuestos/importar`, ni dependencia que lea `.xlsx`, ni carga del
   historial ni de los comentarios de celda. Las pantallas de B4 (alta de
   proyecto, de repuestos y notas) son la única puerta de entrada de datos.
4. **La fórmula del cotizador.** Confirmar la lectura de §9.3: ¿el ×1,15 va
   sólo sobre el costo? ¿El tramo de logística se busca por costo unitario o por
   total de la línea cuando hay cantidad? ¿El +4 % local va sobre la suma? ¿Todo
   en dólares, o se muestra también en bolivianos? ¿Qué pasa por encima del
   último tramo (5.000–6.000)?
   _Bloquea B9 y B10._
   **Respondida en parte (dueño, 2026-10-02): la fórmula de §9.3 queda
   confirmada tal como está.** El ×1,15 va **sólo sobre el costo**; el tramo de
   logística se busca **por costo**; el +4 % del bloque local va sobre
   **costo + logística + caja**. Y la moneda: ver la decisión de monedas más
   abajo (cada monto lleva la suya). **Sigue abierto: qué pasa por encima del
   último tramo (5.000–6.000).** Hasta que se decida, §9.3 manda: no hay valor
   por defecto y la celda pide el monto.
   **Cerrada para la cotización en B10 (2026-10-03, instrucción del dueño):** por encima
   del último tramo la logística queda vacía y se pide el monto. Los tramos reales de la planilla
   (0–100 → 30 … 5001–6000 → 600) están en §9.1.
   **Corregido en B10b (2026-10-03):** un costo 0 **sí** tiene sugerencia: el tramo más bajo
   incluye su límite inferior, porque el «0 – 100» de la planilla incluye el 0 (costo 0 → 30).
5. **`vehicles.port_id` en producción.** Ninguna pantalla lo escribe hoy. Si en
   producción tiene datos, ¿es puerto de origen o de destino? ¿El filtro
   «Puerto» de `/vehiculos` pasa a usar el destino de `vehicle_transport`?
   _No bloquea ningún paso; define si se agrega uno._
6. **Stock.** Un sobrante que se vende, ¿se reasigna al proyecto de otro
   vehículo o es una venta suelta (con su propio cliente y precio)?
   _Bloquea B8._
   **Respondida (dueño, 2026-10-02): las dos.** Un sobrante se **reasigna** al
   proyecto de otro vehículo **o** se **vende suelto** (con su propio cliente y
   precio). B8 modela las dos salidas del stock.
   **Implementada en B8 (2026-10-03)**: las dos salidas son _una_ operación —mover el
   repuesto a otro proyecto (`move_part_item_to_project`)—, con las compras ligadas al
   repuesto viajando con él; la venta suelta es un proyecto con `kind = 'loose_sale'`, sin
   vehículo, con su propio cliente (`docs/DECISIONES.md`, B8).
7. **«Vencimiento AP».** ¿Qué es, y tiene que avisar antes de vencer?
   _No bloquea: la columna existe igual; define si se agrega una alerta._
8. **Asesor y papelera.** ¿Está bien que un asesor no pueda mandar a la papelera
   un vehículo propio que tiene repuestos en curso, y que el borrado por lotes
   lo excluya?
   _Bloquea B11._
   **Respondida (dueño, 2026-10-03): sí.** Un asesor no puede mandar a la
   papelera un vehículo con repuestos en curso, y el borrado por lotes lo
   excluye. «En curso» = el vehículo tiene un proyecto con al menos un ítem en
   una fase no final y fuera de stock (`surplus_at` nulo); si todos los ítems
   están en fases finales o en stock, no hay aviso ni bloqueo. **Implementada en B11
   (2026-10-03)**: la regla sale del rol y no de una clave (como todo §10 de la papelera),
   y el lote excluye al vehículo para todos los roles que pueden hacer lotes (owner y admin);
   `docs/papelera-vehiculos.md` §7 y `docs/DECISIONES.md`.
9. **Moneda de los montos de repuestos.** ¿En qué moneda están los precios, las
   compras y los pagos?
   _Bloquea B7._
   **Respondida (dueño, 2026-10-02): cada monto lleva su moneda, USD o BOB.**
   `part_items.price`, `part_purchases` (costo unitario y total) y
   `part_project_payments` guardan `currency` (`USD` | `BOB`). La UI ofrece USD
   por defecto. El **margen se calcula por moneda** (precios USD menos compras
   USD; precios BOB menos compras BOB): nunca se restan monedas distintas. Un
   total convertido aparte, si la app tiene un tipo de cambio configurado, va
   marcado como aproximado y con la tasa usada.
   **Extendida a la configuración del cotizador en B9 (2026-10-03):** los tramos
   de logística y las cajas se guardan con su moneda (USD por defecto), **una por
   fila** y no una por configuración; el factor y el recargo son razones y no
   llevan moneda. Qué tiene que resolver B10 con las líneas en BOB, en
   `docs/DECISIONES.md`, «B9 — la moneda de los tramos y de las cajas».
