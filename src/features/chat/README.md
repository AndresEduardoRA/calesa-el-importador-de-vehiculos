# Chat

## Propósito

Chat interno del equipo: conversaciones directas y grupales, con mensajes de
texto y fichas de evento/tarea embebidas. Esta feature tiene **toda la capa
de datos** — `queries/` para listar "mis conversaciones" (con preview y
no-leídos) y paginar los mensajes de una conversación, `actions/` para
enviar/editar/borrar mensajes de texto, marcar leído, crear conversaciones y
crear un evento/tarea de agenda desde un mensaje — y `/chat` es una pantalla
**interactiva**: escribir, marcar leído, recibir mensajes en vivo por
realtime, crear un evento o una tarea desde un modal (botones "Evento"/
"Tarea" del composer, o "convertir en tarea" bajo un mensaje de texto
existente), y crear conversaciones nuevas (directo, grupo, y "Equipo
completo" para admin/owner). Además, la vista `widget` del prototipo — la
burbuja flotante de 56px + panel compacto, disponible en cualquier ruta del
dashboard salvo `/chat` mismo — ya está construida (ver [Componentes/hooks
principales](#componenteshooks-principales)). Con esto, "Chat interno"
queda cerrado como frente: lo que sigue sin construir está listado
explícitamente en [Puntos de extensión](#puntos-de-extensión), a propósito,
para no tener que redescubrirlo.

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
│   ├── conversation-rule-text.ts     # describeConversationEventRule (puro, con .test.ts) — nota del pie del panel de detalle
│   ├── hydrate-messages.ts           # hydrateChatMessages (puro salvo el cliente que recibe)
│   ├── apply-ficha-status-change.ts  # applyFichaStatusChange (puro) — parchea .event/.task.status tras "marcar hecho"
│   └── constants.ts                  # DEFAULT_MESSAGE_LIMIT, MAX_AGENDA_ITEMS
├── hooks/
│   ├── use-chat-realtime.ts          # useChatRealtime (client) — el canal único de la sesión
│   └── use-ficha-live-sync.ts        # useFichaLiveSync (client) — re-consulta las fichas en pantalla cuando llega la señal
├── queries/
│   ├── chat-conversations.ts         # getChatConversations, getChatUnreadTotal, getChatConversationMembers, getChatConversationCandidates, getChatConversationRoster (server-only)
│   ├── chat-messages.ts              # getChatMessages, getChatConversationAgendaItems (server-only)
│   └── chat-realtime.client.ts       # subscribeToChatMessages, getChatUnreadTotalClient, fetchChatMessagesSince, fetchChatMessagesByIds + gemelas client-side de las 4 de arriba (para el widget)
└── actions/
    ├── conversation-actions.ts       # createConversation, createEveryoneConversation, markConversationRead, renameConversation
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
documentado y aceptado en `20260904010000` §11). `useChatRealtime`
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

**Corrección sobre el borrado suave, y de dónde sale la señal de las
fichas**: el texto anterior de esta sección (y el comentario de
`subscribeToChatMessages`) decían que el `UPDATE` del canal cubría el borrado
suave, "que llega con la fila completa". **No lo cubre, y no puede.**
`realtime.build_prepared_statement_sql` arma por suscriptor un
`select exists(select 1 from <tabla> where <pk> = <valor>)` contra la tabla
real, y `"chat_messages: leer"` exige `deleted_at IS NULL`: una fila recién
borrada en suave no la ve nadie, así que ese cambio no se despacha a ningún
suscriptor (verificado contra la base local, fijado en `CHAT-12f` de
`leak-guardrails-smoke.sql`). Lo que sí llega por `UPDATE` es todo lo que
deja la fila legible — una edición de `body`, y desde `20260908140000` **el
estado de las fichas de evento/tarea**: un trigger `AFTER UPDATE` sobre
`events`/`tasks` marca (`updated_at = now()`) el `chat_messages` que ancla la
ficha, y esa tabla ya está publicada con el reparto correcto (los miembros de
la conversación, vía `"chat_messages: leer"` — ni uno más). Se descartó
publicar `events`/`tasks`: su RLS reparte mucho más ancho que el hilo (medido
sobre el seed: 7 de 8 usuarios para una ficha de un grupo de 3) y mete
`can_access_event`/`can_access_task` en el camino caliente de todo el
realtime del proyecto. Detalle, el límite del borrado y las opciones
descartadas en
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-08--fichas-de-eventotarea-en-vivo-la-señal-viaja-por-chat_messages-no-publicando-eventstasks).

`useFichaLiveSync` (`hooks/`) es quien consume esa señal, compartido por el
hilo y por el panel de detalle: **la suscripción es señal, no dato** — el
payload de `postgres_changes` solo trae columnas de `chat_messages`
(`event_id`, `task_id`), nunca el `status`/`title` del evento o la tarea, así
que lo que se muestra sale de `fetchChatMessagesByIds`, acotada a los ids ya
en pantalla y corrida bajo la RLS de quien mira. No abre canal propio: un
hilo con 30 fichas sigue teniendo una sola suscripción.

**Reconexión**: `postgres_changes` no reenvía lo que pasó con el socket
caído. `subscribeToChatMessages` avisa (`onResync` → `onReconnect` del
contexto) cuando el canal vuelve a `SUBSCRIBED` después del primer join; el
hilo re-pide la cola en vivo entera (recupera de una vez mensajes perdidos y
estados de ficha) y el panel de detalle re-consulta sus fichas.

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

**El modal** (`ChatCreateModal`, ver Componentes/hooks) necesita el roster de
la conversación abierta — `getChatConversationMembers(conversationId,
excludeProfileId)`, nueva en `chat-conversations.ts` — para el checklist y
para alimentar `resolveChatEventVisibility` como vista previa en vivo. **A
propósito NO filtra `is_blocked`**, a diferencia del picker de destinatarios
de agenda (`agenda-calendar.ts`): `create_chat_event` arma `v_member_ids` con
TODOS los miembros de la conversación, bloqueados incluidos, y "todos
marcados" (el umbral que decide `public`) se mide contra ese conjunto
completo — filtrar a un miembro bloqueado del roster habría hecho imposible
alcanzar `public` en cualquier grupo que tenga uno, y la vista previa habría
mentido. Encontrado corriendo la propia verificación de esta ronda (un grupo
con `bloqueado@importadora.bo` como miembro daba `selected` en vez de
`public` con "todos" tildados), no leyendo el código.

**Paridad TS↔SQL de la regla de visibilidad** — corrección sobre un
precedente que resultó no ser tal: `pnpm verify:formulas`
(`scripts/verify-formula-parity.ts`) no compara TS contra SQL pese al
nombre — compara la MISMA función TS alimentada por dos fuentes de datos.
`scripts/verify-chat-event-visibility-parity.ts` (`pnpm
verify:chat-visibility`) es el primer comparador TS-contra-SQL real de este
repo: dentro de `begin;...rollback;`, llama a `create_chat_event` de verdad
contra conversaciones reales del seed (Equipo completo / Logística) para los
tres resultados posibles (`public`/`selected`/`private`), más la frontera
real que hace falta cruzar aparte — Equipo completo con ALGUNOS (no todos)
marcados, que tiene que dar `selected`, no `public` — y compara
`events.visibility` contra `resolveChatEventVisibility()` en TS. La
membresía (`EQUIPO_OTHERS`/`LOGISTICA_OTHERS`) se deriva de la base dentro
de la misma transacción, no viene hardcodeada: si `09_chat.sql` cambia quién
integra esos grupos, el script no se degrada en silencio a otro caso que
igual pase — un guard aborta fuerte si la membresía real ya no alcanza para
recortar un subconjunto parcial. Corre junto a `pnpm verify:leaks`, que
también ganó una aserción (CHAT-5) comparando `chat_unread_total()` contra
`SUM(unread_count)` de `chat_conversation_summaries` — el criterio de
no-leído está escrito dos veces en SQL y nada más lo ataba.

**Crear conversaciones** (`createConversation`/`createEveryoneConversation`):
`createConversation` envuelve `create_chat_conversation` (`20260904030000`)
sin reimplementar sus dos `INSERT` (ver arriba). `createEveryoneConversation`
(nueva) es la acción admin/owner-only que `20260904020000` dejó anotada como
pendiente — COMPONE `createConversation` en vez de reimplementarla: resuelve
"todos los perfiles" con una lectura propia de `profiles` (sin filtrar
`is_active`/`is_blocked` — el propio seed de "Equipo completo" incluye tanto
a un bloqueado como a un dado de baja en su membresía real, así que filtrar
cualquiera de los dos acá adivinaría en contra de ese precedente) y le pasa
esos ids a `createConversation({kind: 'group', name: 'Equipo completo',
memberIds, isEveryone: true})`, heredando gratis su traducción de errores.
`getChatConversationCandidates` (roster para elegir con quién empezar un
directo o armar un grupo) SÍ filtra `is_active`/`is_blocked` — a propósito
distinto de `getChatConversationMembers`: acá no hay membresía previa que
preservar, y no tiene sentido invitar a alguien que no puede participar
ahora.

**Bug real, encontrado verificando "bloqueado a mitad de sesión"**:
`createConversation` traducía CUALQUIER `42501` de la RPC al mensaje de
"Solo un admin o dueño puede crear Equipo completo" — pero `assert_not_blocked()`
(que la RPC llama primero, antes de cualquier lógica de `is_everyone`)
también lanza `42501` con el mismo código. Un usuario bloqueado creando un
grupo común veía el mensaje equivocado. El comentario original asumía
"único 42501 posible acá" — asunción falsa, no verificada hasta esta ronda.
Arreglado distinguiendo por el TEXTO del mensaje (estable, la propia función
lo fija), no solo por el código de error.

**La dedup del directo, sin agregar campos nuevos**: `create_chat_conversation`
sigue sin poder distinguir "creó" de "dedupeó" un directo existente — mismo
`RETURNS uuid`, mismo camino de retorno en los dos casos, por diseño (su
propio comentario dice que el llamante no necesita distinguirlos). La UI
nunca afirma "creada": solo abre la conversación resultante
(`toast.success('Abriste la conversación.')`, cierto en los dos casos,
seguido de `router.push`). "Nuevo grupo"/"Equipo completo" sí son siempre
creación real, así que ahí el toast dice "creado".

**Hallazgo documentado, no arreglado esta ronda**: la suscripción realtime
(`useChatRealtime`) es sobre `chat_messages` únicamente. Confirmado con dos
sesiones Playwright: una conversación nueva sin ningún mensaje todavía no
dispara nada en ese canal, así que una segunda pestaña con `/chat` ya
abierto no ve aparecer un grupo recién creado sin recargar. La propia
pestaña que crea sí lo ve, porque navega (`router.push`) y eso fuerza un
fetch fresco de `getChatConversations()`. Agregar una segunda suscripción
sobre `chat_conversations`/`chat_conversation_members` queda para cuando
haga falta sincronía real entre pestañas. La misma limitación aplica al
widget flotante (abajo): un grupo nuevo tampoco aparece solo en el panel de
otra pestaña.

**El widget introduce un hueco real en `useChatRealtime`, cerrado
generalizando el hook, no parchando por fuera**: `openConversationId` era
`pathname === '/chat' ? c : null` — la única superficie que antes podía
tener una conversación "bajo la mirada" a efectos de marcar-leído
automático al llegar un mensaje. Con una conversación abierta en el widget,
en cualquier ruta que no sea `/chat`, el efecto de arribo de mensaje seguía
cayendo a `refreshUnread()` (contando el mensaje como no leído) un instante
antes de que el `markRead` propio de `MessageList` lo corrigiera — un
parpadeo del badge, cosmético pero real. Arreglo: nuevo
`widgetConversationId`/`setWidgetConversationId` en `ChatRealtimeState`, y
el ref que alimenta la suscripción pasa a rastrear `openConversationId ??
widgetConversationId`. Se descartó que el widget duplicara la lógica de
mark-read-al-llegar por su cuenta (vía su `onMessage` ya expuesto): la
pregunta "¿qué conversación tiene alguien bajo la mirada ahora mismo?" es
una sola, generalizar el primitivo compartido es más simple que mantener
dos versiones de la misma idea.

**Panel de detalle de la conversación** (`getChatConversationRoster` +
`getChatConversationAgendaItems`): dos queries nuevas, ninguna reemplaza a
las que ya existían. `getChatConversationRoster` trae el roster COMPLETO
(incluye a quien pide, con `role`/`is_blocked`/`is_active`) — distinto a
propósito de `getChatConversationMembers` (excluye al que pide, sin esas
columnas, y sigue alimentando solo el checklist de `ChatCreateModal`; no se
tocó su contrato). `getChatConversationAgendaItems` reusa
`hydrateChatMessages` sobre los `chat_messages` de kind `event`/`task` de
esa conversación (`.eq('conversation_id', …)`, ya acotado a una sola
conversación — `.limit(MAX_AGENDA_ITEMS)` es un tope defensivo, no
paginación) y descarta las fichas que no hidrataron: eso pasa cuando
`can_access_event`/`can_access_task` ya no habilita a quien mira (un evento
que era público y volvió a privado, por ejemplo), y en un panel-resumen no
hay nada que mostrar ahí — a diferencia de `MessageCard`, que en el hilo sí
pinta el placeholder "ya no tenés acceso". La nota de regla del pie del
panel (`describeConversationEventRule`, `chat/lib/conversation-rule-text.ts`)
no reimplementa la regla de visibilidad una tercera vez: para un grupo,
arma el mismo input que usa `ChatCreateModal` por default (todos los
miembros marcados) y se lo pasa a `resolveChatEventVisibility`/
`explainChatEventVisibility`, ya existentes y testeadas.

**Renombrar un grupo** (`renameConversation`, ausente del prototipo):
`chat_conversations` ya tenía `GRANT UPDATE (name, is_everyone)` desde
`20260904010000` — no hubo que abrirlo. Lo que faltaba era que
`"chat_conversations: editar"` no distinguía `is_everyone`, así que el
creador de "Equipo completo" (admin/owner por construcción) podía
renombrarla igual que cualquier otro grupo suyo. `20260905030000` agrega
`AND NOT is_everyone` al `WITH CHECK` — la fila `is_everyone = true` queda
no-editable, no solo no-renombrable. `USING` sigue sin rama admin/owner
(igual que el resto de la tabla), así que "admin y dueño no renombran
grupos ajenos" ya se cumplía sin código nuevo. Un directo tampoco necesitó
SQL nuevo: `chat_conversations_name_chk` ya exige `name IS NULL` para
`kind = 'direct'`. Detalle completo, incluida la corrección de la premisa
de que el GRANT no existía, en
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-05--panel-de-detalle-de-la-conversación--renombrar-grupo-equipo-completo-deja-de-ser-editable-no-solo-no-renombrable).

## Componentes/hooks principales

`/chat` (`src/app/(dashboard)/chat/page.tsx`, gate `requireProfile()` sin rol
especial) es mayormente Server Components — el límite cliente/servidor se
trazó lo más adentro posible, no se convirtió la pantalla entera:

```
components/
├── chat-provider.tsx                  # 'use client' — contexto de useChatRealtime, montado en (dashboard)/layout.tsx
├── chat-screen.tsx                    # servidor — 2-3 columnas (rail/hilo/[detalle a xl]) + toggle mobile por `?c=` + panel de detalle overlay bajo xl
├── conversation-detail-panel/
│   ├── conversation-detail-panel.tsx  # 'use client' — padre dueño del estado: `?info=`, edición inline del nombre
│   ├── conversation-info-button.tsx   # 'use client' — toggle de `?info=` en el header del hilo
│   ├── member-roster-list.tsx         # presentacional — fila de miembro: avatar, rol, bloqueado/dado de baja
│   ├── conversation-agenda-list.tsx   # presentacional — fila de ficha evento/tarea (mismo lenguaje visual que MessageCard)
│   └── index.ts
├── conversation-list/
│   ├── conversation-list.tsx          # servidor — header "Chat" + botones de crear + estado vacío
│   ├── conversation-list-live.tsx     # 'use client' — preview/no-leídos reactivos
│   ├── conversation-list-item.tsx     # presentacional — fila: avatar, nombre, preview, hora, badge
│   ├── new-conversation-actions.tsx   # 'use client' — botones "Nuevo directo"/"Nuevo grupo"/"Equipo completo"
│   ├── new-conversation-modal.tsx     # 'use client' — modal compartido directo/grupo
│   ├── create-everyone-conversation-modal.tsx # 'use client' — confirmar Equipo completo, sin formulario
│   └── index.ts
├── message-timeline/
│   ├── message-timeline.tsx           # servidor — header + estado vacío sin selección
│   ├── message-list.tsx               # 'use client' — mensajes en vivo, marca leído, dueño del modal abierto Y de la ficha abierta, separadores de día (`lib/message-day-label.ts`, puro)
│   ├── message-composer.tsx           # 'use client' — textarea + enviar + botones Evento/Tarea; tarjeta flotante sobre el hilo, aviso propio (sin enviar) si `currentProfileIsBlocked`
│   ├── message-bubble.tsx             # 'use client' — burbuja de texto (+ "convertir en tarea") o ficha; dueña de su propio modo edición y de confirmar/ejecutar su borrado, ver "Editar y eliminar un mensaje" abajo
│   ├── message-card.tsx               # ficha evento/tarea: resuelta (clicable, abre ChatFichaDrawer) o "sin datos" (inerte)
│   ├── chat-ficha-drawer.tsx          # 'use client' — host de EventQuickDrawer/TaskQuickDrawer de `agenda`, ver "Fichas operables" abajo
│   ├── chat-create-modal.tsx          # 'use client' — modal compartido evento/tarea
│   └── index.ts
└── widget/
    ├── chat-widget-launcher.tsx       # 'use client' — montado en (dashboard)/layout.tsx; guards de /chat y mobile, estado abierto/conversación elegida, fetch perezoso
    ├── chat-widget-bubble.tsx         # presentacional — burbuja de 56px + badge de no-leídos
    └── chat-widget-panel.tsx          # 'use client' — panel: header, toggle lista/conversación, focus trap, Escape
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
(evento/tarea al que el visor ya no puede acceder, o borrado en soft-delete
— RLS oculta los dos casos de la misma forma, ver el flujo de datos más
arriba) por la presencia de `message.event`/`.task`, no por su valor: la
prop viene _omitida_, nunca en `null`. El tratamiento visual del estado
(`FollowUpStatus`) se reusa de `agenda/lib/event-status.ts#EVENT_STATUS_TREATMENT`
en vez de reinventarlo — es el mismo enum para evento y tarea. Solo la
tarjeta "con datos" es clicable (ver "Fichas operables" más abajo); la de
"sin datos" se queda inerte, no hay detalle que abrir.

**Y un tercer estado, desde la papelera: la ficha HUÉRFANA.**
`chat_messages.{vehicle_id, quote_id}` pasaron a `ON DELETE SET NULL`
(`20260918160000`, `docs/papelera-vehiculos.md` §6.4): cuando la purga borra
el vehículo o la cotización a los 30 días, el mensaje **queda** y la
referencia se va a `NULL`. `fichaPurgedText` (exportado de `message-card.tsx`
y reusado por `MessageQuotePreview`, como `NO_ACCESS_TEXT`) lo distingue de
"sin datos" por la columna, no por la ausencia del embed: `kind = 'vehicle'`
con `vehicle_id` nulo sólo lo puede producir ese `SET NULL`. Se pinta
«Vehículo eliminado» / «Cotización eliminada» en vez de «Ya no tenés acceso
a este contenido», porque son cosas distintas: sin acceso, el registro existe
y es la regla de acceso funcionando; huérfana, ya no existe para nadie y
mandar a buscar un permiso sería mentir.

Por qué `SET NULL` y no lo que decidió la entrada del 2026-09-04
(`RESTRICT`): con `RESTRICT` un vehículo que alguna vez pasó por el chat no
se podría purgar **jamás** —el FK mira todas las filas, también las borradas
suave— y la política de retención no tiene esa excepción. `CASCADE`
reescribiría la conversación, y eso sigue descartado: el mensaje no se borra,
sólo se queda sin ficha. `event_id`/`task_id`/`lead_id` **no** se tocaron:
sus dueños no se purgan.

Consecuencia de relajar el CHECK: `chat_messages_payload_chk` ya no puede
exigir la referencia para esos dos `kind` (tiene que admitir el `NULL` que
escribe el `SET NULL`), así que la exigencia al **insertar** se mudó al
trigger `trg_chat_messages_require_ficha_ref`. Sin él, la policy de INSERT
(`vehicle_id IS NULL OR can_see_vehicle_directly(...)`) dejaría postear una
ficha vacía a mano.

`message-composer.tsx` replica el arreglo de React 19 de
`agenda/components/agenda-parts/event-form-fields.tsx`: `sendTextMessage`
nunca tira (siempre `{ok}`/`{error}`), así que un `<form action={fn}>`
"termina bien" para React tanto si hubo error como si no, y resetea los
campos **no controlados** al terminar. `body` es un `<textarea>` controlado
por `value`/`onChange` — sobrevive al reset porque React lo reescribe en
cada render — así que alcanza con no vaciarlo en la rama de error; no hizo
falta el puente de input de texto que sí necesitaron `visibility`/
`recipients` en agenda (eso era por `checked`, acá es un solo campo de
texto). Los botones "Evento"/"Tarea" de la barra de acciones abren
`ChatCreateModal` con `initialTitle = body` (el borrador tipeado, que no se
vacía al abrir/cerrar el modal — son dos cosas independientes); "Unidad"/
"Adjuntar" del prototipo siguen sin pintarse, no tienen capa de datos detrás.

`ChatCreateModal` (`chat-create-modal.tsx`) es un único componente para los
dos modos (`mode: 'event' | 'task'`), reutiliza `<Modal>`
(`@/components/ui/modal`) y llama `createChatEvent`/`createChatTask` desde
un `<form action={onSubmit}>` cuyo `onSubmit(fd: FormData)` arma el objeto
plano que esas actions esperan (no toman `FormData` directo, a diferencia de
`sendTextMessage`) — mismo idioma de "wrapper que transforma antes de llamar
a la action real" que `NewEventForm`/`EventDrawerForm` en agenda.

El checklist de destinatarios (evento, multi-selección) y de asignado
(tarea, un grupo de radios real con "Solo yo" como una opción más — no
checkboxes con exclusividad a mano, porque `assigneeId` es singular)
reproduce la trampa garantizada de este formulario: React 19 resetea los
campos **no controlados** de un `<form action={fn}>` al terminar, sin mirar
si el resultado fue éxito o `{error}`. Un `checked` de checkbox/radio
controlado NO sobrevive ese reset como sí lo hace un `value` de texto — así
que, igual que `visibility`/`recipients` en `event-form-fields.tsx`, los
checkboxes/radios visibles son `sr-only` (con un `<span>` aparte pintado
desde el estado de React como indicador) y un `<input type="text">` puente
por valor seleccionado es quien realmente alimenta el `FormData`
(`recipients`/`assigneeId`). Confirmado en vivo, no solo por lectura: sin el
`sr-only`, un checkbox visible con `checked` nativo revertía solo (sin tocar
React) tras un error forzado — el desmarcado recién hecho volvía a aparecer
marcado en pantalla, aunque los datos reales seguían correctos.

Default del checklist: evento nace con todos los miembros marcados
(coincide con el uso más común — anunciarle algo a todo el grupo); tarea
nace con "Solo yo" — un asignado múltiple no tiene sentido para un campo
singular, así que se apartó a propósito del prototipo (que precheckea a
todos en los dos modos). `explainChatEventVisibility` (junto a
`resolveChatEventVisibility`, con sus propios tests) traduce el resultado a
la frase que ve quien crea el evento — 4 frases, una por combinación, mejora
sobre el prototipo que usa la misma para "nadie marcado" y "algunos
marcados".

**Segundo bug real, encontrado en la propia verificación**: doble click
sobre "Crear evento"/"Crear tarea" creaba dos filas reales —
`disabled={pending}` no alcanza porque dos `click()` nativos en el mismo
tick disparan `onSubmit` dos veces antes de que React re-renderice con el
botón deshabilitado. Arreglado con un `useRef` sincrónico (`submittingRef`)
que corta la segunda llamada dentro del mismo handler, sin depender de un
re-render.

`NewConversationActions` (2-3 botones en el header de `ConversationList`,
sin menú desplegable — mismo criterio que la barra del composer) abre
`NewConversationModal` (`mode: 'direct' | 'group'`) o
`CreateEveryoneConversationModal`, dueño de cuál está abierto. "Equipo
completo" solo se pinta si `canCreateEveryone` (calculado en el servidor
desde `profile.role`, prop no spoofeable) — un asesor común ni ve el botón,
pero la aplicación real sigue siendo del servidor (RLS +
`checkAdminOrOwner()` en `createEveryoneConversation`).

