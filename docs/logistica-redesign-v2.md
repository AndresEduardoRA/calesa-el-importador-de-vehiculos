# Rediseño v2 del módulo de logística — plan de implementación

> **Documento de plan.** No modifica código de la app, ni migraciones, ni
> instala dependencias. Es el insumo para que las sesiones siguientes
> implementen sin volver a explorar.
>
> Fecha: 2026-09-07 · Rama: `main` · Antecesor: `docs/logistica-redesign.md`
> (v1, cerrado F0–F13)

## Objetivo

El v1 convirtió logística en el centro de operación y cerró con cinco
pestañas: **Tablero · Embarques · Nacionalización · Archivos · Panel**. El v2
cambia la pregunta que contesta el módulo: deja de organizarse por _dónde está
guardada la cosa_ (carpetas, columnas, entidades) y pasa a organizarse por
_qué hay que hacer hoy y cuánto cuesta no hacerlo_.

Nav nueva, siete destinos en tres grupos, tal como los agrupa el prototipo:

| Grupo             | Destinos                                   |
| ----------------- | ------------------------------------------ |
| **Trabajo**       | Bandeja del día · La cadena · ¿Dónde está? |
| **Se agrupan en** | Embarques · Declaraciones                  |
| **Respaldo**      | Archivos · Medición                        |

## Decisiones de producto, ya tomadas

1. **Reemplazo total de la IA.** El explorador de carpetas y el tablero kanban
   se retiran si no entran en la nav nueva. (Entran parcialmente: ver §A.)
2. **La pantalla de configuración de fases entra**, con migración y seed para
   definir el documento esperado de cada fase. Alcance acotado en esta sesión a
   **requisitos + auditoría**; borrador/publicar y el modal de impacto quedan
   fuera (ver §F).
3. **La vista móvil del prototipo queda fuera de esta tanda.**

## Método

Todo lo que sigue está leído del código, del SQL y de los prototipos, no de los
README —que en varios puntos están desactualizados, y se señala dónde—. Cuando
el prototipo y el código se contradicen, se dice cuál gana y por qué. Lo que no
encontré está escrito como «no encontré», no asumido.

---

## 0. Correcciones de partida

Cuatro premisas con las que se encaró este trabajo **ya no son ciertas**. Van
primero porque cambian las secciones C y E.

| Premisa                                                  | Realidad verificada                                                              | Dónde                                                                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| «Hoy hay 6 filas en `vehicle_state_requirements`»        | Son **10**: las 6 bloqueantes originales **+ 4 no bloqueantes** que agregó F3    | `supabase/seed/02_catalogos.sql:127-134` y `:140-145` — el **único** sitio del repo que inserta en esa tabla |
| «8 de las 12 fases no tienen ninguna»                    | Son **5**. Hay 7 fases cubiertas de 12                                           | conteo directo sobre los `state_id` sembrados, cruzado con las 12 fases de `board-phases.ts`                 |
| «los 4 tipos de documento hoy huérfanos»                 | **Cero huérfanos.** Los 10 tipos del catálogo están referenciados desde F3       | `02_catalogos.sql:42-53` (10 tipos) × `:127-145` (10 requisitos)                                             |
| «`is_blocking=false` … existe en la columna y nadie lee» | **Se lee desde F4.** Es exactamente lo que distingue «esperado» de «obligatorio» | `lib/document-progress.ts:43-44`, que a propósito **no** filtra por `is_blocking`                            |

El «8 de 12» no es solo del prompt: lo arrastran también
`src/features/logistica/README.md:1081` y `docs/PLAN.md:16`. **El error es de
aritmética**: cuentan como cubiertas únicamente las 4 fases que tocó F3
(`003`, `018`, `023`, `024`) y no suman las 3 que ya cubrían las 6 filas
bloqueantes previas (`017`, `020`, `021`). Corregirlo en esos dos archivos es
trabajo aparte —este documento no toca nada— pero queda anotado.

Dos correcciones más, de contexto:

- **La migración `20260816120000` ya no existe como archivo.** Las migraciones
  se squashearon el 2026-09-07: `supabase/migrations/` tiene hoy exactamente
  dos archivos (`20260907123007_remote_schema.sql` y
  `20260907130000_restore_seed_data_lost_in_squash.sql`). El texto original
  del incidente del `414` se recupera con
  `git show d34c042:supabase/migrations/20260816120000_logistics_vehicles_view.sql`.
- **Los dos números del techo del `414` sí miden cosas distintas, y ninguno de
  los dos es «el límite».** «~208» (207 devuelven 200, **209 devuelven 414**)
  en esa migración, y **«218»** en `lib/vehicle-scope.ts:51` y en el
  `COMMENT ON VIEW logistics_vehicles_scoped` (squash, línea 9620).
  ✅ **Resuelto al implementar G4 (2026-09-07)**: el techo **se cuenta en bytes
  de la línea de request**, no en uuids —~8 KiB del buffer de nginx dentro de
  Kong—, así que el uuid en el que cae depende del largo del path, de los demás
  params y de si el cliente percent-encodea paréntesis y comas. Dos URLs
  distintas revientan en dos uuids distintos sin contradecirse. Medido con
  `pnpm verify:chain-scale` sobre el path real de `getDocumentCoverage`:
  **8.176 bytes pasan, 8.213 no → revienta en 220 uuids**. Ver §E.5.

### Las 12 fases reales, y las 5 sin requisito

El conjunto sale de `is_logistics_phase ∧ is_active ∧ ¬is_final`
(`lib/board-phases.ts:28-31`), que hoy equivale a `sort_order` entre 30 y 85.

| #   | `sort` | id (`b0000000-…-0000000000NN`) | Fase                                     | Requisito hoy                                                                        |
| --- | ------ | ------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | 30     | `003`                          | Subasta ganada                           | Factura de compra (subasta) · esperado                                               |
| 2   | 32     | `016`                          | Grúa a patio USA                         | **—**                                                                                |
| 3   | 34     | `017`                          | En patio/warehouse USA                   | Título de propiedad · **bloqueante**                                                 |
| 4   | 36     | `018`                          | Embarcado (naviera)                      | Bill of Lading · **bloqueante** · Póliza de seguro de transporte · esperado          |
| 5   | 38     | `019`                          | Arribado a puerto Chile                  | **—**                                                                                |
| 6   | 42     | `020`                          | En chapería (Chile)                      | Evidencia fotográfica pre-reparación · **bloqueante**                                |
| 7   | 44     | `021`                          | Chapería finalizada / control de calidad | Evidencia fotográfica post-reparación · **bloqueante**                               |
| 8   | 46     | `022`                          | En tránsito terrestre a Bolivia          | **—**                                                                                |
| 9   | 52     | `023`                          | En nacionalización (aduana Bolivia)      | MIC/DTA · **bloqueante** · DUI · **bloqueante** · Comprobante de tributos · esperado |
| 10  | 54     | `024`                          | RUAT en trámite                          | RUAT · esperado                                                                      |
| 11  | 80     | `009`                          | En patio                                 | **—**                                                                                |
| 12  | 85     | `008`                          | Alistamiento / preparación final         | **—**                                                                                |

Tres estados jubilados (`is_active = false`) siguen marcados
`is_logistics_phase = true` a propósito: `005` En tránsito, `006` En aduana,
`007` Liberado de aduana (`02_catalogos.sql:151-158`). Los filtra `is_active`,
no la bandera.

---

# Decisiones cerradas

> **Fecha de cierre: 2026-09-07.** Las cinco preguntas que el documento dejó
> abiertas al final («Decisiones que necesito antes de empezar») están
> contestadas, y se sumaron dos decisiones nuevas (la #7 se cerró al
> implementar G4). Van acá arriba, y no al final, porque son alcance: cambian
> qué hace G2, G3, G4, G5, G7, G8 y G10. Cada sección del
> cuerpo que decía «recomendación» quedó actualizada para decir «decidido», y
> apunta acá.

| #   | Decisión                                                                                                                                                               | Efecto sobre el plan                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | Los **cinco** requisitos de §C.3 se confirman tal como están propuestos, todos `is_blocking = false`                                                                   | §C.3 deja de ser inferencia. **G3 se desbloquea**        |
| 2   | **NUEVO** — el **nombre de un tipo de documento es editable** desde la pantalla de configuración                                                                       | Entra en **G2**. Ver §B.9                                |
| 3   | El **admin** entra a `/configuracion/flujos` en **solo lectura**, vía `canConfigStates` en vez de `requireRole('owner')`                                               | §E.4 pasa de recomendación a decisión. **G2**            |
| 4   | **La lista de embarques se conserva**                                                                                                                                  | §B.5 pasa de recomendación a decisión. **G7** sin cambio |
| 5   | La barra de días se normaliza contra el **promedio real** de `logistics_state_durations`, no contra un umbral por fase                                                 | §B.2 pasa de recomendación a decisión. **G4**            |
| 6   | `Registrar pago` / `Cerrar DUI`: **sí** se registra el pago de tributos — pero **sin cambio de esquema**, con datos que ya existen                                     | §F.5 se reescribe. **G8**, sin migración                 |
| 7   | **NUEVO** — `SECURITY DEFINER` **prohibido** para devolver un conjunto que el llamante no nombró; el patrón es **RPC `SECURITY INVOKER` con el filtro como argumento** | Regla de arquitectura. Vale para **G5–G10**, no solo G4  |

## 1. Los cinco requisitos de §C.3 — confirmados

Los cinco tipos de documento propuestos para las 5 fases sin cubrir
—Comprobante de retiro de subasta · Aviso de llegada / descarga · Carta de
porte terrestre · Acta de recepción en patio · Checklist de alistamiento— **se
confirman los cinco, tal como están escritos**, y **todos entran
`is_blocking = false`**.

Con eso §C.3 deja de ser inferencia y pasa a ser **alcance de G3**: 5 filas en
`document_types` + 5 en `vehicle_state_requirements`, con su espejo en
`supabase/seed/02_catalogos.sql`. Solo datos; el esquema no cambia. La
cobertura pasa de 7/12 fases a **12/12**.

## 2. El nombre de un tipo de documento es editable — decisión nueva

**No estaba entre las cinco preguntas abiertas.** Los nombres del catálogo de
`document_types` que trae el seed son un **punto de partida, no un valor
fijo**: la pantalla de configuración tiene que permitir renombrarlos.

Esto refuerza lo que §B.9 ya decía al descartar los nombres abreviados del
prototipo —«**gana el catálogo**: los nombres son datos editables, no copy»—
y ahora lo vuelve una capacidad de la pantalla, no solo una propiedad del dato.

Consecuencias:

- Entra en **G2**, junto al resto de la mitad documental del inspector.
- **Es auditable**, así que suma un valor al enum `log_action`
  (`document_type_updated`) — por eso G1 agrega **cuatro** valores y no dos.
- Renombrar es seguro: `vehicle_state_requirements` referencia
  `document_type_id`, no el nombre.

## 3. El gate de `/configuracion/flujos` — solo lectura para el admin

Se toma la recomendación de §E.4: el gate deja de ser `requireRole('owner')` y
pasa a `canConfigStates`, **renderizando la pantalla en solo lectura** para
quien no tenga `logistics.state_config.write`.

Cierra las tres cosas que §E.4 señala a la vez: `canConfigStates` deja de ser
un booleano que se calcula y se tira, el admin deja de rebotar al panel sin
explicación (`requireRole` hace `redirect`, no `notFound`), y el gate deja de
comparar `role` a mano, que es lo que la regla del proyecto prohíbe desde la
Fase 3 del RBAC. Entra en **G2**.

⚠ **Asimetría a resolver en G2, no antes**: la RLS de `vehicle_states` y
`vehicle_state_transitions` es `get_my_role() = 'owner'` (rol base), mientras
que la de `vehicle_state_requirements` es
`has_permission('logistics.state_config.write')` (clave). Hoy coinciden
—solo `owner` tiene la clave— y dejarían de coincidir en cuanto exista un rol
aditivo con esa clave: la UI dejaría escribir y RLS rechazaría. G1 **no toca
esto**: preserva el gate de hoy.

## 4. La lista de embarques se conserva

Se confirma la recomendación de §B.5. El prototipo no la dibuja, pero la nav le
pone badge `7`: es un hueco del prototipo, no una decisión de retirarla.
`/logistica/embarques` sigue siendo el grid de `ShipmentCard` de hoy y **G7 le
agregó el detalle como página**, sin cambiar el plan. ✅ Implementado.

## 5. La barra de días se normaliza contra el promedio real

Se confirma la recomendación de §B.2: la barra se normaliza contra el
**promedio real de cada fase**, que `logistics_state_durations` ya calcula
—vista pre-agregada, una fila por fase, que se consulta entera por la excepción
que `CLAUDE.md` contempla—, **no** contra `vehicle_states.stale_after_days`,
que hoy está en NULL en las 12 fases.

Motivo: así la pantalla dice algo desde el primer día, sin depender de que
alguien cargue 12 números a mano. Que G2 vuelva editable `stale_after_days`
(«Cuándo avisar que está trabado») **no revierte esto**: son dos cosas
distintas —el umbral sirve para avisar que algo está trabado; la barra compara
contra lo normal de esa fase—. Alcanza a **G4** y a §B.8.

## 6. Registrar pago de tributos: sí, y sin cambio de esquema

§F.5 lo listaba como fuera de alcance por ser un cambio de esquema. **Se
registra el pago** (fecha, monto, comprobante), pero **la investigación mostró
que no hace falta ningún cambio de esquema**: los tres datos ya tienen lugar.

**Primero, lo que no sirve.** El plan preveía resolver el comprobante con «el
adjunto de declaraciones que ya existe», el mismo mecanismo del documento común
de embarque/DUI de §F.7. **No sirve**, por tres razones verificadas en el
código:

- Es **1 objeto → N filas** de `vehicle_documents`, una por vehículo:
  `vehicle_documents.vehicle_id` es `NOT NULL` y **no existe `declaration_id`**
  en esa tabla. El comprobante de una DUI de 6 autos serían 6 filas que no se
  sincronizan si después se agrega o se saca un vehículo.
- `uploadCustomsDocument` **falla en seco** si la declaración no tiene
  vehículos activos («La declaración no tiene vehículos activos.»).
- **No tiene monto**, y el borrado es asimétrico —subir es masivo, borrar es
  por ficha—, que es exactamente el §F.7 que sigue pendiente de decisión.

**Segundo, por qué igual no hace falta una tabla nueva.** Los tres datos ya
tienen dónde vivir, y el `COMMENT` de `customs_declarations` ya lo había
decidido: _«Deliberadamente delgada: el archivo de la DUI va en
vehicle_documents, **los tributos y honorarios del despachante en
vehicle_expenses**, y el avance del trámite en vehicle_states. Acá solo vive lo
que no tiene otro lugar.»_

| Dato        | Dónde vive ya                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Comprobante | `document_types` «Comprobante de pago de tributos aduaneros» (`02_catalogos.sql:52`), que **ya es requisito esperado** de la fase `023` (`:143`) |
| Monto       | `vehicle_expenses.amount`, categoría «Tributos aduaneros» (`02_catalogos.sql:70`)                                                                |
| Fecha       | `vehicle_expenses.expense_date`, con `receipt_storage_path` para el archivo del comprobante                                                      |

Y hay una razón de dominio, no solo de esquema: **los tributos se calculan por
vehículo** (GA/IVA/ICE según CIF, cilindrada y antigüedad — por eso
`AllocateExpenseModal` reparte montos individuales y no en partes iguales). Un
total por DUI es una **suma**, no un dato primario; guardarlo en
`customs_declarations` lo duplicaría y lo dejaría desincronizado en cuanto
cambie la lista de vehículos amparados.

**Alcance en G8**, sin migración: `Registrar pago` abre la imputación de gasto
de categoría «Tributos aduaneros» sobre los vehículos de la declaración, y el
`Pagado el 12 jul` de la tabla se **deriva** de esos gastos. Si más adelante
hace falta un «cerrado el …» por DUI que no sea derivable, se decide entonces y
es una columna de fecha, no una tabla.

## 7. `SECURITY DEFINER` no devuelve conjuntos — el patrón es INVOKER

> **Cerrada al implementar G4 (2026-09-07).** No estaba entre las preguntas
> abiertas: apareció al resolver el `414` de §E.5, y **alcanza a G5–G10**, no
> solo a la pantalla que la destapó.

La regla ya estaba escrita en el schema, dos veces (squash, líneas 6156 y 6305,
en los `COMMENT` de `search_leads_scoped` y `search_quote_vehicles`):

> REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
> permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
> para devolver un conjunto que el llamante no nombró.

**El patrón, entonces**: cuando una pantalla necesita un agregado que no se
puede pedir con `count`/`select` desde PostgREST, se escribe un **RPC
`SECURITY INVOKER` que recibe el filtro como argumento** y corre sobre vistas
`security_invoker`. Precedentes vivos: `search_quote_vehicles` y
`search_leads_scoped`.

Tres consecuencias que hay que arrastrar a las fases que siguen:

1. **El ámbito viaja como booleano, nunca como uuid.** El `COMMENT` de
   `search_leads_scoped` lo argumenta: un uuid ajeno convierte el RPC en una
   **sonda** (`p_advisor_id = <otro asesor>`, AND-eado con la RLS del llamante,
   devuelve la intersección). Y el `default true` recorta de más, nunca de
   menos: olvidar el parámetro es un bug visible, no una fuga.
2. **No es formalismo, es que DEFINER rompe el recorte.**
   `logistics_vehicles_scoped` avisa en su propio `COMMENT` que leída sin la
   identidad del llamante **degenera en «todo vehículo con lead vivo»**. Con
   DEFINER el alcance del asesor no se debilita: desaparece. Con INVOKER, en
   cambio, la **misma** vista que recorta las filas recorta los conteos, sin una
   segunda implementación de «quién ve qué».
3. **Y sale gratis el recorte de lo que cuelga.** Dentro de un RPC INVOKER, la
   RLS de `vehicle_documents` —`has_permission('logistics.read.all') OR
can_access_vehicle_logistics(vehicle_id)`— decide sola qué documentos entran
   en el agregado, sin una sola llamada explícita.

Implementado en `20260907170000`: `logistics_chain_scope()` (el filtro, una sola
vez), `logistics_chain_summary()` y `logistics_document_coverage()`.

---

# A. Diff de arquitectura de información

## A.1 Tabla ruta por ruta

Rutas actuales: 11 páginas bajo `src/app/(logistica)/` + `layout.tsx` + 2 route
handlers. Todas son Server Components con `dynamic = 'force-dynamic'`; ninguna
exporta `revalidate`, y no hay `loading.tsx`/`error.tsx`/`not-found.tsx` en
todo el route group.

