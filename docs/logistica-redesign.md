# Rediseño del módulo de logística — centro de operación

> **Documento de análisis y diseño.** No modifica código de la app ni instala
> dependencias. Es el insumo para que las sesiones siguientes implementen sin
> volver a explorar ni a decidir lo ya decidido acá.
>
> Fecha: 2026-08-22 · Rama: `main`

## Objetivo

Que logística deje de ser "tres vistas de consulta" y pase a ser el **centro de
operación**: desde el módulo se gestiona el vehículo, el lead, la cotización,
los estados, los archivos y las imágenes. Única salida permitida del módulo:
**editar** una cotización puede llevar al cotizador (`/cotizaciones/[id]/editar`),
porque el cotizador es un wizard con estado propio y replicarlo en un drawer
sería duplicar la feature más grande del proyecto.

## Método y skills aplicadas

- Inventario leído directamente del código y del SQL (migraciones + seeds +
  `src/types/database.generated.ts`), no de los README (que en varios puntos
  están desactualizados — se señala dónde).
- **Skill `dataviz` aplicada** a la sección 2.2 (panel de gráficos): elección de
  forma antes que de color, y **validación ejecutada** del color con
  `scripts/validate_palette.js`. Los resultados numéricos están transcritos en
  2.2.3 — no son estimaciones a ojo.
- Las skills `design-system`, `design-critique`, `ux-copy` y
  `accessibility-review` **no están disponibles** en esta sesión (no figuran en
  el registro de skills). Lo de UI/UX se apoyó en el lenguaje visual ya
  existente del proyecto (`globals.css`, `@/components/ui`) y en las reglas de
  accesibilidad que sí trae `dataviz` (identidad nunca por color solo, vista de
  tabla, contraste ≥ 3:1 o relieve).

---

# FASE 1 — Inventario de lo que existe hoy

## 1.1 Rutas y superficies actuales

Logística tiene **route group propio** (`src/app/(logistica)/`) con chrome
reducido: sin `Sidebar` ni `TopbarApp`, solo un header con "Volver al panel" y
el toggle de tema. El gate de autorización real (`requireProfile()` + perspectiva
`admin`/`owner`, `notFound()` si no) vive en
[layout.tsx](<../src/app/(logistica)/layout.tsx>) y cubre **toda** la sección de
una vez.

| Ruta                                              | Archivo                                                                 | Qué hace hoy                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/logistica`                                      | [page.tsx](<../src/app/(logistica)/logistica/page.tsx>)                 | 3 vistas en una: **carpetas** por fase (default), **lista** paginada (`?vista=lista` o cuando hay `?q=`), **tablero** kanban (`?vista=tablero`) |
| `/logistica/fase/[stateId]`                       | [page.tsx](<../src/app/(logistica)/logistica/fase/[stateId]/page.tsx>)  | Nivel 2 del explorador: contenido de una fase; `?por=embarque\|dui` agrega un nivel de subcarpetas                                              |
| `/logistica/fase/[stateId]/embarque/[shipmentId]` | ídem                                                                    | Hoja: lista filtrada por fase + embarque                                                                                                        |
| `/logistica/fase/[stateId]/dui/[declarationId]`   | ídem                                                                    | Hoja: lista filtrada por fase + DUI                                                                                                             |
| `/logistica/embarques`                            | [page.tsx](<../src/app/(logistica)/logistica/embarques/page.tsx>)       | Grid de `ShipmentCard` + un `ShipmentDrawer` (deep link `?open=<id>`)                                                                           |
| `/logistica/nacionalizacion`                      | [page.tsx](<../src/app/(logistica)/logistica/nacionalizacion/page.tsx>) | Grid de `CustomsCard` + `CustomsDrawer` (deep link `?open=<id>`)                                                                                |
| `/logistica/vehiculo/[id]`                        | [page.tsx](<../src/app/(logistica)/logistica/vehiculo/[id]/page.tsx>)   | Detalle logístico por vehículo: timeline, embarque/DUI activos, margen, documentos, gastos                                                      |

La sub-navegación ([sub-nav.tsx](../src/features/logistica/components/sub-nav.tsx))
solo conoce **tres** destinos: Tablero · Embarques · Nacionalización. Las rutas
de fase y de vehículo no tienen entrada propia en la nav.

**Nota sobre el README de la feature**: `src/features/logistica/README.md` sigue
describiendo las rutas bajo `(dashboard)` y no menciona el explorador de
carpetas, `LogisticsVehicleDrawer`, `logistics-vehicles-list.ts`,
`logistics-folders.ts`, `logistics-filter-options.ts` ni `lib/vehicle-scope.ts`
—todos existentes—. Está desactualizado respecto del código; el inventario de
abajo sale del código.

## 1.2 Modelo de datos real

Todo verificado en [`src/types/database.generated.ts`](../src/types/database.generated.ts)
y en `supabase/migrations/20260812012809_remote_schema.sql` (dump declarativo de
11 316 líneas; el resto de migraciones son incrementales).

### Núcleo: vehículo ↔ lead ↔ cotización

```
                         ┌──────────────┐
                         │    leads     │
                         └──────┬───────┘
              vehicle_leads     │      quotes.lead_id
             (N:M, is_active)   │
                         ┌──────┴───────┐
   vehicles.current_lead_id ──▶│   vehicles   │◀── quotes.vehicle_id
                         └──────┬───────┘
                                │ current_state_id (FK)
                         ┌──────┴────────────┐
                         │  vehicle_states   │
                         └───────────────────┘