`NewConversationModal` es el mismo molde que `ChatCreateModal`, literal: el
checklist de "directo" (radios reales, selección única, sin sentinela
"Solo yo" — un directo exige exactamente un destinatario ajeno) y de
"grupo" (checkboxes, multi-selección, sin piso de miembros — la RPC permite
un grupo de una sola persona) usan el mismo puente sr-only + `<input
type="text">` controlado, y el mismo guard `useRef` contra un doble
`click()` real. `CreateEveryoneConversationModal` no tiene formulario (nada
de `checked`/`value` que un `form.reset()` pueda revertir), pero conserva el
guard `useRef` por consistencia — una doble llamada real se autocorrige sola
vía el índice único parcial de la base, pero evita el parpadeo de un
segundo error confuso.

### El widget flotante

`ChatWidgetLauncher` se monta una sola vez en `(dashboard)/layout.tsx`,
adentro de `<ChatProvider>` (mismo nivel donde ya se inyectan los overlays
de `Live*`) — no es una vista alternativa a `/chat` como en el prototipo
(`Chat Interno.dc.html`, donde `pagina`/`widget` son dos renders mutuamente
excluyentes de la misma demo): acá ambas superficies coexisten. El
lanzador entero (burbuja y panel) devuelve `null` en dos casos, ambos
guards de render puros que no tocan el estado persistido:

- **En `/chat`** (`usePathname() === '/chat'`): la pantalla completa ya
  cubre lo mismo, mostrar los dos a la vez sería redundante.
- **Por debajo de `lg`**: con `matchMedia` en JS, no `hidden lg:block` —
  la burbuja queda **ausente del DOM**, no solo oculta por CSS. No hay
  chrome mobile fijo en este repo con el que coordinar una burbuja de
  56px pegada abajo a la derecha, y el panel (`376px` de ancho) no entra
  con margen en 390px.

**Persistencia, dos piezas de estado con tratamiento distinto**: abierto/
cerrado vive en `sessionStorage` (`src/lib/layout/chat-widget-open.ts`,
mismo patrón `useSyncExternalStore` que `sidebar-collapsed.ts`) — no
`localStorage`, mismo criterio que `use-filter-memory.ts` (que reaparezca
solo, en una pestaña nueva, días después, es peor sorpresa que perder una
preferencia). La conversación elegida dentro del widget es un `useState`
simple, sin storage: en `/chat` ese dato vive en `?c=` a propósito, y el
widget no tiene un slot de URL propio que no le pertenezca a la página en
la que esté; como el layout no se remonta entre navegaciones internas, el
estado ya sobrevive solo (igual que el `useState` de `NotificationsBell`).

