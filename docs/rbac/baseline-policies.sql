-- Baseline de políticas RLS — generado por scripts/rbac-smoke.sh
-- NO editar a mano. Es el texto exacto que Postgres tiene compilado,
-- y la fuente para revertir cualquier fase de docs/rbac/00-diseno-rbac.md.
-- Orden: schemaname, tablename, policyname (determinístico).

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_vehicle_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_vehicle_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_commission_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_document_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_quote_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_state_allowed_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_state_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_state_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_state_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_unit_transport ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.china_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_company_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_person_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customs_declaration_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customs_declarations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_vehicle_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flow_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flow_transport_carriers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flow_transport_ports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_link_hidden ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_advisors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_phones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_portal_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_strikethroughs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_tag_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_vehicle_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_state_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_box_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_conditions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_document_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_item_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_item_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_item_state_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_logistics_brackets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_origin_countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_project_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_quote_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_quote_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_state_allowed_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_state_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_state_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_transport_modes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_type_box_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_card_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_depreciation_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_formula_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_gc_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_ice_brackets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_vehicle_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trash_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_bodywork ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_note_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_state_allowed_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_state_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_state_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_state_transition_allowed_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_state_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_transport ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visited_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_advisor_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_article_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_contact_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.buckets_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.buckets_vectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.iceberg_namespaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.iceberg_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.s3_multipart_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.s3_multipart_uploads_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.vector_indexes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "app_settings: leer autenticado"
  ON public.app_settings
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "app_settings: no bloqueado (editar)"
  ON public.app_settings
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "app_settings: no bloqueado (leer)"
  ON public.app_settings
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "app_settings: owner editar"
  ON public.app_settings
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role))
  WITH CHECK ((get_my_role() = 'owner'::user_role));

CREATE POLICY "audit_logs: admin lee no-owner"
  ON public.audit_logs
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = 'admin'::user_role) AND ((actor_id IS NULL) OR (NOT (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = audit_logs.actor_id) AND (p.role = 'owner'::user_role))))))));

CREATE POLICY "audit_logs: nadie inserta directo"
  ON public.audit_logs
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "audit_logs: no bloqueado (leer)"
  ON public.audit_logs
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "audit_logs: solo owner lee"
  ON public.audit_logs
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role));

CREATE POLICY "catalog_categories: admin/owner gestionar"
  ON public.catalog_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "catalog_categories: leer autenticado"
  ON public.catalog_categories
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "catalog_vehicle_files: admin/owner gestionar"
  ON public.catalog_vehicle_files
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "catalog_vehicle_files: leer autenticado"
  ON public.catalog_vehicle_files
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "catalog_vehicle_images: admin/owner gestionar"
  ON public.catalog_vehicle_images
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "catalog_vehicle_images: leer autenticado"
  ON public.catalog_vehicle_images
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "catalog_vehicles: admin/owner gestionar"
  ON public.catalog_vehicles
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "catalog_vehicles: fuera de la papelera"
  ON public.catalog_vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((deleted_at IS NULL));

CREATE POLICY "catalog_vehicles: leer autenticado"
  ON public.catalog_vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "chat_conversation_members: editar"
  ON public.chat_conversation_members
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((member_id = auth.uid()))
  WITH CHECK (((member_id = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversation_members: eliminar"
  ON public.chat_conversation_members
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((((member_id = auth.uid()) OR is_chat_conversation_creator(conversation_id)) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversation_members: insertar"
  ON public.chat_conversation_members
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((is_chat_conversation_creator(conversation_id) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversation_members: leer"
  ON public.chat_conversation_members
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((member_id = auth.uid()) OR is_chat_member(conversation_id) OR is_chat_conversation_creator(conversation_id)));

CREATE POLICY "chat_conversation_members: no bloqueado"
  ON public.chat_conversation_members
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "chat_conversations: editar"
  ON public.chat_conversations
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((created_by = auth.uid()))
  WITH CHECK (((created_by = auth.uid()) AND (NOT is_everyone) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversations: eliminar"
  ON public.chat_conversations
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((created_by = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversations: insertar"
  ON public.chat_conversations
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((created_by = auth.uid()) AND ((NOT is_everyone) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_conversations: leer"
  ON public.chat_conversations
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((created_by = auth.uid()) OR is_chat_member(id)));

CREATE POLICY "chat_conversations: no bloqueado"
  ON public.chat_conversations
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "chat_messages: editar"
  ON public.chat_messages
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND (sender_id = auth.uid())))
  WITH CHECK (((sender_id = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_messages: eliminar"
  ON public.chat_messages
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((sender_id = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "chat_messages: insertar"
  ON public.chat_messages
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((sender_id = auth.uid()) AND is_chat_member(conversation_id) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false)) AND ((event_id IS NULL) OR can_see_event_directly(event_id)) AND ((task_id IS NULL) OR can_see_task_directly(task_id)) AND ((vehicle_id IS NULL) OR can_see_vehicle_directly(vehicle_id)) AND ((lead_id IS NULL) OR can_see_lead_directly(lead_id)) AND ((quote_id IS NULL) OR can_see_quote_directly(quote_id)) AND ((reply_to_message_id IS NULL) OR reply_target_in_conversation(reply_to_message_id, conversation_id))));

CREATE POLICY "chat_messages: leer"
  ON public.chat_messages
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND is_chat_member(conversation_id)));

CREATE POLICY "chat_messages: no bloqueado"
  ON public.chat_messages
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_commission_rates: gestionar"
  ON public.china_commission_rates
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "china_commission_rates: leer"
  ON public.china_commission_rates
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "china_commission_rates: no bloqueado"
  ON public.china_commission_rates
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_document_types: editar"
  ON public.china_document_types
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('china.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('china.catalog.write'::text) AS has_permission));

CREATE POLICY "china_document_types: eliminar"
  ON public.china_document_types
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('china.catalog.write'::text) AS has_permission));

CREATE POLICY "china_document_types: insertar"
  ON public.china_document_types
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('china.catalog.write'::text) AS has_permission));

CREATE POLICY "china_document_types: leer"
  ON public.china_document_types
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('china.unit.read'::text) AS has_permission));

CREATE POLICY "china_document_types: no bloqueado"
  ON public.china_document_types
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_quote_units: leer"
  ON public.china_quote_units
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('china.unit.read'::text) AS has_permission) OR (EXISTS ( SELECT 1
   FROM quotes q
  WHERE (q.id = china_quote_units.quote_id)))));

CREATE POLICY "china_quote_units: no bloqueado (leer)"
  ON public.china_quote_units
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_documents: editar"
  ON public.china_unit_documents
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('china.document.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('china.document.write'::text) AS has_permission));

CREATE POLICY "china_unit_documents: insertar"
  ON public.china_unit_documents
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('china.document.write'::text) AS has_permission));

CREATE POLICY "china_unit_documents: leer"
  ON public.china_unit_documents
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ( SELECT has_permission('china.unit.read'::text) AS has_permission)));

CREATE POLICY "china_unit_documents: no bloqueado (editar)"
  ON public.china_unit_documents
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_documents: no bloqueado (insertar)"
  ON public.china_unit_documents
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_documents: no bloqueado (leer)"
  ON public.china_unit_documents
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_allowed_roles: leer"
  ON public.china_unit_state_allowed_roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "china_unit_state_allowed_roles: no bloqueado (leer)"
  ON public.china_unit_state_allowed_roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_history: leer"
  ON public.china_unit_state_history
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('china.unit.read'::text) AS has_permission));

