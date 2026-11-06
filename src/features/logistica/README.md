# Logística

## Propósito

Parte transversal del módulo de logística (documentos, gastos, estados
granulares de importación creado en sesiones anteriores): la fachada de
permisos compartida y **La cadena** (vehículos agrupados por la fase donde
están parados, para detectar qué está trabado — reemplazó al tablero kanban en
G11). Los **embarques** —desde el paso de Embarques (2026-10-05), una vista
sobre el transporte de cada vehículo, ver «Embarques»— y las **declaraciones
aduaneras** tienen entrada en el menú desde el 2026-10-05 (ver la política
siguiente, revocada).
Lo que es _por vehículo_ (documentos, gastos, timeline, margen real) sigue
viviendo en `features/vehiculos` — ver su README, secciones "Tab Logística" y
"Margen real". Las **alertas** del módulo son SQL puro (ver sección propia más
abajo): no tienen código en esta carpeta. El reporte consolidado de márgenes
entre vehículos es la única fase que queda sin construir.

### Se revocó la política de visibilidad de embarques y declaraciones (2026-10-05)

Hasta el 2026-10-05 regía acá una política del 2026-09-23: `/logistica/embarques` y
`/logistica/declaraciones` «no son secciones visibles de la aplicación» y no podían aparecer en la
navegación, los explicadores, los filtros, la Bandeja, La cadena, ¿Dónde está?, las fichas, Medición,
Dashboard, Contactos, Configuración ni Notificaciones. **Quedó revocada** (`docs/DECISIONES.md`,
«Se revoca la política del 2026-09-23»; esa política nunca tuvo entrada ahí: sólo vivía en este
archivo). Embarques (paso de Embarques) y declaraciones (paso de Nacionalización) ya son coherentes con
los modelos nuevos. Hoy:

- **Vuelven**: el menú (grupo «Se agrupan en»: «Embarques» y «Declaraciones», que lleva «N vencidas» si
  hay); los enlaces de ida y vuelta (la tarjeta «Pertenece a» de la ficha de logística, las filas
  «Embarque» y «Declaración» de la ficha `/vehiculos/usa/[id]` y «¿Dónde está?» llevan al embarque y a la
  declaración, y desde la hoja de cada uno se vuelve a la ficha del vehículo); en La cadena, la columna
  «Pertenece a» y los filtros «Embarque» (por referencia), «Declaración» y «Canal de aforo»; y el aviso de
  plazo de tributos (ver «Alertas»).
- **No vuelven, por ahora** (decisión del dueño, no una política): Bandeja, Medición, Dashboard, el
  explicador del flujo y Contactos. No proyectan embarques ni declaraciones, ni sus controles
  (Medición no ofrece los filtros nuevos, aunque los parámetros de URL se siguen aplicando).
- **Se borró** el aviso de llegada estimada de embarque (`shipment_eta_due`); el valor del enum se conserva.
- **Logística se abre por clave desde el paso siguiente (H11, 2026-10-05)**: ver «La sección se abre
  por clave», abajo.

Lo que la política protegía sigue valiendo: una UI nueva trabaja a nivel de vehículo y de la referencia de
transporte, no de `shipments` (congelada): el único lector que queda de esa tabla en `src/` es la
traducción de una URL vieja (`?embarque=<id>` → su referencia, `legacyShipmentHref`). En la base, desde
H19 (`20261005210000`), sólo `_trash_purge_one` nombra `shipment_vehicles` (borra las filas del vehículo
al purgarlo); el portal del cliente y el Dashboard dejaron de leerla, y
`test/sql-parity/portal-embarque.sql-parity.test.ts` falla si aparece otro lector.

**Embarques, desde el 2026-10-05** (paso de Embarques de
`docs/auditoria-coherencia.md`, H4–H7): `/logistica/embarques` dejó de ser la
entidad `shipments` y es una vista sobre `vehicle_transport` agrupada por la
referencia de embarque (sección «Embarques»). `shipments` y `shipment_vehicles`
quedaron **congeladas** (sin escrituras desde la app ni por la API; los datos no
se borran).

### «Pertenece a», el filtro por referencia y el menú (2026-10-05)

- **`logistics_vehicles` / `logistics_vehicles_scoped`** ganan `shipment_reference`:
  `vehicle_transport.booking_reference` recortada, NULL si está en blanco. `active_shipment_id` (de
  `shipment_vehicles`, congelada) se quitó en H19 (`20261005210000`): las dos vistas quedan en **17
  columnas**, las mismas en las dos.
- **`?embarque=` filtra por la referencia** (sin distinguir mayúsculas ni espacios; `none` = sin
  referencia). El argumento de la RPC (`p_shipment_id` de `logistics_chain_scope`, y por tanto de
  `logistics_chain_summary` y `logistics_document_coverage`) **conserva su nombre aunque ahora recibe una
  referencia**: renombrarlo cambia la firma. En TypeScript el campo es `LogisticsFilters.shipmentRef`. Una URL
  vieja con un uuid de embarque se traduce a su referencia (`shipments.reference`) o se ignora:
  `resolveLogisticsFilters` (`queries/shipment-groups.ts`) es el único punto del servidor por donde pasan
  las páginas que parsean filtros (`parseLogisticsFilters` sigue puro).
- **La columna «Pertenece a» de La cadena** (`chain-table.tsx`): la referencia (enlace al grupo) y/o el
  número de DUI (enlace a la declaración); el número sale de una segunda consulta acotada a los ids de la
  página ya paginada.
- **`lib/belongs-to.ts`** arma los enlaces (`belongsToLinks`) para La cadena, ¿Dónde está? y las dos fichas;
  **`queries/vehicle-belongs-to.ts`** lee el grupo (de `vehicle_transport`) y la declaración activa de un
  vehículo; **`components/vehicle-page/belongs-to-card.tsx`** es la tarjeta de la ficha de logística.
- **El menú** (`lib/logistics-nav.ts`): tres grupos, «Trabajo», «Se agrupan en» y «Respaldo»;
  `getLogisticsNavBadges()` suma `customsOverdue` (`getOverdueDeclarationsCount()`), `null` si el conteo falla.
  `e2e/menu-embarques-declaraciones.spec.ts` mide el recorrido de ida y vuelta.

## Estructura de carpetas

```
logistica/
├── types.ts                     # LogisticsPermissions, BoardVehicle, EntityVehicleRow,
│                                 #   BulkTransition*, Shipment*, CustomsDeclaration*, ActionResult
├── queries/
│   ├── logistics-permissions.ts #   getLogisticsPermissions (proyecta getEffectivePermissions)
│   ├── vehicle-timeline.ts      #   getVehicleTimeline — la línea de tiempo del bloc de notas de un
│   │                             #   vehículo USA (S1): cambios de fase con su nota + notas sueltas + documentos
│   ├── vehicle-note-files.client.ts # saveNoteWithFiles / attachFilesToNote — guardar una nota y subir
│   │                             #   sus archivos desde el navegador (S1)
│   ├── logistics-drawer-context.ts # getLogisticsDrawerContext — sesión, permisos y tipo de
│   │                             #   cambio. ⚠ El nombre quedó del drawer que G11 retiró: hoy lo
│   │                             #   consume la sección Relaciones de la página del vehículo
│   ├── vehicle-phase.client.ts  #   fetchVehiclePhases — la fase de N vehículos para los drawers de
│   │                             #   leads y cotizaciones (lee `vehicles`, no la vista con permisos)
│   ├── logistics-vehicle-search.client.ts # opciones del drawer de asignación, sólo fases activas de la cadena
│   ├── transition-context.ts    #   getBoardTransitionContext — grafo de transiciones + requisitos
│   │                             #   bloqueantes. Salió de operations-board.ts en G11: sobrevivió al
│   │                             #   tablero porque lo usan La cadena y el preview de lote
│   ├── logistics-vehicles-list.ts # getLogisticsVehiclesList — ÚNICO motor de listado de vehículos:
│   │                             #   La cadena, archivos por vehículo y ¿Dónde está?
│   ├── logistics-folders.ts     #   getLogisticsPhaseFolders — "Vehículos por fase" de Medición.
│   │                             #   Las cuatro funciones del explorador por fase murieron con G11
│   ├── logistics-filter-options.ts # getLogisticsFilterOptions — fases del panel de filtros
│   ├── logistics-files.ts       #   el explorador de archivos: carpetas, hojas paginadas y
│   │                             #   getLogisticsFileUrl (firma on-demand) — ver sección de abajo
│   ├── logistics-file-url.client.ts # fetchLogisticsFileUrl — pide la firma a /api/logistica/file-url
│   ├── board-states.ts          #   getBoardPhaseStates — las 12 fases; compartida por filtros y lote
│   ├── logistics-metrics.ts     #   getAvgDaysByPhase (vistas de F6) + getStalledCount/
│   │                             #   getDocumentCoverage/getThroughputByMonth — el panel
│   ├── catalogs.ts              #   getLogisticsCatalogs (document_types/expense_categories/contact_companies)
│   ├── flow-explainer.client.ts #   fetchFlowExplainerData — catálogo completo (estados/transiciones/
│   │                             #   requisitos/tipos de documento) para el drawer de info, on-demand
│   ├── common-document-upload.client.ts # uploadCommonDocument — compartida por embarques y nacionalización
│   ├── shipment-groups.ts       #   getShipmentGroupsData (la hoja, sobre vehicle_shipment_groups)/
│   │                             #   getShipmentGroupDetail/getVehicleTransitionsFrom/getActiveVehicleStates/
│   │                             #   legacyShipmentHref (enlaces viejos a un id de shipments → su grupo)
│   ├── shipment-group-readiness.ts  #  getShipmentGroupReadiness — la «Nota» y el flete de cada vehículo
│   ├── shipment-group-vehicles.client.ts # searchShipmentGroupVehicles (fases con «Se puede asignar
│   │                             #   contenedor») + fetchVehicleShipmentReference (avisar «pasa de X a Y»)
│   ├── shipment-group-documents.client.ts # uploadShipmentGroupDocument (envoltorio de uploadCommonDocument)
│   ├── vehicle-belongs-to.ts    #   getVehicleBelongsTo/getVehicleShipmentGroup/getDeclarationTaxDueLabel — «Pertenece a» (2026-10-05)
│   ├── vehicle-wait-status.ts   #   getVehicleWaitEntries — el panel de esperas a Repuestos de la ficha (H10); ver «Panel de esperas»
│   ├── customs.ts               #   getCustomsDeclarationsListData/getCustomsDeclarationDetail/getVehicleActiveCustomsDeclaration
│   ├── vehicle-customs.ts       #   getVehicleCustomsCard — la DUI del vehículo, la ventana de su fase y a qué
│   │                             #   declaraciones abiertas sumarlo (tarjeta de la ficha; ver «Desde la ficha del vehículo»)
│   ├── customs-tax-status.ts    #   getDeclaration(s)TaxStatus/getOverdueDeclarationsCount — el estado
│   │                             #   de pago derivado (G8), la ÚNICA definición de «DUI pagada»
│   ├── customs-vehicles.client.ts   #  fetchActiveCustomsVehicleIds (exclusión del buscador al asignar)
│   └── customs-documents.client.ts  #  uploadCustomsDocument (envoltorio delgado de uploadCommonDocument)
├── actions/
│   ├── actions.ts               #   changeVehicleStatePhase (Avanzar de la Bandeja y de La cadena)
│   ├── vehicle-note-actions.ts  #   add/update/deleteVehicleNote + attachVehicleNoteDocuments +
│   │                             #   canAttachVehicleNoteDocuments — el bloc de notas del vehículo (S1)
│   ├── shipment-group-actions.ts #  setVehicleShipmentReference (meter/sacar), saveShipmentGroupTransport,
│   │                             #   prorateShipmentGroupFreight, preview/applyShipmentGroupTransition,
│   │                             #   applyShipmentGroupArrival («Marcar llegó»)
│   └── customs-actions.ts       #   create/updateCustomsDeclaration, createCustomsDeclarationWithVehicle (RPC, todo o nada),
│                                 #   add/removeVehicleFromCustomsDeclaration,
│                                 #   deleteCustomsDeclarations, allocateCustomsExpense, preview/applyCustomsTransition
├── hooks/
│   └── use-vehicle-phases.ts    #   useVehiclePhases — una lectura por lote de ids, no una por fila
├── lib/
│   ├── vehicle-timeline.ts      #   buildVehicleTimeline — la línea de tiempo del bloc de notas (S1)
│   ├── vehicle-note-files.ts    #   describeNoteFilesOutcome — qué se dice si un archivo falla tras guardar la nota
│   ├── board-phases.ts          #   isBoardPhaseState — qué estados son las 12 fases de la cadena
│   │                             #   ⚠ el "board" del nombre quedó del tablero que G11 retiró
│   ├── document-progress.ts     #   computeDocumentProgress + approvedDocumentTypeIds — REGLA ÚNICA
│   │                             #   de aprobados/esperados hasta la fase actual (detalle, lista, drawer)
│   │                             #   + latestDocumentByType (el vigente por tipo: checklist y paso guiado)
│   ├── advance-panel.ts         #   buildAdvancePlan + isAdvanceTargetReachable — las filas del paso
│   │                             #   guiado (sobre las de DecisionCard, sin releer requisitos) y
│   │                             #   "alcanzable ≠ desbloqueado" para el botón
│   ├── days-in-state.ts         #   daysInCurrentState/daysSince/formatDaysInState — días en la fase actual
│   ├── files-filters.ts         #   esquema de filtros del explorador de archivos + FILES_PAGE_SIZE
│   ├── logistics-filters.ts     #   LOGISTICS_FILTER_PARAMS/parseLogisticsFilters/resolveBoardStates/
│   │                             #   buildLogisticsFilterGroups — compartido por cadena, medición y carpetas
│   ├── tax-payment.ts           #   taxDueLabel/customsRowAction + TAX_DUE_TONE_CLASS — cómo se redacta
│   │                             #   y se pinta el plazo dentro de la tabla directa
│   ├── shipment-groups.ts       #   la hoja de embarques: filtros, clave del grupo (lower(btrim(ref))),
│   │                             #   la traba de H9 (lockedGroupVehicles/groupLockNotice), la nota del
│   │                             #   flete y la de «Marcar llegó» — puro
│   ├── shipment-group-transport.ts # el cambio de «Editar transporte» (sólo lo tocado; «Varía») — puro
│   ├── customs-window.ts        #   CustomsWindow + los avisos de la ficha (la ventana de la fase, el aforo, «afecta a N»)
│   ├── customs-journey.ts       #   deriveCustomsSteps — los 4 pasos de la declaración. Nació como copia
│   │                             #   del riel del embarque (retirado en el paso de Embarques)
│   │                             #   — ver docs/DECISIONES.md#2026-09-09
│   ├── stepper-status.ts        #   deriveLogisticsSteps — fuente única del flujo por pasos
│   ├── flow-explainer-model.ts  #   buildFlowExplainerModel — agrupa el catálogo en 4 tramos
│   │                             #   (antes/cadena/después/jubiladas) para el drawer de info; puro
│   ├── state-transition.ts      #   computeTransitionBlock — compartido por cadena, bandeja y lote
│   │                             #   + nameTransitionBlock — le suma el nombre de la fase destino,
│   │                             #   para los puntos de render que no son la Bandeja (ver abajo)
│   ├── vehicle-waits.ts         #   las esperas de un vehículo a sus repuestos (E2): VehicleWaitFact,
│   │                             #   unmetWaitLabels; el motivo lo redacta la base
│   └── vehicle-scope.ts         #   logisticsRelationFor/getAdvisorVehicleScope — elige entre
│                                 #   `logistics_vehicles` y `logistics_vehicles_scoped` según el rol real
└── components/
    ├── chain/                    #   La cadena: filas agrupadas por fase + cinta de resumen (G4)
    ├── inbox/                    #   Bandeja del día: grupo, fila y botón Avanzar (G6)
    ├── folder-grid.tsx · logistics-breadcrumb.tsx # el explorador de ARCHIVOS por carpeta
    ├── stepper/                  #   LogisticsStepper (recorrido horizontal, página del vehículo)
    │                             #   + LogisticsMiniStepper (tira, ficha comercial)
    │                             #   — presentacionales, sobre deriveLogisticsSteps
    ├── flow-explainer/            #   FlowExplainerButton: el botón de info del header y su drawer
    │                             #   (tabs por tramo + LogisticsStepper reusado + modal por fase) —
    │                             #   ver sección "El explicador del flujo" arriba
    ├── vehicle-page/             #   PhaseRail (riel de 3 fases) + DecisionCard (tarjeta de
    │                             #   decisión) + AdvancePanel (el paso guiado: valida la fase
    │                             #   destino, deja subir/aprobar y recién ahí confirma) +
    │                             #   VehicleDrawerGrid (Documentos · Plata · Relaciones · Bitácora),
    │                             #   aviso de fase jubilada (G5),
    │                             #   relations-tab + relations/ (mudados en G11) y
    │                             #   vehicle-quick-links (2 atajos: Ficha comercial y Archivos —
    │                             #   bajó de 4 en el rediseño de detalle-vehiculo, ver
    │                             #   docs/DECISIONES.md). Reemplazó a Antes/Ahora/Después
    │                             #   (rediseño detalle-vehiculo, escritorio y teléfono)
    ├── document-tasks/           #   Archivos por tareas (G9)
    ├── nav/                      #   LogisticsSidebar + LogisticsMobileNav: la nav de la sección (G0)
    ├── where-is-it/              #   ¿Dónde está?: búsqueda + tarjeta de respuesta
    ├── customs-card.tsx          #   ⚠ HUÉRFANO desde G11: CustomsCard murió con G8 y TaxDueBadge
    │                             #   con el drawer. Conservado a pedido, pendiente de decidir si
    │                             #   se borra. El reemplazo vivo es lib/tax-payment.ts
    ├── file-card.tsx · files-grid-client.tsx · file-preview-modal.tsx · files-groupby-switch.tsx
    │                             #   el explorador de archivos, ver sección de abajo
    ├── panel/                    #   primitivas (StatTile, BarChart, LineChart, Meter, PanelCard, viz-tone) +
    │                             #   las 5 tarjetas (Stalled/PhaseCount/PhaseDuration/DocumentCoverage/
    │                             #   Throughput) — ver sección de abajo
    ├── shipment-group/           #   shipment-group-detail-client (dueño de selección y modales),
    │                             #   group-transport-modal («Editar transporte»), group-transport-card,
    │                             #   shipment-group-card (la tarjeta de la hoja), new-shipment-group-button,
    │                             #   prorate-freight-modal, customs-summary-card ("Sigue en aduana"),
    │                             #   shipment-groups-filtered-empty
    ├── customs-table.tsx · customs-form-modal.tsx · new-customs-button.tsx
    ├── vehicle-customs-card.tsx · add-to-customs-modal.tsx   # la DUI gestionada desde la ficha (ver abajo)
    ├── customs-page/             #   customs-detail-client (dueño de selección y modales),
    │                             #   customs-data-card, next-action-card (banner), allocate-expense-modal,
    │                             #   customs-stepper (riel de 4 pasos, sobre lib/customs-journey.ts)
    ├── customs-card.tsx · customs-open-drawer.tsx · customs-drawer/
    │                             #   ⚠ los tres mueren juntos en la retirada de ?open= (ver abajo).
    │                             #   `customs-card.tsx` ya no se renderiza; sigue en el árbol solo
    │                             #   porque exporta TaxDueBadge, que consume el drawer del vehículo
    ├── shared/                   #   BulkStateChangeModal, CommonDocumentModal, EntityVehiclesPanel —
    │                             #   usados por shipment-group/ Y customs-page/, ver sección de abajo
    │                             #   + entity-vehicles-selection (useEntitySelection, la selección múltiple)
    │                             #   + VehiclePhaseLine — fase + días, que consumen leads y cotizaciones
    │                             #   + document-expiry-fields (useDocumentExpiryDraft, DocumentExpiryFields:
    │                             #   «Emitido el» / «Vence el», de la subida común y de la individual de vehiculos)
    └── index.ts
```

### Rutas

Grupo propio **`(logistica)`**, no `(dashboard)`: `layout.tsx` no monta
`Sidebar`/`TopbarApp` —los del panel— y hace `notFound()` salvo que la
perspectiva **efectiva** (real ∩ simulada, ver abajo) sea `admin`/`owner`: un
asesor no ve esta sección ni siquiera simulando otro rol.

Desde **G0** el chrome es una **sidebar propia**; desde la revocación de la política del
2026-09-23 (2026-10-05) son **tres grupos** y siete destinos visibles (`LogisticsSidebar`, más `LogisticsMobileNav` por
debajo de `lg`), montada en el layout. Antes cada página montaba su propia fila
de pestañas (`LogisticaSubNav`), que G11 borró.

| Grupo             | Destinos                                   |
| ----------------- | ------------------------------------------ |
| **Trabajo**       | Bandeja del día · La cadena · ¿Dónde está? |
| **Se agrupan en** | Embarques · Declaraciones («N vencidas»)   |
| **Respaldo**      | Archivos · Medición                        |