```

- **`vehicles`** — 47 columnas. Relevantes acá: `id`, `lot`, `name`, `vin`,
  `year`, `current_state_id` (FK a `vehicle_states`), `current_lead_id` (FK a
  `leads`), `created_by`, `deleted_at` (borrado suave), `image_url` …
  `image_url_5` (**cinco columnas de imagen, no una tabla**), `port_id`.
- **`vehicle_leads`** — puente N:M con soft-unlink (`is_active`, `unlinked_at`).
  Hay además el atajo `vehicles.current_lead_id`.
- **`quotes`** — `vehicle_id`, `lead_id`, `catalog_vehicle_id`,
  `office_vehicle_id`, `import_source`, `kind`, `status`, totales precalculados
  (`computed_total_usd`, `computed_cif`, `computed_tax_total`…). Existe RPC
  `get_vehicle_estimate(vehicle_id)` y `get_vehicle_margin(p_vehicle_id)`.
- **`sales`**, **`vehicle_payments`**, **`vehicle_reservations`** — lado
  comercial, fuera del alcance logístico salvo por el margen.

### Cadena logística

| Tabla                                                   | Columnas clave                                                                                                                                                                   | Notas                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `vehicle_states`                                        | `name`, `color`, `icon`, `sort_order`, `is_initial`, `is_final`, `is_active`, `is_logistics_phase`, `stale_after_days`, `allowed_roles[]`                                        | Catálogo editable. `is_logistics_phase` marca las columnas candidatas del tablero |
| `vehicle_state_transitions`                             | `from_state_id`, `to_state_id`, `allowed_roles[]`                                                                                                                                | Grafo dirigido. Unique en `(from,to)`                                             |
| `vehicle_state_history`                                 | `vehicle_id`, `from_state_id`, `to_state_id`, `changed_by`, `changed_at`, `note`                                                                                                 | Append-only. Fuente del "días en la fase"                                         |
| `vehicle_state_requirements`                            | `state_id`, `document_type_id`, `is_blocking`, `notes`                                                                                                                           | **La única tabla que ata un tipo de documento a una etapa**                       |
| `document_types`                                        | `name`, `description`, `sort_order`, `is_active`                                                                                                                                 | Catálogo plano. **Sin columna de etapa**                                          |
| `vehicle_documents`                                     | `vehicle_id`, `document_type_id`, `status`, `storage_path`, `url`, `filename`, `mime_type`, `size_bytes`, `issued_at`, `received_at`, `reviewed_by/at`, `deleted_at/by`, `notes` | Borrado **suave**; el objeto de Storage nunca se borra                            |
| `vehicle_expenses`                                      | categoría, `kind` (`external`/`internal`), moneda, monto, TC, `amount_usd`, `contact_company_id`                                                                                 | Gastos reales, base del margen                                                    |
| `shipments` + `shipment_vehicles`                       | `reference`, `carrier_company_id`, puertos, `status`, `departure_at`, `eta`, `arrived_at`                                                                                        | N:M con soft-removal; índice único parcial "un embarque activo por vehículo"      |
| `customs_declarations` + `customs_declaration_vehicles` | `dui_number`, `aforo_channel`, `accepted_at`, `tax_due_date`, `broker_company_id`, `customs_warehouse`                                                                           | Ídem                                                                              |

### La vista `logistics_vehicles`

[Migración `20260816120000`](../supabase/migrations/20260816120000_logistics_vehicles_view.sql) —
**la pieza más importante para la escalabilidad**. Proyección `security_invoker`
sobre `vehicles` que agrega columnas derivadas y permite paginar server-side:

```
id, lot, name, vin, year, current_state_id, current_lead_id, created_by,
created_at, deleted_at,
state_entered_at        ← LATERAL sobre vehicle_state_history (última entrada al estado ACTUAL)
active_shipment_id      ← LATERAL sobre shipment_vehicles (removed_at IS NULL)
active_declaration_id   ← LATERAL sobre customs_declaration_vehicles
active_declaration_aforo
pending_docs_count      ← LATERAL count(vehicle_documents WHERE status='uploaded')
```

Con dos índices de soporte: `idx_vsh_vehicle_state_changed
(vehicle_id, to_state_id, changed_at DESC)` e `idx_vehicle_documents_uploaded`.

La migración documenta el bug que la motivó: el tablero se rompía a los ~208
vehículos por `414 URI Too Long` en el `.in('vehicle_id', …)` de PostgREST, y
antes de eso `db-max-rows` truncaba en silencio a 1000. **Ese antecedente es la
guía dura de todo lo que se proponga en la sección 2.1.**

### Permisos

`getLogisticsPermissions()` proyecta `getEffectivePermissions()` (RPC
`my_effective_permissions`) a 7 booleanos: `canWriteDocuments`,
`canWriteExpenses`, `canWriteShipments`, `canWriteCustoms`, `canWriteCatalog`,
`canReadMargin`, `canConfigStates`. La perspectiva simulada **solo restringe**.
El alcance por fila del asesor lo resuelve `can_access_vehicle_logistics()` en
SQL, y `lib/vehicle-scope.ts` lo espeja en TS para las queries que leen
`vehicles`/`logistics_vehicles` directamente.

## 1.3 Tipos de documento — qué está seedeado y qué falta

**No hay enum.** `document_types` es una tabla-catálogo editable
(`logistics.catalog.write` = admin/owner). Seedeada en
[`supabase/seed/03_logistica.sql`](../supabase/seed/03_logistica.sql) con **10
filas** (espejo de la migración original, hoy dentro del dump):

| #   | Tipo                                      | `sort_order` | ¿Requisito de alguna etapa?                   |
| --- | ----------------------------------------- | ------------ | --------------------------------------------- |
| 001 | Título de propiedad                       | 10           | ✅ bloqueante de **En patio/warehouse USA**   |
| 002 | Bill of Lading                            | 20           | ✅ bloqueante de **Embarcado (naviera)**      |
| 003 | Evidencia fotográfica pre-reparación      | 30           | ✅ bloqueante de **En chapería (Chile)**      |
| 004 | Evidencia fotográfica post-reparación     | 40           | ✅ bloqueante de **Chapería finalizada / CC** |
| 005 | MIC/DTA                                   | 50           | ✅ bloqueante de **En nacionalización**       |
| 006 | DUI                                       | 60           | ✅ bloqueante de **En nacionalización**       |
| 007 | RUAT                                      | 70           | ❌ **ninguna**                                |
| 008 | Factura de compra (subasta)               | 80           | ❌ **ninguna**                                |
| 009 | Póliza de seguro de transporte            | 90           | ❌ **ninguna**                                |
| 010 | Comprobante de pago de tributos aduaneros | 100          | ❌ **ninguna**                                |

Es decir: **6 filas en `vehicle_state_requirements`, cubriendo 5 estados de los
12 del tablero.** Los 4 tipos sin requisito son deliberados según el comentario
del seed ("no son bloqueantes de ninguna transición, solo checklist y respaldo
de costo") — pero **hoy no aparecen en ningún checklist**, porque el único
checklist que existe (`documentChecklist` del drawer) se construye
exclusivamente desde `vehicle_state_requirements` con `is_blocking = true`. En
la práctica esos 4 tipos son invisibles salvo que alguien los suba a mano desde
el select genérico.

**Lo que falta, explícitamente:**

1. No hay ninguna forma de expresar "documento **esperado** en la etapa X pero
   no bloqueante". `vehicle_state_requirements.is_blocking` existe y admite
   `false`, pero **no hay ni una fila con `is_blocking = false` seedeada**, y
   ningún consumidor lee esas filas: tanto
   [`logistics-vehicle-drawer.client.ts`](../src/features/logistica/queries/logistics-vehicle-drawer.client.ts)
   como [`vehicle-logistics.ts`](../src/features/vehiculos/queries/vehicle-logistics.ts)
   filtran `.eq('is_blocking', true)`.
2. `RUAT` es requisito lógico del cierre ("RUAT en trámite" → "En patio") y no
   está modelado.
3. `document_types` no tiene columna que la ate a una fase directamente. Eso
   está **bien** (la relación es N:M vía requisitos), pero significa que "los
   documentos esperados de esta etapa" solo se puede responder por
   `vehicle_state_requirements`.

### Estados de `vehicle_documents.status`

`text` con `CHECK (status IN ('pending','uploaded','approved','rejected'))` y
default `'pending'`. **`'pending'` nunca se escribe desde la app**:
`uploadVehicleDocument` inserta siempre `'uploaded'`. `DocumentsPanel` tiene
etiqueta para los cuatro; el checklist del drawer trata `pending` y `uploaded`
como el mismo estado (`pending_review`). O sea: hay un cuarto estado muerto en
el CHECK y ningún estado que signifique "esperado y no subido" — el "falta" se
deriva por ausencia de fila.

## 1.4 Estados logísticos: los reales, su orden y las transiciones

**24 estados** en total (15 base + 9 granulares). Las columnas del tablero salen
de `is_logistics_phase = true AND is_active AND NOT is_final`
([board-phases.ts](../src/features/logistica/lib/board-phases.ts)), lo que da
**12 fases**:

| #   | `sort_order` | Estado                                   | Color seed | Requisito bloqueante      |
| --- | ------------ | ---------------------------------------- | ---------- | ------------------------- |
| 1   | 30           | Subasta ganada                           | `#059669`  | —                         |
| 2   | 32           | Grúa a patio USA                         | `#f97316`  | —                         |
| 3   | 34           | En patio/warehouse USA                   | `#fb923c`  | Título de propiedad       |
| 4   | 36           | Embarcado (naviera)                      | `#0ea5e9`  | Bill of Lading            |
| 5   | 38           | Arribado a puerto Chile                  | `#38bdf8`  | —                         |
| 6   | 42           | En chapería (Chile)                      | `#0891b2`  | Evidencia pre-reparación  |
| 7   | 44           | Chapería finalizada / control de calidad | `#14b8a6`  | Evidencia post-reparación |
| 8   | 46           | En tránsito terrestre a Bolivia          | `#f59e0b`  | —                         |
| 9   | 52           | En nacionalización (aduana Bolivia)      | `#eab308`  | MIC/DTA + DUI             |
| 10  | 54           | RUAT en trámite                          | `#a3a3a3`  | —                         |
| 11  | 80           | En patio                                 | `#0d9488`  | —                         |
| 12  | 85           | Alistamiento / preparación final         | `#0891b2`  | —                         |

**Cadena lineal seedeada** (`vehicle_state_transitions`):

```
Subasta ganada → Grúa a patio USA → En patio/warehouse USA → Embarcado
  → Arribado a puerto Chile → En chapería (Chile) → Chapería finalizada
  → En tránsito terrestre → En nacionalización → RUAT en trámite → En patio
```

Más las transiciones base preexistentes (venta: En patio → Reservado → Pago
parcial → Pago completo → En proceso de entrega → Entregado; y `→ Cancelado`
desde casi cualquier estado).

**Tres estados jubilados** (`is_active = false`) que siguen marcados
`is_logistics_phase = true` a propósito: _En tránsito_, _En aduana_, _Liberado
de aduana_. Los filtra `is_active`, no la bandera.

**Hallazgos concretos sobre los estados:**

- 🔴 **Dos fases comparten color exacto**: "En chapería (Chile)" y
  "Alistamiento / preparación final" son ambos `#0891b2`. En el tablero son dos
  columnas distintas con el mismo `StatePill`. Es un bug visual real, no una
  hipótesis.
- 🟡 "RUAT en trámite" es `#a3a3a3` (gris puro, croma 0): en cualquier gráfico
  categórico falla el piso de croma (ver 2.2.3).
- 🟡 El salto de `sort_order` 54 → 80 deja el hueco donde vive el ciclo de venta
  (60, 70) con estados jubilados. La cadena **no es contigua** en `sort_order`,
  cosa que importa si se calcula "etapa N de M" por posición.

**Fuente de verdad de las transiciones**: el RPC `change_vehicle_state()`
(`SECURITY DEFINER`) valida grafo + rol + requisitos bloqueantes no aprobados.
El frontend anticipa el bloqueo con
[`computeTransitionBlock`](../src/features/logistica/lib/state-transition.ts),
compartido por tablero, drawer, embarques y nacionalización.

## 1.5 Drawers, modals y componentes compartidos reutilizables

### Ya dentro de logística

| Componente                                     | Archivo                                                                                             | Reutilizable en el rediseño                                           |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `LogisticsVehicleDrawer`                       | [vehicle-drawer/](../src/features/logistica/components/vehicle-drawer/logistics-vehicle-drawer.tsx) | ✅ Base del futuro drawer operativo. Hoy es **100 % de solo lectura** |
| `OperationsBoard`                              | [operations-board.tsx](../src/features/logistica/components/operations-board.tsx)                   | ✅ Kanban drag&drop nativo HTML5, sin librería                        |
| `LogisticsVehiclesTable`                       | [logistics-vehicles-table.tsx](../src/features/logistica/components/logistics-vehicles-table.tsx)   | ✅ Sobre `DataTable`; presentacional puro                             |
| `FolderGrid`                                   | [folder-grid.tsx](../src/features/logistica/components/folder-grid.tsx)                             | ✅ Ya es el "explorador"; sirve tal cual para archivos                |
| `LogisticsBreadcrumb`                          | [logistics-breadcrumb.tsx](../src/features/logistica/components/logistics-breadcrumb.tsx)           | ✅                                                                    |
| `BulkStateChangeModal`                         | [shared/](../src/features/logistica/components/shared/bulk-state-change-modal.tsx)                  | ✅ Preview → elegibles → aplicar, 3 pasos                             |
| `CommonDocumentModal`                          | [shared/](../src/features/logistica/components/shared/common-document-modal.tsx)                    | ✅ 1 archivo → N filas de `vehicle_documents`                         |
| `EntityVehiclesPanel`                          | [shared/](../src/features/logistica/components/shared/entity-vehicles-panel.tsx)                    | ✅ Lista + asignar/quitar vía `VehicleCombobox`                       |
| `ShipmentDrawer` / `CustomsDrawer`             | `shipment-drawer/`, `customs-drawer/`                                                               | ✅ `DetailTabs` + fetch on-demand                                     |
| `ProrateFreightModal` / `AllocateExpenseModal` | ídem                                                                                                | ✅                                                                    |

