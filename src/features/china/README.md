# China

El tercer flujo del sistema: lo que recorre cada unidad física vendida en una cotización China final, de la fábrica al cliente.

## Propósito

`china_units` es la unidad física (`catalog_vehicles` es un catálogo de **modelos** y `convert_quote_to_sale` no crea nada para un
modelo); una cotización puede cubrir varias. La feature expone la sección `(china)` (hoja `/china`, ficha, contenedores y tipos de
documento) y el bloque «Unidades China» de la cotización. Las fases, sus transiciones y lo que pide cada una se arman en
`/configuracion/flujos?flujo=china` (README de [`configuracion`](../configuracion/README.md)). El porqué de las decisiones:
[`DECISIONES.md`](../../../docs/DECISIONES.md) › «Flujos por origen».

## Modelo

| Tabla                      | Qué es                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `china_units`              | La unidad: foto del modelo (`model_label`), VIN, cliente propio (`client_name`, `client_phone`, lead opcional), fase. **Ningún precio.**       |
| `china_unit_transport`     | Transporte 1:1 (naviera, puertos, contenedor, booking/BL, salida, llegada estimada). Aparte para que Repuestos lo lea sin leer al cliente.     |
| `china_unit_state_history` | Cada cambio de fase con su nota; también la entrada de alta (`from_state_id` NULL). Es el reloj de la demora y de la llegada de los repuestos. |
| `china_quote_units`        | Cuántas unidades cubre una venta (`units_count`). **Sin fila vale 1.**                                                                         |
| `china_document_types`     | Catálogo **propio** de tipos de documento. Lo carga el dueño; ninguna migración inserta valores.                                               |
| `china_unit_documents`     | Los archivos de una unidad (estado, revisión, borrado suave).                                                                                  |

**El monto de la cotización es por unidad**: la cantidad no multiplica ni divide ningún total. La base impide crear más unidades
que N y bajar N por debajo de las creadas; no impide declararlo de más (queda en la bitácora, `china_quote_units_set`).

### Cómo nace una unidad: sólo por RPC

`create_china_units_from_quote(p_quote_id, p_count, p_state_id, p_client_name)` crea todo o nada y devuelve los ids.

- La venta tiene que ser China, `final`, `active`, sin unidad de Oficina (una «China con unidad física» ya es de Oficina), fuera
  de la papelera y con un modelo de catálogo también fuera de ella. La condición común con `set_china_quote_units` es
  `_china_quote_units_blocker`.
- Cliente: con lead sale del lead (se ignora `p_client_name`); sin lead el nombre es obligatorio. El celular se copia **sólo si
  quien crea puede verlo** (`get_lead_phone`).
- Pedir más de lo que falta rechaza con los números, así que un doble clic no duplica. Con más de una fase inicial activa exige
  `p_state_id`.

La cota vive en los triggers, no en la RPC: `enforce_china_unit_quote_cap` toma la cotización con `FOR UPDATE` antes de contar, y
`enforce_quote_units_floor` impide bajar o borrar `china_quote_units` por debajo de lo creado. `set_china_quote_units` es la única
vía de escritura de N (más de 1 exige la condición de arriba; escribir 1 siempre se puede). `delete_china_unit` borra sólo una
unidad que no se movió, sin documentos (tampoco borrados) y sin proyecto de repuestos.

### Mover una unidad

`change_china_unit_state(p_unit_id, p_to_state_id, p_note, p_expected_state_id)` y su lote `change_china_units_state` (una fila
`(unit_id, ok, error_code, reason)` por unidad) son la **única puerta**: `authenticated` no tiene `UPDATE` sobre
`current_state_id`. En orden: `china.unit.advance` (`42501`), fila con `FOR UPDATE`, fase esperada vieja → `PT409`, destino activo,
transición permitida, **roles de la fase destino sin exención para dueño ni admin**, requisitos bloqueantes.

Requisitos de una fase:

- **Datos** `unit.*`: `unit.vin` y siete columnas del transporte. El espejo TS es `CHINA_FLOW_FIELDS`
  (`configuracion/lib/flow-fields.ts`); el evaluador, `_china_unit_field_is_set`.
- **Documentos**: archivos aprobados, vivos, del tipo y de un formato admitido, entre el mínimo y el tope; un `mime_type` nulo
  cuenta.
- **Esperas** a una fase de Repuestos (`_china_unit_parts_wait_facts`): sin proyecto de repuestos, «no aplica».

