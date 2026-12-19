# El recorrido de un vehículo USA

De la subasta en Estados Unidos al taller en destino. Las fases son **datos** que se editan en `/configuracion/flujos`: esto describe
el catálogo de `supabase/seed/03_flujos.sql`, y el código nunca depende de sus nombres ni de su orden.

## Reglas del recorrido

- El vehículo nace **sin fase**. Entra con un primer `change_vehicle_state()` a la fase inicial.
- La fase sólo se mueve con un acto explícito (ficha, La cadena, Bandeja, lote o «Marcar llegó»), siempre por esa RPC. Cargar
  transporte, documentos, declaración o chapería no la mueve, y la venta tampoco.
- Dueño y admin pueden mover siempre. En este catálogo el asesor sólo figura en «En subasta».
- Los requisitos bloqueantes se evalúan **al entrar** a la fase.

## Camino

| Fase                   | Para entrar pide                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| En subasta (inicial)   | nada. No es fase logística                                                                                         |
| Pendiente de resultado | nada                                                                                                               |
| Subasta ganada         | «Invoice ganado»                                                                                                   |
| Cancelacion del pago   | «Invoice ganado pagado». Es **pagar por completo** el invoice, no anular                                           |
| Grua EEUU              | nada                                                                                                               |
| Puerto EEUU            | «Autorización previa», «Certificación», fotos antes del puerto de Chile y la referencia de embarque (booking / BL) |
| Traslado EEUU-Chile    | nada                                                                                                               |
| Puerto de Chile        | «SAT» y fotos después de entrar al puerto                                                                          |
| Chaperio               | una espera a los repuestos del vehículo (hoy apunta a su fase inicial, así que no frena)                           |

**La cadena** son las fases logísticas, activas y no finales: de «Pendiente de resultado» a «Chaperio». De «Chaperio» sólo se vuelve a
«Grua EEUU».

## Salidas y fases finales

- Desde «En subasta» o «Pendiente de resultado» se puede pasar a **«Relist»** (final, fuera de la cadena).
- Desde «Pendiente de resultado» se puede volver a «En subasta».
- **«Entrega al cliente»** es final y ninguna transición llega a ella.

## Qué se puede hacer en cada tramo

Hasta «Cancelacion del pago» no se asigna contenedor ni referencia de embarque, ni se mete el vehículo en una declaración de aduana:
esas marcas se encienden desde «Grua EEUU».

## Qué ve el cliente

El sitio público sólo recibe lo que arma `web.portal_snapshot`. De las fases, únicamente las visibles para el cliente y con su rótulo
(en este catálogo, «Entrega al cliente» como «Listo para entrega»). Aparte van el estado y las fechas del embarque si hay referencia,
el número y las fechas de la DUI, y los documentos, novedades y pagos que le correspondan. Nunca proveedores, puertos, naviera,
contenedor ni la referencia de embarque.
