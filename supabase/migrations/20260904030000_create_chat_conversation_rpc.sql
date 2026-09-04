-- ═══════════════════════════════════════════════════════════════════════════
-- create_chat_conversation(kind, name, member_ids[], is_everyone) -- el punto
-- de extension que 20260904010000_chat_interno.sql dejo anotado en el
-- comentario de "chat_conversation_members: insertar": crear una conversacion
-- y sembrar su membresia son hoy dos pasos sueltos desde el cliente (primero
-- INSERT en chat_conversations, recien despues INSERT en
-- chat_conversation_members como creador), y agregar miembros a un grupo
-- ajeno es imposible por diseño. Esta RPC hace los dos INSERT en una
-- transaccion, y ademas resuelve los dos invariantes que el propio COMMENT de
-- chat_conversations declaro NO expresables como CHECK: "direct implica
-- exactamente 2 miembros" y su dedup.
--
-- SECURITY INVOKER, no DEFINER -- y es la decision central de este archivo.
-- Las inserciones que hace esta funcion son EXACTAMENTE las que el cliente ya
-- podia hacer en dos pasos, con las mismas policies. Bajo INVOKER esas
-- policies siguen aplicando adentro de la funcion, porque auth.uid() se
-- resuelve por sesion (GUC), no por quien definio la funcion:
--   - "chat_conversations: insertar" ya exige created_by = auth.uid(), el
--     gate de rol de is_everyone (20260904020000) y no bloqueado -- los tres
--     se cumplen solos, sin repetir nada aca.
--   - "chat_conversation_members: insertar" exige
--     is_chat_conversation_creator(conversation_id) -- cierto para las filas
--     que esta funcion siembra, porque el INSERT de chat_conversations ya
--     COMMITEO dentro de la misma transaccion cuando corre el segundo INSERT
--     (son dos sentencias plpgsql distintas, no un solo INSERT ... RETURNING),
--     asi que el helper si ve la fila nueva. El problema que forzo a escribir
--     is_chat_conversation_creator en 20260904010000 era puntual de un
--     INSERT ... RETURNING con snapshot de una sola sentencia -- aca no
--     aplica.
--   - La consulta de dedup de directos (abajo) lee chat_conversation_members
--     de OTRA persona (la del posible directo existente), y la policy de
--     SELECT ya lo permite: is_chat_member(conversation_id) es cierto para
--     CUALQUIER fila de una conversacion de la que el llamante es miembro,
--     sin importar de quien sea la fila. No hace falta leer con privilegios
--     elevados.
-- Si fuera SECURITY DEFINER, la funcion correria como postgres, sin RLS, y
-- ahi si habria que repetir a mano created_by, el gate de rol de is_everyone
-- y is_blocked -- igual que delete_chat_message/delete_task, que son DEFINER
-- porque necesitan sortear la trampa del borrado suave (un problema real que
-- no existe aca: esto es un INSERT, no un UPDATE contra un SELECT que se
-- autobloquea). INVOKER es estrictamente menos privilegio para el mismo
-- resultado: la funcion no hace nada que el llamante no pudiera hacer ya con
-- dos INSERT sueltos.
--
-- assert_authenticated()/assert_not_blocked() SI se llaman igual al empezar
-- -- no porque la seguridad dependa de ellos (RLS ya la garantiza en cada
-- INSERT), sino para fallar rapido con un mensaje claro antes de gastar
-- trabajo en la consulta de dedup, en vez de que el primer error posible sea
-- un 42501 de RLS a mitad de la funcion.
--
-- DEDUP DE DIRECTOS, en los dos sentidos del par: un advisory lock
-- transaccional (pg_advisory_xact_lock, liberado solo al terminar la
-- transaccion) sobre hashtextextended(least/greatest de los dos uuid)
-- serializa a un segundo intento concurrente sobre el MISMO par -- cuando le
-- toca correr, ya encuentra la fila que sembro el primero. Una colision de
-- hash entre dos pares distintos en el peor caso hace esperar a una llamada
-- no relacionada un instante -- nunca produce un dato incorrecto, porque
-- despues de tomar el lock la funcion igual vuelve a consultar la existencia
-- real. Si el directo YA EXISTE, se devuelve tal cual -- no es un error:
-- mismo idioma que create_lead (que ante un telefono duplicado devuelve el
-- lead existente en vez de fallar). Pedirle al cliente que siempre
-- pre-chequee antes de llamar a una RPC "atomica" derrota el proposito de
-- tenerla, y un segundo click en "escribirle a Diego" es un flujo normal de
-- UI, no un error de usuario.
--
-- "EQUIPO COMPLETO" -- misma RPC, un parametro mas (p_is_everyone), no una
-- segunda funcion: es la misma operacion (insertar chat_conversations +
-- sembrar membresia) con una bandera de mas, no un flujo distinto. El gate de
-- rol no necesita codigo nuevo -- bajo INVOKER, "chat_conversations:
-- insertar" ya exige admin/owner cuando is_everyone = true; esta funcion solo
-- pasa el valor. El 23505 crudo del indice unico (idx_chat_conversations_
-- everyone) NO debe llegar al cliente: el INSERT va envuelto en un
-- exception when unique_violation que lo traduce a un mensaje claro. Es el
-- UNICO camino, no una red de seguridad ante una carrera: bajo SECURITY
-- INVOKER, un pre-chequeo (select/exists contra chat_conversations) pasaria
-- por "chat_conversations: leer" (created_by = auth.uid() OR
-- is_chat_member(id)) -- un admin que no creo "Equipo completo" ni es
-- miembro de ese grupo (el caso mas comun) no ve esa fila, asi que ese
-- pre-chequeo daria false y dejaria pasar el INSERT igual. Es el
-- unique_violation del INSERT el que realmente frena el duplicado, siempre,
-- no solo en la carrera entre dos admins. Por eso no hay un select exists(...)
-- previo: en el caso rutinario no ve nada y no evita nada, solo seria una
-- consulta redundante antes del error real. El errcode se mantiene 23505
-- para que, si algo del lado cliente llega a mapear por codigo como ya hace
-- contact_categories/lead_tags, siga funcionando.
--
-- EL CREADOR SIEMPRE QUEDA COMO MIEMBRO: se concatena auth.uid() al array de
-- miembros antes de insertar, deduplicado -- asi el INSERT en
-- chat_conversation_members siempre lo incluye, sin depender de que el
-- cliente lo mande en p_member_ids.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.create_chat_conversation(
  p_kind text,
  p_name text,
  p_member_ids uuid[],
  p_is_everyone boolean DEFAULT false
) RETURNS uuid
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_other uuid;
  v_all_members uuid[];
  v_conversation_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_kind not in ('group', 'direct') then
    raise exception 'kind invalido: %', p_kind;
  end if;

  if p_kind = 'direct' and coalesce(p_is_everyone, false) then
    raise exception 'Una conversacion directa no puede marcarse como Equipo completo';
  end if;

  if p_kind = 'direct' then
    if array_length(p_member_ids, 1) is distinct from 1 then
      raise exception 'Una conversacion directa necesita exactamente un destinatario';
    end if;

    v_other := p_member_ids[1];
    if v_other = v_me then
      raise exception 'No podes iniciar una conversacion directa con vos mismo';
    end if;

    -- Serializa contra el mismo par mientras dure la transaccion.
    perform pg_advisory_xact_lock(
      hashtextextended(
        least(v_me, v_other)::text || '|' || greatest(v_me, v_other)::text,
        0
      )
    );

    select cm1.conversation_id into v_conversation_id
      from public.chat_conversation_members cm1
      join public.chat_conversation_members cm2
        on cm2.conversation_id = cm1.conversation_id
       and cm2.member_id = v_other
      join public.chat_conversations c on c.id = cm1.conversation_id
     where cm1.member_id = v_me
       and c.kind = 'direct'
     limit 1;

    if v_conversation_id is not null then
      return v_conversation_id;
    end if;

    v_all_members := array[v_me, v_other];
  else
    if p_name is null or btrim(p_name) = '' then
      raise exception 'Un grupo necesita nombre';
    end if;

    select array_agg(distinct m) into v_all_members
      from unnest(coalesce(p_member_ids, array[]::uuid[]) || array[v_me]) as m;
  end if;

  begin
    insert into public.chat_conversations (kind, name, is_everyone, created_by)
    values (
      p_kind,
      case when p_kind = 'direct' then null else p_name end,
      coalesce(p_is_everyone, false),
      v_me
    )
    returning id into v_conversation_id;
  exception when unique_violation then
    raise exception 'Ya existe la conversacion de Equipo completo' using errcode = '23505';
  end;

  insert into public.chat_conversation_members (conversation_id, member_id)
  select v_conversation_id, m from unnest(v_all_members) as m;

  return v_conversation_id;
end;
$$;

ALTER FUNCTION public.create_chat_conversation(text, text, uuid[], boolean) OWNER TO postgres;

COMMENT ON FUNCTION public.create_chat_conversation(text, text, uuid[], boolean) IS
  'Crea una conversacion y siembra su membresia en una transaccion. SECURITY
  INVOKER a proposito (ver cabecera del archivo): no hace nada que el
  llamante no pudiera hacer ya con dos INSERT sueltos, asi que corre con sus
  mismos permisos -- created_by, el gate de rol de is_everyone y is_blocked
  los sigue exigiendo la RLS existente, no esta funcion. Para kind = direct,
  dedupea el par (en los dos sentidos) bajo un advisory lock transaccional y
  devuelve la conversacion existente en vez de fallar. Para is_everyone =
  true, traduce el 23505 crudo del indice unico parcial en un mensaje claro.
  El creador siempre queda como miembro, este o no en p_member_ids.';

GRANT ALL ON FUNCTION public.create_chat_conversation(text, text, uuid[], boolean) TO authenticated;
GRANT ALL ON FUNCTION public.create_chat_conversation(text, text, uuid[], boolean) TO service_role;