CREATE POLICY "china_unit_state_history: leer desde repuestos"
  ON public.china_unit_state_history
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.project.read'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_projects p
  WHERE (p.china_unit_id = china_unit_state_history.unit_id)))));

CREATE POLICY "china_unit_state_history: no bloqueado (leer)"
  ON public.china_unit_state_history
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_requirements: editar"
  ON public.china_unit_state_requirements
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('flows.china.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_state_requirements: eliminar"
  ON public.china_unit_state_requirements
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_state_requirements: insertar"
  ON public.china_unit_state_requirements
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_state_requirements: leer"
  ON public.china_unit_state_requirements
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "china_unit_state_requirements: no bloqueado"
  ON public.china_unit_state_requirements
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_transitions: eliminar"
  ON public.china_unit_state_transitions
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_state_transitions: insertar"
  ON public.china_unit_state_transitions
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_state_transitions: leer"
  ON public.china_unit_state_transitions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "china_unit_state_transitions: no bloqueado (borrar)"
  ON public.china_unit_state_transitions
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_transitions: no bloqueado (insertar)"
  ON public.china_unit_state_transitions
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_state_transitions: no bloqueado (leer)"
  ON public.china_unit_state_transitions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_states: editar"
  ON public.china_unit_states
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('flows.china.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_states: eliminar"
  ON public.china_unit_states
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_states: insertar"
  ON public.china_unit_states
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.china.write'::text) AS has_permission));

CREATE POLICY "china_unit_states: leer"
  ON public.china_unit_states
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "china_unit_states: no bloqueado"
  ON public.china_unit_states
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_transport: editar"
  ON public.china_unit_transport
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('china.unit.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('china.unit.write'::text) AS has_permission));

CREATE POLICY "china_unit_transport: insertar"
  ON public.china_unit_transport
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('china.unit.write'::text) AS has_permission));

CREATE POLICY "china_unit_transport: leer"
  ON public.china_unit_transport
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('china.unit.read'::text) AS has_permission));

CREATE POLICY "china_unit_transport: leer desde repuestos"
  ON public.china_unit_transport
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.project.read'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_projects p
  WHERE (p.china_unit_id = china_unit_transport.unit_id)))));

CREATE POLICY "china_unit_transport: no bloqueado (editar)"
  ON public.china_unit_transport
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_transport: no bloqueado (insertar)"
  ON public.china_unit_transport
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_unit_transport: no bloqueado (leer)"
  ON public.china_unit_transport
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_units: editar"
  ON public.china_units
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('china.unit.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('china.unit.write'::text) AS has_permission));

CREATE POLICY "china_units: leer"
  ON public.china_units
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('china.unit.read'::text) AS has_permission));

CREATE POLICY "china_units: leer desde repuestos"
  ON public.china_units
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.project.read'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_projects p
  WHERE (p.china_unit_id = china_units.id)))));

CREATE POLICY "china_units: no bloqueado (editar)"
  ON public.china_units
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "china_units: no bloqueado (leer)"
  ON public.china_units
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "contact_categories: admin/owner"
  ON public.contact_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "contact_categories: no bloqueado"
  ON public.contact_categories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "contact_companies: editar"
  ON public.contact_companies
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));

CREATE POLICY "contact_companies: eliminar"
  ON public.contact_companies
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));

CREATE POLICY "contact_companies: insertar"
  ON public.contact_companies
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (owner_id = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid())), false))));

CREATE POLICY "contact_companies: leer"
  ON public.contact_companies
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));

CREATE POLICY "contact_companies: no bloqueado"
  ON public.contact_companies
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "ccc: acceso"
  ON public.contact_company_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (can_access_contact_company(company_id))
  WITH CHECK (can_access_contact_company(company_id));

CREATE POLICY "contact_company_categories: no bloqueado"
  ON public.contact_company_categories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "contact_people: acceso"
  ON public.contact_people
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (can_access_contact_company(company_id))
  WITH CHECK (can_access_contact_company(company_id));

CREATE POLICY "contact_people: no bloqueado"
  ON public.contact_people
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "contact_person_categories: no bloqueado"
  ON public.contact_person_categories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "cpc: acceso"
  ON public.contact_person_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (can_access_contact_person(person_id))
  WITH CHECK (can_access_contact_person(person_id));

CREATE POLICY "customs_declaration_vehicles: editar"
  ON public.customs_declaration_vehicles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "customs_declaration_vehicles: eliminar"
  ON public.customs_declaration_vehicles
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "customs_declaration_vehicles: insertar"
  ON public.customs_declaration_vehicles
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "customs_declaration_vehicles: leer"
  ON public.customs_declaration_vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "customs_declaration_vehicles: no bloqueado"
  ON public.customs_declaration_vehicles
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "customs_declaration_vehicles: vehículo fuera de la papelera"
  ON public.customs_declaration_vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = customs_declaration_vehicles.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "customs_declarations: editar"
  ON public.customs_declarations
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND customs_declaration_in_full_scope(id)))
  WITH CHECK ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND customs_declaration_in_full_scope(id)));

CREATE POLICY "customs_declarations: eliminar"
  ON public.customs_declarations
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('logistics.customs.write'::text) AS has_permission) AND customs_declaration_in_full_scope(id)));

CREATE POLICY "customs_declarations: insertar"
  ON public.customs_declarations
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('logistics.customs.write'::text) AS has_permission));

CREATE POLICY "customs_declarations: leer"
  ON public.customs_declarations
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR (EXISTS ( SELECT 1
   FROM customs_declaration_vehicles cdv
  WHERE ((cdv.declaration_id = customs_declarations.id) AND (cdv.removed_at IS NULL) AND can_access_vehicle_logistics(cdv.vehicle_id))))));

CREATE POLICY "customs_declarations: no bloqueado"
  ON public.customs_declarations
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "dealer_vehicle_images: editar"
  ON public.dealer_vehicle_images
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "dealer_vehicle_images: eliminar"
  ON public.dealer_vehicle_images
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "dealer_vehicle_images: insertar"
  ON public.dealer_vehicle_images
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "dealer_vehicle_images: leer"
  ON public.dealer_vehicle_images
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "dealer_vehicles: editar"
  ON public.dealer_vehicles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "dealer_vehicles: eliminar"
  ON public.dealer_vehicles
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "dealer_vehicles: insertar"
  ON public.dealer_vehicles
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true)) AND (created_by = auth.uid())));

CREATE POLICY "dealer_vehicles: leer"
  ON public.dealer_vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "document_types: gestionar"
  ON public.document_types
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (( SELECT has_permission('logistics.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('logistics.catalog.write'::text) AS has_permission));

CREATE POLICY "document_types: leer"
  ON public.document_types
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "document_types: no bloqueado"
  ON public.document_types
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "event_recipients: eliminar"
  ON public.event_recipients
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR is_event_creator(event_id)));

CREATE POLICY "event_recipients: insertar"
  ON public.event_recipients
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR is_event_creator(event_id)));

CREATE POLICY "event_recipients: leer"
  ON public.event_recipients
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((advisor_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR is_event_creator(event_id)));

CREATE POLICY "event_recipients: no bloqueado (borrar)"
  ON public.event_recipients
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "event_recipients: no bloqueado (insertar)"
  ON public.event_recipients
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "event_recipients: no bloqueado (leer)"
  ON public.event_recipients
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "events: editar"
  ON public.events
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "events: eliminar"
  ON public.events
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "events: insertar"
  ON public.events
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (created_by = auth.uid()) AND (NOT ( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid())))));

