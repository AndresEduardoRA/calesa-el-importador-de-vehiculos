# Buscador global en el header — diseño

**Estado**: **implementado el 2026-08-28** en su capa de datos —
`supabase/migrations/20260828080000_search_global.sql` y
`src/features/buscador/`. Falta la UI (§5.4, §6, §8.4): el header no está
tocado y no hay página de resultados.

**Cuatro cambios sobre lo que decidía este documento**, decididos al
implementar y marcados en su sección con «⚠ AL IMPLEMENTAR»:

1. **Cotizaciones quedan FUERA de la v1** (§3.2, §10.2).
2. El ámbito de leads es un **booleano** `p_own_only`, no `p_advisor_id uuid`
   (§9.2).
3. Los RPC devuelven un **`RETURNS TABLE` con columnas enumeradas**, no
   `SETOF leads_safe` (§9.2).
4. De los cinco índices del §9.1 **se creó uno solo**, con medición (§9.1).

**Estado del §12**: pasos 1–3 cerrados; el paso 4 (índices + RPC) y la mitad
del 5 (la feature, sin UI) son este cambio.

**Alcance**: un campo de búsqueda en `topbar-app.tsx` que abre un panel con
resultados de varias entidades a la vez, acotados a lo que el usuario que
busca puede ver.

---

## 0. Por qué esto es difícil acá

Un buscador global es, en el fondo, **una sola pregunta hecha contra ocho
reglas de visibilidad distintas**. En este repo la visibilidad no es uniforme
y no vive en un solo lugar:

- Cinco tablas de negocio tienen `SELECT ... USING (true)`: cualquier
  autenticado las lee enteras.
- Los leads sí están acotados por RLS, pero el acotamiento **tiene un bypass
  de `admin`/`owner` que la perspectiva simulada no puede tocar**, porque la
  cookie de perspectiva no llega a la base.
- El teléfono de un lead se enmascara con una función `SECURITY DEFINER`
  dentro de una vista `security_invoker` — es decir, la fila es visible pero
  una de sus columnas no.
- Dos campos internos (`min_price_usd`, `note` de Oficina) están protegidos
  **únicamente por la lista de columnas del `SELECT`** en la capa de consulta.
- Una columna denormalizada (`last_follow_up_summary`) **había perdido** la
  regla de su tabla de origen (cerrado el 2026-08-28, §11 F2: dejó de ser una
  copia). El caso queda descrito acá porque es el que enseña la diferencia
  entre una columna correlacionada y una copiada — ver §8.6.

Un buscador que no distinga estos casos no falla ruidosamente: devuelve de
más y nadie se entera, porque el usuario no sabe qué no debería haber visto.

---

## 1. Inventario real de visibilidad

Todo lo de esta sección está verificado contra las migraciones y el código, no
inferido.

### 1.1 Las cuatro formas de visibilidad que conviven

| Forma                         | Mecanismo                                                    | Ejemplos                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Abierta**                | `SELECT ... USING (true)`                                    | `vehicles`, `quotes`, `quote_comments`, `quote_attachments`, `catalog_vehicles`, `catalog_vehicle_images`, `catalog_vehicle_files`, `office_vehicles`, `office_vehicle_images`, `profiles`, `app_settings`, `pipelines`, `lead_origins`, `quote_formula_versions`                     |
| **B. Acotada por fila (RLS)** | predicado con `can_access_lead()` / `has_permission()` / rol | `leads`, `lead_phones`, `follow_ups`, `opportunities`, `sales`, `vehicle_interests`, `vehicle_leads`, `events`, `shipments`, `customs_declarations`, `vehicle_documents`, `vehicle_expenses`, `contact_companies`, `contact_people`, `quote_revisions`, `quote_reports`, `audit_logs` |
| **C. Privada por usuario**    | `user_id = auth.uid()`                                       | `lead_favorites`, `lead_strikethroughs`, `visited_items`, `quote_favorites`, `lead_tags`, `notifications`, `push_subscriptions`, `help_link_hidden`                                                                                                                                   |
| **D. Por columna, sin RLS**   | lista explícita de columnas en `queries/`                    | `office_vehicles.min_price_usd` / `.note`; (y `catalog_vehicles.purchase_price_china`, hoy sin ningún gate)                                                                                                                                                                           |

La forma **D** es la única que **no tiene piso en la base de datos**. Es la que
un buscador rompe más fácil, porque `select('*')` es lo natural de escribir.

### 1.2 `leads_safe` y el teléfono

`leads_safe` es `security_invoker='true'` sobre `leads`, con `WHERE deleted_at
IS NULL`. Hereda la policy `"leads: leer"`:

```
deleted_at IS NULL
AND ( get_my_role() IN ('admin','owner')     ← bypass
      OR created_by = auth.uid()
      OR can_access_lead(id) )               ← lead_advisors sin revoked_at
```

El teléfono es aparte y **más estricto que la fila**:

- `primary_phone` en la vista no es la columna: es
  `get_lead_phone(l.id)`, `SECURITY DEFINER`, que devuelve el número completo
  **sólo** si el llamante tiene fila activa en `lead_advisors` — y devuelve
  `mask_phone()` a **todos los demás, incluidos `admin` y `owner`**.
- `phone_visible` es la bandera correlacionada que dice cuál de las dos cosas
  te tocó.
- `get_lead_phones()` aplica la misma regla a los teléfonos auxiliares, y
  `lead_phones` tiene su propia policy (`"lead_phones: leer con acceso
activo"`).

**Consecuencia para el buscador**: hay una fila visible cuyo campo más
identificatorio está enmascarado incluso para el dueño de la empresa. Ver
decisión 6.

### 1.3 El bypass de admin y la perspectiva simulada

`getPerspective()` (`src/lib/layout/perspective.ts`) resuelve una cookie
clampeada por dominancia de permisos. **Esa cookie no viaja a la base y no
puede hacerlo**: el JWT es el mismo, y `my_effective_permissions()` documenta
explícitamente que «la perspectiva es simulación de UI; RLS evalúa siempre el
rol real».

Por eso el acotamiento del asesor simulado vive en la **capa de consulta**:

- `getLeadsListScope()` deriva `advisorScopeId = isAdmin ? null : profile.id`
  **en el servidor** (`lead-scope.ts`).
- `getOwnedLeadIds()` reproduce el predicado de `"leads: leer"` **sin su
  bypass**: `created_by` ∪ `lead_advisors` vigente.
- Lo consumen `getLeadsList`, `getLeadDetail`, `getPipelineBoardData` y la
  server action `loadMoreLeads` — que **vuelve a derivar el ámbito en el
  servidor** en vez de recibirlo del browser, precisamente porque la RLS no
  frenaría a un asesor que se pidiera el listado completo.

**Lo que hoy no está cubierto por ese ámbito**: `/vehiculos`, `/cotizaciones`,
`/catalogo` — sus tablas son forma **A**, así que no hay nada que acotar; el
bypass de admin es irrelevante ahí porque el asesor ya ve todo.

### 1.4 Datos privados por usuario, y cómo llegan a `leads_safe`

`lead_favorites`, `lead_strikethroughs` y `visited_items` son forma **C**:
policy `user_id = auth.uid()` para las tres operaciones, **sin excepción para
admin/owner** (el `COMMENT` de `visited_items` lo dice literal: «es ayuda de
interfaz personal, no dato de negocio»).

Las dos primeras se exponen en `leads_safe` como `is_favorite_by_me` /
`is_struck_by_me`: **subconsultas correlacionadas contra `auth.uid()`**, no
copias. Se recalculan por lector en cada `SELECT`, así que no pueden
desincronizarse y son inmunes a la perspectiva simulada (un admin simulando
asesor ve _sus_ favoritos, no los del asesor). Correcto tal como está.

### 1.5 Márgenes, constantes y datos de subasta

Lo que un asesor **no** ve igual que un dueño:

- `get_vehicle_margin()` — costo real vs. cotizado vs. precio de venta.
  `SECURITY DEFINER` **con chequeo interno**: exige
  `has_permission('logistics.margin.read')` y levanta `'Sin permisos'`. Su
  `COMMENT` explica por qué el chequeo no puede delegarse a `queries/`:
  PostgREST expone la función al navegador.
- `vehicle_expenses`, `vehicle_documents`, `shipments`,
  `customs_declarations` — forma **B** por `has_permission('logistics.*')` o
  `can_access_vehicle_logistics()` por vehículo.
- `sales` — forma **B** (admin/owner, o `advisor_id`, o `can_access_lead`).

Lo que un asesor **sí** ve igual que un dueño, aunque suene raro:

- **Toda la cotización**: `quotes` es forma **A**. `auction`, `computed_*`,
  `constants_snapshot`, `discount_usd`, `special_usa_account` — todo, de
  todos.
