# China

## Propósito

El tercer flujo del sistema: lo que recorre **cada unidad física vendida en una cotización China
final** —de la fábrica al cliente—, agrupable por contenedor. Es la entidad nueva de
`docs/flujos-por-origen.md` (§2): hasta C2 una venta China era sólo una cotización `final`
(`catalog_vehicles` es un catálogo de **modelos**, no de unidades, y `convert_quote_to_sale` no crea
nada para un modelo). Una cotización puede cubrir **varias** unidades.

**Estado: D1, la demora en China.** La sección `(china)` con la hoja `/china`, la ficha
`/china/unidades/[id]` (con sus tarjetas de **Documentos** y de **Repuestos**), la hoja de contenedores `/china/contenedores` (editar el
transporte de un contenedor entero y «Marcar llegó»), la página `/china/tipos-de-documento` (el catálogo propio de tipos de
documento), el bloque «Unidades China» en el detalle de la cotización (con el panel «Esta venta cubre [N] unidades» y «Crear
unidades China») y el ítem de nav ya están, la conexión con Repuestos (C6, sección «Repuestos de la unidad») y la demora (D1, sección
«La demora de una unidad»).
**El wizard de cotización no cambia.**

Las fases, sus transiciones, lo que pide cada una y la clave de configurarlas son de C1 y se arman en
`/configuracion/flujos?flujo=china` (README de `configuracion`).

## El modelo (migración `20261003230000_china_units.sql`)

| Tabla                      | Qué es                                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `china_units`              | La unidad: modelo (la foto, `model_label`), VIN, cliente propio (`client_name`, `client_phone`, vínculo opcional al lead), `current_state_id`. **Ningún precio ni costo.**   |
| `china_unit_transport`     | Su transporte, 1:1 (naviera, puertos, contenedor, booking/BL, salida, llegada estimada). Tabla aparte para que Repuestos lo lea sin leer al cliente (C6).                    |
| `china_unit_state_history` | Cada cambio de fase, con su nota. La entrada de alta (`from_state_id` NULL) también.                                                                                         |
| `china_quote_units`        | Cuántas unidades cubre una venta (`units_count`). **Sin fila vale 1**: ninguna cotización de hoy cambió. `quotes` no recibió nada.                                           |
| `china_document_types`     | El catálogo **propio** de tipos de documento de una unidad (BL, factura de la fábrica, DUI…): decisión #6 de §14. Lo carga el dueño; ninguna migración inserta valores (C5). |
| `china_unit_documents`     | Los archivos de una unidad (estado, borrado suave, revisión); los objetos viven en `vehicle-files` bajo `china/{unidad}/…` (C5, sección «Documentos de la unidad»).          |