CREATE POLICY "events: leer"
  ON public.events
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (visibility = 'public'::event_visibility) OR ((visibility = 'selected'::event_visibility) AND is_event_recipient(id)) OR can_access_event(id))));

CREATE POLICY "events: no bloqueado"
  ON public.events
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "expense_categories: gestionar"
  ON public.expense_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (( SELECT has_permission('logistics.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('logistics.catalog.write'::text) AS has_permission));

CREATE POLICY "expense_categories: leer"
  ON public.expense_categories
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "expense_categories: no bloqueado"
  ON public.expense_categories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "flow_settings: leer"
  ON public.flow_settings
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "flow_settings: no bloqueado (leer)"
  ON public.flow_settings
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "flow_transport_carriers: leer"
  ON public.flow_transport_carriers
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "flow_transport_carriers: no bloqueado (leer)"
  ON public.flow_transport_carriers
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "flow_transport_ports: leer"
  ON public.flow_transport_ports
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "flow_transport_ports: no bloqueado (leer)"
  ON public.flow_transport_ports
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "follow_ups: editar"
  ON public.follow_ups
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND ((advisor_id = auth.uid()) OR is_lead_owner(lead_id))))
  WITH CHECK (((advisor_id = auth.uid()) OR is_lead_owner(lead_id)));

CREATE POLICY "follow_ups: eliminar"
  ON public.follow_ups
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((advisor_id = auth.uid()) OR is_lead_owner(lead_id)));

CREATE POLICY "follow_ups: insertar"
  ON public.follow_ups
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((can_write_lead(lead_id) AND (advisor_id = auth.uid())));

CREATE POLICY "follow_ups: leer"
  ON public.follow_ups
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND can_access_lead(lead_id) AND ((advisor_id = auth.uid()) OR (visibility = 'public'::follow_up_visibility) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))));

CREATE POLICY "follow_ups: no bloqueado"
  ON public.follow_ups
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "help_link_hidden: gestionar propios"
  ON public.help_link_hidden
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "help_link_hidden: no bloqueado"
  ON public.help_link_hidden
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "help_links: editar"
  ON public.help_links
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((((owner_id IS NULL) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))) OR (owner_id = auth.uid())))
  WITH CHECK ((((owner_id IS NULL) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))) OR (owner_id = auth.uid())));

CREATE POLICY "help_links: eliminar"
  ON public.help_links
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((((owner_id IS NULL) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))) OR (owner_id = auth.uid())));

CREATE POLICY "help_links: insertar"
  ON public.help_links
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((((owner_id IS NULL) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))) OR (owner_id = auth.uid())));

CREATE POLICY "help_links: leer"
  ON public.help_links
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((owner_id IS NULL) OR (owner_id = auth.uid())));

CREATE POLICY "help_links: no bloqueado"
  ON public.help_links
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "invoice_counters: nadie directo"
  ON public.invoice_counters
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (false);

CREATE POLICY "lead_advisors: admin/owner gestionar"
  ON public.lead_advisors
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "lead_advisors: leer"
  ON public.lead_advisors
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((advisor_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR is_lead_owner(lead_id)));

CREATE POLICY "lead_advisors: no bloqueado"
  ON public.lead_advisors
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_favorites: eliminar propias"
  ON public.lead_favorites
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "lead_favorites: insertar propias"
  ON public.lead_favorites
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "lead_favorites: leer propias"
  ON public.lead_favorites
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "lead_favorites: no bloqueado (borrar)"
  ON public.lead_favorites
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_favorites: no bloqueado (insertar)"
  ON public.lead_favorites
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_favorites: no bloqueado (leer)"
  ON public.lead_favorites
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_origins: admin/owner gestionar"
  ON public.lead_origins
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "lead_origins: leer autenticado"
  ON public.lead_origins
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "lead_origins: no bloqueado"
  ON public.lead_origins
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_phones: editar con acceso"
  ON public.lead_phones
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (EXISTS ( SELECT 1
   FROM lead_advisors la
  WHERE ((la.lead_id = lead_phones.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL))))));

CREATE POLICY "lead_phones: eliminar con acceso"
  ON public.lead_phones
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (can_write_lead(lead_id));

CREATE POLICY "lead_phones: insertar con acceso"
  ON public.lead_phones
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (can_write_lead(lead_id));

CREATE POLICY "lead_phones: leer con acceso activo"
  ON public.lead_phones
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM lead_advisors la
  WHERE ((la.lead_id = lead_phones.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL)))));

CREATE POLICY "lead_phones: no bloqueado"
  ON public.lead_phones
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_portal_access: asesor dueño del lead"
  ON public.lead_portal_access
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM lead_advisors la
  WHERE ((la.lead_id = lead_portal_access.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL)))) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "lead_portal_access: no bloqueado (leer)"
  ON public.lead_portal_access
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_strikethroughs: eliminar propias"
  ON public.lead_strikethroughs
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "lead_strikethroughs: insertar propias"
  ON public.lead_strikethroughs
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "lead_strikethroughs: leer propias"
  ON public.lead_strikethroughs
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "lead_strikethroughs: no bloqueado (borrar)"
  ON public.lead_strikethroughs
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_strikethroughs: no bloqueado (insertar)"
  ON public.lead_strikethroughs
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_strikethroughs: no bloqueado (leer)"
  ON public.lead_strikethroughs
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_tag_assignments: eliminar"
  ON public.lead_tag_assignments
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))) AND can_write_lead(lead_id)));

CREATE POLICY "lead_tag_assignments: insertar"
  ON public.lead_tag_assignments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((EXISTS ( SELECT 1
   FROM lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))) AND can_write_lead(lead_id)));

CREATE POLICY "lead_tag_assignments: leer"
  ON public.lead_tag_assignments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))));

CREATE POLICY "lead_tag_assignments: no bloqueado (borrar)"
  ON public.lead_tag_assignments
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_tag_assignments: no bloqueado (insertar)"
  ON public.lead_tag_assignments
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_tag_assignments: no bloqueado (leer)"
  ON public.lead_tag_assignments
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "lead_tags: editar propias"
  ON public.lead_tags
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((owner_id = auth.uid()))
  WITH CHECK ((owner_id = auth.uid()));

CREATE POLICY "lead_tags: eliminar propias"
  ON public.lead_tags
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((owner_id = auth.uid()));

CREATE POLICY "lead_tags: insertar propias"
  ON public.lead_tags
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (COALESCE(p.is_blocked, false) = false))))));

CREATE POLICY "lead_tags: leer propias"
  ON public.lead_tags
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((owner_id = auth.uid()));

CREATE POLICY "lead_tags: no bloqueado"
  ON public.lead_tags
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "leads: admin/owner eliminar"
  ON public.leads
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "leads: editar"
  ON public.leads
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND can_write_lead(id)))
  WITH CHECK (((deleted_at IS NULL) AND can_write_lead(id)));

CREATE POLICY "leads: insertar"
  ON public.leads
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((created_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (COALESCE(p.is_blocked, false) = false))))));

CREATE POLICY "leads: leer"
  ON public.leads
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (created_by = auth.uid()) OR can_access_lead(id))));

CREATE POLICY "leads: no bloqueado"
  ON public.leads
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "notifications: leer propias"
  ON public.notifications
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((recipient_id = auth.uid()));

