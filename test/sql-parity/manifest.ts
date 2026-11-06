/**
 * Qué objetos de la base entran al snapshot de `sql-parity`.
 *
 * Es la lista de lo que la red vigila. Agregar un test de paridad = agregar acá
 * el nombre del objeto y correr `pnpm gen:sql-snapshot`; el generador falla si
 * el objeto no existe o si el nombre es ambiguo, así que un typo se ve enseguida
 * y no se convierte en un assert que no verifica nada.
 *
 * El snapshot se genera del CATÁLOGO de Postgres, no del texto de las
 * migraciones — ver la cabecera de `catalog.ts` para el porqué.
 */

/** Funciones de `public`, por nombre. Se guarda cuerpo + atributos. */
export const MANIFEST_FUNCTIONS = [
  // test/sql-parity/invitaciones.sql-parity.test.ts: alta sólo por invitación (20261106131000). Las cuatro RPC de Equipo y las
  // tres funciones que mueven el alta de `auth.users` (que el rol sale de la invitación y no del metadata se mide con la
  // sonda; acá se lee el cuerpo para que nadie le agregue una lectura de `raw_*_meta_data`).
  'team_invitation_create',
  'team_invitation_resend',
  'team_invitation_mark_sent',
  'team_invitation_revoke',
  '_accept_team_invitation',
  'accept_team_invitation_on_confirm',
  'auth_users_require_invitation',
  'handle_new_user',
  // bloqueo-api.sql-parity.test.ts (20261105140000): el ayudante de los candados RESTRICTIVE y las diez RPC DEFINER que
  // ahora llaman a `assert_not_blocked()` como primera sentencia (`trash_purge_due` va más abajo, con las de la papelera).
  'caller_is_blocked',
  'grant_lead_portal_access',
  'revoke_lead_portal_access',
  'confirm_web_contact',
  'link_web_contact_to_lead',
  'next_invoice_number',
  'web_purge_old_events',
  'web_anonymize_stale_contact_requests',
  'web_expire_stale_requests',
  'trash_storage_gc_dispatch',
  // bloqueo-api-lecturas.sql-parity.test.ts (20261105150000): las trece DEFINER de lectura con la guarda del bloqueo
  // (las otras ocho ya estaban por otros tests) y `set_user_blocked`, que al bloquear cierra las sesiones.
  'get_lead_phone',
  'get_lead_phones',
  'get_vehicle_margin',
  'get_vehicle_estimate',
  'vehicle_reservation_summary',
  'set_user_blocked',

  // agenda/lib/standalone-task-scope.sql-parity.test.ts
  'is_standalone_task',
  'reassign_task',
  'create_chat_task',
  // …y agenda/lib/task-permissions.sql-parity.test.ts
  'can_access_task',

  // leads/lib/lead-write-scope.sql-parity.test.ts
  'can_write_lead',
  'can_access_lead',
  'lock_lead_created_by',
  'update_lead_phone',
  'create_opportunity',
  'share_lead',
  'unshare_lead',
  'transfer_lead_ownership',

  // cotizaciones/china/lib/catalog-vehicle-options.sql-parity.test.ts
  'transmission_type_label',
  'catalog_drivetrain_label',
  'catalog_body_style_label',

  // logistica/lib/customs-tax-paid.sql-parity.test.ts
  'logistics_customs_tax_status',

  // leads/lib/lead-dormant-claim.sql-parity.test.ts
  'is_lead_dormant',
  'claim_lead_by_phone',
  'check_lead_phone',

  // vehiculos/lib/vehicle-document-client-visibility.sql-parity.test.ts
  'enforce_vehicle_document_client_visible',

  // configuracion/lib/state-reorder.sql-parity.test.ts
  'reorder_vehicle_states',
  // …y su vecina: el arrastre y la edición de una fase tienen que seguir
  // pidiendo la MISMA clave de permiso.
  'update_vehicle_state',
  // configuracion/lib/document-type-delete.sql-parity.test.ts
  'delete_document_type',
  'get_document_type_reference_counts',

  // Plantillas de tarjeta de cotización (docs/plantillas-cotizacion.md §10):
  // el control optimista con expected_published_id y el gate admin/owner son
  // reglas que un refactor puede aflojar sin que se note, y el allowlist de
  // variables de validate_quote_card_definition tiene que poder compararse
  // contra el catálogo de TypeScript cuando exista (etapa 3).
  'quote_card_template_save_draft',
  'quote_card_template_publish',
  'quote_card_template_discard_draft',
  'validate_quote_card_definition',

  // Papelera, §5 (test/sql-parity/trash-triggers.sql-parity.test.ts): las
  // columnas de papelera son de mantenimiento, no de contenido. Cada cuerpo
  // tiene que nombrar las tres: un CREATE OR REPLACE que reescriba la lista
  // sin ellas es rojo.
  'enforce_final_quote_edit',
  'log_quote_revision',
  'quotes_set_updated_at',
  'log_vehicle_changes',

  // Papelera, etapa 7 (test/sql-parity/trash-purge.sql-parity.test.ts): la
  // purga es lo único irreversible de todo esto. Entran el mapa de storage
  // (§4.2, que un refactor puede desincronizar sin que nada falle hoy), el
  // orden de borrado del §6.2 (las cotizaciones ANTES que los vehículos), el
  // gate de rol del §10 y el guard que reemplazó a la mitad del CHECK de chat.
  'storage_path_from_public_url',
  'storage_object_refcount',
  '_trash_purge_one',
  'trash_purge_due',
  'trash_purge_batch',
  'chat_messages_require_ficha_ref',

  // configuracion/lib/update-quote-constants-columns.sql-parity.test.ts: el
  // `UPDATE` de este RPC asigna exactamente las columnas de
  // `QUOTE_SETTING_TYPES` que no se versionan (`isVersionedQuoteSetting`
  // false) — se rompió tres veces por `CREATE OR REPLACE FUNCTION` copiando
  // un cuerpo viejo sin que la creación fallara (docs/DECISIONES.md
  // 2026-09-20).
  'update_quote_constants',

  // configuracion/lib/quote-formula-allowlist.sql-parity.test.ts: la allowlist
  // de claves por origen es la misma en SQL (el candado: PostgREST expone las
  // RPC de fórmula) y en `*_FORMULA_KEYS` (TypeScript), Compra directa USA
  // incluida.
  'validate_quote_formula_params',

  // logistica/lib/vehicle-transport-contact-rpcs.sql-parity.test.ts: el hueco
  // que dejó A2 (contact_categories/contact_companies son RLS admin/owner,
  // pero la tarjeta «Transporte» la ve un asesor) — mismo criterio que
  // parts_contact_options/parts_contact_names (docs/repuestos-y-flujos.md §3.4).
  'vehicle_transport_contact_name',
  'vehicle_transport_contact_options',

  // configuracion/lib/vehicle-state-requirement-kind.sql-parity.test.ts: A5a
  // de docs/repuestos-y-flujos.md §2, §12 — vehicle_state_requirements admite
  // requisitos `kind = 'field'`. El catálogo de campos válidos, el trigger que
  // lo hace cumplir, y los dos lectores (de los 4 de §2.6) que de verdad
  // necesitaban dejar afuera una fila sin document_type_id.
  '_vehicle_state_requirement_fields',
  'enforce_vehicle_state_requirement_shape',
  'set_state_requirement_blocking',
  'remove_state_requirement',
  'logistics_chain_summary',
  'logistics_document_coverage',

  // configuracion/lib/vehicle-state-requirement-evaluation.sql-parity.test.ts:
  // A5b de docs/repuestos-y-flujos.md §2.2, §2.3, §2.5, §12 —
  // change_vehicle_state evalúa cantidad/formato/dato de verdad.
  // logistics_inbox_facts también está acá (y no sólo en trash-readers) para
  // fijar su mensaje de dato fusionado a missing_blocking_docs.
  'change_vehicle_state',
  '_vehicle_field_is_set',
  'logistics_inbox_facts',

  // configuracion/lib/vehicle-state-requirement-ui.sql-parity.test.ts: A6 de
  // docs/repuestos-y-flujos.md §2.1, §2.4, §2.5, §12 — add_state_requirement
  // gana kind/field_key/min_files/max_files/allowed_mime_types; RPC nueva para
  // editar la forma (cantidad/formato) de un requisito documental.
  'add_state_requirement',
  'set_state_requirement_shape',

  // vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts: A7 de
  // docs/repuestos-y-flujos.md §4.2, §12 — roles adicionales en el flujo de
  // vehículos. Las dos RPC de concesión (gate + dominancia), el trigger que
  // deja afuera a los roles de sistema, y la precuenta de rbac_delete_role.
  // change_vehicle_state ya está arriba (A5b); el test le suma la rama aditiva.
  'set_vehicle_state_allowed_roles',
  'set_vehicle_transition_roles',
  'enforce_vehicle_state_role_grant_not_system',
  'rbac_delete_role',

  // repuestos/lib/parts-catalogs.sql-parity.test.ts: B1 de
  // docs/repuestos-y-flujos.md §6.6, §12 — las RPC genéricas de los cinco
  // catálogos propios de repuestos y su lista cerrada de catálogos.
  '_parts_catalog_meta',
  '_parts_catalog_reference_sql',
  'create_parts_catalog_entry',
  'update_parts_catalog_entry',
  'set_parts_catalog_entry_active',
  'swap_parts_catalog_sort_order',
  'get_parts_catalog_reference_counts',
  'delete_parts_catalog_entry',

  // configuracion/lib/part-flow-config.sql-parity.test.ts y
  // flow-config-twins.sql-parity.test.ts: B2a de docs/repuestos-y-flujos.md
  // §1.1, §4.3, §5.4, §11.4 — el flujo de repuestos. Las once RPC de
  // configuración, su catálogo de campos (vacío hasta B3) y el trigger de
  // forma; las gemelas de vehículos que todavía no estaban acá (para comparar
  // firmas); y el guardián de claves protegidas, que ahora lleva dos.
  '_part_state_requirement_fields',
  'enforce_part_state_requirement_shape',
  'create_part_state',
  'update_part_state',
  'reorder_part_states',
  'delete_part_state',
  'add_part_state_transition',
  'remove_part_state_transition',
  'add_part_state_requirement',
  'set_part_state_requirement_blocking',
  'set_part_state_requirement_shape',
  'remove_part_state_requirement',
  'set_part_state_allowed_roles',
  'create_vehicle_state',
  'delete_vehicle_state',
  'add_vehicle_state_transition',
  'remove_vehicle_state_transition',
  'rbac_guard_permission_admin_exists',
  'rbac_set_role_permissions',

  // repuestos/lib/part-projects.sql-parity.test.ts: B3a de
  // docs/repuestos-y-flujos.md §3.4, §5.1, §6.1, §12 — proyectos e ítems. La
  // única puerta para borrar un proyecto, las dos RPC de contactos (sólo id y
  // nombre, nunca teléfono/email/notas) y la guarda que da un mensaje legible
  // al segundo proyecto de un vehículo. delete_part_state ya está arriba: B3a le
  // suma «repuestos en la fase» e «historial».
  'delete_part_project',
  'parts_contact_options',
  'parts_contact_names',
  'enforce_part_project_vehicle_unique',

  // repuestos/lib/part-item-state.sql-parity.test.ts y
  // part-item-state-twins.sql-parity.test.ts: B3b de docs/repuestos-y-flujos.md
  // §2.2, §2.3, §4.3, §6.8, §12 — el cambio de fase de un repuesto. Las dos RPC
  // (cada una nombra parts.item.advance, y la del lote llama a la del ítem solo:
  // una sola implementación de la secuencia) y el evaluador de los datos
  // (SECURITY INVOKER y sin EXECUTE para authenticated: sólo lo llaman ellas).
  // _part_state_requirement_fields ya está arriba (B2a): B3b la llena con las
  // 14 claves item.* y el test compara cada una con su rama del evaluador.
  'change_part_item_state',
  'change_part_items_state',
  '_part_item_field_is_set',

  // repuestos/lib/part-lead-link.sql-parity.test.ts y part-flow-counts: B4a de
  // docs/repuestos-y-flujos.md §12. La guarda que exige que el lead de un
  // proyecto sea visible para quien escribe (SECURITY INVOKER a propósito) y los
  // conteos por fase de la pestaña Repuestos de /configuracion/flujos (sólo
  // agregados; gate: flows.parts.write o parts.project.read).
  'enforce_part_project_lead_visible',
  'part_flow_counts',

  // repuestos/lib/part-item-crud.sql-parity.test.ts: B4b de
  // docs/repuestos-y-flujos.md §6.2, §6.3, §12. La única puerta para borrar un
  // repuesto (sólo sin historial) y la guarda que deja a una nota en manos de
  // quien la escribió (SECURITY INVOKER: usa la identidad de quien llama).
  'delete_part_item',
  'enforce_part_item_note_author',

  // logistica/lib/vehicle-notes.sql-parity.test.ts: S1 (docs/DECISIONES.md, 2026-10-08) —
  // el bloc de notas de un vehículo. Los tres triggers (SECURITY INVOKER) que ponen el autor,
  // dejan la nota en manos de quien la escribió y exigen que el documento sea del vehículo.
  // change_vehicle_state ya está arriba; el test fija lo que S1 le suma.
  'stamp_vehicle_note',
  // vehiculos/lib/payments-confirmation.sql-parity.test.ts: quién y cuándo confirmó un pago de
  // vehículo lo decide la base (20261008190000), no la pantalla ni la action.
  'stamp_vehicle_payment_confirmation',
  'enforce_vehicle_note_author',
  'enforce_vehicle_note_document_same_vehicle',
  // La nota automática de la subasta NO es editable: el cuerpo de process_ended_auctions no nombra vehicle_notes.
  'process_ended_auctions',

  // logistica/lib/llegadas-reales.sql-parity.test.ts: paso 1 de chapería/llegadas/vencimientos
  // (docs/DECISIONES.md, 2026-10-08) — el trigger de las dos llegadas reales de vehicle_transport
  // y el catálogo cerrado de datos (el evaluador, _vehicle_field_is_set, ya está arriba).
  'vehicle_transport_real_dates_guard',
  '_vehicle_state_requirement_fields',

  // logistica/lib/chaperia.sql-parity.test.ts: paso 2 de chapería/llegadas/vencimientos
  // (docs/DECISIONES.md, 2026-10-08) — la única puerta de escritura, la definición única de
  // «pagado», el tipo de cambio de la app (dólar paralelo, fuente fija), el lector de la tarjeta y
  // el selector de talleres.
  'set_vehicle_bodywork',
  '_vehicle_bodywork_truth',
  '_app_bob_per_usd',
  'vehicle_bodywork_status',
  'vehicle_bodywork_shop_options',

  // configuracion/lib/umbral-por-requisito.sql-parity.test.ts: paso 3a de chapería/llegadas/vencimientos
  // (docs/DECISIONES.md, 2026-10-08) — qué claves del catálogo toman un umbral por requisito. El
  // evaluador, quienes lo llaman y las tres altas gemelas ya están arriba.
  '_vehicle_state_requirement_threshold_fields',

  // logistica/lib/chaperia-requisito.sql-parity.test.ts: paso 3b de chapería/llegadas/vencimientos
  // (docs/DECISIONES.md, 2026-10-08) — el hecho sin oráculo de las tres claves de chapería, quién lee
  // los montos (la regla de la tarjeta, en un lugar), el lector de los espejos de TS y la edición del %.
  '_vehicle_bodywork_fact',
  '_vehicle_bodywork_amounts_visible',
  'vehicle_bodywork_facts',
  'set_state_requirement_threshold',

  // repuestos/lib/part-vehicle-arrival.sql-parity.test.ts: B5 de
  // docs/repuestos-y-flujos.md §8, §12. La regla de la llegada del vehículo
  // (SECURITY INVOKER; la llama también el evaluador de datos de B3b).
  'part_projects_vehicle_status',

  // repuestos/lib/part-item-documents.sql-parity.test.ts: B6 de
  // docs/repuestos-y-flujos.md §6.4, §12. La única puerta del borrado suave de un
  // documento de repuesto y el trigger que sella quién lo subió y lo revisó.
  // change_part_item_state, storage_object_refcount y las demás ya están arriba.
  'delete_part_item_document',
  'stamp_part_item_document',

  // repuestos/lib/part-costs.sql-parity.test.ts: B7 de
  // docs/repuestos-y-flujos.md §6.5, §6.7, §12. El margen por moneda (INVOKER, con
  // su gate escrito en el cuerpo: sin parts.cost.read levanta 42501) y los dos
  // triggers de las tablas de costos (quién registró; el ítem de una compra es del
  // mismo proyecto). parts_contact_names y _part_item_field_is_set ya están arriba.
  'part_projects_margin',
  'stamp_part_cost_row',
  'enforce_part_purchase_item_project',

  // repuestos/lib/part-stock.sql-parity.test.ts: B8 de docs/repuestos-y-flujos.md
  // §6.2, §10.2, §12 (decisión #6 de §14). Pasar a stock, las dos salidas del stock
  // (mover a otro proyecto), los contenedores de la hoja de llegada marítima, la
  // cuenta de compras de un proveedor y los dos triggers (el tipo de un proyecto no
  // cambia; una empresa con compras no se borra).
  'mark_part_item_surplus',
  'move_part_item_to_project',
  'part_container_groups',
  'part_company_purchase_count',
  'enforce_part_project_kind_immutable',
  'enforce_contact_company_no_part_purchases',

  // configuracion/lib/part-quote-config.sql-parity.test.ts: B9 de
  // docs/repuestos-y-flujos.md §9.1, §12. Los dos triggers de la configuración del
  // cotizador de repuestos (quién registró; el solape de tramos dicho en castellano
  // con el tramo en conflicto).
  'stamp_part_quote_config_row',
  'enforce_part_logistics_bracket_overlap',

  // repuestos/lib/part-quotes.sql-parity.test.ts: B10 de docs/repuestos-y-flujos.md
  // §9.2, §12. Crear una cotización (arma su config_snapshot) y aceptarla (crea los
  // ítems, una sola vez).
  'create_part_quote',
  'accept_part_quote',
  // La bodega de origen de la cotización: la empresa elegida existe y es compartida
  // (trigger DEFINER). parts_contact_names, que además la nombra, ya está arriba.
  'enforce_part_quote_warehouse',

  // vehiculos/lib/vehicle-showcase.sql-parity.test.ts: la vitrina de un vehículo
  // (`vehicles.showcase.write`). Las dos RPC DEFINER que escriben SÓLO las columnas
  // de vitrina y el precio público derivado, sin abrir UPDATE sobre la fila entera.
  'set_vehicle_showcase',
  'apply_vehicle_public_price',
  // cotizaciones/lib/public-price-batch.sql-parity.test.ts: la misma materialización
  // para un lote (una página del «recalcular todo»), en una sola sentencia.
  'apply_vehicle_public_prices',

  // vehiculos/lib/vehicle-filter-facets.sql-parity.test.ts: las opciones de texto libre
  // del panel de filtros de /vehiculos, valores distintos por saltos de índice (INVOKER).
  'vehicle_filter_facets',

  // vehiculos/lib/vehicle-trash-lookup.sql-parity.test.ts (P4): ¿el lote pegado en el
  // cotizador está en la papelera? DEFINER de sólo lectura; y la vista previa de
  // restaurar, que agregó el listado repetido como bloqueante y qué vuelve.
  'vehicle_trash_lookup',

  // configuracion/lib/flow-rules.sql-parity.test.ts y stale-threshold.sql-parity.test.ts:
  // F1 de docs/flujos-por-origen.md (§4). Las reglas de un flujo —qué soporta el
  // código (`_flow_supports`), con qué valor nacen (`_flow_rule_default`), cuáles
  // valen (`flow_rule_enabled`)— y el umbral de demora efectivo
  // (`flow_stale_threshold`), que es EL único lugar donde se decide y que el cron
  // y los lectores de TypeScript comparten. `set_flow_rule` es la única puerta de
  // escritura; el trigger hace cumplir «no se marca una fase con la regla apagada»;
  // el cron toma su umbral de la función.
  '_flow_supports',
  '_flow_rule_default',
  'flow_rule_enabled',
  'flow_stale_threshold',
  'set_flow_rule',
  'enforce_vehicle_state_rule_marks',
  // test/sql-parity/portal-embarque.sql-parity.test.ts (H19): la regla «Para el cliente, el vehículo
  // llegó al entrar a: [fase]», su única puerta de escritura y el trigger que la vacía al jubilar la
  // fase; y el Dashboard, que dejó de leer el embarque congelado.
  'set_flow_client_arrival',
  'clear_client_arrival_on_retire',
  'logistics_admin_operations_facts',
  'notify_stalled_logistics_vehicles',

  // configuracion/lib/china-stale.sql-parity.test.ts: D1 de docs/flujos-por-origen.md (§12).
  // La demora de China: el cron que avisa a quien puede mover la unidad desde su fase
  // (`china.unit.advance` y una salida activa que sus roles pasen). Su umbral sale de
  // `flow_stale_threshold`, que ya está arriba.
  'notify_stalled_china_units',

  // configuracion/lib/flow-transport.sql-parity.test.ts: T1 de
  // docs/flujos-por-origen.md (§5). La oferta de transporte de un flujo: lo que
  // ofrecen HOY sus selectores (`flow_transport_options`, con la clave de editar el
  // transporte del flujo), entre quiénes se elige al configurarla
  // (`flow_transport_carrier_candidates`) y la única puerta de escritura
  // (`set_flow_transport_offer`, con la clave de configurar el flujo). El trigger
  // hace cumplir que compartir la oferta es de un solo nivel.
  'flow_transport_options',
  'flow_transport_carrier_candidates',
  'set_flow_transport_offer',
  'enforce_flow_offer_no_chain',

  // repuestos/lib/part-item-transport.sql-parity.test.ts: T2 de
  // docs/flujos-por-origen.md (§5.4). Un repuesto que viaja con su vehículo lee el
  // transporte de éste: el trigger que lo hace cumplir y la relación computada
  // `part_items → part_item_transport` (el evaluador, la hoja de contenedores y los
  // nombres ya estaban arriba). Los cuerpos de esas tres los fija
  // part-item-transport-bodies.test.ts.
  'enforce_part_item_transport_follows',
  'part_item_transport',

  // configuracion/lib/flow-waits.sql-parity.test.ts: E1 de
  // docs/flujos-por-origen.md (§3.2). Las dos RPC de alta de una espera. Las que
  // E1 redefine (set/remove_*_requirement, delete_*_state, los dos triggers de
  // forma) ya estaban arriba; sus cuerpos los fija flow-waits-bodies.test.ts.
  'add_vehicle_state_wait',
  'add_part_state_wait',

  // configuracion/lib/china-flow-config.sql-parity.test.ts y flow-config-twins
  // (tríos): C1 de docs/flujos-por-origen.md (§1.1, §3.2, §6.3, §6.6) — el flujo China.
  // Las once RPC de configuración (gemelas de las de repuestos y de vehículos, que ya
  // estaban arriba para comparar firmas), la espera, su catálogo de campos (vacío hasta
  // C2) y el trigger de forma. delete_part_state, rbac_delete_role y los dos guardianes
  // ya estaban arriba: C1 los redefine con sólo inserciones y china-flow-bodies.test.ts
  // fija sus cuerpos línea por línea.
  '_china_unit_state_requirement_fields',
  'enforce_china_unit_state_requirement_shape',
  // china/lib/china-units.sql-parity.test.ts: C2 de docs/flujos-por-origen.md (§2.1–§2.5,
  // §3.4, §6.3) — las unidades China. La cota con sus dos triggers (§2.2), el trigger del lead,
  // la condición compartida de «una venta China final», las cinco RPC (cantidad de la venta,
  // alta, baja y cambio de fase solo y por lote), el evaluador de `unit.*`, la cuenta de una
  // espera a los repuestos de la unidad (hoy «no aplica»: C6 trae el vínculo) y su lector.
  // delete_china_unit_state ya estaba arriba: C2 le suma unidades en la fase e historial.
  '_china_quote_units_blocker',
  'enforce_china_unit_quote_cap',
  'enforce_quote_units_floor',
  'enforce_china_unit_lead_visible',
  '_china_unit_field_is_set',
  '_china_unit_parts_wait_facts',
  'china_unit_waits',
  'set_china_quote_units',
  'create_china_units_from_quote',
  'delete_china_unit',
  'change_china_unit_state',
  'change_china_units_state',
  // china/lib/china-documents.sql-parity.test.ts: C5 de docs/flujos-por-origen.md (§2.6, §6.3) —
  // los documentos de la unidad. La única puerta del borrado suave, el trigger que sella quién
  // subió y quién revisó, y las seis RPC del catálogo propio de tipos de documento (decisión #6).
  // change_china_unit_state, delete_china_unit, las RPC de requisitos y el trigger de forma
  // ya están arriba (C5 les suma la rama de documento); storage_object_refcount, más abajo.
  'delete_china_unit_document',
  'stamp_china_unit_document',
  'create_china_document_type',
  'update_china_document_type',
  'set_china_document_type_active',
  'swap_china_document_type_sort_order',
  'get_china_document_type_reference_counts',
  'delete_china_document_type',
  'create_china_unit_state',
  'update_china_unit_state',
  'reorder_china_unit_states',
  'delete_china_unit_state',
  'add_china_unit_state_transition',
  'remove_china_unit_state_transition',
  'add_china_unit_state_requirement',
  'set_china_unit_state_requirement_blocking',
  'set_china_unit_state_requirement_shape',
  'remove_china_unit_state_requirement',
  'set_china_unit_state_allowed_roles',
  'add_china_unit_state_wait',

  // china/lib/china-screens.sql-parity.test.ts: C3 de docs/flujos-por-origen.md (§2.2, §2.4).
  // Los conteos por fase de la pestaña China (gemela de part_flow_counts). El cliente de una
  // venta sin lead es el cuarto argumento de create_china_units_from_quote, que ya estaba arriba.
  'china_flow_counts',
  'china_contact_names',

  // china/lib/china-containers.sql-parity.test.ts: C4 de docs/flujos-por-origen.md (§2.3). La
  // hoja de contenedores (gemela de part_container_groups) y la edición del transporte de un
  // contenedor por lote, con su PT409. «Marcar llegó» usa change_china_units_state, que ya estaba.
  'china_container_groups',
  'set_china_container_transport',

  // logistica/lib/flow-waits-evaluation.sql-parity.test.ts: E2 de
  // docs/flujos-por-origen.md (§3.2–§3.6). Las esperas se evalúan: la regla común de
  // «llegó» (una por tipo de entidad), la cuenta de repuestos de un vehículo (con y sin
  // gate), los dos lectores con números, y el texto del motivo. Las cuatro que E2
  // redefine con sólo inserciones (change_vehicle_state, change_part_item_state,
  // logistics_chain_summary, logistics_inbox_facts) y part_projects_vehicle_status
  // (reescrita sobre la regla común) ya estaban arriba; los cuerpos de las cuatro los fija
  // flow-waits-evaluation-bodies.test.ts.
  '_vehicle_reached_state',
  '_part_item_reached_state',
  '_project_vehicle_wait',
  '_vehicle_parts_wait_facts',
  '_vehicle_parts_wait',
  'vehicle_waits',
  'part_project_waits',
  '_parts_wait_label',
  '_vehicle_wait_label',
  'preview_vehicle_state_changes',

  // china/lib/china-parts.sql-parity.test.ts: C6 de docs/flujos-por-origen.md §3.1–§3.6, §5.4, §12.
  // La tercera función de «llegó» (INVOKER), la espera de un proyecto a su unidad (INVOKER) y el
  // trigger que exige poder VER la unidad que se vincula a un proyecto (INVOKER a propósito).
  // part_projects_vehicle_status, part_project_waits, change_part_item_state, add_part_state_wait,
  // delete_china_unit, delete_china_unit_state, update_china_unit_state, china_container_groups,
  // _china_unit_parts_wait_facts, enforce_part_item_transport_follows y parts_contact_names ya están arriba.
  '_china_unit_reached_state',
  '_project_china_wait',
  'enforce_part_project_china_unit',

  // configuracion/lib/phase-permanence.sql-parity.test.ts: H2 de docs/auditoria-coherencia.md
  // (migración 20261004180000) — lo que la fase ACTUAL pide de forma bloqueante no se puede vaciar
  // desde la propia entidad. Las tres cuentas de documentos son el CTE `doc_reqs` de las tres RPC
  // de cambio de fase, igual (change_vehicle_state, change_china_unit_state y change_part_item_state
  // ya están arriba y NO se tocan); los tres snapshots llaman a los evaluadores de dato que ya están
  // arriba (_vehicle_field_is_set, _china_unit_field_is_set y _part_item_field_is_set); los seis
  // triggers comparan antes y después con ellos. Los documentos de China y de Repuestos no llevan
  // trigger: su única puerta es la RPC de borrado suave (delete_china_unit_document y
  // delete_part_item_document, ya arriba), que llama a la misma comprobación.
  '_vehicle_doc_requirement_counts',
  '_china_unit_doc_requirement_counts',
  '_part_item_doc_requirement_counts',
  '_vehicle_phase_kept',
  '_china_unit_phase_kept',
  '_part_item_phase_kept',
  '_phase_keep_merge',
  '_phase_keep_lost',
  '_phase_keep_message',
  '_vehicle_phase_keep_check',
  '_china_unit_phase_keep_check',
  '_part_item_phase_keep_check',
  'vehicle_phase_keep_before',
  'vehicle_phase_keep_after',
  'china_unit_phase_keep_before',
  'china_unit_phase_keep_after',
  'part_item_phase_keep_before',
  'part_item_phase_keep_after',

  // configuracion/lib/phase-out-of-rule.sql-parity.test.ts: H3 de docs/auditoria-coherencia.md
  // (migración 20261005100000) — quiénes están «fuera de regla». El criterio de falta de un
  // documento (`_doc_requirement_shortfall`) y las tres cuentas por tipo se comparan con el texto de
  // las tres RPC de cambio de fase (que NO se tocan: ya están arriba); las seis `_x_…_missing` /
  // `_x_requirement_unmet` llaman a los evaluadores de dato y a las cuentas de H2 de arriba; los seis
  // lectores son los que llama la pantalla (con el gate de cada tabla que evalúan).
  '_doc_requirement_shortfall',
  '_vehicle_doc_matching_count',
  '_china_unit_doc_matching_count',
  '_part_item_doc_matching_count',
  '_vehicle_out_of_rule_missing',
  '_china_unit_out_of_rule_missing',
  '_part_item_out_of_rule_missing',
  '_vehicle_requirement_unmet',
  '_china_unit_requirement_unmet',
  '_part_item_requirement_unmet',
  'vehicle_out_of_rule',
  'china_unit_out_of_rule',
  'part_item_out_of_rule',
  'vehicle_requirement_impact',
  'china_unit_requirement_impact',
  'part_item_requirement_impact',

  // configuracion/lib/container-window.sql-parity.test.ts: H9 de docs/auditoria-coherencia.md
  // (migración 20261005120000) — en qué fases se puede asignar un contenedor. Los tres triggers
  // comparan el contenedor de antes con el de después (el de Repuestos, el EFECTIVO: part_item_transport);
  // `set_china_container_transport` (C4, ya arriba en su test propio) gana UNA inserción, la
  // comprobación de la marca; `set_phase_container_window` es la RPC que enciende y apaga la marca.
  'set_phase_container_window',
  'set_china_container_transport',
  'vehicle_container_window',
  'china_unit_container_window',
  'part_item_container_window',
  '_part_project_container',
  '_container_window_verb',
  '_container_window_message',

  // logistica/lib/shipment-groups.sql-parity.test.ts: el paso de Embarques (H4–H7 de
  // docs/auditoria-coherencia.md, migración 20261005140000). Un embarque es una VISTA sobre
  // vehicle_transport agrupada por booking_reference; su transporte se edita todo o nada con la
  // gemela de set_china_container_transport.
  'vehicle_shipment_groups',
  'set_vehicle_shipment_transport',

  // logistica/lib/customs-by-phase.sql-parity.test.ts: el paso de Nacionalización (H8 y H13 de
  // docs/auditoria-coherencia.md, migración 20261005160000). La declaración atada a las fases (la
  // ventana), las dos claves de dato de aduana, su permanencia y las marcas «Se usa como».
  '_customs_tax_category_id',
  '_vehicle_customs_truth',
  '_vehicle_customs_fact',
  'vehicle_customs_facts',
  '_customs_window_message',
  '_customs_window_assert',
  'customs_declaration_vehicle_window',
  'customs_declaration_delete_window',
  '_customs_keep_snapshot',
  '_customs_keep_check',
  'customs_keep_before',
  'customs_keep_after',
  'set_phase_customs_window',
  'set_expense_category_purpose',
  'set_document_type_purpose',
  'customs_declaration_list',

  // repuestos/lib/parts-wait-lift.sql-parity.test.ts: H10 de docs/auditoria-coherencia.md (migración
  // 20261005180000) — una espera que se apaga desde el otro flujo: el cálculo común, los tres triggers
  // de la bitácora, la vista previa de Repuestos, el panel de la ficha (USA y China) y la papelera.
  '_parts_wait_lift_rows',
  '_log_parts_wait_lift',
  'trg_part_projects_wait_lift',
  'trg_part_items_wait_lift',
  'part_wait_lift_preview',
  'vehicle_wait_status',
  'china_unit_wait_status',
  '_vehicle_trash_wait_lift_rows',
  'trg_vehicles_trash_wait_lift',
  'vehicle_trash_wait_preview',
  // logistica/lib/documentos-vencidos.sql-parity.test.ts (paso 4 de chapería): la auditoría del
  // vencimiento, y las tareas de documentos (nombran vehicle_documents y NO son la cuenta: no cambian).
  'log_vehicle_document_expiry_change',
  'logistics_document_task_facts',
  // logistica/lib/documentos-renovacion.sql-parity.test.ts (paso 5 de chapería): qué vence, la fecha
  // obligatoria al aprobar, los avisos y pedir la renovación.
  'set_document_type_expiry',
  'enforce_vehicle_document_expiry_on_approve',
  'notify_document_expiry',
  '_document_renewal_recipient_ok',
  'vehicle_document_renewal_recipients',
  'request_vehicle_document_renewal',
  // logistica/lib/fuera-de-regla-vencidos.sql-parity.test.ts (20261008170000): qué documentos de
  // «fuera de regla» faltan porque vencieron.
  'vehicle_out_of_rule_expired_docs',

  // test/sql-parity/dealer-pair.sql-parity.test.ts (docs/dealer-pareja.md, P1): la pareja 20/40 de
  // Compra dealer USA. El chequeo diferido al commit y su lista de columnas compartidas, la RPC
  // que guarda las dos filas (con sus dos listas), y las dos que actúan sobre la pareja entera.
  // quotes_set_updated_at ya está arriba: P1 le suma los contadores y la moderación.
  'quotes_check_dealer_pair',
  'update_dealer_quote_pair',
  'delete_quote',
  'set_quote_status',

  // test/sql-parity/dealer-catalog.sql-parity.test.ts (docs/catalogo-dealer.md, D1): la lista y la búsqueda con
  // cursor (su tope de página), y los dos triggers de la ficha (la fecha del precio y el tope de fotos).
  'search_dealer_vehicles',
  'dealer_vehicles_price_date',
  'dealer_vehicle_images_cap',
  // Ídem, D6 (20261105138000): las opciones de los filtros de texto de la lista dealer, por saltos de índice (INVOKER).
  'dealer_filter_facets',
] as const

