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
] as const

/**
 * Tablas de las que el snapshot guarda TODAS sus políticas (nombre, comando,
 * permisiva/restrictiva). Existe para poder afirmar una ausencia —«ninguna
 * RESTRICTIVE sobre las imágenes»—, que fijar políticas por nombre no puede:
 * una RESTRICTIVE nueva con otro nombre pasaría por al lado.
 */
export const MANIFEST_TABLE_POLICIES = [
  'catalog_vehicle_images',
  'office_vehicle_images',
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
    'vehicle_state_history',
    'shipment_vehicles',
    'customs_declaration_vehicles',
    'vehicle_interests',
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

export const TRASH_ORIGINS = Object.keys(TRASH_TABLES) as TrashOrigin[]

export const ALL_TRASH_TABLES: readonly TrashTable[] = TRASH_ORIGINS.flatMap(
  (o) => TRASH_TABLES[o],
)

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
export const MANIFEST_COLUMN_UPDATE_GRANTS = [
  'tasks',
  // Mismo patrón: 20260912180000_tasks_column_update_grant_hardening.sql
  'chat_conversations',
  'chat_messages',
  'chat_conversation_members',
] as const

/** Triggers de `public`, por nombre. */
export const MANIFEST_TRIGGERS = [
  'trg_leads_lock_created_by',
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
] as const

/**
 * CHECK constraints de `public`, por nombre. Un nombre de CHECK sólo es único
 * DENTRO de su tabla (dos tablas distintas pueden repetirlo), así que el
 * generador verifica ambigüedad igual que con policies/triggers y falla si
 * hay dos con el mismo nombre en `public`.
 */
export const MANIFEST_CHECK_CONSTRAINTS = [
  // configuracion/lib/quote-exchange-mode-by-source.sql-parity.test.ts
  'app_settings_exchange_mode_usa_chk',
  'app_settings_exchange_mode_china_chk',
  'app_settings_exchange_mode_office_chk',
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
  // La categoría de gasto «Tributos aduaneros». Tiene que aparecer en UNA sola
  // función: la condición de «pagada» se escribe una vez.
  'e2000000-0000-0000-0000-000000000011',
  // Quién delega en la definición de «pagada» en vez de recalcularla.
  'logistics_customs_tax_status',
  // Quién delega en la condición de «lead dormido» en vez de recalcularla:
  // tiene que ser exactamente check_lead_phone y acquire_inactive_lead.
  'is_lead_dormant',
  // El literal del intervalo de dormancia. Tiene que aparecer en UNA sola
  // función: is_lead_dormant().
  "interval '3 months'",
] as const