```
(logistica)/layout.tsx                                          gate + sidebar + chrome mínimo
(logistica)/logistica/page.tsx                                  Bandeja del día
(logistica)/logistica/cadena/page.tsx                            La cadena (vehículos agrupados por fase)
(logistica)/logistica/donde-esta/page.tsx                        ¿Dónde está? (búsqueda + respuesta)
(logistica)/logistica/embarques/page.tsx                         la hoja de embarques (grupos por referencia); en el menú
(logistica)/logistica/embarques/grupo/page.tsx                   un embarque: ?ref=<referencia> (un BL puede llevar /)
(logistica)/logistica/embarques/[id]/page.tsx                    308: un id viejo de shipments → el grupo de su referencia (o la hoja)
(logistica)/logistica/declaraciones/page.tsx                     la hoja de declaraciones; en el menú
(logistica)/logistica/declaraciones/[id]/page.tsx                mantenimiento directo; permite borrar
(logistica)/logistica/medicion/page.tsx                          panel de métricas
(logistica)/logistica/vehiculo/[id]/page.tsx                     detalle completo de un vehículo — sin ítem de nav, es detalle
(logistica)/logistica/archivos/page.tsx                          archivos por tareas (raíz)
(logistica)/logistica/archivos/carpetas/page.tsx                 explorador de archivos por carpeta
(logistica)/logistica/archivos/vehiculo/[vehicleId]/page.tsx     hoja por vehículo
(logistica)/logistica/archivos/tipo/[documentTypeId]/page.tsx    hoja por tipo de documento

api/logistica/chain/route.ts           GET — pagina La cadena ("Cargar 20 más")
api/logistica/file-url/route.ts        GET — firma un documento del explorador de archivos on-demand
api/logistica/vehicle-access/route.ts  GET — ¿puede quien mira abrir /logistica/vehiculo/[id]? (clave de la sección + alcance del vehículo)
```

**Las seis rutas que G11 retiró, todas con su 308** — ninguna queda en 404,
porque tuvieron enlaces emitidos o notificaciones históricas:

```
/logistica?vista=tablero               308 → /logistica/cadena          (única entrada del tablero)
/logistica?vista=lista | ?q=<lote>     308 → /logistica/cadena[?…]      (G0)
/logistica/fase/[stateId]              308 → /logistica/cadena?fase=…   (?por= se descarta)
/logistica/fase/…/embarque/[id]        308 → el grupo de la referencia de ese embarque (o la hoja)
/logistica/fase/…/dui/[id]             308 → /logistica/declaraciones/[id]
/logistica/panel                       308 → /logistica/medicion        (G0)
/logistica/nacionalizacion             308 → /logistica/declaraciones   (G0, preserva la query)
/logistica/embarques?open=<id>         308 → el grupo de la referencia de ese embarque (o la hoja)
/logistica/declaraciones?open=<id>     308 → /logistica/declaraciones/[id]
api/logistica/board-column             404 — su único llamante era el propio tablero
```

`/logistica/nacionalizacion?open=<id>` encadena los dos redirects y aterriza en
el detalle, no en la lista. Esos redirects son compatibilidad histórica; no
son destinos que la UI actual deba emitir.

### La nav de la sección

Tres cosas de `LogisticsSidebar` que no son cosméticas:

- **El activo no sale de `isNavItemActive`** (`lib/layout/nav.ts`), que hace
  prefix match: con `/logistica` como ítem, encendería también en las otras
  rutas. `isLogisticsNavActive` (`lib/logistics-nav.ts`) usa igualdad
  estricta para `/logistica` y prefijo para el resto, que es lo que hace falta
  para que `/logistica/archivos/tipo/<id>` siga encendiendo Archivos.
- **No reusa el `Sidebar` del panel**: ese llama `useNotificationsContext()` y
  `useChatContext()`, y este grupo no monta esos providers a propósito. Reusa el
  idioma (`navLinkClass`, rótulo de sección, marcado del badge), no el archivo.
- **`LogisticsMobileNav` no es un extra.** La sidebar es `lg:` y la sección no
  tiene `TopbarApp`, así que sin su cajón quedaría sin ninguna navegación en un
  teléfono — peor que la fila de pestañas que reemplaza, que al menos scrolleaba.

**Los badges** salen de `getLogisticsNavBadges()`, envuelto en `React.cache()`
porque el layout corre en cada página de la sección. Solo calcula Bandeja, La
cadena y Archivos, más —desde 2026-10-05— `customsOverdue`, las declaraciones vencidas y sin pagar que
lleva «Declaraciones» (`null`, no `0`, si el conteo falla; un cero no se pinta). «Embarques» va sin número.

**El badge de la Bandeja es la partición misma**: sale de `getDailyInboxCounts()`
y es la suma de sus dos grupos visibles, o sea literalmente el mismo número
que el subtítulo de la pantalla que abre — no puede desincronizarse porque no
hay una segunda cuenta.

**Un badge del prototipo sigue yendo sin número, con `null` y no con `0`**: el
`14` de Archivos es «falta y bloquea», que hoy no existe (ver «Nada de conteos
sobre el universo»). Un cero inventado se leería como «no hay nada que hacer»,
que es lo contrario de lo que ese badge quiere decir — y por eso el de la
Bandeja también cae a `null`, y no a `0`, si el agregado falla.

## El explicador del flujo (botón de info)

`components/flow-explainer/` — el botón `Info` del header, junto al disparador
de `LogisticsMobileNav`. Abre un `Drawer` que explica el recorrido completo de
un vehículo, de subasta a entrega, para quien entra por primera vez a la
sección. El contenido está basado en `docs/logistica-flujo.md`, no es una
transcripción: son gráficos primero (el mismo `LogisticsStepper` de la ficha
de un vehículo, reusado sobre el catálogo entero; un `BarChart` con vehículos
por fase, hoy) y el texto va en pestañas y acordeones, nunca forzado.

**El costo se paga al abrir, no en el layout.** `FlowExplainerButton` guarda
`open`/`loaded`/`data` en su propio estado (no dentro del `Drawer`, que
desmonta sus hijos 300 ms después de cerrarse): `fetchFlowExplainerData()`
(`queries/flow-explainer.client.ts`) corre recién en el primer `open`, y el
catálogo ya cargado sobrevive a cerrar y reabrir sin un segundo viaje. Lee
`vehicle_states`, `vehicle_state_transitions`, `vehicle_state_requirements` y
`document_types` enteros —las cuatro con policies "leer todos"/"leer" para
cualquier autenticado— más `logistics_chain_summary()` (con `p_scoped: false`
a propósito: este botón solo vive dentro de `(logistica)`, que ya exige
admin/owner) y la política de demora (`fetchStalePolicy()`: `flow_settings` y
`app_settings.logistics_stale_days_default`). Los cuatro
`StatTile` de arriba (Bandeja/cadena) no cuestan nada aparte: son `badges`,
que el layout ya pide en cada página para la sidebar.

**`vehicle_state_requirements` admite requisitos de dato desde A5a**
(`docs/repuestos-y-flujos.md` §2, §12). Una fila puede ser `kind = 'document'`
(la de siempre, `document_type_id` manda) o `kind = 'field'` (un dato cargado
en vez de un archivo, `field_key` manda — catálogo en
`_vehicle_state_requirement_fields()`). Todo lector de hoy filtra
`document_type_id is not null`/`kind = 'document'` donde cuenta documentos
(`transition-context.ts`, `bulk-transition.ts`, `logistics-vehicles-list.ts`,
`flow-explainer.client.ts` → `flow-explainer-model.ts`), así que una fila de
dato no bloquea ni cambia ningún número todavía: `change_vehicle_state()` no
la evalúa (eso es A5b). `logistics_inbox_facts()` y
`logistics_document_task_facts()` no necesitaron tocarse: su `join
document_types` ya deja afuera una fila sin `document_type_id` por
construcción. `logistics_chain_summary()` y `logistics_document_coverage()` sí
ganaron el filtro explícito, porque su `reqs`/`blocked` no pasaban por ese
join.

**Una espera entre flujos (`kind = 'wait'`) se evalúa y se cuenta desde E2**
(`docs/flujos-por-origen.md` §3.2–§3.6). `wait_part_state_id` es la fase de Repuestos que una fase
de USA espera: no se entra mientras algún repuesto **en curso** (`surplus_at IS NULL`) del
proyecto —abierto— del vehículo siga pendiente de llegar a ella; un «PERDIDO» (terminó en una
final sin pasar por ella) se muestra y no frena, y sin proyecto, con el proyecto cerrado o sin
repuestos en curso la espera **no aplica** y se cumple sola. La cuenta es de la base:
`change_vehicle_state` la evalúa con `_vehicle_parts_wait_facts` (SIN gate: tiene que frenar
aunque quien mueve no lea repuestos), y la cadena y la bandeja
(`logistics_chain_summary`, `logistics_inbox_facts`, las dos con sólo inserciones) con
`_vehicle_parts_wait` (CON el gate de quien mira, `can_access_vehicle_logistics`). **Lo único
que cruza permisos son números**: «Repuestos en «Instalado» (llegaron 2 de 3; 1 terminó sin
llegar)», redactado por la base (`_parts_wait_label`), nunca una descripción, un precio ni un
proveedor — un admin sin `parts.project.read` ve eso y nada más.

Los lectores de TypeScript no recalculan: piden `vehicle_waits(p_vehicle_ids)` (DEFINER, acotada
a los ids de la página y por POST) con `getVehicleWaitFacts` (`queries/vehicle-field-facts.ts`,
con `readWithRetry`: un fallo no es «sin esperas») y se lo pasan a `computeTransitionBlock({
waits })`, que las suma al final de «Falta: …» —documentos, datos, esperas, el orden del
mensaje de la base—. Lo hacen `logistics-vehicles-list` (La cadena), `entity-vehicle-readiness`
(embarques y declaraciones), `bulk-transition` (el avance en lote) y, en `dashboard`,
`admin-operations`. `transition-context.ts` **no cambió**: la espera no entra como un requisito
más sino por su propio lector, que trae también los números. La tarjeta de decisión y el paso
guiado de `/logistica/vehiculo/[id]` miraban sólo documentos (también para un dato bloqueante,
desde A5b): ahora reciben `otherMissing` —los datos y las esperas que faltan, sacados de
`missingNonDocumentByState` de `getVehicleLogisticsData`— y «Confirmar» no se habilita con
ninguno pendiente. La bandeja rotula «Ver qué falta» —no «Subir …»— el botón de una fila
bloqueada sólo por esperas (`uploadLabel`, que reconoce el prefijo de la etiqueta que redactó la
base: `PARTS_WAIT_LABEL_PREFIX`, fijado contra la etiqueta real por la prueba de paridad). El
explicador de flujo suma, en el detalle de cada fase, «Espera a otro flujo»; y desde E3 **ese detalle
abre también para las fases de la cadena** (`CadenaTab`: «El detalle de cada fase de la cadena»;
antes sólo abría para Subasta, Venta y entrega y las jubiladas, porque el stepper no es clicable, y
casi todas las esperas están en la cadena). `vehicle-waits.sql-parity.test.ts` mide el espejo contra lo que la base rechazó de
verdad (sonda `flow-waits-evaluation-probe.ts`): frena si y sólo si la base rechazó, y dice
las mismas palabras. Una espera que **sólo avisa** (`is_blocking = false`) no frena a nadie.

**Desde A5b, `change_vehicle_state()` evalúa cantidad, formato y dato de
verdad** (`docs/repuestos-y-flujos.md` §2.2, §2.3). Un documento aprobado
cuenta si matchea `allowed_mime_types` del requisito — `mime_type IS NULL`
(documento viejo, cargado antes de que esa columna existiera) cuenta para
cualquier formato, nunca se excluye por falta de dato
(`docs/DECISIONES.md`, A5b). Un dato (`kind = 'field'`) se evalúa con
`_vehicle_field_is_set()`, que lee `vehicle_transport`/`vehicles`. De los
cuatro lectores de A5a, sólo `logistics_chain_summary.blocked_count` y
`logistics_inbox_facts.is_blocked` ganaron la rama de dato —
`logistics_document_coverage` (cobertura documental, por diseño sin datos) y
`logistics_document_task_facts` (candidatos a tarea de Archivos, sin
equivalente para un dato) quedaron igual. `logistics_inbox_facts` fusiona la
etiqueta del dato faltante a la misma columna `missing_blocking_docs`, no a
una nueva. El espejo TS vive en `lib/state-transition.ts`
(`computeTransitionBlock`, con tests) y `lib/vehicle-field-status.ts`
(`isVehicleFieldSet`, espejo puro de `_vehicle_field_is_set()`); el catálogo
de campos para mostrar etiquetas sin ir a la base es
`configuracion/lib/flow-fields.ts`.

**Todo lo que nombra una fase sale de la fila, nunca de un string fijo.**
`lib/flow-explainer-model.ts` (`buildFlowExplainerModel`, puro) agrupa el
catálogo en los mismos 4 tramos que el documento — antes de la cadena, la
cadena, después de la cadena, jubiladas — y lo hace con las banderas del
negocio (`is_logistics_phase`, `is_active`, `is_initial`) y el grafo real de
`vehicle_state_transitions`, no con `sort_order` a secas: un estado final que
cuelga de antes de la cadena puede tener un `sort_order` mayor que el primer
paso de ella (`Subasta perdida` en 35, entre `Subasta ganada` en 30 y `Grúa a
patio USA` en 32) y comparar números solo lo clasificaría mal. El tramo
"antes" es todo lo alcanzable desde el/los estado/s `is_initial` sin cruzar
la cadena — verificado a mano en `/logistica` con los datos sembrados, que es
lo que destapó el bug de `sort_order` en la primera versión.

**`LogisticsStepper` ganó dos props opcionales, no un fork.** `title` y
`showMeta` (ambas con default = el comportamiento de siempre) le permiten a
este drawer reusarlo con `deriveLogisticsSteps({ currentState: null,
history: [], blockedReasons: {} })` — las 12 fases en `sin_registro`, la
lectura honesta cuando no hay ningún vehículo real detrás — sin tocar su
único consumidor real (`vehicle-logistics-detail.tsx`), que seguía usando la
firma vieja.

**El detalle que no todos necesitan es un `Modal` por fase**
(`phase-detail-modal.tsx`), disparado por los chips de `PhaseList` (no por
los nodos del stepper, que siguen siendo presentacionales puros). Muestra
nombre, descripción, quién puede moverlo (`allowed_roles`) y sus requisitos
documentales — con `"Esta fase no pide ningún documento"` explícito cuando no
tiene ninguno, en vez de una lista vacía sin decir nada. Un `Modal` dentro de
un `Drawer` ya es un patrón resuelto del repo (`hasOpenModal()`/
`hasOpenDrawer()`, ver `chat-widget-panel.tsx`): Escape cierra primero el
modal, y recién un segundo Escape cierra el drawer.

**No promete un portal del cliente.** La pestaña "Venta y entrega" dice, tal
cual, que esas fases no tienen pantalla propia para que el cliente vea su
vehículo — sin nombrar `is_client_visible` ni enlazar a nada que no exista en
este repo (ver `docs/logistica-flujo.md` §5). Tampoco enlaza a
`/configuracion/flujos`: los enlaces de "Antes de que esto funcione" van a
`/configuracion/puertos` y `/configuracion/contactos`, las dos pantallas que
si sí existen para lo que el drawer pide configurar.

## La sección se abre por clave (H11)

Desde `20261005200000` (`docs/DECISIONES.md`, 2026-10-05, «La sección Logística se abre por clave»)
`(logistica)` no entra por rol sino por **`logistics.section.read`** («Entrar a la sección
Logística»), que dueño y admin tienen por la migración y que el dueño le puede dar a un rol adicional
desde `/configuracion/roles`.

| Qué                                                                                                                | Clave                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Entrar a la sección; Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos, **en lectura** | `logistics.section.read`                                                                 |
| Medición (agregados de toda la operación)                                                                          | además `logistics.read.all`                                                              |
| El alcance de todo lo anterior                                                                                     | los vehículos propios (`can_access_vehicle_logistics`), o todos con `logistics.read.all` |
| Editar transporte, crear un embarque, sumar o sacar vehículos                                                      | `logistics.transport.write`                                                              |
| Declaraciones: crear, editar (si ve todos sus vehículos), sumar o sacar vehículos                                  | `logistics.customs.write`                                                                |
| Documentos, gastos, margen                                                                                         | `logistics.document.write`, `logistics.expense.write`, `logistics.margin.read`           |
| «Avanzar» en Bandeja y La cadena; los lotes de fase                                                                | `logistics.state.transition.any` (o dueño/admin por rol); la RPC decide                  |

- **Dónde se decide**: el layout (`notFound()` sin la clave efectiva), el menú
  (`visibleLogisticsNav`: cada ítem puede pedir una clave más; hoy sólo Medición), la página de
  Medición (`canReadLogisticsMetrics`) y `/api/logistica/chain` (un route handler no pasa por el
  layout). La entrada y el menú usan las claves **efectivas** (con la perspectiva); el alcance, las
  **reales** (`getLogisticsReadsAll`, `lib/vehicle-scope.ts`), como la base.
- **Ningún enlace de la sección lleva a una pantalla que quien mira no puede abrir**: por eso
  Embarques, Declaraciones y Archivos entran con la clave de la sección y no con la de escribir
  («Pertenece a» enlaza a ellas); la ficha `/logistica/vehiculo/[id]` de un vehículo fuera del
  alcance da 404; el enlace a `/configuracion/contactos` sólo se ofrece a dueño y admin; y la ficha
  `/vehiculos/usa/[id]` enlaza a `/logistica` con la clave **y** el vehículo al alcance. **El drawer de una cotización** (`QuoteQuickDrawer`,
  que se monta en media docena de pantallas y no recibe las claves) pregunta a `GET /api/logistica/vehicle-access?id=` (`queries/vehicle-link-access.ts`:
  la clave efectiva de la sección **y** `can_access_vehicle_logistics`; el hook `useCanOpenVehicleLogistics` la lee y, mientras no llega o si
  falla, no enlaza: de menos, nunca roto). Antes decidía el rol (`isAdminOrOwner`) y un rol adicional con la sección abierta no veía el enlace.
- **«Editar transporte» de un embarque con una fila fuera de su alcance** (un rol con `parts.project.read` lee el transporte de su vehículo
  con proyecto, y la base le deja leerlo aunque no sea suyo en logística): `set_vehicle_shipment_transport` exige ver **todos** los
  vehículos en curso del grupo. La pantalla **deja la fila a la vista** (es lo que la base le deja leer, y esconderla haría que la cuenta de
  la tarjeta contradijera la lista) y **dice por qué no se puede editar el grupo** (`groupScopeNotice`, `ShipmentGroupDetail.outOfScopeVehicles`,
  de `outOfScopeInCourse`: los ids del grupo contra `logistics_vehicles_scoped`), con el botón deshabilitado. Los que ni se ven no están en las
  filas: de ésos habla el mensaje de la base al guardar.
- **La tarjeta «Para continuar» sabe de la marca «Se puede asignar contenedor»**: si la fase siguiente pide el contenedor o la referencia y
  falta, y la actual no deja asignarlos, lo explica y dice quién puede encenderla (`decisionContainerNotice`, `containerAdvanceNotice` de
  `src/lib/container-window.ts`; el mismo aviso en la ficha China y en el drawer de Repuestos).
- **La base** recorta igual aunque la pantalla se equivoque: `logistics_chain_scope` no deja pedir
  «todos» sin `read.all` (salvo sin identidad: el servidor, un cron); las escrituras piden el
  vehículo al alcance; editar una DUI pide verla entera; `get_vehicle_margin` y los dos borrados
  DEFINER miran el alcance. F43 de `pnpm verify:leaks` lo mide con las 256 combinaciones de claves.
- **Contactos**: `contact_companies` se lee por rol; para el rol adicional, los desplegables y los
  nombres salen de `logistics_contact_options()` y `logistics_contact_names()` (`queries/catalogs.ts`).
- **No mira el alcance** (H20, anotado y sin arreglar): `change_vehicle_state` con
  `logistics.state.transition.any`. Los lotes de la sección verifican cada id en el servidor
  (`readVehiclesInScope`); por la API la base no lo impide.

## Permisos × perspectiva

`getLogisticsPermissions()` vivía en `vehiculos` y era **independiente** de la
perspectiva simulada (`getPerspective()`): resolvía siempre contra el rol
REAL, así que un owner en perspectiva "asesor" veía las secciones viejas de
la app restringidas pero los controles de logística seguían habilitados. Se
corrigió acá:

```
permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva_activa)
```

La perspectiva **solo puede restringir, nunca ampliar**.

> **Actualizado por la Fase 3 del RBAC.** Esa intersección se calculaba acá,
> en TypeScript, con un mapa `ROLE_GATE` que espejaba a mano el `CASE` de
> `has_permission()` porque SQL no tenía concepto de perspectiva. **`ROLE_GATE`
> ya no existe**: la intersección la calcula
> `my_effective_permissions(p_perspective_role)` en SQL y el frontend la pide
> por una sola puerta, `getEffectivePermissions()` de
> `@/features/auth/lib/permissions`. Este archivo pasó a ser una **proyección**
> de ese conjunto a los 7 booleanos que ya consumían los componentes: no
> decide nada. El invariante ahora se cumple por construcción —una cookie
> manipulada devuelve como mucho los permisos propios— en vez de depender de
> que este mapa estuviera sincronizado.

**Importante, y documentado también en el README de `vehiculos`**: la
perspectiva sigue siendo una simulación de UI, no un límite de seguridad.
RLS evalúa el rol REAL, no la perspectiva — un owner en perspectiva "asesor"
podría escribir igual llamando el RPC directo (`change_vehicle_state`,
`has_permission`-gated inserts, etc.). Es aceptable y deliberado: la
perspectiva existe para _ver_ lo que ve otro rol, no para _restringir_ al
usuario real.

## La sección Relaciones de la página del vehículo

Hasta G11 existía un **drawer operativo** (`components/vehicle-drawer/`) que
montaban la lista y el tablero, con cinco tabs: Resumen · Flujo · Documentos ·
Costos · Relaciones. G5 absorbió las cuatro primeras en
`/logistica/vehiculo/[id]` y G11 retiró el drawer entero junto con las rutas
`/logistica/fase/**`, que eran lo único que lo montaba.

**Lo que sobrevivió, y por qué**: la tab Relaciones —ficha comercial, cliente y
cotizaciones— se mudó a `components/vehicle-page/relations-tab.tsx` (+
`relations/lead-view.tsx` y `relations/quote-view.tsx`) y la monta
`VehicleRelationsSection` en la página. Se conservó explícitamente:
el prototipo la reduce a una fila «Cliente → …» con chevron, pero **es el único
camino desde logística a una cotización**, y borrarla dejaría esa puerta sin
reemplazo.

