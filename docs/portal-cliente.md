# Portal del cliente: el contrato con el sitio

El cliente entra en el sitio (repo `elimportador-web`) con un código y una clave y ve su expediente. Esta base le da cuatro funciones
del schema `web`; el resto de la superficie pública está en [`web-publica.md`](web-publica.md).

## Arquitectura de seguridad

Las funciones `web.portal_*` se otorgan **sólo a `service_role`**: `anon` no puede llamarlas.

```
navegador → route handler del sitio (servidor)
          → web.portal_login(código, clave)          [service_role]
          → si valida, el servidor firma su cookie (CLIENT_SESSION_SECRET)
          → en cada request verifica la cookie
          → web.portal_snapshot(lead_id)             [service_role]
```

`portal_snapshot` recibe el `lead_id` por parámetro: quien pueda llamarla con un uuid ajeno lee ese expediente. La cookie firmada es
lo que ata la sesión a un lead, y la clave de servicio nunca sale al navegador.

## Las funciones

| Función                                                   | Devuelve                                                                   |
| --------------------------------------------------------- | -------------------------------------------------------------------------- |
| `web.portal_login(p_access_code, p_password)`             | `lead_id`, `nombre`, `debe_cambiar_clave`, o cero filas                    |
| `web.portal_snapshot(p_lead_id)`                          | un `jsonb` con el expediente                                               |
| `web.portal_document_path(p_lead_id, p_document_id)`      | `storage_path`, `tipo`, o cero filas                                       |
| `web.portal_change_password(p_lead_id, p_current, p_new)` | `boolean`; `false` si la clave actual no coincide o el acceso está apagado |

- `portal_login` no distingue código inexistente, acceso revocado y clave incorrecta: cero filas en los tres.
- Cinco fallos seguidos bloquean el acceso 15 minutos; mientras tanto responde con error `42501`.
- `portal_change_password` exige 8 caracteres o más (error `22023`) y apaga `must_change_password`.

## Credenciales

Tabla `public.lead_portal_access`, una fila por lead: `access_code`, `password_hash` (bcrypt: no se lee, se reemplaza),
`is_enabled`, `must_change_password`, `failed_attempts`, `locked_until`, `last_login_at`, `granted_by`/`at`, `revoked_by`/`at`.

El código es `IPV-` más 5 caracteres sin `I`, `O`, `0` ni `1`, para dictarlo por teléfono.

En el CRM: la ficha del lead (`/leads/[id]`) → «Dar acceso al portal», con una clave de 8 caracteres o más; «Revocar acceso» lo
apaga. Detrás están `grant_lead_portal_access(lead_id, clave)` y `revoke_lead_portal_access(lead_id)`; lo puede hacer un asesor del
lead, un admin o el dueño. Volver a dar acceso conserva el código, cambia la clave, reactiva y limpia el bloqueo, y vuelve a poner
`must_change_password` en `true` (la clave la sabe una segunda persona). Los accesos no se cargan por SQL a mano.

## El expediente (`portal_snapshot`)

| Clave         | Contenido                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `cliente`     | `nombre`, `ciudad`, `desde`                                                                                         |
| `asesor`      | `nombre`, `avatar`, `cargo`, `whatsapp`, `handle` (el dueño del lead; si no, el primero que lo tomó)                |
| `vehiculos[]` | los vehículos USA del lead fuera de la papelera (`current_lead_id` o vínculo activo en `vehicle_leads`), por título |
| `generado_en` | momento de la consulta                                                                                              |

Cada vehículo:

| Clave                                               | Contenido                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `id`, `titulo`, `anio`, `lote`, `color`, `imagenes` | datos del vehículo                                                                           |
| `vin_parcial`                                       | 3 primeros y 4 últimos caracteres                                                            |
| `ubicacion`                                         | `vehicles.location`                                                                          |
| `fase`                                              | `nombre`, `descripcion`, `color`, `orden`, `final`; `null` si la fase actual no es visible   |
| `linea_tiempo[]`                                    | `fase`, `descripcion`, `color`, `fecha`: cada entrada a una fase visible                     |
| `embarque`                                          | `estado`, `zarpe`, `eta`, `arribo`, o `null`                                                 |
| `aduana`                                            | `dui`, `aceptada`, `vence_impuesto`, o `null`                                                |
| `documentos[]`                                      | `id`, `tipo`, `nombre`, `estado`, `emitido`, `recibido`                                      |
| `notas[]`                                           | `resumen`, `detalle`, `fecha` (seguimientos visibles)                                        |
| `pagos[]`                                           | `concepto`, `usd`, `bob`, `fecha`, `medio`, `referencia` (sólo confirmados y de ese cliente) |

