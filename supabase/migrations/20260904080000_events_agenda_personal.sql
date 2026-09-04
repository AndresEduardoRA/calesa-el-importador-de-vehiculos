-- ═══════════════════════════════════════════════════════════════════════════
-- events_agenda -- separar "qué ficha puedo abrir en el chat" de "qué va en
-- MI agenda". Segundo hallazgo del incidente del 2026-09-04
-- (20260904070000): el primero era una escalada, este es una fuga de la misma
-- forma, y por la misma causa.
--
-- QUÉ PASÓ. 20260904060000 sumó can_access_event(id) a "events: leer" para
-- que la ficha de un evento posteado en una conversación abriera para sus
-- miembros. Su propia cabecera dice que con eso "visibility/event_recipients
-- conservan su significado original (agenda personal)". No lo conservaron:
-- "events: leer" es una policy DE TABLA, no del chat, y
-- agenda/queries/agenda-calendar.ts hace `.select('*')` sin ningún filtro de
-- visibilidad -- su propio docstring lo dice: "RLS (events: leer) ya acota por
-- usuario/visibilidad". Resultado: un evento 'private' creado desde un grupo
-- aparece en el calendario /agenda de TODOS los miembros de esa conversación.
--
-- Eso contradice tres cosas a la vez: el texto de la UI
-- (agenda/lib/event-visibility.ts: 'Solo vos lo ves en tu agenda.'), el
-- COMMENT de la columna events.visibility ('private = creador + admin/owner')
-- y la afirmación de la propia entrada de DECISIONES que introdujo la rama.
--
-- ES LA MISMA COMPOSICIÓN OTRA VEZ, y vale anotarlo porque es el patrón que
-- este schema repite: una rama de policy pensada para un consumidor (el chat)
-- + una query que delega el 100% de su filtrado en la policy (la agenda).
-- Cada mitad es defendible sola. "events: leer" es además una policy
-- COMPARTIDA: agenda es su dueña original y no participó de aquella decisión.
--
-- POR QUÉ UNA VISTA Y NO UN FILTRO EN TS. La regla de visibilidad ya vive en
-- SQL; escribirla otra vez en TypeScript la pondría en dos lugares con
-- semánticas distintas, y CLAUDE.md es explícito en que ningún componente ni
-- query decide visibilidad por su cuenta. Una vista security_invoker es el
-- idioma que el repo ya usa para "la misma tabla, semántica más angosta"
-- (leads_safe, chat_conversation_summaries). Y le pone NOMBRE al concepto que
-- faltaba: "lo que va en una agenda personal" no era lo mismo que "lo que
-- puedo leer de events", y hasta hoy nada lo distinguía.
--
-- POR QUÉ NO SACAR can_access_event DE "events: leer". Se evaluó y no: es lo
-- único que hace que un evento 'private' posteado en un grupo abra su ficha
-- para los demás miembros, y sin ella vuelve el "mensaje fantasma" que
-- 20260904060000 vino a resolver. La rama se sostiene; lo que faltaba era
-- acotarla a su propósito en vez de dejarla desbordarse sobre todos los
-- lectores de la tabla.
--
-- QUÉ NO HACE FALTA TOCAR: dashboard/queries/advisor-reminders.ts ya replica
-- la policy a mano SIN la rama del chat (su comentario lo dice), así que ese
-- feed ya estaba del lado correcto. chat/queries/chat-messages.ts lee events
-- por id, acotado a los de la página de mensajes: ahí la rama del chat es
-- justamente la que tiene que aplicar, así que sigue usando `events`.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW public.events_agenda
  WITH (security_invoker = true) AS
SELECT e.*
  FROM public.events e
 WHERE public.can_see_event_directly(e.id);

ALTER VIEW public.events_agenda OWNER TO postgres;

COMMENT ON VIEW public.events_agenda IS
  'Los eventos que van en LA AGENDA PERSONAL del usuario actual: las cuatro
  ramas historicas de "events: leer" (creador / admin-owner / public /
  selected+destinatario), SIN la quinta (can_access_event, 20260904060000),
  que existe para que se pueda abrir la ficha de un evento en el chat y no
  para meter ese evento en el calendario de todos los miembros de la
  conversacion.
  security_invoker = true: corre con la RLS y los privilegios de quien
  consulta, asi que "events: leer" se sigue aplicando debajo y esta vista solo
  puede QUITAR filas, nunca agregar -- mismo molde que leads_safe y
  chat_conversation_summaries.
  Reusa can_see_event_directly (20260904070000) en vez de repetir las cuatro
  ramas: es la MISMA pregunta que el gate de "chat_messages: insertar", una
  sola definicion para los dos usos.
  Quien quiera el alcance completo de lectura (incluida la ficha del chat)
  consulta `events` directo, como hace chat/queries/chat-messages.ts.
  OJO con el SELECT e.*: la lista de columnas queda CONGELADA en el CREATE
  VIEW. Si se agrega una columna a events hay que volver a correr este CREATE
  OR REPLACE VIEW, o la vista se queda sin ella mientras el tipo generado y el
  alias AgendaEventRow (src/types/database.ts) siguen diciendo que esta.';

GRANT SELECT ON public.events_agenda TO authenticated;
GRANT SELECT ON public.events_agenda TO service_role;