### Fuera de logística, reutilizables

| Componente                                                                                                                                                       | Archivo                                                                                                                  | Cómo se alimenta desde el cliente                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VehicleQuickDrawer`                                                                                                                                             | [vehicle-quick-drawer/](../src/features/vehiculos/components/vehicle-list/vehicle-quick-drawer/vehicle-quick-drawer.tsx) | Necesita una fila `Vehicle` completa → **`fetchVehicleFull(id)`** ya existe en [`quote-detail.client.ts`](../src/features/cotizaciones/queries/quote-detail.client.ts)           |
| `LeadQuickDrawer`                                                                                                                                                | [lead-quick-drawer/](../src/features/leads/components/lead-quick-drawer/lead-quick-drawer.tsx)                           | Necesita `LeadSafe` + `LeadTag[]` → **`fetchLeadFull(id)`** y **`fetchLeadTags()`** ya existen en [`lead-detail.client.ts`](../src/features/leads/queries/lead-detail.client.ts) |
| `QuoteQuickDrawer`                                                                                                                                               | [quote-quick-drawer/](../src/features/cotizaciones/components/quote-quick-drawer/quote-quick-drawer.tsx)                 | Necesita `QuoteDetail` → **`fetchQuoteDetailById(id)`** ya existe                                                                                                                |
| `VehicleImagesModal`, `VehicleImageGallery`                                                                                                                      | [vehiculos/components](../src/features/vehiculos/components/)                                                            | Gestión de las 5 `image_url*`                                                                                                                                                    |
| `PhotoSwipeViewer`                                                                                                                                               | `@/components/ui/photo-swipe-viewer`                                                                                     | Visor de fotos                                                                                                                                                                   |
| `StateChanger`                                                                                                                                                   | [state-changer.tsx](../src/features/vehiculos/components/state-changer.tsx)                                              | Modal de cambio de estado con `blockedReasons`                                                                                                                                   |
| `DocumentsPanel`, `ExpensesPanel`, `MarginCard`                                                                                                                  | [vehicle-detail/](../src/features/vehiculos/components/vehicle-detail/)                                                  | Paneles del detalle logístico                                                                                                                                                    |
| `Drawer`, `Modal`, `DetailTabs`, `DataTable`, `FilterShell`, `PaginationBar`, `SearchCombobox`, `AccordionSection`, `useConfirm`/`usePrompt`, `SegmentedControl` | `@/components/ui`                                                                                                        | Primitivas                                                                                                                                                                       |

**Conclusión operativa**: **los tres drawers (vehículo, lead, cotización) ya
tienen fetcher de cliente**. Montarlos dentro de logística no requiere nueva
capa de datos, solo un contenedor que administre la selección.

## 1.6 Dónde vive hoy la subida de documentos

Un solo lugar, y es literalmente **un `<select>` + un `<input type="file">`**:

- UI: [`documents-panel.tsx`](../src/features/vehiculos/components/vehicle-detail/documents-panel.tsx),
  bloque final `canWrite && documentTypes.length > 0`. El `<select>` arranca en
  `documentTypes[0]` (el primero del catálogo, **no** el que la etapa necesita) y
  el `<input type="file">` es el nativo sin estilar.
- Hook: [`use-vehicle-documents.ts`](../src/features/vehiculos/hooks/use-vehicle-documents.ts)
  — `handleUpload` / `handleReview` / `handleDelete`, con `toast` +
  `router.refresh()` (o `onChanged`).
- Mutación: [`vehicle-documents.client.ts`](../src/features/vehiculos/queries/vehicle-documents.client.ts).
  Sube al bucket privado **`vehicle-files`** en la ruta `{vehicleId}/{Date.now()}-{file.name}`,
  luego inserta en `vehicle_documents` con `status='uploaded'`. Si el insert
  falla, hace `storage.remove([path])` (rollback, capa 2 de las cuatro anti-huérfanos).
  Validación previa: MIME en `{pdf,jpeg,png,webp,heic,heif}` y ≤ 20 MB.
- Lectura: `getVehicleLogisticsData()` genera `createSignedUrl()` con TTL 1 h.
- Variante masiva: `uploadCommonDocument()` en
  [`common-document-upload.client.ts`](../src/features/logistica/queries/common-document-upload.client.ts)
  — sube 1 objeto bajo `shipments/{id}/…` o `customs/{id}/…` y crea N filas.
- Borrado: **suave** (`deleted_at`), el objeto de Storage **nunca** se borra.

**No hay**: drag & drop, subida múltiple, barra de progreso, preselección del
tipo, ni relación visible entre "lo que esta etapa pide" y "lo que hay".

## 1.7 Lo que NO encontré (marcado explícitamente)

- ❌ **Ninguna librería de gráficos** en `package.json`, y **ningún gráfico** en
  todo `src/`. El dashboard (`admin-view`, `owner-view`) es tablas y cards. No
  hay ni un SVG de datos hecho a mano que sirva de precedente.
- ❌ **Ninguna ruta ni componente de "archivos"** como explorador. `FolderGrid`
  agrupa **vehículos** por fase/embarque/DUI, no archivos.
- ❌ **Ningún índice de storage en BD**: no hay tabla que liste objetos del
  bucket; el único inventario de archivos es `vehicle_documents` (más
  `quote_attachments`, de otra feature).
- ❌ **Ninguna noción de "paso N de M"** ni de progreso porcentual. El avance se
  representa hoy como (a) columna del kanban, (b) `StatePill`, (c) timeline
  cronológico en `VehicleStateHistoryCard`. No hay stepper en el proyecto.
- ❌ **Ningún componente de gestión de imágenes dentro de logística**: las 5
  `image_url*` se editan solo desde el formulario de vehículo en `vehiculos`.
- ❌ **`vehicle_state_requirements` con `is_blocking = false`**: la columna
  existe, no hay datos y nadie la lee.
- ❌ **Métricas agregadas**: no hay ninguna query de logística que devuelva
  conteos por estado sobre el universo. `getLogisticsPhaseFolders` cuenta por
  fase (una query por fase, ver 2.2.5) y `getOperationsBoardData` devuelve
  `totalByState`, pero ninguna calcula tiempos promedio ni históricos.
- ⚠️ **`notify_stalled_logistics_vehicles()`** existe (job de `pg_cron` diario) y
  usa `vehicle_states.stale_after_days ?? app_settings.logistics_stale_days_default`
  (default 15). **`REVOKE ALL … FROM PUBLIC`**: la app no puede ejecutarla. El
  umbral sí es legible y ya lo usa el drawer.

---

# FASE 2 — Propuesta de diseño

## 2.1 Lista / tablero escalable a miles de vehículos

### 2.1.1 Qué ya escala y qué no

| Superficie                                | Hoy                                                                                            | Veredicto a 5 000 vehículos                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Lista** (`getLogisticsVehiclesList`)    | `.range()` + `count:'exact'` sobre `logistics_vehicles`, 20/página; joins acotados a la página | ✅ **Escala. No tocar el patrón.**                                                                    |
| **Carpetas** (`getLogisticsPhaseFolders`) | Conteos por fase                                                                               | ⚠️ Revisar: son N queries de conteo (una por fase)                                                    |
| **Tablero** (`getOperationsBoardData`)    | Trae **N vehículos por columna** para pintar tarjetas + `totalByState`                         | 🔴 **Es el cuello.** 12 columnas × K tarjetas, y el cálculo de bloqueos cruza requisitos y documentos |

### 2.1.2 Patrón recomendado: **paginación server-side, no virtualización**

**Recomiendo mantener y extender el patrón actual de la lista** —
`.range()` + `count: 'exact'` sobre la vista `logistics_vehicles`, con todos los
predicados como SQL— y **no** introducir virtualización de listas.

Justificación anclada en cómo consulta este proyecto:

1. **El proyecto ya pagó el precio de no paginar en el servidor.** La migración
   `20260816120000` documenta el `414 URI Too Long` a los ~208 uuids y el
   truncamiento silencioso de `db-max-rows`. La virtualización no resuelve nada
   de eso: virtualizar el DOM sigue exigiendo traer las filas.
2. **La vista ya expone como columna todo lo que se filtra y ordena**
   (`state_entered_at`, `pending_docs_count`, `active_shipment_id`,
   `active_declaration_id`, `active_declaration_aforo`). Ningún filtro del panel
   requiere post-proceso en TS. Eso es exactamente la precondición para paginar
   en SQL.
3. **La URL ya es la fuente de verdad del filtro** (`FilterShell` + nuqs con
   `shallow: false`), así que cada página es un Server Component nuevo. Una lista
   virtualizada obligaría a mover el estado al cliente y a mantener un caché
   incremental — contra el grano del proyecto.
4. `PaginationBar` y `LOGISTICS_LIST_PAGE_SIZE` ya existen y ya se usan en dos
   páginas.

**Consecuencia**: para el listado, el trabajo del rediseño es de **columnas y
densidad**, no de arquitectura.

### 2.1.3 El tablero: paginar por columna, con techo explícito

El tablero es la superficie que hay que arreglar. Propuesta:

- **Techo duro por columna** (p. ej. 25 tarjetas) + el `totalByState` real en la
  cabecera + el link "Ver todos" que ya existe (`buildVerMasBaseHref`). Nunca
  truncar en silencio: la cabecera debe decir "25 de 312".
- **"Cargar más" por columna**, no scroll infinito: una acción explícita que pide
  el siguiente `.range()` **de esa columna**, vía un `*.client.ts` nuevo
  (`fetchBoardColumnPage`) siguiendo el patrón de `fetchShipmentDetail`.
- **Los bloqueos se resuelven a nivel de columna, no de tarjeta**: qué requisitos
  bloquean la transición a la fase X es una propiedad del **par de estados**, no
  del vehículo; lo único por vehículo es "¿tiene aprobado el tipo Y?". Eso ya es
  lo que hace `computeTransitionBlock`; hay que asegurarse de que el conjunto de
  documentos consultado esté acotado a las tarjetas visibles.
- **Umbral de "trabado" visible**: `stale_after_days ?? logistics_stale_days_default`
  ya está resuelto en el drawer. Subirlo a la tarjeta del tablero y a la fila de
  la lista convierte el módulo en algo que **señala** en vez de que haya que leer.

### 2.1.4 Columnas de la lista

Hoy: Lote · Vehículo · Fase · Días en fase · Docs. · Embarque · Aforo · Asesor.

Cambios propuestos (todos con dato ya disponible en la vista o en una query
acotada a la página):

| Columna                    | Cambio                                                                        | Por qué                                                                   |
| -------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Días en fase               | Añadir semáforo contra `stale_after_days`                                     | Es el propósito del módulo: ver qué está trabado                          |
| **Docs.**                  | Pasar de "N por revisar" a **"aprobados / esperados"** (`3/5`) con barra fina | Hoy un vehículo sin ningún documento muestra "—", idéntico a uno completo |
| Embarque                   | Mostrar la **referencia**, no solo el icono                                   | El icono no dice cuál                                                     |
| Aforo                      | Mantener; añadir `TaxDueBadge` si hay `tax_due_date` próximo                  | Vencimiento = urgencia real                                               |
| **Próxima acción** (nueva) | Primer destino no bloqueado, o el motivo del bloqueo                          | Convierte la lista en cola de trabajo                                     |

`Aforo`, `Asesor` y `Embarque` deberían ser **ocultables** — la tabla ya tiene 8
columnas y en tablet no entra.

### 2.1.5 Agrupación por estado

El explorador de carpetas ya resuelve la agrupación por fase → embarque/DUI. Lo
que falta es que **la lista** pueda agrupar sin cambiar de ruta: encabezados de
grupo colapsables dentro de la tabla, con el conteo por grupo. Requiere que la
query devuelva el orden agrupado (`ORDER BY state.sort_order, state_entered_at`)
— un cambio de `ORDER BY`, no de arquitectura.

## 2.2 Panel de gráficos

### 2.2.1 Ruta y encuadre

Nueva superficie `/logistica/panel` (cuarta entrada del `LogisticaSubNav`).
Server Component que compone tarjetas, cada una con su propia query en
`queries/`. **El panel comparte el `FilterShell` de logística**: filtrar por fase
o por embarque debe recortar los gráficos igual que recorta la lista — si no, son
dos verdades distintas en la misma sección.

### 2.2.2 Qué métricas valen la pena

Ordenadas por valor operativo. Cada una con su **forma** elegida antes que el
color, según el heurístico de `dataviz`:

| #   | Métrica                                                     | Forma                                                                                         | Por qué esa forma                                                                                                                                      |
| --- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Vehículos trabados** (días en fase ≥ umbral)              | **Hero figure** + delta                                                                       | Es _el_ número del módulo. Un gráfico lo diluiría                                                                                                      |
| 2   | **Vehículos por fase**                                      | **Barras horizontales ordenadas por `sort_order`**                                            | 12 categorías con nombres largos. Horizontal = etiquetas legibles. Ordenadas por la cadena, no por magnitud: la lectura es "dónde se acumula el flujo" |
| 3   | **Tiempo promedio por etapa** vs. su umbral                 | **Barras horizontales con marca de referencia** (línea del `stale_after_days` de cada estado) | Es Δ contra un objetivo, no magnitud pura. La marca de referencia hace el juicio sin colorear                                                          |
| 4   | **Cuellos de botella**                                      | **Emphasis** sobre el gráfico #3: la etapa peor, en color; el resto en gris                   | El anti-patrón nº 1 de `dataviz` es "ocho hues cuando la historia es un número". El cuello es _uno_                                                    |
| 5   | **Documentación**                                           | **KPI row de meters** (aprobados / esperados por etapa)                                       | Una razón contra un límite → meter, no torta                                                                                                           |
| 6   | **Vencimientos próximos** (`tax_due_date`, `eta`)           | **Tabla ordenada por fecha**, con badge de estado                                             | Más de ~7 clases con significado → tabla. Además es accionable: cada fila debe abrir el drawer                                                         |
| 7   | **Throughput**: vehículos que entraron a "En patio" por mes | **Línea**, una serie                                                                          | Tendencia. Una serie ⇒ sin leyenda, el título la nombra                                                                                                |

**Explícitamente descartado**: torta de vehículos por estado (12 segmentos), y
cualquier eje dual (p. ej. "vehículos" y "días promedio" en el mismo plot). Ambos
son anti-patrones documentados.

### 2.2.3 Color — validado, no estimado

Ejecuté el validador de la skill contra los **colores reales de las 12 fases**
tal como los siembra `03_logistica.sql`:

```
$ node scripts/validate_palette.js "#059669,#f97316,#fb923c,#0ea5e9,#38bdf8,\
#0891b2,#14b8a6,#f59e0b,#eab308,#a3a3a3,#0d9488,#0891b2" --mode light

