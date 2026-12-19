# Compra dealer USA: la pareja, la ficha y la tarjeta

Complemento del [README](../README.md#compra-dealer-usa-dealer), que tiene el cálculo, el tipo de vehículo y las tarifas. Los porqués:
[`DECISIONES.md`](../../../../docs/DECISIONES.md) › «Compra dealer USA».

## La pareja 20/40 pies

### Datos

- Dos filas de `quotes` con el mismo `dealer_pair_id` (sin FK), una de 20 y una de 40 (`dealer_container`). Una suelta lo lleva `NULL`.
- `quotes_check_dealer_pair()` (`CONSTRAINT TRIGGER` diferidos) exige 0 o 2 filas iguales en lo compartido. Por eso se inserta con
  **un solo** `.insert([fila20, fila40])` y se edita con la RPC, no con dos `update`.
- `dealer/lib/dealer-pair-columns.ts` espeja las listas del SQL: compartidas, de ciclo de vida y por contenedor (transporte, export
  híbrido y sus totales). Una columna nueva de `dealerQuoteRow` entra en una lista, en el trigger y en la RPC
  (`dealer-pair.sql-parity`).
- `update_dealer_quote_pair` hace bloqueo optimista con `quotes.updated_at`, la última edición de **contenido** (favorito, reporte y
  vistas no la mueven). El token viaja **como string**: un `Date` pierde los microsegundos y todo guardado daría `PT409`.
- La RPC exige las claves exactas de `DEALER_PAIR_WRITTEN_SHARED_COLUMNS` y `DEALER_PAIR_PER_CONTAINER_COLUMNS`; una columna sin valor
  viaja `null`, nunca ausente.
- Borrar, invalidar y reactivar actúan sobre las dos (`delete_quote`, `set_quote_status`). Reportes, favoritos y adjuntos son por fila.

### Cotizador

- Un hook (`useDealerQuote`) y un componente cubren pareja nueva, pareja existente y suelta. `DealerState.container === null` es la
  pareja.
- `DealerInputs` es el motor de **un** contenedor; `DealerPairInputs` baja a él con `dealerInputsOf`. El export híbrido lo decide el
  tipo, uno para las dos.
- Alta: `saveDealerQuotePair`, que redirige a la de 20 (por `dealer_container`, no por el orden del `RETURNING`).
- Edición: `updateDealerQuotePair`, abriendo por cualquiera de las dos. Con conflicto se deshabilita «Guardar» y se ofrece «Recargar».
  La `key` del switcher lleva `updated_at`: sin remontar, el estado local se quedaría con lo que otro ya pisó.
- En una suelta, cambiar de contenedor repone transporte y export a los de la fórmula, aunque vinieran de una tarifa.
- `dealer_destination` es una foto del nombre (texto, sin FK): editar a mano un transporte lo borra. No sale al cliente.
- «Avanzado» (`AdvancedDealerConfig`) es una sección por origen, no un componente compartido; sus claves son de la serie `dealer`.

### Listado y drawer

- `applyQuoteListOrder` deja las dos filas contiguas, la de 20 primero. `keepPairsTogether` evita partirlas entre páginas (quedan de 19
  a 21 tarjetas; el total cuenta filas).
- Los filtros son por fila: `fetchPairSiblings` hidrata la hermana que falta, acotado a las parejas de la página y en trozos de 100.
  No cuenta en `total`, pero su monto sale en la tarjeta y `?quote=` la abre.
- `QuotePairSwitch` en el drawer: quien lo monta provee `pairSibling` y `onSelectPair` (el chat usa `fetchQuotePairSibling`).
- En citas por nombre (chat) se agrega el contenedor sólo a las parejas (`quoteReferenceLabel`).

## La ficha del catálogo dealer

`quotes.dealer_vehicle_id` apunta a `dealer_vehicles` (FK `RESTRICT`, sólo en dealer). **No es un ancla**: la preventa sigue exigiendo
las tres anclas en `NULL`. Es columna compartida de la pareja. El cotizador la elige en el drawer «Catálogo dealer» (mismo hook que
`/vehiculos`, `useDealerVehicleList`); ahí queda también el título libre para cotizar sin ficha. La lógica es pura
(`dealer/lib/dealer-vehicle-selection.ts`):

- **Elegir** pisa título y «Precio del dealer» (queda «sugerido»); sin precio en la ficha no toca el precio. **Soltar** borra sólo el
  vínculo y la condición.
- **Nuevo / usado**: con los dos precios el asesor elige; con uno entra ése. La condición se guarda en
  `constants_snapshot.dealer_price_condition` y viaja con el vínculo al recotizar y editar, nunca recalculada. Cambiarla pisa el
  precio; editar el precio a mano no la borra.
- **Tipo**: en alta corre `dealerVehicleTypeChange`; al editar una guardada sólo avisa («Aplicar» / «Dejarlo así»). Un tipo que llega
  por URL sin montos pasa por la regla desde los defaults.
- **Montar el cotizador nunca aplica la ficha**: sólo la lee por id para el botón. Si la lectura falla o el id no existe, lo dice; el
  fallo conserva el vínculo.
- Archivada: se conserva y se rotula, no se ofrece para elegir.
- Crear y editar fichas es de dueño y admin **según la perspectiva** (`canManageDealerCatalog`, distinta de `canManageCatalog`, que
  habilita China). La RLS manda.
- Una FK rota (23503) se traduce en `dealer-save-error.ts`.

## Tarjeta, Compartir y prefills

- Plantilla `dealer`: el mismo JSON en `lib/card-templates/seed/dealer.ts`, la migración y `supabase/seed/01_base.sql`
  (`dealer-card-template-seed.test.ts`). `dealerCardParamsFromQuote` es el único lugar que lee columnas para tarjeta, grupos de pago y
  texto. El export híbrido sólo sale con el tipo Híbrido / Eléctrico.
- Compartir: sin vehículo, el texto sale de `ShareableQuote.summary`. «Las dos» (`lib/share-dealer-pair.ts`) arma el `SharePair` sin
  leer nada, sólo si hay un 20 y un 40 de la misma pareja; el panel de acciones y `/compartir/[id]` van con una sola.
- Tasación: precio del dealer, lado EE. UU. y nacionalización; con póliza manual, sin base imponible que mostrar.
- «Cotizar de nuevo» (`dealer/lib/dealer-prefill.ts`) **siempre crea una pareja nueva**: desde una pareja lleva los dos lados (la
  hermana que la pantalla ya tiene); desde una suelta, el suyo y el otro sale de la fórmula. Desde el drawer de un lead no lleva montos.
- Dorados del Excel (TCO 11,84, TCP 12,30, póliza manual): 20 pies, 65.000 y 23.000 dan 109.600; 40 pies, 36.000 y 14.000 dan 63.460
  (`build-quote-dealer.test.ts`, `pnpm verify:formulas`). Cada uno es su propia pareja.