/**
 * Políticas RLS, por nombre. En `public` no hay dos políticas con el mismo
 * nombre en tablas distintas (el generador lo verifica y falla si algún día las
 * hay), así que el nombre alcanza como clave.
 */
export const MANIFEST_POLICIES = [
  // agenda ×2
  'tasks: leer',
  'tasks: editar',
  'tasks: insertar',

  // leads
  'leads: editar',
  'lead_phones: insertar con acceso',
  'lead_phones: eliminar con acceso',
  'follow_ups: insertar',
  'follow_ups: editar',
  'follow_ups: eliminar',
  'opportunities: insertar',
  'opportunities: editar',
  'opportunities: eliminar',
  'lead_tag_assignments: insertar',
  'lead_tag_assignments: eliminar',
  'vehicle_interests: insertar',
  'vehicle_interests: editar',
  'vehicle_interests: eliminar',
  // H1 (vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts): el alta de un
  // vehículo USA nace sin fase; la primera la pone `change_vehicle_state`.
  'vehicles: insertar',

  // Papelera, Red 3 (test/sql-parity/trash-policies.sql-parity.test.ts).
  // La RESTRICTIVE de cada raíz: se combina con AND con las permisivas,
  // incluidas las `FOR ALL` de admin que con OR anularían un filtro puesto en
  // la de lectura.
  'vehicles: fuera de la papelera',
  'catalog_vehicles: fuera de la papelera',
  'office_vehicles: fuera de la papelera',
  'quotes: fuera de la papelera',
  // …y en sentido contrario: las SELECT de las imágenes TIENEN que seguir en
  // USING (true). El refcount de storage (docs/papelera-vehiculos.md §4)
  // cuenta las filas de un vehículo en la papelera; si las escondiera,
  // contaría 0 y borraría una foto compartida que el restaurar necesita.
  'catalog_vehicle_images: leer autenticado',
  'office_vehicle_images: leer autenticado',
  // test/sql-parity/dealer-catalog.sql-parity.test.ts (D1): el predicado de cada política del catálogo dealer. Leer,
  // todo autenticado; escribir, sólo dueño y admin y sin bloqueo (el mecanismo de catalog_vehicles + NOT is_blocked).
  // …y la de China con la que se compara: «el mismo mecanismo», dicho con su texto.
  'catalog_vehicles: admin/owner gestionar',
  'catalog_vehicle_images: admin/owner gestionar',
  'dealer_vehicles: leer',
  'dealer_vehicles: insertar',
  'dealer_vehicles: editar',
  'dealer_vehicles: eliminar',
  'dealer_vehicle_images: leer',
  'dealer_vehicle_images: insertar',
  'dealer_vehicle_images: editar',
  'dealer_vehicle_images: eliminar',
  // La RESTRICTIVE de padre de cada hijo con lector propio (§2.2, etapa 3b).
  // La clasificación de cada FK vive en TRASH_FOREIGN_KEYS, más abajo.
  'vehicle_payments: vehículo fuera de la papelera',
  'vehicle_reservations: vehículo fuera de la papelera',
  'vehicle_follow_ups: vehículo fuera de la papelera',
  'vehicle_expenses: vehículo fuera de la papelera',
  'vehicle_documents: vehículo fuera de la papelera',
  'vehicle_notes: vehículo fuera de la papelera',
  'vehicle_state_history: vehículo fuera de la papelera',
  'shipment_vehicles: vehículo fuera de la papelera',
  'vehicle_transport: vehículo fuera de la papelera',
  'vehicle_bodywork: vehículo fuera de la papelera',
  'customs_declaration_vehicles: vehículo fuera de la papelera',
  'vehicle_interests: vehículo fuera de la papelera',
  'quote_reports: cotización fuera de la papelera',
  // …y la premisa de las de arriba: su EXISTS al padre corre con la RLS del
  // padre. Si la lectura del padre dejara de ser «todo lo vivo», un hijo de un
  // padre VIVO desaparecería para quien pierde el padre.
  'vehicles: leer todos autenticado',
  'quotes: leer',

  // repuestos/lib/parts-catalogs.sql-parity.test.ts (B1): leer con
  // parts.project.read, escribir con parts.catalog.write (§6.7).
  'part_conditions: leer',
  'part_conditions: insertar',
  'part_conditions: editar',
  'part_conditions: eliminar',
  'part_transport_modes: leer',
  'part_transport_modes: insertar',
  'part_transport_modes: editar',
  'part_transport_modes: eliminar',
  'part_types: leer',
  'part_types: insertar',
  'part_types: editar',
  'part_types: eliminar',
  'part_origin_countries: leer',
  'part_origin_countries: insertar',
  'part_origin_countries: editar',
  'part_origin_countries: eliminar',
  'part_document_types: leer',
  'part_document_types: insertar',
  'part_document_types: editar',
  'part_document_types: eliminar',

  // configuracion/lib/part-flow-config.sql-parity.test.ts (B2a): leer abierto a
  // authenticated; escribir con flows.parts.write, sin UPDATE en las
  // transiciones y sin ninguna escritura en part_state_allowed_roles.
  'part_states: leer',
  'part_states: insertar',
  'part_states: editar',
  'part_states: eliminar',
  'part_state_transitions: leer',
  'part_state_transitions: insertar',
  'part_state_transitions: eliminar',
  'part_state_requirements: leer',
  'part_state_requirements: insertar',
  'part_state_requirements: editar',
  'part_state_requirements: eliminar',
  'part_state_allowed_roles: leer',

  // configuracion/lib/china-flow-config.sql-parity.test.ts (C1): lo mismo para el flujo
  // China — leer abierto a authenticated; escribir con flows.china.write, sin UPDATE en
  // las transiciones y sin ninguna escritura en china_unit_state_allowed_roles.
  'china_unit_states: leer',
  'china_unit_states: insertar',
  'china_unit_states: editar',
  'china_unit_states: eliminar',
  'china_unit_state_transitions: leer',
  'china_unit_state_transitions: insertar',
  'china_unit_state_transitions: eliminar',
  'china_unit_state_requirements: leer',
  'china_unit_state_requirements: insertar',
  'china_unit_state_requirements: editar',
  'china_unit_state_requirements: eliminar',
  'china_unit_state_allowed_roles: leer',

  // china/lib/china-documents.sql-parity.test.ts (C5, §6.3, §7.3): los tipos de documento se
  // leen con china.unit.read y se escriben con china.catalog.write; los archivos de una unidad
  // se leen con china.unit.read (las borradas no) y se escriben con china.document.write, sin
  // política de DELETE (borrar es suave y por la RPC).
  'china_document_types: leer',
  'china_document_types: insertar',
  'china_document_types: editar',
  'china_document_types: eliminar',
  'china_unit_documents: leer',
  'china_unit_documents: insertar',
  'china_unit_documents: editar',

  // china/lib/china-units.sql-parity.test.ts (C2): las unidades se leen con china.unit.read
  // y se editan con china.unit.write, sin política de INSERT ni de DELETE (alta y baja sólo
  // por RPC); el transporte se escribe con china.unit.write; el historial y la cantidad de
  // una venta no se escriben por ninguna política.
  'china_quote_units: leer',
  'china_units: leer',
  'china_units: editar',
  'china_unit_transport: leer',
  'china_unit_transport: insertar',
  'china_unit_transport: editar',
  'china_unit_state_history: leer',

  // repuestos/lib/part-projects.sql-parity.test.ts (B3a): leer con
  // parts.project.read, escribir con parts.project.write (§6.7). Sin ninguna
  // política de DELETE ni de escritura del historial: lo fijan las políticas
  // completas de MANIFEST_TABLE_POLICIES, más abajo.
  'part_projects: leer',
  'part_projects: insertar',
  'part_projects: editar',
  'part_items: leer',
  'part_items: insertar',
  'part_items: editar',
  'part_item_state_history: leer',
  'part_item_notes: leer',
  'part_item_notes: insertar',
  'part_item_notes: editar',

  // repuestos/lib/part-vehicle-arrival.sql-parity.test.ts (B5, §8): la política
  // ADITIVA con la que quien tiene parts.project.read lee la fila de transporte
  // de un vehículo que un proyecto vincula (la llegada estimada).
  'vehicle_transport: leer desde repuestos',

  // repuestos/lib/part-item-documents.sql-parity.test.ts (B6, §6.4, §6.7): leer
  // con parts.project.read, escribir con parts.document.write; sin DELETE.
  'part_item_documents: leer',
  'part_item_documents: insertar',
  'part_item_documents: editar',

  // repuestos/lib/part-costs.sql-parity.test.ts (B7, §6.5, §6.7): leer con
  // parts.cost.read, escribir con parts.cost.write. Es lo ÚNICO que abre las dos
  // tablas de costos.
  'part_purchases: leer',
  'part_purchases: insertar',
  'part_purchases: editar',
  'part_purchases: borrar',
  'part_project_payments: leer',
  'part_project_payments: insertar',
  'part_project_payments: editar',
  'part_project_payments: borrar',

  // configuracion/lib/part-quote-config.sql-parity.test.ts (B9, §9.1, §5.1): leer y
  // escribir con parts.quote_config.write; part_quote_settings no se edita ni se
  // borra (sin política de UPDATE ni de DELETE). «part_types: leer» (arriba) suma
  // esa clave para que quien sólo configura el cotizador vea los tipos de pieza.
  'part_quote_settings: leer',
  'part_quote_settings: insertar',
  'part_logistics_brackets: leer',
  'part_logistics_brackets: insertar',
  'part_logistics_brackets: editar',
  'part_logistics_brackets: borrar',
  'part_type_box_rates: leer',
  'part_type_box_rates: insertar',
  'part_type_box_rates: editar',
  'part_type_box_rates: borrar',
  // B9 (ampliación): los tamaños de caja estándar, con la misma clave.
  'part_box_sizes: leer',
  'part_box_sizes: insertar',
  'part_box_sizes: editar',
  'part_box_sizes: borrar',

  // repuestos/lib/part-quotes.sql-parity.test.ts (B10, §5.1, §6.7): las cotizaciones y
  // sus líneas llevan costos, así que se leen con parts.quote.write o parts.cost.read;
  // se escriben con parts.quote.write y sólo mientras son un borrador. Una cotización
  // no tiene política de INSERT: se crea con create_part_quote.
  'part_quotes: leer',
  'part_quotes: editar',
  'part_quotes: borrar',
  'part_quote_lines: leer',
  'part_quote_lines: insertar',
  'part_quote_lines: editar',
  'part_quote_lines: borrar',

  // configuracion/lib/flow-rules.sql-parity.test.ts: lectura abierta a
  // authenticated y NINGUNA política de escritura — sólo se escribe por set_flow_rule.
  'flow_settings: leer',

  // configuracion/lib/flow-transport.sql-parity.test.ts: lectura abierta a
  // authenticated y NINGUNA política de escritura — sólo se escriben por
  // set_flow_transport_offer.
  'flow_transport_ports: leer',
  'flow_transport_carriers: leer',

  // china/lib/china-parts.sql-parity.test.ts (C6, §3.6): las tres políticas ADITIVAS de lectura sobre la
  // unidad, su transporte y su historial para quien tiene parts.project.read Y un proyecto que la vincula.
  'china_units: leer desde repuestos',
  'china_unit_transport: leer desde repuestos',
  'china_unit_state_history: leer desde repuestos',

  // configuracion/lib/phase-out-of-rule.sql-parity.test.ts (H3): las políticas de lectura que el lector de
  // USA repite a mano con can_access_vehicle_logistics (las de China y Repuestos ya están arriba).
  'vehicle_transport: leer',
  'vehicle_documents: leer',
  // S1 (logistica/lib/vehicle-notes.sql-parity.test.ts): las notas del vehículo se leen con la
  // MISMA regla que sus documentos (la de arriba, sin el filtro de borradas), y se escriben con
  // can_access_vehicle_logistics.
  'vehicle_notes: leer',
  'vehicle_notes: insertar',
  'vehicle_notes: editar',
  'vehicle_note_documents: leer',
  'vehicle_note_documents: insertar',
  // Paso 2 de chapería (logistica/lib/chaperia.sql-parity.test.ts): la chapería se lee con la MISMA
  // regla que vehicle_transport, y no tiene política de escritura (la única puerta es la RPC).
  'vehicle_bodywork: leer',
  // H8: lo que leen las dos claves de aduana, con la misma regla.
  'customs_declaration_vehicles: leer',
  'vehicle_expenses: leer',
  // 20261008180000 (vehiculos/lib/payments-admin.sql-parity.test.ts): el admin registra y edita pagos
  // como el owner; eliminar sigue siendo sólo del owner, y la lectura no cambia.
  'vehicle_payments: insertar admin y owner',
  'vehicle_payments: editar admin y owner',
  'vehicle_payments: eliminar solo owner',
  'vehicle_payments: leer',
] as const

