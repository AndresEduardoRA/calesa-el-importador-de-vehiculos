# Web pública — lo que se agregó al sistema interno

Cinco migraciones (`20260901*`) abren una superficie de solo lectura para
elimportadordevehiculos.com sin tocar una sola policy de `public`. Este
documento explica qué hace cada una, qué hay que configurar antes de que el
sitio funcione, y por qué el reparto de turnos está diseñado así.

Se probaron aplicando el dump completo (`20260824040742_remote_schema.sql`)
más las 20 migraciones existentes sobre un Postgres 16 limpio, y corriendo
después las pruebas funcionales de la sección [Verificación](#verificación).

## Índice

| Migración                                | Qué agrega                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `20260901000000_web_publicacion.sql`     | Schema `web`, `web_settings`, flags de publicación, slugs, vistas públicas |
| `20260901005000_web_enums.sql`           | Valores nuevos de `notification_type` y `log_action`                       |
| `20260901010000_web_turnos_asesores.sql` | Cola de asesores, solicitudes de contacto, RPC del botón                   |
| `20260901020000_web_portal_cliente.sql`  | Credenciales del portal, ingreso, foto del expediente                      |
| `20260901030000_web_contenido.sql`       | Guías, preguntas frecuentes, testimonios, medición propia                  |

`20260901005000` va sola a propósito: `ALTER TYPE ... ADD VALUE` no puede
usarse en la misma transacción que consume el valor nuevo. Es la misma
lección que ya está registrada en `20260827020000` / `20260827020001`.

Migraciones posteriores, fuera de esa tanda inicial:

| Migración                                                             | Qué agrega                                                                                                    |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `20260911100000_web_retencion_datos.sql`                              | Retención/anonimización de `web_events` y `web_contact_requests` (`pg_cron`)                                  |
| `20260911110000_web_testimonios_consentimiento.sql`                   | Registro de consentimiento en `web_testimonials`, exigido por `web.testimonios`                               |
| `20260911163000_web_revalidate_webhook.sql`                           | Triggers que avisan a `/api/revalidar` del sitio cuando cambia su contenido                                   |
| `20260911171500_web_faqs_despublicar_y_fix_comentario_revalidate.sql` | Despublica las 10 filas de `web_faqs` (default pasa a `false`) + corrige un `COMMENT`                         |
| `20260911180000_web_articles_cover_storage.sql`                       | Bucket `web-articles` (portada de guías) + `web.guias` exige `is_public_profile` en el join del autor         |
| `20260911190000_web_testimonios_alcance_y_bucket.sql`                 | Alcance del consentimiento (ciudad/foto/vehículo) + retiro + bucket `web-testimonials` sin lectura pública    |
| `20260912190000_portal_snapshot_hides_rejected_documents.sql`         | `web.portal_snapshot` no muestra documentos con `status = 'rejected'`                                         |
| `20261005210000_portal_embarque_from_transport.sql`                   | El bloque `embarque` del portal sale de `vehicle_transport` y de la fase de llegada para el cliente (H19)     |
| `20260915120000_web_articles_body_html_category_catalog.sql`          | `body_md` → `body_html`; catálogo `web_article_categories`; `web.guias` gana `categoria`/`categoria_etiqueta` |

---

## Pasos obligatorios después de aplicar

### 1. Exponer el schema `web` en PostgREST

Sin esto las vistas existen pero el sitio no las ve.

- **Local** — `supabase/config.toml`:
  ```toml
  [api]
  schemas = ["public", "graphql_public", "web"]
  ```
- **Nube** — Dashboard › Settings › API › _Exposed schemas_ › agregar `web`.

Desde el cliente: `supabase.schema('web').from('vehiculos')`.

### 2. Decidir qué estados de vehículo son vitrina

**Desde el 2026-09-17 esto ya no es SQL**: se marca fase por fase en
`/configuracion/flujos` → elegir la fase → inspector, sección «Vitrina del
sitio público». El equivalente en SQL, para referencia:

```sql
update public.vehicle_states
   set is_public_listing = true
 where name in ('Disponible', 'En subasta');   -- ajustar a los estados reales
```

`is_public_listing` arranca en `false` para **todos**, incluidos los que ya
existen. Es deliberado: hasta que alguien lo decida, ningún vehículo sale a
internet. Mientras esta tabla no se toque, `web.vehiculos_usa` devuelve cero
filas — y eso es correcto, no un error.

### 2 bis. Publicar cada vehículo (`is_public`)

Marcar la fase no alcanza: `web.vehiculos_usa` exige **las dos cosas**, el
vehículo marcado `is_public` y su fase marcada vitrina. Desde el 2026-09-17
las tres tablas tienen pantalla, y ninguna necesita `psql`:

| Origen  | Dónde                                               | Qué se edita                                                             |
| ------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| USA     | ficha del vehículo → sidebar «Vitrina web»          | `is_public`                                                              |
| China   | ficha o drawer del catálogo China → tab «Vitrina»   | `is_public`, `public_highlight`, `public_price_usd`, `public_price_note` |
| Oficina | ficha o drawer del catálogo Oficina → tab «Vitrina» | `is_public`, `public_highlight`                                          |

El panel dice además por qué algo marcado como público **no se ve**
(ficha inactiva, categoría inactiva, vendido/reservado, fase que no es
vitrina, `show_*` apagado) y qué va a ver el visitante si se publica sin fotos
o sin precio. Ver `docs/DECISIONES.md` (2026-09-17).

### 3. Publicar a los asesores

Todo se hace desde el CRM, sin SQL: `/configuracion/equipo` → abrir a la
persona → tarjeta **«Perfil público del sitio»** (`PersonDrawer` →
`PublicProfileCard`). La ve un administrador o el dueño.

La tarjeta tiene tres partes:

1. **El interruptor** (`is_public_profile`, `equipo-actions.ts#setPublicProfile()`).
   También habilita firmar guías del blog — ver `docs/DECISIONES.md`
   (2026-09-15, «Firmar una guía vs. aparecer como asesor»). **A un asesor no se
   le puede prender si le falta el usuario (handle) o el WhatsApp público**: el
   interruptor queda deshabilitado y la tarjeta dice qué falta; el servidor lo
   vuelve a comprobar leyendo la fila. **Apagar nunca se bloquea.**
2. **«Aparece en la página de asesores: Sí / No»**, con una línea por
   condición (cumplida o no, y por qué no). Sale de
   `lib/public-profile.ts#publicProfileSiteChecks()`, una función pura con las
   condiciones de `web.asesores` más la que exige el sitio:

   | Condición                         | Origen                                                                       |
   | --------------------------------- | ---------------------------------------------------------------------------- |
   | `is_public_profile` (interruptor) | `WHERE` de `web.asesores`                                                    |
   | `is_active`                       | `WHERE` de `web.asesores`                                                    |
   | `NOT is_blocked`                  | `WHERE` de `web.asesores`                                                    |
   | `handle IS NOT NULL`              | `WHERE` de `web.asesores`                                                    |
   | `role = 'advisor'`                | `WHERE` de `web.asesores`                                                    |
   | `public_whatsapp IS NOT NULL`     | la exige el sitio y la rueda de turnos (`web.solicitar_asesor`), no la vista |

   Un test (`public-profile.test.ts`) lee el `WHERE` de la vista en la
   migración y falla si deja de coincidir.

3. **«Datos públicos»** (sólo si la persona es asesora), que se guardan con
   `equipo-actions.ts#updatePublicProfile()`:

   | Campo del formulario    | Columna              | Regla                                                                 |
   | ----------------------- | -------------------- | --------------------------------------------------------------------- |
   | Usuario (handle)        | `handle`             | `^[a-z0-9_-]{3,50}$` (`handle_format`); único (`profiles_handle_key`) |
   | Cargo                   | `public_title`       | hasta 80 caracteres                                                   |
   | WhatsApp público        | `public_whatsapp`    | `^\+?[0-9]{8,15}$` (`profiles_public_whatsapp_chk`)                   |
   | Especialidades          | `public_specialties` | separadas por coma; hasta 10, de hasta 40 caracteres; sin repetidas   |
   | En la importadora desde | `public_started_at`  | fecha real, no futura, desde 1950                                     |
   | Orden en el sitio       | `public_sort_order`  | entero (hasta ±100000); el menor aparece primero                      |

   El WhatsApp se **normaliza antes de validar**: se quitan espacios, guiones
   y paréntesis (`+591 (71) 234-567` → `+59171234567`). Es **un solo número**:
   el propio asesor también lo edita desde `/perfil` («Redes y contacto») y
   `social_wa` se escribe siempre igual a `public_whatsapp` (ver
   `docs/DECISIONES.md`, 2026-10-10). El formulario valida en
   vivo con la misma función que el servidor
   (`validatePublicProfileInput`), que además corre de nuevo sobre lo que llegó:
   no depende de que el cliente envíe bien los datos.

Reglas que aplica el servidor:

- Sólo admin/dueño (`checkAdminOrOwner` + las policies «profiles: admin/owner
  editar»; un admin no se edita a sí mismo ni al dueño).
- Los datos públicos se guardan sólo si `role = 'advisor'`.
- A un asesor con el perfil activo no se le puede dejar sin handle ni WhatsApp:
  para quitarlos hay que apagar primero el interruptor.
- Un handle repetido vuelve como «Ese usuario (handle) ya lo usa otra persona».

`bio`, `social_fb` y `social_tiktok` también salen en el perfil público, pero
los edita la propia persona en `/perfil` (no se duplican acá).

**El sitio se entera solo**: `trg_profiles_revalidate`
(`20261009120000_web_revalidate_profiles.sql`) avisa a `/api/revalidar` con
`["asesores","guias"]` cuando cambia cualquiera de estas columnas. Las acciones
del CRM no agregan ninguna otra revalidación del sitio.

Sin `public_whatsapp` el asesor **no entra en la cola**: un turno asignado a
alguien sin número deja al visitante sin a quién escribir. Por eso aparece como
«No» en la lista aunque la vista web sí lo muestre en `/asesores`.

### 4. Llenar `web_settings`

`site_name`, `whatsapp_fallback`, `office_address`, `office_city`,
`office_hours`, `facebook_url`, `tiktok_url`, `legal_business_name` y
`tax_id` se cargan desde `/configuracion/sitio-web` en el CRM (ítem 6 más
abajo) — ya no hace falta el `UPDATE` manual para esos nueve. Lo que sigue
siendo sólo por SQL es la política de cola, que a propósito no tiene UI
(ver el ítem 6):

```sql
update public.web_settings
   set contact_ttl_minutes = 30,
       sticky_days         = 30,
       max_open_requests_default = 3
 where id = 1;
```

`whatsapp_fallback` es el único de los nueve que no puede quedar vacío: es
lo que se muestra cuando la cola no puede asignar a nadie —
`/configuracion/sitio-web` no deja guardar un valor vacío si ya había uno
cargado, y avisa arriba, fijo, mientras siga sin cargar.

### 5. Regenerar tipos

```bash
pnpm gen:types
```

Los tipos del schema `web` no salen por defecto. Si se los quiere tipados en
`ip-public`, generarlos aparte:

```bash
supabase gen types typescript --local --schema web > types/web.ts
```

### 6. Cargar los dos secretos de revalidación — recién después de desplegar el sitio

`supabase/migrations/20260911163000_web_revalidate_webhook.sql` agrega
triggers por sentencia en `web_settings`, `web_faqs` y `web_articles` que
avisan a `POST <sitio>/api/revalidar` (contrato en
`elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`) para que el
sitio invalide su caché apenas cambia contenido desde el CRM — ver
[Aviso de revalidación al sitio público](#aviso-de-revalidación-al-sitio-público).
Sin los dos secretos de `vault` cargados, el trigger no hace nada (no falla,
simplemente no manda el aviso):

```sql
select vault.create_secret(
  'https://elimportadordevehiculos.com/api/revalidar',  -- URL real del sitio desplegado, con el path completo
  'web_revalidate_url',
  'Endpoint de revalidación del sitio público'
);

select vault.create_secret(
  '<el mismo valor que REVALIDATE_SECRET en el .env de producción del sitio>',
  'web_revalidate_secret',
  'Debe coincidir con REVALIDATE_SECRET del sitio público'
);
```

Este paso va **después** de desplegar el sitio (recién ahí existe una URL
real de producción) y se hace a mano en el Dashboard/SQL editor de
producción — nunca en una migración ni en el seed, igual que
`notifications_push_webhook_secret` (ver
[Aviso de revalidación al sitio público](#aviso-de-revalidación-al-sitio-público)).
Si alguno de los dos secretos falta o el nombre no coincide exacto, el
trigger sigue sin mandar nada — no hay error visible, solo la ausencia del
aviso.

---

## El reparto de turnos

### La regla

> El puntero del turno avanza en el instante de la asignación, pero el asesor
> que no confirma pierde el contacto.

`web_advisor_queue.last_assigned_at` se mueve al **asignar**, no al confirmar.
Por eso dos visitantes simultáneos nunca caen en la misma persona.

### Por qué no se reserva al asesor hasta que cierre

La lectura literal de «que cada cliente vea un asesor hasta que complete el
contacto» sería sacarlo de la cola apenas recibe uno. Con 5 asesores y una
tarde de tráfico, la cola se vacía al quinto clic y el sexto visitante mira un
botón muerto. En vez de eso, dos mecanismos consiguen el mismo efecto:

1. quien tiene solicitudes sin confirmar **se hunde** en el orden, y
2. al llegar a `max_open_requests` **sale** de la rueda hasta confirmar.

El orden completo, tal como lo escribe el RPC:

```sql
order by (abiertas >= cupo),                    -- (a) primero los que tienen cupo
         abiertas,                              -- (b) entre esos, el menos cargado
         last_assigned_at asc nulls first,      -- (c) y recién ahí, turno circular
         sort_order, advisor_id
```

Si **todos** están en el tope, (a) empata en `true` y gana el menos cargado
igual. Preferimos un asesor saturado a un visitante sin nadie a quien escribir.

La asignación se serializa con `pg_advisory_xact_lock` en lugar de
`FOR UPDATE SKIP LOCKED`. Asignar es una operación rarísima (un clic humano) y
barata: pagar serialización total compra una rotación demostrablemente
correcta en vez de una aproximada.

### Las cuatro salidas del RPC

| Situación                      | Qué devuelve                              | Consume turno |
| ------------------------------ | ----------------------------------------- | ------------- |
| Ya tiene una solicitud abierta | la misma, con el reloj en cero            | no            |
| Volvió dentro de `sticky_days` | el mismo asesor de la vez pasada          | sí            |
| Entró por `/a/<handle>`        | ese asesor, sin vencimiento (`is_direct`) | no            |
| Nadie con cupo                 | `whatsapp_fallback`, fila `unassigned`    | no            |

Las filas con `status = 'unassigned'` son la métrica más importante de toda la
cola: cada una es un visitante que casi se pierde. Si aparecen seguido, faltan
asesores disponibles o sobra tráfico para el equipo que hay.

### Confirmación del contacto — sin API de WhatsApp

**No hay integración con la API de Meta y no se planea.** El botón abre un
chat contra el número del asesor, con un código de referencia en el texto
(`#WEB-4F2K`). La confirmación es doble señal, las dos internas:

- **(a) manual** — el asesor toca «Contacté» → `confirm_web_contact(ref_code)`.
- **(b) por seguimiento** — vincula la solicitud a un lead con
  `link_web_contact_to_lead(ref_code, lead_id)` y el primer `follow_ups` sobre
  ese lead la cierra sola (trigger `trg_follow_ups_web_contact`).

La señal (b) exige el vínculo a propósito. Confirmar con «cualquier follow_up
del asesor» sería demasiado laxo: un asesor registra seguimientos todo el día
sobre leads que no vienen de la web.

Si en `contact_ttl_minutes` no llega ninguna, `web_expire_stale_requests()`
vence la solicitud y la reasigna al siguiente asesor **que no haya estado en
esa misma cadena** (hasta 3 intentos), y le avisa al que la dejó pasar.

Esa función corre por dos vías: `pg_cron` cada 5 minutos y, además, acotada a
20 filas al principio de cada `web.solicitar_asesor`. La segunda existe para
que el mecanismo funcione aunque `pg_cron` esté caído: en una web con tráfico,
el propio tráfico barre la cola.

### Retención y anonimización

`/legales/privacidad` (`elimportador-web`) declara dos plazos, con una
asimetría deliberada — no un plazo único para todo:

| Tabla                         | A los 12 meses                                                     |
| ----------------------------- | ------------------------------------------------------------------ |
| `public.web_events`           | se **borra** la fila completa                                      |
| `public.web_contact_requests` | se **anonimiza** solo `visitor_token`, y solo si `lead_id IS NULL` |

Las solicitudes vinculadas a un lead (`link_web_contact_to_lead`) no se
tocan nunca: `trg_follow_ups_web_contact`
(`web_contact_confirm_on_follow_up()`) las necesita intactas para confirmar
el contacto por seguimiento, y además son registro comercial — el plazo que
exige conservarlas el Código de Comercio boliviano queda `[sin verificar]`
en `elimportador-web/docs/LEGALES-BRIEF.md`, no se recorta acá.

`web_contact_requests.visitor_token` es `NOT NULL` con un `CHECK` de formato
que **no** admite `NULL` (a diferencia del de `web_events.visitor_token`),
así que "anonimizar" no es vaciar a `NULL` sino reemplazar por un centinela
fijo que cumple el formato y no identifica a nadie:
`'anonimizado_retencion_12m'`.

Mecanismo, `supabase/migrations/20260911100000_web_retencion_datos.sql`:

- `public.web_purge_old_events()` — `DELETE` de `web_events` con
  `created_at` de más de 12 meses.
- `public.web_anonymize_stale_contact_requests()` — `UPDATE` de
  `visitor_token` al centinela en `web_contact_requests` con `lead_id IS NULL`
  y `created_at` de más de 12 meses.

Dos jobs de `pg_cron`, siguiendo el mismo patrón versionado que las tres
alertas de logística (`20260802130003`, horario en UTC, Bolivia es UTC−4):

| Job                        | Horario UTC  | Horario Bolivia | Función                                  |
| -------------------------- | ------------ | --------------- | ---------------------------------------- |
| `web-purgar-eventos`       | `0 7 * * *`  | 03:00           | `web_purge_old_events()`                 |
| `web-anonimizar-contactos` | `10 7 * * *` | 03:10           | `web_anonymize_stale_contact_requests()` |

A diferencia de los automatismos de subastas (que quedaron `active = false`
por el riesgo de un backlog viejo), estos dos van **activos desde el día
uno**: la superficie web tiene apenas ~10 días de vida a la fecha de esta
migración, así que no existe todavía ninguna fila de +12 meses — la primera
corrida no borra ni anonimiza nada.

Ninguna de las dos funciones tiene ruta caliente (a diferencia de
`web_expire_stale_requests`): solo las invoca `pg_cron`, así que solo tienen
`GRANT` a `service_role`, igual que `notify_customs_tax_due()` y las otras
funciones de alerta de logística.

### Lo que hay que construir en el CRM

Nada de esto existe todavía en la UI:

1. ~~**Notificación accionable** — la campanita ya recibe
   `web_contact_assigned`. Falta el botón «Contacté» y el selector de
   lead.~~ Hecho: `WebContactActions` en `src/features/notificaciones/`
   (botón «Contacté» → `confirmWebContact`, «Vincular a lead» →
   `LinkWebContactLeadModal` → `linkWebContactToLead`), en la campanita y en
   `/notificaciones`.
2. ~~**Switch de disponibilidad** — en `/perfil`, sobre
   `web_advisor_queue.is_available` (la policy ya permite que cada asesor
   cambie solo su propia fila).~~ Hecho: `AvailabilityCard` en `/perfil`
   (`src/features/perfil/`) sobre `updateAvailability` (acota el `UPDATE` a
   `advisor_id = auth.uid()`; la policy además lo exige del lado de la BD).
   El recordatorio del olvido es `AvailabilityBanner`, montado en
   `(dashboard)/layout.tsx` — visible en todo el chrome mientras
   `is_available = false`, con un botón «Reactivar» en el momento.
3. ~~**Tablero de la cola** — en `/configuracion`, sobre la vista
   `public.web_queue_status`. La columna que importa es `tasa_contacto_pct`:
   un asesor con 40 asignados y 12 contactados está dejando ir clientes, y eso
   no se ve en ninguna otra pantalla.~~ Hecho: `/configuracion/cola-web`
   (`ColaWebScreen` + `AdvisorQueueTable` en
   `src/features/configuracion/components/cola-web/`, sobre
   `getColaWebDashboardData` en
   `src/features/configuracion/queries/cola-web.ts`), gateado a admin/owner
   igual que el resto de `/configuracion`. La métrica más visible es
   `unassigned` (visitantes que se quedaron con el WhatsApp general), no
   `tasa_contacto_pct`: esa columna del view es un contador de por vida que
   nunca se resetea y arrastra para siempre la ventana en la que confirmar un
   contacto todavía no era posible desde la UI — el tablero calcula su propia
   tasa, acotada a partir de esa fecha. Detalle completo en
   `docs/DECISIONES.md` (2026-09-11, "Tablero de la cola web").
4. ~~**Alta del portal del cliente** — en la ficha del lead, botón que llama a
   `grant_lead_portal_access(lead_id, clave)` y muestra el código `IPV-XXXXX`
   para dictarlo por WhatsApp.~~ Hecho: `LeadPortalAccessPanel` en
   `src/features/leads/components/lead-detail/`, dentro de la sección
   "Acciones" de `/leads/[id]`, sobre `grantLeadPortalAccess`/
   `revokeLeadPortalAccess` (`src/features/leads/actions.ts`) y
   `getLeadPortalStatus` (`src/features/leads/queries/lead-portal-access.ts`).
   Cubre alta, reset de clave (mismo código), reactivación tras revocar,
   bloqueo por intentos fallidos y revocación con confirmación. El gate de
   visibilidad (`canManagePortalAccess` en `/leads/[id]/page.tsx`) reusa
   `canWriteLead` + admin/owner por rol real, el mismo predicado que ya exige
   la RPC — no lo reimplementa. Detalle completo en `docs/DECISIONES.md`
   (2026-09-12).
5. ~~**Marcar visible para el cliente** — casillas `is_client_visible` en
   `vehicle_states` (con su `client_label`), `vehicle_follow_ups` y
   `vehicle_documents`.~~ Hecho: en `/configuracion/flujos`
   (`FlowInspector`, sección "Portal del cliente" — checkbox
   `is_client_visible` + campos `client_label`/`client_description`, vía la
   action `updateStateClientVisibility`, que escribe directo a la tabla en
   vez de pasar por `update_vehicle_state()` porque estos tres campos no
   tienen requisito de auditoría); en el historial de documentos del
   vehículo (`DocumentHistoryPanel`, columna "Cliente" con un `Switch` por
   fila, y checkbox al subir); y en los seguimientos del vehículo
   (`SeguimientosTab`, `Switch` inline por card, y checkbox en el alta/
   edición). Las tres arrancan y quedan en `false`/vacío: no se prendió
   ninguna a propósito, ni se cargó ninguna de las 24 etiquetas de estado
   (eso queda para el dueño). Detalle completo en `docs/DECISIONES.md`
   (2026-09-12).
6. ~~**Editor de `web_settings`** — hasta ahora se cargaba a mano por SQL
   (paso 4 más arriba).~~ Hecho: `/configuracion/sitio-web`
   (`SitioWebScreen` en `src/features/configuracion/components/sitio-web/`,
   sobre `getSitioWebData`/`updateWebSettings`), gateado a admin/owner igual
   que el resto de `/configuracion`. Edita 17 campos: los 9 de
   contenido/contacto/legal (`site_name`, `whatsapp_fallback`,
   `office_address`, `office_city`, `office_hours`, `facebook_url`,
   `tiktok_url`, `legal_business_name`, `tax_id`) más los 5 interruptores de
   vitrina (`show_usa`, `show_china`, `show_office`, `show_prices_bob`,
   `show_price_ranges` — qué inventario, qué precio en bolivianos y si el
   precio sale como rango), los primeros 4 incorporados el 2026-09-16 porque
   son la única forma de controlar qué aparece en el sitio público, más las 3
   holguras del rango (`price_range_slack_usa/china/office`). Una holgura en 0
   es «precio único»: `hasta = desde`, y guardar una holgura distinta
   recalcula el precio público de ese origen
   (`docs/precio-publico.md` §4). Deja afuera a propósito `site_tagline` y los
   4 campos de política de cola (`queue_enabled`, `contact_ttl_minutes`,
   `sticky_days`, `max_open_requests_default`), que siguen cargándose por
   SQL — detalle completo en `docs/DECISIONES.md` (2026-09-11, "Editor de
   `web_settings` en el CRM"; 2026-09-16, "Los 4 interruptores de vitrina
   pasan de «sólo SQL» a UI").
7. ~~**Editor de `web_faqs`** — hasta ahora se cargaba y publicaba a mano por
   SQL.~~ Hecho: `/configuracion/sitio-web/preguntas`
   (`PreguntasScreen` en `src/features/configuracion/components/preguntas/`,
   sobre `getWebFaqs`/`createWebFaq`/`updateWebFaq`/`setWebFaqPublished`/
   `deleteWebFaq`/`reorderWebFaqs`), enlazada desde `/configuracion/sitio-web`
   y gateada a admin/owner igual que el resto de `/configuracion`. Publicar
   pide confirmación explícita (el texto sale tal cual en el sitio); una
   pregunta nueva nace despublicada. Detalle completo en
   `docs/DECISIONES.md` (2026-09-11, "Pantalla de administración de
   `web_faqs` en el CRM").
8. ~~**Editor de `web_articles`** — hasta ahora se cargaba y publicaba a mano
   por SQL.~~ Hecho: `/configuracion/sitio-web/guias`
   (`GuiasScreen` en `src/features/configuracion/components/guias/`, sobre
   `getWebArticlesData`/`createWebArticle`/`updateWebArticle`/
   `setWebArticlePublished`/`deleteWebArticle`/`reorderWebArticles`),
   enlazada desde `/configuracion/sitio-web` y gateada a admin/owner igual
   que el resto de `/configuracion`. **Desde el 2026-09-15 el cuerpo ya no es
   Markdown**: `body_md` se renombró a `body_html` y se edita con un Tiptap
   propio (`components/guias/article-body-editor.tsx` — H2/H3, negrita,
   cita, listas, tabla, enlaces, imágenes intercaladas) en dos páginas
   (`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar`, que
   reemplazaron al modal original); el HTML se sanitiza en el servidor
   (`lib/web-articles-html.server.ts#sanitizeArticleHtml()`) y el sitio ya
   no lo renderiza, lo imprime tal cual (`micromark` salió del todo — el
   párrafo anterior de este punto, sobre la vista previa con esa librería,
   quedó obsoleto). Portada e imágenes del cuerpo comparten el bucket
   `web-articles`, con las cuatro capas contra huérfanos del `CLAUDE.md`
   raíz. El slug se sugiere desde el título y queda fijo apenas la guía se
   publicó una vez (cambiarlo rompería su URL); `published_at` se fija en la
   primera publicación y no se vuelve a tocar; `reading_minutes` se calcula
   del cuerpo al guardar. El selector de autor solo lista perfiles con
   `is_public_profile = true` — desde el 2026-09-15 ese flag tiene su propio
   toggle en `/configuracion/equipo` (ver el punto 2 más arriba y
   ["Publicar a los asesores"](#3-publicar-a-los-asesores)), así que ya no
   hace falta el `UPDATE` manual solo para esto. Detalle completo en
   `docs/DECISIONES.md` (2026-09-11, "Pantalla de administración de
   `web_articles` en el CRM", y 2026-09-15, "Cuerpo de las guías…" y
   "Firmar una guía y aparecer como asesor…").
9. ~~**Categoría de una guía** — hasta el 2026-09-15, un `text` con `CHECK`
   de 5 valores hardcodeados en tres lugares (la base, `ip` y
   `../elimportador-web`).~~ Hecho: catálogo en tabla
   (`public.web_article_categories`), administrable sin SQL desde
   `/configuracion/sitio-web/guias/categorias`
   (`CategoriesScreen`/`CategoryFormModal`/`CategoryList` en
   `components/guias/`, sobre
   `getWebArticleCategoriesData`/`createWebArticleCategory`/
   `updateWebArticleCategory`/`setWebArticleCategoryActive`/
   `reorderWebArticleCategories`). Alta, edición de etiqueta, jubilar/
   reactivar (con aviso de cuántas guías la usan, sin bloquear) y reordenar.
   El slug se bloquea apenas alguna guía la referencia — antes de eso se
   puede editar libremente. Sin RPC: la compuerta es el rol, igual que
   `web_faqs`/`web_articles`, así que las acciones escriben directo contra
   la tabla vía RLS. `web.guias` publica `categoria` (el slug — el sitio hoy
   no lo consume, viaja para cuando la biblioteca filtre por categoría) y
   `categoria_etiqueta` (el label, lo único que se muestra hoy). Detalle
   completo en `docs/DECISIONES.md` (2026-09-15, "Pantalla de
   administración de `web_article_categories`…").
10. ~~**Editor de `web_testimonials`** — hasta ahora se cargaba y publicaba a
    mano por SQL.~~ Hecho: `/configuracion/sitio-web/testimonios`
    (`TestimoniosScreen` en `src/features/configuracion/components/testimonios/`,
    sobre `getWebTestimonialsData`/`createWebTestimonial`/
    `updateWebTestimonial`/`setWebTestimonialPublished`/
    `withdrawWebTestimonialConsent`/`deleteWebTestimonial`/
    `reorderWebTestimonials`), enlazada desde `/configuracion/sitio-web` y
    gateada a admin/owner igual que el resto de `/configuracion`. Ver
    [Editor de `web_testimonials` en el CRM](#editor-de-web_testimonials-en-el-crm)
    más abajo para el detalle de las reglas de consentimiento/alcance.

---

## Editor de `web_testimonials` en el CRM

`/configuracion/sitio-web/testimonios` (calco de la pantalla de guías:
mismo patrón de acciones `'use server'`, misma subida de imagen con las
cuatro capas contra huérfanos de `CLAUDE.md`, mismo `useConfirm` para
publicar/borrar). Alta, edición, orden (drag & drop, igual que guías/
preguntas), foto, publicar/despublicar, retirar el consentimiento y borrar.
El lead opcional se elige con `LeadCombobox`
(`@/features/leads/components/lead-combobox`), el mismo combobox que usa
`LinkWebContactLeadModal` en notificaciones.

**Reglas de negocio, todas en funciones puras y testeadas**
(`src/features/configuracion/lib/web-testimonials-validation.ts` +
`.test.ts`, 22 casos):

- `client_name`/`quote` obligatorios; `city`/`vehicle_label` opcionales.
- El trío quién/cuándo/canal (`validateConsentFields`) se carga como unidad:
  o los tres en blanco (borrador sin consentimiento) o los tres válidos —
  `consent_given_at` no puede ser futura (`validateConsentGivenAt`, recibe
  `now` por parámetro para que el test sea determinístico) y
  `consent_channel` tiene que ser uno de los seis de
  `web_testimonials_consent_channel_chk` (`isWebTestimonialConsentChannel`).
- Una vez que el trío está cargado (`consent_given_by != null`), la action
  lo trata como bloqueado: ignora cualquier valor que llegue del formulario
  para esos tres campos y conserva el de la fila — el formulario ni
  siquiera los muestra como inputs, los muestra de solo lectura. Si se
  cargaron mal, la única salida es borrar el testimonio y cargar uno nuevo.
- `validateScopeTransition`: una casilla de alcance (`ciudad`/`foto`/
  `vehiculo`) se puede apagar siempre, pero no prender en un `UPDATE` —
  prenderla es un permiso nuevo, y la action lo rechaza pidiendo que se
  cargue un testimonio nuevo. Solo aplica a un testimonio existente; al
  crear uno no hay nada con qué comparar.
- `validatePhotoRequiresScope`: no se puede subir/mantener una foto sin
  `consent_scope_photo` prendido. La action, además, cuando la casilla pasa
  de `true` a `false`, **fuerza** `photo_url` a `null` sin importar qué
  mande el cliente — esconder la URL solo en la vista no alcanza, porque
  sigue siendo un objeto público por URL directa en el bucket; hay que
  borrar el objeto de Storage (mismo refcount por hash que guías, contando
  referencias en `web_testimonials.photo_url` antes de borrar).
- `canPublishWebTestimonial`: mismas condiciones que el `WHERE` de
  `web.testimonios` (consentimiento completo, no retirado) — la pantalla
  pide la misma confirmación que guías/preguntas ("Este texto va a
  aparecer tal cual en el sitio público...") y la action la re-valida del
  lado del servidor.
- Retirar consentimiento (`withdrawWebTestimonialConsent`): confirmación
  propia, fija `consent_withdrawn_at = now()`, despublica y borra la foto
  (refcount) — sin tocar `consent_given_by`/`consent_given_at`/
  `consent_channel`. Idempotente: retirar dos veces no es un error. Un
  testimonio retirado pierde los botones Editar/Publicar en el listado
  (solo Borrar queda disponible) y la action de `update` lo rechaza
  explícitamente si igual se lo intentara editar.
- Casos cubiertos explícitamente: un asesor (no admin/owner) que entra por
  URL directa lo redirige `requireRole('admin', 'owner')` — mismo guard que
  guías/preguntas; un error de base no pisa lo tipeado en el formulario (el
  `catch`/`error` deja el estado tal cual); una fila borrada en otra
  pestaña devuelve el mismo mensaje "ya no existe... recargá la lista" que
  usan guías/preguntas; una subida de foto que falla a mitad no llega a
  llamar la action (se sube primero, client-side, y solo si eso resuelve se
  arma el `FormData`).
- Sin testimonio de ejemplo en código, seed ni placeholders. Verificado con
  dos escenarios de punta a punta contra la base y el bucket reales (alta +
  consentimiento + foto + publicar + apagar alcance de foto + retirar
  consentimiento con foto), con `public.web_testimonials` y
  `storage.objects` (bucket `web-testimonials`) en `0` filas/objetos al
  terminar.

---

## Portal del cliente

### Arquitectura de seguridad

`web.portal_login` y `web.portal_snapshot` se otorgan **únicamente a
`service_role`**. `anon` no puede llamarlas.

```
navegador → route handler de Next (servidor)
          → portal_login(codigo, clave)          [service_role]
          → si valida, Next firma su cookie JWT con CLIENT_SESSION_SECRET
          → en cada request posterior verifica esa cookie
          → recién ahí llama a portal_snapshot(lead_id)   [service_role]
```

`portal_snapshot` recibe el `lead_id` por parámetro: cualquiera con un uuid
leería el expediente ajeno. La cookie firmada del lado servidor es lo que ata
la sesión a un lead concreto, y por eso la clave de servicio nunca sale al
browser.

### Qué ve y qué no

Todo lo que el cliente ve pasa por un flag `is_client_visible` que arranca en
`false`. Un estado, una nota o un documento nuevo **no** aparece hasta que
alguien lo marque. Preferimos un portal que muestre de menos.

`vehicle_states.client_label` traduce la jerga interna: «En yarda Anai» o
«Esperando título ZAC» no le dicen nada al cliente y encima revelan con qué
proveedores trabaja la empresa. Ahí va «En camino al puerto».

Ese filtro está en el SQL de `portal_snapshot`, no es una convención que el
front tenga que respetar: una fase con `is_client_visible = true` pero sin
`client_label` cargado **no sale** ni como `fase` actual (queda `null`) ni
como hito de `linea_tiempo` (se filtra el join, nunca cae al `name`
interno) — así la UI de `/configuracion/flujos` nunca puede filtrar el
nombre interno de una fase aunque alguien prenda la casilla sin cargar la
etiqueta (`20260912100000_portal_snapshot_requires_client_label.sql`).

`20260912130000_vehicle_states_portal_config.sql` carga la configuración real
de las 24 fases de `vehicle_states` (hasta esa migración, las 24 tenían
`is_client_visible = false` y ningún `client_label`/`client_description`
cargado, así que el portal no mostraba nada). La migración resuelve por
`name`, nunca por `uuid`, y avisa con `RAISE NOTICE` si algún nombre no
matchea ninguna fila en vez de fallar — es la lección de
[`sql-parity`](#tests-de-sql-parity) aplicada a datos: el nombre interno es lo
único estable entre entornos, el `uuid` del seed no lo es.

`20260912140000_vehicle_states_portal_config_fix.sql` corrige dos filas de esa
carga inicial (no se edita la migración anterior, se corrige con una nueva,
mismo patrón por `name` + `RAISE NOTICE`). Quedan **12 visibles**, cada una
con su `client_label`/`client_description`: Subasta ganada → «Vehículo
confirmado», En patio/warehouse USA → «Preparando el envío», Embarcado
(naviera) → «En viaje», Arribado a puerto Chile → «Llegó a puerto», Chapería
finalizada / control de calidad → «Control de calidad», En tránsito terrestre
a Bolivia → «En camino a Bolivia», En nacionalización (aduana Bolivia) → «En
nacionalización», RUAT en trámite → «Placa en trámite», En patio → «Llegó a
nuestro patio», En proceso de entrega → «Coordinando la entrega», Entregado →
«Entregado», y **Alistamiento / preparación final** → «Alistamiento final».
Las otras **12 quedan ocultas** explícitamente (`false`/`NULL`/`NULL`, no por
omisión): En subasta, Pendiente de resultado, Grúa a patio USA, Subasta
perdida, En tránsito, En aduana, Liberado de aduana, En chapería (Chile),
Reservado, Pago parcial, Pago completo, Cancelado.

Dos correcciones sobre la carga inicial, y por qué:

- **«Alistamiento / preparación final» pasó de oculta a visible.** La carga
  inicial la clasificó como oculta por leer el nombre viejo de
  `01_base.sql` («En reparación / preparación») y tratarla como una fase que
  ya no correspondía mostrar. Pero `02_catalogos.sql` aclara que esa fase
  **no se jubiló**: se renombró justamente para no confundirla con la
  chapería de Chile, y sigue viva en `sort_order` 85 — es el alistamiento en
  Bolivia previo a la entrega, información que sí le sirve al cliente.
- **«En patio» cambió de «Listo en patio» a «Llegó a nuestro patio».** Con
  la etiqueta vieja, la línea de tiempo mostraba «Listo en patio» (orden 80)
  seguido de «Alistamiento final» (orden 85) — dos afirmaciones que se
  contradicen, porque «listo» y todavía en alistamiento no pueden ser
  ciertas a la vez. La nueva etiqueta describe la llegada, no un estado
  final, y deja «Alistamiento final» como el paso que sí cierra la secuencia.

En local ambas migraciones corren ANTES que los seeds (`supabase db reset`
aplica primero las migraciones), y `01_base.sql` hace `TRUNCATE` de
`vehicle_states` y las reinserta sin `is_client_visible`/`client_label`/
`client_description` — el backfill de las dos se perdía en cada reset y el
portal arrancaba sin ninguna fase visible. `02_catalogos.sql` (bloque 7)
espeja las dos migraciones, mismo caso que ya resuelve para
`is_logistics_phase` (bloque 6, arriba en el mismo archivo): resuelve por
`name`, es idempotente, y va después del `UPDATE` que renombra `...008` a
«Alistamiento / preparación final» — antes de ese renombre el `WHERE
vs.name = cfg.name` no encuentra esa fila y queda sin configurar, justo la
fase actual de la Ford F-150 de prueba (ver más abajo). MANTENERLOS
SINCRONIZADOS con esas dos migraciones.

`embarque` y `aduana` no tienen ningún flag de visibilidad — no hay una
casilla que marcar por embarque o por declaración — así que la única forma
de no filtrar datos internos es no seleccionarlos. `embarque` sale con
`estado`, `zarpe`, `eta` y `arribo`; se recortaron `referencia` (la del
embarque, no la del pago del cliente — esa sigue en `pagos`), `origen` y
`destino` (nombre de los puertos, vía `ports`). `aduana` sale con `dui`,
`aceptada` y `vence_impuesto`; se recortaron `canal` (de aforo) y `almacen`
(el depósito aduanero). Es el mismo criterio que ya aplicaba
`client_label` del lado de las fases: el nombre de con qué naviera, puerto
o almacén trabaja la empresa no es información del cliente
(`20260912160000_portal_snapshot_trims_embarque_aduana.sql`). Los dos `left
join public.ports` que alimentaban `origen`/`destino` se sacaron de esta
función por quedar sin uso — la tabla `ports` en sí sigue viva para
`/configuracion/puertos`, los filtros de logística/vehículos y las FKs de
`shipments`/`vehicles`, eso no cambió.

**De dónde sale el bloque `embarque`, desde el 2026-10-05** (H19 de
`docs/auditoria-coherencia.md`, `20261005210000_portal_embarque_from_transport.sql`).
Hasta ahí era el último embarque activo del vehículo en `shipments`, que quedó
congelada (`20261005140000`): el cliente veía para siempre las fechas del
momento del congelamiento, o no veía el bloque si su vehículo entró a un
embarque después. Ahora sale del transporte del vehículo y de una fase, con
**el mismo contrato** (`estado`, `zarpe`, `eta`, `arribo`; el sitio no cambió):

| Campo        | De dónde sale                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ¿Hay bloque? | El vehículo está en un embarque: `vehicle_transport.booking_reference` no vacía. Sacarlo del grupo (vaciar la referencia) saca el bloque, como antes `shipment_vehicles.removed_at`. |
| `zarpe`      | `vehicle_transport.departed_at`                                                                                                                                                      |
| `eta`        | `vehicle_transport.eta` (lo que se edita con «Editar transporte» del grupo llega al cliente)                                                                                         |
| `arribo`     | La **primera** entrada del vehículo a la fase de llegada para el cliente, en el día de Bolivia (`_vehicle_reached_state`, la regla de `flujos-por-origen.md` §3.3)                   |
| `estado`     | `arrived` con arribo; si no, `in_transit` con zarpe hasta hoy; si no, `planned`. `closed` ya no sale. El sitio no lo lee                                                             |

Las fechas pasan de `timestamptz` a `date` (`"2026-08-20"`): el sitio las
formatea con `timeZone: 'UTC'`, así que el texto es el mismo.

**La fase de llegada es una regla del flujo USA**, en `/configuracion/flujos` →
Ajustes del flujo → Reglas → «Llegada para el cliente» (`flow_settings.client_arrival_state_id`,
`set_flow_client_arrival`). Sin regla —o con su fase borrada o jubilada, que la
vacían solas— el portal nunca dice «Llegó a destino»: muestra salida y llegada
estimada; «Revisar» lo avisa si hay vehículos con referencia de embarque. Un
vehículo que **pasó** la fase sin entrar a ella, o que **terminó** en una fase
final sin pisarla, no muestra bloque: el contrato no puede decir «llegó» sin
fecha y la llegada estimada sola sería vieja; la fase y la línea de tiempo lo
cuentan. El portal no ganó ningún campo: lo fija
`test/sql-parity/portal-embarque.sql-parity.test.ts` sobre todo el seed.

Los documentos salen con nombre, tipo y fecha — **nunca** `url` ni
`storage_path`. Los buckets `vehicle-files` y `quote-files` son privados y el
archivo se sirve con `createSignedUrl()` desde el servidor, previa
verificación de la sesión.

Tampoco sale un documento con `status = 'rejected'`, aunque esté marcado
`is_client_visible`
(`20260912190000_portal_snapshot_hides_rejected_documents.sql`). Un rechazo
es control de calidad interno — el seed carga como `notes` «Rechazado: el
escaneo está cortado, falta el pie del documento», motivo que de todos modos
nunca sale (`notes` no se selecciona) — y el cliente no puede actuar sobre
eso: mostrarlo solo genera un llamado preguntando si hay un problema. Cuando
el asesor sube el reemplazo y lo aprueba, el documento aparece solo, sin que
nadie tenga que tocar `is_client_visible` de nuevo.

`is_client_visible` en `vehicle_documents` tampoco alcanza solo: nada limitaba
de qué TIPO podía ser el documento que se prendía, y entre los 15
`document_types` hay varios que son evidencia del costo de adquisición (ej.
«Factura de compra (subasta)», «Comprobante de retiro de subasta») — prender
esa casilla por error se lo mostraría al cliente. `document_types` tiene su
propia columna `is_client_visible_allowed` (default `false`); solo 4 tipos la
tienen en `true`: Título de propiedad, Evidencia fotográfica
post-reparación, RUAT y Checklist de alistamiento. El rechazo no es una
convención de la UI: un trigger BEFORE INSERT OR UPDATE en `vehicle_documents`
(`enforce_vehicle_document_client_visible` /
`trg_vehicle_documents_client_visible_guard`,
`20260912150000_document_types_client_visible_allowlist.sql`) bloquea
`is_client_visible = true` para cualquier otro tipo, así que vale también
contra un `PATCH` directo de PostgREST.

`05_logistica_ops.sql` y `04_crm.sql` dejan la Ford F-150
(`d0000000-0000-0000-0000-000000000060`, el vehículo del lead de prueba
`IPV-PRUEB`) con contenido fijo y reproducible tras `supabase db reset`: 3 de
sus 4 documentos de tipo permitido quedan `is_client_visible = true` (Título
de propiedad, Evidencia fotográfica post-reparación, RUAT) y 1 de sus 2
`vehicle_follow_ups` también. El 4º documento permitido, «Checklist de
alistamiento», queda a propósito sin marcar: es el caso negativo (documento
existente, de tipo permitido, no marcado → no aparece y su URL firmada nunca
se genera). La Chevrolet Silverado (`d0000000-...-005`) no tiene nada
marcado — es el contraste de un vehículo recién empezado, con el portal
mostrando las dos secciones vacías.

El `status` de esos 3 documentos visibles de la F-150 no queda librado a la
fórmula general del bloque 2 de `05_logistica_ops.sql`
(`1 + ((right(v.id,4)::int + sort_order) % 5)`, repartida entre `pending`/
`uploaded`/`approved`/`rejected`): sus `sort_order` (34, 44, 54) son los tres
congruentes módulo 5, así que la fórmula les da siempre el mismo resultado a
los tres — y con la semilla actual, `rejected`. Un `UPDATE` dirigido después
de ese carve-out (mismo archivo) fija Título de propiedad y Evidencia
fotográfica post-reparación en `approved` y RUAT en `pending`, sin tocar la
fórmula general (arrastra el resto del dato de prueba). Dos razones: variar
el estado entre los tres documentos, y que ninguno quede `rejected` — con
los tres rechazados, el filtro de arriba dejaría la sección de documentos de
`IPV-PRUEB` vacía.

`portal_snapshot` nunca trae `storage_path` (ver arriba), así que descargar
un documento necesita una segunda función: `web.portal_document_path(lead_id,
document_id)`, hermana de `portal_snapshot` y con el mismo otorgamiento —
únicamente `service_role`. Devuelve `storage_path` y el nombre del TIPO
(`document_types.name`), **nunca** `filename`: ese campo es texto libre que
eligió quien subió el archivo y puede nombrar proveedores (misma razón por la
que `embarque`/`aduana` salen recortados más arriba); el sitio arma el
nombre de la descarga con el tipo. Es una función de tabla (0 o 1 fila), no
un `jsonb` escalar, porque tiene que poder devolver **cero filas** cuando
falta cualquiera de las cuatro condiciones — documento no borrado,
`is_client_visible`, `document_types.is_client_visible_allowed`, y
pertenencia del vehículo al lead — todas unidas por `AND` en una sola query,
para que fallar por cualquier motivo sea indistinguible de fallar por otro
(mismo criterio de oráculo que ya aplica `portal_login` con código/clave
incorrectos: si «no existe» se pudiera distinguir de «no es tuyo», el `id`
de documento serviría para enumerar documentos ajenos).

La regla de pertenencia (`current_lead_id` o una fila activa de
`vehicle_leads`) es copia textual de la CTE `mis_vehiculos` de
`portal_snapshot` — a propósito no se extrajo a una función compartida (son
3 líneas, y unificarla hubiera obligado a tocar de nuevo `portal_snapshot`
solo para no repetirla). **Si esta regla cambia, hay que cambiar las dos
funciones juntas** — están en `20260912160000_portal_snapshot_trims_embarque_aduana.sql`
y `20260912170000_web_portal_document_path.sql` respectivamente. Verificado
a mano contra el lead de prueba `IPV-PRUEB`: los 3 documentos visibles
resuelven `storage_path`/tipo; el «Checklist de alistamiento» (existe, tipo
permitido, sin marcar) devuelve cero filas, igual que un documento de otro
lead o un `uuid` inventado.

### Seguridad de las credenciales

- Clave con bcrypt (`extensions.crypt` + `gen_salt('bf')`). Ni el dueño puede
  leerla, solo reemplazarla.
- Código `IPV-XXXXX` con alfabeto de 32 símbolos sin `I`, `O`, `0` ni `1`: se
  dicta por teléfono sin ambigüedad.
- Bloqueo de 15 minutos tras 5 intentos fallidos. Es lo que compensa que el
  espacio de códigos sea chico a propósito.
- Código inexistente, acceso revocado y clave incorrecta devuelven
  **exactamente lo mismo** (cero filas). Distinguirlos le confirmaría a un
  atacante qué códigos existen.
- `must_change_password` arranca en `true`: el asesor eligió esa clave y la
  dictó, así que la sabe una segunda persona.

### Seed local de los siete accesos (`08_web_publica.sql`, bloque 4)

`lead_portal_access.lead_id` referencia a `leads` con `ON DELETE CASCADE`, y
`01_base.sql` hace `TRUNCATE ... public.leads CASCADE` en cada
`supabase db reset` — así que cualquier acceso que se hubiera cargado a mano
desaparecía en cada reset y había que recrearlo, lo que hacía imposible dejar
escritos los cinco Playwright que exige
`../elimportador-web/.claude/rules/portal.md` sin un paso manual antes de
cada corrida. Por eso el seed siembra siete filas fijas: una por caso de esa
lista de tests, más una quinta para el caso que necesita la fase 4d, una
sexta pre-bloqueada para el test 2, y una séptima limpia para el test 3 (ver
las últimas filas de la tabla). En producción **no corre ningún seed**: los
accesos los otorga el dueño (o un admin, o el asesor del lead) desde el
botón de la ficha del lead (`LeadPortalAccessPanel` → `grantLeadPortalAccess`
→ `grant_lead_portal_access()`), nunca por SQL a mano.

| Lead                                                       | Código      | Clave                  | Estado                                                                                                         |
| ---------------------------------------------------------- | ----------- | ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `c0000000-...-0001` (Ford F-150, ver arriba)               | `IPV-PRUEB` | `clave-de-prueba-1234` | Habilitado, `must_change_password = false` — expediente **lleno**                                              |
| `c0000000-...-0047` (sin vehículos)                        | `IPV-2V3MQ` | `pppppppp`             | Habilitado, `must_change_password = false` — expediente **vacío**                                              |
| `c0000000-...-0010`                                        | `IPV-CAMB2` | `cambiame1`            | Habilitado, `must_change_password = true` — fuerza la pantalla de cambio de clave                              |
| `c0000000-...-0020`                                        | `IPV-REVK2` | `revocado1`            | **Revocado** (`is_enabled = false`, `revoked_at`/`revoked_by` cargados)                                        |
| `c0000000-...-0029` (Ximena Terceros, Jeep Grand Cherokee) | `IPV-HDN29` | `faseoculta1`          | Habilitado, `must_change_password = false` — fase **actual** no visible                                        |
| `c0000000-...-0015` (sin ningún otro rol en el seed)       | `IPV-BLQD2` | `bloqueada1`           | **Bloqueado desde el seed** — `failed_attempts = 5`, `locked_until` cien años al futuro                        |
| `c0000000-...-0034` (sin ningún otro rol en el seed)       | `IPV-TRABA` | `trabame1`             | Habilitado y limpio — reservado en exclusiva al test 3 (bloqueo por 5 intentos reales); no reusar en otro test |

El hash no es un literal pegado: el bloque calcula
`extensions.crypt(clave, extensions.gen_salt('bf'))` para cada fila al
sembrar, el mismo cálculo que hace `grant_lead_portal_access()` y que
`web.portal_login()` reproduce para comparar — la clave en texto plano sí
vive en el archivo (es un seed local, nunca corre en producción), el hash no.
Los siete códigos cumplen `lead_portal_access_code_format_chk`.

`IPV-HDN29` no agrega un caso de login: es habilitado, sin forzar cambio de
clave, igual que `IPV-PRUEB`/`IPV-2V3MQ`. Lo que prueba es el expediente que
devuelve una vez adentro. El Jeep Grand Cherokee del lead 29 está hoy en
«Reservado», una fase con `is_client_visible = false`
(`20260912130000_vehicle_states_portal_config.sql`), así que
`web.portal_snapshot` devuelve `fase: null` para ese vehículo mientras
`linea_tiempo` sigue trayendo los diez hitos previos que sí fueron visibles.
Sin este quinto caso, las primeras cuatro filas no permiten distinguir «el
vehículo nunca tuvo una fase visible» (no hay ninguna fila así entre los
otros cuatro leads) de «tiene historial visible, pero justo la fase de hoy
no se marcó» — que es el escenario real más común en producción, porque las
fases nuevas nacen sin `client_label` hasta que alguien las carga en
`/configuracion/flujos`.

El bloque es idempotente (`ON CONFLICT (lead_id) DO UPDATE`) y no asume que
los siete leads existen: si alguno falta o quedó borrado, hace
`RAISE NOTICE` y sigue con los demás en vez de abortar el resto del seed.

Verificado contra `supabase db reset` + `web.portal_login()` directo: las
tres claves válidas (`IPV-PRUEB`/`IPV-2V3MQ`/`IPV-HDN29`) entran y devuelven
`debe_cambiar_clave = false`; `IPV-CAMB2` entra con `debe_cambiar_clave =
true`; una clave incorrecta sobre `IPV-PRUEB`, el código `IPV-REVK2`
(revocado) y un código inventado devuelven los tres **cero filas**,
indistinguibles entre sí. `web.portal_snapshot()` sobre el lead de
`IPV-HDN29` devuelve `fase: null` con `linea_tiempo` de 10 elementos, tal
como se espera.

### Fixture de Storage para probar la descarga (`vehicle-files`)

Los siete accesos de arriba resuelven el login y el expediente, pero no la
descarga: `05_logistica_ops.sql` dijo desde el principio que sus
`storage_path` apuntan a objetos que no existen en el bucket (ver
«Documentos» más arriba), y eso bastaba mientras el portal solo tenía la
lectura. Ya no alcanza: los cinco Playwright que exige
`../elimportador-web/.claude/rules/portal.md` (fase 4d) necesitan que al
menos una descarga real llegue hasta el archivo, no solo hasta el `404`
esperado del resto de los casos.

`pnpm seed:storage` (`ip/scripts/seed-storage-fixtures.ts`) sube
`supabase/seed/fixtures/titulo-de-propiedad-f150.pdf` —un PDF de una página,
generado, sin datos de nadie, con texto identificable para poder afirmar en
un test que lo que se descargó es exactamente ese archivo— al bucket
`vehicle-files`, en el `storage_path` del documento «Título de propiedad» de
la Ford F-150 (`IPV-PRUEB`). El script no hardcodea el path completo: lo
resuelve consultando `vehicle_documents`/`document_types` por vehículo y
nombre de tipo, así que sigue siendo correcto si el UUID del tipo de
documento cambia. Sube con `x-upsert: true`, así que es idempotente, y hay
que correrlo **aparte y después** de cada `supabase db reset` —confirmado a
mano: el reset deja `storage.objects` en cero, igual que trunca las tablas—.
Ver `supabase/seed/README.md` para el paso a paso.

> **Retirado el 2026-10-07.** El seed pasó a reflejar la configuración de
> producción sin datos operativos: ya no hay Ford F-150 (`IPV-PRUEB`) a la que
> colgarle el PDF, y `pnpm seed:storage`, el script y el PDF de ejemplo se
> quitaron. Una prueba del portal que necesite una descarga real crea su
> vehículo, su documento y su objeto en su propio fixture.

«Checklist de alistamiento» **no** recibe objeto: sigue siendo el caso
negativo del test 5 de `portal.md` (documento existente, de tipo permitido,
`is_client_visible = false`), y `web.portal_document_path()` le sigue
devolviendo cero filas sin importar el bucket —verificado contra
`supabase db reset` + `pnpm seed:storage`: la fila de «Título de propiedad»
resuelve el mismo `storage_path` que quedó en el bucket, y la de «Checklist
de alistamiento» sigue en cero—.

---

## Precios: qué sale y qué no

El schema `web` corre como su dueño (`security_invoker = false`), así que la
cláusula `WHERE` de cada vista **es** la frontera de seguridad. No hay una
segunda red debajo. Por eso:

| Nunca sale de `public`                             | Por qué                      |
| -------------------------------------------------- | ---------------------------- |
| `catalog_vehicles.fob_usd`, `purchase_price_china` | costo de compra              |
| `office_vehicles.min_price_usd`                    | piso de negociación          |
| `office_vehicles.sold_price_usd`                   | margen realizado             |
| `office_vehicles.reserved_for_lead_id`             | dato de lead                 |
| `*.note`, `*.created_by`, `*.updated_by`           | notas internas y autoría     |
| `vehicles.vin` completo                            | se enmascara: `JTM·····8A31` |

Lo que sí se publica es `public_price_usd`, una columna que **escribe un
humano**. No se calcula sola. Desde el 2026-09-17 la escribe el tab «Vitrina»
de la ficha de China; en USA la columna sigue sin pantalla (todo el inventario
USA sale con «Consultar precio»), y en Oficina no existe: ahí el precio
público **es** `price_usd`.

### Pendiente conocido: precio automático

`quote_formula_versions` (migración `20260827000000`) ya tiene el motor de
fórmulas versionadas. Una fase 2 puede exponer un
`web.estimar_precio(vehiculo_id)` que corra la fórmula vigente sobre un precio
de martillo estimado y llene `public_price_usd`. **No está hecho**, y el
riesgo de hacerlo mal es publicar el margen; conviene que lo diseñe quien
conoce la fórmula.

**Ese diseño existe desde el 2026-09-17: `docs/precio-publico.md`** (sigue sin
implementarse). Descarta la forma que propone el párrafo de arriba —una función
en la base— porque `pg_get_functiondef()`/`pg_get_viewdef()` no piden permisos
y `anon` puede leer el cuerpo: la aritmética adentro de un objeto de `web`
publica la fórmula. El precio se calcula en `src/` con los motores reales y se
materializa con un sello que la vista compara. Ver también `docs/DECISIONES.md`
(2026-09-17).

El prerrequisito que ese documento marcaba como más urgente que el precio
—poder publicar un vehículo desde el CRM— **sí está hecho** desde el
2026-09-17: ver el paso «2 bis» de arriba. La revalidación del sitio también
(`20260917110000_web_revalidate_vehiculos.sql`): publicar un vehículo o marcar
una fase como vitrina dispara el webhook con la etiqueta `catalogo`, así que
el sitio no sigue sirviendo su caché anterior.

`20261009120000_web_revalidate_profiles.sql` suma `profiles`: publicar o
despublicar a un asesor, o cambiarle la foto, el cargo o el WhatsApp público,
dispara el webhook con las etiquetas `asesores` y `guias` (la firma de autor
de las guías sale de `profiles`). El trigger `trg_profiles_revalidate` es
`UPDATE OF` las columnas que leen `web.asesores` y `web.guias` (con las de sus
filtros): un UPDATE de cualquier otra no dispara nada.

---

## Ficha técnica de China en `web.vehiculos_china`

`20260901050000_catalog_ficha_tecnica.sql` agregó `brand`, `displacement_cc`,
`drivetrain`, `transmission`, `body_style` y `mileage_km` a `catalog_vehicles`
pero dejó anotado como follow-up que la vista pública seguía devolviendo
`NULL` fijo en esos campos. `20260901070000_web_vehiculos_china_specs.sql`
cierra ese follow-up sin cambiar el nombre/orden/tipo de ninguna columna de
`web.vehiculos_china` — por eso no hizo falta recrear `web.vehiculos` (la
vista unión), que solo hace `SELECT * FROM web.vehiculos_china` sin lógica
propia.

**Label en español, no la clave del enum.** El sitio público es otro
repositorio: no puede mantener su propia copia del mapa de labels de estos
enums. Como Postgres no puede importar TypeScript, la migración agrega tres
funciones en `public` que traducen a mano lo que ya vive en
`src/features/cotizaciones/china/lib/catalog-vehicle-options.ts`:

| Función                             | Enum                 | Ejemplo                    |
| ----------------------------------- | -------------------- | -------------------------- |
| `public.transmission_type_label()`  | `transmission_type`  | `automatic` → `Automática` |
| `public.catalog_drivetrain_label()` | `catalog_drivetrain` | `awd` → `AWD`              |
| `public.catalog_body_style_label()` | `catalog_body_style` | `camion` → `Camión`        |

Son dos copias del mismo mapa (una en TS, una en SQL) que hay que mantener
sincronizadas a mano — no hay forma de compartir código entre ambos lados.
Cada función tiene un `ELSE p_value::text`: si se agrega un valor de enum
nuevo y alguien olvida actualizar el `CASE`, la fila sale con la clave cruda
en vez de romperse o volver `NULL`.

**Qué cambió en cada columna:**

- `km` — solo si `condicion = 'used'`, igual que el drawer
  (`china-quick-drawer/resumen-tab.tsx`) y el formulario
  (`catalog-vehicle-draft.ts`). Un vehículo nuevo con `mileage_km` cargado
  (dato viejo de cuando era usado) sale con `km = NULL`.
- `motor` — litros, no cc: `round(displacement_cc / 1000, 1) || 'L'` (ej.
  `2755` cc → `"2.8L"`). `NULL` si `displacement_cc` es `NULL` (eléctricos y
  filas sin dato).
- `titulo` — antes `COALESCE(model, description)`, sin marca. Ahora arma
  marca + modelo sin duplicar la marca cuando el modelo ya la trae (ej.
  `brand = "Toyota"`, `model = "Toyota Hilux"` → `"Toyota Hilux"`, no
  `"Toyota Toyota Hilux"`), con el mismo fallback a `description` que antes
  si no hay ni marca ni modelo.
- `tipo` — repite el label de `carroceria` (mismo `body_style`) a propósito:
  `catalog_vehicles` no tiene una columna de tipo de vehículo separada de la
  carrocería, a diferencia de `vehicles.vehicle_type` en USA (texto libre
  scrapeado de la subasta, no existe para China).
- `color`, `cilindros` — se quedan `NULL`: no hay columna de origen en
  `catalog_vehicles` para ninguno de los dos, no se inventan.
- `combustible`, `condicion` — **siguen** devolviendo la clave cruda del enum
  (`gasoline`, `used`), no un label. Es el mismo gap que ya tiene hoy
  `web.vehiculos_oficina` para sus propios campos de enum; no se tocó en esta
  migración porque no eran parte de lo pedido (no estaban en `NULL`).

---

## Consentimiento de testimonios

`web.testimonios` corre con `GRANT SELECT` a `anon` (ver
[Precios: qué sale y qué no](#precios-qué-sale-y-qué-no) sobre
`security_invoker = false`: el `WHERE` de la vista es la frontera de
seguridad, no hay RLS por debajo) y expone nombre, ciudad y foto de clientes
reales. Hasta `20260911110000_web_testimonios_consentimiento.sql` no existía
ningún registro guardado de que esas personas hubieran autorizado la
publicación — el permiso real era verbal o por WhatsApp, que vale como
consentimiento pero no como prueba.

Tres columnas nuevas y **nullable** en `public.web_testimonials`:

| Columna            | Qué guarda                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `consent_given_by` | nombre de quien autorizó (copia fija, no sigue a `client_name` si se edita después)          |
| `consent_given_at` | cuándo se obtuvo el permiso                                                                  |
| `consent_channel`  | medio (`whatsapp` / `llamada` / `presencial` / `email` / `formulario` / `otro`, con `CHECK`) |

`web.testimonios` ahora exige las tres, además de `is_published`, en su
`WHERE` — misma forma de siempre
(`cliente/ciudad/texto/vehiculo/foto/orden`), ningún cambio de contrato para
`elimportador-web`. Son `nullable` a propósito, no `NOT NULL`: la fila puede
existir como borrador sin permiso todavía, y es la vista —no una constraint
de tabla— quien decide que no sale a internet mientras falte. Mismo criterio
que `is_client_visible` en el portal del cliente: preferible mostrar de
menos.

**Consecuencia esperada e inmediata**: como ningún testimonio existente tiene
estas columnas cargadas, `web.testimonios` pasa a devolver **cero filas**
hasta que alguien cargue el consentimiento de al menos una — a mano por SQL,
o desde `/configuracion/sitio-web/testimonios` (ver
[Editor de `web_testimonials` en el CRM](#editor-de-web_testimonials-en-el-crm)
más abajo).

### Alcance del consentimiento y retiro (`20260911190000`)

Las tres columnas de arriba prueban que el cliente autorizó **algo**, no
**qué**: P-19 de `elimportador-web/docs/LEGALES-BRIEF.md` ("¿cubre foto,
nombre y ciudad?, ¿se puede retirar?") seguía abierta y se resuelve por
testimonio, no en general — un cliente puede autorizar el texto y no la
foto. `20260911190000_web_testimonios_alcance_y_bucket.sql` agrega el
alcance y el retiro:

| Columna                 | Tipo        | Default | Qué guarda                                       |
| ----------------------- | ----------- | ------- | ------------------------------------------------ |
| `consent_scope_city`    | boolean     | `false` | autorizó publicar `city`                         |
| `consent_scope_photo`   | boolean     | `false` | autorizó publicar `photo_url`                    |
| `consent_scope_vehicle` | boolean     | `false` | autorizó publicar `vehicle_label`                |
| `consent_withdrawn_at`  | timestamptz | `NULL`  | cuándo retiró el permiso; `NULL` = sigue vigente |

`client_name` y `quote` quedan **sin** casilla a propósito: el nombre se
publica tal cual se carga (si el cliente autorizó solo iniciales, se cargan
iniciales en esa misma columna, no hay un segundo campo "nombre público");
sin texto no hay testimonio que mostrar. Las tres casillas de alcance son
`NOT NULL DEFAULT false` (a diferencia de `consent_given_by/at/channel`,
nullable): acá no hace falta un tercer estado "no se sabe" — si nadie cargó
el alcance todavía, lo correcto es no publicar ese dato, y `DEFAULT false`
alcanza también a las filas que ya existían (`ADD COLUMN ... DEFAULT`
backfillea solo). Retirar el consentimiento (`consent_withdrawn_at`) no
borra `consent_given_by`/`consent_given_at`/`consent_channel`: queda
registrado quién y cuándo autorizó originalmente, y aparte, si y cuándo lo
retiró — es evidencia acumulativa, no un campo que se pisa.

`web.testimonios` mantiene las mismas 6 columnas y el mismo orden de
siempre (`cliente/ciudad/texto/vehiculo/foto/orden`): lo que cambia es que
`ciudad`/`vehiculo`/`foto` salen `NULL` si su casilla está apagada (`CASE
WHEN consent_scope_x THEN x ELSE NULL END`, no un `WHERE` — la fila sigue
publicándose, solo que sin ese dato), y que `consent_withdrawn_at IS NULL`
se suma a las condiciones del `WHERE` que ya exigía `is_published` y las
tres columnas de consentimiento. `CREATE OR REPLACE VIEW` con la misma
lista de columnas conserva los grants existentes; se restata el `GRANT
SELECT` a `anon`/`authenticated`/`service_role` de todas formas, por el
régimen de grants explícitos del schema `web`.

**Bucket `web-testimonials`, sin lectura pública.** Mismo formato que
`web-articles` (bucket público a nivel de storage, 5 MB, solo
`webp/jpeg/png`), pero **sin** su policy `select ... to public`: son caras
de clientes reales, no material de catálogo, y no tienen que poder
listarse. La única policy de lectura es `select ... to authenticated using
(get_my_role() = admin/owner)`. Verificado en local con los tres roles
reales (`supabase-js`, no `service_role`): la URL pública de un objeto
conocido (`/storage/v1/object/public/web-testimonials/<path>`) sigue
sirviendo la imagen a un cliente **sin sesión** (`200`, bytes correctos) —
el flag `public` del bucket habilita esa ruta de descarga puntual
independientemente de las policies de `storage.objects` — pero `list()`
del bucket devuelve **cero objetos** tanto para `anon` como para un asesor
autenticado sin rol admin/owner; solo admin/owner lista. Insert/update/
delete siguen bloqueados para ambos con "new row violates row-level
security policy", igual que en `web-articles`.

No se agrega el trigger de revalidación para `web_testimonials`: el sitio
no tiene etiqueta `testimonios` en
`elimportador-web/src/app/api/revalidar/esquemas/entrada.ts` (ver
[Aviso de revalidación al sitio público](#aviso-de-revalidación-al-sitio-público)
más abajo) — agregarla sin que exista del otro lado daría `400` sin
revalidar nada.

---

## Aviso de revalidación al sitio público

Hasta `20260911163000_web_revalidate_webhook.sql` nadie llamaba a
`POST /api/revalidar` del sitio: el perfil de caché más largo (`ajustes`,
sobre `web_settings`) tarda hasta 30 días en reflejar un cambio si nadie lo
purga a mano.

**Qué tabla avisa qué etiqueta**, con triggers por **sentencia** (no por
fila) `AFTER INSERT OR UPDATE OR DELETE`:

| Tabla          | Etiquetas que dispara                                                |
| -------------- | -------------------------------------------------------------------- |
| `web_settings` | `ajustes`, `catalogo` (los `show_*` filtran las vistas de vehículos) |
| `web_faqs`     | `preguntas`                                                          |
| `web_articles` | `guias`                                                              |

`web_testimonials` queda afuera a propósito: el sitio todavía no tiene
etiqueta para testimonios en
`elimportador-web/src/app/api/revalidar/esquemas/entrada.ts` — agregar una
acá sin que exista del otro lado daría `400` y no revalidaría nada.
`vehicles` y `profiles` también quedan afuera: su caché en el sitio
(`catalogo`, `asesores`) vence sola cada hora, y el scraper escribe
vehículos todo el día — un trigger por fila ahí saturaría el webhook sin
necesidad.

**Mismo patrón que `notify_push_webhook`** (`20260907123007`: lee un
secreto de `vault.decrypted_secrets`, llama `net.http_post`), con dos
diferencias deliberadas:

1. **La URL también sale de `vault`**, no del código. `notify_push_webhook`
   la tiene hardcodeada porque el backend de push es siempre el mismo; acá
   no — el sitio todavía no está desplegado y local/producción van a
   apuntar a hosts distintos. Sin los dos secretos (`web_revalidate_url`,
   `web_revalidate_secret`) el trigger no hace nada: ni error, ni request.
2. **Sí tiene `EXCEPTION WHEN OTHERS`.** `notify_push_webhook` no lo tiene,
   y por eso un fallo suyo aborta la transacción que lo disparó (`INSERT`
   en `notifications`) — documentado en `docs/rbac/README.md`. Acá sería
   inaceptable: nadie debería perder un `UPDATE` de `web_settings` porque
   el sitio esté caído o falte cargar un secreto.

`public.notify_web_content_revalidate()` arma `{"etiquetas": [...]}` y lo
manda con cabecera `x-secreto` — el contrato exacto que exige el route
handler del sitio. Ningún secreto ni URL vive en la migración ni en el
seed: se cargan a mano por entorno (ver
[paso 6 más arriba](#6-cargar-los-dos-secretos-de-revalidación--recién-después-de-desplegar-el-sitio)
para producción). Detalle de la decisión en `docs/DECISIONES.md`
(2026-09-11, "Aviso de revalidación al sitio público").

---

## FAQs despublicadas hasta revisión

`web_faqs` se sembró (`20260907130000_restore_seed_data_lost_in_squash.sql`,
antes `20260901030000`) con `is_published DEFAULT true`, así que sus diez
filas quedaron visibles en `web.faqs` sin que nadie las revisara contra lo
que el sitio puede sostener hoy. Varias afirman cosas que
`elimportador-web/docs/LEGALES-BRIEF.md` todavía tiene como pregunta
`[bloqueante]` sin responder, o que el propio sitio ya retiró de su copy:

| Fila(s) | Afirma                                                                       | Lo bloquea                                                                                                                                  |
| ------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 7, 8 | Portal del cliente disponible hoy                                            | Fase 4, sin construir (§3.4/P-15 de LEGALES-BRIEF.md); la home ya retiró esa promesa de su copy                                             |
| 6       | Garantía de fábrica (vehículos de China)                                     | P-11 — sigue sin decidir si hay garantía alguna                                                                                             |
| 9       | «La garantía de participación no se pierde»                                  | P-04 — sigue sin responder si se devuelve el 100 % al perder la subasta                                                                     |
| 1       | «Entre 8 y 12 semanas»                                                       | P-01 (bloqueante) — no coincide con el plazo publicado en la home («45 a 70 días»), y ninguno de los dos tiene hito definido                |
| 2       | «Cotización cerrada con todo incluido»                                       | P-08/P-09 (bloqueantes) y P-10 — todavía no hay lista cerrada de qué incluye/excluye ni si puede subir                                      |
| 3       | «Buena parte del parque... entra así y queda impecable después de chapería»  | Sin P todavía; va al brief del sitio — ninguna cifra ni evidencia del repositorio respalda ese resultado general                            |
| 4       | «No hay un número escondido al final»                                        | Sin P todavía; va al brief del sitio — garantía de transparencia que nada en el repositorio compromete ni audita                            |
| 5       | «Verificamos que el vehículo... sea importable. Es lo primero que revisamos» | Sin P todavía; va al brief del sitio — roza P-03/P-35 (qué paga el cliente antes del remate); el orden de verificación no está definido acá |
| 10      | «Coordinamos la entrega en el departamento que le quede cómodo»              | Sin P todavía; va al brief del sitio — no hay cobertura geográfica ni logística de entrega definida en el repositorio                       |

El criterio no es "choca con una P bloqueante" — es que lo que el
repositorio no respalda no está validado, tenga o no una pregunta numerada
detrás. Detalle completo, con la cita textual de cada fila, en
`docs/DECISIONES.md` (2026-09-11, "web_faqs despublicada hasta revisión").

`20260911171500_web_faqs_despublicar_y_fix_comentario_revalidate.sql`
despublica **toda** fila existente de `web_faqs` (no solo estas diez: no se
sabe si producción tiene otras) y cambia el `DEFAULT` de `is_published` a
`false`, igual que ya tiene `web_articles` — mismo criterio que
`is_client_visible` en el portal del cliente: preferible publicar de menos.
Ningún texto se edita ni se borra; corregir cada respuesta sigue siendo
tarea del dueño, aparte. Ahora hay pantalla en el CRM para eso
(`/configuracion/sitio-web/preguntas`, ver ítem 7 de
["Lo que hay que construir en el CRM"](#lo-que-hay-que-construir-en-el-crm)),
pero ninguna de las diez filas de esta tabla se editó, publicó ni borró
desde ahí al construirla. **Ninguna de las diez queda republicada sin que
el dueño la revise, esté marcada acá arriba o no.**

La misma migración corrige, en un bloque aparte, un `COMMENT ON FUNCTION`
desactualizado de `notify_web_content_revalidate()`: decía que la función
arma la URL concatenando `<vault.web_revalidate_url>/api/revalidar`, pero
el código siempre usó `v_url` tal cual sale de `vault`, sin agregarle
ningún sufijo — que es, además, lo que ya pedía el
[paso 6](#6-cargar-los-dos-secretos-de-revalidación--recién-después-de-desplegar-el-sitio)
de más arriba ("con el path completo"). Sin cambio de comportamiento, solo
el comentario quedaba mal.

---

## Portada de guías (`web-articles`) y autor no público en `web.guias`

`public.web_articles.cover_url` existe desde el schema original pero, hasta
`20260911180000_web_articles_cover_storage.sql`, ningún código la
escribía: la pantalla `/configuracion/sitio-web/guias` la dejó fuera a
propósito (`docs/DECISIONES.md`, 2026-09-11, "Pantalla de administración de
`web_articles`..."). Esta migración habilita el storage para que esa
pantalla pueda subir, reemplazar y quitar la portada, en un bloque aparte.

**Bucket `web-articles`** — público, 5 MB, solo `webp/jpeg/png` (sin HEIC:
se sirve directo en `<img>`/`next/image`, no es evidencia). Bucket propio y
no `catalog`/`office`: los objetos se nombran por hash de contenido
(`uploadImageByHash`, dedupe), así que compartir bucket con otro catálogo
borraría una portada en uso apenas ese otro catálogo corriera su limpieza
de huérfanos. Nombrado como la tabla dueña, igual que `office` ↔
`office_vehicles`. Cuatro policies sobre `storage.objects`, mismo patrón
que las de `bucket_id = 'office'`: lectura pública sin chequeo de rol,
escritura (`insert`/`update`/`delete`) solo para `admin`/`owner` vía
`public.get_my_role()`. La subida/reemplazo/borrado sigue las cuatro capas
contra huérfanos del `CLAUDE.md` raíz (commit diferido en el cliente,
rollback si la fila falla tras subir, refcount al reemplazar/quitar,
cascada al borrar la guía) — implementadas en
`src/features/configuracion/actions/web-articles-actions.ts`
(`cleanupOrphanWebArticleCoverObjects`).

**`web.guias`: el join del autor ahora exige `is_public_profile`.** Antes,
el `LEFT JOIN` a `profiles` no filtraba esa columna (a diferencia de
`web.asesores`), y la restricción de que el autor de una guía sea un perfil
público vivía solo del lado del CRM (`resolveAuthorId`). Con `web.guias`
otorgada a `anon`, cualquier `author_id` que llegara a la fila por fuera de
esa pantalla —o un perfil que deja de ser público después de habérselo
asignado a una guía ya publicada— seguía exponiendo nombre y foto. Ahora la
condición vive en el join (`p.id = a.author_id and p.is_public_profile`),
no en un `WHERE`: la guía se sigue publicando, solo que `autor`/
`autor_avatar`/`autor_handle` salen `NULL` en vez de desaparecer la fila.
Mismas columnas, mismo orden, mismos tipos que antes — el contrato del
sitio no cambia. Ver `docs/DECISIONES.md` (2026-09-11).

### El contrato de `web.guias` cambió el 2026-09-15: `cuerpo` → `cuerpo_html`, más `categoria`/`categoria_etiqueta`

A diferencia del cambio de arriba, este sí toca el contrato — a propósito,
para que el `pnpm gen:types --schema web` de `../elimportador-web` rompa en
tiempo de compilación hasta que se actualice el lado que consume la
columna, en vez de fallar en silencio en producción:

| Columna                      | Antes                                                                                                             | Ahora                                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cuerpo` → `cuerpo_html`     | Markdown (`body_md`), el sitio lo renderizaba con `micromark`                                                     | HTML ya sanitizado (`body_html`); el sitio lo imprime tal cual, **no** lo vuelve a renderizar (sí lo vuelve a sanitizar, ver `docs/DECISIONES.md`) |
| `categoria` (nueva)          | —                                                                                                                 | slug del catálogo `web_article_categories` (`c.slug`). El sitio hoy no filtra por categoría; viaja para cuando la biblioteca lo haga               |
| `categoria_etiqueta` (nueva) | `categoria` era directamente el texto capitalizado a mano en `../elimportador-web/src/entities/guia/categoria.ts` | `c.label` del catálogo — lo único que el sitio muestra hoy                                                                                         |

`category_id` es `NOT NULL` con FK al catálogo, así que el `JOIN` (no
`LEFT JOIN`) nunca puede perder una guía por esta columna — a diferencia del
autor, que sí puede salir `NULL` (párrafo de arriba). El catálogo
(`web_article_categories`) se administra sin SQL desde
`/configuracion/sitio-web/guias/categorias` — ver el punto 9 de
["Lo que hay que construir en el CRM"](#lo-que-hay-que-construir-en-el-crm)
más arriba. Detalle completo del porqué de cada decisión en
`docs/DECISIONES.md` (2026-09-15, "Cuerpo de las guías: HTML sanitizado en
origen…" y "Pantalla de administración de `web_article_categories`…").

---

## Verificación

Las migraciones se probaron con este procedimiento, reproducible:

```bash
# 1. Base limpia con el schema real completo
supabase db reset

# 2. Semilla de 4 asesores publicados con whatsapp
# 3. Cuatro visitantes distintos → cuatro asesores distintos
select ref, asesor_nombre from web.solicitar_asesor('visitanteAAAAAAAAAAA1');
-- ... repetir con ...2, ...3, ...4

# 4. El mismo visitante vuelve → mismo asesor
# 5. Cupo lleno → cae en el menos cargado, nunca devuelve vacío
# 6. Contacto directo por handle → esa persona, sin vencimiento,
#    y sin mover assigned_total
# 7. Vencer y reasignar → nunca vuelve al mismo de la cadena
update public.web_contact_requests set expires_at = now() - interval '1 minute'
 where visitor_token = 'visitanteAAAAAAAAAAA1' and status = 'assigned';
select public.web_expire_stale_requests(10);

# 8. Confirmación manual y por follow_up
# 9. Nadie disponible → respaldo + fila 'unassigned'
# 10. Token de visitante deforme → excepción
```

Resultados obtenidos en la corrida de referencia: los 10 casos pasan; el
portal no filtra ninguna nota interna ni la jerga de `vehicle_states.name`.

### Retención y anonimización (`20260911100000`)

Mismo procedimiento — `supabase db reset`, después fechas forzadas por SQL,
sin fixtures permanentes en el seed:

```sql
-- Jobs versionados y activos desde el día uno
select jobname, schedule, active from cron.job where jobname like 'web-%';

-- Caso 1: vieja + vinculada a un lead → sobrevive ENTERA
insert into public.web_contact_requests
  (ref_code, visitor_token, advisor_id, status, source, lead_id,
   created_at, assigned_at, contacted_at, contacted_by, contact_signal)
values
  ('WEBTEST01', 'visitanteViejaVinculada1', <advisor_id>, 'contacted', 'boton_general', <lead_id>,
   now() - interval '13 months', now() - interval '13 months',
   now() - interval '13 months', <advisor_id>, 'manual');

-- Caso 2: vieja + nunca vinculada → queda anonimizada
insert into public.web_contact_requests
  (ref_code, visitor_token, advisor_id, status, source, created_at, assigned_at)
values
  ('WEBTEST02', 'visitanteViejaSinLead0001', <advisor_id>, 'expired', 'boton_general',
   now() - interval '13 months', now() - interval '13 months');

-- Caso 3: reciente → no se toca
insert into public.web_contact_requests
  (ref_code, visitor_token, advisor_id, status, source, created_at, assigned_at)
values
  ('WEBTEST03', 'visitanteReciente00000001', <advisor_id>, 'assigned', 'boton_general', now(), now());

select public.web_anonymize_stale_contact_requests();  -- 1

select ref_code, visitor_token, lead_id from public.web_contact_requests
 where ref_code in ('WEBTEST01','WEBTEST02','WEBTEST03') order by ref_code;
-- WEBTEST01 → token original intacto, lead_id intacto
-- WEBTEST02 → 'anonimizado_retencion_12m'
-- WEBTEST03 → token original intacto

-- web_events: una vieja se borra, una reciente sobrevive
insert into public.web_events (visitor_token, event, path, created_at)
values ('visitanteViejo00000000e', 'page_view', '/', now() - interval '13 months'),
       ('visitanteReciente0000e1', 'page_view', '/', now());

select public.web_purge_old_events();  -- 1
select visitor_token from public.web_events where visitor_token like 'visitante%e' or visitor_token like 'visitante%e1';
-- solo queda la reciente
```

Corrida de referencia (2026-09-11): los tres casos de retención dan el
resultado esperado, y `web_purge_old_events()` borra solo la fila de +12
meses.

### Consentimiento de testimonios (`20260911110000`)

```sql
insert into public.web_testimonials (client_name, quote, is_published)
values ('Cliente Sin Consentimiento', 'Excelente servicio', true);
select count(*) from web.testimonios where cliente = 'Cliente Sin Consentimiento';
-- 0: sin consentimiento no se publica, aunque is_published = true

update public.web_testimonials
   set consent_given_by = 'Cliente Sin Consentimiento',
       consent_given_at = now(),
       consent_channel = 'whatsapp'
 where client_name = 'Cliente Sin Consentimiento';
select * from web.testimonios where cliente = 'Cliente Sin Consentimiento';
-- 1 fila, mismas 6 columnas de siempre

update public.web_testimonials set is_published = false
 where client_name = 'Cliente Sin Consentimiento';
select count(*) from web.testimonios where cliente = 'Cliente Sin Consentimiento';
-- 0: is_published sigue mandando además del consentimiento

insert into public.web_testimonials (client_name, quote, is_published, consent_given_by, consent_given_at, consent_channel)
values ('Canal Invalido', 'x', true, 'Canal Invalido', now(), 'telepatia');
-- ERROR: viola web_testimonials_consent_channel_chk (esperado)
```

Corrida de referencia (2026-09-11): los cuatro casos dan el resultado
esperado.

### Alcance del consentimiento y bucket de testimonios (`20260911190000`)

```sql
-- 1. Alcance apagado (consentimiento completo, casillas en false)
insert into public.web_testimonials
  (client_name, city, quote, vehicle_label, photo_url, is_published,
   consent_given_by, consent_given_at, consent_channel)
values
  ('Caso Alcance Apagado', 'La Paz', 'Excelente servicio', 'Toyota Hilux 2020',
   'https://x/foto.webp', true, 'Caso Alcance Apagado', now(), 'whatsapp');
select cliente, ciudad, texto, vehiculo, foto from web.testimonios
 where cliente = 'Caso Alcance Apagado';
-- 1 fila: ciudad/vehiculo/foto en NULL, texto y cliente sí salen

-- 2. Alcance prendido (mismo cliente, las 3 casillas en true)
update public.web_testimonials
   set consent_scope_city = true, consent_scope_photo = true, consent_scope_vehicle = true
 where client_name = 'Caso Alcance Apagado';
select cliente, ciudad, texto, vehiculo, foto from web.testimonios
 where cliente = 'Caso Alcance Apagado';
-- 1 fila: ahora las 6 columnas vienen cargadas

-- 3. Consentimiento retirado
update public.web_testimonials set consent_withdrawn_at = now()
 where client_name = 'Caso Alcance Apagado';
select count(*) from web.testimonios where cliente = 'Caso Alcance Apagado';
-- 0: ninguna fila con consent_withdrawn_at cargado se publica

delete from public.web_testimonials where client_name = 'Caso Alcance Apagado';
```

Storage, con los tres roles reales (`supabase-js`, no `service_role`):

```
admin@importadora.bo sube a 'web-testimonials'          → OK
admin lista el bucket                                    → OK (ve el objeto)
fetch anónimo de la URL pública de ese objeto             → 200, bytes correctos
anon lista el bucket                                      → 0 objetos (no error, vacío)
asesor1@importadora.bo (no admin/owner) lista el bucket   → 0 objetos
asesor1@importadora.bo sube                                → bloqueado (RLS)
anon sube                                                  → bloqueado (RLS)
```

`select count(*) from public.web_testimonials` y `select count(*) from
storage.objects where bucket_id = 'web-testimonials'` volvieron a dar `0`
al terminar. Corrida de referencia (2026-09-11): los tres casos de
`web.testimonios` y las siete verificaciones de storage dan el resultado
esperado.

### Aviso de revalidación al sitio público (`20260911163000`)

Los dos secretos se cargan solo en la base **local** (nunca en migración ni
seed), con el `REVALIDATE_SECRET` real de
`../elimportador-web/.env.local`:

```sql
select vault.create_secret(
  'http://127.0.0.1:3001/api/revalidar', 'web_revalidate_url', 'dev local'
);
select vault.create_secret(
  '<REVALIDATE_SECRET de elimportador-web/.env.local>',
  'web_revalidate_secret', 'dev local'
);
```

El contenedor de la base no llega al `3001` del host (es `127.0.0.1` visto
desde **adentro** del contenedor, no el host) — comportamiento esperado, no
se tocó la red de Docker ni la config de Supabase local para "arreglarlo".
La prueba entonces se hizo en dos partes:

```sql
-- 1. La escritura dispara el intento y NO se aborta
update public.web_settings set site_name = site_name where id = 1;
select id, status_code, timed_out, error_msg
  from net._http_response order by id desc limit 1;
-- "Couldn't connect to server" — intentó salir, no hay 30 días de caché
-- ciega: el UPDATE de web_settings se aplicó igual.

-- 2. Antes de que pg_net lo desencole, se ve la request tal cual salió
begin;
select net.http_post(
  (select decrypted_secret from vault.decrypted_secrets where name = 'web_revalidate_url'),
  jsonb_build_object('etiquetas', '["ajustes","catalogo"]'::jsonb),
  '{}'::jsonb,
  jsonb_build_object('Content-type', 'application/json',
                      'x-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'web_revalidate_secret')),
  5000
) as request_id \gset
select url, headers, convert_from(body, 'utf8') as body_text
  from net.http_request_queue where id = :request_id;
commit;
-- url:  http://127.0.0.1:3001/api/revalidar
-- headers: {"x-secreto": "<el REVALIDATE_SECRET real>", "Content-type": "application/json"}
-- body: {"etiquetas": ["ajustes", "catalogo"]}
```

`insert`/`update`/`delete` de prueba en `web_faqs` y `web_articles`
dispararon cada uno su etiqueta (`preguntas`, `guias`); `insert`/`delete` de
prueba en `web_testimonials` **no** agregó ninguna fila a
`net._http_response` — confirma que esa tabla, a propósito, no tiene
trigger. Corrida de referencia (2026-09-11): los tres casos dan el
resultado esperado; ninguna fila de prueba quedó en la base.

### FAQs despublicadas hasta revisión (`20260911171500`)

```sql
select count(*) filter (where is_published) as publicadas, count(*) as total
  from public.web_faqs;
-- 0 publicadas, 10 total: ninguna fila sobrevive publicada

select count(*) from web.faqs;
-- 0: la vista pública no devuelve ninguna FAQ

select column_default from information_schema.columns
 where table_schema = 'public' and table_name = 'web_faqs'
   and column_name = 'is_published';
-- false: el default ya no vuelve a publicar una fila nueva sin querer

select d.description from pg_proc p
  join pg_description d on d.objoid = p.oid
 where p.proname = 'notify_web_content_revalidate';
-- el comment ya no dice que concatena "/api/revalidar"
```

Se revisaron además los nueve archivos de `supabase/seed/` (`grep -rn
"web_faqs\|is_published" supabase/seed/*.sql`, cero resultados): ninguno
vuelve a publicar una FAQ, así que no hizo falta un `supabase db reset`
para confirmar el resultado. Corrida de referencia (2026-09-11): los cuatro
casos dan el resultado esperado.

### Portada de guías y autor no público en `web.guias` (`20260911180000`)

Storage, con los tres roles reales (vía `supabase-js`, no `service_role`):

```
admin@importadora.bo sube a 'web-articles'         → OK
fetch anónimo de la URL pública                    → 200
asesor1@importadora.bo (no admin/owner) sube       → bloqueado (RLS)
anon sube                                          → bloqueado (RLS)
```

Refcount de huérfanos (`cleanupOrphanWebArticleCoverObjects`), con dos
filas de `web_articles` compartiendo el mismo `cover_url` (mismo hash de
contenido):

```
borrar guía A (queda B referenciando la misma portada) → objeto se mantiene
borrar guía B (última referencia)                       → objeto se borra
```

`web.guias`:

```sql
select pg_get_viewdef('web.guias'::regclass, true);
-- ... left join public.profiles p on p.id = a.author_id and p.is_public_profile ...
```

`select count(*) from public.web_articles` y `select count(*) from
storage.objects where bucket_id = 'web-articles'` volvieron a dar `0` al
terminar — ninguna fila ni objeto de prueba quedó en la base. Corrida de
referencia (2026-09-11).