La ficha anticipa lo que pide la próxima fase (`lib/unit-requirements.ts`) y no deja mover mientras falte algo que bloquea; **la
autoridad es la base** y su motivo se muestra tal cual. La action de lote acepta hasta 200 unidades, cada una con su fase esperada.

## Documentos de la unidad

Gemelos de los de Repuestos, con catálogo de tipos propio (quien configura China puede no tener `logistics.catalog.write`).

- `uploaded_by`, `reviewed_*` y `deleted_*` los sellan un trigger y la RPC (`GRANT` por columna). **No hay `DELETE`**: borrar es
  `delete_china_unit_document`, suave, y **no toca Storage**.
- El objeto es `china/{unidad}/{uuid}-{archivo}` en el bucket `vehicle-files`, compartido con logística y repuestos: las políticas
  de `storage.objects` los separan **por prefijo exacto** del primer segmento. Un CHECK exige el prefijo y que el segundo segmento
  sea la propia unidad. `storage_object_refcount` cuenta también las filas borradas.
- Se sube desde el navegador al confirmar (`queries/unit-documents.client.ts`); si la fila falla, el objeto se borra sólo si el
  refcount de la base da 0. Un documento **no se comprime**: es evidencia.
- Abrir un archivo pide una URL firmada **por id de documento** a `/api/china/documento-url`; la ruta del objeto no llega a la
  pantalla.
- El catálogo (`/china/tipos-de-documento`) escribe por las RPC `*_china_document_type*`; un tipo que usa un documento o una fase no
  se borra, se desactiva.
- Quien sólo tiene `china.document.write` puede registrar un archivo en una unidad cuyo id conoce, pero no la lee ni aprueba nada;
  quien sólo tiene `flows.china.write` configura fases pero no ve los tipos para elegirlos.

## Lo que la fase pide no se vacía

Mientras una unidad está en una fase, la base rechaza (`23514`, con modelo, VIN, fase y requisito) vaciar un dato que esa fase pide
como bloqueante (transporte o VIN) o borrar un documento que exige. Cambiar el valor sigue permitido y lo que «sólo avisa» no
frena.

- No frena: el rechazo de un documento en la revisión, un requisito agregado con unidades adentro, ni un borrado en `CASCADE`.
- En la edición por contenedor, **una** unidad que quede sin un dato pedido revierte el cambio entero y la nombra.
- La ficha lo dice junto a los campos que la fase pide y hoy tienen valor (`unitPhaseLock`).

## Fuera de regla y panel de esperas

Una unidad que no cumple lo bloqueante de su fase actual está **fuera de regla**: no se la saca ni se frena nada. Se calcula al
leer con el mismo evaluador que el cambio de fase (`china_unit_out_of_rule`, sólo con `china.unit.read`). Se ve en la ficha
(`PhaseOutOfRuleNotice`) y en el inspector de la fase en `/configuracion/flujos`.

Las esperas a Repuestos se evalúan **sólo al entrar** y dejan de aplicar si el proyecto se cerró o los repuestos pasaron a stock
(es diseño). `EntityWaitsPanel` muestra sólo lo que la ficha no dice: una espera bloqueante que frena o que el otro flujo levantó,
y las fases ya pisadas cuya espera hoy tiene pendientes (no frenan). Lee `china_unit_wait_status` y clasifica con
`src/lib/entity-waits.ts`, compartido con el vehículo USA. Destrabar una espera queda en la bitácora (`flow_wait_lifted`).

## La marca «Se puede asignar contenedor»

`china_unit_states.allows_container_assignment` (nace encendida). Con la marca apagada en la fase de una unidad:

- el trigger `trg_china_unit_transport_container_window` rechaza poner, cambiar o vaciar `container_number` **y**
  `booking_reference`; reenviar el mismo valor no es un cambio. Naviera, puertos, fechas y notas no se gobiernan;
- `set_china_container_transport` se rechaza entera si una unidad **en curso** (fase no final) del contenedor está en una de esas
  fases.

Las pantallas lo anticipan desde la fila de la fase (`lib/container-lock.ts`; helpers compartidos en `@/lib/container-window` y
`@/lib/phase-targets`) y la base decide:

- **Ficha**: el campo queda `readOnly`, **nunca `disabled`**: un campo deshabilitado no viaja en el `FormData` y
  `upsertChinaUnitTransport` convierte lo que falta en `NULL`, o sea lo vaciaría.
- **«Avanzar»**: si la fase elegida pide contenedor o referencia, falta, y la actual no deja asignarlos, lo explica y dice quién
  puede encender la marca (`containerAdvanceNotice`).