/**
 * Tablas de las que el snapshot guarda TODAS sus políticas (nombre, comando,
 * permisiva/restrictiva). Existe para poder afirmar una ausencia —«ninguna
 * RESTRICTIVE sobre las imágenes»—, que fijar políticas por nombre no puede:
 * una RESTRICTIVE nueva con otro nombre pasaría por al lado.
 */
export const MANIFEST_TABLE_POLICIES = [
  // Paso 2 de chapería: SÓLO lectura (la de vehicle_transport) y la RESTRICTIVE de la papelera. Una
  // política de INSERT/UPDATE/DELETE nueva, con cualquier nombre, abriría una segunda puerta.
  'vehicle_bodywork',
  // S1: las notas del vehículo y su vínculo con documentos. Sin política de DELETE (borrar es
  // suave) y el vínculo sin UPDATE: una `FOR ALL` nueva, con cualquier nombre, las abriría.
  'vehicle_notes',
  'vehicle_note_documents',
  'flow_settings',
  'flow_transport_ports',
  'flow_transport_carriers',
  'catalog_vehicle_images',
  'office_vehicle_images',
  // D1 (dealer-catalog.sql-parity.test.ts): exactamente cuatro políticas por tabla, ninguna RESTRICTIVE ni `FOR ALL`.
  'dealer_vehicles',
  'dealer_vehicle_images',
  // A7 (vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts): las dos
  // tablas puente no tienen NINGUNA política de escritura — la única puerta
  // son las RPC con dominancia. Una FOR ALL nueva con otro nombre la saltearía.
  'vehicle_state_allowed_roles',
  'vehicle_state_transition_allowed_roles',
  // B2a (configuracion/lib/part-flow-config.sql-parity.test.ts): ídem para las
  // concesiones de repuestos, y las transiciones de repuestos no se editan —
  // alta y baja, sin política de UPDATE.
  'part_state_allowed_roles',
  'part_state_transitions',
  // C1 (configuracion/lib/china-flow-config.sql-parity.test.ts): ídem para China.
  'china_unit_state_allowed_roles',
  'china_unit_state_transitions',
  // C2 (china/lib/china-units.sql-parity.test.ts): las unidades no tienen política de INSERT
  // ni de DELETE, el transporte no tiene de DELETE, y ni el historial ni la cantidad de una
  // venta tienen NINGUNA de escritura. Una `FOR ALL` nueva con otro nombre las saltearía.
  'china_units',
  'china_unit_transport',
  'china_unit_state_history',
  'china_quote_units',
  // C5 (china/lib/china-documents.sql-parity.test.ts): los archivos de una unidad no tienen
  // política de DELETE — borrar es la RPC suave y no toca Storage —. Una `FOR ALL` nueva con
  // otro nombre la saltearía.
  'china_unit_documents',
  // C5: el catálogo propio de tipos de documento tiene las cuatro políticas (leer con
  // china.unit.read; insertar, editar y eliminar con china.catalog.write): una `FOR ALL` nueva con
  // otro nombre, o una de lectura abierta, las saltearía.
  'china_document_types',
  // B3a (repuestos/lib/part-projects.sql-parity.test.ts): ninguna de las cuatro
  // tiene política de DELETE, y el historial no tiene NINGUNA de escritura —
  // sólo lo escribirá la RPC de cambio de fase (B3b). Una `FOR ALL` nueva con
  // otro nombre las saltearía.
  'part_projects',
  'part_items',
  'part_item_state_history',
  'part_item_notes',
  // B6 (repuestos/lib/part-item-documents.sql-parity.test.ts): sin política de
  // DELETE — borrar un documento es la RPC suave — y las tres de siempre.
  'part_item_documents',
  // B7 (repuestos/lib/part-costs.sql-parity.test.ts): las dos tablas de costos
  // tienen EXACTAMENTE cuatro políticas (leer, insertar, editar, borrar), todas TO
  // authenticated y por parts.cost.*. Una `FOR ALL` o una de lectura con otra clave
  // y otro nombre abriría los costos sin que ninguna prueba por nombre lo viera.
  'part_purchases',
  'part_project_payments',
  // B9 (configuracion/lib/part-quote-config.sql-parity.test.ts): la configuración
  // del cotizador. part_quote_settings tiene EXACTAMENTE dos políticas (leer e
  // insertar): una de UPDATE o de DELETE con otro nombre rompería «sólo se agrega».
  'part_quote_settings',
  'part_logistics_brackets',
  'part_type_box_rates',
  'part_box_sizes',
  // B10 (repuestos/lib/part-quotes.sql-parity.test.ts): part_quotes NO tiene política
  // de INSERT (create_part_quote) y las líneas tienen las cuatro. Una `FOR ALL` nueva
  // con otro nombre las abriría.
  'part_quotes',
  'part_quote_lines',
  // Paso de Embarques (logistica/lib/shipment-groups.sql-parity.test.ts): shipments y
  // shipment_vehicles quedaron CONGELADAS — sólo sus políticas de lectura (y la RESTRICTIVE de la
  // papelera de shipment_vehicles). Una política de escritura nueva, con cualquier nombre, las
  // reabriría.
  'shipments',
  'shipment_vehicles',
  // 20261008180000 (vehiculos/lib/payments-admin.sql-parity.test.ts): las cinco de siempre, dos con
  // otro nombre. Una política de DELETE o una `FOR ALL` nueva, con cualquier nombre, le devolvería al
  // admin el borrado que el dueño se reservó.
  'vehicle_payments',
] as const