### Nada se apila

Un solo contenedor. Las sub-vistas (ficha comercial, cliente, cotización)
**reemplazan el contenido** con `QuoteMasterDetail` y su botón "Volver". Es la
regla del repo: `Drawer` no tiene pila de z-index ni foco anidado, así que dos
drawers superpuestos romperían Escape y el foco de los dos. Lo que sí se apila
son `Modal`es (confirmar, editar vehículo, fotos), que tienen su propia pila de
Escape.

Se montan los `*Body` de `VehicleQuickDrawer`, `LeadQuickDrawer` y
`QuoteQuickDrawer` —que ya vienen separados de su cascarón justamente para
esto— sin extenderlos. Los `*Body` ya no reciben `onClose` (nada lo leía), así
que `VehicleRelationsSection` no le pasa nada al `VehicleRelationsTab` que monta.

### Estado en la URL

`useUrlState` (nuqs, `shallow: true`). Los params van **sin el prefijo `v`** que
usaba el drawer, para que las dos superficies no se pisaran mientras convivieron:

| param            | qué guarda                                           |
| ---------------- | ---------------------------------------------------- |
| `rel`            | sub-vista abierta (`vehiculo` \| `lead` \| `q:<id>`) |
| `ftab` · `fcot`  | tabs internas de la ficha comercial                  |
| `ltab`           | tab interna del lead                                 |
| `qtab` · `qhist` | tabs internas de la cotización                       |

Todo con `clearOnDefault`, de modo que la URL solo lleva lo que está en uso.
Los seis params **con** prefijo (`?v=`, `?vtab=`, `?vrel=`, `?vftab=`,
`?vfcot=`, `?vltab=`, `?vqtab=`, `?vqhist=`) murieron con el drawer y **no
llevan redirect a propósito**: eran estado de UI, no una ubicación.

Esto es lo que hace que la única salida sea de ida y vuelta:
`QuoteQuickDrawerFooter` calcula su `returnTo` con `useCurrentReturnTo()`, y
como la sub-vista vive en la query, "Editar" vuelve a la misma pantalla.

### Por qué una cotización China no aparece por vehículo

`logistics_vehicles` es una proyección de `vehicles`, y las cotizaciones China
y Oficina se ligan por `catalog_vehicle_id` / `office_vehicle_id`, nunca por
`vehicle_id` (ni `ChinaLinks` ni `OfficeLinks` lo declaran siquiera). Así que
"Cotizaciones del vehículo" (`fetchVehicleQuotes`, `.eq('vehicle_id')`) es USA
**por construcción**, no por un filtro.

La vía a los otros dos orígenes es el **cliente**: la tab Cotizaciones de
`LeadQuickDrawerBody` usa `fetchLeadQuoteHistory`, que filtra solo por
`lead_id`. Nada de esto bifurca acá: `quotes` es una sola tabla,
`fetchQuoteDetailById` una sola consulta y `QuoteDetail` un producto plano. El
render sí cambia por origen, pero adentro de `QuoteQuickDrawerBody`, que se
monta verbatim — hay un solo camino, no tres.

### De dónde salen los datos

Sesión, permisos y tipo de cambio llegan por props desde
`getLogisticsDrawerContext()` — ningún componente de la sección consulta
permisos ni compara `role` por su cuenta. ⚠ El nombre de esa query quedó del
drawer que ya no existe; renombrarla es deuda anotada, no un bug.

El resto lo trae la propia sub-vista con sus `*.client.ts`
(`fetchVehicleFull`, `fetchLeadFull`, `fetchVehicleQuotes`), on demand al
abrirse. `fetchLogisticsVehicleDrawer` —el bundle que alimentaba el drawer
entero— se borró con él: la página ya trae todo eso desde el servidor con
`getVehicleFlow`.

## Tres steppers, un derivador

`deriveLogisticsSteps` (`lib/stepper-status.ts`) es el único que decide en qué
estado está cada fase —`completo` · `en_curso` · `bloqueado` · `sin_registro`—
y los tres componentes que lo dibujan son presentacionales puros. La diferencia
entre ellos es **cuánto ancho tienen**, no qué saben:

| Componente             | Dónde                                                                                                                                      | Forma                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `LogisticsStepper`     | cajón _Bitácora_ de `/logistica/vehiculo/[id]` (rediseño detalle-vehiculo: dejó de ser lo primero que se ve, ver sección propia más abajo) | recorrido horizontal de 12 nodos        |
| `LogisticsMiniStepper` | ficha comercial (`vehiculos`), columna angosta                                                                                             | tira de 12 segmentos + la fase en texto |

Eran tres hasta G11: `LogisticsStepList`, el acordeón vertical con fecha por
paso, solo lo montaba el tab «Flujo» del drawer operativo y se fue con él.
`logistics-step-row.tsx` **se conserva** porque `STEP_STATUS_LABEL` y `StepIcon`
—el vocabulario del paso— los comparten los dos que quedan.

Se separaron en G5, cuando el de la página pasó a horizontal: 12 nodos en un
panel de ~440 px son ilegibles, porque las etiquetas son el `name` completo de
`vehicle_states` —el catálogo no tiene nombres cortos, y ya se decidió que gana
el catálogo— y porque el acordeón muestra por paso cosas que
el recorrido no tiene lugar para mostrar.

Comparten el vocabulario (`STEP_STATUS_LABEL`, `StepIcon`, en
`logistics-step-row.tsx`) para que «En curso» y «Bloqueado» signifiquen y se
vean lo mismo en las tres superficies. El horizontal usa las mismas cuatro
formas de icono a 10 px heredando el color del nodo, porque ahí el color lo
pone el relleno.

**Ningún nodo `en_curso` no es un bug.** Un vehículo en fase jubilada o fuera
de la cadena tiene los 12 nodos entre `completo` y
`sin_registro`; quien lo explica es `RetiredPhaseNotice`, por fuera del
recorrido. Dejar los 12 en gris sin decir nada leería «no arrancó», que es
falso para un vehículo que recorrió media cadena.

**Un cuarto consumidor, sin vehículo real detrás.** El drawer de
`flow-explainer/` (ver su sección arriba) reusa `LogisticsStepper` sobre el
catálogo entero, con `deriveLogisticsSteps({ currentState: null, history:
[], blockedReasons: {} })` — las 12 fases quedan en `sin_registro`, que acá
es la lectura correcta (no se está describiendo el recorrido de nadie). Para
esto `LogisticsStepper` ganó dos props opcionales, `title` y `showMeta`
(ambas con el default de siempre), en vez de un fork: `vehicle-logistics-
detail.tsx` sigue llamándolo exactamente igual que antes.

## El riel de 3 fases reemplazó al recorrido de 12 nodos (`/logistica/vehiculo/[id]`)

Rediseño de `docs/rediseno/detalle-vehiculo.md` (opción `1a` escritorio / `2a`
teléfono). Lo primero que se ve en la pantalla del vehículo dejó de ser el
recorrido horizontal completo: es un riel de **3** columnas — anterior, actual,
siguiente — que arma `buildPhaseRailColumns` (`lib/phase-rail.ts`). El
recorrido de 12 nodos no desapareció, se mudó al cajón _Bitácora_ (ver tabla de
arriba y `VehicleDrawerGrid` más abajo), donde sigue siendo el mismo
`LogisticsStepper` de siempre — nadie lo reescribió.

Los cinco componentes que armaban la pantalla vieja ya no existen:
`phase-before-card.tsx`, `phase-block-card.tsx`, `phase-header-row.tsx`,
`phase-next-card.tsx` y `phase-now-card.tsx`. Los reemplazan cuatro, cada uno
resolviendo una sola cosa:

- **`PhaseRail`** — el riel de 3 columnas, con su traducción a filas por
  debajo de `lg` (`2a`).
- **`DecisionCard`** — la tarjeta de decisión: nombra el destino del camino
  feliz y sus requisitos bloqueantes, ya resueltos en `FRENA`/`SUBIDO`.
- **`AdvancePanel`** — el paso guiado que abre el botón de `DecisionCard`:
  valida el destino, deja subir/aprobar el documento que falta ahí mismo, y
  recién entonces confirma el movimiento (detalle en la sección de abajo).
- **`VehicleDrawerGrid`** — el contenedor de los cuatro cajones (Documentos ·
  Plata · Relaciones · Bitácora), que reusan los paneles existentes tal cual;
  lo nuevo es el contenedor y el número de la carátula, no el contenido.

### Lo que la implementación descubrió, y no estaba en la especificación

- **El bug era de rótulo, no de dato.** `blockedReasons` ya era, desde antes
  de este rediseño, solo los requisitos de la fase **destino**
  (`vehiculos/queries/vehicle-flow.ts`, indexado por `req.state_id`) — coincide
  predicado a predicado con `change_vehicle_state()`. La pantalla vieja
  (`phase-now-card.tsx`) recibía ese mismo dato correcto y lo rotulaba «lo que
  frena la salida» al lado de la fase **actual**. No hizo falta escribir
  ninguna regla nueva: alcanzó con dejar de mostrar la lista equivocada.
- **`nameTransitionBlock` existe porque `computeTransitionBlock` no se puede
  re-redactar.** Su texto (`Falta: A, B`) está fijado por
  `inbox-buckets.test.ts` — la pluralización de la Bandeja del día
  (`missingDocsLabel`) depende de ese formato exacto. Nombrar la fase destino
  en los demás puntos de render que muestran un bloqueo de transición
  (`StateChanger` de la ficha comercial, La cadena, ¿Dónde está?, el cambio de
  estado en lote de embarques/declaraciones) se resolvió con
  `nameTransitionBlock` (`lib/state-transition.ts`), una función aparte que
  reviste el motivo con las mismas palabras que `DecisionCard` — el helper
  compartido no se tocó.

## Progreso documental: una regla, un medidor

`aprobados/esperados` aparece en cuatro superficies —el header de
`DocumentChecklistPanel` (detalle logístico y tab Documentos del drawer), la
columna "Documentación" de la lista, el tab Resumen del drawer y el meter por
etapa del panel—. Hasta F12 había **dos implementaciones** de la regla y **dos
medidores**, y el drawer llegaba a mostrar dos números distintos para el mismo
vehículo en dos pestañas.

- **La regla** vive en `lib/document-progress.ts` y en ningún otro lado:
  `computeDocumentProgress` (qué se espera) + `approvedDocumentTypeIds` (qué
  cuenta como aprobado). `vehiculos` la importa desde acá, igual que ya
  importaba `deriveLogisticsSteps`. Ahí vive también `latestDocumentByType`
  —**el vigente por tipo**, que no es lo mismo que "cubierto"— para elegir el
  botón y el motivo de una fila; estaba inline en dos lugares y el paso guiado
  habría sido el tercero.
- **El medidor** es `@/components/ui/documents-progress-meter`, con dos
  densidades (`inline` para celda y fila, `header` para encabezado de sección).
  Está en `@/components/ui` porque lo consumen dos features.
- `getDocumentCoverage` (panel) no puede llamar a la función —agrega por etapa,
  no por vehículo— pero usa el mismo predicado y su comentario apunta acá.

Dos decisiones que estaban implícitas y ahora son explícitas:

1. **"Aprobado" = existe algún `vehicle_document` aprobado y no borrado de ese
   tipo**, no "el documento más reciente de ese tipo está aprobado". Una
   re-subida encima de un aprobado no des-aprueba lo ya revisado. La variante
   descartada además obligaría a la lista y al panel a traer todos los
   documentos en vez de solo los aprobados (el panel escanea 500 vehículos).
2. **Un vehículo cuyo estado actual no es una fase de la cadena** ("Reservado",
   "Entregado") da `0/0`, que la UI pinta como "—" o "Sin fase logística: nada
   que medir". No tiene etapas "hasta la actual" que medir; contarle los
   requisitos de las 12 fases era un bug del medidor viejo del checklist.
3. **Un aprobado vencido no cuenta** (paso 4 de «chapería, llegadas y vencimientos», 2026-10-08):
   con `vehicle_documents.expires_on` anterior a hoy en La Paz el documento sale de la cuenta, en la
   base (la misma línea en cada copia, `20261008150000`) y en su espejo (`lib/document-expiry.ts`:
   `approvedDocumentTypeIds`/`approvedDocumentCounts` con `boliviaToday()`, e `inForceDocumentFilter`
   en las lecturas que ya piden sólo aprobados). La fecha es opcional en cualquier documento: el
   cajón Documentos la carga al subir, la muestra («Vence el», «Vence en N d», «Vencido») y la corrige.
4. **Qué tipo vence, avisos y pedir la renovación** (paso 5, 2026-10-08, `20261008160000` +
   `20261008161000`): el «Catálogo de documentos» marca un tipo como «Vence» (`renew` / `request`, con
   vigencia sugerida y días de aviso; `set_document_type_expiry`, PT409). En esos tipos «Vence el» es
   obligatorio al subir (prellenado) y al aprobar (la base lo exige: `trg_vehicle_documents_expiry_required`);
   el job `logistics-document-expiry` (12:50 UTC, `notify_document_expiry`) avisa tres veces por vehículo
   y destinatario, y «Pedir renovación» (`request_vehicle_document_renewal`) le avisa a una persona del
   equipo y deja la nota en la Bitácora. No cambia la cuenta del punto 3.
5. **El aviso «fuera de regla» dice «venció», no «falta»** (2026-10-08, `20261008170000`): de los
   `missing_docs` de `vehicle_out_of_rule` —que no cambian, ni la etiqueta ni el motivo de rechazo—,
   `vehicle_out_of_rule_expired_docs` dice cuáles faltan PORQUE sus aprobados vencieron (no alcanzan el
   mínimo y con los vencidos lo alcanzarían) y la mayor fecha vencida. `getVehicleOutOfRule()` las cruza
   por etiqueta y le pasa a `PhaseOutOfRuleNotice` `docDetails`: «venció el 12/11, subí uno nuevo y
   aprobalo en Documentos» (también en un tipo «Pedir la renovación»: el botón vive en el cajón). Un tope
   excedido o un mínimo que ni con los vencidos se alcanza siguen con el detalle de siempre. «Vencido» es
   la negación de la línea del punto 3, escrita una vez y atada a su texto
   (`lib/fuera-de-regla-vencidos.sql-parity.test.ts`); el gate, el de `vehicle_out_of_rule`. Sólo USA:
   China y repuestos no tienen vencimiento, y el inspector de `/configuracion/flujos` queda como está.
6. **El documento común de un tipo que vence pide la fecha** (2026-10-08, sin migración): si el tipo
   elegido en «Documento común» (embarque o declaración) tiene `expiry_mode`, `CommonDocumentModal`
   muestra «Emitido el (opcional)» y «Vence el *», prellenado con la vigencia sugerida (hoy en La Paz,
   o la emisión, más los días), y `uploadCommonDocument` escribe `expires_on` (y `issued_at`) en
   **todas** las filas que crea: un archivo, una fecha. Corregir una fila sigue siendo por fila
   («Corregir vencimiento»); no hay edición masiva. Un tipo que no vence sube sin fechas, con el mismo
   diálogo de siempre (un snapshot lo fija). Los campos, su estado de prellenado y la validación son los
   de la subida individual: `components/shared/document-expiry-fields.tsx` (`useDocumentExpiryDraft` +
   `DocumentExpiryFields`) y `validateUploadExpiry`/`documentWriteError` de `lib/document-expiry.ts`, que
   `vehiculos/DocumentUploadDialog` también usa (la dependencia sigue siendo `vehiculos → logistica`).
   Un vencimiento ya pasado se acepta, como en la individual. El `INSERT` que falla borra el objeto y
   muestra el error, como antes.

El **candado** de cada fila del checklist es aparte y sigue usando el
`sort_order` real del estado: un vehículo fuera de la cadena tiene que poder
subir documentos igual.

### El paso guiado de la tarjeta de decisión (`AdvancePanel`)

El botón de `DecisionCard`, en `/logistica/vehiculo/[id]`, abre un panel
lateral sobre **un** destino —el del camino feliz, el mismo que arma el riel—
en vez del `StateChanger`, que sigue vivo y sin cambios en la cabecera como
camino para cualquier otro destino.

- **Nada se mueve hasta confirmar.** Subir o aprobar un documento toca
  `vehicle_documents` y nada más; la fase cambia únicamente en el botón del
  pie, por `changeVehicleStatePhase` → `change_vehicle_state()`.
- **La guarda de pantalla no reemplaza al servidor.** `canConfirm`
  (`lib/advance-panel.ts`) deshabilita el botón mientras algo frena, pero el
  rechazo del RPC se muestra **en el panel**, sin cerrarlo y sin perder la
  nota: el mapa de requisitos puede haber quedado viejo entre el render y el
  clic. Mismo criterio que el `blockedReasons` de `StateChanger`.
- **Ni una regla nueva ni una segunda lectura.** Al panel entran las mismas
  filas que ya resolvió `buildDecisionCard`; `buildAdvancePlan` solo les pega
  el documento vigente al lado para redactar el motivo y elegir el botón.
- **Un requisito de varios archivos muestra todos los suyos.** «De varios» es
  todo lo que no sea mín. 1 y máx. 1 (`isMultiFileRequirement`, en
  `lib/document-progress.ts`; el mismo criterio del checklist). `max_files`
  NULL es «sin tope» de verdad y «un archivo» es `max_files = 1`
  (migración `20261007100000`). La fila monta la `MultiDocumentChecklistRow`
  del checklist con `embedded`: todos los archivos vivos del tipo, aprobar,
  rechazar y quitar cada uno, y «Agregar otro» hasta el tope (alcanzado: no se
  ofrece y dice por qué). **Frena mientras los aprobados no lleguen a
  `min_files`** —y también si pasan de `max_files`—:
  `isDocumentRequirementCovered`, el mismo criterio de
  `_doc_requirement_shortfall`, sobre la cuenta de `approvedDocumentCounts`
  (que `buildDecisionCard` y `splitPhaseRequirements` reciben en lugar de la
  presencia de un aprobado). Subido-sin-aprobar no cuenta.
- **Subir no destraba; aprobar sí.** `uploadVehicleDocument` inserta con
  `status = 'uploaded'` y el RPC exige `'approved'`: una fila recién subida
  pasa a «esperando revisión» y **sigue frenando**. Por eso el panel ofrece
  también «Aprobar», sobre el mismo `useVehicleDocuments` del checklist y bajo
  el mismo permiso (`logistics.document.write`) — sin eso el paso guiado sería
  un callejón que obliga a abrir el cajón _Documentos_ por la mitad.
- **Un archivo existente se puede abrir desde la misma fila.** `Ver archivo`
  usa la URL firmada que ya trae `VehicleDocumentRow` y se muestra también en
  solo lectura; revisar evidencia no depende del permiso de escritura.
- **«Alcanzable ≠ desbloqueado»** (`isAdvanceTargetReachable`): el riel y la
  tarjeta nombran la fase siguiente aunque `resolveStateTargets` no la ofrezca
  —son diagnóstico—, pero el botón, que es acción, solo aparece si el destino
  está entre los `targets`. La asimetría admin/owner que el RPC exime (mira
  `allowed_roles` de la _transición_) se resuelve del lado del RPC; la pantalla
  no la replica.

### Teléfono (`2a`): las cuatro traducciones de esta pantalla

Por debajo de `lg`, `/logistica/vehiculo/[id]` cambia de forma. Ningún cambio
cruza el breakpoint: cada clase nueva viene con su `lg:` que devuelve el valor
exacto que tenía escritorio.

1. **El riel pasa a filas** (`PhaseRail`): punto a la izquierda, nombre
   completo arriba, kicker + paso + meta debajo. Son dos armados y uno se
   oculta por breakpoint, porque el punto cuelga de un padre distinto en cada
   uno.
2. **Los cajones son hojas por abajo** (`VehicleDrawerGrid`), carátulas en
   2×2. Mismo criterio que `FilterShell` —`max-h-[85dvh]`, cierre por fondo,
   cabecera con `×`— más la agarradera, que `Drawer` expone como `handle`
   opt-in para no cambiarle el aspecto a los filtros de toda la app.
3. **El paso guiado también es hoja** (`AdvancePanel`), y su acción principal
   se **ancla** en una barra fija al pie. No compite con ninguna nav:
   `LogisticsMobileNav` es el botón de hamburguesa de la cabecera del group,
   no una barra inferior. `VehicleLogisticsDetail` reserva el alto de esa
   barra con `pb-28`, y solo cuando la barra existe.
4. **Toques de 44 px** en todo lo que esta pantalla dibuja: los botones de
   fila del paso guiado (`h-11`), el de confirmar y el de la barra (`h-12`), y
   las dos salidas —Ficha comercial y Archivos—, que en escritorio siguen
   siendo texto y en teléfono son dos botones de 48 px.

**El lado del `Drawer` se elige con `useMediaQuery`, no con clases**: monta por
portal con `position: fixed`, así que `side` tiene que ser una prop. Su
`serverValue` es `false` (teléfono), el armado más angosto.

**Lo que se recortaba y dejó de hacerlo**: el nombre y el estado de
`DocumentChecklistRow` y el hint de las carátulas pasaron de `truncate` a
`lg:truncate`, y el botón de confirmar de `nowrap` a `whitespace-normal` por
debajo de `lg`. `DocumentChecklistPanel` tiene un solo punto de montaje —esta
pantalla—, así que el cambio no alcanza a ninguna otra.

## La Bandeja del día (`/logistica`)

Fase **G6** del rediseño. Reemplaza a
`Carpetas` como raíz de la sección: en vez de doce carpetas por fase, **dos
grupos accionables**, con la fila ya accionable. `?vista=tablero`, que
convivió con esta pantalla hasta G11, es hoy un 308 a La cadena.

