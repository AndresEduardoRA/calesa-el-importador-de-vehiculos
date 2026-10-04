# China

## Propósito

El tercer flujo del sistema: lo que recorre **cada unidad física vendida en una cotización China
final** —de la fábrica al cliente—, agrupable por contenedor. Es la entidad nueva de
`docs/flujos-por-origen.md` (§2): hasta C2 una venta China era sólo una cotización `final`
(`catalog_vehicles` es un catálogo de **modelos**, no de unidades, y `convert_quote_to_sale` no crea
nada para un modelo). Una cotización puede cubrir **varias** unidades.

**Estado: C3, las pantallas.** La sección `(china)` con la hoja `/china` y la ficha
`/china/unidades/[id]`, el bloque «Unidades China» en el detalle de la cotización (con el panel «Esta
venta cubre [N] unidades» y «Crear unidades China») y el ítem de nav ya están. Los contenedores llegan
con C4; los documentos, con C5; la conexión con Repuestos, con C6; la demora, con D1. **El wizard de
cotización no cambia.**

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

## Las pantallas (C3)

Todas pasan por el layout `(china)` (`src/app/(china)/layout.tsx`): `requireProfile()` y
`getEffectivePermissions().has('china.unit.read')` o `notFound()`; chrome reducido como `(repuestos)`
(sidebar con `lib/china-nav.ts`, cajón de móvil). El ítem «China» de la nav principal va por **clave**
(`permission: 'china.unit.read'`), así que un asesor sin la clave —o un dueño simulando asesor— no lo ve.

| Ruta                   | Qué es                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/china`               | La hoja: modelo (con «Unidad 2 de 3»), cliente, VIN, fase, contenedor, naviera, salida y llegada estimada. Filtros en la URL (nuqs + `FilterShell`: fase, cliente, modelo, VIN, contenedor y el buscador). **Mover por lote** con `china.unit.advance`: unidad por unidad, y el resultado dice por qué no se movió cada una (el motivo es el de la base). |
| `/china/unidades/[id]` | La ficha: cabecera (modelo con enlace a `/vehiculos/china/[id]`, cliente, VIN, cotización), **fase y «Avanzar»** con lo que pide la próxima, el **transporte desplegado** (editable con `china.unit.write`), los datos propios y el historial. `?returnTo=` (lo pone la hoja con sus filtros) lo respeta «Volver». Borrar sólo mientras no se movió.      |

**«Avanzar» anticipa lo que pide la próxima fase** (`lib/unit-requirements.ts`, espejo de
`_china_unit_field_is_set`): al elegir una fase lista sus requisitos con lo cargado (✓) y lo que falta (✗), y no deja
mover mientras falte algo que bloquea. Se levanta cargando el dato en las tarjetas de abajo (VIN en «Datos»,
contenedor/naviera/puertos/fechas en «Transporte»): al guardar, la página se vuelve a leer. **La autoridad es la base**:
`change_china_unit_state` evalúa lo mismo, y si rechaza su motivo se muestra tal cual.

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
│   └── quote-units-actions.ts       # setChinaQuoteUnits · createChinaUnits
├── queries/
│   ├── china-flow.ts                # fases, transiciones y requisitos (cache por request)
│   ├── china-units.ts               # la hoja: una página de unidades + hermanas (ordinal) + nombres
│   ├── china-unit-detail.ts         # la ficha
│   ├── china-permissions.ts · china-quote-access.ts
│   └── quote-china-units.client.ts  # el bloque de la cotización (browser)
├── lib/                             # puro: china-filters · china-nav · unit-ordinal · unit-requirements · batch-move ·
│                                    #       quote-units · unit-model · (+ los tests de paridad con el SQL)
├── hooks/use-quote-china-units.ts
└── components/
    ├── nav/ · hoja/ · ficha/        # sidebar y cajón · la hoja con su selección · las tarjetas de la ficha
    └── cotizacion/quote-china-units.tsx
```

La sonda de comportamiento de C2 es `test/sql-parity/china-units-probe.ts`; la de C3, `china-screens-probe.ts` (el
cliente de una venta sin lead, los conteos por fase y los nombres de naviera). La prueba con **dos sesiones** es
`e2e/china-unidades.spec.ts`; las pantallas, `e2e/china-pantallas.spec.ts`.

## Dependencias

- **`configuracion`**: las fases y sus reglas (C1), el espejo `CHINA_FLOW_FIELDS` y la fila China del bloque
  «Flujos» de `/configuracion/roles`; las **opciones de transporte** (`getFlowTransportOptions('china')`,
  `withSavedOption`) de la tarjeta «Transporte». Importa `lib/` y una query puntual, nunca el barrel.
- **`cotizaciones`**: la ranura del bloque «Unidades China» en `quote-quick-drawer` (composición de UI: el drawer
  importa `QuoteChinaUnits` de acá). **No la toca**: ni el wizard, ni `saveChinaQuote`, ni `enforce_final_quote_edit`.
- **`leads`**: el cliente de la unidad sale de su lead (y el celular respeta `get_lead_phone`); sin lead, el nombre
  que se teclea.
- **`vehiculos`**: la ficha enlaza al modelo del catálogo (`/vehiculos/china/[id]`). Sólo un enlace.
- **`repuestos`** (C6): el vínculo `part_projects.china_unit_id`, la fase de llegada y viajar juntos.

## Puntos de extensión

- **C4** — `china_container_groups`, `set_china_container_transport` y `/china/contenedores` con «Marcar llegó» (usa
  `change_china_units_state`; el lote de la hoja ya lo usa). Agrega su ítem a `CHINA_NAV`.
- **C5** — `china_document_types` y su página, `china_unit_documents` y el requisito de documento; `delete_china_unit`
  suma «sin documentos»; la tarjeta de documentos de la ficha.
- **C6** — reemplazar `_china_unit_parts_wait_facts`; `delete_china_unit` y `delete_china_unit_state` suman «con proyecto» y
  «esperada por una fase de Repuestos»; la tarjeta «Repuestos» de la ficha.
- **D1** — `stale_after_days` y `notify_stalled_china_units()`.
