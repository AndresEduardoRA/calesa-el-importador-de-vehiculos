# Flujos de estado (`/configuracion/flujos`)

Parte del [README de `configuracion`](../README.md). Los porqués están en [`DECISIONES.md`](../../../../docs/DECISIONES.md) ›
«Flujos por origen» y «Repuestos».

## Un motor, tres flujos

- `FlowKind` = `usa | china | parts`, elegido con `?flujo=usa|china|repuestos` (`vehiculos` es alias de `usa`).
- `FLOW_STRUCTURE` (`lib/flow-model.ts`) es el **cableado** de cada flujo: catálogo de datos y de documentos, sustantivo y
  género (`nounForms`), llegada, contenedor, aduana. La pantalla pregunta ahí; no se compara `kind` a mano para eso.
- `lib/flow-rules.ts`: cuatro reglas (logística, alerta por demora, vitrina, portal). **Soportada** es código
  (`FLOW_SUPPORT` = `_flow_supports`: USA las cuatro, China sólo demora, Repuestos ninguna); **encendida** es dato
  (`flow_settings`; sin fila, `FLOW_RULE_DEFAULTS`). Una regla no soportada se muestra apagada con su motivo; una de marca no se
  apaga con fases marcadas.
- China y Repuestos reutilizan la pantalla de USA: `lib/china-flow-data.ts` y `lib/part-flow-data.ts` adaptan sus filas a la
  forma de las de vehículos, con valores neutros en lo que no aplica. Las acciones que sólo existen en USA son opcionales en
  `FlujosActions` y fallan con mensaje (`missingAction`).

## Acceso (`lib/flow-access.ts`)

Edita cada pestaña quien tiene su clave: `logistics.state_config.write`, `flows.china.write`, `flows.parts.write`. La ve además
dueño y admin, en lectura. Un `?flujo=` ajeno o desconocido cae a la primera pestaña visible; `notFound()` sólo si no ve
ninguna. Las tres claves no llegan juntas: un rol aditivo puede tener una sola.

Los catálogos tienen **otra** clave: `logistics.catalog.write` (documentos USA en una modal de esta pantalla, «Se usa como»,
vencimientos), `china.catalog.write` y `parts.catalog.write` (en pantallas de `china` y `repuestos`).

## Escritura

- Toda mutación es una RPC `SECURITY DEFINER`: nadie inserta en `audit_logs` desde el cliente, así que cambio y auditoría van
  en la misma transacción. Las actions revalidan su ruta **y `('/', 'layout')`**: las fases las leen muchas pantallas.
- Las RPC de China y Repuestos son gemelas de las de USA (firma y SQLSTATE; lo fija `flow-config-twins.sql-parity.test.ts`):
  un cambio se replica.
- El patch de fase (`update_*_state`) distingue campo ausente (no tocar) de `null` (limpiar), con `updated_at` esperado y
  `PT409`. Una marca nueva por fase lleva **su propia RPC**: los cuerpos de las existentes están fijados por tests.
- **Reordenar** (`reorder_*_states`) permuta los `sort_order` que los ids ya ocupan, **no renumera**: cadena, salidas y
  jubiladas comparten secuencia («Cancelado» en 999 es un centinela). Una lista parcial es lo normal; el esperado es el mayor
  `updated_at` del grupo (`expectedListVersion`, `lib/state-reorder.ts`, el mismo cálculo en puro).
- **Borrar una fase** cascadea transiciones, requisitos y roles (`stateCascade` lo anticipa). `stateDeletionBlockers` espeja
  los rechazos: fase inicial, entidades paradas o en el historial, fase usada
  por la autoclasificación de subasta, fase esperada por otra.
- Los conteos por fase de China y Repuestos salen de RPC de agregados (`china_flow_counts`, `part_flow_counts`): un `count`
  bajo RLS daría cero a quien configura sin poder leer.
- El historial se acota por `target_table` (`FLUJOS_AUDIT_TABLES`): los tres flujos usan los mismos verbos.

## Qué pide una fase para entrar

Tres tipos de requisito (`kind`): documento, dato (`field`) y espera (`wait`). Lo bloqueante que la fase actual pide no se puede
vaciar desde la entidad; lo que sólo avisa no frena.

- **Documento**: formatos (`lib/document-mime-groups.ts`, fijado contra el bucket) y mínimo/máximo; `max_files` NULL = sin
  tope. Editar la forma no cambia `kind` ni tipo (quitar y recrear). Un tipo en uso se **jubila**; `delete_document_type` sólo
  borra huérfanos, contando también documentos borrados suavemente y en papelera
  (`get_document_type_reference_counts`). El vencimiento del tipo: `set_document_type_expiry` (`PT409`).
- **Dato**: claves fijas en `lib/flow-fields.ts` (`FLOW_FIELDS`, `CHINA_FLOW_FIELDS`, `PART_FLOW_FIELDS`), espejo exacto de
  `_*_state_requirement_fields()`. Una clave nueva entra con fila TS, fila SQL y **su evaluador** en la misma migración. Sólo
  USA «Chapería pagada (umbral)» lleva porcentaje (`threshold_pct`, obligatorio, `set_state_requirement_threshold`).
