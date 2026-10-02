# El flujo logístico: de la subasta al cliente

Mapa de punta a punta del recorrido de un vehículo, para servir de base a una
explicación dentro de la app. Método: cada afirmación no trivial cita su
fuente (archivo:línea, migración o seed). Lo que no se pudo confirmar en
código o en el catálogo de la base queda en la sección [Preguntas
abiertas](#8-preguntas-abiertas) — no se completa con lo que "parece
razonable".

## 1. Invariante vs. Dato

Lo primero que separa cómo se explica todo lo demás.

**INVARIANTE — vive en código, cambia con un deploy:**

- `change_vehicle_state()` y el orden fijo de sus 6 validaciones (§3).
- `isBoardPhaseState()` — qué estados cuentan como "fase de la cadena"
  (`src/features/logistica/lib/board-phases.ts:28-32`:
  `is_logistics_phase && is_active && !is_final`).
- `nextBoardPhase()` — a qué fase ofrece avanzar el botón "Avanzar"
  (`src/features/logistica/lib/next-phase.ts`).
- La regla de precedencia de la Bandeja del día
  (`src/features/logistica/lib/inbox-buckets.ts:105-163`, `INBOX_BUCKETS`).
- Las 4 alertas SQL (`vehicle_stalled`, `customs_tax_due`,
  `shipment_eta_due`, `expense_over_budget`, `20260802130000`-`…003`).
- La regla "no se toca la composición de un embarque/DUI en curso" — vive en
  TypeScript, **no** en un constraint de base, ver §4.

**DATO — filas que un admin/owner edita, no texto en un archivo `.ts`:**

- Las 24 filas de `vehicle_states`, las ~46 de `vehicle_state_transitions`,
  las 15 de `vehicle_state_requirements`.
- `app_settings.logistics_stale_days_default` /
  `logistics_tax_due_warn_days` / `logistics_eta_warn_days`.

**La brecha real entre "es dato" y "se edita desde la UI".** `/configuracion/flujos`
(gate: permiso `logistics.state_config.write`, hoy `admin` y `owner`;
`src/features/configuracion/README.md:156-161`) permite:

- de un estado: **nombre, color, `sort_order`, `is_initial`/`is_final`** (alta:
  `src/features/configuracion/components/flujos/new-state-form.tsx`; edición:
  `flow-inspector.tsx`, vía RPC `update_vehicle_state`,
  `supabase/migrations/20260907140001_config_vehicle_state_rpcs.sql:141-147`);
- **agregar/quitar transiciones** (`add_vehicle_state_transition`/
  `remove_vehicle_state_transition`, mismo archivo, líneas 225-331);
- **agregar/quitar/marcar bloqueante un requisito documental**, y renombrar
  un tipo de documento (`src/features/configuracion/actions/state-requirement-actions.ts`,
  vía RPC, `supabase/migrations/20260907150000_config_state_requirement_rpcs.sql`).

Lo que **no** expone ningún control en esa pantalla, aunque sea columna real
de `vehicle_states`: `is_logistics_phase` (se muestra como badge de solo
lectura), `allowed_roles`, `stale_after_days` (se muestra, no se edita),
`is_client_visible`, `client_label`, `client_description`. Hoy esos seis
campos solo se tocan por migración o SQL directo — son "dato" en el sentido
de que viven en una fila, pero la única forma de cambiarlos es una migración
nueva, no un formulario. `docs/web-publica.md:193-195` lo confirma
explícitamente para los tres últimos: están en la lista de "lo que hay que
construir en el CRM", no construido todavía.

## 2. El recorrido completo

### El punto de arranque real

Un vehículo se crea (alta manual, o importado de Copart/IAAI vía
`actions-copart.ts` → `lib/vehicle-auction/fetch.ts`, apibara.tech —
`src/features/vehiculos/README.md:70-76`) con `current_state_id = NULL`: el
`INSERT` de `src/features/vehiculos/actions/vehicle-crud.ts:412-445` no lo
setea. El vehículo **no tiene fase logística hasta que alguien llama
`change_vehicle_state()` hacia un estado `is_initial = true`** — hoy el
único es "En subasta" (`supabase/seed/01_base.sql:368`). "Nace en subasta"
no es automático: es la primera transición explícita que alguien ejecuta.

### Las 24 fases, en 4 tramos

Fuente: `supabase/seed/01_base.sql:364-382` (15 filas base) +
`supabase/seed/02_catalogos.sql:106-230` (9 filas de la cadena granular +
los `UPDATE` que jubilan/renombran/backfillean `is_logistics_phase`) — ver la
salvedad de procedencia de estos datos en [Preguntas
abiertas](#8-preguntas-abiertas).

**Tramo 1 — pre-logística** (`is_logistics_phase = false`):

| `sort_order` | Estado                 | Notas                                                  |
| ------------ | ---------------------- | ------------------------------------------------------ |
| 10           | En subasta             | `is_initial = true`; `allowed_roles` incluye `advisor` |
| 20           | Pendiente de resultado | —                                                      |
| 35           | Subasta perdida        | final (`is_final = true`)                              |

**Tramo 2 — la cadena logística granular** (`is_logistics_phase = true`, 12
fases activas; es donde entran embarque y aduana, ver abajo):

| `sort_order` | Estado                                   |
| ------------ | ---------------------------------------- |
| 30           | Subasta ganada                           |
| 32           | Grúa a patio USA                         |
| 34           | En patio/warehouse USA                   |
| 36           | Embarcado (naviera)                      |
| 38           | Arribado a puerto Chile                  |
| 42           | En chapería (Chile)                      |
| 44           | Chapería finalizada / control de calidad |
| 46           | En tránsito terrestre a Bolivia          |
| 52           | En nacionalización (aduana Bolivia)      |
| 54           | RUAT en trámite                          |
| 80           | En patio                                 |
| 85           | Alistamiento / preparación final         |

`is_logistics_phase` en estas 12 no es un valor sembrado a mano por fila:
es un backfill (`sort_order BETWEEN 30 AND 85 AND is_active AND NOT
is_final`, `supabase/seed/02_catalogos.sql:215-220`) — por eso el documento
lo deriva del rango en vez de enumerarlo como dato suelto por fila.
"Alistamiento / preparación final" es el antiguo estado `008` ("En
reparación / preparación") renombrado y resituado en `sort_order = 85`
(`02_catalogos.sql:174-181`) — explícitamente **no** es la chapería de
Chile: es el ajuste final en Bolivia antes de entregar.

**Tramo 3 — cola comercial** (`is_logistics_phase = false`):

| `sort_order` | Estado                                                                  |
| ------------ | ----------------------------------------------------------------------- |
| 90           | Reservado                                                               |
| 100          | Pago parcial                                                            |
| 110          | Pago completo                                                           |
| 120          | En proceso de entrega                                                   |
| 130          | Entregado (final; único destino cuyo `allowed_roles` es solo `{owner}`) |
| 999          | Cancelado (final)                                                       |

**Los 3 jubilados** (`is_active = false`, pero `is_logistics_phase = true`):
En tránsito (`sort_order 40`), En aduana (`50`), Liberado de aduana (`60`) —
el ciclo viejo de 3 fases que la cadena granular reemplazó
(`02_catalogos.sql:156-167`). Siguen siendo estado actual válido de
vehículos históricos y aparecen agrupados aparte ("Fuera de la cadena") en
La cadena; ya no son elegibles como destino de una transición nueva
(`change_vehicle_state()` rechaza cualquier destino con `is_active = false`,
§3).

### Dónde entran embarque y aduana

Ninguno de los dos agrupadores está atado por FK a un `vehicle_state`
concreto — son ortogonales al catálogo de fases, no un nivel más de él
(`customs_declarations` no tiene ninguna columna que referencie
`vehicle_states`, verificado sobre su `CREATE TABLE`,
`supabase/migrations/20260907123007_remote_schema.sql:8861-8875`). En la
práctica:

- Un **embarque** (`shipments`) agrupa vehículos durante el tramo marítimo,
  típicamente mientras están entre "Embarcado (naviera)" y "Arribado a
  puerto Chile" — pero eso es convención de uso, no restricción de esquema.
- Una **declaración aduanera** (`customs_declarations`) agrupa vehículos
  típicamente parados en "En nacionalización (aduana Bolivia)" — misma
  salvedad: nada en el esquema lo fuerza.

Los dos son, en palabras del propio comentario de la tabla, agrupadores para
"operar sobre todos a la vez" (prorratear flete, cargar tributos, subir un
documento común, cambiar de fase en lote) — no un paso más del camino del
vehículo. Fuente narrativa completa:
`src/features/logistica/README.md:752-986` (Embarques) y `:988-1295`
(Declaraciones, con la justificación de por qué es pantalla propia y no una
vista filtrada por fase en `:1008-1019`).

## 3. Qué hace avanzar un vehículo, quién puede, qué bloquea

### Las 6 validaciones, literal de la base

Toda transición de fase pasa por una única función, `change_vehicle_state(p_vehicle_id,
p_to_state_id, p_note)` (`SECURITY DEFINER`,
`supabase/migrations/20260907123007_remote_schema.sql:1098-1184`). El orden
exacto está escrito en su propio `COMMENT ON FUNCTION` (línea 1190), copiado
sin resumir:

> Cambia el estado de un vehículo validando, en orden: vehículo vivo, estado
> destino existente, estado destino activo (is_active), transición
> permitida, rol del caller (vehicle_state_transitions.allowed_roles con
> fallback a vehicle_states.allowed_roles; owner y admin siempre pueden) y
> requisitos documentales bloqueantes de vehicle_state_requirements (solo
> cuentan documentos approved y NO borrados). Escribe vehicle_state_history
>
> - audit_logs y notifica.

Con el detalle de cada paso, leído del cuerpo (líneas 1109-1163):

1. El vehículo existe y no está borrado (`deleted_at IS NULL`).
2. El estado destino existe.
3. El estado destino está `is_active = true` (uno jubilado no puede ser
   destino de nada nuevo).
4. Hay una fila en `vehicle_state_transitions` de `current_state_id` al
   destino — **o**, si el vehículo todavía no tiene `current_state_id`
   (recién creado), el destino tiene que ser `is_initial = true`.
5. El rol de quien llama está en `coalesce(vehicle_state_transitions.allowed_roles,
vehicle_states.allowed_roles)` de esa transición/destino — salvo que sea
   `owner` u `admin`, que siempre pasan este paso sin importar la lista.
6. Ningún requisito `is_blocking = true` del destino queda sin un
   `vehicle_documents` de ese tipo en estado `approved` y no borrado
   (`deleted_at IS NULL`).

Si todo pasa: escribe `vehicles.current_state_id`, inserta en
`vehicle_state_history`, en `audit_logs`, y notifica
(`notify_vehicle_state_change()`).

### Quién puede, en la práctica

Owner y admin siempre pueden transicionar cualquier cosa (paso 5, sin
excepción). Un asesor solo puede lo que el `allowed_roles` de la transición
o del estado destino le habilite explícitamente — y por defecto **ningún
asesor toca la cadena logística granular**: las 9 filas `016`-`024` de
`vehicle_states` se sembraron con `allowed_roles = ARRAY[]::user_role[]`
(`supabase/seed/02_catalogos.sql:106-117`, comentario explícito: "ningún
advisor transiciona logística; owner y admin siempre pueden"). Los únicos 3
estados con `advisor` en su `allowed_roles` son puntualmente comerciales: En
subasta, En patio y Reservado (`01_base.sql:368,376-377`).

### 4 puntos de entrada al RPC, con distinta anticipación

`change_vehicle_state` se llama desde exactamente 4 lugares del código
TypeScript:

| Call site                                                                             | Anticipación en la app antes de llamar                                                                       |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/features/logistica/actions/shipments-actions.ts:399` (`applyShipmentTransition`) | Preview + `concurrencyConflict()` releído contra la BD (`src/features/logistica/queries/bulk-transition.ts`) |
| `src/features/logistica/actions/customs-actions.ts:530` (`applyCustomsTransition`)    | Igual al anterior, mismo helper compartido                                                                   |
| `src/features/logistica/actions/actions.ts:33` (`changeVehicleStatePhase`)            | Ninguna — depende 100% del rechazo del RPC                                                                   |
| `src/features/vehiculos/actions/actions.ts:70` (`changeVehicleState`)                 | Ninguna — depende 100% del rechazo del RPC                                                                   |

Ninguno de los 4 repite las validaciones 2-6 del lado TypeScript antes de
llamar; lo más que hacen los dos primeros es anticipar el motivo de rechazo
para mostrarlo en la UI (`computeTransitionBlock`,
`src/features/logistica/lib/state-transition.ts`) y detectar si otra
pestaña ya movió al vehículo entre el preview y el apply — "una comprobación
de UI, no un candado", porque `change_vehicle_state()` no tiene token de
concurrencia (`src/features/logistica/README.md:922-932`).

### Qué bloquea de verdad, y qué es solo checklist

`vehicle_state_requirements.is_blocking` es el único criterio — no hay una
columna de "tipo de requisito" separada, el "tipo" es directamente el
`document_type_id` referenciado (`CREATE TABLE`,
`supabase/migrations/20260907123007_remote_schema.sql:10801-10809`).
`is_blocking = true` hace que el paso 6 de arriba rechace la transición;
`is_blocking = false` solo alimenta el checklist "aprobados/esperados" de la
UI (`computeDocumentProgress`,
`src/features/logistica/lib/document-progress.ts`, la única regla, también
importada por `vehiculos`) y nunca bloquea nada.

De las 15 filas sembradas: 6 son bloqueantes
(`supabase/seed/02_catalogos.sql:136-143` — título de propiedad antes de
embarcar, Bill of Lading antes de "Embarcado", evidencia foto pre/post
chapería, MIC/DTA y DUI antes de nacionalizar) y 9 son solo informativas (4
en `02_catalogos.sql:149-154` + 5 en la única migración vigente con
`INSERT` sobre esta tabla que sobrevivió al squash,
`supabase/migrations/20260907160000_uncovered_phase_document_requirements.sql:65-81`
— comprobante de retiro de subasta, aviso de llegada, carta de porte
terrestre, acta de recepción en patio, checklist de alistamiento).

## 4. Qué se agrupa y qué es por vehículo, y por qué

**Por vehículo, siempre** (nunca en la fila del agrupador): documentos
(`vehicle_documents`), gastos (`vehicle_expenses`), timeline de estado
(`vehicle_state_history`), margen real. Ni `shipments` ni
`customs_declarations` tienen columna de flete o de tributos propia —
`src/features/logistica/README.md:794-805` lo llama "la entidad no es dueña
de datos" y da la regla exacta: cada operación masiva **escribe N filas a
nivel vehículo**, nunca una columna del agrupador —

| Operación            | Qué genera                                                                     |
| -------------------- | ------------------------------------------------------------------------------ |
| Prorratear flete     | N filas en `vehicle_expenses` (`kind='external'`), monto editable por vehículo |
| Documento común      | 1 objeto en Storage + N filas en `vehicle_documents`, mismo `storage_path`     |
| Cambiar fase en lote | N llamadas a `change_vehicle_state()`, una por vehículo elegible               |

**`shipments`** — agrupador de tránsito con `status` de 4 valores fijado por
`CHECK`:

```sql
CONSTRAINT "shipments_status_chk" CHECK (status = ANY (ARRAY['planned','in_transit','arrived','closed']))
```

(`supabase/migrations/20260907123007_remote_schema.sql:10427-10443`). El
comentario de la tabla, literal: _"Un embarque agrupa varios vehículos; un
vehículo está activo en un solo embarque a la vez"_ (línea 10449).

**La regla "no se toca la composición una vez que partió" es de
aplicación, no de base de datos.** No hay ningún `CHECK` ni trigger que la
imponga en SQL — vive en dos server actions:
`addVehicleToShipment`/`removeVehicleFromShipment`
(`src/features/logistica/actions/shipments-actions.ts:148,198`), que
rechazan la operación si `shipment.status !== 'planned'`, con el mensaje
literal "El embarque ya partió: no se pueden asignar más vehículos" /
"...no se puede quitar un vehículo de acá". Está atada a `status`, no a
`departure_at` (puede estar vacío aunque el estado se haya avanzado a
mano). Lo único que la base garantiza de verdad es la unicidad "un vehículo,
un embarque activo a la vez", vía el índice único parcial
`shipment_vehicles_active_vehicle_uq(vehicle_id) WHERE removed_at IS NULL`.
Alguien con acceso directo a Postgres (o a un RPC/PostgREST que no pase por
estas dos actions) podría en teoría tocar la composición de un embarque ya
zarpado sin que el esquema lo impida.

**`customs_declarations`** — sin columna `status`: el hito estructurado
propio es `aforo_channel` (`green`/`yellow`/`red`, `CHECK` en la línea
8874). El comentario de la tabla, literal: _"Deliberadamente delgada: el
archivo de la DUI va en vehicle_documents, los tributos y honorarios del
despachante en vehicle_expenses, y el avance del trámite en vehicle_states.
Acá solo vive lo que no tiene otro lugar"_
(`supabase/migrations/20260907123007_remote_schema.sql:8881`). La regla
análoga de composición está atada a `aforo_channel IS NULL`, en
`addVehicleToCustomsDeclaration`/`removeVehicleFromCustomsDeclaration`
(`src/features/logistica/actions/customs-actions.ts:157-167,201-217`): una
vez que la Aduana asignó canal, la declaración ya quedó presentada con una
composición específica y cambiarla es un trámite de rectificación real, no
una edición dentro de la app.

**Por qué**: los dos agrupadores existen para operar en lote sin duplicar
ni desincronizar el dato real, que sigue viviendo siempre por vehículo — la
"DUI pagada" es el ejemplo más claro (§ siguiente: es una agregación sobre
`vehicle_expenses`, nunca una columna propia).

### La condición de "DUI pagada"

Vive en un único lugar de todo el proyecto: `logistics_customs_tax_status()`
(`SECURITY INVOKER`,
`supabase/migrations/20260908100000_customs_tax_status.sql:51-147`). Regla,
del propio `case` SQL (líneas 140-145):

```sql
case
  when a.active_vehicles = 0                  then 'sin-vehiculos'
  when a.paid_vehicles   = 0                  then 'sin-pago'
  when a.paid_vehicles   < a.active_vehicles  then 'parcial'
  else                                             'pagado'
end as status
```

Una DUI es **`pagado`** cuando cada uno de sus vehículos activos
(`customs_declaration_vehicles.removed_at IS NULL`) tiene al menos un
`vehicle_expenses` vivo (`deleted_at IS NULL`) de la categoría "Tributos
aduaneros" (id fijo `e2000000-…-011`, sembrado por
`supabase/seed/02_catalogos.sql:79`). La fecha de pago es la **máxima**
`expense_date` de esos gastos. `vehicle_documents` no tiene monto ni fecha:
un comprobante sin gasto asociado **no** mueve el plazo (comprobante ≠
pago); un gasto sin comprobante sí cuenta como pagado (la plata es lo que
importa, el comprobante se pide aparte). El TypeScript
(`src/features/logistica/lib/tax-payment.ts`) solo mapea ese `status` a
copy — no lo recalcula en ningún punto.

## 5. Qué ve el cliente y qué no

**No hay portal del cliente en este repositorio.** Verificado con grep
exhaustivo sobre `src/`: `is_client_visible`, `client_label` y
`client_description` aparecen únicamente en
`src/types/database.generated.ts` (tipos generados) y como campos
obligatorios de 4 fixtures de test, nunca leídos por ningún componente,
query o action de este repo. Tampoco existe ningún grupo de rutas de portal
en `src/app` (`api`, `auth`, `(auth)`, `bloqueado`, `(dashboard)`,
`(editor)`, `(logistica)` — ninguno lo es).

**Lo que sí existe, del lado de la base de datos:**

- Las columnas, con su intención documentada en el propio `COMMENT ON
COLUMN` (`supabase/migrations/20260907123007_remote_schema.sql:9413-9421`):
  - `is_client_visible`: _"true = esta fase aparece en la línea de tiempo
    del portal. Default false: un estado nuevo no se filtra al cliente
    hasta que alguien lo decida."_
  - `client_label`: _"Cómo se llama esta fase PARA EL CLIENTE. El nombre
    interno puede ser 'En yarda Anai' o 'Esperando título ZAC' — jerga que
    al cliente no le dice nada y que además revela con qué proveedores
    trabaja la empresa. Acá va 'En camino al puerto'. NULL = se usa el
    nombre interno (y conviene revisarlo)."_
  - `client_description`: _"Una o dos frases explicando qué está pasando y
    qué sigue."_
  - Hoy **las 24 filas sembradas tienen `is_client_visible = false` y
    `client_label = NULL`**: ninguna fase es visible al cliente todavía, en
    ningún ambiente sembrado desde estos archivos.
- La función que arma el expediente completo del cliente,
  `web.portal_snapshot(p_lead_id uuid)`
  (`supabase/migrations/20260907123007_remote_schema.sql:7676-7811`): filtra
  fase actual, historial de fases, documentos y notas de seguimiento por sus
  respectivos flags `is_client_visible` (`vehicle_documents` y
  `vehicle_follow_ups` tienen la misma columna). Su `COMMENT`: _"Todo el
  expediente del cliente en un jsonb, ya filtrado por los flags
  is_client_visible. NO se otorga a anon: recibe el lead_id por parámetro...
  La ata a una persona la cookie firmada que verifica el servidor de Next
  antes de llamarla"_ (línea 7814). Junto con `web.portal_login` (línea 7625) validan sesión de cliente; ambas son `SECURITY DEFINER` y **solo**
  están otorgadas a `service_role` (`REVOKE ALL ... FROM PUBLIC` + `GRANT
... TO service_role`, líneas 17133-17139) — ni `anon` ni `authenticated`
  pueden llamarlas directo.

**Por qué esa infraestructura no tiene consumidor acá**: vive en el schema
`web`, cuyo propio `COMMENT ON SCHEMA` lo dice — _"Superficie pública de
solo lectura para elimportadordevehiculos.com"_
(`supabase/migrations/20260907123007_remote_schema.sql:34`). `docs/web-publica.md`
(documento ya existente en este repo, con arquitectura completa del portal)
confirma explícitamente que **"el sitio público es otro repositorio"**
(línea 291, en el contexto de por qué las traducciones de enum a español se
duplican en SQL en vez de importar TypeScript) y describe el flujo real de
sesión del portal:

```
navegador → route handler de Next (del sitio público, servidor)
          → portal_login(codigo, clave)          [service_role]
          → si valida, firma su cookie JWT con CLIENT_SESSION_SECRET
          → en cada request posterior verifica esa cookie
          → recién ahí llama a portal_snapshot(lead_id)   [service_role]
```

(`docs/web-publica.md:206-212`). Ese route handler vive en el otro
repositorio, no en `ip`.

**Qué nunca sale al cliente**, por diseño del schema `web` (que corre
`security_invoker = false`, así que su `WHERE` es la única frontera —
`docs/web-publica.md:252-263`): costo de compra, piso de negociación, margen
realizado, dato de qué lead tiene reservado qué vehículo, cualquier `note`/
`created_by`/`updated_by`, el VIN completo (se enmascara), y de los
documentos, nunca `url` ni `storage_path` — solo nombre, tipo y fecha.

**Explícitamente pendiente, según el propio repo**: `docs/web-publica.md:190-195`
lista, entre "lo que hay que construir en el CRM": el alta del portal del
cliente desde la ficha del lead, y **"Marcar visible para el cliente —
casillas `is_client_visible` en `vehicle_states` (con su `client_label`),
`vehicle_follow_ups` y `vehicle_documents`"**. Es deuda reconocida en el
propio repo, no un hallazgo nuevo de este documento.

## 6. Qué hay que configurar antes de que nada de esto funcione

- **Al menos un estado inicial alcanzable**: un `vehicle_states` con
  `is_initial = true` y transiciones salientes armadas con roles
  asignados. Hoy viene poblado por seed/migración, pero un owner puede
  crear estados nuevos vía `/configuracion/flujos` (`createState` → RPC
  `create_vehicle_state`) — y si el estado nuevo no tiene ninguna
  transición saliente/entrante, queda huérfano o sin salida. La franja
  "Revisar" de esa pantalla (`buildFlowChecks`,
  `src/features/configuracion/lib/flow-model.ts:183-269`) es exactamente
  ese chequeo: fases sin salida, inalcanzables, con `sort_order` duplicado,
  que acumulan vehículos, o que solo tienen requisitos no bloqueantes.
- **Puertos y navieras/despachantes**: `SetupGuide`
  (`src/features/logistica/components/setup-guide.tsx`) guía tres pasos —
  puertos (`/configuracion/puertos`), navieras/despachantes
  (`/configuracion/contactos`, tabla `contact_companies`, compartida por
  embarques y declaraciones) y el primer embarque — y solo se muestra
  cuando `getLogisticsSetupStatus()` detecta que la Bandeja está vacía por
  falta de setup, no por falta de trabajo del día
  (`src/features/logistica/README.md:516-535`).
- **Permisos**: `logistics.state_config.write` (hoy `admin` y `owner`) para
  escribir en `/configuracion/flujos`; `logistics.customs.write`,
  `logistics.expense.write`, `logistics.document.write` para operar
  embarques/declaraciones.
- **`app_settings`**: `logistics_stale_days_default` (umbral global de
  "trabado" — las 24 fases tienen `stale_after_days = NULL`, así que hoy
  todas heredan este único valor), `logistics_tax_due_warn_days`,
  `logistics_eta_warn_days` — los umbrales de las alertas SQL, ninguno
  hardcodeado salvo el corte de 30 días tras el cual una alerta de fecha
  deja de emitirse (no es un umbral de negocio, es el punto donde el daño
  ya está hecho — `src/features/logistica/README.md:1477-1481`).
- **`pg_cron`**: los jobs de logística (`customs_tax_due`,
  `shipment_eta_due`, `vehicle_stalled`, programados en `20260802130003`)
  corren activos. Nota aparte, fuera de logística pero en el mismo
  hallazgo del README: los dos jobs de subastas existían programados pero
  **inactivos**, a la espera de una decisión de negocio sobre el backlog
  acumulado (`src/features/logistica/README.md:1483-1494`).

## 7. Casos de uso de punta a punta

**1. Camino normal.** Subasta ganada → Grúa a patio USA → En patio/warehouse
USA → Embarcado (naviera) → Arribado a puerto Chile → En chapería (Chile) →
Chapería finalizada/control de calidad → En tránsito terrestre a Bolivia →
En nacionalización → RUAT en trámite → En patio → Alistamiento / preparación
final → Entregado. En paralelo, alguien creó un `shipment` y le asignó el
vehículo mientras estaba `planned`, lo siguió a través de
`in_transit`/`arrived`/`closed`, y una `customs_declaration` amparó al
vehículo durante "En nacionalización" hasta que
`logistics_customs_tax_status` pasó a `pagado`. Ninguno de los dos
agrupadores mueve la fase del vehículo por sí solo: marcar un embarque
`arrived` **no** avanza a los vehículos —eso sigue siendo un cambio de fase
en lote explícito, decisión aparte
(`src/features/logistica/README.md:320-326` y `:980-983`).

**2. Documento faltante.** Se intenta avanzar un vehículo de "En
patio/warehouse USA" a "Embarcado (naviera)" sin tener el Bill of Lading
aprobado — requisito bloqueante de esa fase
(`supabase/seed/02_catalogos.sql:138`). `change_vehicle_state()` rechaza en
el paso 6 con `Faltan documentos obligatorios para "Embarcado (naviera)":
Bill of Lading`. Antes de intentarlo siquiera, la UI ya mostró el mismo
motivo: `computeTransitionBlock()` (`lib/state-transition.ts`) lo calcula
para La cadena, la Bandeja del día y el preview del cambio en lote — pero es
solo anticipación, el rechazo real sigue siendo del RPC (§3).

**3. Vehículo atrasado.** Un vehículo lleva más días de los que tolera su
fase actual sin ningún cambio de estado — como las 24 fases tienen
`stale_after_days = NULL`, el umbral que aplica es el default global
`app_settings.logistics_stale_days_default`. El cron diario 08:20 hora
Bolivia dispara `vehicle_stalled` (con ventana anti-spam de 72 h, la más
larga de las cuatro alertas — recordarlo todos los días sería puro ruido).
En paralelo, si el vehículo tiene un requisito bloqueante pendiente para su
próximo destino, cae en el bucket `bloqueado` de la Bandeja del día
(`INBOX_BUCKETS`, `src/features/logistica/lib/inbox-buckets.ts:116-124`) —
que gana por precedencia sobre "listo para avanzar" aunque ambas condiciones
pudieran coexistir.

**4. Declaración vencida.** `customs_declarations.tax_due_date` (3 días
hábiles desde la aceptación) ya pasó, y `logistics_customs_tax_status()`
sigue devolviendo `sin-pago` o `parcial` para esa DUI —no `pagado`.
`logistics_customs_overdue_count()` (que envuelve a la función anterior en
vez de repetir su condición,
`supabase/migrations/20260908100000_customs_tax_status.sql:184-207`)
alimenta el badge "N vencidas" de la sidebar de logística y el bucket
`vencido-aduana` de la Bandeja del día
(`inbox-buckets.ts:125-133`). El cron `customs_tax_due` (08:00 Bolivia,
anti-spam 24 h) notifica a admin/owner — nunca a un asesor, porque ninguna
de las 4 alertas del módulo va a asesores (dato sensible/no accionable por
ese rol, `src/features/logistica/README.md:1423-1431`). Mecanismo distinto
del caso 3: acá el reloj lo marca una fecha propia de la declaración, no el
tiempo que el vehículo lleva en un estado.

## 8. Preguntas abiertas

- **Procedencia real de las filas de `vehicle_state_transitions`/
  `vehicle_state_requirements` en producción.** Las 36 transiciones + 6
  requisitos bloqueantes "originales" (más 4 no bloqueantes del tramo
  granular) solo existen hoy en `supabase/seed/01_base.sql` y
  `02_catalogos.sql` — no en ninguna migración vigente en
  `supabase/migrations/`. Las tres migraciones que originalmente las
  sembraban (`20260731090007_logistics_seed`,
  `20260731100001_logistics_reinstate_prep_state`,
  `20260822130000_logistics_expected_requirements`) fueron absorbidas por
  el squash del 2026-09-07, y a diferencia de RBAC/buckets/depreciación/
  lead_origins —que sí se restauraron explícitamente en
  `20260907130000_restore_seed_data_lost_in_squash.sql`—, estas tres no
  están en esa lista de restauración. En una base que nunca corrió
  `supabase db reset` después del squash los datos deberían seguir
  presentes (el squash reescribe el `CREATE`, no borra filas), pero esto no
  se puede confirmar desde el código del repo. Solo las 5 filas de
  requisitos no bloqueantes de
  `20260907160000_uncovered_phase_document_requirements.sql` tienen
  respaldo en una migración que sí corre siempre.
- **Por qué `vehicle_state_transitions.allowed_roles` es nullable** (sin
  default) mientras `vehicle_states.allowed_roles` es `NOT NULL DEFAULT
{owner}`, si `change_vehicle_state()` los trata como
  `coalesce(transición, destino)` — no se encontró un comentario que
  explique la asimetría de diseño, más allá de que hace posible el
  fallback en sí.
- **Si hay plan de construir, dentro de este mismo repo o del sitio
  público, el consumidor real de `is_client_visible`/`client_label`/
  `client_description`.** La infraestructura de base (columnas + `web.portal_snapshot`)
  está completa y sin usar; `docs/web-publica.md` la deja anotada como
  pendiente pero sin fecha.
- **Si `customs_declarations`/`shipments` deberían tener alguna validación
  de esquema (constraint o trigger) para "no tocar composición en curso"**,
  hoy 100% de aplicación y por lo tanto evitable llamando directo al RPC/
  PostgREST por fuera de las dos server actions — no encontrado ningún
  ticket o nota que indique si esto es un riesgo aceptado a propósito o
  simplemente no se planteó.
