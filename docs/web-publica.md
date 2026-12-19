# Web pública: el contrato con el sitio

Lo que `elimportadordevehiculos.com` (repo `elimportador-web`) consume de esta base: el schema `web` (vistas y RPC), los buckets,
el aviso de revalidación y lo que hay que configurar. El portal del cliente tiene su contrato en
[`portal-cliente.md`](portal-cliente.md).

La frontera de seguridad: las vistas de `web` son de `postgres`, sin `security_invoker`, así que no pasan por RLS. El `WHERE` y la
lista de columnas de cada vista **son** la protección. `anon` no tiene nada en `public`; en `web` sólo lo otorgado acá. Desde el
cliente: `supabase.schema('web').from('vehiculos')`.

## Pasos obligatorios después de aplicar

### 1. Exponer el schema `web` en PostgREST

Sin esto las vistas existen pero el sitio no las ve. Local: `supabase/config.toml` (`[api] schemas`, ya lo trae). Nube: Dashboard ›
Settings › API › _Exposed schemas_ › `web`.

### 2. Decidir qué fases son vitrina

`/configuracion/flujos` → pestaña «USA» → la fase → sección «Vitrina del sitio público» (`vehicle_states.is_public_listing`). Una
fase nueva nace en `false`. Sin ninguna fase marcada, `web.vehiculos_usa` devuelve cero filas, y es correcto.

### 2 bis. Publicar cada vehículo (`is_public`)

| Origen  | Dónde                                               | Qué se edita                                                             |
| ------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| USA     | ficha del vehículo → pestaña «Vitrina»              | `is_public`, `public_highlight`, `public_price_usd`, `public_price_note` |
| China   | ficha o drawer del catálogo China → tab «Vitrina»   | `is_public`, `public_highlight`, `public_price_usd`, `public_price_note` |
| Oficina | ficha o drawer del catálogo Oficina → tab «Vitrina» | `is_public`, `public_highlight`                                          |

Pide el permiso `vehicles.showcase.write` y escribe por la RPC `set_vehicle_showcase`. `vehicles.is_public` y
`office_vehicles.is_public` nacen en `true`; `catalog_vehicles.is_public` en `false`. El panel dice por qué algo público no se ve.

### 3. Publicar a los asesores

`/configuracion/equipo` → la persona → «Perfil público del sitio» (admin o dueño). Tiene el interruptor `is_public_profile`, la
lista de condiciones para aparecer y, para asesores, sus datos:

| Campo                   | Columna de `profiles` | Regla                                             |
| ----------------------- | --------------------- | ------------------------------------------------- |
| Usuario (handle)        | `handle`              | `^[a-z0-9_-]{3,50}$`, único                       |
| Cargo                   | `public_title`        | hasta 80 caracteres                               |
| WhatsApp público        | `public_whatsapp`     | `^\+?[0-9]{8,15}$` (se normaliza antes); uno solo |
| Especialidades          | `public_specialties`  | hasta 10, de hasta 40 caracteres, sin repetidas   |
| En la importadora desde | `public_started_at`   | fecha real, no futura, desde 1950                 |
| Orden en el sitio       | `public_sort_order`   | entero; el menor primero                          |

`bio`, `social_fb`, `social_tiktok` y el avatar los edita cada uno en `/perfil`; `social_wa` es siempre igual a `public_whatsapp`.
A un asesor no se le puede prender el interruptor sin handle y WhatsApp (apagar nunca se bloquea). Sin `public_whatsapp` el
asesor no entra en la cola de turnos. El interruptor también habilita firmar guías.

### 4. Llenar `web_settings` (fila única)

`/configuracion/sitio-web` edita `site_name`, `whatsapp_fallback`, `office_address`, `office_city`, `office_hours`,
`facebook_url`, `tiktok_url`, `legal_business_name`, `tax_id`, `show_usa`, `show_china`, `show_office`, `show_prices_bob`,
`show_price_ranges` y `price_range_slack_usa` / `_china` / `_office`. `whatsapp_fallback` no se puede vaciar: es lo que se muestra
cuando la cola no asigna a nadie.

Sólo por SQL: `site_tagline` y la política de cola (`queue_enabled`, `contact_ttl_minutes` (30), `sticky_days` (30),
`max_open_requests_default` (3)).

### 5. Regenerar tipos

`pnpm gen:types` genera sólo `public`. El sitio genera los de `web` con `supabase gen types typescript --schema web`.

### 6. Cargar los dos secretos de revalidación, después de desplegar el sitio

En el SQL Editor de producción, nunca en una migración ni en el seed. La URL va con el path completo:

```sql
select vault.create_secret('https://elimportadordevehiculos.com/api/revalidar', 'web_revalidate_url', 'Revalidación del sitio');
select vault.create_secret('<REVALIDATE_SECRET del sitio>', 'web_revalidate_secret', 'Igual al del sitio');
```