/**
 * Qué viaja a la papelera, por origen (docs/papelera-vehiculos.md §2.1,
 * §2.2): la raíz primero, después los hijos que se esconden por su cuenta.
 * Es la fuente única de dos redes:
 *   - Red 1 (`trash-probe.ts`): qué vistas de `web` leen cada origen, y por lo
 *     tanto a qué vistas se les exige el control positivo de ese origen.
 *   - Red 2 (`trash-readers.ts`): qué funciones tienen que estar clasificadas
 *     (el regex con bordes de palabra sale de esta lista).
 * Una tabla hija nueva que viaje con su padre se agrega acá.
 */
export const TRASH_TABLES = {
  usa: [
    'vehicles',
    'vehicle_payments',
    'vehicle_reservations',
    'vehicle_follow_ups',
    'vehicle_expenses',
    'vehicle_documents',
    'vehicle_notes',
    'vehicle_state_history',
    'shipment_vehicles',
    'customs_declaration_vehicles',
    'vehicle_interests',
    'vehicle_transport',
    'vehicle_bodywork',
  ],
  china: [
    'catalog_vehicles',
    'catalog_vehicle_images',
    'catalog_vehicle_files',
  ],
  oficina: ['office_vehicles', 'office_vehicle_images'],
  cotizacion: [
    'quotes',
    'quote_revisions',
    'quote_attachments',
    'quote_comments',
    'quote_favorites',
    'quote_reports',
    'quote_invoices',
  ],
} as const

