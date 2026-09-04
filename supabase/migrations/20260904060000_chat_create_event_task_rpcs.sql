-- ═══════════════════════════════════════════════════════════════════════════
-- Crear un evento de agenda o una tarea DESDE el chat: create_chat_event(...)
-- y create_chat_task(...), más el cierre de las dos restricciones que
-- quedaron anotadas en DECISIONES.md ("chat_conversations.is_everyone quedó
-- sin dueño...", 2026-09-04) al escribir las rondas anteriores.
--
-- ORDEN: helper de RLS (can_access_event) → policy que lo usa → las dos RPC.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. can_access_event -- cierra "un evento invisible para el resto de los
--    miembros de la conversación", la restricción anotada sobre `events`.
--
--    LAS TRES OPCIONES QUE SE DESCARTARON: forzar `event_recipients` a
--    cubrir siempre a los miembros de la conversación corrompería el
--    significado de `visibility` (que hoy es "en qué agenda personal
--    aparece", según el propio COMMENT de la columna) para resolver un
--    problema que en realidad es de LECTURA DEL MENSAJE EN EL CHAT, no de
--    agenda. Prohibir crear un evento private/selected-parcial desde un
--    grupo mataria la mitad de la regla `visib` del prototipo -- que la
--    soporta a propósito (es producto, no un bug). Aceptar un estado vacío
--    en la ficha es simplemente no arreglar nada.
--
--    LA CUARTA OPCION, elegida: `tasks: leer` ya resuelve EXACTAMENTE este
--    problema para tareas con `can_access_task` -- un DEFINER que pregunta
--    "¿hay un chat_messages apuntando a esta fila, en una conversación de
--    la que soy miembro?", sumado como rama extra en OR a la policy de
--    lectura. Se replica igual para eventos: `visibility`/`event_recipients`
--    conservan su significado original (agenda personal) y "¿puedo abrir la
--    ficha de este mensaje en el chat?" lo resuelve la membresía al chat,
--    independiente de `visibility` -- cierra los tres caminos (public/
--    private/selected) por igual, no solo dos de los tres.
--
--    SIN GRANT EXECUTE explícito -- igual que is_chat_member/
--    is_chat_conversation_creator/can_access_task: ninguna de las tres lo
--    tiene, heredan EXECUTE de
--    `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public ...`
--    (20260824040742_remote_schema.sql). Son helpers de policy, no RPC
--    pensadas para invocarse directo.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_access_event(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    where m.event_id = p_event_id
      and m.deleted_at is null
  );
$$;

ALTER FUNCTION public.can_access_event(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_access_event(uuid) IS
  '¿El usuario actual alcanza este evento por el chat? Calco de
  can_access_task (mismo criterio, misma forma), sumado como rama extra a
  "events: leer" para que un evento posteado en una conversación sea
  legible por sus miembros sin importar su visibility/event_recipients --
  esos dos siguen gobernando solo la agenda personal, no la ficha del chat.
  DEFINER por el mismo motivo que can_access_task: la policy de SELECT de
  events no puede resolver esto con un EXISTS inline sin volver a entrar en
  su propia RLS.';

-- Antes: created_by / admin-owner / visibility=public / (selected AND
-- is_event_recipient). Se agrega can_access_event(id) como quinta rama.
-- ALTER POLICY, no DROP+CREATE -- mismo idioma que 20260904020000.
ALTER POLICY "events: leer" ON public.events
  USING (
    deleted_at IS NULL
    AND (
      created_by = auth.uid()
      OR get_my_role() = ANY (ARRAY['admin', 'owner']::user_role[])
      OR visibility = 'public'
      OR (visibility = 'selected' AND is_event_recipient(id))
      OR can_access_event(id)
    )
  );


-- ───────────────────────────────────────────────────────────────────────────
-- 2. create_chat_event -- hasta 3 escrituras (events, event_recipients si
--    corresponde, chat_messages) en una transacción. RPC por el mismo
--    motivo que create_chat_conversation: una escritura parcial (evento sin
--    ficha, o peor, ficha sin evento) es peor que fallar entera.
--
--    SECURITY INVOKER, mismo análisis que create_chat_conversation
--    (20260904030000) -- no hace nada que el llamante no pudiera hacer ya
--    con 3 INSERT sueltos bajo las mismas policies:
--      - "events: insertar" ya exige role advisor/admin/owner, created_by =
--        auth.uid() y no bloqueado -- se cumple solo. El RETURNING no tiene
--        el problema de chat_conversations (fila sin dueño en el instante
--        de crearse): "events: leer" ya tiene la rama created_by =
--        auth.uid(), pasa sola (agenda/actions.ts#createEvent ya hace este
--        mismo INSERT ... RETURNING directo, sin RPC, hoy).
--      - "event_recipients: insertar" llama a is_event_creator(event_id) en
--        vez de un EXISTS inline contra events, por el MISMO motivo que
--        is_chat_conversation_creator: la RLS se aplica también a
--        subqueries dentro de una policy. Bajo INVOKER, con el INSERT INTO
--        events como sentencia separada que ya commiteó dentro de la misma
--        transacción cuando corre el INSERT INTO event_recipients,
--        is_event_creator ve la fila nueva sin problema -- mismo truco de
--        dos sentencias que usa create_chat_conversation.
--      - "chat_messages: insertar" exige sender_id = auth.uid() AND
--        is_chat_member(conversation_id) AND no bloqueado -- igual, nada
--        especial.
--      - Leer membresía de OTRA persona (para validar
--        p_selected_member_ids) ya lo permite "chat_conversation_members:
--        leer" vía is_chat_member(conversation_id) para cualquier fila de
--        una conversación de la que el llamante es miembro.
--
--    POR QUÉ RECALCULA visibility EN SQL EN VEZ DE RECIBIRLO COMO
--    PARÁMETRO: no es duplicar por descuido la función pura TS
--    (resolveChatEventVisibility, src/features/chat/lib/event-visibility.ts)
--    -- es el límite de confianza real. Esta RPC, expuesta vía PostgREST,
--    es invocable directo por cualquier cliente autenticado con
--    supabase.rpc(...); pasar por la Server Action de Next.js no es una
--    barrera de seguridad, es una conveniencia. Si aceptara un
--    p_visibility del llamante, cualquier conversación de 2 personas
--    podría declararse 'public' y quedar visible para todos los asesores
--    de la organización -- una escalación de privilegio real. Por eso acá
--    abajo se recalcula la MISMA forma que la función TS (mismo shape,
--    documentado para que se puedan comparar a ojo si una de las dos
--    cambia), pero a partir de datos reales del servidor.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_chat_event(
  p_conversation_id uuid,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_location text,
  p_selected_member_ids uuid[]
) RETURNS uuid
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_is_everyone boolean;
  v_member_ids uuid[];   -- miembros de la conversación, sin v_me
  v_selected uuid[];     -- p_selected_member_ids validado, sin v_me
  v_all_selected boolean;
  v_visibility public.event_visibility;
  v_event_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.is_chat_member(p_conversation_id) then
    raise exception 'No sos miembro de esta conversación.';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'El evento necesita un título.';
  end if;

  if p_starts_at is null then
    raise exception 'La fecha de inicio es obligatoria.';
  end if;

  select c.is_everyone into v_is_everyone
    from public.chat_conversations c
   where c.id = p_conversation_id;

  select array_agg(cm.member_id) into v_member_ids
    from public.chat_conversation_members cm
   where cm.conversation_id = p_conversation_id
     and cm.member_id <> v_me;

  select array_agg(distinct m) into v_selected
    from unnest(coalesce(p_selected_member_ids, array[]::uuid[])) as m
   where m <> v_me;

  if v_selected is not null and exists (
    select 1 from unnest(v_selected) as m
     where not (m = any (coalesce(v_member_ids, array[]::uuid[])))
  ) then
    raise exception 'Uno de los destinatarios seleccionados no es miembro de esta conversación.';
  end if;

  -- Misma forma que resolveChatEventVisibility() en TS -- ver el comentario
  -- de cabecera sobre por qué no se puede confiar en un p_visibility del
  -- cliente en su lugar.
  v_all_selected := coalesce(array_length(v_member_ids, 1), 0) > 0
    and not exists (
      select 1 from unnest(v_member_ids) as m
       where not (m = any (coalesce(v_selected, array[]::uuid[])))
    );

  v_visibility := case
    when v_is_everyone and v_all_selected then 'public'
    when coalesce(array_length(v_selected, 1), 0) = 0 then 'private'
    else 'selected'
  end;

  insert into public.events (
    title, description, starts_at, ends_at, location, visibility, created_by
  )
  values (
    btrim(p_title), p_description, p_starts_at, p_ends_at, p_location,
    v_visibility, v_me
  )
  returning id into v_event_id;

  if v_visibility = 'selected' then
    insert into public.event_recipients (event_id, advisor_id)
    select v_event_id, m from unnest(v_selected) as m;
  end if;

  insert into public.chat_messages (conversation_id, sender_id, kind, event_id)
  values (p_conversation_id, v_me, 'event', v_event_id);

  return v_event_id;
end;
$$;

ALTER FUNCTION public.create_chat_event(uuid, text, text, timestamptz, timestamptz, text, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.create_chat_event(uuid, text, text, timestamptz, timestamptz, text, uuid[]) IS
  'Crea un evento de agenda + (si corresponde) sus event_recipients + la
  ficha en chat_messages, en una transacción. SECURITY INVOKER a propósito
  (ver cabecera del archivo). visibility se recalcula acá siempre a partir
  de is_everyone real + la cobertura de miembros, nunca se recibe como
  parámetro del llamante -- es dato sensible a permisos.';

GRANT ALL ON FUNCTION public.create_chat_event(uuid, text, text, timestamptz, timestamptz, text, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.create_chat_event(uuid, text, text, timestamptz, timestamptz, text, uuid[]) TO service_role;


-- ───────────────────────────────────────────────────────────────────────────
-- 3. create_chat_task -- 2 escrituras (tasks, chat_messages). Mismo criterio
--    de atomicidad e INVOKER que create_chat_event; "tasks: insertar" exige
--    created_by = auth.uid() y no bloqueado, nada más -- se cumple solo.
--
--    CIERRA la restricción anotada sobre tasks.assignee_id: único punto de
--    escritura de `tasks` en todo el repo hoy (no existe una action de
--    reasignación en ningún otro lado), así que validar acá cierra el gap
--    para el único camino que existe. Si en el futuro se agrega una action
--    de reasignación general (fuera de la creación), va a necesitar repetir
--    esta misma validación -- no es expresable en RLS de una sola tabla, tal
--    como ya explicaba la anotación original: hace falta comparar el
--    CANDIDATO a assignee_id (no el usuario actual) contra la membresía de
--    la conversación que trae la tarea, y tasks no tiene conversation_id
--    propio.
--
--    "Solo yo" (p_assignee_id nulo -> el creador) sigue exactamente el
--    COMMENT de tasks.assignee_id (20260904010000) -- no se reabre acá.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_chat_task(
  p_conversation_id uuid,
  p_title text,
  p_description text,
  p_due_at timestamptz,
  p_assignee_id uuid DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_assignee uuid;
  v_task_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.is_chat_member(p_conversation_id) then
    raise exception 'No sos miembro de esta conversación.';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'La tarea necesita un título.';
  end if;

  v_assignee := coalesce(p_assignee_id, v_me);

  if v_assignee <> v_me and not exists (
    select 1 from public.chat_conversation_members cm
     where cm.conversation_id = p_conversation_id
       and cm.member_id = v_assignee
  ) then
    raise exception 'El responsable tiene que ser miembro de esta conversación.';
  end if;

  insert into public.tasks (title, description, due_at, assignee_id, created_by)
  values (btrim(p_title), p_description, p_due_at, v_assignee, v_me)
  returning id into v_task_id;

  insert into public.chat_messages (conversation_id, sender_id, kind, task_id)
  values (p_conversation_id, v_me, 'task', v_task_id);

  return v_task_id;
end;
$$;

ALTER FUNCTION public.create_chat_task(uuid, text, text, timestamptz, uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.create_chat_task(uuid, text, text, timestamptz, uuid) IS
  'Crea una tarea + su ficha en chat_messages, en una transacción. SECURITY
  INVOKER (mismo motivo que create_chat_event). Valida que el responsable
  sea miembro de la conversación (o el propio creador, "Solo yo") -- cierra
  la fuga anotada en DECISIONES.md sobre tasks.assignee_id, para el único
  punto de escritura de tasks que existe hoy.';

GRANT ALL ON FUNCTION public.create_chat_task(uuid, text, text, timestamptz, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.create_chat_task(uuid, text, text, timestamptz, uuid) TO service_role;