**Sin filtros, sin drawer, sin orden y sin paginación** — el único «más» es la
fila de desborde de cada grupo. Por eso, y a diferencia del resto de la sección,
esta pantalla **no monta `FilterShell`**: un panel de filtros sobre una pantalla
que promete «esto es todo lo que espera algo tuyo» invita a esconder trabajo sin
querer.

### La regla de precedencia, en un solo lugar

> Un vehículo del alcance cae en el **primer** grupo cuya condición cumple,
> recorriendo `INBOX_BUCKETS` de arriba abajo: fuera de la cadena → bloqueado
> por un documento → listo para avanzar → sin pendientes.

Ese array (`lib/inbox-buckets.ts`) es **el único lugar donde la precedencia
existe**, y es a la vez el orden de render (filtrando por `visible`): no puede
haber una pantalla que dibuje un orden y una regla que decida otro. Los
conteos, el badge de la sidebar, el subtítulo, el estado vacío y las filas
consumen `assignInboxBucket()`; ninguno repite el `if`.

`fuera-de-la-cadena` va primero porque no es una preferencia de orden: un
vehículo en fase jubilada no entra a ningún grupo. Entre los visibles,
`bloqueado` precede a `listo-para-avanzar`.

### Cuatro buckets, dos visibles

| id                   | visible | condición                                     |
| -------------------- | ------- | --------------------------------------------- |
| `fuera-de-la-cadena` | **no**  | fase jubilada                                 |
| `bloqueado`          | sí      | falta un requisito **bloqueante** del destino |
| `listo-para-avanzar` | sí      | tiene destino y nada lo frena                 |
| `sin-pendientes`     | **no**  | en la cadena y sin acción pendiente           |

Los dos silenciosos **no son un descuido, son lo que hace la partición
demostrable**: sin ellos la suma de los dos visibles no cerraría contra el
total de la cadena y un vehículo podría desaparecer sin que nadie lo note.
`sin-pendientes` además no es un hueco — es el contenido del estado vacío
(«Nada espera algo tuyo hoy. N vehículos siguen su curso sin esperar nada»).

`lib/inbox-buckets.test.ts` agota las 2³ combinaciones de hechos y prueba que la
regla es total y excluyente. Lo que un test de unidad no puede probar —que los
hechos sean los correctos, que el alcance del asesor recorte, que avanzar saque
la fila del grupo— lo prueba **`pnpm verify:inbox`** contra Postgres, incluido
un oráculo SQL independiente que recalcula los cuatro conteos sin pasar por el
RPC ni por la regla de TypeScript.

### Los hechos se derivan en SQL, la regla vive en TypeScript

`logistics_inbox_facts()` / `logistics_inbox_summary()` / `logistics_inbox_rows()`
(migración `20260907180000`), las tres `SECURITY INVOKER` sobre
`logistics_chain_scope()` — el mismo universo que La cadena, y el mismo patrón
ya aplicado en G4. **Ninguna decide un grupo**: para la UI actual interesan
tres hechos —si le falta un requisito bloqueante del destino, si tiene destino
y si su fase está jubilada—. Los campos históricos de agrupación que el RPC
todavía pueda devolver no participan de la clasificación visible.

Por qué no se clasifica en TypeScript: los conteos son sobre **todo el
alcance**, y «bloqueado» exige mirar los documentos de cada vehículo. Eso sería
un `.in('vehicle_id', <todo el alcance>)`, o sea un `414` —techo de
~8 KiB en la línea de request, 208 uuids pasan y 209 no—. `verify:inbox` lo
comprueba fabricando 2.000 vehículos: la forma vieja da 414 con ~76 KB de URL,
y el RPC sigue exacto con 74 bytes de body.

El resumen conserva la agregación SQL por combinación de hechos para no traer
el universo al browser, pero `InboxFacts` proyecta solo los tres booleanos que
la regla visible necesita. Las filas siempre representan vehículos.

`AdvanceButton` es **el único componente de la pantalla con una action**. Sin
`canWriteDocuments`, el grupo bloqueado se sigue viendo —es diagnóstico— y su
botón de carga no se renderiza. La antigua guía de arranque y la tarjeta de
vencimientos se retiraron con la política del 2026-09-23 (revocada el 2026-10-05) y **no vuelven por
ahora**: la Bandeja no proyecta embarques ni declaraciones, por decisión del dueño.

## La cadena (`/logistica/cadena`)

Primera pantalla del rediseño (fase
G4). Los vehículos en importación **agrupados por la fase donde están
parados**, con las filas ya desplegadas: es lo que reemplaza al `FolderGrid` en
su uso «vehículos por fase». `FolderGrid` **no se borró** — sigue
sirviendo al explorador de archivos, y lo retira G11.

Tres piezas, y cada una contesta algo distinto:

- **La cinta** (`ChainRibbon`) — las **12 fases siempre, con su cero**. Acá el
  cero es información: dice por dónde NO está pasando el flujo.
- **Los encabezados de grupo** (`ChainGroupHeader`) — **no se renderizan sin
  filas**. Es la decisión opuesta a la de la cinta y no es una incoherencia: un
  `0 veh.` encima de nada, con 12 grupos posibles, es ruido. El conteo es el
  **total de la fase**, no el de la página; cuando la página trae menos, se
  dice («14 de 24 veh.»).
- **Las filas** — `Vehículo · En la fase · Documentos · Siguiente`, 20 por
  página con «Cargar 20 más». No proyectan agrupaciones.

### La barra de días se normaliza contra el promedio REAL de la fase

`vehicle_states.stale_after_days` está en NULL en las
12 fases, así que un umbral compararía todo contra el mismo número; el promedio
sale de `logistics_state_durations`, que ya lo calcula. **Una fase sin estadías
cerradas no dibuja barra** — mismo criterio que el panel: cero afirmaría que la
etapa es instantánea, y lo que pasa es que no se sabe.

El cuello de botella se marca con la misma regla que Medición, y por eso el Δ
contra el umbral vive ahora en `lib/phase-bottleneck.ts` y no inline en
`panel/phase-duration-card.tsx`: con dos copias las dos pantallas podían
señalar fases distintas sobre los mismos datos.

### `Avanzar` desde la fila, y `StateChanger` para todo lo demás

Desvío declarado del prototipo, que deja esta columna en solo texto. La celda
`Siguiente` es la acción, con tres finales distintos y ninguno silencioso:
destino disponible → botón (sin modal ni nota); bloqueado → **qué falta**, con
el texto de `computeTransitionBlock` revestido por `nameTransitionBlock` para
nombrar la fase destino (mismas palabras que `DecisionCard`); sin destino →
«Fin de la cadena», que no es lo mismo que estar trabado.

El destino lo elige `lib/next-phase.ts`: la fase de la cadena alcanzable con el
menor `sort_order` mayor al actual. Hace falta una regla porque **el grafo no es
una línea** — «En patio» tiene 6 salidas. Todo lo que no es el camino feliz
—retroceder, saltar, cancelar, dejar una nota— sigue siendo de `StateChanger`,
que se alcanza desde el nombre del vehículo.

⚠ **No hay clave de `has_permission()` para «transicionar de estado»**, y acá no
se inventó una: `change_vehicle_state()` lo gobierna con `allowed_roles`, donde
owner y admin siempre pueden. `canAdvance` espeja esa regla, igual que el
el mismo de la Bandeja, y contra el rol REAL.

### Los estados jubilados aparecen, en un grupo al final

`Fuera de la cadena` junta los vehículos cuyo estado actual es fase logística
pero **no** de la cadena (los tres jubilados: `En tránsito`, `En aduana`,
`Liberado de aduana`). Sin él, un vehículo jubilado no aparecería en ninguna
parte de una pantalla que promete mostrarlos todos, y el total del encabezado
dejaría de cerrar. Su columna `Documentos` muestra «—» (`computeDocumentProgress`
da `0/0` a propósito) y `Siguiente`, su transición real.

Van **al final** aunque su `sort_order` sea 40/50/60 —o sea, en el medio—: por
eso el par de vistas proyecta `state_is_active` además de `state_sort_order`, y
el `ORDER BY` de la lista empieza por ahí.

### El conteo por fase se agrega en SQL, y por qué

`logistics_chain_summary()` (`20260907170000`) devuelve una fila por fase con
`vehicle_count`, `blocked_count` y el `expected/approved` documental.

**El motivo no es rendimiento, es que la alternativa no funcionaba.** El cruce
«requisitos por etapa × documentos por vehículo» se resolvía en la app pidiendo
los documentos con `.in('vehicle_id', <hasta 500 uuids>)`. Medido contra este
stack, el techo está en la **línea de request**: ~8 KiB del buffer de nginx
dentro de Kong, o sea ~220 uuids según el largo del path. 500 uuids son ~18,5 KB
— el tope era **inalcanzable** y el aviso `scanTruncated` que lo acompañaba no
podía dispararse nunca, porque el `414` llegaba primero. Un `.rpc()` viaja por
**POST con los argumentos en el body**: la request pasa a ser de tamaño
constante y el techo deja de estar en el camino.

Tres consecuencias que importan más que la velocidad:

- **La cifra es exacta a cualquier N.** `COVERAGE_SCAN_LIMIT` y `scanTruncated`
  desaparecieron; el panel dejó de tener que avisar de un recorte.
- **El alcance del asesor sale gratis y sin una segunda definición.** El RPC es
  `SECURITY INVOKER` sobre `logistics_vehicles(_scoped)`, así que la MISMA vista
  que recorta las filas recorta los conteos. Con `SECURITY DEFINER` pasaría lo
  contrario: `logistics_vehicles_scoped` avisa en su propio `COMMENT` que leída
  sin la identidad del llamante degenera en «todo vehículo con lead vivo». Y es
  la regla del repo: DEFINER nunca para devolver un conjunto que el llamante no
  nombró.
- **El predicado de filtros existe ahora en los dos lados.** Es el costo real, y
  la red no es un comentario: `pnpm verify:chain-scale` compara el conteo por
  fase del RPC contra el `count: 'exact'` + `limit(0)` de PostgREST en varias
  combinaciones de filtros, fabricando 1.500 vehículos en una sola fase y
  borrándolos después.

⚠ **Asimetría fila↔documento, sin arreglar a propósito.** La fila la recorta
`logistics_vehicles_scoped` (`created_by = auth.uid()` **o** lead accesible); el
documento lo recorta la RLS de `vehicle_documents`, o sea
`can_access_vehicle_logistics()`, que **no tiene la rama `created_by`**. Un
vehículo en esa diferencia entraría en las filas del asesor y no en sus
documentos, y contaría 0 aprobados sin decirlo. Hoy es inalcanzable (el layout
no deja entrar a ningún asesor) y unificar los dos conjuntos es una decisión de
proyecto, no un parche en una pantalla; el script lo **mide** y falla si crece.

**El vacío sin filas distingue «sin nada en la cadena» de «el filtro no dejó
nada».** `data.groups.length === 0` solía decir siempre "Ajustá los filtros, o
esperá a que haya movimiento" — cierto en los dos casos, útil en ninguno. Ahora
se pide `getLogisticsNavBadges().chain` (gratis: `cache()`, ya la pidió el
layout) sólo en esa rama: `chain === 0` es «la cadena entera está vacía» (mismo
copy que `InboxEmptyState` de la Bandeja); `chain > 0` es «hay vehículos, pero
no bajo este filtro».

## El tablero de operaciones — retirado en G11

`OperationsBoard` era un kanban de 12 columnas con drag & drop nativo HTML5,
espejo optimista y paginación por columna vía `/api/logistica/board-column`.
**Ya no existe**, y con él se fueron `queries/operations-board.ts`,
`queries/board-column.client.ts`, `lib/board-pagination.ts`, el route handler,
`LogisticsViewSwitch`, `LogisticsGroupBySwitch`, `LogisticaSubNav`, el drawer
operativo y las tres rutas `/logistica/fase/**`.

**Qué reemplazó a cada cosa que sabía hacer**:

| Necesidad                                         | Reemplazo                                                               |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| Ver qué está trabado, por fase                    | **La cadena**: el mismo agrupado, pero con las filas ya desplegadas     |
| Avanzar **un** vehículo a la fase siguiente       | Botón `Avanzar` de la Bandeja y de La cadena — sin modal ni prompt      |
| Avanzar **varios** desde mantenimiento directo    | Checkboxes + `BulkStateChangeModal` en la ruta directa correspondiente  |
| Avanzar a una fase **arbitraria** (saltar/volver) | `StateChanger`, conservado en la cabecera de `/logistica/vehiculo/[id]` |
| Ver agrupaciones dentro de una fase               | Retirado de la UI; La cadena trabaja únicamente a nivel de vehículo     |

**Se fue última a propósito**: era la única superficie que permitía cambiar de
estado a mano sobre muchos vehículos, y no se tocó hasta que G6 y G7
demostraron sus dos reemplazos.

**Tres cosas suyas sobrevivieron, y no por casualidad**:

- `getBoardTransitionContext` — el grafo de transiciones + los requisitos
  bloqueantes. Nunca fue del tablero: lo usan La cadena y el preview de lote.
  Vive en `queries/transition-context.ts` desde G11.
- `lib/board-phases.ts` (`isBoardPhaseState`) — el predicado de «¿es una de las
  12?». Nueve consumidores, ninguno de kanban. El "board" del nombre es deuda.
- `computeTransitionBlock` (`lib/state-transition.ts`) — nació duplicado dentro
  del tablero y hoy lo comparten la cadena, la bandeja y el lote.

**Lo que se perdió y está declarado**: el drag & drop no tiene reemplazo como
gesto, y no lo tendrá — el prototipo no lo dibuja en ninguna pantalla. El
`p_note` de `change_vehicle_state()` (el único texto libre del historial) se
sigue pudiendo escribir desde `StateChanger`, no desde `Avanzar`.

## Componentes compartidos entre embarques y nacionalización

Una declaración aduanera (`customs_declarations`) y un embarque
(`shipments`) son estructuralmente casi idénticos: un grupo N:M de vehículos
con soft-removal (`shipment_vehicles`/`customs_declaration_vehicles`, mismo
índice único parcial "activo en una sola entidad a la vez"), sobre el que se
hacen las mismas tres operaciones masivas. Al construir la UI de
nacionalización se evaluó honestamente el solapamiento contra copiar
`shipment-drawer/` (después `shipment-page/`; desde el paso de Embarques, `shipment-group/`) y renombrar, y se decidió **extraer lo genuinamente
idéntico, no todo**:

**Extraído a `components/shared/` (mecánica 100% idéntica, cero diferencia de
comportamiento):**

