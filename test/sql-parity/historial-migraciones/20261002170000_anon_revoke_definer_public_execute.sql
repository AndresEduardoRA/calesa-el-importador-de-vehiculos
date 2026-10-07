-- =============================================================================
-- Cierre de `anon` sobre las 36 funciones SECURITY DEFINER de `public` que
-- seguían ejecutables por el EXECUTE de PUBLIC
-- (docs/DECISIONES.md, 2026-10-02 — «anon cerrado», segunda parte)
-- =============================================================================
--
-- HOTFIX AUTÓNOMO: sólo REVOKE/GRANT sobre funciones que ya existen en
-- origin/main (las más tardías nacen en 20260915110000) y
-- con la firma que tienen allí. No depende de ninguna migración posterior y
-- puede aplicarse sola sobre producción.
--
-- Qué había. Postgres concede EXECUTE a PUBLIC al crear una función, y `anon`
-- lo hereda. 20260803180000 cerró el esquema entero, pero las funciones creadas
-- después sin su REVOKE quedaron abiertas: `verify:leaks` y `rbac-smoke` sólo
-- vigilaban listas escritas a mano y no las veían. Medido llamándolas de verdad
-- como `anon` (transacción con ROLLBACK):
--
--   · 14 mutadoras (delete_event, delete_task, delete_chat_message,
--     delete_vehicle_document, delete_vehicle_expense, reassign_task,
--     create/rename/set_active/swap de document_types, create_vehicle_state,
--     add/remove_vehicle_state_transition, update_visited_ttl): TODAS se frenan
--     con `assert_authenticated()` («No autenticado.», 42501) y no modifican
--     nada. Es la única barrera: un CREATE OR REPLACE que la pierda deja la
--     función abierta a cualquiera con la clave anon del bundle.
--   · 11 helpers booleanos: ninguna barrera. Seis devuelven false/NULL porque
--     comparan con auth.uid() (NULL); CINCO devuelven datos a anon —
--     can_see_quote_directly y can_see_vehicle_directly (¿existe esta
--     cotización/este vehículo fuera de la papelera?), can_see_event_directly
--     (¿es público este evento?), is_standalone_task (¿nació esta tarea en el
--     chat?) y reply_target_in_conversation (¿pertenece este mensaje a esta
--     conversación?). Es un oráculo de
--     existencia de un bit sobre un uuid: no escribe ni lista nada, y
--     necesita conocer el uuid.
--   · 11 funciones de trigger: no se pueden llamar directo (0A000), pero tenían
--     el mismo grant.
--
-- Qué hace. `REVOKE ALL … FROM PUBLIC` y `FROM anon`, estáticos y con firma
-- completa, sobre las 36, y un GRANT explícito a `authenticated` y
-- `service_role`. Esos GRANT ya existen en cada una (verificado en `proacl`);
-- se repiten para que la migración no dependa de que producción los tenga:
-- revocar PUBLIC a una función que `authenticated` sólo alcanzara por PUBLIC
-- rompería la app. No cambian nada donde ya están. Quedan fuera:
-- get_registration_open (la pantalla de login la llama como anon) y las RPC del
-- sitio público, que viven en el esquema `web`.
--
-- Ninguna política que aplique a anon ni vista de `web` llama a estas
-- funciones (verificado en pg_depend); la única vista que usa una,
-- `events_agenda`, es security_invoker y anon no puede leerla.
-- =============================================================================

BEGIN;

REVOKE ALL ON FUNCTION "public"."add_vehicle_state_transition"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_vehicle_state_transition"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."add_vehicle_state_transition"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_vehicle_state_transition"(uuid, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_access_event"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_access_event"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_access_event"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_event"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_access_task"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_access_task"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_access_task"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_task"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_see_event_directly"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_see_event_directly"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_see_event_directly"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_event_directly"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_see_lead_directly"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_see_lead_directly"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_see_lead_directly"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_lead_directly"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_see_quote_directly"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_see_quote_directly"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_see_quote_directly"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_quote_directly"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_see_task_directly"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_see_task_directly"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_see_task_directly"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_task_directly"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_see_vehicle_directly"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."can_see_vehicle_directly"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."can_see_vehicle_directly"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_vehicle_directly"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."chat_touch_ficha_messages"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."chat_touch_ficha_messages"() FROM "anon";
GRANT ALL ON FUNCTION "public"."chat_touch_ficha_messages"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."chat_touch_ficha_messages"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_document_type"(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_document_type"(text, text) FROM "anon";
GRANT ALL ON FUNCTION "public"."create_document_type"(text, text) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_document_type"(text, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_vehicle_state"(text, text, text, boolean, boolean, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_vehicle_state"(text, text, text, boolean, boolean, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."create_vehicle_state"(text, text, text, boolean, boolean, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_vehicle_state"(text, text, text, boolean, boolean, integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_chat_message"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_chat_message"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_chat_message"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_chat_message"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_event"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_event"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_event"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_event"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_task"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_task"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_task"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_task"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_vehicle_document"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_vehicle_document"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_vehicle_document"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_document"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."delete_vehicle_expense"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_vehicle_expense"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"(uuid, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."enforce_final_quote_edit"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_final_quote_edit"() FROM "anon";
GRANT ALL ON FUNCTION "public"."enforce_final_quote_edit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_final_quote_edit"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_chat_conversation_creator"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."is_chat_conversation_creator"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."is_chat_conversation_creator"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_chat_conversation_creator"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_chat_member"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."is_chat_member"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."is_chat_member"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_chat_member"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_standalone_task"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."is_standalone_task"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."is_standalone_task"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_standalone_task"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."lead_origins_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."lead_origins_guard"() FROM "anon";
GRANT ALL ON FUNCTION "public"."lead_origins_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."lead_origins_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."log_quote_revision"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."log_quote_revision"() FROM "anon";
GRANT ALL ON FUNCTION "public"."log_quote_revision"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_quote_revision"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_assert_role_coherence"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_assert_role_coherence"() FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_assert_role_coherence"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_assert_role_coherence"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_roles_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_roles_guard"() FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_roles_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_roles_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_sync_profile_role"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_sync_profile_role"() FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_sync_profile_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_sync_profile_role"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."rbac_user_roles_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rbac_user_roles_guard"() FROM "anon";
GRANT ALL ON FUNCTION "public"."rbac_user_roles_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_user_roles_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."reassign_task"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reassign_task"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."reassign_task"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reassign_task"(uuid, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."remove_vehicle_state_transition"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_vehicle_state_transition"(uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_vehicle_state_transition"(uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_vehicle_state_transition"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."rename_document_type"(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rename_document_type"(uuid, text) FROM "anon";
GRANT ALL ON FUNCTION "public"."rename_document_type"(uuid, text) TO "authenticated";
GRANT ALL ON FUNCTION "public"."rename_document_type"(uuid, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."reply_target_in_conversation"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reply_target_in_conversation"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."reply_target_in_conversation"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reply_target_in_conversation"(uuid, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_document_type_active"(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_document_type_active"(uuid, boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_document_type_active"(uuid, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_document_type_active"(uuid, boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."swap_document_type_sort_order"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."swap_document_type_sort_order"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."swap_document_type_sort_order"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."swap_document_type_sort_order"(uuid, uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_visited_ttl"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_visited_ttl"(integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."update_visited_ttl"(integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_visited_ttl"(integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."web_advisor_queue_sync"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."web_advisor_queue_sync"() FROM "anon";
GRANT ALL ON FUNCTION "public"."web_advisor_queue_sync"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_advisor_queue_sync"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() FROM "anon";
GRANT ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() TO "service_role";

COMMIT;
