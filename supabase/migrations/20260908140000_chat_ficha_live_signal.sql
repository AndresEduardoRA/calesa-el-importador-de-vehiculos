-- ============================================================================
-- 20260908140000 — Señal en vivo para las fichas de evento/tarea del chat
-- ============================================================================
--
-- PROBLEMA. Una ficha de evento/tarea embebida en un hilo (`chat_messages.kind
-- = 'event' | 'task'`) muestra el estado que tenía cuando se cargó la página.
-- Si alguien marca la tarea hecha desde /agenda, la ficha en el chat sigue
-- mostrando "pendiente" hasta un refresh manual: `supabase_realtime` publica
-- `chat_messages`, `chat_conversation_members`, `notifications` y
-- `quote_comments`, pero NO `events` ni `tasks`.
--
-- LO QUE NO SE HIZO, Y POR QUÉ. La vía obvia era
-- `ALTER PUBLICATION supabase_realtime ADD TABLE events, tasks`. Se descartó:
-- `postgres_changes` decide a quién le entrega cada cambio corriendo la RLS
-- de ESA tabla por suscriptor, así que el reparto habría sido "lo que la RLS
-- de events/tasks permita", que no es "los miembros de esta conversación".
-- Medido contra el seed: una ficha de evento en una conversación de 3
-- miembros habría despachado a 7 de 8 usuarios activos (ramas `admin/owner`,
-- `visibility = 'public'` y `event_recipients` de "events: leer"). No es una
-- fuga — walrus aplica la misma policy de SELECT, así que nadie recibe una
-- fila que no pudiera consultar por su cuenta — pero es 2.3× el reparto
-- necesario, y agrega `can_access_event`/`can_access_task` (SECURITY DEFINER,
-- 3-4 joins cada una) al camino caliente de TODO el realtime del proyecto,
-- evaluadas una vez por sesión conectada y por cambio. Detalle y el resto de
-- las razones en docs/DECISIONES.md.
--
-- LO QUE SE HACE. Se dispara la revalidación desde una señal que ya es segura
-- por conversación: un UPDATE sobre el `chat_messages` que ancla la ficha. Esa
-- tabla ya está publicada y su policy de lectura ("chat_messages: leer" =
-- `deleted_at IS NULL AND is_chat_member(conversation_id)`) reparte
-- exactamente a los miembros del hilo — ni uno más. El cliente NO lee el
-- payload: lo usa como señal para re-consultar la ficha bajo su propia RLS,
-- el mismo contrato que ya documenta `chat-realtime.client.ts`.
--
-- Se toca `updated_at` y no una columna nueva a propósito: nada en la app lee
-- `chat_messages.updated_at` (no está en `chat_conversation_summaries`, que
-- ordena y previsualiza por `created_at`, ni en ningún componente), el trigger
-- BEFORE `trg_chat_messages_upd` ya lo mantiene, y lo que viaja como señal es
-- el evento de realtime, no el valor de la columna. Una columna nueva habría
-- sido superficie de schema sin un solo lector.
--
-- SECURITY DEFINER es obligatorio, no una comodidad: `authenticated` tiene
-- `GRANT UPDATE("body")` sobre `chat_messages` (sección 10 de 20260904010000),
-- así que escribir cualquier otra columna revienta con 42501 aunque el valor
-- no cambie, y además "chat_messages: editar" exige `sender_id = auth.uid()`
-- — quien marca una tarea hecha casi nunca es quien posteó la ficha. La
-- función no escribe ningún dato del usuario ni devuelve nada: solo marca
-- filas cuyo `event_id`/`task_id` es el de la fila que se acaba de tocar. La
-- autorización para llegar hasta acá ya la puso "events: editar"/"tasks:
-- editar"; el reparto lo sigue gobernando "chat_messages: leer", no esta
-- función.
--
-- LÍMITE CONOCIDO — el borrado suave no se puede notificar por esta vía NI
-- POR NINGUNA OTRA de `postgres_changes`. `realtime.build_prepared_statement_sql`
-- arma, por suscriptor, un `select exists(select 1 from <tabla> where <pk> =
-- <valor>)` contra la tabla real; toda policy de SELECT de este repo exige
-- `deleted_at IS NULL`, así que una fila recién borrada en suave no la ve
-- NADIE (verificado contra esta base: ni el creador ni el responsable ni los
-- miembros) y el cambio no se despacha a nadie. Consecuencia práctica:
--   · borrar un EVENTO sí llega — `delete_event` solo toca `events`, la ficha
--     sigue viva, este trigger la marca y el cliente re-consulta: el evento ya
--     no resuelve y la tarjeta degrada al estado "sin acceso" de `MessageCard`.
--   · borrar una TAREA no llega — `delete_task` borra en suave TAMBIÉN el
--     `chat_messages` de la ficha (a propósito, ver su COMMENT), y ese UPDATE
--     tampoco se despacha por lo mismo. La ficha queda a la vista hasta el
--     próximo refresh o hasta la re-sincronización por reconexión del cliente.
-- Corrige de paso el texto de `subscribeToChatMessages` y del README de chat,
-- que daban por sentado que el borrado suave llegaba por el UPDATE.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.chat_touch_ficha_messages()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  -- Un solo UPDATE por tabla de origen, resuelto por índice
  -- (`idx_chat_messages_event` / `idx_chat_messages_task_any`, ambos
  -- parciales sobre la FK). En la práctica toca 0 o 1 filas: una ficha por
  -- evento/tarea, y republicar una que solo alcanzás POR la ficha está
  -- cerrado desde 20260904070000.
  if tg_table_name = 'events' then
    update public.chat_messages
       set updated_at = now()
     where event_id = new.id
       and deleted_at is null;
  else
    update public.chat_messages
       set updated_at = now()
     where task_id = new.id
       and deleted_at is null;
  end if;

  return null;
