-- ═══════════════════════════════════════════════════════════════════════════
-- Vista chat_conversation_summaries -- "mis conversaciones" para el sidebar
-- del chat: nombre a mostrar (un directo se rotula con la otra persona),
-- preview del último mensaje y no-leídos, una fila por conversación.
--
-- POR QUÉ VISTA Y NO N QUERIES / RPC: el no-leído por conversación compara
-- chat_messages.created_at contra el last_read_at DE ESE MIEMBRO en ESA
-- conversación -- un dato correlacionado por fila (cada conversación tiene su
-- propio corte) que el query builder no arma en una sola llamada. Una RPC
-- daría el mismo resultado pero sin poder componerse con .select()/.order()
-- del lado cliente; N queries (una por conversación con su propio .gt())
-- funcionarían pero son N round-trips para algo trivial en SQL.
--
-- POR QUÉ NO ES EL CASO DE "acotar a los ids de una página" (CLAUDE.md): esa
-- regla es para un query de SEGUIMIENTO sobre una página ya acotada. Acá no
-- hay página -- "mis conversaciones" es el conjunto completo donde el usuario
-- es miembro, ya acotado por la RLS de chat_conversations (unas pocas
-- decenas de filas como mucho). Es la excepción que la misma sección de
-- CLAUDE.md nombra: una vista pre-agregada (una fila por conversación, no
-- por mensaje) se consulta entera.
--
-- SECURITY INVOKER, mismo molde que leads_safe (migración
-- 20260828050000_follow_up_preview_por_lector.sql), y por el mismo motivo:
-- "último follow-up por lead, respetando RLS de quien lee" es el mismo
-- problema que "último mensaje/no-leídos por conversación, respetando RLS de
-- quien lee". La primera versión de leads_safe usaba un trigger SECURITY
-- DEFINER que copiaba el resumen a una columna de leads, y eso filtró datos
-- privados entre leads -- el COMMENT de esa vista lo resume: "una columna
-- correlacionada conserva la regla de su origen; una columna copiada por un
-- trigger SECURITY DEFINER la pierde". Con security_invoker = true, TODA la
-- vista (subqueries incluidas) corre con los privilegios y la RLS de quien
-- consulta -- no hace falta filtrar nada a mano, y auth.uid() adentro de la
-- vista resuelve al usuario real de la sesión, no al dueño de la vista.
--
-- SIN ÍNDICES NUEVOS: idx_chat_messages_conversation (conversation_id,
-- created_at DESC) WHERE deleted_at IS NULL, de 20260904010000, ya cubre el
-- último mensaje y el conteo de no-leídos; el UNIQUE (conversation_id,
-- member_id) de chat_conversation_members ya cubre la lectura de la propia
-- membresía.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE VIEW public.chat_conversation_summaries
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
-- Solo aplica a directos: en un grupo, c.name ya es el nombre a mostrar.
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
-- El corte de "no leído" es el propio: la fila de membresía de auth.uid(),
-- no la de todos los miembros.
LEFT JOIN LATERAL (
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

ALTER VIEW public.chat_conversation_summaries OWNER TO postgres;

COMMENT ON VIEW public.chat_conversation_summaries IS
  '"Mis conversaciones" para el sidebar del chat: una fila por conversación
  visible para auth.uid() (la RLS de chat_conversations ya la acota), con el
  nombre del otro miembro para directos, preview del último mensaje y
  no-leídos ya calculados. security_invoker = true, mismo molde que
  leads_safe y por el mismo motivo: un dato de seguimiento que depende de
  quién lee necesita RLS correlacionada, no una copia DEFINER. Se consulta
  entera (sin paginar): es la excepción de "vista pre-agregada" que
  CLAUDE.md documenta frente a la regla de acotar querys de seguimiento a
  los ids de una página -- acá no hay página, hay un conjunto ya chico por
  RLS.';

GRANT SELECT ON public.chat_conversation_summaries TO authenticated;