export type TrashOrigin = keyof typeof TRASH_TABLES
export type TrashTable = (typeof TRASH_TABLES)[TrashOrigin][number]
export type TrashRoot = (typeof TRASH_TABLES)[TrashOrigin][0]

export const TRASH_ORIGINS = Object.keys(TRASH_TABLES) as TrashOrigin[]

export const ALL_TRASH_TABLES: readonly TrashTable[] = TRASH_ORIGINS.flatMap(
  (o) => TRASH_TABLES[o],
)

/** La raíz de cada origen: lo que se marca. Todo lo demás se deduce de ella. */
export const TRASH_ROOTS: readonly TrashRoot[] = TRASH_ORIGINS.map(
  (o) => TRASH_TABLES[o][0],
)

/**
 * Qué hace la papelera con una FK hacia una raíz (docs/papelera-vehiculos.md
 * §2.1–§2.4). Una por cada FK de `public` que apunta a una raíz.
 *
 *   restrictiva  — hijo con lector propio (§2.2): lo esconde una política
 *                  RESTRICTIVE que mira al padre. La Red 3 la fija por nombre
 *                  y texto, y la sonda de hijos la mide por comportamiento.
 *   sin-politica — hijo que viaja con el padre pero sólo se lee pasando por él
 *                  (§2.2), o que TIENE que seguir visible (imágenes, §4).
 *   vinculo      — vínculo con el lead (§2.4): se corta al entrar, no se
 *                  esconde. Lo escribe la RPC de papelera (etapa 5).
 *   queda        — no es de la papelera (§2.3): intacto durante, `SET NULL` o
 *                  bloqueo en la purga.
 *   raiz         — la cotización: raíz propia, se marca (§2.1). Su FK al
 *                  vehículo es el ancla, no un hijo.
 */
export type TrashForeignKeyDecision =
  | { kind: 'restrictiva'; policy: string }
  | { kind: 'sin-politica' | 'vinculo' | 'queda' | 'raiz'; why: string }

/**
 * Toda FK de `public` hacia una raíz, por `tabla.columna`. El snapshot las
 * enumera DEL CATÁLOGO (`pg_constraint`), no de esta lista: una tabla nueva
 * con FK a `vehicles` hace fallar `trash-policies.sql-parity.test.ts` hasta
 * que se decida acá si se esconde con su padre — el mismo trato que una vista
 * nueva de `web` en la Red 1.
 */
export const TRASH_FOREIGN_KEYS: Record<string, TrashForeignKeyDecision> = {
  // ── Hijos de USA con lector propio (§1.5: /finanzas, dashboard, logística) ─
  'vehicle_payments.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_payments: vehículo fuera de la papelera',
  },
  'vehicle_reservations.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_reservations: vehículo fuera de la papelera',
  },
  'vehicle_follow_ups.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_follow_ups: vehículo fuera de la papelera',
  },
  'vehicle_expenses.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_expenses: vehículo fuera de la papelera',
  },
  'vehicle_documents.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_documents: vehículo fuera de la papelera',
  },
  'vehicle_notes.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_notes: vehículo fuera de la papelera',
  },
  'vehicle_state_history.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_state_history: vehículo fuera de la papelera',
  },
  'shipment_vehicles.vehicle_id': {
    kind: 'restrictiva',
    policy: 'shipment_vehicles: vehículo fuera de la papelera',
  },
  'vehicle_transport.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_transport: vehículo fuera de la papelera',
  },
  'vehicle_bodywork.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_bodywork: vehículo fuera de la papelera',
  },
  'customs_declaration_vehicles.vehicle_id': {
    kind: 'restrictiva',
    policy: 'customs_declaration_vehicles: vehículo fuera de la papelera',
  },
  'vehicle_interests.vehicle_id': {
    kind: 'restrictiva',
    policy: 'vehicle_interests: vehículo fuera de la papelera',
  },
  'quote_reports.quote_id': {
    kind: 'restrictiva',
    policy: 'quote_reports: cotización fuera de la papelera',
  },

  // ── Hijos que viajan sin política propia (§2.2) ───────────────────────────
  'catalog_vehicle_images.catalog_vehicle_id': {
    kind: 'sin-politica',
    why: 'El refcount de storage (§4) cuenta las filas de un vehículo en la papelera: su SELECT tiene que seguir en USING (true). La Red 3 lo fija.',
  },
  'office_vehicle_images.office_vehicle_id': {
    kind: 'sin-politica',
    why: 'Ídem catalog_vehicle_images: el refcount de §4.',
  },
  'catalog_vehicle_files.catalog_vehicle_id': {
    kind: 'sin-politica',
    why: 'Sólo se lee por id del padre, que ya está escondido.',
  },
  'quote_revisions.quote_id': {
    kind: 'sin-politica',
    why: 'Siempre se lee con el quote_id en la mano; su SELECT ya hace EXISTS a quotes como invoker.',
  },
  'quote_attachments.quote_id': {
    kind: 'sin-politica',
    why: 'Siempre se lee con el quote_id en la mano.',
  },
  'quote_comments.quote_id': {
    kind: 'sin-politica',
    why: 'Siempre se lee con el quote_id en la mano.',
  },
  'quote_favorites.quote_id': {
    kind: 'sin-politica',
    why: 'Siempre se lee con el quote_id en la mano (el contador vive en quotes).',
  },
  'quote_invoices.quote_id': {
    kind: 'sin-politica',
    why: 'RESTRICT: una cotización con comprobante no entra a la papelera (§7), así que nunca cuelga de una escondida.',
  },

  // ── Vínculos con el lead: se cortan al entrar (§2.4) ──────────────────────
  'vehicle_leads.vehicle_id': {
    kind: 'vinculo',
    why: 'La RPC de papelera corta el activo al entrar (etapa 5). Nadie lo lee sin pasar por el vehículo: ningún lector en TS, y las funciones y la vista de SQL que lo leen parten del vehículo.',
  },
  'opportunities.vehicle_id': {
    kind: 'vinculo',
    why: 'NO ACTION: se pone en null al entrar (etapa 5), o bloquearía la purga. La fila es del lead.',
  },

  // ── No son de la papelera (§2.3) ──────────────────────────────────────────
  'sales.vehicle_id': {
    kind: 'queda',
    why: 'La venta es del lead: intacta y visible; SET NULL en la purga.',
  },
  'web_contact_requests.vehicle_id': {
    kind: 'queda',
    why: 'Contacto entrante: el vehículo que miró el visitante es un hecho. SET NULL.',
  },
  'web_contact_requests.catalog_vehicle_id': {
    kind: 'queda',
    why: 'Ídem web_contact_requests.vehicle_id.',
  },
  'web_contact_requests.office_vehicle_id': {
    kind: 'queda',
    why: 'Ídem web_contact_requests.vehicle_id.',
  },
  'office_vehicles.source_vehicle_id': {
    kind: 'queda',
    why: 'Cruce Oficina → USA: la ficha muestra «Vehículo de origen» sin link. SET NULL.',
  },
  'part_projects.vehicle_id': {
    kind: 'queda',
    why: 'Un proyecto de repuestos tiene plata pagada y piezas en tránsito: no se esconde con su vehículo (docs/repuestos-y-flujos.md §7). Ninguna política suya mira a vehicles, así que sigue visible con la foto (vehicle_label, vin); SET NULL en la purga lo deja como externo. Medido por comportamiento en part-projects-probe.',
  },
  'chat_messages.vehicle_id': {
    kind: 'queda',
    why: 'Ficha en una conversación: queda inerte (hydrate-messages). RESTRICT hasta la etapa 7 (§6.4).',
  },
  'chat_messages.quote_id': {
    kind: 'queda',
    why: 'Ídem chat_messages.vehicle_id.',
  },

  // ── Las unidades China (C2): no son de la papelera, quedan (§2.5) ─────────
  'china_units.quote_id': {
    kind: 'queda',
    why: 'Una unidad tiene plata pagada y un auto en tránsito: no se esconde con su cotización (docs/flujos-por-origen.md §2.5). Ninguna política suya mira a quotes, así que sigue visible con su foto (model_label, client_name); SET NULL en la purga. Medido por comportamiento en china-units-probe.',
  },
  'china_units.catalog_vehicle_id': {
    kind: 'queda',
    why: 'Ídem china_units.quote_id, para el modelo del catálogo China: la unidad sigue con su foto (model_label). SET NULL en la purga.',
  },
  'china_quote_units.quote_id': {
    kind: 'queda',
    why: 'La fila no muestra nada por sí sola (un número sin su cotización) y la purga de la cotización la borra por CASCADE (enforce_quote_units_floor deja pasar ese borrado: la cotización ya no existe). Medido por comportamiento en china-units-probe.',
  },

  // ── La cotización: raíz propia, anclada a un vehículo (§2.1) ──────────────
  'quotes.vehicle_id': {
    kind: 'raiz',
    why: 'Viaja con su vehículo por la regla de ancla, marcada (no deducida): no tiene un padre único.',
  },
  'quotes.catalog_vehicle_id': {
    kind: 'raiz',
    why: 'Ancla de las cotizaciones de China; si la cotización se queda viva, el embed trae null (§1.4).',
  },
  'quotes.office_vehicle_id': {
    kind: 'raiz',
    why: 'Ídem quotes.catalog_vehicle_id, para Oficina.',
  },
}