**`ChatWidgetPanel` reusa `ConversationListLive`/`MessageList`
directamente, no `ChatScreen`/`MessageTimeline`**: estos últimos dependen
del breakpoint `lg:` de **viewport** para decidir layout de una o dos
columnas — en un panel angosto (~376px) sobre un viewport de escritorio
normal, esas clases activarían el layout de dos columnas apretado en una
caja que no entra, y `MessageTimeline` trae su propio botón de "volver" que
navega a `/chat`. En vez de parametrizar esos dos componentes, el panel
escribe su propio toggle lista/conversación (JS puro, sin depender de
ningún breakpoint) y compone las piezas reactivas tal cual — cero
duplicación de lógica de datos/realtime.

**Asimetría deliberada de montaje**: el lado lista queda siempre montado
(oculto por CSS mientras hay conversación elegida) — su `onMessage` solo
hace `setState` local, así que mantenerlo vivo en segundo plano es gratis.
El lado conversación se monta/desmonta de verdad, con
`key={selectedConversationId}` forzando el remount en cada cambio: si
quedara vivo-pero-oculto, `MessageList` seguiría marcando leída una
conversación que el usuario ya no mira (lo hace con solo estar montado
para ese id), y sin el `key` su efecto de "marcar leído al abrir"
(deliberadamente `[]` como dependencias, pensado para la navegación de
página completa que le da `/chat` gratis) no volvería a correr al elegir
otra conversación.

**Crear una conversación desde el widget, sin navegar**:
`NewConversationModal`/`CreateEveryoneConversationModal` ganaron un
`onCreated?` opcional — ausente (la página `/chat`), `router.push` como
siempre; presente (el widget), refetch de la lista + selección de la
conversación nueva, sin abandonar la página en la que el usuario estaba.

**Los dos flotantes a la vez, sin código nuevo de stacking**: `<Modal>` ya
renderiza como overlay de viewport completo (`fixed inset-0 z-[9999]`) sin
importar qué haya detrás — el panel del widget solo necesita un z-index
menor (`z-40`), y el apilado correcto (panel atenuado detrás, modal
centrado adelante) sale gratis. El Escape del panel difiere a
`hasOpenModal()` (mismo patrón que ya usa `Drawer`), para que un solo
Escape no cierre el modal y minimice el widget a la vez.

**Primer focus trap real del repo** (`src/hooks/use-focus-trap.ts`,
genérico — ni `Modal` ni `Drawer` envuelven Tab): atrapa el ciclo dentro
del panel mientras está montado, y devuelve el foco a la burbuja al
minimizar (`ChatWidgetLauncher` guarda su propio ref, no el genérico
"lo que tenía foco antes" de un trap reusable — acá el disparador y el
panel son alternativas, no ambos presentes a la vez).

Detalle completo de cada regla de encaje (por qué mobile, por qué
`sessionStorage`, por qué generalizar `use-chat-realtime.ts` en vez de
resolverlo por fuera) en
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-05--widget-de-chat-flotante-las-reglas-de-encaje).

