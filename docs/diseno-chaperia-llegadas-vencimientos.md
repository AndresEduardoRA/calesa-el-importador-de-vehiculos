# Chapería, llegadas reales y documentos con vencimiento — diseño

> **Estado: los cinco pasos están construidos (2026-10-08).** Lo que sigue es la propuesta original,
> escrita antes de codear; lo que cambió al construir está en §12 (umbral por fase), §13 (documento
> vencido) y §14 (qué vence, avisos y pedir la renovación). Las decisiones de §8 las contestó el dueño
> (D6 y D7 en §13 y §14); las «por defecto» siguen corregibles.
>
> **Notación.**
>
> - `esquema.sql:N` es `supabase/migrations/20261007120000_esquema.sql`, línea N (el aplastado del
>   2026-10-07).
> - **S1** es `supabase/migrations/20261008100000_vehicle_notes.sql` (el bloc de notas). Es la última
>   migración y, según `docs/DECISIONES.md` (2026-10-08), **todavía no está aplicada en producción**.
> - Las rutas de `src/` y `test/` son relativas a la raíz del repo.
> - No se consultó producción. Lo que hace falta saber de ella está en §10, con su `SELECT`.

---

## 0. Resumen

| Pieza               | Qué se propone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Chapería**     | Una tabla nueva 1:1, `vehicle_bodywork`, con el presupuesto, su moneda y el chapista (una empresa de Contactos «Talleres»). Sólo se escribe por una RPC con `PT409`. Los pagos de chapería son `vehicle_payments` marcados con un campo cerrado nuevo (`purpose = 'bodywork'`). El % pagado se calcula en SQL con **una sola definición**. El umbral es una regla del flujo USA en `flow_settings`. La fase «Chaperio» lo pide con tres claves de dato nuevas, **sin tocar `change_vehicle_state`**. |
| **B. Llegadas**     | Dos columnas `date` en `vehicle_transport`: `chile_arrived_at` y `workshop_arrived_at`. Un trigger rechaza fechas futuras y el orden inverso (salida ≤ Chile ≤ chapista). Suma dos claves de dato y dos filas en la tarjeta «Transporte». **No toca `change_vehicle_state`.**                                                                                                                                                                                                                        |
| **C. Vencimientos** | Columna nueva `vehicle_documents.expires_on`. **Un documento vencido deja de contar** para los requisitos: frena donde el requisito es bloqueante, avisa donde no, y deja «fuera de regla» (H3) al vehículo que ya estaba en la fase. Después, el catálogo de tipos dice qué vence, si se renueva o se pide la renovación, y con cuántos días de aviso. Un job diario de `pg_cron` avisa con `notifications`. **Es la única pieza que redefine `change_vehicle_state`** (una línea).                 |

**Plan:** cinco pasos, cada uno con su migración y su commit (§6):

1. B
2. A: datos
3. A: requisito
4. C: la regla
5. C: configuración y avisos

**Decisiones del dueño:** siete, cada una con su recomendación (§8). **Choques del pedido con el código:**
once, en §11.

---

## 1. Lo que hay hoy (investigado)

### 1.1 `change_vehicle_state`

La versión vigente es S1:239-458. En el aplastado está en `esquema.sql:5606`. Es `SECURITY DEFINER` y
ejecuta este orden:

| Paso | Qué hace                                                                                          | Dónde      |
| ---- | ------------------------------------------------------------------------------------------------- | ---------- |
| 1    | Sesión y bloqueo                                                                                  | S1:255-256 |
| 2    | La nota no pasa de 2000 caracteres                                                                | S1:260-262 |
| 3    | El vehículo está vivo                                                                             | S1:263-265 |
| 4    | El destino existe y está activo                                                                   | S1:267-272 |
| 5    | La transición existe (o el destino es inicial)                                                    | S1:274-288 |
| 6    | Rol: dueño/admin, la clave `logistics.state.transition.any` o la lista de la fase/transición (A7) | S1:297-324 |
| 7    | **Requisitos bloqueantes del destino**                                                            | S1:326-427 |
| 8    | `UPDATE`, historial, nota en `vehicle_notes`, `audit_logs` y `notify_vehicle_state_change`        | S1:429-456 |

**Cómo evalúa cada `kind`** (sólo los requisitos con `is_blocking`, sólo los de la fase destino y **sólo
al entrar**; el comentario de S1:326-329 lo dice):

- **`document`** — el CTE `doc_reqs` (S1:339-376) cuenta los `vehicle_documents` que cumplen tres
  condiciones: `status = 'approved'`, `deleted_at is null` y un formato admitido (un `mime_type` NULL
  cuenta). El requisito falta si `n < min_files` o si `n > max_files`, con el detalle «(1 de 2)», «(sólo
  …)», «(hay 3, máx. 2)».
- **`field`** — une con `_vehicle_state_requirement_fields()` y llama a `_vehicle_field_is_set(p_vehicle_id,
req.field_key)` (S1:378-385). La RPC **no conoce las claves**: las conocen el catálogo y el evaluador.
- **`wait`** — usa `_vehicle_parts_wait_facts` (S1:395-407; la función está en `esquema.sql:2767`). Su
  mensaje va antes que los demás (S1:409-419). Los tres mensajes de siempre quedan byte a byte iguales
  (S1:421-427).

**Consecuencia para este diseño.** Una clave de dato nueva **no** obliga a redefinir la RPC. En cambio,
cualquier regla nueva sobre **documentos** sí obliga, porque la cuenta está escrita **dentro** de la RPC.
Esa cuenta además se repite, textual, en dos funciones:

- `_vehicle_doc_requirement_counts` (`esquema.sql:2627-2647`, H2).
- `_vehicle_doc_matching_count` (`esquema.sql:2598`, H3).

Tres tests fijan esas copias:

- `src/features/configuracion/lib/phase-permanence.sql-parity.test.ts:101-109` (RPC = H2).
- `src/features/configuracion/lib/phase-out-of-rule.sql-parity.test.ts:152-165` (H3 = H2 = RPC).
- `src/features/repuestos/lib/part-item-documents.sql-parity.test.ts:244-268`: el bloque `doc_reqs` de
  vehículos es **el mismo texto** que el de `change_part_item_state`, una vez traducidos los nombres.

Aparte, `preview_vehicle_state_changes` (`esquema.sql:15937`) corre la RPC real en modo lectura, así que la
vista previa recibe gratis cualquier motivo nuevo.

### 1.2 El catálogo cerrado de datos y su espejo

**SQL:**

- `_vehicle_state_requirement_fields()` (`esquema.sql:2979-2994`): 11 pares `(clave, etiqueta)`.
- `_vehicle_field_is_set` (`esquema.sql:2663-2687`, `SECURITY INVOKER`): un `CASE` por clave
  (`esquema.sql:2669-2679`).
  - Las dos de aduana delegan en `_vehicle_customs_fact` (`esquema.sql:2539`). Esa función es `DEFINER` y
    exige `can_access_vehicle_logistics` y la verdad, `_vehicle_customs_truth` (`esquema.sql:2561`). Es el
    precedente de un **hecho derivado sin oráculo** (H8).
- El trigger `enforce_vehicle_state_requirement_shape` (`esquema.sql:10464`) rechaza una clave que no está
  en el catálogo.

**Espejo TS:**

- `FLOW_FIELDS` en `src/features/configuracion/lib/flow-fields.ts:22-36`.
- `isVehicleFieldSet` en `src/features/logistica/lib/vehicle-field-status.ts:47-80`: un `switch` con
  `default: false`, así que una clave sin rama se ve siempre como «falta».
- `getVehicleFieldFacts` en `src/features/logistica/queries/vehicle-field-facts.ts:31-76`: lee columnas
  fijas (`:44` y `:48-50`) y la aduana por RPC (`:52-54`).

**Tests que fijan el catálogo:**

- `src/features/configuracion/lib/vehicle-state-requirement-kind.sql-parity.test.ts:31-41`: los pares del
  snapshot tienen que ser iguales a `FLOW_FIELDS`, sin importar el orden.
- `phase-permanence.sql-parity.test.ts:291-318`: lo que `_vehicle_field_is_set` lee del alias `v`
  (`vehicles`) tiene que ser exactamente `vin, current_lead_id`, la lista `UPDATE OF` de
  `trg_vehicles_phase_keep_a/b` (`esquema.sql:39211-39218`).
- `part-flow-config.sql-parity.test.ts:97-100` y `china-flow-config.sql-parity.test.ts:328-335`: los
  prefijos de los tres flujos no se pisan.
- `flow-capabilities.test.ts:93`.

**Cuánto cuesta agregar una clave** (pregunta 2 del pedido):

| Tipo de clave                                         | SQL                                                                                                                                                                                                                                                                                                                                                                   | TS                                                                                                                                                                 | Tests que cambian                                                      |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Columna de `vehicle_transport`                        | Una migración que redefine **dos** funciones: el catálogo y el evaluador, cada una con su `REVOKE`                                                                                                                                                                                                                                                                    | `flow-fields.ts`, `vehicle-field-status.ts`, `vehicle-field-facts.ts` y el formulario que la edita (`lockHint`). Además `pnpm gen:types` y `pnpm gen:sql-snapshot` | **Ninguno existente.** Se suman casos a `vehicle-field-status.test.ts` |
| Columna de `vehicles`                                 | Lo mismo, más la lista `UPDATE OF` del trigger de permanencia de `vehicles`                                                                                                                                                                                                                                                                                           | Lo mismo                                                                                                                                                           | `phase-permanence.sql-parity.test.ts:291-318`                          |
| Hecho derivado (como aduana)                          | Lo mismo, más una función de hecho con gate, una de verdad y un lector para TS (como `vehicle_customs_facts`, `esquema.sql:26021`). Además hay que **decidir la permanencia**                                                                                                                                                                                         | Lo mismo, más el lector                                                                                                                                            | Una sonda de oráculo nueva (`verify:leaks`)                            |
| Con un parámetro por requisito (un umbral en la fila) | Cambia la **firma** de `_vehicle_field_is_set`. Eso obliga a redefinir `change_vehicle_state`, `_vehicle_phase_kept`, `_vehicle_out_of_rule_missing` (`esquema.sql:2703`), `_vehicle_requirement_unmet` (`:2943`) y `vehicle_requirement_impact` (`:26175`). Suma además una columna, un `CHECK`, el trigger de forma y `add_state_requirement` con `DROP` + `CREATE` | Lo mismo, más el formulario del requisito                                                                                                                          | Todos los de «sólo inserciones» de la RPC (§1.9)                       |

**Este diseño suma cinco claves en dos migraciones:** dos de transporte (paso 1) y tres derivadas de
chapería (paso 3). **Reduce el costo** en tres puntos:

- El umbral vive en `flow_settings` y no en la fila del requisito: la firma del evaluador no cambia.
- Las llegadas viven en `vehicle_transport` y no en `vehicles`: la lista `UPDATE OF` no cambia.
- Las claves de chapería delegan en una función y sólo leen `v.id`.

**Lo multiplica en un punto:** la clave derivada (el % pagado) trae una función de hecho, un lector y una
excepción de permanencia (§2.1, A5).

### 1.3 `vehicle_state_requirements`

Columnas (`esquema.sql:33140-33161`):

- `kind`: `document | field | wait`.
- `document_type_id`, `field_key` y `wait_part_state_id`, cada una amarrada a su `kind` por un `CHECK`.
- `is_blocking`, `notes`.
- `min_files` (`≥ 1`), `max_files` (`≥ min_files`, NULL = sin tope) y `allowed_mime_types`.

**Un umbral (50 %) o un plazo (días) no caben.** `min_files`/`max_files` cuentan archivos; el trigger de
forma deja una espera en mínimo 1 y máximo NULL, y un dato también (DECISIONES 2026-10-07). Guardar ahí
un porcentaje sería mentir con una columna. Para tenerlo por requisito harían falta columnas nuevas, y eso
cuesta lo de la última fila de la tabla de §1.2. **El diseño lo evita.**

**`max_files` 1 frente a NULL** (DECISIONES 2026-10-07): «un archivo» es mínimo 1 y máximo 1; NULL es «sin
tope». En producción hay requisitos con máximo 1 (los del seed, `supabase/seed/03_flujos.sql:64-72`). Esto
importa para renovar un documento (§4.5).

**Cómo guarda la pantalla** (`src/features/configuracion/components/flujos/state-requirements-section.tsx`):

- Un selector de tipo: Documento / Dato / Espera (`:282`, `:489-498`).
- El alta de un dato manda `onAdd({ kind: 'field', fieldKey })` (`:418`), que llega a
  `add_state_requirement` (`esquema.sql:3946`).
- El alta nace «sólo avisa». Volverlo bloqueante muestra cuántos quedarían fuera (H3, decisión 7).
- La lista de datos sale del catálogo: **una clave nueva aparece sola**, sin tocar la pantalla.

### 1.4 `flow_settings`

La tabla (`esquema.sql:29690-29701`) tiene una fila por flujo:

- Cuatro interruptores: `logistics`, `stale_alert`, `public_showcase` y `client_portal`.
- `transport_offer_from`.
- `client_arrival_state_id`, **sólo USA por `CHECK`**.

Se escribe sólo por RPC:

- `set_flow_rule` (`esquema.sql:20838`) para los interruptores.
- `set_flow_client_arrival` (`esquema.sql:20746`): sólo USA, gate `logistics.state_config.write`,
  `p_expected_updated_at` con `PT409`, idempotente y auditada como `flow_settings_updated`.

La pantalla es `flow-settings-panel.tsx:26-45`: «Reglas», después la llegada para el cliente, «Transporte»
y «Conexiones».

**El umbral cabe acá, con el mismo molde que `client_arrival_state_id`:** una columna sólo-USA y su RPC
propia. No hace falta por fase, salvo que el dueño quiera dos umbrales (§8, decisión 5).

### 1.5 `vehicle_payments` y `vehicle_expenses`

**`vehicle_payments`** (`esquema.sql:33029-33058`):

- **No tiene columna de moneda.** Tiene `amount_usd` y `amount_bob`, las dos anulables, y el `CHECK
payment_needs_amount` exige al menos una. No guarda tipo de cambio.
- **`concept` es texto libre**: «Anticipo, cuota 1…».
- `is_confirmed`, más `confirmed_by`/`confirmed_at`, que `addVehiclePayment` **no llena**
  (`src/features/vehiculos/actions/actions.ts:119-146`).
- **Devolución:** `refund_status` es `none | pending | partial | refunded | forfeited`, con
  `refund_amount_usd`/`_bob`. Nunca hay montos negativos.
- Borrado suave en `deleted_at`. `lead_id` es `NOT NULL`.
- **Escribe sólo el rol dueño**, por RLS de rol y no por clave (`esquema.sql:45248-45278`). Leen admin y
  dueño, o quien cumple `can_access_lead(lead_id)`.
- Lo audita `log_payment_changes` (`esquema.sql:11777`).
- `confirm_reservation` (`esquema.sql:6665`) inserta pagos de las reservas perdedoras con `refund_status =
'pending'`.

**Nadie en SQL calcula «lo pagado» por vehículo.** Finanzas lo hace en TS
(`src/features/finanzas/queries/receivables.ts:147-172`): cuenta lo confirmado con `refund_status =
'none'`, **sólo en USD**, contra `sale_price_usd`.

El precedente de repuestos no sirve para un %: `part_project_payments` sí tiene `currency`, pero
`project.client_paid` es «existe un pago» (`esquema.sql:1294-1295`).

**`vehicle_expenses`** (`esquema.sql:32905-32933`):

- `currency` es `'usd' | 'bob'` (en minúscula), con `exchange_rate_applied`.
- Se escribe con `logistics.expense.write`.
- En producción hay 0 gastos.

Lo que se le paga al chapista sería un gasto, no un pago del cliente; queda fuera de este diseño (§9).

### 1.6 `vehicle_documents` y `document_types`

**`vehicle_documents`** (`esquema.sql:30162-30184`):

- `status` es `pending | uploaded | approved | rejected` (`CHECK` en `:30183`).
- Tiene `issued_at` y `received_at` (fechas), y borrado suave en `deleted_at`.
- **No tiene vencimiento.**
- Escribe quien tiene `logistics.document.write` y además `can_access_vehicle_logistics`
  (`esquema.sql:45056-45090`).

**Así funciona hoy:**

- **Subir** inserta otra fila `uploaded` (`src/features/vehiculos/queries/vehicle-documents.client.ts:37-88`).
- **Revisar** es un `UPDATE` directo desde el cliente (`:91-110`).
- **«Reemplazar»** sube otra fila y **deja viva la vieja aprobada**
  (`src/features/vehiculos/components/vehicle-detail/document-checklist/document-checklist-row.tsx:168-193`).

**Un requisito de documento se cumple** cuando la cantidad de aprobados vivos del tipo, en un formato
admitido, está entre `min_files` y `max_files` (§1.1).

Los triggers de permanencia de H2 (`esquema.sql:39071-39092`) sólo se disparan por `deleted_at`,
`document_type_id`, `mime_type` o `vehicle_id`. El `status` no los dispara, a propósito (H2, decisión 3):
la revisión es otro proceso y deja al vehículo «fuera de regla».

**Qué sería hoy un documento «vencido»:** no existe. Nada impide que un aprobado vencido siga contando.

**`document_types`** (`esquema.sql:29502-29516`):

- Se edita en `/configuracion/flujos`, en el «Catálogo de documentos»
  (`src/features/configuracion/components/flujos/document-catalog-modal.tsx`).
- La clave es `logistics.catalog.write`.

### 1.7 Notificaciones, tareas y `pg_cron`

**`notifications`** (`esquema.sql:30349-30360`):

- El cliente no puede insertar (política en `esquema.sql:43524`). Cada notificador es una función `DEFINER`
  que inserta.
- El trigger `my_notifications` (`esquema.sql:38007`) manda el push.
- Índice anti-spam: `esquema.sql:36701`.
- Enum `notification_type`: `esquema.sql:320-338`.
- **Un valor nuevo del enum va en su propia migración**, que sólo puede tener `ALTER TYPE … ADD VALUE IF
NOT EXISTS` (`test/sql-parity/migration-atomicity.test.ts:41`, `:84`).

**En TS:**