/** Las FK clasificadas `restrictiva`: los hijos que la sonda de hijos mide. */
export function restrictiveTrashChildren(): {
  key: string
  table: string
  column: string
  policy: string
}[] {
  return Object.entries(TRASH_FOREIGN_KEYS).flatMap(([key, d]) => {
    if (d.kind !== 'restrictiva') {
      return []
    }
    const [table = '', column = ''] = key.split('.')
    return [{ key, table, column, policy: d.policy }]
  })
}

/**
 * `\m(vehicles|catalog_vehicles|…)\M` — regex de Postgres con bordes de
 * palabra. No `position()` ni `LIKE`: `vehicles` es subcadena de
 * `catalog_vehicles` y de `logistics_vehicles`, y `_` cuenta como letra para
 * `\m`/`\M`, así que `catalog_vehicles` no matchea `vehicles`.
 */
export const TRASH_TABLES_REGEX = String.raw`\m(${ALL_TRASH_TABLES.join('|')})\M`

/**
 * Tablas cuyo `GRANT UPDATE` por columna se congela. Siempre para
 * `authenticated`: el grant por columna es lo que impide que un
 * `PATCH /rest/v1/<tabla>` escriba una columna que otorga lectura.
 */
/**
 * Buckets de `storage.buckets` de los que el snapshot guarda
 * `allowed_mime_types`/`file_size_limit`. Entra para
 * `configuracion/lib/document-mime-groups.sql-parity.test.ts` (A6): los
 * grupos de formato que ofrece la UI de requisitos tienen que ser
 * exactamente los que acepta `vehicle-files`, fijados contra el catálogo y no
 * contra el array literal de la migración que crea los buckets.
 */
export const MANIFEST_STORAGE_BUCKETS = ['vehicle-files'] as const

export const MANIFEST_COLUMN_UPDATE_GRANTS = [
  'tasks',
  // Mismo patrón: 20260912180000_tasks_column_update_grant_hardening.sql
  'chat_conversations',
  'chat_messages',
  'chat_conversation_members',
  // B3a (repuestos/lib/part-projects.sql-parity.test.ts): current_state_id y
  // project_id NO están en la lista — mover de fase es sólo de la RPC de B3b,
  // que es lo que hace que parts.item.advance gobierne algo.
  'part_items',
  // C2: current_state_id, quote_id, catalog_vehicle_id y model_label NO están en la lista de
  // china_units (mover de fase es sólo de la RPC; la venta y el modelo no se reasignan), y del
  // transporte no se escribe la PK ni las marcas de tiempo.
  'china_units',
  'china_unit_transport',
  // C5: el cliente no escribe uploaded_by, reviewed_*, deleted_* ni el id; sólo estado y notas
  // (más el alta de los campos del archivo), como part_item_documents.
  'china_unit_documents',
  // B6: el cliente no escribe uploaded_by, reviewed_*, deleted_* ni el id; sólo
  // estado y notas (más el alta de los campos del archivo).
  'part_item_documents',
  // B7: ni created_by/updated_by (los sella un trigger) ni, al editar, project_id.
  'part_purchases',
  'part_project_payments',
  // B9: las cajas no cambian de tipo; los tramos no escriben created_by/updated_by.
  // (part_quote_settings no figura: no tiene NINGÚN GRANT UPDATE, y eso lo fija la
  // sonda, `settingsUpdate`.)
  'part_logistics_brackets',
  'part_type_box_rates',
  // B9 (ampliación): los tamaños de caja. B10: de una cotización sólo se edita la nota
  // y una línea no cambia de cotización ni escribe su ítem.
  'part_box_sizes',
  'part_quotes',
  'part_quote_lines',
  // H1 (vehiculos/lib/vehicle-phase-writes.sql-parity.test.ts): `current_state_id` NO está en
  // la lista de vehicles — la fase sólo la mueve `change_vehicle_state`, ni el dueño la escribe
  // por PATCH. H15: tampoco la identidad (`id`, `created_by`), la papelera (`deleted_*`,
  // `trash_batch_id`) ni lo que gobierna una RPC (subasta, lead, vitrina y su precio base).
  'vehicles',
  // S1: de una nota sólo se edita el cuerpo y el borrado suave; ni autor, ni vehículo, ni cambio
  // de fase (los sellan los triggers y change_vehicle_state).
  'vehicle_notes',
] as const

/**
 * Tablas de las que el snapshot guarda las columnas con `GRANT INSERT` a `authenticated`
 * (`columnInsertGrants`). Entra sólo `vehicles`, H15: el alta nace sin lo que no escribe al
 * nacer (`id`, la papelera, la subasta, el lead, la vitrina). El INSERT por columna es lo único
 * que lo cierra: la política no distingue lo escrito de lo que dejó el DEFAULT.
 */
export const MANIFEST_COLUMN_INSERT_GRANTS = [
  'vehicles',
  // S1: una nota nace con (vehículo, cuerpo) y el vínculo con (nota, documento): el autor, el
  // sello y history_id no los escribe el cliente.
  'vehicle_notes',
  'vehicle_note_documents',
] as const

/** Triggers de `public`, por nombre. */
export const MANIFEST_TRIGGERS = [
  'trg_leads_lock_created_by',
  // test/sql-parity/portal-embarque.sql-parity.test.ts (H19)
  'trg_vehicle_states_client_arrival_retired',
  // vehiculos/lib/vehicle-document-client-visibility.sql-parity.test.ts
  'trg_vehicle_documents_client_visible_guard',

  // Papelera, §5 (test/sql-parity/trash-triggers.sql-parity.test.ts): que
  // sigan apuntando a las funciones que saben ignorar la papelera.
  'trg_quotes_upd',
  'trg_quotes_enforce_final',
  'trg_quote_revisions',
  'trg_log_vehicles',
  // …y que la revalidación del sitio se siga disparando al mandar a la
  // papelera (§1.2): es lo que hace que el sitio vuelva a consultar y reciba
  // la ausencia.
  'trg_vehicles_revalidate',
  'trg_catalog_vehicles_revalidate',
  'trg_office_vehicles_revalidate',
  // Papelera etapa 7: lo que el CHECK de payload ya no puede exigir
  // (docs/papelera-vehiculos.md §6.4). Si este trigger desaparece, se puede
  // postear una ficha de vehículo vacía a mano.
  'trg_chat_messages_require_ficha_ref',
  // configuracion/lib/vehicle-state-requirement-kind.sql-parity.test.ts (A5a)
  'trg_vehicle_state_requirements_shape_guard',
  // vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts (A7): sólo roles
  // no-sistema en las tablas puente, hasta la Fase 6 completa.
  'trg_vehicle_state_allowed_roles_not_system',
  'trg_vehicle_state_transition_allowed_roles_not_system',
  // configuracion/lib/part-flow-config.sql-parity.test.ts (B2a): el gemelo del
  // de requisitos de vehículos, SECURITY DEFINER desde el día uno.
  'trg_part_state_requirements_shape_guard',
  // configuracion/lib/china-flow-config.sql-parity.test.ts (C1): el gemelo para China.
  'trg_china_unit_state_requirements_shape_guard',
  // china/lib/china-units.sql-parity.test.ts (C2): la cota de unidades por venta, su piso
  // y el lead que quien escribe tiene que ver.
  'trg_china_units_quote_cap',
  'trg_china_quote_units_floor',
  'trg_china_units_lead_visible',
  // china/lib/china-documents.sql-parity.test.ts (C5): quién subió y quién revisó un documento
  // de una unidad lo pone la base, no el cliente.
  'trg_china_unit_documents_stamp',
  // repuestos/lib/part-projects.sql-parity.test.ts (B3a): el mensaje legible
  // del segundo proyecto de un vehículo.
  'trg_part_projects_vehicle_unique',
  // repuestos/lib/part-lead-link.sql-parity.test.ts (B4a): el lead vinculado
  // tiene que ser visible para quien escribe.
  'trg_part_projects_lead_visible',
  // repuestos/lib/part-item-crud.sql-parity.test.ts (B4b): una nota la modifica
  // o la borra sólo quien la escribió.
  'trg_part_item_notes_author',
  // logistica/lib/vehicle-notes.sql-parity.test.ts (S1): el autor lo pone la base, una nota la
  // modifica o la borra sólo quien la escribió, y un documento adjunto es del mismo vehículo.
  'trg_vehicle_notes_stamp',
  'trg_vehicle_payments_confirmation',
  'trg_vehicle_notes_author',
  'trg_vehicle_note_documents_same_vehicle',
  // repuestos/lib/part-item-documents.sql-parity.test.ts (B6): quién subió y quién
  // revisó lo pone la base, no el cliente.
  'trg_part_item_documents_stamp',
  // repuestos/lib/part-costs.sql-parity.test.ts (B7): quién registró una compra o
  // un pago lo pone la base; el repuesto de una compra es del mismo proyecto.
  'trg_part_purchases_stamp',
  'trg_part_purchases_item_project',
  'trg_part_project_payments_stamp',
  // repuestos/lib/part-stock.sql-parity.test.ts (B8): el tipo de un proyecto
  // (vehículo | venta suelta) no cambia; una empresa que es proveedor de compras
  // no se borra (mensaje legible con la cuenta, no el 23503 crudo).
  'trg_part_projects_kind_immutable',
  'trg_contact_companies_no_part_purchases',
  // configuracion/lib/part-quote-config.sql-parity.test.ts (B9): quién cargó un
  // tramo o una caja lo pone la base; un tramo que se solapa se rechaza diciendo
  // con cuál.
  'trg_part_logistics_brackets_stamp',
  'trg_part_logistics_brackets_overlap',
  'trg_part_type_box_rates_stamp',
  // repuestos/lib/part-quotes.sql-parity.test.ts (B10) y B9 (ampliación): quién
  // registró lo pone la base.
  'trg_part_box_sizes_stamp',
  'trg_part_quotes_stamp',
  'trg_part_quote_lines_stamp',
  'trg_part_quotes_warehouse',
  // configuracion/lib/flow-rules.sql-parity.test.ts (F1): no se marca una fase
  // con la regla apagada.
  'trg_vehicle_states_rule_marks',
  // configuracion/lib/flow-transport.sql-parity.test.ts (T1): la oferta compartida
  // es de un solo nivel.
  'trg_flow_settings_offer_no_chain',
  // repuestos/lib/part-item-transport.sql-parity.test.ts (T2): pasar a vehicle, volver a
  // own y cambiar de proyecto.
  'trg_part_items_transport_follows',
  // china/lib/china-parts.sql-parity.test.ts (C6, §3.1, §3.6): vincular una unidad a un proyecto
  // exige poder VERLA y una unidad tiene un solo proyecto.
  'trg_part_projects_china_unit',
  // configuracion/lib/phase-permanence.sql-parity.test.ts (H2): los pares BEFORE/AFTER que hacen
  // cumplir «lo que la fase pide no se vacía». Cada tabla de la que sale un dato que una fase
  // puede pedir, y vehicle_documents (la única tabla de documentos con DELETE y con columnas de
  // conteo escribibles por la API); no se disparan por `status` (un documento rechazado queda
  // fuera de regla, H3).
  'trg_vehicle_transport_phase_keep_b',
  'trg_vehicle_transport_phase_keep_a',
  // Paso 3b de chapería: el presupuesto y el chapista que la fase pide no se vacían (H2).
  'trg_vehicle_bodywork_phase_keep_b',
  'trg_vehicle_bodywork_phase_keep_a',
  'trg_vehicles_phase_keep_b',
  'trg_vehicles_phase_keep_a',
  'trg_vehicle_documents_phase_keep_b',
  'trg_vehicle_documents_phase_keep_a',
  'trg_vehicle_documents_phase_keep_del_b',
  'trg_vehicle_documents_phase_keep_del_a',
  'trg_china_unit_transport_phase_keep_b',
  'trg_china_unit_transport_phase_keep_a',
  'trg_china_units_phase_keep_b',
  'trg_china_units_phase_keep_a',
  'trg_part_items_phase_keep_b',
  'trg_part_items_phase_keep_a',
  // configuracion/lib/container-window.sql-parity.test.ts (H9): en qué fases se puede asignar un
  // contenedor. El de part_items tiene que dispararse DESPUÉS de trg_part_items_transport_follows
  // (T2) —el orden es el alfabético del nombre—: compara con lo que ese trigger deja en NEW.
  'trg_vehicle_transport_container_window',
  // logistica/lib/llegadas-reales.sql-parity.test.ts
  'trg_vehicle_transport_real_dates',
  'trg_china_unit_transport_container_window',
  'trg_part_items_window_container',
  // logistica/lib/customs-by-phase.sql-parity.test.ts (H8): la ventana de la declaración y la
  // permanencia de las dos claves de aduana (de SENTENCIA, antes y después).
  'trg_customs_declaration_vehicles_window',
  'trg_customs_declarations_delete_window',
  'trg_customs_declaration_vehicles_keep_b',
  'trg_customs_declaration_vehicles_keep_a',
  'trg_customs_declarations_keep_b',
  'trg_customs_declarations_keep_a',
  'trg_vehicle_expenses_customs_keep_b',
  'trg_vehicle_expenses_customs_keep_a',
  'trg_expense_categories_customs_keep_b',
  'trg_expense_categories_customs_keep_a',
  // logistica/lib/documentos-vencidos.sql-parity.test.ts (paso 4 de chapería): cambiar un
  // vencimiento se audita.
  'trg_vehicle_documents_expiry_audit',
  // logistica/lib/documentos-renovacion.sql-parity.test.ts (paso 5): aprobar un tipo que vence pide fecha.
  'trg_vehicle_documents_expiry_required',
  // test/sql-parity/dealer-pair.sql-parity.test.ts (P1): los tres CONSTRAINT TRIGGER de la pareja dealer.
  'trg_quotes_dealer_pair_ins',
  'trg_quotes_dealer_pair_upd',
  'trg_quotes_dealer_pair_del',
  // test/sql-parity/dealer-catalog.sql-parity.test.ts (D1): la fecha del precio, `updated_at` y el tope de fotos de la ficha dealer.
  'trg_dealer_vehicles_price_date',
  'trg_dealer_vehicles_upd',
  'trg_dealer_vehicle_images_cap',
] as const

