# Dashboard

El inicio (`/dashboard`) del admin y del dueño: cola de trabajo de logística y, para el dueño, márgenes y plata comprometida.

Sólo lectura: no tiene mutaciones propias. `app/(dashboard)/dashboard/page.tsx` elige la vista por **perspectiva**
(`getPerspective()`, no el rol real); todo lo que no sea admin u owner va a `/leads`, que es el inicio del asesor (también de un
dueño que lo simula). Cada vista es un Server Component que pide lo suyo en `queries/`.

- `views/admin-view.tsx`: titular (`lib/panel-headline.ts`) y `OperationsOverview`.
- `views/owner-view.tsx`: el titular lidera con la plata, suma `FinanceCards` y debajo el **mismo** `OperationsOverview`.

Lo compartido por las dos vistas es un componente que recibe todo por props: no duplicar JSX entre vistas. El tipo de cambio no
vive aquí: está en el topbar (`components/layout/exchange-rate-widget.tsx`).

## Operaciones

`OperationsOverview` son cuatro KPI, dos tarjetas de insight y «Lo más urgente», con el detalle en drawers. Todo sale de **una
sola** lectura de vehículos (`getAdminOperations`) más las notificaciones operativas sin leer.

### Señales (`queries/admin-operations.ts`)

Una fila por vehículo en fase de tablero con al menos una señal:

| Señal     | Regla                                                 | Espejo de                             |
| --------- | ----------------------------------------------------- | ------------------------------------- |
| `blocked` | `computeTransitionBlock` de algún destino             | `change_vehicle_state()`              |
| `stale`   | `daysInState` > `effectiveStaleThreshold` (0 = nunca) | `notify_stalled_logistics_vehicles()` |

- Los bloqueos incluyen documentos, datos (`kind = 'field'`) y esperas a repuestos (sólo números).
- **No llamar a `getOperationsBoardData`**: no tiene ningún `.limit()`. Aquí el universo lo resuelve el RPC
  `logistics_admin_operations_facts` (`INVOKER`) con tope de 200 (`scanTruncated`), y se devuelven 40 filas (`truncated`).
- El RPC trae sólo los tipos de documento aprobados (distintos, sin `mime_type` ni cantidad): un mínimo, máximo o formato
  incumplido puede no verse aquí aunque la RPC de cambio de fase sí lo rechace.
- `daysInState` está duplicado a propósito con la función SQL del aviso: si divergen, el panel contradice a la campanita.

### Deduplicación (`lib/admin-work-queue.ts`, único lugar)

1. Un array, una fila por vehículo: los bloques son vistas, no consultas.
2. Los bloqueados se parten sin solaparse: con documentos en `uploaded` van a `cola` (nos toca), sin ellos a `tercero`.
   `tercero` es un **proxy**: nada dice de quién depende el bloqueo.
3. Las alertas son el detalle de todas las filas, no un tercer conjunto.
4. Una notificación de un vehículo que ya está en las filas se colapsa en un contador; las demás se listan aparte.

Severidad: `blocked` 4 y `stale` 1; desempate por días y lote.

`queries/admin-queue-notifications.ts` cuenta como trabajo sólo `vehicle_stalled`, `expense_over_budget` y
`auction_ending_soon`, sin leer y de 30 días (25 como máximo). El resto son avisos de la campanita.

`vehicleHref` (`lib/admin-alert-display.ts`) apunta a `/vehiculos/usa/{id}?vtab=logistica`, pero esa ficha no tiene tal tab (cae
en la primera): la logística del vehículo está en `/logistica/vehiculo/{id}`. Embarques y declaraciones no se muestran aquí
(decisión del dueño).

## Los bloques del dueño

- **`getOwnerMargins(mes?)`**: vehículos con venta registrada en el mes. Los montos salen de `getVehicleMargin()`
  (`vehiculos`, RPC `get_vehicle_margin`) y no de una fórmula propia: la definición de margen vive en un solo lugar y
  `logistics.margin.read` sólo se comprueba **dentro del RPC**, no en las RLS de `sales`, `quotes` ni `vehicle_expenses`.
  `sales` no tiene unique por vehículo: se deduplica con el desempate del RPC (`sale_date`, `created_at`). Tope 40.
- **`getOwnerCommittedMoney()`**: gastos vivos de vehículos sin fila en `sales`. Es un **proxy** y la UI lo dice: son gastos
  hechos, no compromisos, no descuenta pagos, y la app no inserta en `sales`, así que sin filas cargadas por fuera es todo el
  gasto. El total sale de todos; el desglose, de los 100 mayores. Pide 5000 gastos, pero PostgREST devuelve 1000 como máximo y
  `truncated` no se enciende.
- Cada bloque se **omite entero** sin su clave (`logistics.margin.read`, `logistics.read.all`): vacío o en cero se leería como
  dato. Sin `read.all` la RLS por vehículo daría una suma parcial, no vacía.
- Etiquetas: aquí «Margen» es `cost_variance_usd` (cotizado − costo real) y «Ganancia» es `margin_usd` (venta − costo real); el
  encabezado lleva la fórmula. Un nulo se escribe en palabras, nunca `$0`.

`/finanzas` consume estas mismas funciones; los drawers de plata enlazan allá.

**`lib/bolivia-month.ts` es el único dueño de la aritmética de meses** (rangos, desplazamiento, etiquetas). Avanza con enteros
sobre el string, no con `Date`; `sales.sale_date` es `date` y se compara `YYYY-MM-DD` contra `YYYY-MM-DD`.

## Drawers por sección

`components/section-drawer/` abre el detalle con `?panel=<id>` (`Drawer` compartido). El botón va en el encabezado, sin envolver
el bloque (tarjetas y tablas ya tienen enlaces), y los `SectionDrawer` se montan fuera de las grillas. El detalle reutiliza el
componente de la sección cuando existe, para que no diverjan. Si hay página propia, el drawer lleva `href`.

## Puntos de extensión

- Dato nuevo: query en `queries/`, componente en `components/`; si es plata, gatearlo y omitir el bloque.
- Señal nueva: `AdminAlertSignal` y `SEVERITY_WEIGHT`, su umbral **espejando la función SQL que emite el aviso**, su etiqueta en
  `lib/admin-alert-display.ts` y su presentación; revisar antes la deduplicación.

## Dependencias

Todo de sólo lectura.

- **`logistica`**: `queries/board-states.ts`, `queries/vehicle-field-facts.ts`, `lib/state-transition.ts`.
- **`configuracion`**: `lib/stale-policy.ts`, `queries/stale-policy.ts`, `lib/flow-fields.ts`.
- **`vehiculos`**: `queries/vehicle-margin.ts`.
- **`auth`**: `requireProfile`, `getEffectivePermissions` (recorte de UI; el candado es la RLS y el gate del RPC).
- La consume **`finanzas`**: queries de márgenes y comprometida, `lib/bolivia-month.ts`, `SectionDrawer`, `InfoModalButton`.