| Ruta actual                                            | Qué hace hoy                                                      | Destino en la IA nueva                                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `(logistica)/layout.tsx`                               | gate (`notFound()` salvo perspectiva admin/owner) + chrome mínimo | **Se reescribe.** El chrome pasa de «header + `LogisticaSubNav`» a **sidebar de 216 px con tres grupos**. El gate no cambia        |
| `/logistica` (sin params) → `Carpetas`                 | `FolderGrid` de 12 fases con conteo                               | **Se retira.** La ruta se reescribe como **Bandeja del día**                                                                       |
| `/logistica?vista=tablero` → `OperationsBoard`         | kanban drag & drop                                                | **Se retira** (ver §A.3)                                                                                                           |
| `/logistica?q=…` → `Lista`                             | tabla paginada de 9 columnas                                      | **Se absorbe** en **La cadena** (`/logistica/cadena`)                                                                              |
| `/logistica/fase/[stateId]` (`?por=embarque\|dui`)     | nivel 2 del explorador                                            | **Se retira.** Su función la cubre el agrupado por fase de La cadena                                                               |
| `/logistica/fase/[stateId]/embarque/[shipmentId]`      | hoja fase × embarque                                              | **Se retira** → redirect a `/logistica/embarques/[shipmentId]`                                                                     |
| `/logistica/fase/[stateId]/dui/[declarationId]`        | hoja fase × DUI                                                   | **Se retira** → redirect a `/logistica/declaraciones/[declarationId]`                                                              |
| `/logistica/embarques`                                 | grid de `ShipmentCard` + `ShipmentDrawer`                         | **Se conserva la lista** (el prototipo no la dibuja, ver §B.5); **el drawer se reescribe** como página `/logistica/embarques/[id]` |
| `/logistica/nacionalizacion`                           | grid de `CustomsCard` + `CustomsDrawer`                           | **Se reescribe** como `/logistica/declaraciones`: **tabla de 6 columnas**, no grid de tarjetas                                     |
| `/logistica/archivos` (+ `vehiculo/[id]`, `tipo/[id]`) | explorador de archivos                                            | **Se conserva entero**, movido **detrás** del botón `Ver carpetas`. La raíz nueva es la vista por tareas                           |
| `/logistica/panel`                                     | 6 tarjetas de métricas                                            | **Se reescribe** como `/logistica/medicion`                                                                                        |
| `/logistica/vehiculo/[id]`                             | detalle logístico (stepper, costos, documentos)                   | **Se reescribe** (screen 4). No tiene ítem de nav: es detalle                                                                      |
| —                                                      | —                                                                 | **Nueva**: `/logistica/donde-esta` (screen 3)                                                                                      |
| `/api/logistica/board-column`                          | pagina una columna del tablero                                    | **Se retira** con el tablero                                                                                                       |
| `/api/logistica/file-url`                              | firma un documento on-demand                                      | **Se conserva** sin cambios                                                                                                        |

Fuera del route group, una ruta más entra en el alcance:

| Ruta                    | Hoy                                                                                              | Destino                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `/configuracion/flujos` | `FlujosScreen` sobre `vehicle_states` + `vehicle_state_transitions`, gate `requireRole('owner')` | **Se reescribe** (screen 8). **Ya existe**: no es pantalla nueva, es una pantalla existente que gana la sección «Qué pide para entrar» |

## A.2 Qué pasa con cada deep link

**La regla general es redirect, no 404.** Los tres params los emiten hoy otras
features, no solo logística: un 404 rompe enlaces vivos del inicio de admin y
de la ficha de vehículo.

| Deep link                                                                         | Quién lo emite hoy                                                                                                                                                                                                                                                                                                                                                                                                 | Destino                                                                                                                                                                                 |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/logistica?q=<lote>`                                                             | `dashboard/lib/admin-alert-display.ts:120-121` (`boardHref`)                                                                                                                                                                                                                                                                                                                                                       | **Redirect 308** a `/logistica/cadena?q=<lote>`. Es el enlace del inicio de admin a un vehículo concreto: tiene que seguir funcionando                                                  |
| `/logistica?vista=tablero`                                                        | `LogisticsViewSwitch`, que muere con el tablero                                                                                                                                                                                                                                                                                                                                                                    | **Redirect 308** a `/logistica/cadena`, conservando el resto de params                                                                                                                  |
| `/logistica?vista=lista`                                                          | `buildVerMasBaseHref` (`logistica/page.tsx:41-50`), que muere con el tablero                                                                                                                                                                                                                                                                                                                                       | **Redirect 308** a `/logistica/cadena`                                                                                                                                                  |
| `/logistica/fase/:id` + `?por=embarque\|dui`                                      | `FolderGrid` de la raíz y `LogisticsGroupBySwitch`, ambos mueren                                                                                                                                                                                                                                                                                                                                                   | **Redirect 308** a `/logistica/cadena?fase=:id`. **`?por=` se descarta**: el agrupado por embarque/DUI dejó de ser un nivel de navegación y pasó a ser una columna («Pertenece a»)      |
| `/logistica/fase/:id/embarque/:sid`                                               | `FolderGrid` nivel 2                                                                                                                                                                                                                                                                                                                                                                                               | **Redirect 308** a `/logistica/embarques/:sid`                                                                                                                                          |
| `/logistica/fase/:id/dui/:did`                                                    | ídem                                                                                                                                                                                                                                                                                                                                                                                                               | **Redirect 308** a `/logistica/declaraciones/:did`                                                                                                                                      |
| `/logistica/embarques?open=:id`                                                   | ✅ **Migrados en G7 (2026-09-07)**. Eran **cuatro**, no tres: `admin-alert-display.ts:126` (el único fuera de logística), `logistics-metrics.ts:611` (`DeadlinesCard`, no `:678`), `vehicle-page/belongs-to-card.tsx:44` (G5 lo movió acá desde `vehiculos/.../vehicle-logistics-detail.tsx:110`) e `inbox-buckets.ts:343` (**lo agregó G6, después de escribirse este documento**)                                | **Redirect 308** a `/logistica/embarques/:id`, implementado en `embarques/page.tsx`. Los cuatro productores apuntan ya a la página; el redirect queda como red para enlaces ya emitidos |
| `/logistica/nacionalizacion?open=:id`                                             | ✅ **Migrados en G11 (2026-09-08).** Eran **cuatro** y dos referencias de acá estaban vencidas: `admin-alert-display.ts` (`customsHref()`, 3 call sites), `logistics-metrics.ts` (`DeadlinesCard`), `vehicle-page/belongs-to-card.tsx` (G5 lo movió desde `vehiculos/…/vehicle-logistics-detail.tsx`) e `inbox-buckets.ts` (lo agregó G6, y apuntaba a `/declaraciones?open=`). Ninguno arma el href dinámicamente | **Redirect 308** a `/logistica/declaraciones/:id`, encadenado con el 308 de `/nacionalizacion`. Los cuatro productores apuntan ya a la página                                           |
| `/logistica/archivos?por=vehiculo\|tipo`                                          | `FilesGroupBySwitch`                                                                                                                                                                                                                                                                                                                                                                                               | **Se conserva tal cual.** La ruta sigue viva detrás de `Ver carpetas`                                                                                                                   |
| `/logistica/panel`                                                                | `sub-nav.tsx`, que muere                                                                                                                                                                                                                                                                                                                                                                                           | **Redirect 308** a `/logistica/medicion`                                                                                                                                                |
| `?v=`, `?vtab=`, `?vrel=`, `?vftab=`, `?vfcot=`, `?vltab=`, `?vqtab=`, `?vqhist=` | el drawer operativo (nuqs)                                                                                                                                                                                                                                                                                                                                                                                         | **Se retiran.** El prototipo **no tiene ningún drawer**: el vehículo es una página. Sin redirect —son estado de UI, no ubicación— pero ver §A.3 sobre lo que se pierde                  |

### Una contradicción que hay que registrar antes de borrar nada

`?vista=lista` **no muestra la lista**. La rama real es
`vista === 'tablero' ? Tablero : sp.q ? Lista : Carpetas`
(`logistica/page.tsx:76-100`): con `?vista=lista` y **sin `?q=`** se renderiza
el explorador de carpetas. Y `buildVerMasBaseHref` (`:41-50`) construye
exactamente ese caso —fuerza `vista=lista` y copia todo menos `q`—, así que
**«Ver todos» de una columna del tablero cae hoy en la vista de carpetas**, no
en la lista filtrada que promete.

El v1 (`docs/logistica-redesign.md:49`) describe `?vista=lista` como «lista
paginada». **Gana el código**: eso es lo que pasa hoy. Se anota porque es la
clase de bug que al migrar se copia sin querer: el redirect de arriba manda
`?vista=lista` a La cadena, que es lo que el control siempre dijo que hacía.

## A.3 Qué reemplaza a `OperationsBoard`

Hoy el tablero es **uno de tres** puntos de entrada al RPC
`change_vehicle_state`, no el único:

1. **Drag & drop del tablero** — `logistica/page.tsx:246` pasa
   `changeVehicleStatePhase` como `onChangeState`; el drop llama a `moveTo()`
   (`operations-board.tsx:263-311`), que pide una nota con `usePrompt()` y
   revierte el espejo optimista si la action falla.
2. **`StateChanger`** en `/logistica/vehiculo/[id]:111`
   (`changeVehicleStatePhase.bind(null, id)`). El componente vive en
   `features/vehiculos`, no acá.
3. **`BulkStateChangeModal`** — alcanzable **solo** desde la tab Vehículos de
   un drawer de embarque o de declaración
   (`shipment-drawer/vehiculos-tab.tsx:58-63`,
   `customs-drawer/vehiculos-tab.tsx:63-68`).

Y una aclaración que importa: **el drawer operativo del vehículo no puede
cambiar de estado**. Su tab Resumen lista «Próximas fases» con su motivo de
bloqueo, en solo lectura (`vehicle-drawer/resumen-tab.tsx:194-218`).
`LogisticsVehiclesTable` tampoco tiene ningún control de estado.

**El prototipo no tiene drag & drop en ninguna pantalla.** Lo verifiqué en los
1512 líneas del archivo: lo único arrastrable es un _archivo_ («Arrastrá el
título acá»), y está en `esVehiculoA`, una variante que nunca se renderiza
(`esVehiculoA` es literalmente `false`). El reparto queda así:

| Necesidad                                                | Reemplazo en el v2                                                                                                                                                                                                      | Estado                                                                                                                        |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Avanzar **un** vehículo a la fase siguiente              | Botón `Avanzar` del grupo «Listo para avanzar» de la Bandeja. La fila ya trae el destino resuelto en el copy (`Pasa a Grúa a patio USA`) ⇒ es `changeVehicleStatePhase(vehicleId, nextStateId)` **sin modal ni prompt** | Nuevo; la action existe                                                                                                       |
| Avanzar **varios** vehículos de un embarque/DUI          | Checkboxes + `Avanzar los 2 a «Arribado a puerto Chile»` en la página de embarque                                                                                                                                       | `BulkStateChangeModal` **ya existe**; lo nuevo es la selección múltiple y que se alcance desde una página en vez de un drawer |
| Avanzar a una fase **arbitraria** (saltar, o retroceder) | ⚠ **Ninguna pantalla del prototipo lo cubre**                                                                                                                                                                           | Ver abajo                                                                                                                     |

⚠ **Recomendación: conservar `StateChanger` en la cabecera del screen 4**,
aunque el prototipo no lo dibuje. Motivo concreto: el grafo de
`vehicle_state_transitions` no es una línea —«En patio» tiene **6 salidas**
(`SALTOS` del propio prototipo de Flujos lo confirma: `[2, 6]`)— y la nota de
un cambio de estado (`p_note`) es el único texto libre del historial. Si el
único camino es «Avanzar a la siguiente», se pierde retroceder, saltar y
cancelar, que el sistema sí permite. Es un desvío del prototipo y va declarado
como tal.

## A.4 Qué reemplaza a `FolderGrid`

`FolderGrid` **no se borra**: tiene **dos** consumidores distintos y solo uno
se retira.

| Consumidor                                                         | Qué agrupa                                                    | Destino                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/logistica` (Carpetas) y `/logistica/fase/[stateId]`              | **vehículos** por fase, y por embarque/DUI dentro de una fase | **Se retira.** Lo reemplaza el **agrupado con encabezado** de La cadena: dot + nombre de fase + `N veh.` + una nota opcional (`crítico`, `cuello de botella`). Es la misma información —fase y conteo— pero con las filas ya desplegadas, sin un clic de por medio |
| `/logistica/archivos`, ambas ramas (`?por=vehiculo` y `?por=tipo`) | **archivos** por vehículo y por tipo de documento             | **Se conserva**, detrás del botón `Ver carpetas` que el propio prototipo dibuja al pie de la pantalla Archivos: «Si buscás un archivo concreto y no una tarea, están agrupados por vehículo y por tipo.»                                                           |

Consecuencias que hay que no perder de vista:

- **`getLogisticsPhaseFolders` no muere con la vista de carpetas**: lo consume
  `PhaseCountCard` del panel (`panel/page.tsx`), que sobrevive como la tarjeta
  «Vehículos por fase» de Medición.
- **`getLogisticsGroupFolders`, `getPhaseFolderMeta`, `getShipmentFolderMeta` y
  `getDeclarationFolderMeta` sí mueren** con las tres rutas `/logistica/fase/**`.
- `LogisticsBreadcrumb` se conserva: lo siguen usando las dos hojas de archivos.
- El agrupado por embarque/DUI que hoy es un **nivel de navegación** pasa a ser
  una **columna** de La cadena («Pertenece a», con el valor `—` cuando no hay).

## A.5 Componentes: se conserva / se reescribe / se retira

| Componente                                                                                                                        | Destino                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OperationsBoard`, `LogisticsViewSwitch`, `LogisticsGroupBySwitch`                                                                | **Se retiran**                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `LogisticsVehicleDrawer` + sus 4 sub-componentes (`resumen-tab`, `relaciones-tab`, `relations/lead-view`, `relations/quote-view`) | **Se retiran como drawer**; su contenido se **absorbe** en la página del vehículo (screen 4). ⚠ El prototipo **no dibuja** el equivalente de la tab Relaciones: ver §B.4                                                                                                                                                                                                                                                                                              |
| `ShipmentDrawer`, `CustomsDrawer`                                                                                                 | **Se reescriben** como páginas                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `LogisticsVehiclesTable`                                                                                                          | **Se reescribe**: 9 columnas → 5, y gana encabezados de grupo por fase                                                                                                                                                                                                                                                                                                                                                                                                |
| `LogisticaSubNav`                                                                                                                 | **Se retira**, reemplazado por la sidebar de tres grupos                                                                                                                                                                                                                                                                                                                                                                                                              |
| `FolderGrid`, `LogisticsBreadcrumb`, `FilesGridClient`, `FileCard`, `FilePreviewModal`                                            | **Se conservan** sin cambios (rama «Ver carpetas»)                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `BulkStateChangeModal`, `CommonDocumentModal`, `EntityVehiclesPanel`, `ProrateFreightModal`, `AllocateExpenseModal`               | **Se conservan**; cambia dónde se montan (página, no drawer)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `LogisticsStepper`, `LogisticsStepRow`                                                                                            | **Se reescriben**: el prototipo los quiere **horizontales** de 12 nodos, no un acordeón vertical                                                                                                                                                                                                                                                                                                                                                                      |
| `LogisticsMiniStepper`, `VehiclePhaseLine`                                                                                        | **Se conservan**: sus consumidores están fuera de logística (`vehiculos`, `leads`, `cotizaciones`) y no entran en este rediseño                                                                                                                                                                                                                                                                                                                                       |
| `panel/` (4 primitivas + 6 tarjetas)                                                                                              | **Se conservan**; Medición reordena y agrega una fila de 4 KPI                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ShipmentCard`, `CustomsCard`, `TaxDueBadge`                                                                                      | `ShipmentCard` **se conserva** (la lista sigue siendo un grid, paginada desde G11). `CustomsCard` **se retira** (Declaraciones pasa a tabla). ⚠ `TaxDueBadge` **se conserva a pedido, pero quedó huérfano**: «lo usa también el resumen del vehículo» era cierto del DRAWER, no de la página — su único consumidor vivo era `vehicle-drawer/resumen-tab.tsx`. G11 le devolvió el dato a la ficha con `taxDueLabel()`, que además mira el pago. Ver «Deuda abierta» §4 |

---

# B. Mapeo pantalla → archivos

Los 8 screens de escritorio son, en el orden del array `SCREENS` del
prototipo: `bandeja` · `cadena` · `buscar` · `vehiculo` · `grupo` · `aduana` ·
`archivos` · `medicion`. El noveno (`movil`) queda fuera por la decisión #3.

Se agrega **B.9**, la pantalla de configuración de fases, que vive en otro
archivo de prototipo (`Flujos de Estado Rediseño.dc.html`) y entra por la
decisión #2.

> **Nota sobre el prototipo.** No son 9 artboards lado a lado: es **un solo
> frame de 1400 px** cuyo contenido se conmuta con `state.screen`. Lo calculado
> vive en `renderVals()`. Hay dos variantes completamente escritas que **nunca
> se renderizan** (`esBandejaB`, un tablero de carriles por urgencia, y
> `esVehiculoA`, con la zona de drop y el desglose de plata) — se citan donde
> aportan, marcadas como tales.

**Leyenda de ⚠**: dato que el prototipo muestra y que **hoy no se puede
obtener con el schema actual**.

## B.1 · Bandeja del día → `/logistica`

> ✅ **Implementada en G6 (2026-09-07).** Tres cosas de esta sección cambiaron
> al escribirla, y quedan acá porque G7–G11 leen esta página:
>
> 1. **La fila es un VEHÍCULO en los cuatro grupos.** El prototipo pone filas de
>    entidad en «Vencido en aduana» y «Embarque por cerrar» (`DUI 2026-C-105012 · Aduanera del Sur · 3 veh.`), así que su `18` suma 5 vehículos + 3 DUI +
>    2 embarques + 8 vehículos. Con dos unidades distintas **la partición que
>    §D/G6 exige no se puede ni enunciar**, y un vehículo bloqueado dentro de un
>    DUI vencido quedaría representado en dos grupos. La entidad viaja en la
>    columna «qué falta» y el botón lleva a ella; no se pierde nada.
> 2. **La partición tiene SEIS buckets, no cuatro.** Los dos silenciosos
>    —`fuera-de-la-cadena` (§E.1) y `sin-pendientes`— son lo que la vuelve
>    exhaustiva y demostrable: sin ellos la suma no cierra contra el total de la
>    cadena y un vehículo puede desaparecer sin que nadie lo note.
>    `sin-pendientes` además es el contenido del estado vacío.
> 3. **`getUpcomingDeadlines` NO se reusa**, contra lo que dice «Queries que lo
>    alimentan» más abajo: lo gatea `canReadPanel()` (admin/owner), devuelve
>    filas de entidad y no de vehículo, y sus `href` apuntan a los `?open=` que
>    G7/G8 retiran. Se comparte el **umbral** (`getEtaWarnDays()`, el mismo
>    `app_settings.logistics_eta_warn_days`), no la query.
>
> Y una que NO hizo falta: **`actions.ts` no se tocó**. `changeVehicleStatePhase`
> ya revalidaba `/logistica` desde antes.

- **Copy**: título `Bandeja del día`; subtítulo `18 cosas esperan algo tuyo.
Están ordenadas por lo que cuesta dejarlas para mañana.`
- **Forma**: cuatro grupos, cada uno con icono, título, píldora de conteo y una
  línea de justificación; dentro, filas con `título · ref · fase · qué falta ·
antigüedad · botón`. Fila entera clickable → navega a la página del vehículo
  (`open: () => this.set('vehiculo')`). **No hay drawer, ni modal, ni
  checkbox, ni orden, ni paginación**: el único «más» es una fila de desborde
  (`Ver los 4 restantes`).
- Los conteos cierran: 5 + 3 + 2 + 8 = **18**, que es el subtítulo y el badge
  de la sidebar.

| Grupo                        | N   | Alimentado por                                                       |
| ---------------------------- | --- | -------------------------------------------------------------------- |
| `Bloqueado por un documento` | 5   | `computeTransitionBlock` sobre el destino siguiente                  |
| `Vencido en aduana`          | 3   | `getUpcomingDeadlines` (rama `tax_due`)                              |
| `Embarque por cerrar`        | 2   | `getUpcomingDeadlines` (rama `eta`) + `shipments.arrived_at IS NULL` |
| `Listo para avanzar`         | 8   | `computeTransitionBlock` **sin** motivo de bloqueo                   |

**Archivos nuevos**

