# Configuración

## Propósito

Ajustes globales del sistema. Ya no es un panel único apilado: `/configuracion`
es un **hub** (`ConfigHub`) con datos del negocio, controles rápidos y una
grilla de tarjetas — cada sección grande vive en su propia ruta:

| Ruta                        | Qué                                                                                                                           | Gate                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `/configuracion`            | Hub: datos del negocio, acceso, caducidad del "visto", y la grilla de tarjetas de abajo                                       | `requireRole('admin', 'owner')`                                                           |
| `/configuracion/cotizacion` | Defaults de presentación; fórmula e historial completos sólo para dueño efectivo; **sección «Repuestos» (B9)**                | `admin`/`owner` para vehículos; **`parts.quote_config.write`** para Repuestos (ver abajo) |
| `/configuracion/flujos`     | El camino del vehículo USA **y** del repuesto (`?flujo=`): fases, transiciones, requisitos y «Ajustes del flujo» (las reglas) | por clave, cada pestaña la suya (ver abajo)                                               |
| `/configuracion/roles`      | CRUD de roles + matriz rol × permiso del RBAC                                                                                 | `getEffectivePermissions()` → `rbac.role.read`                                            |
| `/configuracion/equipo`     | Listado del equipo, roles asignados, bloqueo, reasignación de asesores                                                        | `requireRole('admin', 'owner')`                                                           |
| `/configuracion/puertos`    | Mapa político por país, buscador, más cercano, país predeterminado y CRUD de puertos                                          | `requireRole('admin', 'owner')`                                                           |

Las cinco últimas necesitan URL y gate propios por el mismo motivo que roles
siempre lo tuvo: son editores con estado propio (grafo interactivo, matriz
con cambios pendientes, historial versionado, búsqueda/filtro + drawer), no
entran cómodos en una sección apilada. El hub sólo las enlaza — con
metadatos reales (conteos, versión publicada) sacados de
`queries/config-hub-metadata.ts` — y muestra cada tarjeta sólo a quien tiene
el permiso correspondiente.

**`/configuracion/equipo` vivió antes como la feature standalone
`usuarios` (`/usuarios`)**, retirada en el rediseño: no tenía barrel raíz ni
consumidores ajenos, y su forma —ruta propia, gate propio, estado propio—
ya era idéntica a la de `flujos`/`roles`, así que se plegó acá en vez de
mantener una feature aparte. `/usuarios` redirige (308 permanente, en
`next.config.ts`) a `/configuracion/equipo`.

**La configuración del cotizador (valores por defecto) no vive aquí.** Las
constantes de `app_settings` (impuestos, costos, tipo de cambio), las tablas
de ayuda (`tax_vehicle_types`, `tax_ice_brackets`,
`transport_routes`/`transport_rates`) y los factores de depreciación
(`quote_depreciation_factors`) se editan desde el propio cotizador — todas en
la celda o el modal de ayuda de cada valor, incluida la depreciación
(`DepreciationModal`, ruta propia hasta el 2026-09-01: a diferencia de roles
no necesitaba un gate server-side antes del render, alcanza con esconder el
disparador tras `canEdit`). Esta feature sigue siendo dueña de las
**actions** que las escriben; el consumidor es `cotizaciones`.

`transport_rates` sirve a cuatro rutas (`usa_chile`, `usa_bolivia`, `china` y
`dealer`). Las tres primeras guardan `office_price`/`client_price` por categoría
de vehículo; `dealer` guarda un destino (`category`) con `price_20` y `price_40`
(precio por contenedor de 20 y 40 pies, `NULL` = sin precio). Un CHECK obliga a
que una fila sea de un solo tipo, y `TransportRateInput` suma `price_20?`/
`price_40?`: `createTransportRate`/`updateTransportRate` los escriben sólo si
vienen, así que el payload de USA y China no cambia. La RLS no mira la ruta:
leer = `authenticated`, gestionar = admin/owner. Detalle de la ayuda de dealer:
README de `cotizaciones`, «Tarifas de transporte».

**Fórmulas de cotización sí vive acá, aunque su dueña es `cotizaciones`.**
`/configuracion/cotizacion` es la UI completa de historial/borrador/
publicación de `quote_formula_versions` por origen — vivió en
`/cotizaciones/formulas` hasta el 2026-09-01, después apilada en el panel de
`/configuracion` hasta este rediseño, ahora con ruta propia otra vez. Los
datos (`getFormulaVersionHistory`) y el componente (`FormulasAdmin`) siguen
viviendo en `cotizaciones` —esta feature solo los importa y compone—; las
**actions** de escritura sí son de acá (`actions/formula-actions.ts`). El
editor de `FormulasAdmin` se reescribió como grilla estilo planilla
(`FormulaGrid` y sus piezas, en `cotizaciones/components/formulas/`) — el
modelo de sus filas (`lib/quote-formula-rows.ts`) vive acá, no en
`cotizaciones`, por la misma razón que `quote-formula.ts`: la dirección de
dependencia es `cotizaciones → configuracion`, nunca al revés.

## Estructura de carpetas

