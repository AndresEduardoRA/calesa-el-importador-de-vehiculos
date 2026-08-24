# Diseño del módulo de logística + vocabulario de permisos

> Documento de diseño. No incluye migraciones ni componentes — es el insumo
> para que la siguiente sesión escriba el SQL sin volver a decidir nada.

## 1. Resumen de lo leído

- **Schema real**: no hay `supabase/schema.sql` ni migraciones versionadas; el
  estado de la BD vive en `remote_schema.sql` (7731 líneas, dump declarativo) +
  `supabase/seed/*.sql` (siete archivos, ver `supabase/config.toml`). Todo el diseño de abajo se basa
  en ese dump.
- **`user_role`** es un enum de 3 valores: `owner`, `admin`, `advisor`. No hay
  tabla de roles dinámicos ni de permisos hoy.
- **Máquina de estados de vehículos** ya existe y está **en uso real**:
  `vehicle_states` (con `allowed_roles user_role[]`, `is_initial`, `is_final`),
  `vehicle_state_transitions` (`allowed_roles` propio, si es null hereda el del
  estado destino), `vehicle_state_history` (append-only), y la función
  `change_vehicle_state()` (`SECURITY DEFINER`) que valida transición + rol,
  escribe historial + `audit_logs`, y notifica. El seed (`01_base.sql`) **ya
  siembra 15 estados** que cubren subasta → tránsito → aduana →
  reparación/preparación → patio → pago → entrega, con `allowed_roles`
  mayormente `{owner,admin}`. **Hallazgo importante**: en ese seed la
  reparación ("En reparación / preparación") está ubicada _después_ de
  "Liberado de aduana", lo opuesto al hecho de negocio confirmado (la chapería
  en Chile ocurre _antes_ de cruzar a Bolivia). Ver §5.4 y §9.
- **`vehicle_states`/`vehicle_state_transitions` son CRUD-ables solo por
  `owner`** (no `admin`) — la única tabla del proyecto con ese nivel de
  restricción; el resto usa `admin,owner` parejo.
- **RLS existente** nunca usa una tabla de permisos: siempre
  `get_my_role() = ANY(ARRAY[...])`, a veces combinado con predicados de fila
  (`can_access_lead()`, `owner_id = auth.uid()`, `visibility = 'shared'`).
  `get_my_role()` es `STABLE SECURITY DEFINER SQL` (lee `profiles` sin pasar
  por su propia RLS).
- **`set_user_role()`** ya tiene hardcodeado "un admin no puede asignar/quitar
  el rol `owner`" — la deuda que la fase futura debe saldar (§2, restricción
  del prompt).
- **`contact_companies`/`contact_people`/`contact_categories`** ya modelan el
  directorio (empresa → personas, categorías N:M, `visibility` private/shared).
  El comentario de `contact_categories` **ya anticipa** "logística, repuestos,
  chapería, nacionalización, taller derivado" como categorías — pero el seed
  no inserta ninguna fila todavía: es un catálogo vacío listo para usarse.
- **`ports`** (lat/lng + `area` GeoJSON) y **`transport_routes`/
  `transport_rates`** (rutas por `origins[]`, tarifas por categoría) ya
  existen y son gestionables por `admin,owner`.
- **`vehicle_payments`** son pagos del _cliente_ (`lead_id NOT NULL`,
  editable solo por `owner`) — no sirven para gastos operativos a proveedores;
  confirma que `vehicle_expenses` es una entidad genuinamente nueva, no un
  duplicado.
- **`quotes`** ya modela multi-moneda con snapshots: `official_dollar`,
  `blue_dollar`, `unified_dollar`, `exchange_mode`, y totales precalculados
  (`computed_total_usd`, `computed_total_bob`, `computed_total_unified`).
  `app_settings.quote_unified_dollar` es el precedente exacto para el TC
  unificado de junio 2026: el proyecto ya asume que el TC boliviano puede
  colapsar a un solo valor configurable. `get_vehicle_estimate(vehicle_id)` ya
  expone el último `quote` activo de un vehículo — es la base para el cálculo
  de margen real (§5.5).
- **Adjuntos**: patrón `quote_attachments` (tabla + bucket privado
  `quote-files`, `storage_path`/`url`/`filename`/`mime_type`/`size_bytes`,
  RLS: leer=todos, subir=propio no bloqueado, editar/eliminar=`admin,owner`).
- **UI**: confirmé que `StatePill`, `PageHeader`, `EmptyState`, `Card` viven en
  `@/components/ui/ui`; `Drawer`, `Modal`, `DetailTabs`, `AccordionSection`,
  `FilterBar`, `PaginationBar`, `ListSearch`, `SimplePagination` tienen archivo
  propio en `@/components/ui`. Los tres READMEs (`vehiculos`, `leads`,
  `cotizaciones`) confirman el patrón card+drawer-fuera-del-map y
  `queries/`+`actions/` estricto.

---

## 2. Vocabulario de permisos + `has_permission()`

### 2.1 Catálogo de permisos

Formato `modulo.recurso.accion`. Derivado de los casos de uso de §5, no de una
taxonomía abstracta. `write` cubre crear+editar+eliminar salvo que el caso de
uso exija separarlos (no encontré ninguno que lo exija en logística: quien
puede cargar un gasto también puede corregirlo o borrarlo — es admin/owner en
todos los casos).

