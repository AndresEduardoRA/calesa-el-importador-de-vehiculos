-- ═══════════════════════════════════════════════════════════════════════════
-- INCIDENTE: escalada de privilegios por las fichas de chat. Una ficha
-- (chat_messages con kind = 'event'/'task') era un PUNTERO cuando se diseñó
-- 20260904010000, y pasó a ser un PERMISO cuando 20260904060000 sumó
-- can_access_event(id) como quinta rama de "events: leer" -- pero nadie
-- revisó, en ese momento, quién podía escribir esa fila.
--
-- EL AGUJERO, reproducido contra Postgres local antes de escribir esto:
--   "chat_messages: insertar" exige sender_id = auth.uid(), is_chat_member y
--   no bloqueado. NADA sobre event_id/task_id. Y la verificación de una FK no
--   pasa por RLS. Entonces un asesor crea un grupo propio con
--   create_chat_conversation (queda como único miembro -- válido), inserta
--   ahí una ficha con el event_id de CUALQUIER evento del sistema, y a partir
--   de ese instante can_access_event(id) le da true y "events: leer" le
--   entrega un evento privado ajeno. idx_chat_messages_event no es único, así
--   que nada lo frena.
--
--   La misma forma con task_id y can_access_task (que existe desde
--   20260904010000). Ahí idx_chat_messages_task SÍ es único parcial, así que
--   solo quedan expuestas las tareas sin ficha viva -- pero el daño es MAYOR,
--   no menor: "tasks: editar" lleva can_access_task(id) en USING *y* en
--   WITH CHECK, y el GRANT de columna deja title/description/due_at/
--   assignee_id/status escribibles. Verificado: el atacante no solo lee la
--   tarea ajena, la reasigna, la retitula y la cierra.
--
-- ES LA MISMA COMPOSICIÓN QUE YA SE RECHAZÓ UNA VEZ. El comentario de
-- "tasks: leer" (20260904010000) lo dice con todas las letras -- "dos
-- policies defendibles por separado que componen una fuga" -- y por eso tasks
-- no tiene rama admin/owner. "chat_messages: insertar" y "events: leer" son
-- otras dos policies defendibles por separado que componen otra fuga.
--
-- EL ESLABÓN QUE FALTABA: nadie verifica, al insertar la ficha, que el
-- remitente ya pudiera ver el evento o la tarea que referencia. Se cierra por
-- los dos lados, y hacen falta los dos:
--
--   (A) AL ESCRIBIR -- can_see_*_directly() en "chat_messages: insertar":
--       solo se puede apuntar a algo que el remitente ya alcanza por reglas
--       propias. Da el error temprano y claro (42501 en el INSERT) en vez de
--       una ficha que después no resuelve.
--
--   (C) AL LEER -- can_access_*() endurecidas: la ficha concede acceso solo
--       si QUIEN LA POSTEÓ alcanzaba la fila por reglas propias. Es lo único
--       RETROACTIVO (neutraliza sola las fichas ya plantadas, sin migración de
--       datos) y lo único REVOCABLE (si el que posteó pierde el acceso, el
--       permiso derivado se evapora; con solo (A), un evento posteado como
--       'public' y pasado después a 'private' se seguiría leyendo para
--       siempre). Arregla la premisa, no la puerta: chat_messages es una
--       tabla que el usuario escribe, y se la estaba usando como tabla de
--       autorización.
--
-- POR QUÉ NO EL GRANT DE COLUMNA (el mecanismo de la sección 10 de
-- 20260904010000, hoy usado solo para UPDATE). Un
-- `REVOKE INSERT (event_id, task_id)` es más hermético frente a columnas
-- futuras, y su costo es menor de lo que parece: no obligaría a pasar las RPC
-- enteras a DEFINER, alcanzaría con extraer el INSERT de la ficha a un helper
-- DEFINER mínimo, dejando el INSERT INTO events bajo INVOKER y por lo tanto
-- intacto el gate de rol de "events: insertar". Aun así no se eligió:
--   · No reemplaza a (A). El día que exista "compartir un evento existente en
--     el chat", ese helper DEFINER tendría que validar EXACTAMENTE el mismo
--     predicado que (A). Sería (A) + un GRANT, no (A) o el GRANT.
--   · No es retroactivo ni revocable. Eso solo lo da (C).
--   · Agregaría un camino de escritura DEFINER nuevo sin ganar nada que
--     (A)+(C) no den ya.
-- Consecuencia buscada: la decisión SECURITY INVOKER de create_chat_event /
-- create_chat_task (20260904030000, 20260904060000) NO SE REABRE. Las dos
-- siguen INVOKER y pasan el gate solas, porque insertan el evento/tarea con
-- created_by = auth.uid() en la sentencia anterior de la misma transacción y
-- cada sentencia plpgsql hace CommandCounterIncrement -- el helper STABLE ve
-- la fila nueva. Verificado.
--
-- QUÉ NO CIERRA, A PROPÓSITO: un destinatario de un evento 'selected', o un
-- admin, puede postear la ficha en una conversación con terceros, y esos
-- terceros lo leen. Eso es DESCLASIFICACIÓN POR ALGUIEN QUE YA TENÍA ACCESO
-- -- el acto humano de reenviar --, no una escalada, y es literalmente la
-- función que 20260904060000 vino a construir. Lo que se cierra es el
-- BOOTSTRAP: alcanzar algo que nunca se pudo ver.
--
-- ORDEN DEL ARCHIVO: helpers de (A) → helpers de (C) → policy → COMMENT
-- corregidos → auditoría.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. (A) ¿Alcanzo esto por sus PROPIAS reglas, sin contar las fichas del chat?
--
--    POR QUÉ SECURITY DEFINER ACÁ NO ES POR RECURSIÓN, aunque el idioma de la
--    casa sea el mismo. La sección 5 de 20260904010000 explica que DEFINER +
--    SET search_path son los dos atributos que bloquean el inlining y evitan
--    el 42P17; acá se comprobó que NO hay recursión ni siquiera sin ellos: el
--    helper lee events, y "events: leer" solo llega a chat_messages a través
--    de can_access_event, que ya es DEFINER -- la cadena corta ahí. Los dos
--    atributos van igual, por dos motivos REALES y distintos:
--      · costo: el cuerpo corre como postgres y se saltea la RLS de
--        events/tasks en vez de re-entrar en ella por cada fila;
--      · blindaje del refactor obvio. Ver el punto 2 de más abajo.
--
--    POR QUÉ ESTO DUPLICA LAS RAMAS DE "events: leer" EN VEZ DE QUE LA POLICY
--    LLAME AL HELPER. Se midió: reescribir "events: leer" como
--    (can_see_event_directly(id) OR can_access_event(id)) cuesta 6,4x sobre
--    50.000 eventos (1007 ms → 6462 ms). Envolver `created_by = auth.uid()`
--    en una función que re-selecciona la fila por id convierte una
--    comparación de columna en un index scan + get_my_role() + posible
--    is_event_recipient() POR FILA, y mata el corto-circuito barato del OR.
--    Y con el helper sin DEFINER, ese mismo refactor da 54001 stack depth
--    limit exceeded (no un 42P17 limpio: la recursión pasa por una llamada a
--    función, que el detector del rewriter no atrapa).
--    La duplicación se paga con una aserción anti-deriva en
--    scripts/leak-guardrails-smoke.sql, no con un comentario: si
--    "events: leer" se vuelve MÁS PERMISIVA la deriva da falsos negativos
--    (molestia); si se vuelve MÁS RESTRICTIVA da falsos positivos (agujero).
--    Esa asimetría es la que hay que vigilar.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_see_event_directly(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.events e
    where e.id = p_event_id
      and e.deleted_at is null
      and (
        e.created_by = auth.uid()
        or public.get_my_role() = any (array['admin', 'owner']::public.user_role[])
        or e.visibility = 'public'
        or (e.visibility = 'selected' and public.is_event_recipient(e.id))
      )
  );