- **Todo el vehículo de subasta**: `vehicles` es forma **A**.
  `buy_now_price`, `estimated_retail_value`, `vin`, `source_url`.
- **Las constantes del cotizador**: `app_settings` es forma **A**, y
  `quote_formula_versions` también — incluidas las versiones `draft` y
  `archived`.
- **`catalog_vehicles.purchase_price_china`** — el costo de compra en China.
  Forma **A**, y además **se renderiza sin ninguna condición de rol** en
  `quote-catalog-card.tsx:51` y `catalog-detail-body.tsx:88`.

### 1.6 Borrado suave y las vistas que ya lo filtran

Catorce tablas tienen `deleted_at`: `leads`, `vehicles`, `quotes`,
`opportunities`, `sales`, `events`, `follow_ups`, `vehicle_follow_ups`,
`vehicle_leads`, `vehicle_documents`, `vehicle_expenses`, `vehicle_payments`,
`quote_comments`, `vehicle_state_transitions`.

Quién filtra qué:

- **La propia policy**, en la mayoría: `"leads: leer"`, `"vehicles: leer todos
autenticado"`, `"follow_ups: leer"`, `"opportunities: leer"`, `"sales:
leer"`, `"events: leer"`, `"vehicle_documents: leer"`, `"vehicle_expenses:
leer"` incluyen `deleted_at IS NULL`.
- **La vista**, además: `leads_safe` tiene su propio `WHERE deleted_at IS
NULL`; `logistics_vehicles_scoped` y `quote_picker_vehicles` exponen
  `deleted_at` para que quien consulte filtre.
- **`quotes` NO lo filtra en su policy** — es `USING (true)` a secas. Las
  cotizaciones borradas se filtran en `queries/`.

**Regla para el buscador**: preferir siempre la vista `*_safe` o el RPC
existente sobre la tabla cruda, y donde no haya (cotizaciones), filtrar
`deleted_at` explícitamente. Un resultado que apunta a una entidad borrada es
un `notFound()` con extra pasos.

### 1.7 Archivados: tres casos, tres respuestas

- **Orígenes de lead archivados** (`lead_origins.is_active = false`): siguen
  siendo legibles (`"lead_origins: leer autenticado" USING (true)`) y el
  `LEFT JOIN` de `leads_safe` **no los filtra, a propósito**. Un lead que ya
  tenía un origen archivado lo sigue mostrando con su label y su color. El
  buscador hereda esto sin tocar nada: correcto.
- **Versiones de fórmula archivadas** (`quote_formula_versions.status =
'archived'`): legibles por cualquier autenticado. **No entran al buscador**
  — son configuración (§2.3).
- **Fichas técnicas del catálogo** (`catalog_vehicle_files`): bucket privado
  `catalog-files`, filas con `SELECT USING (true)` a propósito («la ficha
  técnica es material de venta»), escritura sólo admin/owner. Los archivos se
  sirven con `createSignedUrl()`. **No entran al buscador en v1**: buscar
  dentro de un PDF es otro problema; buscar por `filename` es de valor
  marginal.

### 1.8 Lo que no aparece nunca

Sin excepción, sin bandera de configuración, sin "salvo para el owner":

- **`audit_logs`** — su propia policy ya lo acota (owner lee todo; admin lee
  sólo lo que no hizo un owner), pero el buscador **no lo consulta**. El
  registro de auditoría se lee desde su pantalla o no se lee.
- **Configuración**: `app_settings`, `quote_formula_versions`,
  `quote_depreciation_factors`, `tax_*`, `transport_*`, `ports`,
  `vehicle_states`, `document_types`, `permissions`, `roles`,
  `role_permissions`, `pipelines`, `pipeline_stages`. Buscar configuración es
  navegar a Configuración.
- **Datos de otros usuarios**: `profiles` es forma **A** e incluye `phone` y
  `email`. Un buscador de personas internas es una decisión de producto, no
  un efecto colateral de "buscar en toda la app". Fuera de la v1.
- **Notificaciones**: son propias por RLS, pero son una bandeja, no un
  catálogo. Tienen su propia pantalla.
- **Datos privados por usuario** (forma **C**): no son entidades buscables.
  «Mis favoritos» es un filtro del listado de leads, no un tipo de resultado.

---

## 2. Decisión 1 — Cómo se ejecuta la búsqueda

### 2.1 Recomendación

**N consultas paralelas, una por entidad, todas `SECURITY INVOKER`**,
orquestadas desde una única server action en `src/features/buscador/`.

- **No** hay índice único de búsqueda.
- **No** hay vista materializada.
- **No** hay RPC con `UNION`.
- **No** hay ninguna función `SECURITY DEFINER` nueva.

La orquestación es un `Promise.all` de 5 lecturas, cada una contra la vista o
el RPC que esa entidad ya usa. Es el mismo patrón que `getOwnedLeadIds()` y
`getLeadsListScope()` ya aplican.

### 2.2 Cómo evita ser `SECURITY DEFINER`

No lo evita con una precaución: **no lo necesita nunca**, porque cada consulta
corre contra la RLS del llamante y esa RLS ya sabe la respuesta.

El repo ya tiene los dos buscadores que hacen exactamente esto:

- **`search_leads(p_q, p_limit)`** — `LANGUAGE sql STABLE`, **sin**
  `SECURITY DEFINER`, `RETURNS SETOF leads_safe`, y `leads_safe` es
  `security_invoker='true'`. La RLS de `leads` se evalúa fila por fila con la
  identidad del que llama.
- **`search_quote_vehicles(...)`** — `LANGUAGE sql STABLE`, invoker, sobre
  `quote_picker_vehicles` (`security_invoker='on'`). Su `COMMENT` lo dice:
  «SECURITY INVOKER: respeta el RLS del usuario».

El buscador global **es la composición de estos dos, más tres iguales**. No
es una pieza nueva de arquitectura.

### 2.3 Por qué no un índice único ni una vista materializada

Las dos opciones tienen el mismo defecto de fondo: **materializan en una sola
tabla filas de entidades cuyas reglas de visibilidad son incompatibles entre
sí**. Para poder filtrar esa tabla habría que reimplementar cada predicado de
RLS _adentro_ del índice.

Eso es una **segunda representación escribible de la autorización** — el modo
de falla que este repo ya rechazó tres veces documentadas: `ROLE_GATE`, el
veredicto contra el token hook (`docs/rbac/00-diseno-rbac.md` §5.3) y
`CHINA_CONSTANT_KEYS`. Con una diferencia agravante: cuando se desincronizan
las constantes de una fórmula, el cotizador muestra una tarjeta de error;
cuando se desincroniza un índice de permisos, **el buscador devuelve de más y
funciona perfecto**.

La vista materializada suma un problema propio: **se refresca**. `lead_advisors`
cambia con `share_lead()`, `unshare_lead()`, `transfer_lead_ownership()`,
`reassign_advisor()` y `acquire_inactive_lead()`. Entre dos refrescos, el
buscador muestra un lead que el usuario perdió hace diez minutos — o le
esconde uno que acaba de recibir. La primera mitad es una fuga; la segunda es
un bug de soporte imposible de reproducir.

### 2.4 Por qué no una RPC con `UNION` en `SECURITY DEFINER`

Sería, literalmente, la superficie de fuga más grande de esta aplicación: **una
sola función que lee ocho tablas con los privilegios de `postgres` y devuelve
un conjunto que el llamante no nombró.**

- Un `OR` con la precedencia equivocada dentro de una rama del `UNION` abre
  esa entidad entera. No hay error, no hay excepción, no hay diferencia
  visible.
- Cada entidad nueva que alguien agregue después es una rama nueva que hay
  que acordarse de acotar. El default de olvidarse es "abierto".
- No se puede verificar desde afuera: para saber si filtra bien hay que releer
  el cuerpo entero contra las ocho policies, cada vez que cambia cualquiera de
  las dos cosas.

**La regla que este repo ya sigue, y que conviene escribir**: `SECURITY
DEFINER` está bien para **decidir un permiso** (`can_access_lead`,
`has_permission`, `my_permissions`) o para **operar sobre una fila que el
llamante nombró por id** (`get_lead_phone`, `get_vehicle_margin`,
`toggle_lead_favorite`, `change_vehicle_state`). Nunca para **devolver un
conjunto que el llamante no nombró**. Un buscador devuelve conjuntos por
definición: por eso no puede ser `DEFINER`.

El contraejemplo que confirma la regla es `get_vehicle_margin()`: es `DEFINER`,
pero (a) recibe un `p_vehicle_id` concreto, (b) chequea
`has_permission('logistics.margin.read')` **adentro**, y (c) devuelve un solo
objeto. Ninguna de las tres cosas es cierta en un buscador.

### 2.5 El costo que sí paga esta decisión

