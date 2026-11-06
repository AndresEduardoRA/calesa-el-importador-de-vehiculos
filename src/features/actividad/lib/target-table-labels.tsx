import {
  Calculator,
  Car,
  Database,
  FileText,
  Palette,
  Settings,
  Shield,
  Tag,
  UserRound,
} from 'lucide-react'

/**
 * `audit_logs.target_table` es texto libre (nombre real de tabla postgres),
 * no un enum — a diferencia de `action`. Mapa explícito + fallback al valor
 * crudo, cubriendo las tablas confirmadas en las migraciones que escriben
 * `audit_logs`.
 */
const TARGET_TABLE_LABEL: Record<string, string> = {
  leads: 'Lead',
  opportunities: 'Oportunidad',
  vehicles: 'Vehículo',
  catalog_vehicles: 'Vehículo (China)',
  office_vehicles: 'Vehículo (Oficina)',
  vehicle_payments: 'Pago de vehículo',
  vehicle_bodywork: 'Chapería del vehículo',
  vehicle_documents: 'Documento de vehículo',
  vehicle_states: 'Estado de vehículo',
  vehicle_state_transitions: 'Transición de estado',
  vehicle_state_requirements: 'Requisito de fase',
  part_states: 'Fase de repuestos',
  part_state_transitions: 'Transición de fase de repuestos',
  part_state_requirements: 'Requisito de fase de repuestos',
  china_unit_states: 'Fase de China',
  china_unit_state_transitions: 'Transición de fase de China',
  china_unit_state_requirements: 'Requisito de fase de China',
  china_units: 'Unidad China',
  china_quote_units: 'Unidades de una venta China',
  china_unit_transport: 'Transporte de una unidad China',
  china_document_types: 'Tipo de documento de China',
  document_types: 'Tipo de documento',
  part_conditions: 'Condición de repuesto',
  part_transport_modes: 'Vía de transporte de repuestos',
  part_types: 'Tipo de pieza',
  part_origin_countries: 'País de origen de repuestos',
  part_document_types: 'Tipo de documento de repuestos',
  part_projects: 'Proyecto de repuestos',
  part_items: 'Repuesto',
  quotes: 'Cotización',
  quote_formula_versions: 'Fórmula de cotización',
  quote_card_template_versions: 'Plantilla de la tarjeta de cotización',
  app_settings: 'Configuración',
  flow_settings: 'Reglas del flujo',
  roles: 'Rol',
  lead_tags: 'Etiqueta',
  profiles: 'Persona',
  team_invitations: 'Invitación al equipo',
  web_contact_requests: 'Solicitud web',
  lead_portal_access: 'Acceso al portal',
}

export function targetTableLabel(table: string | null): string {
  if (!table) {
    return '—'
  }
  return TARGET_TABLE_LABEL[table] ?? table
}

/**
 * Ícono por `target_table`, como componente (no como referencia
 * `LucideIcon` seleccionada dinámicamente): asignar el resultado de una
 * función a una variable capitalizada y usarla como tag JSX dispara la regla
 * `react-hooks/static-components` del compilador de React, que la trata como
 * si estuviera "creando un componente" en cada render.
 */
export function TargetTableIcon({
  table,
  size = 16,
  className,
}: {
  table: string | null
  size?: number
  className?: string
}) {
  switch (table) {
    case 'leads':
    case 'opportunities':
    case 'profiles':
    case 'team_invitations':
    case 'web_contact_requests':
      return <UserRound size={size} className={className} />
    case 'vehicles':
    case 'catalog_vehicles':
    case 'office_vehicles':
    case 'vehicle_payments':
    case 'vehicle_bodywork':
    case 'vehicle_states':
    case 'vehicle_state_transitions':
    case 'china_unit_states':
    case 'china_unit_state_transitions':
    case 'part_projects':
    case 'part_items':
    case 'china_units':
    case 'china_quote_units':
    case 'china_unit_transport':
      return <Car size={size} className={className} />
    case 'vehicle_documents':
    case 'vehicle_state_requirements':
    case 'part_state_requirements':
    case 'china_unit_state_requirements':
    case 'document_types':
    case 'part_document_types':
    case 'china_document_types':
      return <FileText size={size} className={className} />
    case 'quotes':
    case 'quote_formula_versions':
      return <Calculator size={size} className={className} />
    case 'quote_card_template_versions':
      return <Palette size={size} className={className} />
    case 'app_settings':
    case 'flow_settings':
      return <Settings size={size} className={className} />
    case 'roles':
    case 'lead_portal_access':
      return <Shield size={size} className={className} />
    case 'lead_tags':
      return <Tag size={size} className={className} />
    default:
      return <Database size={size} className={className} />
  }
}

/**
 * Ruta al registro afectado, solo cuando es determinística sin ambigüedad.
 * `vehicles` queda afuera a propósito: la ruta real depende del origen
 * (usa/china/oficina) y `target_table`/`action` no lo dicen — resolverlo
 * pediría una query adicional fuera del alcance de este drawer.
 */
export function targetRecordRoute(
  table: string | null,
  id: string | null,
): string | null {
  if (!id) {
    return null
  }
  if (table === 'leads') {
    return `/leads/${id}`
  }
  if (table === 'quotes') {
    return `/cotizaciones?quote=${id}`
  }
  return null
}
