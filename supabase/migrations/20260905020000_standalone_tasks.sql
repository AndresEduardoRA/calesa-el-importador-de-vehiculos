-- ═══════════════════════════════════════════════════════════════════════════
-- Una tarea puede nacer SIN conversación, creada desde la agenda.
--
-- HASTA ACÁ toda tarea nacía en el chat. create_chat_task (20260904060000)
-- exige p_conversation_id, escribe tasks + chat_messages en una transacción, y
-- valida que el responsable sea miembro de la conversación. El COMMENT de la
-- tabla ya bendecía el caso contrario desde el primer día -- "una tarea sin
-- mensaje de origen es válida y la ve su asignado y su creador" -- pero no
-- había forma de crearla ni regla para reasignarla.
--
-- QUÉ FALTABA, exactamente. `"tasks: leer"` tiene tres ramas: creador,
-- responsable, o miembro de la conversación que trae la ficha viva
-- (can_access_task). Para una tarea sin ficha la tercera es false SIEMPRE, así
-- que las otras dos ya dicen justo lo que el producto quiere -- "en mi agenda
-- veo las tareas que creé y las que me toca hacer". Esa policy NO SE TOCA acá,
-- y vale decirlo fuerte: la tentación era agregarle una cuarta rama, y no hace
-- falta ninguna. Esta migración no cambia una sola policy.
--
-- LO QUE SÍ HABÍA QUE ESCRIBIR es la regla de reasignación. 20260904090000
-- sacó assignee_id del GRANT UPDATE porque es una COLUMNA QUE OTORGA LECTURA
-- (es rama de "tasks: leer"), y dejó una regla: reasignar no puede CONCEDER
-- acceso -- el destino ya tiene que alcanzar la tarea por alguna rama
-- existente. Sobre una tarea sin conversación esa validación no tiene contra
-- qué correr: el EXISTS contra chat_messages da false, así que sólo califican
-- el creador y el responsable actual. Verificado contra Postgres local: la
-- creadora de la tarea 19000000-…-0001 del seed no puede pasarla a un tercero,
-- y el error que recibe además MIENTE -- habla de "la conversación de la
-- tarea", que no existe.
--
-- ═══ LA RAMA NUEVA, Y POR QUÉ NO REABRE LA REGLA ═══
--
-- Si el llamante es EL CREADOR y la tarea NUNCA TUVO FICHA, puede pasarla a
-- cualquiera del equipo. Tres razones, en orden de peso:
--
--   1. El creador REDACTÓ el contenido de una tarea suelta. Pasarla es
--      desclasificación de lo propio, no bootstrap -- la misma figura que
--      20260904070000 deja explícitamente fuera de alcance ("lo que se cierra
--      es el BOOTSTRAP: alcanzar algo que nunca se pudo ver").
--   2. YA PUEDE LLEGAR AL MISMO ESTADO FINAL HOY, y está medido: delete_task
--      lo permite al creador, y "tasks: insertar" acepta un INSERT con
--      cualquier assignee_id (sólo exige created_by = auth.uid() y no
--      bloqueado; los GRANT de INSERT nunca se tocaron). O sea que prohibir
--      la reasignación no protege NADA: obliga a un camino peor, que pierde
--      el id, el created_at y el historial de la fila.
--   3. Las tareas del chat quedan afuera POR CONSTRUCCIÓN, no por promesa: la
--      rama sólo se evalúa cuando is_standalone_task() da true, y para una
--      tarea nacida en el chat nunca lo da.
--
-- ═══ LA PUERTA DE AL LADO, CERRADA ANTES DE ABRIR ESTA ═══
--
-- is_standalone_task() consulta chat_messages SIN filtrar deleted_at, al revés
-- que can_access_task(). No es un descuido: es la línea más importante del
-- archivo. Si filtrara, delete_chat_message sería un paso de LAVADO --
-- borrás la ficha (borrado suave, permitido a su autor y a admin/owner), la
-- tarea "pasa a ser suelta", y su creador puede repartirle a un tercero un
-- título que cita el mensaje directo de otra persona. Que es exactamente la
-- fuga que "tasks: leer" evita al no tener rama admin/owner.
--
-- Medido, no supuesto: delete_chat_message hace `set deleted_at = now()`, la
-- fila SOBREVIVE. Así que "nació suelta" y "nació en el chat y le borraron la
-- ficha" son estados distinguibles para siempre, y este predicado los
-- distingue.
--
-- ═══ QUÉ NO SE TOCA, A PROPÓSITO ═══
--
--   · create_chat_task / create_chat_event: intactas. Las tareas del chat
--     siguen funcionando exactamente igual.
--   · assignee_id NO vuelve al GRANT UPDATE, por ningún motivo.
--   · "tasks: insertar": queda abierta a cualquier responsable, y es una
--     decisión. Dos motivos. (a) A LA HORA DEL INSERT TODA TAREA ES TODAVÍA
--     SUELTA -- la ficha de chat_messages se inserta DESPUÉS, en la sentencia
--     siguiente --, así que la policy no puede distinguir origen: cualquier
--     predicado que se le agregue le pega igual a las tareas del chat.
--     (b) Uno que exigiera "no bloqueado" en el destino SÍ cambiaría el
--     comportamiento del chat: Pedro Bloqueo es miembro de dos conversaciones
--     del seed y hoy create_chat_task lo acepta como responsable.
--     La laxitud que queda es la MISMA que ya tiene events -- la policy
--     "event_recipients: insertar" tampoco valida al destinatario, sólo al
--     creador del evento -- y por el mismo motivo de fondo: al crear, elegir
--     destinatario es elegir la audiencia de algo que uno acaba de escribir.
--   · Las tareas que ya existen no se migran: acá no hay un solo DML.
--
-- ORDEN DEL ARCHIVO: predicado → índice que lo sostiene → reassign_task →
-- COMMENT de la tabla.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. is_standalone_task -- ¿esta tarea nació fuera del chat?
--
--    Le pone NOMBRE al concepto que faltaba, igual que events_agenda
--    (20260904080000) se lo puso a "lo que va en una agenda personal": hasta
--    hoy "tarea suelta" era una propiedad que nadie podía preguntar.
--
--    SECURITY DEFINER, y acá el motivo es concreto y está medido, no ritual:
--    bajo RLS `authenticated` NO VE las fichas con deleted_at
--    ("chat_messages: leer" exige deleted_at IS NULL). Sin DEFINER, este
--    predicado devolvería TRUE para una tarea de chat cuya ficha fue borrada
--    -- que es exactamente el caso que tiene que dar FALSE, y exactamente el
--    lavado que la cabecera describe. El atributo no es decoración: es lo que
--    hace que el predicado sea correcto.
--
--    SIN GRANT EXECUTE explícito -- igual que is_chat_member, can_access_task
--    y can_see_task_directly: heredan EXECUTE del
--    ALTER DEFAULT PRIVILEGES del schema (20260824040742). Es un helper, no
--    una RPC pensada para invocarse directo.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_standalone_task(p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select not exists (
    select 1 from public.chat_messages m where m.task_id = p_task_id
  );
$$;

ALTER FUNCTION public.is_standalone_task(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.is_standalone_task(uuid) IS
  '¿Esta tarea nacio FUERA del chat? True solo si NUNCA existio una ficha
  (chat_messages.task_id) apuntandola.
  OJO CON EL deleted_at QUE NO ESTA: a diferencia de can_access_task, este
  predicado NO filtra por deleted_at, y es deliberado. Si filtrara,
  delete_chat_message seria un paso de LAVADO -- borrar la ficha convertiria
  una tarea nacida en el chat en "suelta", y su creador podria pasarle a un
  tercero un titulo que cita un mensaje directo ajeno. El borrado de fichas es
  SUAVE (la fila sobrevive con deleted_at seteado), asi que los dos estados
  son distinguibles para siempre y esta funcion los distingue.
  SECURITY DEFINER por eso mismo, no por recursion: bajo RLS `authenticated`
  no ve las fichas borradas ("chat_messages: leer" exige deleted_at IS NULL),
  asi que sin DEFINER devolveria true justo en el caso que tiene que dar
  false.
  Lo usa reassign_task para habilitar la unica rama que puede conceder lectura
  a un tercero, y por eso su exactitud es carga estructural.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. El índice que sostiene al predicado de arriba.
--
--    idx_chat_messages_task es UNIQUE PARCIAL sobre
--    (task_id) WHERE task_id IS NOT NULL AND deleted_at IS NULL, así que una
--    consulta que a propósito NO lleva el filtro de deleted_at no puede
--    usarlo. Medido con EXPLAIN antes de escribir esto: Seq Scan sobre
--    chat_messages.
--
--    Misma forma exacta que idx_chat_messages_event, que ya es este índice
--    para eventos -- no se estrena un idioma, se copia el que ya está. Cuesta
--    una fila por ficha (no por mensaje): el predicado parcial deja afuera
--    todo el tráfico de texto, que es el 100% del volumen real.
-- ───────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_chat_messages_task_any
  ON public.chat_messages USING btree (task_id) WHERE task_id IS NOT NULL;

COMMENT ON INDEX public.idx_chat_messages_task_any IS
  'Responde "¿esta tarea tuvo ALGUNA VEZ una ficha?" -- la pregunta de
  is_standalone_task (20260905020000), que a proposito no filtra por
  deleted_at y por eso no puede usar idx_chat_messages_task (unico parcial
  sobre deleted_at IS NULL). No es un invariante ni un control de seguridad:
  es solo el indice que evita el Seq Scan medido. El invariante de "una ficha
  viva por tarea" sigue siendo el otro indice, y el control de seguridad sigue
  siendo el WITH CHECK de "chat_messages: insertar" mas can_access_task.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. reassign_task -- misma firma, mismo DEFINER, mismo chequeo de permiso
--    del llamante. Lo único que cambia es el bloque de no-concesión, que pasa
--    a bifurcar por ORIGEN de la tarea.
--
--    La rama del chat queda BYTE POR BYTE la de 20260904090000. Eso es
--    intencional y es lo que hace que las tareas nacidas en el chat no
--    cambien de comportamiento: para ellas is_standalone_task() da false
--    siempre, así que la ejecución entra por el mismo elsif de antes.
--
--    Los mensajes de error se separan porque el viejo era falso para una
--    tarea suelta: hablaba de "la conversación de la tarea" cuando no hay
--    ninguna.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reassign_task(p_task_id uuid, p_assignee_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_created_by uuid;
  v_assignee_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_assignee_id is null then
    raise exception 'La tarea necesita un responsable.';
  end if;

  -- Permiso del llamante: mismo alcance que "tasks: editar". Sin cambios.
  select t.created_by, t.assignee_id into v_created_by, v_assignee_id
    from public.tasks t
   where t.id = p_task_id
     and t.deleted_at is null
     and (
       t.created_by = v_me
       or t.assignee_id = v_me
       or public.can_access_task(t.id)
     );

  if v_created_by is null then
    raise exception 'Tarea no encontrada o sin permiso para reasignarla'
      using errcode = '42501';
  end if;

  -- Regla de no-concesión. El destino que ya alcanza la tarea por creador o
  -- por responsable actual pasa sin preguntas, igual que antes: ahí no hay
  -- nada que conceder.
  if p_assignee_id <> v_created_by and p_assignee_id <> v_assignee_id then

    if public.is_standalone_task(p_task_id) then
      -- ── Tarea SUELTA (nacida en la agenda, sin ficha, nunca) ────────────
      -- Único caso en que reasignar SÍ concede lectura, y está acotado a
      -- quien escribió el contenido: pasarlo es desclasificación de lo
      -- propio, no bootstrap. Y no agrega capacidad real -- el creador ya
      -- puede llegar al mismo estado con delete_task + un INSERT nuevo.
      if v_me <> v_created_by then
        raise exception 'Solo quien creó la tarea puede pasarla a otra persona.'
          using errcode = '42501';
      end if;

      -- El destino, acotado al padrón real. Sólo corre en esta rama, así que
      -- el chat no se entera: create_chat_task sigue aceptando a cualquier
      -- miembro de la conversación, bloqueado incluido, como hasta hoy.
      if not exists (
        select 1 from public.profiles p
         where p.id = p_assignee_id
           and p.is_active
           and not p.is_blocked
      ) then
        raise exception 'El responsable tiene que ser alguien del equipo, activo y no bloqueado.'
          using errcode = '42501';
      end if;

    elsif not exists (
      -- ── Tarea nacida en el CHAT: la regla de 20260904090000, intacta ────
      select 1
        from public.chat_messages m
        join public.chat_conversation_members cm
          on cm.conversation_id = m.conversation_id
         and cm.member_id = p_assignee_id
       where m.task_id = p_task_id
         and m.deleted_at is null
    ) then
      raise exception 'El responsable tiene que ser miembro de la conversación de la tarea.'
        using errcode = '42501';
    end if;

  end if;

  update public.tasks
     set assignee_id = p_assignee_id
   where id = p_task_id;
end;
$$;

ALTER FUNCTION public.reassign_task(uuid, uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.reassign_task(uuid, uuid) IS
  'Cambia el responsable de una tarea. Unico camino de escritura de
  tasks.assignee_id para authenticated desde 20260904090000: esa columna
  salio del GRANT UPDATE porque es rama de "tasks: leer" y por lo tanto
  OTORGA PERMISOS -- escribirla directo era regalarle lectura a cualquiera.
  DEFINER porque la validacion cruza tasks + chat_messages +
  chat_conversation_members y necesita la membresia completa para decidir
  sobre un TERCERO; repite a mano el permiso del llamante ("tasks: editar")
  porque corre sin RLS.
  LA REGLA sigue siendo que reasignar NO PUEDE CONCEDER acceso: el destino ya
  tiene que alcanzar la tarea (creador, responsable actual, o miembro de la
  conversacion que trae la ficha viva).
  DESDE 20260905020000 bifurca por ORIGEN, porque una tarea sin conversacion
  no tiene contra que correr la validacion de membresia y quedaba
  estructuralmente imposible de pasar a un tercero. La rama del chat es
  identica a la anterior. La rama nueva -- SOLO para tareas que nunca tuvieron
  ficha (is_standalone_task) y SOLO para su creador -- es el unico punto donde
  reasignar concede lectura, y no reabre la regla: el creador redacto ese
  contenido, y ya podia llegar al mismo estado final con delete_task + un
  INSERT nuevo (los GRANT de INSERT nunca dejaron de aceptar cualquier
  assignee_id). Lo que la rama nueva NO permite es que el responsable actual
  reparta a un tercero algo que no escribio.';

GRANT ALL ON FUNCTION public.reassign_task(uuid, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reassign_task(uuid, uuid) TO service_role;


-- ───────────────────────────────────────────────────────────────────────────
-- 4. El COMMENT de la tabla decía "hoy nacen desde el chat". Ya no es cierto:
--    ahora son dos orígenes, y la diferencia entre ellos gobierna un permiso.
-- ───────────────────────────────────────────────────────────────────────────
COMMENT ON TABLE public.tasks IS
  'Tareas con responsable y vencimiento. DOS ORIGENES desde 20260905020000:
  nacidas en el chat (un chat_messages con kind = task las apunta, via
  create_chat_task) o SUELTAS, creadas desde la agenda con un INSERT normal y
  sin conversacion ninguna. La tabla nunca exigio la ficha; lo que faltaba era
  la regla de reasignacion para el segundo caso.
  La diferencia entre los dos origenes NO es cosmetica: gobierna quien puede
  reasignar la tarea (ver is_standalone_task y reassign_task), y se deriva de
  chat_messages.task_id SIN filtrar deleted_at, para que borrar la ficha no
  convierta una tarea de chat en suelta.
  Quien la ve: su responsable y su creador (dos ramas de "tasks: leer"), mas
  -- solo si tiene ficha viva -- los miembros de esa conversacion
  (can_access_task). Para una tarea suelta la tercera rama es false siempre,
  asi que son exactamente responsable + creador.
  status reusa follow_up_status, el mismo tipo que events.status -- no hay
  enum nuevo. El link con el chat vive SOLO en chat_messages.task_id: no hay
  source_message_id aca, porque dos FK mutuas obligarian a que ninguna de las
  dos sea NOT NULL (hay que insertar una fila primero) y porque el CHECK que
  exige que un mensaje kind = task tenga tarea solo es expresable del lado que
  apunta -- un CHECK no ve mas que su propia fila. La pregunta inversa (de que
  mensaje salio esta tarea) es un lookup por el indice unico parcial de
  chat_messages.task_id.';