- **`EntityVehiclesPanel`** — lista de vehículos consolidados + asignar/quitar
  vía `VehicleCombobox`. Recibe `EntityVehicleRow[]` (forma común, con
  `entityVehicleId` en vez de `shipmentVehicleId`/`declarationVehicleId`
  hardcodeado) y le entrega a cada feature los puntos donde sí difieren:
  textos de confirmación/toast (género y sustantivo — "del embarque" vs. "de
  la declaración"), el fetcher de ids excluidos propio de cada entidad, y la
  barra de operaciones masivas (`toolbar`, contenido de cada feature).
- **`BulkStateChangeModal`** — cambio de fase en lote de 3 pasos
  (preview → elegir elegibles → aplicar y reportar). Recibe `onPreview`/
  `onApply` ya resueltos por la feature (`previewShipmentTransition`/
  `previewCustomsTransition`, que a su vez comparten
  `lib/state-transition.ts` → `computeTransitionBlock`). El componente no
  sabe de qué entidad viene `vehicles`.
- **`CommonDocumentModal`** + `queries/common-document-upload.client.ts`
  (`uploadCommonDocument`) — sube un archivo una vez y crea N filas de
  `vehicle_documents`. Lo único que cambia entre features es el prefijo de
  ruta de Storage (`shipments/{id}/...` vs. `customs/{id}/...`, ninguno de
  los dos con significado para la RLS — ver "Documento común" más abajo);
  `shipment-documents.client.ts`/`customs-documents.client.ts` quedaron como
  envoltorios delgados de una línea sobre la función compartida.
  Con un tipo que vence, el modal pide «Vence el» / «Emitido el» (punto 6 de «Progreso
  documental: una regla, un medidor») y `uploadCommonDocument` recibe `expiry` y lo escribe igual en las N filas.

`shipment-drawer/` se refactorizó para usar los tres — **no quedó con la
copia vieja**: `vehiculos-tab.tsx` ahora es un `EntityVehiclesPanel` con la
barra de embarques como `toolbar`, y `bulk-state-change-modal.tsx`/
`common-document-modal.tsx` propios se borraron.

**Deliberadamente NO extraído (duplicado con justificación):**

- **Prorratear flete (`shipment-group/prorate-freight-modal.tsx`) vs.
  cargar tributos (`customs-drawer/allocate-expense-modal.tsx`)**. Mismo
  esqueleto visual (lista de vehículos + monto editable + suma vs. total),
  pero el **default de reparto difiere a propósito** y es la parte que
  importa: un flete se reparte razonablemente en partes iguales
  (`splitEqually` + botón "Repartir equitativamente"), pero GA/IVA/ICE se
  calculan por vehículo según CIF, cilindrada y antigüedad — repartir en
  partes iguales ahí es el default **incorrecto**. `AllocateExpenseModal` no
  tiene ese botón; carga individual por vehículo es el único modo. Fusionar
  ambos modales en uno parametrizado (`showEqualSplitButton?: boolean`)
  técnicamente funciona, pero esconde justo la decisión de negocio que este
  prompt pide dejar visible — dos componentes de 200 líneas con un `if`
  jamás compartido es más honesto que un flag.
- **Resumen (`resumen-tab.tsx` de cada drawer) y alta/edición
  (`shipment-form-modal.tsx`/`customs-form-modal.tsx`)**. Campos totalmente
  distintos (referencia/naviera/puertos/ETD/ETA vs.
  DUI/aforo/aceptación/plazo de pago/despachante/recinto): no hay mecánica
  compartida más allá del patrón visual `Row`+badge+botón "Editar", que ya
  es lo bastante chico (~30 líneas) como para que extraerlo sea más
  indirección que ahorro.
- **Los campos de fecha de ambos modales usan `DateTimePicker mode="date"`**
  (`@/components/ui/date-time-picker`), no `<input type="date">` — el
  componente ganó un modo no controlado (`name` + `defaultValue`, emite un
  `<input type="hidden">` sincronizado, mismo patrón que `SegmentedControl`)
  justo para poder vivir dentro de un `<form action={submit}>` leído con
  `new FormData(form)` sin cambiar las actions. `accepted_at`/`tax_due_date`
  (columnas `date`) siembran el picker con `parseDateOnly(...)` directo. Los
  3 de `shipment-form-modal.tsx` (`departure_at`/`eta`/`arrived_at`, columnas
  **timestamptz** ancladas a medianoche Bolivia desde el commit que fija
  `parseShipmentFields`) siembran con `parseDateOnly(boliviaDateKey(iso))` —
  `boliviaDateKey()` primero, para leer el día en zona Bolivia y no el día
  UTC crudo del ISO guardado. Serializar siempre con `serializeDateOnly`
  (nunca `.toISOString().slice(0,10)`): las actions siguen esperando el
  mismo string `"YYYY-MM-DD"` de siempre, cero cambios ahí.
- El campo "Fecha"/"Fecha de pago" de `allocate-expense-modal.tsx` y
  `prorate-freight-modal.tsx` es el mismo `DateTimePicker`, pero en modo
  **controlado** (`value`/`onChange` sobre un `Date | null` en `useState`):
  estos dos modales ya llaman a la server action como función directa
  (`allocateCustomsExpense`/`registerCustomsTaxPayment`/
  `prorateShipmentFreight`), no leen `FormData`, así que no necesitan el
  modo no controlado — el `submit()` de cada uno convierte con
  `serializeDateOnly` recién al armar `fields.expenseDate`.

## Embarques

> **Una vista sobre el transporte, no una entidad** (paso de Embarques de
> `docs/auditoria-coherencia.md`, H4–H7, 2026-10-05; `docs/DECISIONES.md`, «El paso de
> Embarques»). Desde el 2026-10-05 la ruta tiene entrada en el menú (revocación de la política del
> 2026-09-23; ver «Se revocó la política de visibilidad» arriba).

**Un embarque es el grupo de vehículos USA con la misma referencia de embarque**
(`vehicle_transport.booking_reference`, agrupada sin distinguir mayúsculas ni espacios:
`lower(btrim(…))`, en SQL y en `lib/shipment-groups#shipmentGroupKey`). No hay fila propia:
un embarque nace cuando un vehículo recibe la referencia y desaparece cuando ninguno la
tiene. Es la decisión del dueño (#1 de «Las tres respuestas del dueño…»): una sola fuente de
naviera, puertos y fechas —el transporte de cada vehículo—, como `/china/contenedores` (C4) y
`/repuestos/contenedores` (B8). **La clave es la referencia y no el contenedor**: producción no
tiene contenedores USA (A3 los dejó vacíos al copiar el embarque) y un número de contenedor se
reusa en cada viaje (C4); un booking / BL nombra un viaje. El contenedor se ve por vehículo,
dentro del grupo.

**`shipments` y `shipment_vehicles` quedaron congeladas** (`20261005140000`): sin `INSERT`,
`UPDATE`, `DELETE` ni `TRUNCATE` para `authenticated` ni `service_role`, sin sus seis políticas
de escritura, y con los datos intactos. Sólo se las **lee** para llevar un enlace viejo
(`/logistica/embarques/<id>`, el 308 de `/logistica/fase/…/embarque/<id>`, `?open=<id>`) al
grupo de la referencia de ese embarque (`legacyShipmentHref`), o a la hoja si no tiene. A3 copió
`shipments.reference` a `booking_reference` al desplegar, así que el embarque de antes y el grupo
de ahora se encuentran por la referencia. Lo que todavía las lee sin pasar por acá (la papelera,
la alerta `shipment_eta_due`, los filtros `?embarque=`) está anotado en H11/H12 de la auditoría.

### La hoja (`/logistica/embarques`)

Gemela de `/china/contenedores`: `vehicle_shipment_groups` (RPC `INVOKER`, la RLS de
`vehicle_transport` y `vehicles` manda) devuelve una fila por referencia, **paginada por grupo**,
con los vehículos de las fases que se miran; una segunda lectura acotada a esas referencias trae
el transporte de cada vehículo para nombrar navieras y puertos (`getShipmentGroupsData`). Por
defecto se ven los embarques con algún vehículo en una fase **no final**; `?terminados=1` los
devuelve y `?fase=` mira una fase puntual (`FilterShell`, estado en la URL). «Nuevo embarque»
pide la referencia y el primer vehículo: es la misma escritura que «Agregar vehículo».

### La página de un embarque (`/logistica/embarques/grupo?ref=…`)

La referencia va como parámetro y no como segmento (un BL puede llevar `/`). Si quien mira no ve
ningún vehículo con esa referencia, vuelve a la hoja. «En curso» = fase no final: son los que
«Editar transporte» escribe y «Marcar llegó» mueve; un vehículo terminado se ve pero no se toca
desde el grupo (una referencia se puede reusar o corregir, y reescribir un viaje ya entregado
cambiaría su historia, el mismo criterio que C4).

| Operación         | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agregar / sacar   | `setVehicleShipmentReference`: escribe o vacía **sólo** la referencia (H4). Lo gobierna el trigger de H9 (`trg_vehicle_transport_container_window`: en una fase sin «Se puede asignar contenedor» no se pone, no se cambia ni se vacía) y lo protege el de H2. El buscador ofrece sólo fases con la marca encendida, activas y no finales. Si el vehículo está en otro embarque, la pantalla avisa «pasa de X a Y» antes.                                                                                                                                                                                                                                                                          |
| Editar transporte | `set_vehicle_shipment_transport` (gemela de `set_china_container_transport`): naviera, puertos, salida y llegada estimada de **todos** los vehículos en curso, todo o nada (H5). El modal ofrece la oferta del flujo USA (`flow_transport_options('usa')`, H7). Rechaza el cambio entero si un vehículo en curso está en una fase sin la marca (H9) o si vacía lo que la fase de alguno pide (H2, por los triggers de `vehicle_transport`); `PT409` si el grupo cambió; quien edita tiene que ver todos los vehículos en curso. Una fila de auditoría `vehicle_shipment_transport_updated` por vehículo. La referencia (es la clave) y el contenedor (es de cada vehículo) no se editan por grupo. |
| Marcar llegó      | `applyShipmentGroupArrival`: el lote de fase con sólo las fases a las que el grafo (`vehicle_state_transitions`) deja ir desde las de los vehículos en curso (la unión, `offeredTargetStates`), por `change_vehicle_state()` vehículo por vehículo (H6). La nota por defecto es «Llegó en el embarque X, <fecha>».                                                                                                                                                                                                                                                                                                                                                                                 |
| Prorratear flete  | `prorateShipmentGroupFreight`: N filas en `vehicle_expenses`, firmadas «Prorrateo de flete del embarque <ref> (…)» —el mismo formato de antes, así que los prorrateos viejos se siguen reconociendo por la referencia—. Relee que cada vehículo siga en el grupo.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Documento común   | 1 objeto en Storage bajo `shipments/ref/<referencia saneada>/…` + N filas en `vehicle_documents` (la política de logística de `vehicle-files` cubre todo lo que no empieza con `parts/` ni `china/`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Avanzar en lote   | `BulkStateChangeModal` con las fases de la cadena, sobre la selección o todo el grupo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

La columna **Nota** la calcula `getShipmentGroupReadiness` sobre `getEntityVehiclesReadiness`
(el mismo evaluador que La cadena), más el flete del embarque. La traba de H9 se **anticipa** en
la página (`lockedGroupVehicles` / `groupLockNotice` sobre la marca de cada fase): «Editar
transporte» queda deshabilitado nombrando los vehículos; quien decide es la base.

**Documento común, lo que sigue valiendo.** El borrado de documentos es **suave** y el objeto de
Storage nunca se borra (`20260801120001`): el botón «Eliminar» de una ficha borra la fila **de
ese vehículo**, no el documento del embarque; no hay borrado masivo.

### Cambio de fase en lote

Opera sobre **la selección**, no sobre "todos los activos". `useEntitySelection`
(en `shared/`, entidad-agnóstico, lo hereda Declaraciones) mantiene el `Set` de
ids y **deriva la selección efectiva intersectando con las filas actuales**: sin
eso, un vehículo sacado del embarque seguiría contando en «3 seleccionados» sin
fila que lo muestre, y lo mismo pasaría tras un `router.refresh()`. El pie no se
renderiza con selección vacía, y se limpia tras un avance exitoso.

Si los seleccionados comparten el mismo `nextBoardPhase`, el pie nombra el
destino (`Avanzar los 2 a «Arribado a puerto Chile»`) y el modal salta directo
al preview con esa fase ya elegida. Si difieren, el pie dice `Avanzar los N` y
el modal pide el destino: prometer una fase que vale para la mitad sería peor
que preguntarla.

Flujo de 3 pasos, nunca ejecuta parcialmente sin avisar:

1. **Preview** (`previewShipmentGroupTransition`, sin mutar nada): para cada
   vehículo, `computeTransitionBlock` (compartido con La cadena, ver
   `lib/state-transition.ts`) dice si puede pasar a la fase elegida y por
   qué no si no puede. La fase de origen se **relee de la BD**, no se toma del
   insumo del cliente, que puede tener minutos.
2. El usuario ve cuántos pueden avanzar y cuántos no (con motivo por
   vehículo) y decide: avanzar solo con los elegibles, o cancelar.
3. **Apply** (`applyShipmentGroupTransition`): una nota opcional para todo el
   lote (`usePrompt`, una sola vez; «Mover sin nota» la omite y «Cancelar» no
   mueve nada), y una llamada a `change_vehicle_state()`
   por vehículo elegible — el rechazo del servidor sigue siendo la fuente de
   verdad aunque el preview haya dicho que sí (pudo cambiar algo entre
   medio). El resultado se reporta vehículo por vehículo, nunca un "listo"
   genérico.

**El lote es parcial a propósito, y la pantalla lo dice antes de confirmar.**
No hay transacción: `change_vehicle_state()` se llama una vez por vehículo, así
que "o todos o ninguno" sería una promesa que el servidor no puede sostener. Lo
que sí se puede es anticiparla, y se hace dos veces — en la columna «Nota» de
cada fila mientras se selecciona, y en el preview («2 pueden avanzar, 2 no» +
«Los 2 bloqueados no se tocan: se quedan en su fase, con lo que les falta»).

⚠ **Los requisitos `is_blocking = false` no pueden rechazar a nadie en el lote.**
Tanto el preview como `getShipmentGroupReadiness` filtran
`.eq('is_blocking', true)`, así que los 5 requisitos que sembró G3 —todos no
bloqueantes— cuentan para el medidor documental y para nada más. Es la
asimetría de fondo: bloqueante es precondición para **entrar** a una
fase, esperado es checklist de las **ya alcanzadas**.

**Dos pestañas sobre el mismo vehículo.** `change_vehicle_state()` no tiene
token de concurrencia optimista: valida contra el estado que encuentra, no
contra el que el llamante creía. Si otra pestaña ya lo movió, el segundo intento
falla con «Transición no permitida entre esos estados» —cierto pero
indescifrable— o, cuando la arista inversa existe en el grafo (que no es una
línea: «En patio» tiene 6 salidas), **acepta y lo mueve hacia atrás en
silencio**. Por eso `applyShipmentGroupTransition` arrastra el `fromStateId` que vio
el preview y lo reverifica contra la BD antes de llamar al RPC:
`Otro usuario ya lo movió a «X». No se tocó.` Es una comprobación de UI, no un
candado —entre el `select` y el `rpc` sigue habiendo una ventana—, y cierra el
caso real, que es una persona con dos pestañas.

Las fases ofrecidas como destino son las mismas `getBoardPhaseStates()` del
la cadena logística — un embarque solo tiene sentido moviendo
vehículos a través de esas fases, no de las de venta.

Las fases ofrecidas en «Avanzar en lote» son las de la cadena logística
(`getBoardPhaseStates()`); las de «Marcar llegó», las activas a las que el grafo deja ir.

### Permisos

La sección entra por la clave `logistics.section.read` (H11; ver «La sección se abre por clave»):
con ella sola, la hoja y la página del grupo se ven en lectura, con los vehículos del alcance. En la
página, agregar, sacar, editar el transporte, «Marcar llegó» y el lote piden `logistics.transport.write`
(`canWriteTransport`); el prorrateo, `logistics.expense.write`; el documento común,
`logistics.document.write`. La base vuelve a decidir cada cosa (RLS de `vehicle_transport`, que pide
además el vehículo al alcance; la RPC; `change_vehicle_state`). `logistics.shipment.write` **se retiró
del catálogo** con H11: desde que las tablas se congelaron no controlaba nada.

## Declaraciones (nacionalización)

> **Ruta directa de mantenimiento.** Se conserva para corregir o eliminar
> registros históricos; queda fuera de la navegación y de cualquier resumen,
> alerta, filtro o referencia visual del resto de la app.

`src/app/(logistica)/logistica/declaraciones/page.tsx` →
`getCustomsDeclarationsListData` → `CustomsTable` (cliente por la selección de
borrado, 5 columnas), y `declaraciones/[id]/page.tsx` → `CustomsDetailClient`, sobre
`components/shared/` — mismo esqueleto que la página de embarque de G7.

✅ **`?open=` es un 308, y el drawer ya no existe (G11).** Todos sus antiguos
productores externos (`Dashboard`, Medición, ficha del vehículo y Bandeja) se
retiraron en la política de visibilidad de 2026-09-23 (revocada el 2026-10-05; Dashboard,
Medición y Bandeja siguen sin proyectarlas, por ahora). El redirect permanece
solo para URLs históricas; `CustomsDrawer`, `CustomsOpenDrawer` y
`queries/customs-detail.client.ts` siguen eliminados.

El redirect arregla de paso un bug del puente que se llevó por delante:
`CustomsOpenDrawer` resolvía el id contra `page.items` —la primera página— así
que un `?open=` de una DUI más allá de la fila 20 no abría nada, en silencio.

**Por qué es una pantalla propia y no una vista filtrada por fase.** El diseño
original describía el "panel de
nacionalización" como una vista filtrada del tablero de operaciones (fases
"En nacionalización"/"RUAT en trámite"). Esa idea seguía siendo válida para
_ver en qué fase está cada vehículo_, pero acá se pide otra cosa: gestionar
`customs_declarations` como entidad propia (número de DUI, canal de aforo,
plazo de pago, despachante), que **no es un estado de `vehicle_states`** — es
un dato estructurado sobre un grupo de vehículos, igual que un embarque.
**La cadena** (`/logistica/cadena`) sigue siendo el lugar para ver _en qué
fase_ está un vehículo; `/logistica/declaraciones` es donde se opera la DUI en
sí. No se construyó una segunda vista por fase — se reusaron los componentes
compartidos, que es la parte del diseño original que sí seguía aplicando.

**El vacío de la lista, mismo criterio que Embarques.** `actionCounts`
(sin filtrar) y `catalogs.contactCompanies` ya se piden en cada render;
`DeclaracionesEmptyState` los reusa para saber si hubo alguna vez una
declaración, sin agregar ninguna query. Declaraciones no usa puertos —el único
prerequisito que puede faltar son navieras/despachantes, que comparten
`contact_companies` con Embarques.

### Atada a las fases y a los requisitos (paso de Nacionalización, H8 y H13)

Desde `20261005160000` (`docs/DECISIONES.md`, «El paso de Nacionalización») la declaración sigue
siendo una entidad, pero:

- **La ventana.** Cada fase de USA tiene «Se puede meter o sacar de una declaración»
  (`vehicle_states.allows_customs_declaration`, nace encendida; se marca en el inspector de
  `/configuracion/flujos`). Fuera de ella la base rechaza (`23514`) meter, sacar, pasar a otra
  declaración y **borrar la declaración** que ampara al vehículo. El buscador del panel de vehículos
  (`searchCustomsDeclarationVehicles`) ofrece sólo fases encendidas, activas y no finales. El
  número, el aforo y los demás datos de la DUI se editan en cualquier fase.
- **Las dos claves de dato.** «Tiene DUI» (`customs.dui`: activo en una declaración con número) y
  «Tributos pagados» (`customs.taxes_paid`: su DUI pagada ENTERA, el `status` de
  `logistics_customs_tax_status`) se piden en cualquier fase desde «Qué pide para entrar». Las evalúa
  el mismo motor: la RPC de cambio de fase, «fuera de regla» (H3) y la ficha
  (`vehicle_customs_facts`, en `queries/vehicle-field-facts.ts`). Para quien no ve la logística del
  vehículo dan siempre «no cumplida»: la RPC no es un oráculo.
- **La permanencia.** Estando en una fase que las pide no se vacía el número, no se saca el
  vehículo, no se anula ni se recategoriza el pago, no se suma a la DUI un vehículo sin pagar, no se
  borra la declaración y no se desmarca la categoría de tributos (`23514`, nombrando el vehículo y
  la fase). Las acciones devuelven el mensaje tal cual.
- **La hoja** (`customs_declaration_list`, `INVOKER`) va en apartados: primero las que tienen algún
  vehículo en curso en una fase encendida, después las demás en curso (o sin vehículos), y las
  terminadas (todos sus vehículos en fases finales) sólo con `?terminadas=1`.
- **H13.** Qué categoría son los tributos y con qué tipo se archiva el comprobante lo dice la marca
  «Se usa como» de cada catálogo (`purpose_key`; vocabulario en
  `configuracion/lib/catalog-purpose.ts`), no un id fijo. La base lee la categoría en un solo lugar,
  `_customs_tax_category_id()`.

### La tabla

Seis columnas —`Declaración` (con el recinto de sub-línea) · `Despachante` ·
`Aforo` · `Vehículos` · `Plazo de tributos` · `Siguiente`— y **una acción
contextual por fila**, que decide `customsRowAction()` en
`lib/tax-payment.ts`, en este orden de precedencia:

| Estado de la fila             | Acción           | Variante     | Permiso            |
| ----------------------------- | ---------------- | ------------ | ------------------ |
| sin `dui_number`              | `Cargar número`  | secundaria   | `canWriteCustoms`  |
| tributos `pagado`             | `Cerrar DUI`     | secundaria   | `canWriteCustoms`  |
| plazo vencido o venciendo hoy | `Registrar pago` | **primaria** | `canWriteExpenses` |
| el resto                      | `Ver plazos`     | secundaria   | ninguno            |

Sin el permiso que la acción pide, la celda queda **vacía** y la tabla se
mantiene. `Ver plazos` sobrevive siempre porque es navegación, no una
escritura. Las cuatro son enlaces al detalle; el verbo lo cumple la tarjeta
`Siguiente acción` de esa página, igual que en embarques.

El aforo se dibuja con `lib/aforo.ts` (`badge badge-pine|badge-copper|
badge-rust`, o `badge` pelado sin canal) y **no** con el `AFORO_STYLE`
copiado que tenía el bug de contraste.

**El orden es fijo**: el apartado (H8, arriba), y dentro de él `tax_due_date ASC NULLS LAST, id`. El desempate por
`id` no es decorativo — sin un ORDER BY total, dos filas empatadas alternan
de página y el «Ver 20 más» duplica o saltea. Nota: el prototipo dibuja
la DUI pagada quinta, pero su propio subtítulo dice «ordenadas por el plazo de
tributos» y esa DUI tiene el plazo más antiguo de las seis; **gana la regla
escrita**, así que acá sale primera.

El plazo se redacta con `taxDueLabel()`, que comparte con el detalle los
umbrales de `TaxDueBadge` (rojo si vencido o vence mañana, aviso hasta 3 días,
gris después) y agrega una sub-línea para los casos que el prototipo no
dibuja: `Parcial: 2 de 3 pagados`, `Falta el comprobante en N de M`,
`Sin vehículos amparados`.

### Alta, edición y asignación

`CustomsDeclarationFormModal` con los campos reales de la tabla (DUI, canal
de aforo, fecha de aceptación, plazo de pago, despachante vía combobox sobre
`contact_companies` — mismo catálogo que navieras en embarques, sin filtrar
por categoría —, recinto como texto libre porque no hay catálogo de
recintos). Asignar vehículos vía `EntityVehiclesPanel` (compartido) +
`VehicleCombobox` con `excludeIds` (`fetchActiveCustomsVehicleIds`).

**Hasta qué punto se puede tocar la composición de vehículos — decisión de
esta sesión, no estaba en el modelo de datos**: solo mientras
`aforo_channel IS NULL`. Una vez que la Aduana asignó canal, la DUI ya quedó
presentada ante la Aduana con una composición de vehículos específica;
cambiarla después es un trámite de rectificación real, no una edición
dentro de la app. Es el mismo criterio de fondo que embarques (atado a un
hito real del proceso), pero `customs_declarations` no tiene columna
`status` como `shipments` — el hito disponible es el aforo, así que la regla
vive en `addVehicleToCustomsDeclaration`/`removeVehicleFromCustomsDeclaration`
(`actions/customs-actions.ts`) y se refleja en la UI vía
`VehiculosTab.canManageVehicles` (`customs-drawer/vehiculos-tab.tsx`).

### Desde la ficha del vehículo (`/logistica/vehiculo/[id]`)

La declaración se gestiona desde la ficha como el transporte (`VehicleCustomsCard`, la página la monta
por el slot `customsCard` de `VehicleLogisticsDetail`; `getVehicleCustomsCard` la alimenta). Una DUI
ampara varios vehículos, así que desde acá se puede **crear una que ya incluya éste**, **sumarlo a una
abierta**, **editar sus datos** y **sacarlo**. Borrar la declaración entera sigue sólo en
`/logistica/declaraciones/[id]`. Reusa `CustomsDeclarationFormModal` (con `title` y `notice`) y las
actions de `customs-actions.ts`; la fila «Declaración de aduana» de «Pertenece a» sigue como enlace.

| Caso                                                                                | Qué pasa                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sin `logistics.customs.write`                                                       | La tarjeta es de sólo lectura: ningún botón, ningún aviso de traba.                                                                                                                                                                                                                                                  |
| Fase con `allows_customs_declaration` apagada                                       | No se ofrece crear, sumar ni sacar, y la tarjeta dice por qué nombrando la fase (`customsWindowHint`, gemela de `containerWindowHint`). Los datos de la DUI se editan igual.                                                                                                                                         |
| DUI con canal de aforo                                                              | Se editan sus datos; no se suma ni se saca (`CUSTOMS_AFORO_LOCK_HINT`). Las abiertas son las únicas que ofrece «Sumar».                                                                                                                                                                                              |
| Editar                                                                              | El formulario avisa a cuántos vehículos alcanza el cambio (`customsEditNotice`). La política de editar pide ver **todos** los vehículos de la DUI (`customs_declaration_in_full_scope`): sin eso `canEdit` es falso, no se ofrece, y `updateCustomsDeclaration` ya no dice «ok» si el `UPDATE` no tocó ninguna fila. |
| Número de DUI repetido / vehículo ya en otra DUI activa                             | `23505`, con su mensaje.                                                                                                                                                                                                                                                                                             |
| Sacarlo lo deja sin «Tiene DUI» (o sin «Tributos pagados») en una fase que lo exige | `23514` de la permanencia (H2); el mensaje de la base llega entero (`toastError` alarga el aviso según el largo).                                                                                                                                                                                                    |

**«Crear con este vehículo» es todo o nada**: `create_customs_declaration_with_vehicle`
(`20261007110000`, `SECURITY INVOKER`) inserta la declaración y su vínculo en una transacción, así que un
rechazo del trigger de la ventana revierte también la declaración y no queda una DUI vacía huérfana.
INVOKER a propósito: la RLS y los triggers siguen mandando, y no hay `RETURNING` porque quien sólo
escribe declaraciones no ve la fila hasta que tiene un vehículo suyo (el id se genera antes y se
devuelve). Traduce los dos únicos (`customs_declarations_dui_number_uq`,
`customs_declaration_vehicles_active_vehicle_uq`) a un `23505` con mensaje propio.

**La ficha refleja el cambio al toque**: las actions revalidan, además de `/logistica/declaraciones`, la
ficha del vehículo y la USA (`revalidateVehiclePages`: las dos del vehículo tocado; todas las instancias
de la ruta dinámica al editar la DUI, porque alcanza a todos sus vehículos) y el cliente hace
`router.refresh()`.

### Operaciones masivas

**Registrar pago / Cargar gasto (`customs-page/allocate-expense-modal.tsx`)**:
un solo modal con dos modos. Genera N filas de `vehicle_expenses`, monto
**individual por vehículo**, sin reparto equitativo por defecto — ver la
justificación completa en "Componentes compartidos", arriba. Precarga el
proveedor con el despachante de la declaración si tiene uno asignado (sigue
editable: el pago de tributos en sí a veces va directo a la Aduana). Valida
que la suma cuadre con el total antes de permitir confirmar, cliente y
servidor.

En modo `tributos` la categoría queda fijada en la marcada «Se usa como»
Tributos aduaneros (H13) y se puede adjuntar el comprobante — ver "El pago de
tributos" abajo. Sin ninguna categoría marcada el modal lo dice y no deja
guardar; sin tipo de documento marcado, el comprobante queda en cada gasto
(`receipt_storage_path`) sin la copia documental.

### El pago de tributos, y por qué no hay columna de pago

`customs_declarations` **no tiene** columna de pago, a propósito: los
tributos se calculan **por vehículo**
(GA, IVA e ICE según CIF, cilindrada y antigüedad), así que un total por DUI
es una **suma derivada**. Guardarlo lo duplicaría y lo dejaría
desincronizado en cuanto cambie la lista de vehículos amparados. Es lo que el
`COMMENT` de la tabla venía diciendo: «los tributos y honorarios del
despachante en `vehicle_expenses`».

| Dato        | Dónde vive                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Monto       | `vehicle_expenses.amount`, la categoría marcada «Se usa como» Tributos aduaneros (H13; hoy `e2000000-…-011`)                               |
| Fecha       | `vehicle_expenses.expense_date`                                                                                                            |
| Comprobante | `vehicle_documents` del tipo marcado «Se usa como» comprobante de tributos (H13; hoy `e1000000-…-010`), requisito **esperado** de la `023` |

**La condición de «pagada» vive en UN solo lugar**, y ese lugar es SQL: el
`case` de `logistics_customs_tax_status()`
(`20260908100000_customs_tax_status.sql`).

> Una DUI cuenta como **pagada** cuando **cada uno** de sus vehículos activos
> visibles tiene al menos un `vehicle_expenses` vivo (`deleted_at IS NULL`) de
> esa categoría. La fecha es la **máxima** `expense_date` de esos gastos: el
> día en que el último vehículo quedó cubierto.

Está en SQL por dos razones, y la segunda es la que obliga: **escala** (en
TypeScript sería un `.in()` de seguimiento sin cota, un 414) y **una
sola definición** — la tabla, el detalle y el badge de la sidebar leen
`status`; ninguno lo recalcula. Por eso el badge no puede decir «3 vencidas»
mientras una de esas tres filas muestra `Pagado el 12 jul`. El TypeScript solo
mapea `status` a copy, en `lib/tax-payment.ts`.

Los tres bordes, resueltos en el `case` y no en la UI:

- **Cobertura parcial** (2 de 3) → `parcial`, **nunca** `pagado`: la DUI sigue
  expuesta a mora y la fila sigue ofreciendo `Registrar pago`.
- **DUI sin vehículos** → `sin-vehiculos`, nunca `pagado`. El guard
  (`active_vehicles > 0`) es explícito porque un «para todo» sobre el conjunto
  vacío es verdadero por vacuidad: sin él una DUI vacía se pintaría pagada y
  **saldría del conteo de vencidas en silencio**.
- **Monto sin comprobante** → pagada igual (lo que mueve el plazo es la plata,
  y es el único de los dos que tiene fecha y monto); la falta se dice en la
  sub-línea. **Comprobante sin monto** → NO pagada: `vehicle_documents` no
  tiene ni monto ni fecha de pago.

Dos pagos sobre el mismo vehículo se agrupan primero por vehículo: cuentan una
vez para la cobertura, suman monto, y la fecha es la mayor.

`SECURITY INVOKER` no es decorativo: la RLS de `customs_declaration_vehicles`
y la de `vehicle_expenses` recortan solas, así que un asesor con alcance
parcial ve **su** denominador y **su** monto, con la misma definición que
recorta las filas — el monto nunca delata vehículos que no le tocan.
Consecuencia declarada: con visibilidad parcial «pagado» significa «lo tuyo
está pagado». Hoy es inalcanzable, el layout no deja entrar asesores.

**El camino de escritura** (`registerCustomsTaxPayment`, en
`actions/customs-actions.ts`): el `File` vive en el estado del modal hasta
confirmar (capa 1 de las cuatro de `CLAUDE.md`: cancelar no deja nada en el
bucket); al confirmar el browser sube **solo el objeto**
(`uploadCustomsTaxReceipt`, porque el `bodySizeLimit` de las server actions es
2 MB) y la action escribe las dos tablas en orden —documentos, después
gastos— y borra los documentos recién creados si los gastos fallan,
devolviendo el `path` para que el cliente saque el objeto (capa 2). No hay
transacción entre las dos tablas: la única garantía posible es no dejar el
comprobante cargado sin la plata que lo respalda.

El vínculo **canónico** del comprobante es
`vehicle_expenses.receipt_storage_path`; la fila paralela de
`vehicle_documents` sirve para que el mismo archivo aparezca también en el
checklist documental. Desde que Configuración puede borrar tipos documentales
huérfanos, el tipo fijo `e1000000-…-010` puede no existir: en ese único caso la
action omite esas copias documentales y registra igualmente los gastos con su
`receipt_storage_path`. Así el pago y su respaldo no dependen de resucitar un
tipo que el usuario decidió quitar. Cualquier otro error al insertar el
documento sigue abortando y devuelve el objeto para rollback.

**Dos permisos, no uno**: el gasto pide `logistics.expense.write` y el
comprobante `logistics.document.write`. Sin el segundo el campo de archivo no
se ofrece y el pago se registra igual.

La red es **`pnpm verify:customs-tax`** (`scripts/verify-customs-tax.ts`):
compara el `status` del RPC contra un oráculo SQL escrito a mano, registra un
pago por el mismo camino que la action bajo el JWT del owner, y ejerce los
cinco bordes —parcial, dos pagos, DUI vacía, monto sin comprobante,
comprobante sin monto— más owner vs. asesor. Restaura todo y verifica que las
tres tablas vuelven a la línea de base.

**Documento común (la DUI o el MIC/DTA)**: igual que embarques —
`CommonDocumentModal` compartido, sube una vez, genera N filas de
`vehicle_documents` con el mismo `storage_path` (prefijo
`customs/{declarationId}/...`). El borrado es suave desde `20260801120001`,
así que no hay riesgo de romper referencias compartidas.

**Cambio de fase en lote, y `Cerrar DUI`**: idéntico a embarques
(`BulkStateChangeModal` compartido) — preview sin mutar, elegir elegibles,
aplicar y reportar vehículo por vehículo, una sola nota para el lote. Las
fases ofrecidas son las mismas `getBoardPhaseStates()` del tablero.

`Cerrar DUI` **es esa misma puerta**: cerrar una declaración es sacar sus
vehículos de «En nacionalización». No hay columna de cierre en
`customs_declarations`; si alguna vez hace
falta un «cerrado el …» que no sea derivable, se decide entonces. El destino
no se cablea a la fase `023`: sale de `nextBoardPhase()`, así que sigue al
grafo de transiciones. Con los tributos sin pagar el modal **avisa y no
bloquea** —el comprobante es requisito `is_blocking = false` de `023`
(`02_catalogos.sql:152`), así que `change_vehicle_state()` deja pasar el lote
igual—; fabricar acá un bloqueo que la BD no tiene sería mentir sobre lo que
va a ocurrir. Ese aviso es la prop `warning` de `BulkStateChangeModal`.

**Borrado definitivo, desde lista y detalle.** `CustomsTable` permite
seleccionar y eliminar una o varias declaraciones, y `CustomsDataCard` ofrece
la baja individual. `deleteCustomsDeclarations` borra la entidad y el
`ON DELETE CASCADE` de `customs_declaration_vehicles` libera los vehículos y
retira todas las relaciones derivadas de las pantallas. Igual que en
Embarques, los gastos y documentos ya cargados se conservan en la ficha del
vehículo; borrar la agrupación aduanera no borra evidencia financiera.

**La guarda de concurrencia optimista** la comparten las dos features desde
G8: `queries/bulk-transition.ts` tiene la relectura del estado vivo
(`readLiveVehicleStates`), el comparador (`concurrencyConflict`) y el cuerpo
del preview (`buildBulkTransitionPreview`). Antes estaba copiada, y las copias
divergieron: G7 le agregó a embarques la relectura de la fase actual y la de
declaraciones siguió tomando `fromStateId` del insumo del cliente, con el
mismo nombre y el mismo comentario en los dos lados. Las dos actions quedan
como envoltorios que solo difieren en su `revalidatePath`.

### Permisos

Todo lo de escritura detrás de `canWriteCustoms`
(`has_permission('logistics.customs.write')`, agregada en `20260801120003`,
ya estaba en `LogisticsPermissions` desde esa migración — esta sesión solo la
consumió). Ningún componente compara `role`. Un asesor
ve en solo lectura las declaraciones que amparan vehículos a los que tiene
acceso — la RLS de `customs_declarations` (idéntica en forma a la de
`shipments`) lo resuelve; `getCustomsDeclarationsListData` no repite ningún
filtro de alcance, mismo criterio que `getShipmentsListData`.

**Límite heredado, no nuevo**: `contact_companies` (despachante) está
gateada a admin/owner por su propia RLS — un asesor viendo el resumen de una
declaración con despachante asignado ve el campo en blanco (`—`), mismo
comportamiento ya documentado para navieras en embarques.

### Modelo de datos (sin cambios en esta sesión)

`20260801120003` agregó `customs_declarations` + `customs_declaration_vehicles`
— **no se tocó SQL en esta sesión**, la tabla ya traía todo lo necesario.

**Qué NO vive en esas tablas, y por qué son delgadas.** Casi toda la
nacionalización ya tenía dónde vivir: el archivo de la DUI y del MIC/DTA son
`vehicle_documents` (ambos tipos ya sembrados, y requisitos bloqueantes del
estado "En nacionalización"), los tributos / honorarios del despachante /
almacenaje en recinto son `vehicle_expenses` (las tres categorías ya
sembradas), y el avance del trámite son estados. Lo único sin hogar eran los
datos **estructurados** de la declaración: número de DUI, canal de aforo
(`green`/`yellow`/`red`), fecha de aceptación, **fecha límite de pago de
tributos**, despachante y recinto aduanero. Eso —y nada más— es la tabla. En
particular **no** se guarda ahí el monto de los tributos: sería el costo más
grande de la etapa viviendo fuera de `vehicle_expenses`, y
`get_vehicle_margin()` dejaría de verlo.

**Cardinalidad: N:M.** Una DUI puede amparar varios vehículos (confirmado con
el negocio). Rige el mismo principio que embarques — _la declaración es una
superficie de operación masiva, no dueña de datos_ — y así quedó construida
la UI (sección de arriba): tributos como N filas de `vehicle_expenses`
(monto individual por vehículo, sin el default de reparto equitativo de
embarques), la DUI como N filas de `vehicle_documents` apuntando al mismo
objeto de Storage, y el avance como N llamadas a `change_vehicle_state()`.
Un vehículo se nacionaliza una vez sola, así que hay un índice único parcial
sobre `vehicle_id WHERE removed_at
IS NULL`, igual que en `shipment_vehicles`.

`customs_declarations.tax_due_date` es el insumo de la alerta de mayor valor
del módulo (3 días hábiles desde la aceptación; vencerla cuesta multas y
almacenaje) y ya tiene índice para eso — es lo que pinta `TaxDueBadge` en la
card. Se guarda como fecha, no se deriva de `accepted_at`, porque los días
hábiles dependen de feriados que el sistema no modela.

### Rediseño visual (2/2 del rediseño de logística, `docs/rediseno/logistica.dc.html`)

Segunda mitad del rediseño — la primera (Embarques + nav) quedó cerrada antes,
ver la sección "Rediseño visual (1/2…)" de arriba y `docs/DECISIONES.md#2026-09-09`.
Aditivo en datos, capa visual únicamente — no se tocó `lib/tax-payment.ts` ni
su test de paridad:

- **Aforo inline** en la primera columna de `CustomsTable`, junto al número de
  DUI, en vez de columna propia (`docs/rediseno/logistica.dc.html`).
- **Tiles de acción** (`getCustomsActionCounts()`) — 4, no los 5 "pasos" del
  prototipo: reusan `customsRowAction()` (la misma función que ya decide el
  botón de cada fila), contado sobre todo el alcance. Informativas, no
  filtros — ver `docs/DECISIONES.md#2026-09-09` para por qué.
- **`lib/customs-journey.ts` + `customs-page/customs-stepper.tsx`** — el riel
  de 4 pasos del detalle (`Armada → DUI aceptada → Tributos pagados → Lista
para cerrar`). Nació como copia deliberada del riel de 4 pasos del embarque
  (`shipment-journey.ts`/`shipment-stepper.tsx`), no como una generalización;
  esos dos se retiraron en el paso de Embarques (un grupo por referencia no
  tiene `status`), y éste sigue.
- **`CustomsNextActionCard` pasó de tarjeta lateral a banner de ancho
  completo**, mismo restyle que `NextActionCard` de Embarques — la lógica de
  `resolveNextAction` no se tocó.
- **El encabezado de la lista dice `{N} declaraciones · {M} vencidas`**
  (`--color-rust-ink`), sin "hoy": la condición real de
  `getOverdueDeclarationsCount()` es "vencida y sin pagar", no "vence hoy".
- **No se construyó** el riel de dos tramos geográficos de la ficha del
  vehículo (el prototipo lo llama "JAPÓN"/"BOLIVIA · ACÁ"): `vehicle_states`
  no tiene una columna de país, y clasificar por nombre o por `sort_order`
  repetiría el error que `lib/board-phases.ts` ya corrigió una vez (ver su
  comentario). `LogisticsStepper` (12 nodos) era entonces el único riel — el
  rediseño de detalle-vehiculo (ver sección propia más arriba) le sumó
  `PhaseRail` como riel de 3 columnas para la pantalla principal y movió este
  recorrido de 12 al cajón _Bitácora_.
- **4 atajos nuevos** en la ficha del vehículo
  (`vehicle-page/vehicle-quick-links.tsx`): Ficha comercial, Archivos, Gastos,
  La cadena — elegidos por lo que la página no muestra ya en otro lado, no por
  los del prototipo (ver `docs/DECISIONES.md#2026-09-09`). **Bajaron a 2**
  (Ficha comercial, Archivos) en el rediseño de detalle-vehiculo: Gastos y La
  cadena quedaron redundantes con el cajón _Plata_ y la sidebar de la sección
  (ver `docs/DECISIONES.md`, entrada de ese rediseño).
- **`getShipmentVehiclesCustomsSummary()`** (`queries/customs.ts`) alimenta
  "Sigue en aduana" en el detalle de embarque — la única pieza de Embarques
  que esta mitad tocó, porque era justo el dato que la mitad anterior había
  dejado afuera por depender de `customs_declaration_vehicles`.

## Medición (`/logistica/medicion`)

Es la superficie agregada del módulo: tres KPIs y cinco tarjetas de lectura,
sin ninguna acción de escritura. La tarjeta de vencimientos se retiró con la política del 2026-09-23
y **no vuelve por ahora** (decisión del dueño del 2026-10-05): Medición no proyecta ni enlaza embarques ni
declaraciones, ni ofrece sus filtros.

### Sin librería de gráficos

Cuatro primitivas propias en `components/panel/`, HTML/CSS y un SVG:

| Primitiva   | Forma                  | Por qué                                                             |
| ----------- | ---------------------- | ------------------------------------------------------------------- |
| `StatTile`  | cifra hero             | cuando la historia ES un número, un gráfico la diluye               |
| `BarChart`  | barras horizontales    | 12 categorías con nombres largos; en vertical se rotan o se truncan |
| `LineChart` | línea de una serie     | tendencia; sin leyenda, el título nombra la serie                   |
| `Meter`     | razón contra un límite | una razón no es una torta                                           |

`BarChart` y `Meter` son HTML/CSS a propósito: la etiqueta y la cifra quedan
como texto real, así que no hay colisión de labels que resolver, el gráfico ya
es su propia tabla accesible y se puede copiar y pegar. Solo `LineChart` es SVG,
y su tooltip es un `<title>` nativo — cero JavaScript en el cliente, todo
renderiza en el servidor.

### Color: `--viz-*`, y por qué no los de `vehicle_states`

Los colores del catálogo de estados **no pasan el validador como paleta de
gráfico**: "En tránsito terrestre" (`#f59e0b`) y "En nacionalización"
(`#eab308`) son indistinguibles incluso con visión normal, y "RUAT en trámite"
(`#a3a3a3`) no tiene croma. En el panel el color de estado se usa solo como
punto de identidad junto a la etiqueta; el relleno de la marca lo pone su ROL
(magnitud, énfasis o estado), con los tokens `--viz-*` de `globals.css`.

Tope de **3 series categóricas**, medido: con más, ninguna combinación de los
hues del proyecto pasa el piso de separación CVD en los dos modos. El detalle,
con los números del validador, está en el comentario de `--viz-*`.

Regla dura en las cuatro primitivas: **la identidad nunca depende del color**.
Cada barra, punto y meter lleva etiqueta y cifra en texto, y el cuello de
botella se marca además con la palabra "Cuello de botella".

### Qué puede y qué no puede recortar el filtro

El panel monta el mismo `FilterShell` de la lista (con su `storageKey`, así que
el filtro viaja entre pantallas). La UI ofrece fase, antigüedad y documentos;
no ofrece embarque, declaración ni aforo. Tres tarjetas honran todos esos
filtros y dos solo pueden recortarse por fase:

- **Días promedio por etapa** lee `logistics_state_durations`, que viene
  pre-agregada por estado. Recortarla por atributos del vehículo exigiría
  consultar `logistics_state_spans` desde la app —que la migración prohíbe,
  porque devuelve el historial entero— o una vista nueva.
- **Avances en la cadena** agrega `vehicle_state_history`, que no proyecta
  ninguna columna del vehículo.

Las dos honran `fase` y **lo dicen en la tarjeta** cuando hay algún filtro de
vehículo activo. Se prefirió decirlo a esconder los controles: sí aplican a las
otras tres.

### Cero no es lo mismo que "no sé"

Una fase sin estadías cerradas **no dibuja una barra en cero**: cero afirmaría
que la etapa es instantánea. Va con "Sin datos suficientes" y una pista punteada
vacía, que se distingue a simple vista de una barra corta. Lo mismo con la
cobertura documental: "ningún vehículo entra en este filtro" y "esta etapa no
pide documentos" son mensajes distintos.

Junto al promedio se muestran **mediana y p90**, no de adorno: el promedio de una
duración es justo el estadístico que un outlier destruye, y esta tarjeta es la
que decide cuál es el cuello de botella. El cuello se elige por Δ contra el
umbral, no por magnitud pura.

### Umbrales

`vehicle_states.stale_after_days` está en NULL en las 12 fases, así que hoy todo
cae en `app_settings.logistics_stale_days_default`. La UI lo dice con esas
palabras —"el valor por defecto de configuración, no un umbral propio de cada
fase"— y el texto cambia solo el día que alguna fase defina el suyo.

**El umbral efectivo sale de un solo lugar (F1, docs/DECISIONES.md 2026-10-03).**
Medición («Vehículos trabados», el umbral del cuello de botella), La cadena (el
cuello de botella), el explicador de flujo y el dashboard del admin ya no hacen
`stale_after_days ?? valor por defecto`: llaman a `effectiveStaleThreshold(policy,
propio)` (`configuracion/lib/stale-policy.ts`, espejo de `flow_stale_threshold()`, la
función que usa el cron) con la política de `getStalePolicy()`. **0 es «sin alerta»**
—el opt-out de una fase o la regla «alerta por demora» de USA apagada en
`/configuracion/flujos`—: «Vehículos trabados» pasa a decir que la alerta está apagada,
el cuello de botella cae a la magnitud (como ya hacía con un umbral 0) y el explicador
lo cuenta. Un test de `sql-parity` fija que ningún archivo calcula el umbral por su
cuenta, y `e2e/demora-lectores.spec.ts` que el cron, el dashboard y Medición dan el
mismo número encendida y apagada.

## Alertas

**Viven enteramente en SQL** (`20260802130000`–`20260802130003`): no hay
queries, actions ni componentes de esta feature involucrados. Escriben en
`public.notifications`, que ya tiene el trigger `my_notifications` → webhook
de push. Lo único que toca el front es `notificationTypeLabel`
(`src/lib/utils.ts`), que es exhaustivo sobre el enum.

| Alerta                | Disparador                            | Destinatario | Ventana anti-spam | Umbral                                                                                                                                         |
| --------------------- | ------------------------------------- | ------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `expense_over_budget` | trigger en `vehicle_expenses` (I/U)   | admin, owner | 24 h              | —(compara contra venta o cotización)                                                                                                           |
| `customs_tax_due`     | cron diario 08:40 Bolivia (12:40 UTC) | admin, owner | 24 h              | `app_settings.logistics_tax_due_warn_days` (2)                                                                                                 |
| `vehicle_stalled`     | cron diario 08:20 Bolivia             | admin, owner | 72 h              | `flow_stale_threshold('usa', stale_after_days)`: el propio, si NULL `logistics_stale_days_default` (15), y 0 —sin alerta— con la regla apagada |

**`document_expiring` (paso 5 de chapería, 2026-10-08):** cron diario 08:50 Bolivia (12:50 UTC,
`logistics-document-expiry` → `notify_document_expiry()`). Por vehículo vivo en fase no final y tipo que
vence, la mayor `expires_on` de sus aprobados vivos: avisa al entrar en `expiry_warn_days`, el día que
vence y el día siguiente —no a diario—, a quien tiene `logistics.document.write` + `logistics.section.read`
y ve la logística del vehículo (y en los tipos `request`, a quien lo registró); una notificación por
vehículo y persona con la lista de tipos. Anti-spam: una etapa avisada no se repite, y a lo sumo un aviso
por persona y vehículo por día de La Paz (no la ventana móvil de 24 h: ver docs/DECISIONES.md
2026-10-08). **Un aprobado vivo sin fecha cubre el tipo** (`20261008200000`, un `HAVING
bool_and(vd.expires_on IS NOT NULL)` en el CTE `expiring`): para la cuenta del paso 4 un aprobado sin
fecha nunca venció, así que si el vehículo tiene uno de ese tipo no hay nada que avisar, en ninguna
etapa, aunque otro aprobado del mismo tipo tenga una fecha próxima. Archivar el sin fecha, o que no esté
aprobado, deja de cubrir. El resto del aviso es idéntico; el diff contra el cuerpo del paso 5 lo fija
`lib/aviso-vencimientos-sin-fecha.sql-parity.test.ts`. **`document_renewal_requested`**: lo inserta `request_vehicle_document_renewal` a la persona
elegida (24 h por persona, vehículo y tipo). Los dos abren la ficha (`ref_table = vehicles`). Sonda:
`test/sql-parity/documentos-renovacion-probe.ts` y, para lo del sin fecha,
`test/sql-parity/aviso-vencimientos-sin-fecha-probe.ts`.

**`shipment_eta_due` se retiró el 2026-10-05** (`20261005190000`): se borró `notify_shipment_eta_due()`,
se desprogramó su job (`logistics-shipment-eta`, si existía) y la alerta no se reemplaza —la llegada
estimada vive ahora en `vehicle_transport.eta` y no avisa—. El valor `shipment_eta_due` del enum
`notification_type` **se conserva**: Postgres no quita un valor de un enum y las notificaciones
viejas siguen en la tabla; se siguen sin mostrar (`notification-visibility.ts`). La columna
`app_settings.logistics_eta_warn_days` quedó sin uso y también se conserva.

**`customs_tax_due` volvió a verse el 2026-10-05**: la política del 2026-09-23 la filtraba al leer
(`notification-visibility.ts`) y desde entonces nadie la programaba —las migraciones del squash no
traen el `cron.schedule`—; `20261005190000` lo programa (`cron.schedule` hace upsert por nombre) y
le suma lo que le faltaba: **no avisa por una DUI ya pagada**, y «pagada» se le pregunta a
`logistics_customs_tax_status()`, la única definición del proyecto (la sonda
`test/sql-parity/customs-tax-notice-probe.ts` lo fija: sin pagar, vencida hace poco, parcial y
venciendo hoy avisan; pagada, lejana y vencida hace más de 30 días no). El aviso abre la declaración
(`/logistica/declaraciones/[id]`).

### Por qué estas tres y no más

- **`expense_over_budget`** es la de mayor costo evitado: avisa en el momento
  en que alguien todavía puede actuar (frenar el gasto, renegociar, ajustar
  el precio). Compara el costo real acumulado contra **el precio de venta si
  hay venta registrada, y contra lo cotizado si no** — las dos métricas que
  `get_vehicle_margin()` expone por separado (`margin_usd` y
  `cost_variance_usd`), unificadas acá porque para quien recibe la alerta el
  hecho es el mismo; el mensaje dice cuál se usó. Sin venta ni cotización
  activa no dispara: no hay contra qué comparar.
- **`customs_tax_due`**: plazo legal de 3 días hábiles, y vencerlo cuesta
  multa, almacenaje y la aceptación misma de la DUI.
- **`vehicle_stalled`**: la señal operativa del módulo — dónde se frenó la
  operación, sin que nadie tenga que mirar el tablero.

**Descartada: "documento bloqueante faltante".** Se consideró y
no se implementó, por tres razones. (a) La UI ya lo muestra en los tres
lugares donde importa —`StateChanger` con `blockedReasons`, el atenuado de
columnas del tablero, y el preview del cambio de fase en lote— justo en el
momento en que alguien intenta avanzar. (b) "Bloqueante" solo tiene sentido
respecto de un estado destino _pretendido_, y el sistema no conoce esa
intención: un vehículo legítimamente parado en "En chapería" no tiene ningún
problema documental. (c) Dispararía sobre todos los vehículos de todos los
estados con requisitos, permanentemente, hasta que alguien cargue el
documento: es la definición de la alerta que se aprende a ignorar.
`vehicle_stalled` ya cubre el síntoma real (el vehículo no se mueve) sin
adivinar la causa.

**Ya existía, no se construyó nada**: el asesor se entera del avance de "su"
vehículo porque `notify_vehicle_state_change()` ya notifica al `created_by`
cuando no es admin/owner.

### Destinatarios: por qué ningún asesor

`vehicle_stalled` y `expense_over_budget` van solo a admin/owner —**por rol**: `profiles.role in
('admin','owner')`, activos y no bloqueados—. **`customs_tax_due`, desde el paso que abre Logística por
clave (H11, `20261005200000`), va por clave y alcance**: a quien tiene `logistics.customs.write` y
`logistics.section.read` (el aviso enlaza a `/logistica/declaraciones/[id]`) y ve esa DUI
(`logistics.read.all`, o alguno de sus vehículos vivos a su alcance). En el seed siguen siendo dueño y
admins; un asesor sin esas claves no lo recibe. Ninguna de las otras dos es accionable por quien vende:
pagar tributos, coordinar un retiro, destrabar un vehículo y cortar un gasto
son responsabilidades operativas o financieras. Y el costo/margen es dato
sensible — `logistics.margin.read` es admin/owner, así que mandarle
`expense_over_budget` a un asesor filtraría por push exactamente lo que la
ficha del vehículo le oculta.

### Anti-spam

Obligatorio en las tres, con el patrón de `notify_auctions_ending_soon()`:
antes de insertar se verifica que no exista ya una notificación con el mismo
`(recipient_id, type, ref_id)` dentro de la ventana. Las ventanas difieren
porque las alertas difieren: 24 h donde el hecho cambia de un día al otro
(una ETA se mueve, un plazo se acerca), y **72 h para `vehicle_stalled`**,
que es el caso más peligroso — un vehículo trabado está por definición sin
cambios, así que recordarlo a diario es ruido puro y enterraría a las otras
dos. Recordar que `notifications` dispara push: una alerta ruidosa acá no es
una molestia en pantalla, es un teléfono sonando.

El caso que el diseño ya marcaba como riesgoso —notificar en **cada** gasto
mientras el margen siga en rojo— lo resuelve la ventana de 24 h de
`expense_over_budget`: un prorrateo de flete sobre diez vehículos o una tanda
de tributos genera una notificación por vehículo, no diez por vehículo.

`20260802130002` agrega `idx_notifications_antispam
(recipient_id, type, ref_id, created_at DESC)` para que ese `EXISTS` no
escanee la tabla que más crece del proyecto.

### Umbrales: dónde viven y por qué

Ningún número está hardcodeado, con **una excepción deliberada**. Los
globales (anticipación de tributos, default de "trabado"; la de ETA quedó sin uso) van en
`app_settings`, que ya es la configuración global singleton del proyecto. El
de "trabado" además admite override **por estado** en
`vehicle_states.stale_after_days`, porque el diseño lo pide "configurable por
estado" y con razón: una grúa a patio USA que tarda 10 días está trabada, una
chapería que tarda 10 días es normal. Semántica de esa columna: `NULL` = usar
el default global (el caso normal — no hay que configurar 24 estados para que
la alerta funcione), `0` = nunca alertar por este estado, `N` = umbral propio.

**No se creó ninguna tabla nueva**, y era la alternativa obvia: una
`logistics_alert_settings` con una fila por estado sería una tabla puente 1:1
contra `vehicle_states`, con su RLS, su CRUD y su riesgo de filas huérfanas,
para guardar un entero. La columna hereda el permiso que ya existe
(`logistics.state_config.write`, hoy admin y owner) y el acceso que ya se
hace (el tablero lee `vehicle_states` entera en cada carga).

Consecuencia útil de que `NULL` signifique "usar el default": como no se
siembra ningún valor por estado, **esta tanda no necesitó espejo en el seed**,
a diferencia de `is_logistics_phase` (`01_base.sql` trunca `vehicle_states`,
pero truncar una columna que queremos en `NULL` no rompe nada).

La excepción: las alertas de fecha dejan de emitirse **30 días después** del
vencimiento, y ese 30 sí está en el código. No es un umbral de negocio sino
el punto donde la alerta deja de ser accionable — a un mes de vencido el
plazo el daño ya está hecho y pasó a ser un problema contable. Sin ese corte,
un registro viejo mal cargado notificaría todos los días para siempre.

### `pg_cron`: el hallazgo

`cron.job` estaba **vacío**. La extensión estaba instalada y su worker
cargado, pero no había ni un job: `process_ended_auctions()` y
`notify_auctions_ending_soon()` —automatismos de **subastas**, fuera de este
módulo— nunca se ejecutaron, aunque el proyecto los trata como activos.
`20260802130003` versiona las cinco programaciones, pero deja **inactivas**
las dos de subastas: encenderlas procesaría de golpe todo el backlog
acumulado (cambios de estado reales + un push por vehículo), y esa es una
decisión del dueño del producto. La cabecera de esa migración trae la query
para medir el backlog y el `cron.alter_job(..., active := true)` para
activarlas. Ver también `supabase/migrations/README.md`.

### Archivos por tareas: "todo al día" no es lo mismo que "no hay nada"

`archivos/page.tsx` (la raíz de `/logistica/archivos`, G9 — el explorador de
la sección siguiente vive en `archivos/carpetas`) mostraba siempre "Todo al
día" cuando `data.total === 0`, aunque la razón real fuera que no hay ningún
vehículo en logística todavía. Ahora, sólo en esa rama, pide
`getDailyInboxCounts()` (`cache()`, la misma que usa la Bandeja) y mira
`scopeTotal`: en cero, es "Sin vehículos en la cadena" (mismo copy que el resto
del módulo); mayor a cero, sigue siendo "Todo al día" como antes.

**El explorador de carpetas** (`archivos/carpetas/page.tsx`, detrás del botón
"Ver carpetas") tenía el mismo bug que tenía La cadena antes de este arreglo
—"Ajustá los filtros, o esperá a que haya movimiento" sin importar si había
algún filtro puesto—, con el mismo texto literal. Se arregló con el mismo
criterio: `getLogisticsNavBadges().chain` (gratis, `cache()`) separa "sin
vehículos en la cadena" de "sin vehículos bajo este filtro".

## El explorador de archivos (`/logistica/archivos`)

Segunda superficie tipo explorador de la sección: la primera recorre
**vehículos** por fase, esta recorre **archivos**. Solo lectura — la subida
sigue viviendo en el checklist de documentos del vehículo y en el documento
común de embarque/declaración.

Su índice es **`vehicle_documents`, nunca `storage.objects`**: listar Storage
directamente saltearía la RLS de la tabla, que es lo único que recorta los
documentos por vehículo.

### Rutas

```
/logistica/archivos                          raíz — ?por=vehiculo (default) | tipo
/logistica/archivos/vehiculo/[vehicleId]     hoja — agrupada por tipo de documento
/logistica/archivos/tipo/[documentTypeId]    hoja — cruza vehículos, paginada
```

Mismo vocabulario de URL que `/logistica/fase/[stateId]` (`?por=` el criterio,
`?page=` la página): un solo nivel de carpeta, hoja = grilla. La ubicación vive
entera en la URL, así que un enlace profundo se comparte y se refresca.

**Embarque y DUI no son criterios.** `vehicle_documents` no tiene `shipment_id`
ni `declaration_id`: el vínculo es el prefijo de `storage_path`
(`shipments/{id}/…`, `customs/{id}/…`) y un documento común inserta **N filas
que apuntan al mismo objeto**, una por vehículo — contar filas no es contar
archivos. Agregarlos pide decidir primero cómo se deduplica sin mentirle a la
paginación.

### Dos filtros, no uno

La raíz por vehículo filtra **vehículos**: reusa `getLogisticsVehiclesList` y el
mismo esquema y `storageKey` que el resto de `/logistica`. Las hojas filtran
**archivos**: esquema propio en `lib/files-filters.ts` (estado, tipo, rango de
fecha), `storageKey="logistica-archivos"`, y nombres de param que no colisionan
con los de vehículos (`archivo` en vez de `q`, `ordenar` en vez de `orden`) para
que un enlace que cruza de una pantalla a la otra arrastre los dos juegos sin
pisarse.

La raíz por tipo no filtra nada: es un catálogo de decenas de filas al que solo
le aplica el buscador. Monta el shell igualmente por el buscador y el selector
de criterio, y por eso `FilterShell` con `groups: []` ya no ofrece el panel — un
botón que abre un panel vacío es peor que no tenerlo.

### Nada de conteos sobre el universo

- Carpetas por vehículo: un `count: 'exact'` + `limit(0)` por cada vehículo **de
  la página** (≤20 en paralelo, ninguno trae filas), sobre la lista que ya
  pagina `getLogisticsVehiclesList`. Un vehículo sin archivos se muestra igual,
  con "Sin archivos": descartarlo después de contar dejaría páginas de tres
  tarjetas y un total que miente.
- Carpetas por tipo: **sin conteo**, a propósito. Serían N `count: 'exact'`
  sobre toda la tabla, y el único índice es `(vehicle_id, document_type_id)` —
  no hay uno por `document_type_id` solo. La cifra aparece dentro de la carpeta,
  donde es un solo `count` de una query ya acotada, y la pantalla lo dice.
- Hoja por tipo: es la única vista sin cota natural (un "todos los DUI" cruza
  vehículos). `.eq()` + `.range()` + `count: 'exact'` desde el primer día, con
  desempate por `id` — misma lección que `fetchBoardColumn`: sin orden total,
  dos filas con el mismo `created_at` alternan de página y la paginación duplica
  o saltea. El vehículo de cada tarjeta viene por **embed en la misma query**,
  nunca por un `.in('id', …)` con los ids de la página.
- **Límite conocido**: sin índice por `document_type_id`, esa hoja es un scan
  filtrado con la tabla muy grande. Es el primer candidato a índice si se pone
  lenta; F11 fue sin migración.

### La firma de URLs

`vehicle-files` es privado y las URLs firmadas caducan. Tres reglas:

1. **Se firma al abrir la previsualización, no al renderizar la grilla.** Una
   página de 24 tarjetas hace **cero** requests de firma; por eso la tarjeta
   lleva un icono por tipo MIME y no una miniatura.
2. **El `storage_path` no sale al servidor.** La policy del bucket
   (`vehicle_files_select_auth`) es `bucket_id = 'vehicle-files'` a secas: con
   un path en la mano, cualquier autenticado firma cualquier objeto del bucket.
   El único recorte por vehículo lo hace la RLS de `vehicle_documents`, de donde
   sale el path. Por eso `LogisticsFileRow` no lo lleva y la firma se pide por
   `id` a `/api/logistica/file-url` — el mismo motivo de alcance por el que
   existe `/api/logistica/board-column`.
3. **Una preview caducada se recupera sola.** TTL de 1 h (el mismo que
   `getVehicleLogisticsData` y el checklist del drawer) y tres capas:
   `fetchLogisticsFileUrl` solo reusa una URL cacheada si le quedan más de 5
   minutos; mientras el modal está abierto, un temporizador al 90 % del tiempo
   restante refirma y actualiza el `src`; y si aun así el navegador falla al
   cargar, `onError` invalida el caché, refirma y reintenta una vez, con error
   visible y botón de reintento si vuelve a fallar.

`FilePreviewModal` **no** usa `PhotoSwipeViewer` (que sí abre las fotos de
catálogo): su `useEffect` tiene deps `[]` y no expone hook de error, así que no
puede cambiar de `src` ni recuperarse de una URL vencida. Renderiza imágenes en
un `<img>`, PDF en un `<iframe>`, y para cualquier otro formato —el bucket
admite `image/heic` y `heif`, que Chrome y Firefox no pintan— una tarjeta con el
nombre, el tipo, el tamaño y "abrir en pestaña nueva", en vez de una pantalla en
blanco.

### Borrado suave

Las dos hojas y los conteos llevan `deleted_at IS NULL` **y**
`storage_path NOT NULL`. Lo primero es redundante con la policy de SELECT y
deliberado (el borrado suave no debería depender de una sola capa); lo segundo
es lo que separa "documento" de "archivo": una fila `pending` existe como
requisito, pero no hay nada que abrir.

## Panel de esperas (H10)

Una **espera** (`kind = 'wait'`) hace que un vehículo USA no entre a una fase mientras sus repuestos no llegaron a
una fase de Repuestos. Se evalúa **sólo al entrar** y «no aplica» si el proyecto de repuestos del vehículo se cerró
o sus repuestos pasaron a stock: es diseño (`docs/flujos-por-origen.md` §3.3 y §3.4) y no cambia. Lo que faltaba
era que alguna pantalla lo dijera. `EntityWaitsPanel` (`src/components/ui/entity-waits-panel.tsx`, presentacional,
sin entradas no renderiza nada) lo dice. **Sólo muestra lo que informa algo que la ficha no diga ya** (una ficha con esperas por todas partes tiene
que verse igual que sin ellas: `e2e/flujos-esperas-toleradas.spec.ts` lo mide), por espera:

- **Para entrar a «X» — frena** («Frena: Repuestos en «Instalado» (llegaron 0 de 2).») o **no aplica** porque se lo
  quitó el otro flujo: proyecto cerrado (cuándo y por quién, si la bitácora lo guardó) o repuestos a stock (el
  último, cuándo y quién). Sólo para una espera **bloqueante**. **No se muestran** las ya cumplidas, las que sólo
  avisan ni las que nunca tuvieron qué esperar (sin proyecto, sin repuestos en curso).
- **«X» espera repuestos en «Y»** (`late-pending`, la regla D7): una fase que el vehículo **ya pisó o pasó** cuya espera
  bloqueante hoy tiene repuestos pendientes (se agregó o volvió uno después de entrar). No frena nada y el panel lo
  dice.

Se monta en las dos páginas del vehículo: la ficha `/vehiculos/usa/[id]` (columna lateral, bajo el aviso «fuera de
regla») y el detalle logístico `/logistica/vehiculo/[id]` (`vehicle-logistics-detail.tsx`, prop `waits`, bajo la
tarjeta de decisión). Lo lee `getVehicleWaitEntries()` (`queries/vehicle-wait-status.ts`) de la función de la base
**`vehicle_wait_status(p_vehicle_ids)`**, acotada al id de la página, con el gate de `can_access_vehicle_logistics`
y sin vehículos en la papelera ni en una fase final; la clasificación y el texto son de `buildWaitEntries()`
(`src/lib/entity-waits.ts`, puro: la comparten USA y China). **`vehicle_waits()` no cambia**: sigue alimentando el
«Falta …» de «Para pasar a…», la cadena y la bandeja. Un error de lectura lanza (no se lee como «sin esperas»).
Cuando una acción de Repuestos destraba al vehículo, la bitácora de auditoría guarda `flow_wait_lifted` (migración
`20261005180000_flow_waits_lifted_from_other_flow.sql`).

## El bloc de notas del vehículo (S1)

La BASE de un bloc de notas por vehículo USA para `/logistica/vehiculo/[id]` —tablas, políticas, query y
actions—; **la pantalla no existe todavía**. El porqué de cada decisión y lo que puede sorprender:
`docs/DECISIONES.md#2026-10-08--el-bloc-de-notas-del-vehículo-usa-s1-vehicle_notes-la-nota-de-fase-que-se-edita-y-el-vínculo-con-documentos`.

- **`vehicle_notes`**: texto de 1 a 2000 caracteres con autor y fecha. Sólo su autor la edita o la borra
  (borrado **suave**), y lo exige la base (trigger, 42501), no sólo la action. Se lee como
  `vehicle_documents` (`logistics.read.all` o `can_access_vehicle_logistics`) y se escribe con
  `can_access_vehicle_logistics` con el vehículo vivo: **no hay clave nueva** (hoy sólo owner y admin
  abren la sección). Hija de `vehicles`: la esconde su RESTRICTIVE de papelera, y la purga la borra por
  CASCADE (con sus vínculos a documentos) y la cuenta en la auditoría (`counts.notes`, todas, también las
  borradas; `20261008210000`, ver el README de `vehiculos`, «Papelera»).
- **La nota de un cambio de fase** (`change_vehicle_state`, también el lote de `BulkStateChangeModal`, que
  llama a la misma RPC) queda **además** en `vehicle_notes`, con `history_id` = su fila de
  `vehicle_state_history`, y desde ahí se edita. `vehicle_state_history.note` y `audit_logs` no se tocan
  (son la evidencia). La nota automática de `process_ended_auctions` no es editable. Una nota de fase de
  más de 2000 caracteres **rechaza el cambio** (23514).
- **Documentos de una nota**: `vehicle_documents` normales (`uploadVehicleDocument`, mismo bucket y prefijo,
  nacen «por revisar») vinculados por `vehicle_note_documents`. Adjuntar exige `logistics.document.write` y
  ser el autor de la nota. Borrar la nota no borra el documento. La subida es del navegador:
  `saveNoteWithFiles` guarda la nota, sube los archivos y los vincula; si algo falla después de guardar, **la
  nota queda** y el error lo dice (`describeNoteFilesOutcome`). Sin `logistics.document.write` y con archivos no
  se guarda nada.
- **La línea de tiempo** (`getVehicleTimeline` → `buildVehicleTimeline`): cada cambio de fase con su nota
  (_editable_ si tiene fila en `vehicle_notes`; si no, la del historial, _de sólo lectura_; si la editable se
  borró, sin nota) y las notas sueltas ubicadas por su momento entre fases, con sus documentos. Los
  documentos viajan embebidos, sin firmar: la pantalla pide la URL del archivo al abrirlo.
- **La pantalla (S2)**: `components/vehicle-notes/` (`VehicleNotesBlock`, cliente: dueño de qué nota se edita y del
  borrado; formulario de nota nueva, edición en el lugar y filas de la línea de tiempo) dentro del cajón _Bitácora_
  de `/logistica/vehiculo/[id]`, en lugar de `VehicleStateHistoryCard` (la ficha comercial lo conserva). Los
  archivos se abren con las URL que la página ya firmó para _Documentos_; quitar un archivo de una nota queda
  fuera. El tope de 2000 también está, con contador, en las notas de cambio de fase (`StateChanger`,
  `BulkStateChangeModal`, `AdvancePanel`). e2e: `e2e/vehiculo-bloc-de-notas.spec.ts`.
- **Qué mira cada red**: `lib/vehicle-notes.sql-parity.test.ts` (forma + conducta, desde
  `test/sql-parity/vehicle-notes-probe.ts`), `vehicle-timeline.test.ts`, `vehicle-note-files.test.ts`,
  `actions/vehicle-note-actions.test.ts` y `queries/vehicle-note-files.client.test.ts`.

## Dependencias

- **`@/features/configuracion`** (solo lectura, F1): el umbral de demora —`lib/stale-policy.ts`
  (`effectiveStaleThreshold`, `STALE_DAYS_FALLBACK`) y `queries/stale-policy.ts`
  (`getStalePolicy`; `stale-policy.client.ts` en el navegador)—. La regla «alerta por
  demora» es de `/configuracion/flujos` y el umbral se decide allí, en un solo lugar;
  logística lo lee. Submódulos concretos, nunca el barrel.
- **`@/features/vehiculos`**: `changeVehicleStatePhase` llama al mismo RPC
  `change_vehicle_state` que `vehiculos/actions/actions.ts`
  (`changeVehicleState`) — duplicado deliberadamente, no importado, porque
  cada action revalida su propia ruta. Mismo criterio que
  `changeOpportunityStage`/`changeOpportunityState` entre `oportunidades` y
  `leads` (ver README de `oportunidades`).
- **`@/features/vehiculos/components/subs/vehicle-combobox`** (`VehicleCombobox`)
  — usado por `EntityVehiclesPanel` para asignar vehículos a un embarque o
  una declaración. `EntityVehiclesPanel` le inyecta
  `searchLogisticsVehicles` para acotar las opciones a la cadena activa y usa
  `excludeIds` para no ofrecer vehículos ya asignados a otra entidad activa.
- **`@/features/vehiculos/queries/vehicle-documents.client`** (`uploadVehicleDocument`): lo usa
  `queries/vehicle-note-files.client.ts` para subir los archivos de una nota (S1), como ya lo hace el paso
  guiado de la ficha. Es la dirección real (`logistica` consume lo que `vehiculos` expone a propósito); ahora
  devuelve `documentId`.
- **`vehiculos/queries/vehicle-documents.client.ts`**: `MAX_FILE_BYTES`/
  `ALLOWED_MIME_TYPES`/la validación de archivo están **duplicadas** en
  `common-document-upload.client.ts` a propósito — importarlas invertiría el
  sentido real de la dependencia entre features (`vehiculos` depende de
  `logistica` para permisos, no al revés).
- **`@/features/auth`** (`requireProfile`), **`@/lib`** (supabase, layout/
  perspective, utils, dates).
- **`@/components/ui`**: `PageHeader`, `EmptyState`, `FilterBar`, `Drawer`,
  `Modal`, `DetailTabs`, `Field`, `use-confirm` (`useConfirm`/`usePrompt`).
- Consumida por `vehiculos`: `getLogisticsPermissions` se movió acá porque es
  la pieza compartida entre la ficha de vehículo y el tablero — `vehiculos`
  la importa desde `@/features/logistica/queries/logistics-permissions`.
  La ficha no importa `getVehicleActiveCustomsDeclaration` (sin llamadores,
  H12) y `getVehicleActiveShipment` se borró en el paso de Embarques: esas
  relaciones no se muestran fuera de las rutas directas. El margen real
  (`get_vehicle_margin()`) vive del lado de `vehiculos`
  (`queries/vehicle-margin.ts`), no acá: es un dato _del vehículo_, no de
  ninguna entidad de agrupación — ver README de `vehiculos`.
- `vehicle_transport` (naviera, puertos, contenedor, booking, fechas del
  vehículo; 1:1 con `vehicles`, clave `logistics.transport.write`) es la
  tabla nueva de A3 (`docs/repuestos-y-flujos.md` §3.1): reemplaza, para la
  tarjeta de vehículo y para repuestos, la lectura de
  `shipments`/`shipment_vehicles` (congeladas; la política del 2026-09-23 que
  prohibía proyectarlas se revocó el 2026-10-05, pero las pantallas nuevas
  siguen leyendo el transporte, no la entidad). Backfillada una vez desde el embarque activo
  de cada vehículo; después de esa migración la verdad es esta tabla, no
  `shipments`. **Desde el paso de Embarques es también la fuente de los
  embarques**: un embarque es el grupo de vehículos con la misma
  `booking_reference` (sección «Embarques»), y `shipments` quedó congelada.
  **Una segunda puerta de lectura, aditiva (B5, `docs/repuestos-y-flujos.md` §8):** la
  política `vehicle_transport: leer desde repuestos` deja leer la fila a quien tiene
  `parts.project.read` **si un proyecto de repuestos vincula ese vehículo** (la llegada
  estimada de la tarjeta del proyecto). Sólo lectura, y la RESTRICTIVE de la papelera sigue
  mandando. Quien trabaja repuestos **no** pasa a ver el transporte de la flota: un test de
  comportamiento (con un proyecto sí, sin proyecto no, sin la clave no) y la sección F14 de
  `pnpm verify:leaks` lo fijan.
- **Tarjeta «Transporte» (A4, §3.1/§10.3)**: `VehicleTransportCard`/
  `VehicleTransportCardBody` (`components/vehicle-transport-card.tsx`) +
  `VehicleTransportFormModal`, en `/logistica/vehiculo/[id]` (tarjeta
  independiente, igual que `DecisionCard`/`PhaseRail`) y
  `/vehiculos/usa/[id]` (dentro de un `AccordionSection`, como sus
  vecinos — por eso el cuerpo (`…Body`) vive separado de su envoltorio
  `card`: envolverlo dos veces hubiera duplicado el título). `canWrite`
  (`logistics.transport.write`, ya en `getLogisticsPermissions()`) es la
  única bifurcación: sin ella, sólo lectura, sin botón «Editar» ni
  «Completar transporte». **Lo que la fase actual pide no se vacía (H2)**: guardar en
  blanco un dato que la fase del vehículo pide como bloqueante (la naviera, un puerto, el
  contenedor…) lo rechaza la base (`vehicle_transport` lleva un trigger `BEFORE`/`AFTER`),
  y el modal muestra el mensaje entero (`toastError`: un renglón de más no se va en 4 s) y
  se queda abierto; junto a cada campo que la fase pide **y que hoy tiene valor** dice «Lo
  pide la fase «X»: no se puede dejar vacío.», con `getVehiclePhaseGuards()` (los
  `vehicle_state_requirements` de la fase actual: no una copia de la regla) y `phaseLock` hasta
  `VehicleTransportFormModal`. El `DELETE` de la fila también se rechaza. **Fuera de regla (H3)**: un
  vehículo en una fase sin cumplir lo que ésta pide de forma bloqueante (un requisito agregado o vuelto
  bloqueante con él adentro, un documento rechazado…) no se frena; ambas fichas muestran qué le falta
  (`PhaseOutOfRuleNotice`, de `getVehicleOutOfRule()` en `queries/vehicle-out-of-rule.ts`: la base evalúa con el
  mismo evaluador que `change_vehicle_state` y sólo devuelve el vehículo si `can_access_vehicle_logistics`).
  `getVehicleTransportCard()`
  (`queries/vehicle-transport.ts`) junta la fila, **todos** los puertos (`ports:
leer autenticado` es abierta, sin RPC; sólo para NOMBRAR lo guardado), la naviera
  guardada (`vehicle_transport_contact_name`: lectura, mismo gate que la policy de la
  tabla, vacío sin acceso — no error) y, sólo con la clave de escritura, **la oferta
  del flujo USA** (`offer`, de `flow_transport_options('usa')`; **T1**, §5.2 de
  `docs/flujos-por-origen.md`). Los selectores del modal ofrecen esa oferta —origen y
  destino cada uno con su lista, **sin puertos no disponibles**, navieras de la
  oferta— **más lo guardado en el vehículo si salió de ella** (`withSavedOption`),
  porque guardar sin tocar el campo lo pisaría a `null`. Sin oferta configurada se
  ofrece lo de siempre menos los puertos no disponibles. `vehicle_transport_contact_options`
  **ya no tiene llamadores** y no se borra (quitar una función de producción es un
  paso aparte). **Lo que se carga acá lo leen los repuestos que viajan con el vehículo** (T2, §5.4):
  su naviera, puertos, contenedor, salida y llegada estimada son los de esta tarjeta, leídos y no
  copiados; ver la feature `repuestos`. La ficha USA abre la tarjeta **desplegada si tiene datos**
  (`hasTransportData`, `lib/transport-data.ts`: una fila con todo vacío no cuenta).
  Son el cierre del hueco que dejó A2:
  `contact_categories`/`contact_companies` son RLS admin/owner y un asesor
  llega a `/vehiculos/usa/[id]`. `upsertVehicleTransport()`
  (`actions/vehicle-transport-actions.ts`) hace `upsert` por `vehicle_id`
  (fila 1:1, sin distinguir alta/edición) y rechaza una llegada estimada
  anterior a la salida con mensaje legible antes de tocar la base.
  **Las dos llegadas REALES** (`chile_arrived_at` «Llegada a Chile» y `workshop_arrived_at` «Llegada al
  chapista», `date`, se cargan a mano; no son la llegada estimada ni la fecha en que el vehículo entró
  a una fase): dos filas en la tarjeta después de «Llegada estimada», dos selectores en el modal y dos
  claves de dato (`transport.chile_arrived_at`, `transport.workshop_arrived_at`) que una fase puede pedir
  en `/configuracion/flujos`. El trigger `vehicle_transport_real_dates_guard` rechaza (23514, con las dos
  fechas en dd/mm/aaaa) una llegada a Chile anterior a la salida, una al chapista anterior a la de Chile y
  cualquiera posterior a hoy **en La Paz**; con la salida vacía la llegada a Chile se permite. La action
  repite la regla (`lib/transport-real-dates.ts`) para avisar antes. La edición en grupo
  (`set_vehicle_shipment_transport`) no las aprende (lista blanca), pero el trigger rechaza una salida
  posterior a una llegada ya cargada, nombrando el vehículo. `docs/DECISIONES.md`, 2026-10-08.
- **La tarjeta «Chapería» (paso 2, 2026-10-08)**, debajo de «Transporte» en `/logistica/vehiculo/[id]`
  (`components/vehicle-bodywork-card.tsx`, montada por la página como `customsCard`): presupuesto y moneda
  (USD | BOB), el chapista (empresa de Contactos con categoría `taller`; nombre y teléfono LEÍDOS de
  Contactos, no copiados), «Pagado X %» sólo a quien lee los pagos del vehículo, la llegada al chapista de
  sólo lectura y los avisos de conversión. Se escribe sólo por `set_vehicle_bodywork` (DEFINER,
  `logistics.bodywork.write`, PT409, auditada; `actions/vehicle-bodywork-actions.ts`) y se lee por
  `vehicle_bodywork_status` (`queries/vehicle-bodywork.ts`). Lo pagado lo define UNA función,
  `_vehicle_bodywork_truth`: pagos con `purpose = 'bodywork'`, confirmados, sin devolución y vivos; los de
  la otra moneda, convertidos con el dólar paralelo de la app (`quote_blue_dollar`, fuente fija). La
  casilla «Es pago de chapería» y el cambio de propósito viven en el panel de Pagos de la ficha comercial.
  `docs/DECISIONES.md`, 2026-10-08.
- **Chapería como requisito (paso 3b, 2026-10-08).** Tres claves de dato: «Presupuesto de chapería»,
  «Chapista» y «Chapería pagada (umbral)», ésta con el % **de cada fase** (la fila del requisito). Las
  decide `_vehicle_bodywork_fact` (DEFINER, sin oráculo: sin la logística del vehículo, `false`; con la
  logística y sin los pagos, sólo el bit de los umbrales configurados). Los espejos de TS leen
  `vehicle_bodywork_facts` (`queries/vehicle-field-facts.ts`) y el predicado recibe el umbral de la fila
  (`VehicleFieldPredicate`). Presupuesto y chapista están protegidos por H2 (los triggers genéricos sobre
  `vehicle_bodywork`, con el aviso de fase en el modal); el umbral **no**: una devolución, un presupuesto
  que sube o un cambio del dólar paralelo dejan al vehículo «fuera de regla» sin moverlo. La tarjeta dice
  «Pagado X % · umbral Y %» y lista cada fase que lo pide (con cifras sólo a quien lee los pagos); junto al
  motivo de un cambio frenado, la ficha dice «Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)»
  (`lib/bodywork.ts`, `withBodyworkDetail`).
- **La marca de fase «Se puede asignar contenedor» (H9)**: `vehicle_states.allows_container_assignment`
  (nace encendida en todas las fases) dice en qué fases se puede asignar un contenedor **y** la
  referencia de embarque (booking / BL) del vehículo; se enciende y apaga por fase desde el
  inspector de `/configuracion/flujos`. Con la marca **apagada** en la fase actual del vehículo,
  el trigger `trg_vehicle_transport_container_window` de `vehicle_transport` rechaza (23514, con
  un mensaje que nombra el vehículo, la fase y lo que se intentó) poner, cambiar o vaciar
  `container_number` y `booking_reference`, por INSERT, UPDATE, DELETE de la fila y el `upsert`;
  lo que el vehículo ya tenía se conserva. Naviera, puertos, fechas y notas **no** se gobiernan, y
  reenviar el mismo valor no es un cambio (el «Guardar» de siempre pasa). **Lo que anticipa la
  pantalla** —la base sigue siendo quien decide—: `getVehiclePhaseGuards()` lee la marca en la
  **misma** consulta de la fase que ya trae el nombre y los requisitos de H2 (sin consulta de más) y
  `getVehicleTransportCard()` la entrega como `containerWindow` (`ContainerWindow` de
  `@/lib/container-window`, compartido con China y Repuestos; `null` sin fase y, como `phaseLock`,
  sin `logistics.transport.write`) hasta las dos páginas y `VehicleTransportCardBody`. La tarjeta
  muestra, bajo las filas «Contenedor» y «Referencia», el aviso `containerWindowHint(fase, true)`
  sólo a quien puede editar; `VehicleTransportFormModal` deja esos dos campos **`readOnly`** con su
  valor actual y el aviso una vez debajo (con `aria-describedby`), y el resto del formulario sigue
  editable —también con el transporte sin cargar: se completan naviera, puertos y fechas con los
  dos campos vacíos—. **`readOnly`, nunca `disabled`**: un campo deshabilitado no viaja en el
  `FormData` y `upsertVehicleTransport` convierte lo que falta en `NULL`, o sea vaciaría el
  contenedor que se quería conservar (un test fija que el `FormData` lleva los dos valores). Si
  igual llega un rechazo de la base (la fase cambió mientras el modal estaba abierto), el modal lo
  muestra entero con `toastError` y se queda abierto. Con la marca encendida, o sin
  `containerWindow`, todo queda como antes.

## Pendientes conocidos

Tres límites aceptados a propósito, no descuidos — ninguno se implementa acá,
quedan anotados para quien decida atacarlos:

- **Índice de `document_type_id` (F11)**: la hoja "por tipo" del explorador
  de archivos (`/logistica/archivos/tipo/[id]`) es un scan filtrado sobre
  `vehicle_documents` — los índices existentes son compuestos
  (`vehicle_id, document_type_id`), no hay uno standalone por tipo. F11 se
  entregó sin migración a propósito (ver "Nada de conteos sobre el
  universo" arriba); es el primer candidato a índice si esa hoja se pone
  lenta con la tabla más grande.
- ~~**8 de las 12 fases logísticas sin documento esperado (F3/F4)**~~
  **✅ RESUELTO — y el número estaba mal.** Eran **5**, no 8: el conteo viejo
  daba por cubiertas solo las 4 fases que tocó F3 (`003`, `018`, `023`, `024`)
  y no sumaba las 3 que ya cubrían los 6 requisitos bloqueantes previos
  (`017`, `020`, `021`) — 7 de 12, no 4 de 12. G3
  (`20260907160000`) sembró las 5 que faltaban —`016` Grúa a patio USA · `019`
  Arribado a puerto Chile · `022` En tránsito terrestre a Bolivia · `009` En
  patio · `008` Alistamiento— todas `is_blocking = false`.
  **Cobertura hoy: 12/12.**
- **Techo de escala del scan RLS de `leads` (F13)**: `logistics_vehicles_scoped`
  (migración `20260823120000`) resolvió el límite duro de uuids del `.or()`
  viejo, pero el predicado sigue evaluando la RLS de `leads` por cada fila
  visible del asesor — medido en ~10µs por lead visible por sentencia (con
  40k leads, ~410ms de 433ms en una columna del tablero es ese scan). No es
  indexable (`= ANY (hashed SubPlan)`): si se vuelve cuello de botella real,
  la vía es optimizar `can_access_lead()` en sí, no un índice acá.
- **~~Bug de contraste de `AFORO_STYLE`~~ — corregido en G8.** El mapa de
  colores del aforo estaba copiado en **cuatro** archivos y las cuatro copias
  pintaban el TEXTO con el hue base del tema (`var(--color-pine)`,
  `var(--color-rust)`, `var(--color-copper-dark)`) en vez del token `-ink`:
  el hue base no conmuta con el modo oscuro y cae por debajo de 4.5:1. Ahora
  hay una sola fuente, `lib/aforo.ts` (`aforoLabel` / `aforoBadgeClass` /
  `aforoTextClass` / `aforoDotVar`), y la consume todo lo vivo. Las tres copias
  que quedaban en la tabla de la lista y en los dos drawers se fueron con G11 al
  borrarse esos archivos. `dashboard/lib/admin-alert-display.ts:23` **no** se
  unificó a propósito: sus etiquetas son otras («Aforo verde», no «Verde»)
  porque van dentro de una frase. La única copia que sigue con el bug de
  contraste está en `customs-card.tsx`, que **no se renderiza en ningún lado**
  desde G11 y se conserva a pedido, pendiente de decidir si se borra.

## Puntos de extensión

- **Agregar/quitar una fase de la cadena**: marcar
  `vehicle_states.is_logistics_phase`. Nada de código —`isBoardPhaseState` es
  el único predicado y no mira nombres ni ids—. Si el estado es nuevo,
  acordarse del espejo en `supabase/seed/02_catalogos.sql` para que sobreviva
  a un `db reset` (ver "Ojo con el seed" arriba).
- **Nuevo permiso de logística** (desde la Fase 3 del RBAC): sembrar la clave
  en `public.permissions` y asignarla a los roles que la reciben en
  `role_permissions` (una migración) → agregarla a `PermissionKey` en
  `src/types/database.ts` → `LogisticsPermissions` en `types.ts` → proyectarla
  en `queries/logistics-permissions.ts` → usar el booleano nuevo, **nunca
  comparar `role`**. Ya no hay `CASE` ni `ROLE_GATE` que tocar. **Todos los
  pasos o ninguno**: una política que use una clave que ningún rol tiene
  deniega a todos —incluido `owner`— sin ningún error visible.
- **Filtro nuevo de La cadena** (ej. por asesor): el esquema vive en
  `lib/logistics-filters.ts` (`LOGISTICS_FILTER_PARAMS` +
  `parseLogisticsFilters` + `buildLogisticsFilterGroups`), compartido por La
  cadena, Medición y las carpetas de archivos → se consume con `FilterShell` en
  la página.
- **Criterio `embarque`/`dui` en el explorador de archivos**: primero hay que
  decidir cómo se deduplica un documento común —N filas, un solo objeto— sin
  que `count: 'exact'` mienta sobre cuántos archivos hay. Ver la sección del
  explorador.
- **Borrado seguro de documento común de embarque/declaración**: ver el
  aviso de riesgo en "Documento común" (sección Embarques) — pendiente de
  decisión, no de implementación (las tres opciones ya están descritas).
- **Nuevo dato de un embarque**: no hay dónde —`shipments` está congelada y un
  embarque es un grupo por referencia—. Un dato del viaje va en
  `vehicle_transport` (y entonces se edita por grupo agregándolo a
  `set_vehicle_shipment_transport` y a `SHIPMENT_GROUP_TRANSPORT_FIELDS`).
- **Nuevo campo de `customs_declarations`** (ej. costo de flete
  propio, si el negocio decide que sí quiere guardarlo ahí): columna en BD →
  `pnpm gen:types` → `CustomsDeclarationDetail` en
  `types.ts` → `queries/customs.ts` +
  `CustomsDeclarationFormModal`. Pensarlo dos veces primero: es exactamente el tipo de campo que el
  principio "la entidad no es dueña de datos" de esta sesión desaconseja.
- **Tercera entidad de operación masiva** (si aparece una): candidata
  directa a `components/shared/` desde el día uno — ya hay dos consumidores
  probando que la mecánica generaliza (`EntityVehicleRow`,
  `BulkTransition*` en `types.ts`).
- **Reporte consolidado de márgenes entre vehículos**: próxima fase de esta
  misma feature — no anticipada todavía. El dato ya está expuesto por
  vehículo (`get_vehicle_margin()`, ver README de `vehiculos`); lo que falta
  es la vista agregada.
- **Alerta nueva**: función `notify_*` en una migración, siguiendo el patrón
  de `20260802130002` (`SECURITY DEFINER`, mensajes en español, anti-spam
  obligatorio por `(recipient_id, type, ref_id)` dentro de una ventana
  justificada). Si necesita un `notification_type` nuevo, el `ALTER TYPE` va
  en **su propia migración** (ver `supabase/migrations/README.md`) y hay que
  sumar su label a `notificationTypeLabel`. Si es por tiempo, agendarla en una
  migración de `cron.schedule`, escalonada respecto de las tres que ya corren.
- **Ajustar cuándo avisa una alerta**: los umbrales son datos, no código —
  `app_settings.logistics_*` (globales) y `vehicle_states.stale_after_days`
  (por estado). No hace falta migración.
- **Activar los automatismos de subastas**: siguen `active = false` en
  `cron.job` a la espera de una decisión de negocio (ver "pg_cron: el
  hallazgo" arriba).