- **Contenedores**: «Editar transporte» deshabilitado, nombrando las unidades que traban. Se calcula sobre todas las unidades del
  contenedor, se vean o no con el filtro.

## Acceso: por clave, no por rol

| Clave                  | Qué da                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `china.unit.read`      | Leer unidades, transporte, historial (incluye nombre y celular del cliente) y documentos. Sin ella, ninguna fila.  |
| `china.unit.write`     | Crear unidades, anotar N, borrar una que no se movió, editar VIN, cliente, notas y transporte.                     |
| `china.unit.advance`   | Mover de fase, sola o por lote.                                                                                    |
| `china.document.write` | Subir, aprobar, rechazar y borrar (suave) documentos. Sólo toca `china/` en Storage.                               |
| `china.catalog.write`  | El catálogo de tipos de documento. Configurar fases es otra clave, `flows.china.write` (feature de configuración). |

Las cinco se siembran **sólo en dueño y admin** y son **independientes**: quien sólo escribe o sólo mueve no lee (y para editar una
fila la RLS le pide verla). `china_quote_units` la lee además quien lee la cotización. `china_units` no tiene políticas de `INSERT`
ni `DELETE`, y el historial y la cantidad no se escriben por ninguna. Lo miden `pnpm verify:leaks` y las sondas.

El gate de la sección es el layout `src/app/(china)/layout.tsx` (`requireProfile()` y `china.unit.read` o `notFound()`); las
páginas no lo repiten, salvo la del catálogo, que además pide `china.catalog.write`. La barrera de los datos es la RLS. El ítem de
la nav principal va por **clave**, así que simular un rol sin ella lo oculta.

## Repuestos de la unidad

Una unidad tiene a lo sumo **un proyecto de repuestos** (`part_projects.china_unit_id`, único, excluyente con el vehículo USA).

- **Ficha**: `UnitPartsCard` (de `repuestos`, sólo con `parts.project.read`) crea el proyecto (con `parts.project.write`) o muestra
  su estado y la llegada. Sin costos.
- **Llegada**: la primera entrada del historial a la fase marcada `china_unit_states.counts_as_parts_arrival` (una sola; se marca en
  «Conexiones» de la pestaña China).
- Un repuesto puede **viajar con la unidad** y usar su transporte.
- Con `parts.project.read` se lee la unidad, su transporte y su historial **sólo si un proyecto la vincula** (políticas «leer desde
  repuestos»); eso no abre `/china`. Para vincular hay que poder verla.
- Una unidad con proyecto no se borra.

## La papelera

Las unidades **no son raíz ni hija** de la papelera: tienen plata pagada y un auto en tránsito. Sus FK a `quotes` y
`catalog_vehicles` son `SET NULL`: mandar el modelo o la cotización a la papelera no las esconde, y purgar la cotización borra su
fila de `china_quote_units` y deja las unidades con su foto y su cliente. Las funciones `DEFINER` que leen `quotes` están
clasificadas en `test/sql-parity/trash-readers.ts`; `enforce_quote_units_floor` **tiene que ver** la papelera (distingue «alguien
baja N» de «la cotización ya no existe»).

## Las pantallas

- **`/china`**: una fila por unidad, filtros en la URL (`q`, `fase`, `cliente`, `modelo`, `vin`, `contenedor`), 50 por página. Con
  `china.unit.advance`, mover por lote, con resultado unidad por unidad.
- **`/china/unidades/[id]`**: fase y «Avanzar», repuestos, documentos, transporte, datos propios e historial (tope de 500
  entradas). «Volver» respeta `?returnTo=`.
- **`/china/contenedores`** y **`/china/tipos-de-documento`**.

### Contenedores

No hay tabla de contenedores: es una **vista** que agrupa por `lower(btrim(container_number))`. `china_container_groups()`
(`SECURITY INVOKER`) pagina por contenedor (20), muestra los que tienen alguna unidad en fase no final (`?terminados=1` suma los
terminados; `?fase=` mira una puntual) y ordena por llegada más próxima. `part_count` es `NULL` para quien no lee repuestos (un `0`
sería falso) y sólo cuenta repuestos en curso. El detalle de las unidades se corta en 1000 filas y la pantalla lo avisa.

**Editar el transporte** (`set_china_container_transport`, pide `china.unit.write` **y** `china.unit.read`: edita por número y no
debe tocar a ciegas unidades que no se ven):

- Escribe naviera, puertos, booking/BL y fechas de las unidades **en curso** (un número de contenedor se reusa en cada viaje),
  aunque el filtro muestre menos; la tarjeta lo dice.
