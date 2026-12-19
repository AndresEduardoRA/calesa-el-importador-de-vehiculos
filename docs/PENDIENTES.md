# Pendientes

Lo descubierto y no hecho, una línea cada uno. Se borra la línea al cerrarlo. «(decide la persona)»: es una decisión de producto.
«(prod: la persona)»: sólo se puede hacer o comprobar en producción.

## Producción y despliegue

- Aplicar o confirmar las 39 migraciones `20261008100000`–`20261106131000`; 16 sin bloque en la guía (`ESTADO.md`) (prod: la persona)
- Correr `importar:precios-dealer` tras las migraciones dealer (prod: la persona)
- Panel de Auth: alta pública apagada, redirect URLs, SMTP, plantillas, OTP 3600, clave 8, Google y prueba manual (prod: la persona)
- Contar USA con documentación distinta de 0 y sin `vehicle_type`: al abrir y guardar cambia el total (prod: la persona)
- Correr `scripts/auditoria-anon-produccion.sql`, incluido el `pg_default_acl` remoto (prod: la persona)
- Correr `scripts/auditoria-vehiculos-origen.sql`; `source_key` sigue no único hasta que dé 0 repetidos (prod: la persona)
- Correr `scripts/medicion-a3-vehicle-transport.sql` antes de desplegar (prod: la persona)
- Activar los jobs de purga de la papelera tras probar un lote chico (decide la persona) (prod: la persona)
- El cron de demora USA no está programado en el repo: ver producción y decidir (decide la persona) (prod: la persona)
- `notify_stalled_logistics_vehicles` no está agendada en ninguna migración vigente (decide la persona)
- Policies de Storage duplicadas (`catalog_*`, `quote_files_*`): quitar una es un `DROP` (decide la persona) (prod: la persona)
- Confirmar `vehicles.port_id` cargado: `/vehiculos` lo filtra y ninguna pantalla lo escribe (decide la persona) (prod: la persona)

## Base, RLS y permisos

- RPC ejecutables sin guarda de rol: `next_invoice_number`, `web_purge/anonymize/expire`, `trash_purge_due`, GC (decide la persona)
- `get_vehicle_estimate` (`SECURITY DEFINER`) sólo mira bloqueo, ni `can_access` ni activos (decide la persona)
- `purchase_price_china` se muestra a cualquier rol en el cotizador China y el drawer de catálogo (decide la persona)
- Las seis columnas de precio público se escriben por `PATCH` sin `vehicles.showcase.write` y la base no las calcula (decide la persona)
- `catalog_vehicles` y `office_vehicles` conservan `GRANT ALL` a `authenticated`, sin recorte por columna
- `authenticated` conserva `TRUNCATE`, `REFERENCES` y `TRIGGER` sobre `vehicles`; `anon`, `MAINTAIN` en las tablas del aplastado
- `anon` ejecuta funciones `SECURITY INVOKER` vía `PUBLIC` (`web_slugify`, `mark_visited`…): falta `REVOKE … FROM PUBLIC`
- `tasks` INSERT no valida `assignee_id`: la policy sólo mira `created_by` y bloqueo
- `transfer_lead_ownership` deja pasar al rol `owner` sin pertenencia si se llama directo (decide la persona)
- Un admin cambia `profiles.is_blocked` por `UPDATE` directo, sin auditoría; `equipo-actions.ts` dice que tiene candado propio
- `change_vehicle_state` no comprueba el alcance (`can_access_vehicle_logistics`) (decide la persona)
- `change_vehicle_state` no toma `FOR UPDATE` ni token de concurrencia; el arreglo no puede romper el preview de sólo lectura
- Un requisito `transport.*` revela a quien mueve si el dato logístico está cargado (decide la persona)
- `part_projects.vehicle_id` no tiene trigger ni policy de visibilidad (`lead_id` sí)
- `trash_preview` de un asesor no mira propiedad ni cotizaciones ajenas: se entera al confirmar
- `setStateRoleRule` usa dos RPC sin transacción común
- `stamp_part_cost_row` y `stamp_part_quote_config_row` pisan `created_by` y romperían `ON DELETE SET NULL` (latente)
- Sin `audit_logs` para documentos de repuesto, compras, pagos, tramos ni `vehicle_documents` (decide la persona)
- Sin aviso por correo ni auditoría al cambiar la contraseña (decide la persona)
- `profiles.is_active` no la escribe nadie y hay funciones que la exigen
- `rbac.role.read` no se exige en ninguna policy (el `SELECT` es `USING (true)`)
- La policy «profiles: owner eliminar» deja borrar un perfil y dejar huérfana su cuenta de `auth.users`
- RBAC fases 4–7 diferidas: las policies comparan el enum de rol y un rol aditivo sólo suma (decide la persona)
- Ver el teléfono completo de un lead como admin u owner requeriría una clave nueva (decide la persona)
- `web-testimonials` es bucket público con lectura por API sólo admin (decide la persona)

