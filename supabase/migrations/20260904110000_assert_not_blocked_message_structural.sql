-- =====================================================================
-- Solo documentacion: el texto exacto que assert_not_blocked() lanza es
-- carga estructural, no un detalle de redaccion. conversation-actions.ts
-- (createConversation) lo compara con === para distinguir sus dos
-- posibles origenes de 42501 (bloqueado vs. gate de rol de is_everyone),
-- y desde esta misma ronda leak-guardrails-smoke.sql (bloque CHAT-6) hace
-- la misma comparacion textual para blindar el vinculo. Reescribir este
-- mensaje sin actualizar esos dos lugares rompe la desambiguacion en
-- silencio: un usuario bloqueado volveria a ver el mensaje de "solo un
-- admin puede crear Equipo completo" en vez del suyo propio, sin que
-- ningun test se ponga en rojo.
-- =====================================================================

COMMENT ON FUNCTION "public"."assert_not_blocked"() IS 'Lanza 42501 si el llamante tiene profiles.is_blocked = true. NO HACE NADA si auth.uid() es NULL, a proposito: pg_cron, los fan-outs de notificacion y los triggers de semillas corren sin usuario. La comprobacion de autenticacion es de cada funcion, no de este guardia. Ver 20260803170000. ADVERTENCIA (20260904110000): el texto exacto que lanza es carga estructural, no redaccion libre -- conversation-actions.ts#BLOCKED_MESSAGE lo compara con === y la asercion CHAT-6 de leak-guardrails-smoke.sql lo compara tambien, textualmente. Cambiarlo sin actualizar esos dos lugares rompe la desambiguacion en silencio.';
