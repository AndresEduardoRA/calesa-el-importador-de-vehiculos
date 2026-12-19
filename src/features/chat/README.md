# Chat

Chat interno del equipo (`/chat` y widget flotante): directos y grupos, con fichas de evento, tarea, vehículo, lead y cotización.

## Propósito

Mensajería del equipo ligada a los registros del CRM. Desde una conversación se crean eventos y tareas, se referencian vehículos (sólo
USA), leads y cotizaciones, se responde citando y se editan o borran mensajes. Las fichas de evento y tarea se operan sin salir del hilo.

## Dónde está cada cosa

- `actions/`: conversaciones, mensajes, y crear evento o tarea desde el chat.
- `queries/`: `chat-conversations.ts` y `chat-messages.ts` (servidor); `chat-realtime.client.ts` (canal y re-consultas del browser).
- `lib/hydrate-messages.ts`: hidratación única de un lote de mensajes, para servidor y browser. `lib/event-visibility.ts`: regla de
  visibilidad del evento.
- `hooks/`: `use-chat-realtime.ts` (estado de `ChatProvider`, en el layout del dashboard; el sidebar lee de ahí su badge) y
  `use-ficha-live-sync.ts`.
- `components/`: `conversation-list/`, `message-timeline/`, `conversation-detail-panel/`, `widget/`.

## Invariantes de datos

- **La membresía la decide la RLS**: ninguna query ni action filtra a mano. «No sos miembro» y «no existe» dan el mismo `42501`.
- **Cada `GRANT UPDATE` es de columna**: `last_read_at` en membresías, `body` en mensajes, `name` e `is_everyone` en conversaciones. Sumar
  otra columna a un `.update()` rompe con `42501` aunque el valor no cambie (lo fija `lib/chat-column-update-grant.sql-parity.test.ts`).
- **Borrar un mensaje va por la RPC `delete_chat_message`** (autor o admin/owner): el `.update()` directo de `deleted_at` da `42501`
  ([`DECISIONES.md`](../../../docs/DECISIONES.md) › «Base, RLS y permisos»).
- **Bloqueado**: la base no le deja ni leer conversaciones, mensajes, eventos o tareas. Las actions que escriben directo en una tabla
  chequean `getCurrentProfile().is_blocked` antes, para dar un mensaje propio y no el genérico de RLS.
- **`createConversation` distingue los `42501` por el texto**: `assert_not_blocked()` y la puerta de «Equipo completo» comparten código.
- **Directo repetido**: `create_chat_conversation` devuelve el existente sin avisar, así que la UI dice «Abriste», no «creada».
- **«Equipo completo»** es la fila `is_everyone` (una sola, la crea admin u owner) y no admite `UPDATE`. Su membresía es la foto de todos los
  perfiles al crearla, incluidos bloqueados y dados de baja; altas y bajas posteriores no la cambian.
- **Renombrar**: sólo el creador de un grupo (sin atajo de admin); un directo no tiene `name` y se rotula con la contraparte.
- **Roster y candidatos no son lo mismo**: el selector para iniciar una conversación filtra inactivos y bloqueados; el roster de una
  conversación **no** puede filtrar bloqueados, porque `create_chat_event` cuenta a todos los miembros para decidir `public`.
- **El total de no leídos sale de `chat_unread_total()`**, no de la vista `chat_conversation_summaries` (cara: se lee en cada página). El
  criterio queda escrito dos veces en SQL; `CHAT-5` de `pnpm verify:leaks` lo ata.

## Fichas y permisos