```
configuracion/
├── types.ts                        # payloads de las ayudas (Tax*/Transport*/QuoteDepreciationFactorInput) — consumidos por cotizaciones
├── lib/
│   ├── quote-settings.ts           # allowlist QUOTE_SETTING_TYPES + validateQuoteSetting
│   ├── quote-formula.ts            # qué clave va a la versión de qué origen (5 conjuntos + guarda de exhaustividad), tipos de params, QuoteRates
│   ├── quote-formula-rows.ts       # bandas/filas/precedentes en el orden real de cálculo (CIF → impuestos → póliza → lado origen) — consumida por la grilla de cotizaciones, con su propio test de cobertura
│   ├── customs-access-check.ts     # H8: el aviso «aduana-sin-acceso» de «Revisar» — una fase que pide «Tiene DUI» o «Tributos pagados» y un rol que puede mover hacia ella sin `logistics.read.all` (puro, con tests)
│   ├── catalog-purpose.ts          # H13: el vocabulario de «Se usa como» de categorías de gasto (`customs_taxes`) y tipos de documento (`customs_tax_receipt`), con sus etiquetas
│   ├── flow-model.ts               # modelo de la pantalla de flujos: cadena/salidas/jubiladas, requisitos resueltos, franja «Revisar» (con el aviso del contenedor de H9: `flow-model-contenedor.test.ts`), `FlowKind` (`usa`/`china`/`parts`), `FLOW_STRUCTURE` (el cableado de cada flujo, con `containerAssignment`) — puro, con tests
│   ├── flow-access.ts              # B2b: quién ve y quién edita cada pestaña (flowTabAccess) y a cuál cae un ?flujo= ajeno (resolveFlowTab) — puro, con tests
│   ├── part-flow-data.ts           # B2b: las filas de part_* adaptadas a la forma de vehicle_* que consume la pantalla — puro
│   ├── part-role-rules.ts          # B2b: la regla de roles de repuestos (§4.3, sólo por fase, sin exención) y el aviso «nadie puede mover hasta acá» — puro
│   ├── flow-role-rules.ts          # la regla de roles de cada entrada a una fase (A7b): lista propia o de la fase, asesor, roles adicionales, avisos de «sólo dueño y admin», impacto de volver a la regla de la fase y las frases del historial — puro, con tests
│   ├── flow-rules.ts               # las cuatro reglas de un flujo (F1): FLOW_SUPPORT / FLOW_RULE_DEFAULTS (espejo de _flow_supports / _flow_rule_default), resolveFlowRules, la meta y los motivos de lo no disponible — puro
│   ├── flow-transport.ts           # la oferta de transporte de un flujo (T1): tipos, `withSavedOption` (lo guardado que salió de la oferta se re-agrega), `shareBlockedReason` (compartir es de un solo nivel), `flowsThatOffer` — puro, con tests
│   ├── flow-transport.sql-parity.test.ts  # T1: la oferta contra el catálogo congelado y la sonda (sin oferta, con oferta, compartida, un solo nivel, la puerta, PT409, cascade, ACL)
│   ├── stale-policy.ts             # el umbral de demora efectivo en UN lugar (F1): effectiveStaleThreshold, espejo de flow_stale_threshold() — 0 = sin alerta; lo usan dashboard y logística
│   ├── phase-out-of-rule.ts        # H3: el candidato de un requisito (`candidateOf`), la frase de «cuántos quedarían fuera de regla» (`impactSentence`, con género y número del flujo), la nota de lo que quien mira no ve (`outOfRuleUnseenNote`) y los enlaces a cada ficha
│   ├── flow-fields.ts              # catálogos field_key → label de los dos flujos: FLOW_FIELDS (vehículos, A5a) y PART_FLOW_FIELDS (repuestos, las 14 claves item.* desde B3b, más project.vehicle_arrived de B5 y project.client_paid de B7), espejos de las funciones _*_state_requirement_fields()
│   ├── part-quote-config.ts        # B9: el modelo de la sección «Repuestos» de /configuracion/cotizacion (versión de factores, tramo, caja, PartQuoteConfig), los CHECK de forma repetidos para avisar antes de ir a la base, isQuoteConfigured y el HINT del solape — puro, con tests
│   ├── part-quote-config.sql-parity.test.ts  # B9: la configuración del cotizador contra el catálogo congelado y la sonda (bordes del tramo, solape con el tramo nombrado, moneda por fila, EXCLUDE de red, sólo-se-agrega, quién lee y escribe, la migración sin valores)
│   ├── part-flow-config.sql-parity.test.ts   # B2a: la base del flujo de repuestos contra el catálogo congelado (gates, políticas, trigger, CHECK, guardián)
│   ├── flow-config-twins.sql-parity.test.ts  # B2a: cada RPC de repuestos contra su gemela de vehículos — misma firma, mismo SQLSTATE por comportamiento, divergencias nombradas
│   ├── document-mime-groups.ts     # MIME_GROUPS («PDF»/«Imágenes», A6) que ofrece el requisito documental, fijado por sql-parity contra storage.buckets('vehicle-files')
│   ├── state-reorder.ts            # el arrastre de fases en puro: permuta los sort_order ya ocupados + el «esperado» de la lista — con tests y sql-parity contra la RPC
│   ├── role-guards.ts              # las reglas del RBAC que la UI anticipa (puras, sin I/O)
│   ├── china-flow-data.ts          # C1: las filas de China con la forma de las de vehículos (chinaStateAsFlowState, …) — puro, con test; como part-flow-data.ts
│   ├── role-flows.ts               # R1: describeRoleInFlows — qué puede un rol en USA, China y Repuestos (ver, configurar, mover fase por fase y por qué) — puro; test contra la baseline de state_transition
│   ├── roles-ui.ts                 # moduleLabel + roleKeyFromName
│   ├── equipo-can-copy.ts          # ROLE_CAN_COPY: resumen fijo de "Puede" por rol de sistema, para la columna homónima
│   ├── equipo-filters.ts           # búsqueda/filtro/conteo de /configuracion/equipo — puro, con tests
│   ├── public-profile.ts           # perfil público de un asesor: normaliza/valida (WhatsApp, handle, cargo…), checks «aparece en el sitio» (espejo de web.asesores) y qué falta para prender el interruptor — puro, con tests
│   ├── port-area.ts                # PortFeature + parseArea(): el modelo del área de un puerto (sin tocar desde el rediseño)
│   ├── polygon-centroid.ts         # centroide de un Polygon/MultiPolygon (shoelace) — para las etiquetas de división del mapa, con tests
│   ├── point-in-country.ts         # resolveCountryFromPoint (point-in-polygon puro, con agujeros/MultiPolygon) + geometryBounds — con tests contra world.topo.json real
│   ├── world-features.ts           # fetch + cache de world.topo.json/adm1-*.topo.json (compartido por el mapa, el clic y el selector) + listWorldCountries
│   ├── world-country-codes.generated.json  # sólo los `cc` de world.topo.json — auto-generado por gen-map-geometry.ts, no editar a mano
│   ├── map-geography.ts            # COUNTRY_GEOGRAPHY: detalle curado (cc/bbox/adm1/ciudades) de EE. UU./Chile; resolveCountryGeography()/countryNameEs() resuelven CUALQUIER país de world-country-codes.generated.json, con tests
│   ├── ports-country.ts            # groupPortsByCountry + defaultActiveCountry + ensureActiveGroup (pestaña vacía para el país activo sin puertos) — con tests
│   ├── geo-distance.ts             # distanceKm (haversine) + nearestPort (global, sólo disponibles) — con tests
│   ├── port-search.ts              # parseCoords + resolveSearch: los tres comportamientos del buscador, con tests
│   ├── use-political-map-dressing.ts  # hook compartido por political-map.tsx y area-editor.tsx: capas, tokens, marcadores, encuadre — nunca el editor
│   ├── ports-default-shared.ts     # PORTS_COUNTRY_COOKIE (client-safe) — calco de PERSPECTIVE_COOKIE
│   ├── ports-default.ts            # getPersonalDefaultCountry — server-only, cache(), lee la cookie
│   ├── web-articles-validation.ts  # validateWebArticleInput + countWords/computeReadingMinutes (las usan cliente y servidor)
│   ├── web-articles-editor.ts      # reglas puras del editor de guías: publicationStatus, serpTitle/serpDescription/seoLengthTone, SITE_TITLE_SUFFIX — con test
│   ├── web-articles-slug.ts        # slugifyTitle + validateSlugFormat (el servidor decide unicidad, esto es solo formato)
│   ├── web-articles-html.server.ts # sanitizeArticleHtml — allowlist del cuerpo, server-only
│   ├── web-article-cover-images.ts # bucket/paths de las imágenes de guías (portada + intercaladas), MAX_WEB_ARTICLE_IMAGE_BYTES
│   └── web-publica-url.ts          # NEXT_PUBLIC_WEB_PUBLICA_URL ya recortado — `null` si no está seteada (guias-plan.md §0, decisión 3)
├── queries/
│   ├── config-hub.ts               # getConfigHubData: settings para el hub
│   ├── config-hub-metadata.ts      # getConfigHubMetadata: conteos reales de las tarjetas, sólo los que hacen falta según isOwner/canReadRoles
│   ├── cotizacion-config.ts        # settings + historial de fórmula sólo cuando canSeeQuoteFormulas
│   ├── invitations.ts              # getPendingInvitations(page): las invitaciones pendientes de Equipo, .range() + count exact
│   ├── flujos.ts                   # getFlujosData: estados + transiciones + requisitos + tipos de documento + conteos + duraciones + el otro extremo de las esperas
│   ├── flujos-conexiones.ts        # E3/C6: getFlowConnectionsData — las fases del otro flujo y las esperas suyas que nombran las de éste (USA y China miran Repuestos; Repuestos mira USA y China)
│   ├── flujos-repuestos.ts         # getPartFlowData (B2b): lo mismo para repuestos, con la forma de FlujosData; los roles ofrecidos son todos y trae quién tiene parts.item.advance
│   ├── flujos-china.ts             # getChinaFlowData (C1, C3): lo mismo para China, con la forma de FlujosData; con los conteos de unidades por fase (`china_flow_counts`, C3) y los tipos de documento de su catálogo propio (`china_document_types`, C5)
│   ├── flujos-phase-roles.ts       # getPhaseFlowRoleGrants(parts | china): los roles concedibles en una fase de los flujos «por fase» y quién tiene la clave de mover (`parts.item.advance`, `china.unit.advance`: de ahí sale `advanceHolders`)
│   ├── flujos-out-of-rule.ts       # H3: getOutOfRuleByPhase(supabase, flujo) — quiénes están «fuera de regla» en cada fase (vehicle_out_of_rule / china_unit_out_of_rule / part_item_out_of_rule, 25 por fase), `FlujosData.outOfRule`; un error lanza. `getOutOfRuleVisibility(flujo)`: cuánto de la fase ve quien mira (`all`/`some`/`none`)
│   ├── flujos-roles.ts             # getFlowRoleGrants: las dos tablas puente + los roles no-sistema con su dominancia y el motivo cuando no se dominan (A7b)
│   ├── flow-settings.ts            # getFlowSettings(flujo): las reglas vigentes + updated_at (F1)
│   ├── flow-transport.ts           # T1: getFlowTransportOptions(flujo) (lo que ofrecen HOY los selectores, la RPC; la usan la tarjeta «Transporte» de USA y el drawer del repuesto) y getFlowTransportData (la oferta de cada flujo + entre qué se elige, para el bloque «Transporte»)
│   ├── flow-offer-impact.ts        # T1: getOfferingFlows — en cuántos flujos se ofrece un puerto o una naviera, para el aviso al borrarlo
│   ├── stale-policy.ts / stale-policy.client.ts  # la política de demora (¿encendida? + valor por defecto) para quien lee el umbral, en servidor y en navegador (F1)
│   ├── flujos-audit.ts             # getFlujosAudit(flujo): las acciones de configuración del flujo, desde audit_logs, acotadas por target_table (B2b)
│   ├── part-quote-config.ts        # B9: getPartQuoteConfig (versión vigente + últimas 10, tramos, cajas, tipos de pieza), canConfigPartQuote y denyUnlessCanConfigPartQuote — la clave parts.quote_config.write
│   ├── state-config-permissions.ts # canConfigStates + el gate de las server actions (vehículos: logistics.state_config.write; repuestos: flows.parts.write)
│   ├── exchange-rates.ts           # getExchangeRates (cache): el tipo de cambio para el topbar
│   ├── web-showcase.ts             # getWebShowcaseSwitches: show_usa/show_china/show_office — los leen /vehiculos y las 3 fichas
│   ├── roles.ts                    # getRolesAdminData: roles + catálogo de permisos + dominancia + flows (todo con readWithRetry)
│   ├── role-flows.ts               # getRoleFlowsData (R1): fases de los tres flujos, transiciones de USA y las cuatro tablas puente de concesiones (USA ×2, China, Repuestos), con readWithRetry
│   ├── equipo.ts                   # getEquipoData: profiles + roles/asignaciones + importer + cartera de leads por persona
│   ├── ports.ts                    # getPortsData: todos los puertos, ordenados por nombre; getPortsDefaultCountry: la capa global del predeterminado
│   ├── web-articles.ts             # getWebArticlesData (listado + opciones), getWebArticleById, getWebArticleFormOptions (autor stale incluido)
│   └── web-article-cover.client.ts # fetch/compresión/subida de portada e imágenes del cuerpo desde el browser — `*.client.ts`, no `server-only`
├── actions/
│   ├── form-helpers.ts             # num()/s(): parseo de FormData compartido por las actions
│   ├── role-actions.ts             # createRole/updateRole/deleteRole/setRolePermissions (4 de las 6 RPC del RBAC)
│   ├── settings-actions.ts         # updateQuoteSetting (enruta: versión o app_settings), updateDollarRates, updateRegistrationOpen, updateVisitedTtl, updateCompanyInfo, updatePortsDefaultCountry
│   ├── vehicle-state-actions.ts    # CRUD completo de vehicle_states/vehicle_state_transitions + reorderStates (arrastre) + setTransitionRoles/setStateRoleRule (A7b); un patch auditado cubre todos los campos de negocio
│   ├── flow-transport-actions.ts   # T1: setFlowTransportOffer → set_flow_transport_offer (reemplaza la oferta ENTERA; gate: la clave de configurar el flujo; PT409)
│   ├── china-unit-state-actions.ts  # C1: la gemela de part-state-actions para China (once RPC *_china_unit_state*), gate flows.china.write — con `addChinaUnitStateWait` (C6: la pantalla ofrece las esperas a una fase de Repuestos)
│   ├── part-state-actions.ts       # B2b: las gemelas de las dos de arriba para repuestos (mismas firmas, once RPC *_part_state*), gate flows.parts.write — sin roles por transición ni catálogo de documentos
│   ├── part-quote-config-actions.ts # B9: savePartQuoteSettings (AGREGA una versión, con el redondeo), create/update/deletePartBracket, create/update/deletePartBoxRate y create/update/deletePartBoxSize — escrituras directas por RLS, sin RPC; el solape lo dice la base y su mensaje llega tal cual
│   ├── requirement-impact-actions.ts # H3: previewRequirementImpact(flujo, fase, candidato) — «¿cuántos quedarían fuera de regla?» (`*_requirement_impact`), sólo lectura; la página la pasa con `bind` por flujo
│   ├── phase-container-actions.ts  # H9: setPhaseContainerWindow(flujo, fase, permitir, updated_at) → set_phase_container_window (la marca «Se puede asignar contenedor», en los tres flujos; gate: la clave de configurar ESE flujo; PT409); la página la pasa con `bind` por flujo
│   ├── customs-config-actions.ts   # H8/H13: setPhaseCustomsWindow (la ventana de la declaración, USA, PT409) y «Se usa como» de los dos catálogos (setExpenseCategoryPurpose, setDocumentTypePurpose)
│   ├── state-requirement-actions.ts # requisitos por fase (documento o dato, A6) + su forma (set_state_requirement_shape) + catálogo documental (crear/renombrar/jubilar/reordenar y borrar sólo huérfanos)
│   ├── formula-actions.ts          # saveFormulaDraft/publishFormulaDraft/revertFormulaVersion — escriben quote_formula_versions
│   ├── tax-actions.ts              # CRUD de tax_vehicle_types y tax_ice_brackets (payloads tipados)
│   ├── transport-actions.ts        # CRUD de transport_routes/transport_rates (payloads tipados); price_20/price_40 de la ruta `dealer` sólo si vienen
│   ├── depreciation-actions.ts     # CRUD de quote_depreciation_factors; alta = upsert que reactiva, baja = lógica (is_active)
│   ├── port-actions.ts             # CRUD de ports (createPort/updatePort/deletePort/togglePortAvailability) — sin cambios desde el rediseño
│   ├── ports-default-actions.ts    # setPortsDefaultCountry — 'use server', escribe la cookie personal, calco de setPerspective()
│   ├── equipo-actions.ts           # grantRole/revokeRole/setUserBlocked/reassignAdvisor/setImporterProfile/setPublicProfile/updatePublicProfile (con test)
│   ├── invitation-actions.ts       # inviteMember/resendInvitation/revokeInvitation: RPC con la sesión + cliente de servicio sólo después (con test)
│   ├── web-articles-actions.ts     # createWebArticle/updateWebArticle/deleteWebArticle/setWebArticlePublished + cleanupOrphanWebArticleObjects
│   └── web-article-categories-actions.ts # createWebArticleCategory/updateWebArticleCategory/setWebArticleCategoryActive/reorderWebArticleCategories — no hay delete: "jubilar" (is_active) es la única baja
└── components/
    ├── puertos-loader.tsx           # PuertosLoader: dynamic(..., {ssr:false}) sobre PuertosScreen — MapLibre toca `window` al importarse
    ├── puertos/                     # pantalla de puertos (ruta propia /configuracion/puertos)
    │   ├── index.ts                 #   barrel
    │   ├── puertos-screen.tsx       #   PuertosScreen: dueño del estado (país activo, selección, búsqueda, más cercano, los dos modales)
    │   ├── country-tabs.tsx         #   pestañas de país con conteo — siempre derivadas de los datos, nunca una lista fija
    │   ├── country-picker.tsx       #   selector para navegar a un país sin puertos todavía — opciones de world.topo.json, no una lista a mano
    │   ├── ports-search-field.tsx   #   el campo + debounce 220ms; la lógica de qué reconoce vive en lib/port-search.ts
    │   ├── nearest-port-card.tsx    #   tarjeta "Puerto más cercano" — vacío / con resultado / sin ningún disponible
    │   ├── default-country-panel.tsx #  panel colapsable de país predeterminado (global + personal)
    │   ├── political-map.tsx        #   el mapa de la pantalla: dressing político (vía el hook) + clic para más cercano + "placing" al crear/editar
    │   ├── area-editor.tsx          #   el editor de áreas — el bloque de terra-draw movido tal cual de `27a21ff5`, sin reescribir
    │   ├── expand-map-modal.tsx     #   "Ampliar mapa": mismo mapa en grande + lista de puertos ⇄ editor de área del seleccionado
    │   ├── map-legend.tsx           #   leyenda del mapa
    │   └── ports-table.tsx          #   tabla "Puertos de <País>", mismas acciones de fila de siempre
    ├── hub/                         # el hub de /configuracion
    │   ├── index.ts                 #   barrel
    │   ├── config-hub.tsx           #   ConfigHub: arma la data, decide qué se ve por rol/permiso
    │   ├── section-card.tsx         #   SectionCard: una tarjeta de la grilla "Secciones"
    │   ├── company-info-card.tsx    #   CompanyInfoCard: lectura + botón Editar que revela CompanyInfoForm
    │   └── clear-visited-card.tsx   #   ClearVisitedCard: fila compacta que llama a la action de perfil (ver Dependencias)
    ├── flujos/                      # pantalla de flujos de estado (ruta propia /configuracion/flujos)
    │   ├── index.ts                 #   barrel
    │   ├── flujos-screen.tsx        #   FlujosScreen: dueño del estado (vista, selección, busy/error); `kind` = el flujo (B2b)
    │   ├── flow-tabs.tsx            #   B2b: selector Vehículos / Repuestos — enlaces a ?flujo=, sólo las pestañas que la persona ve
    │   ├── part-role-rule-section.tsx #   B2b: «Quién puede mover un repuesto hasta acá» — sólo por fase, sin exención de dueño/admin
    │   ├── flow-checks.tsx          #   franja «Revisar»: lo que está mal, contado sobre los mismos arrays
    │   ├── flow-chain.tsx           #   vista «El camino»: filas de 5 nodos + salidas + jubiladas
    │   ├── flow-node.tsx            #   un nodo de la cadena, con sus requisitos desplegados
    │   ├── flow-list.tsx            #   vista «Lista»: 7 columnas (6 en repuestos: sin «Umbral»)
    │   ├── flow-history.tsx         #   vista «Historial de cambios», sobre audit_logs
    │   ├── flow-inspector.tsx       #   panel lateral: editar la fase seleccionada (incluida la sección «Contenedor», H9, en los tres flujos)
    │   ├── role-rule-section.tsx    #   «Quién puede mover un vehículo hasta acá»: la regla de la fase + una tarjeta por transición de entrada (A7b)
    │   ├── role-rule-editor.tsx     #   borrador asesor sí/no + roles adicionales, con avisos en vivo y roles no dominados deshabilitados con motivo (repuestos: sin casilla de asesor y con los roles de sistema)
    │   ├── rule-summary.tsx         #   la regla efectiva leída: «Siempre pueden: Dueño y admin» + asesores + roles adicionales
    │   ├── expense-categories-modal.tsx #   H13: «Categorías de gasto» — lista mínima con «Se usa como» (sin alta, renombre ni borrado)
    │   ├── out-of-rule-section.tsx  #   H3: «Fuera de regla» del inspector — quiénes están en la fase sin cumplir lo que pide, con enlace a su ficha
    │   ├── state-requirements-section.tsx  #   «Qué pide para entrar»: documento (formatos+cantidad) o dato (A6) + renombre del tipo de documento
    │   └── new-state-form.tsx       #   alta de fase, en Modal
    ├── cotizador-repuestos/         # B9: la sección «Repuestos» de /configuracion/cotizacion
    │   ├── part-quote-config-section.tsx #  PartQuoteConfigSection: compone las tres tarjetas (la dibuja la página sólo con parts.quote_config.write)
    │   ├── box-sizes-table.tsx      #   los tamaños de caja estándar (B9, planillas): BoxSizeRow · AddBoxSizeRow
│   ├── quote-settings-card.tsx  #   factor de importados + recargo de locales + redondeo de locales: edita un borrador y «Guardar nueva versión» AGREGA una fila; historial colapsable
    │   ├── brackets-table.tsx       #   logística por tramo: dueña de las escrituras (run → toast con el texto de la base → router.refresh)
    │   ├── bracket-row.tsx          #   un tramo, celda por celda (XCell para más de / hasta / logística, selector de moneda, activo, borrar)
    │   ├── add-bracket-row.tsx      #   alta de un tramo: «Más de» sigue al último tramo activo de la moneda
    │   ├── box-rates-table.tsx      #   caja por tipo de pieza: dueña de las escrituras
    │   ├── box-rate-row.tsx         #   una caja (XCell + moneda + borrar)
    │   ├── add-box-rate-row.tsx     #   alta: sólo ofrece los tipos activos sin caja en la moneda elegida
    │   ├── config-number-cell.tsx   #   el núcleo de XCell en modo tabla; sólo llama a onCommit si el número cambió
    │   └── currency-select.tsx      #   selector USD | BOB
    ├── roles/                       # pantalla de roles y permisos (ruta propia /configuracion/roles)
    │   ├── index.ts                 #   barrel
    │   ├── roles-admin.tsx          #   RolesAdmin: dueño del estado (selección + cambios pendientes)
    │   ├── role-list.tsx            #   RoleList: filas con RoleBadge, contadores y acciones
    │   ├── role-form-modal.tsx      #   RoleFormModal: alta (plantilla + matriz) y edición de metadatos
    │   ├── role-flows-block.tsx     #   RoleFlowsBlock (R1): por flujo, Ver · Configurar · Mover del rol y de dónde sale; presentacional
    │   └── permission-matrix.tsx    #   PermissionMatrix: catálogo por módulo, un Switch por clave, filtro «Todas · Las que tiene · Las que no tiene» y conteo
    ├── equipo/                      # pantalla de equipo (ruta propia /configuracion/equipo)
    │   ├── index.ts                 #   barrel
    │   ├── equipo-screen.tsx        #   EquipoScreen: dueño del estado (búsqueda, filtro, drawer, importer modal)
    │   ├── invite-member-modal.tsx  #   «Invitar persona»: correo + rol base (los no dominados, deshabilitados)
    │   ├── pending-invitations.tsx  #   «Invitaciones pendientes»: Reenviar / Revocar, «Enlace vencido», paginada (?invitaciones=N)
    │   ├── equipo-filters.tsx       #   buscador (ListSearch) + píldoras de filtro por rol/bloqueado con conteo
    │   ├── equipo-table.tsx         #   tabla desktop (DataTable): Persona/Rol/Puede/Cartera
    │   ├── equipo-card-list.tsx     #   tarjetas mobile, mismo contenido que la tabla
    │   ├── person-drawer.tsx        #   detalle de una persona: roles, cartera, dar de baja/bloqueo
    │   ├── role-editor.tsx          #   rol base (select) + roles aditivos (píldoras), dentro del drawer
    │   ├── public-profile-card.tsx  #   «Perfil público del sitio»: dueño del interruptor; monta el checklist y (sólo asesores) los campos
    │   ├── public-profile-checklist.tsx #   «Aparece en la página de asesores: Sí/No» y por qué no — presentacional, sobre publicProfileSiteChecks()
    │   ├── public-profile-fields.tsx #   formulario de datos públicos (handle, cargo, WhatsApp, especialidades, desde, orden); valida en vivo con la función del servidor
    │   └── importer-modal.tsx       #   fijar "El Importador" (perfil receptor por defecto)
    ├── guias/                       # editor de guías, a pantalla completa (route group `(editor)`, ver más abajo)
    │   ├── index.ts                 #   barrel — lo importan solo las 4 páginas de sitio-web/guias
    │   ├── guias-screen.tsx         #   listado (ruta `(dashboard)/…/guias`): publicar/despublicar, borrar, reordenar
    │   ├── article-list.tsx         #   filas del listado
    │   ├── categories-screen.tsx    #   pantalla de categorías (no rediseñada: fuera del mockup)
    │   ├── category-list.tsx        #   filas de categorías
    │   ├── category-form-modal.tsx  #   alta/edición de una categoría
    │   ├── article-form.tsx         #   ArticleForm: `key={article?.id ?? 'new'}` + ArticleFormFields, dueño de TODO el estado del editor
    │   ├── article-form.test.tsx    #   no arrastra estado de una guía a otra al re-renderizar (título/cuerpo)
    │   ├── article-body-editor.tsx  #   Tiptap: config, pegado, imágenes — mismo path desde antes del rediseño (el test lo mockea así)
    │   ├── body-toolbar.tsx         #   la barra de formato sticky — fuera del barrel, solo la importa article-body-editor.tsx
    │   ├── inline-prompt.tsx        #   los dos formularios inline (enlace, texto alternativo) — ídem
    │   └── article-editor/          #   presentación pura del editor a pantalla completa, barrel propio
    │       ├── index.ts             #     barrel
    │       ├── editor-header.tsx    #     ←, kicker/título/chip, indicador, Escribir/Sitio, Ajustes, «⋯», primario
    │       ├── editor-more-menu.tsx #     «⋯»: copiar URL / abrir en el sitio / eliminar — colapsa con menos de 2 ítems
    │       ├── save-indicator.tsx   #     lee saving/error/dirty, no escribe nada
    │       ├── article-canvas.tsx   #     árbol estable alrededor del cuerpo — Escribir y Sitio son huecos condicionales, nunca dos componentes
    │       ├── site-page-header.tsx #     cabecera de la pestaña Sitio, mismo orden que el sitio público
    │       ├── editor-status-bar.tsx #    palabras · minutos · /guias/slug
    │       ├── settings-panel.tsx   #     las 5 secciones de abajo, montado dos veces (aside desktop / hoja inferior mobile)
    │       ├── publication-section.tsx #  chip de estado + Despublicar + Categoría + Firma (autor)
    │       ├── cover-section.tsx    #     portada, con arrastrar y soltar
    │       ├── slug-section.tsx     #     dirección — bloqueada si `published_at != null`
    │       ├── seo-section.tsx      #     título/descripción SEO + vista del resultado de búsqueda
    │       └── file-status-section.tsx #  palabras, lectura, último cambio, primera publicación
    └── subs/                        # managers reutilizados por el hub + un atajo consumido por el topbar
        ├── dollar-inputs.tsx        # DollarInputs: edición rápida de tipo de cambio (oficial/paralelo)
        └── settings/
            ├── visited-ttl-form.tsx        # VisitedTtlForm: caducidad del "visto" (fila compacta del hub)
            └── company-info-form.tsx       # CompanyInfoForm: el formulario real que CompanyInfoCard revela al editar
```