## Finanzas, dashboard y oportunidades

- Nada en la app escribe `sales` (sólo el seed): ganancia, cerrados y por cobrar salen vacíos (decide la persona)
- Finanzas pide 5000 y 2000 filas y llegan 1000: `truncated` nunca se marca y la cobranza puede cortarse sin aviso
- `vehicleHref` del dashboard enlaza a `?vtab=logistica`, pestaña que no existe (`lib/admin-alert-display.ts`)
- Vincular vehículo y agregar seguimiento en oportunidades son actions sin pantalla

## China

- `readOrdinals` corta en 1000 y el historial de la unidad en 500, sin aviso
- La búsqueda de `/china` usa `ILIKE '%x%'` sin índice trigram

## Cotizaciones y compartir

- El ⚙ del cotizador (`updateQuoteSetting`) pisa y publica un borrador de fórmula abierto; sin reproducir
- Comprobantes: `next_invoice_number()` y el `insert` van aparte; si el segundo falla queda un hueco en la numeración
- La tarjeta «Flujos de estado» del hub de configuración sólo sale al dueño, aunque el admin administra ese flujo
- `quote_gasoline_dp_factor` está en 0,8 en `app_settings` y en 1 en las fórmulas v2 USA y China (decide la persona)
- `QUOTES_COLLAPSE_SCAN_CAP=2000`, pero PostgREST corta en 1000 sin avisar (`quotes-list.ts`)
- Monto de la tarjeta del lead: `.in('lead_id', ids)` sin cota ni aviso (`leads-list.ts`)
- `?vcot=`: la página de la lista es estado local; una cotización fuera de la página 1 no se abre
- `/compartir/[quoteId]` no carga el vehículo vinculado: China y Oficina salen sin ficha, sólo título
- La imagen de Compartir no lleva fotos del vehículo: ninguna plantilla las usa (decide la persona)
- La fórmula dealer no tiene vista «como la ve el cliente» (`formula-grid.tsx`)
- «Cotizar de nuevo» dealer desde el lead sólo pasa título y `dealer_vehicle_id`, sin montos
- `/cotizaciones/[id]/editar` no pasa `canManageCatalog` al cotizador China: ni un admin crea fichas al editar
- `app_settings.quote_*` ya versionadas siguen en la tabla; la decisión era borrarlas
- Semillas TS de tarjeta con `wrap: false` que la v1 sembrada no tiene: el golden fija otra cosa (decide la persona)
- Reabrir y guardar una USA anterior al 2026-09-05 con cuenta especial le sube el total (decide la persona)
- La tarjeta del listado de cotizaciones China no rotula «por unidad × N» (decide la persona)
- Oficina con centavos tipeados puede no cuadrar líneas contra total (decide la persona)
- Textos de Oficina marcados COPY PROVISIONAL (`build-quote-office-export-data.ts`) (decide la persona)
- Atajo «crear vehículo USA desde compra directa» (decide la persona)
- Título del asesor en la tarjeta de cotización (decide la persona)
- `/cotizaciones` página profunda paga el embed de portada dealer de las filas que salta (paginar por cursor)
- Sin test de que el filtro `?q=` de `/cotizaciones` no filtre leads ajenos

## Vehículos, catálogo y papelera

- `setVehicleDocumentStatus` da éxito con 0 filas (falta `.select()`)
- `vehicle_documents` borrado suave no limpia Storage y no hay barrido de huérfanos de `vehicle-files`
- Restaurar de la papelera no recalcula el precio público: queda sin precio hasta reguardar la ficha
- La grilla del precio público, con escalón de 1.000 desde 30.000, puede dejar el piso muy bajo la base (decide la persona)
- Actualizar un vehículo no lleva valor esperado (`PT409`): dos asesores se pisan
- Borrado por lotes: no explica por vehículo por qué quedó excluido, p. ej. repuestos en curso (decide la persona)
- Repreciar escribe una fila entera de `audit_logs` por vehículo (decide la persona)
- El fallo del recálculo tras mover el tipo de cambio no se muestra en pantalla (decide la persona)
- El orden «próxima» usa `auction_date` sin el coalesce de `auction_sort_at` (`vehicles-list.ts`)
- `catalog-filter-options.ts` pide 2000 y llegan 1000: una marca vieja desaparece del filtro
- `search_catalog_vehicles` (China) hace `LIKE '%…%'` sin índice trigram
- Editores de fotos China y Oficina: quitar o hacer principal sólo con hover, inaccesible en celular

