# Chat

## Propósito

Chat interno del equipo: conversaciones directas y grupales, con mensajes de
texto y fichas de evento/tarea embebidas. Esta feature tiene **toda la capa
de datos** — `queries/` para listar "mis conversaciones" (con preview y
no-leídos) y paginar los mensajes de una conversación, `actions/` para
enviar/editar/borrar mensajes de texto, marcar leído, crear conversaciones y
crear un evento/tarea de agenda desde un mensaje — y `/chat` es una pantalla
**interactiva**: escribir, marcar leído y recibir mensajes en vivo por
realtime. Crear evento/tarea desde el chat, nueva conversación y la vista
`widget` del prototipo quedan para prompts siguientes (ver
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
├── types.ts                          # tipos de queries/actions y sus Pick<>
├── lib/
│   ├── conversation-display.ts       # getConversationDisplayName (puro)
│   ├── event-visibility.ts           # resolveChatEventVisibility (puro, con .test.ts)
│   └── hydrate-messages.ts           # hydrateChatMessages (puro salvo el cliente que recibe)
├── hooks/
│   └── use-chat-realtime.ts          # useChatRealtime (client) — el canal único de la sesión
├── queries/
│   ├── chat-conversations.ts         # getChatConversations, getChatUnreadTotal (server-only)
│   ├── chat-messages.ts              # getChatMessages (server-only, paginado)
│   └── chat-realtime.client.ts       # subscribeToChatMessages, getChatUnreadTotalClient, fetchChatMessagesSince
└── actions/
    ├── conversation-actions.ts       # createConversation, markConversationRead
    ├── message-actions.ts            # sendTextMessage, editMessage, deleteMessage
    ├── event-actions.ts              # createChatEvent
    └── task-actions.ts               # createChatTask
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

**Total de no-leídos para el badge del sidebar** (`getChatUnreadTotal`): NO
usa `getChatConversations()`/`chat_conversation_summaries` — esa vista trae,
por conversación, cuatro `LEFT JOIN LATERAL` (contraparte, último mensaje,
membresía, no-leídos) para armar el listado completo, y el badge del chrome
(se lee en **cada** página del dashboard, no solo en `/chat`) solo necesita
un entero. `chat_unread_total()` (RPC, `20260904100000`, `SECURITY INVOKER`)
tiene solo el `JOIN LATERAL` de no-leídos, sumado en una sola fila. Se
descartó a propósito repetir el patrón de
`agenda/queries/agenda-calendar.ts#getAgendaHeaderCounts` (N `{ count:
'exact', head: true }`, una por conversación): el corte de no-leído es
correlacionado por fila (`created_at` contra el `last_read_at` DE ESA
membresía, no un rango fijo como en agenda), y el propio comentario de
`chat_conversation_summaries` ya había rechazado esa forma para este mismo
problema — "N queries... son N round-trips para algo trivial en SQL".

**Realtime** (`chat-realtime.client.ts` + `hooks/use-chat-realtime.ts`): un
solo canal por sesión — `chat_messages` completo (`INSERT`+`UPDATE`, sin
`filter`: no hay columna de membresía en la tabla para filtrar server-side,
la RLS `is_chat_member` ya acota qué llega a cada suscriptor, costo
documentado y aceptado en `20260904010000` §11; `UPDATE` cubre el borrado
suave, que llega con la fila completa por el mismo motivo). `useChatRealtime`
expone `onMessage` como un **suscribite-con-callback**, no un valor reactivo:
la fila cruda no trae `sender_name`/`event`/`task` resueltos (
`postgres_changes` solo manda columnas de la tabla), así que quien la
consume la usa como señal de "hay algo nuevo" y pide `fetchChatMessagesSince`
(gemela de `getChatMessages`, hacia adelante y contra el browser) para
traer la tanda ya hidratada — la hidratación (eventos/tareas/remitentes) se
extrajo a `lib/hydrate-messages.ts` para que `getChatMessages` (server) y
`fetchChatMessagesSince` (client) no dupliquen las tres consultas de
seguimiento.

**Trampa real, encontrada en la propia verificación**: la primera versión de
`subscribeToChatMessages` abría el canal antes de esperar
`supabase.auth.getSession()`, así que el join salía con el token por defecto
del cliente recién creado — cada `postgres_changes` volvía con
`{"errors":["Error 401: Unauthorized"]}` y `new: {}` vacío, **persistente**
(no una carrera: se probó esperando varios segundos igual sin efecto), para
cualquier usuario (emisor incluido). Solo se vio conectando dos sesiones
reales y mirando el payload crudo por consola — nunca se hubiera encontrado
leyendo el código. Arreglo: esperar la sesión y llamar
`supabase.realtime.setAuth(token)` antes de crear el canal.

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

**Crear evento/tarea desde el chat** (`createChatEvent`/`createChatTask`):
envuelven `create_chat_event`/`create_chat_task`
(`20260904060000_chat_create_event_task_rpcs.sql`) — hasta 3 escrituras
(`events`, `event_recipients` si corresponde, `chat_messages`) o 2
(`tasks`, `chat_messages`) en una sola transacción, mismo motivo que
`createConversation`: una escritura parcial deja un evento/tarea huérfano
que nadie pidió. La `visibility` del evento (traducción de la regla `visib`
del prototipo, `chat/lib/event-visibility.ts#resolveChatEventVisibility`,
función pura con sus propios tests) la recalcula la RPC en SQL a partir de
datos reales del servidor — nunca la manda el cliente, porque `'public'`
saltea cualquier chequeo de destinatario en `"events: leer"` y aceptarlo tal
cual sería una escalación de privilegio. Un evento posteado en una
conversación es legible por todos sus miembros sin importar su
`visibility`/`event_recipients` gracias a `can_access_event` — un helper de
RLS calcado de `can_access_task`, sumado a `"events: leer"`.

**Esa frase tiene una precondición, y llegó tarde**: la ficha solo concede
acceso si **quien la posteó** ya alcanzaba el evento por reglas propias. Sin
eso, cualquier asesor creaba un grupo propio, insertaba ahí un mensaje
`kind = 'event'` con el `event_id` de un evento ajeno (la verificación de una
FK no pasa por RLS) y se autoconcedía lectura — y con `task_id`, lectura **y
escritura**. Cerrado en `20260904070000` por los dos lados: un gate en
`"chat_messages: insertar"` (`can_see_event_directly`/`can_see_task_directly`)
y el mismo chequeo dentro de `can_access_event`/`can_access_task`, que es el
que lo hace retroactivo y revocable. Consecuencia visible: **no se puede
reenviar una ficha que solo alcanzás POR otra ficha**; reenviar algo que ya
veías por tu cuenta sí. Detalle e incidente completo en
[DECISIONES.md](../../../docs/DECISIONES.md).

Lo que `visibility`/`event_recipients` sí gobiernan en exclusiva es **la
agenda personal**, y para eso hay una vista aparte (`events_agenda`,
`20260904080000`): la rama `can_access_event` abre la ficha en el chat, no
mete el evento en el calendario de nadie.

`create_chat_task` valida que el responsable sea miembro de la conversación
(o el propio creador, "Solo yo"), y desde `20260904090000` esa validación ya
no vive solo en la RPC: `tasks.assignee_id` salió del `GRANT UPDATE` (era una
columna que otorga permisos y era escribible directo por PostgREST) y su
único camino de escritura es `reassign_task`.

Detalle completo y las opciones descartadas en
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-04--crear-eventotarea-desde-el-chat-la-regla-visib-can_access_event-en-vez-de-forzar-recipients-y-por-qué-las-rpc-recalculan-visibility-en-sql).