- `src/app/(logistica)/logistica/page.tsx` — se reescribe entero
- `features/logistica/queries/daily-inbox.ts` — `getDailyInbox()`
- `features/logistica/lib/inbox-buckets.ts` — la regla de partición, pura
- `features/logistica/components/inbox/` — `InboxGroup`, `InboxRow`,
  `AdvanceButton` (cliente, el único con action)

**Archivos que se modifican**

- `features/logistica/actions/actions.ts` — `changeVehicleStatePhase` ya
  existe; hay que revalidar también la ruta nueva
- `src/lib/layout/nav.ts:186` — el destino `/logistica` no cambia de URL, pero
  sí de nombre

**Queries que lo alimentan** — `getUpcomingDeadlines`
(`logistics-metrics.ts:613`) sirve tal cual para los grupos B y C.

**Queries que faltan**

- `getDailyInbox()`. El pariente más cercano es
  `dashboard/queries/admin-operations.ts` + `lib/admin-work-queue.ts`, que ya
  resuelve «bloqueados con algo que revisar» vs. «esperando a un tercero». Pero
  **la partición es distinta**: hoy es `pendingDocsCount > 0 ? cola : tercero`
  (`admin-work-queue.ts:22-28`), y el prototipo parte por _tipo de causa_
  (documento / aduana / embarque / nada). No se puede reusar `buildAdminWorkQueue`
  sin reescribir su regla; sí se puede reusar `getAdminOperations` como fuente
  de filas. ⚠ Ver §E.5: esa query está al 92 % del techo de uuids.
- **«Listo para avanzar» no existe hoy en ninguna forma.** Exige, por cada
  vehículo, resolver su destino siguiente en el grafo y correr
  `computeTransitionBlock` contra él. El tablero ya lo hace **por columna**
  (`getBoardTransitionContext`, `operations-board.ts:87`), así que la lógica
  está; lo que no está es una query que la aplique al universo paginado.

**⚠ Datos del prototipo sin respaldo**

- ⚠ El **orden** «por lo que cuesta dejarlas para mañana» no tiene fuente: no
  hay ningún campo de costo por día ni de severidad. Los cuatro grupos tienen
  orden fijo en el markup. Recomendación: **fijar el orden de los grupos en
  código** y ordenar dentro de cada uno por antigüedad, y decir en la UI que
  el orden es por tipo de causa, no por plata calculada.
- ⚠ `Faltan MIC/DTA y DUI` (fila 5) redacta **dos** documentos en una frase.
  `computeTransitionBlock` devuelve un `string` único por par de estados
  (`lib/state-transition.ts`), así que la pluralización hay que construirla.

## B.2 · La cadena → `/logistica/cadena`

- **Copy**: título `La cadena`; subtítulo `53 vehículos en importación,
agrupados por la fase donde están parados.`
- **Forma**: una tabla con encabezado de 5 columnas —`Vehículo` · `En la fase`
  · `Documentos` · `Pertenece a` · `Siguiente`— y **encabezados de grupo por
  fase** (dot + nombre + `N veh.` + nota opcional: `crítico`, `cuello de
botella`, `3 DUI vencidos`). Pie: `Mostrando 11 de 53` + `Cargar 20 más`.
- **Paginación explícita de tipo «cargar más»**, no scroll infinito ni páginas
  numeradas. Las filas **no tienen `onClick`** en el prototipo (solo hover).

**Archivos nuevos**

- `src/app/(logistica)/logistica/cadena/page.tsx`
- `features/logistica/components/chain/` — `ChainTable`, `ChainGroupHeader`,
  `ChainRow`, `LoadMoreButton`

**Archivos que se modifican**

- `features/logistica/queries/logistics-vehicles-list.ts` — hoy ordena por el
  criterio de `LOGISTICS_SORT`; para agrupar necesita
  `ORDER BY state.sort_order, state_entered_at`. Es un cambio de `ORDER BY`,
  no de arquitectura (ya lo anticipaba el v1 §2.1.5)
- `features/logistica/components/logistics-vehicles-table.tsx` — de 9 columnas
  a 5

**Queries que lo alimentan** — `getLogisticsVehiclesList` (`.range()` +
`count:'exact'`, 20/página, joins acotados a la página). Es el patrón que
escala y no se toca.

**Queries que faltan** — ninguna nueva. El «cargar más» se sirve con el mismo
`.range()`, avanzando el offset; el patrón de referencia es
`fetchBoardColumnPage` (`board-column.client.ts`) con su route handler, que
existe justamente porque la elección de relación
(`logistics_vehicles` vs. `_scoped`) tiene que resolverse en servidor.

**⚠ Datos del prototipo sin respaldo**

- ⚠ **La barra de días se normaliza contra un umbral por fase que no existe.**
  El prototipo calcula `diasPct` y colorea `>60` rojo / `>40` ámbar. La única
  fuente sería `vehicle_states.stale_after_days`, que está en **NULL en las 12
  fases** (README:804, y `logistics-metrics.ts:292-295`): hoy todo cae en
  `app_settings.logistics_stale_days_default`. Con un umbral único, la barra
  compara todas las fases contra 15 días, que es exactamente lo que la tarjeta
  «Días promedio por etapa» ya muestra que es falso (van de 6,1 a 11 días).
  ✅ **Decidido** (Decisión 5): la barra se normaliza contra el **promedio
  real de la fase** que `logistics_state_durations` ya calcula, **no** contra
  un umbral por fase. Motivo: así dice algo desde el primer día, sin depender
  de que alguien cargue 12 números. Que B.9 vuelva editable `stale_after_days`
  no revierte esto — son dos cosas distintas: el umbral avisa que algo está
  trabado; la barra compara contra lo normal de esa fase.
- ⚠ La nota de grupo `cuello de botella` sale de comparar Δ contra umbral; hoy
  ese cálculo vive en `PhaseDurationCard` (`panel/phase-duration-card.tsx:40-47`)
  y no en una query. Hay que subirlo a `queries/` para que lo consuman las dos
  pantallas, o La cadena y Medición van a poder señalar cuellos distintos.
- El prototipo dibuja **10 filas** y el pie dice `Mostrando 11 de 53`. Es un
  error del mockup, no un requisito.

### ✅ El techo de escala de esta pantalla, cerrado (G4, 2026-09-07)

La pantalla es la que más vehículos pide a la vez, así que es la que disparaba
el `414` de §E.5 —`getDocumentCoverage` mandaba hasta 500 uuids en la URL contra
un techo de ~8 KiB—. **Resuelto empujando la agregación a SQL con un RPC
`SECURITY INVOKER` que recibe el filtro como argumento**, nunca la lista de ids
(Decisión 7): un `.rpc()` viaja por POST con los argumentos en el body, así que
la request es de tamaño constante y el techo deja de estar en el camino **por
construcción**.

Las filas siguen saliendo de `getLogisticsVehiclesList` con `.range()` (20 por
página, joins acotados a la página); lo que se movió a SQL es el **agregado por
fase** —`logistics_chain_summary()`— que alimenta la cinta de 12 fases y el
conteo de cada encabezado de grupo. Como el RPC es INVOKER sobre
`logistics_vehicles(_scoped)`, esos conteos salen recortados al alcance del
asesor por la **misma** definición que recorta las filas.

**La red del predicado duplicado es `pnpm verify:chain-scale`**
(`scripts/verify-chain-scale.ts`), no un comentario: fabrica 1.500 vehículos en
una sola fase, comprueba que la forma vieja da `414`, localiza el corte por
bisección (**8.176 bytes pasan, 8.213 no**), verifica el RPC contra `count(*)`,
**compara su conteo por fase contra el `count: 'exact', head: true` de PostgREST
en 6 combinaciones de filtros**, contrasta owner vs. asesor, y limpia.

## B.3 · ¿Dónde está? → `/logistica/donde-esta`

- **Copy**: título `¿Dónde está?`; subtítulo `Buscá por lote, VIN o nombre y
llevate la respuesta lista para contarle al cliente.`
- **Forma**: barra de búsqueda enfocada, un resultado, y dentro una tarjeta con
  el panel `Para contarle al cliente`, un botón `Copiar`, la leyenda `Sin
montos ni datos internos.`, el recorrido horizontal de 12 pasos y un pie:
  candado + `Lo único que lo frena: falta el Título de propiedad.` + botón
  `Abrir el vehículo`.

**Archivos nuevos**

- `src/app/(logistica)/logistica/donde-esta/page.tsx`
- `features/logistica/lib/customer-narrative.ts` — **puro**, sin I/O
- `features/logistica/components/where-is-it/` — `SearchResultCard`,
  `CopyNarrativeButton` (cliente, `navigator.clipboard`)

**Queries que lo alimentan** — `getLogisticsVehiclesList` con `q` resuelve la
búsqueda (ya busca por `name`/`lot`/`vin`). El detalle sale de
`getVehicleFlow`, que ya devuelve fase, historial y pasos.

**Queries que faltan** — ninguna. Todo lo que el párrafo necesita ya está
proyectado: fase actual y `state_entered_at` (`logistics_vehicles`), embarque
activo con su ETA (`getVehicleActiveShipment`), y el documento bloqueante
(`computeTransitionBlock`).

**Decisión: el párrafo es una plantilla, no una llamada a un modelo.**
El texto del prototipo —«El vehículo está en el patio de Long Beach esperando
embarque. Sale en el MSCU-2026-0512, con llegada estimada a Iquique el 7 de
septiembre. Lleva 6 días en el patio y estamos completando el título de
propiedad para poder embarcarlo.»— mapea campo por campo a datos que ya
existen. El repo **sí** tiene infraestructura de IA (`POST /api/share/generate`
y `/api/share/rewrite`, contra DeepSeek, con los datos del asesor resueltos en
servidor), así que el precedente está; pero para una frase derivable al 100 %
una llamada de red que puede fallar, costar y variar es peor que un template.
Se deja anotado como alternativa si el negocio quiere tono variable.

⚠ La leyenda `Sin montos ni datos internos` es una **promesa que hay que
sostener en código**: la plantilla no puede tocar margen, costo ni precio. Va
como test de la función pura.

## B.4 · Vehículo → `/logistica/vehiculo/[id]`

- **Copy**: título `Toyota Corolla · 56000274`; subtítulo `2021 · VIN … · en
patio/warehouse USA desde el 30 de agosto`.
- **Forma**: banda superior con el **recorrido horizontal de 12 nodos**
  (`recorrido 18 d · quedan 9 pasos`), luego dos columnas. Izquierda: fila de
  fase (`6 de 15 d`, píldora `1 requisito sin cumplir`), las tres tarjetas
  **`Antes` · `Ahora` · `Después`**, y `Lo que ya pasó`. Derecha: `Pertenece a`
  (embarque · declaración · cliente, con chevron) y `Plata` (`+$4.180`,
  `margen proyectado`).

**Archivos que se modifican**

- `src/app/(logistica)/logistica/vehiculo/[id]/page.tsx`
- `features/logistica/components/stepper/logistics-stepper.tsx` — de acordeón
  vertical a **recorrido horizontal**. `logistics-step-row.tsx` y
  `STEP_STATUS_LABEL` se conservan: el vocabulario de estados no cambia
- `features/logistica/lib/stepper-status.ts` — ver ⚠ abajo

**Queries que lo alimentan** — `getVehicleFlow(id, role)` ya devuelve todo el
esqueleto; `getVehicleMargin(id, canReadMargin)` la plata;
`getVehicleActiveShipment` / `getVehicleActiveCustomsDeclaration` el
«Pertenece a».

**⚠ Datos del prototipo sin respaldo**

- ⚠ **`6 de 15 d` («almacenaje corriendo»)**: el numerador es
  `state_entered_at`, pero el denominador **no existe por fase**
  (`stale_after_days` en NULL). Mismo problema que B.2.
- ⚠ **`Grúa a patio USA: $340 imputados`** dentro de la tarjeta `Antes`:
  `vehicle_expenses` **no tiene `state_id`**. Un gasto se imputa a un vehículo
  y a una categoría, nunca a una fase. Atribuirlo por la fecha del gasto
  contra `logistics_state_spans` es posible pero es una inferencia, no un
  hecho. **Recomendación**: mostrar el gasto por **categoría** (que sí existe
  y cuyos nombres ya espejan las fases: «Grúa / traslado a patio USA»,
  «Almacenaje / warehouse USA», «Flete marítimo»…), y decir que es categoría,
  no fase.
- ⚠ **`quedan 9 pasos`** asume que la cadena es lineal. Lo es en el seed, pero
  el grafo permite ramas y «En patio» tiene 6 salidas. Con 12 fases y el
  vehículo en la #3, «quedan 9» es correcto solo por la ruta sembrada.
- ⚠ **`recorrido 18 d`** = suma de estadías cerradas del vehículo. Se puede
  con `logistics_state_spans`, pero esa vista tiene un `COMMENT` que
  **prohíbe consultarla desde la app** («devuelve el historial entero»). Para
  un solo vehículo el argumento no aplica —es una query acotada por
  `vehicle_id`— pero hay que decidirlo explícitamente y ajustar el comentario,
  o derivarlo del `history` que `getVehicleFlow` ya trae.
- ⚠ La tarjeta `Ahora` mezcla tres cosas de fuentes distintas: documento
  faltante (existe), `Confirmar el booking con MSC (ETA 07 sep)` (**no existe
  ningún concepto de "booking confirmado"** en `shipments`) y el almacenaje.
  El segundo ítem no tiene columna: o se agrega, o se cae de la tarjeta.
- ⚠ **El prototipo no dibuja el equivalente de la tab «Relaciones»** del
  drawer actual: la ficha comercial, el cliente y las cotizaciones se reducen
  a una fila `Cliente → Marisol Quiroga` con chevron. Hoy eso es
  `LogisticsDrawerRelacionesTab` con `QuoteMasterDetail` y 6 params de URL.
  **Recomendación**: conservar esa superficie como sub-vista de esta página
  (misma regla de «nada se apila»), no borrarla — es el trabajo de F9 del v1 y
  el único camino desde logística a una cotización.

`deriveLogisticsSteps` colapsa hoy «omitido» y «pendiente» en un solo
`sin_registro` (desvío deliberado de F2, documentado en el propio archivo). El
prototipo usa cuatro estados de nodo: `completo`, `actual`, `bloqueado`,
`pendiente` — **compatible** con lo que hay, sin reabrir esa decisión.

## B.5 · Embarque → `/logistica/embarques/[id]`

- **Copy**: título `MSCU-2026-0512`; subtítulo `Embarque · Mediterranean
Shipping Company · Long Beach → Iquique · ETA 07 sep 2026`.
- **Forma**: izquierda, `Los 4 vehículos del embarque` con tres botones
  secundarios (`Prorratear flete` · `Documento común` · `Avanzar en lote`), una
  tabla con **columna de checkbox** y un pie de selección fijo: `2
seleccionados` + `Avanzar los 2 a «Arribado a puerto Chile»`. Derecha:
  tarjeta `Siguiente acción` (`Confirmar el arribo`, botón `Marcar arribo
real`) y `Datos del embarque` con link `Editar`.

⚠ **El prototipo no dibuja la lista de embarques**, pero la nav le pone badge
`7` y el prototipo del estado actual muestra 7 tarjetas. El ítem de nav
«Embarques» abre directamente **un** embarque. ✅ **Decidido (Decisión 4):
se conserva la lista** (`/logistica/embarques`, el grid de `ShipmentCard` de
hoy, que ya funciona) y se agrega el detalle como página. Era un hueco del
prototipo, no una decisión de retirarla.

**Archivos nuevos**

- `src/app/(logistica)/logistica/embarques/[id]/page.tsx`
- `features/logistica/components/entity-vehicles-selection.tsx` — la selección
  múltiple, que **no existe hoy en ninguna parte de la feature**

**Archivos que se modifican**

- `features/logistica/components/shared/entity-vehicles-panel.tsx` — gana
  columna de checkbox y un pie de selección. Es compartido con Declaraciones,
  así que el cambio es aditivo y sirve para las dos
- `features/logistica/components/shared/bulk-state-change-modal.tsx` — hoy
  opera sobre **todos** los vehículos activos de la entidad; tiene que aceptar
  el subconjunto seleccionado. Su copy («…contra los N vehículo(s) activos»)
  cambia con eso
- `src/app/(logistica)/logistica/embarques/page.tsx` — la tarjeta deja de abrir
  un drawer y navega

**Queries que lo alimentan** — `getShipmentDetail(id)` (server) tiene todos los
campos; `fetchShipmentDetail` (client) queda sin uso al desaparecer el drawer.
Las actions (`prorateShipmentFreight`, `uploadShipmentDocument`,
`previewShipmentTransition`, `applyShipmentTransition`) se conservan tal cual.

**Queries que faltan** — ninguna. ⚠ Pero `getShipmentsListData`
(`queries/shipments.ts:47-58`) **no tiene `.range()` ni `.limit()`** y después
hace `.in('shipment_id', <todos los ids>)`: ver §E.5.

**⚠ Datos del prototipo sin respaldo**

- `Flete $800` por vehículo ✅ existe (`vehicle_expenses` vía
  `prorateShipmentFreight`), pero es un **gasto**, no una columna del embarque:
  hay que leerlo de los gastos de categoría flete de cada vehículo.
- `Marcar arribo real` ✅ existe (`shipments.arrived_at`).
- ⚠ `Arribó hace 21 d, sin confirmar` (que la Bandeja también usa) exige
  comparar `eta` contra hoy con `arrived_at IS NULL`. Es derivable, no hay
  columna «sin confirmar».
- ⚠ **`canManageVehicles` hoy es `canWrite && status === 'planned'`**
  (`shipment-drawer/vehiculos-tab.tsx:29`). El prototipo muestra la selección y
  el avance en lote sobre un embarque `En tránsito`. Son cosas distintas —
  _asignar/quitar_ vehículos vs. _avanzar de fase_— pero conviene que el
  código lo separe explícitamente, porque hoy el mismo booleano gobierna la
  barra entera.

## B.6 · Declaraciones → `/logistica/declaraciones`

- **Copy**: título `Declaraciones`; subtítulo `6 declaraciones aduaneras,
ordenadas por el plazo de tributos. Tres ya están vencidas.`; botón de header
  `Nueva declaración`.
- **Forma**: **tabla** de 6 columnas —`Declaración` · `Despachante` · `Aforo` ·
  `Vehículos` · `Plazo de tributos` · `Siguiente`—, con `recinto` como
  sub-línea. Una acción contextual por fila, distinta según el estado:
  `Registrar pago` · `Ver plazos` · `Cerrar DUI` · `Cargar número`.
- Pie: `El aforo lo pone la aduana, no se elige acá. Rojo significa revisión
física: sumá dos o tres días al plazo.`

**Archivos nuevos**

- `src/app/(logistica)/logistica/declaraciones/page.tsx` y `[id]/page.tsx`
- `features/logistica/components/customs-table.tsx`

**Archivos que se modifican / se retiran**

- `customs-card.tsx` **se retira** (la tarjeta muere con el grid). ⚠ Su
  `AFORO_STYLE` tiene un bug de contraste conocido —pinta texto con el hue base
  del tema en vez del token `-ink`, contra la regla de `CLAUDE.md`
  (`docs/PLAN.md:25-28`, README:1097-1104)—. Retirar el componente **cierra el
  bug de paso**, siempre que la tabla nueva no copie el mapa de estilos
- `TaxDueBadge` **se conserva**: lo consume además
  `vehicle-drawer/resumen-tab.tsx:173`
- `customs-list-client.tsx` se reescribe sin drawer

**Queries que lo alimentan** — `getCustomsDeclarationsListData` y
`getCustomsDeclarationDetail` sirven; el conjunto de campos ya incluye
`dui_number`, `aforo_channel`, `broker_company_id`, `customs_warehouse` y
`tax_due_date`.

