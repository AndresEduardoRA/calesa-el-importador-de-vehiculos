-- ═══════════════════════════════════════════════════════════════════════════
-- tasks.assignee_id deja de ser escribible por authenticated. Tercer hallazgo
-- del incidente del 2026-09-04 (20260904070000), y el único que ya era una
-- escalada VIVA por sí sola, sin necesidad de plantar ninguna ficha.
--
-- EL AGUJERO. assignee_id está a la vez en dos lugares incompatibles:
--   · en el GRANT UPDATE de tasks (20260904010000, sección 10), y
--   · como rama de "tasks: leer" (assignee_id = auth.uid()).
-- O sea: es una COLUMNA QUE OTORGA PERMISOS y que el propio usuario puede
-- escribir. Y "tasks: editar" acepta can_access_task(id) con el mismo alcance
-- que el SELECT. Entonces cualquiera que alcance una tarea SOLO por el chat
-- puede reasignarla a alguien de AFUERA de la conversación y regalarle
-- lectura. Verificado contra Postgres local antes de escribir esto.
--
-- POR QUÉ NO LO CUBRÍA LO YA ESCRITO. 20260904060000 anotó esto como
-- "Resuelto" porque create_chat_task valida que el responsable sea miembro de
-- la conversación, y decía que era "el único punto de escritura de tasks en
-- todo el repo hoy". Cierto para el TypeScript, falso para la superficie
-- real: las RPC y las tablas están expuestas por PostgREST, y un
-- `PATCH /rest/v1/tasks?id=eq.<x>` con `{"assignee_id": "<quien sea>"}` no
-- pasa por ninguna Server Action. Es el mismo razonamiento que esa migración
-- aplica bien en otro lado -- "pasar por la Server Action de Next.js no es una
-- barrera de seguridad, es una conveniencia" -- y que no se aplicó acá.
-- El COMMENT de can_access_task lo justificaba diciendo que "ampliar el
-- UPDATE es seguro porque los GRANT de columna dejan created_by y deleted_at
-- fuera de lo escribible": cierto, pero la lista de columnas peligrosas
-- estaba incompleta. Corregido en 20260904070000.
--
-- EL CIERRE, en dos partes:
--   1. Sacar assignee_id del GRANT UPDATE. Hoy no cuesta nada: ningún TS del
--      repo escribe esa columna (el único que la toca es la RPC de creación,
--      que INSERTA -- y los GRANT de INSERT no se tocan acá).
--   2. Devolver la capacidad por una RPC que sí valide, que es el mecanismo
--      que el propio comentario de create_chat_task anticipaba: "si en el
--      futuro se agrega una action de reasignación general va a necesitar
--      repetir esta misma validación -- no es expresable en RLS de una sola
--      tabla". Sigue sin serlo: hay que comparar el CANDIDATO a assignee_id
--      (no el usuario actual) contra la membresía de la conversación que trae
--      la ficha, y tasks no tiene conversation_id propio.
--
-- LA REGLA que la RPC hace cumplir, y es la que define la fuga: reasignar no
-- puede CONCEDER acceso. El nuevo responsable tiene que poder leer la tarea
-- ya, por alguno de los caminos que "tasks: leer" reconoce -- ser su creador,
-- ser el responsable actual, o ser miembro de la conversación que trae la
-- ficha viva. Fuera de eso, reasignar es un regalo de lectura.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. El GRANT, sin assignee_id. Mismo idioma que la sección 10 de
--    20260904010000: el REVOKE va primero y es obligatorio.
--    status/title/description/due_at siguen abiertos: ninguna de las cuatro
--    aparece en una policy, así que ninguna otorga permisos. Es exactamente
--    el criterio que faltaba aplicar columna por columna.
-- ───────────────────────────────────────────────────────────────────────────
REVOKE UPDATE ON TABLE public.tasks FROM authenticated;
GRANT  UPDATE (title, description, due_at, status) ON TABLE public.tasks TO authenticated;


-- ───────────────────────────────────────────────────────────────────────────
-- 2. reassign_task -- DEFINER, y acá sí por el motivo clásico: la validación
--    cruza tasks + chat_messages + chat_conversation_members, tres tablas con
--    RLS propia, y necesita ver la membresía COMPLETA de la conversación (no
--    solo la fila del llamante) para decidir sobre un TERCERO. Como corre sin
--    RLS, repite a mano lo que la RLS haría: el permiso del llamante primero,
--    la regla de no-concesión después.
--    Encaja en la regla del repo para DEFINER (docs/DECISIONES.md, "Cierre de
--    F1/F2/F3/F5"): decide un permiso y opera sobre una fila que el llamante
--    nombró por id. No devuelve ningún conjunto.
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

  -- Permiso del llamante: mismo alcance que "tasks: editar".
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

  -- Regla de no-concesión: el destino ya tiene que alcanzar la tarea por
  -- alguno de los caminos de "tasks: leer". Si no, reasignar seria un regalo
  -- de lectura -- que es exactamente la fuga que esta migración cierra.
  if p_assignee_id <> v_created_by
     and p_assignee_id <> v_assignee_id
     and not exists (
       select 1
         from public.chat_messages m
         join public.chat_conversation_members cm
           on cm.conversation_id = m.conversation_id
          and cm.member_id = p_assignee_id
        where m.task_id = p_task_id
          and m.deleted_at is null
     )
  then
    raise exception 'El responsable tiene que ser miembro de la conversación de la tarea.'
      using errcode = '42501';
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
  porque corre sin RLS. La regla que hace cumplir es que reasignar NO PUEDE
  CONCEDER acceso: el destino ya tiene que alcanzar la tarea (creador,
  responsable actual, o miembro de la conversacion que trae la ficha viva).
  Es la misma validacion que create_chat_task hace al crear, ahora tambien
  para el unico otro momento en que assignee_id cambia.';

GRANT ALL ON FUNCTION public.reassign_task(uuid, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reassign_task(uuid, uuid) TO service_role;
