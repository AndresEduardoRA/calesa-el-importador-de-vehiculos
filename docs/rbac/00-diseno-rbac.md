# Diseño del sistema de roles y permisos dinámico (RBAC)

> **Estado**: documento de diseño. **No se escribió código, SQL ni migraciones.**
> **Audiencia**: sesiones futuras sin contexto previo. Todo lo necesario para
> ejecutar la migración está acá; no hace falta re-auditar el repo.
> **Fecha de auditoría**: 2026-08-03, rama `roles`, commit `afb4c51`.

> ## ⚠ Alcance acotado — leer antes de ejecutar nada
>
> Este documento describe **9 fases**. El alcance decidido es
> **Fases 0 → 1 → 2 → 3 + la UI**. **Las Fases 4 a 7 quedan diferidas** hasta
> que aparezca un caso de negocio que las pida.
>
> **Estado: Fases 0, 1, 2 y 3 ✅ ejecutadas.** Queda la UI de administración.
>
> El motivo es la respuesta a §11 P1: el caso de uso es **puramente aditivo**
> (sumar capacidades a los tres roles actuales, nunca restar). Agregar permisos
> de logística funciona apenas se hace el swap de la fachada (Fase 2); lo que
> exigía migrar las ~90 políticas viejas era poder **quitar** capacidades.
>
> **§11 P1, P3 y P6 ya están respondidas** y acotan el plan; no se re-abren.
> El detalle está en [README.md § Alcance acotado](README.md#alcance-acotado-del-plan--leer-antes-que-el-plan).
>
> La **Fase 0 ya está ejecutada**: la red de regresión vive en
> [`baseline.csv`](baseline.csv), [`baseline-policies.sql`](baseline-policies.sql)
> y [`scripts/rbac-smoke.sh`](../../scripts/rbac-smoke.sh). El README documenta
> **8 diferencias entre este inventario y lo que hay realmente en la base**,
> incluida una escalada de privilegios preexistente en `profiles`.

---

## 1. Resumen de lo leído

1. `public.user_role` es un enum de 3 valores (`owner`, `admin`, `advisor`);
   `profiles.role NOT NULL DEFAULT 'advisor'` es la única fuente de rol.
2. Hay **184 sentencias `CREATE POLICY`** en `supabase/migrations/`; **~90
   dependen del enum** (85 vía `get_my_role()`, 5 vía subquery directa a
   `profiles.role`) y **24** usan `has_permission()`.
3. La fachada `has_permission()` tiene **7 claves** (la 7.ª,
   `logistics.customs.write`, se agregó en `20260801120003`); todas las
   políticas la invocan con **clave literal constante** envuelta en `(SELECT …)`.
4. **La fachada tiene 3 fugas dentro del propio módulo de logística**:
   `shipments: leer` y `customs_declarations: leer` comparan `get_my_role()`
   directo; `can_access_vehicle_logistics()` abre con
   `get_my_role() in ('admin','owner')`; y `change_vehicle_state()` nunca pasó
   por la fachada.
5. `ROLE_GATE` (TypeScript) está **hoy sincronizado** con el `CASE` de SQL,
   pero la sincronía es manual y el frontend dispara 7 RPC en paralelo por
   request.
6. **Tercera fuente de verdad no documentada**:
   [vehicle-detail.ts:97](../../src/features/vehiculos/queries/vehicle-detail.ts#L97)
   filtra transiciones con `allowed_roles.length === 0 || includes(role)`,
   ignorando `vehicle_state_transitions.allowed_roles` y la regla "owner/admin
   siempre pueden" → con los estados logísticos (`allowed_roles = '{}'`) la UI
   ofrece destinos que el RPC rechaza.
7. `allowed_roles user_role[]` vive en `vehicle_states` (DEFAULT `{owner}`) y
   `vehicle_state_transitions`; **no hay UI que los edite** — solo se escriben
   por migración.
8. ~40 funciones SQL dependen del rol: 24 RPC con gate
   `not in ('admin','owner')` y **~10 fan-outs de notificación** que eligen
   destinatarios con `role in ('admin','owner')`.
9. **Privacidad de leads**: `get_lead_phone()`/`get_lead_phones()` enmascaran
   el teléfono **incluso para owner/admin** salvo presencia en `lead_advisors`
   (comentado explícitamente en SQL: es deliberado). `can_access_lead()` sí
   mezcla rol + fila.
10. Perspectiva: cookie + `ALLOWED: Record<UserRole, UserRole[]>` (retículo
    hardcodeado `advisor ⊂ admin ⊂ owner`), clampeada server-side. Es
    simulación de UI; RLS ve el rol real. Puntos ciegos deliberados: `canDrag`
    y alcance de embarques.
11. Frontend: `requireRole` en 17 sitios, `checkAdminOrOwner` en 4 archivos,
    `currentUserRole` drilleado por 6 componentes de cotizaciones, 3 dashboards
    por rol, y **4 mapas exhaustivos `Record<UserRole, …>`** que rompen al
    ampliar el tipo.
12. `set_user_role(uuid, user_role)` lleva el enum en su firma → cambiar el
    enum cambia la API pública de PostgREST.
13. `has_permission` está `GRANT`-eada a `anon` y es `STABLE` sin
    `SECURITY DEFINER`; funciona solo porque delega en `get_my_role()`.
14. No hay `src/middleware.ts`: todo el gate vive en Server Components/actions.
15. `docs/logistica/00-diseno-modulo.md` §2.3 ya marcó 2 de estas deudas
    (`allowed_roles`, `set_user_role`); las otras 4 no estaban registradas.

---

## 2. Inventario del acoplamiento actual

> Este es el entregable más valioso del documento. Sin él, cualquier migración
> es a ciegas. Los niveles de riesgo son de **migración** (probabilidad de
> romper algo × costo de romperlo), no de seguridad.

**Escala de riesgo**

| Nivel      | Significado                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| 🟢 BAJO    | Gate de rol puro, sin predicado de fila. Romperlo se nota al instante y no expone datos ajenos.                  |
| 🟡 MEDIO   | Gate de rol combinado con propiedad (`created_by`, `advisor_id`). Romperlo puede ampliar acceso silenciosamente. |
| 🟠 ALTO    | Toca datos de clientes o dinero, o la lógica está duplicada en 2+ lugares.                                       |
| 🔴 CRÍTICO | Modelo de privacidad de leads o capacidad de administrar el propio sistema de permisos.                          |

### 2.1 El núcleo (todo lo demás cuelga de acá)

| Objeto                                      | Tipo                              | Dependencia del enum                                              | Riesgo                   |
| ------------------------------------------- | --------------------------------- | ----------------------------------------------------------------- | ------------------------ |
| `public.user_role`                          | ENUM                              | `('owner','admin','advisor')`                                     | 🟠                       |
| `profiles.role`                             | columna                           | `user_role NOT NULL DEFAULT 'advisor'`                            | 🟠                       |
| `public.get_my_role()`                      | función `STABLE SECURITY DEFINER` | `select role from profiles where id = auth.uid()`                 | 🟠                       |
| `public.has_permission(p_key text)`         | función `STABLE`                  | `CASE` de 7 claves sobre `get_my_role()`                          | 🟢 (es el punto de swap) |
| `public.get_owner_id()`                     | función                           | `where role = 'owner' and is_active and not is_blocked`           | 🟡                       |
| `public.can_access_lead(uuid)`              | función `SECURITY DEFINER`        | `(select role …) in ('admin','owner') or exists(lead_advisors …)` | 🔴                       |
| `public.can_access_vehicle_logistics(uuid)` | función `SECURITY DEFINER`        | `get_my_role() in ('admin','owner') or …`                         | 🟠                       |
| `public.can_access_contact_company(uuid)`   | función                           | `get_my_role() in ('admin','owner')`                              | 🟢                       |
| `public.is_lead_owner(uuid)`                | función                           | **sin rol** — solo `lead_advisors.access_type='owner'`            | 🟢 (no migra)            |
| `public.mask_phone(text)`                   | función `IMMUTABLE`               | **sin rol**                                                       | 🟢 (no migra)            |

### 2.2 Políticas RLS que usan `has_permission()` — 24 (la apuesta)

Todas con la forma `USING ((SELECT public.has_permission('<clave literal>')))`.
**Ninguna** pasa una clave dinámica ni una columna. Esto es lo que hace viable
el swap de tripas.

| Tabla                          | Políticas                                        | Clave                          | Migración              | Riesgo |
| ------------------------------ | ------------------------------------------------ | ------------------------------ | ---------------------- | ------ |
| `vehicle_documents`            | insertar, editar, eliminar                       | `logistics.document.write`     | ninguna (transparente) | 🟢     |
| `vehicle_expenses`             | insertar, editar, eliminar                       | `logistics.expense.write`      | ninguna                | 🟢     |
| `shipments`                    | insertar, editar, eliminar                       | `logistics.shipment.write`     | ninguna                | 🟢     |
| `shipment_vehicles`            | insertar, editar, eliminar                       | `logistics.shipment.write`     | ninguna                | 🟢     |
| `customs_declarations`         | insertar, editar, eliminar                       | `logistics.customs.write`      | ninguna                | 🟢     |
| `customs_declaration_vehicles` | insertar, editar, eliminar                       | `logistics.customs.write`      | ninguna                | 🟢     |
| `document_types`               | gestionar                                        | `logistics.catalog.write`      | ninguna                | 🟢     |
| `expense_categories`           | gestionar                                        | `logistics.catalog.write`      | ninguna                | 🟢     |
| `vehicle_state_requirements`   | gestionar                                        | `logistics.state_config.write` | ninguna                | 🟢     |
| `storage.objects`              | `vehicle_files_{insert,update,delete}_logistics` | `logistics.document.write`     | ninguna                | 🟢     |

Además, dos consumidores no-RLS de la fachada:

| Objeto                           | Uso                                                                              | Riesgo |
| -------------------------------- | -------------------------------------------------------------------------------- | ------ |
| `get_vehicle_margin(uuid)`       | `if not has_permission('logistics.margin.read') then raise 'Sin permisos'`       | 🟢     |
| `getLogisticsPermissions()` (TS) | ~~7 llamadas RPC `has_permission` + `ROLE_GATE`~~ ✅ Fase 3: 1 llamada, sin mapa | 🟢     |

### 2.3 Las 3 fugas de la fachada dentro de logística

**Esto contradice el enunciado "las políticas de logística no se tocan".**

| Objeto                           | Expresión real                                                                                                     | Por qué se escapó                                                                                                    | Riesgo |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------ |
| `shipments: leer`                | `(SELECT get_my_role()) = ANY(ARRAY['admin','owner']) OR EXISTS(shipment_vehicles → can_access_vehicle_logistics)` | La lectura por fila se decidió gobernar con `can_access_vehicle_logistics()`, pero el atajo admin/owner quedó inline | 🟡     |
| `customs_declarations: leer`     | idéntica a la anterior (copia declarada en el comentario de la migración)                                          | igual                                                                                                                | 🟡     |
| `can_access_vehicle_logistics()` | `get_my_role() in ('admin','owner') or …`                                                                          | Deliberado: `has_permission()` no tiene contexto de fila                                                             | 🟠     |

### 2.4 Políticas RLS que comparan el enum directamente — ~90

Agrupadas por módulo. `R` = `get_my_role()`; `A|O` = `('admin','owner')`;
`O` = `= 'owner'`; `A|O|Adv` = los tres.

#### Configuración y catálogos globales — 🟢 BAJO (13 políticas, 11 objetos)

| Tabla                    | Política                                     | Expresión  |
| ------------------------ | -------------------------------------------- | ---------- |
| `app_settings`           | owner editar                                 | `R = O`    |
| `catalog_categories`     | admin/owner gestionar                        | `R = A\|O` |
| `catalog_vehicles`       | admin/owner gestionar                        | `R = A\|O` |
| `catalog_vehicle_images` | admin/owner gestionar                        | `R = A\|O` |
| `contact_categories`     | admin/owner                                  | `R = A\|O` |
| `ports`                  | admin/owner gestionar                        | `R = A\|O` |
| `tax_ice_brackets`       | gestionar                                    | `R = A\|O` |
| `tax_vehicle_types`      | gestionar                                    | `R = A\|O` |
| `transport_rates`        | gestionar                                    | `R = A\|O` |
| `transport_routes`       | gestionar                                    | `R = A\|O` |
| `storage.objects`        | `catalog_{insert,update,delete}_admin_owner` | `R = A\|O` |

#### Auditoría y perfiles — 🟠 ALTO (6 políticas)

| Tabla        | Política           | Expresión                                                                           | Nota                                                                                                |
| ------------ | ------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `audit_logs` | solo owner lee     | `R = O`                                                                             |                                                                                                     |
| `audit_logs` | admin lee no-owner | `R = 'admin' AND NOT EXISTS(profiles p WHERE p.id = actor_id AND p.role = 'owner')` | **No traduce a multi-rol**: "el actor es owner" deja de ser una pregunta bien definida. Ver §11 P2. |
| `profiles`   | admin editar       | `R = 'admin' AND id <> auth.uid() AND role <> 'owner'`                              | Compara el rol de la **fila destino**                                                               |
| `profiles`   | owner editar       | `R = O`                                                                             |                                                                                                     |
| `profiles`   | owner eliminar     | `R = O`                                                                             |                                                                                                     |
| `profiles`   | editar propio      | subquery a `profiles.role`                                                          |                                                                                                     |

#### Vehículos e inventario — 🟡 MEDIO (16 políticas)

| Tabla                          | Políticas                        | Expresión                                            |
| ------------------------------ | -------------------------------- | ---------------------------------------------------- |
| `vehicles`                     | editar                           | `created_by = uid OR R = A\|O`                       |
| `vehicles`                     | insertar                         | `R = A\|O\|Adv AND NOT is_blocked`                   |
| `vehicles`                     | owner eliminar                   | `R = O`                                              |
| `vehicle_follow_ups`           | editar, eliminar, insertar, leer | `created_by = uid OR R = A\|O` (+ `visibility`)      |
| `vehicle_interests`            | editar, eliminar, leer           | `advisor_id = uid OR R = A\|O` (+ `can_access_lead`) |
| `vehicle_leads`                | gestionar, leer                  | `R = A\|O` (+ `can_access_lead`)                     |
| `vehicle_reservations` (`vr:`) | editar, eliminar, leer           | `R = A\|O OR advisor_id = uid`                       |
| `vehicle_states`               | owner CRUD                       | `R = O`                                              |
| `vehicle_state_transitions`    | owner CRUD                       | `R = O`                                              |

#### Pagos y ventas — 🟠 ALTO (8 políticas, tocan dinero)

| Tabla              | Políticas                               | Expresión                                                  |
| ------------------ | --------------------------------------- | ---------------------------------------------------------- |
| `vehicle_payments` | insertar/editar/eliminar **solo owner** | `R = O`                                                    |
| `vehicle_payments` | leer                                    | `R = A\|O OR can_access_lead(lead_id)`                     |
| `sales`            | editar, eliminar, insertar              | `R = A\|O`                                                 |
| `sales`            | leer                                    | `R = A\|O OR advisor_id = uid OR can_access_lead(lead_id)` |

#### Cotizaciones — 🟡 MEDIO (9 políticas)

| Tabla               | Políticas                                 | Expresión                            |
| ------------------- | ----------------------------------------- | ------------------------------------ |
| `quotes`            | editar                                    | `created_by = uid OR R = A\|O`       |
| `quotes`            | insertar                                  | `R = A\|O\|Adv AND created_by = uid` |
| `quote_comments`    | editar, eliminar                          | `author_id = uid OR R = A\|O`        |
| `quote_comments`    | insertar                                  | subquery a `profiles.role`           |
| `quote_attachments` | editar, eliminar                          | `R = A\|O`                           |
| `quote_reports`     | eliminar, leer                            | `R = A\|O` (+ `reporter_id`)         |
| `storage.objects`   | `quote_files_{update,delete}_admin_owner` | `R = A\|O`                           |

#### Oportunidades y agenda — 🟡 MEDIO (11 políticas)

| Tabla                                | Políticas                        | Expresión                                            |
| ------------------------------------ | -------------------------------- | ---------------------------------------------------- |
| `opportunities`                      | editar, eliminar, leer           | `R = A\|O OR advisor_id = uid` (+ `can_access_lead`) |
| `opportunity_state_history` (`osh:`) | leer                             | `R = A\|O OR can_access_lead(o.lead_id)`             |
| `pipelines`                          | dueño insertar                   | subquery a `profiles.role`                           |
| `events`                             | editar, eliminar, insertar, leer | `created_by = uid OR R = A\|O` (+ `visibility`)      |
| `event_recipients`                   | editar, insertar, leer           | `R = A\|O OR is_event_creator(...)`                  |
| `help_links`                         | editar, eliminar, insertar       | `(owner_id IS NULL AND R = A\|O) OR owner_id = uid`  |

#### Chat y tareas — 🟠 ALTO (12 políticas) ⁽³⁾

**Sin rama admin/owner en ninguna lectura, y es deliberado**: un directo es
privado, y el prototipo precarga el título de una tarea con el TEXTO del
mensaje, así que una rama admin en `tasks` filtraría el cuerpo de un mensaje
directo con un `select title from tasks`. Es el único dominio del sistema donde
`admin`/`owner` **no** ven todo, y romperlo es una fuga, no una mejora.

| Tabla                       | Políticas                        | Expresión                                                                                                                              |
| --------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `chat_conversations`        | editar, insertar, leer           | `is_chat_member(id) OR is_chat_conversation_creator(id)`; `is_everyone` con gate de rol                                                |
| `chat_conversation_members` | editar, insertar, leer           | `is_chat_member(conversation_id)` (+ `member_id = uid` en editar)                                                                      |
| `chat_messages`             | editar, eliminar, insertar, leer | `sender_id = uid` / `is_chat_member(...)`; insertar exige además `can_see_event_directly(event_id)` y `can_see_task_directly(task_id)` |
| `tasks`                     | editar, insertar, leer           | `assignee_id = uid OR created_by = uid OR can_access_task(id)` — **sin rama de rol**                                                   |
| `tasks`                     | eliminar                         | `created_by = uid` (+ `is_blocked`)                                                                                                    |

**Columnas escribibles** (`GRANT UPDATE` por columna, no RLS —la RLS no puede
restringir columnas): `tasks` → `title`, `description`, `due_at`, `status`.
**`assignee_id` NO está**, y no puede volver: es rama de `"tasks: leer"`, o sea
una columna que otorga permisos. Su único camino de escritura es
`reassign_task()` (§2.5).

⁽³⁾ Dominio agregado a este documento el **2026-09-05**, fuera de la migración
de fases: no existía cuando se escribió el inventario. Lo crearon
`20260904010000_chat_interno.sql` y las seis migraciones que lo siguieron
(`…020000` a `…110000`, incluido el incidente de `…070000`), y lo extendió
`20260905020000_standalone_tasks.sql` (ver `docs/ESTADO.md`, filas `chat` y
`agenda`). Ninguna de esas policies pasa por el sistema de claves dinámicas que
este documento diseña; varias no tienen gate de rol **a propósito**, así que
Fase 7 no debe "normalizarlas" sin releer primero
`docs/DECISIONES.md` (entradas del 2026-09-04 y 2026-09-05).

#### Contactos — 🟢 BAJO (4 políticas)

`contact_companies`: editar / eliminar / insertar / leer, todas
`R = A|O AND (visibility = 'shared' OR owner_id = uid)`.

#### **Leads — 🔴 CRÍTICO (13 políticas + 1 vista + 2 funciones de teléfono)**

| Objeto                                       | Políticas / detalle                                                                         | Expresión                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `leads`                                      | leer                                                                                        | `R = A\|O OR created_by = uid OR can_access_lead(id)`                                                                 |
| `leads` ⁽²⁾                                  | editar                                                                                      | **sin rol** — `created_by = uid OR can_write_lead(id)`                                                                |
| `leads`                                      | admin/owner eliminar                                                                        | `R = A\|O` (política huérfana: sin action ni RPC que la ejerza)                                                       |
| `leads`                                      | insertar                                                                                    | subquery a `profiles.role in ('advisor','admin','owner')` + `NOT is_blocked`                                          |
| `lead_advisors`                              | gestionar                                                                                   | `R = A\|O`                                                                                                            |
| `lead_advisors`                              | leer                                                                                        | `advisor_id = uid OR R = A\|O OR is_lead_owner(lead_id)`                                                              |
| `lead_phones`                                | editar con acceso                                                                           | `R = A\|O OR EXISTS(lead_advisors …)` (sin tocar — sin llamador desde la app)                                         |
| `lead_phones` ⁽²⁾                            | insertar/eliminar con acceso                                                                | **sin rol** — `can_write_lead(lead_id)` (el DELETE era admin/owner-only)                                              |
| `lead_phones`                                | leer con acceso activo                                                                      | **sin rol** — solo `lead_advisors`                                                                                    |
| `lead_tags`                                  | insertar propias                                                                            | subquery a `profiles.role`                                                                                            |
| `follow_ups` ⁽²⁾                             | editar, eliminar                                                                            | **sin rol** — `advisor_id = uid OR is_lead_owner`                                                                     |
| `follow_ups`                                 | insertar, leer                                                                              | `advisor_id = uid OR is_lead_owner OR R = A\|O` (+ `visibility`; insertar usa `can_write_lead`, no `can_access_lead`) |
| `leads_safe` (VIEW, `security_invoker=true`) | `primary_phone = get_lead_phone(id)`, `phone_visible = EXISTS(lead_advisors …)`             | **sin rol**                                                                                                           |
| `get_lead_phone(uuid)`                       | **enmascara para todos salvo `lead_advisors`, incluyendo admin y owner** (comentado en SQL) | 🔴 **la trampa**                                                                                                      |
| `get_lead_phones(uuid)`                      | `v_full := EXISTS(lead_advisors …)` — mismo criterio                                        | 🔴                                                                                                                    |

> **Regla que hay que preservar palabra por palabra**: el enmascarado de
> teléfonos **no depende del rol**. Un owner que no está en `lead_advisors` ve
> `****12`. Al migrar es tentador "arreglarlo" añadiendo una clave
> `leads.phone.read_all`. **No la agregues.** Si el negocio la quiere, es una
> decisión aparte (→ §11 P4), no un efecto colateral de la migración.

⁽²⁾ Filas actualizadas por `20260905000000_lead_write_scope.sql` (2026-09-05,
fuera de esta migración de fases) — igual que la nota ⁽¹⁾ de §2.5. Ese mismo
día también pasaron de `can_access_lead` a `can_write_lead`, sin fila propia
en esta tabla porque `insertar` no está enumerado en las filas de
`opportunities`/`vehicle_interests` de "Vehículos e inventario"/"Oportunidades
y agenda" más arriba (solo listan editar/eliminar/leer, sin tocar): la policy
`opportunities: insertar`, la policy `vehicle_interests: insertar`, y
`lead_tag_assignments: insertar` (nueva: antes solo miraba la etiqueta propia,
ahora también el lead) más `lead_tag_assignments: eliminar` (idem).

### 2.5 Funciones SQL con gate de rol — 30 RPC ⁽⁴⁾⁽⁵⁾

Todas `SECURITY DEFINER` **salvo las marcadas ⁽⁴⁾**, invocables directamente
desde el navegador vía PostgREST. **Migrar la política sin migrar la función
deja el gate viejo vivo.**

| Función                              | Gate                                                                                                | Clave sugerida            | Riesgo |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------- | ------ |
| `set_user_role(uuid, user_role)`     | `not in (admin,owner)`; **`admin` no puede asignar/quitar `owner`**; no podés cambiar tu propio rol | `rbac.user_role.write`    | 🔴     |
| `set_user_blocked(uuid, bool, text)` | `not in (admin,owner)`; `admin` no bloquea al `owner`; no te bloqueás a vos mismo                   | `users.block`             | 🟠     |
| `reassign_advisor(uuid, uuid)`       | `not in (owner,admin)`                                                                              | `users.reassign`          | 🟠     |
| `get_analytics(...)`                 | `<> 'owner'` (+ lista asesores con `role='advisor'`)                                                | `analytics.read`          | 🟡     |
| `update_quote_constants(jsonb)`      | `not in (admin,owner)`                                                                              | `config.quote.write`      | 🟢     |
| `confirm_reservation(...)`           | `<> 'owner'`                                                                                        | `reservations.confirm`    | 🟡     |
| `release_reservation(...)`           | `not in (admin,owner) and advisor_id <> uid`                                                        | `reservations.release`    | 🟡     |
| `set_payment_refund(...)`            | `not in (admin,owner)`                                                                              | `payments.refund`         | 🟠     |
| `link_vehicle_to_lead(...)`          | `not in (admin,owner)`                                                                              | `vehicles.link_lead`      | 🟡     |
| `unlink_vehicle_from_lead(...)`      | `not in (admin,owner)`                                                                              | `vehicles.link_lead`      | 🟡     |
| `delete_vehicle(uuid)`               | `not in (owner,admin) and created_by <> uid`                                                        | `vehicles.delete`         | 🟡     |
| `delete_quote_comment(uuid)`         | `author_id <> uid and not in (admin,owner)`                                                         | `quotes.comment.moderate` | 🟢     |
| `set_quote_status(...)`              | lee `profiles.role` a `text`, `not in (owner,admin)`                                                | `quotes.status.write`     | 🟢     |
| `delete_quote(uuid)`                 | lee `profiles.role` a `text`                                                                        | `quotes.delete`           | 🟢     |
| `report_quote(...)`                  | sin gate de rol; fan-out a `admin/owner`                                                            | —                         | 🟢     |
| `change_opportunity_stage(...)`      | `not in (admin,owner) and advisor_id <> uid`                                                        | `opportunities.move.any`  | 🟡     |
| `change_vehicle_state(...)`          | `allowed_roles` + "owner/admin siempre"                                                             | ver §2.6                  | 🟠     |
| `share_lead(uuid, uuid)` ⁽¹⁾         | `is_lead_owner()` únicamente — perdió la rama de rol entera                                         | `leads.share.any`         | 🟢     |
| `unshare_lead(uuid, uuid)` ⁽¹⁾       | ídem                                                                                                | `leads.share.any`         | 🟢     |
| `transfer_lead_ownership(...)` ⁽¹⁾   | `<> 'owner'` → cae a `is_lead_owner` (perdió `admin`; `owner` queda deliberado, ver nota)           | `leads.transfer.any`      | 🟡     |
| `update_lead_phone(uuid, text)` ⁽¹⁾  | `can_write_lead()` (creador o `lead_advisors` vigente) — perdió `not in (admin,owner)`              | `leads.phone.write.any`   | 🟢     |
| `create_lead(...)`                   | `profiles.role not in (advisor,admin,owner)` + `is_blocked`                                         | `leads.create`            | 🟠     |
| `check_lead_phone(text)`             | ídem `create_lead`                                                                                  | `leads.create`            | 🟠     |
| `acquire_inactive_lead(uuid)`        | **sin gate de rol** (solo inactividad)                                                              | —                         | 🟡     |
| `create_chat_task(...)` ⁽⁴⁾          | **sin gate de rol**: `is_chat_member` + responsable miembro de la conversación                      | —                         | 🟠     |
| `create_chat_event(...)` ⁽⁴⁾         | **sin gate de rol**: `is_chat_member`; recalcula `visibility` en SQL, nunca la recibe               | —                         | 🟠     |
| `create_chat_conversation(...)` ⁽⁴⁾  | sin gate salvo `is_everyone`, que exige `admin/owner`                                               | `chat.everyone.create`    | 🟡     |
| `reassign_task(uuid, uuid)` ⁽⁵⁾      | **sin gate de rol**: alcance de `"tasks: editar"` + no-concesión (ver nota)                         | —                         | 🔴     |
| `delete_task(uuid)`                  | `created_by = uid OR R = A\|O`                                                                      | `tasks.delete.any`        | 🟢     |
| `delete_chat_message(uuid)`          | `sender_id = uid OR R = A\|O`                                                                       | `chat.message.moderate`   | 🟢     |

⁽¹⁾ **`20260905000000_lead_write_scope.sql` (2026-09-05) cerró estas cuatro
fuera de esta migración de fases**, como cierre puntual de la escritura sobre
`leads` (ver `docs/ESTADO.md`, fila `leads`, entrada del 2026-09-05) — no como
parte del Fase 7 de abajo. La distinción importa para quien retome esa fase:
el gate sigue siendo un chequeo de rol hardcodeado (`v_caller_role <> 'owner'`
en vez de `has_permission('leads.transfer.any')`), no el sistema de claves
dinámicas que este documento diseña. Si Fase 7 arranca, esta tabla y la
Sesión B de la Fase 7 (`00-diseno-rbac.md` más abajo) hay que releerlas contra
el estado real de la BD, no asumir que siguen `not in (admin,owner)` como acá
describía antes de esa fecha. El resto de las filas que ya estaban en esta tabla
el 2026-09-05 **no** se tocó: siguen con su gate de rol tal cual.

⁽⁴⁾ **`SECURITY INVOKER`, no `DEFINER`** — la excepción a la primera frase de
esta sección. Es deliberado: las tres corren bajo la RLS del llamante y no
hacen nada que él no pudiera hacer con los mismos INSERT sueltos; existen por
**atomicidad**, no por permisos (ver `docs/DECISIONES.md`, 2026-09-04). No
aplicarles el criterio de `SECURITY DEFINER` de §2.5 al migrar.

⁽⁵⁾ `reassign_task()` es el **único** camino de escritura de
`tasks.assignee_id` desde `20260904090000`, y su riesgo es 🔴 porque esa
columna otorga lectura: la función hace cumplir que **reasignar no puede
conceder acceso** (el destino ya tiene que alcanzar la tarea). Desde
`20260905020000` bifurca por origen — para una tarea nacida en el chat la regla
es la de siempre; para una nacida en la agenda, sólo su creador puede pasarla a
un tercero, y `is_standalone_task()` distingue los dos casos sin filtrar
`deleted_at`, para que borrar la ficha no sirva de lavado. Cualquier fase que
toque esta función tiene que releer esa entrada antes.

### 2.6 `allowed_roles` y `change_vehicle_state()` — 🟠 ALTO

| Objeto                                    | Detalle                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicle_states.allowed_roles`            | `user_role[] NOT NULL DEFAULT ARRAY['owner']`                                                                                                                                                                                                                                                                                                                                                                                      |
| `vehicle_state_transitions.allowed_roles` | `user_role[]` NULL-able (si NULL, hereda del estado destino)                                                                                                                                                                                                                                                                                                                                                                       |
| `change_vehicle_state()`                  | `v_allowed_roles := coalesce(v_transition.allowed_roles, v_dest.allowed_roles)`; luego `if v_caller_role not in ('owner','admin') then if not (v_caller_role = any(v_allowed_roles)) then raise`                                                                                                                                                                                                                                   |
| Datos actuales                            | Estados logísticos sembrados con `allowed_roles = '{}'::user_role[]` (ningún advisor); transiciones logísticas con `ARRAY['owner','admin']`                                                                                                                                                                                                                                                                                        |
| **UI de edición**                         | **No existe.** Estas columnas solo se escriben por migración. → baja mucho el riesgo real de esta fase.                                                                                                                                                                                                                                                                                                                            |
| **Divergencia**                           | [vehicle-detail.ts:97](../../src/features/vehiculos/queries/vehicle-detail.ts#L97): `st.is_active && (st.allowed_roles.length === 0 \|\| st.allowed_roles.includes(role))`. Usa **solo** `vehicle_states.allowed_roles`, ignora el de la transición, e interpreta `'{}'` como "todos" cuando SQL lo interpreta como "nadie salvo owner/admin". Resultado hoy: a un advisor la UI le ofrece destinos logísticos que el RPC rechaza. |
| Consumidor extra                          | [vehiculos/page.tsx:57](<../../src/app/(dashboard)/vehiculos/page.tsx#L57>) pasa `allowed_roles` al `FilterBar`; [lead-form/types.ts:31](../../src/features/leads/components/lead-form/types.ts#L31) lo declara `string[]`.                                                                                                                                                                                                        |

### 2.7 Fan-out de notificaciones por rol — 🟡 MEDIO (10 funciones)

Ninguna es un gate de permiso: eligen **destinatarios**. Si el rol `admin`
desaparece o se renombra, estas funciones dejan de notificar **en silencio**
(no fallan, simplemente el `insert … select` no devuelve filas).

| Función                               | Selector                                                     | Origen           |
| ------------------------------------- | ------------------------------------------------------------ | ---------------- |
| `notify_vehicle_state_change(...)`    | `role in ('admin','owner') and is_active and not is_blocked` | `remote_schema`  |
| `notify_auction_ended(uuid)`          | ídem                                                         | `remote_schema`  |
| `notify_auctions_ending_soon()`       | ídem                                                         | `remote_schema`  |
| `notify_reservation_win(...)`         | ídem                                                         | `remote_schema`  |
| `report_quote(...)`                   | ídem                                                         | `remote_schema`  |
| `notify_expense_over_budget()`        | ídem                                                         | `20260802130002` |
| `notify_customs_tax_due()`            | ídem                                                         | `20260802130002` |
| `notify_stalled_logistics_vehicles()` | ídem                                                         | `20260802130002` |
| `notify_shipment_eta_due()`           | ídem                                                         | `20260802130002` |
| `get_analytics(...)`                  | `role = 'advisor'` (lista de asesores del reporte)           | `remote_schema`  |
| `get_owner_id()`                      | `role = 'owner' … order by created_at limit 1`               | `remote_schema`  |

### 2.8 Frontend

#### Infraestructura de rol/perspectiva — 🟠 ALTO

| Archivo                                                                                                | Qué contiene                                                                                         | Rompe si…                                |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| [src/types/database.ts](../../src/types/database.ts)                                                   | alias `UserRole`                                                                                     | el enum deja de ser unión de 3 literales |
| [src/lib/layout/perspective-shared.ts](../../src/lib/layout/perspective-shared.ts)                     | `ALLOWED: Record<UserRole, UserRole[]>`, `PERSPECTIVE_LABEL: Record<UserRole,string>`, `Perspective` | **mapa exhaustivo**                      |
| [src/lib/layout/perspective.ts](../../src/lib/layout/perspective.ts)                                   | `getPerspective()`: clampea cookie a `ALLOWED[realRole]`                                             |                                          |
| [src/lib/layout/perspective-actions.ts](../../src/lib/layout/perspective-actions.ts)                   | `setPerspective(role)`: valida contra `ALLOWED[realRole]`                                            |                                          |
| [src/lib/layout/nav.ts](../../src/lib/layout/nav.ts)                                                   | `NavItem.roles?: UserRole[]`, `visibleNav(role)`; `/actividad` y `/usuarios` gateados                |                                          |
| [src/lib/utils.ts:76](../../src/lib/utils.ts#L76)                                                      | `roleLabel: Record<UserRole,string>`                                                                 | **mapa exhaustivo**                      |
| [src/components/ui/ui.tsx:109](../../src/components/ui/ui.tsx#L109)                                    | `roleStyle`, `roleBg` (`Record<UserRole,…>`), `RoleBadge`                                            | **2 mapas exhaustivos**                  |
| [src/components/layout/types.ts](../../src/components/layout/types.ts)                                 | `perspective: UserRole`, `allowed: UserRole[]`                                                       |                                          |
| [src/components/layout/perspective-switcher.tsx](../../src/components/layout/perspective-switcher.tsx) | tabs del switcher                                                                                    |                                          |
| `sidebar.tsx`, `topbar-app.tsx`                                                                        | `visibleNav(perspective)` + `roleLabel[profile.role]`                                                |                                          |
| [src/features/auth/lib/auth.ts](../../src/features/auth/lib/auth.ts)                                   | `requireRole(...roles)`, `checkAdminOrOwner()`                                                       |                                          |

> Los **4 mapas exhaustivos** (`roleStyle`, `roleBg`, `roleLabel`,
> `ALLOWED`/`PERSPECTIVE_LABEL`) son el punto de ruptura de compilación cuando
> `pnpm gen:types` amplíe `UserRole`. Hay que convertirlos a lookup con
> fallback **antes** de tocar el tipo (Fase 3).

#### Gates en páginas y actions — 🟡 MEDIO

| Sitio                                                          | Gate                                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `app/(dashboard)/actividad/page.tsx:70`                        | `requireRole('owner','admin')`                                                                  |
| `app/(dashboard)/usuarios/page.tsx:17,23,24`                   | `requireRole('admin','owner')` + `isOwner`/`isAdmin` desde perspectiva                          |
| `features/cotizaciones/catalog-actions.ts`                     | `requireRole('admin','owner')` ×10                                                              |
| `features/configuracion/actions/port-actions.ts`               | `requireRole('admin','owner')` ×4                                                               |
| `features/configuracion/actions/settings-actions.ts`           | `requireRole` + `checkAdminOrOwner`                                                             |
| `features/configuracion/actions/{tax,transport}-actions.ts`    | `checkAdminOrOwner`                                                                             |
| `app/(dashboard)/dashboard/page.tsx:40-44`                     | 3 dashboards según `role === 'advisor'\|'admin'\|'owner'`                                       |
| `app/(dashboard)/{leads,oportunidades}/page.tsx`               | `isAdmin = role === 'admin' \|\| role === 'owner'`                                              |
| `app/(dashboard)/leads/[id]/page.tsx:80`                       | ídem                                                                                            |
| `app/(dashboard)/vehiculos/[id]/page.tsx:71,72,115`            | `isOwner`, `isAdminOrOwner`                                                                     |
| `app/(dashboard)/cotizaciones/{page,nuevo/page}.tsx`           | `currentUserRole={role}`                                                                        |
| `features/cotizaciones/**` (6 componentes)                     | prop `currentUserRole` drilleada; `=== 'admin' \|\| === 'owner'`                                |
| `features/configuracion/components/configuracion-panel.tsx:20` | `isOwner`                                                                                       |
| `features/vehiculos/queries/vehicle-detail.ts:57,97`           | `isAdminOrOwner` + filtro `allowed_roles`                                                       |
| `features/leads/queries/lead-detail.ts:54`                     | `if (role === 'advisor')`                                                                       |
| `features/logistica/queries/logistics-permissions.ts`          | ~~`ROLE_GATE` (7 claves)~~ ✅ borrado en la Fase 3                                              |
| `features/logistica/queries/operations-board.ts:59`            | `canDrag = profile.role === 'admin' \|\| 'owner'` — **usa el rol REAL, ciego a la perspectiva** |
| `features/agenda/queries/agenda-list.ts:22`                    | `.eq('role','advisor')` — filtro de datos, no gate                                              |
| `features/usuarios/{actions.ts,components/user-row.tsx}`       | selector de rol único → RPC `set_user_role`                                                     |

### 2.9 Resumen numérico

| Categoría                                                                     | Cantidad |
| ----------------------------------------------------------------------------- | -------- |
| Sentencias `CREATE POLICY` totales                                            | 184      |
| Políticas que comparan el enum (`get_my_role()` o subquery a `profiles.role`) | ~90      |
| Políticas que usan `has_permission()`                                         | 24       |
| Claves de permiso existentes                                                  | 7        |
| Funciones SQL con gate de rol (RPC)                                           | 24       |
| Funciones SQL que seleccionan destinatarios por rol                           | 11       |
| Columnas `user_role[]`                                                        | 2        |
| Archivos de frontend que comparan rol                                         | 24       |
| Mapas `Record<UserRole, …>` exhaustivos                                       | 4        |
| Call sites de `requireRole`                                                   | 17       |

---

## 3. Veredicto sobre la fachada

### 3.1 ¿Se sostiene la apuesta?

**Sí, pero con tres asteriscos y una corrección técnica obligatoria.**

**Lo que se sostiene (y es un logro real):** las 24 políticas que llaman
`has_permission('<literal>')` son **completamente inmunes** al cambio de
tripas. Lo verifiqué caso por caso: ninguna pasa una clave dinámica, ninguna
pasa una columna, todas están envueltas en `(SELECT …)`. Cambiar el cuerpo de
`has_permission()` con un `CREATE OR REPLACE FUNCTION` no requiere tocar
ninguna de ellas. Eso incluye las 3 políticas de `storage.objects`, que son las
más molestas de reescribir. **La apuesta paga.**

**Asterisco 1 — la fachada no cubre todo el módulo que dice cubrir.** Dos
políticas de lectura de logística (`shipments: leer`,
`customs_declarations: leer`) comparan el enum a mano. Están dentro de
migraciones de logística, escritas después de la fachada, y el comentario de la
migración lo declara ("copia exacta del criterio de `shipments: leer`"). No es
un descuido, es una decisión que no se documentó como excepción. **Ajuste**:
introducir la clave `logistics.read.all` y reemplazar el atajo inline en ambas.
Es trabajo de 20 minutos y elimina 2 de las 90 políticas del inventario largo.

**Asterisco 2 — `can_access_vehicle_logistics()` es el verdadero límite de
lectura y está fuera de la fachada.** Gobierna 8 políticas de lectura más el
bucket de storage. Su primera línea es `get_my_role() in ('admin','owner')`.
Esto **sí es correcto por diseño** (la fachada no tiene contexto de fila), pero
significa que "reemplazar las tripas de `has_permission()`" no basta: hay que
reemplazar también la primera línea de esta función. Es **una línea en una
función**, no 8 políticas — la fachada sigue siendo la decisión correcta, solo
que hay que reconocer que son **dos** puntos de swap, no uno.

**Asterisco 3 — la transición de estado nunca entró.** `change_vehicle_state()`

- `allowed_roles` es un sistema de permisos paralelo, con su propia semántica
  ("owner/admin siempre pueden" está hardcodeado en la función, no en los datos)
  y **una tercera implementación divergente en TypeScript** que hoy ya está mal
  (§2.6). El diseño original lo justificó ("no es un permiso binario, es una
  matriz"), y el argumento es válido. Pero la consecuencia es que esta parte
  migra sola, sin ayuda de la fachada.

### 3.2 Corrección técnica obligatoria antes del swap

`has_permission()` es hoy `STABLE` **sin** `SECURITY DEFINER`. Funciona porque
no toca ninguna tabla: delega en `get_my_role()`, que sí es `SECURITY DEFINER`.

Cuando las tripas pasen a consultar `user_roles` y `role_permissions` (que
tendrán RLS restrictiva, ver §5), la función **dejará de funcionar para
`authenticated`** salvo que se le agregue:

```
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
```

El `SET search_path` no es opcional en una `SECURITY DEFINER`: sin él, un
usuario con permiso de crear objetos en un esquema del `search_path` puede
secuestrar la resolución de nombres. Ninguna de las `SECURITY DEFINER`
existentes del proyecto lo tiene salvo `is_lead_owner()` — **es una deuda de
seguridad preexistente que conviene saldar en la misma fase**, no solo en la
función nueva.

Segundo ajuste: `has_permission` está `GRANT`-eada a `anon`. Hoy es inocuo
(`auth.uid()` es NULL → `get_my_role()` devuelve NULL → todo `false`). Con
tablas de por medio sigue siendo inocuo pero ya no es evidente. **Recomiendo
`REVOKE … FROM anon`** en la misma migración: reduce superficie sin costo.

### 3.3 Lo que la fachada **no** compró

La fachada compró que **el módulo de logística** no se toque. No compró nada
para el 93% restante del inventario: las ~90 políticas viejas, las 24 RPC y los
24 archivos de frontend migran a mano, una por una. **Eso es lo esperable** —
la fachada se construyó para logística, no para el resto. Lo importante es no
confundir "la apuesta se sostiene" con "la migración es barata". El plan de la
§7 tiene 9 fases porque el grueso del trabajo está fuera de la fachada.

---

## 4. Modelo de datos propuesto

### 4.1 Tablas

```
roles
  id           uuid pk
  key          text unique not null          -- 'owner', 'admin', 'advisor', 'asesor_logistica'
  name         text not null                 -- etiqueta visible: 'Dueño'
  description  text
  color        text                          -- para RoleBadge, reemplaza roleBg
  is_system    boolean not null default false
  sort_order   integer not null default 0    -- jerarquía visual, NO semántica
  created_at / created_by / updated_at / updated_by

permissions
  key          text primary key              -- 'logistics.expense.write'
  module       text not null                 -- 'logistics'   (agrupador de UI)
  resource     text not null                 -- 'expense'
  action       text not null                 -- 'write'
  name         text not null                 -- 'Registrar gastos'
  description  text not null                 -- qué habilita EXACTAMENTE
  enforced_at  text                          -- 'rls:vehicle_expenses, fn:get_vehicle_margin'
  sort_order   integer not null default 0

role_permissions
  role_id        uuid  fk roles(id) on delete cascade
  permission_key text  fk permissions(key) on delete restrict
  granted_by     uuid, granted_at timestamptz
  primary key (role_id, permission_key)

user_roles
  user_id     uuid fk profiles(id) on delete cascade
  role_id     uuid fk roles(id) on delete restrict
  is_primary  boolean not null default false
  granted_by  uuid, granted_at timestamptz
  primary key (user_id, role_id)
  -- índice único parcial: un solo primario por usuario
  -- ⚠ CORREGIDO al implementar: `unique (…) where …` NO es sintaxis válida
  -- como constraint de tabla. Va como índice:
  --   create unique index … on user_roles(user_id) where is_primary
```

### 4.2 Decisiones del modelo

**`permissions.key` es la PK, no un `uuid` sustituto.** La clave literal es lo
que aparece escrito en las políticas RLS; un id sustituto agrega un join a cada
consulta y hace ilegible el seed y el diff de migraciones. `on delete restrict`
desde `role_permissions` impide borrar una clave que algún rol usa.
_Sacrificio_: renombrar una clave es un cascade manual. Es correcto que duela —
renombrar una clave implica reescribir las políticas que la nombran.

**`roles.sort_order` es visual, no semántico.** Tentación a evitar: usar un
entero de "nivel" para reimplementar la jerarquía `advisor < admin < owner`. La
jerarquía en un RBAC dinámico **es** la relación de subconjunto entre conjuntos
de permisos, calculada; un nivel numérico se desincroniza el primer día que
alguien crea un rol lateral (p. ej. "contador": ve pagos y márgenes pero no
toca leads — no es "menos que admin" ni "más que advisor").

**No hay `deny`.** Solo grants. Un permiso se tiene o no se tiene. Un modelo con
denegaciones explícitas requiere reglas de precedencia y vuelve
`has_permission()` imposible de razonar en una política RLS. No hay caso de
negocio que lo pida acá.

**No hay herencia entre roles.** Un rol "admin" que "hereda de advisor" suena
cómodo pero introduce ciclos, resolución recursiva dentro de RLS y una segunda
forma de que dos fuentes de verdad se desincronicen. Si se quiere el efecto, la
UI puede ofrecer "duplicar rol" al crear.
_Sacrificio_: agregar un permiso a "todos los roles operativos" es N clics en
vez de uno.

**Se conserva `profiles.role`** durante toda la migración, mantenida por trigger
como espejo del rol primario. Es lo que hace posible que cada fase sea
reversible: mientras exista, cualquier política vieja sigue funcionando. Se
retira al final (Fase 8) y **puede no retirarse nunca** sin costo real.

### 4.3 Roles de sistema

**Los tres roles actuales (`owner`, `admin`, `advisor`) son `is_system = true`.**
La razón **no** es de seguridad, es más terca: hay **11 funciones SQL que
nombran esos roles literalmente** para elegir destinatarios de notificaciones
(§2.7), más `agenda-list.ts` que hace `.eq('role','advisor')`. Borrar el rol
`admin` no rompería ninguna política — rompería el fan-out de 9 notificaciones
**en silencio**, porque `insert … select … where role in ('admin','owner')`
simplemente no devuelve filas.

Reglas de `is_system`:

- No se pueden **borrar**.
- No se puede cambiar su **`key`** (sí su `name`, `description`, `color`).
- Se les pueden **agregar y quitar permisos** libremente, salvo el candado de
  §9.
- Los roles creados desde la UI son `is_system = false` y sí se borran (con
  `on delete restrict` desde `user_roles`: primero hay que dejarlo sin usuarios,
  o la UI ofrece "reasignar a otro rol y borrar").

**Cuándo dejan de ser de sistema**: cuando la Fase 5/6 migre esos 11 fan-outs a
"usuarios con permiso X". Hasta entonces, `is_system` es un candado honesto que
protege una dependencia real del código.

### 4.4 Multi-rol: cómo combinan

**Unión.** `permisos(usuario) = ⋃ permisos(rol) para cada rol asignado`.

Formalmente: `has_permission(k)` es verdadero si existe **algún** rol asignado
al usuario que contenga `k`. No hay precedencia, no hay "el primario gana", no
hay denegaciones que puedan restar.

`is_primary` **no participa del cálculo de permisos**. Sirve para tres cosas
puramente presentacionales:

1. Qué badge muestra `RoleBadge` en el sidebar y la lista de usuarios.
2. Qué dashboard se renderiza por defecto (`dashboard/page.tsx` hoy hace un
   `switch` de 3 vías).
3. Cuál es la perspectiva por defecto al entrar.

_Sacrificio_: dos roles con permisos contradictorios no pueden expresarse. Es
intencional — si el negocio necesita "advisor pero sin ver márgenes", eso es un
rol distinto, no una resta.

### 4.5 Quién puede otorgar qué

La regla propuesta en el encargo —_"no podés otorgar un rol que contenga
permisos que vos no tenés"_— **es la regla correcta pero está incompleta**.
Cubre la asignación y deja abiertas dos puertas de escalada.

**Regla completa: dominancia.** Definimos `R ⊑ yo` ⟺ `permisos(R) ⊆ permisos(yo)`.

Un usuario con `rbac.role.write` / `rbac.user_role.write` solo puede:

| Operación                                     | Condición                               |
| --------------------------------------------- | --------------------------------------- |
| Asignar rol `R` a alguien                     | `R ⊑ yo`                                |
| Revocar rol `R` de alguien                    | `R ⊑ yo`                                |
| Crear rol `R`                                 | `R ⊑ yo`                                |
| Editar permisos de `R` (agregar **o quitar**) | `R ⊑ yo` **antes y después** del cambio |
| Borrar rol `R`                                | `R ⊑ yo` y `not R.is_system`            |

**Por qué "quitar" también necesita dominancia** (la puerta que la regla simple
deja abierta): sin ella, un admin podría **vaciar** el rol `owner` de permisos.
No gana nada para sí mismo, pero destruye el sistema. Es denegación de
servicio, no escalada, y es igual de fatal.

**Por qué "editar" necesita dominancia antes y después**: sin la condición
"antes", un admin agrega `analytics.read` al rol `owner` — no puede, no lo
tiene. Pero podría agregarlo a un rol vacío que él creó y luego asignárselo a un
cómplice: ahí la condición "después" lo detiene, porque el rol resultante ya no
está dominado por él.

**Verificación de que reproduce el comportamiento actual**: hoy
`permisos(owner) ⊄ permisos(admin)` — owner tiene exclusivos `app_settings`
write, `vehicle_payments` CRUD, `get_analytics`, `confirm_reservation`,
`vehicle_states`/`transitions` CRUD, `logistics.state_config.write`, y lectura
completa de `audit_logs`. Por lo tanto un admin **no domina** al rol owner y no
puede ni asignarlo, ni quitarlo, ni editarlo. **Es exactamente la regla
hardcodeada de `set_user_role()`, generalizada.** ✓

**Implementación**: función `role_is_dominated_by_me(p_role_id uuid)
returns boolean`:

```
not exists (
  select 1 from role_permissions rp
  where rp.role_id = p_role_id
    and rp.permission_key <> all (my_permissions())
)
```

Se invoca desde `grant_role()` / `revoke_role()` / `set_role_permissions()` (las
RPC nuevas) **y** desde las políticas RLS de `role_permissions` / `user_roles`,
para que el gate no se pueda esquivar escribiendo la tabla directamente por
PostgREST.

_Sacrificio_: un rol con permisos que nadie tiene queda huérfano — nadie puede
editarlo ni borrarlo. Se resuelve con el rescate de §9.4 o con la regla de que
el rol `owner` de sistema siempre domina a todos (ver §9.1).

### 4.6 Catálogo de permisos: **fijo por código, administrable solo en asignación**

**Posición clara: el catálogo `permissions` NO se administra desde la UI.** Se
siembra por migración y la UI lo muestra en modo lectura.

El razonamiento es el del encargo, y es decisivo: **un permiso es un punto de
enforcement escrito en una política RLS o dentro de una función
`SECURITY DEFINER`**. Crear la fila `'ventas.comision.write'` desde la interfaz
no hace que ninguna política la consulte. Lo que produce es peor que nada: un
toggle en la pantalla de administración que parece proteger algo y no protege
nada. Un permiso "creado" por la UI es indistinguible visualmente de uno real, y
la persona que lo activó cree razonablemente que hizo algo.

**Qué significa concretamente:**

| Objeto                         | ¿CRUD desde UI?                                               | Dónde se define |
| ------------------------------ | ------------------------------------------------------------- | --------------- |
| `permissions` (el catálogo)    | ❌ solo lectura                                               | migración       |
| `roles`                        | ✅ crear / renombrar / borrar / reordenar (salvo `is_system`) | UI              |
| `role_permissions` (la matriz) | ✅                                                            | UI              |
| `user_roles` (asignación)      | ✅                                                            | UI              |

**La columna `enforced_at`** es la que hace honesta esta posición: cada permiso
declara dónde se aplica (`'rls:vehicle_expenses(insert,update,delete),
storage:vehicle_files'`). La pantalla lo muestra. Así, quien administra ve que
el permiso es real y qué toca, y quien agrega un permiso nuevo en una migración
está obligado a completar el campo.

**Política RLS de la tabla `permissions`**: `SELECT` para `authenticated`,
ningún `INSERT`/`UPDATE`/`DELETE` para nadie salvo `postgres`. La ausencia de
política de escritura es el enforcement — no hace falta una regla de negocio.

_Sacrificio_: agregar un permiso requiere una migración y un despliegue. Es el
costo correcto: agregar un permiso **siempre** requiere escribir la política que
lo consulta, o sea una migración de todos modos. La UI no puede evitar eso; solo
puede mentir sobre eso.

### 4.7 Permisos del propio RBAC

Tres claves nuevas, que son el objeto del candado de §9:

| Clave                  | Habilita                                              |
| ---------------------- | ----------------------------------------------------- |
| `rbac.role.read`       | ver la pantalla de roles y la matriz                  |
| `rbac.role.write`      | crear/editar/borrar roles y editar `role_permissions` |
| `rbac.user_role.write` | asignar/revocar roles a usuarios                      |

Se separan `role.write` de `user_role.write` para permitir el caso "un jefe de
equipo asigna roles existentes pero no diseña roles nuevos", que es el reparto
razonable. Ambas quedan seedeadas **solo en el rol `owner`** (hoy `admin` puede
cambiar roles de no-owner vía `set_user_role`; ver §11 P7 — es el único punto
donde el backfill 1:1 tiene una decisión pendiente).

---

## 5. Rendimiento

### 5.1 El costo real, medido en operaciones

**Hoy**: `get_my_role()` = un index scan por PK sobre `profiles` (tabla de
decenas de filas, enteramente en shared_buffers). Al estar envuelta en
`(SELECT …)`, el planner la promueve a `InitPlan` → **una evaluación por
sentencia**, no por fila. `has_permission()` agrega un `CASE` sobre texto: costo
despreciable.

**Después**: `has_permission(k)` resuelve con dos joins
(`user_roles ⋈ role_permissions`). Con las PK compuestas ya presentes, son 2
index scans sobre tablas de decenas/cientos de filas. **Sigue siendo
micro-segundos**, y sigue promoviéndose a `InitPlan` con el mismo envoltorio.

El riesgo **no es el join**. Son tres cosas distintas:

1. **Call sites sin envolver.** Una política que llame
   `has_permission('x')` sin `(SELECT …)` se evalúa **una vez por fila**. Hoy
   las 24 están bien envueltas; la disciplina hay que mantenerla y verificarla
   con `EXPLAIN` en cada fase.
2. **Múltiples claves en una sentencia.** Si una política pregunta 2 claves,
   son 2 InitPlans, cada uno con sus 2 index scans.
3. **El frontend.** `getLogisticsPermissions()` hace **7 RPC en paralelo** por
   cada render que lo invoca. Eso ya es 7 round-trips HTTP hoy, y es 100× más
   caro que cualquier join. **Este es el único costo que se mide en
   milisegundos.**

### 5.2 Recomendación: `my_permissions()` + caché de request

```
-- una sola función STABLE SECURITY DEFINER SET search_path = public
public.my_permissions() returns text[]
  -- select array_agg(distinct rp.permission_key)
  --   from user_roles ur join role_permissions rp on rp.role_id = ur.role_id
  --  where ur.user_id = auth.uid()

public.has_permission(p_key text) returns boolean
  -- select p_key = any (select public.my_permissions())
```

Tres propiedades que importan:

- **Una sola lectura por sentencia sin importar cuántas claves se consulten**:
  `my_permissions()` se promueve a InitPlan y se reusa. Preguntar 7 claves
  cuesta lo mismo que preguntar una.
- **La firma de `has_permission(text)` no cambia** → las 24 políticas siguen
  intactas. La compatibilidad es lo que hace que la Fase 2 sea una sola
  sentencia reversible.
- **Del lado del frontend**, una única RPC
  `my_effective_permissions(p_perspective_role text default null) returns text[]`
  envuelta en `React.cache()` — el mismo patrón que ya usa `getCurrentProfile()`
  — reduce los 7 round-trips a **uno por request**. Esta sola línea es la mayor
  ganancia de rendimiento de todo el proyecto de RBAC, y llega en la Fase 3.

### 5.3 El custom access token hook: análisis y veredicto

Supabase permite un hook que inyecta claims en el JWT al emitirlo. Los permisos
viajarían en `auth.jwt() -> 'app_metadata' -> 'permissions'` y las políticas
serían contención de JSON pura, sin tocar tablas.

**Lo que gana**: elimina las 2 index scans por sentencia. En números: pasar de
~50 µs a ~5 µs de un statement que ya tarda milisegundos por la red. **A esta
escala, la ganancia es indistinguible de cero.**

**Lo que cuesta**:

1. **Frescura.** Un cambio de permisos no aplica hasta que el token se refresca
   (TTL por defecto 1 h en Supabase). En un ERP, el caso "bloqueo a alguien
   porque se va de la empresa" convive con hasta una hora de acceso de escritura
   posterior. Eso no es un trade-off de rendimiento, es un agujero operativo.
2. **Un modo de falla nuevo en el camino crítico de login.** Si el hook lanza
   una excepción, nadie entra. Se depura en los logs de Auth, no en los de
   Postgres.
3. **Dos fuentes de verdad otra vez.** El JWT dice una cosa, las tablas dicen
   otra, y durante el TTL difieren. Es precisamente el problema que este
   proyecto está tratando de eliminar (`ROLE_GATE`).
4. **Tamaño del token.** Con ~40 claves y multi-rol, el array crece; el token va
   en cada request.

**Veredicto: no adoptar el hook.** No ahora, y probablemente nunca a esta
escala. Se adopta cuando `EXPLAIN ANALYZE` muestre que la resolución de permisos
es un porcentaje medible del tiempo de una consulta real — no antes.

**Si algún día se adopta**, las mitigaciones obligatorias son: bajar el TTL del
access token a 5–10 min, agregar `profiles.permissions_invalidated_at` que
`my_permissions()` compare contra el `iat` del token para forzar el camino lento
cuando el token es viejo, y mantener `has_permission()` como **única** interfaz
para que el cambio sea otra vez un swap de tripas.

**Lo que se sacrifica al no adoptarlo**: 2 index scans por sentencia. Se compra:
revocación inmediata, una sola fuente de verdad, y un modo de falla menos en el
login.

---

## 6. Perspectiva con multi-rol

### 6.1 Qué es hoy

Cookie `perspective` con un `user_role`, clampeada server-side contra
`ALLOWED[realRole]` (`advisor:[advisor]`, `admin:[advisor,admin]`,
`owner:[advisor,admin,owner]`). Se usa en 8 páginas + `visibleNav()` +
`getLogisticsPermissions()`. **RLS nunca la ve.** Documentado como deliberado.

Puntos ciegos conocidos: `canDrag` en `operations-board.ts:59` y el alcance de
embarques usan `profile.role` real, no la perspectiva.

### 6.2 Diseño propuesto

**El retículo hardcodeado `ALLOWED` desaparece.** Con roles dinámicos no hay una
cadena; hay un orden parcial por inclusión de permisos — el mismo
`role_is_dominated_by_me()` de §4.5.

**Perspectivas disponibles** = todos los roles `R` tales que `R ⊑ yo`, más la
opción "Sin simular" (mis permisos completos, el default).

Esto **reproduce exactamente el comportamiento actual** —
`advisor ⊑ admin ⊑ owner` por inclusión de permisos, así que un owner sigue
pudiendo verse como admin o como advisor— y lo generaliza sin casos especiales.

**Es deliberadamente más amplio que "solo los roles que tengo asignados".** Un
owner hoy no _tiene_ el rol advisor y aun así puede simularlo; conservar eso es
requisito, no lujo: la perspectiva existe para que el dueño vea lo que ve su
equipo.

### 6.3 El invariante, y por qué se cumple por construcción

> **La perspectiva solo puede restringir, nunca ampliar.**

```
permisos_efectivos = permisos(yo) ∩ permisos(perspectiva)
```

La intersección se calcula **siempre**, en SQL, dentro de
`my_effective_permissions()`. Nunca se calcula "si la perspectiva es válida,
usar sus permisos" — eso haría que la validación fuera la que sostiene el
invariante, y una validación puede tener un bug.

Consecuencias de calcularlo así:

- Cookie **manipulada** con un rol que no domino (p. ej. un advisor escribe
  `perspective=owner`): la intersección con `permisos(advisor)` devuelve
  `permisos(advisor)`. **No pasa nada.**
- Cookie con un rol **inexistente**: `permisos(∅) = ∅` → la intersección es
  vacía → **el usuario se auto-restringe a cero permisos**. Peor caso: la UI se
  ve vacía y hay que cambiar de perspectiva. Exactamente lo que pide el encargo.
- Cookie con basura: idéntico al caso anterior.

_(Se mantiene además la validación de `ALLOWED` en `setPerspective()` como
primera línea, pero ahora es cortesía de UX, no la garantía.)_

### 6.4 ¿Simulación de UI o límite real?

**Recomendación: sigue siendo simulación de UI. No se lleva la perspectiva a
RLS.**

**El argumento de fondo**: la perspectiva es una herramienta de diagnóstico para
alguien que **ya tiene** el permiso. El principal no cambia. Un owner en
perspectiva "asesor" que llama el RPC directo escribe — y debe poder, porque es
el owner. Eso no es escalada de privilegios: es el privilegio que ya tenía.
Convertirla en límite real no protege contra ningún atacante que no tuviera ya
el acceso.

**Qué costaría hacerla real** (para que quede registrado y no haya que
re-derivarlo):

| Camino                       | Cómo                                                                    | Por qué no                                                                                                                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Perspectiva en el JWT        | Reemitir el token en cada cambio de perspectiva                         | El switcher pasa de instantáneo a un round-trip de Auth; hereda todos los problemas de §5.3                                                                                                                                                      |
| `pgrst.db_pre_request`       | Un hook que lea un header y haga `set_config('request.perspective', …)` | Configurable en el rol `authenticator`, pero agrega una función al camino de **cada** request; el header lo controla el cliente, así que igual hay que intersectar server-side — o sea, la misma garantía que ya tenemos, con más partes móviles |
| `set_config` por transacción | Imposible con el pooling de PostgREST                                   | —                                                                                                                                                                                                                                                |

**Lo que sí hay que arreglar**, y es la parte accionable de esta sección: los
puntos ciegos dejan de ser excepciones ad-hoc.

- **Una sola puerta**: `getEffectivePermissions()` (server-only,
  `React.cache()`) es el **único** lugar del frontend que decide "¿puedo hacer
  X?". Devuelve el `Set<string>` ya intersectado.
- `canDrag` (`operations-board.ts:59`) pasa a
  `perms.has('logistics.state.transition')` — deja de ser perspective-blind.
- El alcance de embarques, ídem.
- **Ningún componente, página o query vuelve a comparar `profile.role`.** Los
  24 archivos del §2.8 convergen a esta función. Esto es verificable con una
  regla de ESLint (`no-restricted-syntax` sobre `profile.role` fuera de
  `features/auth/lib` y `features/usuarios`), que conviene agregar en la Fase 3
  para que la convergencia no se deshaga sola.

**Lo que se sacrifica**: un owner en perspectiva "asesor" puede escribir por
RPC directo. Documentado, deliberado, y sin víctima.

---

## 7. Plan de migración por fases

**La restricción que manda**: en cada fase, **el comportamiento observable no
cambia**. Nadie pierde ni gana acceso salvo cuando se decida explícitamente.

> **Alcance vigente: Fases 0 → 1 → 2 → 3 + UI. Las Fases 4 a 7 quedan
> diferidas** (ver el banner del encabezado y [README.md](README.md)). La Fase 0
> **ya está ejecutada**; la verificación de cada fase siguiente es
> `./scripts/rbac-smoke.sh --check` contra `docs/rbac/baseline.csv`.

### Fase 0 — Red de seguridad (1 sesión) · sin cambios en producción · ✅ HECHA

**Qué se hace.** Antes de tocar nada, congelar el comportamiento actual como
dato verificable:

1. Volcar `pg_policies` completo a `docs/rbac/baseline-policies.sql`. Es el
   texto exacto de las 184 políticas tal como Postgres las tiene compiladas —
   la fuente para revertir cualquier fase.
2. Un script `scripts/rbac-smoke.sql` que, para cada rol (3) × cada tabla con
   RLS (~45) × cada operación (SELECT/INSERT/UPDATE/DELETE), ejecute la
   operación dentro de un `savepoint` con
   `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}'`
   y registre permitido/denegado. Salida: CSV ordenado.
3. Casos especiales que el barrido genérico no cubre, con asserts propios:
   - los 21 pares (rol × 7 claves) de `has_permission()`;
   - cada par `(from_state, to_state)` × rol de `change_vehicle_state()`;
   - **el enmascarado de teléfonos**: owner sin fila en `lead_advisors` debe
     recibir `****NN` de `get_lead_phone()` y `full_access:false` de
     `get_lead_phones()`.

**Verificación para avanzar**: el CSV se genera dos veces idéntico. Se commitea
como `docs/rbac/baseline.csv`.

**Reversión**: no aplica.

> Esta fase parece burocracia y es lo que vuelve reversibles a las 8 siguientes.
> Sin ella, "no cambió nada" es una opinión.

---

### Fase 1 — Tablas RBAC en sombra (1 sesión) · ✅ HECHA (`20260804190000`)

**Qué se hace.**

1. Crear `roles`, `permissions`, `role_permissions`, `user_roles` con RLS
   (`SELECT` para `authenticated`; escritura solo vía las RPC de §4.5).
2. Seed de los 3 roles con `is_system = true` y `key` = valor del enum.
3. Seed del catálogo de permisos: las 7 claves de logística **con su mapeo
   actual exacto**, más `logistics.read.all` (que aún nadie consulta), más las 3
   claves `rbac.*`.
4. Backfill `user_roles` desde `profiles.role`, `is_primary = true`.
5. **Doble escritura temporal**: un trigger `AFTER INSERT OR UPDATE` sobre
   `user_roles` que actualiza `profiles.role` con la `key` del rol primario, y
   `set_user_role()` que escribe también en `user_roles`. Mientras dure la
   migración, las dos representaciones no pueden divergir.

**Nadie las lee todavía.** `has_permission()` sigue con su `CASE`.

**Verificación**:
`select count(*) from profiles p join user_roles ur on ur.user_id = p.id and ur.is_primary where ur.role_key <> p.role::text`
debe dar 0. Smoke de Fase 0 idéntico al baseline.

**Reversión**: `drop table` en orden inverso + `drop trigger`. Ninguna tabla es
leída por nada.

---

### Fase 2 — Swap de tripas de `has_permission()` (1 sesión) ← **la apuesta** · ✅ HECHA (`20260804200000`)

**Qué se hace.**

1. Seed de `role_permissions` que reproduce el `CASE` **letra por letra**:
   | Clave                          | owner | admin | advisor |
   | ------------------------------ | :---: | :---: | :-----: |
   | `logistics.document.write`     |   ✓   |   ✓   |         |
   | `logistics.expense.write`      |   ✓   |   ✓   |         |
   | `logistics.shipment.write`     |   ✓   |   ✓   |         |
   | `logistics.customs.write`      |   ✓   |   ✓   |         |
   | `logistics.catalog.write`      |   ✓   |   ✓   |         |
   | `logistics.margin.read`        |   ✓   |   ✓   |         |
   | `logistics.state_config.write` |   ✓   |       |         |
2. `CREATE OR REPLACE FUNCTION public.my_permissions()` (§5.2).
3. `CREATE OR REPLACE FUNCTION public.has_permission(text)` con las tripas
   nuevas, ahora `SECURITY DEFINER SET search_path = public`.
   **Misma firma. Mismo nombre.**
4. `REVOKE EXECUTE ON FUNCTION has_permission(text) FROM anon`.
5. Actualizar el `COMMENT ON FUNCTION` (hoy describe el `CASE`).

**Las 24 políticas de logística NO se tocan. Ni una.** ← acá se verifica la
apuesta empíricamente.

**Verificación**:

- Los 21 asserts (3 roles × 7 claves) devuelven lo mismo que el baseline.
- El smoke de Fase 0 sobre las 10 tablas de logística + el bucket: idéntico.
- `EXPLAIN (ANALYZE)` de un `SELECT` sobre `vehicle_expenses` muestra
  `InitPlan` para `has_permission`, no una llamada por fila.

**Reversión**: **una sola sentencia** —
`CREATE OR REPLACE FUNCTION has_permission(text)` con el `CASE` viejo (está en
`20260801120003` líneas 82–95). Sin pérdida de datos, sin downtime, segundos.
Por eso esta fase va temprano: es la más riesgosa conceptualmente y la más
barata de deshacer.

---

### Fase 3 — Frontend: una sola puerta (1 sesión) · ✅ HECHA (`20260805210000`)

> **Lo que se ejecutó difiere del plan de abajo en tres puntos, todos
> documentados con su motivo en
> [README.md § 2026-08-05 · `20260805210000`](README.md#2026-08-05--20260805210000--fase-3-el-frontend-converge-a-una-sola-puerta):**
> el punto 5 (`canDrag` y `logistics.state.transition`) **no se hizo** —esa
> clave no tiene punto de enforcement hasta la Fase 6 y crearla ahora
> cambiaría comportamiento observable—; el punto 4 resuelve los mapas con
> lookup **con caída** a la BD, no leyendo la BD a secas, para no cambiar texto
> visible; y el punto 6 acotó la regla de ESLint a las RPC de permisos, porque
> sobre `profile.role` hoy sería una lista blanca de 20 archivos.
>
> Se agregó, además, la RPC `my_role_context()`, que el plan no preveía: es lo
> que reemplaza al retículo `ALLOWED` y a las etiquetas hardcodeadas, y lo que
> permite que la insignia muestre el rol aditivo (§3.4 del encargo).

**Qué se hace.**

1. RPC `my_effective_permissions(p_perspective_role text default null)
returns text[]` — hace la intersección de §6.3 **en SQL**.
2. `getEffectivePermissions()` en `src/features/auth/lib/permissions.ts`,
   envuelta en `React.cache()`.
3. `getLogisticsPermissions()` pasa a una llamada; **se borra `ROLE_GATE`**.
4. Los **4 mapas exhaustivos** (`roleStyle`, `roleBg` en `ui.tsx`; `roleLabel`
   en `utils.ts`; `PERSPECTIVE_LABEL` en `perspective-shared.ts`) se convierten
   a lookup con fallback y leen `roles.name`/`roles.color` de la BD. **Esto se
   hace ahora, antes de que `UserRole` cambie de tipo**, para que la Fase 8 no
   sea una cascada de errores de compilación.
5. `canDrag` y el alcance de embarques pasan por
   `getEffectivePermissions()`. La clave `logistics.state.transition` se agrega
   al catálogo con el mapeo actual (owner+admin) — es la primera clave nueva y
   no cambia comportamiento.
6. Regla ESLint `no-restricted-syntax` sobre `profile.role` /
   `currentUserRole` fuera de la lista blanca.

**Verificación**: para las 6 combinaciones (rol real × perspectiva permitida),
los 7 booleanos de logística coinciden con los actuales. `pnpm typecheck` +
`pnpm lint` + `pnpm build` en verde (obligatorio por CLAUDE.md).

**Resultado medido**: las 42 filas de la sección `perspective` del baseline
salieron **byte a byte idénticas**, y el smoke sumó un assert
(`perspective_matrix_rpc_matches_role_gate`, 0 de 42) que compara la vía nueva
contra la vieja combinación por combinación. Verificado además por HTTP contra
PostgREST con JWT firmado: 51 comprobaciones, 51 en verde.

**Reversión**: revert del commit. El único cambio de schema es la función
nueva, que es aditiva.

---

### Fase 4 — Catálogos y configuración global (1 sesión) · 🟢 el módulo más seguro

**Qué se hace.** Migrar a claves de permiso las 13 políticas del §2.4 primer
bloque: `app_settings`, `catalog_*`, `contact_categories`, `ports`, `tax_*`,
`transport_*`, `storage.objects` catálogo. Más los `requireRole` /
`checkAdminOrOwner` de `configuracion/actions/*` y `cotizaciones/catalog-actions.ts`.

Claves nuevas: `config.settings.write` (owner), `config.tax.write`,
`config.transport.write`, `config.ports.write`, `catalog.write`,
`contacts.category.write` (todas admin+owner, salvo la primera).

**Por qué primero**: son gates de rol puros, sin predicado de fila. La lectura
sigue siendo abierta a `authenticated` en todas. Romper una se nota en el primer
clic y **no expone ni un dato de cliente**.

**Verificación**: smoke sobre esas 11 tablas + recorrido manual del panel de
configuración con un usuario de cada rol.

**Reversión**: por política, desde `baseline-policies.sql`. Cada política es
independiente: se puede revertir una sola.

---

### Fase 5 — Vehículos, cotizaciones, oportunidades, agenda, auditoría (**2 sesiones**) · 🟡🟠

**Sesión A — vehículos y pagos** (24 políticas): `vehicles`,
`vehicle_follow_ups`, `vehicle_interests`, `vehicle_leads`,
`vehicle_reservations`, `vehicle_payments`, `sales`, `vehicle_states`,
`vehicle_state_transitions` + las RPC `delete_vehicle`, `link_vehicle_to_lead`,
`unlink_vehicle_from_lead`, `set_payment_refund`, `confirm_reservation`,
`release_reservation`.

**Sesión B — cotizaciones, oportunidades, agenda, auditoría** (26 políticas):
`quotes`, `quote_*`, `storage.objects` quote_files, `opportunities`,
`opportunity_state_history`, `pipelines`, `events`, `event_recipients`,
`help_links`, `contact_companies`, `audit_logs`, `profiles` + las RPC
`set_quote_status`, `delete_quote`, `delete_quote_comment`,
`update_quote_constants`, `change_opportunity_stage`, `get_analytics`,
`set_user_blocked`, `reassign_advisor`.

**El patrón, política por política**: `get_my_role() = ANY(ARRAY['admin','owner'])`
→ `(SELECT has_permission('<clave>'))`, **conservando intacto todo predicado de
fila** (`created_by = auth.uid()`, `advisor_id`, `visibility`, `deleted_at`).
El error a evitar es "simplificar" el predicado de fila mientras se migra el de
rol.

**Dos casos que no son mecánicos:**

- **`audit_logs: admin lee no-owner`**. Con multi-rol, "el actor tiene rol
  owner" deja de ser una pregunta con respuesta única. → **bloqueante,
  pregunta §11 P2.** Si no hay respuesta a tiempo: dejar esta política sin
  migrar (sigue leyendo `profiles.role`, que existe hasta la Fase 8) y avanzar
  con el resto. **No inventar una semántica nueva en silencio.**
- **`profiles: admin editar`** (`role <> 'owner'` sobre la fila destino) →
  se reexpresa como "no puedo editar a alguien que tenga un rol que yo no
  domino", que es la misma regla de §4.5 aplicada a `profiles`.

**Verificación**: smoke completo tras cada tabla, no al final del lote.

**Reversión**: por política. Si una tabla falla, se revierte esa tabla y las
demás quedan migradas.

---

### Fase 6 — `allowed_roles` y `change_vehicle_state()` (1 sesión) · 🟠

**Qué se hace.**

1. Dos tablas puente: `vehicle_state_allowed_roles(state_id, role_id)` y
   `vehicle_state_transition_allowed_roles(transition_id, role_id)`. **Tabla
   puente y no `uuid[]`**: permite FK real a `roles` (borrar un rol no deja ids
   colgando) y hace posible `on delete restrict`.
2. Backfill desde las columnas `user_role[]`, respetando la semántica actual:
   `'{}'` (vacío) = ningún rol listado; `NULL` en la transición = hereda del
   estado destino.
3. `change_vehicle_state()` lee las tablas nuevas. La regla "owner y admin
   siempre pueden" se traduce a la clave
   `logistics.state.transition.any` (seedeada a owner+admin), **no** se
   hardcodea.
4. **Se corrige la divergencia de `vehicle-detail.ts:97`**: el filtro de
   destinos pasa a espejar la lógica real (`coalesce(transición, estado)` + la
   clave `.any`). Ojo: esto **sí cambia comportamiento observable** — un advisor
   deja de ver destinos logísticos que el RPC ya le rechazaba. Es un fix, es
   intencional, y hay que anunciarlo como el único cambio visible de la fase.
5. Las columnas `allowed_roles` viejas **se dejan en su lugar**, sin leer.

**Verificación**: tabla exhaustiva `(from_state, to_state) × rol` — son ~30
transiciones × 3 roles ≈ 90 combinaciones, verificables una por una contra el
baseline. Que no exista UI de edición (§2.6) hace que el conjunto sea cerrado y
pequeño.

**Reversión**: `CREATE OR REPLACE` de `change_vehicle_state()` leyendo las
columnas viejas, que siguen ahí. Las tablas puente quedan huérfanas sin daño.

---

### Fase 7 — Leads (**2 sesiones**) · 🔴 **la más delicada, va última a propósito**

**Sesión A — políticas de leads**: `leads` (4), `lead_advisors` (2),
`lead_tags`, `lead_tag_assignments`, `follow_ups` (3),
`vehicle_leads` (si quedó pendiente), `can_access_lead()`.

El cambio en `can_access_lead()` es de una línea y es el corazón de la fase:

```
-- de:   (select role from profiles where id = auth.uid()) in ('admin','owner')
-- a:    (select public.has_permission('leads.read.all'))
--       or exists (select 1 from lead_advisors …)   ← NO SE TOCA
```

`leads.read.all` se seedea a owner+admin. La rama `lead_advisors` es la que
implementa propiedad y compartición: **se copia carácter por carácter.**

**Sesión B — teléfonos y RPC de leads**: `lead_phones` (4 políticas),
`get_lead_phone()`, `get_lead_phones()`, `leads_safe`, `search_leads`, +
`share_lead`, `unshare_lead`, `transfer_lead_ownership`, `update_lead_phone`,
`create_lead`, `check_lead_phone`, `acquire_inactive_lead`.

> ### 🔴 La trampa más cara del plan entero
>
> `get_lead_phone()` y `get_lead_phones()` **no consultan el rol en absoluto**.
> Dan el número completo si y solo si el caller está en `lead_advisors`. Un
> owner que no está, ve `****12`. El SQL lo comenta explícitamente:
> _"Todos los demás (incluyendo admin y owner) reciben número enmascarado"_.
>
> Al migrar, la simetría con el resto invita a agregar
> `has_permission('leads.phone.read_all')`. **No lo hagas.** Eso desenmascara
> los teléfonos de toda la cartera para admin y owner, en silencio, sin que
> ninguna prueba de acceso lo detecte (nadie pierde acceso, alguien gana
> visibilidad sobre datos personales de clientes).
>
> Estas dos funciones **no migran**. Se dejan exactamente como están.
>
> Si el negocio quiere cambiar la regla, es una decisión de producto separada
> (§11 P4), en su propio commit, con su propio anuncio.

**Verificación**: smoke + los asserts de enmascarado de la Fase 0 + una prueba
manual en tres cuentas: owner sin acceso al lead, advisor dueño, advisor con
lead compartido. La matriz `(quién ve qué teléfono)` debe ser idéntica.

**Reversión**: por política + `CREATE OR REPLACE` de `can_access_lead()`. La
sesión B es casi toda "no tocar", así que su superficie de reversión es mínima.

---

### Fase 8 — UI de administración de RBAC (**2 sesiones**)

Recién acá el sistema se vuelve **dinámico de verdad**: hasta ahora todo fue
refactor a comportamiento constante. Ver §8 para el detalle de pantallas.

**Sesión A**: CRUD de roles + matriz rol×permiso en `configuracion`.
**Sesión B**: asignación multi-rol en `usuarios` + switcher de perspectiva
dinámico.

**Verificación**: crear un rol nuevo ("asesor de logística" = advisor +
`logistics.document.write` + `logistics.expense.write`), asignarlo a un usuario
de prueba, comprobar en la UI **y** con un `INSERT` directo por PostgREST que
RLS lo respeta. Este es el primer test que demuestra que el sistema es dinámico.

**Reversión**: revert de commits de frontend; las RPC nuevas son aditivas.

---

### Fase 9 — Retiro del enum (1 sesión + arrastre) · **opcional**

1. `get_my_role()` se conserva como shim (devuelve la `key` del rol primario) —
   lo usan las 11 funciones de notificación hasta que se migren.
2. `set_user_role(uuid, user_role)` se conserva como shim que delega en
   `grant_role(uuid, text)`. **No se borra**: su firma es API pública de
   PostgREST.
3. Migrar los 11 fan-outs de notificación de `role in ('admin','owner')` a
   "usuarios con permiso X" (→ §11 P5 define cuál). **Recién cuando esto esté
   hecho, `admin` y `advisor` pueden dejar de ser `is_system`.**
4. `alter table profiles alter column role type text` → `pnpm gen:types` →
   `UserRole` deja de ser unión de 3 literales. Los 4 mapas exhaustivos ya se
   arreglaron en la Fase 3, así que esto no debería romper compilación.
5. `drop type user_role` solo cuando `grep -rn "user_role" supabase/ src/` no
   devuelva nada.

**Esta fase puede no hacerse nunca sin costo real.** `profiles.role` como
espejo del rol primario es útil (es lo que `RoleBadge` y los dashboards por
defecto necesitan) y barato. El enum es feo, no peligroso, una vez que nadie
decide permisos con él.

### Resumen de esfuerzo

| Fase                             | Sesiones  | Reversibilidad        | Riesgo |
| -------------------------------- | :-------: | --------------------- | ------ |
| 0 · Red de seguridad             |     1     | n/a                   | —      |
| 1 · Tablas en sombra             |     1     | `drop table`          | 🟢     |
| 2 · Swap de `has_permission()`   |     1     | **1 sentencia**       | 🟢     |
| 3 · Frontend, una sola puerta ✅ |     1     | `git revert`          | 🟡     |
| 4 · Catálogos y config           |     1     | por política          | 🟢     |
| 5 · Vehículos / cotizaciones / … |   **2**   | por política          | 🟡🟠   |
| 6 · `allowed_roles`              |     1     | `CREATE OR REPLACE`   | 🟠     |
| 7 · Leads                        |   **2**   | por política          | 🔴     |
| 8 · UI de RBAC                   |   **2**   | `git revert`          | 🟡     |
| 9 · Retiro del enum (opcional)   |    1+     | difícil (`drop type`) | 🟠     |
| **Total**                        | **13–14** |                       |        |

**Fases que pueden ir en una sola sesión**: 0, 1, 2, 3, 4, 6, 9.
**Fases que necesitan varias**: 5 (dos lotes por módulo), 7 (políticas /
teléfonos+RPC), 8 (backend de UI / frontend).

**El orden 2 → 4 → 5 → 6 → 7 es deliberado**: riesgo creciente, y cada fase
deja el sistema en un estado consistente y desplegable. Si el proyecto se
abandona después de la Fase 4, lo migrado sigue funcionando indefinidamente.

---

## 8. Superficie de UI

> No se escriben componentes acá. Se describe qué pantalla hace falta y con qué
> patrón **ya existente** del proyecto se construye.

### 8.1 Dónde vive cada cosa

**Criterio: manda el objeto que se edita, no quién lo edita.**

| Pantalla                       | Feature             | Por qué                                                                                                                                                                        |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CRUD de roles                  | `configuracion`     | Un rol es un objeto **global del sistema**. `configuracion` ya es el hogar de "ajustes que cambian cómo se comporta la app para todos" (fiscal, transporte, puertos, estados). |
| Matriz rol × permiso           | `configuracion`     | Es la definición del rol; vive con el rol.                                                                                                                                     |
| Asignación de roles a usuarios | `usuarios`          | La membresía es un **atributo del usuario**. `usuarios` ya es la pantalla del equipo y `UserRow` ya tiene el selector de rol.                                                  |
| Selector de perspectiva        | `components/layout` | Ya existe ahí (`perspective-switcher.tsx`), es chrome de la app.                                                                                                               |

**No se crea una feature `roles/`.** Se agrega a `configuracion` siguiendo su
convención actual (`components/subs/` con secciones detrás de modal,
`actions/role-actions.ts`, `queries/roles.ts`). Crear una 15.ª feature para tres
pantallas contradice la regla del CLAUDE.md de que `src/components/` es solo
para lo compartido por 2+ features.

### 8.2 Las cuatro pantallas

**① Lista/CRUD de roles** — `configuracion/components/subs/roles-panel.tsx`

Patrón: `configuracion-panel.tsx` + `Card` de `@/components/ui`, una fila por
rol. Cada fila: `RoleBadge` (que ya existe, pero leyendo `roles.color` en vez
del `Record` hardcodeado), nombre, contador de permisos, contador de usuarios,
chip "Sistema" si `is_system`.

- Crear/renombrar: `Modal` de `@/components/ui` + `ColorPicker` (ya existe,
  vive en `@/components/ui` desde el refactor de leads).
- Borrar: `useConfirm` (patrón de `usuarios/user-row.tsx`), deshabilitado si
  `is_system` o si tiene usuarios asignados.
- Reordenar: `sort_order`, mismo patrón que ya usan estados y etapas.
- **Filas de roles que no domino: visibles pero deshabilitadas**, con el motivo
  como tooltip. Ocultarlas haría creer que no existen y confundiría al ver el
  contador de usuarios.

**② Matriz rol × permiso** — la pantalla que importa

Patrón de referencia: **`oportunidades/pipeline-config`** (padre dueño del
estado + hijos de solo presentación) — es la estructura análoga más cercana del
proyecto y ya resolvió el problema de editar una configuración compleja con
guardado explícito.

Layout: rol seleccionado a la izquierda (o en un `SearchCombobox`), permisos a
la derecha agrupados por `permissions.module` en secciones colapsables. Un
toggle por permiso. **Guardado explícito, no optimista** — un cambio de permisos
no debe aplicarse por un clic accidental; botón "Guardar cambios" con contador
de modificaciones pendientes, `revalidatePath` + `router.refresh()` tras el
`toast` (el patrón del proyecto).

Cada permiso muestra `description` y, en un `details` colapsado,
`enforced_at` — lo que hace honesta la posición de §4.6.

Permisos que el editor no posee: toggle deshabilitado + tooltip
_"No podés otorgar un permiso que no tenés"_. La regla de §4.5 se aplica
igual en el servidor; la UI solo la anticipa.

**③ Asignación de roles a usuarios** — `usuarios/components/user-row.tsx`

El `<select>` de rol único se reemplaza por **píldoras de rol**. Patrón exacto:
`TagPill` + `SearchCombobox` de `@/components/ui` — los mismos que `leads` usa
para etiquetas. Un rol, en la UI, **es** una etiqueta: se agrega, se quita, se
muestra en pastilla de color. No hace falta inventar nada.

El rol primario se marca con una estrella clicable dentro de la píldora. La
acción llama a `grant_role` / `revoke_role` / `set_primary_role`, cada una con
`revalidatePath('/usuarios')` + `router.refresh()` (patrón vigente del archivo).

**④ Selector de perspectiva** — `components/layout/perspective-switcher.tsx`

Cambia el tipo de la prop: `allowed: UserRole[]` → `allowed: {key, name}[]`,
calculada server-side en `getPerspective()` como "roles dominados por mí". Se
agrega la opción **"Sin simular"** al inicio (el default). Si
`allowed.length <= 1`, no se renderiza — regla que **ya existe** hoy para
`advisor`, solo hay que conservarla.

### 8.3 Dónde NO poner nada

- **Ninguna pantalla de CRUD de `permissions`.** §4.6. La matriz muestra el
  catálogo; nadie lo edita.
- **Ningún selector de rol en el perfil propio** (`perfil`). Autoservicio de
  permisos es exactamente el vector que §9 intenta cerrar.

---

## 9. Salvaguardas contra bloqueo

**El escenario**: alguien se quita a sí mismo `rbac.role.write`, o vacía el
único rol que lo tiene, o borra ese rol, y el sistema queda sin nadie capaz de
administrar permisos. Es la única falla de este diseño que **no se arregla desde
la aplicación**.

Cuatro capas, de la más interna a la más externa.

### 9.1 Invariante en la base de datos (la que no se puede esquivar)

Un `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED` sobre `user_roles`,
`role_permissions`, `roles` y `profiles` que verifica, al final de cada
transacción:

> Existe **al menos un** `profiles` con `is_active = true` y
> `is_blocked = false` que posee **`rbac.role.write` Y `rbac.user_role.write`**.

Si no, `raise exception 'Esta operación dejaría al sistema sin administrador de permisos'`.

**`DEFERRABLE INITIALLY DEFERRED` es esencial**: una operación legítima
("pasar la administración de A a B") quita y agrega dentro de la misma
transacción y pasaría por un estado intermedio inválido. Diferir al `COMMIT`
permite el swap y sigue bloqueando el resultado final inválido.

**Cubre las cuatro vías de bloqueo a la vez** — quitarse el rol, vaciar el rol,
borrar el rol, bloquear/desactivar al último administrador — porque valida el
**resultado**, no la operación. Eso lo hace inmune a caminos que nadie previó.

**Refuerzo sobre `owner`**: el rol `owner` (`is_system`) no puede perder
`rbac.role.write`, `rbac.user_role.write` ni `rbac.role.read`. Garantiza que
siempre existe **un rol que domina a todos los demás** — lo que evita el caso
huérfano de §4.5 (un rol con permisos que nadie tiene y que por lo tanto nadie
puede editar ni borrar).

### 9.2 Reglas en las RPC (mensajes útiles antes del error feo)

El trigger de §9.1 es la garantía; estas reglas existen para que el usuario
entienda **por qué** no puede, en vez de recibir un error de constraint:

1. **No podés revocarte tu propio último rol con `rbac.*`.** Mensaje explícito:
   _"Sos la única persona que puede administrar permisos. Asigná ese permiso a
   alguien más antes de quitártelo."_
2. **No podés bloquearte ni desactivarte a vos mismo** (ya existe en
   `set_user_blocked`).
3. **Dominancia** en las cinco operaciones de §4.5.
4. Cada operación de RBAC escribe en `audit_logs`. Ya existe la acción
   `user_role_changed`; hay que agregar `role_created`, `role_deleted`,
   `role_permissions_changed`, `user_role_granted`, `user_role_revoked`. **Sin
   esto, la recuperación de §9.4 es a ciegas** — no habría forma de saber qué
   había antes.

### 9.3 Salvaguardas de UI (fricción, no seguridad)

- Confirmación de dos pasos (`useConfirm` con texto escrito a mano) al quitar
  un permiso `rbac.*` o borrar un rol con usuarios.
- Aviso permanente en la pantalla de roles cuando **una sola persona** tiene
  `rbac.role.write`: _"Solo N tiene permiso para administrar permisos. Si pierde
  el acceso, hará falta intervención en la base de datos."_
- El toggle que dejaría el sistema sin administrador aparece deshabilitado, no
  falla al guardar.

### 9.4 Recuperación si igual ocurre

Ordenadas de menos a más invasiva. **Todas requieren acceso a la consola de
Supabase o a la service-role key** — es decir, control del proyecto, no de la
aplicación. Eso es correcto: la salida de emergencia debe estar fuera del
sistema que falló.

**① Script de rescate versionado** — `docs/rbac/rescue.sql` (commiteado, no
ejecutable desde la app):

```
-- Ejecutar en SQL Editor de Supabase (rol postgres) o psql con service_role.
-- Reasigna el rol 'owner' al usuario indicado. Los triggers de §9.1 son
-- CONSTRAINT TRIGGERs y no se disparan en contra de esta operación, porque
-- el resultado es válido: deja al sistema CON administrador.
--   1. select id, email, full_name from public.profiles order by created_at;
--   2. insert into public.user_roles (user_id, role_id, is_primary) ...
```

Que esté versionado importa: en una emergencia nadie quiere redescubrir el
esquema.

**② Si el propio trigger es el problema** (un bug lo hace fallar siempre):
`set session_replication_role = replica;` dentro de la transacción de rescate
desactiva los triggers de usuario. Solo con rol `postgres`. Documentar con la
advertencia de restaurarlo (`= origin`).

**③ Reconstrucción desde `audit_logs`**: con §9.2.4 en su lugar, el estado
anterior a la operación fatal es reconstruible. Es la razón por la que ese punto
no es opcional.

**④ Point-in-time recovery de Supabase**: última instancia, pierde los datos
posteriores al punto de restauración. Solo si ① a ③ fallan.

**Lo que NO recomiendo**: una ruta de API de rescate protegida por variable de
entorno usando el cliente admin de [src/lib/supabase/admin.ts](../../src/lib/supabase/admin.ts).
Es cómoda y es una puerta trasera permanente en el perímetro de la aplicación,
expuesta a internet, para mitigar un evento que debería ocurrir cero veces. El
costo esperado supera al beneficio.

---

## 10. Decisiones que tomé y qué se sacrifica

| #   | Decisión                                                                                         | Alternativa descartada                           | Qué se sacrifica                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **El catálogo de `permissions` es fijo por código**; la UI solo asigna                           | CRUD completo desde la UI                        | Agregar un permiso exige una migración. A cambio: ningún toggle miente sobre lo que protege.                                                                  |
| 2   | **Unión pura para multi-rol**, sin denegaciones                                                  | Modelo grant/deny con precedencia                | No se puede expresar "advisor pero sin X" restando; hay que crear un rol. A cambio: `has_permission()` se lee de un vistazo dentro de una política RLS.       |
| 3   | **Sin herencia entre roles**                                                                     | Jerarquía con `parent_role_id`                   | Agregar un permiso "a todos los operativos" son N clics. A cambio: no hay resolución recursiva dentro de RLS ni ciclos posibles.                              |
| 4   | **Regla de dominancia** (`perms(R) ⊆ perms(yo)`) en las 5 operaciones                            | Solo la regla del encargo (asignar)              | Un rol con permisos que nadie tiene queda huérfano (mitigado por §9.1). A cambio: se cierran la escalada por proxy y el vaciado del rol owner.                |
| 5   | **Sin JWT hook**                                                                                 | Custom access token hook                         | ~2 index scans por sentencia. A cambio: revocación inmediata, una sola fuente de verdad, un modo de falla menos en el login.                                  |
| 6   | **`my_permissions()` que devuelve `text[]`**                                                     | `has_permission()` con joins propios por llamada | Nada relevante. Preguntar 7 claves cuesta lo mismo que preguntar 1.                                                                                           |
| 7   | **La perspectiva sigue siendo simulación de UI**                                                 | Llevarla a RLS vía JWT o `db_pre_request`        | Un owner en perspectiva "asesor" puede escribir por RPC directo. A cambio: cero costo en cada request, y no protege contra nadie que no tuviera ya el acceso. |
| 8   | **La perspectiva ofrece roles dominados, no solo los asignados**                                 | Solo roles que tengo                             | Ninguno; reproduce lo que hoy existe (un owner que no _tiene_ el rol advisor igual puede simularlo).                                                          |
| 9   | **Intersección explícita siempre**, nunca "si la cookie es válida, usarla"                       | Validar y confiar                                | Un cálculo extra por request. A cambio: el invariante se cumple por construcción, no por corrección de una validación.                                        |
| 10  | **`profiles.role` sobrevive** toda la migración como espejo                                      | Migrar y borrar de una                           | Una columna denormalizada y un trigger. A cambio: **cada fase es reversible**; sin esto, la Fase 2 sería un punto sin retorno.                                |
| 11  | **Los 3 roles actuales son `is_system`**                                                         | Todos borrables                                  | No se puede borrar `admin` aunque el negocio quiera. A cambio: no se rompen 11 fan-outs de notificación **en silencio**.                                      |
| 12  | **`permissions.key` como PK textual**                                                            | `uuid` sustituto                                 | Renombrar una clave es un cascade manual. A cambio: seed y diffs legibles, sin un join extra en cada consulta.                                                |
| 13  | **`allowed_roles` → tablas puente**, no `uuid[]`                                                 | Cambiar el tipo del array                        | Dos tablas más. A cambio: FK real a `roles`, y borrar un rol no deja ids colgando en un array.                                                                |
| 14  | **Leads al final; teléfonos no se tocan**                                                        | Migrar por tamaño o por orden alfabético         | El proyecto tarda más en "terminar". A cambio: lo más caro de romper se toca cuando el patrón ya se ejecutó 5 veces.                                          |
| 15  | **La UI de RBAC va en Fase 8**, después de toda la migración                                     | UI temprano para "mostrar avance"                | Nada visible durante 7 fases. A cambio: la UI se escribe una sola vez, contra el modelo final.                                                                |
| 16  | **UI repartida: roles en `configuracion`, asignación en `usuarios`**                             | Una feature `roles/` nueva                       | Dos features tocadas en vez de una. A cambio: se respeta la convención (el objeto manda) y no se crea una feature para 3 pantallas.                           |
| 17  | **Se corrige la divergencia de `vehicle-detail.ts:97` en la Fase 6**                             | Dejarla                                          | Es el **único** cambio de comportamiento observable de todo el plan. Se anuncia explícitamente.                                                               |
| 18  | **Se agregan `logistics.read.all` y `logistics.state.transition`** para cerrar las fugas de §2.3 | Dejar los `get_my_role()` inline en logística    | Dos claves más en el catálogo. A cambio: la fachada cubre de verdad lo que dice cubrir.                                                                       |

---

## 11. Preguntas abiertas

Ordenadas por **cuánto cambian el diseño**. Las tres primeras deberían
responderse antes de escribir la primera migración.

> **Estado (2026-08-03).** **P1, P3 y P6 están respondidas** y acotan el plan a
> las Fases 0–3 + UI; no se re-abren — el detalle está en
> [README.md § Alcance acotado](README.md#alcance-acotado-del-plan--leer-antes-que-el-plan).
> **P8 y P10 están medidas** en la Fase 0; los números y el hallazgo están en
> [README.md § P8 y P10](README.md#p8-y-p10--las-dos-mediciones-de-11).
> **P2, P4, P5, P7 y P9 siguen abiertas** (P2 y P5 solo bloquean fases
> diferidas).

### P1 — ¿Cuál es el caso de uso real que motiva los roles dinámicos? 🔴

Todo el diseño asume que existe una necesidad concreta del tipo _"quiero un
'asesor de logística' que sea advisor pero pueda cargar documentos y gastos"_.
**Si ese caso no existe**, la respuesta correcta no es este documento: es
agregar 2 claves a la fachada y seguir con el enum otros dos años.

Concretamente: **¿qué rol nuevo se quiere crear la primera semana después de
terminar?** Si la respuesta es "ninguno todavía, pero por si acaso", el plan de
13 sesiones no se justifica y conviene ejecutar solo las Fases 0–4 (que ya dejan
el sistema mucho mejor) y parar.

_Impacto_: puede cancelar las Fases 5–9.

### P2 — `audit_logs: admin lee no-owner`: ¿qué significa con multi-rol? 🔴

La política de hoy le oculta al admin los registros cuyo **actor** es owner. Con
multi-rol, "el actor es owner" deja de tener respuesta única. Tres opciones:

| Opción | Semántica                                                                   | Costo                                                          |
| ------ | --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A      | El admin no ve logs de actores que tengan **algún permiso que él no tiene** | Subconsulta cara por fila; semántica difícil de explicar       |
| B      | Columna explícita `audit_logs.is_sensitive`, escrita por quien inserta      | Simple y rápido; hay que decidir qué es sensible               |
| C      | Se elimina la distinción: quien lee auditoría, lee todo                     | Trivial; **cambia comportamiento** (el admin gana visibilidad) |

Mi recomendación es **B**, pero es una decisión de negocio sobre privacidad
interna, no técnica. **Bloquea la Fase 5 sesión B** (mitigable: dejar esa
política sin migrar y seguir).

### P3 — ¿Multi-rol de verdad, o un rol + permisos extra? 🟠

El modelo de §4 asume que una persona puede tener **N roles**. Un modelo más
simple —**un** rol por usuario, pero roles administrables— cubre el caso de P1
("asesor de logística" es un rol, no una suma) con:

- `user_roles` reemplazada por `profiles.role_id` (una FK, sin tabla);
- sin `is_primary`, sin decidir cómo combinan;
- la perspectiva y `RoleBadge` sin ambigüedad;
- **~2 sesiones menos** de trabajo.

Multi-rol solo se paga si existe alguien que genuinamente ocupa dos funciones
simultáneas (p. ej. "es asesor **y** lleva la contabilidad"). ¿Existe esa
persona hoy, o es previsible?

_Impacto_: simplifica §4.1, §4.4, §6 y la pantalla ③ de §8.2.

### P4 — ¿El enmascarado de teléfonos para owner/admin es deseado? 🟠

Hoy un owner que no está en `lead_advisors` ve `****12`. Está comentado en SQL
como intencional, pero es contraintuitivo para el dueño de la empresa.

**No es una pregunta sobre la migración** (la Fase 7 lo preserva pase lo que
pase). Es para saber si hace falta un trabajo **posterior** con su propia clave
`leads.phone.read_all`. Preguntarlo ahora evita que alguien lo "arregle" a mitad
de la Fase 7 creyendo que corrige un bug.

### P5 — ¿A quién notifican los fan-outs, en términos de permisos? 🟡

11 funciones eligen destinatarios con `role in ('admin','owner')`. Al hacerse
dinámico, ¿qué reemplaza esa condición?

- ¿Una clave por tipo de alerta (`logistics.alert.receive`,
  `auctions.alert.receive`, …) — granular pero son ~6 claves nuevas?
- ¿Una sola `notifications.operational.receive`?
- ¿O una tabla de suscripción por usuario y tipo, independiente del rol (que es
  lo que un ERP maduro termina teniendo)?

_Impacto_: define cuándo `admin`/`advisor` pueden dejar de ser `is_system`
(Fase 9). Hasta que se responda, no pueden.

### P6 — ¿Un admin debe poder cambiar roles hoy? 🟡

`set_user_role()` permite a un admin cambiar roles de no-owners. En el backfill
propuesto, `rbac.user_role.write` queda **solo en owner**, lo que **quita** al
admin una capacidad que hoy tiene — viola la restricción de "el comportamiento
observable no cambia".

Dos salidas: (a) seedear `rbac.user_role.write` también en admin (la regla de
dominancia ya impide que toque el rol owner, reproduciendo el candado actual —
**esta es mi recomendación**, preserva el comportamiento exactamente); o
(b) restringirlo a owner y anunciarlo como cambio deliberado.

_Impacto_: una fila del seed de la Fase 1. Pero es el único punto donde el
backfill no es obviamente 1:1, así que hay que decidirlo explícitamente.

### P7 — ¿Se mantiene "no podés cambiar tu propio rol"? 🟡

`set_user_role()` lo prohíbe hoy. Con multi-rol y la regla de dominancia, la
prohibición es **redundante para escalar** (no podés otorgarte un rol que no
dominás) pero **sigue siendo útil contra el auto-bloqueo**. §9.2.1 propone una
versión más fina: podés quitarte roles, salvo el último que te da `rbac.*`.
¿Suficiente, o se prefiere la regla dura actual?

### P8 — ¿Cuántos usuarios y cuántas filas hay realmente? 🟢

El análisis de §5 asume decenas de usuarios y `profiles` en caché. Si hay
cientos de usuarios y `vehicles`/`leads` tienen cientos de miles de filas, las
conclusiones no cambian (siguen siendo InitPlans), pero conviene medirlo antes
de la Fase 2 para tener una línea base real y no una estimada.

### P9 — Nombres y `key` de los roles 🟢

¿`owner` se muestra como "Dueño" (hoy `roleLabel` dice eso)? ¿Las `key` quedan
en inglés (`owner`/`admin`/`advisor`) y solo `name` se traduce? Recomiendo
`key` en inglés e inmutable (aparece en seeds y en `enforced_at`), `name`
editable desde la UI. Solo hace falta confirmarlo antes de la Fase 1.

### P10 — `is_active` vs `is_blocked` 🟢

`profiles` tiene ambas. `get_owner_id()` y los fan-outs exigen las dos
(`is_active and not is_blocked`), pero `requireProfile()` solo mira
`is_blocked`. El invariante de §9.1 usa las dos. ¿Cuál es la semántica
pretendida de `is_active` — nunca la vi escribirse desde la UI? Si está muerta,
conviene eliminarla; si no, documentar la diferencia.

---

## Apéndice A — Archivos de referencia

| Qué                                         | Dónde                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Enum, 90 políticas viejas, ~40 funciones    | [supabase/migrations/20260731090000_remote_schema.sql](../../supabase/migrations/20260731090000_remote_schema.sql)                                                                                                 |
| La fachada + `can_access_vehicle_logistics` | [20260731090001_logistics_permission_facade.sql](../../supabase/migrations/20260731090001_logistics_permission_facade.sql)                                                                                         |
| `has_permission()` vigente (7 claves)       | [20260801120003_logistics_customs_declarations.sql:82](../../supabase/migrations/20260801120003_logistics_customs_declarations.sql#L82)                                                                            |
| `change_vehicle_state()` vigente            | [20260801120001_logistics_documents_soft_delete.sql:126](../../supabase/migrations/20260801120001_logistics_documents_soft_delete.sql#L126)                                                                        |
| Fan-outs de alertas por rol                 | [20260802130002_logistics_alert_functions.sql](../../supabase/migrations/20260802130002_logistics_alert_functions.sql)                                                                                             |
| ~~`ROLE_GATE`~~ → la puerta única           | [src/features/auth/lib/permissions.ts](../../src/features/auth/lib/permissions.ts) · [roles.ts](../../src/features/auth/lib/roles.ts)                                                                              |
| Perspectiva                                 | [src/lib/layout/perspective-shared.ts](../../src/lib/layout/perspective-shared.ts) · [perspective.ts](../../src/lib/layout/perspective.ts) · [perspective-actions.ts](../../src/lib/layout/perspective-actions.ts) |
| `requireRole` / `checkAdminOrOwner`         | [src/features/auth/lib/auth.ts](../../src/features/auth/lib/auth.ts)                                                                                                                                               |
| Por qué existe la fachada                   | [docs/logistica/00-diseno-modulo.md](../logistica/00-diseno-modulo.md) §2                                                                                                                                          |
| Deudas ya registradas                       | [docs/logistica/00-diseno-modulo.md](../logistica/00-diseno-modulo.md) §2.3                                                                                                                                        |