$$;

ALTER FUNCTION public.can_see_event_directly(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_see_event_directly(uuid) IS
  '¿El usuario actual alcanza este evento SIN contar las fichas del chat? Son
  las cuatro ramas originales de "events: leer" (creador / admin-owner /
  public / selected+destinatario), a proposito SIN la quinta
  (can_access_event): es el gate de "chat_messages: insertar", y admitir ahi
  la rama derivada de la ficha permitiria encadenar el permiso -- A reenvia a
  B, B reenvia a C -- y borrar la ficha original dejaria de revocar nada.
  Duplica las ramas de la policy en vez de que la policy llame a este helper,
  y eso esta medido, no supuesto: al reves cuesta 6,4x. Ver la cabecera del
  archivo.';

-- created_by A SECAS, sin la rama assignee_id que "tasks: leer" sí tiene, y
-- NO es un descuido: assignee_id está en el GRANT UPDATE de tasks
-- (20260904010000, sección 10) *y* es rama de "tasks: leer" -- o sea, es una
-- columna que OTORGA PERMISOS y que el propio usuario puede escribir. Usarla
-- acá haría el gate forjable en dos pasos, y está verificado que lo era: un
-- lector-solo-por-chat se autoasigna la tarea y el gate se abre solo.
-- El COMMENT de can_access_task justificaba el UPDATE amplio diciendo que
-- "los GRANT de columna dejan created_by y deleted_at fuera de lo escribible"
-- -- cierto pero incompleto, y se corrige más abajo. created_by no está en
-- ese GRANT, así que no es forjable.
-- No pierde ningún caso legítimo: create_chat_task siempre pone
-- created_by = auth.uid(), y el índice único parcial de task_id ya impide que
-- exista más de una ficha viva por tarea, así que "reenviar la ficha de una
-- tarea" no es un flujo que exista.
CREATE OR REPLACE FUNCTION public.can_see_task_directly(p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.deleted_at is null
      and t.created_by = auth.uid()
  );
$$;

ALTER FUNCTION public.can_see_task_directly(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_see_task_directly(uuid) IS
  '¿El usuario actual alcanza esta tarea SIN contar la ficha del chat? Solo
  created_by, deliberadamente mas angosto que "tasks: leer": la rama
  assignee_id de esa policy NO sirve como gate porque assignee_id es
  escribible por authenticated (GRANT de columna de 20260904010000), asi que
  seria un predicado forjable -- quien alcanza la tarea solo por el chat se
  autoasigna y abre el gate. created_by no esta en ese GRANT.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. (C) La ficha concede solo si QUIEN LA POSTEÓ alcanzaba la fila.
--
--    Espejo exacto de los helpers de arriba, pero evaluado sobre m.sender_id
--    y en el momento de LEER. Eso lo hace retroactivo (una ficha ya plantada
--    deja de conceder sin tocar un solo dato) y revocable (si el remitente
--    pierde el acceso, el permiso derivado cae con él).
--
--    LA ASIMETRÍA ENTRE LAS DOS ES DELIBERADA y sigue a cada tabla:
--    can_access_event admite remitente admin/owner porque "events: leer"
--    tiene esa rama; can_access_task NO, porque "tasks: leer" no la tiene a
--    propósito (ver su comentario en 20260904010000). Meter admin acá sería
--    reintroducir por la puerta de atrás exactamente la composición que esa
--    decisión rechazó: el título de la tarea precarga el texto de un mensaje
--    directo.
--
--    CONTRAPARTIDA ACEPTADA: una ficha puede quedar sin resolver si su
--    remitente pierde el acceso después de postearla (le sacan el
--    event_recipients, o el evento pasa a 'private'). Es el "mensaje
--    fantasma" que 20260904060000 vino a evitar -- pero acá es la conducta
--    correcta, no el bug: el caso principal (el creador postea su propio
--    evento) es estable para siempre porque e.created_by = m.sender_id no
--    cambia, y el único que se apaga es el reenvío cuyo permiso de origen fue
--    revocado. Que la revocación se propague es la razón de ser de (C).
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
    join public.events e
      on e.id = m.event_id
    join public.profiles sp
      on sp.id = m.sender_id
    where m.event_id = p_event_id
      and m.deleted_at is null
      and e.deleted_at is null
      and (
        e.created_by = m.sender_id
        or sp.role = any (array['admin', 'owner']::public.user_role[])
        or e.visibility = 'public'
        or (
          e.visibility = 'selected'
          and exists (
            select 1 from public.event_recipients er
            where er.event_id = e.id and er.advisor_id = m.sender_id
          )
        )
      )
  );
$$;

ALTER FUNCTION public.can_access_event(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_access_event(uuid) IS
  '¿El usuario actual alcanza este evento por el chat? Rama extra de
  "events: leer" para que un evento posteado en una conversacion sea legible
  por sus miembros sin importar su visibility/event_recipients -- esos dos
  siguen gobernando la agenda personal (ver la vista events_agenda,
  20260904080000), no la ficha del chat.
  ENDURECIDA (incidente 2026-09-04): ya no alcanza con que EXISTA una ficha.
  Se exige ademas que EL REMITENTE alcanzara el evento por reglas propias --
  las mismas cuatro de can_see_event_directly, evaluadas sobre m.sender_id.
  Sin eso, cualquiera plantaba una ficha en un grupo propio apuntando a un
  event_id arbitrario (la FK no pasa por RLS) y se autoconcedia lectura.
  Este chequeo al LEER es el que hace la propiedad retroactiva y revocable;
  el WITH CHECK de "chat_messages: insertar" es su par al escribir.
  DEFINER porque cruza cuatro tablas con RLS propia.';

-- SIN rama admin/owner en la condición del remitente -- ver la cabecera de
-- esta sección y el comentario de "tasks: leer" en 20260904010000.
CREATE OR REPLACE FUNCTION public.can_access_task(p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    join public.tasks t
      on t.id = m.task_id
    where m.task_id = p_task_id
      and m.deleted_at is null
      and t.deleted_at is null
      and t.created_by = m.sender_id
  );
$$;

ALTER FUNCTION public.can_access_task(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_access_task(uuid) IS
  '¿El usuario actual alcanza esta tarea por el chat? tasks no tiene
  conversation_id propio -- su alcance es "puedo ver el mensaje que la lleva",
  y eso cruza tres tablas con RLS propia, asi que va DEFINER (mismo criterio y
  mismo nombre que can_access_lead / can_access_vehicle_logistics). Lo usan la
  policy de SELECT y la de UPDATE de tasks, con el MISMO alcance en las dos: si
  la de UPDATE fuera mas angosta, cualquier miembro del grupo veria el boton
  "Marcar hecho" de la ficha y se comeria un error crudo de Postgres al
  tocarlo.
  ENDURECIDA (incidente 2026-09-04): se exige que la tarea la haya creado EL
  REMITENTE de la ficha. Sin eso, cualquiera plantaba una ficha apuntando a un
  task_id arbitrario y se autoconcedia lectura Y ESCRITURA -- el indice unico
  parcial de task_id limitaba el alcance a las tareas sin ficha viva, pero no
  cerraba nada.
  Sin rama admin/owner del remitente, a proposito: "tasks: leer" tampoco la
  tiene (el titulo de la tarea precarga el texto de un mensaje directo), y
  admitirla aca la reintroduciria por la puerta de atras.
  CORRECCION al texto anterior de este COMMENT, que decia que "ampliar el
  UPDATE es seguro porque los GRANT de columna dejan created_by y deleted_at
  fuera de lo escribible": cierto pero incompleto -- assignee_id TAMBIEN
  otorga permisos (es rama de "tasks: leer") y estaba en ese GRANT. Se le
  quito en 20260904090000.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. (A) El gate, en la policy. ALTER POLICY, no DROP+CREATE -- mismo idioma
--    que 20260904020000 y 20260904060000.
--
--    Las dos condiciones nuevas van con `IS NULL OR`, no con un CASE sobre
--    kind: el CHECK chat_messages_payload_chk ya garantiza la coherencia
--    entre kind y las dos FK, así que repetirla acá sería una segunda fuente
--    de verdad. Y para el 100% del tráfico real (mensajes de texto) el
--    `event_id IS NULL` corta antes de llamar a nada -- medido, +3% sobre un
--    INSERT masivo de texto.
-- ───────────────────────────────────────────────────────────────────────────
ALTER POLICY "chat_messages: insertar" ON public.chat_messages
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_chat_member(conversation_id)
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()),
      false
    )
    AND (event_id IS NULL OR public.can_see_event_directly(event_id))
    AND (task_id IS NULL OR public.can_see_task_directly(task_id))
  );