| Permiso                        | Quién lo tiene hoy (vía enum)                                                        | Uso                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `logistics.document.read`      | owner, admin, advisor (con alcance de fila, ver §3.2)                                | ver documentos de un vehículo                                                     |
| `logistics.document.write`     | owner, admin                                                                         | subir/editar/aprobar/rechazar/eliminar documentos                                 |
| `logistics.expense.read`       | owner, admin, advisor (con alcance de fila)                                          | ver gastos reales de un vehículo                                                  |
| `logistics.expense.write`      | owner, admin                                                                         | cargar/editar/eliminar gastos (externos e internos)                               |
| `logistics.shipment.read`      | owner, admin, advisor (con alcance de fila)                                          | ver embarques y qué vehículos consolidan                                          |
| `logistics.shipment.write`     | owner, admin                                                                         | crear/editar embarques, agregar/quitar vehículos                                  |
| `logistics.state.transition`   | resuelto por `change_vehicle_state()` vía `allowed_roles`, no por `has_permission()` | cambiar de estado (ver nota abajo)                                                |
| `logistics.state_config.write` | **owner únicamente**                                                                 | CRUD de `vehicle_states`/`vehicle_state_transitions`/`vehicle_state_requirements` |
| `logistics.catalog.write`      | owner, admin                                                                         | CRUD de `document_types`/`expense_categories`                                     |
| `logistics.margin.read`        | owner, admin                                                                         | ver costo real vs. cotizado (dato sensible de margen)                             |

**Nota sobre `logistics.state.transition`**: no lo modelo como permiso binario
en `has_permission()` porque el proyecto ya tiene una fachada más fina para
esto — `allowed_roles` por transición/estado, resuelta dentro de
`change_vehicle_state()`. Convertirlo en un permiso `has_permission()` sería
construir una segunda capa de autorización paralela a una que ya funciona.
`has_permission()` gobierna las tablas _nuevas_ (documentos, gastos,
embarques, catálogos); la máquina de estados sigue gobernándose a sí misma.

**Regla de alcance para `advisor` en lectura** (`document.read`,
`expense.read`, `shipment.read`): un advisor lee logística solo de vehículos
donde `can_access_lead()` es verdadero para el lead vinculado — es decir,
**"sus vehículos"** = vehículos de sus propios leads (vía `vehicle_leads`
activo o `vehicles.current_lead_id`). Esto no se resuelve dentro de
`has_permission()` (que es una función de rol, sin contexto de fila) sino con
un helper nuevo análogo a `can_access_lead()`:

```sql
CREATE OR REPLACE FUNCTION public.can_access_vehicle_logistics(p_vehicle_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
  SELECT
    public.get_my_role() IN ('admin','owner')
    OR EXISTS (
      SELECT 1 FROM public.vehicle_leads vl
      WHERE vl.vehicle_id = p_vehicle_id AND vl.is_active
        AND public.can_access_lead(vl.lead_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = p_vehicle_id AND v.current_lead_id IS NOT NULL
        AND public.can_access_lead(v.current_lead_id)
    );
$$;
```

Las políticas `SELECT` de `vehicle_documents`/`vehicle_expenses`/
`shipment_vehicles` usan **este helper directamente**, no
`has_permission('logistics.*.read')` — porque ya incluye la escalada
admin/owner y el alcance de fila en una sola expresión, igual que
`contact_companies` combina rol + `owner_id/visibility` en el mismo `USING`.
`has_permission()` queda reservado para los gates de **escritura** que no son
de fila (crear/editar/eliminar, gestionar catálogos, ver márgenes).

### 2.2 `has_permission(p_key text)`

```sql
CREATE OR REPLACE FUNCTION public.has_permission(p_key text)
RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT CASE p_key
    WHEN 'logistics.document.write'    THEN public.get_my_role() IN ('admin','owner')
    WHEN 'logistics.expense.write'     THEN public.get_my_role() IN ('admin','owner')
    WHEN 'logistics.shipment.write'    THEN public.get_my_role() IN ('admin','owner')
    WHEN 'logistics.state_config.write' THEN public.get_my_role() = 'owner'
    WHEN 'logistics.catalog.write'     THEN public.get_my_role() IN ('admin','owner')
    WHEN 'logistics.margin.read'       THEN public.get_my_role() IN ('admin','owner')
    ELSE false
  END;
$$;
```

- **Firma**: `has_permission(p_key text) returns boolean`. Un único parámetro
  de texto — no una tupla `(recurso, accion)` — porque las políticas RLS lo
  invocan por fila y una firma más ancha no aporta nada que el `CASE` no
  resuelva ya; mantiene el call-site (`has_permission('logistics.expense.write')`)
  idéntico al de la fase futura.
- **Volatilidad**: `STABLE`, no `SECURITY DEFINER`. No necesita elevar
  privilegios propios porque delega en `get_my_role()`, que ya es
  `SECURITY DEFINER` y hace el único acceso a `profiles`. `has_permission()`
  en sí no toca ninguna tabla — es una función pura de mapeo de texto a
  booleano sobre el resultado de `get_my_role()`.
- **Performance en RLS por fila**: `STABLE` le permite al planner tratarla como
  constante dentro de una misma sentencia (una sola evaluación de
  `get_my_role()` por _statement_, no por fila, igual que ya ocurre hoy con
  `get_my_role()` usado directamente en decenas de políticas). El `CASE` sobre
  `~10` claves es una comparación de texto trivial; no justifica una tabla de
  lookup a este volumen. Si el catálogo de permisos creciera a cientos de
  claves (no es el caso previsible), ahí sí convendría una tabla
  `permission_role_map` — se señala como umbral, no se construye ahora.
- **Mapeo permiso → expresión**: tabla de §2.1. Es **el único lugar** donde
  vive el mapeo; ninguna política nueva compara `get_my_role()` directamente
  salvo dentro de `can_access_vehicle_logistics()` (que ya existía en espíritu
  como patrón `can_access_lead()`).

### 2.3 Deudas que quedan marcadas para la fase futura (no se tocan ahora)

1. **`vehicle_states.allowed_roles` / `vehicle_state_transitions.allowed_roles`**
   siguen siendo `user_role[]` comparado directamente contra
   `get_my_role()` dentro de `change_vehicle_state()`. Cuando existan roles
   dinámicos, esa función deja de poder resolver "¿este rol puede hacer esta
   transición?" con un simple `= ANY(...)`. La migración futura cambia el tipo
   de esas columnas (o agrega una tabla puente rol→permiso) y reescribe esa
   sección de `change_vehicle_state()` — nada de esto se toca en esta fase.