/**
 * CHECK constraints de `public`, por nombre. Un nombre de CHECK sólo es único
 * DENTRO de su tabla (dos tablas distintas pueden repetirlo), así que el
 * generador verifica ambigüedad igual que con policies/triggers y falla si
 * hay dos con el mismo nombre en `public`.
 */
export const MANIFEST_CHECK_CONSTRAINTS = [
  // logistica/lib/documentos-vencidos.sql-parity.test.ts (paso 4): el vencimiento no es anterior a la emisión.
  'vehicle_documents_expires_on_check',
  // test/sql-parity/dealer-pair.sql-parity.test.ts (P1): `dealer_pair_id` y `dealer_destination` sólo existen en una dealer.
  'quotes_dealer_pair_chk',
  'quotes_dealer_destination_chk',
  // test/sql-parity/dealer-catalog.sql-parity.test.ts (D1): los cuatro tipos de la ficha y «sólo una dealer lleva ficha».
  'dealer_vehicles_type_chk',
  'quotes_dealer_vehicle_chk',
  // test/sql-parity/dealer-catalog.sql-parity.test.ts (D5): los dos precios (NULL o > 0) y «fecha si y sólo si hay algún precio»,
  // el espejo de invalidDealerPayload.
  'dealer_vehicles_price_new_chk',
  'dealer_vehicles_price_used_chk',
  'dealer_vehicles_price_at_chk',
  // logistica/lib/documentos-renovacion.sql-parity.test.ts (paso 5): qué vence y con qué días.
  'document_types_expiry_mode_check',
  'document_types_default_validity_days_check',
  'document_types_expiry_warn_days_check',
  'document_types_expiry_days_need_mode_check',
  // logistica/lib/chaperia.sql-parity.test.ts (paso 2): el propósito cerrado de un pago y la moneda,
  // el monto y las notas del presupuesto de chapería.
  'vehicle_payments_purpose_chk',
  'vehicle_bodywork_budget_currency_chk',
  'vehicle_bodywork_budget_amount_chk',
  'vehicle_bodywork_notes_chk',
  // logistica/lib/vehicle-notes.sql-parity.test.ts (S1): una nota no es vacía y tiene a lo sumo 2000 caracteres.
  'vehicle_notes_body_chk',
  // test/sql-parity/portal-embarque.sql-parity.test.ts (H19): la regla de llegada sólo en USA.
  'flow_settings_client_arrival_usa_chk',
  // configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts
  'app_settings_exchange_mode_usa_chk',
  'app_settings_exchange_mode_china_chk',
  'app_settings_exchange_mode_office_chk',
  'quotes_exchange_mode_chk',
  // configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts: el
  // modo por defecto de cada origen debe apuntar a una opción visible.
  'app_settings_visible_exchange_mode_usa_chk',
  'app_settings_visible_exchange_mode_china_chk',
  'app_settings_visible_exchange_mode_office_chk',
  // Compra directa USA (20261030120000): los mismos dos CHECK para dealer.
  'app_settings_exchange_mode_dealer_chk',
  'app_settings_visible_exchange_mode_dealer_chk',
  // cotizaciones/lib/dealer-preventa.sql-parity.test.ts: una compra directa USA
  // es sólo preventa, sin vehículo vinculado, y su contenedor es 20 o 40.
  'quotes_import_source_check',
  'quotes_final_requires_vehicle',
  'quotes_dealer_preventa_chk',
  'quotes_dealer_container_chk',
  'qfv_import_source_chk',
  // configuracion/lib/quote-label-settings.sql-parity.test.ts: el mínimo y
  // máximo que valida TypeScript tienen que seguir siendo los del CHECK.
  'app_settings_quote_label_official_chk',
  'app_settings_quote_label_blue_chk',
  'app_settings_quote_label_unified_chk',
  // Papelera etapa 7 (§6.4): relajado para kind 'vehicle'/'quote', y para
  // NADIE más. Volver a exigir la referencia ahí haría imposible purgar un
  // vehículo que pasó por el chat; relajarlo para 'event'/'task'/'lead'
  // dejaría insertar fichas vacías de dueños que no se purgan nunca.
  'chat_messages_payload_chk',
  // contactos/lib/contact-category-purpose.sql-parity.test.ts: el vocabulario
  // de "Se usa como" (docs/repuestos-y-flujos.md §3.3, A2) tiene que ser
  // exactamente el mismo en el CHECK y en CONTACT_CATEGORY_PURPOSE_VALUES.
  'contact_categories_purpose_key_chk',
  // configuracion/lib/vehicle-state-requirement-kind.sql-parity.test.ts (A5a,
  // docs/repuestos-y-flujos.md §2.1): document_type_id no nulo ⇔ document,
  // field_key no nulo ⇔ field — la única relajación de todo el diseño.
  'vehicle_state_requirements_kind_check',
  'vehicle_state_requirements_document_type_id_check',
  'vehicle_state_requirements_field_key_check',
  // configuracion/lib/flow-waits.sql-parity.test.ts (E1, docs/flujos-por-origen.md
  // §3.2): `kind = 'wait'` ⇔ la columna wait_* no es nula, en las dos tablas.
  'vehicle_state_requirements_wait_check',
  'part_state_requirements_wait_check',
  // configuracion/lib/vehicle-state-requirement-evaluation.sql-parity.test.ts
  // (A5b): una lista vacía se rechaza, no se normaliza a NULL en silencio —
  // docs/DECISIONES.md.
  'vehicle_state_requirements_allowed_mime_types_check',
  // configuracion/lib/umbral-por-requisito.sql-parity.test.ts (paso 3a de chapería): el umbral de un
  // requisito, entre 0 (excluido) y 100, y sólo en un requisito de dato.
  'vehicle_state_requirements_threshold_pct_check',
  'vehicle_state_requirements_threshold_pct_kind_check',
  // configuracion/lib/part-flow-config.sql-parity.test.ts (B2a): la misma forma
  // en las tablas de repuestos, desde el día uno.
  'part_state_requirements_kind_check',
  'part_state_requirements_document_type_id_check',
  'part_state_requirements_field_key_check',
  'part_state_requirements_min_files_check',
  'part_state_requirements_max_files_check',
  'part_state_requirements_allowed_mime_types_check',
  'part_state_transitions_no_self_loop',
  // configuracion/lib/china-flow-config.sql-parity.test.ts (C1, C5): los requisitos de China
  // son de documento (C5), de dato o de espera, `kind = 'wait'` ⇔ wait_part_state_id, y
  // `kind = 'document'` ⇔ document_type_id, con la cantidad y los formatos de los de Repuestos.
  'china_unit_state_requirements_kind_check',
  'china_unit_state_requirements_field_key_check',
  'china_unit_state_requirements_wait_check',
  'china_unit_state_requirements_document_type_id_check',
  'china_unit_state_requirements_min_files_check',
  'china_unit_state_requirements_max_files_check',
  'china_unit_state_requirements_allowed_mime_types_check',
  'china_unit_state_transitions_no_self_loop',
  // china/lib/china-units.sql-parity.test.ts (C2): una venta cubre al menos una unidad.
  'china_quote_units_units_count_check',
  // china/lib/china-documents.sql-parity.test.ts (C5): la ruta de un documento está bajo china/
  // y en la carpeta de su propia unidad; un archivo aprobado/subido tiene archivo; los estados
  // son los de vehicle_documents.
  'china_unit_documents_storage_path_chk',
  'china_unit_documents_file_chk',
  'china_unit_documents_status_chk',
  // repuestos/lib/part-item-documents.sql-parity.test.ts (B6): la ruta de un
  // documento está bajo parts/ y en la carpeta de su propio ítem; un archivo
  // aprobado/subido tiene archivo; los estados son los de vehicle_documents.
  'part_item_documents_storage_path_chk',
  'part_item_documents_file_chk',
  'part_item_documents_status_chk',
  // repuestos/lib/part-costs.sql-parity.test.ts (B7): la moneda es USD o BOB en
  // las tres tablas que llevan un monto (decisión #9, §14).
  'part_items_price_currency_chk',
  'part_purchases_currency_chk',
  'part_project_payments_currency_chk',
  // repuestos/lib/part-stock.sql-parity.test.ts (B8): el tipo de un proyecto, una
  // venta suelta no tiene vehículo, y un sobrante siempre tiene su nota.
  'part_projects_kind_chk',
  'part_projects_loose_sale_no_vehicle_chk',
  'part_items_surplus_note_chk',
  // repuestos/lib/part-item-transport.sql-parity.test.ts (T2): el valor de
  // transport_follows, y que con `vehicle` las seis columnas propias estén vacías.
  'part_items_transport_follows_chk',
  'part_items_transport_follows_empty_chk',
  // configuracion/lib/part-quote-config.sql-parity.test.ts (B9): la moneda de un
  // tramo y de una caja es USD o BOB (decisión #9, §14), y un tramo tiene rango.
  'part_logistics_brackets_currency_chk',
  'part_logistics_brackets_range_check',
  'part_type_box_rates_currency_chk',
  // B9 (ampliación) y B10: el redondeo de los locales es none o integer; la moneda de
  // un tamaño y de una cotización es USD o BOB; el estado y el bloque de una línea
  // son de una lista; «aceptada» y su fecha van juntas.
  'part_quote_settings_local_rounding_check',
  'part_box_sizes_currency_chk',
  'part_quotes_currency_chk',
  'part_quotes_status_chk',
  'part_quotes_accepted_chk',
  'part_quote_lines_block_chk',
  // china/lib/china-parts.sql-parity.test.ts (C6, §3.1): un proyecto se vincula a un vehículo USA o a
  // una unidad China, no a las dos, y una venta suelta no tiene unidad.
  'part_projects_vehicle_or_china_unit_chk',
  'part_projects_china_unit_kind_chk',
] as const

