/**
 * Red 2 de la papelera (docs/papelera-vehiculos.md §1.6): toda función
 * `SECURITY DEFINER` de `public`/`web` que nombra una tabla de la papelera,
 * clasificada a mano.
 *
 * POR QUÉ UNA DECISIÓN HUMANA. Estas funciones corren como `postgres`, que no
 * pasa por RLS: las políticas RESTRICTIVE de la papelera no las tocan. Una
 * sonda no puede ejercitar cada RPC con sus parámetros, así que la red es de
 * proceso: nadie agrega (ni cambia) una `DEFINER` que lea cotizaciones o
 * vehículos sin que el test lo obligue a pensar en la papelera.
 *
 * El test (`trash-readers.sql-parity.test.ts`) falla si:
 *   - una `DEFINER` del snapshot no está acá (clasificala);
 *   - una de acá ya no existe, ya no es `DEFINER`, o ya no nombra ninguna
 *     tabla de la papelera (sacala);
 *   - `tables` no coincide con lo que su cuerpo nombra hoy: empezó a leer otra
 *     tabla, y la decisión se tomó sin ella (revisala);
 *   - una `'filtra'` no nombra `deleted_at` fuera de un comentario, o una
 *     `'filtra-via'` no nombra la vista en la que delega, o esa vista no pasa
 *     la sonda de la Red 1.
 * Lo de `'filtra'` es un cable trampa, no una prueba de corrección: nombrar
 * `deleted_at` no garantiza filtrar la tabla correcta (`set_payment_refund`
 * lo nombraba sólo por el borrado suave propio del pago, y por eso estuvo
 * `'pendiente'` hasta la etapa 3b, que le agregó el del vehículo).
 *
 * LAS CATEGORÍAS
 *   filtra         — excluye la papelera de lo que lee, devuelve o escribe.
 *   filtra-via     — delega el filtro en una vista de `web` que la Red 1
 *                    prueba por comportamiento.
 *   ve-la-papelera — tiene que ver las filas de la papelera, a propósito.
 *   no-lee-filas   — trigger sobre su propia fila, contadores, o la tabla
 *                    aparece sólo como texto (una etiqueta, un comentario).
 *   pendiente      — hueco conocido con etapa asignada en §11. Es deuda
 *                    escrita, no un olvido: la etapa que la cierra la pasa a
 *                    `'filtra'`. Una pendiente de una etapa ya cerrada es
 *                    deuda olvidada, y el test la reclama (hoy la categoría
 *                    está vacía: la 3b cerró las cinco que tenía).
 */
import type { TrashTable } from './manifest'

interface Decision {
  /** Las tablas de la papelera que nombra su cuerpo, como las ve el snapshot. */
  tables: readonly TrashTable[]
  why: string
}

export type TrashReaderDecision =
  | (Decision & { kind: 'filtra' })
  | (Decision & { kind: 'filtra-via'; via: `web.${string}` })
  | (Decision & { kind: 've-la-papelera' })
  | (Decision & { kind: 'no-lee-filas' })
  | (Decision & { kind: 'pendiente'; etapa: '5' | '6' | '7' | '8' })

