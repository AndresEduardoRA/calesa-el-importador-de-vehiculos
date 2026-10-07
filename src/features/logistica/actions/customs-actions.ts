'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  CUSTOMS_TAX_RECEIPT_PURPOSE,
  CUSTOMS_TAXES_PURPOSE,
} from '@/features/configuracion/lib/catalog-purpose'
import {
  buildBulkTransitionPreview,
  concurrencyConflict,
  OUT_OF_SCOPE_ERROR,
  readLiveVehicleStates,
  readVehiclesInScope,
} from '../queries/bulk-transition'
import type {
  ActionResult,
  BulkTransitionApplyInput,
  BulkTransitionPreviewRow,
  BulkTransitionResultRow,
  BulkTransitionVehicleInput,
} from '../types'

/**
 * La lista **y** la página de la declaración. Desde G8 el detalle es una ruta
 * propia (`/logistica/declaraciones/<id>`), así que revalidar solo la lista
 * deja la página que el usuario está mirando con datos viejos. Espejo de lo
 * el que tenía el embarque antes de ser una vista sobre el transporte.
 *
 * Sin id —`removeVehicleFromCustomsDeclaration` solo recibe el de la fila
 * puente— se revalida el segmento entero con `'layout'`, que alcanza también
 * al detalle.
 */
function revalidateCustoms(declarationId: string | null): void {
  if (declarationId == null) {
    revalidatePath('/logistica/declaraciones', 'layout')
    return
  }
  revalidatePath('/logistica/declaraciones')
  revalidatePath(`/logistica/declaraciones/${declarationId}`)
}

/**
 * Las fichas del vehículo que muestran su declaración: `/logistica/vehiculo/<id>` (la que la
 * gestiona) y `/vehiculos/usa/<id>` (su referencia de sólo lectura). Con el id de UN vehículo se
 * revalidan sus dos páginas; sin id —editar la DUI cambia a todos sus vehículos y la action no los
 * conoce— se revalidan todas las instancias de la ruta dinámica.
 */
function revalidateVehiclePages(vehicleId: string | null): void {
  if (vehicleId == null) {
    revalidatePath('/logistica/vehiculo/[id]', 'page')
    revalidatePath('/vehiculos/usa/[id]', 'page')
    return
  }
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
}

// Duplicados deliberadamente de vehiculos/actions/*.ts:
// un archivo 'use server' solo puede exportar funciones async, así que estos
// helpers de parseo no se pueden compartir importándolos desde ahí.
function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

interface CustomsDeclarationFields {
  dui_number: string | null
  aforo_channel: string | null
  accepted_at: string | null
  tax_due_date: string | null
  broker_company_id: string | null
  customs_warehouse: string | null
  notes: string | null
}

const VALID_AFORO_CHANNELS = new Set(['green', 'yellow', 'red'])

function parseCustomsDeclarationFields(
  formData: FormData,
): CustomsDeclarationFields | { error: string } {
  const aforo = s(formData.get('aforo_channel'))
  if (aforo && !VALID_AFORO_CHANNELS.has(aforo)) {
    return { error: 'Canal de aforo inválido.' }
  }
  return {
    dui_number: s(formData.get('dui_number')),
    aforo_channel: aforo,
    accepted_at: s(formData.get('accepted_at')),
    tax_due_date: s(formData.get('tax_due_date')),
    broker_company_id: s(formData.get('broker_company_id')),
    customs_warehouse: s(formData.get('customs_warehouse')),
    notes: s(formData.get('notes')),
  }
}

export async function createCustomsDeclaration(
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseCustomsDeclarationFields(formData)
  if ('error' in parsed) {
    return parsed
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase
    .from('customs_declarations')
    .insert({ ...parsed, created_by: user.id })
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una declaración con ese número de DUI.' }
    }
    return { error: error.message }
  }
  revalidateCustoms(null)
  return { ok: true }
}