**Queries que faltan** — ninguna.

**⚠ Datos del prototipo sin respaldo**

- `recinto` ✅ `customs_declarations.customs_warehouse`.
- `Sin número todavía` / `Sin recinto asignado` ✅ ambas columnas son nullable.
- ⚠ **El orden por plazo se afirma en la prosa del subtítulo y no hay ningún
  control de orden** en la pantalla. ✅ **Fijo**, en el `ORDER BY`
  (`tax_due_date ASC NULLS LAST, id`; el desempate por `id` lo exige `.range()`,
  §E.5). Al implementarlo apareció que **el prototipo se contradice con su
  propio subtítulo**: dibuja la DUI pagada (`2026-C-104588`) quinta, pero es la
  que tiene el plazo más antiguo de las seis. Gana la regla escrita, así que en
  la pantalla real sale primera.
- ⚠ **`Pagado el 12 jul`** implica un estado de pago de tributos que **no
  encontré**: `customs_declarations` tiene `tax_due_date` pero **ninguna
  columna de pago**. ✅ **Resuelto en G8 sin agregar la columna** (Decisión 6):
  se deriva de los `vehicle_expenses` de categoría «Tributos aduaneros», con la
  condición escrita una sola vez en el `case` de
  `logistics_customs_tax_status()`. `Cerrar DUI` pasó a ser el avance en lote
  fuera de la fase `023`, que es lo único implementable sin columna de cierre y
  lo que operativamente significa cerrar una DUI.

## B.7 · Archivos → `/logistica/archivos`

- **Copy**: título `Archivos`; subtítulo `Los documentos del ciclo, ordenados
por lo que le falta al vehículo — no por carpeta.`
- **Forma**: tres grupos con el mismo patrón de la Bandeja —
  `Falta y bloquea` (5) · `Por revisar` (7) · `Rechazados` (2)—, filas con
  `tipo · vehículo/lote · nota con dot de fase · botón` (`Subir` / `Revisar` /
  `Pedir de nuevo`). Pie con `Ver carpetas`. 5 + 7 + 2 = **14** = el badge.

**Archivos nuevos**

- `features/logistica/queries/document-tasks.ts` — `getDocumentTasks()`
- `features/logistica/components/files/` — `DocumentTaskGroup`,
  `DocumentTaskRow`

**Archivos que se modifican**

- `src/app/(logistica)/logistica/archivos/page.tsx` — la raíz pasa a ser la
  vista por tareas; **la vista de carpetas de hoy se mueve** a
  `/logistica/archivos/carpetas` con sus dos ramas `?por=` intactas
- las dos hojas (`vehiculo/[id]`, `tipo/[id]`) **no se tocan**

**Queries que lo alimentan** — `getFilesDocumentTypes`, `getVehicleFiles`,
`getDocumentTypeFiles`, `getLogisticsFileUrl` se conservan enteras.

**Queries que faltan** — `getDocumentTasks()`, que es la parte difícil:

- `Por revisar` y `Rechazados` salen directo de `vehicle_documents`
  (`status IN ('uploaded','rejected')`, `deleted_at IS NULL`) — hay índice
  parcial para `uploaded` (`idx_vehicle_documents_uploaded`).
- ⚠ **`Falta y bloquea` es lo contrario: filas que NO existen.** Hay que cruzar
  cada vehículo con los `vehicle_state_requirements` **bloqueantes** de su
  fase destino y quedarse con los tipos sin documento aprobado. Es un
  anti-join, y hoy no hay ninguna query que lo haga sobre el universo: el
  tablero lo resolvía **por columna**, acotado a 25 tarjetas.
- ⚠ **`Bloquea Embarcado (naviera)`** (la nota de cada fila) nombra la fase
  **destino**, no la actual. Eso es coherente con `change_vehicle_state()`,
  que valida los requisitos del estado al que se entra, pero **no** con
  `computeDocumentProgress`, que cuenta lo esperado hasta la fase actual
  inclusive. Las dos semánticas conviven a propósito; la pantalla tiene que
  elegir la primera y decirlo.
- ⚠ `Rechazado: ilegible` necesita el motivo. `setVehicleDocumentStatus` acepta
  `notes` desde F4 ✅, así que el dato existe si alguien lo escribió.
- ⚠ `Cargado hace 2 d por Ana P.` necesita `uploaded_by` → `profiles`. La
  columna existe ✅; el join no está en ninguna query de archivos hoy.

## B.8 · Medición → `/logistica/medicion`

- **Copy**: título `Medición`; subtítulo `Dónde se acumula el flujo, cuánto
tarda cada etapa y qué vence pronto.`
- **Forma**: fila de 4 KPI, luego `Dónde se pierde el tiempo` (12 barras en
  orden de cadena) y `Vence pronto` (tabla de 4 filas).

**Archivos que se modifican**

- `src/app/(logistica)/logistica/panel/page.tsx` → `medicion/page.tsx`
- `features/logistica/components/panel/` — se conservan las 4 primitivas y las
  6 tarjetas; se agrega la fila de KPI

**Queries que lo alimentan** — las cinco de `logistics-metrics.ts` sirven.

| KPI del prototipo             | Respaldo                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Bloqueados hoy` `8`          | ✅ derivable de `computeTransitionBlock`, igual que la Bandeja                                                                                                                                                                                                                                                         |
| `Trabados +15 d` `0`          | ✅ `getStalledCount`                                                                                                                                                                                                                                                                                                   |
| `Cuello de botella` `11 días` | ✅ `getAvgDaysByPhase` + el Δ contra umbral de `phase-duration-card.tsx:40-47`                                                                                                                                                                                                                                         |
| `Margen en riesgo` `$2.4k`    | ⚠ **No existe ninguna métrica así.** `get_vehicle_margin()` es por vehículo y `logistics.margin.read` la gatea; agregarla entre vehículos es literalmente «el reporte consolidado de márgenes», que el README de la feature (línea 1144) declara «la única fase que queda sin construir». **Fuera de alcance**: ver §F |

**⚠ Otras contradicciones del prototipo en esta pantalla**

- El sub-copy promete «La marca vertical es el umbral configurado» y **el
  prototipo no dibuja ninguna marca vertical**. `BarChart` **ya soporta**
  `reference` y `referenceLabel` (`panel/bar-chart.tsx`), así que acá gana el
  copy: la marca se dibuja.
- `En chapería (Chile): 4,5 días sobre el umbral` no reconcilia con umbral 15 y
  valor 11 (sería −4). El número correcto sale del Δ real; el copy del
  prototipo es del mockup.
- El prototipo normaliza cada barra con `dias / 15`, cableando el umbral por
  defecto. Con `stale_after_days` por fase (B.9) eso deja de ser correcto.

## B.9 · Configuración de fases → `/configuracion/flujos`

**No es una pantalla nueva: ya existe**, con `FlujosScreen` (canvas + lista +
inspector) sobre `getFlujosData()`, y gate `requireRole('owner')`. Lo que le
falta es la mitad documental.

- **Copy**: `El camino del vehículo` · `De la subasta al patio. Cada cambio de
acá afecta a los 53 vehículos que están en la cadena ahora mismo.`
- **Tres vistas**: `El camino` (grafo) · `Lista` (tabla de 7 columnas) ·
  `Historial de cambios`.
- **La sección nueva del inspector es `Qué pide para entrar`**, con link
  `Agregar` y una tarjeta por requisito: píldora **`bloquea`** (roja, candado)
  o **`solo avisa`** (gris), más una línea de efecto medido («Hoy detiene a 1
  (Subaru Outback)»).

**Archivos nuevos**

- `features/configuracion/actions/state-requirement-actions.ts` — alta, baja y
  cambio de `is_blocking`. ⚠ **Hoy no hay ni un `insert`/`update`/`delete`
  sobre `vehicle_state_requirements` en todo `src/`**: las 9 apariciones de esa
  tabla son `SELECT` (verificado por grep). Esta es la primera escritura
- `features/configuracion/components/flujos/state-requirements-section.tsx`
- `features/configuracion/queries/flujos-audit.ts` — el historial

**Archivos que se modifican**

- `features/configuracion/queries/flujos.ts` — sumar
  `vehicle_state_requirements` + `document_types` a `getFlujosData()`
- `features/configuracion/actions/vehicle-state-actions.ts` — ⚠ **hoy no
  escribe `audit_logs`** (verificado). Hay que agregarlo
- `features/configuracion/components/flujos/flow-inspector.tsx` — secciones
  nuevas

**Migraciones necesarias** (las únicas de todo el plan)

1. `ALTER TYPE log_action ADD VALUE` **× 4** (`state_requirement_created`,
   `state_requirement_updated`, `state_requirement_deleted` y
   `document_type_updated` — este último por la Decisión 2), **en su propia
   migración**: es la lección de `20260827020000`/`020001` que
   `docs/PLAN.md:276` deja escrita. **Hecho en G1.**
2. Las **4 RPC `SECURITY DEFINER`** de `vehicle_states` /
   `vehicle_state_transitions`, porque `audit_logs` no admite `insert` desde
   una server action (policy `WITH CHECK (false)`, squash línea 14575).
   **Hecho en G1**; G2 agrega las suyas para `vehicle_state_requirements` y el
   renombre de `document_types`.
3. Los `INSERT` de requisitos de §C, con su espejo obligatorio en
   `supabase/seed/02_catalogos.sql` (`01_base.sql` hace `TRUNCATE`). **G3.**

**Lo que NO hace falta**: RLS. La policy
`"vehicle_state_requirements: gestionar"` ya existe y ya está gateada por
`has_permission('logistics.state_config.write')` (squash, línea 15662).

**⚠ Contradicciones del prototipo de Flujos con el código**

- ⚠ Declara **13 fases**: agrega `En subasta` (#10) y `Pendiente de resultado`
  (#20) y **omite `Alistamiento / preparación final`** (#85). Sus conteos de
  vehículos suman **52** mientras el encabezado dice **53** — y el faltante es
  exactamente el único vehículo de Alistamiento. **Gana el código.** Además, la
  pantalla de configuración opera sobre **los 24 `vehicle_states`**, no sobre
  las 12 fases de tablero ni sobre 13: tiene el toggle `Es una fase de