[FAIL] Lightness band      fuera de banda: #eab308 (L 0.795)
[FAIL] Chroma floor        bajo el piso (lee como gris): #a3a3a3 (croma 0)
[FAIL] CVD separation      peor par #eab308↔#f59e0b ΔE 2.5 (deutan) · 1.8 (tritan)
[FAIL] Normal-vision floor peor par #eab308↔#f59e0b ΔE 5.3 — indistinguibles incluso con visión normal
[WARN] Contrast vs surface 8 de 12 por debajo de 3:1
→ FAILED
```

**Conclusión dura: los colores de `vehicle_states` NO pueden usarse como paleta
de un gráfico.** No es opinión — "En tránsito terrestre" (`#f59e0b`) y "En
nacionalización" (`#eab308`) son indistinguibles con visión normal, y "RUAT en
trámite" (`#a3a3a3`) no tiene croma. A eso se suma el duplicado exacto
`#0891b2` de la sección 1.4.

**Regla propuesta**: en los gráficos, el color de estado se usa **solo como punto
de identidad junto a la etiqueta** (el `StatePill` que ya existe), nunca como
relleno de la marca. El relleno lo pone el rol de la marca:

- **Magnitud (barras, línea, heatmap)** → **rampa secuencial de un solo hue**
  derivada de `--color-copper` (`#465fff`), claro→oscuro. Un hue, sin arcoíris.
- **Énfasis (cuellos de botella)** → `--color-copper` para el destacado,
  `--color-ink-faint` para el resto.
- **Estado (semáforo documental, aforo, vencimientos)** → los tokens de estado
  que el proyecto ya tiene, **siempre con icono + etiqueta, nunca color solo**:
  `--color-pine` (bien), `--color-amber` (atención), `--color-rust` (crítico).
- **Categórico** → solo donde la identidad _es_ el tema, y **con tope de 3
  series**.

Los 4 tokens de acento del proyecto sí sirven como paleta categórica en claro:

```
$ node scripts/validate_palette.js "#465fff,#027a48,#f79009,#f04438" --mode light --surface "#fdfdfe"
[PASS] Lightness band · [PASS] Chroma floor
[PASS] CVD separation      peor par #f04438↔#f79009 ΔE 11.4 (deutan)
[PASS] Normal-vision floor peor par ΔE 16.0
[WARN] Contrast vs surface #f79009 en 2.31 → exige etiquetas visibles o vista de tabla
→ ALL CHECKS PASS
```

**Pero fallan en oscuro** contra `--color-surface` `#232936`:

```
$ node scripts/validate_palette.js "#465fff,#027a48,#f79009,#f04438" --mode dark --surface "#232936"
[FAIL] Lightness band  fuera de banda: #f79009 (L 0.747; banda oscura 0.48–0.67)
[WARN] Contrast        #027a48 en 2.69 (< 3:1)
→ FAILED
```

⇒ **El modo oscuro necesita sus propios pasos de gráfico**, no un volteo
automático de los tokens de UI. Probé varias variantes (`#7f92ff,#12b76a,#fdb022,#f97066`
y otras): el ámbar es intrínsecamente demasiado claro para la banda oscura, así
que ninguna combinación de 4 slots con ámbar pasa. Dos salidas, ambas
aceptables:

- **(a) Tope de 3 series categóricas** (copper + pine + rust, sin ámbar) y ámbar
  reservado exclusivamente a _status_. Es lo que recomiendo: casi ningún gráfico
  de esta lista es genuinamente categórico.
- **(b) Adoptar la paleta de referencia validada de la skill** para gráficos
  (`#2a78d6/#eb6834/#1baf7a/#eda100…` claro, con sus pasos oscuros propios),
  desacoplada de los tokens de UI.

Sea cual sea, **hay que definir variables CSS de gráfico** (`--viz-series-1`,
`--viz-seq-100…700`, `--viz-status-*`) en los tres scopes que el proyecto ya usa
(`:root`, `@media (prefers-color-scheme: dark)`, `[data-theme="dark"]`), y
**volver a correr el validador** con los valores finales antes de mergear.

### 2.2.4 Librería recomendada