-- ───────────────────────────────────────────────────────────────────────────
-- 4. El COMMENT del índice de eventos, corregido.
--
--    Decía: "event_id NO lleva unico: events preexiste al chat y postear un
--    evento ya existente en un segundo chat es plausible; NO CUESTA NADA
--    dejarlo abierto."
--
--    El índice NO se toca y su justificación se conserva entera -- postear un
--    evento ya existente en un segundo chat sigue siendo posible para quien
--    lo alcanza por sus propias reglas, que es exactamente el caso que la
--    frase describe. Lo que era falso es la última cláusula: SÍ COSTÓ. Era
--    cierta mientras una ficha fuera un puntero, y dejó de serlo el día que
--    can_access_event la convirtió en un permiso, sin que ese comentario se
--    releyera.
--    Uniquificar el índice tampoco habría sido el control correcto: limita a
--    UNA ficha, no valida QUIÉN la pone. La prueba está en tareas, donde el
--    índice único sí existe: redujo el alcance a las tareas sin ficha viva,
--    y no cerró nada.
-- ───────────────────────────────────────────────────────────────────────────
COMMENT ON INDEX public.idx_chat_messages_event IS
  'NO es unico, a proposito: events preexiste al chat y postear un evento ya
  existente en un segundo chat es plausible. Ese razonamiento sigue en pie,
  pero venia con un "no cuesta nada dejarlo abierto" que el incidente del
  2026-09-04 desmintio: costo la posibilidad de plantar una ficha apuntando a
  cualquier evento y autoconcederse lectura. Lo que valida QUIEN puede apuntar
  a que no es este indice -- es el WITH CHECK de "chat_messages: insertar" mas
  can_access_event (20260904070000). Un indice unico habria limitado a una
  ficha por evento sin preguntar de quien, que es la pregunta que importaba.';