- Viaja sólo lo que se tocó (`lib/container-transport.ts`): `null` limpia en todas, una clave ausente no toca. Ni el número ni las
  notas se cambian por contenedor (`22023`).
- `PT409` contra el mayor `updated_at` del grupo, comparado tras tomar los candados. La action manda `last_updated_at` **tal
  cual**: pasarlo por `Date` pierde los microsegundos y daría conflictos falsos.
- Fechas al revés o una naviera o puerto inexistente rechazan todo. La oferta de transporte configurada no se exige.
- Una fila de auditoría por unidad que cambió, con nombres y no ids.

**«Marcar llegó»** usa el mismo lote de cambio de fase. Ofrece sólo las fases activas a las que el grafo deja ir desde las de las
unidades marcadas (roles y requisitos los decide la base, unidad por unidad); las desmarcadas quedan donde están. No existe una
marca «el contenedor llegó».

### El bloque de la cotización

`QuoteChinaUnits` se monta en el drawer de `/cotizaciones` sólo en una China final. La página baja `chinaAccess` desde el servidor
porque el navegador no conoce la perspectiva simulada. Con `china.unit.read`, «N de M» y enlaces; sin ella, sólo «Esta venta cubre
N unidades»; con `china.unit.write`, el panel de cantidad y «Crear unidades China» (pide el nombre si no hay lead y la fase si hay
varias iniciales). El total se rotula «por unidad × N».

## La demora de una unidad

La regla «Alerta por demora» de la pestaña China **nace apagada**; con ella, el cron diario `notify_stalled_china_units()` avisa de
las unidades en fase activa y no final que superan `flow_stale_threshold('china', stale_after_days)` (`NULL` hereda el valor por
defecto, `0` excluye la fase).

- Avisa **a quien puede mover la unidad desde su fase actual**: cuenta activa con `china.unit.advance` y una transición saliente a
  una fase activa cuyos roles estén vacíos o la incluyan. Sin salida activa no avisa a nadie (lo marca «Revisar»).
- `china_unit_stalled`, cada 72 h por unidad y destinatario; **nombra el modelo, no al cliente**. El destino del aviso está en
  `notificaciones/lib/notification-href.ts` y en los dos service workers (`public/sw.js`, `src/app/api/sw/route.ts`).
- No cuenta en el dashboard ni avisa demoras de Repuestos.

## Dependencias

- **`configuracion`**: fases y reglas, `CHINA_FLOW_FIELDS`, la oferta de transporte (`queries/flow-transport`, `lib/flow-transport`)
  y los helpers `lib/document-mime-groups` y `lib/flow-model`. De vuelta, lee `china_flow_counts()` y
  `china_unit_out_of_rule()` para su pestaña China.
- **`repuestos`**: lo presentacional de documentos y catálogo (`document-file-row`, `document-requirement-row`,
  `document-upload-form`, `catalog-entry-form`, `catalog-entry-row`) y `lib/item-documents`, `lib/catalog-entries`: un solo
  evaluador para los dos flujos. La ficha compone `UnitPartsCard`. Repuestos importa de acá `components/pick`
  (`ChinaUnitCombobox`), `queries/unit-for-project` y el tipo `ChinaUnitPick`. **Sólo submódulos concretos, nunca el barrel.**
- **`cotizaciones`**: importa `QuoteChinaUnits`, `useQuoteChinaUnits` y sus tipos. China no toca el wizard ni el guardado.
- **`auth`** (`lib/permissions`), **`leads`** (el cliente sale del lead) y **`vehiculos`** (enlace al modelo del catálogo).
- **`actividad`** y **`notificaciones`**: etiquetas y destino de los avisos.

## Dónde mirar y cómo se prueba

`actions/` (mutaciones), `queries/` (lecturas; los `.client.ts` son del navegador), `lib/` (puro, con tests de paridad contra el
SQL), `components/` por pantalla (`nav`, `hoja`, `ficha`, `contenedores`, `tipos-de-documento`, `pick`, `cotizacion`).

Comportamiento en la base: `test/sql-parity/china-*-probe.ts`. Flujos reales: `e2e/china-*.spec.ts`, `e2e/demora-china.spec.ts`.

## Puntos de extensión

- **Otro destinatario de la demora**: una migración que redefine `notify_stalled_china_units()`, con su test de cuerpos
  (`configuracion/lib/china-stale-bodies.test.ts`).
- **Otro dato exigible por una fase**: `_china_unit_state_requirement_fields()`, `_china_unit_field_is_set`, `CHINA_FLOW_FIELDS` y
  `lib/unit-requirements.ts`.