Cinco viajes a la base por búsqueda en vez de uno. Mitigación: `Promise.all`,
`limit 5` por entidad, **cero `count: 'exact'`** (§7.4), y el piso de 3
caracteres que garantiza que los índices trigram se usen. Con esos cuatro, las
cinco consultas son índice-only y baratas; el cuello es la latencia de red,
que el paralelismo ya resuelve.

Es un costo real y se acepta a cambio de que **no exista un solo lugar donde
un error de una línea abra toda la base**.

---

## 3. Decisión 2 — Qué entidades entran en la v1

### 3.1 Criterio

Entra una entidad si cumple **las tres**:

1. Tiene una pantalla de destino con permalink estable.
2. Su regla de visibilidad es **una sola** y ya está implementada en un lugar
   reutilizable tal cual (una policy, una vista `security_invoker`, o un
   helper de `queries/`).
3. Su texto buscable **no es** dato sensible ni texto libre sin clasificar.

### 3.2 Entran (5 según este diseño — **4 en lo implementado**)

> ⚠ **AL IMPLEMENTAR: cotizaciones quedaron fuera de la v1**, contra lo que
> recomienda la tabla de abajo y el §10.2.
>
> El motivo: la policy `"quotes: leer"` es `USING (true)` — la misma que hace
> enumerables los ids de leads en F3. Si el recorte de qué cotizaciones ve un
> asesor vive **sólo en la consulta de la pantalla**, un buscador que las
> incluya sirve por otra puerta lo que esa pantalla recorta. El §10.2 pesaba
> «no agrega riesgo porque no filtra nada» contra «normaliza mostrar
> cotizaciones ajenas»; lo que faltaba en esa balanza es que el buscador no
> hereda el recorte de `/cotizaciones` porque ese recorte no existe en la base.
>
> **Entran cuando esa regla esté en la base**, no antes.

| Entidad              | Fuente                                              | Regla que la protege                             |
| -------------------- | --------------------------------------------------- | ------------------------------------------------ |
| **Leads**            | RPC nuevo `search_leads_scoped` sobre `leads_safe`  | RLS `"leads: leer"` + ámbito del asesor simulado |
| **Vehículos**        | RPC nuevo `search_vehicles_global` sobre `vehicles` | RLS `USING (true)` + `deleted_at IS NULL`        |
| **Cotizaciones**     | RPC nuevo `search_quotes_basic`                     | RLS `USING (true)` + `deleted_at IS NULL`        |
| **Catálogo China**   | RPC nuevo `search_catalog_vehicles`                 | RLS `USING (true)`                               |
| **Catálogo Oficina** | RPC nuevo `search_office_vehicles`                  | RLS `USING (true)` + **columnas publicables**    |

Los cinco RPC son `LANGUAGE sql STABLE`, **invoker**, calcados de
`search_quote_vehicles`. Ninguno es `SECURITY DEFINER`.

### 3.3 No entran, y por qué

- **Seguimientos (`follow_ups`)** — su `visibility` tiene default
  **`private`**, y el repo tenía una fuga abierta en esa dirección
  (`last_follow_up_summary`, §8 F2). Indexar seguimientos antes de arreglar
  eso convertía una fuga pasiva en un buscador de notas privadas.
  **F2 quedó cerrada el 2026-08-28** (`20260828050000`), así que el bloqueo ya
  no existe: la entidad es candidata para la v2, con la salvedad de que su
  `WHERE` tiene que correr con la RLS del llamante como todo lo demás.
- **Logística** (envíos, aduanas, documentos, gastos) — única familia con
  **dos ejes** de visibilidad simultáneos: una clave de permiso
  (`logistics.read.all`) _y_ alcance por fila
  (`can_access_vehicle_logistics()`, que a su vez cruza `vehicle_leads`,
  `vehicles.current_lead_id` y `vehicles.created_by`). Merece su propia
  iteración, no un renglón en la primera.
- **Oportunidades** — no tienen texto propio: su título deriva del lead.
  Buscar oportunidades es buscar leads y ver sus oportunidades.
- **Eventos / agenda** — la regla ya está en RLS y es reutilizable (creador ∪
  público ∪ `is_event_recipient`), pero es una sexta consulta por pulsación
  para una entidad que casi nunca se busca por texto. v2.
- **Usuarios (`profiles`)** — forma **A**, con `phone` y `email` adentro. Un
  directorio interno es una decisión de producto aparte.
- **Contactos** (`contact_companies` / `contact_people`) — sólo admin/owner y
  además por `visibility`. Poco volumen, poco valor en la v1; entra sin
  riesgo cuando se pida.
- **Fichas técnicas** (`catalog_vehicle_files`) — buscar por `filename` vale
  poco; buscar _dentro_ del PDF es otro proyecto.
- **Configuración, `audit_logs`, notificaciones** — nunca (§1.8).

---

## 4. Decisión 3 — Dónde ocurre el filtrado

### 4.1 Recomendación: tres capas, con roles distintos y no intercambiables

- **RLS es el piso, siempre.** Ninguna entidad entra al buscador por un camino
  que saltee su policy. Si una entidad necesitara eso, no entra.
- **La capa de consulta agrega sólo lo que la RLS estructuralmente no puede
  saber.** Hoy eso es exactamente dos cosas: (a) la perspectiva simulada, que
  no viaja a la base; (b) la lista de columnas publicables de Oficina, que no
  está en ninguna policy.
- **La presentación no filtra nada que importe.** Formatea. Un resultado que
  no se debe ver **no llega al cliente**; no se oculta con CSS, no se tacha,
  no se deshabilita.

### 4.2 Qué protege cada superficie del inventario

| Superficie                         | RLS                                               | Capa de consulta                       | Presentación                            |
| ---------------------------------- | ------------------------------------------------- | -------------------------------------- | --------------------------------------- |
| Existencia de un lead              | ✅ `"leads: leer"`                                | ✅ ámbito simulado (`getOwnedLeadIds`) | —                                       |
| Teléfono del lead                  | ✅ `get_lead_phone()` enmascara                   | —                                      | ✅ `phone_visible` decide si se muestra |
| Teléfonos auxiliares               | ✅ `"lead_phones: leer con acceso activo"`        | ✅ no se consultan                     | —                                       |
| Lead borrado                       | ✅ policy **y** `leads_safe`                      | —                                      | —                                       |
| Favoritos / tachados / vistos      | ✅ `user_id = auth.uid()`                         | —                                      | —                                       |
| `origin_label` / color / ícono     | ✅ `USING (true)` (no hay nada que ocultar)       | —                                      | —                                       |
| `last_follow_up_summary`           | ✅ `"follow_ups: leer"`, por lector (§8 F2)       | —                                      | —                                       |
| Vehículo de subasta                | ✅ `USING (true)` + `deleted_at`                  | —                                      | —                                       |
| Márgenes de un vehículo            | ✅ `get_vehicle_margin` chequea adentro           | ✅ no se consulta                      | —                                       |
| Gastos / documentos / envíos       | ✅ `logistics.*` + `can_access_vehicle_logistics` | ✅ fuera de la v1                      | —                                       |
| Cotización (montos, snapshot)      | ✅ `USING (true)`                                 | ✅ `deleted_at`                        | ✅ no se muestran montos                |
| `purchase_price_china`             | ❌                                                | ✅ **excluido del `SELECT`**           | ✅ no se muestra                        |
| `min_price_usd` / `note` (Oficina) | ❌                                                | ✅ **única defensa**: `PUBLIC_COLUMNS` | ✅ tipo `OfficeVehiclePublic`           |
| `audit_logs`, configuración        | ✅ (y además)                                     | ✅ no se consultan                     | —                                       |

### 4.3 El punto que hay que decir en voz alta

**Hay exactamente una superficie del buscador cuya única defensa es la capa de
consulta**: los campos internos de Oficina. No hay red debajo. Por eso:

- La consulta de Oficina **reutiliza `PUBLIC_COLUMNS`** de
  `src/features/catalogo/queries/office-vehicles.ts`, no una lista nueva ni un
  `select('*')`.
- El tipo de retorno es `OfficeVehiclePublic`, que **no compila** si alguien
  lee `min_price_usd`.
- Lo mismo, por analogía, con `purchase_price_china`: se enumera la lista de
  columnas del catálogo China explícitamente, aunque hoy ese campo no tenga
  gate en ningún lado (§8 F6).

---

## 5. Decisión 4 — La perspectiva simulada

### 5.1 Recomendación

**El buscador muestra lo que vería el asesor simulado.** Cuando
`simulating === true` y la perspectiva es de menor alcance, se aplica el mismo
`advisorScopeId` que ya usan `/leads` y el tablero.

### 5.2 Por qué

Primero, lo que **no** es la razón: no es seguridad. La perspectiva nunca fue
un límite de seguridad y el propio `COMMENT` de `my_effective_permissions()`
lo dice: «NO es un límite de seguridad: la perspectiva es simulación de UI.
RLS evalúa siempre el rol real». Un admin que quiere ver todo se saca la
simulación con dos clics.