- `src/lib/utils.ts:148-169` es un `Record` exhaustivo de etiquetas: un valor nuevo sin etiqueta no
  compila.
- `src/features/notificaciones/lib/notification-href.ts:15-37` arma el enlace: `vehicles` →
  `/vehiculos/usa/:id`.

**`pg_cron`:** son seis jobs (`supabase/migrations/20261007120002_storage_y_cron.sql:138-143`). El modelo
para un aviso de vencimiento ya existe: **`notify_customs_tax_due`** (`esquema.sql:13737-13844`, job en
`:143`). Tiene:

- Una ventana de aviso y una cola de 30 días después del vencimiento.
- Anti-spam de 24 h por `(recipient, type, ref_id)`.
- Destinatarios por clave y por alcance (`_user_has_permission`, `_user_can_access_vehicle_logistics` en
  `esquema.sql:2460`).

**Tareas** (`tasks`, `esquema.sql:32616-32628`):

- **No tienen vínculo con un vehículo.** La base nunca crea tareas sola, y la política de alta exige
  `created_by = auth.uid()`.
- Las «tareas de documentos» de logística no son filas: se calculan en `logistics_document_task_facts`
  (`esquema.sql:12665`).

### 1.8 Dónde se edita el transporte

- **Tarjeta:** `src/features/logistica/components/vehicle-transport-card.tsx:70-192`. Las filas están en
  `:114-135`; «Editar» en `:100-110`, sólo con `canWrite`.
- **Modal:** `vehicle-transport-form-modal.tsx`. Salida en `:224-233` y llegada estimada en `:234-243`,
  cada una con `lockHint`, el aviso de H2.
- **Action:** `src/features/logistica/actions/vehicle-transport-actions.ts`.
  - `:25-46` rechaza `eta < departed_at`, **sólo en TS**.
  - `:55-87` hace el `upsert` directo, **sin `PT409`**.
- **Query:** `src/features/logistica/queries/vehicle-transport.ts`. `:87-127` arma las guardas de H2 para el
  formulario; `:140-166` la tarjeta.
- **Página:** `src/app/(logistica)/logistica/vehiculo/[id]/page.tsx:141` y `:262-263`. La tarjeta se dibuja
  en `src/features/vehiculos/components/vehicle-detail/vehicle-logistics-detail.tsx:453-462`.
  - **No es un cajón.** Los cajones son cuatro: Documentos, Plata, Relaciones y Bitácora
    (`src/features/logistica/components/vehicle-page/vehicle-drawer-grid.tsx:16-23`).
  - Sus carátulas son los resúmenes de `src/features/logistica/lib/vehicle-drawers.ts:40, 92, 115, 131`.
  - La cabecera de la página está en `page.tsx:187-216`.
- **Ficha comercial:** la misma tarjeta aparece en el acordeón «Transporte» de
  `src/app/(dashboard)/vehiculos/usa/[id]/page.tsx:363-378`.
- **RLS:** `logistics.transport.write` y `can_access_vehicle_logistics` (`esquema.sql:45435-45479`).
- **Permanencia:** los triggers de H2 sobre `vehicle_transport` se disparan con **cualquier** `UPDATE` o
  `DELETE` (`esquema.sql:39183-39190`), sin lista de columnas.
- **Edición en grupo:** `set_vehicle_shipment_transport` (`esquema.sql:21960`) usa una **lista blanca**:
  naviera, puertos, salida y llegada estimada (`:21965-21966`), y tiene `PT409`.

### 1.9 Quién más lee la fase o los requisitos

| Lector                                                                                                                                                                                                                                                                             | Qué lee                                     | ¿Espeja el evaluador de datos?          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| `BulkStateChangeModal` (`src/features/logistica/components/shared/bulk-state-change-modal.tsx:39`). Su vista previa: `src/features/logistica/queries/bulk-transition.ts:169-324`                                                                                                   | documento, dato, espera                     | **Sí** (`getVehicleFieldFacts`, `:232`) |
| Lote de embarques y de declaraciones (`shipment-group-actions.ts:345-401`, `customs-actions.ts:665-725`)                                                                                                                                                                           | Llaman a la RPC real, vehículo por vehículo | No hace falta                           |
| `AdvancePanel`, el «Paso guiado» (`src/features/logistica/components/vehicle-page/advance-panel.tsx:123-141`, `lib/advance-panel.ts:130-176`), alimentado por `getVehicleLogisticsData` (`src/features/vehiculos/queries/vehicle-logistics.ts:178-191, 260-302`)                   | documento, dato, espera                     | **Sí**                                  |
| Ficha comercial `/vehiculos/usa/[id]` (`src/features/vehiculos/queries/vehicle-logistics-reference.ts:82-149`, más `vehicle-state-preview.ts:28-51` sobre la RPC real)                                                                                                             | documento, dato, espera                     | **Sí** / no hace falta                  |
| `computeTransitionBlock` (`src/features/logistica/lib/state-transition.ts:64-130`) y quienes lo llaman (`transition-context.ts:41-115`, `logistics-vehicles-list.ts:322-335`, `src/features/dashboard/queries/admin-operations.ts:149-162`, `entity-vehicle-readiness.ts:83, 121`) | documento, dato, espera                     | **Sí**                                  |
| `document-progress.ts` (`src/features/logistica/lib/document-progress.ts:22-27, 137-150, 206-214`)                                                                                                                                                                                 | Cuenta aprobados vivos                      | Espeja **la cuenta de documentos**      |
| `flow-model.ts` (`src/features/configuracion/lib/flow-model.ts`)                                                                                                                                                                                                                   | Las tres clases, sólo etiquetas             | No                                      |
| «Fuera de regla» (`vehicle_out_of_rule`, `esquema.sql:26047`; `src/features/logistica/queries/vehicle-out-of-rule.ts:16-21`)                                                                                                                                                       | La base evalúa                              | No hace falta                           |
| SQL: `logistics_admin_operations_facts` (`esquema.sql:12002`), `logistics_chain_summary` (`:12214`, `:12261`), `logistics_document_coverage` (`:12616`), `logistics_inbox_facts` (`:12908`)                                                                                        | Cuentan aprobados vivos                     | Repiten **la cuenta de documentos**     |

**Tests que nombran «la última migración que redefine `change_vehicle_state`»:**

- `src/features/logistica/lib/vehicle-notes.sql-parity.test.ts:383-385, 465-471, 512-520`: hoy S1.
- `src/features/vehiculos/lib/vehicle-transition-any.sql-parity.test.ts:110-123, 177-185`: hoy la lista
  E2, S1.

**Tests que leen el cuerpo desde el snapshot:**

- `vehicle-state-requirement-evaluation.sql-parity.test.ts:28-69`
- `vehicle-transition-roles.sql-parity.test.ts:170-182`
- `part-item-state-twins.sql-parity.test.ts:132-160`
- `flow-waits-evaluation.sql-parity.test.ts:537-546`, `592-596`
- Los tres de §1.1.

**Seed (`supabase/seed/03_flujos.sql`, foto de producción del 2026-10-07):**

- 11 fases (`:22-33`), transiciones en `:35-47` y 9 requisitos en `:63-72`.
- **Ninguna fase tiene `counts_as_parts_arrival`.**
- «Chaperio» espera a COMPRANDO de repuestos (`:71`), y su **única salida es «Grua EEUU»** (`:47`).
- «Aduana Chile», «Traslado Chile-Bolivia» y «Vehiculos puestos en Bolivia» **no aparecen en ningún lugar
  del repo**.

**`supabase/seed-demo/`** inserta:

- requisitos de documento (`02_catalogos.sql:154, 167, 209`);
- documentos (`05_logistica_ops.sql:72, 144`);
- pagos (`06_comercial.sql:375`).

Las columnas nuevas de este diseño tienen `DEFAULT` o aceptan NULL, así que esos `INSERT` siguen cargando.

### 1.10 Permisos

Hoy las claves `logistics.*` las tienen sólo dueño y admin
(`supabase/migrations/20261007120001_datos_de_referencia.sql:75-128`).

| Clave existente (`datos_de_referencia.sql`)                    | Sirve para                                                                                      |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `logistics.transport.write` (`:43`)                            | Cargar las dos llegadas (B)                                                                     |
| `logistics.state_config.write` (`:54`)                         | Pedir cualquier clave en una fase; fijar el umbral de chapería (como `set_flow_client_arrival`) |
| `logistics.document.write` (`:35`)                             | Cargar o corregir el vencimiento, renovar y pedir la renovación                                 |
| `logistics.catalog.write` (`:38`)                              | Decir qué tipo vence, con qué acción y con cuántos días de aviso                                |
| `logistics.section.read` (`:64`), `logistics.read.all` (`:46`) | Quién recibe los avisos de vencimiento (como los de tributos)                                   |
| (ninguna; RLS por rol dueño)                                   | Registrar y marcar pagos de chapería (`vehicle_payments`)                                       |

**Lo único nuevo es `logistics.bodywork.write`** («Gestionar la chapería del vehículo»), para el presupuesto
y el chapista (§2.1, A4). Toca `rbac-smoke` en el paso 2, pero **ese paso ya lo toca** por la tabla y las
políticas nuevas: el costo extra es una fila más en la baseline.

---

## 2. A — Chapería

### 2.1 Modelo de datos

#### A1. Dónde viven el presupuesto y el chapista

| Alternativa                                                                   | Costo                                                                                                                                                                                                                                                                                                                                          | Riesgo                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) Tabla nueva 1:1, `vehicle_bodywork` (PK = `vehicle_id`)** — recomendada | Una tabla con su RLS (la lectura de `vehicle_transport`). Además: la `RESTRICTIVE` de la papelera, una entrada en `TRASH_FOREIGN_KEYS` y en `TRASH_TABLES.usa`, una fila en `trash-children-probe` y la baseline de `rbac-smoke`. Es el mismo molde que `vehicle_transport` y `vehicle_notes` (`test/sql-parity/manifest.ts:584-593, 972-986`) | Bajo. Un asunto, un permiso, una puerta                                                                                                                                                                                                 |
| (b) Columnas en `vehicle_transport`                                           | Sin tabla, sin RLS, sin papelera                                                                                                                                                                                                                                                                                                               | Un monto comercial queda bajo `logistics.transport.write`. La tarjeta «Transporte» mezcla dos asuntos. Y la escritura es un `upsert` directo sin `PT409` (§1.8)                                                                         |
| (c) Columnas en `vehicles`                                                    | Sin tabla                                                                                                                                                                                                                                                                                                                                      | Descartada. `vehicles` tiene `UPDATE` cerrado por columna (H15); el asesor creador edita la fila; y el trigger de permanencia de `vehicles` tiene una lista `UPDATE OF` fijada por test (`phase-permanence.sql-parity.test.ts:291-318`) |

Columnas:

```sql
-- ilustrativo
create table public.vehicle_bodywork (
  vehicle_id      uuid primary key references public.vehicles(id) on delete cascade,
  budget_amount   numeric(12,2) check (budget_amount >= 0),       -- NULL = sin presupuesto cargado
  budget_currency text not null default 'USD' check (budget_currency in ('USD','BOB')),
  shop_company_id uuid references public.contact_companies(id) on delete set null,  -- el chapista
  notes           text check (char_length(notes) <= 2000),
  updated_by      uuid, created_at timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
revoke all on table public.vehicle_bodywork from public, anon, authenticated;
grant select on table public.vehicle_bodywork to authenticated;      -- escribir: sólo la RPC
```

La moneda va en mayúscula, como `part_items.price_currency` y `part_project_payments.currency`.
`vehicle_expenses` usa minúscula. No se unifica: se anota.

**El chapista es la empresa de Contactos.** En producción los talleres se llaman como el chapista (ALEJO,
EDINSON…; `supabase/seed/02_catalogos.sql:86-89`) y no hay personas. Por eso **no se agrega
`shop_person_id`** (decidido por defecto, corregible). La RPC valida que la empresa tenga una categoría con
`purpose_key = 'taller'` (`esquema.sql:29283`) y devuelve 22023 si no la tiene.

**El teléfono no se copia.** Se lee de `contact_companies.phone` (`esquema.sql:29314`). Copiarlo a la tabla
dejaría N vehículos con un teléfono viejo cuando el taller cambie de número.

**`contact_companies` sólo la leen admin y dueño** (`esquema.sql:42905`). Por eso el nombre y el teléfono
del chapista llegan por un lector `DEFINER` con el gate del vehículo, como `vehicle_transport_contact_name`
(`esquema.sql:26297`).

#### A2. Qué pago es de chapería

| Alternativa                                                                                                                | Costo                                                                                                                                                                                                         | Riesgo                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) `vehicle_payments.purpose text not null default 'vehicle' check (purpose in ('vehicle','bodywork'))`** — recomendada | Una columna. Los 2 pagos de producción quedan en `'vehicle'` por el `DEFAULT`, sin `UPDATE`. Una casilla en el alta del pago y un cambio de propósito para los que ya existen (sólo dueño, por la RLS de hoy) | Hay que decidir qué hace Finanzas con ellos (§8, decisión 3). Hoy los suma a la cobranza del vehículo                                                                 |
| (b) Tabla aparte, `vehicle_bodywork_payments` (como `part_project_payments`)                                               | Una tabla, RLS, papelera, rbac-smoke, pantalla de alta                                                                                                                                                        | Duplica el circuito: confirmación, devolución, auditoría y el portal del cliente, que hoy lista los pagos confirmados (`esquema.sql:27288-27297`). Finanzas no los ve |
| (c) Todos los pagos del cliente cuentan                                                                                    | Ninguno                                                                                                                                                                                                       | **Descartada.** Es exactamente el caso «pasa el umbral por pagos de otro concepto»: la reserva del vehículo cruzaría el 50 % de la chapería                           |
| (d) Buscar «chapería» en `concept`                                                                                         | Ninguno                                                                                                                                                                                                       | Texto libre: una tilde o una abreviatura cambian el %. Una regla que mueve una fase no puede depender de eso                                                          |

#### Definición única de «pagado»

> **Corregido por el dueño el 2026-10-08 (paso 2):** la comparación **convierte** con el tipo de cambio
> de la app (`app_settings.quote_blue_dollar`, dólar paralelo, fuente fija). Un pago que trae la columna
> de la moneda del presupuesto se usa tal cual; uno que sólo trae la otra se convierte; sin tasa legible
> no cuenta. Lo de abajo («sin conversión», «Moneda distinta» en §2.5) quedó reemplazado. Detalle y
> efecto en `docs/DECISIONES.md`, 2026-10-08, «Chapería, primera mitad».

Una sola función, `_vehicle_bodywork_truth(vehicle)`. La usan el requisito y la pantalla:

```sql
-- ilustrativo: pagado en la moneda del presupuesto
select coalesce(sum(case b.budget_currency when 'USD' then p.amount_usd else p.amount_bob end), 0)
  from public.vehicle_payments p
 where p.vehicle_id = b.vehicle_id
   and p.purpose = 'bodywork'
   and p.is_confirmed
   and p.refund_status = 'none'      -- la misma regla que la cobranza de Finanzas (receivables.ts:147-172)
   and p.deleted_at is null;
-- cumple el umbral ⇔ budget_amount is not null and threshold is not null
--                    and (budget_amount = 0 or pagado * 100 >= budget_amount * threshold)
```

- **Cuentan:** los confirmados, sin ninguna devolución (`refund_status = 'none'`), vivos, y **sólo la
  columna de la moneda del presupuesto**. Es la misma regla que ya usa la cobranza: una sola definición de
  «pagado» en el sistema.
  - `partial` **no** cuenta, ni siquiera neto de lo devuelto, porque Finanzas tampoco lo cuenta (decidido
    por defecto, corregible).
  - `forfeited` (retenido) tampoco cuenta: es la reserva perdida, no un pago de chapería.
- **No se filtra por lead.** Las reservas perdedoras de `confirm_reservation` ya quedan fuera porque nacen
  con `refund_status = 'pending'` (`esquema.sql:6665`).
- **La comparación es entera**, sin redondeo: `pagado × 100 ≥ presupuesto × umbral`.

#### A3. Dónde vive el umbral

| Alternativa                                                                                                                                                                                       | Costo                                                                                                                                                                                                         | Riesgo                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) `flow_settings.bodywork_paid_threshold_pct numeric(5,2)`**, `CHECK` sólo USA y `0 < x ≤ 100`, más una RPC `set_flow_bodywork_threshold(p_flow, p_pct, p_expected_updated_at)` — recomendada | Una columna y una RPC calcada de `set_flow_client_arrival` (`esquema.sql:20746`): 22023 en otro flujo, 42501 sin `logistics.state_config.write`, `PT409`, idempotente y auditada como `flow_settings_updated` | Un solo umbral para todo el flujo. Si un día hace falta «100 % para entregar», se suma una clave fija (`bodywork.fully_paid`) sin configuración |
| (b) Por requisito: una columna en `vehicle_state_requirements`                                                                                                                                    | Cambia la firma del evaluador y obliga a redefinir `change_vehicle_state` y cuatro funciones de H2/H3 (última fila de la tabla de §1.2)                                                                       | El más caro. Lo pagaría una necesidad que nadie pidió                                                                                           |
| (c) Un 50 % fijo en el código                                                                                                                                                                     | Ninguno                                                                                                                                                                                                       | El dueño pidió que se configure                                                                                                                 |

Con umbral NULL (no configurado), `bodywork.threshold_paid` **no se cumple**, que es el lado seguro. La
pantalla no deja agregar ese requisito sin umbral, y «Revisar» avisa si alguien lo logra (por ejemplo,
vaciando el umbral después).

#### A4. Permiso

| Alternativa                                                                                                                                                                                                               | Costo                                                                                                                                                     | Riesgo                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **(a) Clave nueva, `logistics.bodywork.write`**, sembrada con `INSERT … SELECT` a cada rol que hoy tiene `logistics.transport.write`, con el guardián deshabilitado alrededor (precedente `20260912110000`) — recomendada | Una fila en `permissions`, el tipo `PermissionKey` (`src/types/database.ts`) y una línea más en la baseline de `rbac-smoke`, que el paso 2 regenera igual | Ninguno hoy: la matriz queda idéntica (dueño y admin)                                        |
| (b) Reusar `logistics.transport.write`                                                                                                                                                                                    | Ninguno                                                                                                                                                   | Quien edita la naviera edita el presupuesto. Separarlo después cuesta una migración de datos |

