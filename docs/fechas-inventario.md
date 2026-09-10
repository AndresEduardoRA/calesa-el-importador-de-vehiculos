# Inventario de fechas: `<input type="date">` / `datetime-local` → `DateTimePicker`

Inventario previo al reemplazo de todos los `<input type="date">` y
`<input type="datetime-local">` de la app por `DateTimePicker`, con zonas
horarias tratadas en serio. No cambia código: es la foto de dónde estamos
antes de tocar nada.

**Metodología**: relevamiento cruzado en tres frentes — inputs de frontend y
uso de `DateTimePicker`; definiciones SQL y funciones de las 11 columnas
`date` del schema; lectores/escritores TypeScript por columna — seguido de
un intento explícito de refutar cada clasificación (buscar a propósito el
mejor argumento para reclasificar cada columna como INSTANTE) y de
verificación directa sobre `supabase/migrations/` y `src/` para los
hallazgos con más consecuencia.

## 1. Hallazgo principal

**Las 11 columnas clasifican como ETIQUETA DE CALENDARIO. Cero como
INSTANTE** — incluidas las 9 que no estaban puestas en duda de entrada (solo
`auction_date`/`tax_due_date` se sospechaban etiqueta explícitamente; ambas
sospechas se **confirman**, ver §3). Para cada una de las 11 se buscó a
propósito el mejor argumento a favor de reclasificarla como instante; la
tabla de §3 incluye ese argumento y por qué no sobrevive, para que la
conclusión sea verificable columna por columna y no una afirmación de
autoridad.

Consecuencia: no hay ninguna columna que requiera migrar a `timestamptz`, así
que no hay una sección de "qué se rompe al migrar" propiamente dicha — su
equivalente honesto es la columna "mejor contraargumento" de §3.

## 2. Lista A — inputs de fecha/hora en `src/`

### `type="date"` (11 sitios reales, 9 archivos)