### El panel de detalle de la conversación

`ConversationDetailPanel` es el padre dueño del estado (abierto/cerrado +
edición inline del nombre) + hijos de solo presentación
(`MemberRosterList`, `ConversationAgendaList`) — mismo patrón que
`oportunidades/components/pipeline-config/pipelines-tab.tsx` para el rename
inline (lápiz → input + check/x, `Enter`/`Escape`).

Abre/cierra con `?info=` vía `useUrlState` (`src/hooks/use-url-state.ts`,
genérico), no un `useState` local — a diferencia del widget flotante (que
usa estado local porque su conversación activa "no le pertenece" a la URL
de `/chat`, ver arriba), acá sí hay una URL de la que depender, y
`shallow: true` evita repetir el fetch de servidor al togglear: los datos
del panel (roster, fichas) ya viajaron con la página. El mismo elemento
resuelve las tres franjas de ancho sin un componente nuevo: `absolute
inset-0` lo hace overlay a 100% del contenedor hilo+panel por debajo de
`xl` — reemplaza por completo la conversación en mobile (el wrapper del
hilo ya es 100% ancho en cuanto hay conversación activa) y tapa solo el
hilo, nunca la lista, en tablet/desktop angosto — y a partir de `xl`
(1280px, el punto del rediseño de `chat.dc.html` donde entran las tres
columnas juntas: rail 290px + hilo + panel 296px sin apretar) deja de ser
overlay: `xl:static xl:w-74` lo vuelve un hijo flex más del contenedor
padre, tercera columna real que angosta el hilo en vez de taparlo.

La sección "Miembros" se omite por completo en un directo (sería redundante
con el header del hilo, que ya nombra a la contraparte) y el lápiz de
renombrar solo se pinta si `kind === 'group' && !is_everyone && isCreator`
— sobre un servidor que ya lo impediría igual (RLS), la UI ni ofrece el
control.

### Fichas operables: abrir el drawer desde el chat

Clickear una ficha con datos (evento o tarea) en el hilo abre
`ChatFichaDrawer` — no una vista nueva: monta el mismo
`EventQuickDrawer`/`TaskQuickDrawer` que `/agenda` usa para su propio
calendario (`@/features/agenda/components/*-quick-drawer`), en modo
"ver + cambiar estado" — sin editar/duplicar/borrar desde acá (esa
superficie completa es justo lo que ofrece "Ver en agenda", que se queda
como salida a la página completa en vez de duplicarla adentro del hilo).

**La trampa real, y por qué las dos fichas se tratan distinto**: alcanzar
la ficha por chat (`can_access_event`/`can_access_task`) no es lo mismo que
poder escribirla, y de forma asimétrica entre las dos tablas:

- **Tarea**: `"tasks: editar"` incluye `can_access_task(id)` a propósito
  (mismo predicado que ya exige `"tasks: leer"` — ver `20260904010000`,
  comentario explícito en el SQL). Consecuencia comprobada: si la ficha
  resolvió con datos reales para un viewer, ese viewer YA puede marcarla
  hecha, sin excepción. `ChatFichaDrawer` le pasa `currentProfile` a
  `TaskQuickDrawer` igual que cualquier otro consumidor (nunca lo omite —
  un componente cuyos permisos dependen de qué prop le faltó es frágil por
  diseño) y suma `canAccessViaChat={true}`, el tercer parámetro explícito
  que `canManageTask` (`agenda/lib/task-permissions.ts`) necesita para esa
  rama — certificado, no recalculado: como `"tasks: leer"` comparte las
  mismas tres ramas que `"tasks: editar"`, que la ficha haya resuelto ya
  prueba que una de las tres dio `true`, y si no fue por ser
  responsable/creador tuvo que ser ésta.
  `agenda/lib/task-permissions.sql-parity.test.ts` fija esa equivalencia
  contra la RLS real para que no se reabra en silencio.
- **Evento**: `"events: editar"` **nunca** ganó esa rama — sigue siendo
  solo creador o admin/owner. `ChatFichaDrawer` sí le pasa `currentProfile`
  a `EventQuickDrawer`, así que su gate real (`canManageEvent`, que
  refleja esa policy 1:1) deshabilita "Marcar completado"/"Cancelar
  evento" con motivo visible para cualquier otro miembro del grupo — nunca
  un botón que dispara un `42501` crudo.

**"Ver en agenda" no linkea a una página vacía**: un evento
`private`/`selected` posteado en un grupo se lee por chat, pero no aparece
en la agenda personal de quien no es destinatario (`events_agenda`, ver
README de `agenda`). `agenda/lib/personal-agenda.ts`
(`isEventInPersonalAgenda`/`isTaskInPersonalAgenda`) espeja esa regla en TS
para decidir, antes de mostrar el link, si de verdad va a aparecer — si no,
`ChatFichaDrawer` muestra un texto neutro ("No aparece en tu agenda
personal.") en vez de un link roto. Para el caso ambiguo (evento
`selected`, viewer no es creador/admin) se resuelve con un único RPC ya
otorgado a `authenticated`, `is_event_recipient`
(`agenda/queries/event-recipients.client.ts#amIEventRecipient`) — cero
permiso nuevo. Cuando sí aparece, el link deep-linkea
(`/agenda?vista=dia&fecha=<dateKey>&evento=<id>` o `&tarea=<id>`) al día
exacto con el drawer ya abierto — `/agenda` (`page.tsx` +
`AgendaCalendarScreen`) siembra `selectedId`/`selectedTaskId` desde esos
params.

**Reflejar "marcar hecho" en las tres superficies** (ficha del hilo, panel
de detalle, `/agenda`) usa un mecanismo distinto para cada una, a
propósito — no todas necesitan lo mismo:

- La ficha del hilo (quien tocó el botón): `message-list.tsx` parchea su
  propio estado local al recibir el resultado — instantáneo, sin red.
- El panel de detalle, si está abierto en la misma pestaña: `ChatProvider`
  gana un pub-sub chico (`onFichaStatusChange`/`emitFichaStatusChange` en
  `use-chat-realtime.ts`, mismo patrón que el `onMessage` ya existente)
  — `ChatFichaDrawer` emite, `ConversationDetailPanel` escucha y parchea
  su copia de `agendaItems` (única razón por la que ese panel, antes
  100% server-fetched, ahora también tiene estado local).
- `/agenda`: nada nuevo — `setEventStatus`/`setTaskStatus` ya hacen
  `revalidatePath('/agenda')`.