**Recomendación: SVG a mano, sin librería** — un archivo por forma
(`bar-chart.tsx`, `line-chart.tsx`, `meter.tsx`, `stat-tile.tsx`) en
`features/logistica/components/panel/`, con los datos ya agregados por
`queries/`.

Criterio, anclado en este proyecto:

1. **El proyecto ya elige no traer librerías para cosas de este tamaño**: el
   kanban es drag & drop nativo HTML5 "sin librería" (decisión documentada en el
   README de `logistica` y en `oportunidades`).
2. **Las 7 formas de 2.2.2 son 4 primitivas**: barra horizontal, línea de una
   serie, meter y stat tile. Ninguna necesita escalas de d3, brush ni zoom.
3. **Server Components**: un gráfico hecho a mano es HTML/SVG que renderiza en el
   servidor; cero JS en el bundle salvo el wrapper de hover. Recharts es
   `'use client'` completo.
4. **Tokens y modo oscuro**: con SVG propio los colores son variables CSS y el
   tema cambia solo. Con Recharts hay que pasar colores por prop, lo que obliga a
   un componente cliente que lea el tema.
5. **React 19 + React Compiler**: menos superficie de incompatibilidad.

**Alternativa: Recharts.** Criterio para cambiar de opinión — adoptarla si
aparece **al menos uno** de estos requisitos: brush/zoom temporal, más de ~6
series simultáneas, tooltips con datos cruzados de varias series, o gráficos
compuestos (barra + línea sobre el mismo eje). Mientras el panel sea "7 tarjetas
que responden 7 preguntas", la librería es más costo que ahorro.

Segunda alternativa, si se quiere librería pero con menos peso: **visx**
(primitivas, tree-shakeable). Se descarta como default por fragmentación en
muchos paquetes y por arrastrar sub-dependencias de d3 para lo que acá son
cuatro `<rect>`.

> ⚠️ Independientemente de la elección: `dataviz` exige **capa de hover por
> defecto** (tooltip por marca) y **vista de tabla** disponible. Con SVG propio,
> el hover es un componente cliente delgado alrededor del SVG del servidor.

### 2.2.5 Capa de datos del panel

Nuevo archivo `queries/logistics-metrics.ts` (`server-only`), una función por
tarjeta, **todas agregando en SQL**:

- `getVehiclesByPhase(filters)` — hoy `getLogisticsPhaseFolders` hace una query
  de conteo **por fase**. Con 12 fases son 12 round-trips. Reemplazar por **una**
  agregación (RPC o vista de conteo).
- `getAvgDaysByPhase()` — promedio de permanencia por estado. Requiere
  `vehicle_state_history`: por cada par consecutivo del historial, la duración.
  **Esto no se puede resolver con la vista actual** → ver Fase 3, F6 (requiere BD).
- `getDocumentCoverage(filters)` — esperados (`vehicle_state_requirements`) vs.
  aprobados (`vehicle_documents`), agregado por etapa.
- `getUpcomingDeadlines()` — `customs_declarations.tax_due_date` y `shipments.eta`
  dentro de `logistics_tax_due_warn_days` / `logistics_eta_warn_days` (ambos ya
  en `app_settings`).
- `getStalledCount()` — vehículos con `state_entered_at` más viejo que el umbral
  del estado. Es un predicado sobre la vista; sale sin BD nueva.

## 2.3 Detalle de vehículo como flujo por pasos

### 2.3.1 De qué es "un paso"

Un paso = **un estado de la cadena logística** (`is_logistics_phase`), en el
orden de `sort_order`. Son los 12 de 1.4. No inventamos una taxonomía paralela:
la cadena ya está en la BD, es editable desde configuración, y el kanban ya la
usa como eje.

**El progreso se marca con lo que ya existe, sin columna nueva:**

| Estado del paso | Cómo se deriva                                                                      | Fuente                                             |
| --------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Completo**    | Existe fila en `vehicle_state_history` con `to_state_id = paso`                     | `vehicle_state_history`                            |
| **En curso**    | `vehicles.current_state_id = paso`                                                  | `vehicles`                                         |
| **Bloqueado**   | Es destino alcanzable desde el actual pero `computeTransitionBlock` devuelve motivo | `vehicle_state_requirements` + `vehicle_documents` |
| **Omitido**     | `sort_order` menor al actual y **sin** fila en el historial                         | derivado                                           |
| **Pendiente**   | Posterior al actual, sin historial                                                  | derivado                                           |

**Este es el hallazgo clave del rediseño**: "omitido" ya es un hecho observable
—los vehículos históricos pasaron por la cadena vieja y saltaron estados— y hoy
**no se muestra en ninguna parte**. El timeline actual
(`VehicleStateHistoryCard`) es cronológico: muestra lo que pasó, no lo que
faltó pasar.

### 2.3.2 El componente

`LogisticsStepper` en `features/logistica/components/stepper/`. Presentacional
puro: recibe `steps: LogisticsStep[]` ya resueltos por la query. Diseño:

```
 ✓  Subasta ganada                     completo · 12 mar          ▸
 ✓  Grúa a patio USA                   completo · 18 mar (6 d)    ▸
 ✓  En patio/warehouse USA             completo · 24 mar (6 d)    ▸
 ●  Embarcado (naviera)                EN CURSO · 21 días  ⚠      ▾
    ├ Antes:   BL emitido · título aprobado
    ├ Ahora:   ▸ Confirmar ETA del embarque MSC-4471
    │          ▸ Falta: Póliza de seguro de transporte   [Subir]
    └ Después: Arribado a puerto Chile → En chapería (Chile)
 ○  Arribado a puerto Chile            pendiente
 ⊘  En chapería (Chile)                omitido
 🔒 Chapería finalizada / CC           bloqueado: falta Evidencia post-reparación
```

- **Vertical siempre.** 12 pasos con nombres de hasta 40 caracteres no entran en
  horizontal ni en desktop, y vertical es idéntico en mobile.
- **Solo el paso en curso viene expandido**; los demás colapsados. Un acordeón
  por paso reusando `AccordionSection`.
- **Los tres bloques que pide el flujo** viven dentro del paso expandido:
  **Antes** (lo hecho: fecha de entrada, quién, documentos aprobados en esa
  etapa, gastos imputados), **Ahora** (acciones requeridas — documentos que
  faltan con su botón de subida ya tipada, gasto pendiente, confirmar
  embarque/DUI), **Después** (destinos posibles con su estado de bloqueo, desde
  `nextPhases`, que ya se calcula).
- **Los iconos llevan forma además de color** (`✓ ● ○ ⊘ 🔒`) — identidad nunca
  por color solo.
- **Copy**: los estados del paso se nombran en el mismo registro del resto de la
  app (voseo, sin jerga): "Completo", "En curso", "Falta …", "Omitido",
  "Pendiente". Nada de "Step 4/12" en inglés ni "N/A".

### 2.3.3 Cómo convive con lo que ya hay

`/logistica/vehiculo/[id]` pasa a tener 3 tabs (`DetailTabs`, ya usado en toda la
app): **Flujo** (el stepper, tab por defecto) · **Costos** (`MarginCard` +
`ExpensesPanel`, sin cambios) · **Documentos** (2.4). El `StateChanger` de la
cabecera se queda: el stepper propone la acción, el `StateChanger` es el control
explícito, y ambos llaman a la misma action.

`VehicleStateHistoryCard` no se borra — se mueve **dentro** de cada paso completo
("Antes"), donde la nota del cambio de estado por fin tiene contexto.

## 2.4 Documentos por etapa

### 2.4.1 El problema del input único

El `<select>` de `DocumentsPanel` arranca en `documentTypes[0]` — "Título de
propiedad" siempre, sea cual sea la etapa. El usuario tiene que saber de memoria
qué documento toca. Y la tabla lista **solo lo subido**: un vehículo sin ningún
documento se ve igual que uno al día.

### 2.4.2 Interfaz propuesta: checklist por etapa

`DocumentChecklistPanel` — reemplaza el bloque de subida de `DocumentsPanel` (la
tabla de subidos se conserva como historial secundario).

```
Documentación                                          7 de 11 · ▓▓▓▓▓▓▓░░░░

▾ Origen (USA)                                                    3/3  ✓
    ✓ Título de propiedad              aprobado · 12 mar    [Ver] [Reemplazar]
    ✓ Factura de compra (subasta)      aprobado · 12 mar    [Ver]
    ✓ Bill of Lading                   aprobado · 24 mar    [Ver]

▾ Marítimo                                                        1/2
    ⏳ Póliza de seguro de transporte   por revisar          [Ver] [Aprobar] [Rechazar]
    ○ MIC/DTA                          falta                 [ Subir MIC/DTA ]

▾ Nacionalización                                                 0/3
    ✗ DUI                              rechazado: ilegible   [ Volver a subir ]
    ○ Comprobante de pago de tributos  falta                 [ Subir ]
    🔒 RUAT                            se pide en RUAT en trámite
```

**Cada botón de subida ya lleva su `documentTypeId`.** No hay `<select>`. El
input de archivo se dispara desde el botón de esa fila.

### 2.4.3 Estados de la fila

| Estado                    | Cuándo                                 | Presentación                                                                    |
| ------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| **Vacío** (falta)         | Sin fila viva de ese tipo              | `○` gris + botón "Subir {tipo}"                                                 |
| **Subiendo**              | Durante el upload                      | Barra de progreso en la fila, botón deshabilitado, no un spinner global         |
| **Cargado** (por revisar) | `status = 'uploaded'`                  | `⏳` ámbar + "por revisar" + acciones Aprobar/Rechazar (si `canWriteDocuments`) |
| **Aprobado**              | `status = 'approved'`                  | `✓` pine + fecha                                                                |
| **Rechazado**             | `status = 'rejected'`                  | `✗` rust + **motivo** (`notes`) + "Volver a subir"                              |
| **No aplica todavía**     | El tipo se pide en una etapa posterior | `🔒` gris atenuado + "se pide en {etapa}"                                       |