CREATE POLICY "notifications: no bloqueado (leer)"
  ON public.notifications
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "notifications: no insert directo"
  ON public.notifications
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "notifications: no update directo"
  ON public.notifications
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "office_vehicle_images: admin/owner gestionar"
  ON public.office_vehicle_images
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "office_vehicle_images: leer autenticado"
  ON public.office_vehicle_images
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "office_vehicles: admin/owner gestionar"
  ON public.office_vehicles
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY "office_vehicles: fuera de la papelera"
  ON public.office_vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((deleted_at IS NULL));

CREATE POLICY "office_vehicles: leer autenticado"
  ON public.office_vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "opportunities: editar"
  ON public.opportunities
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid()))))
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid())));

CREATE POLICY "opportunities: eliminar"
  ON public.opportunities
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid())));

CREATE POLICY "opportunities: insertar"
  ON public.opportunities
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((advisor_id = auth.uid()) AND can_write_lead(lead_id)));

CREATE POLICY "opportunities: leer"
  ON public.opportunities
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid()) OR can_access_lead(lead_id))));

CREATE POLICY "opportunities: no bloqueado"
  ON public.opportunities
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "opportunity_state_history: no bloqueado (leer)"
  ON public.opportunity_state_history
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "osh: leer"
  ON public.opportunity_state_history
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM opportunities o
  WHERE ((o.id = opportunity_state_history.opportunity_id) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR can_access_lead(o.lead_id))))));

CREATE POLICY "osh: no insert directo"
  ON public.opportunity_state_history
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "part_box_sizes: borrar"
  ON public.part_box_sizes
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_box_sizes: editar"
  ON public.part_box_sizes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_box_sizes: insertar"
  ON public.part_box_sizes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_box_sizes: leer"
  ON public.part_box_sizes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote_config.write'::text) AS has_permission) OR ( SELECT has_permission('parts.quote.write'::text) AS has_permission)));

CREATE POLICY "part_box_sizes: no bloqueado"
  ON public.part_box_sizes
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_conditions: editar"
  ON public.part_conditions
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_conditions: eliminar"
  ON public.part_conditions
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_conditions: insertar"
  ON public.part_conditions
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_conditions: leer"
  ON public.part_conditions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_conditions: no bloqueado"
  ON public.part_conditions
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_document_types: editar"
  ON public.part_document_types
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_document_types: eliminar"
  ON public.part_document_types
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_document_types: insertar"
  ON public.part_document_types
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_document_types: leer"
  ON public.part_document_types
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_document_types: no bloqueado"
  ON public.part_document_types
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_documents: editar"
  ON public.part_item_documents
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.document.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.document.write'::text) AS has_permission));

CREATE POLICY "part_item_documents: insertar"
  ON public.part_item_documents
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.document.write'::text) AS has_permission));

CREATE POLICY "part_item_documents: leer"
  ON public.part_item_documents
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ( SELECT has_permission('parts.project.read'::text) AS has_permission)));

CREATE POLICY "part_item_documents: no bloqueado (editar)"
  ON public.part_item_documents
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_documents: no bloqueado (insertar)"
  ON public.part_item_documents
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_documents: no bloqueado (leer)"
  ON public.part_item_documents
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_notes: editar"
  ON public.part_item_notes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.project.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.project.write'::text) AS has_permission));

CREATE POLICY "part_item_notes: insertar"
  ON public.part_item_notes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.project.write'::text) AS has_permission));

CREATE POLICY "part_item_notes: leer"
  ON public.part_item_notes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_item_notes: no bloqueado (editar)"
  ON public.part_item_notes
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_notes: no bloqueado (insertar)"
  ON public.part_item_notes
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_notes: no bloqueado (leer)"
  ON public.part_item_notes
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_item_state_history: leer"
  ON public.part_item_state_history
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_item_state_history: no bloqueado (leer)"
  ON public.part_item_state_history
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_items: editar"
  ON public.part_items
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.project.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.project.write'::text) AS has_permission));

CREATE POLICY "part_items: insertar"
  ON public.part_items
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('parts.project.write'::text) AS has_permission) AND (surplus_at IS NULL) AND (EXISTS ( SELECT 1
   FROM part_states s
  WHERE ((s.id = part_items.current_state_id) AND s.is_initial AND s.is_active)))));

CREATE POLICY "part_items: leer"
  ON public.part_items
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_items: no bloqueado (editar)"
  ON public.part_items
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_items: no bloqueado (insertar)"
  ON public.part_items
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_items: no bloqueado (leer)"
  ON public.part_items
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_logistics_brackets: borrar"
  ON public.part_logistics_brackets
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_logistics_brackets: editar"
  ON public.part_logistics_brackets
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_logistics_brackets: insertar"
  ON public.part_logistics_brackets
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_logistics_brackets: leer"
  ON public.part_logistics_brackets
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote_config.write'::text) AS has_permission) OR ( SELECT has_permission('parts.quote.write'::text) AS has_permission)));

CREATE POLICY "part_logistics_brackets: no bloqueado"
  ON public.part_logistics_brackets
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_origin_countries: editar"
  ON public.part_origin_countries
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_origin_countries: eliminar"
  ON public.part_origin_countries
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_origin_countries: insertar"
  ON public.part_origin_countries
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_origin_countries: leer"
  ON public.part_origin_countries
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_origin_countries: no bloqueado"
  ON public.part_origin_countries
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_project_payments: borrar"
  ON public.part_project_payments
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_project_payments: editar"
  ON public.part_project_payments
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.cost.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_project_payments: insertar"
  ON public.part_project_payments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_project_payments: leer"
  ON public.part_project_payments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.cost.read'::text) AS has_permission));

CREATE POLICY "part_project_payments: no bloqueado"
  ON public.part_project_payments
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_projects: editar"
  ON public.part_projects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.project.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.project.write'::text) AS has_permission));

CREATE POLICY "part_projects: insertar"
  ON public.part_projects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.project.write'::text) AS has_permission));

CREATE POLICY "part_projects: leer"
  ON public.part_projects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_projects: no bloqueado (editar)"
  ON public.part_projects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_projects: no bloqueado (insertar)"
  ON public.part_projects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_projects: no bloqueado (leer)"
  ON public.part_projects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_purchases: borrar"
  ON public.part_purchases
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_purchases: editar"
  ON public.part_purchases
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.cost.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_purchases: insertar"
  ON public.part_purchases
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.cost.write'::text) AS has_permission));

CREATE POLICY "part_purchases: leer"
  ON public.part_purchases
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.cost.read'::text) AS has_permission));

CREATE POLICY "part_purchases: no bloqueado"
  ON public.part_purchases
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quote_lines: borrar"
  ON public.part_quote_lines
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_quotes q
  WHERE ((q.id = part_quote_lines.quote_id) AND (q.status = 'draft'::text))))));

CREATE POLICY "part_quote_lines: editar"
  ON public.part_quote_lines
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_quotes q
  WHERE ((q.id = part_quote_lines.quote_id) AND (q.status = 'draft'::text))))))
  WITH CHECK ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_quotes q
  WHERE ((q.id = part_quote_lines.quote_id) AND (q.status = 'draft'::text))))));

CREATE POLICY "part_quote_lines: insertar"
  ON public.part_quote_lines
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_quotes q
  WHERE ((q.id = part_quote_lines.quote_id) AND (q.status = 'draft'::text))))));

CREATE POLICY "part_quote_lines: leer"
  ON public.part_quote_lines
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) OR ( SELECT has_permission('parts.cost.read'::text) AS has_permission)));