**Cerrado (2026-09-08)**: lo anterior sincronizaba solo a quien actuó y a
quien tenía el panel/hilo abierto **en su propia sesión**; otra sesión con la
misma conversación abierta se quedaba vieja hasta recargar. De las dos vías
que este README anotaba —sumar `events`/`tasks` a la replicación, o "una RPC
que toque `chat_messages` al cambiar de estado (bloqueada hoy: el
`GRANT UPDATE` de `chat_messages` solo concede la columna `body`)"— se tomó
la segunda, con un trigger `SECURITY DEFINER` en vez de una RPC: así se
dispara sola desde cualquier camino de escritura (`/agenda`, la propia ficha,
una futura pantalla) en vez de depender de que cada llamante se acuerde de
invocarla. Ese `GRANT UPDATE("body")` es exactamente el motivo de `DEFINER`;
no es una comodidad. Los cuatro mecanismos conviven a propósito: el parche
local es instantáneo y sin round-trip para quien tocó el botón, la señal
llega un instante después con el mismo valor y aplicarla de nuevo es
idempotente. Ver `20260908140000` y
[DECISIONES.md](../../../docs/DECISIONES.md#2026-09-08--fichas-de-eventotarea-en-vivo-la-señal-viaja-por-chat_messages-no-publicando-eventstasks).

**Lo que sigue sin cerrar, y no se puede por esta vía**: el **borrado** de una
tarea mientras su ficha está a la vista. `delete_task` borra en suave también
el `chat_messages` de la ficha, y `postgres_changes` no puede notificar un
borrado suave (walrus re-consulta la fila por PK bajo la RLS del suscriptor y
toda policy exige `deleted_at IS NULL`). Borrar un **evento** sí llega —
`delete_event` no toca la ficha, así que el mensaje sigue vivo, el trigger lo
marca y la tarjeta degrada al estado "sin acceso" de `MessageCard`. La ficha
de una tarea borrada queda a la vista hasta el próximo refresh o hasta la
re-sincronización por reconexión.

**Widget flotante**: el drawer se abre igual ahí — `Drawer` hace
`createPortal` a `document.body` con el mismo `z-[9999]` que `Modal`, así
que se dibuja por encima de los 376px del panel, no recortado dentro. El
único ajuste real: `chat-widget-panel.tsx` minimizaba con Escape sin
saber que había un `Drawer` (solo se guardaba de `Modal`, vía
`hasOpenModal()`) — un solo Escape cerraba el drawer y minimizaba el
widget a la vez. `@/components/ui/drawer#hasOpenDrawer()` (nuevo, lee el
mismo contador de módulo que ya usaba `lockBodyScroll`) resuelve eso sin
tocar la lógica de Escape interna del propio `Drawer`.

### Referenciar un vehículo/lead/cotización (20260905040000)

Mismo botón-en-el-compositor que Evento/Tarea (`ChatReferenceModal`, hermano
de `ChatCreateModal`) para apuntar a un registro **ya existente** — a
diferencia de esos dos, acá no se crea nada. Tabs Vehículo/Lead/Cotización,
cada uno con un botón que abre el `Drawer` de opciones del `SearchCombobox`
compartido (lista inicial + búsqueda); seleccionar dispara
`sendReferenceMessage` (INSERT de una fila, sin RPC) y el modal queda
abierto para poder mandar varias referencias seguidas — "varias referencias
en un mismo envío" se logra con filas consecutivas del mismo remitente
(agrupamiento visual ya existente en `message-list.tsx`, no un payload
nuevo), no con una sola fila multi-referencia.

Esos drawers se abren encima de `ChatReferenceModal`. La pila compartida de
overlays hace que Escape cierre primero el selector y no el modal de
referencias que queda debajo.

**La asimetría deliberada con evento/tarea, y por qué**: `chat_messages`
suma `vehicle_id`/`lead_id`/`quote_id` con el mismo CHECK estructural que
`event_id`/`task_id`, y el mismo gate (A) al escribir
(`can_see_vehicle_directly`/`can_see_lead_directly`/`can_see_quote_directly`
en el `WITH CHECK` de `"chat_messages: insertar"`) — pero **sin ninguna
mitad (C)**. Evento/tarea agregan una rama derivada de "sos miembro de esta
conversación" a `"events: leer"`/`"tasks: leer"` (`can_access_event`/
`can_access_task`); acá esa rama **no se construye, a propósito**: el
alcance de lectura de `vehicles`/`leads`/`quotes` sigue siendo
exclusivamente el suyo, nunca el del chat. Ser miembro de una conversación
donde alguien referenció un lead no da acceso a ese lead — punto. Esto hace
el diseño más simple que event/task (no hace falta ningún
`can_access_vehicle`/`can_access_lead`/`can_access_quote` nuevo) y más
estricto:

- La hidratación de la ficha (`hydrateChatMessages`) corre como una SELECT
  normal bajo la sesión de QUIEN MIRA. Si esa sesión no tiene su propio
  acceso, la fila no vuelve y `MessageCard` muestra el mismo placeholder
  inerte que ya usa para un evento/tarea sin resolver ("Ya no tenés acceso a
  este contenido.") — sin código nuevo para ese caso.
- El lead **siempre** hidrata desde `leads_safe`, nunca `leads` cruda —
  el teléfono llegaría pre-enmascarado si la tarjeta lo mostrara (hoy ni
  siquiera se pide: la vista previa de un lead es solo el nombre, para no
  ampliar innecesariamente qué datos viajan en la hidratación de la lista).
  Si `message.lead` viene omitido, la tarjeta no tiene NINGÚN dato que
  mostrar, ni el nombre — es lo que cierra la fuga chica de "la referencia
  dice el nombre de un lead que no podés ver".
- Consecuencia: revocar `lead_advisors` con la referencia ya en el
  historial la desactiva retroactivamente sin ningún código de
  "revocación" — el próximo fetch de la conversación ya no trae esa fila de
  `leads_safe` para ese usuario. (Dentro de una pestaña ya abierta sin
  recargar, el cambio no es instantáneo — mismo límite ya aceptado para
  evento/tarea, ver "Límite conocido" arriba.)
- `vehicles`/`quotes` son de lectura abierta a cualquier autenticado
  (`USING (deleted_at IS NULL)` / `USING (true)`), así que referenciarlos no
  amplía nada: el gate (A) para ellos solo verifica existencia/no-borrado,
  no hace falta ningún scope.

**Abrir la ficha**: a diferencia de `ChatFichaDrawer` para evento/tarea
(monta `EventQuickDrawer`/`TaskQuickDrawer` siempre, cerrados por dato
ausente), acá se monta condicionalmente `ChatVehicleView`/`ChatLeadView`/
`ChatQuoteView` según `message.kind` — cada uno hace su propio fetch on-open
del registro completo (`fetchVehicleFull`/`fetchLeadFull`+`fetchLeadTags`/
`fetchQuoteDetailById`, los mismos que ya usa `logistica` para componer
estos mismos drawers dentro del suyo — ver
`logistica/components/vehicle-drawer/relations/`) y monta el
`VehicleQuickDrawer`/`LeadQuickDrawer`/`QuoteQuickDrawer` **completo**
(cascarón + footer "Ver página completa"/"Editar" incluidos) — no solo el
`*Body`, porque a diferencia de logística acá no hay un `Drawer` externo ya
abierto con el que evitar anidar. `quote-quick-drawer-footer.tsx` sumó un
link "Ver ficha completa" (mismo destino que "Editar",
`/cotizaciones/{id}/editar?returnTo=...`) para quien puede leer la
cotización pero no editarla — antes esa combinación no tenía ninguna forma
de llegar a la página completa desde ningún drawer, no solo desde el chat.

**Límite conocido, no resuelto a propósito**: "vehículo" solo alcanza
`public.vehicles` (USA) en esta entrega. `catalog_vehicles`/`office_vehicles`
(China/Oficina, feature `catalogo`) no tienen hoy combobox ni quick-drawer
ni ruta de ficha equivalentes — ampliarlo es straightforward siguiendo el
mismo patrón (nueva columna FK, nuevo helper `can_see_*_directly`, nuevo
`kind`), pero triplicaría el trabajo de esta parte sin que ningún caso
obligatorio de la entrega lo pidiera (cotizaciones sí cubre los tres
orígenes, porque ya es una sola tabla vía `import_source`).

### Responder a un mensaje (20260905050000)

Cualquier mensaje puede citarse — desde el link "responder" bajo cada
burbuja/ficha — pero **esta entrega solo expone la respuesta desde el
composer de texto** (`sendTextMessage`, con un `<input type="hidden"
name="replyToMessageId">` cuando hay una cita activa). El esquema no lo
restringe: `reply_to_message_id` es **ortogonal a `kind`**, no entra en
`chat_messages_payload_chk` — un texto, una ficha o una referencia podrían
todas ser una respuesta a nivel de columna, pero `sendReferenceMessage`/
`createChatEvent`/`createChatTask` todavía no lo leen (ver "Puntos de
extensión").

**La trampa de seguridad, y por qué no es una guarda de la Server Action**:
`reply_to_message_id` es una FK — no pasa por RLS — así que sin un chequeo
estructural, cualquier miembro de SU PROPIA conversación podría insertar una
respuesta cuyo puntero apunte a un mensaje de una conversación AJENA, y la
cita renderizaría ese contenido a todos los miembros de la suya. El gate es
`reply_target_in_conversation(reply_to_message_id, conversation_id)`
(`SECURITY DEFINER`, en el `WITH CHECK` de `"chat_messages: insertar"`, 20260905050000) — más simple que el (A) de evento/tarea/vehículo/lead/
cotización: no pregunta "¿alcanzo esta fila por mis propias reglas?", solo
"¿esta fila vive en la MISMA conversación que la que estoy escribiendo?", un
hecho puro sobre dos columnas. **No hace falta ninguna mitad (C)**: la
lectura de la cita ya pasa entera por `"chat_messages: leer"`, la misma
policy que protege cualquier lectura de `chat_messages` — no hay una tabla
externa cuyo alcance de lectura discutir, como sí la había para
vehicle/lead/quote. Un `chat_messages_reply_not_self_chk` (`CHECK`, no RLS)
cierra además la autocita — aunque en la práctica una autocita **ya es
irrepresentable antes de llegar a ese CHECK**: `reply_target_in_conversation`
nunca puede ver una fila que todavía se está insertando en la misma
sentencia, así que el 42501 de RLS le gana de mano (ver el guardrail
`CHAT-11c` en `scripts/leak-guardrails-smoke.sql`, que aísla el CHECK
insertando sin RLS de por medio para probarlo igual).

**Hidratación, un solo nivel, por-viewer**: `hydrateChatMessages`
(`lib/hydrate-messages.ts`) trae la fila citada con un SELECT normal bajo la
sesión de QUIEN MIRA la respuesta — la misma regla que ya rige
event/task/vehicle/lead/quote: si esa sesión no alcanza la fila (borrado
suave, o cualquier otro motivo por el que "chat_messages: leer" la excluya),
`reply_to` queda **omitido** (nunca `null`) y `MessageQuotePreview` muestra
"Mensaje eliminado". Si la fila SÍ vuelve pero es a su vez una ficha/
referencia que el lector no alcanza por sus propias reglas (evento privado,
lead sin `can_access_lead`…), la cita reusa literalmente `NO_ACCESS_TEXT` de
`MessageCard` — el mismo texto, no una redacción propia que pudiera
divergir. **Sin cascada a propósito**: la fila citada se resuelve con la
misma función interna que resuelve el batch principal, pero sin volver a
mirar su propio `reply_to_message_id` — "responder a una respuesta" cita una
sola vez, nunca en cadena.

**Saltar al mensaje citado**: tocar la cita llama `jumpToMessage` (dueño del
estado: `MessageList`). Si el mensaje ya está en el DOM (`document.getElementById`
por el `id="chat-message-{id}"` de cada burbuja), solo hace `scrollIntoView`

- un resalte de ~1.6s. Si no —el caso de "responder a un mensaje muy
  viejo"—, pide `fetchChatMessagesAround` (`chat-realtime.client.ts`, nueva:
  no existía ninguna paginación "cargar anteriores" ya construida para
  reusar) y **reemplaza** `messages` por esa ventana acotada (15 antes + 15
  después del ancla). Mientras se muestra esa ventana histórica
  (`viewingHistoricalWindow`), el efecto de realtime deja de appendear
  mensajes nuevos al final (crearía un hueco visual) y aparece un botón
  flotante "Volver a los mensajes recientes" que vuelve a pedir la página
  inicial — ver "Límite conocido" abajo.

**Límite conocido, no resuelto a propósito**: el salto trae una ventana
acotada (30 mensajes alrededor del ancla), no scroll infinito bidireccional
— seguir desplazándose más allá de esos 15+15 no carga más por ahora
(mismo criterio de alcance que "Cargar mensajes anteriores" en "Puntos de
extensión").

### Editar y eliminar un mensaje

`editMessage`/`deleteMessage` (`actions/message-actions.ts`) ya existían —
esta ronda fue enchufarlas a pantalla, en `/chat` y en el widget (las dos
reusan `MessageList`/`MessageBubble`, así que no hubo que tocar nada
específico del widget). Reglas visibles: **editar** — solo el autor, solo
`kind = 'text'` (el CHECK de la base rechaza editar una ficha, y el pencil
ni se ofrece para una); **eliminar** — autor o admin/owner, cualquier
`kind`. El gate de moderación usa `currentProfileRole`
(`message-list.tsx`), el mismo rol real que evalúa `get_my_role()` dentro
de `delete_chat_message` — nunca ofrece un botón que la RPC vaya a
rechazar. Con el usuario bloqueado (`currentProfileIsBlocked`, ya lo leía
`MessageComposer`) los dos controles se ocultan igual que el composer:
no se ofrece un control que el servidor va a rechazar de todos modos.

**Dónde vive el estado, y por qué ahí**: a diferencia de "responder"/
"convertir en tarea"/"abrir ficha" (que coordinan con el resto del hilo —
precargan el composer, abren un modal o un drawer compartidos, dueños en
`MessageList`), editar y borrar son mutaciones que empiezan y terminan en
la propia burbuja — `MessageBubble` dejó de ser puramente presentacional
y ahora llama `editMessage`/`deleteMessage` directo (mismo criterio que
`MessageComposer` llamando `sendTextMessage`), con su propio
`useConfirm()` para "Eliminar mensaje". La fila de acciones ya tenía dos
botones de texto ("responder"/"convertir en tarea") — el límite de
espacio en el widget (376px) no daba para dos más, así que editar/borrar
son un par de íconos (`Pencil`/`Trash2`, `<button>` nativos: focalizables
y accionables con Enter sin nada especial), no texto ni un kebab nuevo.

**Por qué NO hace falta un segundo mecanismo para propagar la edición**:
el `UPDATE` de `body` ya vuelve por el canal realtime que escucha
`useFichaLiveSync` (ver "Realtime" arriba) — esa suscripción no filtra por
`kind`, así que un mensaje de texto editado se re-consulta y se reemplaza
en su lugar exactamente igual que una ficha cuyo estado cambió, en TODAS
las sesiones con esa conversación abierta, incluida la de quien editó.
`MessageBubble` no parchea su propio estado al guardar — solo cierra el
modo edición; el cuerpo nuevo llega solo, con el mismo retraso chico
(`COALESCE_MS`) que cualquier otro `UPDATE`.

**"Editado" es derivado, no una columna nueva**: `updated_at >
created_at`, calculado en `MessageBubble` — pero SOLO para `kind = 'text'`.
Para una ficha (`event`/`task`), `trg_events_touch_chat_ficha`/
`trg_tasks_touch_chat_ficha` (`20260908140000`) también pisan
`chat_messages.updated_at` cada vez que cambia el evento/tarea ancla (para
que la señal de realtime de "Fichas operables" viaje), así que la misma
comparación ahí daría un falso "editado" cada vez que alguien marca una
tarea hecha. El gate `!isFicha` evita esa lectura cruzada.

**Por qué el borrado SÍ necesita que `MessageList` reaccione**: el
borrado suave no se propaga por realtime a nadie, ni siquiera a quien
borró (ver "Corrección sobre el borrado suave" arriba) — así que
`MessageBubble` avisa (`onDeleted(id)`) y `MessageList` se saca el
mensaje de encima a mano. Ese mismo handler limpia además cualquier
`reply_to` ya hidratado que apuntara al mensaje borrado (no
`reply_to_message_id`, que es la FK y queda intacta) — así una cita ya
visible en pantalla pasa a mostrar "Mensaje eliminado"
(`MessageQuotePreview#wasDeleted`) al instante, sin esperar a que esa
burbuja se vuelva a hidratar. Si el mensaje borrado era la ficha abierta
en `ChatFichaDrawer`, sacarlo de `messages` alcanza solo: `openFicha =
messages.find(...) ?? null` pasa a `null` y los dos `*QuickDrawer`
(montados siempre, cerrados por dato ausente) se cierran solos — cero
código nuevo para ese caso. Las demás sesiones con esa conversación
abierta siguen viendo el mensaje/la ficha hasta que reconecten o
recarguen — mismo límite ya documentado para el borrado de una tarea en
"Fichas operables".

## Dependencias

- **`agenda`** — comparte el mismo `EventRow`/`FollowUpStatus` de
  `@/types/database` para tipar la ficha de evento embebida en un mensaje, y
  la misma tabla `events` (un evento creado desde el chat es una fila de
  `events` como cualquier otra; `agenda` la ve en su calendario igual que a
  las que crea `agenda/actions.ts#createEvent`). Desde "Fichas operables"
  (ver arriba) además importa directo, en el sentido permitido por
  `CLAUDE.md` (chat depende de agenda, nunca al revés): los componentes
  `EventQuickDrawer`/`TaskQuickDrawer`, las actions `setEventStatus`/
  `setTaskStatus`, el hook `useNow`, y `lib/personal-agenda.ts`/
  `queries/event-recipients.client.ts` (expuestos por `agenda` a propósito
  para este caso, mismo criterio que `EVENT_STATUS_TREATMENT`).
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
- **`src/hooks/use-focus-trap.ts`** — genérico, agregado por el widget de
  esta feature (primer consumidor), no exclusivo de `chat`.
- **`src/lib/layout/chat-widget-open.ts`** — estado de abierto/cerrado del
  widget, mismo patrón que `sidebar-collapsed.ts` de `components/layout`.
- **`src/hooks/use-url-state.ts`** — genérico, primer uso dentro de `chat`
  (`?info=` del panel de detalle); no lo agregó esta feature.
- **`@/components/ui/ui#RoleBadge`** y **`@/lib/utils#roleLabelOf`** — badge
  de rol del roster del panel de detalle; no se inventó una segunda
  etiqueta/color por rol.
- **`@/features/agenda/lib/event-status#EVENT_STATUS_TREATMENT`** — color y
  label de estado de cada ficha del panel de detalle, mismo tratamiento que
  ya usa `MessageCard` en el hilo.
- **`vehiculos`** (desde "Referenciar…", ver arriba) — `VehicleCombobox`
  (`components/subs/vehicle-combobox`) y `VehicleQuickDrawer`
  (`components/vehicle-list/vehicle-quick-drawer`), nunca el barrel raíz.
- **`leads`** — `LeadCombobox` (`components/lead-combobox`, resucitado para
  este caso — se había borrado por "sin uso") y `LeadQuickDrawer`
  (`components/lead-quick-drawer`), más `fetchLeadFull`/`fetchLeadTags`
  (`queries/lead-detail.client`).
- **`cotizaciones`** — `QuoteReferenceCombobox`
  (`components/quote-reference-combobox`, nuevo — no había ningún selector
  de cotización existente para reusar) y `QuoteQuickDrawer`
  (`components/quote-quick-drawer`), más `fetchVehicleFull`/
  `fetchQuoteDetailById`/`fetchDefaultExchangeMode`
  (`queries/quote-detail.client`) y `searchQuotesForReference`
  (`queries/quote-search.client`).

## Puntos de extensión

- **Cargar mensajes anteriores**: `getChatMessages` ya soporta
  `beforeCreatedAt`; la pantalla actual solo pide la página inicial (`limit`
  default), sin botón/scroll infinito para pedir la siguiente. Desde
  "Responder a un mensaje" existe `fetchChatMessagesAround` (ventana acotada
  alrededor de un mensaje puntual, para el salto desde una cita), pero sigue
  sin haber scroll infinito genérico hacia atrás.
- **Responder desde una ficha/referencia, no solo desde texto**:
  `reply_to_message_id` es ortogonal a `kind` a nivel de esquema (ver
  "Responder a un mensaje"), pero `sendReferenceMessage`/`createChatEvent`/
  `createChatTask` todavía no aceptan un `replyToMessageId` — falta el
  parámetro y el hilo de UI (composer → `ChatReferenceModal`/
  `ChatCreateModal`) para pasarlo.
- **Buscador en el listado**: el prototipo lo tiene, esta pasada no (ni en
  `/chat` ni en el widget). El filtro Todos/No leídos/Grupos/Directos del
  mismo prototipo SÍ se construyó (`conversation-list-live.tsx`, puro
  client-side sobre las conversaciones ya cargadas, sin tocar la capa de
  datos) — comparten rail en el prototipo pero son dos piezas
  independientes.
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
- **Sincronía entre pestañas al crear una conversación**: hallazgo
  documentado, no arreglado — ver "Hallazgo documentado" en Flujo de datos.
  Necesitaría suscribir `useChatRealtime` también a
  `chat_conversations`/`chat_conversation_members`, no solo a
  `chat_messages`. Aplica igual al widget flotante.
- **Sincronía entre sesiones distintas al marcar hecho una ficha**: cerrado
  el 2026-09-08 (`20260908140000`) — ver "Cerrado" en "Fichas operables" más
  arriba. Lo que queda pendiente de ese frente es acotado y estructural: el
  **borrado suave** no se puede notificar por `postgres_changes`, así que la
  ficha de una tarea borrada sobrevive hasta el próximo refresh. El camino,
  si algún día pesa, es `realtime.broadcast_changes` sobre un topic privado
  (autorizado por la RLS de `realtime.messages`), que no depende de que la
  fila siga siendo legible.
- **Roster con bloqueados marcables**: decisión cerrada — se quedan
  marcables, ahora con chip "Bloqueado" en `ChatCreateModal` (derivado de
  `getChatConversationRoster`, sin tocar `queries/`). El widget flotante
  todavía no lo muestra: su roster sale de
  `getChatConversationMembersClient`, que no trae `is_blocked` — abrir esa
  query (o sumar una gemela de `getChatConversationRoster` para el cliente)
  queda pendiente. Ver
  [DECISIONES.md](../../../docs/DECISIONES.md#2026-09-08--cierre-el-roster-del-modal-de-chat-muestra-a-los-bloqueados-como-marcables-con-chip-bloqueado).
- **Referenciar vehículos de China/Oficina**: hoy "Referenciar → Vehículo"
  solo busca en `public.vehicles` (USA) — ver "Límite conocido" en
  "Referenciar un vehículo/lead/cotización" más arriba.

Con el widget flotante construido, "Chat interno" queda cerrado como
frente de trabajo. Lo siguiente quedó **explícitamente fuera de alcance**,
no olvidado:

- **"Unidad"/"Adjuntar" del composer**: ya son no-ops en el propio
  prototipo (`Chat Interno.dc.html`, su mapa de acciones trae `run: () =>
{}` para los dos) — nunca se implementaron acá tampoco, no hay capa de
  datos detrás.
- **Gestión de miembros de un grupo ya creado**: no existe ninguna UI de
  agregar/quitar un miembro en toda la feature (solo se eligen miembros al
  crear).
- **Sincronía de "Equipo completo" con la nómina**:
  `createEveryoneConversation` toma una foto de todos los perfiles al
  momento de crear la conversación — un alta o baja de personal posterior
  no actualiza su membresía sola.