| Archivo                                                                          | Campo                                           | Columna destino                                           | Helper de `lib/dates.ts`                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logistica/components/customs-form-modal.tsx`                                    | `accepted_at`                                   | `customs_declarations.accepted_at` (date)                 | No — `.slice(0,10)` manual                                                                                                                                                                  |
| ídem                                                                             | `tax_due_date`                                  | `customs_declarations.tax_due_date` (date)                | No — `.slice(0,10)` manual                                                                                                                                                                  |
| `logistica/components/shipment-form-modal.tsx`                                   | `departure_at`                                  | `shipments.departure_at` (**timestamptz**)                | No — bug, ver §4                                                                                                                                                                            |
| ídem                                                                             | `eta`                                           | `shipments.eta` (**timestamptz**)                         | No — bug, ver §4                                                                                                                                                                            |
| ídem                                                                             | `arrived_at`                                    | `shipments.arrived_at` (**timestamptz**)                  | No — bug, ver §4                                                                                                                                                                            |
| `logistica/components/customs-page/allocate-expense-modal.tsx`                   | `expenseDate`                                   | `vehicle_expenses.expense_date` (date)                    | Sí — `boliviaToday()`                                                                                                                                                                       |
| `logistica/components/shipment-page/prorate-freight-modal.tsx`                   | `expenseDate`                                   | `vehicle_expenses.expense_date` (date)                    | Sí — `boliviaToday()`                                                                                                                                                                       |
| `vehiculos/components/vehicle-detail/expense-form-modal.tsx`                     | `expense_date`                                  | `vehicle_expenses.expense_date` (date)                    | Sí — `boliviaToday()`                                                                                                                                                                       |
| `vehiculos/components/vehicle-detail/add-payment.tsx`                            | `payment_date`                                  | `vehicle_payments.payment_date` (date)                    | Sí — `boliviaToday()`                                                                                                                                                                       |
| `cotizaciones/components/invoice-tab.tsx`                                        | `invoice_date` (controlado, `value`/`onChange`) | `quotes.invoice_date` (date)                              | No, pero no lo necesita (siempre llega prellenado desde el wizard)                                                                                                                          |
| `cotizaciones/components/quote-quick-drawer/comprobantes-tab.tsx` (`IssueModal`) | `issued_at`                                     | `quote_invoices.issued_at` (date, `DEFAULT CURRENT_DATE`) | **No — bug de default:** `new Date().toISOString().slice(0,10)` en vez de `boliviaToday()`; se corre de día cerca de medianoche Bolivia (antipatrón que el propio `lib/dates.ts` documenta) |

### `type="datetime-local"` (7 sitios reales, todos ya vía helper)

| Archivo                                                                 | Campo         | Columna destino                                |
| ----------------------------------------------------------------------- | ------------- | ---------------------------------------------- |
| `leads/components/lead-detail/edit-follow-up-button.tsx`                | `reminder_at` | `follow_ups.reminder_at` (timestamptz)         |
| `leads/components/lead-detail/add-follow-up.tsx`                        | `reminder_at` | `follow_ups.reminder_at`                       |
| `vehiculos/components/vehicle-detail/add-vehicle-follow-up.tsx`         | `reminder_at` | `vehicle_follow_ups.reminder_at` (timestamptz) |
| `vehiculos/components/vehicle-detail/edit-vehicle-follow-up-button.tsx` | `reminder_at` | `vehicle_follow_ups.reminder_at`               |
| `chat/components/message-timeline/chat-create-modal.tsx`                | `starts_at`   | `events.starts_at` (timestamptz)               |
| ídem                                                                    | `ends_at`     | `events.ends_at` (timestamptz)                 |
| ídem                                                                    | `due_at`      | `tasks.due_at` (timestamptz)                   |

Los 7 pasan por `instantToLocalInput`/`localInputToISO` de `lib/dates.ts` —
ningún bug de tipo ni de construcción manual en este grupo.

### `DateTimePicker` (7 usos, 5 archivos)

| Archivo                                                                                                                  | Campo                                              | ¿Zona horaria explícita?                                                               |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `components/ui/filters/fields/date-range-field.tsx` (×2, genérico de filtros: leads, logística, vehículos, cotizaciones) | rango "desde"/"hasta" de cada filtro               | No — `mode="date"`, vía `@/lib/filter-params`, no `@/lib/dates`                        |
| `vehiculos/components/vehicle-form/vehicle-auction-card.tsx`                                                             | `auction_end_at`                                   | **Sí** — `EDIT_TZ='America/La_Paz'` fijo + `instantToZonedInput`/`zonedInputToInstant` |
| `share/editor/components/inspector-panel.tsx` (`AuctionFields`)                                                          | override de fecha de subasta en un nodo del editor | **Sí** — `yardTz` dinámico del vehículo + mismos helpers                               |
| `agenda/components/agenda-parts/task-form-fields.tsx`                                                                    | `due_at`                                           | No                                                                                     |
| `agenda/components/agenda-parts/event-form-fields.tsx`                                                                   | `starts_at` / `ends_at`                            | No                                                                                     |

**Sobre la sospecha del usuario ("hoy los únicos que manejan zona explícita
son los de subasta"): confirmada**, con un matiz — ni siquiera el filtro de
fecha de subasta (`auctionFrom`/`auctionTo`, misma columna `auction_end_at`)
pasa zona horaria. El tratamiento especial de zona aparece únicamente en los
dos flujos de **edición** de un instante absoluto (los de arriba marcados
Sí), no en su filtrado ni en su agenda. El componente en sí no tiene ninguna
prop de zona — su interfaz (`DateTimePickerProps`) es un destructuring
cerrado sin `...rest`, así que ningún call-site podría pasarle una aunque
quisiera; toda conversión de zona ocurre **por fuera**, envolviendo
`value`/`onChange`.

Duplicación adyacente (no es un input, pero es relevante): `task-form-fields.tsx`
y `event-form-fields.tsx` reimplementan localmente `parseLocalInput`/
`toLocalInputValue` en vez de importar `localInputToISO`/`instantToLocalInput`
de `lib/dates.ts` — el propio JSDoc cita el nombre "canónico" sin importarlo.

## 3. Lista B — clasificación de las 11 columnas `date`

Las 11 nacen en la migración-squash `20260907123007_remote_schema.sql`;
ninguna tuvo un `ALTER TABLE` posterior.

| Columna (tabla)                         | Tipo / default                                                          | Mejor contraargumento (INSTANTE) probado                                                                                                                                                                                                                             | Por qué no sobrevive                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Veredicto                               |
| --------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `public_started_at` (`profiles`)        | nullable, sin default                                                   | El cálculo de "N años acompañando importaciones" necesitaría precisión de mes/día.                                                                                                                                                                                   | Cero uso en TypeScript — el propio `README` de `perfil` lo documenta: "existen en la BD sin usar en ningún lado del código". Solo la lee `web.asesores` (vista pública), cruda, como `desde`.                                                                                                                                                                                                                                                                                    | **ETIQUETA**                            |
| `accepted_at` (`customs_declarations`)  | nullable, sin default                                                   | Un corte horario aduanero correría el inicio del plazo al día hábil siguiente.                                                                                                                                                                                       | `tax_due_date` no se deriva de `accepted_at` en SQL — se guarda ya calculada (comment: "los días hábiles dependen de feriados que el sistema no modela"). Un humano tipea ambas por separado desde una DUI física, que solo tiene fecha, nunca hora.                                                                                                                                                                                                                             | **ETIQUETA**                            |
| `tax_due_date` (`customs_declarations`) | nullable, sin default; índice parcial                                   | El aviso de vencimiento debería escalar por horas restantes, no solo por días.                                                                                                                                                                                       | Toda comparación SQL (`notify_customs_tax_due`, `logistics_customs_tax_status`, `logistics_inbox_facts`, dashboard) es `<=`/`>=`/resta contra `current_date`; cron diario, urgencia graduada en días (`logistics_tax_due_warn_days`). _Sospecha del usuario: **confirmada.**_                                                                                                                                                                                                    | **ETIQUETA**                            |
| `auction_date` (`vehicles`)             | nullable, sin default; sin `COMMENT` propio (`auction_end_at` sí tiene) | El más fuerte de los 11: `vehicles-list.ts:182` hace `.order('auction_date')` **sin** el `COALESCE` que sí usa `quote_picker_vehicles.auction_sort_at` — dos subastas el mismo día calendario pero horas distintas quedan en orden arbitrario en la lista "próxima". | No justifica reclasificar la columna: el dato preciso ya vive en `auction_end_at`/`auction_end_utc` (timestamptz); `auction_date` es su último fallback dentro del `COALESCE` y ni siquiera se edita directo — es un `<input type="hidden">` derivado con `formatInTimeZone`. _Sospecha del usuario: **confirmada.**_ El `.order()` sin coalesce sí es un bug real y separado (§3.1).                                                                                            | **ETIQUETA**                            |
| `issued_at` (`quote_invoices`)          | `DEFAULT CURRENT_DATE NOT NULL`                                         | Facturación electrónica (SIN/CUF) exigiría timestamp exacto de emisión.                                                                                                                                                                                              | El `COMMENT ON TABLE` aclara que **no** es el documento fiscal del SIN — es un comprobante interno con numeración propia (`series`+`number`); ya existe `created_at` (timestamptz) para cualquier auditoría real. Cero funciones/vistas SQL la usan.                                                                                                                                                                                                                             | **ETIQUETA** (+ bug de default UTC, §2) |
| `issued_at` (`vehicle_documents`)       | nullable, sin default                                                   | Cadena de custodia documental necesitaría la hora exacta de recepción.                                                                                                                                                                                               | La misma tabla ya separa las dos categorías: `reviewed_at`/`created_at`/`updated_at`/`deleted_at` son timestamptz (eventos digitales); `issued_at`/`received_at` son `date` (hechos de papel). Solo las lee `web.portal_snapshot()`; nadie las escribe en TypeScript.                                                                                                                                                                                                            | **ETIQUETA**                            |
| `received_at` (`vehicle_documents`)     | nullable, sin default                                                   | (columna hermana de la anterior, mismo argumento)                                                                                                                                                                                                                    | (mismo razonamiento)                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **ETIQUETA**                            |
| `invoice_date` (`quotes`)               | nullable, sin default                                                   | Aging de cuentas por pagar, simétrico al aging de cobros.                                                                                                                                                                                                            | Los 7 archivos que la tocan son solo asignación/lectura/prefill — cero aritmética de fechas, cero función SQL. Esa feature no existe hoy. El propio código aclara (`invoice-tab.tsx`): es el dato de una factura de un tercero, tipeada a mano para registrar un costo.                                                                                                                                                                                                          | **ETIQUETA**                            |
| `sale_date` (`sales`)                   | `DEFAULT CURRENT_DATE NOT NULL`                                         | El `ORDER BY sale_date DESC, created_at DESC` de `get_vehicle_margin()`/`notify_expense_over_budget()` probaría que hace falta más grano.                                                                                                                            | Es la prueba de lo contrario: ya usan `created_at` (timestamptz) como desempate sin tocar el grano de `sale_date`. Verificado directamente: `convert_quote_to_sale()` — la única función que cierra una venta — nunca hace INSERT en `sales`, solo cambia `quotes.kind` y, si aplica, `office_vehicles.status`; un grep de `.from('sales')` en todo `src/` da 3 resultados, los 3 lecturas. **Hoy no existe ningún punto de escritura para `sales`/`sale_date` en toda la app.** | **ETIQUETA** (sin escritura hoy)        |
| `expense_date` (`vehicle_expenses`)     | `DEFAULT CURRENT_DATE NOT NULL`                                         | El prorrateo de un mismo flete entre N vehículos necesitaría saber qué fila se creó primero.                                                                                                                                                                         | `logistics_customs_tax_status()` agrega con `MAX(expense_date)` (el empate no importa); los reportes financieros agregan por mes (rango `gte`/`lt`, día alcanza).                                                                                                                                                                                                                                                                                                                | **ETIQUETA**                            |
| `payment_date` (`vehicle_payments`)     | `DEFAULT CURRENT_DATE NOT NULL`, índice                                 | Eco más débil de `auction_date`: dos `.order('payment_date')` sin desempate por `created_at`.                                                                                                                                                                        | `get_analytics()` recibe un rango `timestamptz` pero lo **castea a `::date`** antes de comparar — el propio autor del SQL ya sabe que es de día. A diferencia de la subasta, ningún cálculo depende del orden intra-día (son listados/reportes; `concept` ya distingue los pagos).                                                                                                                                                                                               | **ETIQUETA**                            |

**Contraste con una columna hermana que sí es timestamptz**: incluso el
único consumidor SQL de `shipments.eta` (`logistics_inbox_facts`) la castea
con `(sh.eta at time zone 'America/La_Paz')::date` antes de comparar, y
ningún punto de la UI la muestra con hora (`fmtDateTime` nunca se usa para
`departure_at`/`eta`/`arrived_at`, solo `fmtDate`). Aun donde sí hay una
columna instante de verdad, el negocio la consume a nivel de día — dato
relevante para §4.

### 3.1 Hallazgos colaterales

No pedidos explícitamente, pero surgieron del mismo relevamiento, están
verificados, y no cambian el veredicto de ninguna columna:

1. `vehiculos/queries/vehicles-list.ts:182` — `.order('auction_date', {
ascending: true })` sin el `COALESCE(auction_end_at, auction_end_utc,
auction_date)` que sí usa `quote_picker_vehicles.auction_sort_at`. Bug de
   orden real (afecta el filtro "próxima" de subastas), bajo riesgo/alto
   valor, independiente de este roadmap.
2. `notify_customs_tax_due()` es la única función de su familia que calcula
   "hoy" con `current_date` del servidor en vez de recibir `p_today` desde
   `boliviaToday()`, como sí hacen `logistics_customs_tax_status()` /
   `logistics_inbox_facts()` (comentario propio de esa función hermana: "en
   UTC-4 un día «cierra» a las 20:00 hora local; el default `current_date`
   es del servidor y sirve solo para consultas sueltas desde psql").
3. `agenda/components/agenda-parts/{task,event}-form-fields.tsx`
   reimplementan localmente `parseLocalInput`/`toLocalInputValue` (ver §2).
4. `src/lib/filter-params.ts` define su propia `parseDateOnly` privada, casi
   idéntica a la exportada en `lib/dates.ts`, sin importarla.

## 4. El otro lado — `timestamptz` editados con input de solo fecha

**Confirmado y con consecuencia real**: `shipments.departure_at`,
`shipments.eta` y `shipments.arrived_at` (las tres timestamptz) se editan en
`shipment-form-modal.tsx` con `<input type="date">`, `defaultValue` con
`.slice(0,10)`; el `FormData` crudo (`"YYYY-MM-DD"`) se inserta directo
contra la columna en `shipments-actions.ts`, sin pasar por ningún helper de
`lib/dates.ts`. Postgres interpreta ese string como medianoche UTC; al
mostrarlo de vuelta con `fmtDate()` (que convierte a America/La_Paz, UTC-4),
el día calendario sale corrido **un día antes** del que el usuario tipeó.

Puntos de display afectados: `shipment-card.tsx:95`,
`shipment-page/shipment-data-card.tsx:58-60`, y la superficie **externa**
`web.portal_snapshot()` (lo que el cliente ve en su portal de seguimiento).

Segunda instancia del mismo bug, otro disparador: `markShipmentArrived()`
(`shipments-actions.ts:334`) hace `.update({ arrived_at: boliviaToday()
})` — un helper pensado para columnas `date` alimentando directo una
columna timestamptz.

## 5. ¿`DateTimePicker` sirve tal cual?

- **Modo sin hora**: sí, ya existe (`mode="date"`) — oculta los selects de
  hora/minuto, cambia el ícono, cierra el popover al elegir día. No falta
  nada para este caso.
- **Selector de zona**: no existe como prop del componente, por diseño (API
  cerrada, sin `...rest`; opera 100% sobre `Date` nativo del navegador —
  `getHours`/`setHours`, sin ninguna librería de zonas). **Recomendación: no
  agregarla.** Mantener el patrón ya usado en los 2 sitios de subasta:
  envolver desde afuera con `instantToZonedInput`/`zonedInputToInstant` de
  `lib/dates.ts`. Meter zona horaria adentro del componente obligaría a
  duplicar ahí lo que ese módulo ya hace (un solo lugar, testeable, ya
  documentado) para resolver un problema que hoy solo tienen 2 de 7 sitios —
  los demás (`due_at`, `starts_at`, `ends_at`, y los `reminder_at` de
  leads/vehículos si algún día migran a este componente) son negocio 100%
  Bolivia editado por staff en Bolivia: hora-local-del-navegador ya es
  hora-de-negocio, sin ambigüedad que resolver.
- El problema real de esos sitios no es de props: es la duplicación de
  `parseLocalInput`/`toLocalInputValue` (§3.1.3) — una capa distinta, se
  corrige aparte.

## 6. Orden de ejecución (menor a mayor riesgo)

**Sin ninguna acción pendiente** (su veredicto de ETIQUETA no requiere
trabajo de UI): `public_started_at` (sin uso en TS), `vehicle_documents
.issued_at`/`received_at` (sin punto de escritura en TS), `sale_date` (sin
punto de escritura en TS), `auction_date` (ya no se edita directo — campo
derivado oculto).

**Paso 0 — Elegir una convención de bridging única.** Hoy conviven dos
patrones: no controlado (`defaultValue` + estado `Date` + `<input hidden>`,
ya usado en `task-form-fields.tsx`) y controlado (string ↔ `Date` vía
`parseDateOnly`/`serializeDateOnly`, ya exportados por `lib/dates.ts` — no
hay que escribirlos). Terminado: un patrón fijo por variante, para no
reinventarlo en cada uno de los sitios siguientes. Regla transversal:
serializar siempre con `serializeDateOnly`, nunca con
`.toISOString().slice(0,10)` — es exactamente el bug ya presente en
`comprobantes-tab.tsx` (§2).

1. **`add-payment.tsx` → `payment_date`.** Un archivo, un campo, solo
   INSERT. Terminado: guardar un pago, refrescar, la fecha mostrada es la
   elegida. Menor riesgo del roadmap: cero funciones SQL sensibles a hora,
   cero alertas dependen de este dato.
2. **`invoice-tab.tsx` → `invoice_date`.** Controlado, pero reusado sin
   cambios por 3 wizards (USA/China/Office). Terminado: smoke-test en los 3
   flujos, no solo en uno. Cero consumidores SQL — el riesgo acá es de
   superficie de QA, no de consecuencia de negocio.
3. **`expense-form-modal.tsx` + `allocate-expense-modal.tsx` +
   `prorate-freight-modal.tsx` → `expense_date`.** 3 archivos, 2 patrones de
   estado. Terminado: además de la prueba estándar, verificar en
   `/logistica/declaraciones` que el badge "Pagado el ..." (que lee
   `MAX(expense_date)` vía `logistics_customs_tax_status()`) sigue
   mostrando la fecha correcta tras registrar un gasto de la categoría
   "Tributos aduaneros" con el picker nuevo.
4. **`customs-form-modal.tsx` → `accepted_at` + `tax_due_date`.** Mismo
   mecanismo seguro (columna `date`), pero el propio `COMMENT` de
   `tax_due_date` la llama "la alerta de mayor valor del módulo". Terminado:
   confirmar que `notify_customs_tax_due()` (cron diario) lee al día
   siguiente el valor correcto — no alcanza con mirar solo la UI. De paso,
   con el contexto ya cargado: buen momento para corregir el hallazgo
   colateral §3.1.2.
5. **`comprobantes-tab.tsx` → `issued_at` (`quote_invoices`).** Reemplaza el
   input **y** el default roto. Terminado: probar específicamente en la
   ventana de riesgo Bolivia 20:00–23:59 (= UTC del día siguiente), además
   de a media tarde — un test que solo corre de día "pasa" con el bug
   todavía adentro. Primer paso del roadmap donde el criterio de terminado
   es sobre lógica de fechas, no solo cableado del componente.
6. **Bug inverso — `shipments.departure_at`/`eta`/`arrived_at`.** Acá el
   mecanismo deja de ser seguro por diseño: son timestamptz, así que un
   error no queda contenido en la UI, corrompe el dato guardado. Nadie
   muestra hoy la hora de estas 3 columnas y el propio SQL que lee `eta` la
   castea a `::date` (§3), así que la opción de menor cambio (recomendada)
   es `DateTimePicker mode="date"` anclando el día elegido a un instante
   fijo en hora Bolivia (`zonedInputToInstant(parseDateOnly(valor),
'America/La_Paz')` — ambas funciones ya existen en `lib/dates.ts`).
   Alternativa más ambiciosa: `mode="datetime"` con `EDIT_TZ='America/La_Paz'`
   fijo (patrón de `vehicle-auction-card.tsx`), si a futuro el negocio
   quiere capturar la hora real de zarpe/arribo. Elegir la opción de menor
   cambio ahora no bloquea pasar a la más ambiciosa después.
   - **6a — `markShipmentArrived()` primero** (una línea, sin tocar UI):
     prueba el patrón de anclaje en el caso más chico posible antes de
     escalarlo al formulario completo.
   - **6b — los 3 campos de `shipment-form-modal.tsx`.** Terminado: para
     cada campo, guardar y confirmar en `web.portal_snapshot()` (superficie
     externa, cliente real) que el día mostrado es el correcto.
     Explícitamente fuera de alcance de este paso: backfill de las filas ya
     guardadas con el día corrido — decidir un backfill es una decisión de
     datos aparte, de mayor escrutinio que un cambio de UI.

   Este paso va al final del roadmap porque es el único con una columna
   timestamptz real (el error corrompe el dato, no solo la presentación),
   tiene dos write-paths independientes que dejar consistentes entre sí, y
   su lectura llega hasta una pantalla de cliente externo.

**Cerrado (2026-09-09)**: los 11 sitios `type="date"` (9 archivos) están
migrados a `DateTimePicker mode="date"` (`src/components/ui/date-time-picker.tsx`).
El componente ganó el mismo doble modo que ya tenía `SegmentedControl`:
controlado (`value`/`onChange`), o no controlado (`name`+`defaultValue`,
emite un `<input type="hidden">` sincronizado) para los formularios que
leen `new FormData(form)` — así ninguna server action cambió de contrato,
todas siguen recibiendo el mismo string `"YYYY-MM-DD"` de siempre. De paso
se corrigió un recorte real del popover al abrirse dentro de un `Modal`
(`overflow-y-auto`/`overflow-hidden`): pasó de `position: absolute` dentro
del árbol a un portal a `document.body` con `position: fixed`, mismo patrón
que ya usaba `country-dial-code-select.tsx`.

Para `shipments.departure_at`/`eta`/`arrived_at` (paso 6) se tomó la
**opción de menor cambio**: anclar el día elegido a medianoche de Bolivia.
El write-path ya lo hacía desde el commit `91a0e0a` (`parseShipmentFields`
con `boliviaMidnightISO`); ahora la UI lee ese mismo criterio de vuelta con
`boliviaDateKey()` antes de sembrar el picker, en vez del `.slice(0,10)`
anterior. No se migró a `mode="datetime"` con zona horaria explícita — esa
alternativa más ambiciosa (capturar la hora real de zarpe/ETA/arribo) sigue
disponible para más adelante, sin que este cambio la bloquee.

Quedan **abiertos, fuera de este cambio** (documentados en `docs/PLAN.md`,
no tocados a propósito): los 4 hallazgos colaterales de §3.1 (orden sin
`COALESCE` en `vehicles-list.ts:182`; `notify_customs_tax_due()` sin
`p_today`; `parseLocalInput`/`toLocalInputValue` duplicados en agenda;
`parseDateOnly` privada de `filter-params.ts`), el bug de
`notify_shipment_eta_due()`, y el backfill de las filas de `shipments` ya
guardadas con el día corrido (pregunta abierta de §7, sigue sin resolver).

## 7. Preguntas abiertas

- **Shipments, opción A vs. B (§6, paso 6)**: ¿alcanza con anclar el día
  elegido a medianoche Bolivia (mínimo cambio, consistente con que nadie usa
  la hora hoy), o el negocio quiere aprovechar el reemplazo para empezar a
  capturar la hora real de zarpe/ETA/arribo? Cualquiera de las dos es
  compatible con migrar a la otra más adelante.
- **Backfill de `shipments`**: las filas ya guardadas con `departure_at`/
  `eta`/`arrived_at` corridas un día por el bug de §4 no se corrigen solas
  al arreglar el write path. ¿Vale la pena auditar cuántas filas existen
  hoy con ese patrón antes de decidir si se corrigen a mano?
- **Los 4 hallazgos colaterales de §3.1**: ¿se resuelven como parte del
  roadmap de reemplazo (aprovechando que ya se toca el archivo, como sugiere
  el paso 4) o se cargan aparte como tickets independientes?
