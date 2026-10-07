# Seeds

Datos de prueba para desarrollo local. **No corren en producción**: `supabase db
reset` los aplica sólo contra la base local, después de las migraciones.

```bash
supabase db reset   # migraciones + los 9 seeds, en orden
```

Usuarios: `owner@`, `admin@`, `admin2@`, `asesor1@` … `asesor5@` y `bloqueado@`,
todos `@importadora.bo` con contraseña **`password123`**.

## El número del archivo ES el orden

`supabase/config.toml` los lista en orden numérico y cada uno sólo depende de los
anteriores. No reordenar sin revisar las dependencias de FK.

| Archivo                | Qué siembra                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01_base.sql`          | El **único que trunca**. Ajustes, 9 usuarios, estados de vehículo y transiciones                                                                                        |
| `02_catalogos.sql`     | Tipos de documento, categorías de gasto, estados logísticos, depreciación, puertos, contactos, impuestos, transporte, etiquetas, enlaces de ayuda                       |
| `03_inventario.sql`    | 70 vehículos USA, 12 modelos del catálogo China, 20 unidades del catálogo Oficina                                                                                       |
| `04_crm.sql`           | 60 leads, accesos, etiquetas, transiciones del embudo, oportunidades, seguimientos, enlaces vehículo↔lead                                                               |
| `05_logistica_ops.sql` | Historial de estados, documentos, gastos, embarques y declaraciones de aduana                                                                                           |
| `06_comercial.sql`     | 53 cotizaciones (USA/China/Oficina), comentarios, adjuntos, comprobantes, reservas, pagos y ventas                                                                      |
| `07_actividad.sql`     | Agenda, notificaciones, bitácora de auditoría y suscripciones push                                                                                                      |
| `08_web_publica.sql`   | Puesta en marcha de la web pública: 3 asesores publicados, datos legales de `web_settings`, precios de vitrina de los 8 vehículos USA y 4 accesos al portal del cliente |
| `09_chat.sql`          | Chat interno: "Equipo completo" + 2 grupos de área + 3 directos, mensajes de los 3 `kind` (uno apunta a un evento real de `07`), 4 tareas y `last_read_at` desparejo    |

## Dos cosas que hay que saber antes de tocarlos

**1. Los seeds duplican datos de algunas migraciones, y tiene que ser así.**
Lo que siembran las migraciones vive en
`supabase/migrations/20261007120001_datos_de_referencia.sql`. `01_base.sql`
arranca con `TRUNCATE … public.vehicle_states, public.profiles … CASCADE`, y
`TRUNCATE CASCADE` arrastra a toda tabla que las referencie por FK sin mirar el
`ON DELETE`. O sea: se lleva por delante todo lo que tenga
`created_by → profiles`, incluido lo sembrado por migración en
`document_types`, `lead_origins`, `quote_depreciation_factors` y
`china_commission_rates`. `02_catalogos.sql` repone las tres primeras (con sus
propias filas); `china_commission_rates` hoy no la repone ningún seed y queda
vacía tras el reset. **Si cambiás esas filas en una migración, cambiá también
su espejo en `02_catalogos.sql`.**

La excepción son `permissions`, `roles` y `role_permissions`: se dejaron sin FK
hacia `profiles` justamente para que el `CASCADE` no las toque, así que viven
sólo en `20261007120001_datos_de_referencia.sql` y sobreviven al reset. No
truncarlas — sin ellas el primer `INSERT INTO auth.users` aborta, porque
`rbac_sync_user_primary_role()` busca el rol por `key` y no lo encuentra.
`web_article_categories`, `web_faqs` y `quote_card_template_versions` tampoco
caen con el `TRUNCATE`: lo que sembró la migración queda tal cual.

**2. Algunos triggers se desactivan y otros no.** La regla es una sola: se
desactiva el que resuelve el actor con `auth.uid()`, que desde el seed es `NULL`.

| Trigger                    | Archivo | Por qué                                                                    |
| -------------------------- | ------- | -------------------------------------------------------------------------- |
| `trg_log_leads`            | 04      | Escribe `audit_logs` con `auth.uid()`                                      |
| `trg_log_vehicles`         | 04      | Ídem                                                                       |
| `trg_log_quotes`           | 06      | Ídem                                                                       |
| `trg_quotes_enforce_final` | 06      | Bloquea editar una cotización `final` si `get_my_role()` no es admin/owner |

Los que **sí** corren, y de los que dependen los seeds para no sembrar a mano:
`handle_new_user` (crea el perfil), `rbac_sync_user_primary_role` (asigna el rol
primario), `trg_seed_pipeline_on_profile` (crea el embudo con sus 5 etapas),
`trg_create_lead_owner_advisor` y `trg_create_lead_opportunity` — estos dos
resuelven todo con `new.created_by`, no con `auth.uid()`, así que funcionan.

## Casos borde que el seed cubre a propósito

Están puestos para poder probarlos, no son ruido: usuario bloqueado y usuario
inactivo · leads borrados (soft delete) y leads sin seguimiento hace >30 días
(los que puede reclamar `acquire_inactive_lead`) · vehículos borrados · los 4
estados de documento, con algunos borrados suaves · gastos internos (sin empresa)
y externos (con empresa) · una declaración de aduana con tributos vencidos y un
embarque con ETA dentro de la ventana de aviso · una cotización reportada y otra
inválida · un comprobante anulado · un pago devuelto · una venta anulada · un
acceso compartido revocado · de los 4 accesos al portal del cliente (`08`),
uno con expediente lleno, uno vacío, uno con cambio de clave obligatorio y uno
revocado.

Y volumen por encima de los page size reales, para poder probar "cargar más":
26 unidades en una sola columna del tablero (`BOARD_COLUMN_PAGE_SIZE` = 25),
33 archivos en un mismo vehículo (`FILES_PAGE_SIZE` = 24), 60 leads
(`LEADS_LIST_PAGE_SIZE` = 20) y 13 cotizaciones sobre un mismo vehículo
(`VEHICLE_QUOTES_PAGE_SIZE` = 10).

## Imágenes

Las URLs apuntan a `picsum.photos` (`next.config.ts` permite cualquier host
https). **Necesitan internet para verse.** Los archivos de Storage —documentos y
adjuntos— tienen fila en la base pero **el objeto no existe en el bucket**: la
ficha los lista y sólo falla al abrirlos. Subir binarios de verdad desde un seed
no es viable: un `INSERT` no pone bytes en `storage.objects`.

**Una única excepción, a propósito.** El documento «Título de propiedad» de la
Ford F-150 de prueba (`IPV-PRUEB`) sí tiene un objeto real: `pnpm seed:storage`
(`scripts/seed-storage-fixtures.ts`) sube
`supabase/seed/fixtures/titulo-de-propiedad-f150.pdf` —un PDF de una página,
generado, sin datos de nadie— al bucket `vehicle-files`, en el `storage_path`
exacto de esa fila (lo resuelve consultando `vehicle_documents`, no lo
hardcodea). Es idempotente (`x-upsert`) y hay que correrlo aparte, **después**
de cada `supabase db reset`: el reset vacía `storage.objects` igual que
trunca las tablas, así que el objeto no sobrevive un reset por sí solo.

```bash
supabase db reset
pnpm seed:storage
```

Sin este paso, la descarga del portal del cliente (`elimportador-web`) no se
puede probar de punta a punta. El resto de los `storage_path` sembrados
—incluido «Checklist de alistamiento», a propósito: es el caso negativo del
test 5 de `.claude/rules/portal.md` de ese repo— siguen sin objeto real.