La razón es **coherencia**, y es suficiente:

- El admin eligió simular para ver la app como la ve el asesor. Un buscador
  que devuelve leads que el asesor no ve rompe la única promesa de la función.
- Peor: el admin usaría el buscador para navegar y llegaría a fichas que en
  `/leads` no aparecen. Dos respuestas distintas a la misma pregunta, en la
  misma sesión, a un metro de distancia. Ese es el tipo de incoherencia que
  hace que la gente deje de confiar en la simulación y la use mal.
- Y es lo que el repo ya decidió: `getLeadsList`, `getLeadDetail` y
  `getPipelineBoardData` **ya** acotan bajo simulación. Un buscador que no lo
  hiciera sería la excepción, no la regla.

### 5.3 Quién queda protegido y quién queda confundido

- **Protegido**: nadie, en términos de seguridad. En términos de producto,
  queda protegida la utilidad de la simulación: sigue significando lo que dice.
- **Confundido**: **el admin que usa la simulación como modo de trabajo y no
  como inspección.** Va a buscar un lead que sabe que existe, no lo va a
  encontrar, y sin ayuda no va a saber por qué. Es un costo real y recae sobre
  la persona con más poder en el sistema — que es, al menos, la que mejor
  puede diagnosticarlo.

### 5.4 La mitigación es obligatoria, no opcional

Mientras `simulating === true`, el panel muestra una línea fija:

> _Simulando Asesor — se ocultan resultados fuera de su alcance._

**Incondicional.** Se muestra siempre que haya simulación, haya habido recorte
o no. Si sólo apareciera cuando el ámbito efectivamente recortó algo, **la
línea misma sería un contador de existencia**: «hay algo que no estás viendo»
es exactamente el dato que §7.1 prohíbe filtrar.

### 5.5 La alternativa que se descarta

Mostrar lo que el admin realmente puede ver, marcando los resultados fuera del
alcance simulado. Es defendible: el admin _puede_ verlos, así que no habría
fuga.

Se descarta porque **establece el patrón visual equivocado**. Marcar un
resultado como "fuera de alcance" es exactamente el resultado tachado que
§7.1 identifica como canal de existencia. Acá sería inofensivo; el problema es
que después alguien lo copia para la entidad donde no lo es. Es más barato no
tener nunca ese componente que tenerlo y recordar dónde no usarlo.

---

## 6. Decisión 5 — Ranking y agrupación

### 6.1 Recomendación: agrupado por tipo, sin ranking global

- **Secciones fijas, en orden fijo**: Leads · Vehículos · Cotizaciones ·
  Catálogo China · Catálogo Oficina. (⚠ AL IMPLEMENTAR: sin Cotizaciones —
  cuatro secciones, ver §3.2.)
- El orden de las secciones **no depende de la cantidad de resultados**. Un
  orden que se mueve es a la vez un canal de existencia (si "Leads" salta al
  tope es porque hay muchos leads que matchean) y una pérdida de memoria
  muscular.
- **Máximo 5 por sección**, más un enlace _«Ver todos en Leads →»_ hacia el
  listado ya filtrado. **El buscador global no pagina**: la paginación vive en
  cada listado, que ya la tiene.
- Una sección sin resultados **no se renderiza** (no aparece vacía, no dice
  "0").
- Dentro de cada sección, el orden que esa entidad ya usa: leads por
  `full_name` (el de `search_leads`), vehículos por `auction_sort_at`,
  cotizaciones por `created_at desc`, catálogos por `sort_order`.
  (⚠ AL IMPLEMENTAR: vehículos van por `created_at desc` + desempate por `id`,
  que es el orden de `/vehiculos`. `auction_sort_at` es el orden del **selector
  del cotizador**, y en un buscador general esconde todo lo que ya cerró.)

### 6.2 Por qué no hay score entre tipos

Un score que compara un lead con un vehículo necesita una escala común que no
existe. Y en cuanto se inventa una, **el peso de cada tipo se vuelve un canal
lateral**: si un tipo sube en el ranking es porque tuvo más o mejores matches,
y eso es información sobre resultados que el usuario no vio.

### 6.3 La única excepción: identificador exacto

Si el término es **exactamente** un identificador y resuelve a **un solo
resultado visible**, ese resultado va primero, solo, con la etiqueta de su
tipo:

- `#312` → `creator_seq` (nota: `creator_seq` es único por
  `(created_by, creator_seq)`, **no globalmente** — para un admin sin
  simulación puede resolver a varios leads; en ese caso no se promociona
  nada y cae al orden normal).
- Un `lot` completo → vehículo.
- Un `invoice_number` completo → cotización.
- Un VIN de 17 caracteres → vehículo.

Es lo que el usuario quiso cuando pegó un identificador. Sigue siendo
igualdad exacta, nunca prefijo (§7.2).

> ⚠ **AL IMPLEMENTAR (2026-08-28, `20260828100000`)**: `#1`..`#9` (2
> caracteres con el `#`) quedaban permanentemente fuera del buscador global
> — el piso de 3 caracteres de `SEARCH_MIN_CHARS` (§8.2/8.4) y el mismo piso
> en `search_leads_scoped` tapaban la rama de identificador antes de que se
> evaluara. El piso existe por costo del `LIKE` sin índice, no por
> seguridad, y una igualdad sobre `creator_seq` no lo paga — así que la
> excepción de esta sección ahora se evalúa **antes** del piso, en los dos
> lados (`isExactIdentifier()` en `lib/search-term.ts`, y la rama de
> identificador fuera del `AND` de `char_length` en SQL). Sigue acotada por
> el ámbito del asesor igual que el resto (§9.2), y sigue siendo sólo esto
> — un identificador — y no una puerta para términos cortos genéricos.

---

## 7. Decisión 6 — Qué se busca de cada entidad y qué no

### 7.1 La regla dura

> **Un campo es buscable sólo si el usuario que busca puede VER ese campo en
> el resultado.**

Si el campo va enmascarado, omitido o gateado en la respuesta, **no puede
participar del `WHERE`**. Un campo que filtra pero no se muestra convierte el
buscador en un oráculo: no hace falta leer el dato, alcanza con que el
buscador diga "sí".

### 7.2 Aplicado al teléfono — la respuesta a la pregunta del planteo

**El teléfono no es buscable. Ni completo, ni parcial, ni por sufijo, ni para
admin, ni para owner.**

El motivo exacto: `get_lead_phone()` devuelve `mask_phone()` a todo el que no
esté en `lead_advisors`, **incluidos admin y owner**. Si el `WHERE` mirara
`leads.primary_phone`, escribir el número entero y ver aparecer una ficha
**confirma el número**. Con un solo intento, con verificación binaria, y sin
dejar un rastro distinguible de una búsqueda cualquiera. Es fuga de un dato
personal completo, aunque el número nunca se imprima en pantalla.

Tampoco por sufijo. `mask_phone()` muestra los **últimos 2 dígitos**; buscar
por sufijo de 4 o 6 daría una confirmación parcial que el enmascarado
deliberadamente no da.

**Anticipando la objeción**: «pero un asesor ya puede confirmar un teléfono
con `check_lead_phone()`». Era una fuga real (§8 F1), y no una razón para
abrir la segunda puerta sino la razón para cerrar la primera. **Se cerró el
2026-08-28** (`20260828030000`): para un lead fuera de alcance esa función ya
no devuelve el nombre ni el id, sólo que el número está tomado y a quién
pedírselo. Lo que le queda es exactamente lo que esta sección le prohíbe al
buscador —confirmar existencia sobre un teléfono que el usuario escribió
entero—, y se acepta ahí porque es el trabajo que justifica la función. En el
buscador no hay nada análogo que lo justifique.

### 7.3 Campo por campo

| Entidad              | Se busca                                                     | **No** se busca                                                                            | Se muestra en el resultado                                                         |
| -------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| **Lead**             | `full_name`, `city`, `creator_seq` (`#312`, igualdad exacta) | **`primary_phone`**, **`lead_phones.phone`**, `notes`, `address`, `last_follow_up_summary` | nombre, ciudad, `#seq`, origen (label+color), teléfono **sólo si `phone_visible`** |
| **Vehículo**         | `name`, `lot`, `vin`                                         | `auction_note`, `source_url`                                                               | nombre, lote, año, estado, foto                                                    |
| **Cotización**       | `title`, `invoice_number`                                    | **nombre del lead**, montos, `constants_snapshot`, `report_reason`                         | título, vehículo, fecha, estado                                                    |
| **Catálogo China**   | `description`, `model`                                       | `note`                                                                                     | descripción, modelo, año, foto — **sin `purchase_price_china`**                    |
| **Catálogo Oficina** | `title`, `brand`, `model`, `plate`                           | **`min_price_usd`**, **`note`**                                                            | título, marca/modelo, `price_usd`, estado, foto                                    |