/**
 * Crea una declaración que ya incluye al vehículo, todo o nada: la RPC inserta la declaración y su
 * vínculo en una transacción, así que un rechazo (el vehículo ya está en otra DUI activa, su fase no
 * deja armar la declaración —23514—, el número ya existe) no deja una declaración vacía huérfana.
 * La RPC ya trae el mensaje legible en cada caso: se muestra tal cual.
 */
export async function createCustomsDeclarationWithVehicle(
  vehicleId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseCustomsDeclarationFields(formData)
  if ('error' in parsed) {
    return parsed
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase.rpc(
    'create_customs_declaration_with_vehicle',
    {
      p_vehicle_id: vehicleId,
      ...(parsed.dui_number ? { p_dui_number: parsed.dui_number } : {}),
      ...(parsed.aforo_channel
        ? { p_aforo_channel: parsed.aforo_channel }
        : {}),
      ...(parsed.accepted_at ? { p_accepted_at: parsed.accepted_at } : {}),
      ...(parsed.tax_due_date ? { p_tax_due_date: parsed.tax_due_date } : {}),
      ...(parsed.broker_company_id
        ? { p_broker_company_id: parsed.broker_company_id }
        : {}),
      ...(parsed.customs_warehouse
        ? { p_customs_warehouse: parsed.customs_warehouse }
        : {}),
      ...(parsed.notes ? { p_notes: parsed.notes } : {}),
    },
  )
  if (error) {
    return { error: error.message }
  }
  revalidateCustoms(null)
  revalidateVehiclePages(vehicleId)
  return { ok: true }
}

export async function updateCustomsDeclaration(
  declarationId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseCustomsDeclarationFields(formData)
  if ('error' in parsed) {
    return parsed
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { data, error } = await supabase
    .from('customs_declarations')
    .update({ ...parsed, updated_by: user.id })
    .eq('id', declarationId)
    .select('id')
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una declaración con ese número de DUI.' }
    }
    return { error: error.message }
  }
  // La política de editar pide ver TODOS los vehículos de la DUI: sin eso el UPDATE no falla, no toca
  // ninguna fila, y decir «actualizada» sería mentira.
  if (!data || data.length === 0) {
    return {
      error:
        'No se guardó el cambio: la declaración ya no existe o ampara vehículos que no están a tu alcance.',
    }
  }
  revalidateCustoms(declarationId)
  // Los datos son de la DUI y la ven todos sus vehículos.
  revalidateVehiclePages(null)
  return { ok: true }
}

/**
 * Borra definitivamente una o varias declaraciones. El `ON DELETE CASCADE`
 * de `customs_declaration_vehicles` libera sus vehículos y elimina tanto las
 * relaciones activas como su historial dentro de esa declaración.
 *
 * Los gastos y documentos ya registrados siguen perteneciendo al vehículo y
 * se conservan como evidencia contable/documental.
 */