end;
$$;

ALTER FUNCTION public.chat_touch_ficha_messages() OWNER TO postgres;

COMMENT ON FUNCTION public.chat_touch_ficha_messages() IS 'Marca el chat_messages que ancla la ficha de un evento/tarea cuando esa
  fila cambia, para que realtime despache la señal por una tabla YA publicada
  y con el reparto correcto (los miembros de la conversacion, via
  "chat_messages: leer"). Se descarto publicar events/tasks: su RLS reparte
  mucho mas ancho que la conversacion (medido: 7 de 8 usuarios para una ficha
  de un grupo de 3) y mete can_access_event/can_access_task en el camino
  caliente de todo el realtime. El cliente NO renderiza el payload: lo usa
  como senal para re-consultar bajo su propia RLS.
  DEFINER obligatorio: authenticated solo tiene GRANT UPDATE("body") sobre
  chat_messages y "chat_messages: editar" exige sender_id = auth.uid(), que
  casi nunca es quien marca la tarea hecha. No escribe datos del usuario.
  NO cubre el borrado suave: walrus re-consulta la fila por PK bajo la RLS del
  suscriptor y toda policy exige deleted_at IS NULL, asi que un soft delete no
  se despacha a nadie. Ver el encabezado de 20260908140000.';

-- Sin `WHEN (old.* IS DISTINCT FROM new.*)`: `trg_events_upd`/`trg_tasks_upd`
-- son BEFORE y ya pisaron `updated_at`, con lo cual esa guarda siempre daria
-- true y solo agregaria ruido. Tampoco se filtra por una lista de columnas:
-- la ficha y su drawer muestran titulo, estado, fecha, responsable,
-- descripcion, ubicacion y visibility — casi la tabla entera —, y una lista
-- que hay que acordarse de ampliar es una fuente silenciosa de fichas viejas.
DROP TRIGGER IF EXISTS trg_events_touch_chat_ficha ON public.events;
CREATE TRIGGER trg_events_touch_chat_ficha
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.chat_touch_ficha_messages();

DROP TRIGGER IF EXISTS trg_tasks_touch_chat_ficha ON public.tasks;
CREATE TRIGGER trg_tasks_touch_chat_ficha
  AFTER UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.chat_touch_ficha_messages();
