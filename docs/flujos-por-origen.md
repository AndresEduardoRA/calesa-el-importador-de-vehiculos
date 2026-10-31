# Flujos por origen: USA, China y Repuestos

Diseño de cinco cambios que se piden juntos porque se tocan entre sí:

1. `/configuracion/flujos` gobierna **tres** flujos: **USA** (el de vehículos de
   hoy), **China** (nuevo) y **Repuestos** (el de hoy).
2. Los flujos se pueden **conectar**, de forma opcional y en los dos sentidos
   (USA↔Repuestos, China↔Repuestos): una fase espera a que el otro flujo llegue a
   cierta fase. Generaliza lo que hoy hacen `counts_as_parts_arrival` y
   `project.vehicle_arrived` (B5).
3. Las **reglas de cada flujo** (vitrina, portal del cliente, participación en
   logística, alerta por demora) se encienden y se apagan desde la pantalla. Hoy
   están fijas en `FLOW_CAPABILITIES` (`configuracion/lib/flow-model.ts:77-100`).
4. **Puertos y navieras por flujo**: qué puertos de origen y de destino y qué
   navieras ofrece cada flujo, propios o compartidos con otro, a la vista en la
   pantalla del flujo. Un repuesto puede **viajar con su vehículo** (hereda
   naviera, puertos y contenedor) o separarse.
5. **Roles**: claves por flujo (ver, configurar, mover), y `/configuracion/roles`
   muestra qué puede y qué no cada rol en cada flujo.

Esto es **diseño, no implementación**. No hay migración, ni componentes, ni
actions: el SQL que aparece es ilustrativo y vive sólo en este documento. Todo lo
que dice «hoy» fue leído contra `supabase/migrations/` y `src/` el 2026-10-03,
sobre `main` en `542159aa`, no contra la memoria ni contra la base de producción.
«RyF §x» es la sección x de [repuestos-y-flujos.md](repuestos-y-flujos.md).

**Va encima de [repuestos-y-flujos.md](repuestos-y-flujos.md)**, que es su base
(el mismo motor y las mismas reglas) y que está **commiteado pero no desplegado**:
producción no tiene ninguna de sus 41 migraciones (`20261001100000` …
`20261003120000`; [despliegue-repuestos.md](despliegue-repuestos.md)). Nada de
acá reescribe esas migraciones: lo nuevo son migraciones posteriores que
redefinen, desde su cuerpo vigente, las funciones que haga falta, en una tanda de
despliegue que va después (§10.2).

**Reglas heredadas que este documento no discute** (las «Decisiones ya tomadas»
de RyF y las de `CLAUDE.md`):

- Migraciones: sólo estructura, cero UUIDs literales, aditivas. Única excepción de
  datos: filas de `permissions` y `role_permissions` (roles por `key`,
  `ON CONFLICT DO NOTHING`, con el guardián apagado alrededor del `INSERT`). Los
  backfills, por `INSERT … SELECT` y no-op la segunda vez: **este diseño no
  necesita ninguno** (§10.1).
- Los valores de negocio —las fases de China, qué regla está encendida, qué
  puertos y navieras ofrece cada flujo, los tipos de documento— se cargan desde la
  pantalla, nunca por migración.
- `anon` siempre cerrado: cada tabla y función nueva lleva su
  `REVOKE … FROM anon` estático y con firma completa; cada política, su `TO`
  explícito.
- Conflicto de edición concurrente: `PT409`, nunca `40001`.
- Lo que nace nuevo se hace cumplir **por clave** desde el primer día, como
  Repuestos.