2. **`set_user_role()`** tiene hardcodeado
   `if v_caller_role = 'admin' and (v_old_role = 'owner' or p_role = 'owner') then raise exception`.
   Cuando el rol deje de ser un enum fijo, esta regla necesita reexpresarse
   como una jerarquía de permisos (p. ej. "nadie por debajo de `owner` puede
   asignar el permiso `owner`"). Se señala, no se implementa.

---

## 3. Modelo de datos

Convenciones que se respetan en las 6 entidades: `id uuid default
uuid_generate_v4()`, `created_at`/`updated_at` con trigger `set_updated_at`,
catálogos con `is_active boolean default true` + `sort_order`, RLS por tabla,
`SECURITY DEFINER` solo en funciones (nunca en vistas de estas tablas).

### 3.1 `document_types` (catálogo)

Tipos de documento del ciclo logístico: título, Bill of Lading, MIC/DTA, DUI,
certificado de chapería, RUAT, etc.

| Campo                     | Tipo        | Notas                                 |
| ------------------------- | ----------- | ------------------------------------- |
| `id`                      | uuid        | PK                                    |
| `name`                    | text        | not null, `check (btrim(name) <> '')` |
| `description`             | text        |                                       |
| `is_active`               | boolean     | default true                          |
| `sort_order`              | int         | default 0                             |
| `created_by`/`updated_by` | uuid        | FK `profiles`                         |
| `created_at`/`updated_at` | timestamptz |                                       |

RLS: `SELECT` → `true` (todo autenticado, igual que `transport_routes`).
`INSERT/UPDATE/DELETE` → `has_permission('logistics.catalog.write')`.

### 3.2 `expense_categories` (catálogo)

Categorías de gasto: grúa, flete marítimo, chapería, repuestos, despachante,
almacenaje, comisión naviera, otros.

Mismos campos y misma RLS que `document_types`.

### 3.3 `vehicle_documents`

Un documento cargado (o pendiente) para un vehículo.

| Campo                     | Tipo        | Notas                                                                        |
| ------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `id`                      | uuid        | PK                                                                           |
| `vehicle_id`              | uuid        | FK `vehicles(id)` on delete cascade, not null                                |
| `document_type_id`        | uuid        | FK `document_types(id)`, not null                                            |
| `status`                  | text        | `check in ('pending','uploaded','approved','rejected')`, default `'pending'` |
| `storage_path`            | text        | ruta en el bucket privado `vehicle-files` (null mientras `status='pending'`) |
| `url`                     | text        |                                                                              |
| `filename`                | text        |                                                                              |
| `mime_type`               | text        |                                                                              |
| `size_bytes`              | bigint      |                                                                              |
| `issued_at`               | date        | fecha de emisión del documento (si aplica)                                   |
| `received_at`             | date        | fecha en que la empresa lo recibió/cargó                                     |
| `notes`                   | text        |                                                                              |
| `uploaded_by`             | uuid        | FK `profiles`                                                                |
| `reviewed_by`             | uuid        | FK `profiles`, quien aprobó/rechazó                                          |
| `reviewed_at`             | timestamptz |                                                                              |
| `created_at`/`updated_at` | timestamptz |                                                                              |

Índices: `(vehicle_id)`, `(vehicle_id, document_type_id)` (no único: un mismo
tipo puede recargarse tras un rechazo, se conserva el historial de intentos —
el "vigente" es el de `status='approved'` más reciente, o si se prefiere un
solo vigente por tipo, ver nota en preguntas abiertas §10).

RLS:

- `SELECT` → `can_access_vehicle_logistics(vehicle_id)`.
- `INSERT/UPDATE/DELETE` → `has_permission('logistics.document.write')`.

Storage: mismo patrón que `quote_attachments` — bucket privado nuevo
`vehicle-files`, políticas de Storage espejo (leer=autenticado, escribir=
`has_permission('logistics.document.write')`).

### 3.4 `vehicle_expenses`

El gasto real, distinguiendo externo (factura de tercero) de interno (mano de
obra + repuestos propios de la chapería).

| Campo                                  | Tipo          | Notas                                                                                                                                                                         |
| -------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                   | uuid          | PK                                                                                                                                                                            |
| `vehicle_id`                           | uuid          | FK `vehicles(id)` on delete cascade, not null                                                                                                                                 |
| `expense_category_id`                  | uuid          | FK `expense_categories(id)`, not null                                                                                                                                         |
| `kind`                                 | text          | `check in ('external','internal')`, not null                                                                                                                                  |
| `contact_company_id`                   | uuid          | FK `contact_companies(id)`; **not null si `kind='external'`, null si `kind='internal'`** (constraint)                                                                         |
| `currency`                             | text          | `check in ('usd','bob')`, not null                                                                                                                                            |
| `amount`                               | numeric(14,2) | not null, en `currency`                                                                                                                                                       |
| `exchange_rate_applied`                | numeric(10,4) | snapshot del TC usado para convertir a USD; **not null si `currency='bob'`**, ignorado si `currency='usd'`                                                                    |
| `amount_usd`                           | numeric(14,2) | `generated always as (case when currency='usd' then amount else round(amount / nullif(exchange_rate_applied,0), 2) end) stored` — evita recalcular en cada lectura del margen |
| `expense_date`                         | date          | default `current_date`                                                                                                                                                        |
| `receipt_storage_path` / `receipt_url` | text          | comprobante opcional (mismo bucket `vehicle-files`), solo tiene sentido si `kind='external'`                                                                                  |
| `notes`                                | text          | para `internal`: aquí se describe la mano de obra/repuestos aplicados                                                                                                         |
| `created_by`/`updated_by`              | uuid          |                                                                                                                                                                               |
| `deleted_at`                           | timestamptz   | soft delete, mismo patrón que `vehicle_payments`                                                                                                                              |
| `created_at`/`updated_at`              | timestamptz   |                                                                                                                                                                               |

Constraint clave:

```sql
CONSTRAINT vehicle_expenses_kind_company_chk CHECK (
  (kind = 'external' AND contact_company_id IS NOT NULL) OR
  (kind = 'internal' AND contact_company_id IS NULL)
)
CONSTRAINT vehicle_expenses_rate_chk CHECK (
  currency = 'usd' OR exchange_rate_applied IS NOT NULL
)
```

Índices: `(vehicle_id)`, `(vehicle_id, deleted_at)`, `(expense_category_id)`.

RLS:

- `SELECT` → `can_access_vehicle_logistics(vehicle_id) AND deleted_at IS NULL`
  (mismo patrón que `vehicle_payments: leer`, que filtra `deleted_at IS NULL`
  en el propio `USING`).
- `INSERT/UPDATE/DELETE` → `has_permission('logistics.expense.write')`.

**Por qué `amount_usd` es columna generada y no se calcula en la query de
margen**: el TC aplicado es un snapshot histórico por fila (como
`quotes.unified_dollar`), no el TC actual de `app_settings`. Guardarlo
calculado evita que cambie retroactivamente si el TC de referencia se edita
después, y permite indexar/agregar sin recalcular.

### 3.5 `shipments` + `shipment_vehicles`

Consolidados de embarque: varios vehículos por contenedor/booking (N:M
genuino — un vehículo pasa por un embarque a la vez, pero un embarque agrupa
varios vehículos).

**`shipments`**

| Campo                     | Tipo        | Notas                                                                       |
| ------------------------- | ----------- | --------------------------------------------------------------------------- |
| `id`                      | uuid        | PK                                                                          |
| `reference`               | text        | número de booking/contenedor, libre                                         |
| `carrier_company_id`      | uuid        | FK `contact_companies(id)`, la naviera/forwarder                            |
| `origin_port_id`          | uuid        | FK `ports(id)`, nullable                                                    |
| `destination_port_id`     | uuid        | FK `ports(id)`, nullable (Iquique/ZOFRI o Arica/Antofagasta)                |
| `status`                  | text        | `check in ('planned','in_transit','arrived','closed')`, default `'planned'` |
| `departure_at`            | timestamptz |                                                                             |
| `eta`                     | timestamptz |                                                                             |
| `arrived_at`              | timestamptz |                                                                             |
| `notes`                   | text        |                                                                             |
| `created_by`/`updated_by` | uuid        |                                                                             |
| `created_at`/`updated_at` | timestamptz |                                                                             |

**`shipment_vehicles`**

| Campo         | Tipo        | Notas                                                                                    |
| ------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `id`          | uuid        | PK                                                                                       |
| `shipment_id` | uuid        | FK `shipments(id)` on delete cascade                                                     |
| `vehicle_id`  | uuid        | FK `vehicles(id)` on delete cascade                                                      |
| `added_by`    | uuid        |                                                                                          |
| `added_at`    | timestamptz | default now()                                                                            |
| `removed_at`  | timestamptz | soft-removal: sacar un vehículo de un embarque sin perder el historial de que estuvo ahí |

Índice único parcial para impedir que un vehículo esté activo en dos
embarques a la vez:

```sql
CREATE UNIQUE INDEX shipment_vehicles_active_vehicle_uq
  ON public.shipment_vehicles (vehicle_id)
  WHERE removed_at IS NULL;
```

RLS:

- `shipments SELECT` → `has_permission('logistics.shipment.read')` **no
  aplica** (ver §2.1, es de fila): usar
  `EXISTS (SELECT 1 FROM shipment_vehicles sv WHERE sv.shipment_id = shipments.id AND sv.removed_at IS NULL AND can_access_vehicle_logistics(sv.vehicle_id)) OR get_my_role() IN ('admin','owner')`.
  En la práctica, para simplificar la política se resuelve así:
  `USING (public.get_my_role() IN ('admin','owner') OR EXISTS (SELECT 1 FROM public.shipment_vehicles sv WHERE sv.shipment_id = id AND sv.removed_at IS NULL AND public.can_access_vehicle_logistics(sv.vehicle_id)))`.
- `shipments INSERT/UPDATE/DELETE` → `has_permission('logistics.shipment.write')`.
- `shipment_vehicles SELECT` → `can_access_vehicle_logistics(vehicle_id)`.
- `shipment_vehicles INSERT/UPDATE/DELETE` → `has_permission('logistics.shipment.write')`.

### 3.6 `vehicle_state_requirements`

Qué documentos exige cada estado destino para poder entrar en él.

| Campo              | Tipo        | Notas                                                                                 |
| ------------------ | ----------- | ------------------------------------------------------------------------------------- |
| `id`               | uuid        | PK                                                                                    |
| `state_id`         | uuid        | FK `vehicle_states(id)` on delete cascade                                             |
| `document_type_id` | uuid        | FK `document_types(id)` on delete cascade                                             |
| `is_blocking`      | boolean     | default true — `false` = informativo (checklist, no bloquea `change_vehicle_state()`) |
| `notes`            | text        |                                                                                       |
| `created_by`       | uuid        |                                                                                       |
| `created_at`       | timestamptz |                                                                                       |

`UNIQUE (state_id, document_type_id)`.

RLS: `SELECT` → `true` (todo autenticado; forma parte de la configuración
visible, igual que `vehicle_states`/`vehicle_state_transitions`).
`INSERT/UPDATE/DELETE` → `has_permission('logistics.state_config.write')`
(es decir, **solo `owner`**, igual que `vehicle_states`/
`vehicle_state_transitions` hoy — consistencia deliberada, ver §9).

---

## 4. Cambio quirúrgico a `change_vehicle_state()`

Punto de inserción: **después** de resolver `v_allowed_roles` y validar el rol
del caller, **antes** del `update public.vehicles`. Así la validación de
documentos corre solo cuando la transición ya es válida en sí misma (estado
destino existe, transición permitida, rol autorizado) — no se malgasta el
chequeo de documentos en una transición que de todos modos iba a fallar.

```sql
  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles
  if v_caller_role not in ('owner', 'admin') then
    if not (v_caller_role = any(v_allowed_roles)) then
      raise exception 'Tu rol no tiene permiso para esta transición';
    end if;
  end if;

  -- NUEVO: requisitos documentales bloqueantes del estado destino
  declare
    v_missing text;
  begin
    select string_agg(dt.name, ', ' order by dt.name)
      into v_missing
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and not exists (
         select 1 from public.vehicle_documents vd
          where vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
            and vd.status = 'approved'
       );
    if v_missing is not null then
      raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing;
    end if;
  end;

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;
  -- (resto sin cambios)
```

- **Mensaje de error**: `'Faltan documentos obligatorios para "<estado>": <lista de tipos>'`
  — mismo estilo de excepción en español que el resto de la función
  (`raise exception` simple, sin código de error estructurado; el proyecto no
  usa `jsonb` de error en esta función).
- **Bloqueante vs. informativo**: `is_blocking = true` entra en el `NOT
EXISTS` de arriba; `is_blocking = false` **no se consulta en absoluto**
  dentro de `change_vehicle_state()` — es puramente para que la UI (checklist
  del estado, §6) muestre "recomendado, no cargado" sin impedir el cambio.
- **Por qué no rompe transiciones existentes**: si un estado no tiene ninguna
  fila en `vehicle_state_requirements`, `v_missing` es `NULL` (agregado sobre
  cero filas) y la condición no dispara. Los 15 estados sembrados hoy siguen
  funcionando exactamente igual hasta que alguien (el `owner`, único que puede
  escribir esta tabla) agregue requisitos explícitos.
- **Advisor y esta validación**: como advisor nunca tiene `allowed_roles` en
  los estados logísticos propuestos (§5.4), el chequeo de rol ya lo detiene
  antes de llegar a esta sección — la validación de documentos es
  efectivamente una segunda barrera solo relevante para `admin`/`owner`.

---

## 5. Seed de estados logísticos

### 5.1 Punto de partida: lo que ya existe

El seed actual (`01_base.sql`, 15 filas) ya cubre el ciclo completo, pero con
una granularidad pensada para "subasta → venta al cliente", no para
"logística de importación con chapería propia en Chile". Dos problemas
puntuales:

1. **"En tránsito" (id …005) es una caja negra** que hoy cubre grúa interna
   USA + warehouse + naviera + todo el trayecto hasta aduana boliviana en un
   solo estado. No hay forma de saber, mirando el timeline, si el vehículo
   está en el patio de Copart o ya cruzando el Pacífico.
2. **"En reparación / preparación" (id …008) está ubicado después de
   "Liberado de aduana" (…007)** — es decir, el seed actual asume que la
   reparación ocurre en Bolivia, después de nacionalizar. Esto **contradice
   el hecho de negocio confirmado**: la chapería es propia, está en Chile, y
   repara _antes_ de cruzar la frontera boliviana. Si se usa el seed tal cual,
   el timeline mentiría sobre cuándo se reparó el vehículo.

   > **Corrección aplicada (migración `20260731100001`).** La primera versión de
   > este diseño concluyó que …008 quedaba reemplazado por la chapería de Chile
   > y lo jubiló. Estaba mal: son dos etapas distintas y ambas hacen falta.
   >
   > - **Chapería en Chile** (estados nuevos 5 y 6): reparación _estructural_
   >   antes de cruzar, para que el vehículo entre a Bolivia sin daño.
   > - **Alistamiento en Bolivia** (el viejo …008): detailing, ajustes, taller
   >   por algo detectado al llegar, preparación previa a la entrega. **La
   >   cadena granular no lo reemplaza** — sin él, un vehículo que ya está en el
   >   patio de Santa Cruz y necesita taller no tiene a dónde ir.
   >
   > …008 vuelve a `is_active = true`, renombrado a **"Alistamiento /
   > preparación final"** (el nombre viejo era justamente lo que lo hacía
   > confundible con la chapería) y reubicado a `sort_order` 85, después de "En
   > patio" (80). Las transiciones `…009 → …008` y `…008 → …009` siguen vivas.
   > Solo quedan jubilados …005, …006 y …007.