## Vistas de contenido

Todas con `SELECT` para `anon` y `authenticated`.

| Vista             | Columnas                                                                                                                                                                                              | Qué filas salen                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `web.ajustes`     | `nombre`, `lema`, `whatsapp`, `direccion`, `ciudad`, `horario`, `facebook`, `tiktok`, `mostrar_bob`, `razon_social`, `nit`                                                                            | la fila de `web_settings`; la política de cola no sale                                                      |
| `web.asesores`    | `id`, `handle`, `nombre`, `avatar`, `cargo`, `bio`, `whatsapp`, `especialidades`, `desde`, `facebook`, `tiktok`, `orden`                                                                              | `is_public_profile`, `is_active`, no bloqueado, con `handle` y `role = 'advisor'`. Nunca `email` ni `phone` |
| `web.faqs`        | `pregunta`, `respuesta`, `categoria`, `orden`                                                                                                                                                         | `is_published` (nace en `false`)                                                                            |
| `web.guias`       | `slug`, `titulo`, `resumen`, `cuerpo_html`, `portada`, `categoria`, `categoria_etiqueta`, `minutos`, `seo_title`, `seo_description`, `publicado_en`, `orden`, `autor`, `autor_avatar`, `autor_handle` | `is_published`                                                                                              |
| `web.testimonios` | `cliente`, `ciudad`, `texto`, `vehiculo`, `foto`, `orden`                                                                                                                                             | publicado, con consentimiento completo y no retirado                                                        |

- `cuerpo_html` es HTML sanitizado en el CRM al guardar; el sitio no lo renderiza desde Markdown.
- `categoria` es el slug y `categoria_etiqueta` el texto que se muestra, del catálogo `web_article_categories` (se administra en
  `/configuracion/sitio-web/guias/categorias`).
- Las pantallas de contenido (admin o dueño): `/configuracion/sitio-web/guias`, `/preguntas` y `/testimonios`. Publicar pide
  confirmación. El slug de una guía queda fijo desde su primera publicación.

## Vistas de vehículos

`web.vehiculos_usa`, `web.vehiculos_china`, `web.vehiculos_oficina` y `web.vehiculos` (su `UNION ALL`) comparten estas columnas, en
este orden:

`origen`, `id`, `slug`, `titulo`, `anio`, `color`, `km`, `transmision`, `combustible`, `carroceria`, `traccion`, `motor`,
`cilindros`, `tipo`, `precio_usd`, `precio_bob`, `precio_nota`, `compra_inmediata_usd`, `valor_mercado_usa_usd`, `destacado`,
`lote`, `ubicacion`, `fecha_subasta`, `fin_subasta_utc`, `estado_subasta`, `banderas_subasta`, `dano_principal`,
`dano_secundario`, `codigo_titulo`, `enciende_y_anda`, `tiene_llave`, `nota_subasta`, `vin_parcial`, `imagen`, `imagenes`,
`categoria`, `descripcion`, `condicion`, `negociable`, `acepta_permuta`, `publicado_en`, `actualizado_en`, `marca`, `modelo`,
`precio_hasta_usd`, `precio_bob_hasta`.

Lo que un origen no tiene sale `NULL`. `compra_inmediata_usd` es `NULL` siempre.

| Vista               | Condiciones para que salga una fila                                                   |
| ------------------- | ------------------------------------------------------------------------------------- |
| `vehiculos_usa`     | `is_public`, fuera de la papelera, fase `is_public_listing` y activa, `show_usa`      |
| `vehiculos_china`   | `is_public`, `is_active`, fuera de la papelera, categoría activa, `show_china`        |
| `vehiculos_oficina` | `is_public`, `is_active`, fuera de la papelera, `status = 'available'`, `show_office` |

Reservado o vendido en Oficina sale solo del sitio.

### Ficha técnica de China

- `transmision`, `traccion`, `carroceria` salen con texto en español, por `transmission_type_label()`,
  `catalog_drivetrain_label()` y `catalog_body_style_label()` (copia a mano de `catalog-vehicle-options.ts`; un valor sin
  traducir sale como la clave). `tipo` repite `carroceria`.
- `combustible` y `condicion` salen con la clave cruda del enum (`gasoline`, `used`).
- `km` sólo si `condicion = 'used'`. `motor` en litros (`2.8L`). `titulo` es marca + modelo sin repetir la marca, o la
  descripción. `color` y `cilindros` son `NULL`. `categoria` es la del catálogo.

## Precios: qué sale y qué no

