-- ═══════════════════════════════════════════════════════════════════════════
-- chat_unread_total() -- el total de no-leídos de auth.uid() en una sola
-- fila, para el badge del sidebar (chrome, se lee en CADA página del
-- dashboard, no solo en /chat).
--
-- POR QUÉ NO chat_conversation_summaries: esa vista (20260904040000) trae,
-- por conversación, cuatro LEFT JOIN LATERAL (contraparte, último mensaje,
-- membresía propia, no-leídos) -- todo lo que necesita el listado de /chat,
-- nada de lo que necesita el badge, que solo quiere un entero. Leerla entera
-- desde el layout global para sumar una columna paga las otras tres LATERAL
-- de balde en cada página del dashboard, no solo en /chat.
--
-- POR QUÉ NO N QUERIES (una por conversación, `{ count: 'exact', head: true }`
-- por cada una, patrón de getAgendaHeaderCounts): el comentario de la propia
-- vista ya lo descartó para este mismo problema -- "N queries (una por
-- conversación) funcionarían pero son N round-trips para algo trivial en
-- SQL". El corte de no-leído es por conversación (created_at contra el
-- last_read_at DE ESA fila de membresía), un dato correlacionado que
-- PostgREST no arma en un .select(); repetir N queries acá para el badge
-- ignoraría esa misma conclusión.
--
-- LA RESPUESTA: una función de una sola fila con SOLO el JOIN LATERAL de
-- no-leídos (mismo criterio exacto que la vista: deleted_at IS NULL,
-- sender_id <> auth.uid(), created_at > last_read_at o last_read_at NULL),
-- sumado en SQL. SECURITY INVOKER explícito (mismo molde que
-- create_chat_conversation, 20260904030000) -- la RLS de
-- chat_conversation_members/chat_messages sigue aplicando tal cual, no hace
-- falta filtrar nada a mano.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.chat_unread_total()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(SUM(unread.unread_count), 0)::integer
  FROM public.chat_conversation_members cm
  JOIN LATERAL (
    SELECT count(*) AS unread_count
    FROM public.chat_messages m
    WHERE m.conversation_id = cm.conversation_id
      AND m.deleted_at IS NULL
      AND m.sender_id <> auth.uid()
      AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)
  ) unread ON true
  WHERE cm.member_id = auth.uid();
$$;

ALTER FUNCTION public.chat_unread_total() OWNER TO postgres;

COMMENT ON FUNCTION public.chat_unread_total() IS
  'Total de mensajes no leídos de auth.uid() en todas sus conversaciones, en
  una sola fila -- para el badge del sidebar, que se lee en cada página del
  dashboard. Mismo criterio de no-leído que chat_conversation_summaries
  (20260904040000), pero sin sus otras tres LATERAL (contraparte, último
  mensaje, membresía): el badge no las necesita. SECURITY INVOKER: la RLS de
  chat_conversation_members/chat_messages sigue aplicando tal cual.';

GRANT EXECUTE ON FUNCTION public.chat_unread_total() TO authenticated;