**La lectura** usa la regla de `vehicle_transport` (`logistics.read.all` o `can_access_vehicle_logistics`).
**Los montos** (pagado y %) sólo se devuelven a quien hoy puede leer esos pagos: admin, dueño o
`can_access_lead(current_lead_id)`, la política de `vehicle_payments` (`esquema.sql:45248-45278`). Los demás
ven el bit «cumple el umbral: sí/no», como en H8, decisión 2.

#### A5. Qué pasa si se baja del umbral después de entrar

**Si se aplica permanencia (rechazar), como «Tributos pagados» en H8:**

- Costo: triggers de sentencia sobre `vehicle_payments` y `vehicle_bodywork`.
- Riesgo: **traba la realidad**. No se podría registrar una devolución ni subir el presupuesto cuando el
  chapista encuentra más daño mientras el vehículo esté en «Chaperio».

**«Fuera de regla» (recomendada):**

- La clave `bodywork.threshold_paid` se excluye de la permanencia de H2, con una línea en
  `_vehicle_phase_kept` (`esquema.sql:2852`).
- Sigue entrando en el «fuera de regla» de H3, que la lista sola porque usa el mismo evaluador.
- Riesgo: un vehículo puede seguir en la fase con menos del umbral. Lo ve el inspector y la ficha.

**Precedente para la exclusión:** H2 ya excluye los `project.*` de repuestos, incluido `project.client_paid`
(«hechos de otras tablas, como los pagos del cliente»; DECISIONES, H2, decisión 9). En cambio,
`bodywork.budget` y `bodywork.shop` **sí** quedan protegidos por H2, como los datos de transporte: no se
pueden vaciar mientras la fase los pida. Para eso se cuelgan de `vehicle_bodywork` los mismos triggers
genéricos `vehicle_phase_keep_before/after('vehicle_id')` (`esquema.sql:26138`, `:26103`) que ya tiene
`vehicle_transport`. Es la decisión 4 de §8.

#### Edición concurrente (`PT409`)

- **`set_vehicle_bodywork(p_vehicle_id, p_budget_amount, p_budget_currency, p_shop_company_id, p_notes,
p_expected_updated_at)`** es `DEFINER` y la única puerta de escritura. Si `updated_at` no coincide con el
  esperado levanta `PT409` («La chapería de este vehículo cambió en otra pestaña…»). Sin cambio no escribe
  ni audita. Con cambio audita `vehicle_updated`, con `target_table = 'vehicle_bodywork'` y los valores de
  antes y de después (el valor ya existe en `log_action`; no hace falta una migración de enum). La action
  reconoce el conflicto con `conflictFlag` de `@/lib/db-conflict`.
- **`set_flow_bodywork_threshold`**: `PT409` sobre `flow_settings.updated_at`, como
  `set_flow_client_arrival`.
- **Los pagos no cambian.** Se escriben directo bajo RLS del dueño, sin control de versión, como hoy.

#### `REVOKE` a `anon`

Cada `CREATE TABLE` y cada `CREATE FUNCTION` de esta pieza lleva, en el mismo archivo, `REVOKE ALL …
FROM PUBLIC` y `REVOKE ALL … FROM anon` estáticos y con la firma completa (CLAUDE.md). Son: la tabla,
`set_vehicle_bodywork`, `_vehicle_bodywork_truth`, `_vehicle_bodywork_fact`, `vehicle_bodywork_status`,
`vehicle_bodywork_shop_options` y `set_flow_bodywork_threshold`. Cada `CREATE OR REPLACE` de
`_vehicle_field_is_set`, del catálogo y de `_vehicle_phase_kept` **repite** su `REVOKE`. Las políticas van
`TO authenticated`. La `RESTRICTIVE` de la papelera va `TO public` y entra por nombre en
`RESTRICTIVE_PUBLIC_EXCEPTIONS`, igual que `vehicle_transport` y `vehicle_notes`.

### 2.2 Cómo se evalúa en `change_vehicle_state`

Hay tres claves nuevas en el catálogo:

| Clave                     | Etiqueta                   | Se cumple si                                                   |
| ------------------------- | -------------------------- | -------------------------------------------------------------- |
| `bodywork.budget`         | «Presupuesto de chapería»  | `budget_amount` no es NULL (0 vale: «no lleva chapería», §2.5) |
| `bodywork.shop`           | «Chapista»                 | `shop_company_id` no es NULL                                   |
| `bodywork.threshold_paid` | «Chapería pagada (umbral)» | La regla de §2.1                                               |

**Dentro de `_vehicle_field_is_set`** (sigue siendo `INVOKER`), las tres claves son un `WHEN` que delega en
`_vehicle_bodywork_fact(v.id, key)`, que es `DEFINER` y exige `can_access_vehicle_logistics` y la verdad.
Es el molde de aduana. Así:

- **No hay oráculo:** quien no ve la logística del vehículo recibe siempre `false`. Eso evita que el mensaje
  de rechazo filtre si hay presupuesto, como pasa hoy con las claves de transporte (H17).
- El evaluador sólo lee `v.id` del alias `v`, así que `phase-permanence.sql-parity.test.ts:291-318` queda
  verde.
- **`change_vehicle_state` no se redefine.**

**Qué ve el usuario cuando lo frena.** En el `StateChanger`, el «Paso guiado», la vista previa del lote y
la tarjeta de decisión aparece el mensaje de siempre, armado por la base. Por ejemplo:

> Faltan datos obligatorios para "Chaperio": Chapería pagada (umbral), Chapista

**Sin montos**, como con `project.client_paid` (B7: la etiqueta es lo único que llega al mensaje). Junto al
motivo, la pantalla muestra a quien puede verlo «Pagado 30 % · el flujo pide 50 % (USD 600 de 2.000)»,
leído de `vehicle_bodywork_status`.

### 2.3 Cómo se configura en `/configuracion/flujos`

- **El umbral:** en «Reglas» del panel de ajustes, **sólo en la pestaña USA**, debajo de «Para el cliente,
  el vehículo llegó al entrar a…» (`flow-settings-panel.tsx`, el mismo lugar que `clientArrival`). Dice:
  «Chapería: se puede iniciar cuando el cliente pagó al menos [ 50 ] % del presupuesto», con un campo
  numérico y «Guardar». Sin `logistics.state_config.write` se ve y no se edita. Un `PT409` muestra el
  mensaje de recargar.
- **El requisito:** en «Qué pide para entrar» de la fase «Chaperio», tipo «Dato». Las tres etiquetas
  aparecen solas, porque salen del catálogo. «Chapería pagada (umbral)» se ofrece deshabilitada, con «Fijá
  primero el umbral en Reglas», mientras el umbral sea NULL. Como todo requisito, nace «sólo avisa», y
  «Hacer que bloquee» muestra cuántos quedarían fuera.
- **«Revisar»** (`flow-model.ts`, los chequeos de la pantalla) suma uno: «La fase X pide «Chapería pagada
  (umbral)» y el flujo no tiene umbral».

### 2.4 Cómo se ve y se edita en `/logistica/vehiculo/[id]`

- **Tarjeta «Chapería».** Va debajo de «Transporte», en `vehicle-logistics-detail.tsx:453-462`, y se pasa
  ya montada, como `customsCard` y `partsCard`. Muestra:
  - Presupuesto y moneda.
  - El chapista con su teléfono como enlace `tel:`, o «Sin teléfono · cargalo en Contactos» con enlace a
    `/configuracion/contactos` (admin y dueño).
  - Una barra «Pagado X % · umbral Y %». A quien no lee pagos le muestra «Cumple el umbral: sí/no».
  - «Llegada al chapista», en sólo lectura: sale de la tarjeta «Transporte» (§3).
  - «Editar», con `logistics.bodywork.write`, abre un modal con presupuesto, moneda, chapista y notas.
    Junto a un campo que la fase actual pide, aparece «Lo pide la fase «X»: no se puede dejar vacío»
    (`src/lib/phase-lock.ts`, como en Transporte).
- **Carátula del cajón «Plata»** (`vehicle-drawers.ts:92`): suma «Chapería 30 % de 50 %» cuando hay
  presupuesto y quien mira lee pagos.
- **Pagos** (ficha comercial, acordeón «Pagos», `src/app/(dashboard)/vehiculos/usa/[id]/page.tsx:441-454`,
  dueño y admin):
  - El alta (`add-payment.tsx:43-98`) gana la casilla «Es pago de chapería».
  - La tabla (`payments-panel.tsx`) marca esos pagos y deja cambiarles el propósito, lo que hace falta para
    marcar los que ya existen.
  - Un renglón de cabecera muestra «Chapería: pagado X de Y».
  - La tarjeta de logística enlaza ahí para «Registrar pago de chapería». Sólo el dueño puede, por la RLS
    de hoy.
- **Capa de datos:**
  - `logistica/queries/vehicle-bodywork.ts` (`server-only`) llama a `vehicle_bodywork_status([id])`.
  - `logistica/actions/vehicle-bodywork-actions.ts` (`'use server'`) llama a la RPC y después
    `revalidatePath` de las dos fichas. El cliente hace `router.refresh()`.
  - Los tipos se importan de `@/types/database`.

### 2.5 Casos no felices

| Caso                                                        | Qué pasa                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pago devuelto después de pasar el umbral**                | `refund_status` deja de ser `none` y el pago no cuenta. Si el vehículo ya está en «Chaperio», **sigue ahí y queda «fuera de regla»**: lo listan el inspector y la ficha, con el texto «falta Chapería pagada (umbral)». No entra a otra fase que también pida la clave. No se rechaza la devolución (A5).                                                                                                                                     |
| **Presupuesto que sube después de iniciar**                 | El % baja. Si queda por debajo, el vehículo queda «fuera de regla», igual que con una devolución. La RPC deja guardar porque la clave del umbral está excluida de H2. Queda auditado con el valor de antes.                                                                                                                                                                                                                                   |
| **Presupuesto que baja**                                    | El % sube. Nada se frena.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Moneda distinta**                                         | Sólo cuenta la columna de la moneda del presupuesto. Un pago sólo en BOB contra un presupuesto en USD no suma. La tarjeta lo dice: «Bs 1.200 en pagos de chapería en bolivianos no cuentan: el presupuesto está en USD». Un pago con las dos columnas llenas suma sólo la de la moneda del presupuesto, como hace Finanzas con el USD. No hay conversión (§8, decisión 2). Cambiar la moneda del presupuesto recalcula el % y queda auditado. |
| **Presupuesto 0**                                           | «No lleva chapería»: `bodywork.budget` y `bodywork.threshold_paid` se cumplen, y la barra dice «Sin chapería». Es la salida para un vehículo sin chapería en un grafo donde la única arista pasa por «Chaperio» (decidido por defecto, corregible).                                                                                                                                                                                           |
| **Presupuesto vacío (NULL o sin fila)**                     | No se cumple ninguna de las tres. La tarjeta dice «Sin presupuesto».                                                                                                                                                                                                                                                                                                                                                                          |
| **Pasa el umbral por pagos de otro concepto**               | No puede: sólo cuentan los pagos con `purpose = 'bodywork'`. Una reserva o una cuota del vehículo no suman.                                                                                                                                                                                                                                                                                                                                   |
| **Pago sin confirmar o borrado**                            | No cuenta. Si el dueño lo confirma, el % sube en la próxima lectura.                                                                                                                                                                                                                                                                                                                                                                          |
| **Chapista sin teléfono** (los seis talleres de producción) | Se guarda igual: el requisito `bodywork.shop` pide el chapista, no el teléfono. La tarjeta muestra «Sin teléfono» con el enlace a Contactos. Si el dueño quiere que el teléfono sea obligatorio, es una clave más (`bodywork.shop_phone`), fuera de este alcance.                                                                                                                                                                             |
| **Se borra el taller en Contactos**                         | `ON DELETE SET NULL` vacía `shop_company_id`. Como corre dentro de otro trigger, H2 no lo frena (H2, decisión 6), y el vehículo queda «fuera de regla» si la fase pedía «Chapista».                                                                                                                                                                                                                                                           |
| **Dos personas editan la chapería a la vez**                | La segunda recibe `PT409` en milisegundos y recarga.                                                                                                                                                                                                                                                                                                                                                                                          |
| **Vehículo a la papelera**                                  | La `RESTRICTIVE` esconde la fila. La purga la borra por `CASCADE`, y los lectores filtran `deleted_at`.                                                                                                                                                                                                                                                                                                                                       |

### 2.6 Producción hoy

Hay 334 vehículos vivos, 2 pagos y 0 gastos. `vehicle_bodywork` nace vacía y la fila aparece con la primera
edición: **no hace falta backfill**.

- Los 2 pagos quedan con `purpose = 'vehicle'` por el `DEFAULT`. Si alguno era de chapería, el dueño lo
  marca a mano (consulta 4 de §10).
- El umbral nace NULL.
- **Nada cambia de comportamiento hasta que el dueño pida las claves en una fase.** Si «Chaperio» las pide,
  sólo afecta a quien entre después: hoy no hay nadie en «Chaperio» ni cerca (333 sin fase y 1 en «Puerto
  EEUU»).

---

## 3. B — Llegadas reales

### 3.1 Modelo de datos

**Qué significa hoy «la llegada al puerto ya está».** **No es una columna.** Es una fase marcada con
`vehicle_states.counts_as_parts_arrival` (a lo sumo una), más **la primera entrada del historial** del
vehículo a esa fase, en hora de La Paz:

- `_vehicle_reached_state` (`esquema.sql:2898`) calcula la fecha.
- `part_projects_vehicle_status` (`esquema.sql:15682`) la usa para repuestos.
- La regla está en `docs/repuestos-y-flujos.md` §8.

Hay dos problemas:

- **En la foto de producción del 2026-10-07 ninguna fase está marcada**
  (`supabase/seed/03_flujos.sql:22-33`). Ahí la función devuelve `unconfigured`, así que hoy esa fecha
  probablemente **no existe** (consulta 1 de §10).
- Aunque estuviera, **es la fecha en que alguien movió el vehículo en el sistema, no la del hecho**. Por eso
  tiene sentido la decisión del dueño de guardar fechas **reales**: se cargan a mano y pueden ser anteriores
  al clic.
- Pasa lo mismo con la «llegada para el cliente» del portal (`flow_settings.client_arrival_state_id`, H19),
  que también se deriva de una fase.

**Ninguna de las dos fechas nuevas reemplaza a las derivadas**, y la «Llegada estimada»
(`vehicle_transport.eta`) sigue igual.

| Alternativa                                                                                                | Costo                                                                                                                                                                                                                                                                                                                                                | Riesgo                                                                                                                |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **(a) Las dos en `vehicle_transport`: `chile_arrived_at date` y `workshop_arrived_at date`** — recomendada | Dos columnas en una tabla que ya tiene `GRANT` (`esquema.sql:48880`), RLS, la tarjeta y los triggers de H2 sin lista de columnas (§1.8): **la permanencia es gratis**. El orden salida ≤ Chile ≤ chapista se valida **en la misma fila**. `workshop_arrived_at` repite el nombre del repuesto (`part_items.workshop_arrived_at`, «Llegada a taller») | La llegada al chapista se edita en «Transporte» y no en «Chapería». La tarjeta de chapería la muestra en sólo lectura |
| (b) Chile en `vehicle_transport` y chapista en `vehicle_bodywork`                                          | El orden Chile ≤ chapista cruza dos tablas: un trigger en cada una                                                                                                                                                                                                                                                                                   | B pasa a depender de A (no podría ir primero), y suma una clave más a la permanencia de `vehicle_bodywork`            |
| (c) Una tabla genérica `vehicle_milestones(vehicle_id, kind, occurred_on)`                                 | Tabla, RLS, papelera                                                                                                                                                                                                                                                                                                                                 | El evaluador igual necesita una rama por hito. Es flexibilidad que nadie pidió, y suma una tabla más que validar      |

**Validación**, con el trigger `BEFORE INSERT OR UPDATE vehicle_transport_real_dates_guard`. Rechaza con
23514 y un mensaje legible, también por la API y por la edición en grupo:

- La llegada a Chile no puede ser anterior a la salida, cuando las dos están cargadas.
- La llegada al chapista no puede ser anterior a la llegada a Chile.
- Ninguna de las dos puede ser futura: después de hoy en La Paz.

El trigger es más honesto que un `CHECK` por dos razones: el mensaje dice las dos fechas, y «futura»
depende de `now()`, que no puede ir en un `CHECK`. La action repite la validación para avisar antes de
llamar, como ya hace con `eta < departed_at` (`vehicle-transport-actions.ts:25-46`). Una función que
devuelve `trigger` está exenta de la regla de `anon`; igual se le quita `EXECUTE` a `PUBLIC` y `anon`,
como al resto.

Claves nuevas:

| Clave                           | Etiqueta              | Fuente                                  |
| ------------------------------- | --------------------- | --------------------------------------- |
| `transport.chile_arrived_at`    | «Llegada a Chile»     | `vehicle_transport.chile_arrived_at`    |
| `transport.workshop_arrived_at` | «Llegada al chapista» | `vehicle_transport.workshop_arrived_at` |

Son dos ramas `WHEN vt.… IS NOT NULL` en `_vehicle_field_is_set` (el alias `vt`, no `v`) y dos filas en el
catálogo.

### 3.2 Cómo se evalúa

Como cualquier clave de transporte. **`change_vehicle_state` no se redefine.** El mensaje es el de
siempre: «Faltan datos obligatorios para "Chaperio": Llegada al chapista».

### 3.3 Cómo se configura

Las dos etiquetas aparecen en el tipo «Dato» de «Qué pide para entrar». No hay ningún control nuevo. La
configuración que se espera (la decide el dueño en pantalla, no este diseño):

- «Llegada a Chile» en la fase de llegada a Chile: «Puerto de Chile», o «Aduana Chile» en producción.
- «Llegada al chapista» en «Chaperio».

### 3.4 Cómo se muestra y edita