### 5.2 Decisión: extender, no reescribir

No se eliminan ni se renombran los 15 estados existentes (`vehicle_states`
tiene FK `RESTRICT` desde `vehicle_state_history`/`vehicle_state_transitions`
— no se pueden borrar si ya fueron usados, y en este proyecto probablemente ya
lo fueron por datos de prueba). Se **insertan estados nuevos** entre "Subasta
ganada" (…003) y "En patio" (…009), con transiciones nuevas que los conectan
en la secuencia correcta, y las transiciones viejas que saltaban directo
(003→005, 005→006, 006→007, 007→008, 007→009, 008→009) se dejan de usar en la
práctica (nadie las dispara si la UI solo ofrece los estados vigentes) sin
borrarlas — quedan como agujero conocido y auditable, no como error de
integridad. La decisión de si vale la pena limpiarlas (con una migración de
datos que reasigne vehículos que ya estén en …005–…008 al estado granular
equivalente más cercano) es un **punto de decisión humana**, no algo que este
diseño resuelva (§9).

### 5.3 Estados nuevos propuestos (sort_order 31–39, entre 30 y 80)

Todos con `allowed_roles = '{}'::user_role[]` (vacío): ningún advisor
transiciona logística; `owner`/`admin` siempre pueden por la regla ya
existente en `change_vehicle_state()` ("owner y admin siempre pueden").

