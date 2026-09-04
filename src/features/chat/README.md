# Chat

## Propósito

Chat interno del equipo: conversaciones directas y grupales, con mensajes de
texto y fichas de evento/tarea embebidas. Esta feature hoy es **solo la capa
de lectura** — `queries/` para listar "mis conversaciones" (con preview y
no-leídos) y paginar los mensajes de una conversación. Sin `actions/`, sin
`*.client.ts`, sin realtime, sin componentes todavía (ver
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
├── types.ts                          # ChatConversationListItem, ChatMessageWithRefs y sus Pick<>
├── lib/
│   └── conversation-display.ts       # getConversationDisplayName (puro)
└── queries/
    ├── chat-conversations.ts         # getChatConversations (server-only)
    └── chat-messages.ts              # getChatMessages (server-only, paginado)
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

## Componentes/hooks principales

Ninguno todavía — ver [Puntos de extensión](#puntos-de-extensión).

## Dependencias

- **`agenda`** — no importa nada de ahí directamente, pero comparte el mismo
  `EventRow`/`FollowUpStatus` de `@/types/database` para tipar la ficha de
  evento embebida en un mensaje.
- **`@/types/database`** — `ChatConversation*`, `ChatMessage`, `Task`,
  `ChatConversationSummary`, `EventRow`, `FollowUpStatus`, `Profile`.
- RLS de `chat_conversations`/`chat_conversation_members`/`chat_messages`/
  `tasks` (`20260904010000_chat_interno.sql`) — ninguna query de acá filtra
  a mano por membresía, la RLS ya lo hace.

## Puntos de extensión

- **Enviar mensaje, marcar leído, crear conversación**: `actions/` — el RPC
  `create_chat_conversation` ya existe (`20260904030000`), falta el wrapper
  `'use server'`. Marcar leído es un `update` de
  `chat_conversation_members.last_read_at` (columna con GRANT explícito, ver
  la migración base).
- **Realtime**: `queries/*.client.ts` suscrito a `chat_messages`/
  `chat_conversation_members` (ambas ya están en `supabase_realtime`, ver
  `20260904010000`) — mismo patrón que
  `notificaciones/queries/notifications.client.ts`. Se dejó fuera de este
  prompt a propósito: una suscripción sin componente que la consuma no se
  puede verificar de verdad.
- **UI**: sidebar con `getChatConversations`, vista de conversación con
  `getChatMessages` + carga de mensajes anteriores vía `beforeCreatedAt`.
- **Borrado suave**: `delete_chat_message`/`delete_task` (RPC, ya existen en
  `20260904010000`) — quedan para cuando haya `actions/`.