## Logística y documentos

- Ninguna transición llega a «Entrega al cliente» y «Chaperio» sólo vuelve a «Grua EEUU» (decide la persona)
- La espera de «Chaperio» apunta a la fase inicial de repuestos y nunca frena (decide la persona)
- La Bandeja y el conteo de frenados sólo miran que exista un aprobado, no cantidad, formato ni tope: la RPC frena después
- `getThroughputByMonth` pide 5000 en orden ascendente y llegan 1000: perdería sin aviso los meses recientes (sin medir)
- `logistica/components/customs-card.tsx` no tiene quien lo use
- `auctions-process-ended` figura como programado en un comentario y ninguna migración lo agenda (decide la persona)
- La Cadena deja `advisorName` vacío para un lead ajeno aun con `logistics.read.all`
- `request_vehicle_document_renewal` puede decir «venció» aunque un aprobado sin fecha cubra el tipo
- Un «Entregado» que saltó la fase de llegada se lee «No llegó» (decide la persona)
- La tarjeta Transporte (`upsertVehicleTransport`) no tiene `PT409`: gana la última escritura
- `notify_customs_tax_due` usa `current_date` (UTC), no la fecha de La Paz
- `expense_date` por defecto toma el día UTC
- Falta índice propio en `vehicle_documents(document_type_id)` para `/logistica/archivos/tipo/[id]`
- Borrado seguro de un documento común de embarque o DUI (decide la persona)
- `logistics_chain_summary` a 50.000 vehículos tarda unos 15 s; `verify:chain-scale` sólo mide 2.053
- «Dónde está»: el debounce con `shallow: false` podría pisar un clic en un resultado; nunca medido
- Vencimiento de documentos sólo en vehículos USA; Repuestos y China no lo tienen (decide la persona)
- Bandeja, Medición, Dashboard, explicador y Contactos no muestran embarques ni declaraciones «por ahora» (decide la persona)
- El margen cuenta como «perdido» los repuestos en fases finales y en stock (decide la persona)

## Repuestos

- El historial y las notas de un ítem se cortan en 500 sin avisar (`queries/item-timeline.ts`)
- La búsqueda de pedidos no cubre nombre del vehículo ni cliente (`queries/pedidos.ts`)
- `/repuestos/stock` sin filtros ni búsqueda (decide la persona)
- Documentos de proyecto topados en `API_MAX_ROWS` sin aviso (`item-documents.ts`)
- Guardar un borrador de cotización de repuestos no es atómico ni detecta edición concurrente
- La cotización de repuestos no tiene «descartar» ni celdas de cantidad y condición (decide la persona)
- «Vencimiento AP» (`part_items.ap_expires_at`): sin definición ni aviso (decide la persona)
- Sin alerta por demora ni aviso al equipo cuando llega el vehículo (decide la persona)

## Leads, agenda, chat, avisos y contactos

- El push se envía a usuarios bloqueados (`api/push/webhook` no filtra `is_blocked`)
- Sin gestión de miembros de chats de grupo
- El selector del chat nuevo muestra usuarios bloqueados, sin chip en el widget (decide la persona)
- El realtime del chat sólo escucha mensajes; las referencias de vehículo son sólo USA
- Borrar una tarea no retira su ficha en las otras sesiones abiertas
- Vista semana: eventos a la misma hora se superponen
- `setEventStatus` y `setTaskStatus` dan éxito con cero filas
- `createEvent` guarda los destinatarios en una segunda escritura no atómica
- `NewEventForm` y `EventCard` de agenda no tienen quien los use
- El chat no carga mensajes anteriores y «Equipo completo» no sigue altas ni bajas de la nómina
- Destinatarios de evento se listan sin su rol
- `parseLocalInput`/`toLocalInputValue` duplicados en agenda; `parseDateOnly`, en `filter-params.ts`
- El dashboard no muestra intentos de lead duplicado (decide la persona)
- `contact_person_categories` sin escritor: nadie asigna categorías a personas
- Un rubro de contactos nuevo sale gris: el color está fijo por nombre (decide la persona)
- Filtro por etiquetas en leads y tablero: `.in()` de ids sin cota
- `createLead` y `syncAuxPhones` ignoran errores de `lead_phones`; `vehicle_follow_ups` sigue en texto plano
- Favorito, tachado y etapa revalidan `/leads/{id}` y podrían reiniciar la carga progresiva de `/leads`; sin verificar
- El tablero de oportunidades no pagina (corte de 1000 sin aviso); `leads` sin índice por `created_at`
- El portal manda el `filename` de los documentos visibles, que puede nombrar proveedores (decide la persona)