## Flujo de datos

**El hub** (`src/app/(dashboard)/configuracion/page.tsx`) hace
`requireRole('admin', 'owner')` y monta `ConfigHub` (Server Component), que
llama `getConfigHubData()` + `getEffectivePermissions()` +
`getConfigHubMetadata({isOwner, canReadRoles})` en paralelo. Arma tres
bloques: la fila de datos del negocio + controles rápidos (gateada por rol,
ver `ConfigHub` para el detalle exacto de qué ve un admin vs. un owner) y la
grilla "Secciones" (una tarjeta por ruta a la que el usuario tiene acceso).
Cada control rápido llama su action, si hay error lo muestra inline, si no
`router.refresh()` — mismo patrón en las tres, sin optimismo.

**`/configuracion/cotizacion`** hace su propio `requireRole('admin',
'owner')` y llama `getCotizacionConfigData()`. La query sólo trae el historial
de los 3 orígenes cuando `canSeeQuoteFormulas()` permite montar
`FormulasAdmin` (de `cotizaciones`) con las tres actions de
`formula-actions.ts`. Éstas
revalidan `/configuracion/cotizacion` +
`/configuracion` (el hub muestra la versión publicada como metadato) +
`/cotizaciones/nuevo`.

**`/configuracion/flujos`** gatea por **clave** (B2b, §5.3 de
`docs/repuestos-y-flujos.md`), y tiene **tres pestañas** (**USA · China · Repuestos**;
China entró con C1, `docs/flujos-por-origen.md` §1.3) que se eligen con `?flujo=usa` (o
`?flujo=vehiculos`, que sigue funcionando como alias), `?flujo=china` o `?flujo=repuestos`
(`FlowTabs`: enlaces, no estado de cliente — cada flujo se renderiza en el servidor con sus
propias tablas).
`lib/flow-access.ts` lo decide, puro y con tests:

- **Edita** cada pestaña quien tiene _su_ clave: `logistics.state_config.write`
  (USA, hoy `admin` y `owner`), `flows.china.write` (China, sólo dueño y admin: decisión #5
  de §14) o `flows.parts.write` (repuestos).
- **Ve** una pestaña quien la edita, y además dueño y admin aunque no la tengan
  (solo lectura: la configuración es lo que explica por qué algo está trabado).
  Un rol aditivo sobre asesor que sólo tiene `flows.parts.write` (o `flows.china.write`)
  entra y ve **sólo** esa pestaña.
- Un `?flujo=` que la persona no puede ver (o uno desconocido, o ninguno) **cae a
  la pestaña que sí puede ver**: ni 404 ni una pantalla vacía. `notFound()`
  sólo si no ve ninguna. La perspectiva simulada se respeta (el rol sale de
  `getPerspective()` y las claves de `getEffectivePermissions()`).

