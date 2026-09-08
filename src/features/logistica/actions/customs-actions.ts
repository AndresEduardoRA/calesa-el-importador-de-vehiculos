'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { computeTransitionBlock } from '../lib/state-transition'
import type {
  ActionResult,
  BulkTransitionApplyInput,
  BulkTransitionPreviewRow,
  BulkTransitionResultRow,
  BulkTransitionVehicleInput,
} from '../types'

// Duplicados deliberadamente de shipments-actions.ts / vehiculos/actions/*.ts:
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
  revalidatePath('/logistica/declaraciones')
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
  const { error } = await supabase
    .from('customs_declarations')
    .update({ ...parsed, updated_by: user.id })
    .eq('id', declarationId)
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una declaración con ese número de DUI.' }
    }
    return { error: error.message }
  }
  revalidatePath('/logistica/declaraciones')
  return { ok: true }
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
  revalidatePath('/logistica/declaraciones')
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
    .select('declaration_id, declaration:customs_declarations(aforo_channel)')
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
  revalidatePath('/logistica/declaraciones')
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
 * de `prorateShipmentFreight`, acá no hay un reparto "justo" por defecto: GA,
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
  const { expenseCategoryId, contactCompanyId, currency, exchangeRateApplied } =
    fields
  if (!expenseCategoryId) {
    return { error: 'La categoría es obligatoria' }
  }
  if (!contactCompanyId) {
    return { error: 'El proveedor es obligatorio' }
  }
  if (
    currency === 'bob' &&
    (exchangeRateApplied == null || exchangeRateApplied <= 0)
  ) {
    return {
      error: 'El tipo de cambio aplicado es obligatorio en gastos en BOB',
    }
  }
  const expenseDate =
    fields.expenseDate || new Date().toISOString().slice(0, 10)

  if (rows.length === 0) {
    return { error: 'La declaración no tiene vehículos activos.' }
  }
  const total = rows.reduce((a, r) => a + r.amount, 0)
  if (rows.some((r) => !(r.amount > 0))) {
    return { error: 'Cada vehículo debe tener un monto mayor a cero.' }
  }
  if (Math.abs(total - fields.targetTotal) > 0.01) {
    return { error: 'La suma de los montos no coincide con el total.' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const note = `Nacionalización: declaración ${declarationDuiNumber ?? declarationId} (total ${currency.toUpperCase()} ${total.toFixed(2)} entre ${rows.length} vehículo(s)).`

  const { error } = await supabase.from('vehicle_expenses').insert(
    rows.map((r) => ({
      vehicle_id: r.vehicleId,
      expense_category_id: expenseCategoryId,
      kind: 'external' as const,
      contact_company_id: contactCompanyId,
      currency,
      amount: r.amount,
      exchange_rate_applied: currency === 'bob' ? exchangeRateApplied : null,
      expense_date: expenseDate,
      notes: note,
      created_by: user.id,
    })),
  )
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica/declaraciones')
  return { ok: true }
}

/**
 * Previsualiza un cambio de estado en lote SIN ejecutar nada, para los
 * vehículos activos de la declaración. Idéntico a
 * `previewShipmentTransition` (mismo `computeTransitionBlock` compartido) —
 * duplicado en vez de importado porque cada action revalida su propia ruta y
 * un archivo `'use server'` solo puede exportar funciones async.
 */
export async function previewCustomsTransition(
  vehicles: BulkTransitionVehicleInput[],
  toStateId: string,
): Promise<BulkTransitionPreviewRow[]> {
  if (vehicles.length === 0) {
    return []
  }
  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.id)
  const fromStateIds = [
    ...new Set(
      vehicles.flatMap((v) => (v.currentStateId ? [v.currentStateId] : [])),
    ),
  ]

  const [
    { data: transitions },
    { data: requirements },
    { data: approvedDocs },
  ] = await Promise.all([
    fromStateIds.length > 0
      ? supabase
          .from('vehicle_state_transitions')
          .select('from_state_id, to_state_id')
          .in('from_state_id', fromStateIds)
          .eq('to_state_id', toStateId)
      : Promise.resolve({
          data: [] as { from_state_id: string; to_state_id: string }[],
        }),
    supabase
      .from('vehicle_state_requirements')
      .select('document_type_id, document_type:document_types(name)')
      .eq('state_id', toStateId)
      .eq('is_blocking', true),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null),
  ])

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const requirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
  const reqList = (requirements ?? []).map((r) => {
    const docType = Array.isArray(r.document_type)
      ? r.document_type[0]
      : r.document_type
    return {
      document_type_id: r.document_type_id,
      name: docType?.name ?? 'Documento',
    }
  })
  if (reqList.length > 0) {
    requirementsByState.set(toStateId, reqList)
  }

  const approvedByVehicle = new Map<string, Set<string>>()
  for (const row of approvedDocs ?? []) {
    const set = approvedByVehicle.get(row.vehicle_id) ?? new Set<string>()
    set.add(row.document_type_id)
    approvedByVehicle.set(row.vehicle_id, set)
  }

  // `fromStateId` viaja para que `BulkStateChangeModal` pueda pasárselo al
  // apply, pero acá sale del insumo del cliente y no de una relectura: la
  // guarda de concurrencia contra la BD la implementó G7 del lado de embarques
  // (`applyShipmentTransition`) y la hereda G8 cuando reescriba esta pantalla.
  // `applyCustomsTransition` todavía no la mira, así que el campo es inerte:
  // no cambia ningún comportamiento de hoy.
  return vehicles.map((v) => {
    if (!v.currentStateId) {
      return {
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        currentStateName: v.currentStateName,
        fromStateId: null,
        blocked: true,
        reason: 'El vehículo no tiene un estado actual.',
      }
    }
    const reason = computeTransitionBlock({
      fromStateId: v.currentStateId,
      toStateId,
      transitionsFrom,
      requirementsByState,
      approvedTypeIds: approvedByVehicle.get(v.id) ?? new Set<string>(),
    })
    return {
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      currentStateName: v.currentStateName,
      fromStateId: v.currentStateId,
      blocked: reason != null,
      reason,
    }
  })
}

/**
 * Ejecuta el cambio de estado SOLO para los vehículos que el usuario decidió
 * avanzar. Idéntico a `applyShipmentTransition` — ver esa función para el
 * razonamiento completo.
 */
export async function applyCustomsTransition(
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
): Promise<BulkTransitionResultRow[]> {
  const supabase = await createClient()
  const results: BulkTransitionResultRow[] = []
  for (const v of vehicles) {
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
  revalidatePath('/logistica/declaraciones')
  return results
}