**Supuestos.** El dueño no los confirmó: son revisables, y cada uno dice qué
cambia si resulta falso (son la decisión abierta #1, §14).

1. **China lo recorre cada unidad vendida a un cliente, agrupable por
   contenedor.** Hoy esa unidad no existe: `catalog_vehicles` es un catálogo de
   **modelos** («Vehículos del catálogo China por categoría»,
   `remote_schema.sql:8458`; «se pueden vender muchos»,
   `cotizaciones/queries/sold-vehicles.ts:18-24`), una venta China es sólo una
   cotización `final` —`convert_quote_to_sale` no crea nada para un modelo
   (`20260918120000:636-741`)— y `sales.vehicle_id`, `vehicle_payments.vehicle_id`
   y `vehicle_transport` apuntan sólo a `vehicles`, que es USA. _Si es falso_
   (China también trae stock sin cliente): la unidad tiene que poder nacer sin
   cotización y la vitrina pasa a tener sentido para China; cambian §2.2 y §4.2.
2. **Conectar = esperas entre fases + viajar juntos.** Una conexión no mueve nada:
   frena la entrada a una fase hasta que el otro flujo llegue a otra, y deja que un
   repuesto use el transporte de su vehículo. _Si «conectar» tuviera que mover_
   (que el vehículo llegue y sus repuestos avancen solos): es otro diseño,
   descartado en §3.8.
3. **RBAC sólo aditivo: las Fases 4–7 siguen diferidas**
   (`docs/rbac/README.md:19-21`). Ninguna clave nueva le quita nada a dueño, admin
   ni asesor; lo que se agrega para USA es una porción aditiva de la Fase 6, como
   A7. _Si el dueño quiere poder quitar_ (el «admin recortado» que
   `docs/rbac/README.md:50-55` dice que no se busca): es la Fase 6 completa, fuera
   de alcance.

Este diseño agrega un supuesto menor, aceptado por el dueño (#3 de §14): **la
unidad la crea una persona desde la cotización**, no la conversión a venta, que
por decisión no toca logística (`docs/DECISIONES.md`, 2026-08-29). Su otro
supuesto, «una cotización China = una unidad», **el dueño lo desmintió**: hay
ventas de varias unidades con una sola cotización. Una cotización **cubre N
unidades** y N vive en una tabla propia, `china_quote_units` (§2.2), que anota
quien crea las unidades; el monto es **por unidad** (decisión #9, §14).

---

## 0. El modelo en una página

Palabras que el resto del documento usa con significado preciso:

- **Flujo**: un grafo de fases con sus transiciones, requisitos y reglas. Hay
  tres: **USA** (fases en `vehicle_states`; lo recorre cada fila de `vehicles`),
  **China** (`china_unit_states`; lo recorre cada unidad) y **Repuestos**
  (`part_states`; lo recorre cada ítem). En TypeScript,
  `FlowKind = 'usa' | 'china' | 'parts'`.
- **Unidad China**: un vehículo físico vendido en una cotización China `final`
  (`china_units`). Es la entidad nueva. Una cotización puede cubrir varias.
- **Vínculo**: la relación, fija por código, entre una entidad de un flujo y una
  de otro. Hay dos: proyecto de repuestos ↔ vehículo USA
  (`part_projects.vehicle_id`, existe) y proyecto de repuestos ↔ unidad China
  (`part_projects.china_unit_id`, nuevo). No hay vínculo USA↔China.
- **Espera**: un requisito para entrar a una fase (`kind = 'wait'`) que se cumple
  cuando la entidad vinculada del otro flujo **llegó** a una fase dada. Es el
  «conectar» del pedido.
- **Llegó** (a la fase Q): la regla de B5 aplicada a cualquier fase. Entró a Q
  alguna vez (historial), o está en Q, o está más adelante en una fase no final;
  si terminó en una fase final sin pasar por Q, **no llegó**.
- **Fase de llegada**: la fase de un flujo de vehículos que cuenta como «llegó el
  vehículo» para repuestos. Es la marca de B5 (`counts_as_parts_arrival`), ahora
  una por flujo de vehículos (USA y China).
- **Viajar juntos**: un repuesto marcado así usa el transporte de su vehículo
  (naviera, puertos, contenedor, fechas) en vez del suyo. Lo **lee**; no lo copia.
- **Regla de un flujo** (en el código, capacidad): vitrina, portal del cliente,
  participación en logística, alerta por demora. Está **soportada** si el código
  sabe hacerla para ese flujo (fijo por código) y **encendida** si el dueño la
  prendió (dato, `flow_settings`).
- **Oferta de transporte**: qué puertos de origen, puertos de destino y navieras
  ofrecen los selectores de un flujo; propia o la de otro flujo.

Las preguntas que este diseño tenía que contestar:

| Pregunta                                                         | Respuesta                                                                                                                                                                                                                                                                                                 | Dónde |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| ¿China reusa `vehicles`/`vehicle_states` o lleva tablas gemelas? | **Tablas gemelas.** Contados hoy: 42 archivos de `src/` y 44 objetos SQL vivos leen `vehicles`, que es un lote de subasta (`lot NOT NULL`, único por plataforma); 51 archivos consumen `VehicleState` y 29 objetos SQL leen `vehicle_states`. Es más que lo que descartó la columna `flow` el 2026-10-01. | §1.2  |
| ¿Cómo se conectan dos flujos?                                    | Con un requisito **de espera** en la fase del flujo que espera, que nombra una fase del otro flujo. B5 queda como su caso más común, sin migrar datos: «Llegó el vehículo» es la espera a la fase de llegada.                                                                                             | §3    |
| ¿Qué espera un vehículo de sus muchos repuestos?                 | Que **todos sus repuestos en curso** hayan llegado (no cuentan los de stock ni los que terminaron sin llegar). Un repuesto espera a su vehículo.                                                                                                                                                          | §3.4  |
| ¿Qué es «configurar desde la UI» una regla?                      | Encenderla o apagarla, dentro de lo que el código soporta para ese flujo. **Apagar exige que ninguna fase la use**: así ningún lector de hoy cambia.                                                                                                                                                      | §4    |
| ¿Dónde se configuran puertos y navieras?                         | En la pantalla del flujo: una **oferta** por flujo (un subconjunto de `ports` y de las navieras de Contactos), propia o compartida. Sin oferta se ofrece todo, como hoy.                                                                                                                                  | §5    |
| ¿Qué claves por flujo?                                           | China nace con su trío por clave, como Repuestos. USA conserva el suyo y gana una clave aditiva para mover (la `logistics.state.transition.any` de la Fase 6). `/configuracion/roles` dice, por flujo, qué decide una clave y qué decide el rol.                                                          | §6    |

### 0.1 Hechos del código que deciden el diseño

- **`FLOW_CAPABILITIES` es «la única fuente»** de qué secciones muestra el
  inspector (`flow-model.ts:42-47`), con dos flujos (`FlowKind`, `:21`) y dos
  pestañas (`flow-access.ts:38`). Las cuatro reglas viven como columnas por fase
  sólo en `vehicle_states` (`remote_schema.sql:9365-9387`): `part_states` nació
  sin ninguna (`20261002140000`, «Ninguna de las seis columnas que sólo tienen
  sentido para vehículos»).
- **Cada regla tiene un solo lector, y es de USA.** Vitrina: `web.vehiculos_usa`
  (`20260917130000:182`); la vitrina de China no mira fases
  (`20260918120000:213`). Portal: `web.portal_snapshot`, que sólo lee
  `public.vehicles` (`20260912190000:33-41`) y se muestra desde otro repositorio
  (`elimportador-web`, `src/app/mi-vehiculo/`). Logística: la sección
  `(logistica)` vía `isBoardPhaseState` (`logistica/lib/board-phases.ts:28-32`).
  Demora: **seis lectores del umbral, no uno** (inventario del 2026-10-03,
  corregido en F1). En SQL, el cron `notify_stalled_logistics_vehicles()`
  (`remote_schema.sql:3968-4037`), que además sólo mira fases de logística
  (`:3996`). En TypeScript, el KPI «Trabados» del dashboard del admin
  (`dashboard/queries/admin-operations.ts`), la cifra «Vehículos trabados» y el
  umbral de Medición (`logistica/queries/logistics-metrics.ts`), el cuello de
  botella de La cadena y de Medición (`logistica/lib/phase-bottleneck.ts`, con
  `chain-page.ts` y `medicion/page.tsx` de llamadores) y el explicador de flujo
  (`logistica/queries/flow-explainer.client.ts`). Todos calculaban el umbral con su
  propia copia de `stale_after_days ?? valor por defecto ?? 15`; ninguno vive en una
  vista de `web` ni en el portal. La pantalla de configuración sólo muestra el
  umbral configurado.
- **B5 es la única conexión entre flujos**, y va en un sentido y a una fase: una
  marca del lado del vehículo (`vehicle_states.counts_as_parts_arrival`, con un
  índice único parcial **global**, `20261002270000:86-90`), una clave de dato del
  lado del repuesto (`project.vehicle_arrived`) y una regla con cinco estados
  (`part_projects_vehicle_status`: `arrived`, `passed`, `ended`, `pending`,
  `unconfigured`; `20261002280000:52-120`). El vehículo externo usa una fecha
  manual (`part_projects.vehicle_arrived_on`) y la venta suelta cumple siempre
  (`_part_item_field_is_set`, `20261002320000:582-618`).
- **Los lectores de requisitos filtran el tipo de forma explícita**:
  `.eq('kind', 'document')` y `.eq('kind', 'field')` en
  `transition-context.ts:62,68`, `bulk-transition.ts:165,171`,
  `admin-operations.ts:159,165`, `vehicle-logistics-reference.ts:67,72` y
  `logistics-vehicles-list.ts:294`; en SQL, `change_vehicle_state` y
  `change_part_item_state` hacen `join` al catálogo de cada tipo. Un tipo nuevo de
  requisito no rompe a ninguno: **lo ignoran**, que es otra forma de equivocarse
  (la cadena diría «puede avanzar» y la RPC lo rechazaría).
- **`change_vehicle_state` está en producción** (cuerpo vigente:
  `20261002110000`), no toma la fila con `FOR UPDATE` (deuda 12 de
  `docs/PLAN.md`) y su mensaje lo lee la UI tal cual. La sección
  `state_transition` de `scripts/rbac-smoke.sql` (`:1468-1626`) lo recorre entero
  con los tres roles de sistema, y quedó idéntica en todo el plan anterior.
- **Puertos**: `ports` no distingue origen, destino ni mercado
  (`remote_schema.sql:9892-9913`; `country` es texto libre). La tarjeta de
  transporte y el drawer de un repuesto ofrecen **todos** los puertos, también los
  `is_available = false` (`logistica/queries/vehicle-transport.ts:45-49`,
  `repuestos/queries/project-detail.ts:288,311-314`), con la misma lista para
  origen y destino (`vehicle-transport-form-modal.tsx:92-121`). El cotizador no
  usa `ports` (rutas fijas `'china' | 'usa_chile' | 'usa_bolivia' | 'dealer'`,
  `cotizaciones/queries/transport-routes.client.ts:7-22`). Todavía no hay ningún
  puerto chino cargado (`docs/rediseno/puertos-plan.md:199-211`).
- **Navieras**: una sola categoría puede ser «la» naviera
  (`contact_categories.purpose_key` es `UNIQUE`, `20261001120000:55`), así que
  USA y Repuestos ofrecen la misma lista
  (`vehicle_transport_contact_options('naviera')`, `20261001140000:82-128`;
  `parts_contact_options('naviera')`, `20261002190000:550-596`).
- **El transporte de un vehículo USA está en una tarjeta que nace plegada** en
  `/vehiculos/usa/[id]` (`page.tsx:338-350`: un `AccordionSection` sin
  `defaultOpen`, que vale `false`, `components/ui/accordion-section.tsx:9`).
- **Un repuesto no tiene ningún lazo con el transporte de su vehículo**: lleva sus
  propias columnas (`20261002190000:163-174`), y la hoja de contenedores agrupa por
  el `container_number` del repuesto y nada más (`part_container_groups`,
  `20261002320000:423-473`).
- **RBAC: USA no tiene clave para mover ni para ver.** Mover es la exención por
  `get_my_role()` más la lista de la fase o de la transición más las concesiones
  de A7 (`change_vehicle_state`); sus espejos comparan el rol real
  (`logistica/page.tsx:97`, `cadena/page.tsx:52`, `passesRoleGate` en
  `vehiculos/lib/state-targets.ts`), y la sección `(logistica)` entra por rol
  (`(logistica)/layout.tsx:68-72`). La clave que la Fase 6 diseñó para la
  exención, `logistics.state.transition.any`, no existe
  (`docs/rbac/00-diseno-rbac.md:1197-1200`).
- **`/configuracion/roles` agrupa por `permissions.module`**
  (`roles/permission-matrix.tsx:47`) y no muestra ni las concesiones por fase ni
  lo que todavía decide el rol: ningún componente de `roles/` lee las tablas
  puente. El guardián protege dos claves (`20261002140000:1580,1654`) y la
  pantalla no lo espeja: quitarle la última la rechaza la base después de guardar.

---

## 1. Tres flujos, un motor

### 1.1 Qué se comparte y qué no

| Pieza                   | USA                                                                 | China                                      | Repuestos                                             | ¿Compartido?                                      |
| ----------------------- | ------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------- |
| Lo que recorre el flujo | `vehicles`                                                          | `china_units` (nueva)                      | `part_items`                                          | No                                                |
| Fases                   | `vehicle_states`                                                    | `china_unit_states`                        | `part_states`                                         | No                                                |
| Transiciones            | `vehicle_state_transitions` (con lista de roles propia)             | `china_unit_state_transitions` (sin lista) | `part_state_transitions` (sin lista)                  | No                                                |
| Requisitos              | `vehicle_state_requirements`                                        | `china_unit_state_requirements`            | `part_state_requirements`                             | **Mismo modelo**: documento, dato y espera (§3.2) |
| Historial               | `vehicle_state_history`                                             | `china_unit_state_history`                 | `part_item_state_history`                             | No                                                |
| Tipos de documento      | `document_types`                                                    | `china_document_types`                     | `part_document_types`                                 | No (§2.6)                                         |
| Quién mueve             | enum + `vehicle_state_allowed_roles` + `…_transition_allowed_roles` | clave + `china_unit_state_allowed_roles`   | clave + `part_state_allowed_roles`                    | China copia el modelo de Repuestos                |
| Cambio de fase          | `change_vehicle_state`                                              | `change_china_unit_state(s)`               | `change_part_item_state(s)`                           | Misma secuencia (RyF §2.2)                        |
| RPC de configuración    | las de hoy                                                          | 11 gemelas `*_china_unit_state*`           | 11 gemelas `*_part_state*`                            | **Mismo contrato** (firma y SQLSTATE)             |
| Transporte              | `vehicle_transport`                                                 | `china_unit_transport`                     | columnas de `part_items`, o las de su vehículo (§5.4) | No                                                |
| Reglas y oferta         | `flow_settings`, `flow_transport_ports`, `flow_transport_carriers`  | ídem                                       | ídem                                                  | **Sí**: una fila o una lista por flujo            |
| Modelo TS y pantalla    | `flow-model.ts`, `FlujosScreen` con `?flujo=`                       | ídem                                       | ídem                                                  | **Sí**                                            |

`FlujosScreen` ya recibe sus acciones por props desde la página
(`flujos/page.tsx:146-165` y `:209-221`): China pasa las suyas, como Repuestos.

### 1.2 China: tablas gemelas, contando los lectores de hoy

La alternativa es la que RyF §1.2 descartó para repuestos, ahora con un argumento
más a favor: una unidad China **es** un vehículo. Dos variantes:

- **(a) Reusar**: cada unidad China es una fila de `vehicles` con una columna de
  origen, y sus fases son filas de `vehicle_states` con una columna `flow`.
- **(b) Tablas gemelas**: `china_units` y su flujo (`china_unit_states` y
  compañía), como Repuestos.

**Lo que (a) daría gratis**, y es real: la cadena, la bandeja y la medición de
`/logistica`; documentos (`vehicle_documents`), gastos (`vehicle_expenses`),
pagos y cuentas por cobrar (`vehicle_payments`), el portal del cliente, la alerta
por demora y las alertas de aduana y de llegada estimada. Todo eso cuelga de
`vehicles.id`.

**Lo que (a) cuesta, contado el 2026-10-03.** Una referencia cuenta si una línea
que no es comentario hace `.from('x')`, un embed `x(` o `x!`, `Tables<'x'>`, o usa
el nombre como `target_table`/`ref_table`; los objetos SQL, con la última
definición de cada uno:

| Tabla            | Archivos de `src/` (sin tests)                         | Objetos SQL vivos que la leen               | Lo que asumen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicles`       | 42 (28 con `.from('vehicles')`); 30 importan `Vehicle` | 44 (40 funciones, 4 vistas), más 5 triggers | Que una fila es un **lote de subasta**: `lot NOT NULL` (`remote_schema.sql:9198`), único con la plataforma (`idx_vehicles_platform_lot_active`, `:12940`), `platform` es `copart \| iaai`, el slug público lleva el lote, unas 20 columnas de subasta. Lo leen las funciones de subasta (`process_ended_auctions`, `notify_auctions_ending_soon`, `notify_auction_ended`), el selector de cotizaciones USA (`quote_picker_vehicles`), el buscador («vehículos de subasta»), cinco funciones de la papelera que traducen `'usa'` a `vehicles`, 18 archivos que arman `/vehiculos/usa/…` a mano y el service worker, que manda **toda** notificación con `ref_table = 'vehicles'` a `/vehiculos/usa/` (`src/app/api/sw/route.ts:50`). |
| `vehicle_states` | 19 (16 consultas); 51 consumen el tipo `VehicleState`  | 29 (26 funciones, 3 vistas), más 2 triggers | Que toda fila es una fase de USA: nombre único en toda la tabla (`vehicle_states_name_key`, `:12205`), una sola fase de llegada en todo el catálogo (`20261002270000:90`), `get_analytics` cuenta por **todas** las filas, `trash_bulk_candidates` busca «subasta terminada que nunca llegó a logística», y `vehicles.auction_auto_state_id` apunta acá.                                                                                                                                                                                                                                                                                                                                                                            |

Con (a), cada uno de esos lectores —42 archivos y 44 objetos para `vehicles`, 19 y
29 para `vehicle_states`, más los 51 que reciben un `VehicleState`— tiene que
decidir, **antes** de que exista la primera unidad, si es «sólo USA» y filtra o
«también China» y se adapta. Uno olvidado muestra una unidad China en el selector
de cotizaciones USA o una fase «En fábrica» en el filtro de `/vehiculos`, sin que
ningún test lo note. Además pide **relajar `vehicles.lot`** en producción (o
inventar lotes) y partir dos restricciones globales de `vehicle_states`. El
2026-10-01 la cuenta era «45 archivos de `src/` y una decena de funciones SQL» y
alcanzó para descartar la columna `flow`; hoy es más.

**Decisión: (b), tablas gemelas.** Ningún lector de hoy cambia porque exista
China, y el costo —RPC gemelas— ya tiene su red: `flow-config-twins.sql-parity`
pasa de pares a tríos. El precio de (b) queda escrito: **China no hereda nada de
lo de arriba**. Lo que el plan le da (fases, transporte, contenedores, documentos,
demora, repuestos) está en §12; lo que no (logística, gastos, pagos, aduana,
portal, ventas) es fuera de alcance (§13), y cada uno, cuando se pida, es una
decisión con su propio conteo.

### 1.3 `FlowKind`, las pestañas y los nombres

- `FlowKind` pasa de `'vehicles' | 'parts'` a `'usa' | 'china' | 'parts'`. Es
  interno de `configuracion` (11 archivos sin contar tests) y el cambio es
  mecánico. Se renombra porque, con China, «vehículos» deja de decir cuál: es el
  argumento de RyF §1.2 contra un nombre que mentiría para siempre.
- `?flujo=` acepta `usa`, `china` y `repuestos`. **`?flujo=vehiculos` sigue
  funcionando** como `usa`, para enlaces y marcadores viejos.
- Las pestañas dicen **USA · China · Repuestos**, en ese orden. Quién ve cada una
  no cambia de regla (§6.5).
- Encabezados: «El camino del vehículo USA», «El camino de la unidad China», «El
  camino del repuesto».
- En la base, las claves de flujo (`flow_settings.flow_key`, §4; la oferta, §5)
  son las mismas tres: `usa`, `china`, `parts`.

**Alternativa descartada: conservar `'vehicles'` y cambiar sólo la etiqueta.**
Ahorra el renombre, pero deja un valor interno que dice «vehículos» al lado de
otro flujo que también es de vehículos, y obliga a traducir entre `vehicles` (TS)
y `usa` (base).

---

## 2. La unidad China

### 2.1 Modelo

`china_units` — una unidad física vendida:

| Columna                                  | Regla                                                                                                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quote_id`                               | FK → `quotes` `ON DELETE SET NULL`, con índice **no único**: una cotización tiene hasta `china_quote_units.units_count` unidades (§2.2). La cota la hace cumplir un trigger, no una `UNIQUE`.  |
| `catalog_vehicle_id`                     | FK → `catalog_vehicles` `ON DELETE SET NULL` (el modelo).                                                                                                                                      |
| `model_label`                            | `NOT NULL`: la foto del modelo al crear (marca, modelo, año). Se muestra cuando el modelo ya no se puede leer.                                                                                 |
| `vin`                                    | Se carga cuando se conoce; si no es nulo, no está en blanco.                                                                                                                                   |
| `lead_id`, `client_name`, `client_phone` | El cliente (§2.4). `client_name` `NOT NULL`.                                                                                                                                                   |
| `current_state_id`                       | FK → `china_unit_states` `ON DELETE RESTRICT`, `NOT NULL`. `authenticated` no tiene `UPDATE` sobre esta columna (grants por columna): sólo la mueve la RPC, el mismo candado que `part_items`. |
| `notes` y auditoría                      | `created_by`, `updated_by`, `created_at`, `updated_at`.                                                                                                                                        |

`china_unit_transport` — 1:1 con la unidad (PK = `unit_id`, `ON DELETE CASCADE`),
con las columnas de `vehicle_transport`: naviera, puertos de origen y de destino,
contenedor, booking/BL, salida, llegada estimada y notas. **Tabla aparte y no
columnas de la unidad**, por lo mismo que USA (RyF §3.1) y por una razón más:
Repuestos tiene que poder leer el transporte de la unidad con la que viajan sus
piezas (§5.4) sin leer la fila de la unidad (cliente, teléfono, notas), y una
política no esconde columnas.

`china_unit_state_history` — `unit_id` (`CASCADE`), `from_state_id`,
`to_state_id`, `changed_by`, `note`, `changed_at`. Lo escribe sólo la RPC de
cambio de fase.

**Ningún precio ni costo vive en la unidad.** El precio está en la cotización, con
su propia RLS; la RLS no puede esconder una columna (la fuga F6 de
`docs/PLAN.md`).

### 2.2 Cómo nacen

Desde la cotización, **de a una o de a varias**. Una cotización China puede vender
más de una unidad y `quotes` no tiene cantidad, así que antes de crear nada alguien
tiene que decir cuántas cubre la venta.

**De dónde sale N: `china_quote_units(quote_id, units_count)`** (decisión #9, opción A).

- Tabla propia, 1:1 con la cotización: `quote_id` PK, FK → `quotes` `ON DELETE
CASCADE`, `units_count integer NOT NULL CHECK (units_count >= 1)`, y la auditoría
  (`updated_by`, `updated_at`). **Sin fila vale 1**: todas las cotizaciones de hoy
  quedan como están, no hay backfill y **`quotes` no recibe columna, `CHECK` ni
  trigger**. `enforce_final_quote_edit` no se toca: ni lo ve, porque la cantidad no
  es un dato de la cotización.
- **Lo anota quien crea las unidades** (`china.unit.write`), con
  `set_china_quote_units(p_quote_id, p_units_count)` (`SECURITY DEFINER`), que es
  la **única** vía de escritura (`authenticated` sin `INSERT`/`UPDATE`/`DELETE`). La
  pantalla la ofrece en el mismo panel que «Crear unidades» (§2.7): «Esta venta
  cubre [3] unidades». Corregirla es la misma RPC, con la misma clave: no hace falta
  ser admin ni dueño. Cada cambio se audita (`china_quote_units_set`, con el valor
  anterior y el nuevo).
- **La condición «más de 1 sólo en una venta China final sin unidad de Oficina»**
  (`import_source = 'china'`, `kind = 'final'`, `office_vehicle_id IS NULL`, fuera de
  la papelera) **la exige la RPC** al escribir, y la vuelve a exigir
  `create_china_units_from_quote` cada vez que crea. Una `CHECK` ya no puede (la
  tabla no ve las columnas de `quotes`), y no se agrega un trigger sobre `quotes`
  para vigilarla. Consecuencia, dicha: si después alguien cambia esa cotización
  (admin o dueño, que son quienes pueden editar una final) a algo que ya no cumple,
  la fila queda **inerte**: la RPC de creación la rechaza (paso 2 de abajo) y no
  nace ninguna unidad. Un `service_role` o un `psql` que escriba la tabla directo
  puede saltarse la condición, pero no la cota de abajo.
- **No multiplica ni divide ningún monto**: es una cantidad. **El monto de la
  cotización es por unidad** (decisión #9): la cotización y la ficha dicen «× 3
  unidades» y no muestran un total que nadie calculó. Las unidades no tienen precio
  (§2.1), así que no hay nada que repartir.
- **Qué significa N, dicho sin adornos**: es lo que declaró quien crea las unidades,
  no un dato que cierra el asesor. La cota (más abajo) impide crear **más** de lo
  declarado y bajar lo declarado por debajo de lo creado, pero no impide declarar
  «5» para una venta de 3. Es el precio de la opción A; se acepta porque quien tiene
  `china.unit.write` es de confianza (dueño y admin, §14 #5) y porque el dueño prefirió no tocar
  `quotes`. Lo que sí queda es la huella: cada `set_china_quote_units` está en la
  bitácora.
- **Lectura**: `SELECT` para quien tiene `china.unit.read` y para quien lee la
  cotización (la política es un `EXISTS` sobre `quotes`, con la RLS de quien llama),
  así la cotización puede decir «× 3 unidades» a su asesor. Es una cantidad, no un
  precio.
- **FK hacia una raíz de la papelera** (`quotes`): `china_quote_units.quote_id` se
  clasifica en `TRASH_FOREIGN_KEYS` como **`queda`**: la fila no muestra nada por sí
  sola (un número sin su cotización) y la purga de la cotización la borra por
  `CASCADE`.

**Qué impide crear más unidades de las vendidas.** Dos triggers, porque son dos
formas de pasarse; los dos **leen `china_quote_units`** (sin fila, N = 1):

1. `BEFORE INSERT` en `china_units` (`enforce_china_unit_quote_cap`,
   `SECURITY DEFINER`): toma la cotización con `FOR UPDATE`, cuenta las unidades
   que ya tiene y rechaza (`23514`) si con la nueva superaría N («Esta venta cubre 3
   unidades y ya tiene 3»). El candado serializa a dos que crean a la vez: gana uno,
   y el otro recibe el rechazo (`23514`), no un reintento de PostgREST. Está en el
   `INSERT` y no sólo en la RPC para que ninguna otra vía de escritura —`service_role`,
   una RPC futura, un `psql`— la saltee. **El mismo `FOR UPDATE` sobre `quotes` lo
   toma `set_china_quote_units`**, para que bajar N y crear no se crucen.
2. `BEFORE UPDATE OF units_count OR DELETE` en `china_quote_units`
   (`enforce_quote_units_floor`, `SECURITY DEFINER`: quien baja la cantidad puede no
   leer unidades): no deja bajar N —ni borrar la fila, que es bajarlo a 1— por
   debajo de las unidades ya creadas (`23514`: «Ya hay 3 unidades de esta venta;
   borrá las que sobren antes de bajar la cantidad»).

**La RPC** es `create_china_units_from_quote(p_quote_id, p_count, p_state_id)`
(`SECURITY DEFINER`), que devuelve los ids creados:

1. sesión, cuenta no bloqueada y `china.unit.write` (`42501`);
2. la cotización (tomada `FOR UPDATE`) existe, no está en la papelera, es
   `import_source = 'china'`, `kind = 'final'`, `status = 'active'`, tiene
   `catalog_vehicle_id` y **no** tiene `office_vehicle_id` (una «China con unidad
   física» ya es una unidad de Oficina y no viaja; `docs/DECISIONES.md:241`);
3. `p_count` entre 1 y lo que falta (N menos las que ya tiene); si no, `23514` con
   los tres números: «Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1
   más». Una venta completa responde «Esta venta ya tiene sus 3 unidades»; así un
   doble clic no duplica nada y no hace falta un `PT409`;
4. la fase es inicial y activa; si hay más de una inicial, `p_state_id` es
   obligatorio, como el alta de un repuesto (RyF §6.8);
5. en **una sola transacción**, para cada una de las `p_count` unidades: copia la
   foto del modelo y el cliente (§2.4), inserta, escribe la entrada del historial y
   audita (`china_unit_created`, una fila por unidad). Todo o nada.

Las unidades de una misma venta nacen **iguales** (mismo modelo, cliente y fase) y
se distinguen por lo que se les carga después: VIN, contenedor, documentos. La
pantalla las rotula «Unidad 2 de 3» por orden de alta (`created_at`, `id`), un
cálculo y no una columna: el rótulo sólo existe para que el selector de un proyecto
de repuestos (§3.1) y la hoja no muestren dos filas idénticas.

Lee `quotes` y `catalog_vehicles` siendo `DEFINER`, así que `set_china_quote_units`,
`create_china_units_from_quote` y los dos triggers se clasifican en
`trash-readers.ts` como `filtra`: filtran `deleted_at` en el cuerpo.

**Alternativa descartada: que `p_count` sea sólo un argumento, sin guardar N.**
No toca `quotes` —que está en producción—, pero tampoco hay nada contra lo cual
comparar: quien crea escribe «5» para una venta de 3 y la base lo acepta; la
segunda llamada vuelve a poder crear otras 5. La cota tiene que salir de un dato
guardado de la venta.

**Alternativa que se descartó primero y ahora se adopta: la tabla aparte.** La
primera versión de este diseño la rechazó (`china_quote_quantities`) por dos
razones, y el dueño las pesó distinto en la #9:

- _«Se saltaría `enforce_final_quote_edit`: la cantidad quedaría en manos de quien
  crea unidades en vez de las de quien cerró la venta»._ Es cierto, y es lo que el
  dueño decidió: **N lo anota quien crea las unidades**. Que la cantidad signifique
  «declarada al crear» y no «cerrada por el asesor» es el costo (arriba, «Qué
  significa N»); lo que gana es no tocar `quotes` (que está en producción, con su
  RLS y sus triggers), no tocar el wizard ni `saveChinaQuote`, y que ningún rol
  que no sea admin necesite una RPC especial para un cambio que la cotización final
  le prohíbe: la opción que el diseño recomendaba exigía `set_china_quote_units`
  igual, sólo para saltear a `enforce_final_quote_edit`.
- _«Duplicaría la política de quién edita una cotización»._ Ya no: la tabla no
  copia esa política, tiene la suya a propósito (`china.unit.write`), porque
  decidir cuántas unidades se crean es del flujo China y no de la edición de la
  cotización.

**Alternativa descartada: la columna `quotes.units_count`** (la que este diseño
traía antes de la #9). Dejaba N en manos de quien cierra la venta y heredaba
gratis la RLS y el candado de la cotización final, pero exigía tocar `quotes` en
producción (columna, dos `CHECK`, un trigger) y el wizard, y su condición «sólo
China final sin Oficina» vivía como `CHECK`, que es lo que la tabla propia pierde (arriba).

**Alternativa descartada: no devolver el lugar de una unidad borrada** (un contador
`units_created` que sólo sube). Impediría rehacer una unidad creada por error, y
agrega una columna que mantener, para frenar algo que no es un abuso: borrar exige
no tener historial, documentos ni proyecto (§2.5), y rehacerla da exactamente la
misma unidad.

**Alternativa descartada: crearla dentro de `convert_quote_to_sale`.** La
conversión es de ida, la comparten USA y Oficina, y «la venta no toca ninguna fase
de logística»: un cambio de fase puede fallar y dejar la venta a medias
(`docs/DECISIONES.md`, 2026-08-29). Crear las unidades es un paso aparte y
explícito, que además puede esperar a que la venta se confirme, y que puede hacerse
en tandas cuando las unidades llegan en embarques distintos.

**Alternativa descartada: unidades sueltas, sin cotización.** Contradice el
supuesto 1. Si China también trae stock sin cliente, `quote_id` deja de ser el
único origen y se agrega un alta manual (§14 #1).

### 2.3 El contenedor

«Agrupable por contenedor» es una **vista**, no una entidad: las unidades con el
mismo `china_unit_transport.container_number` (sin distinguir mayúsculas ni
espacios) forman un grupo. Es el criterio de la hoja de llegada marítima de
repuestos (`part_container_groups`) y de RyF §3.2: «así no se reconstruye un
`shipments` paralelo».

- `china_container_groups(p_state_ids, p_pattern, p_limit, p_offset)`: una fila
  por contenedor con sus unidades, sus fechas y cuántos repuestos viajan con ellas
  (§5.4); paginada por contenedor, como `part_container_groups`.
- **Editar el transporte de un contenedor** es
  `set_china_container_transport(p_container, p_patch, p_expected_updated_at)`:
  aplica naviera, puertos, booking y fechas a todas sus unidades en una
  transacción, con `PT409` si alguna cambió mientras tanto, y audita una fila por
  unidad.
- **«Marcar llegó»** es mover por lote las unidades del contenedor
  (`change_china_units_state`, unidad por unidad, como `change_part_items_state`).
  Desde H9 la hoja ofrece sólo las fases a las que el grafo deja ir desde las de las
  unidades marcadas; la RPC sigue validando una por una.
- **La ventana de fases (H9).** Editar el transporte de un contenedor entero se
  rechaza, nombrando la unidad y su fase, si UNA unidad en curso está en una fase con
  la marca «Se puede asignar contenedor» apagada (`china_unit_states.allows_container_assignment`):
  el contenedor entero toca a todas sus unidades. Y en la ficha de una unidad el
  contenedor no se pone, no se cambia ni se vacía fuera de esas fases
  (`docs/DECISIONES.md`, «H9 de la auditoría de coherencia»).

**Alternativa descartada: una tabla `china_containers`** (número, naviera,
puertos, llegada estimada; las unidades apuntan a ella). Ahorraría la edición por
lote, pero es el `shipments` que la política del 2026-09-23 acababa de sacar de la
interfaz (`logistica/README.md`, hoy revocada; ver la nota de §5.5): una agrupación con su propio ciclo de
vida, sus «agrupaciones fantasma» y su limpieza. La pantalla igual trabaja por
contenedor; la base guarda el transporte de cada unidad.

### 2.4 El cliente

Como el proyecto de repuestos (RyF §14 #1): **dato propio, con vínculo opcional al
lead**. Al crear, `lead_id` viene de la cotización y `client_name` del lead;
`client_phone` se copia **sólo si quien crea la unidad puede ver ese teléfono**
(`get_lead_phone`, la protección por asesor de `leads`). Una RPC `DEFINER` que lo
copiara sin mirar eso se lo mostraría a todo el que ve unidades China. Después se
editan como datos de la unidad.

**Una cotización sin lead** (`quotes.lead_id` es opcional): «Crear unidades China» **pide el nombre del cliente**
en vez de exigir vincular un lead (C3). `create_china_units_from_quote` recibe un cuarto argumento,
`p_client_name`: **con lead se comporta exactamente igual** (el nombre se ignora y sale del lead); sin lead usa el
nombre tecleado (sin espacios sobrantes, hasta 200 caracteres), la unidad nace con `lead_id` y `client_phone` en
`NULL`, y sin nombre rechaza con el mismo `23514` de siempre. Después se corrige en la ficha como cualquier dato.

### 2.5 Borrar, la papelera y la cotización

- **Borrar**: sólo con `delete_china_unit(p_id)` (`china.unit.write`), y sólo si la
  unidad no tiene más historial que el de su alta, ni documentos, ni un proyecto de
  repuestos (`23514` con el motivo). Si no, la unidad sigue su flujo hasta una
  fase final. Borrar una unidad **le devuelve su lugar a la venta** (la cota cuenta
  las que existen, §2.2).
- **No es raíz de la papelera**: `china_units` no entra a `TRASH_TABLES`. Sus dos
  FK hacia raíces se clasifican en `TRASH_FOREIGN_KEYS` como **`queda`**
  (`china_units.catalog_vehicle_id` y `china_units.quote_id`): una unidad tiene
  plata pagada y un auto en tránsito, y no se esconde porque su modelo o su
  cotización vayan a la papelera. Muestra su foto (`model_label`, `client_name`).
  Ninguna política suya mira a esas tablas, y la purga pone las FK en `NULL`
  (`_trash_purge_one` sólo aborta ante `NO ACTION`).
- **No se agrega un aviso en `_trash_preview`** (§13): una cotización con
  comprobante ya no entra a la papelera, y un modelo con cotizaciones finales nunca
  es candidato del borrado por lotes (C3 de `docs/papelera-vehiculos.md` §9.2).

### 2.6 Documentos

`china_unit_documents`, con el mismo formato que `part_item_documents` (estado,
borrado suave, revisión, `mime_type`), y un catálogo **propio**,
`china_document_types`. Los archivos van al bucket `vehicle-files` bajo
`china/{unidad}/…`, con políticas de `storage.objects` por prefijo y
`china.document.write`; las de logística se acotan a «ni `parts/` ni `china/`»
(desde B6 son «no `parts/`»). `storage_object_refcount` suma
`china_unit_documents.storage_path` y la columna entra en
`STORAGE_REFERENCE_COLUMNS`. Valen las cuatro capas contra huérfanos de
`CLAUDE.md`, y un documento no se comprime.

**Alternativa descartada: usar el catálogo de USA (`document_types`).** Le
ahorraría al dueño cargar dos veces «BL» o «DUI», pero ata dos flujos por su
catálogo: `delete_document_type` y los conteos de uso (en producción) tendrían que
sumar China, y el catálogo se edita con `logistics.catalog.write`, que quien
configura China puede no tener. Es la misma razón por la que Repuestos tiene el
suyo. Es la decisión abierta #6.

### 2.7 Pantallas

La sección `(china)`, con la forma de `(repuestos)`: layout con
`requireProfile()` + `getEffectivePermissions().has('china.unit.read')` (si no,
`notFound()`), sidebar y nav móvil con su modelo en `china/lib/china-nav.ts`, y el
ítem «China» en la nav principal con `permission: 'china.unit.read'`.

| Ruta                        | Qué es                                                                                                                                                                                                              | Clave                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `/china`                    | La hoja de unidades: modelo, cliente, VIN, fase, contenedor, naviera, salida, llegada estimada. Filtros en la URL (nuqs + `FilterShell`) por fase, contenedor, cliente y modelo; mover por lote.                    | `china.unit.read` (+ `advance`)          |
| `/china/unidades/[id]`      | La ficha: cabecera (modelo con enlace a `/vehiculos/china/[id]`, cliente, VIN, cotización), fase y «Avanzar» con lo que pide la próxima, **transporte desplegado**, documentos, historial y la tarjeta «Repuestos». | `china.unit.read`                        |
| `/china/contenedores`       | Las unidades agrupadas por contenedor; editar el transporte del contenedor; «Marcar llegó».                                                                                                                         | `china.unit.read` (+ `write`, `advance`) |
| `/china/tipos-de-documento` | El catálogo `china_document_types`.                                                                                                                                                                                 | `china.catalog.write`                    |

En la cotización China final aparece «Unidades China: 2 de 3» con sus enlaces, el
monto rotulado «por unidad × 3» y, con `china.unit.write`, un panel: «Esta venta
cubre [3] unidades» (`set_china_quote_units`, §2.2) y, si faltan, «Crear unidades»,
con la cantidad ya preseleccionada en lo que falta y editable hacia abajo: se pueden
crear 2 hoy y 1 cuando llegue el otro embarque. Quien no tiene la clave ve el «2 de
3» y el «× 3», sin panel. La ficha de cada unidad dice «Unidad 2 de 3» de su
venta. Nada de esto toca
`/vehiculos?origen=china`, que sigue siendo el catálogo de modelos.

---

## 3. Conexiones: esperas entre flujos

### 3.1 Vínculos

Conectar dos flujos exige saber qué entidad de uno corresponde a cuál del otro.
Eso es **cableado de código** (una FK), no configuración:

| Vínculo           | Columna                               | Cardinalidad             |
| ----------------- | ------------------------------------- | ------------------------ |
| Repuestos ↔ USA   | `part_projects.vehicle_id` (existe)   | un proyecto por vehículo |
| Repuestos ↔ China | `part_projects.china_unit_id` (nueva) | un proyecto por unidad   |

`part_projects.china_unit_id`: FK → `china_units` `ON DELETE RESTRICT` (una
unidad con proyecto no se borra, §2.5), única cuando no es nula, con dos `CHECK`
**nuevos** (no se toca el de B8): un proyecto no apunta a un vehículo USA **y** a
una unidad, y `kind = 'vehicle' OR china_unit_id IS NULL` (una venta suelta no
tiene vehículo). El alta de proyecto ofrece «vehículo USA», «unidad China» o
«externo»; las unidades de una misma venta se rotulan «Unidad 2 de 3» (§2.2).

**No hay vínculo USA↔China**, y por eso tampoco conexión USA↔China: ninguna
entidad de uno corresponde a una del otro (§13).

### 3.2 La espera es un requisito

Una espera es una fila más de la tabla de requisitos **del flujo que espera**, con
`kind = 'wait'`:

| Tabla de requisitos                     | Columna nueva                                  | Apunta a                              |
| --------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| `vehicle_state_requirements` (USA)      | `wait_part_state_id`                           | `part_states`                         |
| `china_unit_state_requirements` (China) | `wait_part_state_id`                           | `part_states`                         |
| `part_state_requirements` (Repuestos)   | `wait_vehicle_state_id`, `wait_china_state_id` | `vehicle_states`, `china_unit_states` |

- `kind` amplía su `CHECK` a `document | field | wait` (`DROP CONSTRAINT` +
  `ADD CONSTRAINT`). Es **la única relajación** de este diseño, acotada por el
  `CHECK` de abajo. Las filas de hoy no cambian: una fila `wait` tiene
  `document_type_id` y `field_key` nulos, y las dos equivalencias de A5a
  (`(kind = 'document') = (document_type_id is not null)` y la de `field`) la
  aceptan tal cual.
- `CHECK`: `kind = 'wait'` ⇔ exactamente una columna `wait_*` no nula. `UNIQUE`
  parcial `(state_id, wait_*)`: una fase no espera dos veces a la misma fase.
- Las FK `wait_*` son **`ON DELETE RESTRICT`**: borrar una fase que otro flujo
  espera se rechaza con un mensaje legible («La fase «Ruta taller» del flujo
  Repuestos espera a ésta: quitá esa espera o jubilá esta fase»), que
  `delete_vehicle_state`, `delete_part_state` y `delete_china_unit_state` cuentan
  antes de borrar. **No cascadea**: la espera es configuración del otro flujo, y
  quien borra la fase puede no tener la clave para configurarlo.
- `is_blocking` y `notes` valen como siempre: una espera que «sólo avisa» se
  muestra y no frena.
- La valida el trigger de forma de cada tabla (`enforce_vehicle_state_requirement_shape`
  y sus gemelos): la fase apuntada existe y la espera es entre flujos vinculados
  (§3.1).
- Se crea con una RPC nueva por flujo (`add_vehicle_state_wait`,
  `add_china_unit_state_wait`, `add_part_state_wait`), y se quita o se marca
  bloqueante con las de hoy (`remove_*_requirement`,
  `set_*_requirement_blocking`), que aprenden a nombrarla en la auditoría (el
  `coalesce` de A5a, ahora con tres ramas). **No se cambia la firma de
  `add_state_requirement`**: está en producción, y otra firma es `DROP` +
  `CREATE` con sus grants y dos sobrecargas posibles; una RPC aparte es aditiva y
  la pantalla ya recibe las acciones por props. Las tres nuevas entran como trío en
  `flow-config-twins`.

**Alternativa descartada: una tabla `flow_connections` evaluada aparte.** Un
requisito ya tiene todo lo que una espera necesita —se evalúa sólo al entrar,
puede bloquear o sólo avisar, se muestra en «Qué pide para entrar», en el progreso
y en el motivo de un rechazo— y las tres RPC de cambio de fase ya lo recorren. Una
tabla aparte duplicaría cada uno de esos lectores.

### 3.3 «Llegó»: una sola regla para los tres flujos

La regla de B5 (`part_projects_vehicle_status`, con la corrección de `ended`),
sacada de la fase marcada y aplicada a una fase Q cualquiera, para una entidad E de
su flujo:

| Estado    | Cuándo                                                                                  | ¿Cumple? |
| --------- | --------------------------------------------------------------------------------------- | -------- |
| `arrived` | E tiene una entrada de historial **a Q** (la fecha es la primera, en el día de Bolivia) | sí       |
| `passed`  | sin esa entrada, E está **en** Q, o en una fase **no final** con `sort_order` mayor     | sí       |
| `ended`   | sin esa entrada, E está en una fase **final**                                           | no       |
| `pending` | ninguno de los anteriores                                                               | no       |

Se implementa una vez por tipo de entidad —`_vehicle_reached_state`,
`_china_unit_reached_state` y `_part_item_reached_state`—, con la misma tabla de
casos fijada por una sonda. Son `SECURITY INVOKER`: ven sólo lo que la RLS de
quien llama deja ver, como `_vehicle_field_is_set` desde A5b-fix, y por eso
pueden tener `EXECUTE` para `authenticated` (las llama `part_projects_vehicle_status`,
que es `INVOKER`) sin ser un oráculo. Son exactamente las reglas de B5: la fecha
nunca sale del orden y el «pasó» sí, y una fase final no distingue una entrega de
un abandono (el costo que B5 ya asumió, cabecera de `20261002280000`).

**Cuándo una espera no aplica** (se cumple sin mirar nada):

- **De un repuesto a su vehículo**: el proyecto no tiene vínculo con el flujo
  esperado (es externo, es una venta suelta, o está vinculado al otro flujo), o el
  vehículo no se puede leer (USA en la papelera, o purgado). Una espera a USA no
  aplica en el proyecto de una unidad China, ni al revés: una fase de repuestos
  puede tener una espera a USA y otra a China, y cada proyecto cumple la suya.
- **De un vehículo o una unidad a sus repuestos**: no tiene proyecto, el proyecto
  está cerrado (`closed_at`), o no tiene repuestos en curso (§3.4).

Para un vehículo **externo** la espera general no aplica porque no hay historial
que mirar; el atajo de B5 (§3.5) sí tiene la fecha manual.

**Que no aplique no es un atajo silencioso (H10).** Cerrar el proyecto o pasar los repuestos a stock destraba a la
entidad con `parts.project.write` y sin ninguna clave suya: es lo de arriba y **no cambia**. Lo que sí queda dicho,
en USA y en China: (1) **la bitácora de auditoría** de la entidad guarda una fila `flow_wait_lifted` (quién, la
causa, la fase que la frenaba, la esperada y cuántos repuestos quedaron sin llegar) cuando la acción deja sin
frenar una espera bloqueante que hoy frenaba —**no** en el historial de fases, que es el reloj de la fase—;
(2) Repuestos pide confirmar antes de cerrar el proyecto o de pasar a stock el repuesto que faltaba, listando a
quién destraba; (3) el panel de esperas de la ficha dice por qué «no aplica» (proyecto cerrado, repuestos a
stock, sin proyecto, sin repuestos), quién y cuándo. **En el otro sentido** el atajo existe una sola vez: un
vehículo USA en la papelera (o purgado) no se puede leer, y las esperas de sus repuestos al vehículo no aplican;
se lo registra en la bitácora del vehículo y la papelera lo dice en su confirmación. Para China no existe: una
unidad no va a la papelera ni se borra con un proyecto (§2.5). `docs/DECISIONES.md`, «H10 de la auditoría de coherencia».

### 3.4 Un vehículo espera a sus repuestos

Un repuesto espera a **su** vehículo: una entidad. Un vehículo, o una unidad,
espera a **sus repuestos**: muchas. La regla:

- Cuentan los repuestos **en curso** del proyecto vinculado: `surplus_at IS NULL`
  (el stock ya no es de este vehículo; la misma definición que el aviso de la
  papelera, B11).
- De ésos, los que están `ended` frente a Q —terminaron en una fase final sin
  pasar por Q: un «PERDIDO»— **no frenan**, porque no van a llegar nunca. Se
  muestran.
- La espera se cumple cuando **ninguno** está `pending`.

El motivo dice cuántos: `Repuestos en «Instalado» (llegaron 1 de 3; 1 terminó sin
llegar)`. Que un repuesto terminado sin llegar no frene es la decisión abierta #2.

**Un repuesto que aparece después (d7).** La espera se evalúa sólo al entrar a la fase (§3.2): un repuesto
agregado, o que vuelve del stock, cuando la entidad ya está en la fase o la pasó **no la frena**. No cambia. La
ficha lo avisa («hoy faltan N de M: se agregó o volvió un repuesto que todavía no llegó») para una espera
bloqueante de una fase ya pisada con repuestos pendientes (H10).

**Alternativa descartada: un modo «al menos uno llegó»**, configurable por
espera. No hay un caso pedido, y sería una segunda semántica que el dueño tendría
que tener presente en cada fase. Si aparece, es una columna `wait_mode` con su
`CHECK`.

### 3.5 B5 dentro del modelo nuevo

B5 **no se migra ni se borra**: se generaliza a su alrededor.

- **La fase de llegada pasa a ser una por flujo de vehículos.**
  `vehicle_states.counts_as_parts_arrival` sigue siendo la de USA, con su índice
  único parcial, y `china_unit_states.counts_as_parts_arrival` es la de China, con
  el mismo índice y la misma desmarca en su `update_*`. Se marca desde el bloque
  «Conexiones» de cada flujo (§3.7), no ya desde una sección suelta del inspector.
- **`project.vehicle_arrived` («Llegó el vehículo») es la espera a la fase de
  llegada**, con dos cosas que una espera general no tiene y por las que se
  conserva: es **de los dos flujos** —mira la fase de llegada de USA o la de China
  según el vínculo del proyecto— y para un vehículo **externo** usa la fecha manual
  (`vehicle_arrived_on`). En la pantalla aparece entre las esperas, como «Llegó el
  vehículo (a la fase de llegada de su flujo)».
- `part_projects_vehicle_status` se reescribe sobre la regla común (`DROP` +
  `CREATE`, porque devuelve una columna más, `flow`): proyecto vinculado y legible
  → la regla de §3.3 contra la fase de llegada de su flujo; externo, purgado o
  ilegible → la fecha manual; venta suelta → se cumple (la rama de B8). Mismos
  estados que hoy; `unconfigured` sigue siendo «su flujo no tiene fase de
  llegada».
- **Sin migrar datos**: los requisitos `project.vehicle_arrived` que el dueño
  cargue después de desplegar B5 siguen valiendo igual, ahora también para los
  proyectos de unidades China. Convertirlos en esperas sería un `UPDATE` de datos,
  fuera de las reglas.

**Alternativa descartada: generalizar sólo la marca** (N fases marcadas por
flujo, cada una con su clave de dato fija). Obliga a configurar en dos pantallas
—marcar en el flujo esperado, pedir en el que espera—, con dos claves distintas, y
con una marca por par de flujos dos fases no pueden esperar a fases distintas.

### 3.6 Quién ve el estado de una espera

Una espera cruza permisos: quien mueve un vehículo USA puede no tener
`parts.project.read`, y quien mueve repuestos puede no tener `china.unit.read`.

- **Para mover**, las tres RPC de cambio de fase son `SECURITY DEFINER` y evalúan
  todo. El motivo de un rechazo nombra la fase esperada y, del lado de los
  repuestos, **sólo números** («llegaron 1 de 3»): nunca descripciones, precios
  ni proveedores.
- **Para mostrar** (la cadena, la bandeja, «Avanzar», el progreso de la ficha):
  `vehicle_waits(p_vehicle_ids)` y `china_unit_waits(p_unit_ids)` son
  `SECURITY DEFINER`, porque leen repuestos ajenos a quien mira. Devuelven, por
  espera, la fase, el estado y los números; acotadas a los ids de la página; con
  el gate de quien mira lo que espera (`logistics.read.all` o
  `can_access_vehicle_logistics`; `china.unit.read`). `vehicle_waits` lee
  `vehicles`: entra en `trash-readers.ts` como `filtra`. Los lectores SQL de la
  cadena (`logistics_chain_summary`, `logistics_inbox_facts`, que son `INVOKER`)
  usan la misma cuenta, `_vehicle_parts_wait(p_vehicle_id, p_part_state_id)`
  (`DEFINER`), que reafirma ese gate adentro: tiene `EXECUTE` para
  `authenticated` porque la llaman lectores `INVOKER`, y aun así no es un oráculo
  de repuestos para cualquiera (la lección de A5b-fix, `docs/DECISIONES.md`).
- **Del lado de los repuestos**, para USA no hace falta nada nuevo: `vehicles`, su
  historial y sus fases ya se leen (RyF §8). Para China, tres políticas
  **aditivas** de `SELECT`, como la de B5 sobre `vehicle_transport`
  (`20261002270000:523`): quien tiene `parts.project.read` lee la unidad, su
  historial y su transporte **sólo si un proyecto la vincula**. Con eso
  `part_projects_vehicle_status` y las esperas hacia China siguen siendo
  `INVOKER`, y se miden en `verify:leaks` como F14.

**Alternativa descartada: que cada lector mire los repuestos con la RLS de quien
mira.** Un asesor de logística sin `parts.project.read` vería «ningún repuesto» y
un vehículo frenado se le mostraría libre: el error que §0.1 describe, al revés.

### 3.7 En la pantalla

- **«Qué pide para entrar»** (`state-requirements-section.tsx`) suma un tercer
  tipo, **«Espera a otro flujo»**: se elige el flujo (sólo los vinculados: desde USA
  o China, Repuestos; desde Repuestos, USA o China, más «Llegó el vehículo») y la
  fase, y si bloquea o sólo avisa.
- **Bloque «Conexiones»** en los ajustes del flujo (§4.3): las esperas en los dos
  sentidos —«Este flujo espera a…» y «Esperan a este flujo…»—, cada una con
  enlace a su fase, y la **fase de llegada** del flujo (USA y China). Las del otro
  sentido se ven y no se editan: se editan en la pestaña del flujo que espera, con
  su clave.
- **«Revisar»** (`buildFlowChecks`) suma dos avisos: **esperas cruzadas** (una
  fase de USA espera a una de Repuestos que, por otra espera, necesita que ese
  vehículo llegue más adelante: un abrazo mortal que la base no impide, como no
  impide una fase sin salida) y **espera a una fase jubilada** (nadie nuevo llega;
  sólo cumplen los que ya pasaron).
- El inspector de la fase **esperada** dice cuántas esperas la nombran, que es lo
  que impide borrarla.

### 3.8 Lo descartado

- **Que conectar mueva** (llegar a una fase de USA hace avanzar los repuestos). Un
  cambio de fase pasa por grafo, roles y requisitos, y cualquiera puede fallar:
  mover en cascada deja la mitad hecha o necesita un permiso que quien movió no
  tiene. Las esperas frenan; avanzar sigue siendo de una persona.
- **Esperas entre USA y China**: no hay vínculo (§3.1).
- **Esperas sobre un dato del otro flujo** («el vehículo tiene naviera»): un dato
  se pide en el flujo dueño del dato; una espera mira fases.

---

## 4. Reglas por flujo

### 4.1 Soportada y encendida

«Configurar una regla desde la UI» no puede querer decir prender cualquier regla
en cualquier flujo: la vitrina de un repuesto no la lee nadie, y prenderla sería
un interruptor que no hace nada. Entonces cada regla de cada flujo tiene dos
atributos:

- **Soportada** — cableado de código: el flujo tiene las columnas por fase y el
  lector existe. Vive en `_flow_supports(p_flow, p_rule)` (SQL, `IMMUTABLE`) y en
  su espejo `FLOW_SUPPORT` (TS), fijados por un test de paridad. Una regla no
  soportada se muestra igual, apagada, con el motivo.
- **Encendida** — dato: `flow_settings`, editable desde la pantalla. Sin fila vale
  el valor por defecto del código, **que es el de hoy**: USA con las cuatro
  encendidas; China y Repuestos con todas apagadas.

`flow_settings`: `flow_key text PRIMARY KEY` (`CHECK` `usa | china | parts`),
cuatro `boolean NOT NULL` (`logistics`, `stale_alert`, `public_showcase`,
`client_portal`), `transport_offer_from` (§5.2), `updated_by` y `updated_at`.
**La migración no inserta filas**: la primera la crea la RPC cuando alguien cambia
algo, con los valores vigentes.

**Alternativa descartada: sembrar las tres filas.** Sería extender la excepción de
datos (hoy sólo claves de permiso) para algo que el valor por defecto resuelve.

### 4.2 La matriz

| Regla                      | Columnas por fase                                         | Lector                                                                                          | USA                                                            | China                                                                                                         | Repuestos                                                                 |
| -------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Participación en logística | `is_logistics_phase`                                      | `(logistica)`: cadena, bandeja, medición                                                        | soportada · encendida                                          | **no soportada**: `/logistica` lee `vehicles`; China tiene su hoja (§2.7)                                     | no soportada                                                              |
| Alerta por demora          | `stale_after_days`                                        | el cron `notify_stalled_*`, el dashboard, Medición, el cuello de botella y el explicador (§4.3) | soportada · encendida (sólo mira fases de logística, como hoy) | soportada desde **D1** · nace apagada                                                                         | **no soportada**: el dueño decidió no avisar la demora de repuestos (§13) |
| Vitrina del sitio          | `is_public_listing`                                       | `web.vehiculos_usa`                                                                             | soportada · encendida                                          | **no soportada**: la unidad ya está vendida; la vitrina de China es el catálogo de modelos, que no mira fases | no soportada                                                              |
| Portal del cliente         | `is_client_visible`, `client_label`, `client_description` | `web.portal_snapshot` + `elimportador-web`                                                      | soportada · encendida                                          | **no soportada**: el portal lee sólo `vehicles` y vive en otro repositorio                                    | no soportada                                                              |

Al final del plan, entonces, el dueño puede **encender** la demora en China y
**apagar** cualquiera de las cuatro de USA. Las demás combinaciones se
ven como «no disponible en este flujo» con su motivo: hacer una soportada es
código, y cada una es su propia decisión (§13).

### 4.3 Encender y apagar

- **Encender** una regla soportada muestra su sección en el inspector de cada
  fase. Si es de marca, no cambia nada más: hasta que se marque una fase, nada se
  ve distinto. La demora, en cambio, empieza a avisar al día siguiente, con el
  umbral de cada fase o, si no tiene, el de hoy
  (`app_settings.logistics_stale_days_default`); la pantalla lo dice antes de
  confirmar.
- **Apagar una regla de marca** —logística, vitrina, portal— **exige que ninguna
  fase la tenga marcada**: la RPC rechaza (`23514`) y nombra las fases («Desmarcá
  «En patio» y «Listo para entregar» antes de apagar la vitrina de USA»). Por eso
  **ningún lector cambia**: un flujo con la regla apagada no tiene fases marcadas,
  y el lector de hoy ya da «nada». Como la política de `vehicle_states` es
  `FOR ALL` y deja escribir directo por la API, un trigger
  `BEFORE INSERT OR UPDATE` rechaza marcar una fase con la regla apagada: la base
  cumple la regla que la pantalla dice. El trigger es `SECURITY DEFINER`, como el
  de formatos de A5b, para no depender de que quien escribe pueda ejecutar las
  funciones internas.
- **Apagar la demora** no tiene marca que mirar (`stale_after_days` nulo hereda el
  umbral por defecto: «encendida» es lo normal). Y **no es sólo el cron el que la
  lee** (§0.1): el dashboard y el panel de logística muestran «trabados» con el mismo
  umbral, y un cron callado al lado de un dashboard que sigue marcando es la
  contradicción que el propio código prohíbe (`admin-operations.ts`: «los dos tienen
  que dar el mismo número o el dashboard contradice a las notificaciones»). Por eso
  el umbral efectivo se decide **en un solo lugar**: `flow_stale_threshold(flow,
own)` en SQL y su espejo `effectiveStaleThreshold` en TypeScript, que devuelven 0
  —«sin alerta», lo que `stale_after_days = 0` ya significaba en todos los lectores—
  cuando la regla del flujo está apagada. Ningún lector necesita una rama propia: el
  cron, el dashboard, el panel, el cuello de botella (que sin umbral cae a la
  magnitud) y el explicador cambian el `?? por defecto` por la función, y el de
  China (D1) nace usándola. Para Repuestos la función devuelve 0 siempre: la regla
  no está soportada (§13). Un test de `sql-parity` fija que SQL y
  TypeScript dan lo mismo sobre la misma tabla de casos y que ningún archivo vuelve
  a calcular el umbral por su cuenta, y un e2e mide que el cron, el dashboard y el
  panel dan el mismo número con la regla encendida y apagada.
- La RPC: `set_flow_rule(p_flow, p_rule, p_enabled, p_expected_updated_at)`, con
  la clave de **configurar** ese flujo (`42501`), regla no soportada (`22023`),
  marcas presentes (`23514`), `PT409` sobre `flow_settings.updated_at`, y
  auditoría `flow_settings_updated` con el antes y el después.
- La pantalla: un panel **«Ajustes del flujo»** en `/configuracion/flujos`, a la
  vista y no plegado, con tres bloques: **Reglas** (éste), **Transporte** (§5.3) y
  **Conexiones** (§3.7). La vitrina de USA, además, sigue avisando si
  `web_settings.show_usa` está apagado (el aviso de hoy del inspector).

**Alternativa descartada: que los lectores miren `flow_settings`** (las marcas se
quedan y la regla apagada hace que el lector las ignore). Permitiría apagar sin
desmarcar y volver a encender con todo como estaba, pero cambia cuatro lectores
de producción —una vista de `web`, la función del portal que consume otro
repositorio, la cadena y el cron— para algo que se resuelve desmarcando. Con la
regla de arriba sólo cambia el cron, y por una razón que no tiene alternativa.

**Alternativa descartada: guardarlas en `app_settings`**: su `UPDATE` es sólo del
dueño por rol (`remote_schema.sql:14562`) y su RPC ya se rompió tres veces por
copiar un cuerpo viejo (RyF §9.1).

### 4.4 `FLOW_CAPABILITIES` se parte en dos

`FlowCapabilities` (`flow-model.ts:48-75`) junta hoy dos cosas distintas:

- **Cableado**, que sigue en código (`FLOW_STRUCTURE`): cómo se mueve
  (`roleRule`: `vehicle` en USA; `phase` en China y Repuestos), qué datos evalúa
  (`requirementFields`), dónde vive su catálogo de documentos
  (`documentCatalog`), su sustantivo y **qué reglas soporta** (`FLOW_SUPPORT`).
- **Reglas**, que pasan a dato: `logisticsPhase`, `staleAlert`, `publicShowcase`
  y `clientPortal`. La página las lee de `flow_settings` (con los valores por
  defecto del código) y se las pasa a `FlujosScreen`, que deja de preguntarle a la
  constante.

`arrivalMarker` deja de ser una capacidad: la fase de llegada existe en los flujos
que tienen vínculo con Repuestos (USA y China) y vive en el bloque «Conexiones».

---

## 5. Puertos y navieras por flujo

### 5.1 Hoy

Repartido en tres lugares y sin ninguna noción de flujo: los puertos se cargan en
`/configuracion/puertos` (admin y dueño, por país); las navieras son las empresas
compartidas de la única categoría marcada «Naviera» en Contactos; y lo que se
eligió para un vehículo vive en la tarjeta «Transporte», plegada en la ficha USA.
Todos los selectores ofrecen todo (§0.1).

### 5.2 La oferta de un flujo

Tres listas por flujo, en dos tablas:

- `flow_transport_ports (flow_key, port_id, role)`, con `role` en
  `origin | destination`; PK de las tres columnas; FK a `ports`
  `ON DELETE CASCADE`.
- `flow_transport_carriers (flow_key, company_id)`; FK a `contact_companies`
  `ON DELETE CASCADE`.

Reglas:

- **Una lista vacía no restringe**: se ofrece todo, como hoy. Por eso no hay
  backfill y nada cambia hasta que el dueño elige.
- **Compartida**: `flow_settings.transport_offer_from` nombra otro flujo
  («Repuestos usa la oferta de USA»). Un solo nivel: un `CHECK` impide que sea él
  mismo y un trigger impide encadenar. Es el «compartidos o separados según
  configuración» del pedido.
- **Nunca se ofrece un puerto `is_available = false`** (hoy sí, en la tarjeta y en
  Repuestos), ni una empresa privada.
- **Lo ya guardado se respeta**: la oferta filtra lo que se ofrece, no lo que se
  guardó. Un valor que ya no está en la oferta se muestra y se re-agrega a su
  selector —el patrón que ya usa la naviera de la tarjeta
  (`vehicle-transport-form-modal.tsx:25-34`)— y ninguna restricción de la base lo
  rechaza: cambiar la oferta nunca deja un dato inválido.
- `deletePort` y la ficha de una empresa suman «se ofrece en N flujos» a su
  mensaje de impacto.

Los selectores dejan de leer `ports` entero y `*_contact_options('naviera')`: los
tres flujos usan **`flow_transport_options(p_flow)`** (`SECURITY DEFINER`, porque
las empresas son de admin y dueño por RLS), con el gate de quien edita el
transporte de ese flujo —`logistics.transport.write`, `china.unit.write` o
`parts.project.write`—, que devuelve
`{ originPorts, destinationPorts, carriers, hasMarkedCategory }`.
`parts_contact_options` sigue sirviendo a los demás propósitos (proveedor, taller,
bodega); `vehicle_transport_contact_options` queda sin llamadores y no se borra en
T1: quitar una función de producción es un paso aparte.

`set_flow_transport_offer(p_flow, p_origin_port_ids, p_destination_port_ids,
p_carrier_ids, p_share_from, p_expected_updated_at)` reemplaza la oferta entera en
una transacción, con la clave de configurar el flujo y `PT409`. Las dos tablas no
tienen política de escritura: la clave depende del `flow_key` de cada fila, y así
la oferta se cambia y se audita como una sola cosa.

**Tres precisiones que T1 cerró (2026-10-03, `docs/DECISIONES.md`):**

- **Una tercera RPC, `flow_transport_carrier_candidates(p_flow)`.** El modal de §5.3
  elige entre las navieras de la categoría marcada, y `flow_transport_options`
  devuelve lo que se ofrece **hoy** —filtrado por la oferta—, no entre qué se elige;
  además `contact_companies` es de admin y dueño por RLS y quien configura Repuestos
  puede ser un rol aditivo que no lo es. Gate: la clave de configurar el flujo, o ser
  dueño o admin (la misma gente que ve la pestaña). Sólo lee.
- **El `PT409` de la oferta es sobre `flow_settings.updated_at`, la misma columna que
  las reglas de F1**: cambiar una regla mientras alguien edita la oferta la hace
  chocar, y viceversa. Es conservador (recargar basta) y evita una columna más.
- **Al compartir, las listas propias quedan guardadas pero no se leen.** La RPC
  reemplaza la oferta entera: lo que la pantalla manda es lo que queda, y la
  pantalla manda las listas propias tal cual; dejar de compartir las recupera.
  Con una categoría «Naviera» marcada, una lista de navieras se evalúa **además** de
  la categoría: una empresa que salió de ella ya no se ofrece.

Borrar un puerto o una empresa la saca de toda oferta (`ON DELETE CASCADE`), y **si
era el único de una lista, esa lista queda vacía y el selector vuelve a ofrecer
todo**: por eso el aviso de impacto lo dice.

**Alternativa descartada: marcar en cada puerto si es de origen o de destino**
(una columna en `ports`). Un puerto es de origen para un flujo y de destino para
otro, y `ports` es de admin y dueño por rol: quien configura Repuestos no podría
tocarlo. **Alternativa descartada: una categoría de Contactos por flujo**
(«Navieras USA», «Navieras China»): `purpose_key` es único y es cableado de
selector, no de flujo, y una empresa tendría que estar en dos categorías para
servir a dos flujos.

### 5.3 Dónde se ve y se edita

En el bloque **«Transporte»** de los ajustes del flujo (§4.3): las tres listas —o
«Sin restricción»—, «Compartida con USA» si corresponde, y qué clave la edita.
Editar abre un modal con los puertos agrupados por país (la agrupación de
`/configuracion/puertos`, `lib/ports-country.ts`) en dos columnas, origen y
destino, y las navieras de la categoría marcada. Enlaces a «Administrar puertos» y
«Administrar navieras» para crear lo que falta, que sigue siendo de admin y dueño.

El dato de cada vehículo sigue en su ficha, pero a la vista: la tarjeta
«Transporte» de `/vehiculos/usa/[id]` abre desplegada cuando tiene datos
(`defaultOpen`), y la de la unidad China nace desplegada.

### 5.4 Viajar juntos

`part_items.transport_follows text NOT NULL DEFAULT 'own'`, con `CHECK`
`own | vehicle`:

- **`vehicle`**: el repuesto usa el transporte del vehículo de su proyecto
  —`vehicle_transport` si es USA, `china_unit_transport` si es China— para
  **naviera, puerto de origen, puerto de destino, contenedor, salida y llegada
  estimada**. Vía, transportista, tracking y bodega siguen siendo del repuesto: el
  tramo hasta el puerto es suyo.
- Un `CHECK` exige que con `vehicle` esas seis columnas propias estén vacías: hay
  una sola fuente. Pasar a `vehicle` las vacía en la misma escritura; **separarlo**
  (volver a `own`) copia el transporte vigente del vehículo como punto de partida.
- Un trigger rechaza `vehicle` si el proyecto no tiene vínculo («este proyecto no
  tiene vehículo con el que viajar»: externo o venta suelta). Si el vínculo
  desaparece después (la purga de un vehículo USA), el transporte efectivo queda
  vacío y el drawer lo dice. Mientras el vehículo está en la papelera, su
  transporte no se ve (la política restrictiva de `vehicle_transport` manda), y el
  drawer también lo dice.
- `authenticated` gana `UPDATE` sobre la columna (los grants de `part_items` son
  por columna desde B3a).
- **La fase del repuesto gobierna el contenedor efectivo (H9).** Con la marca «Se puede
  asignar contenedor» apagada en la fase del repuesto, pasar a `vehicle` o separarlo se
  rechaza cuando CAMBIA el contenedor que el repuesto ve (separarlo copia el del
  vehículo, así que nunca lo cambia). Lo que cambia el vehículo —el transporte
  heredado— no lo frena la fase del repuesto.

**El transporte efectivo** es una vista, `part_item_transport`
(`security_invoker`, como `logistics_vehicles`): por ítem, las seis columnas
resueltas y de dónde salen (`own | usa | china | missing`). La leen todos los
lectores de transporte del repuesto (§9): el evaluador de `item.carrier`,
`item.origin_port`, `item.destination_port`, `item.container_number`,
`item.departed_at` e `item.eta`; `part_container_groups` —así un repuesto que
viaja con su vehículo aparece en el contenedor del vehículo—; los filtros por
contenedor de `/repuestos` y «Marcar llegó». El nombre de una naviera heredada
sale de `parts_contact_names`, que aprende a incluir las navieras de los vehículos
vinculados.

Para leer el transporte del vehículo hace falta permiso: USA ya tiene la política
aditiva de B5 («leer desde repuestos»); China, la de §3.6.

**Precisiones que T2 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **La vista escribe el filtro de la papelera.** El evaluador corre como postgres (lo llama
  `change_part_item_state`, `DEFINER`) y una vista `security_invoker` evaluada como postgres no
  pasa por la RLS: «mientras el vehículo está en la papelera su transporte no se ve (la política
  restrictiva manda)» sólo vale para quien lee por la API. Por eso la vista excluye al vehículo en
  la papelera en su cuerpo —el mismo criterio que `part_projects_vehicle_status`—.
- **Cada vehículo tiene un solo proyecto de repuestos** (`enforce_part_project_vehicle_unique`), así
  que **cambiar de proyecto** un repuesto que viaja es siempre pasar a otro vehículo o a ninguno
  (la venta suelta del stock, B8). El documento no lo decía: el trigger lo **separa** llevándose el
  transporte que tenía; sin eso, `move_part_item_to_project` dejaría un `vehicle` sin vehículo.
- **Una relación computada `part_items → part_item_transport`** (la función
  `part_item_transport(part_items)`), porque PostgREST sólo sigue la vista desde `part_projects`
  (por `project_id`) y la hoja de pedidos necesita filtrar, del MISMO repuesto, sus datos y su
  transporte. La hoja de pedidos y sus filtros leen el **efectivo** de las tres columnas de
  transporte que muestran —contenedor, salida y llegada estimada—, no sólo el contenedor: leer
  una y no las otras daría una fila que dice «viaja con el vehículo» con la salida vacía.
- **§10.2 no se cumple a la letra** («las líneas vigentes sobreviven enteras y en orden»): leer el
  transporte efectivo es cambiar de dónde se lee, no agregar una rama. `parts_contact_names`
  es sólo inserciones; `part_container_groups` cambia **una** línea (`from public.part_items i` →
  `from public.part_item_transport i`, con el mismo alias) y `_part_item_field_is_set` siete (el
  `FROM` y las seis claves). Cada una lleva su test (`part-item-transport-bodies.test.ts`), que
  lista exactamente qué sale y qué entra, como F1 hizo con el cron.

**Alternativa descartada: copiar el transporte del vehículo al repuesto** al
marcarlo. Se desincroniza la primera vez que cambia la llegada estimada, que es lo
que más cambia. Leerlo es la única forma de que «viajan juntos» siga siendo
cierto.

### 5.5 Lo que no se hace

Ninguna pantalla nueva lee `shipments` (la entidad **congelada** desde el paso de Embarques) ni
la tabla `shipment_vehicles`: lo que se ve de un embarque sale de `vehicle_transport`, agrupado por
la referencia. **La política del 2026-09-23 —que además prohibía nombrar o enlazar embarques y
declaraciones— se revocó el 2026-10-05** (`docs/DECISIONES.md`, «Se revoca la política del
2026-09-23»): el menú de Logística, la columna «Pertenece a» de La cadena, sus filtros, las dos
fichas y «¿Dónde está?» ya enlazan a `/logistica/embarques` y `/logistica/declaraciones`.
Bandeja, Medición, Dashboard, el explicador del flujo y Contactos siguen sin proyectarlos, por
decisión del dueño y por ahora. El cotizador no se toca: sus rutas de transporte
(`transport_routes`) no son puertos ni son de un flujo.

---

## 6. Roles por flujo

### 6.1 El trío de cada flujo

| Flujo         | Ver                                                                                                                                                                                      | Configurar                     | Mover                                                                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **USA**       | La fase de cada vehículo: todos, sin clave (como hoy). Su logística —documentos, transporte, gastos— de **todos** los vehículos: `logistics.read.all`; sin ella, sólo la de los propios. | `logistics.state_config.write` | La regla de cada fase (el enum con la exención de dueño y admin, más las concesiones de A7) **o** la clave nueva `logistics.state.transition.any` (§6.2) |
| **China**     | `china.unit.read`                                                                                                                                                                        | `flows.china.write`            | `china.unit.advance`, más los roles de la fase (sin exención)                                                                                            |
| **Repuestos** | `parts.project.read`                                                                                                                                                                     | `flows.parts.write`            | `parts.item.advance`, más los roles de la fase (sin exención)                                                                                            |

A eso se suman las claves de escribir de cada flujo: en USA
`logistics.transport.write`, `logistics.document.write` y compañía; en China
`china.unit.write`, `china.document.write` y `china.catalog.write`; en Repuestos,
las de hoy.

USA conserva su forma porque cambiarla es la Fase 6 (supuesto 3): ni «ver» ni
«mover» de USA pasan a exigir una clave. Lo que el pedido gana igual es que la
pantalla de roles lo diga (§6.4).

**Alternativa descartada: claves obligatorias de ver y de mover para USA**,
sembradas en los tres roles de sistema para que nadie pierda nada el primer día.
Le daría al dueño la posibilidad de quitárselas a un rol de sistema, que es
exactamente restar —la Fase 6 y el «admin recortado»— y dejaría dos fuentes (el
enum y la clave) decidiendo lo mismo hasta que la Fase 6 saque una.

### 6.2 USA: una clave aditiva para mover

`logistics.state.transition.any` — «Mover vehículos USA en cualquier fase» —, con
**el nombre y la semántica que la Fase 6 ya le dio**
(`docs/rbac/00-diseno-rbac.md:1197-1200`), en una porción aditiva como la de A7:

- En `change_vehicle_state`, la exención pasa de «dueño o admin» a «dueño, admin
  **o** quien tenga la clave». A quien la tiene no se le aplica la lista de la
  fase ni la de la transición; **el grafo y los requisitos sí**: documentos, datos
  y esperas frenan igual.
- **La fase sólo se escribe por esta RPC** (H1, 2026-10-04): `authenticated` no tiene `UPDATE` sobre
  `vehicles.current_state_id` ni el `INSERT` nace en una fase, como en `china_units` y `part_items`
  (`docs/DECISIONES.md`, «H1 de la auditoría de coherencia»). H15 (2026-10-05) cierra además, por
  `UPDATE` y al nacer, la identidad, la papelera, la subasta, el lead y la vitrina de `vehicles`.
- **Y lo que la fase pide no se vacía** (H2, 2026-10-04): los requisitos bloqueantes se evalúan al entrar —acá— y,
  mientras la entidad siga en la fase, la base rechaza vaciar el dato o quitar el documento (`docs/DECISIONES.md`,
  «H2 de la auditoría de coherencia»).
- **Y quien queda afuera de esa regla se lista** (H3, 2026-10-05): un requisito agregado o vuelto bloqueante con gente
  adentro, un documento rechazado en la revisión y el transporte heredado que vacía otro flujo dejan a una entidad
  «fuera de regla»: parada en una fase sin cumplir lo que ésta pide de forma bloqueante, con el MISMO evaluador que esta
  RPC (quien figura es quien la RPC no dejaría entrar a esa fase por requisitos). El inspector de la fase la lista y la
  ficha dice qué le falta; no se la saca de la fase ni se frena nada (`docs/DECISIONES.md`, «H3 de la auditoría de
  coherencia»).
- Se siembra en dueño y admin, que ya están exentos: **la matriz de
  `state_transition` queda idéntica**, porque sus actores sólo tienen su rol de
  sistema. La gana el rol aditivo que el dueño elija («Encargado de logística»),
  que hoy necesita una concesión por fase y otra por transición.
- Espejos: `passesRoleGate` (`vehiculos/lib/state-targets.ts`) mira la clave junto
  con el rol. `canAdvance` de la cadena y de la bandeja sigue por rol, porque la
  sección `(logistica)` sigue cerrada por rol (abrirla es la decisión abierta #7).
- Cuando llegue la Fase 6, se quita la exención por `get_my_role()` y queda sólo la
  clave: no hay nada que renombrar.

**No es una clave «pendiente»**: nace con su punto de enforcement (la rama en
`change_vehicle_state`), que es lo que `docs/rbac/README.md` exige y la razón por
la que `logistics.state.transition`, sin `.any`, no se creó nunca.

**Alternativa descartada: un nombre por flujo (`flows.usa.advance`).** Uniforme
con China, pero la Fase 6 ya tiene diseñada esta clave con este nombre; dos claves
para lo mismo convivirían el día que llegue.

### 6.3 China: por clave desde el primer día

| Clave                  | Módulo | Nombre en la matriz                    | Dónde se hace cumplir                                                                                                                                                                                                   |
| ---------------------- | ------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flows.china.write`    | flows  | Configurar el flujo China              | escritura de `china_unit_states`, `…_transitions` y `…_requirements`; las 11 RPC gemelas y `add_china_unit_state_wait`; `set_china_unit_state_allowed_roles`; `set_flow_rule` y `set_flow_transport_offer` para `china` |
| `china.unit.read`      | china  | Ver unidades China                     | `SELECT` de `china_units`, `china_unit_transport`, `china_unit_state_history`, `china_unit_documents` y `china_document_types`; `china_container_groups`, `china_unit_waits`; el layout `(china)` y la nav              |
| `china.unit.write`     | china  | Crear y editar unidades China          | `UPDATE` de `china_units` (por columna) y escritura de `china_unit_transport`; `create_china_units_from_quote`, `delete_china_unit`, `set_china_container_transport`; `flow_transport_options('china')`                 |
| `china.unit.advance`   | china  | Mover unidades China de fase           | `change_china_unit_state`, `change_china_units_state`                                                                                                                                                                   |
| `china.document.write` | china  | Gestionar documentos de unidades China | escritura de `china_unit_documents`; `storage.objects` con prefijo `china/`                                                                                                                                             |
| `china.catalog.write`  | china  | Editar tipos de documento China        | escritura de `china_document_types`                                                                                                                                                                                     |

`MODULE_LABEL` suma `china: 'China'`, y `PermissionKey` (`src/types/database.ts`)
suma las seis claves de China y `logistics.state.transition.any`. Como en
Repuestos, la de configurar va al módulo «Flujos» y el resto al del flujo.

`china_unit_state_allowed_roles` funciona como `part_state_allowed_roles` (RyF
§4.3): admite cualquier rol, sin filas = cualquiera con `china.unit.advance`, sin
exención por rol, y se escribe sólo por su RPC y con dominancia.
`rbac_delete_role` cuenta también estas concesiones.

### 6.4 `/configuracion/roles`: qué puede y qué no

Hoy un rol se describe por los interruptores de la matriz, y lo que no puede es un
interruptor apagado; lo que deciden el rol de sistema y las concesiones por fase no
aparece (§0.1). Se agrega, en el detalle de cada rol y arriba de la matriz, un
bloque **«Flujos»**:

|           | Ver                         | Configurar | Mover                                                                            |
| --------- | --------------------------- | ---------- | -------------------------------------------------------------------------------- |
| USA       | ✓ de todos / sólo los suyos | ✓ / —      | «Siempre» (dueño, admin o la clave) · «Hasta 9 de 24 fases» · «Ninguna»          |
| China     | ✓ / —                       | ✓ / —      | «Todas las fases» · «12 de 14 (2 restringidas a otros roles)» · «Falta la clave» |
| Repuestos | ✓ / —                       | ✓ / —      | ídem                                                                             |

- Cada celda dice **de dónde sale**: la clave (con enlace a su fila de la matriz),
  el rol de sistema («por ser asesor») o las concesiones de la fase.
- **«Mover» se despliega** en la lista de fases a las que llega y a las que no, con
  el motivo de cada una («la lista de la fase es sólo dueño y admin», «falta
  `china.unit.advance`», «restringida a Encargado de repuestos»). Se calcula con
  las funciones puras que ya espejan cada RPC —`passesRoleGate` (USA),
  `part-role-rules.ts` (Repuestos) y su gemela de China— en una función
  `describeRoleInFlows`, testeada contra la matriz de `state_transition` para los
  roles de sistema.
- Para un rol **aditivo** dice lo que suma el rol, «además de lo que la persona
  tenga por su rol de sistema».
- Lo que sigue decidido por rol se nombra donde importa: «La sección Logística:
  sólo dueño y admin (por rol)». _Desde H11 (2026-10-05) la sección entra por clave y el
  bloque lo dice en su tabla «Logística»: ver `docs/DECISIONES.md`, «La sección Logística se
  abre por clave»._
- La matriz gana un filtro «Todas · Las que tiene · Las que no tiene» y el conteo
  («12 de 30»: las 23 claves de hoy más las siete de §6.6).
- **El guardián, espejado**: el interruptor de una clave protegida que sólo tiene
  este rol queda deshabilitado, con el motivo («Es el último rol con «Configurar el
  flujo China»: nadie podría volver a otorgarla»), en vez del `23514` después de
  guardar.

Lee las tablas puente con `readWithRetry`: leerlas con `?? []` es la deuda 3c de
`docs/PLAN.md`, y acá un error pintaría «no puede nada».

### 6.5 Gates de página

| Página                             | Hoy                                                | Pasa a                                                                                       |
| ---------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/configuracion/flujos`            | dos pestañas; ve quien la edita, más dueño y admin | tres pestañas, con la misma regla por pestaña (`FLOW_WRITE_KEY.china = 'flows.china.write'`) |
| Sección `(china)`                  | —                                                  | `china.unit.read`, como `(repuestos)`                                                        |
| Nav principal                      | —                                                  | ítem «China» con `permission: 'china.unit.read'`                                             |
| `/cotizaciones/[id]` (China final) | —                                                  | «Crear unidades China» con `china.unit.write`                                                |
| `/configuracion/roles`             | `rbac.role.read`                                   | sin cambios                                                                                  |
| `(logistica)`                      | dueño y admin, por rol                             | sin cambios (decisión abierta #7)                                                            |

### 6.6 Siembra y guardián

- Las siete claves, `ON CONFLICT (key) DO NOTHING`, cada una con su `enforced_at`
  real y en la migración que crea su punto de enforcement.
- Concesiones por `roles.key`: las de China a **dueño y admin**, al asesor
  ninguna; `logistics.state.transition.any` a dueño y admin. Con el trigger del
  guardián apagado alrededor del `INSERT`, como B1–B10. Es la decisión abierta #5.
- `flows.china.write` entra al arreglo de claves protegidas, en los dos lugares
  (`20261002140000:1580` y `:1654`; sumarla es agregar un literal).
- `logistics.state_config.write` y `flows.parts.write` actualizan su
  `enforced_at` (precedente: `20261002110000`) con las RPC nuevas que gatean
  (`set_flow_rule`, `set_flow_transport_offer` y las de espera).

---

## 7. Modelo de datos

### 7.1 Tablas nuevas

| Tabla                                                                                                                  | Para qué                                                                    | Paso   |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------ |
| `flow_settings`                                                                                                        | Reglas encendidas y oferta compartida, por flujo; nace sin filas            | F1, T1 |
| `flow_transport_ports`, `flow_transport_carriers`                                                                      | Oferta de transporte por flujo                                              | T1     |
| `china_unit_states`, `china_unit_state_transitions`, `china_unit_state_requirements`, `china_unit_state_allowed_roles` | El flujo China (gemelas de las de Repuestos; requisitos con los tres tipos) | C1     |
| `china_units`, `china_unit_transport`, `china_unit_state_history`                                                      | La unidad, su transporte y su historial                                     | C2     |
| `china_quote_units`                                                                                                    | Cuántas unidades cubre una venta China (sin fila, 1); la escribe una RPC    | C2     |
| `china_document_types`, `china_unit_documents`                                                                         | Documentos de la unidad                                                     | C5     |

Y una vista: `part_item_transport` (T2).

### 7.2 Columnas nuevas en tablas que existen

| Tabla                        | Columna                                                  | Regla                                            | Paso   |
| ---------------------------- | -------------------------------------------------------- | ------------------------------------------------ | ------ |
| `vehicle_state_requirements` | `wait_part_state_id`                                     | FK `RESTRICT`; `kind` amplía su `CHECK`          | E1     |
| `part_state_requirements`    | `wait_vehicle_state_id` (E1), `wait_china_state_id` (C6) | ídem                                             | E1, C6 |
| `part_projects`              | `china_unit_id`                                          | FK `RESTRICT`, única no nula, dos `CHECK` nuevos | C6     |
| `part_items`                 | `transport_follows`                                      | `NOT NULL DEFAULT 'own'`, `CHECK` y trigger      | T2     |
| `china_unit_states`          | `counts_as_parts_arrival` (C6), `stale_after_days` (D1)  | como en `vehicle_states`                         | C6, D1 |

Todas nacen nulas o con `DEFAULT` constante: no reescriben la tabla ni piden
`UPDATE`. **`quotes` no recibe nada** (§2.2).

### 7.3 Resumen de RLS

| Tabla                               | Leer                                                                                | Escribir                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `flow_settings`, `flow_transport_*` | `authenticated`                                                                     | nadie directo; sólo sus RPC                                                        |
| `china_unit_states` y compañía      | `authenticated`                                                                     | `flows.china.write`; las concesiones, sólo por su RPC                              |
| `china_units`                       | `china.unit.read`, o `parts.project.read` con un proyecto que la vincule (desde C6) | `china.unit.write`, sin `current_state_id` ni `quote_id`; alta y baja sólo por RPC |
| `china_quote_units`                 | `china.unit.read`, o quien lee la cotización (`EXISTS` sobre `quotes`)              | nadie directo; sólo `set_china_quote_units` (`china.unit.write`)                   |
| `china_unit_transport`              | ídem                                                                                | `china.unit.write`                                                                 |
| `china_unit_state_history`          | ídem                                                                                | nadie directo; sólo la RPC de cambio de fase                                       |
| `china_unit_documents`              | `china.unit.read`                                                                   | `china.document.write`                                                             |
| `china_document_types`              | `china.unit.read`                                                                   | `china.catalog.write`                                                              |

Las políticas usan `(SELECT has_permission('…'))` y `TO authenticated`, como el
resto del repo.

---

## 8. Quién lo hace cumplir

| Regla                                                           | En la base (lo que no se puede saltear)                                                                                                                                                                                                                                                                               | Espejo en TS (sólo UX)                                              |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Una regla apagada no se marca en ninguna fase                   | trigger en la tabla de fases; `set_flow_rule` rechaza apagar con marcas (`23514`)                                                                                                                                                                                                                                     | bloque «Reglas»                                                     |
| Una regla no soportada no se enciende                           | `set_flow_rule` (`22023`) con `_flow_supports`                                                                                                                                                                                                                                                                        | `FLOW_SUPPORT` (paridad)                                            |
| La demora apagada no avisa ni cuenta «trabados»                 | `flow_stale_threshold` = 0: el cron lo llama; el dashboard, Medición, el cuello de botella y el explicador lo espejan con `effectiveStaleThreshold`                                                                                                                                                                   | —                                                                   |
| Cada flujo ofrece su oferta                                     | `flow_transport_options` (`DEFINER`, con la clave de editar transporte del flujo)                                                                                                                                                                                                                                     | los selectores                                                      |
| Una espera bloquea al entrar                                    | `change_vehicle_state`, `change_china_unit_state(s)`, `change_part_item_state(s)`                                                                                                                                                                                                                                     | `computeTransitionBlock` y sus gemelos                              |
| Una fase que otro flujo espera no se borra                      | FK `RESTRICT` y el conteo de `delete_*_state`                                                                                                                                                                                                                                                                         | el inspector («la esperan 2 fases»)                                 |
| El estado de una espera no deja ver repuestos ajenos            | `vehicle_waits` y `china_unit_waits`: sólo números, con el gate de quien mira                                                                                                                                                                                                                                         | —                                                                   |
| Un repuesto sólo viaja con un vehículo que existe               | trigger en `part_items` y `CHECK` de las seis columnas                                                                                                                                                                                                                                                                | el interruptor del drawer                                           |
| Una unidad nace de una venta China                              | `create_china_units_from_quote`; sin `GRANT INSERT` para `authenticated`                                                                                                                                                                                                                                              | el botón de la cotización                                           |
| Una venta no tiene más unidades que las que cubre               | `enforce_china_unit_quote_cap` (con la cotización `FOR UPDATE`) y `enforce_quote_units_floor`, los dos sobre `china_quote_units`; `CHECK (units_count >= 1)`                                                                                                                                                          | «2 de 3» y la cantidad preseleccionada                              |
| Sólo quien crea unidades fija N, y sólo en una China final      | `set_china_quote_units` (`china.unit.write`; exige la condición al escribir) y `create_china_units_from_quote` (la vuelve a exigir); sin `GRANT` de escritura                                                                                                                                                         | el panel «Esta venta cubre [N] unidades»                            |
| Mover una unidad                                                | `china.unit.advance` y los roles de la fase, en la RPC; sin `UPDATE` sobre `current_state_id`                                                                                                                                                                                                                         | el botón «Avanzar»                                                  |
| Mover un vehículo USA con la clave nueva                        | la rama de `change_vehicle_state`                                                                                                                                                                                                                                                                                     | `passesRoleGate`                                                    |
| Nadie se queda sin `flows.china.write`                          | el guardián, en sus dos lugares                                                                                                                                                                                                                                                                                       | el interruptor deshabilitado (R1)                                   |
| Lo que la fase actual pide de forma bloqueante no se vacía (H2) | triggers BEFORE/AFTER en `vehicle_transport`, `vehicles` (`vin`, `current_lead_id`), `vehicle_documents`, `china_unit_transport`, `china_units` (`vin`) y `part_items`; en los documentos de China y de Repuestos, la RPC de borrado suave. Mismo evaluador y misma cuenta de documentos que la RPC de cambio de fase | el aviso «Lo pide la fase «X»…» junto al campo (`phaseLockHintFor`) |
| Quiénes están «fuera de regla» (H3)                             | `vehicle_out_of_rule`, `china_unit_out_of_rule`, `part_item_out_of_rule` y los tres `*_requirement_impact`: `DEFINER` con el gate de cada tabla que evalúan, y el mismo evaluador y la misma falta de documento que la RPC de cambio de fase                                                                          | el bloque «Fuera de regla» y el aviso de la ficha                   |

---

## 9. Lectores existentes que cambian

Contados el 2026-10-03. «Cuerpo vigente» es la migración que lo define hoy en
`main`, desde donde se redefine (§10.2); «En producción» dice si el objeto ya
existe en la base desplegada, y entonces se toca sólo agregando (§10.3).

**SQL**

| Objeto                                                                      | Cambio                                                                                                                            | Paso   | Cuerpo vigente        | En producción |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------- | ------------- |
| `change_vehicle_state`                                                      | rama de espera; exención por `logistics.state.transition.any`                                                                     | E2, R2 | R2 (`20261003180000`) | sí            |
| `delete_vehicle_state`                                                      | cuenta las esperas que nombran la fase                                                                                            | E1     | `20260917100000`      | sí            |
| `notify_stalled_logistics_vehicles`                                         | toma el umbral de `flow_stale_threshold` (0 = demora apagada)                                                                     | F1     | `remote_schema`       | sí            |
| trigger nuevo en `vehicle_states`                                           | rechaza marcar una regla apagada                                                                                                  | F1     | —                     | la tabla, sí  |
| `logistics_chain_summary`, `logistics_inbox_facts`                          | la espera cuenta como bloqueo                                                                                                     | E2     | A5b                   | sí            |
| `set_state_requirement_blocking`, `remove_state_requirement`                | nombran una espera en la auditoría                                                                                                | E1     | A5a                   | sí            |
| sus gemelas de Repuestos, y `enforce_*_requirement_shape` de los dos flujos | validan y nombran una espera                                                                                                      | E1     | A5a, B2a              | no            |
| `change_part_item_state`, `change_part_items_state`                         | rama de espera                                                                                                                    | E2     | B6                    | no            |
| `delete_part_state`                                                         | cuenta las esperas que la nombran                                                                                                 | E1     | `20261002190000`      | no            |
| `part_projects_vehicle_status`                                              | sobre la regla común; USA o China (E2: `CREATE OR REPLACE`, sin `flow`; C6: `DROP` + `CREATE`)                                    | E2, C6 | B5 (corrección)       | no            |
| `_part_item_field_is_set`                                                   | transporte efectivo (T2). **C6 no la toca**: `project.vehicle_arrived` ya llama a `part_projects_vehicle_status`, que cubre China | T2     | B8                    | no            |
| `part_container_groups`                                                     | contenedor efectivo                                                                                                               | T2     | B8                    | no            |
| `parts_contact_names`                                                       | navieras heredadas                                                                                                                | T2     | `20261003100000`      | no            |
| `rbac_delete_role`                                                          | cuenta las concesiones de China                                                                                                   | C1     | B2a                   | sí            |
| `rbac_guard_permission_admin_exists`, `rbac_set_role_permissions`           | `flows.china.write` en el arreglo                                                                                                 | C1     | B2a                   | sí            |
| `storage_object_refcount` y las políticas de logística en `storage.objects` | rama `china/`; «ni `parts/` ni `china/`»                                                                                          | C5     | B6                    | sí            |

**TypeScript**

- `configuracion`: `lib/flow-model.ts` (`FlowKind`, `FLOW_STRUCTURE`, reglas desde
  datos, los avisos de esperas cruzadas y de fase jubilada), `lib/flow-access.ts`
  (tres pestañas), `lib/flow-fields.ts` (claves `unit.*`), `components/flujos/*`
  (`flow-tabs`, `flujos-screen`, `flow-inspector`,
  `state-requirements-section` con el tipo espera, `flow-node`, `flow-list`,
  `flow-chain`), `queries/flujos.ts`, `flujos-repuestos.ts` y `flujos-audit.ts`
  (tablas de China), la página `flujos/page.tsx`; y en roles, `lib/roles-ui.ts`,
  `components/roles/permission-matrix.tsx`, `roles-admin.tsx` y
  `queries/roles.ts`.
- `logistica` (el umbral de demora, F1): `queries/logistics-metrics.ts`,
  `lib/phase-bottleneck.ts`, `queries/chain-page.ts`, `app/(logistica)/logistica/medicion/page.tsx`
  y `queries/flow-explainer.client.ts`.
- `logistica` (las esperas, E2): `lib/state-transition.ts` (`computeTransitionBlock` con esperas),
  `queries/transition-context.ts`, `bulk-transition.ts`,
  `logistics-vehicles-list.ts`, `entity-vehicle-readiness.ts`,
  `vehicle-field-facts.ts` (los hechos de espera), `flow-explainer.client.ts` y
  `components/flow-explainer/phase-detail-modal.tsx`; `queries/vehicle-transport.ts`
  y `components/vehicle-transport-form-modal.tsx` (la oferta).
- `vehiculos`: `lib/state-targets.ts` (`passesRoleGate` con la clave),
  `queries/vehicle-logistics.ts`, `vehicle-logistics-reference.ts`,
  `components/vehicle-detail/document-history-panel.tsx`, y
  `app/(dashboard)/vehiculos/usa/[id]/page.tsx` (la tarjeta desplegada).
- `dashboard`: `queries/admin-operations.ts` (el umbral, F1; y la espera como
  bloqueo, E2), `lib/admin-work-queue.ts` (la espera como bloqueo).
- `repuestos`: `lib/item-fields.ts` (grupo «Transporte» con «Viaja con el
  vehículo»), `queries/project-detail.ts` (oferta y transporte efectivo),
  `containers.ts`, `pedidos.ts` y `lib/pedidos-filters.ts` (contenedor efectivo),
  `lib/item-documents.ts` y `queries/item-documents.ts` (lo que pide la próxima
  fase, con esperas), `queries/vehicle-arrival.ts` (el flujo), el alta de proyecto
  (unidad China) y la tarjeta «Repuestos» (también en la ficha China).
- `cotizaciones` (C3): **el wizard y `saveChinaQuote` no cambian**; sólo la página de la
  cotización (el bloque «Unidades China», con el panel de N y el rótulo «por unidad ×
  N»). Nada del cálculo cambia: N no entra a `build-quote-china`.
- Otros: `actividad/lib/target-table-labels.tsx` (tablas nuevas),
  `src/types/database.ts` (alias y `PermissionKey`), `src/lib/layout/nav.ts`
  (ítem «China»), la página de la cotización (la acción «Crear unidades China»),
  `contactos` y `configuracion/actions/port-actions.ts` (impacto de borrar).

Todo lector de requisitos de RyF §2.6 se revisa contra una fila `wait`, que tiene
`document_type_id` y `field_key` nulos: es el caso que A5a ya cubrió con
`!= null`, así que en E1 tolerarla es casi siempre no hacer nada, y en E2 hay que
**mostrarla**.

Fuera de esta lista, ninguno de los 42 archivos ni de los 44 objetos SQL que leen
`vehicles` cambia porque exista China.

---

## 10. Estrategia de migración

### 10.1 Cómo cumple cada pieza las reglas

| Regla                | Cómo se cumple                                                                                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sólo estructura      | Tablas, columnas, constraints, índices, políticas, funciones, triggers y una vista. Las fases de China, las reglas encendidas, las ofertas y los tipos de documento se cargan desde la UI; `flow_settings` nace vacía (§4.1).                  |
| Cero UUIDs literales | Claves y roles por `key`.                                                                                                                                                                                                                      |
| Aditivas             | Todo es nuevo salvo: el `CHECK` de `kind` ampliado en dos tablas de requisitos (§3.2), el `UPDATE` de metadatos (`enforced_at`) de dos claves (§6.6), y `CREATE OR REPLACE` o `DROP` + `CREATE` de funciones que cambian. Ninguna borra datos. |
| Excepción de datos   | Sólo `permissions` y `role_permissions` (§6.6).                                                                                                                                                                                                |
| Backfills            | **Ninguno**: sin oferta se ofrece todo; sin fila en `flow_settings` valen las reglas de hoy; `transport_follows` nace `own` por su `DEFAULT`; B5 no se migra (§3.5).                                                                           |

### 10.2 Encima de la tanda sin desplegar

- **No se edita ningún archivo de las 41 migraciones de la tanda de repuestos**
  (`20261001100000` … `20261003120000`). Las nuevas van después.
- Las funciones que esa tanda define y este diseño cambia se redefinen **desde su
  cuerpo vigente en `main`** —el de la tanda—, no desde el de producción. Cada una
  lleva un test que lo fija, como `vehicle-state-arrival.test.ts`: las líneas
  vigentes sobreviven enteras y en orden, y lo agregado es una lista literal.
- **Orden de despliegue**: primero la tanda de repuestos
  ([despliegue-repuestos.md](despliegue-repuestos.md)), después ésta, con su propia
  guía en el mismo formato (consultas previas, ventanas que rompen, ensayo con el
  volcado). Esta tanda no funciona sin la anterior: las esperas viven en las
  tablas de A5a y B2a, viajar juntos en `part_items`, la fase de llegada es la de
  B5.
- Si al desplegar la primera tanda el dueño ya cargó requisitos
  `project.vehicle_arrived` o marcó la fase de llegada, siguen valiendo igual
  (§3.5): este diseño no los toca.

### 10.3 Lo que ya corre en producción

Todo objeto que ya existe en la base desplegada (la última columna de §9) se toca
**sólo con inserciones** sobre su cuerpo vigente en `main` —la exención nueva de
`change_vehicle_state`, por ejemplo, es un `if` anidado y no una línea
reescrita—, con su test línea por línea y su `REVOKE` estático repetido. **Única
excepción (F1): el cron de demora** cambia las dos líneas que calculaban el umbral
—y pierde las que sólo existían para alimentarlas— para que el umbral salga de un
solo lugar (§4.3); su test lista exactamente qué se quita y qué se agrega, y la
sonda compara los vehículos que toma contra el cálculo viejo. Los más delicados son
`change_vehicle_state`, `delete_vehicle_state` y `notify_stalled_logistics_vehicles`,
más el trigger nuevo sobre `vehicle_states`.
**`quotes` no se toca** (§2.2, decisión #9): ni columna, ni `CHECK`, ni trigger, y
`enforce_final_quote_edit` no se edita. La cantidad de unidades vive en
`china_quote_units`, una tabla nueva y vacía; un test fija que `quotes` y ese
trigger no cambian entre la migración anterior y la nueva. Con las tablas
nuevas vacías —sin esperas, sin filas en `flow_settings`, sin la
clave fuera de dueño y admin— su conducta es idéntica: **la sección
`state_transition` de `rbac-smoke` queda igual en todos los pasos**, y es la
prueba de que el cambio es aditivo.

### 10.4 Requisitos técnicos de cada migración

- Los valores nuevos de `log_action` (`flow_settings_updated`,
  `flow_transport_offer_updated`, `china_unit_created`, `china_unit_deleted`, `china_quote_units_set`,
  `china_unit_state_changed`, `china_container_transport_updated`, …) van en **su
  propia migración anterior** (`55P04`; ver la cabecera de `20260907140000`). La
  configuración del flujo China audita con los verbos de siempre y se distingue por
  `target_table`, como B2a.
- `REVOKE ALL … FROM anon` estático en cada tabla y función nueva. Las internas
  que sólo llaman RPC o triggers `DEFINER` (`_flow_supports`, el catálogo `unit.*`
  y su evaluador, como en B3b) además sin `EXECUTE` para `authenticated`; las
  `_*_reached_state` y `_vehicle_parts_wait` sí lo tienen, porque las llaman
  lectores `INVOKER` (§3.3, §3.6).
- Funciones que cambian de firma o de columnas de salida: `DROP` + `CREATE` +
  grants (`part_projects_vehicle_status`, como en la corrección de B5).
- Las funciones `SECURITY DEFINER` nuevas que lean `vehicles`, `quotes` o
  `catalog_vehicles` se clasifican en `trash-readers.ts`; las FK nuevas hacia una
  raíz de la papelera, en `TRASH_FOREIGN_KEYS`.
- Después de cada una: `pnpm gen:types`, `src/types/database.ts` (alias y
  `PermissionKey`), `pnpm typecheck`, `pnpm gen:sql-snapshot`.

### 10.5 La red de tests

- **`sql-parity`**: `flow-config-twins` pasa de pares a **tríos** (las 11 de
  configuración y las de espera), por firma y por SQLSTATE; paridad de
  `_flow_supports` y los valores por defecto con `FLOW_SUPPORT`; paridad del
  catálogo `unit.*` con su espejo, sin prefijos que se pisen con `transport.*`,
  `vehicle.*`, `item.*` ni `project.*`; una sonda de «llegó» con la misma tabla de
  casos para las tres funciones, incluido el «no aplica»; `TRASH_FOREIGN_KEYS`
  (`china_units.catalog_vehicle_id`, `china_units.quote_id` y `china_quote_units.quote_id`, `queda`), `trash-readers.ts`
  (`create_china_units_from_quote`, `set_china_quote_units`, `enforce_china_unit_quote_cap`,
  `enforce_quote_units_floor`, `vehicle_waits`), `STORAGE_REFERENCE_COLUMNS`
  (`china_unit_documents.storage_path`), y `MANIFEST_POLICIES` y
  `MANIFEST_FUNCTIONS` con sus gates.
- **`rbac-smoke --check`**: baseline nueva y fila en el historial de
  `docs/rbac/README.md` en cada paso que agrega tablas, políticas o claves.
  **`state_transition` idéntica siempre**, también en E2 y R2.
- **`pnpm verify:leaks`**: un bloque F por paso con datos nuevos —la oferta (nadie
  la escribe sin la clave), las unidades (sin `china.unit.read` no se lee nada;
  nadie mueve sin `china.unit.advance` ni escribe `current_state_id` directo), las
  políticas aditivas de C6 (con proyecto sí, sin proyecto no, sin la clave no,
  nunca escriben), los documentos y el prefijo `china/`, y `vehicle_waits` (sin el
  gate, nada)—.
- **e2e** de cada pantalla nueva, con fases y datos propios del test, como B5.

---

## 11. Cómo se ve al final

Para quien configura, `/configuracion/flujos` tiene tres pestañas y, en cada una,
el camino de siempre más «Ajustes del flujo»: qué reglas tiene encendidas (y cuáles
no puede tener, y por qué), qué puertos y navieras ofrece, y a qué fases de otros
flujos espera o lo esperan. Para quien opera, un repuesto marcado «viaja con el
vehículo» sigue solo la llegada estimada del contenedor; un vehículo con una espera
no entra a «Entregado» mientras le falten repuestos, y el motivo dice cuántos; y
una unidad China tiene su hoja, su ficha y su contenedor. Para el dueño,
`/configuracion/roles` dice, por rol y por flujo, qué puede ver, configurar y
mover, y por qué no lo demás.

---

## 12. Plan de ejecución

Pasos chicos, cada uno con su commit. **Criterio común de terminado** (vale para
todos y no se repite abajo):

- migración aplicada con `supabase db reset` limpio con la CLI instalada (nunca
  `pnpm dlx`), sobre `main` con la tanda de repuestos incluida;
- `pnpm gen:types`, `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores
  y 0 warnings; `pnpm test` verde; `pnpm gen:sql-snapshot` regenerado;
- `rbac-smoke --check` sin diferencias, o con baseline nueva y fila en el
  historial; **`state_transition` idéntica**; `pnpm verify:leaks` en verde con el
  bloque del paso;
- la suite e2e completa **sobre la app compilada** (`pnpm test:e2e`, que compila y
  levanta `next start`; no `next dev`) en verde, con el log de la corrida en su propio
  archivo, cuando el paso toca pantallas o lo que ellas leen;
- README de la feature (y de `china` desde C2, con su fila en el índice de
  `CLAUDE.md`) y entrada en `docs/DECISIONES.md` cuando el paso decide algo;
- commit `tipo(scope): descripción` y `git status` limpio a la vista.

Orden: **F1 → R1 → R2 → T1 → T2 → E1 → E2 → E3 → C1 → C2 → C3 → C4 → C5 → C6 →
D1**. R1 y R2 no dependen de nada; C6 necesita T2 y E2; D1 necesita C2.

### F — Los flujos como dato

**F1 · Las reglas del flujo.** `flow_settings` (sin filas), `_flow_supports` y los
valores por defecto, `set_flow_rule`, el trigger de `vehicle_states`,
`flow_stale_threshold` (el umbral de demora, con su espejo de TypeScript, del que
leen el cron y los cinco lectores de §0.1) y el `log_action` `flow_settings_updated`; en TS,
`FlowKind = 'usa' | 'china' | 'parts'` con `?flujo=vehiculos` como alias,
`FLOW_STRUCTURE` y las reglas desde datos, y el panel «Ajustes del flujo» con el
bloque «Reglas» (USA y Repuestos).
_Terminado_: con `flow_settings` vacía la pantalla se ve igual que hoy (los tests
de pantalla no cambian salvo el renombre); apagar la vitrina de USA con fases
marcadas se rechaza nombrándolas, y sin marcas se apaga, se audita y su sección
desaparece del inspector; marcar `is_public_listing` por la API con la regla
apagada da `23514`; con la demora apagada el cron no notifica (sonda) y el
dashboard y Medición dan el mismo número que el cron, encendida y apagada (e2e);
una regla no soportada se ve «no disponible» con su motivo.

### R — Roles

**R1 · El bloque «Flujos» en `/configuracion/roles`.** `describeRoleInFlows`
(pura), el bloque con Ver, Configurar y Mover y el detalle por fase, el filtro y el
conteo de la matriz, y el guardián espejado. Sin migración.
_Terminado_: para los tres roles de sistema, el detalle de «Mover» de USA coincide
con la matriz de `state_transition` (test contra la baseline); un rol aditivo con
una concesión en una fase la muestra; la última clave protegida no se puede apagar
desde la pantalla y dice por qué; un error al leer las concesiones se muestra como
error, no como «no puede nada».

**R2 · `logistics.state.transition.any`.** La clave (dueño y admin), la rama en
`change_vehicle_state` (sólo inserciones, con su test línea por línea), el espejo
en `passesRoleGate` y la celda de R1.
_Terminado_: `state_transition` idéntica; un rol aditivo sobre asesor con la clave
mueve un vehículo desde `/vehiculos/usa/[id]` a una fase «sólo dueño y admin», y
sin ella no; con la clave, un requisito bloqueante frena igual; el bloque de roles
dice «Siempre (por la clave)».

### T — Transporte por flujo

**T1 · La oferta.** `flow_transport_ports`, `flow_transport_carriers`,
`transport_offer_from`, `set_flow_transport_offer` y `flow_transport_options`; el
bloque «Transporte» (USA y Repuestos); la tarjeta «Transporte» y el drawer del
repuesto usan la RPC (origen y destino con su lista, sin puertos no disponibles, lo
guardado re-agregado); la tarjeta de la ficha USA abre desplegada si tiene datos;
el impacto en `deletePort` y en la ficha de una empresa.
_Terminado_: sin oferta, los selectores ofrecen lo mismo que hoy menos los puertos
no disponibles; con oferta, sólo ella; «Repuestos usa la de USA» se cumple al
cambiar la de USA; un valor guardado fuera de la oferta se sigue viendo y se puede
conservar; nadie sin la clave de configurar escribe la oferta (`verify:leaks`);
`grep` en lo nuevo no encuentra `shipment` ni `embarque`.

**T2 · Viajar juntos (USA).** `part_items.transport_follows` con su `CHECK` y su
trigger, la vista `part_item_transport`, el evaluador `item.*`,
`part_container_groups`, los filtros por contenedor y «Marcar llegó» con el
contenedor efectivo, `parts_contact_names` y el interruptor del drawer.
_Terminado_: un repuesto que viaja con su vehículo aparece en el contenedor del
vehículo y cambia de llegada estimada cuando cambia la del vehículo; un requisito
`item.container_number` se cumple con el contenedor heredado; separarlo copia el
transporte vigente; un proyecto externo no puede marcarlo; los repuestos que no
viajan juntos no cambian (los tests de B8 siguen verdes).

### E — Esperas entre USA y Repuestos

**E1 · Las esperas existen y los lectores las toleran.** Las columnas `wait_*` en
las dos tablas, el `CHECK` de `kind` ampliado, los triggers de forma, las FK
`RESTRICT` y su conteo en `delete_vehicle_state` y `delete_part_state`, la
auditoría con nombre, y `add_vehicle_state_wait` y `add_part_state_wait`, sin UI.
_Terminado_: una espera insertada a mano en local no rompe ninguna pantalla ni
cambia ningún número (cadena, bandeja, explicador, dashboard, flujos, hoja de
repuestos); borrar una fase esperada da el mensaje legible; `state_transition`
idéntica.

**Precisiones que E1 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **El cuerpo vigente de `delete_part_state` es el de B3a, no el de B2b** (la tabla de §9
  decía B2b): B3a (`20261002190000`) le sumó los chequeos de repuestos en la fase y en el
  historial. E1 parte de ése; la celda de §9 queda corregida.
- **Los dos lectores de `configuracion` que leen los requisitos sin filtrar** (`flujos.ts` y
  `flujos-repuestos.ts`, `select('*')`) no estaban en la lista de lectores que filtran el tipo
  de §0.1. Los dos pasan por `buildFlowModel`, y es **ahí, en un solo lugar,** donde una fila
  `wait` se ignora hasta que E3 le dé pantalla (no en cada query). `buildDocumentTypeCatalog`
  ya la saltaba por no tener `document_type_id`.
- **Las dos RPC de alta comparten el nombre del argumento de la fase esperada**
  (`p_wait_state_id`), no `p_wait_part_state_id` / `p_wait_vehicle_state_id`: así la firma es
  idéntica y `add_china_unit_state_wait` (C1) entra al trío sin adaptar la pantalla. Nacen con
  `p_is_blocking = false`, como `add_state_requirement`. §3.2 dice que las tres entran a
  `flow-config-twins`; en E1 son dos, y C1 completa el trío.
- **Una espera se llama «Espera a «fase» de Repuestos» (o «de USA»)** en la bitácora: es la
  tercera rama del `coalesce` de A5a. La unicidad es un índice único **parcial** (no
  `UNIQUE`), y el `CHECK` que ata `wait` a su columna es de una columna por tabla hasta que C6
  agregue `wait_china_state_id`.

**E2 · La base evalúa y los lectores muestran.** `_vehicle_reached_state` y
`_part_item_reached_state` sobre la regla común, `part_projects_vehicle_status`
reescrita sobre ella, la cuenta de repuestos de §3.4, `vehicle_waits`, la rama de
espera en `change_vehicle_state` (sólo inserciones) y en
`change_part_item_state(s)`, la cadena y la bandeja la cuentan como bloqueo, y los
espejos TS.
_Terminado_: sin esperas, el mensaje de hoy queda byte a byte igual (test); un
repuesto con una espera a «En patio» no entra hasta que su vehículo llega, y entra
si ya pasó; un vehículo con una espera a «Instalado» no entra mientras un repuesto
en curso no llegó, entra si el que falta es un «PERDIDO», y entra si no tiene
proyecto; a un admin sin `parts.project.read` la cadena le muestra «Falta
Repuestos en «Instalado» (llegaron 2 de 3)» y nada más de esos repuestos; la
tarjeta de llegada de B5 da las mismas fechas que antes (golden de B5).

**Precisiones que E2 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **El motivo lo redacta la base y lo muestran los lectores** (`_parts_wait_label`,
  `_vehicle_wait_label`), no una copia en TypeScript: «Repuestos en «Instalado» (llegaron 2 de 3)»
  y, si alguno terminó sin llegar, «(llegaron 1 de 3; 1 terminó sin llegar)»; del lado del
  repuesto, «Vehículo en «En patio»» y, si terminó sin llegar, dónde terminó. El rechazo suma una
  rama ANTES de los tres mensajes de siempre, que no cambian: «Faltan esperas obligatorias para
  «X»: …», o, junto a documentos y datos, «Faltan documentos obligatorios para «X»: A. Faltan datos
  obligatorios: B. Faltan esperas obligatorias: C» (la espera, al final).
- **Una cuenta sin gate y una con gate.** §3.6 nombra una sola `_vehicle_parts_wait`, que
  «reafirma el gate adentro». Pero `change_vehicle_state` tiene que frenar aunque quien mueve el
  vehículo no pase ese gate (no mira `can_access_vehicle_logistics`: sólo las listas de rol), así
  que la cuenta son dos: `_vehicle_parts_wait_facts` (sin gate, DEFINER, **sin `EXECUTE` para
  `authenticated`**: sólo la llaman otras DEFINER) y `_vehicle_parts_wait` (con el gate de
  `can_access_vehicle_logistics`, para los lectores INVOKER de la cadena y la bandeja).
- **`vehicle_waits` devuelve una fila por vehículo y por espera que APLICA**, con los números
  y el texto; una espera que no aplica no trae fila. Una más que §9 no lista, del lado de los
  repuestos: `part_project_waits` (INVOKER: «para USA no hace falta nada nuevo», §3.6), que da, por
  proyecto, el estado de «llegó» de cada espera hacia su vehículo, para el drawer.
  `queries/transition-context.ts` (§9) **no necesitó cambio**: la espera no entra como un requisito
  más sino por su propio lector, que trae también los números.
- **`part_projects_vehicle_status` se reescribe con `CREATE OR REPLACE` y sin la columna
  `flow`** (§3.5 dice `DROP` + `CREATE`): sin China no hay qué poner en ella, y sumarla obliga a
  `DROP`. La suma C6, con `DROP` + `CREATE`. Mismas columnas, mismos estados, mismas fechas: la sonda
  de B5 —el «golden»— no cambió ni un byte.
- **Un repuesto marcado como sobrante** (`surplus_at`) sigue esperando a su proyecto, igual que
  `project.vehicle_arrived`, que tampoco lo mira. §3.3 no lo menciona; se decidió no inventar una
  excepción. Del otro lado, §3.4 sí lo excluye: el stock ya no es de este vehículo.
- **El lector que §9 no listaba: el selector de fase de la ficha USA.** Ofrecía HABILITADO un
  destino con un requisito bloqueante cuando quien mira no puede LEER lo que lo frena: un asesor con
  el rol adicional que mueve el vehículo (R2) pero que no lo registró ni tiene un lead suyo recibe
  «sin acceso» de `getVehicleLogisticsReference`, y la base rechazaba recién al confirmar (el e2e de R2
  lo hacía a propósito). Tampoco medía la cantidad ni el formato de un documento. No se resuelve
  copiando el cálculo ni el gate (A7 y R2, por tercera vez): `preview_vehicle_state_changes` **ejecuta
  `change_vehicle_state` con la transacción en sólo lectura** y devuelve su mensaje, o `NULL` si habría
  pasado, sin escribir nada. Es el mismo cálculo y el mismo gate, por construcción; la sonda lo mide
  contra el mensaje real en quince casos. Su fragilidad está dicha en la migración y en la sonda: si
  `change_vehicle_state` escribiera o bloqueara una fila antes de validar (la deuda 12 es justo
  eso), el preview diría «pasa» para todo, y el caso bloqueado de la sonda se pone rojo. La tarjeta de
  decisión y el paso guiado de la ficha logística (que miraban sólo documentos, también para un dato)
  reciben ahora los datos y las esperas que faltan, y «Confirmar» no se habilita con ninguno pendiente.
- **Los demás lectores de §9** (la cadena, la bandeja, el avance en lote, el dashboard, la ficha
  del vehículo, el explicador, la hoja de repuestos) leen las esperas por esos dos lectores; el
  explicador suma «Espera a otro flujo» en el detalle de cada fase.

**E3 · La pantalla.** «Espera a otro flujo» en «Qué pide para entrar», el bloque
«Conexiones» con la fase de llegada (que deja la sección suelta del inspector), los
avisos de esperas cruzadas y de fase jubilada, y «la esperan N fases» en el
inspector.
_Terminado_: crear, pasar a «sólo avisa» y quitar una espera en los dos sentidos
desde la UI, con entrada legible en el historial; las esperas del otro flujo se ven
y no se editan sin su clave; un abrazo mortal armado a propósito aparece en
«Revisar».

**Precisiones que E3 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **Sin migración.** E3 es sólo pantalla: las dos RPC de alta (`add_vehicle_state_wait`,
  `add_part_state_wait`), la auditoría con nombre y la evaluación ya existían (E1, E2). El `CHECK` de
  `kind` y las FK no se tocan; `gen:types` y el snapshot salen idénticos.
- **«Llegó el vehículo» no es una opción más del formulario de espera.** §3.7 lo lista entre las
  esperas que ofrece Repuestos, pero en el código es un **dato** (`project.vehicle_arrived`, un
  `field_key` y no una FK a una fase), y sigue agregándose como «Dato»: duplicar el alta habría sido
  dos gestos para lo mismo. Sí **aparece entre las esperas** (§3.5): en «Este flujo espera a…» de
  Repuestos y en «Esperan a este flujo…» de USA, colgando de la fase de llegada.
- **«Esperas cruzadas» mira sólo el cruce directo** (§3.7): la fase de repuestos que espera es **la
  misma** que el vehículo espera, ambas bloqueando, y el vehículo tendría que llegar a la fase que espera
  o a una posterior (`sort_order` mayor o igual). Una cadena más larga (una fase anterior de repuestos
  que también espera) frena igual, pero decidirlo exige suponer que el camino pasa por ella y las
  transiciones pueden saltearla: no se avisa lo que no se puede afirmar. «Llegó el vehículo» entra al
  cálculo con la fase de llegada de USA.
- **El explicador abre el detalle de las fases DE la cadena** (el hallazgo de E2): se agregó la lista
  «El detalle de cada fase de la cadena» (`CadenaTab`, abierta por defecto) en vez de volver clicable el
  stepper, que se comparte con la ficha de un vehículo. Con eso «Espera a otro flujo» se ve también donde
  van casi todas las esperas.
- **Dos lectores que cambian y §9 no listaba**: `FlowNode` (el camino) mostraba `documentTypeName`, que es
  `null` para un dato o una espera, y ahora usa `requirementName`; y `getFlujosData` /
  `getPartFlowData` traen el otro extremo (`queries/flujos-conexiones.ts`), que §9 sólo nombraba como
  «`queries/flujos.ts`, `flujos-repuestos.ts`».
- **`?fase=<id>`** abre la pestaña con esa fase seleccionada: es el enlace de «Esperan a este flujo…» y de
  «la esperan N fases» hacia la pestaña del flujo que las edita. Quien no puede ver esa pestaña ve la
  espera sin enlace.

### C — China

**C1 · El flujo China.** Las cuatro tablas (con requisitos de dato y de espera
desde el primer día; de documento no, hasta C5), las 11 RPC gemelas y
`add_china_unit_state_wait`, `flows.china.write` con el guardián,
`rbac_delete_role`, la pestaña «China» en `/configuracion/flujos`, y
`flow-config-twins` en tríos. El catálogo `unit.*` nace vacío y lo llena C2, como
B2a y B3b.
_Terminado_: en local se arman fases de China con sus transiciones desde la UI; las
pestañas USA y Repuestos no cambian (sus tests siguen verdes); un rol aditivo con
sólo `flows.china.write` ve sólo la pestaña China; quitarle la clave al último rol
falla; un requisito de documento en China se rechaza diciendo por qué.

**Precisiones que C1 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **§7.1 y el plan de C1 se contradecían en los tipos de requisito de China**: la tabla de §7.1 dice «requisitos con los tres tipos» y C1
  dice «de dato y de espera desde el primer día; de documento no, hasta C5». Manda C1, que es el plan de este paso y es lo único coherente
  con el resto: el documento necesita `china_document_types` y los documentos de la unidad, que nacen en C5. **La tabla nace sin las columnas
  de documento** (`document_type_id`, cantidad y formatos) y su `CHECK` de `kind` admite sólo `field` y `wait`; C5 agrega las columnas y
  amplía el `CHECK`, aditivamente. §7.1 describe el estado final.
- **Un documento se rechaza con 22023 y un mensaje que dice por qué y qué se puede pedir** («…los documentos de las unidades China no existen
  aún. Pedí un dato o una espera a una fase de otro flujo»). La RPC conserva la firma de las gemelas (cantidad y formatos incluidos, que no se
  miran), para que la pantalla reciba las acciones de los tres flujos sin adaptar nada.
- **Un dato tampoco se puede cargar todavía, y es a propósito**: el catálogo `unit.*` nace vacío (el plan lo dice) y el trigger de forma y la
  RPC rechazan todo `field_key` con 23514, como B2a hizo con `item.*`. **Lo único que se puede pedir hoy es una espera**, y la pantalla
  tampoco la ofrece (siguiente punto): la pestaña dice «Todavía no hay nada que pedir en una fase de este flujo».
- **`add_china_unit_state_wait` existe (C1) pero la pantalla no la ofrece**: nadie evalúa la espera hasta C2 y la pestaña Repuestos no ve las
  esperas de China hasta C6 (su «Esperan a este flujo…» mira un solo flujo). Es el mismo orden que E1 antes de E3. La base ya es consistente:
  borrar una fase de Repuestos que una de China espera da un mensaje legible (`delete_part_state` suma el conteo, **sólo inserciones** sobre
  su cuerpo vigente) y la FK `RESTRICT` es la red.
- **`delete_china_unit_state` cascadea** transiciones, requisitos y concesiones, como `delete_part_state` desde B2b (no rechaza, como
  decía la primera versión de B2a): no hay todavía unidades que impidan borrar. C2 suma «unidades en la fase» y su historial.
- **Sin `advanceHolders` el aviso «nadie puede mover hasta acá» no se inventa.** `china.unit.advance` nace en C2; antes, ningún rol la
  tiene y avisarlo en cada fase restringida sería decir algo que no decidió quien configura.
- **El bloque «Transporte» de la pestaña China no se muestra** (C3 lo trae, con la unidad que tiene transporte) y **la fila China del bloque de
  roles** es de C2 (§12 la nombra ahí). Lo que sí se muestra: «Reglas» (las cuatro no disponibles, con su motivo) y «Conexiones».
- **`flow-config-twins` en tríos, sin tocar el archivo de los pares**: `china-flow-config.sql-parity.test.ts` (y su sonda) extiende la promesa
  a China —misma firma que las dos gemelas y mismo SQLSTATE que la de Repuestos, que ya lo era del de USA— y fija las cinco divergencias.
- **Los cuatro objetos que ya existían** (`delete_part_state`, `rbac_delete_role` y los dos guardianes) se redefinen desde su cuerpo vigente
  con **sólo inserciones**, o un único literal en el arreglo de claves protegidas (`china-flow-bodies.test.ts`, línea por línea).

**C2 · Las unidades (datos).** `china_quote_units` con `set_china_quote_units` y
`enforce_quote_units_floor` (§2.2); `china_units`, `china_unit_transport` y
`china_unit_state_history`; las claves `china.unit.read`, `china.unit.write` y
`china.unit.advance`; RLS y grants por columna; `create_china_units_from_quote`
(N unidades en una transacción) con `enforce_china_unit_quote_cap`,
`delete_china_unit` y `change_china_unit_state(s)` con datos y esperas; el catálogo
`unit.*` con su evaluador; `china_unit_waits`; `flow_transport_options('china')`;
`TRASH_FOREIGN_KEYS` y `trash-readers.ts`; los `log_action` en su migración previa;
la feature `src/features/china/` con su README; y la fila China del bloque de
roles. **No toca `quotes`, ni el wizard, ni `saveChinaQuote`.** Hasta C3 no hay
pantalla para fijar N: se escribe con la RPC a mano.
_Terminado_: sin `china.unit.read` no se lee ninguna fila; mover sin
`china.unit.advance` da `42501`, y escribir `current_state_id` directo no se puede;
dos movimientos con el mismo `p_expected_state_id` → el segundo da `PT409`; una
cotización USA, preliminar, invalidada, en la papelera o con `office_vehicle_id` no
crea unidades, y `set_china_quote_units` con N > 1 sobre una de ésas se rechaza;
**sin fila en `china_quote_units`, N = 1**: una llamada con `p_count = 1` crea la
unidad y la siguiente da `23514`; con N = 3, una llamada con `p_count = 3` crea las
tres (con su historial y su auditoría) y la siguiente da `23514` con los tres
números; `p_count = 2` y luego `p_count = 2` crea dos y rechaza la segunda sin crear
ninguna; dos llamadas simultáneas que sumarían más de N dejan **exactamente N**
(prueba con dos sesiones); un `INSERT` directo con `service_role` tampoco pasa de N;
bajar N por debajo de las que hay, o borrar la fila de `china_quote_units`, se
rechaza, y borrar una unidad devuelve su lugar; **un asesor sin `china.unit.write`
no escribe N** (`42501`) y quien la tiene sí, también en una cotización final (sin
ser admin ni dueño); cada `set_china_quote_units` deja una fila de auditoría;
**`quotes`, `enforce_final_quote_edit` y la lectura y edición de una cotización no
cambian** (test sobre el catálogo y `rbac-smoke` idéntico); el celular no se copia
si quien crea no lo puede ver; mandar el modelo o la cotización a la papelera no
esconde las unidades, y purgar la cotización borra su fila de `china_quote_units`.

**Precisiones que C2 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **El plan pide que `change_china_unit_state(s)` evalúe esperas y `china_unit_waits` las lea, y el vínculo que las hace
  aplicar es de C6.** Una espera de una unidad a sus repuestos necesita `part_projects.china_unit_id` (§3.1, §7.2: C6); sin él ninguna
  unidad tiene proyecto, y §3.3 dice que una unidad sin proyecto no espera. Se construyó **todo el camino** —la rama de espera, el
  motivo con sus números, el lector con su gate— sobre **una sola función**, `_china_unit_parts_wait_facts`, que hoy responde «no aplica»
  y que C6 reemplaza por la cuenta real sin tocar nada más. La sonda la reemplaza dentro de su transacción para ejercitar la rama.
- **§2.2 clasifica las cuatro funciones que leen `quotes` como `filtra`; son tres.** `enforce_quote_units_floor` tiene que ver la
  cotización aunque esté en la papelera (el piso protege las unidades creadas de una cotización viva o escondida) y se aparta sólo cuando
  la cotización ya no existe —la purga se lleva su fila por CASCADE—: `ve-la-papelera`. No se apoya en el orden en que Postgres dispara
  los dos disparadores de la FK (depende de nombres generados con OID).
- **§2.3 y §9 nombran el catálogo `unit.*` sin enumerarlo.** Son ocho claves: `unit.vin` y las siete columnas de `china_unit_transport`,
  con las etiquetas de `transport.*` de USA. No hay `unit.client_*` (el cliente es obligatorio desde el alta y su celular es sensible).
- **§2.4 saca `client_name` del lead y no dice qué pasa si la cotización no tiene lead** (`quotes.lead_id` es opcional). La RPC rechaza
  con un mensaje que lo dice, en vez de inventar un nombre. C2 le pasaba a C3 «ofrecer vincular uno»; **C3 lo resolvió al revés, por
  decisión del dueño** (el cliente es un dato propio): pide el nombre. Ver «Precisiones que C3 cerró».
- **La condición de §2.2 no nombra el estado de la cotización en `set_china_quote_units`, pero la lista de «terminado» pide rechazar
  una invalidada.** Las dos RPC usan la misma función (`_china_quote_units_blocker`: China, `final`, `status = 'active'`, sin
  `office_vehicle_id`); una cotización «reportada» tampoco crea ni cubre más de una unidad. Escribir 1 siempre se puede.
- **Quien escribe unidades sin poder leerlas no las edita.** La política de `UPDATE` pide `china.unit.write`, pero la RLS le pide además
  ver la fila: con sólo esa clave se crea y se anota N (las RPC son `DEFINER`) y no se edita nada. Es lo mismo que en Repuestos.
- **`delete_china_unit` sólo mira el historial.** «Sin documentos ni proyecto» (§2.5) se suman con C5 y C6, que crean esas tablas; sus
  FK `RESTRICT` son la red mientras tanto y la RPC atrapa el `23503`.
- **`china.unit.advance` ya existe, así que `getPhaseFlowRoleGrants('china')` pasa a traer `advanceHolders`** (C1 lo había dejado
  apagado por eso) y la pestaña China avisa «nadie puede mover hasta acá» como la de Repuestos.
- **Seis tests existentes cambian porque afirmaban que China no tenía datos, clave o fila**: tres propios de China que anunciaban
  «C2 lo llena» (el catálogo vacío en `china-flow-config.sql-parity` y en `china-flow-data`, y «nada que pedir» en
  `e2e/flujos-china`), dos del bloque de roles de R1 (`role-flows.test.ts` y `e2e/roles-flujos-bloque`: «sólo dos flujos» y «China
  todavía no existe») y el de `flow-transport.sql-parity`, el único compartido con USA y Repuestos, que se cambió con aprobación
  explícita (sólo su línea de China). Están listados en la entrada de `docs/DECISIONES.md`.

**C3 · Las pantallas.** La sección `(china)`, `/china` (la hoja, los filtros en la
URL, mover por lote), `/china/unidades/[id]` (la ficha con el transporte desplegado
y el historial), «Crear unidades China» y «2 de 3» con sus enlaces en la cotización,
el panel «Esta venta cubre [N] unidades» y el rótulo «por unidad × N» (§2.2; **el
wizard no cambia**), el bloque «Transporte» de la pestaña China y el ítem de nav.
_Terminado_: quien tiene `china.unit.write` fija «Esta venta cubre 3 unidades» en
una cotización final, crea las unidades (de a 2 y de a 1) y las mueve hasta una
fase con un requisito de dato: muestra el motivo y lo levanta al cargar la
tarjeta; el total de la cotización no cambia y dice «por unidad × 3»; quien lee la
cotización sin esa clave ve «2 de 3» y el «× 3», sin panel; los
filtros sobreviven a recargar; volver desde la ficha respeta `returnTo`; la
perspectiva de asesor no ve el ítem de nav.

**Precisiones que C3 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **Una venta sin lead pide el nombre del cliente** (§2.4): `create_china_units_from_quote` suma `p_client_name` de forma aditiva (se borra la
  firma de tres argumentos y la nueva los acepta igual; con lead, nada cambia y los tests de C2 siguen idénticos). El panel «Crear unidades
  China» muestra el campo sólo si la cotización no tiene lead.
- **La pestaña China cuenta las unidades por fase** con `china_flow_counts()` (gemela de `part_flow_counts`; gate `flows.china.write` o
  `china.unit.read`, sólo agregados), y el «diálogo de borrar» es el panel «No se puede borrar» del inspector —como en USA y Repuestos—, que
  anticipa «4 unidades están acá ahora» y «1 unidad la tiene en su historial» y ofrece jubilar la fase en su lugar.
- **Una función más que el encargo no nombraba, `china_contact_names(uuid[])`** (gemela de `parts_contact_names`): la ficha y la hoja muestran
  la naviera, y la RLS de `contact_companies` es de dueño y admin por rol, así que un rol aditivo con sólo `china.unit.read` vería un uuid. Gate
  `china.unit.read`, sólo id y nombre, sólo de empresas que alguna unidad usa.
- **«Quien lee la cotización sin esa clave ve «2 de 3» y el «× 3»» se cumple para quien lee unidades** (`china.unit.read`). Quien lee la
  cotización pero no tiene ninguna clave de China (el asesor, decisión #5) ve «Esta venta cubre 3 unidades» y el total «por unidad × 3»: contar las
  creadas es leer `china_units`, y C2 cerró esa lectura. **Decisión del dueño** (el documento no distinguía los dos casos).
- **El bloque de la cotización vive en el drawer de `/cotizaciones`**, no en el wizard, y lo recibe por una ranura; las superficies que no le pasan
  `chinaAccess` (la ficha de un lead, el chat) se ven como siempre. El rótulo «por unidad × N» está en los totales del Resumen; la tarjeta del listado
  no lo lleva (no carga la cantidad de cada venta).
- **`SHARE_CANDIDATES.china` sigue vacío**: el documento no pide que China comparta oferta de transporte con otro flujo, así que el bloque «Transporte» de la
  pestaña edita la oferta propia.
- **El test de C1 que afirmaba «sin bloque Transporte en la pestaña China»** (`e2e/flujos-china.spec.ts`) cambia a afirmar lo contrario: era el estado de
  antes de C3, y C1 mismo lo anunciaba.

**C4 · Contenedores.** `china_container_groups`, `set_china_container_transport`
y `/china/contenedores` con «Marcar llegó».
_Terminado_: editar el transporte de un contenedor lo cambia en todas sus unidades
y deja una fila de auditoría por unidad; si una cambió mientras tanto, `PT409` y no
se escribe ninguna; «Marcar llegó» mueve las que puede y dice por qué no las otras.

**Precisiones que C4 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **«Todas sus unidades» son las que no terminaron.** §2.3 y el «terminado» dicen «todas sus unidades» sin mirar la fase. Un
  número de contenedor se **reusa** en cada viaje: reescribir naviera, puertos y fechas de una unidad ya entregada cambiaría en
  silencio la historia de otro viaje. `set_china_container_transport` escribe las unidades **en curso** (fase no final) y no toca
  una entregada con el mismo número; la hoja esconde lo terminado por defecto, así que lo que se ve y lo que se escribe
  coinciden. Una unidad entregada se corrige desde su ficha. `china_container_groups` devuelve cuántas se escriben
  (`editable_count`) aparte de las que muestra (`unit_count`), porque un filtro de fase puntual muestra menos de lo que se escribe.
- **`p_expected_updated_at` es UNO para varias unidades**: la firma de §2.3 no decía de cuál. Es el **mayor** `updated_at` del
  transporte de las unidades en curso, tal como lo leyó la hoja (`last_updated_at`). Si cambió —alguien tocó una unidad, o una
  entró— da `PT409` sin escribir ninguna, y se compara **después** de tomar los candados de fila (`FOR UPDATE`, en orden de
  unidad), así que dos ediciones simultáneas se serializan y la segunda ve lo que dejó la primera (la prueba con dos sesiones
  reales es `e2e/china-contenedores.spec.ts`). Una unidad que **salió** del contenedor sin ser la última en cambiar no se
  detecta: no se escribe en ella (ya no es del contenedor) y la auditoría nombra las que sí. Un contenedor sin unidades en
  curso también da `PT409`.
- **Qué se cambia por contenedor lo fija la base**: `carrier_company_id`, `origin_port_id`, `destination_port_id`,
  `booking_reference`, `departed_at` y `eta` (§2.3 dice «naviera, puertos, booking y fechas»). **No** el número de contenedor
  (renombrarlo fusionaría o partiría el grupo) ni las notas (son de cada unidad): otra clave da `22023` diciendo cuáles se
  aceptan. Una clave con `null` limpia el campo; una ausente no lo toca, y cada unidad conserva lo que el cambio no menciona.
- **Escribir exige leer.** §6.3 lista la función bajo `china.unit.write`. Es `DEFINER` y edita por **número de contenedor**:
  con sólo esa clave se tocarían, a ciegas, unidades que la persona no puede ver (C2 ya cerró lo mismo para la ficha: «quien
  escribe unidades sin poder leerlas no las edita»). La función pide las dos claves; `verify:leaks` F30 lo mide con roles de una
  sola clave y se probó con una mutación.
- **La cuenta de repuestos que viajan (§2.3) no está en C4.** `china_container_groups` «con cuántos repuestos viajan con ellas»
  depende de `part_projects.china_unit_id` y `part_items.transport_follows` con una unidad, que son de C6; hoy ninguno puede
  viajar y una columna que valiera 0 siempre sería un dato falso. C6 la agrega con `DROP` + `CREATE` de la función (§10.4,
  «columnas de salida»), como hizo con `part_projects_vehicle_status`. §12 ya lo ubica ahí: «un repuesto que viaja con la unidad
  aparece … en `/china/contenedores`».
- **«Marcar llegó» no tiene notas de «no venía».** El de Repuestos deja una nota en la bitácora del repuesto que no llegó; una
  unidad no tiene bitácora propia (sólo `china_units.notes`, una sola columna que es de la ficha). Las que no llegaron se
  desmarcan y quedan donde están, sin tocarlas.
- **Una acción de auditoría más, en su propia migración previa** (§10.4, 55P04): `china_container_transport_updated`, con
  `target_table = china_unit_transport`. La bitácora lleva el contenedor y **sólo lo que cambió, con nombres** (naviera y puertos,
  no ids). Una unidad que ya tenía lo pedido no se escribe ni se audita.

**C5 · Documentos de la unidad.** `china_document_types` y su página,
`china_unit_documents`, `china.document.write` y `china.catalog.write`, las
políticas de `storage.objects` con prefijo `china/` (y las de logística
acotadas), el refcount, la rama de documento de `change_china_unit_state`, y
«Documento» en «Qué pide para entrar» de China.
_Terminado_: con sólo `logistics.document.write` no se sube ni se borra en
`china/`, y con sólo `china.document.write` no se toca nada fuera de `china/`;
`storage_object_refcount` cuenta los objetos de `china/`; un requisito «BL (sólo
PDF)» bloquea hasta que se aprueba un PDF.

**Precisiones que C5 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **El documento y el código no se contradicen; lo que sigue es lo que el documento deja abierto o dice de pasada.** Ninguna de estas decisiones cambia una del dueño.
- **Las políticas de logística de `storage.objects` ya corren en producción y C5 las toca sólo con una inserción** (§10.3): a la expresión vigente (la de B6, «no `parts/`») se le
  agrega «ni `china/`», con `ALTER POLICY` (sin un instante sin política) y sin reescribir nada de lo que decía. **«Subir, bajar y borrar un documento de USA da lo mismo que antes, con
  cada rol» se midió contra la base y no leyendo la política**: una sonda sobre `storage.objects` (`china-storage-probe.ts`: 7 actores × 12 nombres × las operaciones, **342 celdas antes de
  C5 y 330 idénticas después**; las 12 que cambian son las de «sólo logística» con `china/` de origen o de destino) y el mismo recorrido por la **API real de Storage** con el JWT de cada rol
  (dueño, admin, asesor sin claves y uno con sólo `logistics.document.write`: subir, bajar con URL firmada, mover y borrar), **idéntico byte a byte** antes y después. La nota de despliegue
  está en `despliegue-repuestos.md` (§2.8: la consulta previa que tiene que dar 0; §3.8: la tabla de las seis políticas y la reversión de una sentencia por política).
- **El prefijo es exacto y manda el primer segmento**: `china/` con la barra y en minúsculas; `china-x/…`, `chinax.pdf` y `China/…` siguen siendo de logística; `parts/china/…` es de repuestos y
  `china/parts/…` es de China. Sacar un objeto de `china/` (moverlo afuera) exige además poder escribir el nombre nuevo: con sólo `china.document.write` no se escapa de la carpeta.
- **El nombre de un objeto es `china/{unidad}/{uuid}-{archivo}`** (§2.6 decía `china/{unidad}/…`): el CHECK de la tabla exige el prefijo y que el **segundo** segmento sea la unidad (en
  Repuestos es el tercero, `parts/{proyecto}/{ítem}/…`); un documento no puede apuntar al archivo de otra unidad ni a uno de logística o de repuestos.
- **Las seis RPC del catálogo (§2.6 sólo dice «catálogo propio» y §6.3 «escritura de `china_document_types`»)**: alta, renombrar, desactivar, reordenar, contar referencias y borrar, con la forma de las
  de `/repuestos/catalogos` y el gate `china.catalog.write`; las políticas de escritura quedan como defensa en profundidad y la pantalla usa siempre las RPC (mensaje en castellano, auditoría, borrado
  seguro). **Borrar cuenta las referencias desde `pg_constraint`** (documentos y requisitos, también los de borrado suave), así que la que nazca después se cuenta sola; desactivar es la baja que no rompe nada.
  La auditoría usa los verbos de siempre (`document_type_created` / `_updated` / `_deleted`) y se distingue por `target_table = china_document_types`, como la configuración del flujo (§10.4): **no hay
  valores nuevos de `log_action`**.
- **Un requisito de documento se cuenta con la regla de siempre**: `change_china_unit_state` evalúa los archivos **aprobados, vivos, del tipo y de un formato admitido** entre el mínimo y el tope, con el
  mismo texto de la falta que `change_part_item_state` y `change_vehicle_state` («BL (sólo application/pdf)», «(hay 3, máx. 2)», «(1 de 2)») y las mismas ocho combinaciones con datos y esperas. La
  sonda corre los **21 casos de B6** por las dos funciones y exige el mensaje **idéntico byte a byte**; el espejo de la pantalla es el de Repuestos (`requirementProgress`), no una copia.
- **`china_unit_state_requirements` gana `document_type_id`, `min_files`, `max_files` y `allowed_mime_types`** (§10.4: columnas aditivas, `DEFAULT` constante) y su `CHECK` de `kind` admite `document`; el
  trigger de forma valida los formatos contra el bucket `vehicle-files` y **una espera no puede traer cantidad ni formato** (la regla de Repuestos desde E1). La pantalla ofrece «Documento» en la pestaña
  China (`FLOW_STRUCTURE.china.documentCatalog = 'page'`), con enlace a `/china/tipos-de-documento`.
- **La clave de leer decide quién ve el catálogo y los archivos** (§6.3): `china_document_types` y `china_unit_documents` se leen con `china.unit.read`. Consecuencia, la misma que en Repuestos: quien sólo tiene
  `flows.china.write` configura las fases pero **no ve los tipos** para elegirlos; la pantalla no inventa una lectura aparte. Y quien sólo tiene `china.document.write` puede registrar un archivo a una unidad que
  conoce por su id, pero **no la lee ni aprueba nada** (el UPDATE necesita ver la fila): es el criterio de B6, y `verify:leaks` F31 lo mide.
- **`delete_china_unit` suma «sin documentos» (§2.5)** contando **todas** las filas, también las de borrado suave: la FK `RESTRICT` las ve igual y un archivo borrado es respaldo. La ficha no ofrece «Borrar»
  con documentos visibles y la base dice el motivo con la cantidad; sin la rama, la FK era la red. El borrado de un tipo o de una unidad nunca toca Storage.
- **Borrar un documento es suave y no toca Storage** (como `vehicle_documents` y `part_item_documents`): la fila queda con `deleted_at`, el objeto queda y `storage_object_refcount` lo cuenta. La
  columna entra en `STORAGE_REFERENCE_COLUMNS` y el refcount gana **una línea** (`china_unit_documents`), con la prueba carácter por carácter de que el cuerpo de B6 sobrevive.
- **La ficha y la página de tipos reutilizan lo presentacional de Repuestos**: la fila de archivo (hecha genérica sobre `DocumentFileData`), el renglón de requisito, el formulario de subida y las filas
  y el formulario del catálogo, más la lib pura de documentos. Se importan por **submódulo concreto** (nunca el barrel de la feature), como pide `CLAUDE.md`; el dato (`unit-documents.ts`,
  `unit-documents.client.ts`, las RPC) y las pantallas (`UnitDocumentsCard`, `DocumentTypesScreen`) son de China.
- **Qué no hace C5**: la tarjeta «Repuestos» de la ficha y el vínculo con los proyectos (C6) —por eso `delete_china_unit` todavía atrapa el `23503` de un proyecto sin conocerlo—, la demora (D1), ni un
  «documento esperado» que una fase cree solo (`pending` existe en la tabla pero nada lo crea, como en Repuestos).

**C6 · China y Repuestos.** `part_projects.china_unit_id` con sus `CHECK`, la fase
de llegada de China, `part_projects_vehicle_status` con `flow`, las políticas
aditivas sobre la unidad, su historial y su transporte, `wait_china_state_id` y la
rama China de las esperas, viajar juntos con una unidad, el alta de proyecto y la
tarjeta «Repuestos» en la ficha China.
_Terminado_: el proyecto de una unidad China ve su llegada con la fase de llegada de
China, y `project.vehicle_arrived` se cumple con ella; un repuesto que viaja con la
unidad aparece en su contenedor, en `/china/contenedores` y en
`/repuestos/contenedores`; quien sólo tiene `parts.project.read` lee la unidad
vinculada y ninguna otra (`verify:leaks`); una unidad con proyecto no se borra.

**Precisiones que C6 cerró (2026-10-04, `docs/DECISIONES.md`):**

- **Una discrepancia entre el documento y el código, resuelta hacia el lado conservador: `_part_item_field_is_set` NO cambia.** §9 la lista como «`project.vehicle_arrived` también para China»,
  pero su rama ya llama a `part_projects_vehicle_status()` y se cumple con `arrived` o `passed`: al cubrir China esa función, el requisito se cumple con la fase de llegada de China sin tocar el evaluador;
  el transporte lo lee de la vista `part_item_transport` (T2), que ahora suma la unidad. Un objeto de producción de menos que redefinir; la sonda mide el requisito con una unidad que llegó y con una que no.
- **Lo que no cambia, medido y no leído.** Los proyectos de un vehículo USA dan las mismas fechas: el **golden de B5 (`part-vehicle-arrival`) es idéntico byte a byte**, también las sondas de esperas, de transporte
  efectivo y de contenedores de Repuestos, y la sección `state_transition` de `rbac-smoke`. Para un proyecto con vehículo, la unidad es `NULL` y toda rama nueva da «no aplica». **Ningún test de Repuestos ni de USA
  se tocó salvo cuatro que fijaban a propósito el estado anterior a C6 y dos fixtures**, con el visto bueno del dueño (ver DECISIONES): el texto del `CHECK` de las esperas (`flow-waits.sql-parity`), «la última
  definición de» tres funciones que C6 vuelve a redefinir (`flow-waits-bodies` ×2 y `part-item-documents.sql-parity`), y el campo nuevo `wait_china_state_id: null` en dos fixtures.
- **Para vincular una unidad hay que poder verla** (§3.6 no lo dice y es el borde delicado del paso). La política aditiva le da a quien tiene `parts.project.read` la unidad que un proyecto vincula; si
  cualquiera con `parts.project.write` pudiera vincular un uuid cualquiera, la política le abriría esa unidad —cliente y teléfono— a quien nunca tuvo `china.unit.read`. Como con el lead (B4a), un trigger
  `SECURITY INVOKER` consulta la unidad con la RLS de quien escribe y «no existe» y «existe pero no la ves» dan el **mismo** mensaje y el mismo SQLSTATE (`42501`). **Consecuencia dicha:** crear el proyecto de
  una unidad pide `parts.project.write` **y** `china.unit.read` (dueño y admin tienen las dos; un rol de repuestos sin la de China no ve la opción «Unidad China»). El trigger después exige que la unidad no
  tenga ya otro proyecto (`23505` en castellano: «abrí el que existe en vez de crear otro»).
- **Una unidad, un proyecto; y la unidad no va a la papelera.** `part_projects.china_unit_id` es `UNIQUE` si no es nulo, `RESTRICT` y excluyente con `vehicle_id` (`CHECK`); una venta suelta no lleva unidad (`CHECK`). Como una
  unidad no se purga, no existe el «no disponible» del vehículo: el proyecto muestra la **foto** copiada al vincular (el rótulo con su lugar en la venta, «Unidad k de n», que un lector de sólo repuestos no
  podría recalcular) y el VIN de hoy cuando la consulta lo trae.
- **Tres políticas aditivas de lectura, nada más** (`china_units`, `china_unit_transport`, `china_unit_state_history`: «leer desde repuestos»), gemelas de la de `vehicle_transport` (B5): `parts.project.read`
  **y** un proyecto que la vincula. Sin proyecto, sin la clave o sin ver el proyecto, cero filas; son de sólo lectura. `verify:leaks` F32 las mide con roles de una sola clave y **se probó rompiéndolas
  a propósito** (seis mutaciones, las seis detectadas). El texto de `enforced_at` de `parts.project.read` lo dice.
- **La fase de llegada de China es una sola** (`china_unit_states.counts_as_parts_arrival`, índice único parcial) y se marca desde «Conexiones» de la pestaña China con `update_china_unit_state`, que desmarca la
  anterior en la misma transacción y audita las dos (igual que `update_vehicle_state`, B5). La **fecha** de llegada de un proyecto es la primera entrada del historial de la unidad a **esa fase exacta**, nunca
  «ésa o una posterior»; la **estimada**, `china_unit_transport.eta`. Los cinco estados (`arrived`, `passed`, `ended`, `pending`, `unconfigured`) y la regla de «llegó» son los de USA: `_china_unit_reached_state()` es su
  tercera gemela y `part_projects_vehicle_status` gana la columna **`flow`** (`DROP` + `CREATE`, §10.4; la sonda de costos que lista sus columnas ahora ve ocho, y las filas de USA son las mismas).
- **`add_part_state_wait` conserva su firma** (§3.2: el trío `add_*_wait` tiene la misma): la RPC resuelve a qué flujo pertenece `p_wait_state_id` mirando `vehicle_states` y, si no está, `china_unit_states`.
  El motivo de una espera hacia China reutiliza `_vehicle_wait_label()` («Vehículo en «X»»): un proyecto está vinculado a un vehículo **o** a una unidad, nunca a las dos, así que a un repuesto sólo le aplican las
  esperas de **un** flujo y el texto no se confunde. El `CHECK` de las esperas pasa a «**exactamente una** columna `wait_*` no nula» (`num_nonnulls`), con su índice único parcial.
- **Las esperas en los dos sentidos ya funcionan**: una fase de Repuestos espera a una de China (`change_part_item_state`, la bitácora «Espera a «X» de China») y una de China espera a una de Repuestos
  (`_china_unit_parts_wait_facts` pasa de «no aplica» a la cuenta real: los repuestos en curso del proyecto de la unidad). Borrar una fase de China que una de Repuestos espera no se puede, y la base dice cuáles
  (`delete_china_unit_state`).
- **Viajar juntos con una unidad (§5.4)**: `transport_follows = 'vehicle'` significa ahora «el vehículo **o la unidad** del proyecto». La vista `part_item_transport` suma `china_unit_transport` (`source = 'china'`),
  el trigger exige un proyecto con vehículo **o** unidad (`coalesce(vehicle_id, china_unit_id)`; como en USA, no pide que el transporte ya esté cargado: la pantalla dice «todavía no se cargó» con `source = 'missing'`) y `parts_contact_names()` ve la naviera heredada. Un repuesto que viaja con la unidad **aparece en su contenedor** en
  `/repuestos/contenedores` sin tocar esa pantalla (lee la vista) y se cuenta en la de China.
- **La cuenta de repuestos por contenedor (§2.3, lo que C4 dejó pendiente)** es `china_container_groups().part_count`, **`NULL` para quien no lee repuestos** (la función sigue siendo `INVOKER` con la RLS de
  `part_items`: un `0` para quien no ve nada sería una verdad falsa que la tarjeta ocultaría como «sin repuestos»). Con `parts.project.read` cuenta los repuestos **en curso** (no los pasados a stock) que viajan con
  las unidades que la fila muestra; la tarjeta dice «N repuestos viajan» y no muestra nada si es 0 o `NULL`.
- **Una unidad con proyecto no se borra** (§2.5, ahora con la rama que C5 anunció): `delete_china_unit` cuenta los proyectos —todos, vean o no— y dice el motivo (`23514`); la ficha no ofrece «Borrar» y la FK
  `RESTRICT` (`23503`) queda como segunda red.
- **UI.** El alta de proyecto (`/repuestos` y la tarjeta de la ficha) ofrece «Unidad China» como tercera forma de vincular, con el cliente rellenado desde la unidad si todavía está vacío; la ficha de la unidad
  tiene la tarjeta «Repuestos» (gemela de la del vehículo, con el estado **derivado** del proyecto y sin costos); el proyecto muestra «Llegada de la unidad» y «Ver la unidad» (sólo con `china.unit.read`); y
  la pestaña China de `/configuracion/flujos` marca la fase de llegada y arma las esperas con Repuestos. Cuando China tiene fases, el selector de espera de Repuestos pasa de «Fase de USA…» a «Fase de otro flujo…»,
  con las opciones rotuladas por flujo.
- **Dirección de dependencia.** Repuestos importa de China sólo submódulos (`queries/unit-for-project`, `actions/unit-search`, `components/pick`); la ficha de China compone la tarjeta «Repuestos» (como la del
  vehículo): composición de UI, sin barrels.

### D — La demora en China

**D1 · China.** `china_unit_states.stale_after_days`, `notify_stalled_china_units()`
y su cron (mira las unidades en fases activas y no finales: China no tiene «fase de
logística»), el tipo de notificación `china_unit_stalled` con su destino
(`/china/unidades/[id]`, también en los dos service workers —`public/sw.js` y
`/api/sw`— y en la lista de notificaciones), y el soporte en `_flow_supports` con su
espejo `FLOW_SUPPORT`. El umbral sale de `flow_stale_threshold('china', …)`, el mismo
lugar que el de USA (§4.3), no de una copia. **Avisa a quien puede mover la unidad
desde su fase actual**, no a dueño y admin por rol como la de USA: la cuenta **activa
y no bloqueada** con `china.unit.advance` que además tiene **al menos una transición
saliente hacia una fase activa cuya lista de roles está vacía o contiene uno de sus
roles** (sin exención por dueño ni admin). Los requisitos de la fase destino
—documentos, datos, esperas— no entran: frenan una unidad concreta, no el permiso.

_Por qué así y no «la lista de roles de la fase actual»_ (lo que decía la primera
versión de este párrafo, corregida el 2026-10-04): `china_unit_state_allowed_roles` es la
lista de roles que pueden mover una unidad **hasta** esa fase (§6.3), y
`change_china_unit_state` la lee sobre la fase **destino**, sin exención. La lista de la
fase en que está la unidad dice quién puede _llegar_ a ella, no quién puede _sacarla_:
con ella el aviso iría a quien no puede mover la unidad y faltaría a quien sí. Lo que
acepta el RPC es la regla de arriba, y es la que mide la sonda de D1.

_Consecuencia, dicha_: una unidad en una fase no final **sin transición saliente activa**
(sin ninguna, o sólo hacia fases jubiladas) no le avisa a nadie, porque nadie puede
moverla. Es un error de configuración y no queda invisible: la franja «Revisar» de la
pestaña China marca esa fase (sin migración; una salida hacia una fase jubilada no cuenta
como salida, sólo en China).
_Terminado_: con la regla apagada (como nace) no notifica; encendida, una unidad con
más días que el umbral notifica una vez cada 72 h, como la de USA, y sólo a quien puede
moverla (una cuenta sin `china.unit.advance`, o fuera de la lista de roles de las fases
a las que puede pasar la unidad, no recibe nada); el aviso abre `/china/unidades/[id]`
también desde el service worker; el inspector de China muestra la sección sólo con la
regla encendida. La alerta de USA no cambia: su sonda y `demora-lectores` siguen iguales.

La demora de Repuestos (la «D2» de la primera versión) **no se construye**: ver §13.

---

## 13. Fuera de alcance y hallazgos colaterales

**Fuera de alcance**, dicho como «no se hace sin que alguien lo pida»:

- **China en `/logistica`** (cadena, bandeja, medición): «participación en
  logística» queda no soportada para China. Sería una vista de varios flujos sobre
  `logistics_vehicles`; si se pide, se cuenta aparte.
- **Gastos, pagos, cuentas por cobrar, margen y aduana (DUI) de una unidad China**:
  todas sus tablas apuntan a `vehicles` (`vehicle_payments.vehicle_id` es
  `NOT NULL`). Hoy una venta China tampoco los tiene.
- **`sales` para China**: nadie en la app escribe `sales`
  (`dashboard/queries/owner-committed.ts:52-56`).
- **Portal del cliente para China**: `portal_snapshot` lee sólo `vehicles` y el
  portal vive en otro repositorio.
- **Vitrina de unidades China y de repuestos.**
- **Conexión USA↔China**: no hay vínculo.
- **Una vista de contenedores de todos los flujos** («qué viene en este
  contenedor»: vehículos USA, unidades China y repuestos). Cada flujo tiene la
  suya; juntarlas es una consulta nueva, no un cambio de modelo.
- **Que conectar mueva** (§3.8) y las **esperas sobre datos** del otro flujo.
- **Avisar cuando una espera se cumple**: ni al equipo de repuestos cuando llega
  el vehículo (ya fuera de alcance en RyF §13) ni a logística cuando llegan los
  repuestos.
- **Alerta por demora en Repuestos** (antes D2; el dueño dijo que no, §14 #8). El
  costo de hacerla, para quien la pida después: `part_states.stale_after_days`
  (columna nula, aditiva), `notify_stalled_part_items()` con su cron (fases activas y
  no finales, con el stock afuera: `surplus_at IS NULL`), un tipo de notificación con
  su destino (el proyecto o el repuesto), también en el service worker y en la lista
  de notificaciones, el espejo en `_flow_supports('parts', 'stale_alert')` y
  `FLOW_SUPPORT`, la sección del inspector de Repuestos y sus tests (paridad, sonda
  de a quién avisa, e2e): **un paso del tamaño de D1**. No hay que rehacer nada de lo
  construido: `flow_stale_threshold` ya es una función por flujo (§4.3) y hoy da 0
  para Repuestos. Mientras no exista, nada avisa de un repuesto parado en una fase;
  se ve sólo mirando la hoja de pedidos.
- **Abrir `(logistica)` a roles aditivos** (decisión abierta #7) y el resto de la
  Fase 6 (dejar de leer el enum).
- **Un aviso en `_trash_preview`** por las unidades China de un modelo o de una
  cotización.
- **Bitácora de la unidad** más allá de la nota de cada movimiento, y las unidades
  en el **buscador global**.
- **Copiar fases o una oferta** de un flujo a otro.
- **`vehicles.port_id`**: la decisión #5 de RyF §14 sigue abierta y este diseño no
  la toca.

**Hallazgos colaterales** (no son parte del plan; se anotan para no perderlos):

- `docs/logistica-flujo.md:345-352` dice que no hay portal del cliente y que
  `is_client_visible`, `client_label` y `client_description` no los lee nadie.
  Quedó viejo: desde el 2026-09-12 los lee `web.portal_snapshot`
  (`20260912190000`), el portal existe en `elimportador-web`, y el inspector de
  `/configuracion/flujos` los edita (`flow-inspector.tsx:799-864`).
- La tarjeta «Transporte» y el drawer de un repuesto ofrecen puertos
  `is_available = false` (§0.1); T1 lo corrige de paso.
- `getContactOptionsByPurpose` (`contactos/queries/contact-options.ts`) no tiene
  llamadores, y `create_parts_contact` (RyF §3.4) nunca se construyó.
- El vocabulario de origen no es uno: `set_vehicle_showcase` dice `'office'` y la
  papelera y `web.*` dicen `'oficina'`.

---

## 14. Decisiones abiertas para el dueño

Sólo lo que el código no deja decidir. Cada una dice qué paso bloquea.

**Respondidas por el dueño el 2026-10-03.** Aceptó la recomendación en las ocho;
la única respuesta que además trae un dato nuevo es la #3. Lo que cada una fija:

1. **Los tres supuestos**: confirmados tal como están escritos (China = sólo
   unidades vendidas; conectar = esperar y viajar juntos, sin mover en cascada;
   RBAC sólo aditivo). Desbloquea C2, E1 y R2.
2. **«PERDIDO» no frena a su vehículo**: se muestra («1 terminó sin llegar») y no
   frena. Desbloquea E2.
3. **Una venta China, una unidad**: **no se cumple**. Sí hay ventas China de varias
   unidades con una sola cotización, y `quotes` no tiene cantidad: una cotización
   tiene que poder crear N unidades. Que la unidad la cree una persona desde la
   cotización y no la conversión a venta, se acepta. **C2 se rediseñó por esto**
   (§2.2: `create_china_units_from_quote` y una cota con dos triggers) y la cabecera ya
   no supone una unidad por cotización. Dónde vive N y quién lo anota lo cerró la #9.
4. **El cliente de la unidad China**: dato propio con vínculo opcional al lead,
   como el proyecto de repuestos. Desbloquea C2.
5. **La siembra**: las claves de China a dueño y admin, el asesor ninguna;
   `logistics.state.transition.any` sólo a dueño y admin, y a qué rol aditivo
   dársela lo decide el dueño después, desde la pantalla. Desbloquea C1, C2 y R2.
6. **Tipos de documento de China**: catálogo propio (§2.6). Desbloquea C5.
7. **La sección Logística no se abre** a quien tenga `logistics.read.all`: queda
   por rol, como hoy. No se agrega ningún paso. _**Revertida el 2026-10-05** (H11 de
   `docs/auditoria-coherencia.md`; `docs/DECISIONES.md`, «La sección Logística se abre por
   clave»): la sección entra por la clave nueva `logistics.section.read`, con el alcance de
   `logistics.read.all` o de los vehículos propios, y Medición pide además `read.all`._
8. **La demora**: **sí en China (D1), no en Repuestos.** D1 nace apagada y avisa a
   quien puede mover la unidad (`china.unit.advance`). D2 sale del plan y pasa a
   fuera de alcance, con su costo (§13). Una versión anterior de este documento
   registró «se construyen D1 y D2»: estaba mal. Desbloquea D1.

**Respondida por el dueño el 2026-10-04.**

9. **Cómo se anota y qué significa la cantidad de una venta China de varias
   unidades.** Respondida: **el monto de la cotización es por unidad**, y **N lo anota
   quien crea las unidades**, en una tabla propia (la «opción A» de la
   recomendación alternativa). Lo que fija:
   - **El monto es por unidad.** Una cotización China calcula el precio de **un**
     modelo; N es una cantidad y no multiplica nada. La cotización y la ficha dicen
     «× 3 unidades» y no muestran un total que nadie calculó. Las unidades no
     tienen precio (§2.1): no hay nada que repartir.
   - **N vive en `china_quote_units(quote_id, units_count)`** (§2.2), escrita sólo
     por `set_china_quote_units`, con `china.unit.write`. **`quotes` no recibe
     columna ni `CHECK`, y `enforce_final_quote_edit` no se toca.** El tope de
     `enforce_china_unit_quote_cap` y el piso de N (`enforce_quote_units_floor`)
     leen esa tabla; la condición «más de 1 sólo en una venta China final sin unidad
     de Oficina» la exige la RPC (y la de creación, cada vez).
   - **Lo que se acepta a cambio** (por qué la alternativa que §2.2 había descartado
     ahora se adopta): N deja de ser el dato que cerró el asesor y pasa a ser lo que
     declara quien crea las unidades. La base impide pasarse de N y bajarlo por
     debajo de lo creado, no declararlo de más; queda la bitácora. A cambio, no se
     toca `quotes` en producción ni el wizard, y quien tiene `china.unit.write` lo
     corrige sin ser admin ni dueño. **El wizard no cambia**: desbloquea C3 sin el
     campo «Unidades».

_Las preguntas originales, sin cambios:_

1. **Los tres supuestos del inicio.** ¿China son sólo unidades vendidas, sin stock
   sin cliente? ¿Conectar es esperar y viajar juntos, sin mover en cascada? ¿El
   RBAC sigue siendo sólo aditivo?
   _Bloquea C2 (el primero), E1 (el segundo) y R2 (el tercero)._
2. **¿Un repuesto que terminó sin llegar («PERDIDO») frena a su vehículo?**
   Recomendación: no; se muestra («1 terminó sin llegar») y no frena, porque no va
   a llegar nunca.
   _Bloquea E2._
3. **Una venta China, una unidad.** ¿Hay ventas de varias unidades con una sola
   cotización? `quotes` no tiene cantidad: si las hay, una cotización tiene que
   poder crear N unidades. ¿Y está bien que la unidad la cree una persona desde la
   cotización, y no la conversión a venta?
   _Bloquea C2._
4. **El cliente de la unidad China**: ¿dato propio con vínculo opcional al lead,
   como el proyecto de repuestos (recomendado), o el lead de la cotización, con su
   protección de teléfono por asesor?
   _Bloquea C2._
5. **La siembra.** ¿Las claves de China para dueño y admin, y el asesor ninguna?
   ¿`logistics.state.transition.any` sólo en dueño y admin, y a qué rol aditivo se
   la darías?
   _Bloquea C1, C2 y R2._
6. **Los tipos de documento de China**: ¿catálogo propio (recomendado, §2.6) o el
   mismo de USA?
   _Bloquea C5._
7. **¿Abrir la sección Logística a quien tenga `logistics.read.all`?** Hoy entran
   sólo dueño y admin, por rol; sería el «ver» de USA por clave. Costo L: la
   sección compara el rol real en varios lugares.
   _No bloquea ningún paso; define si se agrega uno._
8. **¿Qué demora querés?** D1 (China) y D2 (Repuestos) nacen apagadas: ¿se
   construyen las dos, una o ninguna? ¿A quién avisan: a quien puede mover
   (`china.unit.advance`, `parts.item.advance`; propuesta) o a dueño y admin, como
   la de USA?
   _Bloquea D1 y D2._