| #   | Nombre                                   | `sort_order` | Documento requerido para entrar (bloqueante) |
| --- | ---------------------------------------- | ------------ | -------------------------------------------- |
| 1   | Grúa a patio USA                         | 32           | —                                            |
| 2   | En patio/warehouse USA                   | 34           | Título de propiedad (`document_types`)       |
| 3   | Embarcado (naviera)                      | 36           | Bill of Lading                               |
| 4   | Arribado a puerto Chile                  | 38           | —                                            |
| 5   | En chapería (Chile)                      | 42           | Evidencia fotográfica **pre**-reparación     |
| 6   | Chapería finalizada / control de calidad | 44           | Evidencia fotográfica **post**-reparación    |
| 7   | En tránsito terrestre a Bolivia          | 46           | —                                            |
| 8   | En nacionalización (aduana Bolivia)      | 52           | MIC/DTA, DUI                                 |
| 9   | RUAT en trámite                          | 54           | —                                            |

Transiciones nuevas: `003 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 009`
(lineal). "En patio" (…009) sigue siendo el estado donde hoy conecta con
"Reservado"/"Pago parcial"/"Pago completo"/"En proceso de entrega"/"Entregado"
— esos 6 estados finales **no cambian**, siguen sirviendo tal cual.

El camino completo queda entonces: **chapería en Chile → tránsito terrestre →
nacionalización → RUAT → En patio → (opcional) Alistamiento / preparación final
→ estados de venta**. El alistamiento es un desvío opcional desde "En patio" y
vuelve a él (`…009 ⇄ …008`), no un eslabón de la cadena lineal.