export async function deleteCustomsDeclarations(
  declarationIds: string[],
): Promise<ActionResult & { deletedCount?: number }> {
  const ids = [...new Set(declarationIds.filter(Boolean))]
  if (ids.length === 0) {
    return { error: 'Elegí al menos una declaración para eliminar.' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('customs_declarations')
    .delete()
    .in('id', ids)
    .select('id')
  if (error) {
    return { error: error.message }
  }

  const deletedCount = data?.length ?? 0
  if (deletedCount === 0) {
    return {
      error:
        'No se encontró ninguna declaración para eliminar o ya no tenés acceso.',
    }
  }

  revalidatePath('/logistica', 'layout')
  revalidatePath('/vehiculos', 'layout')
  revalidatePath('/contactos', 'layout')
  revalidatePath('/')
  return { ok: true, deletedCount }
}

/**
 * Asigna un vehículo a la declaración. Restringido a declaraciones sin
 * `aforo_channel` asignado todavía: una vez que la Aduana asignó canal, la
 * DUI ya quedó presentada con una composición de vehículos específica —
 * cambiarla después es un trámite de rectificación ante la Aduana, no una
 * edición dentro de la app. Mismo criterio de fondo que
 * `addVehicleToShipment` (atado a un hito real del proceso, no a un campo
 * arbitrario), pero la declaración no tiene columna `status`: el hito
 * disponible es el aforo.
 */
export async function addVehicleToCustomsDeclaration(
  declarationId: string,
  vehicleId: string,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data: declaration } = await supabase
    .from('customs_declarations')
    .select('aforo_channel')
    .eq('id', declarationId)
    .maybeSingle()
  if (declaration?.aforo_channel != null) {
    return {
      error:
        'La declaración ya tiene canal de aforo asignado: no se pueden agregar más vehículos.',
    }
  }

  const { error } = await supabase.from('customs_declaration_vehicles').insert({
    declaration_id: declarationId,
    vehicle_id: vehicleId,
    added_by: user.id,
  })
  if (error) {
    // customs_declaration_vehicles_active_vehicle_uq: índice único parcial
    // que impide un vehículo activo en dos declaraciones a la vez.
    if (error.code === '23505') {
      return { error: 'Ese vehículo ya está en otra declaración activa.' }
    }
    return { error: error.message }
  }
  revalidateCustoms(declarationId)
  revalidateVehiclePages(vehicleId)
  return { ok: true }
}

/**
 * Quita un vehículo de la declaración (soft-removal). Misma regla que
 * agregar: solo mientras no tenga canal de aforo asignado.
 */
export async function removeVehicleFromCustomsDeclaration(
  declarationVehicleId: string,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data: row } = await supabase
    .from('customs_declaration_vehicles')
    .select(
      'declaration_id, vehicle_id, declaration:customs_declarations(aforo_channel)',
    )
    .eq('id', declarationVehicleId)
    .maybeSingle()
  if (!row) {
    return { error: 'No encontrado' }
  }
  const declaration = Array.isArray(row.declaration)
    ? row.declaration[0]
    : row.declaration
  if (declaration?.aforo_channel != null) {
    return {
      error:
        'La declaración ya tiene canal de aforo asignado: no se puede quitar un vehículo de acá.',
    }
  }

  const { error } = await supabase
    .from('customs_declaration_vehicles')
    .update({ removed_at: new Date().toISOString() })
    .eq('id', declarationVehicleId)
  if (error) {
    return { error: error.message }
  }
  revalidateCustoms(null)
  revalidateVehiclePages(row.vehicle_id)
  return { ok: true }
}

interface AllocationRow {
  vehicleId: string
  amount: number
}

interface AllocationFields {
  expenseCategoryId: string
  contactCompanyId: string
  currency: 'usd' | 'bob'
  exchangeRateApplied: number | null
  expenseDate: string
  /** Monto total ingresado en el modal — se revalida server-side que la suma
   *  de `rows` coincida, además del chequeo ya hecho en el cliente. */
  targetTotal: number
}

/**
 * Carga un gasto de nacionalización (tributos, honorarios del despachante o
 * almacenaje en recinto) distribuido entre los vehículos activos de la
 * declaración: una fila de `vehicle_expenses` por vehículo, monto
 * INDIVIDUAL por vehículo (sin default de reparto equitativo — a diferencia
 * de `prorateShipmentGroupFreight`, acá no hay un reparto "justo" por defecto: GA,
 * IVA e ICE se calculan por vehículo según su CIF, cilindrada y antigüedad,
 * no en partes iguales; ver README). La nota deja explícito que vino de esta
 * pantalla, para que se entienda el origen al mirar la ficha del vehículo.
 */