- **Tarjeta «Transporte»:** dos filas nuevas después de «Llegada estimada» (`vehicle-transport-card.tsx:129`).
- **Modal:** dos `DateTimePicker` con `lockHint('transport.chile_arrived_at' | 'transport.workshop_arrived_at')`
  (`vehicle-transport-form-modal.tsx`, junto a `:224-243`).
- **Ficha comercial:** las ve sola, porque comparte el cuerpo de la tarjeta.
- **Tarjeta «Chapería»:** repite «Llegada al chapista», en sólo lectura.
- **Edición en grupo:** no las aprende, porque su RPC tiene lista blanca. Ponerle la misma llegada a todo
  un contenedor queda fuera (§9).

### 3.5 Casos no felices

| Caso                                                                                                               | Qué pasa                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Llegada a Chile anterior a la salida**                                                                           | 23514: «La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026). Corregí la que esté mal.» No se guarda nada. |
| **Llegada al chapista anterior a la de Chile**                                                                     | 23514, con el mismo formato.                                                                                                         |
| **Fecha futura**                                                                                                   | 23514: «Una llegada real no puede ser posterior a hoy». Para lo que viene está la llegada estimada.                                  |
| **Se cambia la salida en grupo** (`set_vehicle_shipment_transport`) a una fecha posterior a una llegada ya cargada | El trigger rechaza la sentencia entera, nombrando el vehículo. No se escribe ningún vehículo del grupo.                              |
| **Se vacía una llegada que la fase actual pide**                                                                   | H2, sin código nuevo: «…está en «Chaperio», que pide el dato Llegada al chapista: no se puede dejar vacío…».                         |
| **Vehículo sin fila de transporte**                                                                                | Las dos claves dan `false`, como todas las `transport.*`. La tarjeta ofrece «Completar transporte».                                  |
| **Llegada a Chile cargada y salida vacía**                                                                         | Se permite: la salida puede no conocerse. Si después se carga una salida posterior, el trigger la rechaza.                           |

### 3.6 Producción hoy

Hay 5 filas de `vehicle_transport`. Las columnas nuevas nacen NULL, el trigger no mira filas viejas
mientras no se escriban, y las fechas cargadas hoy no chocan con nada.

**No hay backfill.** En particular, **no** se copia «Llegada a Chile» del historial de «Puerto de Chile»:
sería una fecha de sistema presentada como real (decidido por defecto, corregible).

---

## 4. C — Documentos con vencimiento

### 4.1 Modelo de datos

**C1. Dónde vive el vencimiento.**

| Alternativa                                                                                                                                 | Costo                                                                                                                                                                                                                                  | Riesgo                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) `vehicle_documents.expires_on date`**, con `CHECK (expires_on is null or issued_at is null or expires_on >= issued_at)` — recomendada | Una columna en la tabla que tiene el evaluador encima. S1 descartó una columna `note_id` ahí porque **no cambiaba nada del evaluador**. Este caso es el contrario: el vencimiento **es** parte de la regla, así que se revisa con ella | La cuenta de documentos está en tres funciones de vehículos y en un test gemelo con repuestos (§1.1). Ver C3                                                                                                                                                                                                                                                           |
| (b) Tabla lateral `vehicle_document_validity(document_id, expires_on)`                                                                      | Tabla, RLS y papelera, más un `left join` en las tres cuentas                                                                                                                                                                          | Más texto en la cuenta, y dos lugares para un dato del documento                                                                                                                                                                                                                                                                                                       |
| (c) Un valor de `status` nuevo, `'expired'`, que un cron pone cada día                                                                      | `change_vehicle_state` no cambia (cuenta `approved`)                                                                                                                                                                                   | **Guarda un hecho derivado** (contra H3, decisión 1: «se calcula, no se guarda»). Un estado nuevo obliga a tocar todos los lectores de `status`. Y **la regla dependería de que el cron corra**: el proyecto ya tuvo `cron.job` vacío sin que nadie lo notara (`src/features/logistica/README.md`, «`pg_cron`: el hallazgo»). Un vencido seguiría contando en silencio |

**C2. Qué es «bloqueante».** Una alerta, que es una notificación, no puede frenar nada. Lo único que frena
es `change_vehicle_state`, por los requisitos de la fase destino.

| Alternativa                                                                                                                                                                                               | Costo                                                                                                                                                                      | Riesgo                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) Un vencido no cuenta, nunca.** «Bloqueante» es el interruptor que ya tiene cada requisito: si el requisito de la fase bloquea, el vencido frena como si faltara; si sólo avisa, avisa — recomendada | Una línea en la cuenta. **Ninguna columna en requisitos.** «Bloqueante» significa lo mismo en todo el sistema                                                              | No se puede decir «falta, frena; vencido, sólo avisa» para el mismo requisito                                                                            |
| (b) Interruptor por tipo, `document_types.expiry_blocks`: con «no», un vencido sigue contando                                                                                                             | Una columna, y la cuenta tiene que leer el tipo. En `_vehicle_doc_matching_count` no hay `join` con el tipo, así que habría que agregarlo y mantenerlo textual en las tres | Dos interruptores que razonar juntos (el del tipo y el del requisito)                                                                                    |
| (c) Un vencido de un tipo marcado frena **cualquier** movimiento del vehículo                                                                                                                             | Una rama nueva en `change_vehicle_state` con un mensaje nuevo. Además H3 no lo lista, y hay espejos TS nuevos                                                              | Frena por un documento que la fase destino no pide. Es lo que la sección «Alertas» del README de logística descartó para «documento bloqueante faltante» |

**C3. La regla en la cuenta.** Se agrega la misma línea en las tres copias de vehículos:

```sql
-- ilustrativo, dentro del FILTER de la cuenta
where vd.status = 'approved' and vd.deleted_at is null
  and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
  and (…formato…)
```

Un documento que vence el día D **vale todo el día D** en hora de La Paz. No se usa `current_date`, que es
UTC y adelanta el día a las 20:00 de Bolivia. Las tres copias son:

- el CTE de `change_vehicle_state`;
- `_vehicle_doc_requirement_counts`;
- `_vehicle_doc_matching_count`.

**Lo que esto toca:**

- **Tests que siguen verdes solos**, porque las tres copias cambian juntas:
  `phase-permanence.sql-parity.test.ts:101-109` y `phase-out-of-rule.sql-parity.test.ts:152-165`.
- **`part-item-documents.sql-parity.test.ts:244-268` (el gemelo con repuestos) cambia a propósito.** Se
  quita esa línea antes de comparar, y un test nuevo afirma que la línea existe **sólo** en vehículos.
  Extender el vencimiento a repuestos y China es otra decisión (§9).
- **Los cinco lectores SQL de §1.9** suman la misma condición. Si no, la Bandeja y la Cadena dirían «listo
  para avanzar» de un vehículo que la RPC frena.
- **`document-progress.ts`** (`approvedDocumentTypeIds`, `approvedDocumentCounts`) suma la condición con
  `boliviaToday()`.

**C4. Configuración por tipo.** Columnas nuevas en `document_types`, se escriben con
`logistics.catalog.write`:

- `expiry_mode text check (expiry_mode in ('renew','request'))`. NULL significa «no vence».
  - `renew`: «Renovar»; el equipo sube uno nuevo.
  - `request`: «Pedir la renovación»; hay que avisarle a alguien.
- `default_validity_days int check (> 0)`. Es una sugerencia: «vence N días después de la emisión», para
  prellenar `expires_on` desde `issued_at` o, si falta, desde hoy. NULL significa que la fecha se carga
  siempre a mano.
- `expiry_warn_days int check (>= 0)`: cuántos días antes avisar. NULL significa sólo el día que vence.
- `CHECK`: sin `expiry_mode` no hay días.

Se escriben con `set_document_type_expiry(p_id, p_mode, p_validity_days, p_warn_days,
p_expected_updated_at)`. Es `DEFINER`, tiene `PT409` y audita `document_type_updated`, un valor que ya
existe.

**C5. Fecha obligatoria al aprobar.** El trigger `BEFORE UPDATE OF status` de `vehicle_documents` rechaza
pasar a `approved` un documento de un tipo que vence si no tiene `expires_on`: «Cargá la fecha de
vencimiento antes de aprobar». Es en la base porque hoy aprobar es un `UPDATE` directo desde el cliente
(`vehicle-documents.client.ts:91-110`).

**Auditoría.** Hoy `vehicle_documents` no tiene auditoría. Un `AFTER UPDATE OF expires_on` escribe
`audit_logs` con `vehicle_updated` y `target_table = 'vehicle_documents'`, con la fecha de antes y la de
después.

### 4.2 Cómo se evalúa en `change_vehicle_state`

Con la línea de C3, un requisito de documento cuenta sólo los aprobados, vivos, en formato **y vigentes**.
Si el único aprobado está vencido:

> Faltan documentos obligatorios para "Traslado Chile-Bolivia": Seguro

Es el mismo mensaje de siempre, byte a byte. **No se agrega «(vencido)» al mensaje**: el detalle sale de
`_doc_requirement_shortfall`, que es textual contra las tres RPC (`phase-out-of-rule.sql-parity.test.ts`),
y cambiarlo tocaría a los tres flujos. La pantalla explica el porqué: la fila del documento dice «Vencido el
02/10/2026 · no cuenta para pasar de fase».

**«Fuera de regla» es gratis.** H3 usa la misma cuenta, así que un vehículo cuyo documento vence mientras
está en la fase aparece solo en el inspector y en la ficha.

### 4.3 Cómo se configura en `/configuracion/flujos`

- **«Catálogo de documentos»** (`document-catalog-modal.tsx`), por tipo:
  - Un interruptor «Vence».
  - «Cuando vence: Renovar (subimos uno nuevo) / Pedir la renovación (avisarle a alguien)».
  - «Vigencia sugerida: [ ] días desde la emisión».
  - «Avisar [ ] días antes».
  - Requiere `logistics.catalog.write`.
- **Tarjeta del requisito** («Qué pide para entrar»): si el tipo vence, suma «Vence · un vencido no cuenta».
  El texto de «bloquea / sólo avisa» pasa a decir «si falta o está vencido».
- **«Revisar»** no suma chequeos.

### 4.4 Cómo se muestra y edita en `/logistica/vehiculo/[id]`

- **Cajón «Documentos»** (checklist e historial):
  - Cada documento de un tipo que vence muestra «Vence el 12/11/2026».
  - «Vence en N d» con `badge badge-copper` cuando está dentro de la ventana de aviso.
  - «Vencido» con `badge badge-rust`. Los badges siguen la regla de CLAUDE.md.
- **Carátula del cajón** (`documentsTileSummary`, `vehicle-drawers.ts:40`): suma «· 1 vencido».
- **Subir:** el formulario de subida (y el de adjuntar del bloc) pide «Vence el». Si el tipo vence, el campo
  es obligatorio y se prellena con la vigencia sugerida.
- **Aprobar:** el diálogo de aprobación muestra la fecha y deja corregirla.
- **Corregir:** una acción «Corregir vencimiento» en un aprobado; queda auditada.
- **«Renovar»** (tipos `renew`): abre la subida con el tipo elegido. Al aprobar el nuevo, si hay otro
  aprobado vigente del mismo tipo, ofrece «Archivar el anterior», que es `delete_vehicle_document`, el
  borrado suave de siempre (§4.5).
- **«Pedir renovación»** (tipos `request`): elige a una persona del equipo que vea la logística del
  vehículo. Por defecto propone a quien registró el vehículo, el mismo destinatario de
  `notify_vehicle_state_change`. Se puede escribir una nota.
  - La RPC `request_vehicle_document_renewal(p_vehicle_id, p_document_type_id, p_recipient_id, p_note)` es
    `DEFINER`, con gate `logistics.document.write` y el alcance del vehículo. Si el destinatario no ve el
    vehículo, devuelve 22023.
  - Inserta una notificación `document_renewal_requested`.
  - Deja una nota en el bloc del vehículo: «Pedí la renovación de «Seguro» (vence el 12/11) a Juan: …».
    Así el pedido queda en la Bitácora, con autor, sin una tabla nueva y **sin tareas**: las tareas no se
    vinculan a vehículos (§1.7).
- **Avisos automáticos:** el job diario `notify_document_expiry()` (12:50 UTC, después del de tributos)
  sigue el molde de `notify_customs_tax_due`.
  - **Qué recorre:** por cada vehículo vivo en una fase no final, y por cada tipo que vence, mira **la mayor
    `expires_on`** entre sus aprobados vivos del tipo.
  - **Cuándo avisa:** tres veces y no a diario:
    1. al entrar en la ventana de `expiry_warn_days`;
    2. el día que vence;
    3. el día siguiente.

    La renovación aprobada corre la mayor fecha, y los avisos se cortan solos.

  - **A quién:** a quien tiene `logistics.document.write` y `logistics.section.read` **y** ve la logística
    del vehículo. En los tipos `request` avisa también a quien registró el vehículo.
  - **Cómo:** una notificación por vehículo y destinatario, con la lista de tipos; `ref_table = 'vehicles'`,
    así que el enlace existente lleva a la ficha.
  - **Tipos de notificación:** dos valores nuevos, `document_expiring` y `document_renewal_requested`, en su
    propia migración (§1.7), con su etiqueta en `src/lib/utils.ts`.

### 4.5 Casos no felices

| Caso                                                                            | Qué pasa                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vence después de haber pasado la fase que lo pedía**                          | Nada retrocede: el requisito se evalúa al entrar. Ya no está «fuera de regla», porque la fase actual no lo pide. Sigue avisando mientras el vehículo esté en una fase no final, porque el tipo está marcado «vence». Si una fase posterior lo pide, ahí frena.                                                                                                                                                                                                |
| **Vence mientras el vehículo está en una fase que lo pide de forma bloqueante** | **No se mueve a nadie** y **no se rechaza nada**: el paso del tiempo no es una escritura, y H2 sólo compara antes y después de una escritura. El vehículo aparece «fuera de regla» (H3) en el inspector y en la ficha, y recibe el aviso. Para entrar a otra fase que también lo pida, hay que renovarlo.                                                                                                                                                     |
| **Documento reemplazado** (hoy «Reemplazar» deja vivo el viejo aprobado, §1.6)  | Si el viejo está vencido, ya no cuenta y el nuevo aprobado basta. Si el viejo sigue vigente (renovación anticipada) y el requisito es «un archivo» (`max_files = 1`), hay dos vigentes y la RPC frena con «hay 2, máx. 1». Por eso «Renovar» ofrece archivar el anterior al aprobar el nuevo. H2 lo deja, porque el nuevo ya cubre. Si se archiva antes de aprobar el nuevo, H2 rechaza con su mensaje («Subí el reemplazo y aprobalo antes de borrar este»). |
| **Vencimiento cargado mal a mano**                                              | Se corrige con «Corregir vencimiento», y queda auditado. Corregirlo hacia atrás puede dejar al vehículo «fuera de regla». **No lo frena H2**, a propósito: `expires_on` **no entra** en el `WHEN` de los triggers de `vehicle_documents`, igual que `status` (H2, decisión 3: corregir es revisar). Un test lo fija junto al de `status` (`phase-permanence.sql-parity.test.ts:274-289`).                                                                     |
| **Vencimiento anterior a la emisión**                                           | El `CHECK` lo rechaza.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Un tipo que pasa a vencer con documentos viejos sin fecha**                   | Los aprobados sin `expires_on` **siguen contando**: no se sabe cuándo vencen. La ficha los marca «Vencimiento sin cargar», sin badge rojo. El trigger de C5 sólo mira aprobaciones nuevas. No hay backfill automático: la fecha es evidencia del papel y se carga a mano.                                                                                                                                                                                     |
| **Documento por revisar o rechazado con fecha**                                 | No cuenta igual que hoy, porque no está aprobado. La fecha queda guardada.                                                                                                                                                                                                                                                                                                                                                                                    |
| **Vehículo en una fase final o en la papelera**                                 | No recibe avisos. La papelera esconde los documentos.                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Hoy hay vehículos en una fase que pasaría a exigir algo**                     | Nada los saca de la fase. Si una fase pasa a pedir un tipo que vence y alguien adentro tiene uno vencido, aparece «fuera de regla». El aviso previo de «Hacer que bloquee» ya cuenta cuántos (H3), porque usa la misma cuenta.                                                                                                                                                                                                                                |

### 4.6 «Vencimiento AP» (`part_items.ap_expires_at`, decisión abierta #7)

**Queda aparte** (decidido por defecto, corregible). Hay tres razones:

1. **Es un dato de otro flujo y no tiene documento detrás.** Está en `part_items` (`esquema.sql:14949`); se
   muestra en `src/features/repuestos/lib/item-fields.ts:227-232` y en la hoja (`pedidos-columns.ts:138-144`).
   Este diseño pone el vencimiento en `vehicle_documents`. Unificar obligaría a llevar la regla a
   `part_item_documents`, a `change_part_item_state` y a sus copias, que es el doble del paso 4.
2. **La #7 sigue sin respuesta** (`docs/repuestos-y-flujos.md` §14): no se sabe qué es «AP». Una hipótesis
   **a confirmar**: que sea la Autorización Previa de importación. El seed tiene un tipo de documento
   «Autorización previa», que «Puerto EEUU» exige (`supabase/seed/03_flujos.sql:64`).
3. **Si el dueño contesta «avisa»**, `notify_document_expiry` puede sumar una segunda fuente, la columna de
   repuestos, sin cambiar el modelo, con destinatarios `parts.project.read`. Es un paso aparte, de tamaño
   M (`docs/PLAN.md:88`).

### 4.7 Producción hoy

Hay 32 documentos vivos y 12 tipos.

- **Ningún tipo vence** al aplicar, y todos los `expires_on` nacen NULL, así que la cuenta da exactamente lo
  mismo que hoy. El paso 4 **no cambia el comportamiento de ningún vehículo** hasta que alguien cargue una
  fecha. Esto se declara en la migración.
- **No hay backfill.**
- Cuando el dueño marque un tipo como «vence», los documentos viejos de ese tipo quedan «Vencimiento sin
  cargar» hasta que alguien cargue la fecha (consulta 5 de §10, para saber cuántos son).

---

## 5. Interacciones