**Justificación de la granularidad**: 9 estados nuevos, uno por
hito-con-costo-o-documento-propio (grúa, patio, naviera, arribo, chapería×2,
tránsito terrestre, aduana, RUAT). No se desglosa más (p. ej. no hay un estado
por cada trámite de aduana) porque `vehicle_state_history` ya da el
timestamp exacto de entrada a cada uno — más estados sin un evento
diferenciado detrás (costo, documento, responsable, o alerta) sería ruido en
el tablero kanban, no señal. Tampoco se colapsa más: separar "Chapería" de
"Chapería finalizada" es lo que permite adjuntar evidencia pre/post distinta y
medir cuánto tardó realmente el reacondicionamiento (dato que alimenta el
costeo de futuras compras de vehículos con daño similar).

No se agrega un estado para "vehículo con daño rechazado" — por hecho de
negocio (§3 del prompt) el daño nunca bloquea la compra, solo alimenta el
costo; no hay bifurcación de estado que modelar ahí.

---

## 6. Costo real vs. cotizado

### 6.1 Fuente de verdad de cada lado

- **Cotizado**: la última `quote` con `status='active'` de ese vehículo (igual
  criterio que `get_vehicle_estimate()`, que ya existe). Se usa
  `computed_total_usd` como base — es el total en USD sin depender de qué TC
  boliviano esté vigente hoy, evitando que el margen "se mueva" solo porque
  cambió el TC de referencia después de vender.
- **Real**: `SUM(vehicle_expenses.amount_usd)` (columna generada, ya
  convertida con el TC snapshot de cada gasto — ver §3.4) sobre filas con
  `deleted_at IS NULL`, separado en `external` e `internal`.

### 6.2 Función

```sql
CREATE OR REPLACE FUNCTION public.get_vehicle_margin(p_vehicle_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'quote_id',           q.id,
    'quoted_total_usd',   q.computed_total_usd,
    'real_cost_usd',      COALESCE(e.total_usd, 0),
    'real_external_usd',  COALESCE(e.external_usd, 0),
    'real_internal_usd',  COALESCE(e.internal_usd, 0),
    'margin_usd',         q.computed_total_usd - COALESCE(e.total_usd, 0)
  )
  FROM (
    SELECT * FROM public.quotes
    WHERE vehicle_id = p_vehicle_id AND status = 'active'
    ORDER BY created_at DESC LIMIT 1
  ) q
  LEFT JOIN LATERAL (
    SELECT
      SUM(amount_usd) AS total_usd,
      SUM(amount_usd) FILTER (WHERE kind = 'external') AS external_usd,
      SUM(amount_usd) FILTER (WHERE kind = 'internal') AS internal_usd
    FROM public.vehicle_expenses
    WHERE vehicle_id = p_vehicle_id AND deleted_at IS NULL
  ) e ON true;
$$;
```

`SECURITY DEFINER` porque cruza `quotes` (RLS propia) y `vehicle_expenses`
(RLS propia) en una sola llamada — mismo criterio que `get_vehicle_estimate()`.
El **gate de acceso está en quién puede llamarla**, no en la función: se
expone únicamente desde una `query` server-only que verifica
`has_permission('logistics.margin.read')` antes de invocarla (no se le agrega
un chequeo de permiso _dentro_ de la función SQL, para no duplicar la
autorización en dos capas — sigue el mismo patrón que
`update_quote_constants()`, que confía en que la capa de `actions/` ya validó).

### 6.3 Multi-moneda y el TC unificado de junio 2026

- `vehicle_expenses.exchange_rate_applied` es un **snapshot por fila**, no una
  referencia viva a `app_settings`. Igual que `quotes.unified_dollar`, el
  valor con el que se cargó un gasto en bolivianos hace un año no cambia
  aunque el TC de referencia se corrija hoy — el margen histórico de un
  vehículo ya entregado no debe moverse retroactivamente.
- El formulario de carga de gasto (§7) **prellena**
  `exchange_rate_applied` con `app_settings.quote_unified_dollar` (el TC
  unificado vigente) pero permite editarlo fila por fila, para el caso de un
  gasto puntual con un TC distinto (p. ej. una transferencia bancaria con
  spread propio).
