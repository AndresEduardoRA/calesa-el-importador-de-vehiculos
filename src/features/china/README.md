# China

## Propósito

El tercer flujo del sistema: lo que recorre **cada unidad física vendida en una cotización China
final** —de la fábrica al cliente—, agrupable por contenedor. Es la entidad nueva de
`docs/flujos-por-origen.md` (§2): hasta C2 una venta China era sólo una cotización `final`
(`catalog_vehicles` es un catálogo de **modelos**, no de unidades, y `convert_quote_to_sale` no crea
nada para un modelo). Una cotización puede cubrir **varias** unidades.

**Estado: C2, los datos. Todavía no hay pantallas ni ruta.** La sección `(china)`, la hoja `/china`,
la ficha de la unidad y el panel «Crear unidades» en la cotización llegan con C3; los contenedores, con
C4; los documentos, con C5; la conexión con Repuestos, con C6; la demora, con D1. Hoy esta feature es
la base de datos más su red de tests (`lib/*.sql-parity.test.ts`); no hay `actions/`, `queries/` ni
`components/` porque nada los llamaría. Hasta C3, **la cantidad de una venta se anota llamando a la RPC
a mano** (`set_china_quote_units`).

Las fases, sus transiciones, lo que pide cada una y la clave de configurarlas son de C1 y se arman en
`/configuracion/flujos?flujo=china` (README de `configuracion`).

## El modelo (migración `20261003230000_china_units.sql`)

| Tabla                      | Qué es                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `china_units`              | La unidad: modelo (la foto, `model_label`), VIN, cliente propio (`client_name`, `client_phone`, vínculo opcional al lead), `current_state_id`. **Ningún precio ni costo.** |
| `china_unit_transport`     | Su transporte, 1:1 (naviera, puertos, contenedor, booking/BL, salida, llegada estimada). Tabla aparte para que Repuestos lo lea sin leer al cliente (C6).                  |
| `china_unit_state_history` | Cada cambio de fase, con su nota. La entrada de alta (`from_state_id` NULL) también.                                                                                       |
| `china_quote_units`        | Cuántas unidades cubre una venta (`units_count`). **Sin fila vale 1**: ninguna cotización de hoy cambió. `quotes` no recibió nada.                                         |