### 7.4 Las exclusiones que van a doler, con su motivo

- **`notes` y `address` del lead.** Texto libre donde la gente escribe
  cualquier cosa: números de terceros, datos de familiares, direcciones
  ajenas. Buscar ahí es buscar un campo cuyo contenido nadie clasificó nunca.
- **`last_follow_up_summary`.** Era la exclusión no-conservadora: arrastraba
  contenido privado (§8 F2). Cerrada esa fuga (`20260828050000`), la columna
  ya no es una copia sino una subconsulta que respeta `"follow_ups: leer"` por
  lector — así que **sí es mostrable** en un resultado. Como campo del `WHERE`
  sigue necesitando cuidado: buscar dentro de él es buscar dentro de
  seguimientos, y eso es la entidad de §3.3, no una columna del lead.
- **Nombre del lead desde una cotización.** `quotes` es forma **A**. Si el
  buscador matcheara cotizaciones por el nombre del lead embebido, escribir
  un nombre revelaría **cuántas cotizaciones tiene una persona que no te
  pertenece** — la existencia del lead se filtraría por el costado de una
  tabla sin RLS. (El listado de `/cotizaciones` hoy sí lo hace; ver §8 F4,
  donde no se materializa por una razón frágil.)
- **VIN sí, teléfono no**, y no es contradictorio: un VIN identifica un bien,
  no una persona; `vehicles` es forma **A** y el VIN **ya se muestra** en el
  drawer de la cotización. La simetría no es «identificador ⇒ no buscable»,
  es **«campo enmascarado ⇒ no buscable»**.

---

## 8. Riesgos

### 8.1 Fuga por existencia

Es el riesgo principal y el más difícil de ver, porque el que la sufre no sabe
que la sufrió. Reglas, todas obligatorias:

- **Sin contadores.** Nada de «23 resultados», ni por sección ni total. Un
  contador es la forma más pura del canal: no muestra el dato, revela cuántos
  hay. El enlace «Ver todos» **no dice cuántos**.
- **Un solo estado vacío.** «Sin resultados» es el mismo texto y el mismo
  componente cuando no hay nada y cuando lo que hay está fuera de alcance.
  Nunca «no tenés acceso a estos resultados».
- **Nada tachado, en gris o bloqueado.** Un resultado fuera de alcance **no
  se renderiza porque no está en la respuesta**. El filtro pasa antes de armar
  el payload, del lado del servidor. Ocultarlo en el cliente es filtrarlo.
- **La línea de simulación es incondicional** (§5.4). Condicionarla a «hubo
  recorte» la convierte en el contador que acabamos de prohibir.
- **`notFound()` uniforme en el destino.** Ya es el patrón del repo:
  `getLeadDetail` devuelve `null` sin distinguir «ajeno» de «inexistente». El
  buscador no puede introducir un destino que sí los distinga.

**El caso sutil, que es el que de verdad se escapa**: el recorte por `limit`.
Si se piden 5 leads y el ámbito descarta 3, la sección muestra 2 — y nadie
sabe si había más. Para que «hasta 5» signifique siempre lo mismo, **el ámbito
del asesor tiene que aplicarse antes del `limit`, como predicado de la
consulta**, no como `.filter()` posterior.

Hoy `getLeadsList` hace exactamente lo contrario en su rama de búsqueda:
`search_leads` limita a 100 y **después** el ámbito filtra en memoria. Ahí es
tolerable porque hay paginación en memoria detrás y `total` se calcula
post-filtro. En un panel de 5 no lo es. Por eso la v1 necesita
`search_leads_scoped` (§9) y no puede reusar `search_leads` tal cual.

### 8.2 Enumeración

Un asesor probando nombres o números para mapear lo que hay fuera de su
alcance.

**Lo que el buscador cambia**: no agrega capacidad — `search_leads` ya es
invocable vía PostgREST con cualquier término. Pero **baja el costo del
intento de «saber armar un request» a «teclear»**, y eso cambia quién lo hace
y con qué frecuencia.

Mitigaciones:

1. **Piso de 3 caracteres.** No es sólo costo (§8.4): un término de 1–2
   caracteres _es_ la herramienta de enumeración — barrer «a», «b», «c»
   devuelve casi todo. Con 3, el espacio de sondeo crece lo suficiente como
   para que el barrido deje de ser gratis.
2. **Sin prefijos de identificador.** `#312` matchea el lead 312, no los
   3120–3129. `search_leads` ya lo hace bien (`creator_seq = ltrim(...)::integer`,
   igualdad); **no relajarlo a `LIKE`**.
3. **Límite por sesión, auditado — no bloqueante.** Un contador en memoria del
   servidor por `user_id` (orden de 60 búsquedas/minuto) que, al superarse,
   **no bloquea sino que registra** en `audit_logs`. Bloquear a un asesor
   legítimo que busca rápido es peor que el ataque; lo que hace falta es que
   un barrido deje rastro. Requiere un valor nuevo en el enum `log_action` —
   y ahí aplica la lección de `20260827020000` / `20260827020001`:
   **`ALTER TYPE ... ADD VALUE` va en su propia migración**, separada de la
   que lo consume.

**Lo que no mitiga**: nada de esto frena a un asesor paciente. La enumeración
de leads por nombre es un riesgo **aceptado** en este modelo de amenaza
(usuario interno autenticado = confiable; `is_blocked` es la barrera real). Lo
que el diseño sí garantiza es que enumerar no devuelva **datos** más allá de
nombre y ciudad — que es lo que `/leads` ya devuelve.

### 8.3 El término de búsqueda es dato personal

Buscar «toyota» y buscar «+591 7xxxxxxx» o un nombre y apellido completos no
son la misma acción. Lo segundo deja el dato en el historial del navegador, en
el `Referer` de cualquier recurso externo que cargue la página, y en el access
log del servidor y de cualquier proxy en el medio.

- **El término NUNCA viaja en la URL.** Ni `?q=`, ni segmento de ruta.
- Esto es una **excepción explícita y consciente** a la regla del repo de que
  el estado de filtros vive en la URL con nuqs. Esa regla existe para que un
  enlace reproduzca una pantalla; acá el «enlace» sería un nombre completo o
  un teléfono pegado en el historial.
- **Cómo**: el panel es un overlay **sin ruta propia**; el término vive en
  `useState` y viaja en el **cuerpo de un POST** (las server actions de Next
  son POST). No toca la query string.
- **`Referer`**: como no hay término en la URL, el `Referer` de las imágenes
  de resultados (fotos de catálogo, que están en un bucket público) no lo
  puede filtrar. Este punto se pierde si alguien mete el término en la ruta.
- **El «Ver todos» sí lleva `?q=` a `/leads`**, porque ese listado ya funciona
  así. Consecuencia que hay que aceptar y anotar: **ese clic es el momento en
  que el término entra en el historial.** Es una acción deliberada del usuario
  sobre un término que él eligió promover a navegación, no un efecto de
  teclear. (Decisión abierta: §10.6.)
- **No loguear el término. Nunca.** Ninguna acción de `audit_logs` guarda
  `p_q`. El contador de §8.2 registra _que hubo un barrido_ — cuántas
  búsquedas, en qué ventana — **nunca qué se buscó**. Un log de términos es
  una base de datos de «qué teléfono estuvo tratando de encontrar cada
  asesor», que es peor que la fuga que estamos evitando.

### 8.4 Costo

- **Un término de una letra.** Los índices existentes son `gin_trgm_ops` sobre
  `f_unaccent(lower(...))` y el patrón es `LIKE '%q%'`. Un trigrama necesita
  **3 caracteres**: con 1 o 2, Postgres **no puede usar el índice** y cae a
  seq scan sobre `leads` y `vehicles` completas, **por cada pulsación**. El
  piso de 3 caracteres no es preferencia de UX: es la condición para que el
  índice exista. Con menos de 3, **el servidor no consulta nada** y el panel
  muestra «Escribí al menos 3 caracteres».
- **La base diez veces más grande.** `LIKE '%q%'` con GIN trgm escala
  razonablemente en lectura; lo que no escala es el `count`. El techo duro son
  el `limit 5` por sección y **la ausencia total de `{ count: 'exact' }`** —
  que es justamente lo que hoy hace cara la rama sin búsqueda de
  `getLeadsList`. Un `count` exacto obliga a recorrer todo el conjunto que
  matchea: es simultáneamente el problema de costo **y** el contador prohibido
  de §8.1. Una sola decisión resuelve los dos.