- **Espera** (`lib/flow-model.ts`; tablas `*_state_requirements.wait_*_state_id`): USA y China esperan fases de Repuestos, y
  Repuestos de USA o de China. Se elige sólo entre fases activas, nace «sólo avisa» y la gatea la clave del flujo que espera.
  «Revisar» avisa esperas cruzadas bloqueantes (ninguna puede ocurrir primero) y esperas a fases jubiladas. La fase esperada
  no se borra (FK `RESTRICT`). Sin el otro extremo cargado (`connections`), la espera se muestra igual con el id.

## Ajustes del flujo

- **Conexiones**: la **fase de llegada** (USA y China; a lo sumo una por flujo, marcar otra desmarca) alimenta «Llegó el
  vehículo» de Repuestos con la primera entrada a esa fase exacta. «Esperan a este flujo…» se ve pero se edita en la otra
  pestaña (`?fase=<id>` abre una fase: `flowPhaseHref`).
- **Llegada para el cliente** (sólo USA, `set_flow_client_arrival`): la fase con la que el portal dice «Llegó a destino». Es un
  ajuste del flujo, no una marca por fase. «Revisar» avisa si está vacía y hay embarques.
- **Transporte** (`lib/flow-transport.ts`, `set_flow_transport_offer`, reemplaza la oferta entera): lista vacía no restringe;
  compartir es de un solo nivel (USA ↔ Repuestos; China no comparte); nunca puertos no disponibles ni empresas privadas; lo ya
  guardado se respeta (`withSavedOption`). Tres lectores distintos: `flow_transport_options` (lo que se ofrece; clave de editar
  transporte del flujo), `flow_transport_carrier_candidates` (entre qué se elige; quien configura puede no leer
  `contact_companies`) y `getOfferingFlows` (impacto al borrar un puerto o empresa, FK `CASCADE`).
- **Umbral de demora**: nadie lo calcula aparte de `flow_stale_threshold` / `effectiveStaleThreshold` (`lib/stale-policy.ts`;
  0 = sin alerta). La pantalla muestra el _configurado_. En China, «Revisar» cuenta como sin salida la fase no final que sólo
  sale a jubiladas.

## Marcas por fase

Cada una con RPC propia, `PT409` contra el `updated_at` de la fase y fila `state_updated`; la hace cumplir la base, no la
pantalla.

- **Contenedor** (`allows_container_assignment`, `set_phase_container_window`, los tres flujos, clave de configurar ese flujo):
  nace encendida; apagada, no se pone, cambia ni vacía contenedor (ni booking / BL en USA y China; en Repuestos, el contenedor
  efectivo, «Viaja con el vehículo» incluido). Lo cargado se conserva. «Revisar» avisa `contenedor-inalcanzable` cuando una fase
  exige el contenedor y ningún camino hasta ella pasa por una fase que permita cargarlo.
- **Declaración de aduana** (sólo USA, `set_phase_customs_window`, `logistics.state_config.write`). «Revisar» avisa
  `aduana-sin-acceso` (`lib/customs-access-check.ts`): una fase pide «Tiene DUI» o «Tributos pagados» y algún rol que puede
  moverla no tiene `logistics.read.all`, así que para él nunca se cumplen.
- **«Se usa como»** de categorías de gasto y tipos de documento (`lib/catalog-purpose.ts`): a lo sumo una fila por uso; así se
  reconocen, nunca por UUID.

## Fuera de regla

Entidades paradas en una fase sin cumplir lo bloqueante que pide: se listan (inspector y «Revisar»), no se mueven ni frenan.
Las calcula la base con el evaluador del cambio de fase (`*_out_of_rule`, hasta `OUT_OF_RULE_PHASE_LIMIT` por fase), sin
esperas, stock ni papelera. Sólo trae **lo que quien mira puede ver**: cuando no ve todo (`outOfRuleVisibility`) la pantalla lo
dice, para que una lista vacía no se lea como «todos cumplen». Un error de lectura lanza. Antes de volver bloqueante o endurecer
un requisito se pregunta cuántos quedarían fuera (`previewRequirementImpact`, `*_requirement_impact`).

## Quién puede mover

- **USA** (roles por fase y por transición): la lista propia de la transición manda sobre la de la fase; dueño y admin siempre;
  `{}` es «nadie más». Los adicionales (sólo roles no de sistema) se escriben por `set_vehicle_state_allowed_roles` y
  `set_vehicle_transition_roles`, que exigen dominar cada rol que se agrega o quita y **reemplazan el conjunto**: un rol no
  dominado ya concedido viaja al guardar. `lib/flow-role-rules.ts` es el espejo de lectura (`passesRoleGate`).
  `setStateRoleRule` usa dos RPC sin transacción común: primero la que puede rechazar.
- **Repuestos y China**: sólo por fase, **sin exención** de dueño o admin: clave de avanzar (`parts.item.advance`,
  `china.unit.advance`) y, si la fase lista roles, uno de ellos. Si ninguna persona con la clave tiene esos roles, se avisa
  «nadie puede mover hasta acá» (`lib/part-role-rules.ts`).

## Puntos de extensión

- **Regla para un flujo que no la tiene**: `FLOW_SUPPORT`/`FLOW_RULE_DEFAULTS` y `_flow_supports()`/`_flow_rule_default()`
  (misma migración), su lector y su sección en el inspector.
- **Clave de dato**: ver «Dato» arriba; la pantalla la ofrece sin tocar la UI.
- **Ofrecer transporte en otro flujo o compartirlo**: claves de las tres RPC, `FLOW_WRITE_KEY` y `SHARE_CANDIDATES`
  (`flow-transport.sql-parity.test.ts` las compara).