- **La espera de «Chaperio» a COMPRANDO** (`supabase/seed/03_flujos.sql:71`) **no frena nunca**.
  - Por qué: COMPRANDO es la fase **inicial** de repuestos (`:50`, sort 10), y `part_items.current_state_id`
    es `NOT NULL`. Todo repuesto en curso ya «llegó» o «pasó» por ella (`_part_item_reached_state`,
    `esquema.sql:1458`).
  - Lo más probable es que se quisiera esperar a otra fase (¿«ENTREGADO TALLER»?). No se toca; es
    configuración del dueño.
  - Con este diseño, entrar a «Chaperio» evalúa: la espera, después los documentos y después los datos
    (umbral, chapista, presupuesto, llegada al chapista). Los mensajes se encadenan como hoy (S1:409-427).
- **La única salida de «Chaperio» es «Grua EEUU»** en la foto del 2026-10-07 (`03_flujos.sql:47`): vuelve al
  principio de la logística. Parece un error de configuración, o producción ya lo cambió al agregar «Aduana
  Chile» y las demás (consulta 2 de §10). No afecta al diseño, pero sí a dónde conviene pedir «Llegada a
  Chile».
- **Fases que producción tiene y el seed no** («Aduana Chile», «Traslado Chile-Bolivia», «Vehiculos puestos
  en Bolivia»):
  - Ningún test ni e2e puede nombrarlas. Los tests de cada paso fabrican sus fases, como ya hacen las
    sondas (DECISIONES 2026-10-07).
  - Conviene refrescar el seed desde producción antes del paso 1, con el mismo método del 2026-10-07. Es un
    commit aparte; no es parte de este diseño.
- **`counts_as_parts_arrival`** sigue siendo lo que usan repuestos y el portal. «Llegada a Chile» **no** lo
  reemplaza. Más adelante podría ser una mejor fuente para «llegó el vehículo» de repuestos; es otra
  decisión (§9).
- **Finanzas:** un pago de chapería sigue entrando en la cobranza del vehículo, que suma todo lo confirmado
  contra el precio de venta. Si la chapería se cobra **aparte** del precio, el saldo del vehículo quedaría
  subestimado. Es la decisión 3.
- **Portal del cliente:** ya lista los pagos confirmados (`esquema.sql:27288-27297`). Un pago de chapería
  aparece con su concepto, como hoy. Los documentos vencidos visibles al cliente se siguen mostrando: el
  portal no cambia (§9).
- **Los avisos de demora:** «Chaperio» tiene `stale_after_days = 30`, pero
  `notify_stalled_logistics_vehicles` (`esquema.sql:14271`) **no está programada** en el archivo de cron
  aplastado (§1.7), aunque el README de logística la describe como diaria. Se anota y no se toca (consulta
  9 de §10).
- **Los pagos los registra sólo el dueño** (RLS por rol). El admin ve «Registrar pago» en la ficha y el alta
  le falla. Es un defecto que ya existía, no lo introduce este diseño, y no se arregla acá (§9). Para la
  chapería significa que **sólo el dueño mueve el %**. **Resuelto el 2026-10-08** por decisión del dueño
  (`20261008180000_pagos_admin.sql`, docs/DECISIONES.md): el admin registra y edita pagos; eliminar sigue
  siendo sólo del dueño.

---

## 6. Plan de ejecución (cinco pasos)

**Por qué este orden:**

1. **B primero.** Es el más chico, no tiene tablas nuevas y deja las fechas que la chapería usa.
2. **A en dos pasos: datos, después requisito.** Es el orden que ya probó A5a → A5b → A6: primero los
   lectores toleran, después la base evalúa, después la pantalla deja crear.
3. **C, regla antes que configuración.** Desde el primer despliegue, un «Vencido» en pantalla también es
   «vencido» para la RPC: nunca hay un período en que la pantalla diga una cosa y la base otra.
4. **C al final**, porque es **el único paso que redefine `change_vehicle_state`** y el de mayor radio.

**Regla para todos los pasos:**

- Sesión nueva.
- `supabase db reset` limpio, con la CLI instalada y en el árbol principal.
- `pnpm gen:types` y `pnpm gen:sql-snapshot`. El snapshot regenerado no cambia en una segunda corrida.
- `pnpm typecheck`, `pnpm run lint` y `pnpm build` en 0 errores y 0 warnings.
- `pnpm test` verde.
- Una entrada en `docs/DECISIONES.md` y el README de la feature.
- **Commit** y `git status` limpio en el mismo turno.
- `rbac-smoke --check` y `snapshot-freshness` se miden sobre un reset limpio, antes de cualquier e2e.

### Paso 1 — Llegadas reales (B)

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Incluye**         | Migración `…_llegadas_reales.sql`, en un solo `BEGIN … COMMIT`: dos columnas, el trigger de fechas, el catálogo (+2) y `_vehicle_field_is_set` (+2 ramas `vt.`), cada `CREATE OR REPLACE` con su `REVOKE`. En TS: `flow-fields.ts`, `vehicle-field-status.ts`, `vehicle-field-facts.ts`, la tarjeta y el modal de transporte con `lockHint`, y la validación espejo en la action. Tests: casos en `vehicle-field-status.test.ts`, un `sql-parity` nuevo (trigger, mensajes, `REVOKE`, ramas sobre `vt`) y el e2e `llegadas-reales.spec.ts` (pedir «Llegada a Chile» bloqueante → frena → cargarla en la tarjeta → pasa; orden inverso rechazado). |
| **No incluye**      | Chapería, vencimientos, backfill, la edición en grupo de llegadas, cambios al portal o a repuestos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Migración**       | Sí, una. **No** redefine `change_vehicle_state`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Modelo / effort** | Sonnet 5.5, effort high, sesión nueva.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Terminado si…**   | La regla común. Además: `vehicle-state-requirement-kind.sql-parity.test.ts` y `phase-permanence.sql-parity.test.ts` verdes **sin editarlos**. `rbac-smoke --check` idéntico, porque no hay tabla, política ni clave nueva. El e2e nuevo y la suite completa verdes en una sola corrida, sin reintentos.                                                                                                                                                                                                                                                                                                                                           |

### Paso 2 — Chapería: datos, tarjeta y pagos marcados (A, primera mitad)

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Incluye**         | Migración `…_chaperia.sql`: `vehicle_bodywork` con RLS de lectura, la `RESTRICTIVE` de papelera y sólo `SELECT`; `vehicle_payments.purpose`; la clave `logistics.bodywork.write` y su siembra; `set_vehicle_bodywork` (`PT409`, 42501, 22023 si no es taller, auditoría); `_vehicle_bodywork_truth` (interna); `vehicle_bodywork_status(ids)` (`DEFINER`, montos sólo a quien lee pagos, nombre y teléfono del taller); `vehicle_bodywork_shop_options()`. En TS: la tarjeta «Chapería», su modal, query y action; la casilla y el cambio de propósito en Pagos; la carátula de «Plata»; `PermissionKey` y `logistics-permissions.ts`. Papelera: `TRASH_FOREIGN_KEYS`, `TRASH_TABLES.usa`, `trash-children-probe`, `trash-readers.ts` (las nuevas `DEFINER` que leen vehículos) y `RESTRICTIVE_PUBLIC_EXCEPTIONS`. Tests: `sql-parity` de la tabla, la RPC y la definición de «pagado» (confirmado, `none`, borrado, moneda, las dos columnas, presupuesto 0/NULL), con una sonda en `gen:sql-snapshot`; una sección nueva de `verify:leaks` (montos por actor, `anon`); e2e `chaperia-tarjeta.spec.ts`. |
| **No incluye**      | El umbral, las claves de requisito y su permanencia. El teléfono editable desde la tarjeta. Una persona del taller. Cambios a Finanzas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Migración**       | Sí, una. No redefine `change_vehicle_state` ni el evaluador.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Modelo / effort** | Opus 5.5, effort high, sesión nueva.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Terminado si…**   | La regla común. Además: `rbac-smoke --check` regenerado, con las líneas nuevas (tabla, políticas y clave) explicadas en `docs/rbac/README.md`. `pnpm verify:demo` con `verify:leaks` en 0 FAIL. `trash-readers` y `trash-policies` verdes con las clasificaciones nuevas. El e2e nuevo y la suite completa verdes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

### Paso 3 — Chapería como requisito (A, segunda mitad)

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Incluye**         | Migración `…_chaperia_requisito.sql`: `flow_settings.bodywork_paid_threshold_pct` y `set_flow_bodywork_threshold`; `_vehicle_bodywork_fact` (`DEFINER`, `can_access_vehicle_logistics`); el catálogo (+3) y `_vehicle_field_is_set` (+3 ramas que delegan), **reescritos desde el cuerpo del paso 1**; `_vehicle_phase_kept` con la exclusión de `bodywork.threshold_paid`; los triggers de H2 sobre `vehicle_bodywork`; `vehicle_bodywork_status` con el umbral. En TS: el control del umbral en «Reglas»; la opción deshabilitada sin umbral; el chequeo de «Revisar»; los espejos (`flow-fields.ts`, `vehicle-field-status.ts` con `VehicleBodyworkFacts`, `vehicle-field-facts.ts` llamando al lector); `lockHint` en el modal de chapería. Tests: `sql-parity` (delegación, gate, exclusión, triggers, `PT409` del umbral, que `change_vehicle_state` **no** se redefinió, que `_vehicle_field_is_set` sigue `INVOKER` y del alias `v` sólo lee `id`); `phase-permanence` suma `vehicle_bodywork` a sus tablas vigiladas; la sonda de «fuera de regla» suma casos (umbral sin cumplir, devolución, presupuesto que sube); una sección de oráculo en `verify:leaks`; e2e `chaperia-requisito.spec.ts` (umbral 50 % → requisito bloqueante en una fase de prueba → frena → pago de chapería confirmado → pasa → devolución → «fuera de regla» sin moverse). |
| **No incluye**      | Vencimientos, Finanzas, un aviso al cruzar el umbral.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Migración**       | Sí, una. Depende de los pasos 1 y 2. No redefine `change_vehicle_state`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Modelo / effort** | Opus 5.5, effort high, sesión nueva.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Terminado si…**   | La regla común. Además: `rbac-smoke --check` idéntico (sin tabla, política ni clave nueva; si cambia, se explica). `verify:demo` en 0 FAIL. El e2e nuevo y la suite completa verdes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Paso 4 — Un documento vencido no cuenta (C, la regla)

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Incluye**         | Migración `…_documentos_vencidos.sql`: `vehicle_documents.expires_on` y su `CHECK`; **`change_vehicle_state` redefinida desde el cuerpo de S1, con una sola inserción** (la línea de C3); `_vehicle_doc_requirement_counts` y `_vehicle_doc_matching_count` con la misma línea; los cinco lectores SQL de §1.9; la auditoría de `expires_on`. En TS: `document-progress.ts`; la fecha opcional al subir, aprobar y corregir; los badges «Vence el / Vencido»; «Archivar el anterior» al aprobar una renovación. Tests: `vehicle-notes.sql-parity.test.ts` y `vehicle-transition-any.sql-parity.test.ts` pasan a nombrar esta migración como la última (S1 queda como la anterior); un test nuevo con la diferencia exacta contra S1 (una línea agregada, ninguna quitada), en el estilo de `ADDED_BY_S1`; `part-item-documents.sql-parity.test.ts` con la divergencia declarada; `phase-permanence` afirma que `expires_on` no está en el `WHEN`; la sonda de «fuera de regla» suma «documento vencido» (la RPC rechaza ⇔ el lector lo lista); casos en `document-progress.test.ts`; e2e `documentos-vencidos.spec.ts`. |
| **No incluye**      | La configuración por tipo, los avisos, «Pedir renovación», la fecha obligatoria al aprobar, repuestos, China, «Vencimiento AP».                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Migración**       | Sí, una. **Es la única que redefine `change_vehicle_state`.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Modelo / effort** | Opus 5.5, effort xhigh, sesión nueva. Es el paso con más copias textuales que mantener iguales.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Terminado si…**   | La regla común. Además: `pnpm verify:demo` corre los siete, incluidos `inbox`, `chain-scale` y `document-tasks`, que leen los lectores tocados; 0 FAIL y salida idéntica a la de antes del paso, porque ningún documento demo tiene fecha. `rbac-smoke --check` idéntico, incluida `state_transition`. El e2e nuevo y la suite completa verdes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Paso 5 — Qué vence, avisos y pedir la renovación (C, configuración)

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Incluye**         | Dos migraciones. **(a)** `…_notification_type_vencimientos.sql`: sólo `ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS` × 2. **(b)** `…_documentos_vencimiento_config.sql`: las tres columnas de `document_types` y `set_document_type_expiry`; el trigger de C5; `notify_document_expiry()` y su `cron.schedule`; `request_vehicle_document_renewal`. En TS: el catálogo con «Vence»; la fecha obligatoria y prellenada; «Renovar» y «Pedir renovación»; las etiquetas en `src/lib/utils.ts`. Tests: `sql-parity` de las RPC, del trigger y del job (etapas, destinatarios por clave y alcance, fase final, papelera, anti-spam); una sonda como `customs-tax-notice-probe.ts`; una sección de `verify:leaks` (quién recibe, `anon`); e2e `documentos-renovacion.spec.ts` (tipo «vence / pedir» → subir con fecha → pedir la renovación → el destinatario la ve → la nota está en la Bitácora). |
| **No incluye**      | Tareas de agenda, avisos a contactos externos, «Vencimiento AP», vencimiento en repuestos o China, avisos según las fases que vienen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Migración**       | Sí, dos: el enum va solo. No redefine `change_vehicle_state`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Modelo / effort** | Opus 5.5, effort high, sesión nueva.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Terminado si…**   | La regla común. Además: `migration-atomicity` verde con el archivo de enum; `verify:demo` en 0 FAIL; `rbac-smoke --check` idéntico; el job aparece en `cron.job` después del reset; el e2e nuevo y la suite completa verdes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Cada paso deja el sistema consistente:**

- Tras el 1, las llegadas se cargan y se pueden pedir.
- Tras el 2, la chapería se carga y se ve, pero todavía nada la pide.
- Tras el 3, se puede pedir.
- Tras el 4, un vencido no cuenta en ninguna parte (la RPC, los lectores y la pantalla), y la fecha es
  opcional en cualquier documento.
- Tras el 5, cada tipo dice si vence, y los avisos corren.

Ningún paso deja un requisito que la base evalúa y la pantalla no ofrece, ni al revés.

---

## 7. Orden de aplicación en producción

El dueño aplica las migraciones a mano, en este orden. Nunca `supabase db push`.

| #   | Migración                               | Depende de                                                                                                                                                                                                                                                                       | ¿Redefine `change_vehicle_state`?            |
| --- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 0   | `20261008100000_vehicle_notes.sql` (S1) | — (si no se aplicó: consulta 8 de §10)                                                                                                                                                                                                                                           | Sí (es la vigente)                           |
| 1   | `…_llegadas_reales.sql` (paso 1)        | Lo aplastado. Por orden de nombre, va después de S1                                                                                                                                                                                                                              | No                                           |
| 2   | `…_chaperia.sql` (paso 2)               | Lo aplastado                                                                                                                                                                                                                                                                     | No                                           |
| 3   | `…_chaperia_requisito.sql` (paso 3)     | **1 y 2.** Reescribe el catálogo y el evaluador con las ramas del paso 1, y lee `vehicle_bodywork`. Aplicada sin ellas, **falla al crear** si `check_function_bodies` está encendido (el default; el aplastado lo apaga en su cabecera, una migración a mano no), no en silencio | No                                           |
| 4   | `…_documentos_vencidos.sql` (paso 4)    | **0.** Redefine `change_vehicle_state` desde el cuerpo de S1, que escribe `vehicle_notes`                                                                                                                                                                                        | **Sí** — los tests de §1.9 pasan a nombrarla |
| 5a  | `…_notification_type_vencimientos.sql`  | —                                                                                                                                                                                                                                                                                | No                                           |
| 5b  | `…_documentos_vencimiento_config.sql`   | **4** (`expires_on`), **5a** (el enum) y **0** (`vehicle_notes`)                                                                                                                                                                                                                 | No                                           |

- Cada cabecera trae la consulta de **solo lectura** que conviene correr antes, como `20261007100000`. Por
  ejemplo, la 4 cuenta los documentos con fecha, que deberían ser 0. La 5b no programa avisos sobre nada,
  porque ningún tipo vence al aplicarla.
- **El job de la 5b se programa con `cron.schedule`** (es un upsert por nombre). La consulta 9 confirma qué
  hay en `cron.job` de producción antes y después.

---

## 8. Decisiones del dueño

Son **propuestas y quedan pendientes**. Cada una trae la recomendación y qué cambia si se elige la otra.

| Decisiones | Bloquean                      |
| ---------- | ----------------------------- |
| 1 a 3      | El paso 2                     |
| 4 y 5      | El paso 3                     |
| 6          | El paso 4                     |
| 7          | El paso 5                     |
| Ninguna    | El paso 1 (puede arrancar ya) |

1. **Qué pagos cuentan para el %.**
   - **Recomendación:** sólo los marcados «chapería», confirmados, sin ninguna devolución y vivos.
   - **Si se eligen «todos los del cliente»:** sin campo nuevo, pero una reserva o una cuota cruzan el
     umbral.
   - **Si se cuenta una devolución parcial neta:** difiere de la cobranza de Finanzas, y habría dos
     definiciones de «pagado».
2. **Moneda.**
   - **Recomendación:** el presupuesto lleva su moneda (USD o BOB), sólo cuentan los pagos en esa moneda y
     no hay conversión.
   - **Si se convierte con el tipo de cambio de la app:** el % se mueve solo cuando cambia el tipo, sin que
     nadie pague nada, y la regla de la fase pasa a depender de un ajuste global.
3. **¿La chapería se cobra aparte del precio de venta o va incluida?**
   - **Recomendación:** contestarlo antes del paso 2. Mientras tanto, Finanzas no se toca: los pagos de
     chapería siguen sumando a la cobranza del vehículo.
   - **Si va aparte:** `receivables.ts` tiene que excluir `purpose = 'bodywork'` del saldo del vehículo.
     Es un cambio chico, en el paso 2 o en uno aparte.
