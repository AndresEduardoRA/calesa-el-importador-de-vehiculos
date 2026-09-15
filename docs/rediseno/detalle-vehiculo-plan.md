# Plan de implementación — Detalle logístico de un vehículo

Reconocimiento contra el repo de `docs/rediseno/entrega/detalle-vehiculo.md`
(opción `1a` en escritorio, `2a` en teléfono). **No se escribió nada en
`src/`**; esto es el plan, con ruta y línea.

> **Ojo con la ubicación de la especificación.** El documento declara en su
> línea 3 que su destino es `docs/rediseno/detalle-vehiculo.md`, pero hoy vive
> en `docs/rediseno/entrega/`, carpeta **sin trackear** (`git status` la
> reporta como `?? docs/rediseno/entrega/`). Moverla a su destino es parte del
> primer commit; si no, la especificación de la que cuelga este plan no está
> en el repo.

---

## 0. Lo que hay que decidir antes de escribir código

Un solo bloqueante, y sale de la propia regla de la especificación («Si la
implementación necesita una query nueva, es señal de que algo se entendió mal:
pararse y preguntar»):

**El nombre del cliente de la zona 1 no está en los datos de la página.** Ver
[§3.c](#c-el-hueco-real-el-nombre-del-cliente). Todo lo demás del plan es
ejecutable sin respuesta; esa zona queda con el botón «Viaja con» mostrando
solo embarque y DUI hasta que se resuelva.

---

## 1. `blockedReasons`: ¿fase destino o mezcla?

### Respuesta corta

**Ya son exclusivamente los requisitos de la FASE DESTINO. No mezclan nada de
la fase actual.** El problema que la especificación reporta —«los bloqueantes
se leen como si fueran de la fase actual»— **no está en el dato: está en la
pantalla**. Ver [§1.4](#14-dónde-está-de-verdad-la-confusión).

### 1.1 Dónde se calculan y con qué forma exacta

`src/features/vehiculos/queries/vehicle-flow.ts:55-61`:

```ts
const blockedReasons: Record<string, string> = {}
for (const target of pageData.targets) {
  const missing = logistics.missingRequirementsByState[target.id]
  if (missing?.length) {
    blockedReasons[target.id] = `Falta: ${missing.join(', ')}`
  }
}
```

- **Forma**: `Record<stateId_DESTINO, string>`, valor `` `Falta: ${nombres.join(', ')}` ``.
- **Clave**: `target.id`, o sea un destino alcanzable
  (`resolveStateTargets`, `src/features/vehiculos/lib/state-targets.ts:21-49`).
  Nunca `currentState.id`.
- **Ausencia de clave = no lo frena ningún documento**, que es distinto de
  «no se puede ir ahí» (eso lo decide la pertenencia a `targets`).

El insumo es `missingRequirementsByState`, en
`src/features/vehiculos/queries/vehicle-logistics.ts:205-217`:

```ts
for (const req of requirements ?? []) {
  if (!req.is_blocking || approvedTypeIds.has(req.document_type_id)) { continue }
  ...
  missingRequirementsByState[req.state_id] = list   // ← clave = state_id del REQUISITO
}
```

Tres predicados, y de dónde sale cada uno:

| Predicado                    | Línea                                                                 |
| ---------------------------- | --------------------------------------------------------------------- |
| requisitos de **ese** estado | `vehicle-logistics.ts:216` — se indexa por `req.state_id`             |
| solo `is_blocking`           | `vehicle-logistics.ts:207`                                            |
| documento `approved`         | `vehicle-logistics.ts:196-200` (`status === 'approved'`)              |
| documento **no borrado**     | `vehicle-logistics.ts:128` (`.is('deleted_at', null)` en el `select`) |

`requirementsByState` (`vehicle-logistics.ts:222-234`) es el otro mapa: **todos**
los requisitos de cada estado, bloqueantes y no, aprobados o no. Es el que
alimenta el checklist, y es el que hay que usar para las filas
`FRENA`/`SUBIDO` de la tarjeta de decisión — pero indexado por el **destino**,
no por `currentState.id`.

### 1.2 Contra `change_vehicle_state()`

`supabase/migrations/20260907123007_remote_schema.sql:1144-1163`:

```sql
select string_agg(dt.name, ', ' order by dt.name)
  into v_missing
  from public.vehicle_state_requirements req
  join public.document_types dt on dt.id = req.document_type_id
 where req.state_id = p_to_state_id          -- ← DESTINO
   and req.is_blocking
   and not exists (
     select 1 from public.vehicle_documents vd
      where vd.vehicle_id = p_vehicle_id
        and vd.document_type_id = req.document_type_id
        and vd.status = 'approved'
        and vd.deleted_at is null
   );
```

**Los cuatro predicados coinciden uno a uno con los de §1.1.** El conjunto de
documentos que el TypeScript lista es exactamente el que el servidor rechaza.

Además, `vehicle_state_requirements` tiene la política de lectura
`USING (true)` (`remote_schema.sql:15666`), así que ningún rol ve menos
requisitos que los que el RPC evalúa: la lista no puede quedar corta por RLS.

### 1.3 Tres bordes en los que la paridad NO es exacta

Ninguno se arregla tocando SQL ni permisos; los tres son de presentación o de
alcance, y el plan los asume declarados.

1. **El orden del listado.** El SQL agrega con `order by dt.name`
   (`remote_schema.sql:1144`); el TypeScript hace `push` en el orden en que
   vuelven las filas, y ese `select`
   (`vehicle-logistics.ts:151-155`) **no tiene `.order()`**. Mismo conjunto,
   orden potencialmente distinto al del mensaje de error del servidor. Como el
   criterio de terminado nº 3 pide que coincida «exactamente», la tarjeta de
   decisión ordena por nombre al renderizar. Una línea, en la capa de vista.

2. **Alcanzable ≠ desbloqueado.** `blockedReasons` solo cubre los `targets`, y
   `resolveStateTargets` (`state-targets.ts:43-48`) filtra por
   `st.allowed_roles` del **estado destino**. El RPC usa
   `coalesce(v_transition.allowed_roles, v_dest.allowed_roles)` y además exime
   incondicionalmente a `owner`/`admin`
   (`remote_schema.sql:1129-1143`). O sea: un destino puede desaparecer de la
   UI por un motivo que **no es un documento**, y la pantalla no lo dice.
   Es preexistente y queda fuera de alcance (no se tocan permisos). La
   consecuencia para el diseño: la tarjeta de decisión afirma cosas sobre
   **documentos**, nunca «no hay nada que te frene», y el error del servidor
   sigue siendo la verdad final (mismo criterio que ya documenta
   `state-changer.tsx:20-28` y `advance-cell.tsx:20-26`).

3. **Sin acceso al vehículo, `blockedReasons` es `{}`.** `hasAccess === false`
   devuelve `EMPTY` (`vehicle-logistics.ts:73-85,108-110`), y con eso el mapa
   queda vacío — que se leería como «nada lo frena». Hoy no llega a pintarse
   porque `VehicleLogisticsDetail` corta antes con el `EmptyState`
   (`vehicle-logistics-detail.tsx:136-144`). **Ese corte temprano se conserva
   tal cual**; es el criterio de terminado nº 4.

### 1.4 Dónde está de verdad la confusión

`vehicle-logistics-detail.tsx:152-157` parte los requisitos de la **fase
actual**:

```ts
const split = splitPhaseRequirements({
  requirements: currentState
    ? (requirementsByState[currentState.id] ?? [])
    : [],
  approvedTypeIds,
})
```

y se los pasa a `PhaseNowCard`, que escribe
(`phase-now-card.tsx:153-158`):

> «Falta {documento}, y **es lo que frena la salida de** {phaseName}.»

Esa frase es la que no es verdad: un requisito `is_blocking` de la fase
**actual** no frena ninguna salida — `change_vehicle_state()` nunca lo mira.
Lo que frena está en `PhaseNextCard` (`phase-next-card.tsx:39-59`), que sí usa
`blockedReasons`… y es la tarjeta hundida, de tono `recessed`, la tercera de
tres (`phase-block-card.tsx:21`).

**Conclusión para el rediseño**: el dato correcto ya baja a la página. Lo que
hay que cambiar es qué se pone al lado del botón, y la frase. Cero queries
nuevas para este punto.

---

## 2. Las 4 zonas de `1a`: qué se reusa, qué se adapta, qué es nuevo

Punto de partida: `src/app/(logistica)/logistica/vehiculo/[id]/page.tsx:139-210`
(cabecera) y `vehicle-logistics-detail.tsx:194-296` (cuerpo).

### Zona 1 — Identidad en una línea

|               | Componente                                                                                                                                                                                                                                                                                         | Ruta                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Tal cual**  | `MarkVisited`, `BackLink`                                                                                                                                                                                                                                                                          | `page.tsx:141-142`                                                                   |
| **Tal cual**  | `StateChanger` completo, detrás de «Mover a otra fase»                                                                                                                                                                                                                                             | `src/features/vehiculos/components/state-changer.tsx:12` — hoy en `page.tsx:166-171` |
| **Tal cual**  | `StatePill` (lo monta el propio `StateChanger`, `state-changer.tsx:61`)                                                                                                                                                                                                                            | `@/components/ui/ui`                                                                 |
| **Se adapta** | El bloque `card` de `page.tsx:145-173`: hoy es lote + badge de pendientes + `h1` + subtítulo + `StateChanger`. Pasa a una línea con `lote · año · VIN` en monoespaciada. El badge «N documento(s) por revisar» (`page.tsx:150-154`) se va: ese número es ahora la carátula del cajón _Documentos_. |                                                                                      |
| **Nuevo**     | `VehicleIdentityBar` en `features/logistica/components/vehicle-page/`                                                                                                                                                                                                                              |                                                                                      |
| **Hueco**     | El botón «Marcela Vaca · MSCU-2026-0512» necesita el nombre del cliente → [§3.c](#c-el-hueco-real-el-nombre-del-cliente)                                                                                                                                                                           |                                                                                      |

### Zona 2 — Riel de 3 fases

|               | Qué                                                                                                                                                                                                                                             | Ruta                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Tal cual**  | `RetiredPhaseNotice` — el caso «ningún nodo en curso» sigue existiendo y sigue necesitando explicarse                                                                                                                                           | `vehicle-page/retired-phase-notice.tsx:26`    |
| **Tal cual**  | `LogisticsStepper` — **no se borra**: se muda al cajón _Bitácora_. Ya acepta `title` y `showMeta` (`logistics-stepper.tsx:97-98,107-112`), así que entra sin tocarlo                                                                            | `components/stepper/logistics-stepper.tsx:92` |
| **Tal cual**  | `chainStanding`, `remainingSteps`, `journeyElapsedDays`                                                                                                                                                                                         | `logistica/lib/vehicle-journey.ts:28,62,85`   |
| **Se adapta** | `PhaseHeaderRow`: su cálculo de `ratio` / `overAverage` y la frase «`N d · lo normal acá son M`» (`phase-header-row.tsx:45-72`) es exactamente la línea de meta que pide el riel. **Se extrae ese cálculo a `lib/`**, y el componente se retira | `vehicle-page/phase-header-row.tsx`           |
| **Se adapta** | La búsqueda de la fase anterior de `vehicle-logistics-detail.tsx:163-170` («la última `completo` hacia atrás, no la última del historial» — el comentario explica por qué, y el motivo sigue vigente)                                           |                                               |
| **Nuevo**     | `PhaseRail` (3 columnas en `lg`, 3 filas apiladas debajo — traducción obligatoria `2a`)                                                                                                                                                         | `logistica/components/vehicle-page/`          |
| **Nuevo**     | Helper puro que devuelve `{ anterior, actual, siguiente }` con su `n/total`, su promedio y su meta, en `logistica/lib/vehicle-journey.ts`, con test                                                                                             |                                               |

El paso `n/12` sale de `steps.findIndex(s => s.status === 'en_curso')` +
`steps.length` — no de una constante: `RetiredPhaseNotice` ya documenta por qué
el 12 no se escribe a mano (`retired-phase-notice.tsx:35-39`).

### Zona 3 — Tarjeta de decisión

|               | Qué                                                                                                                                                                                                                                                                  | Ruta                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Tal cual**  | `splitPhaseRequirements` — parte en `blocking`/`expected`/`done`. Se le pasa `requirementsByState[DESTINO]`, no el de la fase actual                                                                                                                                 | `logistica/lib/vehicle-journey.ts:143`                                                                                       |
| **Tal cual**  | `approvedDocumentTypeIds`                                                                                                                                                                                                                                            | `logistica/lib/document-progress.ts:22`                                                                                      |
| **Tal cual**  | `TypedUploadButton` + `useVehicleDocuments` — el mismo camino de subida tipada del checklist. `phase-now-card.tsx:29-37` argumenta por qué no se abre un segundo camino, y el argumento vale igual acá                                                               | `vehiculos/components/vehicle-detail/document-checklist/typed-upload-button.tsx`, `vehiculos/hooks/use-vehicle-documents.ts` |
| **Tal cual**  | La action `changeVehicleStatePhase`                                                                                                                                                                                                                                  | `logistica/actions/actions.ts` — hoy atada en `page.tsx:170`                                                                 |
| **Se adapta** | `PhaseNextCard` (`phase-next-card.tsx:23-61`) es lo más parecido que existe, pero enumera **todos** los destinos en tono hundido. La nueva tarjeta habla de **un** destino, con una fila por requisito. Se hereda su copy y su criterio de fuentes, no el componente |
| **Se adapta** | `PhaseNowCard:112-124` (`statusNote`) y `:70-75` (`latestByType`) — es lo que produce el «SUBIDO» de cada fila. Se porta, y el componente se retira                                                                                                                  |
| **Nuevo**     | `DecisionCard` (borde índigo, única con sombra)                                                                                                                                                                                                                      | `logistica/components/vehicle-page/`                                                                                         |
| **Nuevo**     | `AdvancePanel` — el paso guiado. `Drawer side="right" size="md"` da `max-w-md` = 448 px (`components/ui/drawer.tsx:12,171-174`); el prototipo pide 452 px. **Se usa el `size` existente**, no un ancho a medida: 4 px no justifican un valor suelto                  |
| **Nuevo**     | La nota del cambio: hoy la pide `usePrompt` desde `StateChanger` (`state-changer.tsx:44-46`). En el paso guiado va como campo del panel, y se confirma ahí — «nada se mueve hasta confirmar»                                                                         |

Elegir el destino: ver [§3.b](#b-transitionsfrom-no-baja-a-la-página).

### Zona 4 — Los cuatro cajones

Decisión 2 de la especificación: los paneles se montan **sin reescribirse**.
Todos son componentes cliente con `router.refresh()`, y todos ya viven dentro
de un `Drawer` en otra superficie del módulo, así que el patrón está probado.

| Cajón          | Contenido (tal cual)                                                                                                                  | Carátula                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Documentos** | `DocumentChecklistPanel` (`document-checklist/document-checklist-panel.tsx:36`)                                                       | `computeDocumentProgress` (`document-progress.ts:53`) + `logistics.pendingReviewCount` (`vehicle-logistics.ts:268`) |
| **Plata**      | `ExpensesPanel` (`expenses-panel.tsx:25`) + `MarginCard` (`margin-card.tsx:15`)                                                       | suma de `expenses.amount_usd` + `margin.quotedTotalUsd` / `margin.marginUsd` (`vehicle-margin.ts:5-19`)             |
| **Viaja con**  | `BelongsToCard` (`vehicle-page/belongs-to-card.tsx:25`) + `VehicleRelationsSection` (`vehicle-page/vehicle-relations-section.tsx:23`) | `activeShipment.reference`, `activeCustomsDeclaration.duiNumber`, `customsTaxDue` (`page.tsx:100-108`)              |
| **Bitácora**   | `VehicleStateHistoryCard` (`vehiculos/components/vehicle-detail-sections/vehicle-state-history-card.tsx:7`) + `LogisticsStepper`      | `steps` recorridos, `journeyElapsedDays`, `history[0].changed_at`                                                   |

**Nuevo**: el contenedor (`VehicleDrawerGrid` + `DrawerTile`), y el cambio de
`Drawer side="right"` en escritorio a `side="bottom"` por debajo de `lg` — el
mismo criterio que ya aplica `FilterShell` (`filter-shell.tsx:295`). El
`Drawer` ya trae `bottom` con `max-h-[85dvh]` y `rounded-t-xl`
(`drawer.tsx:175-178`); el prototipo dice 82 %, **se usa el 85dvh existente**.
Agarradera: el `Drawer` no tiene una, tiene cabecera con título y `×`. Se
mantiene la cabecera; agregar una agarradera sería tocar un componente
compartido por toda la app para una sola pantalla.

#### ⚠ Dos anclas que se rompen al meter los paneles en cajones

Un `Drawer` monta por portal y **solo cuando está abierto**
(`drawer.tsx:158-160`, `if (!mounted) return null`). Un `href="#..."` hacia
adentro de un cajón cerrado no navega a ningún lado:

- `#gastos-panel` — lo define `vehicle-logistics-detail.tsx:280` y lo apunta
  `VehicleQuickLinks` (`vehicle-quick-links.tsx:52`).
- `#relaciones` (`RELATIONS_ANCHOR`, `page.tsx:25,199`) — lo apunta
  `BelongsToCard` en su fila «Cliente y cotizaciones»
  (`belongs-to-card.tsx:73-78`, vía `relationsAnchor`).

Las dos pasan de ancla a **callback que abre el cajón**. `BelongsToCard` recibe
hoy `relationsAnchor: string`; cambia a un handler. Es la única modificación de
contrato de un componente que la decisión 2 declara «tal cual» — vale la pena
anotarla porque el compilador la va a encontrar igual.

---

## 3. ¿Alcanza `getVehicleFlow()` + `getAvgDaysByPhase()`?

**Casi. Dos ajustes sin query nueva y un hueco real que hay que preguntar.**

Lo que hoy baja (`vehicle-flow.ts:16-23` + `page.tsx:67-130`):
`pageData` (`vehicle`, `allStates`, `currentState`, `targets`, `history`),
`logistics` (documentos, gastos, catálogos, los dos mapas de requisitos,
`pendingReviewCount`, embarque y DUI activos), `blockedReasons`, `steps`,
más `phaseDurations`, `customsTaxDue`, `margin`, `permissions`.

Contrastado contra la tabla de la especificación, **todo está**, con estas
correcciones:

### a. El promedio por fase ya baja entero; la página lo achica

`getAvgDaysByPhase()` devuelve **una fila por fase**
(`logistics-metrics.ts:59-98`), pero `page.tsx:122-125` se queda con un solo
número (`avgDaysInCurrentPhase`). El riel necesita también el de la fase
anterior y el de la siguiente. **Se baja `phaseDurations` completo** en vez de
un escalar. Cero queries nuevas: es la misma llamada que ya se hace.

### b. `transitionsFrom` no baja a la página

`nextBoardPhase()` (`logistica/lib/next-phase.ts:25`) es la regla del camino
feliz, y `next-phase.ts:20-23` dice por qué importa que sea **una sola**: espeja
el CTE `next_phase` de `logistics_chain_summary()`
(`supabase/migrations/20260907170000_chain_summary.sql`), o sea lo que muestra
`/logistica/cadena`. Si esta pantalla elige el destino con otra regla, las dos
pantallas nombran fases distintas para el mismo vehículo.

El problema: `nextBoardPhase` pide un `Map<string, Set<string>>` de
transiciones, y `getVehicleLogisticsPageData` **lee
`vehicle_state_transitions` (`vehicle-logistics-page.ts:76-79`) pero no lo
devuelve** — solo devuelve `targets` ya resueltos.

Dos salidas, ninguna con query nueva:

1. **Derivar el destino de `targets`** (el de menor `sort_order` mayor al
   actual entre los que son fase de tablero). Diferencia real: `targets` ya
   viene filtrado por `allowed_roles` (`state-targets.ts:43-48`), así que para
   un usuario sin el rol el riel mostraría «no hay siguiente» cuando sí la hay.
2. **Recomendada — que `getVehicleFlow` devuelva también el `Map`.** Se arma
   con filas que esa query **ya trae**, así que no agrega ni una ida a la base,
   y habilita llamar a `nextBoardPhase()`, que ya tiene 7 casos de test
   (`next-phase.test.ts:47-104`).

### c. El hueco real: el nombre del cliente

La zona 1 pide un botón «**Marcela Vaca** · MSCU-2026-0512». La referencia del
embarque está (`logistics.activeShipment.reference`). **El nombre del cliente
no.**

- `getVehicleLogisticsPageData` selecciona
  `id, lot, name, vin, year, current_state_id` (`vehicle-logistics-page.ts:58`)
  — ni `current_lead_id` ni nada del lead.
- `LogisticsDrawerContext` no trae nombres
  (`logistics-drawer-context.ts:11-22`): es usuario, rol, permisos y tipo de
  cambio.
- Hoy ese nombre se obtiene **en el cliente y en dos saltos**, dentro de
  `VehicleRelationsTab`: `fetchVehicleFull(vehicleId)` →
  `vehicle.current_lead_id` → `fetchLeadFull(leadId)` → `lead.full_name`
  (`vehicle-page/relations-tab.tsx:137-163`, pintado en `:210`).

Poner eso en un botón de la cabecera de un Server Component significaría dos
round-trips de cliente en cada carga para rotular un botón.

**La opción más barata que no es una query nueva**: agregar `current_lead_id` y
un embed `lead:leads(full_name)` al `select` de `vehicles` que
`vehicle-logistics-page.ts:56-61` **ya está haciendo**. Es una columna más y un
embed en una consulta existente, no una consulta nueva, y la visibilidad no
cambia (la RLS de `leads` sigue aplicando, igual que en el `fetchLeadFull`
actual).

**Aun así, la especificación pide pararse y preguntar antes de tocar datos.
→ Pregunta abierta nº 1.** Si la respuesta es no, el botón muestra solo
embarque y DUI, y el nombre del cliente sigue viviendo dentro del cajón
_Viaja con_, donde `VehicleRelationsSection` ya lo trae.

### d. Dos derivaciones que hay que extraer, no duplicar

- **`computeDocumentProgress`** (`document-progress.ts:53`) quiere
  `requirements: { state_id, document_type_id }[]` **plano**; la página tiene
  `requirementsByState` indexado. Aplanar son tres líneas — pero hay que
  hacerlo una vez, no en cada carátula.
- **«El documento vigente de cada tipo»** (para el `SUBIDO`/`Volver a subir`)
  está derivado **inline en dos lugares**: `phase-now-card.tsx:70-75` y
  `document-checklist-panel.tsx:78-81`. La tarjeta de decisión sería la
  tercera. Se extrae `latestDocumentByType()` a
  `logistica/lib/document-progress.ts` — dirección permitida (`logistica`
  expone, `vehiculos` consume), junto a `approvedDocumentTypeIds`, que es su
  hermano exacto.

---

## 4. Componentes que quedan huérfanos

Regla usada: el símbolo se buscó en `src` y `test`; se descartaron las
menciones en JSDoc (varias, p. ej. `logistics-stepper.tsx:85` nombra a
`RetiredPhaseNotice` en prosa, no lo importa).

### Quedan huérfanos — solo los importa `vehicle-logistics-detail.tsx`

| Archivo                              | Único importador                   | Nota                                                                                                                                          |
| ------------------------------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicle-page/phase-header-row.tsx`  | `vehicle-logistics-detail.tsx:212` | Extraer antes su cálculo de promedio/ratio (`:45-55`)                                                                                         |
| `vehicle-page/phase-before-card.tsx` | `vehicle-logistics-detail.tsx:221` | Exporta además el tipo `PhaseSpendRow`, importado en `:34`. Su contenido (entrada a la fase, gasto por categoría) pasa a _Bitácora_ y _Plata_ |
| `vehicle-page/phase-now-card.tsx`    | `vehicle-logistics-detail.tsx:226` | **Portar primero** `TypedUploadButton`/`statusNote`/`latestByType` al paso guiado                                                             |
| `vehicle-page/phase-next-card.tsx`   | `vehicle-logistics-detail.tsx:234` | Su copy alimenta la tarjeta de decisión                                                                                                       |
| `vehicle-page/phase-block-card.tsx`  | **solo** los tres anteriores       | `PhaseBlockCard`/`PhaseBlockItem`/`PhaseBlockEmpty` + tipos `PhaseBlockTone`/`PhaseItemTone`. Huérfano **si y solo si** se van los tres       |

Hay que tocar además `vehicle-page/index.ts:2-5` (el barrel exporta los cuatro)
y `logistica/README.md:106`, que describe la carpeta como «Antes/Ahora/Después,
fila de fase, Pertenece a, aviso de fase».

**ESLint no detecta un archivo entero muerto**: el borrado es explícito, y la
comprobación es un `grep` por símbolo al cerrar.

### **No** son huérfanos — no tocarlos

| Componente                                      | Quién más lo importa                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LogisticsStepper`                              | `flow-explainer/phase-list.tsx`, `flow-explainer/cadena-tab.tsx`, `shipment-page/shipment-stepper.tsx`, y el barrel `logistica/components/index.ts:14`. Acá se muda al cajón _Bitácora_                                                                                                                                                                                                                       |
| `LogisticsMiniStepper`                          | `vehiculos/components/vehicle-detail/logistics-reference.tsx` — la referencia de solo lectura de la ficha comercial, explícitamente fuera de alcance                                                                                                                                                                                                                                                          |
| `LogisticsStepRow` / `STEP_STATUS_LABEL`        | `components/ui/documents-progress-meter.tsx` y `logistics-stepper.tsx:8`                                                                                                                                                                                                                                                                                                                                      |
| `BelongsToCard`                                 | Se queda: es el contenido del cajón _Viaja con_. Solo cambia `relationsAnchor` (ver §2, zona 4)                                                                                                                                                                                                                                                                                                               |
| `RetiredPhaseNotice`                            | Se queda: sigue arriba del riel                                                                                                                                                                                                                                                                                                                                                                               |
| `VehicleRelationsSection`                       | Lo monta **`page.tsx:201-204`**, no el detalle. Se queda                                                                                                                                                                                                                                                                                                                                                      |
| `relations-tab.tsx` + `vehicle-page/relations/` | Cuelgan de `VehicleRelationsSection`                                                                                                                                                                                                                                                                                                                                                                          |
| `StateChanger`                                  | Solo dos importadores reales: `page.tsx:5` y `vehiculos/usa/[id]/page.tsx:23`. Se queda en los dos                                                                                                                                                                                                                                                                                                            |
| `VehicleQuickLinks`                             | **A decidir.** Sus 4 atajos (`vehicle-quick-links.tsx:38-65`) son Ficha comercial · Archivos · Gastos · La cadena. _Gastos_ pasa a ser el cajón _Plata_ y su `href="#gastos-panel"` se rompe (§2). Propuesta: reducirlo a **Ficha comercial** y **Archivos** —lo que de verdad no está en ninguna otra parte de la pantalla nueva— y devolver _La cadena_ al riel. → **Pregunta abierta nº 2**, no bloqueante |

---

## 5. Tests y `verify:*`

`pnpm test` = `vitest run`, `environment: 'node'` (`vitest.config.ts`), 93
archivos. Hay precedente de test de componente con
`// @vitest-environment jsdom` + `react-dom/client`
(`configuracion/components/flujos/flujos-screen.test.tsx:1`,
`configuracion/components/guias/article-form.test.tsx`) — ese es el molde para
probar la tarjeta de decisión.

### Tocan esta pantalla

| Test                                                                  | Qué fija                                                                                                                     | Pronóstico                                                                            |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `logistica/lib/vehicle-journey.test.ts`                               | `splitPhaseRequirements` (6 casos, `:153-215`), `chainStanding`, `journeyElapsedDays`, `remainingSteps`                      | **Verde y crece.** No cambia ninguna firma; se le suman los casos del helper del riel |
| `logistica/lib/next-phase.test.ts`                                    | `nextBoardPhase`, 7 casos (`:47-104`)                                                                                        | **Verde**, y pasa a ser carga útil de esta pantalla si se adopta §3.b opción 2        |
| `logistica/lib/inbox-buckets.test.ts:273`                             | «pluraliza los documentos que faltan, **que `computeTransitionBlock` no hace**» — fija la redacción del bloqueo              | ⚠ **El único que se puede romper.** Ver abajo                                         |
| `logistica/lib/customs-tax-paid.sql-parity.test.ts`                   | `logistics_customs_tax_status()`, que alimenta `customsTaxDue` (`page.tsx:97-108`) y por lo tanto la carátula de _Viaja con_ | **Verde**: no se toca SQL                                                             |
| `vehiculos/lib/vehicle-document-client-visibility.sql-parity.test.ts` | El toggle «visible al cliente» de `DocumentChecklistRow`, reusado tal cual                                                   | **Verde**                                                                             |
| `test/sql-parity/snapshot-freshness.test.ts`                          | sha256 de `supabase/migrations/*.sql`                                                                                        | **Verde**: sin migraciones, no hay que regenerar el snapshot                          |

**El riesgo concreto**: si el commit de la decisión 3 cambia el texto que
devuelve `computeTransitionBlock` (`state-transition.ts:39`,
`` `Falta: ${...}` ``), `inbox-buckets.test.ts:273` se cae — y con él se caen
de rebote las superficies que consumen ese string
(`logistics-vehicles-list.ts:387`, `entity-vehicle-readiness.ts:106`,
`bulk-transition.ts:206`, `dashboard/queries/admin-operations.ts:285`).
**Recomendación: no tocar el helper; re-redactar en los puntos de render.**

### `verify:*`: ninguno ejercita esta pantalla

Los ocho scripts prueban RPCs y queries contra una base local, no componentes:
`verify:chain-scale` (conteos de la cadena + `getAdminOperations`),
`verify:inbox`, `verify:document-tasks`, `verify:customs-tax`,
y `verify:formulas` / `verify:leaks` / `verify:chat-visibility` /
`verify:appraisal-report`, ajenos al módulo.

- **Ninguno se rompe** con este rediseño: no se toca SQL, ni RLS, ni ninguna
  query de esas rutas.
- **Ninguno entra en el gate por commit** — todos necesitan Supabase local
  levantado.
- El único que vale correr **una vez al cerrar** es `verify:customs-tax`,
  porque su salida (`taxDueLabel`) ahora se muestra en la carátula de un cajón
  y no dentro de una tarjeta lateral.

### Gate por commit (el de `CLAUDE.md`)

`pnpm typecheck` + `pnpm run lint` en **0 errores / 0 warnings** + `pnpm build`

- `pnpm test`. El pre-commit (husky + lint-staged) corre `prettier --write`,
  `eslint --fix` y `typecheck` global por su cuenta.

Ojo con las reglas de tipos que aplican a `src/components`, `src/lib` y a
`vehiculos` (`consistent-type-definitions: interface`, `consistent-type-imports`,
`no-explicit-any`) — **`features/logistica` todavía no está en ese glob**, así
que el código nuevo que vaya ahí no las tiene obligadas, pero conviene
escribirlo como si.

---

## 6. Orden de commits

Siete commits. Cada uno deja la pantalla **funcionando** y pasa el gate; ninguno
toca SQL ni permisos. Mensajes en español, `tipo(scope): descripción`, con la
línea de atribución.

### 0 · (antes de empezar) Resolver la pregunta nº 1

El nombre del cliente (§3.c). No bloquea los commits 1-3.

---

### 1 · `docs(rediseno): especificación y plan del detalle logístico de un vehículo`

Mueve `docs/rediseno/entrega/detalle-vehiculo.md` a su destino declarado
(`docs/rediseno/detalle-vehiculo.md`), suma este plan, y decide qué hacer con
las maquetas `.dc.html` y `support.js` de `entrega/`.

**Terminado**: `git status` limpio; `src/` intacto.

---

### 2 · `feat(logistica): helpers del riel de 3 fases y del documento vigente por tipo`

Solo `logistica/lib/`, todo puro y con test:

- el derivador `{ anterior, actual, siguiente }` con `n/total` y promedio
  (absorbe el cálculo de `phase-header-row.tsx:45-55`),
- `latestDocumentByType()` en `document-progress.ts` (§3.d),
- el aplanado de `requirementsByState` para `computeDocumentProgress`.

Sin cambios de UI.

**Terminado**: casos nuevos verdes; `vehicle-journey.test.ts` y
`next-phase.test.ts` sin tocar y verdes; gate en verde.

---

### 3 · `refactor(vehiculos): getVehicleFlow expone las transiciones y el promedio baja por fase`

- `vehicle-flow.ts` devuelve también `transitionsFrom` (§3.b, opción 2).
- `page.tsx` pasa `phaseDurations` entero en vez de `avgDaysInCurrentPhase`
  (§3.a).

La pantalla se ve **idéntica**. Es el commit que habilita los dos siguientes.

**Terminado**: `pnpm typecheck` localiza cada consumidor; verificado por lectura
que los `select()` de `vehicle-logistics-page.ts` y `vehicle-logistics.ts` son
los mismos de antes — **ni una query nueva**; gate en verde.

---

### 4 · `feat(logistica): tarjeta de decisión y paso guiado sobre la fase destino`

Zona 3. `DecisionCard` + `AdvancePanel`, montados **encima** del layout actual;
las tarjetas viejas siguen abajo. Así el commit es reversible y las dos
lecturas se pueden comparar en pantalla.

- Los requisitos salen de `requirementsByState[DESTINO]` + `blockedReasons`,
  ordenados por nombre (§1.3.1).
- La subida reusa `TypedUploadButton` + `useVehicleDocuments`.
- La nota va en el panel; nada se mueve hasta confirmar.

**Terminado**: test jsdom que fija las dos cosas que la especificación dice que
hoy están mal — que la tarjeta nombra los requisitos del **destino** y no los de
la fase actual, y que un destino bloqueado no llega a invocar la action; gate en
verde.

---

### 5 · `feat(logistica): identidad, riel de 3 fases y los cuatro cajones`

Zonas 1, 2 y 4 — el reemplazo en su lugar.

- `VehicleIdentityBar`, `PhaseRail`, `VehicleDrawerGrid`.
- Los cuatro paneles se montan **tal cual** dentro de los cajones.
- `LogisticsStepper` se muda a _Bitácora_; `RetiredPhaseNotice` se queda arriba.
- `#gastos-panel` y `#relaciones` pasan de ancla a handler (§2, zona 4).
- `side="bottom"` por debajo de `lg`; acción principal anclada abajo en teléfono.

**Terminado**: gate en verde **más dos comprobaciones manuales**, que ningún
test automatiza y que son los criterios 1 y 2 de la especificación — 1440×900
sin scroll con un vehículo en fase intermedia, y 390×844 sin desplazamiento
horizontal ni texto recortado. Se reportan con lo que se vio, no con «debería
entrar».

---

### 6 · `refactor(logistica): retira las tarjetas Antes/Ahora/Después`

Borra los 5 archivos de §4, limpia `vehicle-page/index.ts:2-5`, actualiza
`logistica/README.md:106`, y resuelve `VehicleQuickLinks` según la pregunta nº 2.

**Terminado**: `grep -rn` de `PhaseBlockCard|PhaseBeforeCard|PhaseNowCard|PhaseNextCard|PhaseHeaderRow`
sobre `src` y `test` no devuelve nada fuera del README; `pnpm build` verde
(es lo que destapa un import muerto que el typecheck deja pasar).

---

### 7 · `fix(logistica): el bloqueo se nombra por la fase destino en cadena, embarques y declaraciones`

Decisión 3, **posterior y aparte**, como pide la especificación.

> ⚠ **Acá el plan corrige la especificación.** Dice «las otras superficies
> donde vive el mismo `StateChanger`: `/logistica/cadena`,
> `/logistica/embarques/[id]` y `/logistica/declaraciones/[id]`». **Esas tres
> pantallas no montan `StateChanger`.** Sus únicos dos importadores reales son
> `page.tsx:5` y `vehiculos/usa/[id]/page.tsx:23`.
>
> Lo que esas tres usan es `computeTransitionBlock`
> (`logistica/lib/state-transition.ts:13`), consumido desde
> `logistics-vehicles-list.ts:387` (cadena) y
> `entity-vehicle-readiness.ts:106` + `bulk-transition.ts:206` (embarques y
> declaraciones), y renderizado por `AdvanceCell` (`chain/advance-cell.tsx:54-64`)
> y `AdvanceButton` (`inbox/advance-button.tsx`).

Por eso el alcance real de este commit es **la redacción en esos puntos de
render**, no el helper compartido — cambiar el helper rompe
`inbox-buckets.test.ts:273` y arrastra a `admin-operations.ts:285`, que no está
en alcance (§5).

**Terminado**: gate en verde, con `inbox-buckets.test.ts` intacto y verde.

---

## Preguntas abiertas

1. **(bloqueante para la zona 1)** ¿Se agrega `current_lead_id` + embed
   `lead:leads(full_name)` al `select` que `vehicle-logistics-page.ts:56-61` ya
   hace, para rotular el botón «Viaja con» con el nombre del cliente? No es una
   query nueva, pero sí datos nuevos, y la especificación pide preguntar. Si no
   → el botón muestra solo embarque y DUI.
2. **(no bloqueante)** ¿`VehicleQuickLinks` se reduce a Ficha comercial +
   Archivos, o se retira entero? Dos de sus cuatro atajos quedan duplicados por
   los cajones (§4).

## Restricciones verificadas

- **No se tocó `src/`** en este reconocimiento.
- **Ningún commit del plan toca SQL, migraciones, RLS ni permisos.** Por eso
  `snapshot-freshness.test.ts` no necesita `pnpm gen:sql-snapshot`.
- **Dirección de dependencias respetada**: todo lo nuevo vive en
  `features/logistica` (`lib/` y `components/vehicle-page/`) y lo consumen
  `vehiculos/components/vehicle-detail/vehicle-logistics-detail.tsx` y
  `src/app` — nunca `logistica` importando el barrel de `vehiculos`. La única
  inversión aparente (un componente de `logistica` montando
  `TypedUploadButton` de `vehiculos`) es **composición de UI**, la excepción
  que `CLAUDE.md` contempla y que `phase-now-card.tsx:42-45` ya documenta; el
  paso guiado hereda esa misma justificación.