- **Alguien tecleando rápido.** Debounce de 250 ms **y** cancelación de la
  petición anterior (`AbortController`). Sin cancelación, el debounce reduce
  la cantidad de peticiones pero no ordena las que quedan en vuelo: el
  resultado de «toy» pisa al de «toyota». **Cancelar es corrección, no sólo
  ahorro.**
- **Faltan índices** para 3 de las 5 entidades (§9).

### 8.5 Inyección — en el término y en la construcción de consultas

El vector real acá **no es SQL**, y conviene decirlo con precisión:

- **SQL: cerrado.** `search_leads` recibe `p_q` como parámetro ligado y lo usa
  en `like '%' || p_q || '%'`. No hay concatenación de sentencia, no hay
  `EXECUTE`, no hay `format()`. Los RPC nuevos siguen el mismo molde.
- **Comodines de `LIKE`: abierto, y ya lo está.** `%` y `_` en el término son
  comodines. Un término de `%` matchea **todo**; `%a%` son tres caracteres y
  **esquiva el piso de §8.2**. No es inyección de SQL: es inyección de
  _patrón_, y el efecto es convertir el buscador en «traeme todo». **Hay que
  escapar `%`, `_` y `\` del lado del servidor antes de armar el patrón.**
  Esto también era un bug en `search_leads` y en `search_quote_vehicles`
  (§8 F5), **cerrado el 2026-08-28** (`20260828060000`). Un detalle que
  apareció al cerrarlo y que hay que arrastrar a cualquier `.ilike` del
  cliente: por PostgREST son **cuatro** caracteres y no tres, porque traduce
  `*` a `%` como alias propio.
- **`.or()` de PostgREST: el vector de sintaxis, y hay que evitarlo por
  construcción.** El repo ya arma `.or(p.expr)` con expresiones construidas en
  TypeScript (`buildLeadPredicates`). Un `.or()` cuyo texto incorpore el
  término del usuario permite meter una `,` y cerrar/abrir condiciones — es
  sintaxis de PostgREST, no SQL, pero altera el predicado igual.
  **El buscador no construye ningún `.or()`, `.filter()` ni `.textSearch()`
  con el término del usuario.** Cuando haga falta buscar en varias columnas
  (vehículos: `name`, `lot`, `vin`), se hace con un **RPC que reciba el
  término como parámetro** — igual que `search_leads` —, nunca con
  ``.or(`name.ilike.*${q}*,lot.ilike.*${q}*`)``.
- **Longitud máxima** del término (orden de 100 caracteres), truncada en el
  servidor. Un término de 10 KB es una forma barata de hacer trabajar al
  planificador.

### 8.6 Los datos denormalizados: ¿arrastran las reglas de su origen?

La pregunta tiene **tres respuestas distintas**, y esa es la parte importante.

**`is_favorite_by_me` / `is_struck_by_me` — SÍ arrastran, correctamente.**
Son subconsultas correlacionadas contra `auth.uid()` **dentro** de
`leads_safe`, evaluadas por fila en cada `SELECT`. No hay copia: no se pueden
desincronizar. Y como se anclan en `auth.uid()` (el usuario **real**), son
inmunes a la perspectiva simulada — un admin simulando asesor ve _sus propios_
favoritos, que es lo correcto y está documentado en el `COMMENT` de
`visited_items`. **El buscador puede leerlas tal cual.**
_Consecuencia de diseño_: pero **no debe ordenar ni filtrar por ellas** (no
hundir tachados, no priorizar favoritos). Ordenar por un dato privado hace que
la posición de un resultado dependa de un estado personal — inofensivo acá,
pero es el patrón que en una entidad compartida sí filtraría.

**`origin_label` / `origin_color` / `origin_icon_name` — SÍ arrastran, porque
no hay nada que arrastrar.** Son un `LEFT JOIN` a `lead_origins`, cuya policy
de lectura es `USING (true)`: la etiqueta de un origen no es dato de nadie. El
único matiz es el archivado — `is_active = false` sale del picker pero el
`LEFT JOIN` **no lo filtra**, deliberadamente, para que un lead con origen
archivado siga mostrando su label y color. El buscador lo hereda sin tocar
nada.

**`last_follow_up_summary` / `last_follow_up_type` — no arrastraban, porque
eran una copia. Desde el 2026-08-28 dejaron de ser una copia.** El diagnóstico
original: `follow_ups.visibility` tiene default **`private`** y su policy exige
`advisor_id = auth.uid() OR visibility = 'public' OR admin/owner`, pero los
triggers `update_last_follow_up()` y `resync_last_follow_up()` —ambos
`SECURITY DEFINER`— copiaban `summary` y `type` a `leads` **sin mirar
`visibility`**, y `leads_safe` los exponía a cualquier co-asesor del lead.

`20260828050000` eliminó la copia: las columnas se DROPearon de `leads`, y
`leads_safe` las expone como **subconsulta correlacionada** al seguimiento
vigente más reciente, con la policy de `follow_ups` evaluándose por lector
dentro de la vista (que es `security_invoker`). Pasaron de la categoría
«copiada» a la categoría «correlacionada» — la que no filtra.

**La regla general que sale de los tres casos**, y que conviene aplicar a
cualquier denormalización futura:

> Una columna **correlacionada contra `auth.uid()`** en una vista
> `security_invoker` conserva la regla de su origen.
> Una columna **copiada por un trigger `SECURITY DEFINER`** la pierde.
>
> No depende de qué tabla la origina — depende de si el dato **se recalcula
> por lector** o **se escribió una vez para todos**.

---

## 9. Lo que hace falta construir (descrito, no creado)

### 9.1 Índices nuevos

> ⚠ **AL IMPLEMENTAR: de los cinco, se creó uno.** Se midieron todos contra la
> base local antes de escribir ninguno (`EXPLAIN (ANALYZE, BUFFERS)` sobre
> tablas infladas dentro de una transacción revertida).
>
> **`idx_vehicles_vin_trgm` — creado, y no era opcional.** Sobre 100.000
> vehículos: un término que pega en `name || ' ' || lot` tarda **361 ms sin él y
> 45 ms con él**; uno que sólo pega en VIN, 371 ms contra 2,9 ms. El número que
> importa es el primero: sin este índice, agregar `or … vin …` al `WHERE` no
> deja el VIN sin indexar, deja **sin usar también a `idx_vehicles_search_trgm`**
> —Postgres no resuelve por índice un `OR` cuya otra rama no tiene ninguno— y
> manda todo a `Parallel Seq Scan`. Cuesta 11 MB por cada 100k filas.
>
> **Los dos de catálogo — NO creados.** `catalog_vehicles` y `office_vehicles`
> son catálogos curados a mano: **12 y 20 filas**, 0,27 ms y 0,40 ms medidos. El
> cruce está lejos (5.000 filas = 32 ms, 50.000 = 175 ms) y a la escala real el
> planner no elegiría un GIN nunca.
>
> **Y un error de este §9.1 que la medición destapó**: los dos índices de
> catálogo, tal como están especificados abajo (sobre `description || ' ' ||
model`), **no sirven para el `WHERE` que especifica el §7.3** (columnas
> ORadas). Medido a 50.000 filas: 172 ms _con_ el índice contra 175 ms sin él —
> ninguna ayuda. Sólo sirven si el `WHERE` usa la **misma expresión
> concatenada**: ahí bajan a 0,083 ms. Por eso las dos funciones implementadas
> buscan sobre la expresión concatenada y no sobre columnas ORadas — que además
> es 3x más rápida aun sin índice, porque llama a `f_unaccent` una vez y no
> cuatro. Crear esos índices el día que hagan falta es una migración de una
> línea y **ningún** cambio de consulta.
>
> **Los dos de `quotes` — NO creados** (cotizaciones están fuera, §3.2). Además
> `idx_quotes_title_trgm`, tal como está escrito abajo, **haría fallar la
> migración**: lleva `WHERE deleted_at IS NULL` y **`quotes` no tiene esa
> columna** (el §1.6 ya lo decía: «`quotes` NO lo filtra en su policy»; lo que
> falta es que tampoco existe el campo). Lo mismo invalida el «con `deleted_at
IS NULL`» que el §9.2 le pide a `search_quotes_basic`.

Todos GIN `gin_trgm_ops` sobre `f_unaccent(lower(...))`, calcados de
`idx_leads_name_trgm` / `idx_vehicles_search_trgm`:

- `idx_vehicles_vin_trgm` — sobre `coalesce(vin,'')`, `WHERE deleted_at IS
NULL`. El índice existente cubre `name || ' ' || lot`, **no** el VIN.
- `idx_catalog_vehicles_search_trgm` — sobre
  `description || ' ' || coalesce(model,'')`.
- `idx_office_vehicles_search_trgm` — sobre
  `title || ' ' || brand || ' ' || coalesce(model,'') || ' ' || coalesce(plate,'')`.
- `idx_quotes_title_trgm` — sobre `coalesce(title,'')`, `WHERE deleted_at IS
NULL`.
- `idx_quotes_invoice_number` — btree simple sobre `invoice_number`
  (igualdad, no patrón).

Los de leads (`idx_leads_name_trgm`, `idx_leads_city_trgm`) **ya existen** y
alcanzan.

### 9.2 RPC nuevos — todos `LANGUAGE sql STABLE`, sin `SECURITY DEFINER`

> ⚠ **AL IMPLEMENTAR, dos cambios sobre lo que dice esta lista:**
>
> **1. El ámbito es `p_own_only boolean`, no `p_advisor_id uuid`.** El argumento
> de abajo —«sólo puede restringir»— es correcto pero incompleto: restringir sí,
> pero **un uuid ajeno convierte el RPC en una sonda**. `p_advisor_id = <otro
asesor>`, AND-eado con la RLS del llamante, devuelve la **intersección**: «cuáles
> de mis leads los tiene también B». Eso hoy no se puede averiguar — la policy
> `"lead_advisors: leer"` sólo deja ver la fila propia salvo que uno sea dueño del
> lead. Y el uuid nunca hace falta: `getLeadsListScope()` deriva
> `advisorScopeId = isAdmin ? null : profile.id`, o sea **siempre el id del propio
> llamante**. Un booleano dice exactamente eso y nada más, con `default true` para
> que olvidarlo recorte de más y nunca de menos.
>
> **2. Ninguno devuelve `SETOF <vista>`: los cuatro tienen un `RETURNS TABLE` con
> las columnas enumeradas.** `SETOF leads_safe` son 24 columnas, incluidas
> `primary_phone` (que llama a `get_lead_phone()` por fila), `notes`, `address` y
> `last_follow_up_summary` — todo lo que el §7.3 dice que no se muestra. Con
> columnas enumeradas el gate queda **en la base**: PostgREST responde
> `column pgrst_call.min_price_usd does not exist` a quien lo intente por
> `?select=`, cosa que una lista de columnas en `queries/` no puede hacer. De paso
> el plan baja de 5 subplanes a 1: se van los de `lead_favorites`,
> `lead_strikethroughs` y las dos subconsultas a `follow_ups` (medido).
>
> **3. El escapado no se repite en los cinco: se factoriza** en
> `search_pattern()`, que también pasan a usar `search_leads` y
> `search_quote_vehicles`. Seis copias de la misma línea es la que se olvida de
> actualizarse — y esa no falla ruidosamente, devuelve de más.

- **`search_leads_scoped(p_q, p_advisor_id, p_limit)`** → `SETOF leads_safe`.
  Mismo `WHERE` que `search_leads` **más** el predicado de ámbito:
  `p_advisor_id IS NULL OR created_by = p_advisor_id OR EXISTS (lead_advisors
vigente)`. Existe para que **el ámbito se aplique antes del `limit`**
  (§8.1), cosa que `search_leads` no permite.
  _¿Es seguro que el cliente controle `p_advisor_id`?_ Sí, por el mismo
  razonamiento que `my_effective_permissions()`: **sólo puede restringir**. La
  RLS de `leads_safe` ya se aplicó; el parámetro sólo agrega un `AND`. Aun
  así el valor **lo deriva el servidor** con `getLeadsListScope()`, nunca el
  browser — defensa en profundidad, igual que `loadMoreLeads`.
- **`search_vehicles_global(p_q, p_limit)`** — el existente
  (`search_quote_vehicles`) filtra a subastas abiertas o próximas, que no
  sirve para un buscador general.
- **`search_quotes_basic(p_q, p_limit)`** — `title` e `invoice_number`, con
  `deleted_at IS NULL`. Sin embed del lead (§7.4).
- **`search_catalog_vehicles(p_q, p_limit)`** — columnas enumeradas, **sin**
  `purchase_price_china`.
- **`search_office_vehicles(p_q, p_limit)`** — columnas de `PUBLIC_COLUMNS`,
  **sin** `min_price_usd` ni `note`.

Los cinco escapan `%`, `_` y `\` del término antes de armar el patrón.

### 9.3 Tablas nuevas

**Ninguna.** Explícitamente: no hay tabla de índice de búsqueda, no hay vista
materializada, no hay tabla de log de términos.

### 9.4 Feature nueva

`src/features/buscador/` con la convención del repo: `queries/` (`import
'server-only'`, el orquestador `Promise.all`), `actions.ts` (`'use server'`,
el endpoint POST que recibe el término), `components/` (overlay, sección,
fila por tipo), `lib/` (escape del patrón, normalización, detección de
identificador exacto), `types.ts`. Más un `README.md`, y su entrada en el
índice de features de `CLAUDE.md`.

El disparador va en `topbar-app.tsx`, al lado de `ExchangeRateWidget`.

---

## 10. Decisiones con más de una opción razonable

1. **La perspectiva simulada** (§5). La opción contraria —mostrarle al admin
   todo lo que puede ver— es defendible y tiene consecuencias opuestas.
   Elegida: acotar.
2. **Cotizaciones en la v1.** `quotes` es `USING (true)`, así que el buscador
   de cotizaciones no filtra nada. Se puede argumentar que por eso no agrega
   riesgo (cierto) o que normaliza mostrar cotizaciones ajenas de un vistazo
   (también cierto). Elegida: entra. **⚠ REVERTIDA AL IMPLEMENTAR: no entra**
   (§3.2). Lo que faltaba en la balanza: el buscador no puede heredar el recorte
   de `/cotizaciones` porque ese recorte **no existe en la base**, sólo en la
   consulta de esa pantalla.
3. **VIN buscable.** Identifica un bien, no una persona, y ya se muestra. Pero
   es el dato que enlaza un auto con su titular. Elegida: buscable.
4. **El límite auditado de §8.2.** Cuesta un valor nuevo en el enum
   `log_action` y su migración separada. Se puede empezar sin él.
5. **Piso de 3 caracteres vs. 2.** Con 2 el índice trigram no se usa; se
   podría hacer búsqueda por prefijo (`LIKE 'q%'`, que sí usa btree) para
   términos de 2. Complica el RPC y da resultados de otra naturaleza.
   Elegida: 3, sin excepción.
6. **`?q=` en «Ver todos».** Manda el término al historial. La alternativa es
   navegar por POST o no ofrecer el enlace; las dos son peores en usabilidad.
   Elegida: se acepta, se documenta.
7. **Eventos/agenda en la v1.** Su regla ya está en RLS y es reutilizable; el
   costo es una sexta consulta por pulsación. Elegida: v2.

---

## 11. Fugas que ya existen hoy, sin buscador de por medio

Encontradas durante el inventario. Ordenadas por severidad. **Ninguna la
introduce este diseño; todas lo condicionan.**

**Estado al 2026-08-28**: F1, F2, F3 y F5 están **cerradas** — ver
`docs/DECISIONES.md`, entrada «Cierre de F1, F2, F3 y F5: la regla de
`SECURITY DEFINER`». F4, F6 y F7 siguen abiertas y quedaron anotadas en
`docs/PLAN.md`. El diagnóstico de cada una se conserva tal cual se escribió:
es el que explica por qué el diseño del buscador es como es.

### ~~F1~~ — **CERRADA** · `check_lead_phone()` es un oráculo de teléfono → identidad · **alta**

> Cerrada el 2026-08-28 por `supabase/migrations/20260828030000_lead_duplicate_scope.sql`.
> El diagnóstico de abajo queda como estaba: es el que justifica el arreglo.

`supabase/migrations/20260824040742_remote_schema.sql:715`

`SECURITY DEFINER`, con `GRANT EXECUTE` a `authenticated`. Aplica los mismos
controles de rol que `create_lead` (advisor/admin/owner, no bloqueado) pero
**ningún control de alcance sobre el lead que encuentra**. Le pasás un
teléfono completo y devuelve, de **cualquier** lead activo:

- `existing_lead.id`, `.full_name`, `.type`
- `creator.id`, `.full_name`
- `is_mine: can_access_lead(...)` — que **te dice explícitamente** si tenés
  acceso o no, y sigue devolviendo el resto igual cuando es `false`.

Es exactamente la fuga que §7.2 evita en el buscador, **y ya está en
producción por otra puerta**. Y es peor: el buscador confirmaría existencia;
esto devuelve el nombre y el asesor a cargo.

**Agravante relacionado**: `notify_duplicate_lead_attempt()` (línea 2221), el
hermano que llama `create_lead()`, arma un `message` que incluye el
**teléfono y el email del creador** del lead ajeno. Esa función **sí** está
protegida (sin `EXECUTE` para `authenticated`, y su `COMMENT` lo documenta),
pero **su payload llega al llamante como valor de retorno de `create_lead()`**.
O sea: intentar crear un lead con un teléfono ajeno devuelve el nombre del
lead ajeno más los datos de contacto de su asesor. El aviso de duplicado es un
flujo de negocio deliberado; vale revisar si hace falta devolver
`creator.phone` / `creator.email` o alcanza con el nombre.

### ~~F2~~ — **CERRADA** · `leads.last_follow_up_summary` publica seguimientos privados · **media-alta**

> Cerrada el 2026-08-28 por `supabase/migrations/20260828050000_follow_up_preview_por_lector.sql`.
> El diagnóstico de abajo queda como estaba: es el que justifica el arreglo.

`supabase/migrations/20260827050000_leads_last_follow_up_preview.sql` y
`20260828020000_fix_resync_last_follow_up.sql`

`follow_ups.visibility` tiene default **`private`** y su policy exige
`advisor_id = auth.uid() OR visibility = 'public' OR admin/owner`. Los
triggers `update_last_follow_up()` y `resync_last_follow_up()` (ambos
`SECURITY DEFINER`) copian `summary` y `type` del seguimiento más reciente a
`leads` **sin mirar `visibility`**. `leads_safe` los expone a todo el que pase
`"leads: leer"`.

**Escenario concreto**: A comparte un lead con B (`share_lead`). A escribe un
seguimiento privado. B no puede leer la fila de `follow_ups` — pero **ve el
resumen en la card del listado y en el tablero de oportunidades**
(`pipeline-board.ts:86` lo trae explícitamente).

Es la más silenciosa de las seis: el que la sufre no se entera, porque no sabe
que su nota se está mostrando.

**Arreglo posible sin aflojar ninguna RLS**: (a) que los triggers copien sólo
si `visibility = 'public'`, y limpien a `NULL` cuando el más reciente es
privado — barato, cambia la semántica de la card; o (b) guardar también la
visibilidad y el autor en `leads`, y que `leads_safe` resuelva por lector con
una expresión correlacionada — más correcto y más caro. La (b) convierte la
columna del tipo «copiada» al tipo «correlacionada» de §8.6, que es la
categoría que no filtra.

### ~~F3~~ — **CERRADA** · `acquire_inactive_lead()` se auto-asigna cualquier lead dormido · **alta**

> Cerrada el 2026-08-28 por `supabase/migrations/20260828040000_acquire_inactive_lead_guardrails.sql`.
> El diagnóstico de abajo queda como estaba: es el que justifica el arreglo.

`supabase/migrations/20260824040742_remote_schema.sql:290`

`SECURITY DEFINER`, `GRANT EXECUTE` a `authenticated`, **sin ningún chequeo de
alcance**: recibe un `p_lead_id` arbitrario y, si el lead no tuvo seguimiento
en 3 meses (o nunca lo tuvo), inserta la fila en `lead_advisors`. A partir de
ahí `can_access_lead()` da `true` y **`get_lead_phone()` devuelve el teléfono
completo**.

La regla de negocio (liberar leads dormidos) es clara, deliberada y queda
auditada (`lead_transferred`). Lo que probablemente no fue deliberado:

1. Se puede invocar **directo por PostgREST sobre cualquier id**, sin pasar
   por la pantalla que hoy es el único lugar donde aparece el botón.
2. **Los ids son enumerables**: `"quotes: leer"` es `USING (true)` y
   `quotes.lead_id` es, en la práctica, un catálogo de ids de leads legible
   por todos.
3. **No notifica a nadie.** El flujo de duplicados sí manda notificación al
   asesor original; éste, que le saca el lead, no.

Es la ruta más corta de «asesor cualquiera» a «teléfono completo de un lead
ajeno». Como mínimo: notificar al asesor que pierde el lead. Idealmente:
exigir que el lead esté en un conjunto que el llamante ya podía enumerar.

### F4 — `/cotizaciones?q=` filtra por nombre de lead sobre una tabla sin RLS · **baja, frágil**

`src/features/cotizaciones/queries/quotes-list.ts:281`

`getQuotesList` trae hasta `QUOTES_SEARCH_CAP = 500` cotizaciones (policy
`USING (true)`) y filtra en memoria contra `qt.lead?.full_name`. El embed es
`lead:leads_safe(id, full_name)`, así que PostgREST **sí** aplica RLS al
embebido: un lead ajeno llega como `null` y no matchea.

**La fuga no se materializa hoy.** Pero no se evita por una decisión
explícita: se evita porque el embed casualmente respeta RLS. Una línea que
cambiara `leads_safe` por otro join, o un `!inner` mal puesto, la abriría sin
que nadie lo note. Vale un test que lo fije.

### ~~F5~~ — **CERRADA** · `%` y `_` sin escapar en los dos buscadores existentes · **baja**

> Cerrada el 2026-08-28 por `supabase/migrations/20260828060000_search_escape_wildcards.sql`.
> El diagnóstico de abajo queda como estaba: es el que justifica el arreglo.

`search_leads` (`20260828010000_lead_origins.sql:175`) y
`search_quote_vehicles` (`20260824040742_remote_schema.sql:4045`) interpolan
el término en un `LIKE '%…%'` **sin escapar comodines**. Buscar `%` en
`/leads` devuelve el primer centenar del ámbito; `_` matchea cualquier
carácter.

No es escalada de privilegios —la RLS sigue aplicando, no aparecen leads
ajenos— y por eso es la más benigna. Pero es el mecanismo que vuelve gratis el
barrido de §8.2 y **elude cualquier piso de caracteres** que se ponga después.

### F6 — Campos internos protegidos sólo por la capa de consulta · **conocida y aceptada**

`office_vehicles.min_price_usd` y `.note` (el piso de negociación) y
`catalog_vehicles.purchase_price_china` (el costo de compra) viven en tablas
con `SELECT ... USING (true)`. Cualquier autenticado los lee llamando a
PostgREST directo.

**Esto ya está documentado y aceptado**, con el razonamiento explícito y el
lugar donde se arreglaría, en
`src/features/catalogo/queries/office-vehicle-edit.client.ts`: «ocultamiento
en la APP, no un límite de seguridad […] Si algún día hay que cerrarlo de
verdad, el lugar es la RLS —una vista sin esas columnas para quien no sea
admin/owner—, no esta query».

No cuenta como hallazgo nuevo. Se lista porque **un buscador es exactamente el
tipo de superficie que erosiona esa suposición**: hoy hay que _saber_ armar el
request; un buscador con `select('*')` lo mostraría solo. De ahí §4.3.

**Asimetría que sí conviene mirar**: `purchase_price_china` no tiene **ni
siquiera el gate de UI** que sí tienen `min_price_usd` y `note` — se renderiza
sin ninguna condición de rol en `quote-catalog-card.tsx:51` y
`catalog-detail-body.tsx:88`. Puede ser deliberado (el asesor necesita el
costo para negociar). Si no lo es, es la más fácil de cerrar de las seis.

### F7 — El gate de rutas se salta con una cabecera de prefetch · **informativa**

`src/proxy.ts` — el `config.matcher` excluye toda petición con
`next-router-prefetch` o `purpose: prefetch`.

Está **documentado y compensado**: `src/app/(editor)/layout.tsx` hace
`requireProfile()` por su cuenta y el comentario dice exactamente eso.

Se anota porque el buscador va a agregar destinos: **cada ruta nueva a la que
se pueda llegar desde el panel necesita su propio `requireProfile()`**, no
confiar en el proxy.

---

## 12. Orden de trabajo sugerido

**F1 y F3 valen más que el buscador entero.** Las dos abren caminos a un
teléfono completo de un lead ajeno, hoy, sin nada nuevo. F2 es la más
silenciosa y bloquea una parte del alcance de la v1 (seguimientos, y el uso de
`last_follow_up_summary`).

1. ~~Cerrar **F1** y **F3**.~~ ✅ 2026-08-28.
2. ~~Cerrar **F2**~~ ✅ 2026-08-28 — habilita seguimientos como entidad
   buscable.
3. ~~Escapar comodines (**F5**)~~ ✅ 2026-08-28 — la misma línea en los dos
   RPC existentes; los cinco nuevos la heredan.
4. ~~Índices (§9.1) + RPC (§9.2), en una migración.~~ ✅ 2026-08-28 —
   `20260828080000_search_global.sql`: un índice (no cinco, §9.1) y cuatro RPC
   (no cinco, §3.2), más `search_pattern()`.
5. ~~Feature `buscador` (§9.4)~~ — **capa de datos** ✅ 2026-08-28. **Falta la
   UI**: overlay en `topbar-app.tsx`, secciones, la línea incondicional de
   simulación (§5.4), debounce de 250 ms + descarte de respuestas viejas
   (§8.4), y la promoción de identificador exacto (§6.3).
6. Test de regresión para **F4**.
7. Cotizaciones: primero llevar a la base el recorte que hoy vive en
   `getQuotesList`, después incorporarlas al buscador (§3.2).