4. **Bajar del umbral después de iniciar** (por una devolución o porque sube el presupuesto).
   - **Recomendación:** el vehículo sigue en la fase y queda «fuera de regla». No se rechaza nada.
   - **Si se rechaza** (como «Tributos pagados», H8): triggers de sentencia sobre pagos y chapería. No se
     podría registrar una devolución ni subir el presupuesto sin sacar antes al vehículo de «Chaperio».
5. **Un umbral por flujo, o uno por fase.**
   - **Recomendación:** uno por flujo, en «Reglas».
   - **Si es por fase:** una columna en requisitos y la redefinición de `change_vehicle_state` y de cuatro
     funciones de H2/H3. El paso 3 pasa de «sin tocar la RPC» al tamaño del paso 4.
   - **Contestada el 2026-10-08: por fase.** El plan y lo que el código real agrega están en §12.
6. **Qué hace un documento vencido.**
   - **Recomendación:** frena como si faltara en las fases que lo piden de forma bloqueante, y avisa donde
     el requisito sólo avisa. «Bloqueante» significa lo mismo que hoy.
   - **Si se quiere un interruptor por tipo** «vencido sólo avisa»: una columna más y la cuenta lee el
     tipo, en tres funciones.
   - **Si se quiere que frene cualquier movimiento:** una rama nueva en la RPC, que frena por documentos que
     la fase destino no pide.
7. **A quién se le pide la renovación.**
   - **Recomendación:** a una persona del equipo que se elige al pedir (por defecto, quien registró el
     vehículo), con aviso en la campanita y nota en la Bitácora.
   - **Si se quiere una tarea de agenda:** `tasks` gana un vínculo con el vehículo, una función que crea
     tareas sin sesión, y pantalla. Es un paso más.
   - **Si se quiere avisar a un contacto externo** (despachante, cliente): no hay canal hoy. Fuera de
     alcance.

**Decidido por defecto, corregible** (no son preguntas):

| #   | Decisión                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Presupuesto 0 = «no lleva chapería»: cumple presupuesto y umbral. Vacío = no cumple.                                                                                     |
| D2  | Clave nueva `logistics.bodywork.write`, sembrada a quien hoy tiene `logistics.transport.write` (dueño y admin).                                                          |
| D3  | «Llegada al chapista» vive en `vehicle_transport` y se edita en «Transporte».                                                                                            |
| D4  | Las llegadas reales rechazan, en la base, una fecha futura y el orden inverso (salida ≤ Chile ≤ chapista).                                                               |
| D5  | No hay backfill de «Llegada a Chile» desde el historial de «Puerto de Chile».                                                                                            |
| D6  | El chapista es la empresa de Contactos, sin persona. El teléfono se lee de Contactos y no se copia.                                                                      |
| D7  | «Vencimiento AP» queda aparte (§4.6).                                                                                                                                    |
| D8  | Avisos de vencimiento: tres por vehículo y destinatario (entra en la ventana, el día que vence, el día siguiente), no diarios. Sólo para vehículos en una fase no final. |
| D9  | Un documento vence al terminar el día D en hora de La Paz.                                                                                                               |
| D10 | Para aprobar un documento de un tipo que vence hace falta la fecha. Los aprobados sin fecha anteriores al cambio siguen contando.                                        |
| D11 | El motivo de rechazo no dice «(vencido)»; lo dice la pantalla.                                                                                                           |
| D12 | Corregir un vencimiento no dispara H2: deja al vehículo «fuera de regla», como un rechazo en la revisión.                                                                |

---

## 9. Riesgos y lo que NO se hace

**Riesgos:**

- **El paso 4 cambia el texto de una función que pasa por media docena de tests.** La mitigación es la de
  S1: una sola inserción, un test con la diferencia exacta, y el gemelo de repuestos con la divergencia
  declarada, no borrada.
- **Los cinco lectores SQL del paso 4** son funciones grandes con sus propias pruebas en `verify:demo`. Si
  uno queda sin la línea, la Bandeja o la Cadena mienten. Mitigación: la sonda de «fuera de regla» y un
  `sql-parity` que busca la condición en los cinco.
- **El umbral depende de que el dueño marque los pagos.** Un pago de chapería cargado sin la casilla no
  cuenta, y la fase frena. La pantalla del pago lo pregunta y la tarjeta muestra lo que cuenta.
- **El job de avisos puede no correr**, como ya pasó. Lo que frena no depende de él (C1, alternativa c).
  Sólo los avisos dependen del job.
- **La renovación anticipada con `max_files = 1`** frena hasta archivar el anterior. La pantalla lo ofrece,
  pero si alguien lo saltea, el mensaje es «hay 2, máx. 1».

**Lo que NO se hace, a propósito:**

- Vencimiento en documentos de repuestos o China. Aviso de «Vencimiento AP».
- Avisos a contactos externos (WhatsApp, correo). Tareas de agenda vinculadas a vehículos.
- Lo que se le paga al chapista. Sería un gasto (`vehicle_expenses`) con su categoría; no se modela acá.
- Cambios a Finanzas, salvo que la decisión 3 lo pida.
- Arreglar que el admin ve «Registrar pago» y el alta le falla (RLS sólo dueño). Es un defecto que ya
  existía. (Hecho después de la serie: `20261008180000_pagos_admin.sql`, 2026-10-08.)
- Programar `notify_stalled_logistics_vehicles`, que no está en el cron aplastado.
- Llegadas en la edición en grupo. Usar «Llegada a Chile» para repuestos o para el portal. Mostrar
  vencimientos en el portal del cliente.
- `PT409` en el `upsert` de la tarjeta «Transporte» (hoy gana la última escritura). Las dos llegadas
  heredan esa conducta. Cambiarla es otro paso.
- Una persona dentro del taller (`contact_people`). Un teléfono obligatorio del chapista.
- Avisos según las fases que vienen: el aviso no adivina a qué fase va el vehículo.

---

## 10. Datos que necesito de producción

Son consultas de solo lectura, para que el dueño las corra. Ninguna escribe.

1. **Fases, orden y marcas** (¿hay fase de llegada para repuestos? ¿dónde están las tres fases nuevas?):
   ```sql
   select id, name, sort_order, is_initial, is_final, is_active, counts_as_parts_arrival, stale_after_days
     from public.vehicle_states order by sort_order;
   ```
2. **Transiciones** (¿«Chaperio» sigue saliendo a «Grua EEUU»? ¿cómo se llega a «Aduana Chile»?):
   ```sql
   select f.name as desde, t.name as hacia
     from public.vehicle_state_transitions tr
     join public.vehicle_states f on f.id = tr.from_state_id
     join public.vehicle_states t on t.id = tr.to_state_id
    order by f.sort_order, t.sort_order;
   ```
3. **Los 9 requisitos, con qué piden:**
   ```sql
   select s.name as fase, r.kind, coalesce(dt.name, r.field_key, ps.name) as pide,
          r.is_blocking, r.min_files, r.max_files
     from public.vehicle_state_requirements r
     join public.vehicle_states s on s.id = r.state_id
     left join public.document_types dt on dt.id = r.document_type_id
     left join public.part_states ps on ps.id = r.wait_part_state_id
    order by s.sort_order, r.kind;
   ```
4. **Los 2 pagos** (¿alguno es de chapería?):
   ```sql
   select p.id, v.lot, p.concept, p.amount_usd, p.amount_bob, p.is_confirmed, p.refund_status,
          p.deleted_at is not null as borrado, s.name as fase
     from public.vehicle_payments p
     join public.vehicles v on v.id = p.vehicle_id
     left join public.vehicle_states s on s.id = v.current_state_id;
   ```
5. **Documentos vivos por tipo y estado** (cuántos quedarían «sin vencimiento cargado» si un tipo pasa a
   vencer):
   ```sql
   select dt.name, d.status, count(*) as n,
          count(*) filter (where d.issued_at is not null) as con_emision
     from public.vehicle_documents d
     join public.document_types dt on dt.id = d.document_type_id
    where d.deleted_at is null
    group by dt.name, d.status order by dt.name, d.status;
   ```
6. **Talleres y teléfonos:**
   ```sql
   select c.name, c.phone,
          (select count(*) from public.contact_people p where p.company_id = c.id) as personas
     from public.contact_companies c
     join public.contact_company_categories cc on cc.company_id = c.id
     join public.contact_categories k on k.id = cc.category_id
    where k.purpose_key = 'taller'
    order by c.name;
   ```
7. **Las 5 filas de transporte:**
   ```sql
   select v.lot, s.name as fase, t.departed_at, t.eta,
          t.destination_port_id is not null as con_destino
     from public.vehicle_transport t
     join public.vehicles v on v.id = t.vehicle_id
     left join public.vehicle_states s on s.id = v.current_state_id;
   ```
8. **¿S1 está aplicada?**
   ```sql
   select to_regclass('public.vehicle_notes') is not null as s1_aplicada;
   ```
9. **Jobs de `pg_cron`:**
   ```sql
   select jobname, schedule, active from cron.job order by jobname;
   ```
10. **Las 887 notificaciones por tipo** (volumen, para calibrar la frecuencia de los avisos):
    ```sql
    select type, count(*) from public.notifications group by type order by 2 desc;
    ```
11. **Puertos** (¿los de destino están en Chile, Arica o Iquique?):
    ```sql
    select name, code, country, city, is_available from public.ports order by country, name;
    ```
12. **Claves de logística y flujos por rol** (para confirmar que sólo dueño y admin las tienen):
    ```sql
    select r.key as rol, rp.permission_key
      from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where rp.permission_key like 'logistics.%' or rp.permission_key like 'flows.%'
     order by 1, 2;
    ```

---

## 11. Lo que el pedido choca con el código

Está dicho acá, no resuelto en silencio:

1. **«La llegada al puerto ya está».** En el código es un mecanismo, no un dato: la fase marcada con
   `counts_as_parts_arrival` más la primera entrada del historial. En la foto de producción del 2026-10-07
   **ninguna fase está marcada**, así que hoy esa fecha probablemente no existe (`unconfigured`). Y aunque
   existiera, es la fecha del clic, no la del hecho.
2. **«El % se calcula de los pagos del cliente».** `vehicle_payments` no sabe qué pago es de chapería
   (`concept` es texto libre) ni tiene una moneda única (dos columnas de monto, sin tipo de cambio). Hace
   falta un campo nuevo (A2). Además, **sólo el rol dueño escribe pagos**: el admin no puede mover el %.
3. **«Chaperío iniciado».** No existe esa fase ni esa marca: existe «Chaperio». El diseño toma «entrar a
   «Chaperio»» como «iniciado». Si el dueño quiere una fase aparte, se crea en `/configuracion/flujos`, sin
   código. La fecha de inicio es la primera entrada del historial a esa fase.
4. **La espera de «Chaperio» a COMPRANDO no frena nunca** (§5). Probablemente no es lo que se quiso.
5. **«Chaperio» sale sólo a «Grua EEUU»** en la foto del 2026-10-07 (§5).
6. **«Aduana Chile», «Traslado Chile-Bolivia» y «Vehiculos puestos en Bolivia» no están en el repo.** El seed
   ya no refleja producción. Los tests no pueden nombrarlas.
7. **«Alertas bloqueantes».** Una notificación no puede frenar. Lo que frena es el requisito de la fase
   destino. El diseño lleva «bloqueante» a ese interruptor (C2).
8. **«Pedir la renovación (avisarle a alguien)».** Las tareas no se vinculan a vehículos, la base no crea
   tareas sola y no hay canal externo. El diseño lo resuelve con una notificación y una nota en la Bitácora
   (decisión 7).
9. **«Reemplazar» un documento deja vivo el aprobado anterior.** Con «un archivo» (`max_files = 1`), una
   renovación anticipada frena con «hay 2, máx. 1» hasta archivar el viejo. Esto ya pasa hoy con
   cualquier reemplazo; el vencimiento lo vuelve frecuente (§4.5).
10. **«Se configura en `/configuracion/flujos`» qué documentos vencen.** Sí, pero en el «Catálogo de
    documentos», que pide `logistics.catalog.write`, no `logistics.state_config.write`. Quien configura
    fases sin esa clave ve el catálogo y no lo edita. Hoy son las mismas personas (dueño y admin).
11. **S1 todavía no está aplicada en producción** (DECISIONES, 2026-10-08), y los pasos 4 y 5 dependen de
    ella.

---

## 12. Revisión 2026-10-08: umbral por requisito

> **El dueño decidió (2026-10-08) que el umbral de «chapería pagada» sea POR FASE** (decisión 5 de §8,
> contestada al revés de la recomendación): cada fase que lo pida lleva su propio %, por ejemplo 50 % para
> entrar a «Chaperio» y 100 % para otra. Es la alternativa (b) de §2.1 A3. `flow_settings.bodywork_paid_threshold_pct`
> se descarta. El paso 3 se parte en dos: **3a** (esta sección) hace sólo la plomería para que un requisito
> de dato lleve un número, sin cambiar el comportamiento de nada; **3b** agrega las claves de chapería, el
> control del % en `/configuracion/flujos`, la exclusión de permanencia y «Revisar».
>
> **Estado: 3a construido el 2026-10-08** en `supabase/migrations/20261008130000_umbral_por_requisito.sql`
> (sólo local: producción la aplica el dueño a mano). Antes de escribir código se frenó por lo de §12.3 (la
> regla del pedido: «si el plan toca más funciones que las que lista el diseño, parás»), y el dueño eligió
> las tres recomendaciones de §12.5. Lo que salió al implementar está en §12.6.

### 12.1 El plan

| Pieza                        | Qué                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Columna                      | `vehicle_state_requirements.threshold_pct numeric(5,2)`, NULL. Dos `CHECK`: `threshold_pct IS NULL OR (threshold_pct > 0 AND threshold_pct <= 100)` y `threshold_pct IS NULL OR kind = 'field'`. En producción nace NULL en todas las filas: sin backfill.                                                                                                                                                                                                                              |
| Qué clave toma umbral        | Una función fija nueva, `_vehicle_state_requirement_threshold_fields()` (`RETURNS TABLE(field_key text)`), al lado del catálogo. **En 3a no devuelve ninguna clave**; 3b le suma `bodywork.threshold_paid`.                                                                                                                                                                                                                                                                             |
| Trigger de forma             | `enforce_vehicle_state_requirement_shape` gana dos rechazos (23514) para `kind = 'field'`: umbral en una clave que no lo toma, y una clave que lo toma sin umbral. Lo demás (umbral fuera de rango, umbral en un documento o una espera) lo rechazan los `CHECK`.                                                                                                                                                                                                                       |
| Evaluador                    | `_vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL)`: `DROP` de la firma vieja y `CREATE` de la nueva en el mismo archivo, sigue `SECURITY INVOKER`, mismo `CASE` (el cuerpo vigente es el del paso 1, `20261008110000_llegadas_reales.sql:131`, no el del aplastado). Una clave que no usa el umbral lo ignora. ACL: la de hoy (`authenticated` y `service_role`, nunca `anon`).                                                             |
| Las que tienen la fila       | `change_vehicle_state` (desde el cuerpo de S1), `_vehicle_phase_kept`, `_vehicle_out_of_rule_missing`, `logistics_chain_summary` y `logistics_inbox_facts`: **una línea cada una**, la llamada al evaluador gana `, req.threshold_pct` (o `, r.threshold_pct`).                                                                                                                                                                                                                         |
| Las que evalúan un candidato | `_vehicle_requirement_unmet` y `vehicle_requirement_impact` ganan `p_threshold_pct numeric DEFAULT NULL` al final (`DROP` + `CREATE`, la firma cambia) y lo pasan al evaluador.                                                                                                                                                                                                                                                                                                         |
| El alta                      | `add_state_requirement` gana `p_threshold_pct numeric DEFAULT NULL` al final, con los mensajes legibles de siempre antes del `CHECK` crudo. Sus gemelas de Repuestos y China ganan el mismo parámetro y rechazan uno no nulo (22023): §12.5 (b1).                                                                                                                                                                                                                                       |
| Edición                      | No hay RPC que edite un requisito de dato (`set_state_requirement_shape` rechaza `kind = 'field'` con 22023): no se inventa una.                                                                                                                                                                                                                                                                                                                                                        |
| Sonda «mismo comportamiento» | Una sonda nueva que corre **igual antes y después** (sólo usa llamadas válidas con las dos firmas): cada transición del seed (y la entrada inicial) con un vehículo vacío y uno completo, cada clave del catálogo como dato bloqueante, H2, «fuera de regla», «cuántos quedarían», la vista previa, la Bandeja y la Cadena. Se captura **antes** de la migración como golden (`*.pre.json`, el precedente es `trash-parts.pre-b11.json`) y después tiene que dar lo mismo, byte a byte. |
| Sonda «el umbral llega»      | Dentro de su `ROLLBACK`, suma al catálogo una clave de prueba que toma umbral (`sonda.umbral`) y le inyecta al evaluador real una rama que depende de `p_threshold`. Mide que el valor de la fila (o del candidato) llega desde cada función (la RPC, la vista previa, H2, H3, el «cuántos quedarían», la Bandeja y la Cadena), y los rechazos del `CHECK`, del trigger y de las tres altas.                                                                                            |

### 12.2 Cómo viaja el parámetro: tres formas

| Forma                                                                                                | Costo                                                                                                                                                                                                                           | Por qué sí / por qué no                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(A) Tercer argumento del evaluador, `p_threshold numeric DEFAULT NULL`** — elegida                 | `DROP` + `CREATE` del evaluador. Las tres que tienen la fila cambian **un token**; las dos de candidato, la firma. Las llamadas de dos argumentos (scripts, sondas, los dos lectores de §12.3) siguen andando por el `DEFAULT`. | **Un solo evaluador**: lo que significa una clave con umbral vive entero en `_vehicle_field_is_set`, como pidió el dueño para H2/H3 («mismo evaluador, no una copia»). Es la más chica que no parte la regla.                                                          |
| (B) Un predicado aparte, `_vehicle_field_threshold_met(v, key, pct)`, en conjunción con el evaluador | El evaluador no se toca. Cada lugar que evalúa un dato suma `and _vehicle_field_threshold_met(…)`.                                                                                                                              | Deja verdes, sin editarlos, los cuatro tests que fijan la llamada literal (§12.3, punto 3), **pero los vacía**: siguen diciendo «llama al evaluador una vez» mientras la decisión queda partida en dos funciones que cada lugar tiene que recordar juntar. Descartada. |
| (C) El id del requisito en vez del umbral (`p_requirement_id`), y el evaluador lee la fila           | Igual que (A) en firmas.                                                                                                                                                                                                        | Un candidato (el «cuántos quedarían» del alta) no tiene id. Y el evaluador `INVOKER` pasaría a leer `vehicle_state_requirements`. Descartada.                                                                                                                          |