logística`, así que por definición tiene que poder ver los que están en
  `false`.
- ⚠ Usa nombres abreviados que no son los del catálogo (`Póliza de transporte`,
  `Evidencia pre-reparación`, `Comprobante de tributos`,
  `Chapería finalizada / CC`, `En nacionalización (aduana)`). **Gana el
  catálogo**: los nombres son datos editables, no copy.
- ⚠ `Historial de cambios` **renderiza vacío hoy**. El enum `log_action` ya
  trae `state_created`, `state_updated`, `state_deleted`, `transition_created`
  y `transition_deleted`, y `actividad/lib/action-labels.ts:32-36` ya les puso
  etiqueta en español — **pero nadie los escribe**.
- ⚠ El grafo dibuja los nodos con `role="button"` y `pick: () => {}`: la
  selección **es un no-op** y el inspector está clavado en `SELECTED = 5`. No
  hay control numérico de orden en el inspector, ni switch visible para
  `bloquea`/`solo avisa`, ni reordenamiento por arrastre. Hay que diseñarlos.
- ⚠ `Cuándo avisar que está trabado` (campo `15` + badge `heredado`) mapea
  limpio a `vehicle_states.stale_after_days` (nullable, `CHECK >= 0`, con `0` =
  opt-out explícito según el `COMMENT`). ✅ Es el que destraba B.2 y B.4.
- ⚠ `No se puede borrar: 46 vehículos la tienen en su historial` ✅ es cierto:
  `vehicle_state_history` referencia el estado, y `auction_auto_state_id` es
  `RESTRICT`. Jubilar (`is_active = false`) es la salida correcta y ya está
  implementada como dato.

---

# C. Requisitos documentales por fase

## C.1 Lo que hay hoy — 10 filas, verificadas

Único sitio del repo que inserta en `vehicle_state_requirements`:
`supabase/seed/02_catalogos.sql`, en dos bloques.

**Bloque 3.c — 6 bloqueantes** (`:127-134`):

| Fase                           | Documento                             | `is_blocking` | `notes` del seed                                              |
| ------------------------------ | ------------------------------------- | ------------- | ------------------------------------------------------------- |
| `017` En patio/warehouse USA   | Título de propiedad                   | `true`        | Sin título no se puede consolidar ni embarcar.                |
| `018` Embarcado (naviera)      | Bill of Lading                        | `true`        | El BL es la prueba de embarque.                               |
| `020` En chapería (Chile)      | Evidencia fotográfica pre-reparación  | `true`        | Estado del vehículo al ingresar a la chapería.                |
| `021` Chapería finalizada / CC | Evidencia fotográfica post-reparación | `true`        | Evidencia del trabajo terminado, base del control de calidad. |
| `023` En nacionalización       | MIC/DTA                               | `true`        | MIC/DTA para el tránsito aduanero.                            |
| `023` En nacionalización       | DUI                                   | `true`        | DUI para la nacionalización.                                  |

**Bloque 3.d — 4 esperados** (`:140-145`), que agregó F3:

| Fase                      | Documento                                 | `is_blocking` |
| ------------------------- | ----------------------------------------- | ------------- |
| `003` Subasta ganada      | Factura de compra (subasta)               | `false`       |
| `018` Embarcado (naviera) | Póliza de seguro de transporte            | `false`       |
| `023` En nacionalización  | Comprobante de pago de tributos aduaneros | `false`       |
| `024` RUAT en trámite     | RUAT                                      | `false`       |

**Cobertura real: 7 de las 12 fases.** Sin ningún requisito quedan **5**:
`016` Grúa a patio USA · `019` Arribado a puerto Chile · `022` En tránsito
terrestre a Bolivia · `009` En patio · `008` Alistamiento / preparación final.

## C.2 El prototipo de Flujos declara exactamente esas mismas 10 filas

Su array `TRUNK` no agrega **ni un** requisito nuevo. Y no es un descuido del
mockup: sus propios chips de la franja «Revisar» lo dicen —
`6 de 13 fases no piden ningún documento` y `2 fases piden documentos que no
bloquean nada` (esas dos son Subasta ganada y RUAT en trámite, que solo tienen
esperados). El «6 de 13» es el mismo hueco que acá da 5 de 12, contado sobre su
lista de 13 fases.

**Conclusión que hay que decir en voz alta: el prototipo confirma el statu quo,
no lo extiende.** La pregunta de negocio que el v1 dejó abierta —«qué documento
se espera en cada una de las 12 fases»— **sigue abierta**. Lo que el prototipo
sí aporta es el **vocabulario** y el lugar donde se responde:

| Capa                       | Término                                                    |
| -------------------------- | ---------------------------------------------------------- |
| dato                       | `bloqueante` / `esperado` (= `is_blocking` `true`/`false`) |
| píldora del inspector      | `bloquea` / `solo avisa`                                   |
| sufijo en la vista Lista   | `… (solo avisa)`                                           |
| historial                  | `como esperado, no bloqueante`                             |
| botón de arreglo del modal | `Dejarlo como esperado, no bloqueante`                     |

Y encuadra el requisito como precondición **para entrar** a la fase («Qué pide
para entrar», «Ningún vehículo entra a esta fase sin el BL aprobado»). Eso
coincide con `change_vehicle_state()` y con `previewShipmentTransition`, que
consultan `.eq('state_id', toStateId)`.

## C.3 Los requisitos de las 5 fases sin cubrir — **confirmados**

Dos reglas que no son inferencia y que enmarcan la propuesta:

1. **Todo lo nuevo entra como `is_blocking = false`.** Regla heredada del v1
   (§F3): un bloqueante de más **traba transiciones en producción**, porque
   `change_vehicle_state()` rechaza. Promover a bloqueante es una decisión
   aparte y explícita del negocio.
2. ⚠ **Un mismo `document_type_id` no debería repetirse en dos fases de la
   cadena.** `computeDocumentProgress` (`lib/document-progress.ts:70-79`)
   itera **por fila de requisito**, no por tipo: dos filas del mismo tipo en
   fases distintas suman **dos** al `expected` y **dos** al `approved`. La
   razón no se distorsiona, pero los totales que ve el usuario sí (`4/4` donde
   corresponde `2/2`). Esto descarta la salida barata de reciclar tipos
   existentes —por ejemplo poner MIC/DTA también en «En tránsito terrestre»,
   que es tentador porque su propia `notes` dice «para el tránsito aduanero».

Por eso la propuesta es **cinco tipos de documento nuevos**, uno por fase, cada
uno atado a un hecho físico verificable de esa fase:

| Fase sin requisito                     | Tipo de documento propuesto (**nuevo**) | `is_blocking` | Por qué                                                                                                      |
| -------------------------------------- | --------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `016` Grúa a patio USA                 | Comprobante de retiro de subasta        | `false`       | Es el papel que entrega el yard al liberar la unidad; hoy el costo de grúa se imputa sin respaldo documental |
| `019` Arribado a puerto Chile          | Aviso de llegada / descarga             | `false`       | Lo emite la naviera; es lo que dispara el plazo de almacenaje en puerto                                      |
| `022` En tránsito terrestre a Bolivia  | Carta de porte terrestre                | `false`       | El tramo terrestre tiene su propio transportista y su propio documento, distinto del BL marítimo             |
| `009` En patio                         | Acta de recepción en patio              | `false`       | Cierra la cadena de custodia: quién recibió, en qué estado                                                   |
| `008` Alistamiento / preparación final | Checklist de alistamiento               | `false`       | Es el control previo a la entrega; hoy no queda registro de que se hizo                                      |

✅ **Las cinco quedaron confirmadas tal como están** (Decisión 1, 2026-09-07).
Nacieron como inferencia —no salen del prototipo, ni del seed, ni de ningún
comentario del código: se dedujeron del nombre y la `description` de cada
fase— y el negocio las validó una por una. Ya no hay pregunta abierta acá:
esto es **alcance de G3**.

Queda anotado, por si alguna vez se revisan: «dejar la fase vacía» habría sido
una respuesta legítima —no toda fase tiene por qué pedir un papel— y es
preferible a inventar un requisito que nadie va a cargar, porque uno que nadie
cumple convierte el medidor `aprobados/esperados` en ruido permanente.

Costo de implementarlo: 5 filas en `document_types` + 5 en
`vehicle_state_requirements`, con su espejo en `02_catalogos.sql`. **Solo
datos: el esquema no cambia.**

## C.4 Qué pasa con `is_blocking = false`

La premisa de partida era que la columna «existe y nadie la lee». **Eso dejó de
ser cierto en F4.** Hoy:

- **`is_blocking = true` → obligatorio.** Lo hace cumplir
  `change_vehicle_state()` en SQL (squash, líneas 1145-1163: solo cuentan
  documentos `approved` y **no borrados**). El front lo anticipa con
  `computeTransitionBlock`, y lo consultan filtrando `.eq('is_blocking', true)`
  el tablero (`operations-board.ts:104`), las dos actions de preview
  (`shipments-actions.ts:337`, `customs-actions.ts:336`), el inicio de admin
  (`admin-operations.ts:238`) y la referencia de la ficha de vehículo
  (`vehicle-logistics-reference.ts:72`).
- **`is_blocking = false` → esperado.** Cuenta para el progreso y no traba
  nada. Lo consume `computeDocumentProgress`, que **a propósito no filtra**
  (`document-progress.ts:43-44`: «`requirements` es el catálogo completo
  (bloqueantes y no), sin filtrar por `is_blocking`: lo esperado incluye los no
  bloqueantes»), y a través suyo las cuatro superficies del medidor.

**Lo que falta no es lectura: es escritura.** No hay ni un `insert`, `update` o
`delete` sobre esa tabla en todo `src/`. La RLS ya está lista
(`"vehicle_state_requirements: gestionar"`, gateada por
`logistics.state_config.write`), el permiso ya está sembrado, y
`getLogisticsPermissions()` ya lo proyecta como `canConfigStates` — **un
booleano que hoy no consume nadie**. La pantalla B.9 es lo único que falta para
cerrar el circuito.

Una asimetría que conviene dejar escrita porque va a confundir a quien
implemente: **las dos semánticas conviven a propósito**. El bloqueante es una
precondición para **entrar** a una fase (se evalúa contra `toStateId`); el
esperado es un ítem de checklist de las fases **ya alcanzadas** (se evalúa con
`sort_order <= actual`). Son dos preguntas distintas sobre la misma tabla, y
las pantallas B.7 y B.4 usan una cada una.

## C.5 Qué pasa con los «4 tipos huérfanos»

**Dejaron de ser huérfanos en F3.** Hoy los 10 tipos del catálogo están
referenciados por al menos un requisito, así que el conteo de huérfanos es
**cero**. Ahí fueron a parar:

| Tipo                                      | Fase que lo adoptó        | `is_blocking` |
| ----------------------------------------- | ------------------------- | ------------- |
| RUAT                                      | `024` RUAT en trámite     | `false`       |
| Factura de compra (subasta)               | `003` Subasta ganada      | `false`       |
| Póliza de seguro de transporte            | `018` Embarcado (naviera) | `false`       |
| Comprobante de pago de tributos aduaneros | `023` En nacionalización  | `false`       |

Es exactamente el mapeo que el v1 proponía como respuesta por defecto a su
pregunta abierta #2, y se implementó tal cual.

⚠ **Un comentario del seed quedó desactualizado con ese cambio**:
`02_catalogos.sql:28-34` sigue describiendo tipos que «no son bloqueantes de
ninguna transición, solo checklist y respaldo de costo», hablando de «los 3
últimos» cuando el bloque 3.d de abajo adopta 4. No se corrige acá —este
documento no toca archivos— pero es una línea a arreglar cuando se toque ese
seed para C.3.

**El problema hoy es el inverso del que la premisa suponía**: no sobran tipos
sin fase, faltan fases sin tipo. Y su consecuencia está documentada en el
README de la feature (línea 1087): en esas 5 fases
`computeDocumentProgress` devuelve `0/0` —que la UI pinta como «—»— **no
porque el vehículo esté al día, sino porque nadie definió qué se espera ahí**.

---

# D. Orden de implementación

**Regla dura de todo el orden**: ninguna fase puede terminar dejando una
pantalla de la nav nueva inexistente o en 404. De ahí que **G0 cree las siete
rutas antes de reescribir ninguna** —montando el contenido de hoy donde
todavía no hay contenido nuevo— y que **cada retirada viaje con su redirect en
el mismo commit**, nunca en uno posterior.

Leyenda: 🟢 solo presentación · 🟡 toca datos (lectura o escritura) ·
🔴 migración de BD.

### G0 · ✅ La cáscara: sidebar nueva y las siete rutas vivas — hecha (2026-09-07)

- **Toca**: `(logistica)/layout.tsx` (sidebar de tres grupos, reemplaza a
  `LogisticaSubNav`); rutas nuevas `cadena/`, `declaraciones/`, `medicion/`,
  `donde-esta/`, `embarques/[id]/`, `archivos/carpetas/`.
- Cada ruta nueva monta **lo que ya existe**: `cadena` renderiza la `Lista`
  actual, `medicion` el panel actual, `declaraciones` el grid actual,
  `archivos/carpetas` el explorador actual. `donde-esta` es lo único con
  contenido nuevo mínimo (buscador + tarjeta de resultado, §B.3).
- Las rutas viejas **siguen vivas** en esta fase: nada se retira todavía.
- **Terminado cuando**: los 7 ítems de la sidebar navegan y renderizan;
  `/logistica`, `/logistica/embarques`, `/logistica/nacionalizacion`,
  `/logistica/archivos`, `/logistica/panel` y las 3 rutas `/logistica/fase/**`
  siguen respondiendo 200; `pnpm typecheck && pnpm run lint && pnpm build` en
  0 errores / 0 warnings.

### G1 · ✅ Auditoría de la configuración de fases — hecha (2026-09-07)

> ⚠ **Corregido al implementar (2026-09-07).** Dos premisas de la versión
> original de esta fase eran falsas y cambian su forma. Quedan escritas acá
> porque son la clase de cosa que se vuelve a suponer mal.
>
> 1. **`audit_logs` no se puede escribir desde TypeScript.** La policy
>    `"audit_logs: nadie inserta directo" … WITH CHECK (false)` (squash, línea 14575) lo prohíbe para `authenticated`. Los ~44 `insert into audit_logs`
>    del repo viven **todos** dentro de funciones `SECURITY DEFINER`. «Escribir
>    `audit_logs` en las 4 actions» era inimplementable: el patrón real del
>    repo es **RPC `SECURITY DEFINER` + action como wrapper `.rpc()`**
>    (`role-actions.ts`, misma feature), o trigger. Se eligió RPC porque además
>    mete el gate de permiso que las 4 actions hoy **no tienen** (solo las
>    frena RLS).
> 2. **Los 5 valores de enum que G1 emite ya existían.** `state_created`,
>    `state_updated`, `state_deleted`, `transition_created` y
>    `transition_deleted` están en el enum desde siempre, ya tienen etiqueta y
>    tono en `action-labels.ts`, y `supabase/seed/07_actividad.sql:176` ya fijó
>    la convención (`target_table='vehicle_states'`, el renombre modelado como
>    `state_updated` con `old_data.name`/`new_data.name`). **Faltaban los
>    emisores, no los valores.** Los valores nuevos que agrega esta fase son
>    **para G2**, y no los consume nadie todavía.

- **Toca**: **dos** migraciones + tres archivos.
  1. `ALTER TYPE log_action ADD VALUE` **× 4** — `state_requirement_created`,
     `state_requirement_updated`, `state_requirement_deleted` y
     `document_type_updated` (este último por la Decisión 2) — **sola en su
     archivo**, sin nada que la consuma (`docs/PLAN.md:276`).
     `state_requirement_updated` entra ahora, aunque §B.9 no lo pedía, porque
     el cambio de `is_blocking` es la operación **de más riesgo** del rediseño
     y sería la única sin rastro; y porque un valor de enum **no se puede
     borrar**, así que se agregan de una vez, como ya hizo
     `20260806220000_rbac_audit_log_actions.sql`.
  2. Las **4 RPC `SECURITY DEFINER`** que mutan y auditan en la misma
     transacción: `create_vehicle_state`, `update_vehicle_state`,
     `add_vehicle_state_transition`, `remove_vehicle_state_transition`.
     Gate `get_my_role() = 'owner'`, **exactamente el que hoy aplican** las
     policies `vehicle_states: owner CRUD` y
     `vehicle_state_transitions: owner CRUD`: G1 no cambia quién escribe, solo
     deja de depender de que RLS sea la única barrera.
  - `configuracion/actions/vehicle-state-actions.ts` — las 4 actions pasan a
    ser wrappers `.rpc()`, conservando el contrato `{ ok } | { error }` del que
    depende `FlujosScreen.runMutation`.
  - `actividad/lib/action-labels.ts` — **4** etiquetas nuevas, en `ACTION_LABEL`
    **y** en `ACTION_TONE`: los dos son `Record<LogAction, …>` exhaustivos a
    propósito, así que sin ellas **no compila**.
  - `actividad/lib/target-table-labels.tsx` — `vehicle_state_transitions` y
    compañía, o las filas de G1 se ven con el nombre crudo de la tabla.
- **Terminado cuando**: crear, renombrar o reordenar un estado desde
  `/configuracion/flujos` deja una fila en `audit_logs` visible en
  `/actividad`, con su etiqueta en español. Verificable a mano en local.
- **Independiente**: no bloquea ni depende de nada más que de sí misma.
- **No incluye la vista `Historial de cambios`** de la pantalla: §D se la
  asigna a **G2** («sobre lo que G1 empezó a escribir»). G1 llega hasta
  `/actividad`.

### G2 · ✅ Pantalla de configuración de fases, la mitad documental — hecha (2026-09-07)

- **Toca**: `configuracion/queries/flujos.ts` (sumar requisitos + tipos de
  documento); `actions/state-requirement-actions.ts` (**nuevo**: la primera
  escritura del repo sobre `vehicle_state_requirements`);
  `components/flujos/flow-inspector.tsx` (secciones `Qué pide para entrar`,
  `Cuándo avisar que está trabado`, `Fuera del tablero`);
  `components/flujos/flow-list.tsx` (columnas `Qué pide para entrar` y
  `Umbral`); vista `Historial de cambios` sobre lo que G1 empezó a escribir.
- **Sin migración**: la RLS y el permiso ya existen.
- **Terminado cuando**: un owner puede agregar un requisito a una fase,
  marcarlo `bloquea` / `solo avisa` y borrarlo, y el cambio aparece en el
  Historial; un **admin** ve la pantalla en solo lectura (§E.4); el medidor
  `aprobados/esperados` de un vehículo cambia al agregar un esperado.
- **Depende de**: G1 (para que el Historial no esté vacío).
- **Riesgo alto**: un `is_blocking = true` de más **traba transiciones en
  producción**. El formulario tiene que arrancar en `solo avisa` y pedir
  confirmación explícita para lo otro.

### G3 · ✅ Datos: los requisitos de las 5 fases sin cubrir — hecha (2026-09-07)

- **Toca**: migración de datos (5 `document_types` + 5
  `vehicle_state_requirements`) + su **espejo obligatorio** en
  `supabase/seed/02_catalogos.sql` (`01_base.sql` hace `TRUNCATE`). De paso,
  corregir el comentario desactualizado de `:28-34` (§C.5).
- ✅ **Desbloqueada**: el negocio confirmó los cinco requisitos de §C.3 tal
  como estaban propuestos (Decisión 1). Ya no hay pregunta abierta acá.
- **Todo entra `is_blocking = false`**, sin excepción.
- **Terminado cuando**: `supabase db reset` deja 15 requisitos y 15 tipos;
  ninguna transición que funcionaba antes falla después (verificable corriendo
  `previewShipmentTransition` sobre un embarque real antes y después).
- **Depende de**: G2 (conviene tener la pantalla para poder deshacer sin SQL).

### G4 · ✅ La cadena — hecha (2026-09-07)

- **Toca**: `logistics-vehicles-list.ts` (`ORDER BY state.sort_order,
state_entered_at`); `logistics-vehicles-table.tsx` (9 → 5 columnas);
  `components/chain/` (nuevo); subir el cálculo de cuello de botella de
  `panel/phase-duration-card.tsx` a `queries/` para que no haya dos verdades.
- **Retira en el mismo commit**: las 3 rutas `/logistica/fase/**` y sus 4
  queries de carpetas, con los redirects 308 de §A.2. `FolderGrid` **no se
  borra**.
- **Terminado cuando**: `/logistica/fase/<id>` redirige a
  `/logistica/cadena?fase=<id>`; `/logistica?q=<lote>` (el enlace del inicio de
  admin) sigue llevando al vehículo correcto; «Cargar 20 más» trae la página
  siguiente sin duplicar ni saltear filas con `created_at` empatado.
- **Depende de**: G0. Se beneficia de G2 (umbrales por fase) pero no lo
  necesita: sin umbrales, la barra se normaliza contra el promedio real
  (§B.2).

### G5 · ✅ Página del vehículo — hecha (2026-09-07)

- **Toca**: `logistica/vehiculo/[id]/page.tsx`; `stepper/logistics-stepper.tsx`
  (vertical → horizontal); tarjetas `Antes` / `Ahora` / `Después`. Conserva
  `StateChanger` (§A.3) y la sub-vista de Relaciones (§B.4).
- **Terminado cuando**: los 12 nodos pintan los 4 estados del prototipo; la
  tarjeta `Ahora` muestra el documento faltante con su botón de subida ya
  tipada; `LogisticsMiniStepper` sigue funcionando en `vehiculos` (su
  consumidor está fuera de este rediseño).
- **Depende de**: G0.

### G6 · ✅ Bandeja del día — hecha (2026-09-07)

> **La regla de precedencia, que era el problema central**: un vehículo cae en
> el PRIMER grupo cuya condición cumple, recorriendo `INBOX_BUCKETS` de arriba
> abajo (fuera de la cadena → bloqueado → vencido en aduana → embarque por
> cerrar → listo para avanzar → sin pendientes). Ese array es el único lugar
> donde la precedencia existe, y es a la vez el orden de render (filtrando por
> `visible`), así que no puede haber una pantalla que dibuje un orden y una
> regla que decida otro.
>
> Probada, no afirmada: `lib/inbox-buckets.test.ts` agota las 2⁵ combinaciones
> de hechos, y **`pnpm verify:inbox`** la comprueba contra Postgres —suma de los
> seis buckets == `logistics_chain_scope`, cada bucket contra un oráculo SQL
> independiente, ningún vehículo en dos, owner vs. asesor, avanzar saca la fila
> del grupo, y con 2.000 vehículos fabricados el conteo sigue exacto mientras la
> forma vieja da 414.
>
> Migración `20260907180000`: `logistics_inbox_facts()`,
> `logistics_inbox_summary()` y `logistics_inbox_rows()`, las tres
> `SECURITY INVOKER` sobre `logistics_chain_scope()` (Decisión 7). **Los hechos
> se derivan en SQL; la regla vive en TypeScript** — el SQL no decide ningún
> grupo. Ver §B.1 para los desvíos del prototipo.

- **Toca**: `logistica/page.tsx` (reescritura); `queries/daily-inbox.ts` y
  `lib/inbox-buckets.ts` (nuevos); `components/inbox/`.
- **Terminado cuando**: los cuatro grupos suman el número del subtítulo y el
  del badge; `Avanzar` mueve un vehículo y la fila desaparece del grupo;
  la partición es mutuamente excluyente (ningún vehículo en dos grupos), con
  la misma disciplina que `buildAdminWorkQueue` ya documenta.
- **Depende de**: G4 (comparte la resolución de «destino siguiente»).
- **Riesgo**: es la query más pesada del rediseño. Ver §E.5 antes de escribirla.

### G7 · ✅ Embarque: página, selección múltiple y lote — hecha (2026-09-07)

- **Toca**: `embarques/[id]/page.tsx` y `components/shipment-page/` (nuevos);
  `queries/shipment-vehicle-readiness.ts` (nueva);
  `shared/entity-vehicles-panel.tsx` (tabla de 5 columnas + checkbox + pie,
  aditivo: sin las props nuevas se comporta como antes, que es lo que sigue
  renderizando nacionalización hasta G8);
  `shared/entity-vehicles-selection.ts` (nueva, `useEntitySelection`);
  `shared/bulk-state-change-modal.tsx`; `embarques/page.tsx`.
- **Retiró**: `ShipmentDrawer` y `queries/shipment-detail.client.ts`, con el
  redirect 308 de `?open=`.
- **Terminado**: `/logistica/embarques?open=<id>` redirige 308 a la página;
  seleccionar 2 de 4 y avanzar mueve exactamente esos 2 (verificado contra
  `vehicle_state_history`); el preview sigue rechazando los bloqueados con su
  motivo.

Tres cosas cambiaron al implementarla, y quedan acá porque **G8 hereda las
tres**:

1. **Los productores de `?open=` eran cuatro, no tres** — ver §A.2. G6 agregó
   uno después de escribirse este documento y G5 movió otro de archivo. El censo
   de una retirada se vuelve a contar en el commit que retira, no se hereda.
2. **`is_blocking = false` no puede rechazar en el lote**, y ahora hay dos
   caminos que lo garantizan, no uno: el preview ya filtraba
   `.eq('is_blocking', true)`, y la columna «Nota» nueva se alimenta de
   `getBoardTransitionContext`, que filtra igual. §C.4 sigue siendo la
   referencia.
3. **`change_vehicle_state()` no tiene concurrencia optimista.** Dos pestañas
   sobre el mismo vehículo daban «Transición no permitida entre esos estados»
   —cierto pero indescifrable— o, con la arista inversa configurada, un
   movimiento **hacia atrás en silencio**. `applyShipmentTransition` arrastra
   el `fromStateId` que vio el preview y lo reverifica antes del RPC. El campo
   ya viaja en `BulkTransitionPreviewRow`/`ApplyInput`, así que
   `applyCustomsTransition` lo hereda con solo mirarlo.

- **Depende de**: G0.

### G8 · ✅ Declaraciones — hecha (2026-09-07), con dos desvíos

- **Toca**: `declaraciones/page.tsx` y `[id]/page.tsx` (nueva);
  `components/customs-table.tsx` y `components/customs-page/` (nuevos);
  `lib/tax-payment.ts` y `lib/aforo.ts` (nuevos);
  `queries/customs-tax-status.ts`, `queries/bulk-transition.ts`,
  `queries/entity-vehicle-readiness.ts`, `queries/customs-vehicle-readiness.ts`
  (nuevos); `queries/customs.ts`, `queries/nav-badges.ts`,
  `actions/customs-actions.ts`, `actions/shipments-actions.ts`.
  **Conserva `TaxDueBadge`** (lo usa el resumen del vehículo).
- **Terminado**: las 6 filas muestran su acción contextual correcta
  (`Cargar número` · `Cerrar DUI` · `Registrar pago` · `Ver plazos`, en ese
  orden de precedencia); el bug de contraste de `AFORO_STYLE` **no se copió** y
  además se cerró en las dos copias que sobrevivían a G8 y G11
  (`lib/aforo.ts`); `Registrar pago` escribe el comprobante en
  `vehicle_documents` y el monto y la fecha en `vehicle_expenses`, y la columna
  `Plazo de tributos` muestra `Pagado el <fecha>` derivándolo de esos gastos;
  `applyCustomsTransition` hereda la guarda de concurrencia de G7, ahora
  compartida en un solo módulo.
- **Depende de**: G7 (comparte `EntityVehiclesPanel` con checkbox).

Dos cosas salieron distintas de lo planeado, y quedan acá porque **G9 y G11
las heredan**:

1. **La retirada no entró en este commit.** El censo de `?open=` dio **cuatro**
   productores vivos y los cuatro arman el href con template literal
   (interpolan solo el id; el prefijo de ruta es literal estático en cada uno):
   `admin-alert-display.ts:129` (`customsHref()`, con 3 call sites),
   `logistics-metrics.ts:625`, `vehicle-page/belongs-to-card.tsx:56` e
   `inbox-buckets.ts:340` —este último lo agregó G6 y ya apunta a
   `/logistica/declaraciones`, pero sigue usando `?open=`—. Se pasó a revisión
   antes de borrar. Hasta que se resuelva, `CustomsDrawer`, `customs-card.tsx`,
   `queries/customs-detail.client.ts` y `/logistica/nacionalizacion` **siguen
   en pie**, y `?open=` sigue abriendo el drawer; `CustomsOpenDrawer` es el
   puente que lo mantiene alcanzable sin dibujar ninguna lista.
   `customs-card.tsx` ya no se renderiza y sobrevive solo porque exporta
   `TaxDueBadge`.
2. **G8 llevó migración**, contra lo que decía la lista de «Fases con
   migración» de abajo. **La Decisión 6 se respeta al pie: cero columnas
   nuevas, cero tablas nuevas.** Lo que la migración agrega son dos funciones
   `SECURITY INVOKER` que agregan datos que ya existían
   (`20260908100000_customs_tax_status.sql`). El motivo no fue el `Pagado el
…` de la fila —eso sí se podía derivar en TypeScript— sino el **conteo de
   vencidas**: el badge de la sidebar y el subtítulo contaban por fecha, y con
   la columna nueva habrían contado como vencidas filas que la pantalla muestra
   pagadas. Hacerlo exacto a cualquier N sin traer la tabla a la app es
   agregación en SQL, o sea el patrón de la Decisión 7. De paso resolvió dos
   cosas más: el recorte del asesor lo aplica la misma RLS que recorta las
   filas (sin una segunda definición de quién ve qué), y la condición de
   «pagada» queda en **un solo `case`** en vez de repartida entre la tabla, el
   detalle y el badge.
   La red es `pnpm verify:customs-tax`, que compara el RPC contra un oráculo
   SQL independiente y ejerce los cinco bordes.

### G9 · ✅ Archivos por tareas — hecha (2026-09-08)

- **Toca**: `archivos/page.tsx` (raíz pasa a tareas; el explorador se movió a
  `carpetas/` en G0); `queries/document-tasks.ts` (nuevo). Las dos hojas no se
  tocan.
- **Terminado cuando**: los tres grupos suman el badge; `Ver carpetas` llega al
  explorador con sus dos `?por=` intactos; `Falta y bloquea` no hace ningún
  `.in()` sin cota (§E.5).
- **Depende de**: G3 (sin requisitos, `Falta y bloquea` solo puede hablar de 7
  fases de 12).

### G10 · ✅ Medición — hecha (2026-09-08)

- **Toca**: `panel/page.tsx` → `medicion/page.tsx`; fila de 4 KPI; dibujar la
  marca de umbral con el `reference` que `BarChart` **ya soporta**.
- ✅ **El `.in()` de `getDocumentCoverage` ya está arreglado** (§E.5): lo
  resolvió G4 con `logistics_document_coverage()`, un RPC `SECURITY INVOKER`.
  G10 ya no arranca por ahí.
- **Terminado cuando**: 3 de los 4 KPI muestran dato real y el cuarto
  (`Margen en riesgo`) **no está** (§F); la barra dibuja su marca de
  referencia. El criterio «con más de 250 vehículos en fase la pantalla no
  devuelve 414» **ya lo cumple G4**, y `pnpm verify:chain-scale` lo verifica
  con 1.500 en una sola fase.
- **Depende de**: G0.

### G11 · ✅ Retirada del tablero — hecha (2026-09-08)

- **Retiró**: `operations-board.tsx`, `queries/operations-board.ts`,
  `queries/board-column.client.ts`, `lib/board-pagination.ts`,
  `api/logistica/board-column/route.ts`, `logistics-view-switch.tsx`,
  `logistics-groupby-switch.tsx`, `sub-nav.tsx`, el drawer operativo
  (`vehicle-drawer/`) con `logistics-list-client.tsx`,
  `logistics-vehicles-table.tsx`, `queries/logistics-vehicle-drawer.client.ts`
  y `stepper/logistics-step-list.tsx`; `CustomsDrawer`, `CustomsOpenDrawer` y
  `queries/customs-detail.client.ts`; las tres rutas `/logistica/fase/**`; y
  cuatro funciones de `queries/logistics-folders.ts`.
- **Va última a propósito**: era la única superficie que permitía cambiar de
  estado a mano sobre muchos vehículos, y no se tocó hasta que **G6 y G7**
  demostraron que sus dos reemplazos funcionan.
- **Depende de**: G6 y G7.

**Terminado**: las 7 rutas de la nav en 200 y los **14 redirects** al destino
exacto, verificados end-to-end con sesión real contra `next start`;
`pnpm run lint && pnpm typecheck` en 0/0 y `pnpm build` verde sin warnings;
los 4 `verify:*` de logística verdes y `pnpm test` en su baseline exacta (8
fallos de sql-parity heredados del squash, 798 pasando); `FolderGrid`,
`getLogisticsPhaseFolders`, `LogisticsMiniStepper`, `StateChanger` e
`isBoardPhaseState` siguen vivos, cada uno con su consumidor.

Seis cosas salieron distintas de lo planeado, y quedan escritas porque son el
insumo de la próxima tanda:

1. **El alcance era más grande que la lista de arriba, y la lista no cerraba
   sola.** `logistics-groupby-switch.tsx` y el drawer operativo **no** los
   montaba el tablero: los montaban las tres rutas `/logistica/fase/**`, vía
   `LogisticsListClient`. Retirar «el tablero» sin ellas habría dejado seis
   componentes y cuatro queries vivos y a G11 sin cerrar. §A.1 ya marcaba esas
   rutas «Se retira»; la lista de §D era la que estaba corta.

2. **Dos extracciones tuvieron que ir ANTES de borrar nada**, y en su propio
   paso:
   - `getBoardTransitionContext` vivía en `queries/operations-board.ts` y lo
     usan dos queries que sobreviven (`logistics-vehicles-list.ts`,
     `entity-vehicle-readiness.ts`). Se mudó a `queries/transition-context.ts`.
     Nunca fue del tablero: es el grafo de transiciones más los requisitos
     bloqueantes.
   - `vehicle-drawer/relaciones-tab.tsx` + `relations/**` los consume
     `vehicle-page/vehicle-relations-section.tsx`, o sea la página del vehículo
     (§B.4 pidió conservar esa superficie). Se mudaron a
     `vehicle-page/relations-tab.tsx` y `vehicle-page/relations/`, con el
     componente renombrado a `VehicleRelationsTab` — el «Drawer» del nombre
     pasaba a ser mentira.

3. **El censo de `?open=` volvió a dar cuatro, y ninguno arma el href
   dinámicamente.** Se contó de nuevo, no se heredó: `admin-alert-display.ts`
   (`customsHref()`, 3 call sites), `logistics-metrics.ts` (`DeadlinesCard`),
   `vehicle-page/belongs-to-card.tsx` e `inbox-buckets.ts`. En los cuatro, todo
   hasta `?open=` inclusive es una cadena literal y lo único interpolado es el
   uuid. Aparecieron además **dos productores indirectos** que el documento no
   listaba, y que importan porque emiten el param sin nombrarlo: el 308 de
   `/logistica/nacionalizacion`, que copia toda la query, y `FilterBar` montado
   en `/logistica/declaraciones`, que la reemite al filtrar.
   De paso, el redirect **arregló un bug** del puente que se llevó por delante:
   `CustomsOpenDrawer` resolvía el id contra `page.items` —la primera página—
   así que un `?open=` de una DUI más allá de la fila 20 no abría nada, en
   silencio.

4. **«Los nombres de fase hardcodeados» no existían.** El censo se hizo contra
   la BD y no contra este documento: se extrajeron los **24**
   `vehicle_states.name` y se grepeó cada uno sobre todo `src/**` filtrando
   comentarios. **Cero coincidencias que se rendericen**, y cero uuids
   `b0000000-…` en `src/**`. El módulo es data-driven de punta a punta:
   `isBoardPhaseState()` (`lib/board-phases.ts`) es el único predicado de «¿es
   una de las 12?» y no mira nombres. Lo que sí había era la misma clase de
   mentira en otras tres formas, y las tres se arreglaron:
   - `retired-phase-notice.tsx` decía «una de **las 12** del recorrido» — un
     **conteo** escrito a mano que miente en cuanto G2 agregue o desactive una
     fase. Ahora sale de `steps.length`.
   - `allocate-expense-modal.tsx` caía a `?? 'Tributos aduaneros'`, un nombre de
     categoría **editable** quemado como respaldo. Ahora, si el id no está en el
     catálogo, la fila lo dice en vez de inventar una etiqueta.
   - La migración de G3 (`20260907160000`) resolvía las 5 fases y los 5 tipos de
     documento **por `name`**. Los dos nombres son editables, así que después de
     un renombre el JOIN no encuentra nada e inserta 0 filas **sin error**,
     devolviendo la cobertura a 7/12 en silencio. Pasó a resolver por id, con el
     nombre al lado en comentario. Re-aplicada: no-op (15 → 15 requisitos).

5. **`customs_overdue` se arregló reusando la definición de G8, no copiándola.**
   `logistics_inbox_facts()` calculaba «vencido en aduana» solo por fecha —y su
   propio comentario lo declaraba como deuda pendiente de G8—, así que la
   Bandeja pedía trabajo por una DUI que `/logistica/declaraciones` mostraba
   `Pagado el …` y que el badge de la sidebar ya excluía. La migración
   `20260908120000` compone `logistics_customs_tax_status()` en un CTE y agrega
   `and coalesce(status,'sin-pago') <> 'pagado'`, conservando el `<= p_today`
   (la Bandeja incluye «vence hoy», a diferencia del `< p_today` del badge).
   Medido sobre el seed: **9 vehículos contados como vencidos solo por fecha →
   0** con el pago mirado.
   - `pnpm verify:inbox` se actualizó en las dos puntas: su **oráculo** re-deriva
     «pagada» de `customs_declaration_vehicles` × `vehicle_expenses` —a
     propósito, para no volverse un espejo de lo que verifica— y se le agregó el
     borde **5b**, que despaga una DUI, comprueba que sus vehículos entran al
     grupo, restaura y comprueba que salen.
   - **Y había una segunda superficie con el mismo bug**, adyacente al `?open=`
     que G11 tenía que tocar igual: `getUpcomingDeadlines` (rama `tax_due`, la
     tarjeta «Vencimientos próximos» de Medición) también filtraba solo por
     fecha. Se filtra ahora con `getDeclarationsTaxStatus`, acotado a los ids que
     la ventana ya devolvió.

6. **`TaxDueBadge` quedó huérfano, y el árbol lo dijo antes de borrar nada.**
   §A.5 afirmaba «se conserva: lo usa también el resumen del vehículo» — cierto
   del **drawer**, no de la página. Su único consumidor vivo era
   `vehicle-drawer/resumen-tab.tsx`. Decisión tomada: `customs-card.tsx` **no se
   toca** y queda huérfano (`CustomsCard` ya estaba muerto desde G8), y el dato
   vuelve a la ficha por el camino de G8 — `BelongsToCard` muestra el plazo con
   `taxDueLabel()`, que **sí** mira el pago. Sin eso, retirar el drawer habría
   borrado en silencio la alerta de mayor valor del módulo de la ficha del
   vehículo. El mapa de tonos se movió a `lib/tax-payment.ts` para no crear una
   segunda copia, que es exactamente el bug que `lib/aforo.ts` documenta.

### Dependencias

```
G0 ─┬─ G4 ── G6 ─┐
    │            ├─ G11   ✅ (última: retiró el tablero)
    ├─ G7 ── G8 ─┘
    ├─ G5
    ├─ G10
    └─ G1 ── G2 ── G3 ── G9
```

**✅ Las doce fases están hechas** (G0–G11, 2026-09-07 y 2026-09-08). Lo que la
cadena encontró y NO arregló está al final, en «Deuda abierta».

**Fases con migración**: G1 (enum, sola en su archivo), G3 (datos), **G8** (dos
funciones `SECURITY INVOKER`, sin cambios de esquema — ver su nota 2) y **G11**
(`CREATE OR REPLACE` de `logistics_inbox_facts`, sin cambios de esquema).
**Fase bloqueada por una decisión de negocio**: G3 (§C.3), desbloqueada por la
Decisión 1.
**Fase de riesgo alto**: G2 (un bloqueante de más traba producción) y G6 (la
query más pesada).

---

# E. Casos no felices

## E.1 Vehículo en un estado jubilado

Los tres —`005` En tránsito, `006` En aduana, `007` Liberado de aduana— tienen
`is_active = false` **y `is_logistics_phase = true` a propósito**
(`02_catalogos.sql:151-158` y `:192-197`): son logística conceptualmente, y si
alguna vez se reactivan vuelven solos. Siguen siendo **estado actual válido de
vehículos históricos**; no se borraron porque `vehicle_state_history` los
referencia y `auction_auto_state_id` es `RESTRICT`.

Qué les pasa hoy, verificado:

- **No aparecen en ninguna columna del tablero ni en ninguna carpeta**:
  `isBoardPhaseState` exige `is_active`. Quedan fuera de las 12 fases.
- **Sí aparecen en la lista**: `getLogisticsVehiclesList` no filtra por fase
  salvo que el usuario lo pida.
- **Su medidor documental da `0/0`**, que la UI pinta «—». No es un bug: el
  `stateSortOrder` que recibe `computeDocumentProgress` cubre solo fases de
  tablero, así que `currentSortOrder` llega `null` y la función corta en la
  primera línea. Está documentado en `document-progress.ts:47-52`.
- **Sí pueden salir**: `change_vehicle_state()` valida `is_active` del estado
  **destino**, no del origen, y la transición `007 → 009` (Liberado de aduana →
  En patio) está sembrada (`01_base.sql:395`). Un vehículo varado ahí no está
  atrapado.

**Qué hace cada pantalla nueva:**

| Pantalla                   | Respuesta                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **La cadena**              | Un grupo extra al final, **`Fuera de la cadena`**, con los vehículos cuyo estado actual no es fase de tablero. Sin él, un vehículo jubilado no aparece en ninguna parte de la pantalla que promete mostrar «53 vehículos en importación», y el total del encabezado deja de cerrar. La columna `Documentos` muestra «—» y la columna `Siguiente` muestra su transición real, que existe |
| **Bandeja del día**        | **No entran a ningún grupo.** No están bloqueados por documento (no tienen requisitos), no tienen vencimiento propio, y «listo para avanzar» sería engañoso: avanzan, pero a un estado fuera del rediseño. Aparecen solo en La cadena                                                                                                                                                   |
| **Vehículo**               | El recorrido de 12 nodos **no tiene ningún nodo `actual`**. Hay que dibujar el estado real por fuera del recorrido, con la leyenda de que es un estado jubilado, en vez de dejar los 12 nodos en `pendiente` — que leería como «no arrancó», que es falso                                                                                                                               |
| **Medición**               | Ya los excluye (`getAvgDaysByPhase` filtra `is_logistics_phase ∧ is_active`). No cambia                                                                                                                                                                                                                                                                                                 |
| **Configuración de fases** | **Sí los muestra**: la pantalla opera sobre los 24 `vehicle_states`, y el toggle `Es una fase de logística` y la acción `Jubilar` no tendrían sentido si los jubilados fueran invisibles                                                                                                                                                                                                |

## E.2 Fase sin ningún vehículo

- **Hoy**: `Carpetas` descarta las carpetas en cero (`logistica/page.tsx:149`);
  el tablero sí dibuja la columna vacía; el panel distingue —y esto es la parte
  que hay que conservar— **«cero» de «no sé»**: una fase sin estadías cerradas
  no dibuja una barra en cero, porque cero afirmaría que la etapa es
  instantánea (README:789-795).
- **La cadena**: **el encabezado de grupo no se renderiza** si no hay filas.
  Renderizar un encabezado con `0 veh.` y nada debajo agrega ruido a una
  pantalla que ya tiene 12 grupos posibles. Pero **la cinta de fases de la
  cabecera sí muestra las 12 siempre**, con su `0`: ahí el cero es información
  (el flujo no está pasando por ahí), y es justo lo que el prototipo dibuja.
- **Medición**: se mantiene la regla actual, y con ella los **dos mensajes
  distintos** que la cobertura documental ya distingue: «ningún vehículo entra
  en este filtro» ≠ «esta etapa no pide documentos». Con las 5 fases de §C.3
  cargadas, el segundo mensaje deja de aplicar a 5 fases.
- **Configuración de fases**: el conteo `0` se muestra en gris, y es
  **precondición de la única acción destructiva**: «Jubilar esta fase» es
  segura solo cuando la fase está vacía. El propio prototipo lo usa como
  argumento en su modal de impacto («O dejar la transición y quitarla cuando la
  fase esté vacía»).

## E.3 Asesor con alcance de fila recortado

Acá el prompt mezcla dos mecanismos que el código separa a propósito.

**`can_access_vehicle_logistics()` no es lo que recorta el tablero ni la
lista.** Gobierna la **RLS de seis tablas** —`vehicle_documents`,
`vehicle_expenses`, `shipments`, `shipment_vehicles`, `customs_declarations`,
`customs_declaration_vehicles` (squash, líneas 14766, 14787, 15438, 15459,
15554, 15573)— y **no** gobierna `vehicles`, cuya policy es `USING (true)`.
Desde TypeScript se la llama en **un solo sitio**:
`queries/logistics-files.ts:162`, antes de firmar una URL.

Lo que recorta filas de vehículo es **otra cosa**: de qué relación se lee.
`logisticsRelationFor(role)` (`lib/vehicle-scope.ts:31`) elige
`logistics_vehicles_scoped` en vez de `logistics_vehicles`. El README:387 dice
explícitamente que **no se reusa** `can_access_vehicle_logistics()` porque
define **otro conjunto** (usa `can_access_lead()`, que no tiene la rama
`created_by = auth.uid()`).

**Y hoy ninguno de los dos se ejerce dentro de `/logistica`.** El
`(logistica)/layout.tsx` hace `notFound()` salvo que la perspectiva efectiva
sea admin/owner, y admin/owner tienen `logistics.read.all`, que cortocircuita
la función en su primera línea. El comentario de `logistics-folders.ts:227` lo
dice con todas las letras: «Hoy no hay diferencia visible porque el layout de
`(logistica)` no deja entrar a ningún asesor; cuando ese gate se relaje, el
número y la lista ya coinciden».

**Consecuencia para el rediseño**: el camino de asesor es **código vivo pero
inalcanzable**. Las pantallas nuevas tienen dos obligaciones concretas:

1. **Leer siempre por `logisticsRelationFor`**, nunca cablear
   `logistics_vehicles`. ⚠ Dos archivos lo cablean hoy —
   `logistics-metrics.ts:219` y `:447`, y
   `logistics-vehicle-drawer.client.ts:124`— justificado porque el panel es
   admin/owner. Si el gate se relaja alguna vez, esos tres son los que mienten.
   Las queries nuevas (`getDailyInbox`, `getDocumentTasks`) **no** deben sumarse
   a esa lista.
2. **Conservar la distinción de vacíos** que `hasAnyAccessibleVehicle` ya hace:
   «sin acceso a ningún vehículo» (candado) ≠ «sin vehículos con este filtro»
   (neutro). Son dos `EmptyState` distintos en `logistica/page.tsx:177-191`, y
   la Bandeja y La cadena los heredan.

Un último matiz que hay que no romper: el recorte es **perspective-blind a
propósito** (contra el rol REAL de `requireProfile()`), igual que
`can_access_vehicle_logistics()`. Solo los **permisos de escritura** respetan la
perspectiva simulada. Cambiar eso es una decisión de proyecto, no un parche en
una pantalla nueva.

## E.4 Permiso faltante de `getLogisticsPermissions()`

Los 8 permisos de logística y quién los tiene
(`20260907130000_restore_seed_data_lost_in_squash.sql:52-90` y `:130-148`):

| Clave                                | owner | admin  | advisor |
| ------------------------------------ | ----- | ------ | ------- |
| `logistics.document.write`           | ✅    | ✅     | ❌      |
| `logistics.expense.write`            | ✅    | ✅     | ❌      |
| `logistics.shipment.write`           | ✅    | ✅     | ❌      |
| `logistics.customs.write`            | ✅    | ✅     | ❌      |
| `logistics.catalog.write`            | ✅    | ✅     | ❌      |
| `logistics.margin.read`              | ✅    | ✅     | ❌      |
| **`logistics.state_config.write`**   | ✅    | **❌** | ❌      |
| `logistics.read.all` (no proyectada) | ✅    | ✅     | ❌      |

Regla del proyecto, que estas pantallas heredan: **los componentes reciben
booleanos por props y nunca comparan `role`**.

| Permiso ausente       | Qué pasa, pantalla por pantalla                                                                                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canWriteDocuments`   | Bandeja: el grupo `Bloqueado por un documento` **se sigue viendo** (es diagnóstico), pero sus botones `Subir …` no se renderizan. Archivos: los tres grupos se ven; `Subir` / `Revisar` / `Pedir de nuevo` no. Vehículo: la tarjeta `Ahora` muestra qué falta, sin CTA |
| `canWriteShipments`   | Embarque: desaparecen `Prorratear flete`, `Documento común`, `Marcar arribo real`, `Editar` y el pie de selección. La tabla y los datos quedan                                                                                                                         |
| `canWriteCustoms`     | Declaraciones: se va `Nueva declaración` y las acciones por fila; la tabla queda                                                                                                                                                                                       |
| `canReadMargin`       | Vehículo: la tarjeta `Plata` **no se renderiza**. Ya está resuelto así (`getVehicleMargin(id, canReadMargin)` corta en la query, no en la UI)                                                                                                                          |
| **`canConfigStates`** | Ver abajo                                                                                                                                                                                                                                                              |
| `canWriteExpenses`    | Vehículo: se va `Registrar gasto`                                                                                                                                                                                                                                      |

⚠ **El caso de `canConfigStates` es el que hay que arreglar, no solo
respetar.** Hoy pasan tres cosas a la vez:

1. `canConfigStates` **no tiene ningún consumidor en `src/`**. Es un booleano
   que se calcula y se tira. (`canWriteCatalog` está igual.)
2. `/configuracion/flujos` se gatea con `requireRole('owner')`, que **no hace
   `notFound()`: hace `redirect('/dashboard')`**
   (`features/auth/lib/auth.ts:58-64`). Un admin que entre a esa URL **rebota
   al panel sin ninguna explicación**.
3. Ese gate compara `role` directamente, que es exactamente lo que la regla del
   proyecto prohíbe desde la Fase 3 del RBAC.

✅ **Decidido** (Decisión 3): en G2, cambiar el gate a `canConfigStates` y **renderizar la
pantalla en solo lectura** para admin, en vez de rebotarlo. Motivos: el admin
entra a toda la sección de logística y la configuración de fases explica por
qué un vehículo está trabado —es información de diagnóstico que necesita—; el
permiso está descrito en el seed como «Toca el motor de estados entero, por eso
queda solo en el rol dueño», lo cual justifica que no **escriba**, no que no
**vea**; y un redirect silencioso es el peor de los tres finales posibles
(404, solo lectura, redirect).

Y el caso del **asesor**: no aplica a ninguna pantalla de esta sección. El
layout lo saca antes con `notFound()`, real o simulado. Eso es **fidelidad de
simulación, no un límite de seguridad**: RLS y los RPC evalúan el rol real, así
que un owner en perspectiva «asesor» podría igual escribir llamando el RPC
directo. Es aceptable y deliberado, y este rediseño no lo cambia.

## E.5 El techo de escala, pantalla por pantalla

> ⚠ **Corregido al implementar G4 (2026-09-07).** Esta sección citaba tres
> cifras —207, 208 y 218— como si alguna fuera «el límite». **Ninguna lo es**, y
> el texto de abajo ya está reescrito sobre la medición real.

**El número es de BYTES, no de uuids.** El techo es la **línea de request**:
~8 KiB del buffer por defecto de nginx **dentro de Kong**
(`large_client_header_buffers` sin setear). No es nada de PostgREST, así que
ninguna config suya lo sube. Consecuencia práctica: el uuid en el que revienta
**depende de la URL** —largo del path, demás params, y si el cliente
percent-encodea paréntesis y comas—, así que dos consultas distintas caen en dos
números distintos **sin contradecirse**. Eso reconcilia las tres cifras que
andaban sueltas por el repo:

| Dónde                                                                   | Cifra     | Qué medía                                                                 |
| ----------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------- |
| `git show d34c042:…20260816120000_logistics_vehicles_view.sql`          | 207 / 209 | un `.or()` de igualdades                                                  |
| `lib/vehicle-scope.ts:51` y `COMMENT ON VIEW logistics_vehicles_scoped` | 218       | un `.in()` de lista, otro path                                            |
| **Medido en G4 con `pnpm verify:chain-scale`**                          | **220**   | el path real de `getDocumentCoverage` (`.in()` sobre `vehicle_documents`) |

La búsqueda binaria del script deja el corte exacto: **8.176 bytes de línea de
request pasan, 8.213 no**. Y con uuids de 36 chars, la aritmética que ya estaba
acá sigue siendo la forma útil de estimarlo:

| ids     | largo aprox. del query string |
| ------- | ----------------------------- |
| 207     | ~7.674 chars                  |
| 218     | ~8.081 chars                  |
| **500** | **~18.515 chars**             |

**La regla operativa no cambia**: no mandar más de ~200 uuids en una URL, nunca.
Lo que cambia es cómo se verifica —contra los ~8 KiB, no contra un número de
uuids memorizado— y que **fijar «209» en un assert sería congelar folclore**:
se movería al renombrar una columna.

Y hay algo peor que un 414: por debajo de ese límite, `db-max-rows` truncaba en
silencio las lecturas que alimentaban el filtro. Un error visible es preferible
a una lista incompleta sin aviso.

### El techo ya estaba pasado en una query que Medición hereda — ✅ resuelto en G4

**El diagnóstico, que era correcto**: `getDocumentCoverage` hacía
`.in('vehicle_id', …)` con hasta **`COVERAGE_SCAN_LIMIT = 500`** ids. A ~18,5 KB
eso es **2,3 veces** el techo, o sea el tope de 500 era **inalcanzable**: la
request reventaba alrededor de los 220. Los comentarios que justificaban ese 500
razonaban sobre **veracidad del dato** —«se acota y se AVISA cuando recorta, en
vez de mentir en silencio»— y **no mencionaban el largo de la URL en ningún
momento**: `scanTruncated` avisaba de un recorte que **nunca podía ocurrir**,
porque el 414 llegaba primero.

✅ **Resuelto en G4 (2026-09-07), no en G10.** La pantalla que lo disparaba era
La cadena, así que se arregló ahí. Y **no** con ninguna de las dos opciones que
esta sección proponía:

- El **chunking** en lotes de ≤150 solo aleja el problema: multiplica los
  round-trips, deja la agregación en TypeScript y **no arregla la veracidad**
  (el escaneo sigue acotado, `scanTruncated` sigue teniendo sentido).
- La **vista** no puede tomar filtros, y la cobertura del panel los honra.

**Lo que se hizo**: empujar la agregación a SQL con un **RPC `SECURITY INVOKER`
que recibe el filtro como argumento** (Decisión 7). Un `.rpc()` viaja por **POST
con los argumentos en el body**, así que la request pasa a ser de tamaño
constante y el techo **deja de estar en el camino por construcción** — no se
aleja, desaparece. Migración `20260907170000`: `logistics_chain_scope()` (el
predicado de filtros, una sola vez), `logistics_chain_summary()` (por fase
actual) y `logistics_document_coverage()` (por etapa exigida, que es lo que la
tarjeta del panel muestra).

Tres cosas que salieron con el arreglo, y que importan más que la velocidad:

1. **La cifra es exacta a cualquier N.** `COVERAGE_SCAN_LIMIT` y `scanTruncated`
   **ya no existen**: no queda ninguna cota que avisar.
2. **El alcance del asesor lo aplica la misma vista que recorta las filas**, sin
   una segunda definición de «quién ve qué» (ver Decisión 7).
3. **El costo real, dicho**: el predicado de filtros existe ahora también en
   SQL. La red no es un comentario, es
   **`pnpm verify:chain-scale`** (`scripts/verify-chain-scale.ts`), que fabrica
   1.500 vehículos en una sola fase, comprueba que la forma vieja da **414**,
   busca el corte por bisección, verifica que el RPC responde exacto contra
   `count(*)`, **compara el conteo por fase del RPC contra el `count: 'exact',
head: true` de PostgREST en 6 combinaciones de filtros**, contrasta owner vs.
   asesor, y borra lo que fabricó.

⚠ **Queda una asimetría, sin arreglar a propósito.** La fila la recorta
`logistics_vehicles_scoped` (`created_by = auth.uid()` **o** lead accesible); el
documento lo recorta la RLS de `vehicle_documents`, o sea
`can_access_vehicle_logistics()`, que **no tiene la rama `created_by`** (§E.3).
Un vehículo en esa diferencia entraría en las filas de un asesor y no en sus
documentos, y contaría 0 aprobados sin decirlo. Hoy es inalcanzable —el layout
no deja entrar a ningún asesor— y unificar los dos conjuntos es una decisión de
proyecto, no un parche en una pantalla. El script lo **mide** y falla si crece.

### El resto, pantalla por pantalla

| Pantalla                   | Riesgo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Qué hacer                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bandeja del día**        | ✅ **Resuelto en G6.** El riesgo era real: clasificar en TypeScript exige los documentos de todo el alcance, o sea un `.in()` sin cota. `pnpm verify:inbox` lo mide con 2.000 vehículos — la forma vieja da `414` con ~76 KB de URL. Se resolvió con el patrón de G4: tres RPC `SECURITY INVOKER` sobre `logistics_chain_scope()`, request de tamaño constante y conteo exacto a cualquier N. El diagnóstico original hablaba de su pariente `getAdminOperations` (`VEHICLE_SCAN_LIMIT = 200`, cinco `.in('vehicle_id', vehicleIds)`, «92 % del techo, sobrevive por poco y por casualidad») como riesgo que quedaba en pie — ✅ **también resuelto, Deuda abierta §2.1**: el techo real medido contra su propio path fue 97 % (206 uuids, no 220), y hoy corre sobre `logistics_admin_operations_facts()` | `getDailyInbox` **no** debe copiar ese patrón. La Bandeja muestra ~18 filas: la query tiene que **paginar primero y resolver después**, con `.range()` sobre `logistics_vehicles` y los `.in()` acotados a la página, como ya hacen `fetchBoardColumn` y `getLogisticsVehiclesList`                                                                                                                                                                                             |
| **La cadena**              | ✅ Bajo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Hereda `getLogisticsVehiclesList`: `.range()` + `count:'exact'`, 20/página, joins acotados a la página. **No tocar el patrón.** El «Cargar 20 más» avanza el offset; el `ORDER BY` tiene que ser total (fase, `state_entered_at`, `id`) o `.range()` duplica o saltea filas empatadas                                                                                                                                                                                           |
| **¿Dónde está?**           | ✅ Nulo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Un vehículo por consulta                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Vehículo**               | ✅ Nulo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Todo acotado por `vehicle_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Embarque**               | 🟡 Medio                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ⚠ `getShipmentsListData` (`queries/shipments.ts:47-58`) **no tiene `.range()` ni `.limit()`** y después hace `.in('shipment_id', <todos los ids>)`. Con 7 embarques no duele; con cientos, sí. Paginar la lista en G7                                                                                                                                                                                                                                                           |
| **Declaraciones**          | 🟡 Medio                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ⚠ Idéntico en `getCustomsDeclarationsListData` (`queries/customs.ts:45-56`). Mismo arreglo en G8                                                                                                                                                                                                                                                                                                                                                                                |
| **Archivos**               | 🟡 Medio                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `Falta y bloquea` es un anti-join sobre el universo: **paginar antes de cruzar**. La hoja por tipo ya pagina bien (`.eq()` + `.range()` + desempate por `id`, y el vehículo por **embed** en vez de un segundo `.in()`) — el embed es el patrón a imitar. Sigue sin índice por `document_type_id`: límite conocido y aceptado                                                                                                                                                   |
| **Medición**               | ✅ **Resuelto en G4**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Ver arriba: `logistics_document_coverage()` agrega en SQL y la cifra es exacta a cualquier N. Las otras cuatro métricas están bien: `getStalledCount` usa `count:'exact', head:true` por fase (sin ids), `getAvgDaysByPhase` lee `logistics_state_durations` —pre-agregada, **una fila por estado**, y por eso se consulta entera sin acotar, que es la excepción legítima que `CLAUDE.md` ya contempla—, y `getThroughputByMonth` acota con `.in('to_state_id', …)` de ≤12 ids |
| **Configuración de fases** | ✅ Nulo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Opera sobre catálogos de cardinalidad fija: 24 estados, 15 tipos de documento, ~15 requisitos. Los conteos por fase son `count:'exact', head:true`, sin listas de ids                                                                                                                                                                                                                                                                                                           |

---

# F. Lo que este rediseño NO hace

Explícito, para que nada de esto se lea después como olvido.

1. **No construye el borrador de configuración ni el modal «Ver qué se
   rompe».** El prototipo de Flujos dibuja `3 cambios en borrador, todavía sin
publicar`, `Publicar los 3` y un modal que simula el impacto contra los
   vehículos vivos, con tres severidades y botones de arreglo. **No hay nada en
   el schema que lo soporte**: `vehicle_states` no tiene noción de versión ni
   de borrador, y no hay tabla de staging. Implementarlo es un sistema propio
   (staging + diff + simulación), sin ningún precedente en el repo. Decisión
   tomada: fuera de esta tanda. La pantalla **edita en vivo**, como hoy — que
   es también lo que hace hoy `/configuracion/flujos` sin que nadie se queje.
2. **No hace `Revertir` de un cambio de configuración.** El prototipo lo pone
   en una sola tarjeta del historial. ⚠ Corrección: `audit_logs` **sí** guarda
   `old_data` y `new_data`, así que el valor anterior está —lo que falta es la
   UI y la acción que lo re-aplique, no el dato. Sigue fuera de esta tanda,
   pero por alcance, no por imposibilidad.
3. **No implementa la vista móvil.** Decisión #3. Queda documentado que el
   prototipo la diseñó como «una sola pregunta por pantalla», con botones de
   48 px, captura de cámara y un paginador `3 de 18` para recorrer la bandeja
   sin volver a la lista — material aprovechable cuando se retome.
4. **No agrega `Margen en riesgo`** (KPI 4 de Medición). Agregar margen entre
   vehículos es literalmente «el reporte consolidado de márgenes», que el README
   de la feature (línea 1144) declara como «la única fase que queda sin
   construir». Es una fase propia, no un KPI.
5. ~~**No agrega el registro de pago de tributos.**~~ **Cambió: sí lo agrega,
   y sin tocar el esquema** (Decisión 6, 2026-09-07). `Registrar pago` y
   `Cerrar DUI` **sí** tienen dónde escribir, solo que no en
   `customs_declarations`: el comprobante es un `vehicle_documents` del tipo
   «Comprobante de pago de tributos aduaneros» —que ya existe y ya es requisito
   esperado de la fase `023`— y el monto y la fecha son un `vehicle_expenses`
   de categoría «Tributos aduaneros», que también ya existe. Es lo que el
   propio `COMMENT` de la tabla venía diciendo («los tributos y honorarios del
   despachante en vehicle_expenses… acá solo vive lo que no tiene otro lugar»),
   y coincide con el dominio: los tributos se calculan **por vehículo**, así
   que un total por DUI es una suma derivada, no un dato primario. **Entra en
   G8, sin migración.** Lo que sigue fuera de alcance es el mecanismo de
   adjunto por declaración: el «documento común» de §F.7 **no sirve** para
   esto (ver Decisión 6).
6. **No crea el índice por `document_type_id`.** La hoja
   `/logistica/archivos/tipo/[id]` sigue siendo un scan filtrado: los índices
   existentes son compuestos (`vehicle_id, document_type_id`). Pendiente
   conocido y aceptado desde F11; primer candidato si esa hoja se pone lenta.
7. **No resuelve el borrado seguro del documento común** de embarque/DUI. Sigue
   pendiente de **decisión**, no de implementación (las tres opciones ya están
   descritas en el README de la feature).
8. **No cierra el techo de escala de `logistics_vehicles_scoped`.** El
   predicado sigue evaluando la RLS de `leads` por cada lead visible del asesor
   (~10 µs por lead por sentencia, medido). No es indexable
   (`= ANY (hashed SubPlan)`); la vía sería optimizar `can_access_lead()`. Y
   como §E.3 explica, hoy ese camino ni siquiera es alcanzable.
9. **No toca las cotizaciones ni el cotizador.** La única salida permitida del
   módulo sigue siendo editar una cotización, con `returnTo`.
10. **No corrige los conteos de los README.** `src/features/logistica/README.md:1081`
    y `docs/PLAN.md:16` siguen diciendo «8 de 12» donde son 5 de 12 (§0), y
    `02_catalogos.sql:28-34` sigue con un comentario que quedó corto por uno
    (§C.5). Se arreglan cuando se toquen esos archivos, en G3.
11. **No cambia la regla de perspectiva ni el gate del route group.** Logística
    sigue siendo admin/owner, bajo perspectiva simulada, con `notFound()` para
    el asesor. Cualquier cambio ahí es una decisión de proyecto.
12. **No incorpora las dos variantes muertas del prototipo.**
    `esBandejaB` (tablero de carriles `Ahora` / `Esta semana` / `Listo para
avanzar`) y `esVehiculoA` (zona de drop para el documento, recorrido
    vertical, tarjeta `Documentos 2/4` y desglose de plata en barras) están
    completamente escritas pero nunca se renderizan. Son **material a cosechar,
    no alcance**. De las dos, la zona de drop de `esVehiculoA` es la más
    valiosa: es el único lugar del prototipo donde se diseñó la subida con el
    tipo de documento ya preseleccionado, que es justo lo que el checklist de
    F4 ya hace por dentro.

---

# Decisiones que necesitaba antes de empezar — **todas cerradas**

> Cerradas el **2026-09-07**. El texto de cada pregunta se conserva porque
> explica **por qué** era una pregunta; la respuesta y sus consecuencias sobre
> las fases están arriba, en «Decisiones cerradas». No queda ninguna abierta.

| #   | Pregunta                                              | Respuesta                                                             |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | Los requisitos de las 5 fases sin cubrir (§C.3)       | ✅ Los cinco confirmados tal cual, `is_blocking = false` → Decisión 1 |
| 2   | El gate de `/configuracion/flujos` para admin (§E.4)  | ✅ Solo lectura, vía `canConfigStates` → Decisión 3                   |
| 3   | La lista de embarques (§B.5)                          | ✅ Se conserva → Decisión 4                                           |
| 4   | `Registrar pago` / `Cerrar DUI` (§F.5)                | ✅ Se registra, **sin cambio de esquema** → Decisión 6                |
| 5   | La normalización de la barra de días (§B.2)           | ✅ Promedio real de `logistics_state_durations` → Decisión 5          |
| —   | _(nueva, no estaba acá)_ Renombrar tipos de documento | ✅ Editable desde configuración → Decisión 2                          |

El enunciado original de cada una, tal como se escribió antes de tener las
respuestas:

1. **Los requisitos de las 5 fases sin cubrir (§C.3).** Los cinco tipos de
   documento que propongo —Comprobante de retiro de subasta · Aviso de llegada
   / descarga · Carta de porte terrestre · Acta de recepción en patio ·
   Checklist de alistamiento— **son inferencia mía**, deducidos del nombre y la
   descripción de cada fase. Necesito que se confirmen, se cambien, o se
   responda «esas fases no piden nada», que es una respuesta válida y cierra
   G3. **Todo entra como `is_blocking = false` pase lo que pase.**
2. **El gate de `/configuracion/flujos` para admin (§E.4).** Hoy rebota al
   panel sin explicación. Propongo solo lectura. La alternativa —dejarlo como
   está— es defendible si la intención es que el admin ni sepa que la pantalla
   existe, pero conviene que sea una decisión y no el efecto de un
   `requireRole` escrito antes de que existiera el permiso.
3. **La lista de embarques (§B.5).** El prototipo no la dibuja pero la nav le
   pone badge `7`. Doy por hecho que se conserva. Si la intención era
   retirarla y entrar siempre desde La cadena, cambia G7.
4. **`Registrar pago` / `Cerrar DUI` (§F.5).** Son dos acciones prominentes de
   la pantalla Declaraciones que hoy no tienen columna. ¿Se agrega el registro
   de pago de tributos (cambio de esquema, fuera de la decisión #2), o esas
   filas solo navegan al detalle en esta tanda?
5. **La normalización de la barra de días (§B.2).** Propongo normalizar contra
   el promedio real de cada fase, que `logistics_state_durations` ya calcula,
   en vez de contra un umbral por fase que hoy está en NULL en las 12. La
   alternativa es cargar los 12 umbrales a mano —lo cual la pantalla B.9 vuelve
   posible— pero entonces la barra no dice nada hasta que alguien los cargue.

---

# Deuda abierta

> **Escrita al cerrar G11 (2026-09-08).** Es lo que la cadena G0–G11 encontró y
> **no** arregló, con lo que hace falta para decidir si entra en la próxima
> tanda. Nada de acá bloquea el módulo hoy; todo está medido o localizado.
> Ordenada por lo que cuesta que siga rota, no por esfuerzo.
>
> **Cerradas hasta ahora**: §1.2 y §1.3 (2026-09-08, la tanda de `sql-parity`),
> y §1.1 y §2.1 (2026-09-08, esta tanda). Queda abierto todo lo demás.

## 1. Rompe algo hoy, en silencio

### 1.1 · ~~El seed de `ports` no tiene `ON CONFLICT`~~

> ✅ **Cerrada el 2026-09-08.**

`supabase/seed/02_catalogos.sql:262` — el `INSERT INTO public.ports (…) VALUES`
de los 7 puertos era el único INSERT del archivo sin `ON CONFLICT (id) DO
NOTHING`, según el enunciado original de esta deuda. **El enunciado estaba
incompleto**: al correr `02_catalogos.sql` suelto dos veces contra una base ya
sembrada —el propio verify que esta deuda pedía— el archivo abortaba igual,
un bloque más adelante, en `contact_categories`. Contando de verdad, **15**
INSERT del archivo no tenían `ON CONFLICT`, no 1: `ports`, `contact_categories`,
`contact_companies`, `contact_company_categories`, `contact_people`,
`contact_person_categories`, `tax_vehicle_types`, `tax_ice_brackets`,
`transport_routes`, `transport_rates`, `catalog_categories`, `lead_tags`,
`help_links`, `help_link_hidden` y `lead_origins` — los 15 comparten la misma
causa: protegidos hoy solo por el `TRUNCATE ... CASCADE` de `01_base.sql:28`,
no por sí mismos.

**Arreglo**: una línea por bloque, `ON CONFLICT (…) DO NOTHING` con la clave
real de cada tabla — la mayoría `(id)` (mismo patrón que `document_types` /
`expense_categories` / `vehicle_states`), y cuatro sobre su unique constraint
de negocio porque el INSERT no fija `id` (`contact_company_categories` →
`(company_id, category_id)`; `contact_person_categories` →
`(person_id, category_id)`; `transport_rates` → `(route_id, category)`;
`help_link_hidden` → `(link_id, user_id)`; `lead_origins` → `(key)`, la única
sin PK explícita en el INSERT). Ningún dato nuevo: las 15 tablas cierran con
el mismo conteo de filas que antes (verificado tabla por tabla).

**Verificado**: `02_catalogos.sql` corrido dos veces seguidas contra una base
ya sembrada, sin error (antes: aborta en el bloque de `ports`, y tras el primer
arreglo aislado, en `contact_categories`). `supabase db reset` limpio.

### 1.2 · Los 8 asserts de `sql-parity` que el squash rompió

> ✅ **Cerrada el 2026-09-08.** `pnpm test` pasa de **8 fallos / 798 pasando** a
> **0 fallos / 815 pasando**. Ya no hay línea de base: a partir de acá cualquier
> fallo es real.

`pnpm test` cerraba en **8 fallos / 798 pasando (806)**, y esa fue la línea de
base con la que se trabajó toda la cadena. Los ocho eran de tres archivos:

| Archivo                                               | Asserts |
| ----------------------------------------------------- | ------- |
| `agenda/lib/standalone-task-scope.sql-parity.test.ts` | 4       |
| `agenda/lib/task-permissions.sql-parity.test.ts`      | 3       |
| `leads/lib/lead-write-scope.sql-parity.test.ts`       | 1       |

**No era un bug de producto**: esos tests leían `supabase/migrations/*.sql` como
texto y buscaban el `CREATE POLICY` / `CREATE TRIGGER` que las declaraba. El
squash del 2026-09-07 dejó dos archivos y metió todo eso adentro del dump, con
otro formato: `"assignee_id" = "auth"."uid"()` en vez de `assignee_id =
auth.uid()`, `CREATE OR REPLACE TRIGGER` en vez de `CREATE TRIGGER`, y un
`GRANT UPDATE("col")` por columna en vez de uno con la lista. **Las políticas
seguían vigentes en la base** —se verificó una por una contra `pg_policies`
antes de tocar nada, y ninguna había cambiado— lo que se rompió fue el
mecanismo de verificación, no lo verificado.

**Cómo se cerró.** Se eligió la segunda opción que esta deuda proponía:
consultar el catálogo (`pg_policies` / `pg_proc` / `pg_trigger` /
`information_schema.column_privileges`) en vez de reapuntar los lectores al
dump. El catálogo devuelve el predicado ya deparseado por Postgres en una sola
forma canónica, así que es inmune a cómo se escribió el SQL: sobrevive a este
squash y a los próximos. Reapuntar al dump habría arreglado este squash y se
habría vuelto a romper con el siguiente cambio de formato de `pg_dump`.

- **Un solo mecanismo, no dos conviviendo**: los cuatro archivos —incluido
  `catalog-vehicle-options`, que pasaba— leen ahora
  `test/sql-parity/catalog.ts`. Los cuatro perdieron sus copias locales de
  `migrationFiles()` / `extractPolicy()` / `extractFunction()`.
- **Corre sin base y sin skipearse**: el catálogo viaja congelado en
  `test/sql-parity/schema-snapshot.json`, que genera `pnpm gen:sql-snapshot`.
  Contra el snapshot rancio hay dos capas en `snapshot-freshness.test.ts`: el
  sha256 de `supabase/migrations/*.sql` (siempre corre, falla en rojo si no
  coincide) y, cuando hay docker, la regeneración en memoria comparada contra el
  archivo. El costo recurrente es real y deliberado: **toda** migración nueva
  pone ese test en rojo hasta regenerar. Entra en el ritual de «Tras un cambio
  de schema» de `CLAUDE.md`, al lado de `pnpm gen:types`.
- **Ningún assert bajó de exigencia; tres subieron.** `pg_proc.prosrc` es byte a
  byte el cuerpo entre `$$…$$`, así que los asserts sobre cuerpos de función no
  cambiaron ni una letra. Los que cambiaron de forma verifican el mismo hecho en
  su versión estructurada: `SECURITY DEFINER` → `prosecdef`, `SET search_path`
  → `proconfig`, el trigger → tabla/timing/evento/función (y ahora también que
  esté **habilitado**, que un `DISABLE TRIGGER` no deja rastro en ningún `.sql`),
  el `GRANT UPDATE` → la lista **exacta** de columnas (antes sólo comprobaba que
  las cuatro inocuas estuvieran), y el `toMatch(/WITH CHECK/)` de
  `"leads: editar"` → que el `WITH CHECK` exista **y** contenga `can_write_lead`.
- **Se probó que muerde**: se derivó `"tasks: editar"` en la base local
  agregándole una rama `get_my_role()`; la capa de base viva del guard lo cazó
  sin regenerar nada, y con el snapshot regenerado cayeron los tres asserts de
  `task-permissions`. La política se restauró con las expresiones capturadas y
  el snapshot volvió byte a byte al original.

### 1.3 · Logística no tenía ningún test de `sql-parity`

> ✅ **Cerrada el 2026-09-08.**
> `logistica/lib/customs-tax-paid.sql-parity.test.ts`, 7 asserts.

Era el mecanismo que **habría cazado** la deriva de `customs_overdue` (§D/G11,
nota 5) el día que G8 aterrizó, en vez de un mes después.

Se escribió el candidato que esta deuda proponía, en sus dos mitades:

- **SQL**: el id de «Tributos aduaneros» aparece en **una sola** función de
  `public` (`logistics_customs_tax_status`), `logistics_inbox_facts` y
  `logistics_customs_overdue_count` la **delegan** —éste es literalmente el
  assert que habría caído el día de G8—, el `case` conserva el guard de
  `active_vehicles = 0` **primero**, y los cuatro estados que emite son
  exactamente la unión `TaxPaymentStatus` de TypeScript.
- **TypeScript**: nadie escribe el id a mano, nadie compara `paidVehicles`
  contra `activeVehicles`, y el literal `'pagado'` sólo se **lee** de un
  `.status`, nunca se produce.

Dos desvíos del enunciado original, los dos hacia arriba:

1. **El escaneo cubre todo `src/features/logistica/`, no sólo `lib/`.** Sale
   gratis (el árbol pasa limpio) y es lo que habría cazado la **segunda**
   superficie del mismo bug, `getUpcomingDeadlines` en
   `queries/logistics-metrics.ts`, que la propia nota 5 documenta. Ampliar el
   escaneo destapó además un falso positivo instructivo en
   `next-action-card.tsx`, que pluraliza copy con `activeVehicles -
paidVehicles === 1`: la regla exige ahora que los dos sean los **operandos** de
   la comparación, no que aparezcan cerca.
2. **`scripts/verify-*.ts` queda fuera a propósito**: sus oráculos re-derivan la
   regla adrede, justamente para no ser un espejo de lo que verifican.

Lo que la regla **no** cubre, dicho para que nadie lo suponga: las formas
algebraicas (`paidVehicles - activeVehicles >= 0`). El respaldo ahí es el assert
del literal — cualquier reimplementación tiene que nombrar su resultado en algún
lado.

## 2. Techos de escala conocidos, ninguno alcanzado

### 2.1 · ~~`getAdminOperations` al 92 % del techo de la línea de request~~

> ✅ **Cerrada el 2026-09-08.**

`dashboard/queries/admin-operations.ts:75` acotaba el universo con
`VEHICLE_SCAN_LIMIT = 200` y después hacía **cinco** `.in('vehicle_id', …)` con
esos 200 ids (`:219-252`). El enunciado original estimaba «92 % del techo»
extrapolando el ~220 uuids medido para `getDocumentCoverage` (§E.5); medido de
verdad **contra su propio path** (`pnpm verify:chain-scale`, §7a-§7b: la más
ancha de las cinco es `vehicle_state_history`, que además filtra por
`to_state_id in (12 fases)`) el número real es **97 %**: 200 uuids pasan con
7.983 bytes, y el límite exacto de ESA query —no el de `getDocumentCoverage`—
cae en **206 uuids** (8.168 bytes pasan, 8.205 no). Sobrevivía por 6 vehículos
de margen, no por 20.

**Arreglo**: el patrón de la Decisión 7, ya aplicado cuatro veces
(`logistics_chain_scope`, `logistics_document_coverage`, `logistics_inbox_*`,
`logistics_customs_tax_status`, `logistics_document_task_*`) — RPC
`SECURITY INVOKER` con el tope de escaneo como argumento, nunca una lista de
ids. `logistics_admin_operations_facts(p_scan_limit)`
(`20260908130000_admin_operations_facts.sql`) resuelve en SQL el universo (las
`VEHICLE_SCAN_LIMIT` fases de tablero más recientemente actualizadas) y las
cinco lecturas de seguimiento que antes armaba `admin-operations.ts` —
reutiliza `logistics_vehicles` para `state_entered_at` / `pending_docs_count` /
`active_shipment_id` / `active_declaration_id`, la MISMA definición que ya usan
La cadena, la Bandeja y Archivos, no una quinta copia. `computeTransitionBlock`
y la derivación de señales (`blocked`/`stale`/`eta_due`/`tax_due`) se quedan en
TypeScript: no son parte del problema de escala, y moverlas duplicaría una
regla de negocio que ya tiene un solo dueño.

**No era un `.in()` más, entre los cinco había un matiz**: el `select` de
`shipment_vehicles`/`customs_declaration_vehicles` anida una relación
(`shipment:shipments(...)`), así que además del volumen de ids el `select`
mismo pesa — es parte de por qué el margen real (206) es más chico que el de
`getDocumentCoverage` (220).

**Techo nuevo, medido y no confundido con el viejo**: `logistics_admin_
operations_facts()` devuelve un renglón por vehículo (no agrega, a diferencia
de sus cuatro precedentes), así que el techo que la sucede no es el de la
línea de request sino `db-max-rows` de PostgREST (1000) — mucho más alto, y
una GUC de Postgres en vez de un buffer de nginx adivinado por bisección.
`total_in_phase` (y por lo tanto `scanTruncated`) sigue exacto aunque
PostgREST recorte más filas de las pedidas: es un agregado aparte que no
depende de cuántas filas vuelven. Con `VEHICLE_SCAN_LIMIT = 200` ese techo
nuevo está a 5× de distancia, no al 97 %; queda anotado como techo conocido y
no alcanzado (mismo trato que §2.2-§2.4), no como algo a cerrar en esta tanda.

**Verificado**: `pnpm verify:chain-scale` §7 mide el path viejo real (no una
aproximación), confirma que revienta con datos fabricados (1.503 uuids → 414),
prueba el RPC al mismo volumen (900 y luego por encima de `db-max-rows`,
2.063) sin nunca dar 414, y contrasta una fila del RPC contra un oráculo SQL
independiente sobre un vehículo real del seed. Ver el detalle de las dos
corridas (control viejo / camino nuevo) en el registro de la sesión.

### 2.2 · El scan RLS de `logistics_vehicles_scoped`

§F.8: el predicado evalúa la RLS de `leads` por cada lead visible del asesor
(~10 µs por lead por sentencia, medido). No es indexable
(`= ANY (hashed SubPlan)`). **Hoy es inalcanzable**: el layout de `(logistica)`
no deja entrar a ningún asesor. La vía sería optimizar `can_access_lead()`, que
es una decisión de proyecto y no de este módulo.

### 2.3 · Sin índice por `document_type_id`

§F.6. `/logistica/archivos/tipo/[id]` sigue siendo un scan filtrado: los índices
existentes son compuestos (`vehicle_id, document_type_id`). Límite conocido y
aceptado desde F11; primer candidato si esa hoja se pone lenta.

### 2.4 · La asimetría fila ↔ documento del asesor

§E.5. `logistics_vehicles_scoped` recorta la fila con `created_by = auth.uid()`
**o** lead accesible; `vehicle_documents` la recorta con
`can_access_vehicle_logistics()`, que **no tiene la rama `created_by`**. Un
vehículo en esa diferencia entraría en las filas de un asesor y no en sus
documentos, y contaría 0 aprobados sin decirlo. Hoy inalcanzable por el mismo
gate. `pnpm verify:chain-scale` lo **mide** y falla si crece.

## 3. Nombres que mienten

Ninguno es un bug; los tres cuestan un rename y una pasada de imports, y los
tres desorientan a quien llegue nuevo.

- **`lib/board-phases.ts` / `isBoardPhaseState`** — no es del tablero, que ya no
  existe: es el predicado de «¿es una de las 12 fases de la cadena?». **Nueve
  consumidores**, cuatro de ellos con dependencias transitivas desde
  `features/vehiculos`. Candidato: `phase-states.ts` / `isChainPhaseState`.
- **`queries/logistics-drawer-context.ts` / `getLogisticsDrawerContext`** — ya no
  hay drawer. Lo consume la sección Relaciones de la página del vehículo.
- **`getBoardTransitionContext`** — sobrevivió al tablero y ahora vive en
  `queries/transition-context.ts`, pero conserva el `Board` en el nombre.

## 4. Código conservado a pedido, sin consumidores

**`components/customs-card.tsx`** — huérfano completo desde G11: `CustomsCard`
murió cuando G8 lo reemplazó por `CustomsTable`, y `TaxDueBadge` cuando se
retiró el drawer operativo. Se conserva por decisión explícita.

Dos cosas para decidirlo después con el dato a la vista:

- **`TaxDueBadge` decide la urgencia SOLO por fecha**, así que pintaría
  «Vencido hace 12 d» sobre una DUI ya pagada — el mismo bug que G11 cerró en
  `logistics_inbox_facts`. Su reemplazo vivo, `taxDueLabel()`
  (`lib/tax-payment.ts`), mira el pago vía `logistics_customs_tax_status()` y ya
  lo usan la tabla de Declaraciones y la ficha del vehículo.
- Es además **la última copia con el bug de contraste** que `lib/aforo.ts`
  documenta: pinta texto con el hue base del tema en vez del token `-ink`.

O sea: si vuelve a hacer falta un plazo en pantalla, el camino no es este
archivo. Borrarlo es una línea de decisión, no de trabajo.

## 5. Decisiones pendientes, no implementación

- **Borrado seguro del documento común de embarque/DUI** (§F.7). Un objeto → N
  filas de `vehicle_documents`; subir es masivo y borrar es por ficha. Las tres
  opciones están descritas en el README de la feature. Falta **decidir**.
- **Limpieza de Storage de `vehicle_documents`**. El borrado es suave y a
  propósito no toca el bucket, porque un objeto puede estar compartido por N
  filas (`uploadImageByHash` nombra por hash de contenido). `CLAUDE.md` ya lo
  marca como mantenimiento pendiente. El precedente a copiar es
  `supabase/functions/avatar-gc`.
- **La cuarta copia del bloque de predicados de filtro**. Eran cuatro; G11 se
  llevó la de `operations-board.ts` y quedan **tres**
  (`logistics-vehicles-list.ts`, `logistics-metrics.ts:countPanelVehicles`,
  `logistics-folders.ts:countLogisticsVehicles`). Extraer el helper compartido
  es mecánico, pero si se hace, los tres tienen que quedar con el mismo criterio
  o el panel deja de contar lo que cuenta la lista.

## 6. Alcance declarado fuera, que sigue afuera

Todo esto está en §F y no cambió; se repite acá para que la lista sea una sola.

1. **Borrador de configuración + modal «Ver qué se rompe»** (§F.1). No hay nada
   en el schema que lo soporte: es un sistema propio (staging + diff +
   simulación), sin precedente en el repo.
2. **`Revertir` un cambio de configuración** (§F.2). `audit_logs` **sí** guarda
   `old_data`/`new_data`: falta la UI y la action, no el dato.
3. **La vista móvil** (§F.3, Decisión #3). El prototipo la diseñó entero —una
   pregunta por pantalla, botones de 48 px, captura de cámara, paginador
   `3 de 18`—: es material aprovechable, no trabajo desde cero.
4. **`Margen en riesgo`**, el 4º KPI de Medición (§F.4). Es «el reporte
   consolidado de márgenes», que el README de la feature declara como la única
   fase del módulo sin construir. Es una fase propia, no un KPI.
5. **Las dos variantes muertas del prototipo** (§F.12). `esBandejaB` y
   `esVehiculoA` están escritas y nunca se renderizan. De las dos, la zona de
   drop de `esVehiculoA` es la valiosa: es el único lugar donde se diseñó la
   subida con el tipo de documento ya preseleccionado.
6. **El `p_note` de un cambio de estado**. `Avanzar` (Bandeja y cadena) no pide
   nota, a propósito: §A.3 lo decidió para que el camino feliz sea un clic. El
   único texto libre del historial sigue siendo `StateChanger`. Si alguna vez se
   quiere nota en el camino feliz, es un modal, no un cambio de datos.