/**
 * Sondas de texto: para cada una, el snapshot guarda **qué funciones de
 * `public` la mencionan en su cuerpo**. Es lo que permite afirmar «esta regla
 * está escrita en un solo lugar» y «estos consumidores la delegan en vez de
 * copiarla», que es un hecho sobre el conjunto de funciones y no sobre una.
 *
 * La comparación es por posición literal (`position(probe in prosrc) > 0`), no
 * `LIKE`: `_` es comodín en `LIKE` y varias sondas son nombres con guiones
 * bajos.
 */
/**
 * Vistas de `web`, por nombre. El snapshot guarda, por vista, el conjunto de
 * `(tabla, columna)` que su cuerpo referencia en cualquier parte —
 * `information_schema.view_column_usage`, no el texto: la misma fuente
 * canónica que `pg_policies.qual`, por la misma razón (cabecera de
 * `catalog.ts`). Lo consume
 * `test/sql-parity/web-price-leak.sql-parity.test.ts` (docs/precio-publico.md
 * §9.2, Red 1): ninguna de las tres vistas hoja puede LEER una columna de
 * costo (`catalog_vehicles.purchase_price_china`/`fob_usd`,
 * `office_vehicles.min_price_usd`/`sold_price_usd`,
 * `vehicles.buy_now_price`), esté o no en su `SELECT` final — una columna
 * referenciada dentro de un `CASE` que nunca se alcanza cuenta igual (medido
 * contra la base local: `view_column_usage` marca la columna por su sola
 * presencia textual). `vehiculos` (la unión) tiene su propio assert: su
 * conjunto tiene que ser exactamente la unión de las otras tres.
 */
export const MANIFEST_VIEW_COLUMN_USAGE = [
  'vehiculos_usa',
  'vehiculos_china',
  'vehiculos_oficina',
  'vehiculos',
] as const

export const MANIFEST_PROBES = [
  // La categoría de gasto «Tributos aduaneros» de antes de H13. Desde
  // 20261005160000 no la escribe NINGUNA función: es la categoría marcada.
  'e2000000-0000-0000-0000-000000000011',
  // H13: la lectura de la marca «Se usa como» de tributos. Tiene que aparecer en
  // UNA sola función (_customs_tax_category_id), y la delega quien la necesita.
  "purpose_key = 'customs_taxes'",
  '_customs_tax_category_id',
  // Quién delega en la definición de «pagada» en vez de recalcularla.
  'logistics_customs_tax_status',
  // Quién delega en la condición de «lead dormido» en vez de recalcularla:
  // tiene que ser exactamente check_lead_phone y acquire_inactive_lead.
  'is_lead_dormant',
  // El literal del intervalo de dormancia. Tiene que aparecer en UNA sola
  // función: is_lead_dormant().
  "interval '3 months'",
  // Conflicto de edición concurrente: SQLSTATE PT409, nunca 40001 (PostgREST
  // reintenta toda transacción que termina en 40001, y un `p_expected_*` viejo
  // no se resuelve reintentando: la petición cuelga 60 s). Ninguna función de
  // `public` levanta 40001 a mano — ni por su número ni por su nombre.
  "'40001'",
  'serialization_failure',
  // H19: quién sigue leyendo el embarque congelado (`shipments`/`shipment_vehicles`, sin escrituras
  // desde 20261005140000). Un lector nuevo en `public` es rojo hasta que se decide.
  'shipment_vehicles',
  // Paso 2 de chapería: «pagado» se define UNA vez. El filtro de los pagos de chapería vive sólo en
  // _vehicle_bodywork_truth, y quien necesita el % delega en ella (hoy, vehicle_bodywork_status).
  "purpose = 'bodywork'",
  '_vehicle_bodywork_truth',
  // Y el tipo de cambio de la chapería se lee en UN lugar: _app_bob_per_usd.
  '_app_bob_per_usd',
  // Paso 3a de chapería: quién llama al evaluador de datos de USA. Cada uno le pasa el umbral del
  // requisito; un llamador nuevo es rojo hasta que se decide (umbral-por-requisito.sql-parity.test.ts).
  'public._vehicle_field_is_set(',
  // Paso 3b de chapería: quién delega en el hecho sin oráculo de las tres claves (el evaluador, la
  // tarjeta y el lector de TS). Un lector nuevo es rojo hasta que se decide
  // (chaperia-requisito.sql-parity.test.ts).
  '_vehicle_bodywork_fact',
  // Paso 4 de chapería: quién nombra vehicle_documents (cada una, decidida: es la cuenta de aprobados
  // vivos y lleva la línea del vencimiento, o no lo es) y quién nombra expires_on. Una función nueva
  // en cualquiera de las dos listas es roja hasta que se decide (documentos-vencidos.sql-parity.test.ts).
  'vehicle_documents',
  'expires_on',
] as const

/**
 * El guardarraíl del mapa de referencias de storage
 * (docs/papelera-vehiculos.md §4.2).
 *
 * `storage_object_refcount(bucket, path)` define, en un solo lugar, quién
 * referencia un objeto. Ese mapa envejece de la peor manera posible: una
 * columna nueva que guarde un path no rompe nada hoy, y dentro de seis meses
 * la purga borra un objeto que esa columna todavía usaba, o el barrido deja
 * huérfanos que nadie cuenta. Así que el snapshot ENUMERA del catálogo todas
 * las columnas de texto de `public` cuyo nombre lleva `storage_path` o `url`,
 * y acá se clasifica cada una: o está en el mapa, o se declara fuera con el
 * motivo. Una columna nueva sin clasificar es rojo.
 *
 *   en-el-mapa — `storage_object_refcount` la cuenta para ese bucket.
 *   espejo     — guarda la URL del MISMO objeto que una columna `en-el-mapa`
 *                de su propia fila; contarla otra vez duplicaría el refcount.
 *   fuera      — no es un objeto de los cinco buckets del mapa: otro bucket
 *                con su propio ciclo de vida, o una URL que no es de storage.
 */
export type StorageColumnDecision =
  | { kind: 'en-el-mapa'; bucket: string }
  | { kind: 'espejo' | 'fuera'; why: string }

export const STORAGE_REFERENCE_COLUMNS: Record<string, StorageColumnDecision> =
  {
    // ── En el mapa: lo que storage_object_refcount cuenta ────────────────────
    'catalog_vehicle_images.url': { kind: 'en-el-mapa', bucket: 'catalog' },
    'office_vehicle_images.url': { kind: 'en-el-mapa', bucket: 'office' },
    'dealer_vehicle_images.url': { kind: 'en-el-mapa', bucket: 'dealer' },
    'catalog_vehicle_files.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'catalog-files',
    },
    'vehicle_documents.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'vehicle-files',
    },
    // B6: los archivos de un repuesto viven en vehicle-files bajo parts/.
    'part_item_documents.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'vehicle-files',
    },
    // C5: los archivos de una unidad China viven en vehicle-files bajo china/.
    'china_unit_documents.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'vehicle-files',
    },
    'vehicle_expenses.receipt_storage_path': {
      kind: 'en-el-mapa',
      bucket: 'vehicle-files',
    },
    'quote_attachments.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'quote-files',
    },
    'quote_invoices.storage_path': {
      kind: 'en-el-mapa',
      bucket: 'quote-files',
    },

    // ── Espejos: la misma fila, el mismo objeto ──────────────────────────────
    'vehicle_documents.url': {
      kind: 'espejo',
      why: 'La URL firmada del mismo objeto que vehicle_documents.storage_path.',
    },
    'vehicle_expenses.receipt_url': {
      kind: 'espejo',
      why: 'Ídem, de vehicle_expenses.receipt_storage_path.',
    },
    'quote_attachments.url': {
      kind: 'espejo',
      why: 'Ídem, de quote_attachments.storage_path.',
    },
    'quote_invoices.url': {
      kind: 'espejo',
      why: 'Ídem, de quote_invoices.storage_path.',
    },

    // ── Fuera del mapa, con su motivo ────────────────────────────────────────
    'profiles.avatar_url': {
      kind: 'fuera',
      why: 'Bucket `avatars`, con su propio barrido (supabase/functions/avatar-gc) y su propia gracia de 24 h.',
    },
    'dealer_vehicles.listing_url': {
      kind: 'fuera',
      why: 'El enlace al anuncio del dealer (https://…), no un objeto de Storage: ningún archivo cuelga de él.',
    },
    'web_articles.cover_url': {
      kind: 'fuera',
      why: 'Bucket `web`, del sitio público: lo limpia cleanupOrphanWebArticleObjects, y ningún vehículo lo referencia.',
    },
    'web_testimonials.photo_url': {
      kind: 'fuera',
      why: 'Bucket `web-testimonials`, ídem web_articles.cover_url.',
    },
    'vehicles.image_url': {
      kind: 'fuera',
      why: 'URL externa de Copart, no un objeto de storage: bucketPathFromPublicUrl devuelve null y la purga nunca la encola (§4.2).',
    },
    'vehicles.image_url_2': {
      kind: 'fuera',
      why: 'Ídem vehicles.image_url.',
    },
    'vehicles.image_url_3': {
      kind: 'fuera',
      why: 'Ídem vehicles.image_url.',
    },
    'vehicles.image_url_4': {
      kind: 'fuera',
      why: 'Ídem vehicles.image_url.',
    },
    'vehicles.image_url_5': {
      kind: 'fuera',
      why: 'Ídem vehicles.image_url.',
    },
    'vehicles.source_url': {
      kind: 'fuera',
      why: 'El enlace a la subasta de origen (Copart/IAAI). No es un archivo.',
    },
    'quotes.invoice_url': {
      kind: 'fuera',
      why: 'Enlace suelto que carga el asesor; el comprobante de verdad vive en quote_invoices.',
    },
    'quotes.reference_url': {
      kind: 'fuera',
      why: 'Enlace de referencia que carga el asesor. No es un archivo.',
    },
    'help_links.url': {
      kind: 'fuera',
      why: 'Enlace de la ayuda en pantalla. No es un archivo.',
    },
    'web_settings.facebook_url': {
      kind: 'fuera',
      why: 'Red social del sitio público. No es un archivo.',
    },
    'web_settings.tiktok_url': {
      kind: 'fuera',
      why: 'Ídem web_settings.facebook_url.',
    },
  }

/**
 * Las dos tablas de costos de repuestos (B7). Todo lo que las NOMBRA —funciones,
 * vistas, políticas de otras tablas— es un punto de lectura de un costo y el
 * snapshot lo guarda (`costReaders`); `part-costs.sql-parity.test.ts` exige que
 * cada función esté clasificada en `cost-readers.ts` y que no haya ninguna vista
 * ni política ajena. El regex con bordes de palabra sale de esta lista.
 */
export const COST_TABLES = ['part_purchases', 'part_project_payments'] as const
