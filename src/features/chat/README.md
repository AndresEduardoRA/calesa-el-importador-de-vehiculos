# Chat

## Propósito

Chat interno del equipo: conversaciones directas y grupales, con mensajes de
texto y fichas de evento/tarea embebidas. Esta feature hoy tiene **lectura y
escritura de texto** — `queries/` para listar "mis conversaciones" (con
preview y no-leídos) y paginar los mensajes de una conversación, `actions/`
para enviar/editar/borrar mensajes de texto, marcar leído y crear
conversaciones. Crear eventos/tareas **desde** el chat, `*.client.ts`,
realtime y componentes quedan para prompts siguientes (ver
[Puntos de extensión](#puntos-de-extensión)).

El schema, la RLS y la RPC de creación viven en
`supabase/migrations/20260904010000_chat_interno.sql`,
`20260904020000_chat_is_everyone_role_gate.sql` y
`20260904030000_create_chat_conversation_rpc.sql` — están autodocumentados,
léanse ahí el porqué de cada policy. Los datos de prueba están en
`supabase/seed/09_chat.sql`.

## Estructura de carpetas

```
chat/
├── types.ts                          # ChatConversationListItem, ChatMessageWithRefs, ActionResult y sus Pick<>
├── lib/
│   └── conversation-display.ts       # getConversationDisplayName (puro)
├── queries/
│   ├── chat-conversations.ts         # getChatConversations (server-only)
│   └── chat-messages.ts              # getChatMessages (server-only, paginado)
└── actions/
    ├── conversation-actions.ts       # createConversation, markConversationRead
    └── message-actions.ts            # sendTextMessage, editMessage, deleteMessage
```

## Flujo de datos

**Listado de conversaciones** (`getChatConversations`): lee entera la vista
`chat_conversation_summaries`
(`supabase/migrations/20260904040000_chat_conversation_summaries.sql`), que
ya trae preview del último mensaje y no-leídos calculados en SQL —
`security_invoker`, correlacionado contra `auth.uid()` de la sesión, mismo
molde que `leads_safe`. No se pagina: es el conjunto de conversaciones donde
el usuario es miembro, ya acotado por la RLS de `chat_conversations` (unas
pocas decenas de filas). El nombre a mostrar (`display_name`) lo resuelve
`getConversationDisplayName` en TS: un directo no tiene `name` propio, se
rotula con `counterpart_name` que ya trae la vista.

**Mensajes de una conversación** (`getChatMessages`): pagina de verdad,
cursor por `created_at` (no `range()` por offset — un chat recibe mensajes
nuevos todo el tiempo y el offset se corre bajo los pies de la paginación).
Con la página de mensajes ya traída, tres consultas de seguimiento acotadas a
los ids de ESA página (`events`, `tasks`, `profiles` para remitentes, más una
cuarta para los `assignee_id` de las tareas) — la regla de CLAUDE.md de
"acotar una query de seguimiento a los ids de una página ya paginada", mismo
idioma que `logistica/queries/operations-board.ts`. `chat_messages.body` es
`NULL` para mensajes `kind = event/task` a propósito (el título vive en
`events.title`/`tasks.title`, ver el COMMENT de la tabla) — por eso hace
falta el join, no alcanza con leer `body`.

**Escritura** (`actions/`): `createConversation` envuelve
`create_chat_conversation` (`20260904030000`) sin reimplementar los dos
`INSERT` — si el directo ya existe, la RPC devuelve esa conversación en vez
de fallar, y el llamante recibe el id igual que si fuera nueva.
`markConversationRead`/`sendTextMessage`/`editMessage` son `.update()`/
`.insert()` directos, cada uno tocando solo la columna que el `GRANT` de
columna de `20260904010000` (sección 10) concede — `last_read_at` para
membresía, `body` para mensajes; cualquier otra columna en esos `.update()`
rompe con `42501` aunque el valor no cambie. `deleteMessage` pasa por
`delete_chat_message` (RPC): un `.update({ deleted_at })` directo viola RLS
siempre (la policy de SELECT exige `deleted_at IS NULL` y Postgres la aplica
también a la fila resultante del UPDATE). Ninguna action pre-chequea
membresía con una consulta aparte — deja que el `INSERT`/`UPDATE` la
resuelva vía RLS y traduce el `42501` resultante a un mensaje legible
(mismo error para "no sos miembro" y "conversación inexistente": son
indistinguibles bajo RLS a propósito). El único mensaje que SÍ se
pre-chequea es el de usuario bloqueado (`getCurrentProfile()`,
`@/features/auth/lib/auth`) — un `.insert()`/`.update()` directo no pasa por
`assert_not_blocked()` como sí lo hacen las RPC, así que sin ese chequeo
previo un bloqueado vería el genérico de RLS en vez de un mensaje propio.

## Componentes/hooks principales

Ninguno todavía — ver [Puntos de extensión](#puntos-de-extensión).

## Dependencias

- **`agenda`** — no importa nada de ahí directamente, pero comparte el mismo
  `EventRow`/`FollowUpStatus` de `@/types/database` para tipar la ficha de
  evento embebida en un mensaje.
- **`auth`** — `getCurrentProfile()` (`@/features/auth/lib/auth`) para
  resolver el usuario actual y su `is_blocked` en las actions que escriben
  directo sobre una tabla (no las que pasan por RPC, que ya lo resuelven
  solas).
- **`@/types/database`** — `ChatConversation*`, `ChatMessage`, `Task`,
  `ChatConversationSummary`, `EventRow`, `FollowUpStatus`, `Profile`.
- RLS de `chat_conversations`/`chat_conversation_members`/`chat_messages`/
  `tasks` (`20260904010000_chat_interno.sql`) — ninguna query/action de acá
  filtra a mano por membresía, la RLS ya lo hace.

## ⚠️ Evento privado creado desde el chat es invisible para el resto de los miembros

Todavía no se puede crear un evento desde el chat (es el próximo prompt), pero
cuando exista: un evento con `visibility = 'private'` posteado como mensaje
`kind = 'event'` no va a resolver ficha para nadie más que su creador —
`"events: leer"` no sabe nada de membresía al chat. Mismo problema que
`tasks.assignee_id` permitiendo reasignar fuera de la conversación. Las dos
notas, con el razonamiento completo, están juntas en
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-04--chat_conversationsis_everyone-quedó-sin-dueño-gate-de-rol-en-vez-de-seed).

## Puntos de extensión

- **Crear eventos/tareas desde el chat**: mensajes `kind = 'event'`/`'task'`
  — tiene decisiones propias sobre la regla `visib` del prototipo (quién
  tiene que poder ver la ficha) y sobre el gap anotado arriba.
- **Realtime**: `queries/*.client.ts` suscrito a `chat_messages`/
  `chat_conversation_members` (ambas ya están en `supabase_realtime`, ver
  `20260904010000`) — mismo patrón que
  `notificaciones/queries/notifications.client.ts`. Se dejó fuera de este
  prompt a propósito: una suscripción sin componente que la consuma no se
  puede verificar de verdad.
- **UI**: sidebar con `getChatConversations`, vista de conversación con
  `getChatMessages` + carga de mensajes anteriores vía `beforeCreatedAt`,
  formularios atados a `sendTextMessage`/`editMessage`.
- **Salir de una conversación**: `"chat_conversation_members: eliminar"` ya
  lo permite (`member_id = auth.uid()`, creador incluido); falta la action.
  `chat_conversation_summaries` ya exige membresía real
  (`20260904050000`), así que una vez que exista esa action el ex-miembro
  deja de ver la conversación de inmediato, sin trabajo extra.
- **Borrado suave de tareas**: `delete_task` (RPC, ya existe en
  `20260904010000`) — queda para cuando haya tareas creadas desde el chat.