**Dónde se declara qué clave toma umbral:** una función aparte (elegida) o una tercera columna del catálogo.
La columna obliga a `DROP` + `CREATE` del catálogo (cambia su `RETURNS TABLE`), que lo leen el trigger, el
alta, el `set_state_requirement_blocking`, la RPC, H2, H3 y la Bandeja, y rompe la forma de pares que fija
`vehicle-state-requirement-kind.sql-parity.test.ts`. La función aparte es aditiva y deja el catálogo intacto.

### 12.3 Lo que el código real tiene y el diseño no

Verificado contra el código vigente (`143730b9`). Las líneas que cita el diseño están donde dice
(S1:239-458 y :385; `esquema.sql:2703`, `:2852`, `:2943`, `:3946`, `:10464`, `:15937`, `:26175`, `:33140`),
y ninguna migración posterior a S1 redefine `change_vehicle_state` (el paso 1 y el paso 2 sólo la nombran
en comentarios).

1. **`_vehicle_field_is_set` tiene seis llamadores en SQL, no cuatro.** Los del diseño (la RPC, H2, y las
   dos internas de H3) y además **`logistics_chain_summary`** (`esquema.sql:12269`) y
   **`logistics_inbox_facts`** (`:12937`), los dos `LANGUAGE sql` `INVOKER`, que cuentan «bloqueado» para la
   Cadena y la Bandeja. Con el `DEFAULT NULL` quedan **byte a byte iguales** y dan lo mismo mientras
   ninguna clave tome umbral. Pero en cuanto 3b sume `bodywork.threshold_paid`, evaluarían con umbral NULL
   («no cumple») y dirían «bloqueado» de un vehículo que la RPC deja pasar. Fuera de las migraciones lo
   llaman, con dos argumentos, `scripts/rbac-smoke.sql:686`, `scripts/leak-guardrails-smoke.sql` (F6) y
   `test/sql-parity/llegadas-reales-probe.ts`: siguen andando por el `DEFAULT`. No hay dependencias en
   `pg_depend` ni cuerpos `BEGIN ATOMIC`: el `DROP` no arrastra nada.
2. **Tres tests, no dos, nombran «la última migración que redefine `change_vehicle_state`»**: además de
   `vehicle-notes.sql-parity.test.ts` y `vehicle-transition-any.sql-parity.test.ts`,
   `llegadas-reales.sql-parity.test.ts:267-275`.
3. **Cuatro de los siete tests de copias textuales fijan la llamada literal al evaluador**, con el
   paréntesis cerrado. Con cualquier forma que lleve el umbral al evaluador (A o C) cambian **un token**
   (agregar `, req.threshold_pct` o `, p_threshold_pct` a la cadena esperada); la copia del CTE `doc_reqs`
   que fijan no se toca:
   - `vehicle-state-requirement-evaluation.sql-parity.test.ts:68` (la RPC);
   - `part-item-state-twins.sql-parity.test.ts:179` (la RPC);
   - `phase-permanence.sql-parity.test.ts:113-115` (`_vehicle_phase_kept`);
   - `phase-out-of-rule.sql-parity.test.ts:171-173` y `:193-195` (las dos internas de H3).

   `part-item-documents`, `vehicle-transition-roles` y `flow-waits-evaluation` pasan sin tocarse.

4. **`add_state_requirement` es gemela exacta de `add_part_state_requirement` y
   `add_china_unit_state_requirement`**: `flow-config-twins.sql-parity.test.ts:40-50` y
   `china-flow-config.sql-parity.test.ts:59, 87-91` exigen las tres firmas iguales («la pantalla no adapta
   nada»), y `vehicle-state-requirement-ui.sql-parity.test.ts:29-35` fija los 9 parámetros. Sumarle el umbral
   sólo a la de USA rompe la regla de las gemelas; sumárselo a las tres toca dos funciones de otros flujos.
5. **TypeScript:** `VehicleStateRequirement` es el tipo generado, así que gana `threshold_pct` y cuatro
   archivos de test con fixtures `satisfies VehicleStateRequirement` necesitan `threshold_pct: null`
   (`flujos-screen-esperas.test.tsx`, `flujos-screen-fuera-de-regla.test.tsx`,
   `state-requirements-section.test.tsx`, `flow-model.test.ts`). `FlowRequirementRow` (la fila común a los
   tres flujos) lo declara opcional, como las columnas de espera: así los conversores de China y Repuestos
   no cambian. `previewRequirementImpact` manda los mismos argumentos a las tres RPC de impacto: el umbral
   va sólo a la de USA.

### 12.4 Funciones y tests que cambian (lo que se hizo)

- **Funciones:** la columna y sus `CHECK`; `_vehicle_state_requirement_threshold_fields` (nueva);
  `enforce_vehicle_state_requirement_shape`; `_vehicle_field_is_set`; `change_vehicle_state`;
  `_vehicle_phase_kept`; `_vehicle_out_of_rule_missing`; `_vehicle_requirement_unmet`;
  `vehicle_requirement_impact`; `add_state_requirement`; **y, según §12.5:** `logistics_chain_summary` y
  `logistics_inbox_facts` (un token cada una), `add_part_state_requirement` y
  `add_china_unit_state_requirement` (el parámetro, siempre NULL en esos flujos).
- **Tests que se editan:** los tres de «la última migración» (§12.3, 2); los cuatro de la llamada literal
  (§12.3, 3), un token cada uno; `vehicle-state-requirement-ui.sql-parity.test.ts` (9 → 10 parámetros); los
  dos de cuerpos que declaran una redefinición posterior con su `redefinedBy` (§12.6, 1); y las cuatro
  fixtures de TS (§12.3, 5).
- **Tests nuevos:** la diferencia exacta de cada función redefinida contra su cuerpo anterior (estilo
  `ADDED_BY_S1`: una línea cambiada por función, ninguna quitada); las dos sondas de §12.1; y una red que
  falla si `_vehicle_state_requirement_threshold_fields()` devuelve una clave mientras algún llamador del
  evaluador con una fila de requisito no le pasa el umbral.

### 12.5 Lo que decidió el dueño (2026-10-08): las tres recomendaciones

**(a) Los cuatro tests que fijan la llamada literal al evaluador.** Recomendación: aceptar la edición de un
token en cada uno (forma A). La única forma de no tocarlos es (B), que los deja verdes pero sin sentido.
**Elegida: editarlos.**

**(b) El alta (`add_state_requirement`) y sus gemelas.**

| Opción                                                                                                          | Toca                                                                                          | Tests                                                                                                              |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **(b1) Las tres gemelas ganan `p_threshold_pct`**; Repuestos y China rechazan uno no nulo (22023) — recomendada | +2 funciones en producción (`add_part_state_requirement`, `add_china_unit_state_requirement`) | Las gemelas siguen verdes sin tocarse. Se edita sólo el de los 9 parámetros                                        |
| (b2) Sólo la de USA gana el parámetro                                                                           | Nada más                                                                                      | Se editan los dos de gemelas (declarar la divergencia) y el de los 9                                               |
| (b3) El alta no cambia en 3a; 3b decide                                                                         | Nada más                                                                                      | Ninguno. En 3a un umbral sólo se escribe por la API directa (la política «gestionar»), con el `CHECK` y el trigger |

**Elegida: (b1).**

**(c) La Cadena y la Bandeja** (`logistics_chain_summary`, `logistics_inbox_facts`).

| Opción                                                                                        | Costo                                                                                                 |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **(c1) Redefinirlas en 3a**, un token cada una (`r.field_key, r.threshold_pct`) — recomendada | +2 funciones `INVOKER` en producción. La plomería queda completa: 3b ya no toca nada vecino de la RPC |
| (c2) No tocarlas en 3a                                                                        | Una red que falla en 3b si suma una clave con umbral sin redefinirlas. 3b carga con las dos           |

**Elegida: (c1).**

### 12.6 Lo que salió al implementar

1. **Dos tests de cuerpos más declaran la redefinición**, con el mecanismo que ya tienen para eso
   (`redefinedBy`): `flow-waits-bodies.test.ts` fija que E1 es la última definición del trigger de forma, y
   `china-documents-bodies.test.ts` que C5 es la última del alta de China. Las dos siguen midiendo lo de
   antes; lo que esta migración les agrega lo fija `umbral-por-requisito.sql-parity.test.ts`. Por eso la
   cabecera del alta de China va entre comillas y con `OR REPLACE` después del `DROP`, como la escribió C5:
   así el test de su historial ve esta redefinición en vez de no enterarse.
2. **`FlujosData.requirements` y `buildDocumentTypeCatalog` reciben `FlowRequirementRow`**, no
   `VehicleStateRequirement`: llevan los requisitos de los tres flujos, y sólo USA tiene `threshold_pct`.
3. **Un `DO` al principio aborta la migración** si falta S1, llegadas o chapería. `change_vehicle_state` es
   plpgsql: sin S1, el `CREATE OR REPLACE` pasaría igual y cada cambio de fase con nota fallaría recién al
   ejecutarse.
4. **La auditoría del alta suma `threshold_pct` sólo si lo hay.** La bitácora muestra todas las claves de
   `new_data` (`audit-detail-drawer.tsx`): sumarla en NULL a todo requisito nuevo cambiaba lo que se ve.
5. **El golden de la sonda depende del seed** (`03_flujos.sql`, la foto de producción). Si el seed cambia,
   se vuelve a capturar corriendo la sonda sobre una base sin esta migración; no se edita a mano.

### 12.7 Paso 3b: lo que se resolvió (chapería como requisito)

> **Construido el 2026-10-08** en `supabase/migrations/20261008140000_chaperia_requisito.sql` (sólo local;
> producción la aplica el dueño a mano, con los `SELECT` de la cabecera antes y después). Donde §2.1 A3,
> §2.3 y §6 dicen «el umbral del flujo», vale «el umbral del requisito de esa fase»: no hay
> `flow_settings.bodywork_paid_threshold_pct` ni `set_flow_bodywork_threshold`.

**Lo que entró, tal como lo pide §2.2:** las tres claves en el catálogo (16 en total), la lista de claves
con umbral con `bodywork.threshold_paid`, `_vehicle_bodywork_fact` (DEFINER, gate
`can_access_vehicle_logistics`, vehículo vivo, «pagado» de `_vehicle_bodywork_truth`, comparación
`pagado × 100 ≥ presupuesto × umbral` sin redondeo), las tres ramas del evaluador (sigue `INVOKER` y del
alias `v` sólo lee `id`), la exclusión de `bodywork.threshold_paid` en `_vehicle_phase_kept` y los dos
triggers genéricos de H2 sobre `vehicle_bodywork`. **`change_vehicle_state` no se redefinió**: el mensaje
conserva «Chapería pagada (umbral)» sin cifras.

**La forma de los umbrales en `vehicle_bodywork_status`.** La columna `meets_threshold boolean` (un
placeholder NULL desde el paso 2) se reemplaza por **una** columna `thresholds jsonb` (DROP + CREATE: cambia
el `RETURNS TABLE`):

```
[{ state_id, state_name, is_current, is_blocking, threshold_pct, meets }]
```

- Entran los requisitos `bodywork.threshold_paid` de la fase **actual** y de las fases **activas a las que
  puede pasar** (sus transiciones; sin fase, las iniciales). La actual va primero; después, por
  `sort_order`. Ninguna fase lo pide: `[]`.
- `meets` sale de `_vehicle_bodywork_fact`: el mismo bit que da la RPC de cambio de fase.
- `threshold_pct` llega **sólo a quien lee los montos**; a los demás, NULL (sólo el bit).
- Es la forma más chica: una columna, sin una función por fase ni una fila por umbral. La regla de quién
  lee los montos, que el paso 2 tenía escrita adentro de la tarjeta, pasó a una función interna
  (`_vehicle_bodywork_amounts_visible`) porque ahora también la usa el hecho.

**Cambiar el % de un requisito: las dos alternativas.**

| Alternativa                                                                                              | Costo                                                                                                                                                                                                                                                                                                                              | Por qué sí / por qué no                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **(a) RPC `set_state_requirement_threshold(p_id, p_threshold_pct, p_expected_threshold_pct)`** — elegida | Una función (DEFINER) y un control («Cambiar %» en la tarjeta del requisito). 42501 sin `logistics.state_config.write`, 22023 si no lleva umbral, 23502/23514 con los mensajes del alta, `PT409` si el % esperado ya no es el de la fila, idempotente, auditada como `state_requirement_updated` con el % de antes y el de después | La tabla **no tiene `updated_at`**: el control de concurrencia compara el **valor** esperado, como ya hace `p_expected_state_id`. Sumar la columna habría sido tocar la tabla por un control. Subir el % de uno que bloquea pide antes el «cuántos quedarían» con el % nuevo (`vehicle_requirement_impact`, ya con el umbral desde el 3a) y confirma sólo si alguien quedaría afuera, como «Editar formatos» |
| (b) Borrar y volver a crear                                                                              | Nada en la base                                                                                                                                                                                                                                                                                                                    | Pierde el «bloquea» (el alta nace «sólo avisa»): entre las dos acciones la fase deja pasar a cualquiera. La auditoría dice «se quitó» y «se agregó» en vez de «cambió de 50 a 60»                                                                                                                                                                                                                            |

La RPC quedó en una función y un control; es sólo de USA (ninguna clave de Repuestos ni de China toma
umbral), así que no es gemela de nadie y `flow-config-twins` no la lista.

**«Revisar».** El chequeo de §2.3 («la fase pide la clave y el flujo no tiene umbral») ya no aplica: el
trigger de forma del 3a exige el % al crear. Se evaluó «la fase pide `bodywork.threshold_paid` y ninguna
fase anterior pide `bodywork.budget`» y **no se agregó**: el presupuesto se carga en la tarjeta sin que
ninguna fase lo pida, así que el vehículo sí puede cumplirlo. No se encontró un chequeo con valor real.

**Lo que salió al implementar.**

1. **Un oráculo del % pagado que §2.2 no nombraba.** `_vehicle_bodywork_fact` tiene que ser ejecutable por
   `authenticated` (la Cadena y la Bandeja llaman al evaluador como `INVOKER`), y recibe el umbral como
   argumento. Quien ve la logística del vehículo pero no sus pagos podía preguntar 1 %, 2 %, … y deducir el
   % pagado (también por el «cuántos quedarían» con un candidato arbitrario). Se cierra adentro del hecho:
   con un umbral que **ningún requisito tiene configurado**, el bit sólo se le contesta a quien lee los
   montos; a los demás, `false`. Los umbrales configurados (los que ya ve cualquiera en la tarjeta) dan el
   bit de siempre. Lo mide la sección F45 de `verify:leaks`, probada contra una mutación (sin el gate y sin
   este chequeo: 5 FAIL; revertida: 0).
2. **El hecho también filtra la papelera** (`vehicles.deleted_at`), aunque quien lo llama ya lo haga: es
   DEFINER y nombra `vehicle_bodywork`, así que `trash-readers` lo exige.
3. **El lector de los espejos de TS es aparte de la tarjeta:** `vehicle_bodywork_facts(ids)` devuelve
   `has_budget`, `has_shop` y `threshold_met = {"50.00": true, …}` por cada umbral configurado. El
   predicado de `getVehicleFieldFacts` recibe el umbral de la fila (`VehicleFieldPredicate`), y los cinco
   lectores que arman requisitos de dato (`transition-context`, `bulk-transition`, `admin-operations`,
   `vehicle-logistics`, `vehicle-logistics-reference`) piden `threshold_pct` y lo pasan.
4. **«Mismo comportamiento»** no tiene golden nuevo: la mitad «mismo comportamiento» de
   `umbral-por-requisito-probe.ts` recorre sólo las claves que existían antes (las `bodywork.*` no estaban
   en el golden del 3a) y sigue dando byte a byte `umbral-por-requisito.pre.json`. La conducta de las
   claves nuevas la mide `chaperia-requisito-probe.ts`.
5. **Los casos de «fuera de regla»** (devolución, presupuesto que sube, cambio del dólar, pago desmarcado)
   viven en `chaperia-requisito-probe.ts`, que lee `vehicle_out_of_rule` y la RPC real. La sonda H3
   genérica (`phase-out-of-rule-probe.ts`) es una máquina de casos para los tres flujos con naviera y
   contenedor; meterle la chapería la deformaba.

## 13. Revisión 2026-10-08: documento vencido

> **El dueño decidió (2026-10-08, D6): un documento vencido cuenta como si faltara.** «Bloqueante» es el
> interruptor de siempre de cada requisito: si el de la fase destino bloquea, el vencido frena; si sólo
> avisa, avisa. Un documento que vence con el vehículo ya dentro de una fase que lo pide no mueve a nadie
> ni rechaza nada: el vehículo queda «fuera de regla» (H3), que usa la misma cuenta. Son la alternativa
> (a) de C1 y la (a) de C2 (§4.1); (b) y (c) de C2 quedan descartadas. Por defecto (§8): vence al
> terminar el día D en hora de La Paz (D9), el motivo de rechazo no dice «(vencido)» (D11) y corregir un
> vencimiento no dispara H2 (D12).
>
> **Paso 4 = la regla.** La columna, la línea en la cuenta, los lectores, el espejo TS, la auditoría y la
> pantalla mínima (cargar, mostrar y corregir la fecha). La fecha es **opcional en cualquier documento**:
> en este paso no existe «tipo que vence». Qué tipo vence, los avisos, «Pedir renovación» y la fecha
> obligatoria al aprobar son el paso 5.
>
> **Estado: construido el 2026-10-08** en `supabase/migrations/20261008150000_documentos_vencidos.sql`
> (sólo local; producción la aplica el dueño a mano, con los `SELECT` de la cabecera antes y después).
> La lista de §13.2 se escribió antes de codear y es la final: no apareció ninguna copia más.

### 13.1 La línea

```sql
and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
```

