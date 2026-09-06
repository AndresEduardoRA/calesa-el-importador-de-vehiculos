-- ═══════════════════════════════════════════════════════════════════════════
-- Responder a un mensaje: cita arriba de la respuesta, tocarla salta al
-- mensaje citado. Misma FORMA que event_id/vehicle_id/lead_id/quote_id
-- (20260904010000, 20260905040000): columna FK dedicada, CHECK estructural,
-- gate (A) al escribir en "chat_messages: insertar".
--
-- DIFERENCIA con las anteriores: reply_to_message_id es self-referencing
-- (chat_messages -> chat_messages) y ORTOGONAL a `kind` -- no entra en
-- chat_messages_payload_chk. Un texto, una ficha o una referencia pueden
-- todas ser una respuesta a nivel de esquema; esta entrega solo la expone
-- desde sendTextMessage (el composer de texto), no desde
-- sendReferenceMessage/createChatEvent/createChatTask -- ver README de chat.
--
-- LA TRAMPA DE SEGURIDAD: sin un chequeo estructural de que el mensaje
-- citado pertenece a la MISMA conversación, cualquier miembro de SU PROPIA
-- conversación podría insertar una respuesta cuyo reply_to_message_id
-- apunte a un mensaje de una conversación AJENA -- la FK no pasa por RLS, y
-- la cita renderizaría ese contenido a todos los miembros de la suya. Mismo
-- razonamiento que (A) en can_see_event_directly/can_see_vehicle_directly/
-- etc.: acá no hace falta ni siquiera "¿alcanzo esta fila por mis propias
-- reglas?" -- basta con "¿esta fila vive en la conversación en la que estoy
-- escribiendo?", un hecho puramente estructural, ajeno a is_chat_member y a
-- deleted_at.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 1. Columna nueva + CHECK anti-autocita.
--
--    FK RESTRICT (nunca CASCADE/SET NULL): mismo criterio que
--    event_id/vehicle_id/lead_id/quote_id -- no hay un delete_message() que
--    reescriba la cita en silencio, y el hard-delete directo de
--    chat_messages ya es un camino atípico hoy (la app borra en soft-delete
--    vía delete_chat_message()). Sin UNIQUE: responder al mismo mensaje
--    desde varios envíos es válido, igual que event_id/vehicle_id.
-- ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.chat_messages
  ADD COLUMN reply_to_message_id uuid REFERENCES public.chat_messages(id) ON DELETE RESTRICT;

ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_reply_not_self_chk
  CHECK (reply_to_message_id IS NULL OR reply_to_message_id <> id);

COMMENT ON COLUMN public.chat_messages.reply_to_message_id IS
  'Mensaje citado por esta respuesta, si la hay. Ortogonal a kind -- NO
  entra en chat_messages_payload_chk: no forma parte de "cuál de las FK del
  tipo está poblada", es un puntero aparte que puede acompañar a cualquier
  kind. Gate estructural: reply_target_in_conversation() en el WITH CHECK de
  "chat_messages: insertar" (más abajo) exige que la fila citada pertenezca
  a la MISMA conversación -- sin esto, cualquier miembro de un chat propio
  podría citar un mensaje de una conversación ajena y filtrar su contenido a
  su propio grupo, igual que el incidente que cerró 20260904070000 para
  fichas de evento/tarea. NO se agrega a la lista de columnas de
  GRANT UPDATE (body) de más abajo (§10 de 20260904010000): una respuesta no
  se re-apunta a otro mensaje después de enviada, solo se escribe al
  insertar.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. (A) ¿el mensaje citado pertenece a la MISMA conversación? Pura y
--    desacoplada a propósito de is_chat_member/deleted_at: es un hecho
--    estructural sobre dos columnas de la fila que se está insertando y la
--    fila citada, no una decisión de visibilidad -- por eso no hace falta
--    ninguna mitad (C): la lectura de la cita ya pasa entera por
--    "chat_messages: leer" (deleted_at IS NULL AND is_chat_member), la misma
--    policy que ya protege cualquier lectura de chat_messages.
-- ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reply_target_in_conversation(
  p_reply_to_message_id uuid,
  p_conversation_id uuid
) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_messages m
    where m.id = p_reply_to_message_id
      and m.conversation_id = p_conversation_id
  );
$$;

ALTER FUNCTION public.reply_target_in_conversation(uuid, uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.reply_target_in_conversation(uuid, uuid) IS
  '¿El mensaje citado vive en la MISMA conversación que la respuesta? DEFINER
  para que la respuesta sea un hecho estructural, independiente de cómo
  evolucione "chat_messages: leer" -- no depende de is_chat_member ni de
  deleted_at a propósito: citar un mensaje ya borrado en soft-delete sigue
  siendo estructuralmente válido (la cita degrada a "mensaje eliminado" en
  la hidratación, no hay nada que filtrar ahí), lo único que no puede pasar
  es cruzar de conversación.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. El gate, en la policy. ALTER POLICY, no DROP+CREATE -- mismo idioma que
--    20260904070000/20260905040000.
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
    AND (vehicle_id IS NULL OR public.can_see_vehicle_directly(vehicle_id))
    AND (lead_id IS NULL OR public.can_see_lead_directly(lead_id))
    AND (quote_id IS NULL OR public.can_see_quote_directly(quote_id))
    AND (
      reply_to_message_id IS NULL
      OR public.reply_target_in_conversation(reply_to_message_id, conversation_id)
    )
  );


-- ───────────────────────────────────────────────────────────────────────────
-- 4. Índice de seguimiento -- NO único, ver punto 1.
-- ───────────────────────────────────────────────────────────────────────────
CREATE INDEX idx_chat_messages_reply_to ON public.chat_messages
  USING btree (reply_to_message_id) WHERE reply_to_message_id IS NOT NULL;

COMMENT ON INDEX public.idx_chat_messages_reply_to IS
  'NO es único: responder al mismo mensaje desde varios envíos es válido,
  mismo criterio que idx_chat_messages_event/vehicle/lead/quote.';