export async function allocateCustomsExpense(
  declarationId: string,
  declarationDuiNumber: string | null,
  fields: AllocationFields,
  rows: AllocationRow[],
): Promise<ActionResult> {
  const invalid = validateAllocation(fields, rows)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const error = await insertAllocatedExpenses(
    supabase,
    user.id,
    declarationId,
    declarationDuiNumber,
    fields,
    rows,
    null,
  )
  if (error) {
    return { error }
  }
  revalidateCustoms(declarationId)
  return { ok: true }
}

/**
 * **Registrar pago de tributos**. El pago
 * de una DUI no tiene columna propia y no la va a tener: se escribe donde ya
 * vive cada uno de sus tres datos.
 *
 * | Dato        | Dónde va                                                     |
 * | ----------- | ------------------------------------------------------------ |
 * | Monto       | `vehicle_expenses.amount`, categoría «Tributos aduaneros»     |
 * | Fecha       | `vehicle_expenses.expense_date`                               |
 * | Comprobante | `vehicle_documents` del tipo «Comprobante de pago de tributos aduaneros», que ya es requisito **esperado** de la fase 023 |
 *
 * Y el `Pagado el <fecha>` de la tabla se DERIVA de eso en
 * `logistics_customs_tax_status()`. Nada de esto necesita una migración de
 * esquema, que es justo lo que la investigación previa concluyó.
 *
 * **El orden de escritura y su rollback.** El objeto ya está en el bucket
 * cuando esta action corre (`uploadCustomsTaxReceipt` lo sube desde el
 * browser: el `bodySizeLimit` de las server actions es 2 MB). Acá se insertan
 * primero los documentos y después los gastos, y si los gastos fallan se
 * borran los documentos recién creados y se devuelve `receiptStoragePath`
 * para que el cliente saque el objeto. No hay transacción entre las dos
 * tablas, así que la única garantía posible es esta: no dejar el comprobante
 * cargado sin la plata que respalda.
 *
 * **Un comprobante, N filas.** Es el mismo contrato de `uploadCommonDocument`:
 * un objeto de Storage compartido por una fila de `vehicle_documents` por
 * vehículo. Es seguro porque el borrado de documentos es suave y no toca
 * Storage.
 *
 * **El comprobante es opcional.** Sin él el pago se registra igual y la DUI
 * cuenta como pagada —lo que mueve el plazo es la plata—, y la falta se
 * muestra en la columna («Falta el comprobante en N de M»). Al revés no: un
 * comprobante sin monto no paga nada, y por eso no hay forma de registrar
 * solo el archivo desde acá.
 */