COMMENT ON INDEX public.idx_chat_messages_task IS
  'Unico parcial: una tarea tiene A LO SUMO una ficha de origen viva. El
  deleted_at en el predicado evita quemar el task_id para siempre al borrar
  (suave) la ficha. OJO: esto es un invariante de MODELO, no un control de
  seguridad -- durante el incidente del 2026-09-04 fue lo unico que limito el
  alcance del ataque de tareas (solo las que no tenian ficha viva), y no lo
  cerro. El control es el WITH CHECK de "chat_messages: insertar" mas
  can_access_task.';


-- ───────────────────────────────────────────────────────────────────────────
-- 5. AUDITORÍA -- no hace falta migrar datos, porque (C) es retroactiva: una
--    ficha ya plantada por alguien que no alcanzaba la fila deja de conceder
--    sola, sin borrarla. Esta consulta lista las que quedaron en ese estado,
--    para revisarlas a ojo (una ficha que no resuelve se ve en el chat como
--    una tarjeta vacía, y conviene saber si hay alguna antes de que la UI
--    exista). No corre en la migración a propósito: es diagnóstico.
--
--      select m.id, m.conversation_id, m.sender_id, m.kind,
--             coalesce(e.title, t.title) as apunta_a
--        from public.chat_messages m
--        left join public.events e on e.id = m.event_id
--        left join public.tasks  t on t.id = m.task_id
--        left join public.profiles sp on sp.id = m.sender_id
--       where m.deleted_at is null
--         and (m.event_id is not null or m.task_id is not null)
--         and not (
--           case
--             when m.event_id is not null then
--               e.created_by = m.sender_id
--               or sp.role = any (array['admin','owner']::public.user_role[])
--               or e.visibility = 'public'
--               or (e.visibility = 'selected' and exists (
--                     select 1 from public.event_recipients er
--                      where er.event_id = e.id and er.advisor_id = m.sender_id))
--             else t.created_by = m.sender_id
--           end
--         );
--
--    En el seed habia exactamente una: 18000000-...-0010, con Diego posteando
--    un evento 'selected' de Miguel del que no era ni creador ni destinatario
--    -- la forma del ataque, escrita sin querer al sembrar. Corregida en
--    supabase/seed/09_chat.sql (pasa a postearla Ricardo, que si es
--    destinatario), y de paso ese caso ahora ejercita el reenvio legitimo.
-- ───────────────────────────────────────────────────────────────────────────
