# Rediseño — Detalle logístico de un vehículo

Destino en el repo: `docs/rediseno/detalle-vehiculo.md`.
Maquetas navegables al lado: `detalle-vehiculo.dc.html` (rediseño, escritorio
`1a` + `1b` y teléfono `2a`) y `detalle-vehiculo-actual.dc.html` (la pantalla
de hoy, para comparar). Se abren en el navegador sin build; necesitan el
`support.js` que ya vive en esa carpeta.

**La opción elegida es `1a` en escritorio y `2a` en teléfono.** `1b` queda
documentada como alternativa descartada; no se implementa.

## Decisiones tomadas (2026-09-09)

1. **Reemplazo en su lugar.** La pantalla nueva sustituye a la actual en la
   misma ruta. Sin flag, sin convivencia, sin vista vieja debajo.
2. **Los cuatro cajones reusan los paneles que ya existen tal cual**:
   `DocumentChecklistPanel`, `ExpensesPanel` + `MarginCard`,
   `VehicleRelationsSection` y `VehicleStateHistoryCard` se montan dentro del
   cajón sin reescribirse. Lo nuevo es el contenedor y el número de la
   carátula, no el contenido.
3. **El criterio «lo que frena es la fase destino» se propaga** a la otra
   superficie que muestra el bloqueo: `/vehiculos/usa/[id]`, más los puntos
   de render que consumen `computeTransitionBlock`. Se propaga el **texto y
   el origen del bloqueo**, no el layout de esta pantalla.

   Corrección del reconocimiento: `/logistica/cadena`,
   `/logistica/embarques/[id]` y `/logistica/declaraciones/[id]` **no montan
   `StateChanger`** — los únicos dos importadores son esta página y
   `/vehiculos/usa/[id]`. Lo compartido es `computeTransitionBlock`
   (`logistics-vehicles-list.ts:387`, `entity-vehicle-readiness.ts:106`,
   `bulk-transition.ts:206`), y su redacción está fijada por
   `inbox-buckets.test.ts:273`: **no se re-redacta el helper**, se re-redacta
   en los puntos de render.

4. **El nombre del cliente se suma al select que ya existe.** El botón de
   identidad lo necesita y hoy sale de dos fetch encadenados dentro de
   `VehicleRelationsTab`. `getVehicleLogisticsPageData` agrega
   `current_lead_id` + embed `lead:leads(full_name)` a su select: no es una
   query nueva, es una columna más en la que ya se hace.

5. **Los deep links siguen funcionando.** `#gastos-panel` y `#relaciones`
   hoy apuntan a nodos que, en cajón, solo existen cuando está abierto. El
   hash pasa a **abrir el cajón correspondiente** al montar.

## Qué pantalla es

`/logistica/vehiculo/[id]` —
`src/app/(logistica)/logistica/vehiculo/[id]/page.tsx` +
`src/features/vehiculos/components/vehicle-detail/vehicle-logistics-detail.tsx`
y las tarjetas de `src/features/logistica/components/vehicle-page/`.

## Por qué se rediseña

Dos problemas concretos, los dos de arquitectura de información, ninguno de
datos:

1. **La pantalla contesta «qué existe», no «qué falta para seguir».** Hoy es
   el inventario completo del vehículo (recorrido de 12 nodos, `Antes` ·
   `Ahora` · `Después`, checklist entero, gastos, margen, historial) y el
   operador tiene que armar la respuesta leyendo cuatro paneles.
2. **Los bloqueantes se leen como si fueran de la fase actual, y no lo son.**
   `change_vehicle_state()` valida los requisitos de la **fase destino**. Es
   la causa de la confusión reportada: un documento «esperado» de la fase
   actual no frena nada, y uno de la fase destino frena aunque acá no se vea
   como tal. El rediseño lo dice explícito y lo pone al lado del botón.

## Arquitectura `1a` — «una sola decisión»

Cuatro zonas, de arriba abajo, sin scroll en 1440×900:

1. **Identidad en una línea**: nombre, `lote · año · VIN` en monoespaciada, y
   a la derecha dos botones secundarios — «Marcela Vaca · MSCU-2026-0512»
   (abre el cajón _Viaja con_) y «Mover a otra fase» (el `StateChanger`
   completo, para el caso raro de mover a un destino que no es el siguiente).
2. **Riel de 3 fases** en grilla de 3 columnas: anterior, actual, siguiente —
   no las 12. Cada una: kicker (`ANTES`/`AHORA`/`SIGUE`), paso `n/12`, nombre
   real de la fase, y una línea de meta (días en fase contra el promedio real,
   qué falta). El recorrido completo de 12 nodos se mira en el cajón
   _Bitácora_; en la pantalla principal, no.
3. **Tarjeta de decisión** (borde índigo, la única con sombra): kicker «Para
   continuar», titular que nombra lo que falta («Falta MIC/DTA y DUI para
   entrar a nacionalización»), botón primario, y debajo **la lista de
   requisitos de la fase destino**, uno por fila, con `FRENA` / `SUBIDO` y el
   por qué. Al pie de la zona de contenido, una nota fija: lo que frena es lo
   que pide la fase **destino**, igual que valida el servidor.
