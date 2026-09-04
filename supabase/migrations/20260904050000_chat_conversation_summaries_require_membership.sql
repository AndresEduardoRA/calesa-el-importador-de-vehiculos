-- ═══════════════════════════════════════════════════════════════════════════
-- chat_conversation_summaries deja de mostrar conversaciones fantasma cuando
-- el creador ya no es miembro.
--
-- EL MECANISMO: "chat_conversations: leer" (20260904010000) es
-- created_by = auth.uid() OR is_chat_member(id). La rama created_by NO es
-- cosmética: Postgres aplica la policy de SELECT como WITH CHECK sobre la
-- fila que devuelve un INSERT ... RETURNING, y en el instante del primer
-- INSERT de create_chat_conversation (antes de que el segundo INSERT siembre
-- membresía -- son dos sentencias plpgsql separadas) todavía no existe
-- ninguna fila de chat_conversation_members; is_chat_member(id) da false y,
-- sin esa rama, ese RETURNING fallaría con 42501 siempre (ya documentado en
-- el comentario de esa policy). Esa rama sigue siendo necesaria -- el
-- problema no es que exista, es que sigue valiendo PARA SIEMPRE, incluso
-- después de que la membresía ya se sembró y el creador eventualmente deja
-- de ser miembro.
--
-- "chat_conversation_members: eliminar" ya permite member_id = auth.uid()
-- sin excepción para el creador -- cualquier miembro, creador incluido,
-- puede salir de una conversación (todavía no hay una action de "salir",
-- pero la RLS ya lo habilita). El día que exista: el creador que se va deja
-- una fila de chat_conversations que sigue siendo visible para él por la
-- rama created_by, pero vacía para siempre -- "chat_messages: leer" exige
-- is_chat_member(conversation_id), que ahora es false, así que los demás
-- LEFT JOIN LATERAL de esta vista (último mensaje, no-leídos) tampoco
-- encuentran nada. Una conversación fantasma en su sidebar, sin forma de que
-- desaparezca.
--
-- POR QUÉ ACÁ Y NO EN OTRO LADO:
--   - No se toca la rama created_by de "chat_conversations: leer" -- sigue
--     siendo necesaria para el RETURNING de la creación.
--   - No se impide que el creador se vaya -- "chat_conversation_members:
--     eliminar" ya decidió deliberadamente lo contrario, y restringirlo
--     ahora sería forzar una restricción de producto real para tapar un bug
--     de visualización.
--   - No se filtra en la query de TS -- exigiría una segunda consulta
--     (traer las filas, después intersectar contra membresía) para repetir
--     en TS un chequeo que ya es trivial en SQL. La vista existe
--     precisamente para personalizar por auth.uid() en un solo lugar.
--
-- EL FIX: la vista ya trae un LEFT JOIN LATERAL (my_membership) que busca la
-- fila de membresía del usuario actual para leer su last_read_at. Cambiarlo
-- a JOIN LATERAL (inner) hace que una conversación sin fila de membresía
-- para auth.uid() desaparezca del resultado -- "sos miembro o no aparecés",
-- sin agregar ninguna subquery nueva. CREATE OR REPLACE VIEW, mismo cuerpo,
-- un solo cambio (LEFT JOIN → JOIN en el bloque my_membership);
-- security_invoker se repite explícito. No hace falta re-GRANT: el objeto no
-- cambia de identidad (mismo oid), y CREATE OR REPLACE VIEW conserva los
-- privilegios ya otorgados sobre él.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW public.chat_conversation_summaries
WITH (security_invoker = true) AS
SELECT
  c.id,
  c.kind,
  c.name,
  c.is_everyone,
  c.created_by,
  c.created_at,
  counterpart.member_id                        AS counterpart_id,
  counterpart.full_name                        AS counterpart_name,
  last_msg.id                                  AS last_message_id,
  last_msg.kind                                AS last_message_kind,
  last_msg.body                                AS last_message_body,
  last_msg.sender_id                           AS last_message_sender_id,
  last_msg.created_at                          AS last_message_created_at,
  COALESCE(last_msg.created_at, c.created_at)  AS last_activity_at,
  COALESCE(unread.unread_count, 0)             AS unread_count
FROM public.chat_conversations c
LEFT JOIN LATERAL (
  SELECT cm.member_id, p.full_name
  FROM public.chat_conversation_members cm
  JOIN public.profiles p ON p.id = cm.member_id
  WHERE cm.conversation_id = c.id
    AND cm.member_id <> auth.uid()
  LIMIT 1
) counterpart ON c.kind = 'direct'
LEFT JOIN LATERAL (
  SELECT m.id, m.kind, m.body, m.sender_id, m.created_at
  FROM public.chat_messages m
  WHERE m.conversation_id = c.id
    AND m.deleted_at IS NULL
  ORDER BY m.created_at DESC
  LIMIT 1
) last_msg ON true
-- Antes: LEFT JOIN. Ahora INNER -- sin fila de membresía propia, la
-- conversación entera desaparece del resultado. Es el fix de esta migración.
JOIN LATERAL (
  SELECT cm.last_read_at
  FROM public.chat_conversation_members cm
  WHERE cm.conversation_id = c.id
    AND cm.member_id = auth.uid()
) my_membership ON true
LEFT JOIN LATERAL (
  SELECT count(*) AS unread_count
  FROM public.chat_messages m
  WHERE m.conversation_id = c.id
    AND m.deleted_at IS NULL
    AND m.sender_id <> auth.uid()
    AND (my_membership.last_read_at IS NULL OR m.created_at > my_membership.last_read_at)
) unread ON true;

COMMENT ON VIEW public.chat_conversation_summaries IS
  '"Mis conversaciones" para el sidebar del chat: una fila por conversación
  donde auth.uid() es miembro ACTUAL (el JOIN LATERAL de my_membership es
  INNER, no LEFT -- ver 20260904050000). Antes de ese cambio, la rama
  created_by de "chat_conversations: leer" dejaba ver conversaciones donde
  el usuario ya no es miembro (las creó y después se fue), vacías para
  siempre porque el resto de las lecturas sí exige membresía real. Nombre
  del otro miembro para directos, preview del último mensaje y no-leídos ya
  calculados. security_invoker = true, mismo molde que leads_safe: un dato
  de seguimiento que depende de quién lee necesita RLS correlacionada, no
  una copia DEFINER. Se consulta entera (sin paginar): es la excepción de
  "vista pre-agregada" que CLAUDE.md documenta frente a la regla de acotar
  querys de seguimiento a los ids de una página -- acá no hay página, hay un
  conjunto ya chico por RLS + membresía real.';
