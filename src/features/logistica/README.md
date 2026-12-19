# Logística

La sección `/logistica`: en qué fase está cada vehículo USA y qué lo frena, su transporte, embarques, declaraciones, chapería y archivos.

Lo que es plata por vehículo (gastos, margen, pagos) vive en [`vehiculos`](../vehiculos/README.md) y el consolidado en `/finanzas`
([`finanzas`](../finanzas/README.md)). Los porqués están en [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Flujos por origen» y
«Logística y documentos».

| Documento                                                                | Qué trae                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| [`docs/recorrido.md`](docs/recorrido.md)                                 | El recorrido de negocio: por qué fases pasa un vehículo               |
| [`docs/ficha-del-vehiculo.md`](docs/ficha-del-vehiculo.md)               | Ficha logística: documentos, transporte, chapería, esperas y notas    |
| [`docs/embarques-y-declaraciones.md`](docs/embarques-y-declaraciones.md) | Grupos por referencia, DUI, tributos, lotes de fase y documento común |

## Acceso

El route group `(logistica)` tiene layout propio, sin el chrome del panel. Entra quien tiene **`logistics.section.read`** entre sus
claves efectivas, no por rol. El layout hace `requireProfile()` y `notFound()`: ninguna página del grupo lo repite.

| Qué                                         | Clave                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| Entrar y leer todo menos Medición           | `logistics.section.read`                                                           |
| Medición                                    | además `logistics.read.all`                                                        |
| Alcance                                     | vehículos propios (`can_access_vehicle_logistics`), o todos con `read.all`         |
| Transporte, embarques (crear, sumar, sacar) | `logistics.transport.write`                                                        |
| Declaraciones                               | `logistics.customs.write`                                                          |
| Documentos · gastos · margen · chapería     | `logistics.document.write` · `.expense.write` · `.margin.read` · `.bodywork.write` |
| «Avanzar» en Bandeja y Cadena               | dueño/admin por rol o `logistics.state.transition.any`; la RPC decide              |

- Un route handler **no pasa por el layout**: `/api/logistica/chain` repite el gate.
- Menú y entrada usan las claves **efectivas** (con la perspectiva); el alcance, las **reales** (`lib/vehicle-scope.ts`), como la base.
  La perspectiva es simulación de UI, no un límite de seguridad.
- `getLogisticsPermissions()` proyecta `getEffectivePermissions()` a booleanos: no decide nada. Ningún componente compara `role`.
- **Ningún enlace lleva a una pantalla que quien mira no abre.** Fuera de la sección (`useCanOpenVehicleLogistics`,
  `/api/logistica/vehicle-access`) se pregunta clave **y** alcance, y ante la duda no se enlaza. `/configuracion/contactos` sólo se
  ofrece a dueño y admin.
- El rol adicional no lee `contact_companies` (RLS por rol): los desplegables y nombres salen de `logistics_contact_options()` y
  `logistics_contact_names()` (`queries/catalogs.ts`).
- `change_vehicle_state` **no mira el alcance**: los lotes de la sección verifican cada id en el servidor (`readVehiclesInScope`).

## Pantallas

El menú (`lib/logistics-nav.ts`, sidebar y cajón móvil) tiene tres grupos: «Trabajo», «Se agrupan en» y «Respaldo».

| Ruta (`/logistica…`)                    | Qué es                                                           |
| --------------------------------------- | ---------------------------------------------------------------- |
| `/`                                     | Bandeja del día                                                  |
| `/cadena`                               | La cadena: vehículos agrupados por fase                          |
| `/donde-esta`                           | Búsqueda + tarjeta de respuesta                                  |
| `/embarques`, `/embarques/grupo?ref=`   | Embarques (grupos por referencia)                                |
| `/declaraciones`, `/declaraciones/[id]` | Declaraciones de aduana                                          |
| `/archivos`                             | Archivos por tareas; `/carpetas`, `/vehiculo/[id]`, `/tipo/[id]` |
| `/medicion`                             | Panel de métricas                                                |
| `/vehiculo/[id]`                        | Ficha logística (sin ítem de menú); fuera del alcance da 404     |

Las URL retiradas (`?vista=`, `/fase/**`, `/panel`, `/nacionalizacion`, `?open=`, `/embarques/[id]`) redirigen con 308 desde sus
`page.tsx`: hay enlaces emitidos y notificaciones viejas, así que no se borran. La UI no las emite.

- El activo del menú sale de `isLogisticsNavActive` (igualdad para `/logistica`, prefijo para el resto), no del prefix match general.
- La sidebar no reusa el `Sidebar` del panel (pide providers que este grupo no monta). Sin `LogisticsMobileNav` no habría
  navegación bajo `lg`.
- Los badges (`getLogisticsNavBadges()`, `cache()`) son la misma cuenta que la pantalla que abren. Si una lectura falla van `null`,
  no `0`: un cero se lee como «nada que hacer».
- Los vacíos distinguen «no hay nada en la cadena» de «el filtro no dejó nada» (Cadena, carpetas, Archivos).

### Bandeja del día

Sin filtros, drawer, orden ni paginación (no monta `FilterShell`: un filtro escondería trabajo). Cada vehículo cae en el **primer**
bucket de `INBOX_BUCKETS` (`lib/inbox-buckets.ts`) que cumple: fuera de la cadena → bloqueado → listo para avanzar → sin pendientes.
Ese array es el único lugar de la precedencia y del orden de render. Los dos buckets ocultos hacen que la partición cierre contra el
total; no se quitan.

Los hechos los dan `logistics_inbox_facts/summary/rows` (`INVOKER` sobre `logistics_chain_scope()`); la regla vive en TypeScript.
`verify:inbox` prueba hechos, alcance y conteos contra Postgres. No muestra embarques ni declaraciones, por decisión del dueño.

La Bandeja (`logistics_inbox_facts`) y el conteo de frenados de La cadena (`logistics_chain_summary`) **sólo miran que exista un
aprobado**, no cantidad, formato ni tope: pueden dar por listo algo que la RPC frena. El motivo de cada fila (`computeTransitionBlock`)
sí los evalúa.

### La cadena

- La cinta muestra **todas las fases, con su cero**; los encabezados de grupo no se renderizan sin filas y cuentan el total de la
  fase, no el de la página (20, «Cargar 20 más»).
- **Fase de la cadena** = `is_logistics_phase && is_active && !is_final` (`isBoardPhaseState`, `lib/board-phases.ts`; «board» es el
  nombre viejo). Nunca por nombre, id ni rango de `sort_order`. Los vehículos en una fase logística jubilada van a «Fuera de la
  cadena», al final: sin ese grupo el total no cerraría.
- «Siguiente» avanza sin modal al destino de `nextBoardPhase` (la fase alcanzable de menor `sort_order` mayor: el grafo no es una
  línea). Sin destino es «Fin de la cadena», no un bloqueo. Lo demás (volver, saltar, anotar) es de `StateChanger`, en la ficha.
  `next_phase` de `logistics_chain_summary()` espeja la regla: cambian juntas.
- El conteo por fase va en una RPC (`logistics_chain_summary`, `INVOKER`): un `.in('vehicle_id', …)` con cientos de uuids da **414**
  (~8 KiB de línea de request). El predicado de filtros existe en los dos lados; `verify:chain-scale` los compara.
- La barra de días usa el promedio real (`logistics_state_durations`); una fase sin estadías cerradas no dibuja barra. El cuello de
  botella sale de `lib/phase-bottleneck.ts`, igual que en Medición.
- Filtros (`lib/logistics-filters.ts`, compartidos con Medición y carpetas): `?embarque=` filtra por **referencia** (`none` = sin
  referencia) aunque la RPC siga llamando al argumento `p_shipment_id`. Las páginas pasan por `resolveLogisticsFilters()`, que
  traduce un uuid viejo de `shipments`; `parseLogisticsFilters` es puro.
- «Pertenece a» enlaza embarque y declaración (`lib/belongs-to.ts`, el mismo de ¿Dónde está? y las fichas).

### Medición

Sólo lectura: tres KPIs y cinco tarjetas. No ofrece filtros de embarque, declaración ni aforo (los params de URL sí se aplican).

- Días por etapa y avances por mes sólo se recortan por fase y lo dicen en la tarjeta: la app no lee `logistics_state_spans`.
- Gráficos propios en `components/panel/` (HTML/CSS y un SVG), colores `--viz-*` (no los de las fases), máximo 3 series y la
  identidad nunca depende del color.
- **Cero no es «no sé»**: una fase sin datos se dibuja distinto de una barra corta. Junto al promedio van mediana y p90.
- El umbral de demora sale de `effectiveStaleThreshold()` sobre `getStalePolicy()` (0 = sin alerta); no se calcula a mano.

### Archivos

La raíz es la lista de tareas documentales; «Ver carpetas» abre el explorador, de sólo lectura.

- El índice es `vehicle_documents`, **nunca `storage.objects`** (saltearía la RLS). Siempre `deleted_at IS NULL` y `storage_path NOT
NULL`.
- Embarque y DUI no son criterios de carpeta: un documento común son N filas sobre un objeto y habría que deduplicar sin que el
  conteo mienta.
- Sin conteos sobre el universo: las carpetas por tipo no cuentan; la hoja por tipo pagina con desempate por `id` y embebe el
  vehículo (sin `.in` de seguimiento). No hay índice sólo por `document_type_id`.
- Las hojas tienen esquema de filtros propio (`lib/files-filters.ts`, params que no chocan con los de vehículos).
- **La firma pasa por `/api/logistica/file-url?doc=`, al abrir la vista previa**: la policy del bucket firma cualquier path a
  cualquier autenticado, así que el `storage_path` no llega al browser. La URL dura 1 h; el modal la refirma antes de que venza y
  reintenta una vez ante error. Los formatos que el navegador no pinta (HEIC) muestran una tarjeta de descarga.

### Explicador del flujo

El botón de info (`components/flow-explainer/`) carga el catálogo recién al abrirse y agrupa en antes / cadena / después /
jubiladas con las banderas y el grafo (`buildFlowExplainerModel`). Todo lo que nombra una fase sale de la fila. No muestra
embarques ni declaraciones.

## Steppers y recorrido

`deriveLogisticsSteps` (`lib/stepper-status.ts`) es el único que decide el estado de cada paso; `LogisticsStepper` (cajón
_Bitácora_ y explicador) y `LogisticsMiniStepper` (ficha comercial) sólo dibujan. Un vehículo en fase jubilada o fuera de la cadena
no tiene ningún paso «en curso»: lo explica `RetiredPhaseNotice`.

## Alertas

Viven en SQL: no hay código de la feature. Escriben en `notifications`, que dispara push; toda alerta lleva anti-spam.

| `type`                | Disparador                                  | A quién                                               |
| --------------------- | ------------------------------------------- | ----------------------------------------------------- |
| `expense_over_budget` | trigger en `vehicle_expenses` (24 h)        | admin y dueño                                         |
| `customs_tax_due`     | cron `logistics-customs-tax-due`, 12:40 UTC | `customs.write` + `section.read` que ven la DUI       |
| `document_expiring`   | cron `logistics-document-expiry`, 12:50 UTC | `document.write` + `section.read` que ven el vehículo |
| `vehicle_stalled`     | **ninguno**: ver abajo                      | admin y dueño (72 h)                                  |

- **El aviso de demora USA no corre.** `notify_stalled_logistics_vehicles()` existe, pero ninguna migración la agenda. No darlo por
  activo (en producción puede diferir). Los umbrales (`vehicle_states.stale_after_days`, si no
  `app_settings.logistics_stale_days_default`) sí los usan Medición, La cadena, el explicador y el dashboard.
- `expense_over_budget` compara el costo acumulado con la venta o, si no hay, la cotización activa; sin ninguna no avisa. No va a
  asesores: filtraría el costo.
- `customs_tax_due` anticipa `app_settings.logistics_tax_due_warn_days`, salta las DUI pagadas y calla 30 días después del
  vencimiento. `shipment_eta_due` es un valor de enum legado y oculto.
- `document_expiring` avisa al entrar en la ventana, el día que vence y el siguiente. **Un aprobado vivo sin fecha cubre el tipo.**

## Dependencias

- **[`vehiculos`](../vehiculos/README.md), en los dos sentidos**: `logistica` importa sus tipos, `VehicleCombobox`, checklist y
  subida de documentos, drawer rápido y queries de la ficha; `vehiculos` importa permisos, stepper, progreso y vencimiento de
  documentos, transporte, chapería y alcance. Siempre submódulos concretos, nunca el barrel.
- `changeVehicleStatePhase` y `changeVehicleState` (de `vehiculos`) llaman a la misma RPC, duplicadas a propósito: cada una revalida
  sus rutas. La validación de archivos de `common-document-upload.client.ts` también está duplicada.
- `configuracion`: política de demora, campos y oferta de transporte de los flujos, «Se usa como» de los catálogos, cambio del día.
- `contactos` (categoría por uso), `cotizaciones` y `leads` (sección Relaciones), `notificaciones` (enlaces y visibilidad), `auth`.
- `@/components/ui` (incluye `entity-waits-panel` y `documents-progress-meter`), `@/lib/container-window` y `@/lib/entity-waits`,
  compartidos con China y Repuestos.
- La consumen además `dashboard`, `leads` y `cotizaciones` (fase del vehículo) y `configuracion`.

## Puntos de extensión

- **Fase nueva o retirada**: es dato (`/configuracion/flujos`, marca `is_logistics_phase`). Su copia local está en
  `supabase/seed/03_flujos.sql`.
- **Permiso nuevo**: migración (`permissions` + `role_permissions`) → `PermissionKey` → `LogisticsPermissions` →
  `getLogisticsPermissions()`. Todos los pasos o ninguno: una clave sin rol deniega a todos en silencio.
- **Dato nuevo de un viaje**: va en `vehicle_transport`; para editarlo por grupo, también en `set_vehicle_shipment_transport` y
  `SHIPMENT_GROUP_TRANSPORT_FIELDS`. `shipments` está congelada.
- **Alerta nueva**: función `notify_*` `SECURITY DEFINER`, anti-spam por `(recipient_id, type, ref_id)`, label en
  `notificationTypeLabel`, `ALTER TYPE` en migración propia y, si es por tiempo, **su `cron.schedule` en una migración**.