CREATE POLICY "part_quote_lines: no bloqueado"
  ON public.part_quote_lines
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quote_settings: insertar"
  ON public.part_quote_settings
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_quote_settings: leer"
  ON public.part_quote_settings
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote_config.write'::text) AS has_permission) OR ( SELECT has_permission('parts.quote.write'::text) AS has_permission)));

CREATE POLICY "part_quote_settings: no bloqueado (insertar)"
  ON public.part_quote_settings
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quote_settings: no bloqueado (leer)"
  ON public.part_quote_settings
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quotes: borrar"
  ON public.part_quotes
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (status = 'draft'::text)));

CREATE POLICY "part_quotes: editar"
  ON public.part_quotes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (status = 'draft'::text)))
  WITH CHECK ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) AND (status = 'draft'::text)));

CREATE POLICY "part_quotes: leer"
  ON public.part_quotes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote.write'::text) AS has_permission) OR ( SELECT has_permission('parts.cost.read'::text) AS has_permission)));

CREATE POLICY "part_quotes: no bloqueado (borrar)"
  ON public.part_quotes
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quotes: no bloqueado (editar)"
  ON public.part_quotes
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_quotes: no bloqueado (leer)"
  ON public.part_quotes
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_state_allowed_roles: leer"
  ON public.part_state_allowed_roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "part_state_allowed_roles: no bloqueado (leer)"
  ON public.part_state_allowed_roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_state_requirements: editar"
  ON public.part_state_requirements
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('flows.parts.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_state_requirements: eliminar"
  ON public.part_state_requirements
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_state_requirements: insertar"
  ON public.part_state_requirements
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_state_requirements: leer"
  ON public.part_state_requirements
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "part_state_requirements: no bloqueado"
  ON public.part_state_requirements
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_state_transitions: eliminar"
  ON public.part_state_transitions
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_state_transitions: insertar"
  ON public.part_state_transitions
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_state_transitions: leer"
  ON public.part_state_transitions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "part_state_transitions: no bloqueado (borrar)"
  ON public.part_state_transitions
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_state_transitions: no bloqueado (insertar)"
  ON public.part_state_transitions
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_state_transitions: no bloqueado (leer)"
  ON public.part_state_transitions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_states: editar"
  ON public.part_states
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('flows.parts.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_states: eliminar"
  ON public.part_states
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_states: insertar"
  ON public.part_states
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('flows.parts.write'::text) AS has_permission));

CREATE POLICY "part_states: leer"
  ON public.part_states
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "part_states: no bloqueado"
  ON public.part_states
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_transport_modes: editar"
  ON public.part_transport_modes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_transport_modes: eliminar"
  ON public.part_transport_modes
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_transport_modes: insertar"
  ON public.part_transport_modes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_transport_modes: leer"
  ON public.part_transport_modes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('parts.project.read'::text) AS has_permission));

CREATE POLICY "part_transport_modes: no bloqueado"
  ON public.part_transport_modes
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_type_box_rates: borrar"
  ON public.part_type_box_rates
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_type_box_rates: editar"
  ON public.part_type_box_rates
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_type_box_rates: insertar"
  ON public.part_type_box_rates
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.quote_config.write'::text) AS has_permission));

CREATE POLICY "part_type_box_rates: leer"
  ON public.part_type_box_rates
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.quote_config.write'::text) AS has_permission) OR ( SELECT has_permission('parts.quote.write'::text) AS has_permission)));

CREATE POLICY "part_type_box_rates: no bloqueado"
  ON public.part_type_box_rates
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "part_types: editar"
  ON public.part_types
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_types: eliminar"
  ON public.part_types
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_types: insertar"
  ON public.part_types
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (( SELECT has_permission('parts.catalog.write'::text) AS has_permission));

CREATE POLICY "part_types: leer"
  ON public.part_types
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.project.read'::text) AS has_permission) OR ( SELECT has_permission('parts.quote_config.write'::text) AS has_permission) OR ( SELECT has_permission('parts.quote.write'::text) AS has_permission)));

CREATE POLICY "part_types: no bloqueado"
  ON public.part_types
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "permissions: leer"
  ON public.permissions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "permissions: no bloqueado (leer)"
  ON public.permissions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "pipeline_stages: dueño gestionar"
  ON public.pipeline_stages
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (owns_pipeline(pipeline_id))
  WITH CHECK (owns_pipeline(pipeline_id));

CREATE POLICY "pipeline_stages: leer autenticado"
  ON public.pipeline_stages
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "pipeline_stages: no bloqueado"
  ON public.pipeline_stages
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "pipeline_transitions: dueño gestionar"
  ON public.pipeline_transitions
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (owns_pipeline(pipeline_id))
  WITH CHECK (owns_pipeline(pipeline_id));

CREATE POLICY "pipeline_transitions: leer autenticado"
  ON public.pipeline_transitions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "pipeline_transitions: no bloqueado"
  ON public.pipeline_transitions
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "pipelines: dueño editar"
  ON public.pipelines
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((owner_id = auth.uid()))
  WITH CHECK ((owner_id = auth.uid()));

CREATE POLICY "pipelines: dueño eliminar"
  ON public.pipelines
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((owner_id = auth.uid()));

CREATE POLICY "pipelines: dueño insertar"
  ON public.pipelines
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (COALESCE(p.is_blocked, false) = false))))));

CREATE POLICY "pipelines: leer autenticado"
  ON public.pipelines
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "pipelines: no bloqueado"
  ON public.pipelines
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "ports: admin/owner gestionar"
  ON public.ports
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "ports: leer autenticado"
  ON public.ports
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "ports: no bloqueado"
  ON public.ports
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "profiles: admin editar"
  ON public.profiles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((get_my_role() = 'admin'::user_role) AND (id <> auth.uid()) AND (role <> 'owner'::user_role)))
  WITH CHECK (((get_my_role() = 'admin'::user_role) AND (id <> auth.uid()) AND (role <> 'owner'::user_role)));

CREATE POLICY "profiles: editar propio"
  ON public.profiles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((id = auth.uid()))
  WITH CHECK (((id = auth.uid()) AND (role = ( SELECT p.role
   FROM profiles p
  WHERE (p.id = auth.uid()))) AND (is_blocked = ( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid()))) AND (is_active = ( SELECT p.is_active
   FROM profiles p
  WHERE (p.id = auth.uid())))));

CREATE POLICY "profiles: leer todos autenticado"
  ON public.profiles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "profiles: no bloqueado (borrar)"
  ON public.profiles
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "profiles: no bloqueado (editar)"
  ON public.profiles
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "profiles: no bloqueado (leer)"
  ON public.profiles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((id = auth.uid()) OR (NOT caller_is_blocked())));

CREATE POLICY "profiles: owner editar"
  ON public.profiles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role))
  WITH CHECK (((get_my_role() = 'owner'::user_role) AND ((id <> auth.uid()) OR ((role = ( SELECT p.role
   FROM profiles p
  WHERE (p.id = auth.uid()))) AND (is_blocked = ( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid()))) AND (is_active = ( SELECT p.is_active
   FROM profiles p
  WHERE (p.id = auth.uid())))))));

CREATE POLICY "profiles: owner eliminar"
  ON public.profiles
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role));

CREATE POLICY "push_subscriptions: gestionar propias"
  ON public.push_subscriptions
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "push_subscriptions: no bloqueado"
  ON public.push_subscriptions
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "push_subscriptions: service role lee todas"
  ON public.push_subscriptions
  AS PERMISSIVE
  FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY "quote_attachments: editar admin/owner"
  ON public.quote_attachments
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "quote_attachments: eliminar admin/owner"
  ON public.quote_attachments
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "quote_attachments: leer"
  ON public.quote_attachments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_attachments: no bloqueado"
  ON public.quote_attachments
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_attachments: subir autenticado"
  ON public.quote_attachments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((uploaded_by = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid())), false))));