Por qué postear una ficha concede lectura, y con qué límites: [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Leads, agenda, chat y
avisos».

- **Evento y tarea**: el `INSERT` exige que el remitente los alcance por reglas propias (`can_see_event_directly`/`can_see_task_directly`), y
  `can_access_event`/`can_access_task` lo vuelven a chequear al leer (revocable y retroactivo). Una tarea sólo la puede postear **su
  creador**; el responsable no. Una ficha alcanzada sólo por chat no se reenvía. Sin ese control, cualquiera se daba lectura (y en tareas,
  escritura) posteando el id ajeno en un grupo propio: la FK no pasa por RLS.
- **`visibility` del evento la calcula la RPC**, nunca el cliente: `public` saltea el chequeo de destinatarios. La regla está dos veces
  (`resolveChatEventVisibility` en TS, para la vista previa y la nota del panel, y `create_chat_event` en SQL); `pnpm verify:chat-visibility`
  las compara contra los grupos de `supabase/seed-demo/09_chat.sql`.
- **Vehículo, lead y cotización nunca dan acceso por chat.** El `INSERT` sólo valida que el remitente pueda verlos, y la hidratación corre
  bajo la RLS de quien mira: sin alcance, la tarjeta no muestra nada. No agregar un `can_access_vehicle`, `_lead` ni `_quote`.
- **El lead se hidrata desde `leads_safe`**, nunca de `leads`, y sólo con el nombre.
- **Tarjeta «sin datos» frente a huérfana**: sin acceso (o evento/tarea borrado), el embed viene **omitido**, nunca `null`, y dice «Ya no
  tenés acceso a este contenido.». La purga de la papelera pone `vehicle_id`/`quote_id` en `NULL`: se distingue por la columna y dice
  «Vehículo eliminado» / «Cotización eliminada». Por eso el `CHECK` admite esos `NULL` y exigir la referencia al insertar es trabajo del
  trigger `trg_chat_messages_require_ficha_ref`.

## Fichas operables

Tocar una ficha de evento o tarea abre `ChatFichaDrawer`, que monta los drawers de `agenda`: ver y cambiar estado, sin editar ni borrar.

- **Las dos fichas no se gatean igual.** `tasks: editar` incluye `can_access_task`: si la tarea cargó, quien mira puede marcarla, y por eso
  se pasa `canAccessViaChat`. `events: editar` es sólo creador o admin/owner: el resto ve el botón deshabilitado con motivo. Pasar siempre
  `currentProfile`; lo fija `agenda/lib/task-permissions.sql-parity.test.ts`.
- **«Ver en agenda» sólo si va a aparecer** (`agenda/lib/personal-agenda.ts`): leer por chat no mete el evento ni la tarea en la agenda de
  nadie. Si no, «No aparece en tu agenda personal.».
- **El cambio de estado se refleja por tres vías** que conviven: parche local en el hilo, pub-sub `emitFichaStatusChange` hacia el panel de
  detalle y, para las demás sesiones, realtime.
- En el widget, el Escape del panel cede ante `hasOpenModal()` y `hasOpenDrawer()`: sin eso un solo Escape cierra el drawer y minimiza.

Vehículo, lead y cotización abren `ChatVehicleView`, `ChatLeadView` y `ChatQuoteView`: piden el registro al abrirse y montan el quick-drawer
completo de su feature. El modal de referencias queda abierto para mandar varias seguidas: son filas sueltas, sin variante «batch» ni
mensaje multi-referencia.

## Realtime

- **Un solo canal**, `chat_messages` (`INSERT` y `UPDATE`, sin `filter`: la tabla no tiene columna de membresía y la RLS ya acota).
- **Esperar `auth.getSession()` y llamar `realtime.setAuth(token)` antes de suscribir.** Sin eso el join sale con el token por defecto y
  cada evento llega con `401` y `new: {}`, de forma permanente y sin error visible.
- **El evento es señal, no dato**: trae columnas crudas. Ante un `INSERT` se pide `fetchChatMessagesSince`; ante un `UPDATE`,
  `useFichaLiveSync` re-consulta por id los mensajes que ya están en pantalla (agrupado con `COALESCE_MS`).
- **Fichas en vivo**: triggers sobre `events` y `tasks` tocan `updated_at` del mensaje que las ancla; `events` y `tasks` no están publicadas.
  Por eso «(editado)» (`updated_at > created_at`) sólo se calcula para `kind = 'text'`.
- **Un borrado suave no se despacha a nadie** (`CHAT-12f`). Quien borra saca el mensaje y las citas a mano (`handleMessageDeleted`); las
  otras sesiones lo ven hasta recargar o reconectar. Borrar un **evento** sí llega (el trigger toca la ficha, que pasa a «sin acceso»);
  `delete_task` borra también el mensaje y no llega.
- **Al reconectar** (`onResync`) se re-pide la cola en vivo y las fichas del panel: `postgres_changes` no reenvía lo perdido.
- **Conversación «bajo la mirada»** = `?c=` en `/chat`, o la del widget (`setWidgetConversationId`): a ésa se le marca leído al llegar un
  mensaje.

## Responder y saltar a la cita

- `reply_to_message_id` es una FK y **la FK no pasa por RLS**: `reply_target_in_conversation` en la policy de `INSERT` impide citar un
  mensaje de otra conversación y filtrarlo. No mover ese control a la Server Action.
- La cita se hidrata **un solo nivel** y bajo la RLS de quien mira: omitida = «Mensaje eliminado»; si es una ficha que no alcanza, el mismo
  texto de «sin acceso» que la tarjeta.
- Saltar a un mensaje que no está cargado **reemplaza** la lista por una ventana alrededor (15 antes y 15 después). Mientras tanto no se
  agregan mensajes nuevos (quedaría un hueco) y «Volver a los mensajes recientes» recarga la cola.

## Formularios con `<form action>`

React 19 resetea los campos no controlados al terminar la action, también si devolvió `{error}`, y un `checked` controlado tampoco
sobrevive. Los checkboxes y radios de los modales son `sr-only` y el `FormData` lo alimenta un `<input type="text">` controlado por valor (ver
el [README de `agenda`](../agenda/README.md)). El composer sólo necesita un `<textarea>` controlado que no se vacíe al fallar.

**`disabled={pending}` no frena el doble clic** (dos `onSubmit` en el mismo tick creaban dos filas): los modales cortan con `submittingRef`.

## Widget y panel de detalle

Reglas de encaje del widget: [`DECISIONES.md`](../../../docs/DECISIONES.md) › «Interfaz».

- **No reusa `ChatScreen` ni `MessageTimeline`**: deciden una o dos columnas por el ancho del viewport y el panel es angosto. Compone
  `ConversationListLive` y `MessageList`.
- La lista queda montada (oculta por CSS); el hilo se monta con `key={conversationId}`, porque `MessageList` marca leído al montar (efecto
  con `[]`) y montado sigue marcando.
- Los modales de crear aceptan `onCreated`: en el widget refrescan y seleccionan sin navegar.
- El panel de detalle abre con `?info=` (`useUrlState`, superficial: sus datos ya vinieron con la página); es overlay hasta `xl` y después,
  tercera columna.

## Límites conocidos

- El realtime no escucha conversaciones ni membresías: un grupo sin mensajes no aparece solo en otra pestaña.
- Sin «cargar anteriores»: se ve la página inicial (`getChatMessages` ya acepta `beforeCreatedAt`) o la ventana del salto, que no se
  extiende.
- Sólo el composer de texto responde; las referencias y las fichas nuevas no reciben `replyToMessageId` (el esquema lo permite).
- Sin agregar ni quitar miembros, ni salir de una conversación (la policy permite borrar la membresía propia; falta la action).
- El roster del widget sale de `getChatConversationMembersClient`, sin `is_blocked`: no pinta el chip «Bloqueado» que sí pinta `/chat`.
- Referenciar vehículo sólo busca en `public.vehicles`; China y Oficina (`catalogo`) no.
- Sin buscador de conversaciones; el filtro Todos / No leídos / Grupos / Directos es sólo de cliente.
- `delete_task` y `reassign_task` no tienen UI (`reassignAgendaTask` existe en `agenda`); un `.update({ assignee_id })` directo da `42501`.

## Dependencias

- **`agenda`** (chat depende de agenda, nunca al revés): `EventQuickDrawer`, `TaskQuickDrawer`, `setEventStatus`, `setTaskStatus`, `useNow`,
  `lib/personal-agenda`, `lib/event-status`, `queries/event-recipients.client`. Un evento creado desde el chat es una fila de `events` como
  cualquier otra.
- **`vehiculos`**: `VehicleCombobox`, `VehicleQuickDrawer`. **`leads`**: `LeadCombobox`, `LeadQuickDrawer`, `queries/lead-detail.client`.
- **`cotizaciones`**: `QuoteReferenceCombobox`, `QuoteQuickDrawer`, `queries/quote-detail.client` (también el detalle del vehículo),
  `lib/quote-pairs` (una cotización dealer puede ser par, y la vista alterna entre las dos).
- **`auth`**: perfil, rol y bloqueo.
- Genéricos: `components/ui` (`Modal`, `Drawer`, `RoleBadge`), `hooks/use-url-state`, `hooks/use-focus-trap`,
  `lib/layout/chat-widget-open`.