| Nunca sale de `public`                             | Por qué                          |
| -------------------------------------------------- | -------------------------------- |
| `catalog_vehicles.fob_usd`, `purchase_price_china` | costo de compra                  |
| `office_vehicles.min_price_usd`                    | piso de negociación              |
| `office_vehicles.sold_price_usd`                   | margen realizado                 |
| `office_vehicles.reserved_for_lead_id`             | dato de lead                     |
| `vehicles.buy_now_price`                           | precio de la subasta             |
| `*.note`, `*.created_by`, `*.updated_by`           | notas internas y autoría         |
| `vin` completo                                     | sale enmascarado: `JTM·····8A31` |

Según `web_settings.show_price_ranges`:

- **Apagado.** `precio_usd` es el número que escribió una persona (`public_price_usd`; en Oficina, `price_usd`). `precio_hasta_usd`
  y `precio_bob_hasta` son `NULL`; `precio_bob` sólo existe en Oficina (`price_bob`, si `show_prices_bob`).
- **Prendido.** `precio_usd` es el «desde» y `precio_hasta_usd` el «hasta» (`public_price_from_usd` / `_to_usd`), y los dos en
  bolivianos si `show_prices_bob`. `public_price_usd` pasa a ser la base del cálculo. El precio lo calculan los motores de
  cotización en TypeScript y queda guardado con un sello (versión de fórmula y los dos tipos de cambio). La vista **compara el
  sello, no calcula**: si no coincide, el precio sale `NULL`. La holgura 0 da un precio único (`hasta = desde`).

Se recalcula al publicar una fórmula, mover un tipo de cambio, cambiar la holgura o prender los rangos, y al guardar o publicar un
vehículo (`cotizaciones/public-price-actions.ts`; RPC `apply_vehicle_public_price` y `apply_vehicle_public_prices`). Ninguna
fórmula vive en SQL: `anon` puede leer el cuerpo de las vistas y la publicaría.

## RPC para `anon`

### `web.solicitar_asesor`

El botón «Contactar asesor». Parámetros: `p_visitor_token` (obligatorio, `^[A-Za-z0-9_-]{16,64}$`), `p_source`
(`boton_general` | `ficha_vehiculo` | `perfil_asesor` | `listado` | `guia` | `portal_cliente`), `p_source_path`, `p_origen`
(`usa` | `china` | `oficina`), `p_vehiculo_id`, `p_asesor_handle`, `p_utm` (jsonb).

Devuelve una fila: `ref`, `asesor_id`, `asesor_handle`, `asesor_nombre`, `avatar`, `cargo`, `whatsapp`, `mensaje`, `expira_en`,
`es_directo`, `es_respaldo`. No arma la URL `wa.me`: el front codifica `whatsapp` y `mensaje`. El vehículo se nombra en el
mensaje sólo si `web.vehiculos` lo muestra.

| Situación                                    | Qué devuelve                               | Consume turno |
| -------------------------------------------- | ------------------------------------------ | ------------- |
| El visitante ya tiene una solicitud abierta  | la misma, con el reloj en cero             | no            |
| Volvió dentro de `sticky_days`               | el asesor de la vez pasada                 | sí            |
| Vino con `p_asesor_handle`                   | ese asesor, sin vencimiento (`es_directo`) | no            |
| Nadie disponible                             | `whatsapp_fallback`, fila `unassigned`     | no            |
| Más de 12 asignaciones en una hora por token | `whatsapp_fallback`, sin `ref` y sin fila  | no            |

Las filas `unassigned` son visitantes que casi se pierden: es la métrica principal de la cola.

### `web.registrar_evento`

`p_visitor_token`, `p_event` (`page_view`, `vehiculo_view`, `contacto_click`, `guia_view`, `filtro_uso`, `asesor_view`),
`p_path`, `p_origen`, `p_ref_id`, `p_utm`. Medición propia en `web_events`. Lo inválido se descarta en silencio.

## El reparto de turnos

`web_advisor_queue` tiene una fila por asesor. Entran los que están `is_enabled` e `is_available`, activos, no bloqueados, rol
asesor y con `public_whatsapp`. El orden:

1. primero los que tienen cupo (`max_open_requests`, o el valor por defecto);
2. entre ésos, el de menos solicitudes abiertas;
3. después, turno circular (`last_assigned_at`), `sort_order`, id.

Si todos están al tope, gana el menos cargado. `last_assigned_at` avanza **al asignar**, no al confirmar, y la asignación se
serializa con `pg_advisory_xact_lock`: dos visitantes a la vez no caen en la misma persona. Cada asesor se declara no disponible
en `/perfil`.

### Confirmación del contacto — sin API de WhatsApp

No hay integración con Meta. El mensaje lleva el código (`Ref: …`) y la confirmación es interna:

- el asesor toca «Contacté» en la campanita o en `/notificaciones` (`confirm_web_contact(ref_code)`), o
- «Vincular a lead» (`link_web_contact_to_lead(ref_code, lead_id)`): se cierra si el lead ya tiene seguimientos, o con el
  siguiente (`trg_follow_ups_web_contact`).

Vencido `contact_ttl_minutes`, `web_expire_stale_requests()` marca la solicitud y la reasigna a un asesor que no esté en esa
cadena (hasta 3 intentos), y avisa al que la dejó pasar. **Corre sólo al principio de cada `web.solicitar_asesor`** (20 filas):
no tiene job de `pg_cron`, así que sin tráfico nada vence.

El dueño y el admin ven el reparto en `/configuracion/cola-web` (vista `public.web_queue_status`).

### Retención y anonimización

| Tabla                  | A los 12 meses                                                          | Job de `pg_cron` (UTC)                   |
| ---------------------- | ----------------------------------------------------------------------- | ---------------------------------------- |
| `web_events`           | se borra la fila (`web_purge_old_events()`)                             | `web-purgar-eventos`, `0 7 * * *`        |
| `web_contact_requests` | `visitor_token` pasa a `anonimizado_retencion_12m` si `lead_id IS NULL` | `web-anonimizar-contactos`, `10 7 * * *` |

Las solicitudes vinculadas a un lead no se tocan: son registro comercial.

## Consentimiento de testimonios

`web.testimonios` exige `is_published`, `consent_given_by`, `consent_given_at`, `consent_channel` (`whatsapp`, `llamada`,
`presencial`, `email`, `formulario`, `otro`) y `consent_withdrawn_at` vacío.

### Alcance del consentimiento y retiro

`ciudad`, `vehiculo` y `foto` salen `NULL` salvo que estén marcados `consent_scope_city`, `consent_scope_vehicle` y
`consent_scope_photo` (nacen en `false`). El nombre y el texto salen tal como se cargaron.

En el CRM: quién, cuándo y por qué canal se cargan juntos y después no se editan; un alcance se puede apagar pero no prender
(hace falta un testimonio nuevo); apagar el alcance de foto borra la foto; retirar el consentimiento despublica y borra la foto.

## Portada de guías (`web-articles`)

El bucket guarda la portada y las imágenes del cuerpo, con nombre por hash del contenido. En `web.guias`, el autor sale sólo si su
perfil es `is_public_profile`: si deja de serlo, la guía sigue publicada con `autor`, `autor_avatar` y `autor_handle` en `NULL`.

## Buckets

| Bucket                         | Público | Qué lee el sitio                                                                 |
| ------------------------------ | ------- | -------------------------------------------------------------------------------- |
| `catalog`, `office`            | sí      | imágenes de China y Oficina                                                      |
| `avatars`                      | sí      | fotos de asesores y autores                                                      |
| `web-articles`                 | sí      | portada e imágenes de guías (5 MB, webp/jpeg/png)                                |
| `web-testimonials`             | sí      | la URL de cada foto; listar el bucket sólo admin o dueño (son caras de clientes) |
| `vehicle-files`                | no      | sólo el portal, con URL firmada desde su servidor                                |
| `quote-files`, `catalog-files` | no      | nada                                                                             |

Las fotos de USA son las `image_url` del vehículo, tal como están en la fila.

## Aviso de revalidación al sitio público

Triggers por sentencia (`AFTER INSERT/UPDATE/DELETE`) llaman a `notify_web_content_revalidate()`, que hace `POST` a
`vault.web_revalidate_url` con cabecera `x-secreto` y cuerpo `{"etiquetas": [...]}`.

| Tabla                                                                | Etiquetas             |
| -------------------------------------------------------------------- | --------------------- |
| `web_settings`                                                       | `ajustes`, `catalogo` |
| `web_faqs`                                                           | `preguntas`           |
| `web_articles`, `web_article_categories`                             | `guias`               |
| `vehicles`, `catalog_vehicles`, `office_vehicles`, `vehicle_states`  | `catalogo`            |
| `profiles` (sólo las columnas que leen `web.asesores` y `web.guias`) | `asesores`, `guias`   |

`web_testimonials` no avisa: el sitio no tiene esa etiqueta. Sin los dos secretos no se manda nada, y un fallo nunca aborta la
escritura (queda como `WARNING`). Las etiquetas válidas las fija `elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`.

En local el contenedor de la base no llega al `127.0.0.1` del host: la petición se ve en `net._http_response` con error de
conexión.

## Verificación

Lo que protege el contrato está en `test/sql-parity/` (`web-price-leak`, `trash-web-probe`, `portal-embarque`) y corre contra la
base de un carril. Si se agrega una columna o una vista a `web`, va con su `GRANT` explícito y sin abrir `public` a `anon`.