## Componentes/hooks principales

`/chat` (`src/app/(dashboard)/chat/page.tsx`, gate `requireProfile()` sin rol
especial) es mayormente Server Components — el límite cliente/servidor se
trazó lo más adentro posible, no se convirtió la pantalla entera:

```
components/
├── chat-provider.tsx                  # 'use client' — contexto de useChatRealtime, montado en (dashboard)/layout.tsx
├── chat-screen.tsx                    # servidor — 2 columnas + toggle mobile por `?c=`
├── conversation-list/
│   ├── conversation-list.tsx          # servidor — header "Chat" + estado vacío
│   ├── conversation-list-live.tsx     # 'use client' — preview/no-leídos reactivos
│   ├── conversation-list-item.tsx     # presentacional — fila: avatar, nombre, preview, hora, badge
│   └── index.ts
└── message-timeline/
    ├── message-timeline.tsx           # servidor — header + estado vacío sin selección
    ├── message-list.tsx               # 'use client' — mensajes en vivo, marca leído
    ├── message-composer.tsx           # 'use client' — textarea + enviar
    ├── message-bubble.tsx             # presentacional — burbuja de texto, propia vs ajena
    ├── message-card.tsx               # presentacional — ficha evento/tarea: resuelta y "sin datos"
    └── index.ts
```

La conversación activa se resuelve dos veces, para dos propósitos: la página
sigue leyendo `searchParams.c` en el servidor para su fetch inicial (nuqs no
corre en un Server Component), y `useChatRealtime` (`hooks/`) lee el mismo
param del lado del cliente con `useQueryState('c', parseAsString)` de
**nuqs** — la reconciliación con la convención del repo — para saber qué
conversación está "abierta" a efectos de realtime/marcar-leído. No hace
falta pasarle el valor por prop: nuqs ya lee la URL actual al montar, y
coincide con lo que usó el servidor porque es la misma URL. El corte
mobile/desktop sigue siendo CSS puro (`hidden lg:flex` según haya o no `c`).