- Los costos internos de chapería (`kind='internal'`) **entran al cálculo de
  margen en pie de igualdad con los externos** — es la corrección explícita
  que pide el hecho de negocio: si se excluyeran, el margen real de un
  vehículo reparado saldría artificialmente alto. Lo único que los distingue
  es la ausencia de `contact_company_id`/comprobante — la mano de obra y
  repuestos propios se registran igual en USD/BOB con su categoría
  (`expense_categories`, p. ej. "Chapería — mano de obra", "Chapería —
  repuestos").

---

## 7. Superficie de UI

No se describen componentes, solo patrón + dónde cuelga cada pantalla.

| Pantalla                                                          | Patrón existente                                                                                                                                                                                                                                                                                                                                                                                        | Notas                                                                                                                                                                                                                    |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Tablero de operaciones por fase**                               | Grid de `Card` agrupadas por `vehicle_states.name` (columnas tipo kanban), cada card clicable → un único `Drawer` "quick view" montado fuera del `.map()`, estado `selected` — mismo esqueleto que `vehicle-list/vehicles-list-client.tsx`                                                                                                                                                              | Filtro superior con `FilterBar` atado a `searchParams` (fase, puerto, embarque). El drawer reutiliza `DetailTabs` con tabs Resumen/Documentos/Gastos/Timeline, fetch on-demand por tab igual que `vehicle-quick-drawer/` |
| **Ficha logística del vehículo** (timeline + documentos + gastos) | Página nueva bajo `/logistica/vehiculos/[id]`, Server Component que llama `queries/` y reparte a secciones — mismo esqueleto que `vehiculos/[id]/page.tsx`. Timeline = lectura directa de `vehicle_state_history` (ya existe, no se crea tabla nueva) renderizado con `StatePill` por hito. Documentos y Gastos: `AccordionSection` por categoría o tabla simple con botón "+ Agregar" que abre `Modal` | Coexiste con `/vehiculos/[id]` (que sigue siendo la ficha comercial); esta es la ficha _operativa_, con link cruzado en ambos sentidos                                                                                   |
| **Gestión de embarques**                                          | Listado = grid/lista de cards clicables (`shipments`) + `Drawer` con tabs Resumen/Vehículos consolidados/Documentos. Alta/edición de embarque → `Modal` con formulario corto (referencia, naviera vía combobox sobre `contact_companies`, puertos origen/destino vía combobox sobre `ports`)                                                                                                            | Agregar/quitar vehículo del embarque = acción dentro del drawer, con buscador tipo `VehicleCombobox` (ya existe, reutilizable tal cual)                                                                                  |
| **Panel de nacionalización**                                      | Vista filtrada del tablero de operaciones (mismo componente, filtro fijo a los estados "En nacionalización"/"RUAT en trámite") + `AccordionSection` de documentos MIC/DTA/DUI/RUAT por vehículo                                                                                                                                                                                                         | No es pantalla nueva — es un filtro guardado del tablero, evita duplicar el patrón                                                                                                                                       |
| **Control de costos reales vs. cotizados**                        | Tabla con `PaginationBar` (server-driven, `searchParams`), una fila por vehículo: cotizado, real externo, real interno, margen — coloreado con `StatePill`-like badge (verde/rojo) según margen positivo/negativo                                                                                                                                                                                       | Solo visible si `has_permission('logistics.margin.read')` desde la `query`; si no, la ruta no debería ni renderizar el link en el nav                                                                                    |
| **Vista del asesor (solo lectura)**                               | Reutiliza la ficha logística del vehículo (misma página), pero **sin** los botones de "+ Agregar gasto/documento" ni "Cambiar estado" — la `query` de datos ya filtra por `can_access_vehicle_logistics()` vía RLS, así que un advisor que entra a la URL de un vehículo ajeno recibe 404/vacío por RLS, no por chequeo de UI                                                                           | Consistente con "no consultar Supabase desde componente": el permiso de escritura se decide en el Server Component antes de pasar props (`canWrite = has_permission(...)` resuelto en la `query`, no en el cliente)      |

Todas las mutaciones (`actions/` nuevas en una feature `logistica`) siguen el
patrón dual: `revalidatePath(...)` en el servidor + `router.refresh()` en el
cliente tras el `toast`.

---

## 8. Alertas

Usando `notifications` (tabla existente) + push ya cableado. Priorizado por
costo evitado, no por completitud:

1. **Documento bloqueante próximo a vencer o faltante antes de una transición
   inminente** (p. ej. vehículo en "Chapería finalizada" sin evidencia
   post-reparación cargada) → notifica a `admin,owner` cuando el vehículo
   lleva más de N días en un estado sin cumplir el requisito del _siguiente_
   estado. Evita el costo de un vehículo varado en aduana por falta de MIC/DTA.
2. **Gasto cargado que excede el cotizado** (margen del vehículo pasa a
   negativo al insertar un `vehicle_expense`) → notificar a `owner`
   inmediatamente (trigger `AFTER INSERT/UPDATE` en `vehicle_expenses` que
   llama `get_vehicle_margin()` y compara). Es la alerta de mayor valor: costo
   evitado directo, detecta el problema en el momento de cargar el gasto, no
   al cierre de mes.

   > **Requiere anti-spam (agregado en la implementación SQL, julio 2026).**
   > Tal como está descrita, esta alerta notificaría en **cada** gasto cargado
   > mientras el margen siga negativo: un vehículo con diez gastos posteriores
   > al cruce a rojo genera diez notificaciones por el mismo hecho. El proyecto
   > ya tiene el patrón resuelto en dos lugares y hay que reusarlo:
   > `notify_duplicate_lead_attempt()` (ventana de 30 minutos) y
   > `notify_auctions_ending_soon()` (ventana de 2 horas) suprimen la
   > notificación si ya existe una equivalente dentro de la ventana. La alerta
   > de margen negativo debe hacer lo mismo —buscar en `notifications` una
   > notificación previa del mismo tipo para el mismo `vehicle_id` dentro de la
   > ventana y no re-emitir— antes de implementarse. Sin eso, degrada la señal
   > de todas las demás alertas.

3. **Vehículo estancado en un estado** (sin cambio de estado en más de X días,
   configurable por estado) → recorre `vehicle_state_history` (ya existe) vía
   cron análogo a `notify_auctions_ending_soon()`; notifica a `admin,owner`.
4. **Embarque con ETA vencida y no marcado `arrived`** → mismo patrón cron,
   notifica a `admin,owner`.
5. **Cambio de estado logístico al advisor dueño del lead** — ya sale gratis:
   `notify_vehicle_state_change()` **ya notifica al `created_by`** del
   vehículo si no es admin/owner. No hay que construir nada nuevo para que el
   asesor se entere de que "su" vehículo avanzó.

No se propone alerta de "documento informativo faltante" (`is_blocking =
false`): por definición no bloquea nada, y notificar sobre checklist
opcional degrada la señal de las alertas que sí importan.

---

## 9. Decisiones que tomé y por qué

- **`has_permission()` no cubre el cambio de estado.** Se pudo envolver
  `change_vehicle_state()` en un permiso `logistics.state.transition`
  genérico, pero la función ya resuelve autorización por transición
  específica (más fino que cualquier permiso binario). Envolverlo hubiese
  significado dos capas de autorización compitiendo por la misma decisión.
  Se sacrifica "todo pasa por `has_permission()`" a cambio de no duplicar
  lógica que ya funciona.
- **Lectura de fila vía `can_access_vehicle_logistics()`, no vía
  `has_permission()` parametrizado con `vehicle_id`.** Se pudo diseñar
  `has_permission(p_key text, p_vehicle_id uuid default null)`, pero eso
  mezclaría dos responsabilidades (rol puro vs. rol+fila) en una firma, y
  ninguna función existente en el proyecto lo hace así (`can_access_lead`,
  `can_access_contact_company` son funciones propias, separadas de
  `get_my_role()`). Se prioriza consistencia con el estilo ya validado del
  proyecto sobre una firma más "unificada" en el papel.
- **`vehicle_state_requirements` solo editable por `owner`.** Podría haber
  sido `admin,owner` como la mayoría de catálogos, pero `vehicle_states`/
  `vehicle_state_transitions` **ya son owner-only** en este proyecto —
  extender la máquina de estados (que es lo que hace agregar un requisito)
  se mantiene bajo el mismo dueño que la máquina misma. Inconsistencia
  evitada: que un `admin` pueda bloquear una transición que no puede
  configurar directamente sería confuso.
- **No se elimina ninguno de los 15 estados sembrados hoy.** Tres de ellos
  (`…005` En tránsito, `…006` En aduana, `…007` Liberado de aduana) quedan
  reemplazados por la cadena granular; en vez de borrarlos (imposible:
  `vehicle_state_history` los referencia sin `ON DELETE` y
  `vehicles.auction_auto_state_id` es `ON DELETE RESTRICT`) se agregó
  `vehicle_states.is_active` y se marcan como inactivos: dejan de ofrecerse
  como destino, pero siguen siendo legibles y válidos como estado actual de
  vehículos históricos. **`…008` no entra en ese grupo** — es el alistamiento
  en Bolivia, que la cadena granular no reemplaza (ver la corrección en §5.1).
- **`vehicle_expenses.amount_usd` es columna generada, no calculada en la
  query.** Mismo criterio que columnas `computed_*` de `quotes`: el proyecto
  ya prefiere snapshot/precálculo en escritura sobre recálculo en lectura
  cuando el insumo (TC) es histórico.
- **Costos internos y externos en la misma tabla (`kind` como discriminador),
  no en dos tablas separadas.** Se evaluó separar `vehicle_expenses_external`
  / `vehicle_expenses_internal`, pero ambas comparten categoría, moneda,
  fecha y vehículo — el único campo verdaderamente distinto es
  `contact_company_id`/comprobante. Una tabla con constraint condicional es
  menos superficie que dos tablas + una vista que las una para el cálculo de
  margen.
- **RHD (volante a la derecha) no se modela como columna ni regla en esta
  fase.** El prompt pide dejarlo configurable, no hardcodeado, pero no hay
  todavía una regla que codificar (es una pregunta sin responder por el
  despachante) — se deja fuera del modelo de datos por completo en vez de
  agregar una columna `is_rhd_allowed` sin uso. Cuando se resuelva, probablemente
  entre como un campo más de `vehicle_state_requirements` o una regla en
  `tax_vehicle_types`, no se anticipa la forma exacta.

---

## 10. Preguntas abiertas (ordenadas por cuánto cambian el diseño)

1. **¿La conversión de volante a la izquierda debe hacerse en Zona Franca
   Industrial boliviana?** Si la respuesta es sí y esta empresa repara en
   Chile (no en Bolivia), **no podrían comprar vehículos RHD en absoluto**,
   lo cual eliminaría la necesidad de cualquier regla configurable al
   respecto — cambiaría de "regla configurable" a "bloqueante de compra fijo"
   (como VIN alterado o título no exportable), y probablemente merecería una
   columna en `vehicles` o una regla en la validación de captura manual, no
   en logística. Pendiente de confirmar con el despachante, como ya señala
   el prompt.
2. ~~**¿Qué se hace con los 4 estados que el seed granular deja huérfanos?**~~
   **RESUELTA.** El negocio confirmó que no hay vehículos en esos estados en
   producción. `…008` resultó no ser huérfano y se reinstaló como
   "Alistamiento / preparación final" (§5.1). Los otros tres quedan con
   `is_active = false` (migración `20260731090007`), sin borrarse. Los dos
   vehículos del seed de prueba que sí estaban en `…005`/`…006` se reapuntaron
   a `…018` Embarcado (naviera) y `…023` En nacionalización, respectivamente
   (migración `20260731100002` + los seeds de `supabase/seed/`).
3. **¿Un vehículo puede tener más de un documento `approved` vigente por
   tipo, o el nuevo reemplaza al viejo?** El modelo actual (§3.3) permite
   historial de reintentos sin marcar cuál es "el vigente" más allá de "el
   `approved` más reciente". Si hace falta un solo vigente explícito, agregar
   `is_current boolean` con un índice único parcial es trivial, pero cambia
   la forma de `change_vehicle_state()` (el `NOT EXISTS` tendría que filtrar
   por `is_current` en vez de por fecha).
4. **¿Los 6 estados finales de venta (Reservado → Entregado) deberían
   moverse también a granularidad logística**, o quedan tal cual porque son
   "comerciales" y no "operativos"? Este diseño asume que no se tocan (son
   post-entrega física de la mercadería importada, ya cubiertos por
   `vehicle_payments`/`vehicle_reservations`), pero no fue confirmado
   explícitamente en el prompt.
5. **¿`expense_categories` necesita un flag `applies_to` (usa/china)** como
   lo tiene el cotizador (`import_source`)? Si los gastos reales de una
   importación China difieren estructuralmente de una USA (además de lo
   obvio: no hay grúa de subasta), podría hacer falta — no se agregó porque
   el prompt no distingue el flujo logístico por origen, solo el cotizador.