Idéntica (recortada) en cada copia que cambia. Sin `current_date`: es UTC y a las 20:00 de Bolivia ya es el
día siguiente. Sin comentario adentro de la cuenta: `phase-permanence` compara el bloque del `count(` al
`group by` sin quitar comentarios, y el diff contra el cuerpo anterior tiene que ser esa línea y nada más.

### 13.2 Todas las copias de la cuenta, y qué se decidió de cada una

Buscadas en el catálogo de la base local (todas las funciones y vistas que nombran `vehicle_documents`,
en `public` y en `web`), en `src/` y en `scripts/`. Cuerpos vigentes verificados: `change_vehicle_state`,
`logistics_chain_summary` y `logistics_inbox_facts` son los de `20261008130000_umbral_por_requisito.sql`
(3a); el 3b (`20261008140000`) **no** los redefine (sólo los nombra en comentarios). Las demás son las del
aplastado.

**SQL — la cuenta de aprobados vivos. Cambian (la línea, nada más):**

| #   | Función                                            | Dónde (cuerpo vigente)    | Qué es                                                                                  |
| --- | -------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| 1   | `change_vehicle_state`, CTE `doc_reqs`             | `20261008130000:306-322`  | La regla                                                                                |
| 2   | `_vehicle_doc_requirement_counts`                  | `esquema.sql:2627-2647`   | H2 (`_vehicle_phase_kept`, `_vehicle_phase_keep_check`)                                 |
| 3   | `_vehicle_doc_matching_count`                      | `esquema.sql:2598-2611`   | H3 (`_vehicle_out_of_rule_missing`, `_vehicle_requirement_unmet` → «cuántos quedarían») |
| 4   | `logistics_admin_operations_facts`, CTE `approved` | `esquema.sql:11995-12004` | Panel de operaciones del admin (aprobados por tipo; el bloqueo lo decide TS)            |
| 5   | `logistics_chain_summary`, CTE `approved`          | `20261008130000:565-571`  | La Cadena: aprobados/esperados                                                          |
| 6   | `logistics_chain_summary`, CTE `blocked`           | `20261008130000:610-617`  | La Cadena: «bloqueado»                                                                  |
| 7   | `logistics_document_coverage`, CTE `approved`      | `esquema.sql:12613-12620` | Cobertura documental por etapa (métrica #5)                                             |
| 8   | `logistics_inbox_facts`, CTE `missing`             | `20261008130000:713-719`  | La Bandeja: «bloqueado» / «listo para avanzar»                                          |

**Heredan sin redefinirse** (llaman a 1-3): `_vehicle_phase_kept`, `_vehicle_phase_keep_check`,
`_vehicle_out_of_rule_missing`, `_vehicle_requirement_unmet`, `vehicle_requirement_impact`,
`vehicle_out_of_rule` y `preview_vehicle_state_changes` (corre la RPC real). `_doc_requirement_shortfall`
redacta con el número que le pasan y **no cambia** (D11: el mensaje es el de siempre, byte a byte).

**SQL — nombran `vehicle_documents` pero NO son esa cuenta. No cambian:**

| Función / vista                                                                                                                                                                      | Qué hace                                                                                                        | Por qué no                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logistics_document_task_facts` (`esquema.sql:12665`)                                                                                                                                | «Falta» = **no existe ninguna fila viva** del tipo (cualquier estado); «presente» = filas `uploaded`/`rejected` | No cuenta aprobados. Un aprobado vencido no es «falta» ni «presente»: no genera tarea. Pedir la renovación como tarea es el paso 5. No dice «listo para avanzar» de nadie |
| vista `logistics_vehicles.pending_docs_count`                                                                                                                                        | Cuenta `uploaded`                                                                                               | Es «por revisar»                                                                                                                                                          |
| `web.portal_snapshot`, `web.portal_document_path`                                                                                                                                    | Portal del cliente: lista y descarga                                                                            | El portal no cambia (§5, §9)                                                                                                                                              |
| `trash_bulk_candidates`                                                                                                                                                              | «Tiene algún documento vivo»                                                                                    | Existencia, no requisito                                                                                                                                                  |
| `delete_vehicle_document`, `delete_document_type`, `get_document_type_reference_counts`, `storage_object_refcount`, `_trash_purge_one`, `enforce_vehicle_note_document_same_vehicle` | Borrado, referencias, papelera                                                                                  | No evalúan requisitos                                                                                                                                                     |
| `logistics_customs_tax_status`                                                                                                                                                       | Sólo lo nombra en un comentario                                                                                 | —                                                                                                                                                                         |
| Repuestos y China (`change_part_item_state`, `change_china_unit_state` y sus `_*_doc_requirement_counts` / `_*_doc_matching_count`)                                                  | Otras tablas (`part_item_documents`, `china_unit_documents`), sin `expires_on`                                  | Extenderlo es otra decisión (§9). `part-item-documents.sql-parity.test.ts` declara la divergencia: la línea existe **sólo** en vehículos                                  |

**TypeScript — espejos de la cuenta. Cambian:**

| Dónde                                                                                                                  | Qué                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/features/logistica/lib/document-progress.ts:22-32, 137-150` (`approvedDocumentTypeIds`, `approvedDocumentCounts`) | El predicado con `boliviaToday()`; `expires_on` pasa a ser obligatorio en la entrada (un lector que no lo pida no compila) |
| `src/features/logistica/queries/bulk-transition.ts:226-231` (vista previa del lote)                                    | **No lo listaba el diseño.** `.eq('status','approved')` + el mismo filtro de vigencia                                      |
| `src/features/logistica/queries/entity-vehicle-readiness.ts:77-82` (embarque/declaración: «Listo para avanzar»)        | **No lo listaba el diseño.** Igual                                                                                         |
| `src/features/logistica/queries/logistics-vehicles-list.ts:328-333` (columna de progreso y motivo de la lista)         | **No lo listaba el diseño.** Igual                                                                                         |
| `src/features/logistica/lib/advance-panel.ts:150-152` (paso guiado: `approvedCount`)                                   | **No lo listaba el diseño.** Cuenta sólo vigentes                                                                          |
| `src/features/vehiculos/components/vehicle-detail/document-checklist/document-checklist-row-multi.tsx:70`              | **No lo listaba el diseño.** La cuenta «N de M» de un requisito de varios                                                  |
| `src/features/vehiculos/queries/vehicle-logistics.ts:150-155`, `vehicle-logistics-reference.ts:78`                     | Piden `expires_on` (lo exige el tipo de `document-progress`)                                                               |

Heredan del SQL sin cambio: `admin-operations.ts` (hechos 4), `getDocumentCoverage` (7), `chain-summary.ts`
(5-6) y la Bandeja (8). `document-task-buckets.ts` es el TS de `logistics_document_task_facts` y queda
igual, por la misma razón que su SQL. `vehicle-logistics-summary.client.ts:52` cuenta «por revisar». El
explorador de Archivos (`logistics-files.ts`) lista por estado y no evalúa requisitos: no cambia.

**Scripts — oráculos que comparan contra los lectores. Cambian** (con el demo sin fechas la salida es la
misma): `scripts/verify-inbox-partition.ts:283-288` (oráculo de `is_blocked`) y
`scripts/verify-chain-scale.ts:720-722` (oráculo de `approved_types_count`). **No cambian:** la cuenta de
F35 en `scripts/leak-guardrails-smoke.sql:7311` y `approvedVehicleDocumentCount` de `e2e/fixtures/db.ts:341`
(cuentan lo que el propio test aprobó, no evalúan la regla).

### 13.3 Permisos y auditoría

- **`GRANT` de la columna: no hace falta.** `authenticated` tiene `INSERT` y `UPDATE` a nivel de tabla sobre
  `vehicle_documents`, sin ACL por columna (`pg_attribute.attacl` vacío en las 20 columnas): la columna
  nueva queda cubierta por las políticas de siempre (`logistics.document.write` + alcance del vehículo).
  `rbac-smoke` no enumera columnas: su baseline no cambia.
- **Auditoría:** `trg_vehicle_documents_expiry_audit`, `AFTER UPDATE OF expires_on … WHEN (old.expires_on IS
DISTINCT FROM new.expires_on)`, escribe `vehicle_updated` con `target_table = 'vehicle_documents'` y la
  fecha de antes y la de después. Cargar la fecha al subir (un `INSERT`) no se audita, como hoy no se audita
  la subida.
- **H2:** `expires_on` **no** entra en el `WHEN` de `trg_vehicle_documents_phase_keep_a/b` (D12).

### 13.4 La pantalla: lo que el código real tiene y el diseño no

- **No había «diálogo de aprobación»** (§4.4 lo daba por existente): aprobar era un clic directo. El diálogo
  nuevo se abre **sólo cuando hay algo que mostrar**: el documento trae fecha, o hay que ofrecer «Archivar el
  anterior». Un documento sin fecha y sin anterior se aprueba con un clic, como siempre: en producción
  ninguno tiene fecha, y los e2e y tests que aprueban así siguen igual. Cargar la fecha a uno ya aprobado es
  la misma acción que corregirla («Cargar vencimiento» / «Corregir vencimiento»).
- **«Vence el» al subir** vive en el formulario del historial del cajón Documentos (el de tipo + archivo, al
  lado de «Visible para el cliente») y en cada archivo que se adjunta desde el bloc. Los botones de un solo
  gesto del checklist («Subir», «Reemplazar») no lo piden: la fecha se carga después con
  «Cargar vencimiento».
- **El paso guiado gana un estado, `vencido`.** Su fila decía «Falta» de un documento que existe y está
  aprobado; ahora dice «Vencido el … · no cuenta para pasar de fase» y ofrece «Reemplazar».
- **El aviso «fuera de regla» de la ficha** (`PhaseOutOfRuleNotice`, compartido por los tres flujos) no
  distingue un vencido de un faltante: nombra el documento con la pista de siempre. El porqué lo dice el
  cajón Documentos. Distinguirlo es pasarle al aviso qué documentos vencieron: queda para el paso 5.
- **La Bandeja y la Cadena coinciden con la RPC en el vencido, no en todo.** Ya miraban la
  **existencia** de un aprobado y no la cantidad, el formato ni el tope (lo dicen sus `COMMENT` desde A5b):
  un vehículo con «hay 2, máx. 1» o «(1 de 2)» figura «listo» en la Bandeja y la RPC lo frena. Es de
  antes y no cambia. Lo que este paso garantiza —y mide la sonda, caso por caso— es que un **vencido** no
  cuenta en ninguna de las dos: donde la RPC frena por un vencido, la Bandeja y la Cadena dicen
  «bloqueado».
- **«fuera de regla» sumado a la sonda genérica H3 no se pudo:** `phase-out-of-rule.sql-parity.test.ts`
  exige que los tres flujos corran los mismos casos, y Repuestos y China no tienen vencimiento. Los casos de
  vencido (la RPC rechaza ⇔ el lector lo lista, con el mensaje byte a byte) viven en
  `test/sql-parity/documentos-vencidos-probe.ts`, con la misma medida (`measure`) que la genérica — el
  precedente es el 3b (§12.7, punto 5).

---

## 14. Revisión 2026-10-08: qué vence, avisos y pedir la renovación (paso 5)

> **Estado: construido el 2026-10-08** en dos migraciones (sólo local; producción las aplica el dueño a
> mano, en este orden, con los `SELECT` de sus cabeceras):
>
> 1. `20261008160000_notification_type_vencimientos.sql` — sólo `ALTER TYPE … ADD VALUE IF NOT EXISTS`
>    de `document_expiring` y `document_renewal_requested` (`migration-atomicity`). No depende de nada.
> 2. `20261008161000_documentos_vencimiento_config.sql` — depende de S1 (`vehicle_notes`), del paso 4
>    (`expires_on`) y de la anterior; su `DO` aborta sin cualquiera de las tres.
>
> **No redefine `change_vehicle_state` ni ninguna cuenta del paso 4**, y **no programa avisos sobre
> nada**: las tres columnas nacen NULL, ningún tipo vence al aplicarla (producción: 12 tipos, 32
> documentos vivos, todos sin fecha) y el job no encuentra qué avisar hasta que el dueño marque un tipo.

### 14.1 Lo que quedó

- **Catálogo** (C4): `document_types.expiry_mode` (`renew` | `request`, NULL = no vence),
  `default_validity_days` (> 0) y `expiry_warn_days` (>= 0); CHECK «sin modo no hay días». Se escriben con
  `set_document_type_expiry(id, modo, vigencia, aviso, updated_at esperado)`: `DEFINER`, 42501 sin
  `logistics.catalog.write`, PT409 con un `updated_at` viejo, idempotente, audita `document_type_updated`.
  La vigencia y el aviso tienen `DEFAULT NULL` en la firma (omitirlos es «sin días»).
- **La fecha obligatoria al aprobar** (C5, D10): `trg_vehicle_documents_expiry_required`, **`BEFORE INSERT
OR UPDATE OF status`** (el diseño decía sólo `UPDATE`: el `INSERT` ya aprobado era una puerta lateral por
  la API; ningún camino de la app lo usa). Sólo mira aprobaciones nuevas; los aprobados sin fecha de antes
  siguen contando y la pantalla dice «Vencimiento sin cargar».
- **El job**: `logistics-document-expiry`, `50 12 * * *` (08:50 en La Paz, después del de tributos de las
  12:40; la franja de las 12:50 estaba libre en producción). `cron.schedule` es upsert por nombre.
- **Pedir la renovación**: `request_vehicle_document_renewal(vehículo, tipo, destinatario, nota)` y el
  lector de la pantalla `vehicle_document_renewal_recipients(vehículo)` comparten **una** definición de
  alcance, `_document_renewal_recipient_ok` (activa, no bloqueada y con la logística del vehículo a su
  alcance). La lista no incluye a quien pregunta y pone primero a quien registró el vehículo.

### 14.2 A quién avisa y cuándo (lo que el diseño dejaba abierto)

- **Destinatarios del aviso diario**: activos y no bloqueados con `logistics.document.write` **y**
  `logistics.section.read` **y** la logística del vehículo a su alcance (`_user_has_permission`,
  `_user_can_access_vehicle_logistics`, el criterio del aviso de tributos). En los tipos `request`, además,
  quien registró el vehículo (sin pedirle claves: el aviso abre `/vehiculos/usa/:id`). Una notificación por
  vehículo y persona; quien registró recibe sólo los tipos `request` de la lista.
- **Las tres etapas** (D8), por tipo y con la MAYOR `expires_on` de los aprobados vivos: «ventana» mientras
  falten entre 1 y `expiry_warn_days` días (avisa una vez, el primer día que la encuentra adentro: un
  documento que se aprueba ya dentro de la ventana avisa igual), «vence hoy» y «venció ayer». Una etapa
  está avisada si hay una notificación a esa persona por ese vehículo, desde el comienzo de la etapa, que
  nombra el tipo entre `«»`. Renovar corre la fecha y los avisos se cortan solos.
- **Anti-spam: por día de La Paz, no la ventana móvil de 24 h de tributos.** El job corre cada 24 h casi
  exactas: con `created_at > now() - 24 h`, el aviso de «vence hoy» o el de «venció ayer» (caen en días
  seguidos) se descartaba cada vez que el job arrancaba unos milisegundos antes que la víspera, y esas
  dos etapas son de un solo día. El pedido de renovación sí usa 24 h (es manual).
- **Fase final y papelera**: no avisan. Un vehículo sin fase tampoco.

### 14.3 La pantalla

- **Catálogo de documentos**: por tipo, «Vence», «Cuando vence: Renovar (subimos uno nuevo) / Pedir la
  renovación (avisarle a alguien)», «Vigencia sugerida: N días desde la emisión», «Avisar N días antes», y
  arriba la explicación de D6 (bloqueante / no bloqueante lo decide el requisito de cada fase). «Recargar»
  en el mismo modal ante el PT409.
- **Tarjeta del requisito**: «Vence · un vencido no cuenta», y «si falta o está vencido» en el texto.
- **Subir**: el historial del cajón gana **«Emitido el (opcional)»** para los tipos que vencen —sin él no
  había de dónde contar la vigencia, porque ninguna pantalla cargaba `issued_at`—; «Vence el *» se
  prellena y, sin fecha, no se puede elegir el archivo. **Los botones de un gesto** (checklist, fila de
  varios archivos, paso guiado) no suben un tipo que vence sin fecha: el archivo elegido espera en un
  diálogo que la pide (`DocumentUploadDialog`). En el bloc, «Vence el *» se prellena desde hoy y no se
  guarda sin ella.
- **Aprobar** un tipo que vence siempre abre el diálogo, con la fecha prellenada desde la emisión.
- **Badges**: la ventana de «Vence en N d» es la del tipo; una fecha cargada en un tipo que no vence sigue
  con los 30 días del paso 4.
- **«Renovar»** reemplaza a «Reemplazar» en el checklist de un tipo `renew`, y es un botón propio en el
  historial (abre la subida sin archivo). **«Pedir renovación»** va como enlace bajo el texto en el
  checklist (a 375 px no entra un tercer botón) y como botón en el historial.

### 14.4 Lo que no se hizo (y queda escrito)

- **El aviso «fuera de regla» de la ficha** (`PhaseOutOfRuleNotice`, compartido por los tres flujos)
  **sigue sin distinguir un vencido de un faltante**: nombra el documento con la pista de siempre y el
  porqué lo dice el cajón. Mejora pendiente: pasarle qué documentos vencieron. No se hizo en este paso.
- **La subida de un documento común de embarque o declaración** (`common-document-upload.client.ts`) no
  pide la fecha: crea N filas «por revisar» y la fecha se exige al aprobar cada una.
- ~~Un aprobado sin fecha de un tipo que vence no impide el aviso de otro aprobado con fecha del mismo tipo
  (la mayor `expires_on` ignora los NULL), aunque el sin fecha siga contando.~~ **Resuelto el 2026-10-08**
  (`20261008200000`): si el vehículo tiene, de ese tipo, algún aprobado vivo sin fecha, el tipo está
  cubierto y no avisa (docs/DECISIONES.md, «El aviso de vencimiento no se dispara si un aprobado sin fecha
  cubre el tipo»).
- Ni tareas de agenda, ni avisos a contactos externos, ni «Vencimiento AP», ni repuestos o China.
