# Auditoría de coherencia: ¿`/configuracion/flujos` es la única fuente?

Auditoría **sin cambios de código**. Pregunta: si hoy `/configuracion/flujos` es la
única fuente —cada pantalla obedece lo configurado y cada persona actúa según su
rol— y dónde no lo es. Hecha sobre `main` en `b9325cc3`, el 2026-10-04.

**Respuesta corta.** Lo configurado se hace cumplir **al entrar a una fase y por la
RPC de cambio de fase**, en los tres flujos, y eso funciona. No es la única fuente
por cuatro razones, en orden de gravedad:

1. **En USA la fase se puede escribir sin pasar por la RPC** (`UPDATE` directo de
   `vehicles.current_state_id` por la API): sin grafo, sin roles, sin requisitos,
   sin esperas y sin historial. Lo puede hacer dueño, admin y **el asesor que creó
   el vehículo**. China y Repuestos lo tienen cerrado (H1).
2. **Un requisito es una puerta de entrada, no una condición de permanencia**: el
   dato o el documento se puede vaciar después, y agregar un requisito no mira a
   quien ya está adentro. Es una decisión escrita en el cuerpo de las tres RPC,
   pero contradice «nadie puede estar en ella sin esos datos» (H2, H3). **H2 se
   cerró el 2026-10-04** (`20261004180000`: lo que la fase actual pide de forma
   bloqueante no se puede vaciar desde la propia entidad); **H3 se cerró el
   2026-10-05** (`20261005100000`: quiénes están «fuera de regla» se ve en el
   inspector de la fase y en la ficha).
3. **Embarques y declaraciones son una segunda fuente** de naviera, puertos,
   llegada y nacionalización que no lee la configuración ni escribe donde la
   configuración mira (H4–H8). **H4–H7 se cerraron el 2026-10-05** (paso de
   Embarques, `20261005140000`: `/logistica/embarques` es una vista sobre
   `vehicle_transport` agrupada por la referencia de embarque, y `shipments` y
   `shipment_vehicles` quedaron congeladas); **H8** —la declaración— **se cerró el 2026-10-05**
   (paso de Nacionalización, `20261005160000`: la declaración sigue siendo entidad, atada a las fases por
   una ventana y a los requisitos por dos claves de dato).
4. **Meter algo en un contenedor no mira la fase en ningún flujo**: el contenedor
   es texto libre (H9). **H9 se cerró el 2026-10-05** (`20261005120000`: un
   interruptor por fase dice en qué fases se puede asignar un contenedor, en los
   tres flujos); el **embarque** —H4— se cerró en el paso de Embarques (2026-10-05):
   meter un vehículo en un embarque es cargar su referencia, que la misma marca gobierna.

## Cómo se hizo

- **Lectura** del código y de los documentos de diseño (anclajes al pie de cada
  hallazgo, como `archivo:línea`).