export async function registerCustomsTaxPayment(
  declarationId: string,
  declarationDuiNumber: string | null,
  fields: AllocationFields,
  rows: AllocationRow[],
  receiptStoragePath: string | null,
  receiptFile: { name: string; mimeType: string | null; size: number } | null,
): Promise<ActionResult & { orphanPath?: string }> {
  const invalid = validateAllocation(fields, rows)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  // H13: qué categoría es «tributos» y con qué tipo se archiva el comprobante
  // lo dice la marca «Se usa como» de cada catálogo, no un id fijo.
  const [{ data: taxCategory }, { data: receiptType }] = await Promise.all([
    supabase
      .from('expense_categories')
      .select('id')
      .eq('purpose_key', CUSTOMS_TAXES_PURPOSE)
      .maybeSingle(),
    supabase
      .from('document_types')
      .select('id')
      .eq('purpose_key', CUSTOMS_TAX_RECEIPT_PURPOSE)
      .maybeSingle(),
  ])
  if (taxCategory == null) {
    return {
      error:
        'Ninguna categoría de gasto se usa como Tributos aduaneros. Marcala en Configuración → Flujos → Categorías de gasto.',
    }
  }
  if (fields.expenseCategoryId !== taxCategory.id) {
    return { error: 'Esta acción registra solo tributos aduaneros.' }
  }

  let documentIds: string[] = []
  // Sin tipo marcado como comprobante el pago se registra igual: el archivo
  // queda en cada gasto (`receipt_storage_path`), sin la copia documental.
  if (receiptStoragePath != null && receiptType != null) {
    const { data, error } = await supabase
      .from('vehicle_documents')
      .insert(
        rows.map((r) => ({
          vehicle_id: r.vehicleId,
          document_type_id: receiptType.id,
          status: 'uploaded' as const,
          storage_path: receiptStoragePath,
          filename: receiptFile?.name ?? null,
          mime_type: receiptFile?.mimeType ?? null,
          size_bytes: receiptFile?.size ?? null,
          uploaded_by: user.id,
        })),
      )
      .select('id')
    if (error) {
      // El tipo marcado como comprobante pudo borrarse entre la lectura y el
      // INSERT (el catálogo permite borrar tipos huérfanos). El archivo
      // sigue teniendo un vínculo canónico y visible en cada gasto mediante
      // `vehicle_expenses.receipt_storage_path`, así que esta FK concreta no
      // debe impedir registrar el pago. El INSERT es atómico: ante 23503 no se
      // creó ninguna de las N copias documentales.
      const missingReceiptType =
        error.code === '23503' &&
        error.message.includes('vehicle_documents_document_type_id_fkey')
      if (!missingReceiptType) {
        return { error: error.message, orphanPath: receiptStoragePath }
      }
    } else {
      documentIds = (data ?? []).map((d) => d.id)
    }
  }

  const expenseError = await insertAllocatedExpenses(
    supabase,
    user.id,
    declarationId,
    declarationDuiNumber,
    fields,
    rows,
    receiptStoragePath,
  )
  if (expenseError) {
    // Rollback: el comprobante ya no respalda ningún gasto. Se borra DURO y no
    // suave porque estas filas nacieron hace un instante y nadie las vio.
    if (documentIds.length > 0) {
      await supabase.from('vehicle_documents').delete().in('id', documentIds)
    }
    return {
      error: expenseError,
      ...(receiptStoragePath != null ? { orphanPath: receiptStoragePath } : {}),
    }
  }

  revalidateCustoms(declarationId)
  return { ok: true }
}

/** Las validaciones comunes a las dos imputaciones. `null` = todo bien. */
function validateAllocation(
  fields: AllocationFields,
  rows: AllocationRow[],
): string | null {
  const { expenseCategoryId, contactCompanyId, currency, exchangeRateApplied } =
    fields
  if (!expenseCategoryId) {
    return 'La categoría es obligatoria'
  }
  if (!contactCompanyId) {
    return 'El proveedor es obligatorio'
  }
  if (
    currency === 'bob' &&
    (exchangeRateApplied == null || exchangeRateApplied <= 0)
  ) {
    return 'El tipo de cambio aplicado es obligatorio en gastos en BOB'
  }
  if (rows.length === 0) {
    return 'La declaración no tiene vehículos activos.'
  }
  if (rows.some((r) => !(r.amount > 0))) {
    return 'Cada vehículo debe tener un monto mayor a cero.'
  }
  const total = rows.reduce((a, r) => a + r.amount, 0)
  if (Math.abs(total - fields.targetTotal) > 0.01) {
    return 'La suma de los montos no coincide con el total.'
  }
  return null
}

/** El insert de gastos, uno por vehículo. Devuelve el mensaje de error o
 *  `null`. La nota deja explícito el origen, para que se entienda al mirar la
 *  ficha del vehículo. */
