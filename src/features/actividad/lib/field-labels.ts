/**
 * Nombre de campo → etiqueta en español, con fallback al valor crudo. No es
 * exhaustivo a propósito: son decenas de columnas de tablas distintas
 * (`leads`, `vehicles`, `quotes`, `profiles`…), y la mayoría de las veces el
 * valor crudo (`ref_code`, `dial_code`…) ya es legible. Cubre los campos más
 * comunes vistos en los datos reales (ver `supabase/seed/07_actividad.sql`).
 */
const FIELD_LABEL: Record<string, string> = {
  name: 'Nombre',
  full_name: 'Nombre completo',
  type: 'Tipo',
  origin: 'Origen',
  status: 'Estado',
  state: 'Estado',
  state_id: 'Estado',
  stage_id: 'Etapa',
  notes: 'Notas',
  note: 'Nota',
  // Paso 4 de chapería, llegadas y vencimientos: «Corregir vencimiento» de un documento.
  expires_on: 'Vence el',
  reason: 'Motivo',
  role: 'Rol',
  advisor: 'Asesor',
  advisor_id: 'Asesor',
  color: 'Color',
  description: 'Descripción',
  icon: 'Icono',
  is_initial: 'Es inicial',
  is_final: 'Es final',
  allowed_roles: 'Roles permitidos',
  // Roles RBAC no-sistema concedidos en una fase o transición del flujo de
  // vehículos (A7, `set_vehicle_state_allowed_roles`/`set_vehicle_transition_roles`).
  extra_roles: 'Roles adicionales',
  is_logistics_phase: 'Fase de logística',
  stale_after_days: 'Días antes de alertar',
  stale_alert: 'Alerta por demora',
  logistics: 'Participación en logística',
  public_showcase: 'Vitrina del sitio',
  client_portal: 'Portal del cliente',
  // La regla «Para el cliente, el vehículo llegó al entrar a…» (H19, `set_flow_client_arrival`): la fase, por nombre.
  client_arrival: 'Llegada para el cliente',
  // La oferta de transporte de un flujo (`flow_transport_offer_updated`): las tres
  // listas van por nombre, y `share_from` es el flujo del que toma la oferta.
  share_from: 'Oferta compartida con',
  origin_ports: 'Puertos de origen ofrecidos',
  destination_ports: 'Puertos de destino ofrecidos',
  carriers: 'Navieras ofrecidas',
  // Una venta China de varias unidades (`china_quote_units_set`, `china_unit_created`).
  units_count: 'Unidades de la venta',
  // El transporte de un contenedor China (`china_container_transport_updated`): una fila por unidad,
  // con el contenedor y sólo lo que cambió, ya con nombres.
  container_number: 'Contenedor',
  carrier: 'Naviera',
  origin_port: 'Puerto de origen',
  destination_port: 'Puerto de destino',
  booking_reference: 'Referencia (booking / BL)',
  departed_at: 'Fecha de salida',
  eta: 'Llegada estimada',
  ordinal: 'Unidad número',
  is_public_listing: 'Vitrina pública',
  counts_as_parts_arrival: 'Cuenta como llegada para repuestos',
  // Una espera a otro flujo que dejó de frenar (H10, `flow_wait_lifted`): la causa, el proyecto, el
  // repuesto que pasó a stock y, por espera, la fase que la llevaba y la esperada.
  cause: 'Causa',
  waits: 'Esperas que dejaron de frenar',
  project_id: 'Proyecto de repuestos',
  item_id: 'Repuesto',
  closed_at: 'Cerrado el',
  // La marca de fase de H9 (`set_phase_container_window`, un `state_updated` con sólo esta clave).
  allows_container_assignment: 'Se puede asignar contenedor',
  // La ventana de la declaración (H8, `set_phase_customs_window`) y «Se usa como» de los dos
  // catálogos (H13, `set_expense_category_purpose` / `set_document_type_purpose`).
  allows_customs_declaration: 'Se puede meter o sacar de una declaración',
  purpose_key: 'Se usa como',
  // Qué vence de un tipo de documento (paso 5 de chapería, `set_document_type_expiry`).
  expiry_mode: 'Cuando vence',
  default_validity_days: 'Vigencia sugerida (días)',
  expiry_warn_days: 'Días de aviso',
  is_client_visible: 'Visible para el cliente',
  client_label: 'Nombre para el cliente',
  client_description: 'Descripción para el cliente',
  is_client_visible_allowed: 'Admite visibilidad al cliente',
  // El orden entero de un grupo de fases, tal como lo deja un arrastre
  // (`state_order_updated`). `sort_order` es el número suelto de UNA fase, que
  // es lo que escribe el campo «Orden» del inspector.
  order: 'Orden de las fases',
  sort_order: 'Orden',
  lot: 'Lote',
  handle: 'Usuario',
  label: 'Etiqueta',
  concept: 'Concepto',
  summary: 'Resumen',
  title: 'Título',
  import_source: 'Origen de importación',
  kind: 'Tipo',
  total_usd: 'Total (USD)',
  amount_usd: 'Monto (USD)',
  amount_bob: 'Monto (Bs)',
  is_blocked: 'Bloqueado',
  is_active: 'Activo',
  is_read: 'Leído',
  has_confirmed: 'Confirmado',
  ref_code: 'Código de referencia',
  attempt: 'Intento',
  updated_at: 'Actualizado',
  updated_by: 'Actualizado por',
  created_at: 'Creado',
  quote_official_dollar: 'Dólar oficial',
}

/** `fieldLabel()` con caída al nombre crudo del campo. */
export function fieldLabel(key: string): string {
  return FIELD_LABEL[key] ?? key
}