**El monto de la cotización es por unidad** (decisión #9 de §14): `china_quote_units` es una cantidad, no
multiplica ni divide nada. La declara quien crea las unidades; la base impide crear más unidades que N y
bajar N por debajo de las creadas, no declararlo de más (queda la bitácora, `china_quote_units_set`).

### Cómo nace una unidad: sólo por RPC

`create_china_units_from_quote(p_quote_id, p_count, p_state_id)` crea `p_count` unidades **en una
transacción** (todo o nada) y devuelve sus ids. La cotización tiene que ser China, `final`, `active`, fuera
de la papelera, sin `office_vehicle_id` (una «China con unidad física» ya es una unidad de Oficina), con
modelo del catálogo (fuera de la papelera) y **con lead** (`client_name` es obligatorio y sale del lead:
una venta sin lead no crea unidades y lo dice; §2.4 no cubre el caso). Pedir más de lo que falta
rechaza con los números: «Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más»; una venta
completa responde «Esta venta ya tiene sus 3 unidades», así que un doble clic no duplica nada. El celular
del cliente se copia **sólo si quien crea puede verlo** (`get_lead_phone`); si no, la unidad queda sin
celular. Las unidades de una misma venta nacen iguales y se distinguen por lo que se les carga después.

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

Los requisitos de una fase son **datos** (el catálogo `unit.*`: `unit.vin` y las siete columnas del
transporte, `_china_unit_state_requirement_fields()`, espejo TS en `CHINA_FLOW_FIELDS`) y **esperas** a una
fase de Repuestos. Una espera se evalúa con `_china_unit_parts_wait_facts`, que **hoy responde «no aplica»**:
el vínculo proyecto ↔ unidad (`part_projects.china_unit_id`) es de C6 y ninguna unidad puede tener proyecto
todavía. La rama de espera, el texto del motivo (`Repuestos en «X» (llegaron 1 de 3; 1 terminó sin llegar)`,
sólo números) y el lector `china_unit_waits` están completos y probados; C6 reemplaza esa única función por
la cuenta real. Los documentos llegan con C5.

## Acceso: por clave, no por rol

| Clave                | Qué da                                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `china.unit.read`    | Leer unidades, su transporte y su historial (incluye nombre y celular del cliente); `china_unit_waits`. **Sin ella no se lee ninguna fila.**                            |
| `china.unit.write`   | Crear unidades, anotar N, borrar una que no se movió, editar sus datos propios (por columna: VIN, cliente, notas) y su transporte; las opciones de transporte de China. |
| `china.unit.advance` | Mover unidades de fase, solas o por lote, con las reglas de la fase.                                                                                                    |

Nacen en el módulo `china` y se siembran **sólo en dueño y admin** (decisión #5 de §14: el asesor, ninguna).
Son independientes: quien sólo escribe **no lee** (la RLS le pide ver la fila para editarla), y quien sólo
mueve tampoco. `china_quote_units` la lee además quien lee la cotización (es una cantidad). Las políticas
de `china_units` no tienen `INSERT` ni `DELETE`; el historial y la cantidad no se escriben por ninguna.
`verify:leaks` (F28) mide todo esto con roles aditivos de una sola clave.

## La papelera (§2.5)

Las unidades **no son raíz ni hija** de la papelera: tienen plata pagada y un auto en tránsito. Sus FK a
`quotes` y a `catalog_vehicles` son `ON DELETE SET NULL` y se clasifican `queda` en `TRASH_FOREIGN_KEYS`;
mandar el modelo (con su cotización) a la papelera no las esconde, y purgar la cotización borra su fila de
`china_quote_units` (CASCADE) y deja las unidades con su foto y su cliente. Las cuatro funciones `DEFINER`
que leen `quotes` están clasificadas en `trash-readers.ts`: tres la filtran y `enforce_quote_units_floor`
la **tiene que ver** (distingue «alguien baja N» de «la cotización ya no existe»).

## Estructura de carpetas

```
china/
├── README.md
└── lib/
    ├── china-units.sql-parity.test.ts   # el criterio de «terminado» de C2, contra la sonda y el catálogo
    └── china-units-bodies.test.ts       # `quotes` no se toca; delete_china_unit_state, sólo inserciones
```

La sonda de comportamiento es `test/sql-parity/china-units-probe.ts`; la prueba con **dos sesiones**
(que una sonda de una transacción no puede hacer) es `e2e/china-unidades.spec.ts`.

## Dependencias

- **`configuracion`**: las fases y sus reglas (C1), el espejo `CHINA_FLOW_FIELDS` y la fila China del bloque
  «Flujos» de `/configuracion/roles` (`describeRoleInFlows`).
- **`cotizaciones`** (sólo datos, C3 la compone en pantalla): `quotes` de origen China. **No la toca**: ni el
  wizard, ni `saveChinaQuote`, ni `enforce_final_quote_edit`.
- **`leads`**: el cliente de la unidad sale de su lead y el celular respeta `get_lead_phone`.
- **`repuestos`** (C6): el vínculo `part_projects.china_unit_id`, la fase de llegada y viajar juntos.

## Puntos de extensión

- **C3** — la sección `(china)`, `/china`, `/china/unidades/[id]`, el bloque «Unidades China» de la cotización
  (con el panel «Esta venta cubre [N] unidades») y el bloque «Transporte» de la pestaña China. Va con
  `actions/`, `queries/` y el rótulo «Unidad 2 de 3» (un cálculo por `created_at, id`, no una columna).
- **C4** — `china_container_groups`, `set_china_container_transport` y «Marcar llegó» (usa
  `change_china_units_state`).
- **C5** — `china_document_types`, `china_unit_documents` y el requisito de documento; `delete_china_unit`
  suma «sin documentos».
- **C6** — reemplazar `_china_unit_parts_wait_facts`; `delete_china_unit` y `delete_china_unit_state` suman
  «con proyecto» y «esperada por una fase de Repuestos».
- **D1** — `stale_after_days` y `notify_stalled_china_units()`.