`MessageCard` distingue el mensaje con ficha resuelta del caso "sin datos"
(evento/tarea al que el visor ya no puede acceder, ver el flujo de datos más
arriba) por la presencia de `message.event`/`.task`, no por su valor: la
prop viene _omitida_, nunca en `null`. El tratamiento visual del estado
(`FollowUpStatus`) se reusa de `agenda/lib/event-status.ts#EVENT_STATUS_TREATMENT`
en vez de reinventarlo — es el mismo enum para evento y tarea.

`message-composer.tsx` replica el arreglo de React 19 de
`agenda/components/agenda-parts/event-form-fields.tsx`: `sendTextMessage`
nunca tira (siempre `{ok}`/`{error}`), así que un `<form action={fn}>`
"termina bien" para React tanto si hubo error como si no, y resetea los
campos **no controlados** al terminar. `body` es un `<textarea>` controlado
por `value`/`onChange` — sobrevive al reset porque React lo reescribe en
cada render — así que alcanza con no vaciarlo en la rama de error; no hizo
falta el puente de input de texto que sí necesitaron `visibility`/
`recipients` en agenda (eso era por `checked`, acá es un solo campo de
texto). Los botones "Evento"/"Tarea" de la barra de acciones del prototipo
no se pintan todavía: un botón visible que no abre nada confunde más que no
tenerlo.

## Dependencias

- **`agenda`** — no importa nada de ahí directamente, pero comparte el mismo
  `EventRow`/`FollowUpStatus` de `@/types/database` para tipar la ficha de
  evento embebida en un mensaje, y la misma tabla `events` (un evento creado
  desde el chat es una fila de `events` como cualquier otra; `agenda` la ve
  en su calendario igual que a las que crea `agenda/actions.ts#createEvent`).
- **`auth`** — `getCurrentProfile()` (`@/features/auth/lib/auth`) para
  resolver el usuario actual y su `is_blocked` en las actions que escriben
  directo sobre una tabla o llaman a una RPC sin ese chequeo propio (las que
  sí lo tienen — `createConversation`, `deleteMessage` — no la llaman).
- **`@/types/database`** — `ChatConversation*`, `ChatMessage`, `Task`,
  `ChatConversationSummary`, `EventRow`, `EventVisibility`, `FollowUpStatus`,
  `Profile`.
- RLS de `chat_conversations`/`chat_conversation_members`/`chat_messages`/
  `tasks`/`events`/`event_recipients` — ninguna query/action de acá filtra a
  mano por membresía, la RLS (incluido `can_access_event`,
  `20260904060000`) ya lo hace.

## Puntos de extensión

- **Crear evento/tarea desde el chat**: `createChatEvent`/`createChatTask` ya
  existen (`actions/`), pero no tienen formulario/modal todavía — los
  botones "Evento"/"Tarea" de la barra de acciones no se pintan a propósito
  (ver Componentes/hooks). Ese modal es el lugar natural para que
  `resolveChatEventVisibility()` haga de preview en vivo (mismo rol que
  `EVENT_VISIBILITY_TREATMENT` en `agenda/lib/` para las etiquetas), aunque
  la RPC igual recalcula todo del lado del servidor.
- **Cargar mensajes anteriores**: `getChatMessages` ya soporta
  `beforeCreatedAt`; la pantalla actual solo pide la página inicial (`limit`
  default), sin botón/scroll infinito para pedir la siguiente.
- **Buscador, tabs y nueva conversación en el listado**: el prototipo los
  tiene; esta pasada no — crear conversación en particular necesita un
  selector de miembros, trabajo de una ronda propia.
- **Panel de miembros / eventos y tareas de la conversación**: el drawer
  lateral del prototipo (`verPanel`) no se tradujo.
- **Salir de una conversación**: `"chat_conversation_members: eliminar"` ya
  lo permite (`member_id = auth.uid()`, creador incluido); falta la action.
  `chat_conversation_summaries` ya exige membresía real
  (`20260904050000`), así que una vez que exista esa action el ex-miembro
  deja de ver la conversación de inmediato, sin trabajo extra.
- **Borrado suave de tareas/eventos**: `delete_task` (RPC, ya existe en
  `20260904010000`) y `delete_event` (`20260902040000`) — queda un
  wrapper `'use server'` para cuando haga falta borrar una tarea/evento
  creado desde el chat.
- **Reasignar una tarea**: `reassign_task` (RPC, `20260904090000`) — mismo
  caso, falta el wrapper `'use server'`. No es opcional pasar por ahí:
  `tasks.assignee_id` ya no está en el `GRANT UPDATE`, así que un
  `.update({ assignee_id })` directo falla con `42501` (mismo modo de fallo
  que `member_id` en `chat_conversation_members`).