- **Sondas** contra la base local (`supabase_db_ip`, 129 migraciones aplicadas de
  129, la última `20261004160000`): SQL dentro de `BEGIN … ROLLBACK`, cada
  sentencia ejecutada como `authenticated` con los claims del actor
  (`set local role authenticated` + `request.jwt.claims`, igual que
  `scripts/rbac-smoke.sql:1570-1571`). El arnés y los fixtures están en el
  [anexo](#anexo-el-arnés-de-las-sondas). **Nada quedó escrito**: al terminar, la
  base tenía las mismas cuentas que antes (0 fases de China, 0 de Repuestos, 3
  roles, 7 embarques, 6 declaraciones, 27 filas de `vehicle_transport`, 15
  requisitos de USA, 0 filas de historial con la nota de la sonda).
- **En local China y Repuestos no tienen fases**: cada sonda las creó adentro de
  su transacción, con las RPC de configuración (`create_china_unit_state`,
  `add_china_unit_state_transition`, `create_part_state`, …) llamadas como el
  dueño.
- **La base de ensayo con el volcado de producción no está disponible**: no hay
  contenedor `supabase_db_ip-ensayo` (`docker ps -a`) ni carpeta `~/ensayo-ip`
  (`docs/despliegue-repuestos.md` §2A). Los conteos de embarques y declaraciones
  de §2 son **del seed local**, no de producción.
- Un resultado `PASA` es que la base aceptó la sentencia; `RECHAZA <sqlstate>` es
  que la rechazó, con el mensaje textual. `filas=0` en un `UPDATE` es la RLS
  escondiendo la fila: no se tocó nada.

**Límite de la auditoría.** Las sondas miden la base, que es el candado. No se
levantó la app ni se corrió la suite e2e: lo que dice «en la UI» sale de leer los
componentes. La perspectiva simulada no es un límite de seguridad
(`src/features/logistica/README.md`, «Permisos × perspectiva») y no se midió.

---

## 1. Escenarios

### Tabla de veredictos

| Escenario                                                              | USA         | China       | Repuestos   |
| ---------------------------------------------------------------------- | ----------- | ----------- | ----------- |
| **a.** Una fase exige naviera y puertos, y nadie está en ella sin eso  | **parcial** | **parcial** | **parcial** |
| **b.** No se mete en un embarque o contenedor que no es de su fase     | **sí**      | **sí**      | **sí**      |
| **c.** La nacionalización atada a su fase                              | **parcial** | **parcial** | no aplica   |
| **d.** Un flujo no avanza mientras el otro (o chapería) no termina     | **parcial** | **parcial** | **parcial** |
| **f.** Cada rol ve y hace lo que la base dice, y la pantalla lo cuenta | **parcial** | **sí**      | **sí**      |

El escenario **e** («a–d en China») es la columna China.

Qué significa cada «parcial», en una línea:

- **a.** _Entrar_ sin los datos se rechaza en los tres flujos. _Estar_ sin ellos
  no: se vacían después, y quien ya estaba adentro al agregar el requisito sigue
  adentro. En USA, además, se entra sin pasar por la regla (H1).
- **b.** _Desde H9 (2026-10-05)_ el **contenedor** —y la referencia de embarque,
  en USA y, desde el paso de Embarques, en China— sólo se pone, se cambia o se
  vacía en las fases que lo dejan, en los tres flujos. _Desde el paso de
  Embarques (2026-10-05)_ meter un vehículo en un **embarque** es cargar su
  referencia, que esa misma marca gobierna (H4), y `shipment_vehicles` ya no se
  escribe: por eso «sí». La tabla de abajo (§1.b) es lo medido el 2026-10-04.
- **c.** La nacionalización está atada **como fase con documentos** (DUI y
  MIC/DTA bloqueantes). La **declaración** y el **pago de tributos** no están
  atados a nada. China no tiene declaración: sólo fase y documento.
- **d.** Las esperas frenan en los dos sentidos por la RPC. Se apagan cerrando el
  proyecto o pasando los repuestos a stock, no miran lo que se agrega después, y
  en USA se saltan por la escritura directa.
- **f.** El bloque «Flujos» coincide con la base en todo lo que dice. No dice
  nada de transporte, embarques ni declaraciones, y para el asesor promete menos
  de lo que la base le deja hacer por la API (H1).

### 1.0 Cómo se configura (pasos en la UI)

Rótulos copiados de los componentes; la ruta de cada uno va entre paréntesis
(todas bajo `src/features/`). `/configuracion/flujos` tiene una pestaña por flujo
—«USA», «China», «Repuestos» (`?flujo=usa|china|repuestos`)— y tres vistas: «El
camino», «Lista» e «Historial de cambios». Se elige una fase con un clic en su
tarjeta y se abre el inspector, que arriba dice cuántos hay adentro («**N
vehículos están acá ahora.** Lo que cambies los afecta.»,
`configuracion/components/flujos/flow-inspector.tsx:220-240`).

**Que una fase pida naviera y puertos (a).**

1. Pestaña del flujo → clic en la fase → sección **«Qué pide para entrar»** →
   enlace **«Agregar»**.
2. En «Tipo de requisito» elegir **«Dato»** y, en el selector, **«Naviera»**;
   botón **«Agregar»**. Repetir con **«Puerto de origen»** y **«Puerto de
   destino»** (las opciones salen de `configuracion/lib/flow-fields.ts`).
3. **Cada requisito entra como «solo avisa»**: el formulario lo dice («Entra como
   **solo avisa**. Para que bloquee la entrada a la fase hay que marcarlo después,
   a propósito»). En la tarjeta de cada uno, **«Hacer que bloquee»** → confirmar
   con **«Sí, que bloquee»**. El diálogo avisa: «Los que ya están adentro no se
   tocan, pero los que vienen atrás se frenan hasta que alguien lo cargue», y la
   tarjeta queda diciendo «Hoy hay N adentro.»
   (`state-requirements-section.tsx:502-506,715`; `flujos-screen.tsx:446-460`).

El dato se carga en otra pantalla, por entidad, y **ninguna de las tres mira la
fase**:

| Flujo     | Dónde                                                                                           | Rótulos                                                                                            | Clave                       |
| --------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------- |
| USA       | `/vehiculos/usa/[id]` y `/logistica/vehiculo/[id]`, tarjeta **«Transporte»**                    | «Completar transporte» o «Editar» → modal «Transporte del vehículo» → «Guardar»                    | `logistics.transport.write` |
| China     | `/china/unidades/[id]`, tarjeta **«Transporte»**; o `/china/contenedores` → «Editar transporte» | modal «Transporte de la unidad» → «Guardar»; en la hoja, «Transporte del contenedor …»             | `china.unit.write`          |
| Repuestos | `/repuestos/proyectos/[id]`, drawer del repuesto, grupo **«Transporte»**                        | cada campo guarda al salir; el interruptor **«Viaja con el vehículo»** lo hace heredar seis campos | `parts.project.write`       |

**Que la oferta de puertos y navieras sea la del flujo.** Panel **«Ajustes del
flujo»** (siempre visible, arriba de «Revisar») → bloque **«Transporte»** →
**«Editar la oferta»** → modal «Oferta de transporte»: columnas «Puertos de
origen», «Puertos de destino» y «Navieras», y, entre USA y Repuestos, «De quién es
la oferta» («Propia de …» / «Usar la oferta de …») → **«Guardar»**. Una lista
vacía muestra «Sin restricción: se ofrece todo lo disponible.»

**Embarque o contenedor por fase (b).** **No se configura en ninguna pantalla**:
no existe el control. Lo único configurable es lo inverso, pedir «Contenedor» como
dato para entrar a una fase (los pasos de arriba).

**La nacionalización (c).** En la fase de nacionalización: «Qué pide para entrar»
→ «Agregar» → **«Documento»** → el tipo («DUI», «MIC/DTA») → «Agregar» → «Hacer
que bloquee». El tipo de documento tiene que existir antes («Catálogo de
documentos», en la barra de la pantalla). **No hay** un dato «Tiene declaración»
ni «Tributos pagados» para elegir. La declaración se carga aparte, en la ruta
directa `/logistica/declaraciones`, que no tiene entrada.

**Que un flujo espere a otro (d).** En la fase que tiene que esperar: «Qué pide
para entrar» → «Agregar» → **«Espera»** («Espera a otro flujo») → elegir la fase
en el selector (cada opción dice su flujo: «Instalado (Repuestos)») → «Agregar» →
«Hacer que bloquee». Desde USA y China se ofrecen fases de Repuestos; desde
Repuestos, de USA y de China. Las esperas en los dos sentidos se ven en «Ajustes
del flujo» → **«Conexiones»** («Este flujo espera a…», «Esperan a este flujo…»),
junto con **«Fase de llegada del vehículo»** (o «de la unidad»). «Llegó el
vehículo», en Repuestos, no es una «Espera»: es una opción de «Dato». El orden de
chapería se arma con las transiciones: sección «De dónde llega y hacia dónde va»
→ «Añadir salida».

**Quién mueve hasta una fase (f).** En el inspector, **«Quién puede mover un
vehículo hasta acá»** (USA: «Regla de la fase» → «Editar» → «Los asesores pueden…»
y «Roles adicionales» → «Guardar regla de la fase»; y por cada entrada, «Desde
{fase}» → «Guardar regla de la transición») o **«Quién puede mover una unidad /
un repuesto hasta acá»** (China y Repuestos: «Roles que pueden mover»). Las claves
se otorgan en `/configuracion/roles`, cuyo bloque **«Flujos»** resume «Ver»,
«Configurar» y «Mover» por flujo.

**Mover.** USA: «Cambiar estado» en las fichas, «Avanzar» en la Bandeja, el botón
con el nombre de la fase siguiente en La cadena, «Avanzar a …» en el paso guiado,
y «Avanzar en lote» en embarques y declaraciones. China y Repuestos: desde su
hoja y su ficha, y **«Marcar llegó»** en `/china/contenedores` y
`/repuestos/contenedores`, que pide «Pasan a la fase \*» —ofrece **todas** las
fases activas, sin ninguna preelegida ni filtrada por el grafo— y «Confirmar
llegada»; la RPC valida unidad por unidad y devuelve el motivo de cada rechazo
(`china/actions/container-actions.ts:78`,
`repuestos/actions/container-actions.ts:64`).

**Una diferencia entre la pantalla y la sonda.** La pantalla siempre crea el
requisito como «solo avisa» y pide un segundo paso para que bloquee; las sondas
llamaron a la RPC con `p_is_blocking = true` de entrada, que la base acepta. El
resultado medido es el mismo que deja la pantalla después del paso 3.

### 1.a Una fase exige naviera y puertos

**Qué hace cumplir la regla.** Un requisito `kind = 'field'` en la tabla de
requisitos del flujo, que la RPC de cambio de fase evalúa **sólo al entrar** al
destino. El comentario del cuerpo vigente lo dice: «Sólo al ENTRAR a la fase
destino — rechazar un documento o vaciar un dato después no hace retroceder a
nadie, igual que siempre» (`change_vehicle_state`, foto de `test/sql-parity`; las
gemelas dicen «sólo al ENTRAR a la fase»).

| Flujo     | Claves de dato                                                                                | Dónde se evalúan                                           |
| --------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| USA       | `transport.carrier`, `transport.origin_port`, `transport.destination_port`                    | `_vehicle_field_is_set` → `vehicle_transport`              |
| China     | `unit.carrier`, `unit.origin_port`, `unit.destination_port`                                   | `_china_unit_field_is_set` → `china_unit_transport`        |
| Repuestos | `item.carrier`, `item.origin_port`, `item.destination_port` (y `item.container_number`, etc.) | `_part_item_field_is_set` → la vista `part_item_transport` |

**Sonda USA** (fase «Embarcado (naviera)»; se quitó su requisito de documento
sembrado para aislar el mensaje):

| #   | Camino                                                                                   | Actor  | Resultado                                                                                                            |
| --- | ---------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------- |
| a1  | Configurar: `add_state_requirement` × 3 (con un vehículo ya adentro)                     | dueño  | PASA. La RPC no devuelve cuántos quedan fuera de regla (la pantalla dice «Hoy hay N adentro», §1.0)                  |
| a2  | RPC `change_vehicle_state`, sin transporte                                               | dueño  | RECHAZA `P0001` «Faltan datos obligatorios para "Embarcado (naviera)": Naviera, Puerto de destino, Puerto de origen» |
| a3  | Otra pantalla que «tiene» el dato: meterlo en un **embarque** con naviera y puertos      | dueño  | PASA el alta, y `vehicle_transport` sigue vacío (0 filas)                                                            |
| a3  | RPC otra vez, ahora en ese embarque                                                      | dueño  | RECHAZA igual: el embarque no es el dato que el requisito mira                                                       |
| a4  | **API directa**: `UPDATE vehicles SET current_state_id`                                  | admin  | **PASA.** Queda en «Embarcado (naviera)» sin transporte y con **0 filas de historial**                               |
| a4  | API directa, el **asesor que creó** el vehículo                                          | asesor | **PASA.** La misma arista por la RPC: RECHAZA «Tu rol no tiene permiso para esta transición»                         |
| a4  | API directa, el mismo asesor a «Entregado» (final, sin arista, lista `{owner}`)          | asesor | **PASA**                                                                                                             |
| a4  | API directa, asesor sobre un vehículo ajeno                                              | asesor | `filas=0` (la RLS de `vehicles` no se lo deja tocar)                                                                 |
| x1  | API directa: un asesor **crea** un vehículo que nace en «En nacionalización»             | asesor | **PASA**                                                                                                             |
| a5  | Camino correcto: cargar el transporte y mover por la RPC                                 | dueño  | PASA                                                                                                                 |
| a5  | **Borrar después**: `UPDATE vehicle_transport` a `NULL` (lo que hace «Editar» en blanco) | dueño  | PASA. El vehículo sigue en «Embarcado (naviera)»                                                                     |
| a5  | Borrar después: `DELETE` de la fila de transporte, y avanzar a «Arribado»                | dueño  | PASA las dos                                                                                                         |
| a6  | **Requisito con entidades adentro**: el vehículo que ya estaba                           | —      | Sigue en la fase, y después avanza a «Arribado» sin haber tenido nunca naviera ni puertos                            |

Los otros caminos de «otra pantalla que escribe lo mismo» —«Avanzar» de la
Bandeja y de La cadena, `StateChanger` de las fichas, el lote de embarques y el de
declaraciones— terminan todos en `change_vehicle_state`
(`logistica/actions/actions.ts`, `shipments-actions.ts:454`,
`customs-actions.ts:590`) y reciben el rechazo de a2. El preview del lote además
lee requisitos de documento, de dato y esperas
(`logistica/queries/bulk-transition.ts:165-175,260`), así que anticipa el mismo
motivo.

**Sonda China** (fases creadas en la sonda: Producción → Embarcado →
Nacionalización → Entregado):

| #   | Camino                                                                                                        | Resultado                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| ea1 | Configurar: `add_china_unit_state_requirement` × 3 (con una unidad ya adentro)                                | PASA                                                                                                       |
| ea2 | RPC `change_china_unit_state`, sin transporte                                                                 | RECHAZA `P0001` «Faltan datos obligatorios para "Embarcado": Naviera, Puerto de destino, Puerto de origen» |
| ea3 | **API directa**: `UPDATE china_units SET current_state_id` (dueño)                                            | RECHAZA `42501` «permission denied for table china_units»                                                  |
| ea3 | El lote `change_china_units_state`                                                                            | Devuelve `ok = false` con el mismo motivo por unidad                                                       |
| ea4 | Cargar transporte y mover                                                                                     | PASA                                                                                                       |
| ea5 | **Borrar después** desde la ficha: `UPDATE china_unit_transport` a `NULL`                                     | PASA                                                                                                       |
| ea5 | Borrar después desde la hoja de contenedores: `set_china_container_transport` con `destination_port_id: null` | PASA. La unidad queda en «Embarcado» con naviera, origen y destino en `NULL`                               |
| ea6 | La unidad que ya estaba adentro avanza a «Nacionalización»                                                    | PASA                                                                                                       |

**Sonda Repuestos** (Pedido → En tránsito marítimo → Instalado):

| #   | Camino                                                                                     | Resultado                                                                                               |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| ra1 | Configurar: `add_part_state_requirement` × 4 (naviera, puertos, contenedor)                | PASA                                                                                                    |
| ra2 | RPC `change_part_item_state`, repuesto con transporte propio vacío                         | RECHAZA `P0001` «Faltan datos obligatorios …: Contenedor, Naviera, Puerto de destino, Puerto de origen» |
| ra3 | **API directa**: `UPDATE part_items SET current_state_id`                                  | RECHAZA `42501` «permission denied for table part_items»                                                |
| ra3 | API directa: `INSERT` de un repuesto que nace en una fase no inicial                       | RECHAZA `42501` (la política de `INSERT` exige fase inicial y activa)                                   |
| ra4 | Repuesto que **viaja con el vehículo**, vehículo sin transporte                            | RECHAZA: faltan naviera y puertos (los del vehículo)                                                    |
| ra4 | Se carga el transporte **del vehículo** (otra pantalla, otra clave) y se mueve el repuesto | PASA                                                                                                    |
| ra5 | **Borrar después**: se borra el transporte del vehículo (`logistics.transport.write`)      | PASA. El repuesto sigue en «En tránsito marítimo» con transporte `missing`                              |
| ra6 | El repuesto que ya estaba adentro avanza a «Instalado»                                     | PASA                                                                                                    |

**Lectura.** La entrada está cerrada en los tres flujos; la permanencia, en
ninguno. _(Actualización del 2026-10-04: H2 cerró la permanencia —ver «Sobre H2» en §4—;
a5, ea5, ra5 y x2 de arriba son lo medido el día de la auditoría.)_ La diferencia es H1: en China y Repuestos `authenticated` no tiene
`UPDATE` sobre `current_state_id` (decisión documentada, `docs/DECISIONES.md:7277`
y `docs/flujos-por-origen.md:1733`); en USA sí, porque `vehicles` conserva el
`GRANT ALL` del volcado (`20260907123007_remote_schema.sql:17345`) y su política
de `UPDATE` no distingue columnas (`:15703`).

### 1.b Embarque o contenedor que no corresponde a la fase

**No había regla en el servidor en ningún flujo** (la tabla de abajo es lo medido
el 2026-10-04). **Desde el 2026-10-05, para el contenedor sí** (H9, `20261005120000`;
sección F38 de `pnpm verify:leaks`): b3, eb1 y rb1 ahora **rechazan** poner, cambiar
y vaciar el contenedor fuera de las fases que lo dejan, y pasan dentro. **Y para el
embarque también, el mismo día** (paso de Embarques, `20261005140000`; sección F39):
b1 es ahora poner la referencia de embarque, que la marca gobierna (con la marca
encendida, como nace, pasa; apagada, se rechaza nombrando el vehículo y la fase); b2
—escribir `shipment_vehicles` por la API— **rechaza** (`42501`, la tabla está
congelada); y b4 desaparece: la naviera del embarque **es** la del transporte de cada
vehículo, no hay otra. eb3 (el mismo número en un vehículo
USA y en una unidad China) tampoco cambia: el dueño decidió una ventana por fase, no
un registro único de contenedores, y cada flujo sigue agrupando por su propio texto.

| #   | Camino                                                                                                      | Resultado                                    |
| --- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| b1  | USA: un vehículo «En subasta» (ni siquiera ganado) entra a un embarque `planned`                            | PASA                                         |
| b1  | USA: un vehículo «Entregado» (final) entra a un embarque `planned`                                          | PASA                                         |
| b2  | USA, API directa: un vehículo entra a un embarque `in_transit` (la action lo rechaza, la base no)           | PASA                                         |
| b3  | USA: contenedor y naviera en `vehicle_transport` de un vehículo «En subasta»; contenedor en uno «Entregado» | PASA las dos                                 |
| b4  | USA: la naviera del embarque de un vehículo y la de su transporte, distintas                                | Conviven: nada las compara                   |
| eb1 | China: contenedor para una unidad «Producción» y para una «Entregado»                                       | PASA las dos                                 |
| eb3 | Un vehículo USA y una unidad China con el mismo número de contenedor                                        | PASA: el contenedor es texto libre por flujo |
| rb1 | Repuestos: contenedor en un repuesto «Pedido» y en uno «Instalado»                                          | PASA las dos                                 |

Qué hay en su lugar:

- **Embarques**: el único filtro por fase es el **buscador** del drawer de
  asignación (`logistics-vehicle-search.client.ts:25-27`: `is_logistics_phase`,
  activa y no final). `addVehicleToShipment` sólo lee `shipments.status`
  (`shipments-actions.ts:195-204`); la tabla puente sólo pide
  `logistics.shipment.write` y tiene un índice único de «un embarque activo por
  vehículo». Ni siquiera el `status` del embarque está en la base (b2).
- **«Marcar llegó»** de las dos hojas de contenedores ofrecía como destino todas
  las fases activas, no las que el grafo permite desde cada entidad; el filtro
  real lo pone la RPC, unidad por unidad (§1.0). _Corregido en H9: ahora ofrece sólo
  las fases a las que el grafo deja ir desde las de las entidades que se marcan; la
  RPC sigue validando una por una._
- **Contenedores** (`/china/contenedores`, `/repuestos/contenedores`): son vistas
  que **agrupan por el texto** del contenedor (`china_container_groups`,
  `part_container_groups`). La fase entra como filtro de la hoja (qué fases se
  muestran), no como condición para pertenecer. `set_china_container_transport`
  deja afuera a las unidades en fase final (`not s.is_final`), que es la única
  mención de fase en una escritura de transporte.
- **`upsertVehicleTransport`** escribía en cualquier fase
  (`vehicle-transport-actions.ts:55-87`): la RLS pide sólo
  `logistics.transport.write`. _Cerrado en H9 para el contenedor y la referencia:
  el trigger de `vehicle_transport` los mira; la naviera, los puertos y las fechas
  siguen sin fase._

Para que «no corresponde a su fase» sea una regla, hoy falta dónde **decirla**:
ningún flujo tiene, por fase, un dato «acá se puede asignar contenedor» o «acá se
puede estar en un embarque». Lo más cercano es el requisito inverso («para entrar
a esta fase hace falta contenedor»), que es el escenario a.

### 1.c La nacionalización atada a su fase

En USA hay **dos cosas distintas** con ese nombre, y sólo una está atada:

- **La fase** «En nacionalización (aduana Bolivia)», con requisitos de documento
  sembrados: DUI y MIC/DTA bloqueantes, comprobante de tributos sólo aviso (sonda
  c0). Esto sí es configuración y sí frena.
- **La declaración** (`customs_declarations` y su tabla puente), con número de
  DUI, canal de aforo, plazo y —derivado— el pago de tributos. No aparece en
  ninguna fase, requisito ni clave de dato: el catálogo de datos de USA no tiene
  ninguna clave de aduana (c0: 0 claves que nombren DUI, declaración o tributos).

| #   | Camino                                                                                    | Resultado                                                              |
| --- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| c1  | Un vehículo «En subasta» entra a una declaración                                          | PASA                                                                   |
| c2  | Vehículo **con** declaración y número de DUI, **sin** documentos → «En nacionalización»   | RECHAZA «Faltan documentos obligatorios …: DUI, MIC/DTA»               |
| c3  | Vehículo **sin** declaración, **con** los dos documentos aprobados → «En nacionalización» | PASA                                                                   |
| x2  | Borrar después: los documentos pasan a «rechazado», o se borran                           | PASA. El vehículo sigue en la fase con 0 documentos                    |
| c4  | Ese vehículo, sin DUI, sin declaración y sin tributos pagados → «RUAT en trámite»         | PASA                                                                   |
| x1  | API directa: un vehículo nace en «En nacionalización»                                     | PASA (H1)                                                              |
| ec1 | China: una unidad en una declaración                                                      | RECHAZA `23503`: la FK apunta a `vehicles`                             |
| ec3 | China: fase con un tipo de documento «DUI» propio como requisito, sin el documento        | RECHAZA «Faltan documentos obligatorios para "Entregado": DUI (sonda)» |

**Lectura.** Cargar la DUI en la pantalla de declaraciones no acerca al vehículo
a la fase (c2), y entrar a la fase no exige declaración (c3). Tampoco hay regla
de salida: se pasa a «RUAT en trámite» sin tributos pagados (c4), porque
«pagada» sólo existe en `logistics_customs_tax_status()` y nadie la consulta al
mover. `addVehicleToCustomsDeclaration` mira el canal de aforo, no la fase
(`customs-actions.ts:205-215`).

**Cerrado el 2026-10-05** (paso de Nacionalización, H8): c1 **ahora rechaza** con la ventana de la
fase apagada; c2, c3 y c4 **ahora rechazan** cuando la fase pide «Tiene DUI» o «Tributos pagados» (claves
de dato nuevas que evalúa el mismo motor); y vaciar el número, sacar el vehículo o anular el pago
estando en esa fase se rechaza (sección F40 de `pnpm verify:leaks`). x2 —los documentos— ya lo cerró H2.

En China la nacionalización es **sólo** fase y documento (catálogo propio de
tipos, C5). Está fuera de alcance por diseño (`docs/flujos-por-origen.md` §13:
«aduana (DUI) de una unidad China: todas sus tablas apuntan a `vehicles`»). En
Repuestos no hay nacionalización: no aplica. _El paso de Nacionalización (2026-10-05) lo
confirmó por decisión del dueño: China sigue con fase + documento, y sus datos de DUI quedan fuera._

### 1.d Logística no avanza mientras chapería o repuestos no terminan, y al revés

**Chapería** es una fase del propio flujo USA: la ata **el grafo**. En el seed la
única arista hacia «En tránsito terrestre a Bolivia» sale de «Chapería finalizada
/ control de calidad» (sonda d0), y saltarla por la RPC da «Transición no
permitida entre esos estados». Es configuración (las transiciones se editan en la
pantalla) y se cumple, con la salvedad de H1.

**Repuestos** se ata con **esperas** (`kind = 'wait'`), en los dos sentidos:

| #   | Camino                                                                                                              | Resultado                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| d1  | Configurar: USA «Chapería finalizada» espera a Repuestos «Instalado» (`add_vehicle_state_wait`)                     | PASA                                                                                      |
| d1  | Configurar: Repuestos «En taller» espera a USA «En chapería (Chile)» (`add_part_state_wait`)                        | PASA                                                                                      |
| d2  | Repuesto → «En taller» con el vehículo en «Arribado»                                                                | RECHAZA «Faltan esperas obligatorias para "En taller": Vehículo en «En chapería (Chile)»» |
| d2  | El vehículo llega a chapería; el repuesto → «En taller»                                                             | PASA                                                                                      |
| d3  | Vehículo → «Chapería finalizada» con 0 de 2 repuestos instalados                                                    | RECHAZA «Faltan esperas obligatorias …: Repuestos en «Instalado» (llegaron 0 de 2)»       |
| d3  | Lo que ve la pantalla (`vehicle_waits`)                                                                             | La misma cuenta: `total 2, arrived 0, pending 2`, bloqueante                              |
| d4  | **API directa**: `UPDATE vehicles SET current_state_id` con la espera sin cumplir                                   | **PASA** (H1)                                                                             |
| d5  | **Atajo**: cerrar el proyecto (`closed_at`) con los dos repuestos pendientes, y mover                               | PASA las dos: con el proyecto cerrado la espera «no aplica»                               |
| d6  | Atajo: pasar los dos repuestos a sobrante/stock, y mover                                                            | PASA las dos                                                                              |
| d7  | Agregar un repuesto nuevo con el vehículo ya en «Chapería finalizada»; seguir avanzando                             | PASA las dos: la espera se evaluó al entrar                                               |
| ed1 | China «Nacionalización» espera a Repuestos «Instalado»; Repuestos «En tránsito marítimo» espera a China «Embarcado» | PASA las dos                                                                              |
| ed2 | Repuesto de la unidad → «En tránsito marítimo» con la unidad en «Producción»                                        | RECHAZA «Faltan esperas obligatorias …: Vehículo en «Embarcado»»                          |
| ed3 | Unidad → «Nacionalización» con 0 de 1 repuestos instalados                                                          | RECHAZA «… Repuestos en «Instalado» (llegaron 0 de 1)»                                    |
| ed4 | Atajo: cerrar el proyecto de la unidad, y mover                                                                     | PASA las dos                                                                              |
| ed5 | Una espera de China a una fase de USA (no hay vínculo)                                                              | RECHAZA `23503` «La fase … del flujo Repuestos no existe.»                                |

**Lectura.** La regla funciona por la RPC y la pantalla muestra la misma cuenta
que el motor. Los tres atajos (d5, d6, d7) **son diseño escrito**
(`docs/flujos-por-origen.md` §3.3 «Cuándo una espera no aplica» y §3.4), no
errores; se listan porque son la respuesta a «qué pasa al intentar saltárselo»:
quien tiene `parts.project.write` destraba un vehículo cerrando el proyecto, sin
tener ninguna clave de logística y sin que el vehículo lo registre (H10). «No
avanza mientras no terminan» vale para el momento de entrar; no hay nada que
devuelva al vehículo si después aparece un repuesto pendiente.

**Cerrado el 2026-10-05** (H10): d5, d6, d7 y ed4 **siguen pasando** —es diseño y ninguna espera cambió de
veredicto—, pero ya no sin decirlo: cerrar el proyecto o pasar a stock el repuesto que faltaba deja una fila en
la bitácora de la entidad (quién, la causa y cuántos repuestos quedaron sin llegar), Repuestos pide confirmar
antes de actuar listando a quién destraba, y el panel de esperas de la ficha explica por qué «no aplica» y avisa
de un repuesto pendiente que apareció con la entidad ya dentro de la fase (d7). Sondas nuevas en
`test/sql-parity/parts-wait-lift-probe.ts`; F41 de `verify:leaks`.

Lo que la base no impide y sólo avisa «Revisar»: dos esperas cruzadas que se
traban entre sí (§3.7).

### 1.f Qué ve y qué puede hacer cada rol

> **Desde el 2026-10-05 (H11, cerrado) la sección Logística entra por clave** (`logistics.section.read`), no por rol;
> las filas «Logística» y «Embarques y declaraciones» de la primera tabla y la nota del bloque «Flujos» son la foto del
> 2026-10-04. Ver «Sobre H11» en §4.

Actores: dueño, admin, asesor y un rol adicional creado en la sonda por el dueño
con las RPC de `/configuracion/roles` (`rbac_create_role` + `rbac_grant_role`):
**«Encargado de logística (sonda)»**, otorgado a un asesor, con
`logistics.state.transition.any`, `logistics.transport.write`,
`logistics.shipment.write`, `china.unit.read`, `china.unit.advance` y
`parts.project.read`. Su `profiles.role` sigue siendo `advisor`.

**Secciones y menú** (leído de `src/lib/layout/nav.ts` y de los layouts; no es
sonda):

| Sección / ítem                   | Regla                                                         | Dueño | Admin | Asesor | Asesor + rol adicional |
| -------------------------------- | ------------------------------------------------------------- | ----- | ----- | ------ | ---------------------- |
| «Logística» (`/logistica`, toda) | por **rol**: `(logistica)/layout.tsx:68-72`, `nav.ts` `roles` | sí    | sí    | no     | **no**                 |
| «China» (`/china`)               | por clave `china.unit.read`                                   | sí    | sí    | no     | sí                     |
| «Repuestos» (`/repuestos`)       | por clave `parts.project.read`                                | sí    | sí    | no     | sí                     |
| «Configuración»                  | por rol                                                       | sí    | sí    | no     | no                     |
| Embarques y declaraciones        | sin ítem para nadie; ruta directa dentro de `(logistica)`     | URL   | URL   | no     | **no**                 |

**Sonda** (cada celda es lo que contestó la base):

| Qué                                                  | Dueño | Admin | Asesor                    | Asesor + rol adicional                     |
| ---------------------------------------------------- | ----- | ----- | ------------------------- | ------------------------------------------ |
| Ver `vehicle_transport` (27 filas)                   | 27    | 27    | 2 (los suyos)             | 2 (no tiene `read.all`)                    |
| Ver `shipments` (7)                                  | 7     | 7     | 2                         | 2                                          |
| Ver `customs_declarations` (6)                       | 6     | 6     | 2                         | 1                                          |
| Ver unidades China / repuestos                       | sí    | sí    | 0 / 0                     | sí / sí                                    |
| Configurar USA, China, Repuestos (agregar requisito) | sí    | sí    | `42501` × 3               | `42501` × 3                                |
| Leer la oferta de transporte de USA                  | sí    | sí    | `42501`                   | sí (`logistics.transport.write`)           |
| Mover USA por RPC, arista `{owner,admin}`            | sí    | sí    | «Tu rol no tiene permiso» | **sí** (la clave)                          |
| Mover USA por RPC, arista con `advisor`              | sí    | sí    | sí                        | sí                                         |
| Mover USA por **API directa**, vehículo ajeno        | sí    | sí    | `filas=0`                 | `filas=0`                                  |
| Mover USA por **API directa**, vehículo que creó     | sí    | sí    | **sí** (a4)               | sí por la misma política (no sondeado)     |
| Mover China                                          | sí    | sí    | `42501`                   | sí                                         |
| Mover Repuestos                                      | sí    | sí    | `42501`                   | `42501` (no tiene la clave)                |
| Transporte USA (`vehicle_transport`)                 | sí    | sí    | `42501`                   | sí                                         |
| Transporte China (`china_unit_transport`)            | sí    | sí    | `42501`                   | `42501` (no tiene `china.unit.write`)      |
| Contenedor de un repuesto                            | sí    | sí    | `filas=0`                 | `filas=0` (no tiene `parts.project.write`) |
| Embarques: crear / meter un vehículo                 | sí    | sí    | `42501`                   | **sí / sí**                                |
| Embarques: editar uno existente                      | sí    | sí    | `filas=0`                 | `filas=0` (no lo ve)                       |
| Declaraciones: crear / meter un vehículo             | sí    | sí    | `42501`                   | `42501`                                    |

**El bloque «Flujos» de `/configuracion/roles` contra la base.** Leído de
`describeRoleInFlows` (`src/features/configuracion/lib/role-flows.ts:530-594`) y
de `roles/role-flows-block.tsx`.
Para el rol de la sonda dice:

|           | Ver              | Configurar | Mover                    | ¿Coincide con la sonda? |
| --------- | ---------------- | ---------- | ------------------------ | ----------------------- |
| USA       | «Sólo los suyos» | «No»       | «Siempre (por la clave)» | sí, por la RPC          |
| China     | «Sí»             | «No»       | «Todas las fases»        | sí                      |
| Repuestos | «Sí»             | «No»       | «Falta la clave»         | sí                      |

Y la nota: «La sección Logística: sólo dueño y admin (por rol). Este rol no
entra.» — cierto.

**Hallazgos de f** (lo que el bloque dice distinto, o no dice):

1. **Para el asesor, «Mover» en USA dice «Hasta N de 24 fases»; la base le deja
   escribir cualquier fase de los vehículos que creó** (H1). El bloque espeja la
   RPC, no la política de la tabla.
2. **El bloque no tiene columna de transporte, de embarques ni de
   declaraciones.** Esas claves (`logistics.transport.write`,
   `logistics.shipment.write`, `logistics.customs.write`) sólo aparecen como
   interruptores en la matriz de abajo. No es una contradicción con la base; es
   que la pregunta «¿este rol puede editar el transporte o un embarque?» no se
   contesta donde se contestan las otras tres (H11).
3. **Una clave sin pantalla.** El rol adicional con `logistics.shipment.write`
   puede crear embarques y meterles vehículos por la API, pero no entra a
   `(logistica)` (por rol), que es donde están las únicas pantallas de embarques,
   y sin `logistics.read.all` ni siquiera ve el embarque que acaba de crear (su
   `UPDATE` da `filas=0`). La matriz se la ofrece como un interruptor más (H11).
4. **Dos claves con pantalla sólo a medias.** `logistics.state.transition.any` y
   `logistics.transport.write` sirven en `/vehiculos/usa/[id]`, pero la Bandeja,
   La cadena y `/logistica/vehiculo/[id]` siguen cerradas por rol. Es la decisión
   abierta #7 de `docs/flujos-por-origen.md` §14, respondida «no se abre»: se
   anota como consecuencia, no como error.

---

## 2. Pantallas ocultas de `/logistica`

### 2.1 Qué rutas son

`src/app/(logistica)/logistica/` tiene 18 `page.tsx`. Verificado archivo por
archivo:

| Ruta                                                                                     | Qué es                                                                                                                                                                |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/logistica`, `/cadena`, `/donde-esta`, `/archivos`, `/medicion`                         | los cinco destinos de la nav (`logistics-nav.ts:42-78`)                                                                                                               |
| `/archivos/carpetas`, `/archivos/vehiculo/[id]`, `/archivos/tipo/[id]`, `/vehiculo/[id]` | detalle, sin ítem de nav                                                                                                                                              |
| `/fase/[stateId]`                                                                        | 308 → `/logistica/cadena?fase=…` (`page.tsx:34`)                                                                                                                      |
| `/fase/[stateId]/embarque/[id]`                                                          | 308 → `/logistica/embarques/[id]` (`page.tsx:18`)                                                                                                                     |
| `/fase/[stateId]/dui/[id]`                                                               | 308 → `/logistica/declaraciones/[id]` (`page.tsx:14`)                                                                                                                 |
| `/panel`                                                                                 | 308 → `/logistica/medicion` (`page.tsx:24`)                                                                                                                           |
| `/nacionalizacion`                                                                       | 308 → `/logistica/declaraciones` (`page.tsx:30`)                                                                                                                      |
| **`/embarques`**, **`/embarques/[id]`**                                                  | **ocultas**: ruta directa, sin enlaces entrantes. _Desde el paso de Embarques: la hoja de grupos por referencia; `[id]` es un 308 al grupo (`/embarques/grupo?ref=`)_ |
| **`/declaraciones`**, **`/declaraciones/[id]`**                                          | **ocultas**: ruta directa, sin enlaces entrantes                                                                                                                      |

Las cuatro ocultas son las únicas pantallas vivas sin entrada. El resto son 308 o
detalle, como se esperaba. Dos de los 308 **aterrizan en una ruta oculta**: una
notificación o un marcador viejo todavía lleva a un embarque o a una DUI.

**Cuántos hay.** Producción: **no medido** (la base de ensayo no está). Seed
local, sólo como referencia de forma:

| Entidad       | Total | Activos                                                                               |
| ------------- | ----- | ------------------------------------------------------------------------------------- |
| Embarques     | 7     | 6 sin cerrar (2 `planned`, 2 `in_transit`, 2 `arrived`); 27 vehículos activos adentro |
| Declaraciones | 6     | 1 sin canal de aforo (todavía admite cambiar vehículos); 14 vehículos activos adentro |

En ese seed, los vehículos de embarques `in_transit` están repartidos entre
«Embarcado (naviera)» y «Entregado», y los de embarques `arrived` incluyen dos
todavía en «Embarcado (naviera)»: el `status` del embarque y la fase de sus
vehículos no se tocan en ningún sentido. Son datos sembrados, no evidencia de
uso; el número que importa es el de producción.

### 2.2 Qué leen y qué escriben

**Embarques — lista** (`embarques/page.tsx`)

- Lee: `shipments` paginado (`getShipmentsListData`), conteos por `status`,
  `contact_companies` **entero** (`getLogisticsCatalogs`, `catalogs.ts`) y
  `ports` con `is_available` (`getShipmentFormCatalogs`, `shipments.ts`).
- Escribe: `createShipment` (`shipments-actions.ts:75-97`) y `deleteShipments`
  (`:134-175`).

**Embarques — detalle** (`embarques/[id]/page.tsx`)

- Lee: el embarque y sus vehículos, las fases de la cadena
  (`getBoardPhaseStates`), el grafo y los requisitos bloqueantes para la columna
  «Nota» (`getShipmentVehiclesReadiness`), y un resumen de aduana por vehículo.
- Escribe: `updateShipment` (`:99-123`), `addVehicleToShipment` (`:183-221`),
  `removeVehicleFromShipment` (`:230-265`), `markShipmentArrived` (`:380-396`),
  `prorateShipmentFreight` (`:297-362`, N filas de `vehicle_expenses`), el
  documento común (N filas de `vehicle_documents`) y el lote de fase
  (`applyShipmentTransition`, `:426-472`, N llamadas a `change_vehicle_state`).

**Declaraciones — lista** (`declaraciones/page.tsx`)

- Lee: `customs_declarations` paginado, conteos por acción, el estado de pago
  (`logistics_customs_tax_status`), `contact_companies` entero.
- Escribe: `createCustomsDeclaration` (`customs-actions.ts:79-104`) y
  `deleteCustomsDeclarations` (`:143-181`).

**Declaraciones — detalle** (`declaraciones/[id]/page.tsx`)

- Lee: la declaración, sus vehículos, el estado de pago, fases y requisitos para
  la columna «Nota».
- Escribe: `updateCustomsDeclaration` (`:106-133`),
  `add/removeVehicleFromCustomsDeclaration` (`:193-276`),
  `allocateCustomsExpense` y `registerCustomsTaxPayment` (`:304-456`, gastos y
  comprobante por vehículo) y el lote de fase (`applyCustomsTransition`,
  `:562-608`).

### 2.3 Qué duplican de la configuración y dónde la contradicen

| De la configuración                                                              | Qué hace la pantalla oculta                                                                                                                                              | ¿Contradice?                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`vehicle_transport`** (naviera, puertos, salida, llegada estimada, referencia) | `shipments` guarda las mismas cinco cosas por grupo: `carrier_company_id`, `origin_port_id`, `destination_port_id`, `departure_at`, `eta`, `reference`                   | **Sí.** Son dos fuentes que no se hablan: el alta no llena el transporte (a3), la edición no lo actualiza (b5), y pueden decir cosas distintas (b4). RyF §3.1 lo acepta («no se sincroniza»), para una pantalla que sólo limpia |
| **La oferta de T1** (`flow_transport_options('usa')`)                            | El formulario ofrece **todos** los puertos disponibles y **todas** las empresas de contactos, no la categoría «Naviera» ni la oferta del flujo                           | **Sí.** Se puede elegir una naviera o un puerto que el flujo no ofrece                                                                                                                                                          |
| **Fases**                                                                        | El embarque tiene su propio riel (`planned → in_transit → arrived → closed`, `shipment-journey.ts`); la declaración, el suyo (`customs-journey.ts`). Ninguno es una fase | **Sí, en el nombre.** «Arribó» del embarque y la fase «Arribado a puerto Chile» son hechos independientes: `markShipmentArrived` no mueve a nadie (b6)                                                                          |
| **Fase para pertenecer**                                                         | El buscador filtra por `is_logistics_phase`; el servidor no mira la fase (b1, c1)                                                                                        | **Sí**, por omisión: no hay regla que contradecir, y se puede meter cualquier vehículo                                                                                                                                          |
| **Requisitos**                                                                   | Las dos columnas «Nota» y el preview del lote leen documento, dato y espera, bloqueantes, con el mismo evaluador que La cadena                                           | **No.** Es el lector mejor alineado de la sección                                                                                                                                                                               |
| **Requisito de nacionalización**                                                 | El número de DUI y el pago viven en la declaración; el requisito de la fase mira **documentos**                                                                          | **Sí.** Se cumple una sin la otra (c2, c3)                                                                                                                                                                                      |
| **Esperas**                                                                      | El lote las evalúa (`bulk-transition.ts:260`)                                                                                                                            | No                                                                                                                                                                                                                              |
| **Mover de fase**                                                                | El lote llama a `change_vehicle_state`                                                                                                                                   | No                                                                                                                                                                                                                              |
| **Claves**                                                                       | `logistics.shipment.write`, `logistics.customs.write` (RLS), pero la sección entra **por rol**                                                                           | **Sí** para un rol adicional: tiene la clave y no la pantalla (§1.f)                                                                                                                                                            |
| **Catálogos configurables**                                                      | El pago de tributos reconoce la categoría de gasto y el tipo de documento por **dos UUID fijos** (`tax-payment.ts:16-19`, y el mismo en `logistics_customs_tax_status`)  | **Sí.** Los dos catálogos se editan y se borran desde la pantalla; el cableado no se entera                                                                                                                                     |
| **Llegada estimada**                                                             | `shipments.eta` alimenta la alerta `shipment_eta_due`; `vehicle_transport.eta` alimenta el requisito «Llegada estimada»                                                  | **Sí.** Dos fechas para lo mismo                                                                                                                                                                                                |

### 2.4 Formas de hacer coherente cada pantalla antes de mostrarla

Sin elegir. Costo S/M/L y qué rompe. El precedente que vale para todas:
`/china/contenedores` (C4) y `/repuestos/contenedores` (B8) son **vistas sobre el
transporte**, no entidades.

**Embarques — lista**

_Construida el 2026-10-05 (paso de Embarques): **L-A** para la lista y **D-A** para el
detalle, con la referencia de embarque —no el contenedor— como clave del grupo. Ver «Sobre
H4, H5, H6 y H7» en §4._

| Opción | Qué es                                                                                                                                                                        | Costo | Qué rompe                                                                                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-A    | **Vista sobre `vehicle_transport`**, como C4: una hoja `/logistica/contenedores` que agrupa por contenedor (o por referencia) y filtra por fase. `shipments` deja de listarse | L     | No hay «embarque planificado vacío»: un grupo existe cuando un vehículo tiene el dato. Los embarques de hoy sin contenedor (el backfill de A3 dejó `container_number` vacío) no agrupan. La alerta `shipment_eta_due` queda sin fuente |
| L-B    | **La misma lista, alimentada por la configuración**: el alta ofrece la oferta de T1 y escribe también `vehicle_transport` de sus vehículos                                    | M     | Sigue habiendo dos fuentes; hay que decidir cuál gana cuando difieren y qué pasa al editar el transporte desde la ficha                                                                                                                |
| L-C    | **Congelar**: la lista queda de sólo lectura más borrar, sin «Nuevo embarque»                                                                                                 | S     | No se crean embarques nuevos; el prorrateo de flete y el documento común quedan sólo para los existentes                                                                                                                               |

**Embarques — detalle**

| Opción | Qué es                                                                                                                                                                                                | Costo | Qué rompe                                                                                                                                                                      |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-A    | **Detalle del grupo de transporte**: editar el contenedor entero con una RPC gemela de `set_china_container_transport` (PT409, una fila de auditoría por vehículo) y «Marcar llegó» = el lote de fase | L     | Desaparecen `status` y `arrived_at` (la llegada pasa a ser una fase, como dice RyF §3.1). La regla «no se toca la composición una vez que partió» no tiene dónde vivir         |
| D-B    | **Subordinar la entidad**: `updateShipment` y `addVehicleToShipment` pasan a una RPC que en la misma transacción escribe `vehicle_transport`, y el alta de un vehículo mira su fase en el servidor    | M     | Mueve la matriz de `rbac-smoke` para `shipment_vehicles` si el `INSERT` directo se cierra. Hay que definir qué fases admiten embarque, y hoy no hay dónde configurarlo (§1.b)  |
| D-C    | **Recortar a lo que es propio**: el detalle conserva sólo las tres operaciones masivas (flete, documento común, lote de fase) y pierde naviera, puertos y fechas, que se leen del transporte          | M     | Los datos de naviera y puertos de los embarques existentes quedan sin mostrarse (ya se copiaron en A3, salvo lo editado después). `markShipmentArrived` queda sin razón de ser |

**Declaraciones — lista**

| Opción | Qué es                                                                                                                                                        | Costo | Qué rompe                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N-A    | **Vista por fase**: la lista pasa a ser «vehículos en la fase de nacionalización», agrupados por número de DUI guardado como dato del vehículo                | L     | La relación N:M (una DUI, varios vehículos) pasa a ser una agrupación por texto. El plazo de tributos (`tax_due_date`), que es de la DUI, se repite por vehículo                   |
| N-B    | **La misma lista, visible sólo para lo que la fase admite**: se listan las declaraciones cuyos vehículos están en fases marcadas, y el resto va a un apartado | M     | Hace falta una marca por fase («acá se nacionaliza») que hoy no existe: es una regla de flujo más, con su soporte por flujo (§4 del diseño)                                        |
| N-C    | **Congelar**, como L-C                                                                                                                                        | S     | Se pierde el único lugar donde vive el plazo de tributos y la acción «Registrar pago»; habría que llevar el pago a la ficha del vehículo, donde ya viven el gasto y el comprobante |

**Declaraciones — detalle**

| Opción | Qué es                                                                                                                                                                                | Costo | Qué rompe                                                                                                                                                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E-A    | **Volverla requisito**: claves de dato nuevas para USA («Tiene DUI», «Tributos pagados») que el motor evalúa leyendo la declaración, para pedirlas en la fase que el dueño elija      | M     | `_vehicle_field_is_set` está en producción y es `INVOKER`: cambia su cuerpo y sus tests de paridad. Una regla configurable pasaría a depender de una entidad que la política del 2026-09-23 esconde |
| E-B    | **Atar la composición a la fase**: `addVehicleToCustomsDeclaration` exige, en el servidor, que el vehículo esté en una fase que admite nacionalización                                | M     | Necesita la misma marca por fase de N-B. Las declaraciones de hoy con vehículos en otras fases quedan fuera de regla (c1), y nada las migra                                                         |
| E-C    | **Sacar el cableado**: la categoría «Tributos aduaneros» y el tipo «Comprobante de pago» dejan de ser dos UUID y pasan a ser una marca configurable (como «Se usa como» de Contactos) | M     | `logistics_customs_tax_status()` es la única definición de «DUI pagada» y está fijada por `test/sql-parity`. No resuelve por sí sola la atadura a la fase: es condición para las otras dos          |

Lo que **no** hace falta cambiar en ninguna opción: el lote de fase de las dos
pantallas, que ya pasa por la RPC y ya lee requisitos y esperas.

---

## 3. Qué sacó la política del 2026-09-23 de las demás superficies

> **Revocada el 2026-10-05** (`docs/DECISIONES.md`, «Se revoca la política del 2026-09-23»; H12 y H14 cerrados). Esta
> sección se conserva como estaba el 2026-10-05 por la mañana, antes de la revocación: la columna «Qué queda» es la
> foto de entonces. Volvieron el menú, los enlaces de ida y vuelta y «Pertenece a» (La cadena, sus filtros, las dos
> fichas y «¿Dónde está?»), y el aviso de plazo de tributos; se borró el aviso de llegada estimada de embarque;
> Bandeja, Medición, Dashboard, el explicador del flujo y Contactos siguen sin proyectarlos, por ahora.

**Todo salió en un solo commit**: `015e6cab`, 2026-09-23,
`feat(logistica): ocultar embarques y declaraciones de la interfaz` (76 archivos,
+579 −2193; no toca `supabase/`). El otro commit del día, `60fd2481`
(`fix(logistica): corregir pagos y eliminar agrupaciones`), sólo toca las rutas de
mantenimiento. Ningún commit posterior retira nada más. La política está escrita
sólo en `src/features/logistica/README.md:18-33`; **`docs/DECISIONES.md` no tiene
entrada del 2026-09-23** (salta del 2026-09-21 al 2026-10-01). _La revocación del 2026-10-05 sí la tiene, y dice que la política nunca la tuvo._

| Superficie                            | Qué mostraba                                                                                                                                                | Qué queda en `b9325cc3`                                                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nav de logística**                  | Un grupo «Se agrupan en» con «Embarques» (con su conteo) y «Declaraciones» (con «N vencidas», en rojo)                                                      | Nada. `LOGISTICS_NAV` tiene cinco destinos (`logistics-nav.ts:42-78`)                                                                                                                                                  |
| **Explicador del flujo**              | La tarjeta «Acá entran un embarque y una declaración aduanera…», el caso «Una declaración vencida», y las cifras «Embarques» y «Declaraciones vencidas»     | Nada                                                                                                                                                                                                                   |
| **Bandeja**                           | Los buckets «Vencido en aduana» y «Embarque por cerrar», las acciones «Ver declaración» y «Ver embarque», y la guía «Antes de empezar» con «Crear embarque» | No visible. La RPC `logistics_inbox_facts` **sigue calculando** `customs_overdue` y `shipment_pending` (recreada con esas columnas en `20261003200000`); el front no las lee                                           |
| **La cadena**                         | La columna «Pertenece a» (referencia del embarque o número de DUI) y los filtros «Embarque» y «Canal de aforo»                                              | Sin controles. Los parámetros `?embarque=`, `?declaracion=` y `?aforo=` **se siguen aplicando** si vienen en la URL (`logistics-filters.ts:27-29,81`)                                                                  |
| **¿Dónde está?**                      | La fila «Pertenece a», con la llegada estimada del embarque, o «Todavía no está en ningún embarque ni declaración»                                          | Nada                                                                                                                                                                                                                   |
| **Ficha en logística**                | El cajón «Viaja con» y la tarjeta «Pertenece a», con enlaces al embarque y a la declaración y el plazo de tributos                                          | El cajón se llama «Relaciones» y muestra cliente y cotizaciones. `getVehicleActiveShipment` y `getVehicleActiveCustomsDeclaration` quedaron **sin ningún llamador** (`shipments.ts:241`, `customs.ts:309`)             |
| **Ficha USA (`/vehiculos/usa/[id]`)** | Dos filas de texto, «Embarque» y «Declaración»                                                                                                              | Sólo la fila de documentos                                                                                                                                                                                             |
| **Medición**                          | La tarjeta «Vence pronto» («ETA de embarque», «Vencimiento de tributos») con enlaces                                                                        | Nada visible; los filtros por URL del punto de La cadena también valen acá                                                                                                                                             |
| **Dashboard**                         | El KPI «Vencen esta semana», la columna «Viaje», los botones «Embarque» y «Declaración» de cada tarjeta, y los dos tipos de aviso en la cola de trabajo     | Nada en `src/features/dashboard`                                                                                                                                                                                       |
| **Alertas (SQL)**                     | `notify_customs_tax_due()` y `notify_shipment_eta_due()`, por cron                                                                                          | **No se quitaron.** Las dos funciones siguen definidas (`20260918130000_papelera_lectores_hijos.sql:174,256`) y ninguna migración las desprograma                                                                      |
| **Notificaciones**                    | Las filas de esos dos tipos en la campanita, el listado y el push                                                                                           | Se **filtran al leer** (`notification-visibility.ts:7-15`), en las tres vías. Las filas se siguen insertando si el cron corre                                                                                          |
| **Contactos**                         | En la ficha de una empresa, «Embarques» y «Declaraciones de aduana» con sus conteos, y el aviso de borrado que los contaba                                  | `empresas.ts` ya no lee esas tablas: el aviso de borrado dice «cualquier otro registro operativo» sin contar                                                                                                           |
| **Configuración**                     | Textos de Puertos que decían «embarques»                                                                                                                    | Renombrados a «operaciones logísticas». `port-actions.ts:93-95` sigue contando `shipments` para el impacto de borrar un puerto. La matriz de Roles muestra «Gestionar embarques» y «Gestionar declaraciones de aduana» |

**Sobre el cron, medido en local**: `cron.job` tiene cinco trabajos y **ninguno
de logística** (`web-purgar-eventos`, `web-anonimizar-contactos`,
`papelera-purgar`, `papelera-storage-gc`, `china-stalled-units`). Después del
squash no hay `cron.schedule` para `logistics-customs-tax-due` ni
`logistics-shipment-eta` en las migraciones. Si en producción siguen
programados, **no se pudo determinar** desde el repo.

Lo que quedó y roza la política (va a §4 como H12): las dos alertas vivas, las
columnas de la bandeja que se calculan y no se leen, los filtros por URL, los dos
nombres de permiso en la matriz de Roles, y dos documentos que quedaron viejos
—la sección «Alertas» del README de logística (`:1709-1741`) describe las dos
alertas como vigentes sin mencionar el filtro, y `CLAUDE.md` cita
`getVehicleActiveShipment` como ejemplo de query «consumida desde `vehiculos`»,
que ya no tiene llamadores—.

---

## 4. Huecos

Lista única. Costo: **S** = un paso chico sin migración de producción o con una
aditiva trivial; **M** = una migración con su red de tests, o varias pantallas;
**L** = cambio de modelo o de varias features. El costo es el de **cerrar** el
hueco, no una recomendación de hacerlo.

| #   | Hueco                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Escenario  | Evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Costo                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| H1  | **Cerrado (2026-10-04).** **La fase de un vehículo USA se escribe sin la RPC.** `UPDATE vehicles SET current_state_id` por la API pasa para dueño, admin y el asesor creador: sin grafo, roles, requisitos, esperas ni historial. Un `INSERT` puede nacer en cualquier fase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | a, c, d, f | Sondas a4, d4, x1 y la fila «API directa» de §1.f. `20260907123007_remote_schema.sql:15703` (política sin columnas) y `:17345` (`GRANT ALL`). China y Repuestos cerrados: ea3, ra3. USA cerrado por `20261004170000` (`DECISIONES.md`, 2026-10-04)                                                                                                                                                                                                                                                                                                                                                              | M                                    |
| H2  | **Cerrado (2026-10-04).** **El requisito no es condición de permanencia.** El dato o el documento se vacía después de entrar y la entidad sigue en la fase y avanza                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | a, c       | Sondas a5, ea5, ra5, x2. Comentario del cuerpo de `change_vehicle_state` («Sólo al ENTRAR…»). En Repuestos lo vacía otra persona con otra clave (el transporte del vehículo). Cerrado por `20261004180000` y F35 de `verify:leaks` (`DECISIONES.md`, 2026-10-04): lo que la fase actual pide de forma bloqueante no se vacía desde la propia entidad; el transporte heredado que vacía otro flujo **no** se bloquea (queda para H3)                                                                                                                                                                             | M                                    |
| H3  | **Cerrado (2026-10-05).** **Agregar un requisito no mira a quien ya está adentro.** La pantalla lo avisa al pasarlo a bloqueante («Los que ya están adentro no se tocan», «Hoy hay N adentro»), pero ninguna vista lista **quiénes** están en una fase sin cumplir lo que pide                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | a          | Sondas a1/a6, ea1/ea6, ra1/ra6. `flujos-screen.tsx:446-460`, `state-requirements-section.tsx:715`; «Revisar» no tiene un chequeo de esto (`flow-model.ts:845-992`). Cerrado por `20261005100000` y F36 (`DECISIONES.md`, 2026-10-05): el inspector lista a quienes están fuera de regla y la ficha dice qué les falta; «Revisar» **no** se tocó                                                                                                                                                                                                                                                                 | S                                    |
| H4  | **Cerrado (2026-10-05).** **`addVehicleToShipment` no mira la fase** (sólo `status`), y la base no mira ni eso. Cerrado en el paso de Embarques: meter un vehículo en un embarque es cargar su referencia de embarque (`vehicle_transport.booking_reference`), que gobierna la marca de H9 (el trigger de `vehicle_transport` rechaza ponerla, cambiarla o vaciarla fuera de las fases con «Se puede asignar contenedor»); el buscador ofrece sólo esas fases; `shipment_vehicles` quedó congelada (`42501` por la API). Lo que sigue es lo escrito el 2026-10-04: **Pendiente del paso de Embarques** (decisión #1 de las respuestas del dueño: `/logistica/embarques` pasa a ser una vista sobre el transporte). H9 **no** lo cierra: `shipments` y `shipment_vehicles` no se tocaron. La marca por fase de H9 (`allows_container_assignment`) ya existe y es la que ese paso puede leer para decir en qué fases se puede estar en un embarque.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | b          | Sondas b1, b2. `shipments-actions.ts:195-204`; el filtro por fase sólo está en `logistics-vehicle-search.client.ts:25-27`. Cerrado por `20261005140000` y F39 (`DECISIONES.md`, 2026-10-05, «El paso de Embarques»)                                                                                                                                                                                                                                                                                                                                                                                             | S                                    |
| H5  | **Cerrado (2026-10-05).** **Embarque y `vehicle_transport` son dos fuentes** de naviera, puertos y fechas. El alta no llena el transporte, `updateShipment` no lo actualiza y pueden contradecirse                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | a, b       | Sondas a3, b4, b5. `shipments-actions.ts:99-123`; `docs/repuestos-y-flujos.md` §3.1 («no se sincroniza (es aceptado)»). Cerrado por `20261005140000` y F39 (`DECISIONES.md`, 2026-10-05, «El paso de Embarques»): la única fuente es `vehicle_transport`; el embarque es la vista agrupada por referencia y su transporte se edita todo o nada con `set_vehicle_shipment_transport`                                                                                                                                                                                                                             | M–L                                  |
| H6  | **Cerrado (2026-10-05).** **`markShipmentArrived` marca «arribado» y no mueve ninguna fase**; el riel del embarque y las fases son independientes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | b          | Sonda b6. `shipments-actions.ts:380-396` (lo dice su propio comentario). Cerrado por `20261005140000` y F39 (`DECISIONES.md`, 2026-10-05, «El paso de Embarques»): «Marcar llegó» mueve por `change_vehicle_state`, sólo con las fases que el grafo deja ir; `markShipmentArrived` se borró                                                                                                                                                                                                                                                                                                                     | M                                    |
| H7  | **Cerrado (2026-10-05).** **El formulario de embarque no usa la oferta de T1**: todos los puertos disponibles y todas las empresas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | b          | `logistica/queries/shipments.ts` (`getShipmentFormCatalogs`), `logistica/queries/catalogs.ts` (`contact_companies` sin filtro). Cerrado por `20261005140000` y F39 (`DECISIONES.md`, 2026-10-05, «El paso de Embarques»): «Editar transporte» del embarque ofrece `flow_transport_options('usa')`; el formulario viejo se borró                                                                                                                                                                                                                                                                                 | S                                    |
| H8  | **Cerrado (2026-10-05).** **La declaración y el pago de tributos no están atados a ninguna fase**: se declaraba en cualquier fase, se entraba a nacionalización sin declaración, se salía sin pagar. Cerrado en el paso de Nacionalización (`20261005160000`, F40): una ventana por fase (`allows_customs_declaration`) para meter o sacar, y las claves «Tiene DUI» y «Tributos pagados» (la DUI pagada entera) con su permanencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | c          | Sondas c0–c4. `customs-actions.ts:205-215`; catálogo `_vehicle_state_requirement_fields()` (9 claves, ninguna de aduana)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | M                                    |
| H9  | **Cerrado (2026-10-05).** **El contenedor es texto libre y no mira la fase** en ningún flujo; el mismo número vale para un vehículo USA y una unidad China. Cerrado por `20261005120000` y F38 (`DECISIONES.md`, 2026-10-05): un interruptor por fase dice dónde se asigna el contenedor; **el número repetido entre flujos (eb3) no era parte de la decisión y sigue igual**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | b          | Sondas b3, eb1, eb3, rb1. `vehicle-transport-actions.ts:55-87`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | M                                    |
| H10 | **Cerrado (2026-10-05).** **Una espera se apaga desde el otro flujo**: cerrar el proyecto o pasar los repuestos a stock destraba al vehículo o a la unidad, con `parts.project.write` y sin rastro en el vehículo. Un repuesto agregado después no frena. **Es diseño y no cambió: ninguna espera cambió de veredicto** (las tres RPC de cambio de fase y `state_transition` quedaron idénticas). Cerrado en tres lugares, en USA y en China: (1) **la bitácora** —`flow_wait_lifted`, una fila POR ENTIDAD en la bitácora de auditoría, no en el historial de fases (que es el reloj de la fase)— con quién, la causa, la fase que la frenaba, la esperada y cuántos repuestos quedaron sin llegar; (2) **la confirmación** de Repuestos, antes de cerrar el proyecto o de pasar a stock el repuesto que faltaba («Destraba al vehículo X, que espera «Instalado» para pasar a «…»: llegaron 0 de 2»), sin otra clave; (3) **el panel de esperas de la ficha**, que dice por qué «no aplica» (proyecto cerrado, repuestos a stock, sin proyecto, sin repuestos), quién y cuándo, y avisa (d7) del repuesto pendiente que apareció con la entidad ya dentro de la fase. **El atajo en el otro sentido existe una vez**: mandar un vehículo USA a la papelera apaga la espera de sus repuestos al vehículo (§3.3); se lo trató igual. No existe para China (una unidad no va a la papelera ni se borra con proyecto)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | d          | Sondas d5, d6, d7, ed4. `20261005170000` + `20261005180000`; `test/sql-parity/parts-wait-lift-probe.ts` y `repuestos/lib/parts-wait-lift.sql-parity.test.ts`; F41 de `verify:leaks`; `e2e/espera-destrabada.spec.ts`; `docs/DECISIONES.md`, H10; `docs/flujos-por-origen.md` §3.3 y §3.4                                                                                                                                                                                                                                                                                                                        | S                                    |
| H11 | **Cerrado (2026-10-05).** **Claves de logística sin pantalla para un rol adicional**, y el bloque «Flujos» no cuenta transporte, embarques ni declaraciones. `logistics.shipment.write` sin `logistics.read.all` crea embarques que no puede ver. _Desde el paso de Embarques (2026-10-05)_ `logistics.shipment.write` **ya no controla ninguna escritura** (`shipments` y `shipment_vehicles` congeladas) y sigue nombrada en la matriz de Roles («Gestionar embarques»): quitarla toca cuatro listas de `rbac-smoke`; pendiente. **Cerrado en el paso que abre Logística por clave** (`20261005200000`; `DECISIONES.md`, 2026-10-05, «La sección Logística se abre por clave»; revierte la decisión #7 de `flujos-por-origen.md` §14): la sección entra por la clave nueva `logistics.section.read` —sola abre Bandeja, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos en lectura; Medición pide además `read.all`—, con el alcance de `read.all` o de los vehículos propios; las claves de escritura habilitan las acciones. El bloque «Flujos» cuenta sección, transporte, embarques y declaraciones (parte S). `logistics.shipment.write` se retiró del catálogo y de las cuatro listas de `rbac-smoke`. Lo que confiaba en «sólo dueño y admin» —el alcance por rol en TypeScript, `p_scoped` del cliente en `logistics_chain_scope`, tres DEFINER con la clave como único gate, el `INSERT` con cualquier vehículo, editar una DUI vista en parte, la ficha sin alcance, los buscadores sobre `vehicles`, los contactos por rol— se cerró. El aviso de tributos va a quien tiene `customs.write` y la sección y ve la DUI. Queda **H20**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | f          | Sonda de roles (§1.f). `(logistica)/layout.tsx:68-72`; `role-flows.ts:530-594`. Cerrado por `20261005200000`, F43 de `verify:leaks` (256 combinaciones de claves contra cada lector) y `e2e/logistica-por-clave.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                        | S (el bloque) · L (abrir la sección) |
| H12 | **Cerrado (2026-10-05).** **Restos de la política del 2026-09-23**: dos alertas SQL vivas, columnas de la bandeja calculadas sin lector, filtros por URL, dos permisos nombrados en Roles, dos funciones sin llamadores, y la decisión sin entrada en `DECISIONES.md`. _Desde el paso de Embarques (2026-10-05)_: `getVehicleActiveShipment` se borró; y **la papelera sigue leyendo `shipment_vehicles` congelada** —el aviso «Este vehículo está en un embarque activo» de `trash_preview` y la exclusión de candidatos automáticos (U7) de `trash_bulk_candidates`—, así que un vehículo que estaba en un embarque al congelarse lleva ese aviso para siempre; moverlos a `booking_reference` cambia `trash-parts` y `trash-bulk-candidates` de `test/sql-parity`. Lo mismo la alerta `shipment_eta_due`, los filtros `?embarque=` y las columnas `shipment_*` de la bandeja: leen el embarque congelado. **Cerrado en el paso de la revocación de la política** (`20261005190000`; `DECISIONES.md`, 2026-10-05, «Se revoca la política del 2026-09-23»): la política se revocó y se anotó (nunca tuvo entrada); `notify_shipment_eta_due` y su job se borraron (el valor del enum se conserva: Postgres no quita un valor); `notify_customs_tax_due` se programó y salta las DUI pagadas; `?embarque=` filtra por la referencia (`p_shipment_id` recibe una referencia sin cambiar de nombre); `logistics_inbox_facts` perdió sus ocho columnas de aduana y embarque; la papelera dice «en un embarque» con la referencia y el vehículo en curso. Quedan, anotados en esa entrada: `logistics_vehicles.active_shipment_id` sin lector, y lo que Dashboard y el portal público todavía leen del embarque congelado (los tres, cerrados en H19)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | §3         | §3, tabla. `20260918130000_papelera_lectores_hijos.sql:174,256`; `notification-visibility.ts:7-15`; `logistics-filters.ts:27-29`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | S                                    |
| H13 | **Cerrado (2026-10-05).** **Dos UUID fijos deciden qué es «tributos pagados»** sobre dos catálogos que se editan. Cerrado en el paso de Nacionalización: «Se usa como» (`purpose_key`) en las categorías de gasto y en los tipos de documento; la categoría marcada se lee en un solo lugar (`_customs_tax_category_id`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | c          | `logistica/lib/tax-payment.ts:16-19`; el mismo literal en `logistics_customs_tax_status()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | M                                    |
| H14 | **Cerrado (2026-10-05).** **Dos 308 aterrizan en rutas ocultas** (`/fase/…/embarque/[id]`, `/fase/…/dui/[id]`, `/nacionalizacion`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | §2         | `fase/[stateId]/embarque/[shipmentId]/page.tsx:18`, `fase/[stateId]/dui/[declarationId]/page.tsx:14`, `nacionalizacion/page.tsx:30`. Permitido por la política; se anota por si las rutas cambian. _Desde el paso de Embarques_ los dos de embarque (`/fase/…/embarque/[id]` y `?open=`) y `/embarques/[id]` llevan al grupo de la referencia de ese embarque, o a la hoja. **Cerrado con la revocación de la política**: ninguna ruta está oculta (el menú de Logística las enlaza) y ningún 308 cae en una ruta sin entrada; los cinco destinos existen y los mide `e2e/menu-embarques-declaraciones.spec.ts` | S                                    |
| H15 | **Cerrado (2026-10-05).** **En `vehicles`, `id`, `created_by` y `deleted_*` siguen escribibles por PATCH.** Lo encontró H1 al dejar `vehicles` con `UPDATE` por columna y sacarle sólo `current_state_id`: el resto quedó como estaba. Se evaluó quién las escribe: nadie desde el cliente salvo el alta (`created_by`); la papelera es toda `SECURITY DEFINER`. Se cerraron por `UPDATE` trece columnas (la identidad, la papelera, la subasta, el lead y la vitrina) y por `INSERT` doce                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | —          | `20261004170000_vehicles_phase_only_by_rpc.sql` (el `GRANT UPDATE` por columna traía `id`, `created_by`, `deleted_at`, `deleted_by`, `trash_batch_id`); `docs/DECISIONES.md`, H1, decisión 3. Cerrado por `20261005110000` (`DECISIONES.md`, 2026-10-05; F37 de `verify:leaks`)                                                                                                                                                                                                                                                                                                                                 | M                                    |
| H16 | **El precio público recalculado se escribe por PATCH sin `vehicles.showcase.write`, y la web pública lo muestra.** Las seis columnas `public_price_from_usd`, `_to_usd`, `_version_id`, `_blue`, `_official` y `_at` las escribe por `UPDATE` directo `writePublicPrice` (a propósito: «sin depender de que conserve la clave») para quien ya puede editar la fila —en USA el asesor creador, el admin y el dueño; en China y Oficina, admin y dueño—, así que H15 las dejó abiertas. (1) **Sí las muestra el sitio**: `web.vehiculos_usa`, `_china` y `_oficina` publican `precio_usd` (el «desde»), `precio_hasta_usd`, `precio_bob` y `precio_bob_hasta` (× `public_price_blue`) cuando el sello «cuadra» (`public_price_version_id` es `NULL` o la versión publicada, y `_blue`/`_official` iguales a las tasas vigentes); con `show_price_ranges` apagado muestran `public_price_usd`, que H15 sí cerró. `public_price_at` no lo lee ninguna vista. **Medido** (`BEGIN … ROLLBACK`, `show_price_ranges` encendido, el rol «asesor» sin la clave): el asesor creador de un vehículo visible en `web.vehiculos_usa` lo pasó de «sin precio» a `precio_usd` 1.00 / `precio_hasta_usd` 2.00 / `precio_bob` 10.00 escribiendo las seis columnas con las tasas de `app_settings` (que lee la app) y `public_price_version_id = NULL`; `anon` lo leyó en la vista. (2) **`apply_vehicle_public_price` no calcula nada en el servidor**: acepta `p_from`, `p_to`, `p_version_id`, `p_blue` y `p_official` del cliente y valida sólo la forma (el par desde/hasta, no negativo, `hasta ≥ desde`, tasas > 0); el rango que fija la fórmula (`computePublicPriceRange` en `src/`) se calcula en el servidor de Next, no en la base. Es decir, cerrar el PATCH movería la forja detrás de la clave, no la eliminaría. **Sin arreglar**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | —          | `cotizaciones/public-price-actions.ts` (`writePublicPrice`, `usaWrite`, `applyPriceArgs`); la definición de `web.vehiculos_usa` (`precio_usd`, `precio_hasta_usd`, `precio_bob`, `precio_bob_hasta`); el cuerpo de `apply_vehicle_public_price`; `docs/precio-publico.md`; `docs/DECISIONES.md`, H15, «Lo que se vio y no se tocó»                                                                                                                                                                                                                                                                              | M                                    |
| H17 | **Las claves de dato de transporte le dan un bit a quien mueve sin ver.** `change_vehicle_state` evalúa `transport.*` como `postgres`, así que quien mueve un vehículo cuya logística no ve (un rol con la fase permitida, sin `can_access_vehicle_logistics`) aprende por el rechazo si tiene naviera, contenedor o fechas. Las de aduana no (paso de Nacionalización, decisión 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | a          | `change_vehicle_state` (requisitos `kind = field`); paso de Nacionalización, `DECISIONES.md` decisión 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | M                                    |
| H18 | **`catalog_vehicles` y `office_vehicles` tienen el mismo `GRANT` de tabla que `vehicles` tenía antes de H15** (`INSERT` y `UPDATE` de tabla, sin recorte por columna; medido en el catálogo local: `catalog_vehicles` tiene 39 columnas con `UPDATE` y `office_vehicles` 51, que son todas): `is_public`, el precio y la papelera de China y Oficina se escriben por PATCH para admin y owner, que son los únicos a los que la RLS les deja la fila. Lo anotó H15 en `DECISIONES.md` («Lo que se vio y no se tocó») y no lo evaluó: H15 es sólo de `vehicles`. **Sin evaluar** —no se sabe todavía quién escribe cada columna desde `src/` ni qué de lo que hoy se escribe por PATCH se saltea una regla— y **sin arreglar**. Va con H16 y H17 en el paso de seguridad                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | —          | `docs/DECISIONES.md`, H15, «Lo que se vio y no se tocó»; `20261005110000` (sólo `vehicles`); `catalogo/actions/*` y las vistas `web.vehiculos_china` / `web.vehiculos_oficina`                                                                                                                                                                                                                                                                                                                                                                                                                                  | M                                    |
| H19 | **Cerrado (2026-10-05).** **Dos lectores fuera de `/logistica` siguen leyendo `shipments` / `shipment_vehicles` congeladas**: `web.portal_snapshot` (el portal público del cliente, `SECURITY DEFINER`, sólo `service_role`) y `logistics_admin_operations_facts` (el Dashboard del admin, por `logistics_vehicles.active_shipment_id`). **Evaluado sólo el portal.** Su bloque `embarque` es el último embarque activo del vehículo (`removed_at IS NULL`, en cualquier `status`, `closed` incluido) con `estado`, `zarpe`, `eta` y `arribo` **del embarque**, no de `vehicle_transport`; el sitio (`elimportador-web`, `bloque-embarque-aduana.tsx`) arma con eso una frase: «Llegó a destino el…», «Salió el X. Llegada estimada: Y.», «En tránsito desde el…» o «Envío en preparación.», y sin `embarque` no muestra el bloque. Desde el paso de Embarques nada escribe esas tablas, así que hoy el cliente ve: (1) **un vehículo que estaba en un embarque al congelarse muestra para siempre las fechas de ese momento**: editar zarpe o llegada estimada desde «Editar transporte» del grupo no llega, sacarlo del grupo (vaciar la referencia) no lo saca, y un embarque congelado `in_transit` —`markShipmentArrived` se borró— dice «Llegada estimada: …» aunque la fecha pase y el vehículo llegue; (2) **un vehículo que entra a un embarque después de congelarse no muestra el bloque «Embarque»**, aunque tenga referencia, zarpe y llegada estimada en `vehicle_transport`. No expone nada nuevo (los cuatro campos son los que el portal ya mostraba): es un dato **viejo o ausente**, no una fuga. La fase y la línea de tiempo (`client_label`) siguen al día. **Medido en local** (seed, no producción): 27 vehículos en 7 embarques congelados (corrección: sólo 5 de los 7 tienen vehículos; los 2 `planned` están vacíos); 9 en embarques `in_transit` sin arribo, uno de ellos ya en una fase final; ningún vehículo con zarpe o llegada en `vehicle_transport` fuera de un embarque (el seed es anterior al congelamiento). **Cerrado en `20261005210000`** (ver «Sobre H19» abajo): el bloque sale de `vehicle_transport` y de la regla «Para el cliente, el vehículo llegó al entrar a: [fase]»; el Dashboard pierde las columnas de embarque y declaración, y las vistas, `active_shipment_id` | —          | `web.portal_snapshot` (cuerpo vigente de `20260912190000`; `20261005190000` lo dejó a propósito sin tocar); `logistics_admin_operations_facts` (`left join shipments … active_shipment_id`); `elimportador-web/src/features/portal/componentes/bloque-embarque-aduana.tsx`; H12 («Quedan…»)                                                                                                                                                                                                                                                                                                                     | M                                    |
| H20 | **`change_vehicle_state` no mira el alcance cuando el permiso sale de `logistics.state.transition.any`.** La rama de la clave exime de las listas de roles de la fase y de la transición, pero no pregunta `can_access_vehicle_logistics`: quien tiene la clave mueve por la API cualquier vehículo USA por id (los ids se leen de `vehicles`, abierta). Ya pasaba en §1.f («Mover USA por RPC… Asesor + rol adicional: sí»); al abrir la sección por clave (H11) la pantalla sólo ofrece los vehículos del alcance y los lotes de fase de Embarques y Declaraciones verifican cada id en el servidor (`readVehiclesInScope`), pero la base no lo impide. La rama por rol (un asesor en la lista de una fase) tampoco mira el alcance. Cerrarlo cambia el cuerpo de la RPC, que fijan unos quince tests de paridad (`vehicle-transition-any.sql-parity.test.ts` entre ellos) y `state_transition`. **Sin arreglar**: va al paso de seguridad con H16, H17 y H18 (decisión del dueño, 2026-10-05)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | f          | `change_vehicle_state` (rama `if not has_permission('logistics.state.transition.any')`); `DECISIONES.md`, 2026-10-05, «La sección Logística se abre por clave», «Lo que se vio y no se tocó»; F43 de `verify:leaks` lo deja fuera a propósito                                                                                                                                                                                                                                                                                                                                                                   | M                                    |

**Sobre H1**, porque es el único que no estaba en las hipótesis: ningún código de
`src/` escribe `vehicles.current_state_id` fuera de la RPC en un cambio de fase;
el hueco es de la base, no de una pantalla. Cerrarlo es lo que China y Repuestos
ya hicieron (grants por columna), con la diferencia de que `vehicles` está en
producción y tiene escritores legítimos de las demás columnas (el scraper, el
alta, la vitrina): por eso M y no S. **Cerrado el 2026-10-04** (`20261004170000`):
ya no hace falta la salvedad «por la RPC» en la columna USA por este motivo.

**Sobre H2**, cerrado el 2026-10-04 (`20261004180000`; `docs/DECISIONES.md`, «H2 de la auditoría de coherencia»). En los tres flujos, mientras un vehículo, una unidad
o un repuesto está en una fase, la base rechaza —con un mensaje que nombra la fase y el requisito— dejar vacío un dato que esa fase pide o dejar por debajo de lo pedido
un documento que exige; cambiar el valor sigue permitido y lo que «sólo avisa» no frena. Las sondas a5, ea5, ra5 y x2 de arriba **ahora rechazan** (sección F35 de
`pnpm verify:leaks`, que las rehace con el mismo arnés). Dos cosas quedan **a propósito** como en la tabla, y son el paso siguiente (H3): un documento rechazado en la revisión
y el transporte heredado que vacía otro flujo (la **mitad «heredada» de ra5**: el vehículo vacía su transporte y el repuesto que viaja con él queda fuera de regla; la otra
mitad —el propio repuesto lo vacía, o pasa «Viaja con el vehículo» sin dato en el vehículo— rechaza).

**Sobre H3**, cerrado el 2026-10-05 (`20261005100000`; `docs/DECISIONES.md`, «H3 de la auditoría de coherencia»). «Fuera de regla» es una entidad parada en una fase sin cumplir lo que
ésta pide de forma bloqueante (dato o documento), evaluado con **el mismo evaluador que la RPC de cambio de fase**: quien figura en P es quien esa RPC no dejaría entrar a P por requisitos,
salvo las cuatro exclusiones de H2 (esperas —H10—, repuestos en stock, requisitos `project.*` y vehículos en la papelera), medidas contra la RPC de verdad en los tres flujos. Se la ve en dos
lugares: el inspector de la fase en `/configuracion/flujos` (cuántos y quiénes, con enlace a cada ficha; y el aviso de agregar, volver bloqueante o cambiar la forma de un requisito dice cuántos
quedarían) y la ficha de la entidad (qué le falta, en el lenguaje de «Para pasar a…»). Sólo trae lo que quien mira puede ver. **No se saca a nadie de la fase ni se frena nada**; lo sembrado
que queda fuera de regla se lista y no se corrige (el seed local trae 21 vehículos USA sin su documento, en cinco fases). Las sondas a1/a6, ea1/ea6 y ra1/ra6 de arriba siguen pasando —nunca
se frenó al que ya estaba adentro—; lo que cambió es que ahora se lo ve.

**Sobre H9**, cerrado el 2026-10-05 (`20261005120000`; `docs/DECISIONES.md`, «H9 de la auditoría de coherencia»). Cada fase de los tres flujos lleva la marca **«Se puede asignar contenedor»** (`allows_container_assignment`), que se enciende y apaga en el inspector de la fase de `/configuracion/flujos` con `set_phase_container_window`. Nace **encendida** en todas: es el único valor con el que ninguna asignación que hoy pasa empieza a fallar. Con la marca apagada la base rechaza (`23514`, con un mensaje que nombra la entidad y la fase) **poner, cambiar y vaciar** el contenedor —y en USA la referencia de embarque— por la API, y lo que ya tenía se conserva: en USA `vehicle_transport` (`INSERT`, `UPDATE`, `DELETE` y el upsert), en China `china_unit_transport` y el contenedor entero (`set_china_container_transport` rechaza nombrando la unidad, sin escribir ninguna) y en Repuestos el contenedor **efectivo** del repuesto (pasar o quitar «Viaja con el vehículo» lo cambia y lo gobierna la fase del repuesto; el transporte heredado que cambia el vehículo no lo frena). La pantalla lo anticipa leyendo la configuración (las fichas de los tres flujos y la hoja de contenedores de China), «Revisar» avisa cuando una fase pide el contenedor para entrar y ningún camino hacia ella pasa por una fase con la marca encendida, y «Marcar llegó» de las dos hojas de contenedores ofrece sólo las fases a las que el grafo deja ir. Las sondas b3, eb1 y rb1 de arriba **ahora rechazan** fuera de la ventana (sección F38 de `pnpm verify:leaks`). **Queda abierto, a propósito**: el embarque (H4) —pendiente del paso de Embarques—, el número repetido entre flujos (eb3) y la referencia (booking / BL) de China, que existe pero el dueño no nombró. _(El embarque y la referencia de China se cerraron en el paso de Embarques, el 2026-10-05; eb3 sigue.)_

**Sobre H4, H5, H6 y H7**, cerrados el 2026-10-05 en el paso de Embarques (`20261005130000` + `20261005140000`; `docs/DECISIONES.md`, «El paso de Embarques»). La decisión del dueño (#1) se construyó como L-A + D-A de §2.4: **un embarque es el grupo de vehículos USA con la misma referencia de embarque** (`vehicle_transport.booking_reference`, sin distinguir mayúsculas ni espacios), y el contenedor se ve por vehículo dentro del grupo. `/logistica/embarques` es la hoja de esos grupos (`vehicle_shipment_groups`, `INVOKER`) y `/logistica/embarques/grupo?ref=…` su página. **H4**: meter o sacar un vehículo es escribir o vaciar su referencia, que gobierna la marca de H9 (el buscador ofrece sólo fases con la marca encendida). **H5**: la única fuente de naviera, puertos y fechas es `vehicle_transport`; «Editar transporte» del grupo es `set_vehicle_shipment_transport`, gemela de `set_china_container_transport`: todo o nada sobre los vehículos en curso, `PT409`, rechazo entero si uno está fuera de la ventana (H9) o si vacía lo que su fase pide (H2), y quien edita tiene que ver a todos. **H6**: «Marcar llegó» mueve por `change_vehicle_state` con sólo las fases que el grafo deja ir. **H7**: el modal ofrece `flow_transport_options('usa')`. El prorrateo de flete, el documento común y el lote de fase se mudaron al grupo. **`shipments` y `shipment_vehicles` quedaron congeladas** (sin `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` para `authenticated` ni `service_role`, sin sus seis políticas de escritura; antes de revocar a `service_role` se confirmó que ningún código del servidor, script, función edge ni cron las escribía con esa clave) y los datos no se borraron; los enlaces viejos a un embarque llevan al grupo de su referencia o a la hoja. De paso, **en China la referencia (booking / BL) también la gobierna la marca de H9** (decisión del dueño posterior a H9). La sección **F39** de `pnpm verify:leaks` lo mide por la API; `e2e/embarques-grupo.spec.ts`, en pantalla. **Queda abierto, a propósito**: la navegación (mostrar la ruta es el paso de la revocación de la política del 2026-09-23), H8 (la declaración), y lo que todavía lee el embarque congelado (H11 y H12).

**Sobre H8 y H13**, cerrados el 2026-10-05 en el paso de Nacionalización (`20261005150000` + `20261005160000`; `docs/DECISIONES.md`, «El paso de Nacionalización»). La decisión del dueño: **la declaración se mantiene como entidad** (una DUI, varios vehículos; número, aforo, aceptación, plazo, despachante y recinto son de la DUI), **atada a las fases y a los requisitos**. **H8**: un interruptor por fase de USA, **«Se puede meter o sacar de una declaración»** (`allows_customs_declaration`, nace encendido), que la base impone (`23514`) al meter, sacar, pasar de declaración o borrar la declaración que ampara a un vehículo; el buscador ofrece sólo fases encendidas, activas y no finales. Dos claves de dato nuevas para pedir en cualquier fase USA, **«Tiene DUI»** (activo en una declaración con número) y **«Tributos pagados»** (su DUI pagada ENTERA: el veredicto de `logistics_customs_tax_status`), que evalúa el mismo motor —la RPC de cambio de fase, «fuera de regla» de H3 y la ficha— y cuya permanencia (vaciar el número, sacar el vehículo, anular el pago, sumar uno sin pagar, borrar la declaración, desmarcar la categoría) se rechaza estando en la fase que las pide. **Sin oráculo**: para quien no ve la logística del vehículo las dos claves dan siempre «no cumplida», y la RPC le contesta lo mismo pague la DUI o no; «Revisar» avisa cuando un rol que puede mover hacia una fase que las pide no ve toda la logística. **H13**: «Se usa como» en las categorías de gasto (lista mínima nueva en `/configuracion/flujos`, sin alta, renombre ni borrado) y en los tipos de documento; las marcas iniciales son las de hoy. La hoja de declaraciones sube las que tienen vehículos en curso en fases encendidas y aparta las terminadas (`?terminadas=1`). La sección **F40** de `pnpm verify:leaks` lo mide por la API; `e2e/nacionalizacion-requisitos.spec.ts`, en pantalla. **Queda abierto, a propósito**: la navegación y el aviso de plazo de tributos (vuelven en el paso de la revocación de la política del 2026-09-23), los datos de DUI de China, y el bit de las claves de transporte (**H17**, anotado sin arreglar).

**Sobre H15**, cerrado el 2026-10-05 (`20261005110000`; `docs/DECISIONES.md`, «H15 de la auditoría de coherencia»). Se evaluó con la tabla de escritores de H1: `id` no lo escribe nadie; `deleted_*` y `trash_batch_id` sólo la papelera
(`trash_vehicles`, `trash_restore`, `_trash_purge_one`, todas `SECURITY DEFINER`: no dependían del `GRANT`); `created_by` sólo el alta. Se cerraron por `UPDATE` esas cinco y las que, escritas por PATCH, se saltean una regla de la app y sólo escriben
`DEFINER` o un trigger (subasta: `auction_auto_state_id`, `auction_processed_at`; lead: `current_lead_id`; vitrina: `is_public`, `public_highlight`, `public_price_usd`, `public_price_note`, `public_slug`), y por `INSERT` las doce que no escribe el alta.
La sección **F37** de `pnpm verify:leaks` lo mide por columna, como el dueño, el admin y el asesor creador, y comprueba que la papelera (vista previa con el aviso de repuestos en curso, mandar, restaurar, purgar), el alta, la edición, la vitrina y el precio
público siguen funcionando. Quedan abiertas, listadas en `DECISIONES.md`, `created_at`, `updated_at`, `port_id`, `auction_instant_utc`, `auction_end_utc`, `last_scraped_at`, `brand` y `model` (ninguna saltea una regla) y las seis del precio recalculado (**H16**).

**Sobre H10**, cerrado el 2026-10-05 (`20261005170000` + `20261005180000`; `docs/DECISIONES.md`, «H10 de la auditoría de coherencia»). **No se cambió ninguna espera**: cerrar el proyecto de repuestos de una entidad en curso o pasar a
stock el repuesto que le faltaba la sigue destrabando, con `parts.project.write` y sin otra clave (`docs/flujos-por-origen.md` §3.3 y §3.4). Se hizo que quedara dicho, en USA y en China. **La bitácora**: una fila `flow_wait_lifted` por entidad,
escrita por tres triggers `BEFORE UPDATE OF` (`part_projects.closed_at`, `part_items.surplus_at`, `vehicles.deleted_at`) para que los números sean los de antes de actuar y para cubrir toda puerta (el cierre es un `UPDATE` directo, sin RPC). Va
en `audit_logs` y **no en `vehicle_state_history` / `china_unit_state_history`**: ese historial es el reloj de la fase (`state_entered_at` de la cadena, `days_in_state` de las alertas de demora), y una fila «sin cambio de fase» lo reiniciaría justo
cuando alguien le destraba la espera a la entidad. Sólo se registra una espera que **de verdad** frenaba (bloqueante, en una fase activa a la que la entidad todavía no llegó, con repuestos pendientes) y que la acción deja sin frenar: pasar a stock uno de
dos pendientes, o uno que ya llegó, no escribe. **La confirmación**: `part_wait_lift_preview` calcula lo mismo antes de actuar; la pantalla la pide al cerrar el proyecto y al pasar a stock el repuesto que faltaba. La base no la exige.
**La ficha**: `vehicle_wait_status` / `china_unit_wait_status` (DEFINER, con el gate de cada ficha) devuelven también las esperas que no aplican, con su motivo y quién y cuándo, y las de una fase ya pisada que hoy tienen un repuesto pendiente (d7).
**El atajo en el otro sentido** existe una sola vez —mandar un vehículo USA a la papelera apaga la espera de sus repuestos al vehículo— y se lo trató igual (fila en la bitácora del vehículo, una frase en la confirmación de la papelera y una
nota en la ficha del proyecto); para China no existe. La sección **F41** de `pnpm verify:leaks` mide los gates y que la bitácora no se fabrique por la API; `e2e/espera-destrabada.spec.ts`, en pantalla.

**Sobre H11**, cerrado el 2026-10-05 (`20261005200000`; `docs/DECISIONES.md`, «La sección Logística se abre por clave»). La decisión del dueño: la sección se abre **por clave, no por rol**; alguien con un rol adicional trabaja La cadena, Embarques y Declaraciones según sus claves y no ve ni toca nada más. **`logistics.section.read`** («Entrar a la sección Logística», de dueño y admin) abre sola las seis pantallas de trabajo **en lectura** —Embarques, Declaraciones y Archivos incluidas, porque «Pertenece a» enlaza a ellas y ningún enlace de la sección puede llevar a una pantalla que no abre—; Medición pide además `read.all`; el alcance es el de `can_access_vehicle_logistics` (propios, o todos con `read.all`); y las claves de escritura habilitan las acciones. Lo que confiaba en «sólo entran dueño y admin» se pasó a la clave o se cerró en la base: el alcance de TypeScript iba por `role === 'advisor'`; `logistics_chain_scope` aceptaba `p_scoped = false` del cliente; `get_vehicle_margin`, `delete_vehicle_document` y `delete_vehicle_expense` no miraban el alcance; el `INSERT` de transporte, gastos, documentos y la tabla puente de la DUI aceptaba cualquier vehículo; una DUI vista en parte se editaba entera; la ficha `/logistica/vehiculo/[id]` no miraba el alcance; los buscadores de «Agregar vehículo» leían `vehicles` entera; y los contactos, que se leen por rol, dejaban vacíos los formularios. El aviso de tributos va a quien tiene `customs.write` y `section.read` y ve la DUI. `logistics.shipment.write` se retiró. La sección **F43** de `pnpm verify:leaks` mide las 256 combinaciones de las ocho claves de la sección contra cada lector y cada escritura; `e2e/logistica-por-clave.spec.ts`, en pantalla. **Queda abierto, a propósito**: **H20** (`change_vehicle_state` con la clave no mira el alcance) y H19.

**Sobre H19**, cerrado el 2026-10-05 (`20261005210000`; `docs/DECISIONES.md`, «H19: el bloque "Embarque" del portal sale del transporte y de una fase»). El bloque «Embarque» del portal sale del transporte del vehículo y de una fase, con el mismo contrato (`estado`, `zarpe`, `eta`, `arribo`; el sitio no cambió): hay bloque si el vehículo tiene referencia de embarque; zarpe y llegada estimada son las de `vehicle_transport`; «Llegó a destino el…» es la primera entrada a la fase que elige la regla nueva del flujo USA, «Para el cliente, el vehículo llegó al entrar a: [fase]» (`flow_settings.client_arrival_state_id`, en «Reglas»; se vacía sola si la fase se borra o se jubila, y «Revisar» avisa si está vacía y hay vehículos en un embarque). Un vehículo que pasó la fase sin pisarla, o terminó en una final sin pisarla, no muestra bloque. En los tres casos de la fila: el congelado `in_transit` muestra sus fechas actuales y «Llegó» cuando entra a la fase; sacarlo del grupo saca el bloque; entrar después lo muestra. El portal no gana ningún campo. El Dashboard pierde las diez columnas de embarque y declaración (ninguna tenía lector) y `logistics_vehicles` pierde `active_shipment_id`: en `public` sólo `_trash_purge_one` nombra `shipment_vehicles`. Lo mide `test/sql-parity/portal-embarque.sql-parity.test.ts`. **Al desplegar**, la regla nace vacía: hay que elegir la fase enseguida (`DECISIONES.md`, «Despliegue: dos pasos que van juntos»).

### Hipótesis del pedido

| Hipótesis                                                                                            | Resultado                                                     | Evidencia                                |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------- |
| `addVehicleToShipment` sólo mira `status`, sin fase en el servidor (la fase sólo filtra el buscador) | **Confirmada** (cerrada en el paso de Embarques, H4)          | b1; y la base tampoco mira `status` (b2) |
| `upsertVehicleTransport` escribe en cualquier fase                                                   | **Confirmada** (cerrada por H9, sólo contenedor y referencia) | b3                                       |
| Un requisito se evalúa al entrar y el dato se puede borrar después                                   | **Confirmada** (cerrada por H2)                               | a5, ea5, ra5, x2                         |
| `markShipmentArrived` marca «arribado» sin mover ninguna fase                                        | **Confirmada** (cerrada en el paso de Embarques, H6)          | b6                                       |
| `updateShipment` no llega a `vehicle_transport` (RyF §3.1)                                           | **Confirmada** (cerrada en el paso de Embarques, H5)          | b5                                       |

### Documentos que hoy no dicen lo que hace el código

No se corrigió ninguno; se anotan para quien los toque.

- `CLAUDE.md`, «Dirección de dependencia entre features»: cita
  `logistica/queries/shipments#getVehicleActiveShipment` como consumida desde
  `vehiculos`. No tiene llamadores desde `015e6cab`.
- `src/features/logistica/README.md:1709-1741` («Alertas»): describe
  `customs_tax_due` y `shipment_eta_due` como alertas vigentes; desde la política
  se filtran al leer. _Corregido el 2026-10-05: la sección dice que la segunda se retiró y que la primera volvió._
- `docs/flujos-por-origen.md` §6.2: «el grafo y los requisitos sí: documentos,
  datos y esperas frenan igual». Es cierto de la RPC; el documento no dice que en
  USA la fase también se escribe por fuera (H1), y sí lo dice de China (`:1733`). _Corregido al cerrar H1: §6.2 ya lo dice._

---

## Anexo: el arnés de las sondas

Cuatro guiones, cada uno una transacción que termina en `ROLLBACK`. Todos usan el
mismo par de funciones temporales:

```sql
-- Ejecuta p_sql como `authenticated` con los claims de p_actor. Si pasa, lo escrito
-- QUEDA dentro de la transacción (lo deshace el ROLLBACK final); si falla, sólo esa
-- sentencia se deshace y se anota el SQLSTATE y el mensaje.
create function pg_temp.try(p_label text, p_actor text, p_sql text) returns void
language plpgsql as $$
declare v_rows bigint;
begin
  begin
    perform set_config('request.jwt.claims',
      format('{"sub":"%s","role":"authenticated"}', pg_temp.id(p_actor)), true);
    set local role authenticated;
    execute p_sql;
    get diagnostics v_rows = row_count;
    reset role;
    raise notice 'SONDA|%|%|PASA|filas=%', p_label, p_actor, v_rows;
  exception when others then
    reset role;
    raise notice 'SONDA|%|%|RECHAZA %|%', p_label, p_actor, sqlstate, sqlerrm;
  end;
end $$;
```

`pg_temp.ask` es igual, pero devuelve un valor, y con actor `NULL` lee como
`postgres` (para mirar el estado sin la RLS de por medio).

| Guion             | Actores                                           | Fixtures (como `postgres`, dentro de la transacción)                                                                                                                                                                           |
| ----------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| USA (a–d, x)      | dueño, admin, asesor                              | Cuatro vehículos del seed, uno reasignado al asesor como creador; se les quita embarque, declaración, transporte y proyecto. Se borra el requisito de documento de «Embarcado (naviera)». Fases de Repuestos insertadas a mano |
| China y Repuestos | dueño                                             | Fases y transiciones creadas con las RPC de configuración; cuatro unidades sin cotización; dos proyectos (uno de la unidad, uno de un vehículo USA) y cuatro repuestos                                                         |
| Roles (f)         | dueño, admin, asesor, asesor con el rol adicional | El rol se crea y se otorga con `rbac_create_role` y `rbac_grant_role`, como el dueño. Los fixtures vuelven a su punto de partida antes de cada actor                                                                           |

Dos resultados de la sonda de roles son artefactos del orden y no hallazgos: el
admin recibe `23505` («ya es requisito de…») al configurar porque el requisito
que agregó el dueño sigue en la transacción —el gate de permiso lo pasó—, y ve
una declaración más por la misma razón.

Identidades: los perfiles del seed (`owner@importadora.bo`,
`admin@importadora.bo`, `asesor1@…`, `asesor2@…`). Los ids de las filas de sonda
son literales reconocibles (`aaaaaaaa-…`, `1111…`), y ninguno existe después.