4. **Cuatro cajones** en grilla de 4, cada uno con un número que ya responde
   sin abrirlo:
   - **Documentos** — «6 de 9» aprobados hasta la fase actual · N por revisar.
   - **Plata** — gastado de presupuestado · margen. Abre el detalle completo
     de gastos y margen, no un link a otra pantalla.
   - **Viaja con** — embarque activo y DUI, con el plazo de tributos.
   - **Bitácora** — pasos del recorrido, días acumulados, fecha del último.

El botón primario abre un **paso guiado** (panel lateral de 452px en
escritorio): valida los requisitos de la fase destino, deja subir lo que
falta ahí mismo, permite nota, y solo entonces confirma el movimiento. Nada
se mueve hasta confirmar.

## Teléfono `2a` (390×844)

Misma arquitectura, tres traducciones obligatorias:

- **El riel de fases pasa a filas.** Tres columnas en 390px dan ~118px cada
  una y el nombre real de una fase («Chapería finalizada / control de
  calidad») no entra sin recortarse.
- **Los cajones son hojas por abajo**, no paneles laterales — el mismo
  criterio que ya usa `FilterShell` en el repo. Alto máximo 82%, con
  agarradera y cierre por fondo.
- **La acción principal va anclada** en una barra inferior con área de toque
  de 44px, para que no dependa del scroll.
- La navegación de la sección abajo de `lg` es `LogisticsMobileNav`, que ya
  existe: no se agrega nada.

## Datos: no hace falta ninguna query nueva

Todo lo que muestra `1a` ya baja a la página:

| Zona                  | De dónde sale hoy                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Riel de 3 fases       | `steps` de `getVehicleFlow()`, `currentState`, `history`; el promedio, de `getAvgDaysByPhase()` |
| Requisitos que frenan | `blockedReasons` + `requirementsByState` (los mismos que ya alimentan `StateChanger`)           |
| Documentos            | `logistics.documents`, `documentTypes`, `approvedDocumentTypeIds()`                             |
| Plata                 | `logistics.expenses` + `getVehicleMargin()` (gateado por `canReadMargin`)                       |
| Viaja con             | `activeShipment`, `activeCustomsDeclaration`, `customsTaxDue`, `VehicleRelationsSection`        |
| Bitácora              | `history` + `allStates`                                                                         |

Lo que cambia es **cómo se agrupa y en qué orden se pregunta**, no lo que se
consulta — con tres ajustes confirmados en el reconocimiento:

- `blockedReasons` **ya es solo la fase destino** (`vehicle-flow.ts:55-61`,
  indexado por `req.state_id`), y coincide predicado a predicado con
  `change_vehicle_state()` (`remote_schema.sql:1144-1163`). El bug es de
  pantalla: `phase-now-card.tsx:153-158` recibe los requisitos de la fase
  **actual** y los rotula «lo que frena la salida». El dato correcto ya
  estaba en la tarjeta hundida. **No hay regla nueva que escribir: hay que
  dejar de mostrar la lista equivocada.**
- `getAvgDaysByPhase()` ya devuelve todas las fases; la página se queda con
  una. El riel de 3 usa las tres que necesita, sin pedir nada más.
- `transitionsFrom` se lee y no se devuelve, así que `nextBoardPhase()` no se
  puede llamar desde acá. Se devuelve.

Tres bordes a respetar tal cual los documentó el reconocimiento: el orden del
listado difiere entre SQL y TS (ordenar en la pantalla, por nombre, como el
SQL); «alcanzable ≠ desbloqueado» (`resolveStateTargets` filtra por
`allowed_roles` del destino, el RPC usa el de la transición y exime a
owner/admin); y `hasAccess: false` deja el mapa vacío.

## Fuera de alcance

- No se toca `change_vehicle_state()` ni ninguna regla de permisos o RLS.
- No se toca la ficha comercial `/vehiculos/usa/[id]` ni su referencia de
  solo lectura.
- No se rediseñan `/logistica/cadena`, `/logistica/embarques/[id]` ni
  `/logistica/declaraciones/[id]`: de esas pantallas solo cambia cómo el
  `StateChanger` nombra lo que frena (decisión 3), en un commit aparte y
  posterior a esta pantalla.
- Tablet (768–1024px) queda pendiente: sin sidebar, pero el riel de 3
  columnas todavía entra. Se decide cuando escritorio y teléfono estén.

## Criterio de terminado

1. En 1440×900 la pantalla entra sin scroll con datos reales de un vehículo
   en fase intermedia.
2. En 390×844 no hay desplazamiento horizontal y ningún texto se recorta.
3. La lista de requisitos que frena coincide exactamente con lo que rechaza
   `change_vehicle_state()` — mismo origen, no una regla nueva de la pantalla.
4. Un **admin sin `logistics.margin.read`** no ve números en el cajón
   _Plata_, y quien no tenga acceso al vehículo sigue viendo el `EmptyState`
   de siempre. (No «un asesor»: el layout de `(logistica)` hace `notFound()`
   a todo rol que no sea admin u owner, así que un asesor nunca llega.)
5. `#gastos-panel` y `#relaciones` abren su cajón en lugar de apuntar a un
   nodo desmontado.
6. Pasan `lint`, `typecheck`, `test`, `build` y los `verify:*` que aplican.