export const TRASH_READERS: Record<string, TrashReaderDecision> = {
  // ── Cotizaciones (§1.2, primera tabla) ────────────────────────────────────
  'public.can_see_quote_directly': {
    kind: 'filtra',
    tables: ['quotes'],
    why: 'Chequeo de la policy de INSERT de chat_messages: sin filtro se manda al chat una cotización de la papelera.',
  },
  'public.convert_quote_to_sale': {
    kind: 'filtra',
    tables: ['office_vehicles', 'quotes', 'vehicles'],
    why: 'Rechaza una cotización o una unidad de Oficina en la papelera, y una final hermana en la papelera no bloquea a la viva.',
  },
  'public.delete_quote': {
    kind: 'filtra',
    tables: ['quote_invoices', 'quotes'],
    why: 'Rechaza borrar suelta una cotización que pertenece a un lote: restaurarlo devolvería menos de lo que se llevó (§13). Sobre una dealer emparejada borra las dos filas; una dealer no tiene ancla y nunca viaja en un lote.',
  },
  'public.delete_quote_comment': {
    kind: 'filtra',
    tables: ['quote_comments', 'quotes'],
    why: 'Escribe un hijo por id: mira que la cotización padre esté fuera de la papelera.',
  },
  'public.get_analytics': {
    kind: 'filtra',
    tables: ['quotes', 'vehicle_payments', 'vehicles'],
    why: 'Sin llamador hoy; el día que se use no cuenta cotizaciones de la papelera ni pagos de vehículos borrados.',
  },
  'public.get_vehicle_estimate': {
    kind: 'filtra',
    tables: ['quotes'],
    why: 'Última cotización activa del vehículo, fuera de la papelera.',
  },
  'public.get_vehicle_margin': {
    kind: 'filtra',
    tables: ['quotes', 'vehicle_expenses'],
    why: 'El margen de /finanzas y del dashboard no se mide contra una cotización de la papelera.',
  },
  'public.vehicle_transport_contact_name': {
    kind: 'filtra',
    tables: ['vehicle_transport', 'vehicles'],
    why: 'No resuelve el nombre de la naviera de un vehículo en la papelera: la tarjeta de transporte no se muestra para un vehículo escondido.',
  },
  'public.set_vehicle_bodywork': {
    kind: 'filtra',
    tables: ['vehicle_bodywork', 'vehicles'],
    why: 'La única puerta de escritura de la chapería: rechaza (42501) un vehículo en la papelera antes de leer o escribir su fila.',
  },
  'public.vehicle_bodywork_status': {
    kind: 'filtra',
    tables: ['vehicle_bodywork', 'vehicle_transport', 'vehicles'],
    why: 'La tarjeta «Chapería»: sólo devuelve vehículos fuera de la papelera (vehicles.deleted_at explícito), y la chapería, la llegada al chapista y los pagos (vía _vehicle_bodywork_truth, que filtra el borrado suave de cada pago) son de ese vehículo vivo.',
  },
  'public._vehicle_bodywork_fact': {
    kind: 'filtra',
    tables: ['vehicle_bodywork', 'vehicles'],
    why: 'Paso 3b de chapería: una clave de chapería como la ve quien pregunta. Un vehículo en la papelera da false (vehicles.deleted_at explícito), aunque quien la llama (el evaluador, la tarjeta, el lector de TS) ya lo filtre.',
  },
  'public.vehicle_bodywork_facts': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Paso 3b de chapería: el lector de los espejos de TS. Sólo devuelve vehículos fuera de la papelera (vehicles.deleted_at explícito); la DEFINER no confía en que la RLS esconda uno borrado.',
  },
  'public.vehicle_waits': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Las esperas de un vehículo a sus repuestos (E2, docs/flujos-por-origen.md §3.6): sólo devuelve filas de vehículos fuera de la papelera, que es lo que la cadena y la ficha pueden mostrar; la DEFINER no confía en que la RLS esconda uno borrado.',
  },
  'public.notify_expense_over_budget': {
    kind: 'filtra',
    tables: ['quotes', 'vehicle_expenses', 'vehicles'],
    why: 'La alerta de sobrepresupuesto no se mide contra una cotización de la papelera; el vehículo ya se miraba.',
  },
  'public.report_quote': {
    kind: 'filtra',
    tables: ['quote_reports', 'quotes'],
    why: 'Rechaza el id de una cotización de la papelera (deep link, pestaña vieja).',
  },
  'public.set_quote_status': {
    kind: 'filtra',
    tables: ['quotes'],
    why: 'Rechaza el id de una cotización de la papelera.',
  },
  'public.toggle_quote_favorite': {
    kind: 'filtra',
    tables: ['quote_favorites', 'quotes'],
    why: 'Rechaza el id de una cotización de la papelera.',
  },
  'public.log_quote_changes': {
    kind: 'no-lee-filas',
    tables: ['quotes'],
    why: 'Trigger de auditoría de su propia fila (INSERT y view_count); marcar la papelera no toca view_count.',
  },
  'public.log_quote_revision': {
    kind: 'no-lee-filas',
    tables: ['quote_revisions'],
    why: 'Trigger sobre su propia fila; ignora las columnas de papelera (§5, fijado en trash-triggers).',
  },
  'public.tg_quote_favorites_count': {
    kind: 'no-lee-filas',
    tables: ['quotes'],
    why: 'Sólo mantiene el contador favorites_count, que enforce_final_quote_edit ya ignora.',
  },
  'public.tg_quote_reports_apply': {
    kind: 'no-lee-filas',
    tables: ['quote_reports', 'quotes'],
    why: 'Sólo mantiene reports_count y los campos legacy de moderación de su propia cotización.',
  },

  // ── Web (§1.1) ────────────────────────────────────────────────────────────
  'web.solicitar_asesor': {
    kind: 'filtra-via',
    via: 'web.vehiculos',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'Sólo etiqueta el contacto con un vehículo que web.vehiculos muestra; las tablas base se leen después, para la etiqueta.',
  },
  'web.portal_snapshot': {
    kind: 'filtra',
    // H19 (20261005210000): el bloque «Embarque» lee `vehicle_transport`, no `shipment_vehicles`
    // (congelada).
    tables: [
      'customs_declaration_vehicles',
      'vehicle_documents',
      'vehicle_follow_ups',
      'vehicle_payments',
      'vehicle_state_history',
      'vehicle_transport',
      'vehicles',
    ],
    why: 'Portal del cliente: el vehículo con deleted_at IS NULL, y los hijos cuelgan de ese vehículo.',
  },
  'web.portal_document_path': {
    kind: 'filtra',
    tables: ['vehicle_documents', 'vehicles'],
    why: 'Mismo criterio de pertenencia que portal_snapshot, con v.deleted_at IS NULL.',
  },
  'public.notify_web_content_revalidate': {
    kind: 'no-lee-filas',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'Trigger por sentencia: sólo traduce tg_table_name a etiquetas de caché. Tiene que seguir disparándose al mandar a la papelera: es lo que hace que el sitio vuelva a consultar y reciba la ausencia.',
  },

  // ── USA: RPC que aceptaban un vehículo borrado (§1.2, segunda tabla) ─────
  'public.create_reservation': {
    kind: 'filtra',
    tables: ['vehicle_reservations', 'vehicles'],
    why: 'Rechaza un vehículo en la papelera: no se le crea una reserva a un vehículo invisible.',
  },
  'public.confirm_reservation': {
    kind: 'filtra',
    tables: ['vehicle_payments', 'vehicle_reservations', 'vehicles'],
    why: 'Rechaza la reserva de un vehículo en la papelera antes de escribir pagos y vínculos.',
  },
  'public.release_reservation': {
    kind: 'filtra',
    tables: ['vehicle_payments', 'vehicle_reservations', 'vehicles'],
    why: 'Rechaza la reserva de un vehículo en la papelera antes de escribir el pago de devolución.',
  },
  'public.link_vehicle_to_lead': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Rechaza un vehículo en la papelera: restaurar rehace el vínculo sólo si nadie pudo ocupar su lugar (§8.3).',
  },
  'public.unlink_vehicle_from_lead': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Rechaza un vehículo en la papelera: sus vínculos los corta y anota la RPC de papelera (§2.4).',
  },
  'public.notify_reservation_win': {
    kind: 'filtra',
    tables: ['vehicle_reservations', 'vehicles'],
    why: 'Rechaza con mensaje (escribe la reserva y la pantalla mostraría un éxito falso).',
  },
  'public.notify_vehicle_state_change': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Notificador interno: sale temprano si el vehículo está en la papelera.',
  },
  'public.notify_auction_ended': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Notificador interno: sale temprano si el vehículo está en la papelera.',
  },
  'public.vehicle_reservation_summary': {
    kind: 'filtra',
    tables: ['vehicle_reservations', 'vehicles'],
    why: 'Sin llamador hoy: un vehículo en la papelera devuelve el resumen vacío.',
  },

  // ── Vitrina: publicar y materializar el precio público ────────────────────
  'public.set_vehicle_showcase': {
    kind: 'filtra',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'Escribe las columnas de vitrina de las tres raíces con `deleted_at is null` y, si no encuentra fila, distingue «en la papelera» (HINT en_papelera, mensaje que dice restaurar) de «ya no existe»: un vehículo borrado no se publica aunque la ficha siga abierta en otra pestaña.',
  },
  'public.apply_vehicle_public_price': {
    kind: 'filtra',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'Materializa el precio público con `deleted_at is null` y rechaza con HINT en_papelera: la papelera no recalcula precios de lo que el sitio no muestra.',
  },
  'public.apply_vehicle_public_prices': {
    kind: 'filtra',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'La misma materialización para un lote (una página del «recalcular todo»): el UPDATE … FROM lleva `deleted_at is null`, así que una fila que pasó a la papelera entre la lectura y la escritura no se escribe ni se cuenta; la restauración la recalcula (§1.4).',
  },

  // ── USA: ya filtraban deleted_at desde antes de la papelera ───────────────
  'public.can_see_vehicle_directly': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Chequeo de la policy de INSERT de chat_messages para fichas de vehículo.',
  },
  'public.change_vehicle_state': {
    kind: 'filtra',
    tables: [
      'vehicle_documents',
      'vehicle_notes',
      'vehicle_state_history',
      'vehicles',
    ],
    why: 'Lee el vehículo con deleted_at IS NULL; los documentos, de ese vehículo; y escribe la nota del cambio de fase (vehicle_notes) sólo sobre ese mismo vehículo vivo.',
  },
  'public.notify_auctions_ending_soon': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Cron: recorre sólo vehículos con deleted_at IS NULL.',
  },
  'public.notify_stalled_logistics_vehicles': {
    kind: 'filtra',
    tables: ['vehicle_state_history', 'vehicles'],
    why: 'Cron: recorre sólo vehículos con deleted_at IS NULL.',
  },
  'public.process_ended_auctions': {
    kind: 'filtra',
    tables: ['vehicle_state_history', 'vehicles'],
    why: 'Cron: recorre sólo vehículos con deleted_at IS NULL.',
  },

  // ── Ven la papelera a propósito ───────────────────────────────────────────
  'public._user_can_access_vehicle_logistics': {
    kind: 've-la-papelera',
    tables: ['vehicles'],
    why: 'Espejo de can_access_vehicle_logistics para OTRO usuario (lo usa el aviso de tributos, por cron): responde «¿puede ver la logística de este vehículo?», no «¿está vivo?». El filtro de papelera lo pone quien la llama (notify_customs_tax_due une al vehículo vivo). H11, 20261005200000.',
  },
  'public.customs_declaration_in_full_scope': {
    kind: 'filtra',
    tables: ['customs_declaration_vehicles', 'vehicles'],
    why: 'Las políticas de editar y borrar una DUI piden ver todos sus vehículos VIVOS: uno de la papelera no cuenta (JOIN con deleted_at IS NULL). H11, 20261005200000.',
  },
  'public.logistics_contact_names': {
    kind: 'filtra',
    tables: [
      'customs_declaration_vehicles',
      'vehicle_expenses',
      'vehicle_transport',
      'vehicles',
    ],
    why: 'Sólo nombra una empresa que figura en algo visible de un vehículo VIVO (JOIN con deleted_at IS NULL en las tres ramas): no resuelve el despachante, el proveedor ni la naviera de lo que está en la papelera. H11, 20261005200000.',
  },
  'public.can_access_vehicle_logistics': {
    kind: 've-la-papelera',
    tables: ['vehicles'],
    why: 'Helper de acceso de RLS: responde «¿puede ver la logística de este vehículo?», no «¿está vivo?». El filtro de papelera va en una política RESTRICTIVE aparte (§2.2), no mezclado con el acceso (§1.2).',
  },
  'public.delete_vehicle_state': {
    kind: 've-la-papelera',
    tables: ['vehicle_state_history', 'vehicles'],
    why: 'Una fase en uso por un vehículo de la papelera no se borra: el FK lo exige igual, y restaurar necesita la fase (§8.4).',
  },
  'public.delete_document_type': {
    kind: 've-la-papelera',
    tables: ['vehicle_documents'],
    why: 'Un documento histórico, incluso si está en la papelera, bloquea el borrado del tipo: restaurarlo necesita conservar su document_type_id.',
  },
  'public.get_document_type_reference_counts': {
    kind: 've-la-papelera',
    tables: ['vehicle_documents'],
    why: 'El catálogo necesita contar las referencias ocultas por RLS para no ofrecer un borrado que la FK y delete_document_type rechazarán.',
  },

  // ── Triggers y funciones que sólo nombran la tabla ────────────────────────
  'public.log_payment_changes': {
    kind: 'no-lee-filas',
    tables: ['vehicle_payments'],
    why: 'Trigger de auditoría de su propia fila. Los pagos nunca se marcan (§2.2), así que la papelera no lo dispara.',
  },
  'public.log_vehicle_document_expiry_change': {
    kind: 'no-lee-filas',
    tables: ['vehicle_documents'],
    why: 'Trigger de auditoría de su propia fila (el vencimiento, 20261008150000): copia la fecha de antes y la de después a audit_logs y no lee otras filas. Mandar un vehículo a la papelera no escribe vehicle_documents (lo esconde la RESTRICTIVE), así que no lo dispara.',
  },
  'public.log_vehicle_changes': {
    kind: 'no-lee-filas',
    tables: ['vehicles'],
    why: 'Trigger de auditoría de su propia fila; calla un UPDATE que sólo tocó la papelera (§5, fijado en trash-triggers).',
  },
  'public.rename_document_type': {
    kind: 'no-lee-filas',
    tables: ['vehicle_documents'],
    why: 'Sólo nombra vehicle_documents en un comentario; escribe document_types.',
  },

  // ── USA: escriben o cuentan un hijo, y miran al padre (etapa 3b) ─────────
  'public.notify_customs_tax_due': {
    kind: 'filtra',
    tables: ['customs_declaration_vehicles', 'vehicles'],
    why: 'Cron, sin usuario: JOIN al vehículo vivo en el conteo y en el EXISTS. Una DUI que sólo ampara vehículos de la papelera no se notifica (medido en trash-children-probe).',
  },
  'public.notify_document_expiry': {
    kind: 'filtra',
    tables: ['vehicle_documents', 'vehicles'],
    why: 'Cron, sin usuario (paso 5 de chapería): recorre sólo vehículos con deleted_at IS NULL y documentos vivos. Un vehículo en la papelera no recibe avisos (medido en documentos-renovacion-probe).',
  },
  'public.request_vehicle_document_renewal': {
    kind: 'filtra',
    tables: ['vehicle_documents', 'vehicle_notes', 'vehicles'],
    why: 'Paso 5: rechaza (42501) un vehículo en la papelera antes de leer sus documentos o escribir la nota del bloc (medido en documentos-renovacion-probe).',
  },
  'public.vehicle_document_renewal_recipients': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Paso 5: a quién se le puede pedir la renovación; 42501 si el vehículo está en la papelera (deleted_at IS NULL en el gate).',
  },
  'public.delete_vehicle_document': {
    kind: 'filtra',
    tables: ['vehicle_documents', 'vehicles'],
    why: 'Rechaza con mensaje el documento de un vehículo en la papelera: viaja con él y vuelve exacto al restaurar (§2.2).',
  },
  'public.delete_vehicle_expense': {
    kind: 'filtra',
    tables: ['vehicle_expenses', 'vehicles'],
    why: 'Rechaza con mensaje el gasto de un vehículo en la papelera.',
  },
  'public.set_payment_refund': {
    kind: 'filtra',
    tables: ['vehicle_payments', 'vehicles'],
    why: 'Rechaza con mensaje el pago de un vehículo en la papelera, en vez de escribir la fila escondida. Su otro deleted_at es el borrado suave propio del pago.',
  },

  // ── Papelera, etapa 5: los escritores ─────────────────────────────────────
  // `public.delete_vehicle` ya NO aparece acá: se reescribió como un delegado
  // de una línea a trash_vehicles (`return public.trash_vehicles(...)`), y su
  // cuerpo ya no nombra ninguna tabla de la papelera — el regex del snapshot
  // no lo matchea, así que sale solo del catálogo de trashReaders. La lectura
  // real vive en trash_vehicles, clasificada abajo.
  'public._trash_traveling_quote_ids': {
    kind: 've-la-papelera',
    tables: ['catalog_vehicles', 'office_vehicles', 'quotes'],
    why: 'La regla de la ancla propia (§2.1) necesita ver, a propósito, tanto las raíces candidatas (todavía vivas) como cualquier otra raíz ya en la papelera de un lote anterior, para saber si a la cotización le queda algún ancla viva.',
  },
  'public._trash_preview': {
    kind: 've-la-papelera',
    tables: [
      'catalog_vehicles',
      'customs_declaration_vehicles',
      'office_vehicles',
      'quote_invoices',
      'quotes',
      'vehicle_payments',
      'vehicle_reservations',
      'vehicle_transport',
      'vehicles',
    ],
    why: 'Es el cálculo de bloqueos/advertencias/cotizaciones de §7: tiene que poder mirar exactamente las filas que la papelera va a esconder para decidir si se puede, no filtrarlas. «En un embarque» es, desde 20261005190000, tener referencia en vehicle_transport y estar en curso (ya no lee shipment_vehicles, congelada).',
  },
  'public.trash_vehicles': {
    kind: 've-la-papelera',
    tables: ['catalog_vehicles', 'office_vehicles', 'quotes', 'vehicles'],
    why: 'Es la papelera: marca las cuatro raíces y las cotizaciones que viajan con ellas.',
  },
  'public.trash_restore_preview': {
    kind: 've-la-papelera',
    tables: [
      'catalog_vehicles',
      'office_vehicles',
      'quotes',
      'vehicle_documents',
      'vehicle_payments',
      'vehicles',
    ],
    why: 'Tiene que leer las filas marcadas del lote (trash_batch_id) para calcular conflictos de identidad al restaurar (§8) y, desde 20261031120000, qué vuelve con cada raíz USA: cuenta documentos y pagos vivos (borrado suave propio) de una raíz que está en la papelera, sin devolver filas ni montos.',
  },
  'public.vehicle_trash_lookup': {
    kind: 've-la-papelera',
    tables: ['vehicles'],
    why: 'P4: ¿el lote pegado en el cotizador USA está en la papelera? Busca SÓLO entre las filas de la papelera (deleted_at IS NOT NULL), que la RLS esconde a todos. A quien no puede restaurarlo (la puerta de trash_restore) le devuelve sólo que existe, todo lo demás NULL (sonda vehicle-trash-lookup-probe).',
  },
  'public.trash_restore': {
    kind: 've-la-papelera',
    tables: ['catalog_vehicles', 'office_vehicles', 'quotes', 'vehicles'],
    why: 'El restaurador: desmarca las filas del lote. Ve la papelera por definición.',
  },
  // ── Papelera, etapa 7: la purga ───────────────────────────────────────────
  // `trash_purge_due` y `trash_purge_batch` NO aparecen acá: sus cuerpos no
  // nombran ninguna tabla de la papelera (leen `trash_batches`, que no es una
  // raíz, y delegan el resto en `_trash_purge_one`). El regex del snapshot no
  // los matchea y salen solos del catálogo de trashReaders.
  'public._trash_purge_one': {
    kind: 've-la-papelera',
    tables: [
      'catalog_vehicle_files',
      'catalog_vehicle_images',
      'catalog_vehicles',
      'customs_declaration_vehicles',
      'office_vehicle_images',
      'office_vehicles',
      'quote_attachments',
      'quote_invoices',
      'quotes',
      'shipment_vehicles',
      'vehicle_bodywork',
      'vehicle_documents',
      'vehicle_expenses',
      'vehicle_follow_ups',
      'vehicle_interests',
      'vehicle_notes',
      'vehicle_payments',
      'vehicle_reservations',
      'vehicle_state_history',
      'vehicles',
    ],
    why: 'Es la purga: selecciona las filas del lote por trash_batch_id (nunca por deleted_at, §6.2), encola sus objetos de storage, cuenta sus hijas para la auditoría (desde 20261008210000 también vehicle_notes y vehicle_bodywork, sólo count(*) por vehículo) y las borra. Ve la papelera por definición — es lo único que la vacía.',
  },
  'public.storage_object_refcount': {
    kind: 've-la-papelera',
    tables: [
      'catalog_vehicle_files',
      'catalog_vehicle_images',
      'office_vehicle_images',
      'quote_attachments',
      'quote_invoices',
      'vehicle_documents',
      'vehicle_expenses',
    ],
    why: 'El refcount TIENE que contar las filas de un vehículo en la papelera (§4): si las filtrara, contaría 0 para una foto compartida y la fase B la borraría, dejando rota la ficha que se restaura. Por eso es DEFINER y por eso las SELECT de las dos tablas de imágenes siguen en USING (true) (Red 3).',
  },
  'public.quotes_reject_trashed_anchor': {
    kind: 'filtra',
    tables: ['catalog_vehicles', 'office_vehicles', 'vehicles'],
    why: 'Trigger BEFORE INSERT/UPDATE de quotes (§11 etapa 5): rechaza anclar una cotización nueva a un vehículo/modelo/unidad con deleted_at IS NOT NULL — el lado de los escritores del hallazgo de la 3a (un link viejo ?catalog_vehicle_id= todavía podía crear una cotización).',
  },

  // ── Unidades China (C2 de docs/flujos-por-origen.md §2.2, §2.5) ──────────
  // Las cuatro leen `quotes` siendo DEFINER (create_china_units_from_quote, además,
  // `catalog_vehicles`): la RLS de la papelera no las toca, así que cada una decide qué hacer con
  // una fila en la papelera. Las unidades mismas no son raíz ni hija de la papelera (§2.5).
  'public.set_china_quote_units': {
    kind: 'filtra',
    tables: ['quotes'],
    why: 'Rechaza anotar la cantidad de una cotización en la papelera (23514): una venta escondida no se toca. Toma la cotización con FOR UPDATE, el mismo candado que la cota de las altas.',
  },
  'public.create_china_units_from_quote': {
    kind: 'filtra',
    tables: ['catalog_vehicles', 'quotes'],
    why: 'Rechaza crear unidades de una cotización en la papelera y de un modelo del catálogo en la papelera (23514): las unidades de una venta escondida no nacen.',
  },
  'public.enforce_china_unit_quote_cap': {
    kind: 'filtra',
    tables: ['quotes'],
    why: 'BEFORE INSERT de china_units: toma la cotización con FOR UPDATE para serializar las altas y rechaza el alta sobre una cotización en la papelera, también para quien escribe la tabla directo (service_role).',
  },
  'public.enforce_quote_units_floor': {
    kind: 've-la-papelera',
    tables: ['quotes'],
    why: 'Tiene que ver la cotización AUNQUE esté en la papelera: el piso protege las unidades creadas de una cotización viva o escondida, y sólo se aparta cuando la cotización ya no existe —la purga se lleva la fila por CASCADE—. Filtrar deleted_at dejaría bajar N en una cotización de la papelera. §2.2 las ponía a las cuatro en `filtra`; ésta no puede.',
  },

  // ── La pareja 20/40 de Compra dealer USA (docs/dealer-pareja.md §1.1) ─────────
  'public.quotes_check_dealer_pair': {
    kind: 've-la-papelera',
    tables: ['quotes'],
    why: 'Trigger diferido al commit que cuenta las filas de la pareja (0 o 2) y compara sus columnas compartidas: tiene que ver también las que estén en la papelera (deleted_at y trash_batch_id son compartidas), y no puede depender de la política de lectura de quotes —por eso es DEFINER—. Una dealer no tiene ancla y hoy nunca viaja, pero la pareja tampoco se podría partir si un día viajara.',
  },

  // ── Papelera, etapa 8: candidatos de borrado por lotes ────────────────────
  'public.trash_bulk_candidates': {
    kind: 've-la-papelera',
    tables: [
      'catalog_vehicles',
      'customs_declaration_vehicles',
      'office_vehicles',
      'quotes',
      'vehicle_documents',
      'vehicle_expenses',
      'vehicle_follow_ups',
      'vehicle_interests',
      'vehicle_payments',
      'vehicle_reservations',
      'vehicle_state_history',
      'vehicle_transport',
      'vehicles',
    ],
    why: 'Los criterios de §9 necesitan ver las raíces VIVAS (no las esconde ningún filtro: son justamente lo que se evalúa para proponerlas) y llama a _trash_preview sobre lo que matcheó para descartar cualquier bloqueo o advertencia de §7, sin opción de forzarlo.',
  },
  // ── H2 (docs/auditoria-coherencia.md): lo que la fase de un vehículo pide no se vacía ─────────────
  'public._vehicle_phase_kept': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Un vehículo en la papelera (o borrado) no tiene fase que mantener: devuelve NULL y el trigger no compara nada. Es lo que deja que la papelera le corte el cliente y la purga le borre el transporte sin que la regla se oponga.',
  },
  'public._vehicle_phase_keep_check': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Sólo lee el nombre y el lote para el mensaje, de un vehículo que _vehicle_phase_kept ya dio por vivo, y vuelve a filtrar deleted_at.',
  },
  'public.vehicle_out_of_rule': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'H3: los vehículos fuera de regla que quien mira puede ver. Sólo devuelve y evalúa vehículos fuera de la papelera (v.deleted_at is null): uno en la papelera no tiene fase que mantener y no se nombra.',
  },
  'public.vehicle_out_of_rule_expired_docs': {
    kind: 'filtra',
    tables: ['vehicle_documents', 'vehicles'],
    why: '20261008170000: cuáles de los documentos fuera de regla de un vehículo vencieron. Sólo evalúa un vehículo fuera de la papelera (v.deleted_at is null) y documentos vivos: uno en la papelera devuelve vacío (medido en fuera-de-regla-vencidos-probe).',
  },
  'public.vehicle_requirement_impact': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'H3: cuenta cuántos vehículos quedarían fuera de regla. Sólo cuenta vehículos fuera de la papelera (v.deleted_at is null): la DEFINER no confía en que la RLS esconda uno borrado.',
  },
  // ── H9 (docs/auditoria-coherencia.md): en qué fases se puede asignar un contenedor ───────────────
  'public.vehicle_container_window': {
    kind: 'filtra',
    tables: ['vehicle_transport', 'vehicles'],
    why: 'Sólo lee el nombre, el lote y la fase de un vehículo VIVO (v.deleted_at is null) para decidir y nombrar el rechazo: uno en la papelera no tiene fase que gobierne, no se rechaza ni se nombra. Del transporte sólo pregunta si la fila ya existe (un upsert dispara el BEFORE INSERT), y no devuelve nada de ella.',
  },
  'public.set_vehicle_shipment_transport': {
    kind: 'filtra',
    tables: ['vehicle_transport', 'vehicles'],
    why: 'El transporte de un embarque (paso de Embarques, H5/H7): sólo bloquea, cuenta, nombra y escribe vehículos VIVOS (v.deleted_at is null en las cuatro lecturas del grupo). Uno en la papelera no es del embarque: no se escribe, no traba la edición por H9 ni cuenta para el PT409. Devuelve sólo cuántos escribió.',
  },
  'public._part_project_container': {
    kind: 'filtra',
    tables: ['vehicle_transport', 'vehicles'],
    why: 'Es el JOIN de la vista part_item_transport: el transporte de un vehículo en la papelera (v.deleted_at is not null) no cuenta, igual que en la vista. Sólo devuelve el número de contenedor al trigger, nunca a la API.',
  },
  // ── H8 (docs/auditoria-coherencia.md): la declaración atada a las fases ───────────────────────────
  'public._customs_keep_check': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Permanencia de las claves de aduana: sólo vuelve a evaluar y nombra vehículos VIVOS (v.deleted_at is null en el JOIN) que siguen en la misma fase. Uno que se fue a la papelera en la misma transacción no tiene fase que mantener y no se nombra.',
  },
  'public.customs_declaration_delete_window': {
    kind: 'filtra',
    tables: ['customs_declaration_vehicles', 'vehicles'],
    why: 'Borrar una declaración: sólo mira la fase de sus vehículos activos y VIVOS (v.deleted_at is null) para decidir y nombrar el rechazo. Uno en la papelera no tiene fase que gobierne.',
  },
  // ── H10 (docs/auditoria-coherencia.md): una espera que se apaga desde el otro flujo ──────────────
  'public._parts_wait_lift_rows': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Las esperas que cerrar un proyecto o pasar un repuesto a stock dejaría sin frenar: sólo mira y nombra vehículos VIVOS (v.deleted_at is null en el JOIN con el proyecto). Uno en la papelera no tiene espera que levantar (no aplica) y no se nombra.',
  },
  'public._log_parts_wait_lift': {
    kind: 'no-lee-filas',
    tables: ['vehicles'],
    why: 'Sólo escribe la fila de bitácora que le arma _parts_wait_lift_rows (que filtra la papelera); `vehicles` aparece como el texto de target_table, no como una tabla que lea.',
  },
  'public._vehicle_trash_wait_lift_rows': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'Cuenta los repuestos que dejarían de esperar a un vehículo si va a la papelera: sólo para un vehículo VIVO (v.deleted_at is null en el JOIN). Uno que ya está en la papelera no devuelve nada.',
  },
  'public.trg_vehicles_trash_wait_lift': {
    kind: 'no-lee-filas',
    tables: ['vehicles'],
    why: 'Trigger BEFORE UPDATE OF deleted_at sobre su propia fila: sólo reacciona al paso NULL → valor (mandar a la papelera) y escribe la bitácora; `vehicles` aparece como el texto de target_table. No lee otras filas.',
  },
  'public.vehicle_trash_wait_preview': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'La confirmación de la papelera: sólo vehículos de la lista que estén VIVOS (v.deleted_at is null). Uno que ya está en la papelera no devuelve nada. Devuelve sólo fases y cantidades, nunca descripciones de repuestos.',
  },
  'public.vehicle_wait_status': {
    kind: 'filtra',
    tables: ['vehicles'],
    why: 'El panel de esperas de la ficha de un vehículo: sólo vehículos VIVOS (v.deleted_at is null) y con el gate de can_access_vehicle_logistics. Uno en la papelera no tiene ficha operativa ni espera que mostrar. Devuelve sólo números, fases y nombres de personas.',
  },
}