Nota: **"rechazado" hoy no guarda motivo.** `setVehicleDocumentStatus` solo
escribe `status`/`reviewed_by`/`reviewed_at`; `notes` existe en la tabla pero
nadie la escribe. Mostrar el motivo exige pasar un texto en esa mutación — cambio
de firma, no de esquema (ver Fase 3, F4).

### 2.4.4 De dónde salen "los tipos esperados por etapa"

De `vehicle_state_requirements`, **incluyendo `is_blocking = false`** (hoy se
filtran). Eso desbloquea la distinción que el negocio ya quería:

- `is_blocking = true` → **obligatorio**: impide el avance de fase. Candado.
- `is_blocking = false` → **esperado**: cuenta para el progreso, no bloquea.

Los agrupadores ("Origen", "Marítimo", "Nacionalización") **no existen en la BD**
y hay dos caminos:

- **(a) Derivarlos del `sort_order` del estado que los pide.** Cero migración; el
  encabezado del grupo es el nombre del estado. Es lo que recomiendo para la
  primera versión.
- **(b) Columna `stage` en `document_types`.** Migración. Solo si el negocio
  quiere agrupar documentos que no pertenecen a ninguna etapa.

**Requiere datos nuevos en cualquier caso**: hoy hay 6 requisitos para 12 fases.
Para que el checklist tenga sentido hay que seedear los requisitos no bloqueantes
(RUAT, Factura de compra, Póliza, Comprobante de tributos, y los que falten). Es
**INSERT de datos, no cambio de esquema** — pero necesita el espejo migración +
seed que este repo exige (`01_base.sql` hace `TRUNCATE`).

### 2.4.5 Progreso de documentación por vehículo

Una razón `aprobados / esperados` sobre los requisitos de **todas** las etapas
hasta la actual inclusive (no de las futuras: un vehículo en "Grúa a patio USA"
no está "0/11 al día", está "3/3 al día"). Se muestra como:

- **meter** en la cabecera del panel,
- **columna `3/5` + barra fina** en la lista (2.1.4),
- **agregado por etapa** en el panel de gráficos (2.2.2, #5).

## 2.5 Archivos como sección propia tipo explorador

### 2.5.1 Encuadre

Hoy no existe (1.7). El "explorador" que existe es de **vehículos** por fase. La
sección de archivos es un **segundo** explorador, sobre el mismo bucket privado
`vehicle-files`, y su índice es `vehicle_documents` (no `storage.objects`:
listar Storage directamente saltea la RLS de la tabla y expondría los documentos
comunes de embarque a quien no tenga alcance sobre ese vehículo).

### 2.5.2 Estructura de rutas propuesta

```
/logistica/archivos                                  → raíz: carpetas por criterio
   ?por=vehiculo (default) | tipo | embarque | dui
/logistica/archivos/vehiculo/[vehicleId]             → archivos de un vehículo, agrupados por tipo
/logistica/archivos/tipo/[documentTypeId]            → todos los archivos de un tipo
/logistica/archivos/embarque/[shipmentId]            → documentos comunes del embarque
/logistica/archivos/dui/[declarationId]              → documentos comunes de la declaración
```

Coherente con el explorador que ya existe: ruta plana por criterio, un nivel de
carpeta, hoja = lista. Reusa **`FolderGrid`**, **`LogisticsBreadcrumb`**,
**`FilterShell`** y **`PaginationBar`** sin tocarlos.

`?por=` es el mismo param que ya usa `/logistica/fase/[stateId]` — mismo
vocabulario de URL en toda la sección.

### 2.5.3 Vista de hoja

Grid de tarjetas de archivo (no tabla): miniatura para imágenes, icono de PDF
para documentos, nombre, tipo, estado, fecha, tamaño. Filtros del `FilterShell`:
tipo de documento, estado, fase del vehículo, rango de fecha.

- **Previsualización**: imágenes con el `PhotoSwipeViewer` **que ya existe**
  (`@/components/ui/photo-swipe-viewer`, ya usado en las fotos de vehículo); PDF
  en un `<iframe>` dentro de un `Modal`, con enlace a "abrir en pestaña nueva"
  como salida. Las URL firmadas ya se generan con TTL 1 h.
- ⚠️ **Las URL firmadas caducan.** Una grilla paginada de 40 archivos no debe
  firmar 40 URLs por render: firmar **al abrir la previsualización**, vía un
  `*.client.ts` nuevo. Es el mismo criterio "fetch on demand" de
  `fetchShipmentDetail`.
- **Las imágenes del vehículo (`image_url*`) no van acá**: son públicas
  (bucket `catalog`), material de venta, y ya tienen su gestor. Mezclarlas con
  evidencia privada rompe la separación público/privado que el proyecto sostiene
  a propósito.

### 2.5.4 Límite honesto

Un explorador por tipo (`/logistica/archivos/tipo/[id]`) que liste "todos los
DUI" cruza vehículos: la RLS de `vehicle_documents` lo recorta por
`can_access_vehicle_logistics()`, así que es seguro, pero **puede devolver
decenas de miles de filas**. Debe paginar con `.range()` + `count:'exact'` desde
el primer día, igual que la lista de vehículos.

## 2.6 Integración sin salir del módulo

### 2.6.1 Reparto

| Necesidad                        | Superficie                                          | Componente                                                                             |
| -------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Ver ficha comercial del vehículo | **Drawer**                                          | `VehicleQuickDrawer` **existente** + `fetchVehicleFull()` **existente**                |
| Ver / editar el lead             | **Drawer**                                          | `LeadQuickDrawer` **existente** + `fetchLeadFull()` / `fetchLeadTags()` **existentes** |
| Ver una cotización               | **Drawer**                                          | `QuoteQuickDrawer` **existente** + `fetchQuoteDetailById()` **existente**              |
| **Editar** una cotización        | **Navega** a `/cotizaciones/[id]/editar?returnTo=…` | Única salida permitida                                                                 |
| Cambiar de estado                | **Modal**                                           | `StateChanger` **existente**                                                           |
| Cambio de estado en lote         | **Modal**                                           | `BulkStateChangeModal` **existente**                                                   |
| Subir documento tipado           | **En línea**, en la fila del checklist              | `DocumentChecklistPanel` (nuevo, 2.4)                                                  |
| Documento común a N vehículos    | **Modal**                                           | `CommonDocumentModal` **existente**                                                    |
| Ver/gestionar imágenes           | **Modal**                                           | `VehicleImagesModal` / `PhotoSwipeViewer` **existentes**                               |
| Gasto                            | **Modal**                                           | `ExpenseFormModal` **existente**                                                       |
| Embarque / DUI                   | **Drawer**                                          | `ShipmentDrawer` / `CustomsDrawer` **existentes**                                      |

**El 80 % ya existe.** El trabajo es de composición, no de construcción.

### 2.6.2 Drawers nuevos — y por qué el existente no sirve

Solo **uno**:

**`LogisticsVehicleWorkDrawer`** — el drawer operativo de logística.

Justificación de por qué no sirve el existente: `LogisticsVehicleDrawer` es
**deliberadamente de solo lectura** (su propio JSDoc lo dice: "las acciones …
viven en sus páginas propias"). El rediseño invierte exactamente esa premisa. Y
no sirve `VehicleQuickDrawer` tampoco, por lo que su propio comentario explica:
arrastra cotizaciones, seguimientos, fotos y la fila `Vehicle` completa —
superficie del asesor, no de quien opera logística.

**Pero no es un drawer desde cero**: es `LogisticsVehicleDrawer` **extendido**
con tabs de acción, sobre el mismo `fetchLogisticsVehicleDrawer` (que ya devuelve
fase, antigüedad, embarque/DUI activos, `documentChecklist`, `nextPhases` y
margen). Tabs: **Flujo** (mini-stepper) · **Documentos** (checklist con subida) ·
**Costos** (existente) · **Relaciones** (lead + cotizaciones, que abren sus
propios drawers).

Honestamente: **el nombre nuevo puede ser innecesario.** La alternativa más
barata es _extender_ `LogisticsVehicleDrawer` en su sitio y actualizar su JSDoc.
Recomiendo eso, y dejo el nombre acá solo para nombrar la decisión.

### 2.6.3 Drawers existentes a extender solo para logística

| Componente               | Extensión                                                                                         | Retrocompatible                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `LogisticsVehicleDrawer` | Tabs de acción (2.6.2)                                                                            | Sí — tabs nuevas, las viejas no cambian             |
| `VehicleQuickDrawer`     | Prop `hideTabs?: ('cotizaciones'\|'seguimientos'\|'fotos')[]` para abrirlo en logística sin ruido | Sí — prop opcional                                  |
| `QuoteQuickDrawer`       | Prop `returnTo` para que "Editar" vuelva a logística                                              | Sí — ya existe `@/lib/return-to`; es pasar el valor |
| `LeadQuickDrawer`        | Ninguna. Se usa tal cual                                                                          | —                                                   |
| `CommonDocumentModal`    | Preselección de tipo cuando se abre desde una fila del checklist                                  | Sí — prop opcional                                  |

**Regla de apilamiento**: un drawer dentro de un drawer no se apila. Al abrir el
lead desde el drawer del vehículo, **se reemplaza el contenido** y el breadcrumb
del header ofrece volver. Motivo: `Drawer` no tiene stack de z-index ni gestión
de foco anidada, y agregársela es un cambio en `@/components/ui` que afecta a
toda la app.

**Estado en la URL**: la selección va a la query (`?v=<vehicleId>&tab=documentos`),
con nuqs, como ya hace `?open=` en embarques. Así el deep link desde el panel de
gráficos o desde una notificación abre exactamente la superficie correcta.

## 2.7 Coherencia transversal

| Dónde                 | Qué cambia                                                                                                                                         | Por qué                                                                                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BD / seed**         | Corregir el color duplicado `#0891b2` entre "En chapería (Chile)" y "Alistamiento"; dar croma a "RUAT en trámite" (`#a3a3a3`)                      | Dos columnas del kanban indistinguibles hoy; ver 1.4 y 2.2.3                                                                                                      |
| **`vehiculos`**       | `VehicleLogisticsReference` (ficha comercial) debería mostrar el **mini-stepper** en vez del `StatePill` suelto                                    | Mismo lenguaje de avance en las dos features                                                                                                                      |
| **`vehiculos`**       | `DocumentsPanel` adopta el checklist de 2.4 (vive en `vehiculos`, lo consume logística)                                                            | Un solo componente de documentos en el proyecto                                                                                                                   |
| **`leads`**           | Al abrir un lead con vehículos en importación, mostrar la fase de cada uno con el mismo `StatePill` + días                                         | El asesor responde "¿dónde está mi auto?" sin salir de leads                                                                                                      |
| **`cotizaciones`**    | Cuando la cotización tiene `vehicle_id` con fase logística, mostrar la fase y enlazar a `/logistica/vehiculo/[id]` con `returnTo`                  | Cierra el circuito cotización → vehículo → logística                                                                                                              |
| **`@/components/ui`** | Promover `FolderGrid` y `LogisticsBreadcrumb` a `ui/` cuando los use una **segunda** feature (no antes — la regla del proyecto es 2+ consumidores) | Regla vigente de `CLAUDE.md`                                                                                                                                      |
| **`globals.css`**     | 🔴 **Definir `badge-pine` / `badge-copper` / `badge-rust`**, o eliminarlas de los 10+ archivos que las usan                                        | Deuda conocida y documentada: hoy no pintan nada y todos esos badges se ven iguales. El rediseño introduce más badges de estado; arrastrar la deuda la multiplica |
| **`globals.css`**     | Añadir las variables `--viz-*` de 2.2.3 en los tres scopes de tema                                                                                 | Sin esto, los gráficos no tienen modo oscuro correcto                                                                                                             |
| **Copy**              | Vocabulario único: "fase" (no "estado"/"etapa" mezclados), "documento esperado" vs. "obligatorio", "trabado" para el umbral                        | Hoy conviven "fase", "estado" y "etapa" para la misma cosa                                                                                                        |

---

# FASE 3 — Plan de ejecución

Fases pequeñas, cada una commiteable por separado, ordenadas por dependencia y
riesgo. 🟢 solo presentación · 🟡 toca datos (lectura) · 🔴 **migración de BD o
cambio de contrato**.

### F0 · 🟢 Higiene previa — colores de estado y badges muertas

- **Toca**: `supabase/seed/03_logistica.sql` + migración espejo; `src/app/globals.css`.
- **Datos**: `UPDATE vehicle_states SET color = …` en 2 filas. 🔴 **Es migración**
  (dato, no esquema), y por la regla del repo exige espejo migración + seed.
- **Riesgo**: bajo. Cambio visible pero trivialmente reversible.
- **Por qué primero**: todo lo demás pinta colores de fase. Arreglar después
  obliga a revisar el panel entero.

### F1 · 🟢 `LogisticsStepper` presentacional

- **Toca**: `features/logistica/components/stepper/` (nuevo), Storybook-less: se
  monta primero en `/logistica/vehiculo/[id]` con datos ya disponibles.
- **Datos**: ninguno nuevo — `history` + `allStates` + `nextPhases` ya llegan.
- **Riesgo**: bajo. Aditivo; el timeline actual sigue vivo debajo.

### F2 · 🟡 Query del flujo — derivar completo/en curso/omitido/bloqueado

- **Toca**: `features/logistica/queries/vehicle-flow.ts` (nuevo);
  `/logistica/vehiculo/[id]/page.tsx`.
- **Datos**: lectura. Cruza `vehicle_state_history` × `vehicle_states` ×
  `computeTransitionBlock`. **Sin migración.**
- **Riesgo**: medio — "omitido" es una inferencia; hay que validarla contra
  vehículos históricos reales antes de mostrarla como afirmación.

### F3 · 🔴 Datos: requisitos documentales completos

- **Toca**: migración nueva + espejo en `supabase/seed/03_logistica.sql`.
- **Datos**: **INSERT** en `vehicle_state_requirements`, incluyendo filas con
  `is_blocking = false` (las primeras del proyecto): RUAT, Factura de compra,
  Póliza de seguro, Comprobante de tributos, y los faltantes por etapa.
- 🔴 **Migración de BD** (solo datos; esquema intacto).
- **Riesgo**: **alto**. Un `is_blocking = true` de más **traba transiciones en
  producción** — `change_vehicle_state()` rechaza. Regla: **todo lo nuevo entra
  como `is_blocking = false`**; promover a bloqueante es una decisión aparte y
  explícita del negocio.
- **Bloquea**: F4, F5.

### F4 · 🟡 `DocumentChecklistPanel`

- **Toca**: `vehiculos/components/vehicle-detail/documents-panel.tsx` (se parte
  en checklist + historial); `vehiculos/queries/vehicle-logistics.ts` (dejar de
  filtrar `is_blocking = true`); `use-vehicle-documents.ts` (progreso de subida).
- **Datos**: lectura + la subida que ya existe. **Cambio de contrato menor**:
  `setVehicleDocumentStatus(id, status)` → acepta `notes` para el motivo de
  rechazo (2.4.3). Firma de función, no esquema.
- **Riesgo**: medio. Reemplaza la superficie de subida que hoy usa el negocio;
  conviene dejar la tabla vieja visible como historial durante una versión.

### F5 · 🟡 Progreso documental en lista y drawer

- **Toca**: `logistics-vehicles-list.ts`, `logistics-vehicles-table.tsx`,
  `logistics-vehicle-drawer.client.ts`.
- **Datos**: lectura, agregada. ⚠️ El conteo "esperados vs. aprobados" **por
  página** exige una query extra acotada a los ≤20 ids de la página — el mismo
  patrón que ya usa el join de asesor. **Nunca sobre el universo.**
- **Riesgo**: medio — es donde se puede reintroducir el bug del `414`. Revisar
  contra el comentario de la migración `20260816120000`.

### F6 · 🔴 Métricas agregadas (tiempo por etapa)

- **Toca**: migración nueva (vista o función SQL) + `queries/logistics-metrics.ts`.
- **Datos**: 🔴 **requiere BD.** El tiempo promedio por etapa se calcula con
  `LAG`/`LEAD` sobre `vehicle_state_history` particionado por vehículo. Hacerlo
  en TS obliga a traer el historial completo — exactamente el error que la vista
  `logistics_vehicles` vino a corregir.
- **Riesgo**: medio. Es una vista de solo lectura; el riesgo es de rendimiento,
  no de corrección. Necesita índice y medición con datos reales.
- **Independiente de F1–F5**: puede ir en paralelo.

### F7 · 🟢 Primitivas de gráfico + variables `--viz-*`

- **Toca**: `globals.css`; `features/logistica/components/panel/` (nuevo):
  `stat-tile`, `bar-chart`, `line-chart`, `meter`.
- **Datos**: ninguno — reciben arrays ya agregados.
- **Riesgo**: bajo. **Puerta de calidad obligatoria**: correr
  `validate_palette.js` con los valores finales en claro **y** oscuro antes de
  mergear (2.2.3).

### F8 · 🟡 Ruta `/logistica/panel`

- **Toca**: `src/app/(logistica)/logistica/panel/page.tsx` (nueva);
  `sub-nav.tsx` (cuarta pestaña).
- **Datos**: lectura, consume F6 y las métricas sin-BD (`getStalledCount`,
  `getDocumentCoverage`, `getUpcomingDeadlines`).
- **Riesgo**: bajo. **Depende de F6 y F7.**

### F9 · 🟡 Drawer operativo (extensión del existente)

- **Toca**: `logistica/components/vehicle-drawer/` (tabs nuevas + JSDoc);
  `logistics-list-client.tsx`, `operations-board.tsx` (estado en URL con nuqs).
- **Datos**: reusa `fetchLogisticsVehicleDrawer`; monta `VehicleQuickDrawer`,
  `LeadQuickDrawer` y `QuoteQuickDrawer` con sus fetchers **ya existentes**.
- **Riesgo**: medio — foco/accesibilidad al reemplazar contenido del drawer.
  Verificar que el foco vuelva al disparador al cerrar.
- **Depende de**: F1 (mini-stepper), F4 (checklist).

### F10 · 🟡 Tablero: paginación por columna

- **Toca**: `operations-board.tsx`, `queries/operations-board.ts`,
  `queries/board-column.client.ts` (nuevo).
- **Datos**: lectura paginada. **Sin migración** (la vista ya sirve).
- **Riesgo**: **alto** — es el punto exacto donde el proyecto ya se rompió
  (`414`, truncamiento silencioso). Probar con > 500 vehículos en una fase.

### F11 · 🟡 Explorador de archivos

- **Toca**: `src/app/(logistica)/logistica/archivos/**` (nuevo);
  `logistica/queries/logistics-files.ts` + `logistics-file-url.client.ts` (nuevos);
  `logistica/components/file-card.tsx`, `file-preview-modal.tsx` (nuevos).
- **Datos**: lectura sobre `vehicle_documents`, paginada. Firma de URL on-demand.
  **Sin migración.**
- **Riesgo**: medio — TTL de URLs firmadas y volumen en la vista por tipo (2.5.4).
- **Independiente**: solo depende de F0.

### F12 · 🟢 Coherencia transversal

- **Toca**: `vehiculos/components/vehicle-detail/logistics-reference.tsx`;
  drawers de `leads` y `cotizaciones`; `globals.css` (badges `pine`/`copper`/`rust`).
- **Datos**: ninguno nuevo.
- **Riesgo**: bajo por cambio, **amplio en superficie**: definir las clases badge
  revive badges en 10+ archivos de 4 features que hoy se ven grises. Hay que
  revisar los 10+ usos, no solo definir las clases. Merece su propio commit.

### Resumen de dependencias

```
F0 ─┬─ F1 ── F2 ─────────────┐
    │                        ├─ F9
    ├─ F3 ── F4 ── F5 ───────┘
    │
    ├─ F6 ─┐
    ├─ F7 ─┴─ F8
    │
    ├─ F10   (independiente, alto riesgo — no bloquear el resto con esto)
    ├─ F11   (independiente)
    └─ F12   (último; superficie amplia)
```

**Fases que tocan BD**: F0 (datos: colores), F3 (datos: requisitos), F6
(esquema: vista/función de métricas).
**Fases que cambian contrato de datos**: F4 (`setVehicleDocumentStatus` acepta
motivo de rechazo).

---

# Decisiones que necesito del usuario

1. **Requisitos documentales por etapa (F3).** El código solo tiene 6 requisitos
   para 12 fases y ningún `is_blocking = false`. Necesito de negocio: **qué
   documento se espera en cada una de las 12 fases**, y cuál de ellos **debe
   trabar** el avance. Mi default si no hay respuesta: todo lo nuevo entra como
   **no bloqueante**, para no trabar transiciones en producción.

2. **Los 4 tipos huérfanos.** "RUAT", "Factura de compra (subasta)", "Póliza de
   seguro de transporte" y "Comprobante de pago de tributos aduaneros" no
   pertenecen a ninguna etapa. ¿A cuál van? (Mi lectura: RUAT → "RUAT en
   trámite"; Factura → "Subasta ganada"; Póliza → "Embarcado"; Comprobante →
   "En nacionalización". **No lo asumí en el plan.**)

3. **"Omitido" (2.3.1).** ¿Un vehículo que saltó fases porque venía de la cadena
   vieja debe verse como **"omitido"** (afirmación) o como **"sin registro"**
   (hecho)? Cambia el copy y la carga política del stepper. Sin respuesta uso
   "sin registro".

4. **Colores de fase (F0).** ¿Prefieren que **yo elija** dos colores nuevos para
   desempatar `#0891b2` y darle croma a `#a3a3a3`, o que el catálogo se edite
   desde `/configuracion` y el rediseño no toque el seed?

5. **Modo oscuro de los gráficos (2.2.3).** ¿Opción **(a)** tope de 3 series
   categóricas usando los tokens del proyecto, o **(b)** adoptar una paleta de
   gráficos propia desacoplada de los tokens de UI? Recomiendo (a).

6. **Alcance del panel de gráficos.** ¿El panel es para **owner/admin
   únicamente** (como el resto de `(logistica)`) o hay intención de exponer
   métricas al asesor recortadas a sus vehículos? Afecta si las queries de
   métricas tienen que respetar `getAdvisorVehicleScope`.

7. **Imágenes en logística.** El objetivo dice "gestionar … imágenes". ¿Se
   refiere a (a) las fotos comerciales del vehículo (`image_url*`, bucket
   **público** `catalog`), o (b) la evidencia fotográfica pre/post reparación
   (`vehicle_documents`, bucket **privado** `vehicle-files`)? Son dos sistemas
   distintos a propósito y el plan de arriba solo cubre (b).

8. **Embarques y nacionalización.** ¿Entran en el rediseño de "flujo por pasos"
   —un embarque también tiene ciclo `planned → in_transit → arrived → closed`—
   o quedan como están en esta ronda? El plan de arriba **no los toca**.

---

# Estado de implementación (cierre)

Todas las fases quedaron implementadas, F0–F13. Lo que sigue es el registro
de qué pasó realmente contra lo que decía el plan de arriba — las preguntas
abiertas de la sección anterior se resolvieron en el camino (marcadas abajo)
y quedan como registro histórico de por qué se decidió así, no como pendientes.
Los desvíos importan más que las confirmaciones: son los que explican por qué
el código de hoy no calca 1:1 este documento. Detalle completo de cada fase
en `src/features/logistica/README.md`.

**F0 · Higiene de colores** — según plan. Nota de proceso: se commiteó junto
con F1 pese a la regla de "una fase, un commit" de este mismo documento; sin
impacto funcional.

**F1 · `LogisticsStepper` presentacional** — según plan, sin desvíos.

**F2 · Query del flujo — desvío deliberado.** El modelo de 5 estados de este
plan (completo/en curso/bloqueado/**omitido**/**pendiente**) se colapsó a 4 en
`lib/stepper-status.ts`: "omitido" y "pendiente" se fusionan a propósito en un
solo `sin_registro`. El comentario en el código lo señala explícitamente para
que no se lea como un olvido. Esto va más allá de lo que pedía la pregunta
abierta #3 (que solo pedía cambiar el copy de "omitido", no fusionar dos
categorías) — la simplificación se tomó al construir F1, no se validó
primero con negocio.

**F3 · Requisitos documentales — parcial, y sigue así.** Se implementó
exactamente el mapeo que este documento proponía como respuesta por defecto a
la pregunta abierta #2 (los 4 tipos huérfanos → 4 fases, todo
`is_blocking = false`). Lo que **no** se resolvió es la pregunta abierta #1
(qué documento espera cada una de las 12 fases): quedan 8 fases sin ningún
requisito definido. Ver "Pendientes conocidos" en el README de logística.