CREATE POLICY "quote_card_template_versions: leer"
  ON public.quote_card_template_versions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_card_template_versions: no bloqueado (leer)"
  ON public.quote_card_template_versions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_comments: editar"
  ON public.quote_comments
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((author_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))))
  WITH CHECK (((author_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "quote_comments: eliminar"
  ON public.quote_comments
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((author_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "quote_comments: insertar"
  ON public.quote_comments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((author_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (COALESCE(p.is_blocked, false) = false))))));

CREATE POLICY "quote_comments: leer"
  ON public.quote_comments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_comments: no bloqueado"
  ON public.quote_comments
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_depreciation_factors: gestionar"
  ON public.quote_depreciation_factors
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "quote_depreciation_factors: leer"
  ON public.quote_depreciation_factors
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_depreciation_factors: no bloqueado"
  ON public.quote_depreciation_factors
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_favorites: eliminar propias"
  ON public.quote_favorites
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "quote_favorites: insertar propias"
  ON public.quote_favorites
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "quote_favorites: leer propias"
  ON public.quote_favorites
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY "quote_favorites: no bloqueado (borrar)"
  ON public.quote_favorites
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_favorites: no bloqueado (insertar)"
  ON public.quote_favorites
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_favorites: no bloqueado (leer)"
  ON public.quote_favorites
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_formula_versions: leer"
  ON public.quote_formula_versions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_formula_versions: no bloqueado (leer)"
  ON public.quote_formula_versions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_invoices: anular admin/owner"
  ON public.quote_invoices
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "quote_invoices: emitir"
  ON public.quote_invoices
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((created_by = auth.uid()) AND (get_my_role() = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "quote_invoices: leer"
  ON public.quote_invoices
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quote_invoices: no bloqueado (editar)"
  ON public.quote_invoices
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_invoices: no bloqueado (insertar)"
  ON public.quote_invoices
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_invoices: no bloqueado (leer)"
  ON public.quote_invoices
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_reports: cotización fuera de la papelera"
  ON public.quote_reports
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_reports.quote_id) AND (q.deleted_at IS NULL)))));

CREATE POLICY "quote_reports: eliminar admin/owner"
  ON public.quote_reports
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "quote_reports: insertar propio"
  ON public.quote_reports
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((reporter_id = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid())), false))));

CREATE POLICY "quote_reports: leer"
  ON public.quote_reports
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (reporter_id = auth.uid())));

CREATE POLICY "quote_reports: no bloqueado (borrar)"
  ON public.quote_reports
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_reports: no bloqueado (insertar)"
  ON public.quote_reports
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_reports: no bloqueado (leer)"
  ON public.quote_reports
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quote_revisions: leer autor y admin"
  ON public.quote_revisions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_revisions.quote_id) AND (q.created_by = auth.uid())))) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "quote_revisions: nadie inserta directo"
  ON public.quote_revisions
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "quote_revisions: no bloqueado (leer)"
  ON public.quote_revisions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quotes: editar"
  ON public.quotes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "quotes: fuera de la papelera"
  ON public.quotes
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((deleted_at IS NULL));

CREATE POLICY "quotes: insertar"
  ON public.quotes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (created_by = auth.uid())));

CREATE POLICY "quotes: leer"
  ON public.quotes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "quotes: no bloqueado (editar)"
  ON public.quotes
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quotes: no bloqueado (insertar)"
  ON public.quotes
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "quotes: no bloqueado (leer)"
  ON public.quotes
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "role_permissions: leer"
  ON public.role_permissions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "role_permissions: no bloqueado (leer)"
  ON public.role_permissions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "roles: leer"
  ON public.roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "roles: no bloqueado (leer)"
  ON public.roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "sales: editar"
  ON public.sales
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "sales: eliminar"
  ON public.sales
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "sales: insertar"
  ON public.sales
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (created_by = auth.uid())));

CREATE POLICY "sales: leer"
  ON public.sales
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid()) OR can_access_lead(lead_id))));

CREATE POLICY "sales: no bloqueado"
  ON public.sales
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "share_templates: editar"
  ON public.share_templates
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((owner_id = auth.uid()))
  WITH CHECK ((owner_id = auth.uid()));

CREATE POLICY "share_templates: eliminar"
  ON public.share_templates
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((owner_id = auth.uid()));

CREATE POLICY "share_templates: insertar"
  ON public.share_templates
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((owner_id = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "share_templates: leer"
  ON public.share_templates
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((visibility = 'shared'::text) OR (owner_id = auth.uid())));

CREATE POLICY "share_templates: no bloqueado"
  ON public.share_templates
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "shipment_vehicles: leer"
  ON public.shipment_vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "shipment_vehicles: no bloqueado (leer)"
  ON public.shipment_vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "shipment_vehicles: vehículo fuera de la papelera"
  ON public.shipment_vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = shipment_vehicles.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "shipments: leer"
  ON public.shipments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR (EXISTS ( SELECT 1
   FROM shipment_vehicles sv
  WHERE ((sv.shipment_id = shipments.id) AND (sv.removed_at IS NULL) AND can_access_vehicle_logistics(sv.vehicle_id))))));

CREATE POLICY "shipments: no bloqueado (leer)"
  ON public.shipments
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "tasks: editar"
  ON public.tasks
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND ((assignee_id = auth.uid()) OR (created_by = auth.uid()) OR can_access_task(id))))
  WITH CHECK ((((assignee_id = auth.uid()) OR (created_by = auth.uid()) OR can_access_task(id)) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "tasks: eliminar"
  ON public.tasks
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((created_by = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "tasks: insertar"
  ON public.tasks
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((created_by = auth.uid()) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))));

CREATE POLICY "tasks: leer"
  ON public.tasks
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((assignee_id = auth.uid()) OR (created_by = auth.uid()) OR can_access_task(id))));

CREATE POLICY "tasks: no bloqueado"
  ON public.tasks
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "tax_ice_brackets: gestionar"
  ON public.tax_ice_brackets
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "tax_ice_brackets: leer"
  ON public.tax_ice_brackets
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "tax_ice_brackets: no bloqueado"
  ON public.tax_ice_brackets
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "tax_vehicle_types: gestionar"
  ON public.tax_vehicle_types
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "tax_vehicle_types: leer"
  ON public.tax_vehicle_types
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "tax_vehicle_types: no bloqueado"
  ON public.tax_vehicle_types
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "team_invitations: leer"
  ON public.team_invitations
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (( SELECT has_permission('rbac.user_role.write'::text) AS has_permission));

CREATE POLICY "team_invitations: no bloqueado (leer)"
  ON public.team_invitations
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "transport_rates: gestionar"
  ON public.transport_rates
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "transport_rates: leer"
  ON public.transport_rates
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "transport_rates: no bloqueado"
  ON public.transport_rates
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "transport_routes: gestionar"
  ON public.transport_routes
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "transport_routes: leer"
  ON public.transport_routes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "transport_routes: no bloqueado"
  ON public.transport_routes
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "trash_batches: admin/owner leen todo, asesor lo suyo"
  ON public.trash_batches
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (created_by = auth.uid())));