async function insertAllocatedExpenses(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  declarationId: string,
  declarationDuiNumber: string | null,
  fields: AllocationFields,
  rows: AllocationRow[],
  receiptStoragePath: string | null,
): Promise<string | null> {
  const { currency, exchangeRateApplied } = fields
  const expenseDate =
    fields.expenseDate || new Date().toISOString().slice(0, 10)
  const total = rows.reduce((a, r) => a + r.amount, 0)
  const note = `Nacionalización: declaración ${declarationDuiNumber ?? declarationId} (total ${currency.toUpperCase()} ${total.toFixed(2)} entre ${rows.length} vehículo(s)).`

  const { error } = await supabase.from('vehicle_expenses').insert(
    rows.map((r) => ({
      vehicle_id: r.vehicleId,
      expense_category_id: fields.expenseCategoryId,
      kind: 'external' as const,
      contact_company_id: fields.contactCompanyId,
      currency,
      amount: r.amount,
      exchange_rate_applied: currency === 'bob' ? exchangeRateApplied : null,
      expense_date: expenseDate,
      // El vínculo gasto↔comprobante es una columna y no una inferencia. Es la
      // diferencia con el flete de embarques, que se reconoce por el prefijo
      // de la nota porque no tiene dónde guardarlo.
      ...(receiptStoragePath != null
        ? { receipt_storage_path: receiptStoragePath }
        : {}),
      notes: note,
      created_by: userId,
    })),
  )
  return error?.message ?? null
}

/**
 * Previsualiza un cambio de estado en lote SIN ejecutar nada, para los
 * vehículos de la declaración. El cuerpo vive en
 * `queries/bulk-transition#buildBulkTransitionPreview`, compartido con
 * embarques.
 *
 * Antes de G8 esto era una copia de `previewShipmentTransition` que se quedó
 * atrás: G7 le agregó a la de embarques la relectura de la fase actual y esta
 * siguió tomando `fromStateId` del insumo del cliente, con el mismo nombre y
 * el mismo comentario en los dos lados. Compartir el cuerpo es lo que impide
 * que vuelva a pasar.
 */
export async function previewCustomsTransition(
  vehicles: BulkTransitionVehicleInput[],
  toStateId: string,
): Promise<BulkTransitionPreviewRow[]> {
  const supabase = await createClient()
  return buildBulkTransitionPreview(supabase, vehicles, toStateId)
}

/**
 * Ejecuta el cambio de estado SOLO para los vehículos que el usuario decidió
 * avanzar (ya filtrados fuera de esta función, tras ver el preview). Una nota
 * para todo el lote, no una por vehículo.
 *
 * **La guarda de concurrencia** vive en `queries/bulk-transition`
 * (`concurrencyConflict`), la misma que usa el lote del embarque (`shipment-group-actions`) — no una
 * segunda. Hasta G8 esta action recibía `fromStateId` y ni lo miraba, así que
 * dos pestañas sobre el mismo vehículo podían moverlo hacia atrás en silencio
 * cuando la arista inversa existe en el grafo.
 */
export async function applyCustomsTransition(
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
): Promise<BulkTransitionResultRow[]> {
  const supabase = await createClient()
  const results: BulkTransitionResultRow[] = []
  if (vehicles.length === 0) {
    return results
  }

  const [liveById, inScope] = await Promise.all([
    readLiveVehicleStates(
      supabase,
      vehicles.map((v) => v.id),
    ),
    readVehiclesInScope(
      supabase,
      vehicles.map((v) => v.id),
    ),
  ])

  for (const v of vehicles) {
    if (!inScope.has(v.id)) {
      results.push({
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        ok: false,
        error: OUT_OF_SCOPE_ERROR,
      })
      continue
    }
    const conflict = concurrencyConflict(liveById.get(v.id), v.fromStateId)
    if (conflict) {
      results.push({
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        ok: false,
        error: conflict,
      })
      continue
    }
    const { error } = await supabase.rpc('change_vehicle_state', {
      p_vehicle_id: v.id,
      p_to_state_id: toStateId,
      ...(note != null ? { p_note: note } : {}),
    })
    results.push({
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      ok: !error,
      error: error?.message ?? null,
    })
  }
  revalidatePath('/logistica')
  // 'layout' alcanza también a `/logistica/declaraciones/<id>`: esta action no
  // recibe el id de la declaración (su firma la comparte con embarques).
  revalidatePath('/logistica/declaraciones', 'layout')
  return results
}