## Interfaz y buscador

- Errores leídos como vacío (`?? []`/`?? 0`): flujos China y roles de fase, `getPipelines`, `equipo.ts`, `/configuracion/flujos`
- `can_access_vehicle_logistics` con error se lee como «sin acceso»
- El proxy lee un error de red en `getSessionUser` como sin sesión y redirige al login (decide la persona)
- `Modal` no mueve ni devuelve el foco ni declara `role="dialog"`; `Field` no asocia `<label>` y control
- `--color-ink-faint`, `.kicker` y `--color-rust` como texto quedan bajo 4,5:1 (decide la persona)
- `useFilterMemory` restaura sobre `?dvid=` y podría descartar un clic en cola; nunca medido
- El buscador global no busca cotizaciones ni catálogos archivados (decide la persona)
- Guías: si falla una imagen del cuerpo, lo ya subido queda huérfano (`article-form.tsx`)
- Guías: llevar `web-articles` a `storage_object_refcount` en vez del conteo local
- Las vistas `web.vehiculos_china/oficina` devuelven `fuel_type` y `condition` crudos

## Sitio público y portal

- Las solicitudes web sólo vencen cuando alguien llama a `web.solicitar_asesor`: no hay cron (decide la persona)
- `document_types.is_client_visible_allowed` no tiene pantalla y el seed lo trae en `false`: sin SQL el cliente no ve documentos

## Tests, CI y flujo

- Encender `DEPS_MENSUAL` y `KIT_SEMANAL` al cerrar la primera tanda; antes, probar que la tarea de deps pasa el hook (decide la persona)
- Sin e2e nocturno en `ci.yml`: la «noche roja» del orquestador no se dispara
- El CI no comprueba que una migración nueva vaya después de la última integrada (falta `orden-de-migraciones`)
- 40 usos de `waitForLoadState('networkidle')` en e2e
- `repuestos-costos.spec.ts` reportado inestable; sin verificar
- `selector-fecha-scroll.spec.ts` fuera del proyecto `movil` y sin caso de scroll táctil
- `CountryDialCodeSelect` sin e2e
- `test:e2e:dev` sigue con el problema del `--` al filtrar specs
- El generador de la semilla de referencia no está versionado (`supabase/seed/README.md`)
- ESLint no impide que `src/components/ui` importe de `@/features`
- Subir `@supabase/supabase-js` a 2.107 o más y `@supabase/ssr` a 0.12, y quitar `lockAcquireTimeout` (decide la persona)

## Código y textos

- Cuatro textos de pantalla nombran docs borrados: `china-quick-drawer-body.tsx`, `vehicle-web-showcase.tsx`, `sitio-web-screen.tsx`
  y `bulk-candidates-section.tsx` (cambiar el texto es un cambio de interfaz)
- Sin llamadores: `vehicle_transport_contact_options` y `getContactOptionsByPurpose`
- `p_eta_warn_days` y `app_settings.logistics_eta_warn_days` quedaron sin uso
- El aviso de flujos dice «no piden ningún documento» aunque cuenta cualquier requisito (`flow-model.ts`)
- Comentarios que afirman algo que el código no hace: restaurar «recalcula el precio» (`public-price-actions.ts`), el aviso de demora
  «agendado», el barrido de huérfanos del bucket `dealer` y `FLOW_CAPABILITIES` (no existen)
- El título de un caso de `trash-purge.sql-parity.test.ts` dice que `authenticated` no puede llamar `trash_purge_due`; puede
- El comentario de `lib/supabase/session.ts` dice cinco rutas públicas y son ocho
- `scripts/rbac-smoke.sh` escribe en la cabecera de `baseline-policies.sql` un diseño de RBAC que ya no está