CREATE POLICY "trash_batches: no bloqueado (leer)"
  ON public.trash_batches
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "user_roles: leer"
  ON public.user_roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "user_roles: no bloqueado (leer)"
  ON public.user_roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_bodywork: leer"
  ON public.vehicle_bodywork
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_bodywork: no bloqueado (leer)"
  ON public.vehicle_bodywork
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_bodywork: vehículo fuera de la papelera"
  ON public.vehicle_bodywork
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_bodywork.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_documents: editar"
  ON public.vehicle_documents
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('logistics.document.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT has_permission('logistics.document.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_documents: eliminar"
  ON public.vehicle_documents
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('logistics.document.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_documents: insertar"
  ON public.vehicle_documents
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('logistics.document.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_documents: leer"
  ON public.vehicle_documents
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND (( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id))));

CREATE POLICY "vehicle_documents: no bloqueado"
  ON public.vehicle_documents
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_documents: vehículo fuera de la papelera"
  ON public.vehicle_documents
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_documents.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_expenses: editar"
  ON public.vehicle_expenses
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('logistics.expense.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT has_permission('logistics.expense.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_expenses: eliminar"
  ON public.vehicle_expenses
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('logistics.expense.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_expenses: insertar"
  ON public.vehicle_expenses
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('logistics.expense.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_expenses: leer"
  ON public.vehicle_expenses
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND (( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id))));

CREATE POLICY "vehicle_expenses: no bloqueado"
  ON public.vehicle_expenses
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_expenses: vehículo fuera de la papelera"
  ON public.vehicle_expenses
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_expenses.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_follow_ups: editar"
  ON public.vehicle_follow_ups
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))));

CREATE POLICY "vehicle_follow_ups: eliminar"
  ON public.vehicle_follow_ups
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "vehicle_follow_ups: insertar"
  ON public.vehicle_follow_ups
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (created_by = auth.uid())));

CREATE POLICY "vehicle_follow_ups: leer"
  ON public.vehicle_follow_ups
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (visibility = 'public'::follow_up_visibility) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))));

CREATE POLICY "vehicle_follow_ups: no bloqueado"
  ON public.vehicle_follow_ups
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_follow_ups: vehículo fuera de la papelera"
  ON public.vehicle_follow_ups
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_follow_ups.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_interests: editar"
  ON public.vehicle_interests
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((advisor_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "vehicle_interests: eliminar"
  ON public.vehicle_interests
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((advisor_id = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "vehicle_interests: insertar"
  ON public.vehicle_interests
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((advisor_id = auth.uid()) AND can_write_lead(lead_id)));

CREATE POLICY "vehicle_interests: leer"
  ON public.vehicle_interests
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid()) OR can_access_lead(lead_id)));

CREATE POLICY "vehicle_interests: no bloqueado"
  ON public.vehicle_interests
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_interests: vehículo fuera de la papelera"
  ON public.vehicle_interests
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_interests.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_leads: admin/owner gestionar"
  ON public.vehicle_leads
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "vehicle_leads: leer"
  ON public.vehicle_leads
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR can_access_lead(lead_id)));

CREATE POLICY "vehicle_leads: no bloqueado"
  ON public.vehicle_leads
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_note_documents: insertar"
  ON public.vehicle_note_documents
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('logistics.document.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM vehicle_notes n
  WHERE ((n.id = vehicle_note_documents.note_id) AND (n.created_by = ( SELECT auth.uid() AS uid)) AND (n.deleted_at IS NULL) AND can_access_vehicle_logistics(n.vehicle_id))))));

CREATE POLICY "vehicle_note_documents: leer"
  ON public.vehicle_note_documents
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM vehicle_notes n
  WHERE (n.id = vehicle_note_documents.note_id))));

CREATE POLICY "vehicle_note_documents: no bloqueado (insertar)"
  ON public.vehicle_note_documents
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_note_documents: no bloqueado (leer)"
  ON public.vehicle_note_documents
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_notes: editar"
  ON public.vehicle_notes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))))
  WITH CHECK ((can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))));

CREATE POLICY "vehicle_notes: insertar"
  ON public.vehicle_notes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))));

CREATE POLICY "vehicle_notes: leer"
  ON public.vehicle_notes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_notes: no bloqueado (editar)"
  ON public.vehicle_notes
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_notes: no bloqueado (insertar)"
  ON public.vehicle_notes
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_notes: no bloqueado (leer)"
  ON public.vehicle_notes
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_notes: vehículo fuera de la papelera"
  ON public.vehicle_notes
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_payments: editar admin y owner"
  ON public.vehicle_payments
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = 'owner'::user_role) OR ((get_my_role() = 'admin'::user_role) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))))))
  WITH CHECK (((get_my_role() = 'owner'::user_role) OR ((get_my_role() = 'admin'::user_role) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false)) AND (deleted_at IS NULL))));

CREATE POLICY "vehicle_payments: eliminar solo owner"
  ON public.vehicle_payments
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role));

CREATE POLICY "vehicle_payments: insertar admin y owner"
  ON public.vehicle_payments
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((created_by = auth.uid()) AND ((get_my_role() = 'owner'::user_role) OR ((get_my_role() = 'admin'::user_role) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), false))))));

CREATE POLICY "vehicle_payments: leer"
  ON public.vehicle_payments
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR can_access_lead(lead_id))));

CREATE POLICY "vehicle_payments: no bloqueado"
  ON public.vehicle_payments
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_payments: vehículo fuera de la papelera"
  ON public.vehicle_payments
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_payments.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_reservations: no bloqueado"
  ON public.vehicle_reservations
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_reservations: vehículo fuera de la papelera"
  ON public.vehicle_reservations
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_reservations.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vr: editar"
  ON public.vehicle_reservations
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid())));

CREATE POLICY "vr: eliminar"
  ON public.vehicle_reservations
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid())));

CREATE POLICY "vr: insertar"
  ON public.vehicle_reservations
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((advisor_id = auth.uid()) AND can_access_lead(lead_id)));

CREATE POLICY "vr: leer"
  ON public.vehicle_reservations
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR (advisor_id = auth.uid()) OR can_access_lead(lead_id)));

CREATE POLICY "vehicle_state_allowed_roles: leer"
  ON public.vehicle_state_allowed_roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_state_allowed_roles: no bloqueado (leer)"
  ON public.vehicle_state_allowed_roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_state_history: leer autenticado"
  ON public.vehicle_state_history
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_state_history: no bloqueado (leer)"
  ON public.vehicle_state_history
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_state_history: no insert directo"
  ON public.vehicle_state_history
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "vehicle_state_history: vehículo fuera de la papelera"
  ON public.vehicle_state_history
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_state_history.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicle_state_requirements: gestionar"
  ON public.vehicle_state_requirements
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission));

CREATE POLICY "vehicle_state_requirements: leer"
  ON public.vehicle_state_requirements
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_state_requirements: no bloqueado"
  ON public.vehicle_state_requirements
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_state_transition_allowed_roles: leer"
  ON public.vehicle_state_transition_allowed_roles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_state_transition_allowed_roles: no bloqueado (leer)"
  ON public.vehicle_state_transition_allowed_roles
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_state_transitions: leer todos"
  ON public.vehicle_state_transitions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_state_transitions: no bloqueado"
  ON public.vehicle_state_transitions
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_state_transitions: owner CRUD"
  ON public.vehicle_state_transitions
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission));

CREATE POLICY "vehicle_states: leer todos"
  ON public.vehicle_states
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "vehicle_states: no bloqueado"
  ON public.vehicle_states
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_states: owner CRUD"
  ON public.vehicle_states
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission))
  WITH CHECK (( SELECT has_permission('logistics.state_config.write'::text) AS has_permission));

