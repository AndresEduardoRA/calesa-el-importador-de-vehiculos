# Embarques y declaraciones

Parte de [`logistica`](../README.md). El porqué de ambos modelos:
[`DECISIONES.md`](../../../../docs/DECISIONES.md) › «Flujos por origen».

## Embarques: un grupo, no una entidad

Un embarque es el conjunto de vehículos con la misma `vehicle_transport.booking_reference`, sin distinguir mayúsculas ni espacios
(`shipmentGroupKey`). Nace cuando un vehículo recibe la referencia y desaparece cuando ninguno la tiene. La clave no es el
contenedor: se reusa en cada viaje.

`shipments` y `shipment_vehicles` están **congeladas** (sin escrituras; los datos quedan). Sólo se leen para llevar un enlace viejo al
grupo (`legacyShipmentHref`); `test/sql-parity/portal-embarque.sql-parity.test.ts` falla si aparece otro lector de
`shipment_vehicles`.

- La hoja usa `vehicle_shipment_groups` (`INVOKER`), paginada por grupo; muestra los que tienen algún vehículo en fase no final
  (`?terminados=1`, `?fase=`).
- La referencia va como `?ref=` porque un BL puede llevar `/`.
- **«En curso» = fase no final**: son los únicos que se editan o mueven desde el grupo.

| Operación         | Contrato                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Agregar / sacar   | `setVehicleShipmentReference` escribe **sólo** la referencia; si ya tiene otra, avisa «pasa de X a Y»                        |
| Editar transporte | `set_vehicle_shipment_transport`: todos los en curso, todo o nada, `PT409`; exige verlos todos; sin referencia ni contenedor |
| Marcar llegó      | fases a las que el grafo deja ir, `change_vehicle_state()` uno por uno                                                       |
| Prorratear flete  | N gastos; la nota conserva su prefijo (`FREIGHT_NOTE_PREFIX`), que es como se reconocen                                      |
| Documento común   | un objeto en `shipments/ref/<referencia>/…` y N filas                                                                        |

La traba de la ventana de contenedor se anticipa en pantalla (`lockedGroupVehicles`). Un rol que ve una fila fuera de su alcance (por
repuestos) la sigue viendo, con «Editar transporte» deshabilitado y el motivo (`groupScopeNotice`).

Claves: transporte `logistics.transport.write`, flete `logistics.expense.write`, documento `logistics.document.write`.

## Declaraciones (DUI)

Entidad propia (`customs_declarations`, N:M con vehículos, uno activo por vehículo): número, aforo, aceptación, plazo de tributos,
despachante y recinto. **Los montos y archivos no viven acá**: son `vehicle_expenses` y `vehicle_documents` de cada vehículo. No hay
columna de estado, de pago ni de cierre.

- **Ventana**: fuera de `allows_customs_declaration` no se mete, saca ni borra. Los datos se editan siempre.
- **Canal de aforo**: asignado, no se suman ni sacan vehículos (lo aplican las actions y la UI).
- Las fases pueden pedir `customs.dui` y `customs.taxes_paid`; mientras las pidan no se deshace lo que las cumple (23514, con el
  mensaje de la base tal cual).
- Editar exige ver **todos** sus vehículos (`customs_declaration_in_full_scope`).
- Hoja: primero las que tienen vehículos en fases con la ventana abierta; las terminadas sólo con `?terminadas=1`. Dentro, `tax_due_date
ASC NULLS LAST, id` (orden total, para paginar).
- La acción de cada fila la decide `customsRowAction()` y los KPI (informativos) cuentan con la misma función.
- `tax_due_date` se carga, no se deriva: los feriados no están modelados.

### El pago de tributos

«Pagada» está definida **sólo** en `logistics_customs_tax_status()` (tabla, detalle, badge y aviso la leen; TypeScript sólo redacta,
`lib/tax-payment.ts`): cada vehículo activo tiene un gasto vivo de la categoría marcada «Se usa como» Tributos aduaneros.

- Parcial no es pagada; una DUI sin vehículos tampoco.
- Monto sin comprobante es pagada (se avisa la falta); comprobante sin monto, no.

`registerCustomsTaxPayment`: el browser sube sólo el objeto (`uploadCustomsTaxReceipt`; las actions topan en 2 MB); la action
escribe documentos y después gastos, y si los gastos fallan borra los documentos y devuelve el path para quitar el objeto. El vínculo
canónico es `vehicle_expenses.receipt_storage_path`; sin tipo marcado como comprobante no hay copia documental. Pide
`logistics.expense.write`, y `logistics.document.write` para el archivo.

Los tributos se cargan **por vehículo, sin reparto equitativo** (dependen de cada CIF); el flete sí ofrece partes iguales. Por eso
`allocate-expense-modal` y `prorate-freight-modal` no se fusionan.

`verify:customs-tax` compara la RPC con un oráculo y ejerce los bordes.

### Borrar y cerrar

`deleteCustomsDeclarations` libera los vehículos (CASCADE) y **conserva** gastos y documentos. «Cerrar DUI» no escribe en la
declaración: es avanzar de fase sus vehículos con el lote; con tributos sin pagar avisa y no bloquea salvo que la fase destino lo pida.

## Lo compartido (`components/shared/`)

`EntityVehiclesPanel`, `BulkStateChangeModal` y `CommonDocumentModal` sirven a las dos pantallas; la relectura y el preview de lote
están en `queries/bulk-transition.ts`.

- El lote opera sobre **la selección** intersectada con las filas actuales.
- Preview sin mutar → elegir elegibles → aplicar, con resultado por vehículo. **Es parcial a propósito** (una RPC por vehículo, sin
  transacción) y la pantalla lo dice antes de confirmar.
- `change_vehicle_state()` no tiene token de concurrencia y el grafo tiene aristas inversas: al aplicar se relee la fase y, si
  cambió desde el preview, ese vehículo no se toca. Es comprobación de UI, no candado.
- Sólo los requisitos bloqueantes rechazan.
- Los documentos comunes comparten objeto: borrar desde una ficha borra esa fila (suave) y nunca el objeto.
- Fechas: `DateTimePicker mode="date"` y `serializeDateOnly`, nunca `toISOString().slice(0, 10)`.