**F4 · `DocumentChecklistPanel`** — según plan (split checklist/historial,
`notes` opcional en `setVehicleDocumentStatus`).

**F5 → F12 · Progreso documental — bug no anticipado.** Entre F5 (se agregó
"aprobados/esperados" a lista y drawer) y F9 convivieron **dos
implementaciones distintas** de esa regla, al punto de mostrar dos números
distintos para el mismo vehículo en dos tabs del mismo drawer. Ningún punto
de este plan lo previó; lo detectó y resolvió la limpieza de F12,
consolidando todo en `lib/document-progress.ts` +
`@/components/ui/documents-progress-meter`. Es el desvío más significativo de
todo el cierre: una fase "de coherencia transversal" terminó cargando con un
bug real de una fase anterior.

**F6 · Métricas agregadas — desvío medido, no descuido.** El diseño de este
plan daba por hecho un índice nuevo
(`(vehicle_id, changed_at) INCLUDE (to_state_id)`) para el `LAG`/`LEAD` sobre
`vehicle_state_history`. Se benchmarkeó con datos sintéticos (5k y 50k
vehículos) y **no se creó**: el planner de Postgres ya elegía el mismo plan
de ejecución sin él. Documentado en el comentario de la migración
`20260822140000_logistics_state_durations.sql`.

**F7 · Primitivas de gráfico** y **F8 · `/logistica/panel`** — según plan,
implementadas en un mismo commit. `viz-tone.ts` no estaba nombrado
explícitamente en este documento pero es consistente con el rol "Emphasis"
que sí describía. Pregunta abierta #6 (alcance del panel) se resolvió a favor
de **owner/admin únicamente**, sin variante recortada para asesor.

**F9 · Drawer operativo** — según la alternativa que este plan ya prefería
(extender `LogisticsVehicleDrawer` in place, no construir un
`LogisticsVehicleWorkDrawer` nuevo). El drawer terminó con 5 tabs
(Resumen/Flujo/Documentos/Costos/Relaciones) en vez de las 4 que esbozaba
este documento — Resumen ya existía y se mantuvo.

**F10 · Paginación por columna** — según plan; `BOARD_COLUMN_MAX = 100`
(techo de 4 páginas por columna) es una elaboración sobre este documento, que
solo daba `25` como ejemplo de tamaño de página, no una contradicción.

**F11 · Explorador de archivos** — según plan, incluyendo el límite que este
documento ya preveía y aceptaba explícitamente: sin índice por
`document_type_id`, la hoja "por tipo" es un scan filtrado. Sigue así hoy
(ver "Pendientes conocidos" en el README de logística) — el gap no se cerró,
se documentó donde corresponde.

**F12 · Coherencia transversal** — según plan (clases `badge-pine/copper/rust`
definidas en `globals.css`, `FolderGrid`/breadcrumb promovidos a 2do
consumidor, vocabulario unificado). Hizo doble función: además del trabajo
planeado, absorbió el arreglo del bug de F5.

**F13 · Alcance de asesor en `logistics_vehicles` — fase entera fuera del
plan.** Este documento termina en F12; F13 no existe en ningún punto de
arriba. Es un hallazgo posterior a F10: el mismo patrón de bug que F10 ya
había expuesto en el tablero (`.or()` con uuids sin cota → `414 URI Too Long`,
o peor, truncamiento silencioso) seguía vivo en el "último rincón" del
módulo que todavía lo usaba — el scope de asesor del tablero y las carpetas.
Migración `20260823120000_logistics_vehicles_scoped.sql`: reemplaza el
`.or()` por una vista `security_invoker`, `logistics_vehicles_scoped`, con el
mismo predicado evaluado en SQL. No se agregó índice (el predicado resultante
no es indexable, `= ANY (hashed SubPlan)`); en su lugar la migración deja
documentado un costo medido (~10µs por lead visible del asesor por
sentencia) como techo de escala aceptado, no resuelto — ver "Pendientes
conocidos" en el README de logística.