CREATE POLICY "vehicle_transport: editar"
  ON public.vehicle_transport
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((( SELECT has_permission('logistics.transport.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT has_permission('logistics.transport.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_transport: eliminar"
  ON public.vehicle_transport
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((( SELECT has_permission('logistics.transport.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_transport: insertar"
  ON public.vehicle_transport
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((( SELECT has_permission('logistics.transport.write'::text) AS has_permission) AND can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_transport: leer"
  ON public.vehicle_transport
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('logistics.read.all'::text) AS has_permission) OR can_access_vehicle_logistics(vehicle_id)));

CREATE POLICY "vehicle_transport: leer desde repuestos"
  ON public.vehicle_transport
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((( SELECT has_permission('parts.project.read'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM part_projects p
  WHERE (p.vehicle_id = vehicle_transport.vehicle_id)))));

CREATE POLICY "vehicle_transport: no bloqueado"
  ON public.vehicle_transport
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicle_transport: vehículo fuera de la papelera"
  ON public.vehicle_transport
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM vehicles v
  WHERE ((v.id = vehicle_transport.vehicle_id) AND (v.deleted_at IS NULL)))));

CREATE POLICY "vehicles: editar"
  ON public.vehicles
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((deleted_at IS NULL) AND (NOT ( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid()))) AND ((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))))
  WITH CHECK (((created_by = auth.uid()) OR (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY "vehicles: fuera de la papelera"
  ON public.vehicles
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING ((deleted_at IS NULL));

CREATE POLICY "vehicles: insertar"
  ON public.vehicles
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((get_my_role() = ANY (ARRAY['advisor'::user_role, 'admin'::user_role, 'owner'::user_role])) AND (NOT ( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid()))) AND (created_by = auth.uid()) AND (current_state_id IS NULL)));

CREATE POLICY "vehicles: leer todos autenticado"
  ON public.vehicles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((deleted_at IS NULL));

CREATE POLICY "vehicles: no bloqueado"
  ON public.vehicles
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "vehicles: owner eliminar"
  ON public.vehicles
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING ((get_my_role() = 'owner'::user_role));

CREATE POLICY "visited_items: gestionar propias"
  ON public.visited_items
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "visited_items: no bloqueado"
  ON public.visited_items
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_advisor_queue: admin/owner gestionar"
  ON public.web_advisor_queue
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_advisor_queue: asesor cambia su disponibilidad"
  ON public.web_advisor_queue
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((advisor_id = auth.uid()))
  WITH CHECK ((advisor_id = auth.uid()));

CREATE POLICY "web_advisor_queue: leer autenticado"
  ON public.web_advisor_queue
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_advisor_queue: no bloqueado"
  ON public.web_advisor_queue
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_article_categories: admin/owner gestionar"
  ON public.web_article_categories
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_article_categories: leer autenticado"
  ON public.web_article_categories
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_article_categories: no bloqueado"
  ON public.web_article_categories
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_articles: admin/owner gestionar"
  ON public.web_articles
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_articles: leer autenticado"
  ON public.web_articles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_articles: no bloqueado"
  ON public.web_articles
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_contact_requests: admin/owner todo"
  ON public.web_contact_requests
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_contact_requests: asesor ve las suyas"
  ON public.web_contact_requests
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((advisor_id = auth.uid()));

CREATE POLICY "web_contact_requests: no bloqueado"
  ON public.web_contact_requests
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_events: leer admin/owner"
  ON public.web_events
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_events: no bloqueado (leer)"
  ON public.web_events
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_faqs: admin/owner gestionar"
  ON public.web_faqs
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_faqs: leer autenticado"
  ON public.web_faqs
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_faqs: no bloqueado"
  ON public.web_faqs
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_settings: admin/owner gestionar"
  ON public.web_settings
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_settings: leer autenticado"
  ON public.web_settings
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_settings: no bloqueado"
  ON public.web_settings
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY "web_testimonials: admin/owner gestionar"
  ON public.web_testimonials
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])))
  WITH CHECK ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])));

CREATE POLICY "web_testimonials: leer autenticado"
  ON public.web_testimonials
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "web_testimonials: no bloqueado"
  ON public.web_testimonials
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY avatar_delete_own
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatar_insert_own
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatar_select_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'avatars'::text));

CREATE POLICY avatar_update_own
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_delete_own
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_insert_own
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_select_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'avatars'::text));

CREATE POLICY avatars_update_own
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)))
  WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY catalog_delete_admin
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'catalog'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'catalog'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_files_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'catalog-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_files_insert_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'catalog-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_files_select_auth
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((bucket_id = 'catalog-files'::text));

CREATE POLICY catalog_files_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'catalog-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((bucket_id = 'catalog-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_insert_admin
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'catalog'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_insert_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'catalog'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_read_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'catalog'::text));

CREATE POLICY catalog_select_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'catalog'::text));

CREATE POLICY catalog_update_admin
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'catalog'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY catalog_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'catalog'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((bucket_id = 'catalog'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY dealer_delete_writer
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'dealer'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY dealer_insert_writer
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'dealer'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY dealer_select_writer
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((bucket_id = 'dealer'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY no_bloqueado_borrar
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY no_bloqueado_leer
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (((bucket_id = ANY (ARRAY['catalog'::text, 'catalog-files'::text, 'office'::text])) OR ((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1)));

CREATE POLICY no_bloqueado_modificar
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY no_bloqueado_subir
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1));

CREATE POLICY office_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'office'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY office_insert_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'office'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY office_select_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'office'::text));

CREATE POLICY office_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'office'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))))
  WITH CHECK (((bucket_id = 'office'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) AND (NOT COALESCE(( SELECT p.is_blocked
   FROM profiles p
  WHERE (p.id = auth.uid())), true))));

CREATE POLICY quote_files_delete_admin
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'quote-files'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY quote_files_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'quote-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY quote_files_insert_auth
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'quote-files'::text) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM profiles
  WHERE (profiles.id = auth.uid())), false))));

CREATE POLICY quote_files_select_auth
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((bucket_id = 'quote-files'::text));

CREATE POLICY quote_files_update_admin
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'quote-files'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY quote_files_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'quote-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))))
  WITH CHECK (((bucket_id = 'quote-files'::text) AND (( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY vehicle_files_delete_china
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_delete_logistics
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_delete_parts
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_china
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_logistics
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_parts
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_select_auth
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((bucket_id = 'vehicle-files'::text));

CREATE POLICY vehicle_files_update_china
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT has_permission('china.document.write'::text) AS has_permission)))
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_update_logistics
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT has_permission('logistics.document.write'::text) AS has_permission)))
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_update_parts
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT has_permission('parts.document.write'::text) AS has_permission)))
  WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY web_articles_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'web-articles'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_articles_insert_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'web-articles'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_articles_select_public
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((bucket_id = 'web-articles'::text));

CREATE POLICY web_articles_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'web-articles'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))))
  WITH CHECK (((bucket_id = 'web-articles'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_testimonials_delete_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (((bucket_id = 'web-testimonials'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_testimonials_insert_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (((bucket_id = 'web-testimonials'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_testimonials_select_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (((bucket_id = 'web-testimonials'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

CREATE POLICY web_testimonials_update_admin_owner
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (((bucket_id = 'web-testimonials'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))))
  WITH CHECK (((bucket_id = 'web-testimonials'::text) AND (get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))));