**El monto de la cotización es por unidad** (decisión #9 de §14): `china_quote_units` es una cantidad, no
multiplica ni divide nada. La declara quien crea las unidades; la base impide crear más unidades que N y
bajar N por debajo de las creadas, no declararlo de más (queda la bitácora, `china_quote_units_set`).

### Cómo nace una unidad: sólo por RPC

`create_china_units_from_quote(p_quote_id, p_count, p_state_id)` crea `p_count` unidades **en una
transacción** (todo o nada) y devuelve sus ids. La cotización tiene que ser China, `final`, `active`, fuera
de la papelera, sin `office_vehicle_id` (una «China con unidad física» ya es una unidad de Oficina), con
modelo del catálogo (fuera de la papelera). **El cliente** es un dato propio de la unidad (`client_name`
obligatorio): con lead sale de él; **sin lead** la RPC (`p_client_name`, el cuarto argumento, C3) toma el
**nombre que tecleó quien crea las unidades** —sin lead y sin nombre, rechaza con `23514` como en C2—. Con
lead `p_client_name` se ignora, y la unidad nace con ese lead vinculado. Pedir más de lo que falta
rechaza con los números: «Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más»; una venta
completa responde «Esta venta ya tiene sus 3 unidades», así que un doble clic no duplica nada. El celular
del cliente se copia **sólo si quien crea puede verlo** (`get_lead_phone`); si no —y siempre en una venta
sin lead— la unidad queda sin celular. Las unidades de una misma venta nacen iguales y se distinguen por lo que se les carga después.

**La cota vive en la base, no en la RPC:** `enforce_china_unit_quote_cap` (BEFORE INSERT de `china_units`)
toma la cotización con `FOR UPDATE`, cuenta y rechaza (`23514`); `enforce_quote_units_floor` (BEFORE UPDATE
OF `units_count` / DELETE de `china_quote_units`) impide bajar N, o borrar la fila, por debajo de lo creado.
Con el mismo candado, dos altas simultáneas se serializan: gana una y la otra recibe el rechazo, no un
reintento de PostgREST. `set_china_quote_units` toma **el mismo** candado.

`set_china_quote_units(p_quote_id, p_units_count)` es la única vía de escritura de la cantidad. Más de 1
sólo en una venta China final activa sin unidad de Oficina; escribir 1 siempre se puede (también para dejar
**inerte** una fila cuya cotización dejó de cumplir). `delete_china_unit(p_id)` borra una unidad que no se
movió (su historial es el de su alta) y le devuelve su lugar a la venta.

### Mover una unidad

`change_china_unit_state(p_unit_id, p_to_state_id, p_note, p_expected_state_id)` y su lote
`change_china_units_state` (una fila `(unit_id, ok, error_code, reason)` por unidad) siguen la secuencia de
`change_part_item_state`: `china.unit.advance` (`42501`); la unidad con `FOR UPDATE`; fase esperada vieja →
**`PT409`** (nunca `40001`, que PostgREST reintentaría 60 s); destino existente y activo; transición;
**roles de la fase destino, sin exención por dueño ni admin** (`42501`); requisitos bloqueantes. `authenticated`
no tiene `UPDATE` sobre `current_state_id`: es la única puerta.

Los requisitos de una fase son **documentos** (C5, sección siguiente), **datos** (el catálogo `unit.*`: `unit.vin` y las siete columnas del
transporte, `_china_unit_state_requirement_fields()`, espejo TS en `CHINA_FLOW_FIELDS`) y **esperas** a una
fase de Repuestos. Una espera se evalúa con `_china_unit_parts_wait_facts`, que desde C6 cuenta **de verdad** los repuestos
en curso del proyecto de la unidad (`part_projects.china_unit_id`); una unidad sin proyecto sigue respondiendo «no aplica».
La rama de espera, el texto del motivo (`Repuestos en «X» (llegaron 1 de 3; 1 terminó sin llegar)`, sólo números) y el lector
`china_unit_waits` son los de C2, sin tocar. Los documentos llegaron con C5 (sección siguiente).

## Documentos de la unidad (C5, migración `20261004130000_china_documents.sql`)

Una unidad lleva archivos (un BL, la factura de la fábrica, el DUI) y una fase puede pedirlos como requisito bloqueante.
**Es la gemela de los documentos de Repuestos (B6)**, con catálogo de tipos **propio** (decisión #6: ata menos a los dos
flujos que compartir el de USA, y quien configura China puede no tener `logistics.catalog.write`).

- **Tablas.** `china_document_types` (nombre único sin distinguir mayúsculas ni espacios, orden, activo) y
  `china_unit_documents` (`unit_id` y `document_type_id` `RESTRICT`; estado `pending | uploaded | approved | rejected`; `storage_path`,
  `filename`, `mime_type`, `size_bytes`; `uploaded_by`, `reviewed_*` y `deleted_*` **los sella un trigger y la RPC**, el cliente no los
  escribe: `GRANT` por columna). Lectura con `china.unit.read` (las borradas no se leen); escritura con `china.document.write`; **sin
  `DELETE`**: borrar es `delete_china_unit_document`, suave, y **no toca Storage**.
- **El objeto** es `china/{unidad}/{uuid}-{archivo}` en el bucket `vehicle-files`, que comparte con logística y repuestos: las políticas de
  `storage.objects` los separan **por prefijo exacto** (`china/` con la barra y en minúsculas; manda el primer segmento). Las tres de logística
  ya corrían en producción y C5 sólo les **inserta** «ni `china/`» (`ALTER POLICY`); que un documento de USA siga dando lo mismo con cada rol lo
  mide `test/sql-parity/china-storage-probe.ts` (342 celdas antes de C5, 330 idénticas después) y `e2e/china-documentos.spec.ts` por la API real.
  El CHECK de la tabla exige el prefijo y que el segundo segmento sea la propia unidad. `storage_object_refcount` gana **una línea** y cuenta también
  las filas de borrado suave.
- **Las cuatro capas contra archivos huérfanos** (`queries/unit-documents.client.ts`): el `File` vive en el estado de la ficha y se sube al confirmar;
  si la fila falla se borra el objeto **sólo si el refcount de la base da 0**; borrar el registro no existe (la unidad con documentos no se borra y borrar
  un documento es suave). Un documento **no se comprime**: es evidencia.
- **Un requisito de documento** (`china_unit_state_requirements.kind = 'document'`, con tipo, cantidad y formatos) se evalúa en `change_china_unit_state`
  con la **regla de siempre**: archivos aprobados, vivos, del tipo y de un formato admitido, entre el mínimo y el tope; un `mime_type` nulo cuenta. El
  mensaje es el de las otras dos funciones («Faltan documentos obligatorios para "Embarcado": BL (sólo application/pdf)»), también combinado con datos y
  esperas. «BL (sólo PDF)» **bloquea hasta que se aprueba un PDF**: sin documento, con uno subido sin revisar y con una imagen aprobada sigue bloqueando.
- **La ficha** (`UnitDocumentsCard`): lo que pide la próxima fase con lo que pide («PDF · 2 a 4») y cuánto hay aprobado, los archivos de cada tipo, «Otros
  documentos» y —con `china.document.write`— subir (el formato del requisito se valida antes), aprobar, rechazar y borrar. «Avanzar» anticipa los requisitos
  de documento con la misma cuenta. **La autoridad es la base.** Abrir un archivo pide una URL firmada **por id de documento** a `/api/china/documento-url`
  (la RLS de la fila decide; la ruta del objeto nunca viaja a la pantalla).
- **`/china/tipos-de-documento`** (`DocumentTypesScreen`, sólo con `china.catalog.write`; sin ella, 404): crear, renombrar, ordenar, desactivar/reactivar y
  borrar, por las seis RPC `*_china_document_type*` (mensaje en castellano, auditoría con los verbos de siempre y `target_table = china_document_types`,
  borrado que **cuenta las referencias desde `pg_constraint`**: un tipo que usa un documento o una fase no se borra, se desactiva).
- **Reutiliza lo presentacional y la cuenta de Repuestos** (submódulos concretos, nunca el barrel): la fila de archivo —genérica sobre `DocumentFileData`—,
  el renglón de requisito, el formulario de subida, las filas y el formulario del catálogo, y `repuestos/lib/item-documents` (`requirementProgress`,
  `validateDocumentFile`, los textos). Un segundo evaluador copiado sería una forma de que los dos flujos dejen de coincidir.
- **Quién puede qué, dicho sin adornos**: quien sólo tiene `china.document.write` puede registrar un archivo a una unidad que conoce por su id, pero **no la lee ni
  aprueba nada** (el UPDATE necesita ver la fila); quien sólo tiene `flows.china.write` configura las fases pero no ve los tipos para elegirlos. Es el criterio de B6 y de
  Repuestos. `verify:leaks` F31 mide la matriz con roles aditivos de una clave.

## Lo que la fase pide no se vacía (H2, migración `20261004180000_phase_requirements_permanence.sql`)

Mientras una unidad está en una fase, la base rechaza (`23514`, con el modelo y el VIN de la unidad, la fase y el requisito) dejar vacío un dato que esa fase pide como
bloqueante —un `UPDATE` de `china_unit_transport` o del VIN— o quitar un documento que exige (`delete_china_unit_document` mide antes y después: es la **única puerta** del borrado suave).
Cambiar el valor sigue permitido y lo que «sólo avisa» no frena. El evaluador es el de `change_china_unit_state` (`_china_unit_field_is_set` y la cuenta de documentos, textual); la RPC
de cambio de fase no se tocó.

- **La hoja de contenedores**: si **una** unidad del contenedor queda sin un dato que su fase pide, `set_china_container_transport` se rechaza entera nombrando esa unidad y **ninguna** queda
  escrita (la transacción se deshace). El modal lo avisa en general («si la fase de alguna unidad pide un dato, el cambio entero se rechaza y dice cuál unidad lo pide») y muestra el mensaje con `toastError`;
  no avisa por unidad lo que la fase pide porque no carga los requisitos de la fase de cada una.
- **«Avanzar» y la marca «Se puede asignar contenedor»** (H9): si la fase elegida pide el contenedor o la referencia, falta, y la fase actual
  no deja asignarlos, `UnitMoveCard` lo explica bajo la lista de requisitos y dice quién puede encender la marca (`containerAdvanceNotice`,
  `src/lib/container-window.ts`): antes «Mover» quedaba deshabilitado sin decir que la causa era la fase actual.
- **La ficha**: junto a cada campo de la tarjeta «Transporte» y al VIN de «Datos de la unidad» que la fase pide **y que hoy tiene valor** dice «Lo pide la fase «X»: no se puede dejar vacío.»
  (`unitPhaseLock` en `lib/unit-requirements.ts`, de los mismos `requirements` que ya trae la ficha).
- **Lo que no se bloquea**: un documento rechazado en la revisión, un requisito agregado con unidades adentro (H3), y el borrado físico/`CASCADE` de la unidad (corren dentro de otro trigger).

## Fuera de regla (H3, migración `20261005100000_phase_out_of_rule.sql`)

Una unidad parada en una fase sin cumplir lo que ésta pide de forma bloqueante —un dato o un documento— está «fuera de regla»: se llega por un
requisito agregado o vuelto bloqueante con unidades adentro, un documento **rechazado en la revisión** (H2 no lo frena a propósito) o una cantidad
de archivos por encima del tope. No se la saca de la fase ni se frena nada. La evalúa la base con **el mismo evaluador que `change_china_unit_state`**
(`china_unit_out_of_rule`; sólo con `china.unit.read`, que es la clave de la unidad, su transporte y sus documentos: `parts.project.read` sola no alcanza).

- **La ficha**: `PhaseOutOfRuleNotice` arriba de «Fase actual» («Para cumplir «X» falta Naviera y el BL (0 de 1)»), de `getUnitOutOfRule()` (`queries/unit-out-of-rule.ts`).
- **La pestaña China de `/configuracion/flujos`**: el inspector de la fase lista las unidades con su enlace (`/china/unidades/[id]`) y lo que les falta.

## Panel de esperas (H10, migración `20261005180000_flow_waits_lifted_from_other_flow.sql`)

Una espera de una fase China a una fase de Repuestos (`kind = 'wait'`) se evalúa **sólo al entrar** y «no aplica» si el
proyecto de repuestos de la unidad se cerró o sus repuestos pasaron a stock (`docs/flujos-por-origen.md` §3.3 y §3.4): es
diseño y no cambia. La ficha lo dice con `EntityWaitsPanel` (`src/components/ui/entity-waits-panel.tsx`; sin entradas no
renderiza nada), justo bajo «Avanzar / Para pasar a…». **Sólo muestra lo que informa algo que la ficha no diga ya** (una ficha
con esperas por todas partes tiene que verse igual que sin ellas), por espera:

- **Para entrar a «X»**: **frena** («Frena: Repuestos en «Instalado» (llegaron 0 de 2).») o **no aplica** porque se lo quitó el otro
  flujo —proyecto cerrado, con fecha y quién, o repuestos a stock, el último y quién—, sólo para una espera **bloqueante**. No se
  muestran las cumplidas, las que sólo avisan ni las que nunca tuvieron qué esperar (sin proyecto, sin repuestos en curso).
- **«X» espera repuestos en «Y»** (D7): una fase que la unidad ya pisó o pasó cuya espera bloqueante hoy tiene repuestos pendientes.
  No frena nada y el panel lo dice.

Lo lee `getUnitWaitEntries()` (`queries/unit-wait-status.ts`) de **`china_unit_wait_status(p_unit_ids)`**, acotada al id de la
ficha y sólo con `china.unit.read`, sin unidades en una fase final; `buildWaitEntries()` (`src/lib/entity-waits.ts`, compartido con
el vehículo USA) clasifica y redacta. **`china_unit_waits()` no cambia**: sigue siendo el «Falta …» de la tarjeta de mover. Un error
de lectura lanza. Cuando cerrar el proyecto o pasar un repuesto a stock destraba a la unidad, la bitácora guarda `flow_wait_lifted`.

## La marca «Se puede asignar contenedor» (H9, migración `20261005120000_container_window_by_phase.sql`)

Cada fase del flujo China tiene un interruptor, `china_unit_states.allows_container_assignment` (nace encendido), que dice si en ella se puede asignar contenedor. La
base lo hace cumplir de dos maneras, las dos con `23514` y un mensaje que nombra la unidad (modelo y VIN) y la fase:

- **Una unidad**: el trigger `trg_china_unit_transport_container_window` rechaza poner, cambiar o vaciar `china_unit_transport.container_number` **y, desde el paso de
  Embarques (`20261005140000`, decisión del dueño posterior a H9), `booking_reference`** (INSERT, UPDATE, DELETE y el upsert) mientras la unidad está en una fase con la
  marca apagada; la ficha deja los dos campos de sólo lectura con el mismo aviso, y «Revisar» cuenta `unit.booking_reference` como cuenta el contenedor. Naviera, puertos,
  fechas y notas **no** se gobiernan. Reenviar el mismo contenedor o la misma referencia no es un cambio (el formulario completo con lo mismo pasa).
- **El contenedor entero**: `set_china_container_transport` rechaza —después del `PT409` y antes de escribir— si **una** unidad **en curso** (fase no final) del contenedor está
  en una fase con la marca apagada («No se pudo editar el contenedor "X": hay 1 unidad en una fase donde no se asigna contenedor («Modelo» (VIN …) en «Fase»)… No se cambió
  ninguna unidad…»). Las unidades en fase final no cuentan.

**Las pantallas lo anticipan; la base decide.** El aviso sale de la fila de la fase (la configuración), no de una copia de la regla, y se calcula con lo que la pantalla ya leía:
`getChinaStates()` pide la columna (`ChinaState.allowsContainerAssignment`, opcional: sólo lo trae esa query) y nadie abre una consulta de más. Los helpers compartidos con USA y
Repuestos son `@/lib/container-window` (`ContainerWindow`, `containerWindowHint`) y `@/lib/phase-targets`; lo propio de China está en `lib/container-lock.ts`.

- **La ficha** (`UnitTransportCard`): con la fase actual de la unidad apagada, «Contenedor» queda de **sólo lectura** con su valor y el aviso «En «X» no se asigna contenedor…»
  (`containerWindow`, de `unitContainerWindow(detail.stateId, detail.states)`). Es `readOnly` y **no** `disabled` a propósito: un campo deshabilitado no viaja en el `FormData` y
  `upsertChinaUnitTransport` convierte lo que falta en `NULL`, o sea vaciaría el contenedor que se quería conservar (un test lo fija y falla si se cambia a `disabled`). Lo demás
  del transporte sigue editable.
- **La hoja de contenedores** (`ContainerCard`): si alguna unidad **en curso** del contenedor está en una fase apagada, «Editar transporte» queda **deshabilitado** y un aviso
  (`data-container-locked`) nombra las unidades con su fase, hasta tres y «y N más» como la base. Sale de `ContainerGroup.lockedUnits`, que `getChinaContainersData` arma con
  `lockedContainerUnits` a partir de las unidades de los contenedores de la página que ya leía (de **todas** las fases, se vean o no con el filtro: la edición las escribe a todas),
  ordenadas por id como la base. Una unidad en fase final no traba.
- **«Marcar llegó» sólo ofrece fases a las que el grafo deja ir.** «Pasan a la fase *» ya no lista todas las activas: lista las **activas** a las que `china_unit_state_transitions`
  deja ir desde las fases de las unidades que se están marcando (la **unión**; `offeredTargetStates` de `@/lib/phase-targets`) y se recalcula al marcar o desmarcar; si lo elegido
  deja de ser alcanzable, se suelta. Si ninguna es alcanzable lo dice («Desde las fases de estas unidades el flujo no deja ir a ninguna fase.») y «Confirmar llegada» queda
  deshabilitado. El grafo llega por `ContainersData.transitions` (`getChinaTransitions()`: configuración chica, con cache por request, sin consultar desde el componente). El filtro
  es del **grafo**: los roles de la fase destino y sus requisitos los sigue decidiendo `change_china_units_state`, unidad por unidad y con su motivo.
- **El rechazo se lee entero.** Las actions devuelven `error.message` tal cual y los dos formularios lo muestran con `toastError` (`@/lib/toast-error`: la duración crece con el
  largo, tope 15 s), como H2. Un conflicto `PT409` sigue cerrando el modal y volviendo a leer; cualquier otro rechazo lo deja abierto con lo escrito.
- **No anticipa**: que un requisito de la próxima fase pida el contenedor estando en una fase que no deja asignarlo (el aviso de «Avanzar» no lo sabe; la contradicción se arregla
  encendiendo la marca o quitando el requisito en `/configuracion/flujos`), ni el cambio de fase de otra persona mientras se mira la hoja (la base rechaza con su mensaje).

## Acceso: por clave, no por rol

| Clave                  | Qué da                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `china.unit.read`      | Leer unidades, su transporte y su historial (incluye nombre y celular del cliente); `china_unit_waits`. **Sin ella no se lee ninguna fila.**                            |
| `china.unit.write`     | Crear unidades, anotar N, borrar una que no se movió, editar sus datos propios (por columna: VIN, cliente, notas) y su transporte; las opciones de transporte de China. |
| `china.unit.advance`   | Mover unidades de fase, solas o por lote, con las reglas de la fase.                                                                                                    |
| `china.document.write` | Subir, aprobar, rechazar y borrar (suave) los documentos de una unidad (C5). **Sólo toca `china/` en Storage**, y `logistics.document.write` no toca nada dentro de él. |
| `china.catalog.write`  | Crear, renombrar, ordenar, desactivar y borrar los tipos de documento de China (C5), desde `/china/tipos-de-documento`.                                                 |

Las cinco nacen en el módulo `china` y se siembran **sólo en dueño y admin** (decisión #5 de §14: el asesor, ninguna).
Son independientes: quien sólo escribe **no lee** (la RLS le pide ver la fila para editarla), y quien sólo
mueve tampoco. `china_quote_units` la lee además quien lee la cotización (es una cantidad). Las políticas
de `china_units` no tienen `INSERT` ni `DELETE`; el historial y la cantidad no se escriben por ninguna.
`verify:leaks` (F28) mide todo esto con roles aditivos de una sola clave.

## Repuestos de la unidad (C6, migración `20261004140000_china_parts.sql`)

Una unidad tiene a lo sumo **un proyecto de repuestos** (`part_projects.china_unit_id`, único, `RESTRICT`, excluyente con
el vehículo USA). El detalle de las decisiones está en `docs/flujos-por-origen.md` («Precisiones que C6 cerró») y en
`docs/DECISIONES.md`; lo que importa acá:

- **La tarjeta «Repuestos» de la ficha** (`UnitPartsCard`, de la feature `repuestos`, sólo con `parts.project.read`): sin proyecto,
  «Crear proyecto de repuestos» (con `parts.project.write` **y** `china.unit.read`) abre el alta con la unidad ya elegida; con proyecto, su estado
  **derivado**, la llegada de la unidad y un enlace con `returnTo`. Sin costos.
- **La llegada** de un proyecto sale de la **fase de llegada** de China (`china_unit_states.counts_as_parts_arrival`, una sola;
  se marca en «Conexiones» de la pestaña China): la primera entrada del historial a esa fase exacta. `project.vehicle_arrived` se
  cumple con ella.
- **Un repuesto puede viajar con la unidad** y usa su transporte (`china_unit_transport`): aparece en su contenedor en esta hoja (la
  cuenta) y en `/repuestos/contenedores`.
- **Quién lee la unidad vinculada.** Quien tiene `parts.project.read` lee la unidad, su transporte y su historial **sólo si un proyecto
  la vincula** (tres políticas aditivas «leer desde repuestos»); no entra a `/china` sin `china.unit.read` (el layout hace 404). Para
  vincular hay que poder verla.
- **Una unidad con proyecto no se borra** (la base dice el motivo, `23514`; la ficha no ofrece «Borrar la unidad»).
- **El selector** que usa el alta (`ChinaUnitCombobox`, `searchChinaUnits`) lista las unidades que la persona ve; el rótulo de la
  foto del proyecto («Unidad k de n») lo arma `lib/unit-label`.

## La papelera (§2.5)

Las unidades **no son raíz ni hija** de la papelera: tienen plata pagada y un auto en tránsito. Sus FK a
`quotes` y a `catalog_vehicles` son `ON DELETE SET NULL` y se clasifican `queda` en `TRASH_FOREIGN_KEYS`;
mandar el modelo (con su cotización) a la papelera no las esconde, y purgar la cotización borra su fila de
`china_quote_units` (CASCADE) y deja las unidades con su foto y su cliente. Las cuatro funciones `DEFINER`
que leen `quotes` están clasificadas en `trash-readers.ts`: tres la filtran y `enforce_quote_units_floor`
la **tiene que ver** (distingue «alguien baja N» de «la cotización ya no existe»).

## Las pantallas (C3)

Todas pasan por el layout `(china)` (`src/app/(china)/layout.tsx`): `requireProfile()` y
`getEffectivePermissions().has('china.unit.read')` o `notFound()`; chrome reducido como `(repuestos)`
(sidebar con `lib/china-nav.ts`, cajón de móvil). El ítem «China» de la nav principal va por **clave**
(`permission: 'china.unit.read'`), así que un asesor sin la clave —o un dueño simulando asesor— no lo ve.

| Ruta                   | Qué es                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/china`               | La hoja: modelo (con «Unidad 2 de 3»), cliente, VIN, fase, contenedor, naviera, salida y llegada estimada. Filtros en la URL (nuqs + `FilterShell`: fase, cliente, modelo, VIN, contenedor y el buscador). **Mover por lote** con `china.unit.advance`: unidad por unidad, y el resultado dice por qué no se movió cada una (el motivo es el de la base). |
| `/china/unidades/[id]` | La ficha: cabecera (modelo con enlace a `/vehiculos/china/[id]`, cliente, VIN, cotización), **fase y «Avanzar»** con lo que pide la próxima, el **transporte desplegado** (editable con `china.unit.write`), los datos propios y el historial. `?returnTo=` (lo pone la hoja con sus filtros) lo respeta «Volver». Borrar sólo mientras no se movió.      |
| `/china/contenedores`  | Las unidades agrupadas por contenedor, con su salida y su llegada estimada. **Editar el transporte** del contenedor entero (`china.unit.write` y `china.unit.read`) y **«Marcar llegó»** (`china.unit.advance`). Filtros en la URL: número, fase y «Incluir terminados». Detalle abajo.                                                                   |

**«Avanzar» anticipa lo que pide la próxima fase** (`lib/unit-requirements.ts`, espejo de
`_china_unit_field_is_set`): al elegir una fase lista sus requisitos con lo cargado (✓) y lo que falta (✗), y no deja
mover mientras falte algo que bloquea. Se levanta cargando el dato en las tarjetas de abajo (VIN en «Datos»,
contenedor/naviera/puertos/fechas en «Transporte»): al guardar, la página se vuelve a leer. **La autoridad es la base**:
`change_china_unit_state` evalúa lo mismo, y si rechaza su motivo se muestra tal cual.

### Los contenedores (C4, `/china/contenedores`)

«Agrupable por contenedor» es una **vista**, no una entidad (§2.3): las unidades con el mismo
`china_unit_transport.container_number` —sin distinguir mayúsculas ni espacios de los costados— forman un
grupo. No hay tabla `china_containers`; lo que se guarda es el transporte de cada unidad. Es la gemela de
`/repuestos/contenedores` (B8) con una función de lectura, una de escritura por lote y el mismo «Marcar llegó».
Migraciones `20261004110000` (el valor de `log_action`, solo en su archivo por el 55P04) y `20261004120000`.

| Qué                         | Cómo                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **La hoja**                 | `china_container_groups(p_state_ids, p_pattern, p_limit, p_offset)`, `SECURITY INVOKER` (manda la RLS; el gate `china.unit.read` está además en el cuerpo): una fila por contenedor, **paginada por contenedor** (20), con las unidades de las fases que se miran, su salida y su llegada estimada (primera y última). Orden: llegada más próxima primero.                                                                                              |
| **Qué contenedores se ven** | Los que tienen alguna unidad en una fase **no final**; `?terminados=1` devuelve los que ya terminaron y `?fase=` mira una fase puntual (se respeta aunque sea final). Filtros en la URL (`FilterShell`, nuqs): el buscador del número (`?q=`), la fase y «Incluir terminados». No hay una marca «el contenedor llegó»: «llegó» es haber movido sus unidades.                                                                                            |
| **Editar el transporte**    | `set_china_container_transport(p_container, p_patch, p_expected_updated_at)` (abajo). Con `china.unit.write` **y** `china.unit.read`.                                                                                                                                                                                                                                                                                                                   |
| **«Marcar llegó»**          | `confirmChinaContainerArrival` → `change_china_units_state` (la RPC del lote de `/china`): ofrece sólo las fases activas a las que el grafo deja ir desde las de las unidades marcadas (H9, sección anterior); cada unidad en su sub-bloque con la fase en que se la vio (`PT409` sólo en ésa); la nota «Llegó en contenedor X, dd/mm/aaaa» se propone y se edita; las que no llegaron se desmarcan y **quedan donde están**. Con `china.unit.advance`. |
| **El resultado**            | `MoveResultPanel` (el de la hoja): unidad por unidad, qué se movió y por qué no las demás **con el motivo de la base** («Faltan datos obligatorios para "Embarcado": VIN», «Transición no permitida…»), y el conflicto `PT409` aparte con «Recargar la hoja».                                                                                                                                                                                           |

**Editar el transporte de un contenedor** cambia naviera, puertos, referencia (booking / BL) y fechas de **todas las unidades en
curso** del contenedor, en una transacción:

- **«En curso» = fase no final.** Un número de contenedor se reusa en cada viaje, y reescribir las fechas de una unidad ya
  entregada cambiaría en silencio la historia de un viaje anterior. La hoja esconde lo terminado por defecto, así que lo que se
  ve y lo que se escribe coinciden; con un filtro de fase puntual se ve menos de lo que se escribe, y la tarjeta lo dice («cambia
  las 3 unidades en curso, también las 2 que el filtro de fase no muestra»; `editable_count` aparte de `unit_count`).
- **El cambio lleva sólo lo que se tocó** (`lib/container-transport.ts`): una clave con `null` limpia el campo en todas, una
  ausente no lo toca, y donde las unidades difieren el modal dice «Varía». **No se cambia por contenedor ni el número ni las notas**
  (renombrarlo fusionaría o partiría el grupo): una clave de más da `22023` diciendo cuáles se aceptan.
- **`PT409` sobre el mayor `updated_at` del grupo** (`last_updated_at` de la hoja, que la action manda **tal cual**, sin pasarla
  por `Date`: se perderían los microsegundos y una edición sin conflicto daría conflicto). Se compara **después** de tomar los
  candados de fila (`FOR UPDATE`, en orden de unidad): dos ediciones simultáneas se serializan y la segunda ve lo que dejó la
  primera. Si alguien tocó el transporte de cualquiera de las unidades, o una entró al contenedor, la función no escribe **ninguna**
  y la pantalla avisa, cierra el modal y vuelve a leer.
- **Una fila de auditoría por unidad que cambió** (`china_container_transport_updated`, `target_table = china_unit_transport`,
  `target_id` = la unidad), con el contenedor y **sólo lo que cambió, con nombres** (la bitácora es una foto: un puerto que se
  borre después no la deja ilegible). Una unidad que ya tenía lo pedido no se escribe ni se audita; devuelve cuántas escribió.
- **Fechas al revés** en alguna unidad (la llegada antes de la salida) rechaza todo (`23514`) y nombra la unidad; una unidad que
  ya las tenía al revés no frena un cambio que no las toca. **La oferta de transporte no se exige** (§5.2): sí se rechaza una
  naviera o un puerto que ya no existen (`23503`).
- **Escribir exige leer.** La función es `DEFINER` y edita por número de contenedor; con sólo `china.unit.write` (sin ver las
  unidades) se tocarían, a ciegas, unidades que esa persona no puede ver. Es el mismo criterio de C2 («quien escribe unidades sin
  poder leerlas no las edita»).

**La cuenta de repuestos (C6, §2.3).** Cada tarjeta dice «N repuestos viajan» cuando hay repuestos **en curso** (no pasados a
stock) que viajan con las unidades del contenedor. Sale de `china_container_groups().part_count`, que es **`NULL` para quien no
lee repuestos** (`parts.project.read`): la función es `INVOKER` con la RLS de `part_items`, y un `0` para quien no ve nada sería
una verdad falsa. La tarjeta no muestra nada si es `NULL` o 0 (`data-part-count`).

### El bloque «Unidades China» de la cotización

Vive en el detalle (el drawer de `/cotizaciones`, tab Resumen), sólo en una cotización **China final**, y lo monta
`cotizaciones` por una ranura (`QuoteChinaUnits`; la página le baja `chinaAccess` desde el servidor porque el
navegador no conoce la perspectiva simulada). Lo que ve cada uno:

- **`china.unit.read`**: «Unidades China: 2 de 3» y un enlace por unidad («Unidad 1 de 3»), que vuelve a la
  cotización por `returnTo`.
- **Sin esa clave** (el asesor): sólo «Esta venta cubre 3 unidades» —la cantidad es de la cotización y la lee su
  asesor—; contar las creadas es de quien lee unidades. En los dos casos el total dice **«por unidad × 3»**: el monto es por
  unidad (decisión #9), ningún total se multiplica.
- **`china.unit.write`** (y la venta activa, sin unidad de Oficina): el panel «Esta venta cubre [N] unidades»
  (`set_china_quote_units`) y, si faltan, **«Crear unidades China»** con la cantidad puesta en lo que falta y editable
  hacia abajo (2 hoy, 1 cuando llegue el otro embarque). **Sin lead pide el nombre del cliente**; con más de una fase
  inicial activa pide en cuál entran. Quien sólo escribe (sin leer) no ve cuántas hay creadas: el panel propone todo
  lo que cubre la venta y la base rechaza, con los números, lo que se pase de largo.

### La pestaña China de `/configuracion/flujos`

Cuenta las unidades por fase (`china_flow_counts()`, una RPC de **agregados** con gate `flows.china.write` o
`china.unit.read`: quien sólo configura el flujo no lee unidades y la RLS le daría ceros falsos) y el diálogo de borrar
una fase con unidades lo anticipa («4 unidades están acá ahora», «1 unidad la tiene en su historial»), igual que
USA y Repuestos. Además trae el bloque **«Transporte»** (la oferta de puertos y navieras de China; el flujo no comparte
oferta con otro). Detalle en el README de `configuracion`.

## Estructura de carpetas

```
china/
├── README.md
├── types.ts                         # ChinaState/Transition/Requirement, ChinaUnitRow, UnitTransport, QuoteChinaAccess…
├── actions/
│   ├── unit-actions.ts              # mover (lote y una), editar datos, transporte, borrar
│   ├── container-actions.ts         # «Marcar llegó» de un contenedor · editar su transporte por lote (C4)
│   ├── quote-units-actions.ts       # setChinaQuoteUnits · createChinaUnits
│   ├── unit-search.ts               # searchChinaUnits: el selector de unidades del alta de un proyecto de repuestos (C6)
│   └── document-type-actions.ts     # alta, edición, orden, activo y borrado de un tipo de documento (C5)
├── queries/
│   ├── china-flow.ts                # fases, transiciones y requisitos (cache por request)
│   ├── china-units.ts               # la hoja: una página de unidades + hermanas (ordinal) + nombres
│   ├── china-containers.ts          # la hoja de contenedores: china_container_groups + las unidades de esos números (C4)
│   ├── china-unit-detail.ts         # la ficha (con sus documentos y los tipos activos)
│   ├── unit-documents.ts            # los archivos de una unidad, los tipos activos y la URL firmada de uno (C5)
│   ├── unit-documents.client.ts     # subir (con las cuatro capas), revisar, borrar suave y pedir la URL (browser, C5)
│   ├── document-types.ts            # el catálogo de tipos con sus referencias (C5)
│   ├── unit-for-project.ts          # la unidad que el alta de un proyecto recibe elegida (C6)
│   ├── unit-out-of-rule.ts          # getUnitOutOfRule: lo que le falta a la unidad para cumplir su fase actual (H3)
│   ├── unit-wait-status.ts          # getUnitWaitEntries: el panel de esperas a Repuestos de la ficha (H10)
│   ├── china-permissions.ts · china-quote-access.ts
│   └── quote-china-units.client.ts  # el bloque de la cotización (browser)
├── lib/                             # puro: china-filters · china-nav · unit-ordinal · unit-requirements · batch-move ·
│                                    #       quote-units · unit-model · containers · container-transport (C4) · unit-documents (C5) · unit-label (C6) ·
│                                    #       container-lock (H9: la marca «Se puede asignar contenedor» que anticipan la ficha y la hoja) ·
│                                    #       (+ los tests de paridad con el SQL)
├── hooks/use-quote-china-units.ts
└── components/
    ├── nav/ · hoja/ · ficha/        # sidebar y cajón · la hoja con su selección · las tarjetas de la ficha (y ficha/documentos/: la tarjeta de Documentos, C5)
    ├── tipos-de-documento/          # la pantalla del catálogo de tipos de documento (C5)
    ├── pick/                        # ChinaUnitCombobox: el selector de unidades (C6; lo usa el alta de repuestos)
    ├── contenedores/                # la hoja de contenedores: tarjeta con «Marcar llegó» y el modal de edición (C4)
    └── cotizacion/quote-china-units.tsx
```

La sonda de comportamiento de C2 es `test/sql-parity/china-units-probe.ts`; la de C3, `china-screens-probe.ts` (el
cliente de una venta sin lead, los conteos por fase y los nombres de naviera); la de C4, `china-containers-probe.ts` (la
hoja, la edición por lote con su `PT409` y «Marcar llegó»). La prueba con **dos sesiones** de C2 es
`e2e/china-unidades.spec.ts`; la de C4 (la segunda edición espera el candado de la primera y recibe `PT409`), y las pantallas
de contenedores, `e2e/china-contenedores.spec.ts`; las pantallas de C3, `e2e/china-pantallas.spec.ts`; la de C6 (China y Repuestos:
la cuenta del contenedor, el borrado, la tarjeta de la ficha, la llegada y quien sólo lee repuestos), `e2e/china-repuestos.spec.ts`.
La sonda de C6 es `test/sql-parity/china-parts-probe.ts`.

## La demora de una unidad (D1)

La regla **«Alerta por demora»** de la pestaña China de `/configuracion/flujos` (nace **apagada**) hace que el cron
`notify_stalled_china_units()` avise de una unidad que lleva más días de los esperados en su fase. El umbral sale de
`flow_stale_threshold('china', china_unit_states.stale_after_days)` —el mismo lugar que el de USA, con el valor por
defecto de `app_settings`; `NULL` hereda, `0` es el opt-out de la fase— y sólo se miran las fases **activas y no finales**
(China no tiene «fase de logística»). El job de pg_cron `china-stalled-units` corre todos los días a las 08:25 (hora de
Bolivia) desde el deploy y no hace nada hasta que se encienda la regla.

- **A quién avisa: a quien puede mover la unidad desde su fase actual**, no a dueño y admin por rol como la de USA. Es la cuenta
  activa y no bloqueada con `china.unit.advance` que tiene **al menos una transición saliente hacia una fase activa cuya lista de
  roles está vacía o contiene uno de sus roles**, sin exención por dueño ni admin: lo mismo que acepta `change_china_unit_state`.
  La lista de roles de una fase gobierna entrar **hasta** esa fase, no salir de ella (por eso no se mira la de la fase actual). Los
  requisitos de la fase destino no entran. Una unidad en una fase no final **sin salida activa** no avisa a nadie: es un error de
  configuración, y la franja «Revisar» de la pestaña China lo marca.
- **El aviso** es `china_unit_stalled` («Unidad China trabada»), una vez cada 72 h por unidad y destinatario, apunta a
  `china_units` y **nombra el modelo, no al cliente** (lo ve quien lee unidades). Abre `/china/unidades/[id]` desde la lista de
  notificaciones y desde el aviso del navegador, en los dos service workers.
- **Dónde se ve y se edita:** el umbral propio de cada fase y la regla, en `/configuracion/flujos?flujo=china` (el inspector muestra
  «Alerta por demora» sólo con la regla encendida). `update_china_unit_state` acepta `stale_after_days` (como `update_vehicle_state`).
- **Qué no hace:** no cuenta «trabados» en el dashboard ni en Medición (son de USA) y no avisa la demora de Repuestos (§13).

Sonda: `test/sql-parity/china-stale-probe.ts` (a quién avisa, ventana de 72 h, umbral, parche y ACL); tests en
`configuracion/lib/china-stale.sql-parity.test.ts` y `china-stale-bodies.test.ts`; `verify:leaks` F33; e2e `e2e/demora-china.spec.ts`.

## Dependencias

- **`configuracion`**: las fases y sus reglas (C1), el espejo `CHINA_FLOW_FIELDS` y la fila China del bloque
  «Flujos» de `/configuracion/roles`; las **opciones de transporte** (`getFlowTransportOptions('china')`,
  `withSavedOption`) de la tarjeta «Transporte». Importa `lib/` y una query puntual, nunca el barrel.
- **`cotizaciones`**: la ranura del bloque «Unidades China» en `quote-quick-drawer` (composición de UI: el drawer
  importa `QuoteChinaUnits` de acá). **No la toca**: ni el wizard, ni `saveChinaQuote`, ni `enforce_final_quote_edit`.
- **`leads`**: el cliente de la unidad sale de su lead (y el celular respeta `get_lead_phone`); sin lead, el nombre
  que se teclea.
- **`vehiculos`**: la ficha enlaza al modelo del catálogo (`/vehiculos/china/[id]`). Sólo un enlace.
- **`repuestos`**: (C5) lo presentacional de documentos (`document-file-row`, `document-requirement-row`, `document-upload-form`), las filas y el
  formulario de su catálogo, y `lib/item-documents` + `lib/catalog-entries` —sólo submódulos concretos—; **no se invierte**: Repuestos no importa nada de
  China para esto. (C6) la tarjeta «Repuestos» de la ficha (`UnitPartsCard` y su query `unit-parts-card`, composición de UI como la del vehículo) y,
  del otro lado, Repuestos importa de acá sólo submódulos concretos (`queries/unit-for-project`, `actions/unit-search`, `components/pick`); nunca el barrel.
  El vínculo `part_projects.china_unit_id`, la fase de llegada y viajar juntos viven en la base.
- **`actividad`**: la etiqueta de `china_document_types` en la bitácora.

## Puntos de extensión

- **Otro destinatario de la demora** — la regla vive en el `for v_profile` de `notify_stalled_china_units()`; cambiarla es una
  migración que redefine esa función y su test de cuerpos (`china-stale-bodies.test.ts`).