No hay unidades China ni repuestos en el portal.

## Qué se ve

Todo arranca oculto: preferible un portal que muestre de menos.

| Qué                                                     | Dónde se marca en el CRM                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Fase (`vehicle_states.is_client_visible`)               | `/configuracion/flujos` → pestaña «USA» → la fase → «Portal del cliente» → «Visible para el cliente» |
| Texto de la fase (`client_label`, `client_description`) | la misma sección                                                                                     |
| Documento (`vehicle_documents.is_client_visible`)       | al subirlo, o la columna «Cliente» del historial de documentos                                       |
| Seguimiento (`vehicle_follow_ups.is_client_visible`)    | los seguimientos del vehículo                                                                        |

- **Sin `client_label` la fase no sale**, ni como actual ni como hito: nunca se muestra el nombre interno, que puede delatar
  proveedores.
- **Un documento sólo puede marcarse visible si su tipo lo admite** (`document_types.is_client_visible_allowed`; lo impone el
  trigger `trg_vehicle_documents_client_visible_guard`). No hay pantalla para ese permiso: se cambia por SQL.
- Un documento rechazado no sale aunque esté marcado.
- `aduana` no trae despachante, canal de aforo ni recinto; `embarque` no trae referencia, contenedor, naviera ni puertos. Los
  pagos no traen la nota interna.
- `documentos[].nombre` es el nombre del archivo que puso quien lo subió: el sitio tiene que mostrar `tipo`, no `nombre`.

## El bloque `embarque`

Sale del transporte del vehículo (`vehicle_transport`) y de la fase de llegada, no de la tabla `shipments`.

| Campo        | De dónde sale                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------- |
| ¿Hay bloque? | el vehículo tiene `booking_reference` (está en un embarque)                                    |
| `zarpe`      | `departed_at`                                                                                  |
| `eta`        | `eta`                                                                                          |
| `arribo`     | la primera entrada a la fase de llegada para el cliente, en día de Bolivia                     |
| `estado`     | `arrived` si hay arribo; `in_transit` si zarpó hasta hoy; si no, `planned`. El sitio no lo lee |

Las fechas son `date` (`"2026-08-20"`): se formatean en `UTC` para que no se corran de día.

**La fase de llegada es una regla del flujo USA**: `/configuracion/flujos` → «Ajustes del flujo» → «Reglas» → «Llegada para el
cliente» (`flow_settings.client_arrival_state_id`). Sin regla (o si su fase se borra o se jubila) el portal nunca dice que llegó:
muestra zarpe y llegada estimada. Un vehículo que pasó esa fase sin entrar en ella, o que terminó sin pisarla, no muestra bloque:
no se puede afirmar que llegó sin fecha.

## Descargar un documento

El expediente nunca trae `url` ni `storage_path`. El servidor del sitio pide `web.portal_document_path(lead_id, document_id)` y,
si devuelve una fila, firma la URL en el bucket privado `vehicle-files`.

Devuelve cero filas, sin distinguir el motivo, si el documento está borrado, no está marcado visible, su tipo no lo admite, el
vehículo está en la papelera o no es de ese lead. Devuelve `tipo` (el nombre del tipo) y nunca `filename`: el sitio arma el nombre
de la descarga con el tipo.

La regla de pertenencia del vehículo al lead está copiada en `portal_snapshot` y en `portal_document_path`: si cambia, cambian las
dos.

## Probar en local

`pnpm db:reset:demo` (en un carril) deja accesos de prueba; la lista, con su código, clave y el caso que cubre cada uno, está en el
bloque 4 de `supabase/seed-demo/08_web_publica.sql`. El acceso principal es `IPV-PRUEB` / `clave-de-prueba-1234`. No suben
archivos a Storage: una prueba que descargue de verdad crea su documento y su objeto.

El bloque `embarque` lo fija `test/sql-parity/portal-embarque.sql-parity.test.ts`.