Desde `20260912110000` (2026-09-12, docs/DECISIONES.md "Admin administra
`/configuracion/flujos` igual que el dueño") el admin administra el flujo de
vehículos igual que el dueño — antes `requireRole('owner')` lo rebotaba al panel
sin explicación. Llama `getFlujosData()` (o `getPartFlowData()`) +
`getFlujosAudit(flujo)` y monta `FlujosScreen`, que arma el modelo con
`lib/flow-model.ts` (puro, testeado).

**«Fase de llegada» (B5, §8; en «Conexiones» desde E3; también China desde C6).** Los flujos de
**vehículos** (capacidad `arrivalMarker`: USA y China) tienen una fase que cuenta como llegada para
repuestos (`vehicle_states.counts_as_parts_arrival`, vía `update_vehicle_state`; y
`china_unit_states.counts_as_parts_arrival`, vía `update_china_unit_state`, C6): a lo sumo una por
flujo, y elegir otra desmarca la anterior en la misma transacción. Se elige en el bloque
**«Conexiones»** de los ajustes del flujo —un selector «Fase de llegada del vehículo» (en China,
«… de la unidad») con «Ninguna»—, no ya con una casilla en el inspector de cada fase (E3, §3.7).
De ella sale la fecha de llegada que ve cada proyecto de repuestos (de un vehículo USA o de una
unidad China): la primera entrada del historial a **esa fase exacta**, así que reordenar fases no la
mueve. Los textos del selector nombran lo que recorre el flujo (`nounForms`). En repuestos no
existe: es el flujo que la mira.

**Un motor, tres flujos: `FLOW_STRUCTURE` y las reglas (B2b, F1; §1.3 y §4 de
`docs/flujos-por-origen.md`).** `FlowKind` es `'usa' | 'china' | 'parts'` (se
llamaba `'vehicles'`). `FLOW_STRUCTURE` en `flow-model.ts` es el **cableado** de cada
flujo —cómo se mueve, qué datos evalúa, dónde vive su catálogo de documentos, su
sustantivo—; ni el inspector ni la pantalla comparan `kind === 'parts'`, preguntan
ahí. Lo que el dueño enciende y apaga son **cuatro reglas** (`lib/flow-rules.ts`):
participación en logística, alerta por demora, vitrina del sitio y portal del
cliente. Cada una está **soportada** (cableado: el flujo tiene las columnas por fase
y quien la lea; USA las cuatro y China la demora desde D1, `FLOW_SUPPORT` espejo de `_flow_supports`) y
**encendida** (dato, `flow_settings`; sin fila vale el valor de hoy: USA con las
cuatro, los demás con ninguna). La página las lee con `getFlowSettings(flujo)` y se
las pasa a `FlujosScreen` (`settings`), que decide qué secciones del inspector y qué
columna de la vista Lista existen; el chequeo de «umbral» de «Revisar» sólo corre con
la alerta encendida. El panel **«Ajustes del flujo» → Reglas** (`FlowSettingsPanel`,
a la vista y no plegado) las muestra: una regla no soportada se ve apagada, sin
interruptor y con su motivo (Repuestos: las cuatro; China: las otras tres); una regla de marca
**encendida con fases marcadas no se apaga desde acá** —dice cuáles desmarcar (la
base lo rechaza igual con `23514`)—; la demora pide confirmar y cuenta qué cambia
mañana. Escribe `setFlowRule` → `set_flow_rule` (gate: la clave de configurar ese
flujo; `PT409` si la fila cambió; audita `flow_settings_updated`). Un trigger en
`vehicle_states` rechaza marcar una fase con la regla apagada.

**La llegada para el cliente (H19, `docs/DECISIONES.md` 2026-10-05).** Al final de
**Reglas**, sólo en USA, una regla que no es un interruptor sino una fase: «Para el
cliente, el vehículo llegó al entrar a: [fase]» (`flow_settings.client_arrival_state_id`,
con un `CHECK` que la deja sólo en `usa`). El portal del cliente
(`web.portal_snapshot`) dice «Llegó a destino el…» con la primera entrada del
vehículo a esa fase. Una regla y no una marca por fase: la llegada es una sola fase
por flujo y no hay que impedir dos marcas. Escribe `setFlowClientArrival` →
`set_flow_client_arrival` (la misma clave, sólo fases activas, `PT409`, idempotente,
audita `flow_settings_updated` con la fase por nombre, `client_arrival`). Si la fase
se borra la vacía la FK; si se jubila, `trg_vehicle_states_client_arrival_retired`.
«Revisar» avisa (`llegada-cliente`, `buildClientArrivalChecks`) cuando está vacía y
hay vehículos con referencia de embarque (`FlujosData.shipmentReferenceCount`). La
fila y el aviso sólo aparecen si la página pasa `settings.clientArrivalStateId`.

**El umbral de demora sale de un solo lugar (F1, docs/DECISIONES.md 2026-10-03).**
`flow_stale_threshold(flujo, propio)` en SQL y su espejo `effectiveStaleThreshold` en
`lib/stale-policy.ts` devuelven 0 —«sin alerta»— con la regla apagada, y el propio o el
valor por defecto de `app_settings` si no. Lo usan el cron, el dashboard del admin, el
panel de logística, el cuello de botella y el explicador; esta pantalla sólo muestra el
umbral _configurado_. Un test de `sql-parity` impide que otro archivo lo calcule por
su cuenta.

**La oferta de transporte (T1; §5 de `docs/flujos-por-origen.md`).** Debajo de
**Reglas**, «Ajustes del flujo» tiene el bloque **Transporte**: qué puertos de origen,
qué puertos de destino y qué navieras ofrecen los selectores del flujo —o «Sin
restricción»—, y si la oferta es de otro flujo («Compartida con USA»). Son dos tablas
(`flow_transport_ports`, con `role` origen/destino, y `flow_transport_carriers`) más
`flow_settings.transport_offer_from`, y **sin política de escritura**: se cambian y
se auditan como una sola cosa por `set_flow_transport_offer` (gate: la clave de
configurar ese flujo; `PT409`; audita `flow_transport_offer_updated` con el antes y el
después **por nombre**). Reglas: **una lista vacía no restringe** (se ofrece todo, como
hoy, por eso no hay backfill); cada lista se evalúa por separado; **nunca se ofrece un
puerto no disponible ni una empresa privada**; compartir es de **un solo nivel**
(la RPC y un trigger lo impiden: ni usar la oferta de un flujo que a su vez comparte,
ni compartir mientras otro comparte con éste); y **lo ya guardado se respeta**: la
oferta filtra lo que se ofrece, no lo que se guardó, así que cambiarla nunca deja un
dato inválido. El modal «Editar la oferta» (`FlowTransportModal`) agrupa los puertos por
país (`groupPortsByCountry`, genérico sobre filas chicas) en dos columnas y elige las
navieras de la categoría marcada; las listas propias de un flujo que comparte quedan
guardadas, apagadas y sin leer. **Quien lee lo que se ofrece** es otra RPC,
`flow_transport_options(flujo)` (`DEFINER`: las empresas son de admin y dueño por RLS),
con la clave de **editar el transporte** de ese flujo (`logistics.transport.write`,
`parts.project.write`, `china.unit.write`): la usan la tarjeta «Transporte» de USA, el drawer del
repuesto y la tarjeta «Transporte» de la ficha de la unidad China (`getFlowTransportOptions`). **`flow_transport_carrier_candidates(flujo)`** es la
tercera, y **el documento no la lista**: el modal elige entre las navieras de la
categoría marcada, `flow_transport_options` devuelve lo que se ofrece hoy (no entre
qué se elige) y quien configura Repuestos puede ser un rol aditivo que no es admin y
no lee `contact_companies`. Gate: la clave de configurar el flujo, o ser dueño o admin
(la misma gente que ve la pestaña); sólo lee. `deletePort` y la ficha de una empresa
suman «se ofrece en N flujos» a su mensaje de impacto (`getOfferingFlows`): la FK es
`CASCADE` y, si era el único de una lista, ese selector vuelve a ofrecer todo.

En repuestos **no existen** «cuenta como llegada» ni, hoy, ninguna de las cuatro
reglas; los roles son **sólo por fase y sin exención** (§4.3):
`PartRoleRuleSection` reusa el `RoleRuleEditor` de A7b (sin casilla de asesor,
con los roles de sistema) y avisa **«nadie puede mover hasta acá»** cuando una
fase queda restringida a roles que ninguna persona con `parts.item.advance`
tiene (`lib/part-role-rules.ts`, con `advanceHolders` que sale de `user_roles ⋈
role_permissions`). «Qué pide para entrar» es también **lo que no se vacía mientras la entidad siga en la fase** (H2,
`docs/DECISIONES.md`, 2026-10-04): un requisito **bloqueante** de dato o de documento ya no se puede
dejar vacío ni quitar desde la propia entidad —lo rechaza la base, nombrando la fase y el requisito—,
y uno que **sólo avisa** no frena. Agregar un requisito (o pasarlo a bloqueante) con gente adentro
no los saca de la fase: queda **«fuera de regla»** y desde H3 (`docs/DECISIONES.md`, 2026-10-05) se ve — ver
«Fuera de regla» abajo. «Qué pide para entrar» ofrece **documento y dato** (el dato sale de
`PART_FLOW_FIELDS`, desde B3b; con una lista vacía ofrecería sólo documento, como
hizo en B2b), y no ofrece renombrar el tipo: el catálogo de documentos de
repuestos vive en `/repuestos/catalogos` (`parts.catalog.write`), y el botón de
la pantalla es un enlace allí.

**Fuera de regla (H3, migración `20261005100000`).** Una entidad parada en una fase sin cumplir lo que ésta pide de forma
bloqueante —un dato o un documento— está «fuera de regla», evaluado con **el mismo evaluador que la RPC de cambio de fase**
(quien figura en P es quien esa RPC no dejaría entrar a P por requisitos; sin las esperas —H10—, los repuestos en stock, los
`project.*` y los vehículos en la papelera). Se llega así por un requisito agregado o vuelto bloqueante con gente adentro, un
documento rechazado en la revisión, el transporte heredado que vacía otro flujo, una cantidad de archivos por encima del tope
o una forma cambiada. **No se lo saca de la fase ni se frena nada**: se lo muestra, en dos lugares:

- **El inspector de la fase** (`OutOfRuleSection`, entre «están acá ahora» y «Qué pide para entrar»): «3 vehículos fuera de regla», con
  un enlace a la ficha de cada uno y lo que le falta (`Falta: Naviera, DUI (0 de 1)`), hasta `OUT_OF_RULE_PHASE_LIMIT` (25) por fase y
  «y N más». Sale de `vehicle_out_of_rule` / `china_unit_out_of_rule` / `part_item_out_of_rule` (`queries/flujos-out-of-rule.ts`, una
  llamada por pestaña; **un error lanza**, no cae a «nadie»). **Sólo trae lo que quien mira puede ver**: no es el conteo de «están acá
  ahora» (otro lector, con otro gate), así que puede haber menos nombres que entidades arriba. Sin nadie fuera de regla **y viendo todo
  lo de la fase** no se monta. **Cuando quien mira no ve a todos** (`FlujosData.outOfRuleVisibility`, de `getOutOfRuleVisibility`: el
  mismo gate que el lector, con las claves reales —USA `logistics.read.all`, China `china.unit.read`, Repuestos `parts.project.read`—),
  el bloque dice que la lista no cubre lo que no ve (`outOfRuleUnseenNote`) y se monta aunque no haya a quién nombrar: sin la clave, «Hay
  5 unidades acá que no ves con tus permisos…» (el 5 es el de «están acá»); en USA, que ve los suyos, «puede haber más vehículos que no
  ves». Una lista vacía junto a «5 están acá» ya no se lee como «los 5 cumplen». No nombra ni cuenta más de lo que «están acá» ya cuenta.
- **«Revisar»** suma **una línea por fase con entidades fuera de regla** (`buildOutOfRuleChecks`: «“Embarcado”: 3 unidades fuera de
  regla»), en rojo, y la línea abre esa fase en el inspector (`FlowCheck.stateId`, `FlowChecks onOpenPhase`). Sale de la MISMA lista que
  el inspector, así que la cantidad es la de su título; no hay un «todo bien» verde (quien mira puede no ver a todos).
- **El aviso al volver bloqueante, agregar o cambiar la forma de un requisito** dice cuántos quedarían fuera de regla (`impactSentence`,
  `lib/phase-out-of-rule.ts`): el confirm de «Hacer que bloquee» (con la forma guardada del requisito), el formulario de alta («Si
  después lo hacés bloquear: …», porque el alta nace «sólo avisa») y, en un documento que **ya bloquea**, el cambio de su forma (confirma
  sólo si alguien queda afuera). El número lo calcula la base (`*_requirement_impact`, la server action `previewRequirementImpact`,
  `bind` por flujo en la página) para un requisito existente o candidato; sin número —la pantalla no lo ofrece, la base falla, nadie
  adentro— el aviso es el de siempre. Una espera no cuenta (H10).

La ficha de cada entidad dice lo mismo en su idioma (`PhaseOutOfRuleNotice`, `src/components/ui`): ver `vehiculos`/`logistica`,
`china` y `repuestos`.

**La marca «Se puede asignar contenedor» (H9, migración `20261005120000`; `docs/auditoria-coherencia.md`, H9, y la
decisión del dueño del 2026-10-04).** Un interruptor **por fase**, en los tres flujos, dice dónde se puede asignar un contenedor
—y, en USA, la referencia de embarque (booking / BL)—: la columna `allows_container_assignment` de `vehicle_states`,
`china_unit_states` y `part_states`, una marca más de la fase como la vitrina o la llegada. Se enciende en el inspector, en la
sección **«Contenedor»** (no depende de ninguna regla de `flow_settings`: existe siempre), y los adaptadores
(`chinaStateAsFlowState`, `partStateAsFlowState`) la pasan tal cual, así que `vm.state.allows_container_assignment` existe en
los tres.

- **El valor inicial es `true` en todas las fases** (las que hay y las que se creen). Es el único valor con el que nada de lo que
  hoy se puede hacer empieza a fallar sin que alguien toque la configuración: producción tiene contenedores puestos en
  cualquier fase, y cualquier otro valor inicial los dejaría de golpe fuera de regla. **Apagarla restringe**: el dueño apaga las
  fases donde no quiere que se asigne.
- **Quién la hace cumplir es la base, no la pantalla.** Fuera de las fases con la marca encendida, un trigger rechaza (`23514`,
  con la fase nombrada) poner, cambiar o vaciar el contenedor: en USA `vehicle_transport.container_number` **y**
  `booking_reference`; en China `china_unit_transport.container_number` (y `set_china_container_transport` rechaza editar un
  contenedor que tiene una unidad en una fase apagada); en Repuestos el contenedor **efectivo** del repuesto, incluido pasar o
  quitar «Viaja con el vehículo». **Lo que ya tenía se conserva**, y el resto del transporte (naviera, puertos, fechas) sigue
  editándose. Qué no se hace cumplir a propósito (el transporte heredado, la referencia de China, la papelera) está en el
  encabezado de la migración.
- **La escritura es la RPC `set_phase_container_window(flujo, fase, permitir, updated_at esperado)`** (acción
  `setPhaseContainerWindow`, `bind` por flujo en la página; `onSetContainerWindow` en `FlujosActions`). Gate: la clave de
  configurar ese flujo (`logistics.state_config.write`, `flows.china.write`, `flows.parts.write`; `42501`), `PT409` si el
  `updated_at` **de la fase** que leyó la pantalla ya no coincide, sin cambio real no escribe ni audita, y con cambio deja una
  fila `state_updated` con `{"allows_container_assignment": viejo}` → `{…: nuevo}` (`target_table` de la fase). **Es una RPC
  propia y no una clave más de `update_vehicle_state` / `update_china_unit_state` / `update_part_state`** (ni de su
  `UpdateStatePatch`): esas tres fijan su cuerpo con tests de «sólo inserciones» (`vehicle-state-arrival`, `china-stale-bodies`)
  que una marca nueva no tiene por qué reabrir.
- **El inspector** (`FlowInspector`): con permiso de escribir, la casilla «Se puede asignar contenedor» (en USA «… y la
  referencia de embarque (booking / BL)»; en Repuestos aclara que incluye «Viaja con el vehículo»; los textos salen de
  `FLOW_STRUCTURE[kind].containerAssignment` y de `nounForms`); sin permiso —o con la pantalla sin la acción cableada—, un
  badge: sin color si se puede, `badge-copper` (informativo, no alarma) si no. Con la marca apagada y gente en la fase, una
  línea dice cuántos hay y que lo que ya tienen se conserva.
- **«Revisar»** (`buildFlowChecks`, 5.º argumento: todas las fases con su modelo; sin él, la cadena) suma el aviso
  **`contenedor-inalcanzable`** (rojo, sólo cuando hay algo que decir, siempre al final de la franja). Una fase **activa** P pide
  el contenedor para entrar —un requisito de dato **bloqueante** cuyo `field_key` es `transport.container_number` /
  `transport.booking_reference` (USA), `unit.container_number` (China) o `item.container_number` (Repuestos), la lista de
  `containerAssignment.fieldKeys`— y **ningún camino hacia ella pasa por una fase con la marca encendida**: se recorre el grafo
  de transiciones sólo entre fases activas; R son las alcanzables desde las iniciales sin pasar por P (las iniciales cuentan);
  hay camino bueno si alguna Q de R, distinta de P, tiene la marca encendida y desde ella se llega a P. Una P inicial no avisa
  (nadie «entra» a una inicial por la RPC de cambio de fase), un requisito que sólo avisa no cuenta, una fase jubilada no es
  camino. Una sola entrada: nombra la fase si es una, cuenta cuántas si son varias. Con la marca encendida en todas (el valor
  inicial) la franja es la de siempre.
- **La bitácora** (`field-labels.ts`: «Se puede asignar contenedor»). La RPC audita una fila `state_updated` con el `name` de la
  fase (como `update_vehicle_state`) y la marca vieja y la nueva en `old_data` / `new_data`, así que el historial se lee solo:
  «Estado actualizado · En puerto — Se puede asignar contenedor: sí → no».

**La declaración de aduana y «Se usa como» (H8 y H13, migración `20261005160000`; `docs/DECISIONES.md`, «El paso de
Nacionalización»).** Sólo USA (`FLOW_STRUCTURE[kind].customsDeclaration`):

- **La ventana**: la sección **«Declaración de aduana»** del inspector, con la casilla «Se puede meter o sacar de una
  declaración» (`vehicle_states.allows_customs_declaration`, nace encendida). Gemela de la de H9: RPC propia
  `set_phase_customs_window` (acción `setPhaseCustomsWindow`, `onSetCustomsWindow`), gate `logistics.state_config.write`,
  `PT409` contra el `updated_at` de la fase, fila `state_updated` («Se puede meter o sacar de una declaración: sí → no» en la
  bitácora). Quien la hace cumplir es la base (ver `logistica`, «Declaraciones»).
- **Las claves «Tiene DUI» y «Tributos pagados»** aparecen solas en «Qué pide para entrar → Dato» (son filas de `FLOW_FIELDS`,
  espejo de `_vehicle_state_requirement_fields()`).
- **«Revisar»** suma **`aduana-sin-acceso`** (rojo, `lib/customs-access-check.ts`): una fase activa, no inicial, que pide
  alguna de las dos de forma bloqueante, y entre los roles que pueden mover hacia ella (dueño y admin, el asesor si la regla lo
  nombra, los adicionales concedidos ahí y los que tienen `logistics.state.transition.any`, leídos de `phaseEntries`) hay alguno
  sin `logistics.read.all`: para quien no ve la logística del vehículo esas claves nunca se cumplen (la RPC no es un oráculo),
  así que queda frenado siempre. Los permisos de cada rol llegan en `FlowRoleGrants.logisticsAccess` (`getFlowRoleGrants`);
  sin ellos no se avisa.
- **«Se usa como»**: el botón **«Categorías de gasto»** abre la lista mínima (`ExpenseCategoriesModal`; `FlujosData.
expenseCategories`) con el selector por fila —hoy sólo «Tributos aduaneros»—, y el catálogo de documentos suma el mismo
  selector por fila («Comprobante de tributos»). Las dos RPC (`set_expense_category_purpose`, `set_document_type_purpose`) piden
  `logistics.catalog.write`, rechazan marcar cuando otra fila ya tiene la marca (`23505`, nombrándola: hay que desmarcar
  primero, como en Contactos) y auditan. Desmarcar la categoría de tributos se rechaza si deja a alguien de una fase que pide
  «Tributos pagados» sin cumplirla.

**Las filas de repuestos se adaptan, no se duplican pantallas.**
`lib/part-flow-data.ts` convierte `part_states`/`part_state_transitions`/
`part_state_requirements`/`part_document_types` a la forma de las de vehículos
(`partStateAsFlowState`, …): las columnas que sólo tienen sentido para
vehículos van con su valor neutro y ninguna sección que las use se renderiza;
`allowed_roles = null` en la transición dice, sin código aparte, «no tiene lista
propia: manda la fase». `FlujosActions` tiene opcionales las acciones que sólo
existen en vehículos (`onSetTransitionRoles`, las del catálogo de documentos);
la pantalla las llama con un `missingAction` que dice por qué en vez de no hacer
nada.

**Borrar una fase cuenta antes lo que se va.** Desde `20261002150000`
`delete_part_state` cascadea transiciones, requisitos y roles concedidos como
`delete_vehicle_state` (revierte la decisión 1 de B2a): el inspector lo anticipa
(«Al borrarla se van también 3 transiciones y 1 requisito»), el diálogo lo
repite y la auditoría guarda `transitions_removed` / `requirements_removed`.
`stateCascade(vm)` (puro) es la fuente de los tres. Sólo se rechaza la fase
inicial y, desde B3a, una fase con repuestos parados en ella o en su historial
(23514, mensaje legible). Los conteos por fase de la pestaña Repuestos salen de
una RPC de agregados (`part_flow_counts`, B4a), no de un `count` por la RLS.

**El historial se acota por `target_table`.** Las RPC de repuestos reutilizan los
verbos de las de vehículos y sólo las distingue `audit_logs.target_table`;
`getFlujosAudit(flujo)` filtra por `FLUJOS_AUDIT_TABLES[flujo]`, así que el
historial de un flujo no muestra las fases del otro.

Las mutaciones del flujo **pasan por RPC `SECURITY DEFINER`**, no por
PostgREST: la policy `"audit_logs: nadie inserta directo"` hace imposible
auditar desde una server action, así que mutación y fila de auditoría viven
juntas en la misma transacción SQL. Todas revalidan **`('/', 'layout')`**
además de su propia ruta, porque `vehicle_states` lo leen ~30 archivos
repartidos entre `(dashboard)` y `(logistica)`: con la ruta sola, renombrar
una fase dejaba el nombre viejo en el tablero y en Medición.

`update_vehicle_state` acepta un patch JSON con allowlist y un `updated_at`
esperado; aborta con `PT409` (el conflicto de edición concurrente, HTTP 409; no `40001`: PostgREST lo reintentaría 60 s — ver `@/lib/db-conflict`) si no coincide. El JSON distingue campo ausente
(no tocar) de `null` explícito (limpiar descripción, icono, umbral propio o
copy del portal), así el inspector edita todos los campos de negocio de
`vehicle_states` sin abrir un `.update(patch)` arbitrario. La RPC bloquea la
fila antes de comparar y audita el estado completo antes/después: nombre,
descripción, color, icono, inicio/final, roles, orden, activa, fase logística,
umbral, vitrina y portal.

**Reordenar es su propia RPC, y su «esperado» es la lista entera.**
`reorderStates()` → `reorder_vehicle_states(p_ids, p_expected_updated_at)`
(`20260915140000`): un arrastre es UN acto, así que es una llamada, una
transacción y **una** fila de auditoría (`state_order_updated`, sin `target_id`
— el sujeto es la lista, no una fase). Hacerlo con N `update_vehicle_state`
serían N filas de auditoría por gesto, y el `limit 40` de `getFlujosAudit()`
haría que un solo arrastre de la cadena se comiera casi la mitad del historial
visible.

Tres cosas que hay que saber antes de tocarla:

- **Permuta los `sort_order` que los ids ya ocupan; no renumera a 0..N-1.** La
  pantalla arrastra **uno** de los tres grupos de `buildFlowModel()`, pero los
  tres comparten una sola secuencia y están entrelazados («Subasta perdida»
  vive en 35, entre las fases 34 y 36 de la cadena; «Cancelado» en 999 es un
  centinela de «siempre al final»). Renumerar el grupo arrastrado movería en
  silencio a todo lo que nadie tocó.
- **Una lista parcial es el caso normal**, no un error: el contrato es «permutá
  exactamente estos ids entre sus propios huecos». Se rechazan ids repetidos
  (`23514`) e inexistentes (`23503`); menos de dos ids es un no-op.
- **`p_expected_updated_at` es el máximo `updated_at` de las filas
  reordenadas** (`expectedListVersion()` de `lib/state-reorder`), y el
  `FOR UPDATE ORDER BY id` de adentro es lo que lo hace sano: sin él, dos
  arrastres simultáneos pasan los dos el chequeo y sus UPDATE se intercalan.

`lib/state-reorder.ts` es el mismo cálculo en puro, para repintar al soltar sin
esperar al servidor; `state-reorder.sql-parity.test.ts` fija los dos contra el
catálogo para que no puedan divergir. Ver `docs/DECISIONES.md` (2026-09-15).

La visibilidad de portal (`is_client_visible`, `client_label`,
`client_description`) y la vitrina pública (`is_public_listing`) ya no son
excepciones con updates directos: desde `20260922110000` entran por ese mismo
patch auditado y con bloqueo optimista. Siguen siendo conceptos distintos: el
portal es para quien ya compró; `web.vehiculos_usa` usa la vitrina para lo que
puede ver cualquier anónimo.

El catálogo de documentos conserva «jubilar» para tipos en uso y suma borrado
real sólo para huérfanos. `delete_document_type` exige cero requisitos de fase
y cero filas de `vehicle_documents`, **incluidas las borradas suavemente**;
reafirma ambas condiciones bajo candado, audita `document_type_deleted` y sólo
entonces borra. Esto evita tanto romper historial documental como aprovechar
por accidente el `ON DELETE CASCADE` de requisitos. Como la RLS normal oculta
documentos borrados y los de vehículos en papelera,
`get_document_type_reference_counts` entrega al administrador sólo el agregado
histórico necesario para que el botón «Eliminar» anticipe la misma regla que
la mutación vuelve a validar.

**`vehicle_state_requirements` admite requisitos de dato desde A5a, con UI
completa desde A6** (`docs/repuestos-y-flujos.md` §2, §12): una fila puede
ser `kind = 'document'` (con `min_files`/`max_files`/`allowed_mime_types`,
A5b/A6; el alta arranca en máx. 1 = «un archivo», y el máximo vacío es «sin
tope» y así lo rotula la tarjeta) o `kind = 'field'` (un dato como naviera/puerto/contenedor en vez de
un archivo, catálogo en `_vehicle_state_requirement_fields()`/
`lib/flow-fields.ts`). `state-requirements-section.tsx` ofrece los dos tipos
desde «Qué pide para entrar»: formatos agrupados («PDF», «Imágenes» —
`lib/document-mime-groups.ts`, fijado por sql-parity contra
`storage.buckets('vehicle-files')`) y cantidad mínima/máxima para documento,
el catálogo de `flow-fields.ts` para dato. `add_state_requirement` (firma
de A6, `20261001180000`) crea cualquiera de los dos con sus validaciones
amigables; `set_state_requirement_shape` edita cantidad/formato de un
requisito documental ya creado (nunca `kind`/`document_type_id`/`field_key`:
eso es quitar y volver a crear). `flow-model.ts` ya no filtra
`document_type_id is not null` — `buildFlowModel` resuelve los dos `kind` por
igual.

**Las esperas entre flujos (`kind = 'wait'`; E1 la base, E2 la evaluación, E3 la pantalla;
`docs/flujos-por-origen.md` §3.2 y §3.7).** Es una tercera forma de fila en las dos tablas de
requisitos —`vehicle_state_requirements.wait_part_state_id` y
`china_unit_state_requirements.wait_part_state_id` (de USA y de China hacia Repuestos), y
`part_state_requirements.wait_vehicle_state_id` / `wait_china_state_id` (de Repuestos hacia USA o
hacia China, C6; exactamente una), todas FK `RESTRICT`—, que la base evalúa al entrar a
una fase (ver los README de `logistica` y `repuestos`). La pantalla la trata como el **tercer
tipo de requisito**:

- **«Qué pide para entrar» → «Espera»** (`state-requirements-section.tsx`): se elige la fase del
  otro flujo —sólo las **activas**, y no las que esta fase ya espera— y nace en «solo avisa»; para
  que bloquee se usa «Hacer que bloquee», con su confirmación, como un documento. Las altas son
  `addVehicleStateWait` / `addPartStateWait` / `addChinaUnitStateWait` (RPC `add_*_state_wait`, gate del
  flujo que espera; `onAddWait` recibe sólo el id de la fase: la RPC de Repuestos resuelve si es de
  USA o de China). Con **varios flujos al otro lado** (Repuestos: USA y China, C6) el selector dice
  «Fase de otro flujo a la que espera» y cada opción lleva el suyo («Embarcada (China)»); con uno solo
  es el de siempre («Fase de USA a la que espera»);
  quitar y bloquear reusan `setRequirementBlocking` / `removeRequirement` (y sus gemelas), que la
  base ya nombra en la bitácora: **«Espera a «Instalado» de Repuestos»**. La tarjeta dice qué
  frena según quién espera —«Ningún vehículo entra … hasta que sus repuestos en curso llegaron a
  …» / «Ningún repuesto entra … hasta que su vehículo llegó a …»— y marca una fase esperada
  jubilada. Una espera no tiene formato ni cantidad, ni se renombra.
- **Bloque «Conexiones»** (`flow-connections-block.tsx`, dentro de «Ajustes del flujo», debajo
  de Transporte): la fase de llegada, «Este flujo espera a…» y «Esperan a este flujo…». Repuestos
  mira **dos** flujos (C6): los textos que nombran «el otro flujo» los listan («Ninguna fase de USA
  ni de China…», «se editan en la pestaña de USA y China, con logistics.state_config.write y
  flows.china.write») y «Llegó el vehículo» es **un enlace por flujo de vehículos**, cada uno con la
  fase de llegada marcada del suyo o «China no tiene fase de llegada marcada». Las
  segundas **se ven y no se editan**: son configuración del otro flujo y se editan en su pestaña,
  con su clave (`flows.parts.write`, `logistics.state_config.write`); quien no puede ver esa
  pestaña las ve igual, sin enlace. Cada espera enlaza a su fase (`?fase=<id>`, que abre la
  pestaña con esa fase seleccionada: `flowPhaseHref`). «Llegó el vehículo»
  (`project.vehicle_arrived`, un **dato** de repuestos y no una espera de fase, §3.5) entra a las dos
  listas con su fase de llegada, pero se sigue agregando como «Dato».
- **Inspector de la fase esperada**: «La esperan otras fases» —cuántas y cuáles, con enlace— y
  una causa más en «No se puede borrar» (`stateDeletionBlockers`, clave `awaited`); es lo que
  la base rechaza con `23514` (la FK, con `23503`).
- **«Revisar»** suma dos avisos, sólo cuando hay algo que decir (`buildFlowChecks`, 4.º argumento):
  **esperas cruzadas** (una fase de vehículo A espera —bloqueando— a la fase P de repuestos y P
  espera —bloqueando— a que ese vehículo llegue a A o más adelante: ninguna puede ocurrir
  primero; `findCrossedWaits`, sólo el cruce directo, mirado desde cualquiera de las dos
  pestañas) y **espera a una fase jubilada** (nadie nuevo llega).

`buildFlowModel` recibe el otro extremo en `connections` (`getFlowConnectionsData`: las fases
del otro flujo y las esperas suyas que nombran las de éste; con dos flujos al otro lado, cada fase
(`FlowStateRef.flow`) y cada espera entrante (`IncomingWaitRow.flow`) declara el suyo y, sin él, es
`otherKind` —así el caso de un solo flujo no cambia—; se leen enteras, son catálogos de
cardinalidad fija, y las dos tablas son de lectura abierta a `authenticated`) y devuelve
`model.connections`; sin él, las esperas se muestran con el id de la fase que no se pudo
nombrar —no se esconden—. `partRequirementAsFlowRequirement` conserva `wait_vehicle_state_id`
(`FlowRequirementRow`). **El explicador de logística** (`CadenaTab`) abre el detalle de las
fases de la cadena desde «El detalle de cada fase de la cadena»: es donde van casi todas las
esperas.

**`lib/flow-fields.ts` (A5b)** es el catálogo `field_key → label` del flujo de
vehículos, en código y no en la base: espejo exacto de
`_vehicle_state_requirement_fields()` (SQL), con un test de sql-parity que
los compara. Lo usan los lectores de `logistica`/`dashboard`/`vehiculos` para
mostrar la etiqueta de un dato faltante (p. ej. «Naviera») sin ir a la base —
agregar una clave sigue siendo código (una rama en `_vehicle_field_is_set()`,
una fila acá, una migración), nunca una fila de datos. **Un requisito de dato
puede llevar un umbral** (`vehicle_state_requirements.threshold_pct`, 20261008130000:
cada fase pide el suyo, decisión del dueño del 2026-10-08): sólo las claves que
lista `_vehicle_state_requirement_threshold_fields()` lo toman —hoy «Chapería pagada
(umbral)», espejada en `FLOW_THRESHOLD_FIELD_KEYS`— y el evaluador lo recibe como tercer
argumento. **Paso 3b (20261008140000):** el catálogo suma `bodywork.budget`, `bodywork.shop`
y `bodywork.threshold_paid`. Al elegir «Chapería pagada (umbral)» en «Qué pide para
entrar» → «Dato» aparece «Mínimo pagado (%)», obligatorio (0 < x ≤ 100), que viaja como
`thresholdPct`; el «cuántos quedarían» del alta y de «Hacer que bloquee» cuenta con ese %.
La tarjeta lo muestra «· al menos 50 %» y «Cambiar %» lo edita por
`set_state_requirement_threshold` (sólo USA, PT409 con el % que se veía; subirlo en uno que
bloquea cuenta antes cuántos quedarían fuera y pide confirmar). «Revisar» no suma ningún
chequeo: el trigger de forma ya exige el % al crear, y el presupuesto se puede cargar sin
que ninguna fase lo pida (DECISIONES, 2026-10-08, «chapería como requisito»).

**`PART_FLOW_FIELDS`: nació vacío en B2a y B3b lo llenó.** El flujo de
repuestos tiene su propio catálogo de datos evaluables,
`_part_state_requirement_fields()` (misma forma `(field_key, label)`), y este
mismo archivo lo espeja. Cada clave necesita su evaluador,
`_part_item_field_is_set()`, que necesita `part_items`: por eso el catálogo
empezó vacío (el trigger de la base rechazaba todo requisito de dato de
repuestos con `23514`, así que nadie podía cargar uno que nada evaluara) y B3b
lo llenó **en la misma migración que el evaluador**, con las 14 claves `item.*`
de §2.3, y B5 sumó `project.vehicle_arrived` («Llegó el vehículo», derivada de la llegada del
vehículo: ver el README de `repuestos`) y B7 `project.client_paid` («El cliente pagó»: existe al
menos un pago registrado; su mensaje sólo trae la etiqueta, nunca un monto).
Los prefijos de los dos flujos no se pisan (`transport.*`/`vehicle.*` frente a
`item.*`/`project.*`), así que `flowFieldLabel` resuelve los dos con un solo
lookup. Ver DECISIONES, B2a y B3b.

**El flujo China (C1 de `docs/flujos-por-origen.md` §1.1, §6.3).** Gemelo de Repuestos para el tercer
flujo, y con el mismo mecanismo: sus fases se arman desde la pestaña **China** con
`china-unit-state-actions.ts` (once RPC `*_china_unit_state*`, mismas firmas que las de
Repuestos) y se leen con `queries/flujos-china.ts`, que adapta las filas con
`lib/china-flow-data.ts` (`chinaStateAsFlowState`, …) a la forma de las de vehículos. Lo que ya
corre en la pantalla —el camino, la lista, el inspector, «Revisar», el historial acotado por
`target_table`— no sabe de qué flujo viene. Lo que China **todavía no tiene** (los documentos llegaron con C5), y la pantalla dice
en vez de esconder:

- **Documentos** (desde C5, con **catálogo propio**: decisión #6 de §14): `FLOW_STRUCTURE.china.documentCatalog = 'page'`.
  «Qué pide para entrar» ofrece «Documento» con los tipos activos de `china_document_types`, cantidad y formatos, y el
  encabezado enlaza a `/china/tipos-de-documento` (`documentCatalogLabel`) cuando hay `china.catalog.write`; ese catálogo se
  edita **allá**, no acá (`canWriteCatalog = false`), con otra clave. Los tipos se leen con `china.unit.read`: quien sólo
  tiene `flows.china.write` configura las fases pero no los ve para elegirlos (lo mismo que en Repuestos). El adaptador es
  `chinaDocumentTypeAsDocumentType`; las columnas de cantidad y formatos de un requisito pasan tal cual
  (`chinaRequirementAsFlowRequirement`). Detalle de la base y de la pantalla de tipos en el README de `china`.
- **Datos** (C2, junto con su evaluador y con `china_units`): `CHINA_FLOW_FIELDS` son las ocho claves
  `unit.*` —el VIN y las siete columnas del transporte de la unidad—, espejo exacto del catálogo de la
  base (`_china_unit_state_requirement_fields`), y «Qué pide para entrar» las ofrece como «Dato». Nació
  vacío en C1 a propósito (con el catálogo vacío el trigger de forma rechazaba todo requisito de dato).
  Fijado por `china-flow-config.sql-parity.test.ts`; el evaluador y lo que hace
  `change_china_unit_state` con ellos, por `features/china`.
- **Esperas** (`add_china_unit_state_wait`, a una fase de Repuestos; C6): la pantalla las ofrece
  («Espera» en «Qué pide para entrar», `addChinaUnitStateWait`) y la pestaña Repuestos ve y arma las
  suyas hacia China (`part_state_requirements.wait_china_state_id`). `change_china_unit_state` las evalúa
  desde C2 y aplican desde C6 (`part_projects.china_unit_id`). «Esperan a este flujo…» de China lista las
  de Repuestos hacia sus fases —más «Llegó el vehículo», que cuelga de la fase de llegada de China— y
  una fase de China esperada no se borra (`La esperan N fases de Repuestos…`; la base lo rechaza con
  `delete_china_unit_state`). Borrar una fase de Repuestos que una de China espera da un mensaje
  legible (`delete_part_state` la cuenta).
- **Clave de mover** (`china.unit.advance`, desde C2): `queries/flujos-phase-roles.ts` ya trae
  `advanceHolders` también para China (antes la clave no existía y el aviso «nadie puede mover hasta
  acá» no se inventaba), así que restringir una fase a un rol que ninguna persona con la clave tiene
  avisa igual que en Repuestos.
- **Unidades en la fase** (C3): la pestaña **cuenta las unidades por fase** —`vehicleCounts` (paradas) e
  `historyCounts` (con la fase en su historial), los nombres del contrato compartido— con
  `china_flow_counts()`, una RPC de **agregados** (gate `flows.china.write` o `china.unit.read`, sin ids de
  unidad ni cliente): no es un `count` por la RLS de `china_units`, porque quien abre la pestaña con sólo
  `flows.china.write` no lee unidades y le daría ceros falsos. Una sola llamada (`readWithRetry`: un error
  lanza, no se disfraza de «cero»). El encabezado dice «Cada cambio de acá afecta a las N unidades que están en
  el camino», y el diálogo de borrar una fase con unidades lo anticipa («4 unidades están acá ahora», «1 unidad
  la tiene en su historial») y ofrece jubilarla en su lugar, con los mismos números con los que
  `delete_china_unit_state` la rechaza.
- **Transporte** (C3): el bloque «Transporte» de «Ajustes del flujo» está en la pestaña China, con la oferta
  propia del flujo (China no comparte con otro: `SHARE_CANDIDATES.china` sigue vacío, el documento no lo pide);
  la RPC de configurarla (`set_flow_transport_offer`) pide `flows.china.write`. La oferta alimenta los
  selectores de la tarjeta «Transporte» de la unidad (`features/china`).
- **Fase de llegada** (C6, `arrivalMarker`): «Conexiones» ofrece «Fase de llegada de la unidad»;
  `chinaStateAsFlowState` pasa `counts_as_parts_arrival` tal cual. Marcar una desmarca la anterior (la RPC)
  y la pantalla lo refleja al recargar (`revalidatePath`).
- **Demora** (D1): la regla «Alerta por demora» está **soportada** en China (`FLOW_SUPPORT.china.stale_alert`) y nace apagada.
  Encendida, el inspector muestra la sección «Alerta por demora» con el umbral propio de la fase (`china_unit_states.stale_after_days`,
  que `chinaStateAsFlowState` ya pasa tal cual) y el heredado (`app_settings`, que `getChinaFlowData` lee para mostrarlo). Su descripción
  y su confirmación son las de China (`flowRuleDescription(kind, rule)`; no hay «trabados» del dashboard que vuelvan): avisa a quien puede
  mover la unidad desde su fase. **«Revisar»** cuenta como «sin salida» a una fase no final que sólo sale a fases jubiladas (sólo en
  China; USA y Repuestos cuentan cualquier salida): con la demora encendida esa fase no avisaría a nadie. Detalle en el README de `china`.

El género importa: lo que recorre China es **una unidad** (femenino) y los textos genéricos de la pantalla
ya decían «un/el/ningún {sustantivo}». `nounForms(kind)` (`lib/flow-model.ts`) da los determinantes y
el adjetivo que concuerdan; para USA y Repuestos salen idénticos a como eran.

**La base del flujo de repuestos (B2a de `docs/repuestos-y-flujos.md` §1.1).**
Cuatro tablas propias (`part_states`, `part_state_transitions`,
`part_state_requirements`, `part_state_allowed_roles`), once RPC `*_part_state*`
gemelas de las de vehículos (misma firma y mismos SQLSTATE: lo fija
`flow-config-twins.sql-parity.test.ts` con las RPC reales) y la clave
`flows.parts.write`, protegida por el guardián. La pantalla es B2b (arriba).
Tres divergencias deliberadas con vehículos —un rol de sistema como concesión,
`allowed_roles` en el patch de la fase y el catálogo de datos vacío— siguen
nombradas en la sonda; la de **borrar con transiciones o requisitos ya no es
divergencia**: cascadea igual. Detalle en DECISIONES, B2a y B2b.

**Roles adicionales por fase y por transición (A7 / A7b de
`docs/repuestos-y-flujos.md` §4.2).** Desde `20261002110000` existen las dos
tablas puente de la Fase 6 del RBAC (`vehicle_state_allowed_roles`,
`vehicle_state_transition_allowed_roles`; sólo roles no-sistema, por
trigger) y sus dos RPC de escritura: `set_vehicle_state_allowed_roles(fase,
roles)` y `set_vehicle_transition_roles(transición, allowed_roles | null,
roles)` — gate `logistics.state_config.write` + dominancia sobre cada rol que
se agrega o se quita, `42501` con las claves que faltan. Las tablas son de
lectura abierta y **no tienen política de escritura**: la RPC es la única
puerta, a propósito (ver DECISIONES, A7). Precedencia: si la transición tiene
lista propia mandan sus filas; si no, las de la fase.

El inspector (A7b) **muestra esa regla, no la reimplementa**
(`role-rule-section.tsx`, sobre `lib/flow-role-rules.ts`, el espejo de lectura
de `passesRoleGate()` de `vehiculos`). Por cada transición que entra a la fase:

- «Siempre pueden: Dueño y admin», dicho siempre y sin condicional: una lista
  `{owner}` no deja afuera al admin, y `{}` es «nadie más», no «cualquiera».
- Quién manda: **lista propia** de la transición o **regla de la fase**.
- Asesores sí/no y los roles adicionales concedidos _donde manda la regla_.

Reemplaza la casilla «Los asesores también pueden» de la fase, que no tenía
efecto en las transiciones con lista propia (todas las sembradas): ahora la
«regla de la fase» dice en cuántas entradas manda hoy (y cuenta la entrada
inicial de una fase inicial) y que las de lista propia no la miran. Se edita
con un borrador y «Guardar»; nada se escribe antes.

- Los roles de sistema no se ofrecen como adicionales. Un rol que quien edita
  no domina aparece deshabilitado con el motivo (los permisos que le faltan);
  si ya estaba concedido sigue marcado y viaja al guardar, porque la RPC
  reemplaza el conjunto completo. «Usar la regla de la fase» se deshabilita
  si quitaría un rol así.
- Antes de guardar, si tras el cambio sólo llegan dueño y admin por una
  entrada o a toda la fase, un aviso en vivo en el editor **y** un diálogo de
  confirmación («Guardar igual»). Sólo cuenta lo que cambia.
- «Usar la regla de la fase» (`allowed_roles = NULL` y sin filas puente) cuenta
  antes de confirmar qué cambia para el asesor y para los roles de la
  transición (`revertImpact`).
- Una transición que hoy sigue la fase pasa a tener lista propia al guardar, y
  el editor lo dice. Sin `logistics.state_config.write` todo es lectura.
- La fase se guarda con dos RPC (`setStateRoleRule`: grants y, si cambió, el
  enum): se llama primero la que puede rechazar por dominancia, y si la
  segunda falla el mensaje dice qué quedó guardado.

El historial muestra `transition_updated` (valor de `log_action` nuevo,
`20261002100000`) y `state_updated` con `extra_roles` como frases con el rol y
la transición por nombre (`describeRuleAudit`: ««Encargado» ahora puede mover un
vehículo de «A → B»»); `allowed_roles` sale con «Dueño, Admin, Asesor», no con
las claves del enum.

**`/configuracion/roles`** hace lo suyo con `getEffectivePermissions()`
(`rbac.role.read`), llama `getRolesAdminData()` y baja las cuatro actions de
`actions/role-actions.ts` por props a `RolesAdmin`. Cada action llama a su
RPC `rbac_*`, hace `revalidatePath('/configuracion/roles')` y el cliente
cierra con `router.refresh()`.

**`/configuracion/puertos`** hace `requireRole('admin', 'owner')`, y resuelve
server-side el país con el que arranca la pantalla antes de bajar nada al
cliente: `?pais=` de la URL → `getPersonalDefaultCountry()` (cookie) →
`getPortsDefaultCountry()` (`app_settings.ports_default_country`) → el
primer país con puertos en orden alfabético — cada candidato validado contra
los países que la base tiene **hoy** (`groupPortsByCountry`), así que un país
que se quedó sin ninguno nunca gana. El resultado se pasa como prop, no se
recalcula en el cliente: sin esto habría un salto visible entre el país que
pinta primero y el que la cookie termina fijando. Monta `PuertosLoader` — un
wrapper `'use client'` que hace `dynamic(() => import('./puertos/puertos-screen'), { ssr: false })`,
porque MapLibre toca `window` al importarse y `'use client'` no evita el
render de servidor del HTML inicial (calco del patrón de `EditorCanvas` en
`share/editor/components/share-editor.tsx`).

`PuertosScreen` es el dueño del estado; el mapa se separó en dos según qué
hace falta dibujar dónde:

- **`political-map.tsx`** — el mapa de la pantalla, de consulta. Vecinos,
  país en foco, divisiones internas con tinte, ciudades de referencia y
  marcadores de puerto vía el hook compartido `use-political-map-dressing.ts`;
  clic en modo `view` calcula el más cercano (`lib/geo-distance.ts`, global,
  no acotado a la pestaña activa), clic en modo `placing` coloca/reposiciona
  el puerto que se está dando de alta o editando. **No** tiene terra-draw.
- **`area-editor.tsx`** — el editor de áreas, exclusivo de la modal "Ampliar
  mapa" (`expand-map-modal.tsx`). Mismo hook de dressing + el bloque de
  terra-draw movido tal cual desde `ports-map.tsx` (commit `27a21ff5`, que
  arregló el único bug real que tuvo este frente: `draw.on('finish')` no
  reabría el formulario y el polígono recién dibujado se perdía siempre).

**El país de un puerto lo gobierna el punto clicado, no una lista cerrada.**
Al colocar el marcador (clic en `political-map.tsx`, modo `placing`), el
componente resuelve el punto contra `world.topo.json` por point-in-polygon
(`lib/point-in-country.ts#resolveCountryFromPoint`) y avisa a `PuertosScreen`
vía `onPointCountryResolved`, que completa el campo País del formulario con
el nombre en español (`countryNameEs`, `Intl.DisplayNames`) — el campo sigue
siendo un `<input>` editable a mano: es el escape para un punto que no
resuelve (mar abierto, un país fuera de `world.topo.json`) o para corregir.
Un guard (`fCountryDirtyRef`) evita que la resolución —asíncrona, primer fetch
de `world.topo.json` en la sesión— pise algo que el usuario ya haya escrito
mientras tanto. Para llegar a un país sin puertos todavía (el primer clic en
uno nuevo), `CountryPicker` lista los países de `world.topo.json`
(`lib/world-features.ts#listWorldCountries`) y `ensureActiveGroup`
(`lib/ports-country.ts`) le arma una pestaña vacía en `CountryTabs` al
navegar — sin esto la tabla vacía volvería a esconder el mapa, el mismo bug
que arregló `0393a2b` para "toda la base vacía", generalizado a "cualquier
país todavía vacío".

Las 4 actions de `port-actions.ts` no cambiaron; `updatePort` desde la modal
sólo manda `{ area }`, sin tocar el resto de la fila. `deletePort(id, { force })`
no borra a ciegas: sin `force`, cuenta cuántos `shipments`,
`vehicle_transport`, `part_items` (desde B3b: sus puertos de origen y destino) y
`vehicles` referencian el puerto (las FK son `ON DELETE SET NULL`) y, si hay
alguno, devuelve `{ needsConfirmation, operations, transport, partItems,
vehicles }` sin tocar la fila. El nombre `operations` se conserva (lo escribió la política del
2026-09-23, revocada el 2026-10-05; renombrarlo cambia el contrato de la action), aunque la comprobación interna siga usando su FK.
`partItems` lo cuenta la RLS de `part_items`: sin `parts.project.read` ve 0. `PuertosScreen` usa
esa respuesta para reabrir el mismo modal de borrado con el conteo genérico,
un atajo a `togglePortAvailability` ("Deshabilitar en
su lugar") y un checkbox que habilita recién ahí un segundo botón que reintenta
con `force: true` — borrar un puerto en uso nunca es un solo clic.

**País predeterminado, en dos capas** (`docs/rediseno/puertos-rediseno.md`
§2.c): la global vive en `app_settings.ports_default_country`
(`updatePortsDefaultCountry`, mismo patrón que `updateCompanyInfo` — sólo
`owner` por RLS, `.select('id').maybeSingle()` para distinguir "sin permiso"
de "nada que cambiar") y la personal en una cookie
(`PORTS_COUNTRY_COOKIE`, `setPortsDefaultCountry` en
`ports-default-actions.ts`, calco exacto de `PERSPECTIVE_COOKIE`/
`setPerspective()`). La personal pisa a la global; la etiqueta del panel lo
dice cuando eso pasa ("Predeterminado: Chile · solo para vos") para que la
pantalla no abra distinto para cada persona sin que se entienda por qué.

**`/configuracion/equipo`** hace `requireRole('admin', 'owner')` +
`getEffectivePermissions()` + `getPerspective()` (mismo gate que tenía
`/usuarios`), llama `getEquipoData()` y monta `EquipoScreen`, que trae la
lista completa (no paginada) y filtra/busca en el cliente
(`lib/equipo-filters.ts`, puro y testeado). Las cinco actions de
`equipo-actions.ts` llaman cada una a su RPC (`rbac_grant_role`,
`rbac_revoke_role`, `set_user_blocked`, `reassign_advisor`) o a un `update`
directo (`setImporterProfile`) y hacen `revalidatePath('/configuracion/equipo')`;
`setUserBlocked` además revalida `/configuracion` porque el hub cuenta
`profiles.is_blocked` para el badge de la tarjeta "Equipo".

**Invitar a una persona** (desde el 2026-11-06; el alta pública ya no existe, ver el [README de `auth`](../auth/README.md)).
Quien tiene `rbac.user_role.write` (dueño y admin) ve «Invitar persona» y la sección «Invitaciones pendientes»:

- `invitation-actions.ts` tiene un orden fijo: `checkAdminOrOwner()` → **la RPC `team_invitation_*` con la sesión del usuario**
  (el gate real: la clave y la dominancia del rol, en la base) → sólo si salió bien, el cliente de servicio
  (`auth.admin.inviteUserByEmail` / `deleteUser`) → `revalidatePath`. El cliente de servicio no sale de ese archivo. Por eso las
  tres revalidan en toda rama de éxito y la pantalla **no** llama a `router.refresh()`.
- El modal ofrece sólo roles **base**; los que el invitador no domina van deshabilitados con el motivo (`isDominated` de
  `getEquipoData`), pero el servidor los rechaza igual (42501). Los roles adicionales se agregan después de que la persona acepte,
  desde su ficha.
- _Reenviar_ manda el correo y **después** registra el reenvío (`team_invitation_mark_sent`): un correo que falla no deja «enviada
  hace 0 min». _Revocar_ devuelve el `user_id` de Auth y la action lo borra; si el borrado falla queda un aviso, pero el enlace
  igual no sirve (aceptar exige una invitación pendiente).
- «Enlace vencido» (`badge badge-rust`) cuando `last_sent_at` pasó la hora de vencimiento de los enlaces (`invitationLinkState`).
- **Escala:** la lista se pagina de a 20 con `.range()` y `count: 'exact'` («1–20 de N»), página en `?invitaciones=N`, apoyada en el
  índice parcial `team_invitations_pending_order`. Medida con `scripts/medicion-invitaciones.sql` (50.000 filas).
- Un conflicto (`PT409`: ya no está pendiente / ya aceptó) revalida la lista y avisa.

`setPublicProfile` (interruptor) y `updatePublicProfile` (usuario, cargo,
WhatsApp, especialidades, «desde», orden de un asesor) cargan el perfil público
de `web.asesores` sin SQL; ambas pasan por `checkAdminOrOwner` y revalidan el
CRM, **no el sitio** (eso lo hace `trg_profiles_revalidate`). Las reglas —
normalización del WhatsApp, «aparece en el sitio», qué falta para prender — son
`lib/public-profile.ts`. Detalle y decisiones: `docs/web-publica.md` §3 y
`docs/DECISIONES.md` (2026-10-09).

## Cotizador de repuestos (B9, sección «Repuestos» de `/configuracion/cotizacion`)

`docs/repuestos-y-flujos.md` §9.1. Lo que el cotizador de repuestos (B10) lee, y que
**ninguna migración trae**: se carga acá, a mano, como el Excel.

| Tabla                     | Qué                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `part_quote_settings`     | El factor de importados (×1,15), el recargo de locales (+4 %) y **el redondeo de los locales** (sin redondeo \| al entero; la planilla redondea). **Sólo se agregan filas**; la vigente es la de id más alto |
| `part_logistics_brackets` | Tramos de costo → logística, con su moneda; un `EXCLUDE` por moneda sobre los rangos activos                                                                                                                 |
| `part_type_box_rates`     | La caja de cada tipo de pieza, con su moneda; una por (tipo, moneda)                                                                                                                                         |
| `part_box_sizes`          | Los **tamaños de caja estándar** (20, 40, 50, 60, 100, 150, 200 en la planilla), con su moneda: de ahí sale la caja de un tipo que no tiene monto                                                            |

- **El gate** (`app/(dashboard)/configuracion/cotizacion/page.tsx`, §5.3): entra
  `admin`/`owner` **o** quien tiene `parts.quote_config.write`. La clave decide qué
  se ve: las secciones de vehículos (`FormulasAdmin`, defaults de presentación,
  nombres de dólar, «Plantillas», «Ir al cotizador») siguen siendo sólo de
  `admin`/`owner`, y la de Repuestos sólo de quien tiene la clave. Quien tiene
  **sólo** la clave ve **sólo** Repuestos, con su propio encabezado. Un
  `admin`/`owner` sin la clave (se la sacaron en la matriz) no ve la sección: lo que
  lee está protegido por esa misma clave en la base, y le llegarían tablas vacías
  que dirían «falta configurar» sin ser verdad. La perspectiva simulada se respeta
  (la clave sale de `getEffectivePermissions()`).
- **Escribir es `parts.quote_config.write`; leer, esa o `parts.quote.write`.** El factor es
  el margen del negocio: no se abre a todo el que lee repuestos. Con B10 (migración
  `20261002360000`, la que crea `parts.quote.write`) quien cotiza también **lee** esta
  configuración, que es lo que usa el cotizador; no la escribe. Lo único que se abrió de más
  es `part_types` (para ponerle caja a un tipo hay que verlo): «part_types: leer» acepta
  `parts.project.read`, `parts.quote_config.write` **o** `parts.quote.write`.
- **Cada monto lleva su moneda, una por fila** (decisión #9 de §14; por qué y qué
  le toca a B10, en `docs/DECISIONES.md`, «B9 — la moneda de los tramos y de las
  cajas»). Los dos límites de un tramo y su monto están en la misma moneda; los
  tramos de USD y los de BOB no se comparan entre sí.
- **El límite superior pertenece al tramo**: `numrange(min, max, '(]')`. 100 cae en
  el primer tramo y 100,01 en el siguiente, así que el «Más de» que se guarda es el
  «Hasta» del anterior (no el 100,01 del Excel). La fila de alta propone ese valor.
  **El tramo más bajo incluye además su límite inferior** (B10b): el «0 – 100» de la planilla
  incluye el 0, así que un costo 0 —una pieza que trae el cliente, «Prov. Cliente»— paga ese
  primer tramo. Lo aplica el motor del cotizador (`suggestLogistics`); la tabla no cambia.
- **Un solape se rechaza diciendo con cuál choca**: un trigger `BEFORE` responde
  «El tramo de 99 a 200 USD se solapa con el tramo activo de 0 a 100 USD
  (logística 30)…» (`23P01`, `HINT tramo_solapado`) y la pantalla lo muestra tal
  cual. El `EXCLUDE` queda de red para dos altas simultáneas; si es ése el que
  salta, `describeDbError` lo reemplaza por un aviso de «recargá» (el texto crudo
  de Postgres no se muestra). Un tramo inactivo no cuenta.
- **Edición celda por celda**: cada número es un `XCell` (el núcleo de
  `src/components/ui/x-cell.tsx`, el mismo de los cotizadores y de la hoja de
  repuestos) y cada cambio es UNA escritura. Si la base la rechaza, la celda sigue
  mostrando lo guardado. Los factores son la excepción deliberada: se editan en un
  borrador y «Guardar nueva versión» agrega **una** fila con los dos (si no, cambiar
  el factor y el recargo dejaría dos versiones a medias).
- **El redondeo y los tamaños de caja** (planillas reales, migración `20261002350000`): el
  select «Redondeo de locales» viaja con el factor y el recargo en la misma versión; la tabla
  «Tamaños de caja estándar» se edita celda por celda como las otras, con su moneda y un
  «Activo». Una cotización en BOB sólo ofrece los tamaños de BOB.
- **Qué NO hace**: no hay valor por defecto por encima del último tramo (la celda del
  cotizador pide el monto), no se convierte entre monedas (la base nunca convierte) y no se
  versionan los tramos ni las cajas (el `config_snapshot` de cada cotización, B10, es lo que
  los congela).
- **Sin configuración**: mientras `part_quote_settings` no tenga ninguna fila, el
  cotizador muestra «Falta configurar el cotizador de repuestos»
  (`repuestos/components/cotizador/part-quote-config-gate.tsx`, con su test). Los
  tramos y las cajas pueden faltar: una línea por encima del último tramo, o de un
  tipo sin caja, pide el monto a mano.
- **Tests**: `part-quote-config.test.ts` (puro), `part-quote-config.sql-parity.test.ts`
  (más la sonda `test/sql-parity/part-quote-config-probe.ts`) y
  `e2e/repuestos-cotizador-config.spec.ts` (carga desde la UI los diez tramos reales de la
  planilla, tres cajas, los siete tamaños de caja y el redondeo; el solape; el usuario con sólo
  la clave).

## Equipo: quién puede qué, y con qué criterio

- **Asignar/quitar roles** → clave de permiso `rbac.user_role.write`, resuelta
  por `getEffectivePermissions()`. Con el seed vigente la tienen dueño y
  admin, que es la misma población que la base ya habilitaba.
- **Bloquear/desbloquear** y **reasignar asesores** → siguen expresados por
  rol (`owner`, `admin`): no tienen clave de permiso todavía, llegan con las
  Fases 4–7 del RBAC, hoy diferidas.

`role-editor.tsx` distingue rol base y roles aditivos, porque la base los
trata distinto:

|            | Rol base                                            | Roles aditivos                                          |
| ---------- | --------------------------------------------------- | ------------------------------------------------------- |
| Cuáles     | los 3 de sistema                                    | los creados en `/configuracion/roles`                   |
| Control    | un `<select>`                                       | píldoras (`TagPill`) con "+" para sumar                 |
| Al asignar | **reemplaza** al anterior (escribe `profiles.role`) | se suma                                                 |
| Al quitar  | no se quita: se reemplaza                           | se quita con la ✕                                       |
| Primario   | sí                                                  | **no puede serlo** mientras `profiles.role` sea el enum |

Tres reglas que la interfaz anticipa en vez de dejar fallar:

1. **Cambiar el rol base reemplaza.** La confirmación dice con qué permisos
   queda la persona y qué roles adicionales conserva. La versión ingenua de
   esto —acumular— dejaba a un admin degradado a asesor con sus permisos.
2. **Solo se ofrecen roles dominados** (`permisos(rol) ⊆ permisos(yo)`, §4.5).
   El resto aparece deshabilitado con el motivo, no oculto.
3. **El invariante anti-bloqueo** (§9.1) aborta cualquier transacción que deje
   al sistema sin nadie capaz de administrar permisos. Si solo queda una
   persona, la pantalla lo avisa arriba y la confirmación de quitar un rol lo
   repite.

La columna/sección **"Puede"** (`lib/equipo-can-copy.ts`) es un resumen fijo
de 3 frases keyed por `profiles.role` — no la enumeración del catálogo RBAC
(sólo 11 claves, todas `logistics.*`/`rbac.*`, no cubre leads/inventario/
cotizador, que siguen gateados por el enum de rol vía `requireRole()`
disperso en el resto de la app). Si esos `requireRole()` cambian, el
diccionario se desalinea y hay que actualizarlo a mano.

La columna **"Cartera"** cuenta `lead_advisors` por persona
(`advisor_id`, sin `revoked_at`) con un `count: 'exact'` + `limit(0)` acotado
por fila — el trigger `trg_create_lead_owner_advisor` ya inserta ahí a quien
crea un lead, así que no hace falta unir con `leads.created_by`. Se muestra
para todas las personas, no solo asesores: un dueño/admin que crea un lead
también aparece en `lead_advisors`.

**"Último acceso" no se implementó**: `profiles` no tiene columna de último
acceso y `auth.users.last_sign_in_at` no está expuesta en ninguna vista
pública. **"Invitar persona" sí existe desde el 2026-11-06** (arriba).

## Componentes/hooks principales

- **`hub/config-hub.tsx` (`ConfigHub`)** — punto de entrada del hub: trae la
  data y decide, por rol y por permiso, qué fila de controles y qué
  tarjetas se pintan. Si `!isOwner` no hay "Datos del negocio" ni el toggle
  de acceso; si nadie tiene `rbac.role.read` no hay tarjeta de roles — la
  columna de controles rápidos siempre tiene al menos "Mi historial de
  vistos" (visible para cualquiera que llegue al hub), así nunca queda un
  hueco visualmente roto.
- **`hub/company-info-card.tsx` (`CompanyInfoCard`)** — lectura de los 4
  campos de `app_settings` + botón "Editar" que revela
  `subs/settings/company-info-form.tsx` sin duplicar su lógica de guardado
  (`onSaved` cierra la edición al terminar).
- **`hub/clear-visited-card.tsx` (`ClearVisitedCard`)** — fila compacta que
  llama directo a `clearMyVisited` de `perfil` (ver Dependencias); no hay
  una versión "para admin" de otro lado, es ayuda de interfaz personal.
- **`flujos/flujos-screen.tsx` (`FlujosScreen`)** — dueño del estado de la
  pantalla de flujos (vista activa, fase seleccionada, `busy`/`error`, y las
  confirmaciones de lo destructivo). Mismo reparto que
  `share/ShareModal`/`oportunidades/pipeline-config`: un padre con estado,
  hijos de presentación (`flow-chain`, `flow-list`, `flow-history`,
  `flow-inspector`, `flow-checks`). `FlowInspector` expone todos los campos de
  negocio de la fase; el catálogo documental ofrece borrado sólo cuando el
  conteo vivo e histórico confirma que el tipo está huérfano.
- **`puertos/puertos-screen.tsx` (`PuertosScreen`)** — dueño del estado de
  `/configuracion/puertos`: país activo, selección, búsqueda, más cercano,
  el form de alta/edición y la modal "Ampliar mapa". El mapa de la pantalla
  (`political-map.tsx`) y el editor de áreas (`area-editor.tsx`, exclusivo
  de la modal) son hijos separados a propósito — ver Flujo de datos. Montado
  siempre a través de `puertos-loader.tsx` (`PuertosLoader`), nunca directo:
  MapLibre toca `window` al importarse.
- **`components/roles/` (`RolesAdmin` + 3 hijos)** — CRUD de roles y matriz
  rol × permiso. `RolesAdmin` es el único con estado (rol seleccionado,
  permisos marcados sin guardar, modal abierto); los otros tres son de
  presentación. El guardado es **explícito**: la matriz acumula, el
  contador dice cuántos cambios hay y "Guardar" es lo único que escribe.
- **`components/equipo/` (`EquipoScreen` + 6 hijos)** — mismo reparto que
  `flujos`: `EquipoScreen` es el único con estado (búsqueda, filtro,
  persona seleccionada, modal del importador); `equipo-table`/
  `equipo-card-list` son la vista desktop/mobile de la misma lista filtrada
  (`useMediaQuery`; `flujos` dejó de usarlo al pasar a breakpoints CSS);
  `person-drawer.tsx` es
  el detalle de una persona (usa el `Drawer` genérico de
  `@/components/ui/drawer`, sin tocarlo) y monta `role-editor.tsx` adentro;
  `importer-modal.tsx` es la única pieza de estado verdaderamente global de
  la pantalla (el perfil receptor por defecto), por eso vive en un `Modal`
  aparte y no dentro del drawer de una persona.
- **`subs/dollar-inputs.tsx` (`DollarInputs`)** — atajo fuera del hub para
  editar rápido el tipo de cambio; llama a `updateDollarRates`
  (`actions/settings-actions.ts`), que escribe vía el mismo RPC
  `update_quote_constants` que `updateQuoteSetting`. Su otro consumidor es el
  **topbar** (`components/layout/exchange-rate-widget.tsx`), que lo monta dentro
  de un `Modal`: de ahí las props opcionales `hideHeading` (el modal ya pone el
  título) y `onSaved` (cerrar el modal y `router.refresh()`) — mismo patrón que
  el `onSaved` de `CompanyInfoForm`.

- **`queries/exchange-rates.ts` (`getExchangeRates`)** — el tipo de cambio para
  el topbar de `(dashboard)`, que lo muestra en todas las rutas del grupo. Vive
  acá porque esta feature es la dueña del dato (acá está la única escritura), y
  está envuelta en `cache()` porque la llama el layout en cada request.

## Roles y permisos: qué enforza la base y qué anticipa la UI

Las cuatro tablas del RBAC **no tienen política ni `GRANT` de escritura para
nadie**: las seis RPC `rbac_*` son la única puerta, y vuelven a evaluar todo
en la base. `lib/role-guards.ts` no repite esas reglas para decidir: las
repite para **explicarlas antes**, con el control deshabilitado y el motivo
visible (patrón `disabledReason` de `XCell`).

| Regla                                                                                                                                                       | Dónde decide                                                                      | Cómo se anticipa                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dominancia: no se administra un rol con permisos que no se tienen (§4.5)                                                                                    | las 6 RPC, contra `my_permissions()`                                              | fila "Solo lectura" + toggles y botones deshabilitados                                                                                                                                                                               |
| No se otorga un permiso que no se tiene                                                                                                                     | ídem, antes **y** después del cambio                                              | toggle deshabilitado con el motivo                                                                                                                                                                                                   |
| Los roles de sistema no se borran ni cambian su `key` (§4.3)                                                                                                | `rbac_roles_guard()` + las RPC                                                    | botón deshabilitado + `key` de solo lectura                                                                                                                                                                                          |
| El rol `owner` no pierde las 3 claves `rbac.*` (§9.1)                                                                                                       | CONSTRAINT TRIGGER diferido                                                       | esos 3 toggles quedan fijos con el motivo                                                                                                                                                                                            |
| Nadie puede dejar al sistema sin administrador de permisos (§9.1)                                                                                           | ídem, al COMMIT                                                                   | aviso permanente si solo queda 1, y aviso al guardar                                                                                                                                                                                 |
| Ningún rol se queda sin al menos uno de un arreglo de "claves protegidas" (§9.1: `logistics.state_config.write`, `flows.parts.write` y `flows.china.write`) | `rbac_set_role_permissions()` (amigable) + el mismo CONSTRAINT TRIGGER (absoluto) | el toggle de la clave que sólo tiene este rol queda deshabilitado: «Es el último rol con «…»» (`lastHolderKeys`); el arreglo espejado es `PROTECTED_PERMISSION_KEYS`, fijado contra el catálogo por `role-guards.sql-parity.test.ts` |
| El catálogo de permisos es fijo por código (§4.6)                                                                                                           | no hay RPC de alta                                                                | nota en la matriz explicando por qué no hay botón                                                                                                                                                                                    |

### El bloque «Flujos» (R1)

Arriba de la matriz, en el detalle de cada rol: por flujo (USA, China, Repuestos; la fila China
llegó con C2, cuando existen `china.unit.*`), **Ver · Configurar · Mover** y de dónde sale cada respuesta (la
clave, con salto a su fila; el rol de sistema; las concesiones de la fase).
`describeRoleInFlows` (`lib/role-flows.ts`) calcula **sin I/O** lo que ya espejan
`passesRoleGate` (USA, entrada por entrada: la transición con lista propia o la
fase, más las concesiones) y la regla de repuestos y de China (clave de avanzar + lista
de la fase, sin exención: `china.unit.advance` con `china_unit_state_allowed_roles`, una
sola función compartida, `describeListedMove`). Describe lo guardado, no los interruptores sin guardar.

- **«Siempre» (USA) sale de ser dueño o admin (por rol) o, desde R2, de tener
  `logistics.state.transition.any`: «Siempre (por la clave)»**, con el motivo
  «Por la clave «…»» en cada fase. La clave no salta el grafo: una fase a la que no
  llega ninguna transición sigue sin alcanzarse. Si el rol es de dueño o admin, manda
  el rol («Por ser dueño»), que es lo que vale si un día se le quita la clave.
  «Mover» USA de un rol aditivo dice sólo lo que ese rol suma.
- Un rol aditivo suma a lo que la persona tenga por su rol de sistema: el bloque
  lo avisa; «Falta la clave» de Repuestos puede cubrirla otro rol de la persona.
- **La tabla «Logística» (H11, 2026-10-05)**: debajo de los tres flujos, cuatro filas —**Sección**
  (si entra y a qué pantallas, por `logistics.section.read`, y el alcance, por `logistics.read.all`),
  **Transporte**, **Embarques** y **Declaraciones** (qué ve en la sección y qué edita, por
  `transport.write` y `customs.write`; una clave de escribir sin la de la sección se dice «sólo desde la
  ficha» o «sin pantalla»)—, con `data-logistics` en cada fila. Las claves salen de `LOGISTICS_KEYS`, las
  mismas que el layout de `(logistica)`, el menú y la base. La nota dice si el rol entra, **por la
  clave** (antes, por rol).
- **Los tests**: `role-flows.baseline.test.ts` contrasta el detalle de «Mover»
  de USA, entrada por entrada, con la matriz de `state_transition` de
  `docs/rbac/baseline.csv` para los tres roles de sistema (comparte el lector
  `test/rbac-baseline.ts` con `state-targets.baseline.test.ts`).
- **Lecturas**: roles, permisos, `role_permissions`, las cuatro tablas puente, las
  fases y `rbac_permission_admin_count` van por `readWithRetry`: un error es un
  error, no «sin roles» ni «este rol no puede nada» (deuda 3c).

**Crear a partir de una plantilla copia, no hereda.** Elegir "basado en X"
precarga la matriz con los permisos de X en ese momento; el rol resultante es
plano y no queda vinculado. El modal lo dice con todas las letras, porque es
la clase de suposición que se descubre tarde.

## Escritura de valores por defecto (dos destinos)

`updateQuoteSetting(key, value, source)` es el camino para cambiar una sola
clave por defecto del cotizador. Valida contra `QUOTE_SETTING_TYPES`
(`lib/quote-settings.ts`) y después **enruta según si la clave se versiona**
(`lib/quote-formula.ts` → `isVersionedQuoteSetting`). El modal del header usa
la variante batch `updateQuotePresentationSettings` para guardar una combinación
atómica de claves no versionadas:

| Claves                                                       | Cuántas | Destino                                                                                                       |
| ------------------------------------------------------------ | ------: | ------------------------------------------------------------------------------------------------------------- |
| Constantes de cálculo (9 USA + 7 China + 12 compartidas)     |  **28** | Publica la versión **N+1 de ese origen** en `quote_formula_versions` (2 RPC: draft + publish)                 |
| Tipo de cambio (2, global)                                   |   **2** | `update_quote_constants`, igual que siempre                                                                   |
| Presentación (modo + mostrar Bs + 4 opciones ×3; nombres ×3) |  **21** | `update_quote_constants`; los seis ajustes del header traen su origen en el nombre y los nombres son globales |

El RPC `update_quote_constants` sigue haciendo `coalesce` columna a columna:
mandar una sola clave deja el resto intacto. Desde `20260921110000` asigna
EXACTAMENTE esas 23 claves (2 + 21) — antes también mantenía sincronizadas,
sin necesidad, las 28 versionadas (`isVersionedQuoteSetting` ya las enruta a
las RPC de fórmula, nunca a éste), lo que causó tres roturas seguidas del
cuerpo del RPC por copia/pega entre migraciones (ver `docs/DECISIONES.md`).
Una tercera columna de tipo de cambio, vestigial y sin lectura real (el modo
`unified` reutiliza el paralelo — `docs/PLAN.md`), salió de la allowlist en
el mismo commit: sigue en la base, sin dropear, pero ya no es editable desde
acá. `updateDollarRates` —el llamador de más frecuencia— quedó intacto.

**Las 21 de presentación no usan el `source` de la action para rutear** —a
diferencia de las 28 versionadas, donde `(key, value)` sola no alcanza (ver
más abajo)—: el origen ya viaja en el propio nombre de la clave
(`quote_show_bob_office`, `quote_show_exchange_mode_blue_office`); sólo el modo
por defecto necesita además validarse contra `EXCHANGE_MODE_KEY_SOURCE` en
`quote-settings.ts`. `source` igual se pasa siempre —la firma de
`updateQuoteSetting` no distingue— pero para estas 21 es sólo trazabilidad, no
ruteo; las tres etiquetas son globales. El modal usa
`updateQuotePresentationSettings` para guardar modo y visibilidad juntos sin
pasar por un estado intermedio inválido. Estas banderas filtran únicamente las
opciones del header: los `XCell` de las tasas siempre se muestran.

**Por qué la action necesita `source`.** 12 de las 28 versionadas pertenecen a
USA y a China a la vez (`quote_flete`, `quote_sure_percent`, los cinco
`quote_policy_*`, `quote_gto_*`, `quote_utility`, `quote_gasoline_dp_factor`,
`quote_transfer_percent`): hasta 20260827000000 las dos leían la MISMA columna,
así que mover el flete de USA movía el de China. Con una versión por origen ya
no, y `(key, value)` sola no alcanza para saber cuál publicar. El origen llega
del wizard por contexto (`QuoteDefaultsProvider`), no de las ~40 props
`defaultSetting` del `XCell`.

Las 28 columnas homónimas de `app_settings` quedaron **inertes**: conservan su
último valor, nadie las lee y llevan un `COMMENT ON COLUMN` que lo dice.
Borrarlas es un trabajo aparte.

El gate sigue siendo `checkAdminOrOwner()` y **no** `requireRole`: la llama un
Client Component, y el `redirect` de `requireRole` deja al llamador sin el
`{ error }` que espera para el toast. El candado real es doble — acá y en las
RPC, que son `SECURITY DEFINER`, revalidan el rol y validan `params` contra su
propio allowlist (`validate_quote_formula_params`), porque PostgREST las expone
al navegador.

Los porcentajes se guardan en decimal (`0.12` = 12%). La conversión desde el
entero que escribe el usuario ocurre siempre en la UI del cotizador.

## Guías: el editor a pantalla completa

`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar` viven en el route
group `src/app/(editor)/`, no en `(dashboard)`: pantalla completa, sin
sidebar ni topbar (mismo grupo que `/compartir/[quoteId]`). El listado
(`guias-screen.tsx`) y Categorías se quedan en `(dashboard)`; conviven porque
un route group no cambia la URL. Diseño completo, decisiones y verificación
caso por caso en [`docs/rediseno/guias-plan.md`](../../../docs/rediseno/guias-plan.md).

- **`ArticleForm`** (`components/guias/article-form.tsx`) es el único dueño
  de estado — mismo patrón "padre dueño + hijos de presentación" que
  `share/ShareModal`. El wrapper fuerza `key={article?.id ?? 'new'}` para que
  dos guías nunca compartan estado si algo reutilizara la instancia
  (`article-form.test.tsx`). Todo lo de `article-editor/` es presentación
  pura: recibe props, no toca Supabase ni actions.
- **Escribir / Sitio** (`EditorTab`, en `useState`, no en la URL — acá nadie
  vuelve a un editor "en Sitio") son huecos condicionales de un solo árbol
  (`article-canvas.tsx`): cambiar de pestaña no remonta `ArticleBodyEditor`,
  así que el historial de deshacer de Tiptap sobrevive. Sitio es el mismo
  documento con `editor.setEditable(false, false)`, no un segundo render — la
  promesa es **estructura idéntica** a `elimportadordevehiculos.com`, nunca
  tipografía ni color, y lo dice en pantalla.
- **El botón primario alterna con `publicationStatus(article)`**
  (`lib/web-articles-editor.ts`): «Guardar borrador» en `nueva`, «Publicar»
  en `borrador`/`despublicada` (guarda y además publica, con el mismo
  confirm que el listado), «Guardar cambios» en `publicada`. No hay
  segmentado Borrador/Publicada — sería un estado duplicado; la sección
  «Publicación» del panel es un chip de solo lectura + «Despublicar».
- **Nada cae en un vacío feo ni en una trampa** (`guias-plan.md` §6): sin
  portada o sin cuerpo, Sitio lo dice en vez de dejar un hueco mudo; una
  categoría jubilada o un autor que dejó de ser perfil público avisan inline
  en vez de fallar recién al guardar sin explicación; los enlaces del panel
  a Equipo/Categorías pasan por el mismo confirm de cambios sin guardar que
  "Volver"; un fallo de red al guardar (incluida la subida de imágenes) cae
  en una banda de error persistente (`role="alert"`, `--color-rust-ink`), no
  en un "Guardando…" trabado para siempre.

## Buckets de Storage: portada de guías y foto de testimonios

`sitio-web/guias` sube la portada y las imágenes intercaladas del cuerpo al
bucket `web-articles`; `sitio-web/testimonios` sube la foto del cliente a
`web-testimonials`. Los dos comprimen siempre con `compressImage` antes de
subir (`lib/web-article-cover-images.ts`, `lib/web-testimonial-photo-images.ts`
→ `@/lib/images/uploads`) y ya tenían `allowed_mime_types` (`webp/jpeg/png`)
desde que se crearon. Tabla completa de los 8 buckets del repo (compresión,
MIME, huecos cerrados) en
[`catalogo/README.md`](../catalogo/README.md#storage-los-8-buckets-del-repo-auditoría-2026-09-17).
Lo que sí cambió en la auditoría de 2026-09-17: los gates
`validateWebArticleImageFile`/`validateWebTestimonialPhotoFile` rechazaban un
HEIC sin MIME asociado en el SO (`file.type === ''`) con el mensaje genérico
"El archivo debe ser una imagen" en vez de dejarlo llegar a `compressImage`,
que da el mensaje específico de HEIC.

## Dependencias

- Consumida por el **chrome** (`app/(dashboard)/layout.tsx` +
  `components/layout/exchange-rate-widget.tsx`): `getExchangeRates` y
  `DollarInputs`. Es el único consumidor de esta feature que no es una página.
- Consumida por **`cotizaciones`**, que importa `updateQuoteSetting`,
  `tax-actions`, `transport-actions`, `depreciation-actions`,
  `lib/quote-settings` y `types.ts` (incluido `isDepreciationScope`/
  `DEPRECIATION_SCOPES`) para editar los defaults, las tablas de ayuda y los
  factores de depreciación, todo desde modales del propio wizard.
- Importa de **`cotizaciones`** (dirección `configuracion → cotizaciones`):
  `components/formulas` (`FormulasAdmin`, composición de UI para
  `/configuracion/cotizacion`) y `queries/formula-versions#getFormulaVersionHistory`
  (query puntual que `cotizaciones` expone a propósito). La dirección de
  escritura sigue siendo la documentada arriba (`cotizaciones → configuracion`,
  `updateQuoteSetting` y el resto); ésta es la dirección de
  lectura/composición para una sola pantalla.
- **Importa de `vehiculos`** (`configuracion → vehiculos`, sólo
  `vehiculos/lib/state-targets#passesRoleGate`, un helper puro): el bloque «Flujos»
  de roles usa la misma función que espeja `change_vehicle_state()` en vez de
  reimplementarla. No toca el barrel de `vehiculos`.
- **Importa de `perfil`** `lib/handle` (formato del usuario, `lib/public-profile.ts` y el
  formulario de datos públicos del equipo) — una `lib/` sin estado, que `/perfil`
  también usa.
- **Importa de `perfil`** (dirección nueva, `configuracion → perfil`, sólo
  para `hub/clear-visited-card.tsx`): `actions/visited-actions#clearMyVisited`
  y `@/lib/visited-store#clearVisited`. Es composición de una acción
  personal, no un dato de negocio — `/perfil` y su propio
  `ClearVisitedSection` no se tocan; esta tarjeta es una presentación nueva
  y compacta de la misma action, porque su pantalla de origen estaba fuera
  de alcance para restilizar in-place.
- **`@/components/ui`** — `Field`, `Card`, `Modal`, `Drawer`, `EmptyState`,
  `RoleBadge`, `TagPill`, `ColorPicker`, `Switch`, `use-confirm`,
  `list-search`, `table` (`DataTable`).
- **`@/features/auth/lib/permissions`** — `getEffectivePermissions()` en
  `/configuracion/roles`, `/configuracion/equipo` y en `ConfigHub` (para
  decidir la tarjeta de roles).
- **`@/features/auth/lib/roles`** — `getRoleContext()` en `queries/roles.ts`
  y `queries/equipo.ts`, de donde sale la dominancia.
- **`lead_advisors`** (consultada directamente en `queries/equipo.ts`, no vía
  `leads/queries/lead-scope.ts#getOwnedLeadIds`): esa función es un helper de
  scoping de seguridad para RLS, pensado para "qué leads puede VER un
  asesor", no para la agregación administrativa "cuántos tiene" que necesita
  la columna "Cartera".
- **`@/features/auth/lib/auth`** — `requireRole` en cada `page.tsx` de esta
  feature y en `port-actions.ts`; `checkAdminOrOwner` (variante que devuelve
  `{error}` en vez de redirigir) en las actions llamadas desde el cliente,
  `updateDollarRates` incluida.
- **`repuestos`, sólo una lib pura** (B9): la sección «Repuestos» de
  `/configuracion/cotizacion` importa `repuestos/lib/money` (`PartCurrency`,
  `CURRENCY_OPTIONS`, `formatAmount`: las monedas y su formato, definidos una vez
  del lado que los expone a propósito). Nada más cruza: ni el barrel raíz ni
  componentes ni queries. La tarjeta «Falta configurar el cotizador de
  repuestos» es de `repuestos` (`components/cotizador/`) y recibe un booleano.
- **`repuestos`, sólo por URL** (B2b): la pestaña Repuestos de
  `/configuracion/flujos` envía a `/repuestos/catalogos` para los tipos de
  documento (si la persona tiene `parts.project.read`), y la sidebar de
  `(repuestos)` envía de vuelta a `?flujo=repuestos`. **Ninguna importación**
  entre las dos features en ningún sentido: los datos de repuestos se leen con
  sus propias queries (`queries/flujos-repuestos.ts`) y las RPC son de la base.
- **`@/features/actividad/lib/*`** — `flow-history.tsx` reusa `ACTION_LABEL`,
  `ACTION_TONE`, `changedKeys()` y `fieldLabel()` en vez de duplicar los mapas
  de traducción. La dirección es `configuracion → actividad` y no se invierte:
  actividad no sabe nada de esta pantalla.

## Puntos de extensión

- **Una sección más del inspector, o una regla que un flujo todavía no tiene**: una
  fila en `FLOW_SUPPORT`/`FLOW_RULE_DEFAULTS` (`lib/flow-rules.ts`) **y** en
  `_flow_supports()`/`_flow_rule_default()` (misma migración; la sonda de
  `sql-parity` compara las dos), su lector, y el `if (rules.x)` que la envuelve en
  `flow-inspector.tsx`; nadie compara `kind` a mano. Cableado nuevo (no una regla):
  `FLOW_STRUCTURE`. **Una clave
  más de dato evaluable en repuestos** (`project.*` en B5/B7): la fila en
  `PART_FLOW_FIELDS` (`lib/flow-fields.ts`) **y** en
  `_part_state_requirement_fields()` + su rama de `_part_item_field_is_set()`, en
  la misma migración (el test de paridad compara las dos listas y exige una rama
  por clave); «Qué pide para entrar» la ofrece sin tocar la UI.
- **Un flujo más que ofrezca transporte**: su clave de editar el transporte en
  `flow_transport_options` y la de configurar en las otras dos RPC (China ya las tiene
  desde C2: `china.unit.write` y `flows.china.write`), y su entrada en
  `SHARE_CANDIDATES` (`lib/flow-transport.ts`) para que la pantalla lo ofrezca;
  `flow-transport.sql-parity.test.ts` compara las claves de la RPC con las de
  `FLOW_WRITE_KEY`.
- **Nueva constante del cotizador**: la clave a `QUOTE_SETTING_TYPES`
  (`lib/quote-settings.ts`), **clasificarla** en uno de los cinco conjuntos de
  `lib/quote-formula.ts` —si no, la guarda de exhaustividad deja de compilar a
  propósito, para que nadie agregue una clave sin decidir si se versiona—, la
  misma clave en el allowlist de `validate_quote_formula_params` (SQL, que es
  el candado real), y la prop `defaultSetting` al `XCell` que la consume (ver
  `cotizaciones/README.md`). Si la constante entra a la fórmula de USA o
  China, además hace falta sumarle una fila en `lib/quote-formula-rows.ts`
  (banda + precedentes) — si no, `quote-formula-rows.test.ts` falla a
  propósito, mismo espíritu que la guarda de exhaustividad de arriba: nadie
  agrega una clave a la fórmula sin decidir dónde cae en la grilla. Sólo hace
  falta columna nueva en `app_settings`
  —y `pnpm gen:types`— si la constante **no** se versiona (tipo de cambio o
  presentación); las versionadas viven en `quote_formula_versions.params`.
- **Nueva tabla de referencia con CRUD simple**: nuevo archivo en `actions/` +
  su payload en `types.ts`; la UI va donde se consulta el dato — inline en el
  wizard si es una ayuda puntual (`tax-actions`, `transport-actions`), o con
  ruta propia si necesita un gate server-side antes del render
  (`depreciation-actions`, ver `cotizaciones/README.md`).
- **Cambiar el mapa de puertos**: vive en `components/puertos/`, partido por
  responsabilidad (mapa de consulta vs. editor de áreas vs. tabla vs.
  búsqueda — ver Flujo de datos), con ruta propia (`/configuracion/puertos`,
  montada vía `components/puertos-loader.tsx`) y tarjeta en el hub. El país de
  un puerto ya no es una lista cerrada: sale del punto clicado, resuelto por
  point-in-polygon contra `public/geo/world.topo.json`
  (`lib/point-in-country.ts`, `resolveCountryFromPoint`) — cualquier país que
  el archivo traiga hoy funciona, con o sin puertos todavía (`CountryPicker`
  navega a uno vacío; `lib/ports-country.ts#ensureActiveGroup` le arma la
  pestaña). Sumar un país nuevo es sumar su `id` numérico ISO a
  `WORLD_COUNTRIES` en `scripts/gen-map-geometry.ts` y correr
  `pnpm gen:map-geometry` (regenera `world.topo.json` **y**
  `lib/world-country-codes.generated.json`, del que sale el nombre en español
  vía `Intl.DisplayNames` — nada hardcodeado) — nada más: las pestañas, el
  selector y el nombre ya salen de ahí. `lib/map-geography.ts#COUNTRY_GEOGRAPHY`
  quedó como el detalle opcional (adm1 + ciudades de referencia + bbox a
  mano) de EE. UU./Chile únicamente; sumarle adm1 a otro país (China
  incluido) sigue siendo trabajo aparte, no bloquea tener sus puertos.
  `Etiquetas del equipo` sigue fuera, sin implementación decidida.
- **Nueva clave de permiso**: se siembra por migración en `public.permissions`
  junto con la política que la consulta, y se agrega a `PermissionKey` en
  `src/types/database.ts`. La matriz la muestra sola, agrupada por su
  `module`; si el módulo es nuevo, sumar su etiqueta en `lib/roles-ui.ts`
  (tiene caída al valor crudo, así que no es obligatorio).
- `subs/settings/states-manager.tsx` (`StatesManager`) quedó sin caller
  cuando `/configuracion/flujos` lo reemplazó, y se borró por no tener
  consumidor — el historial de git es la referencia si hace falta algo
  parecido.
