import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/logistics-permissions', () => ({
  getLogisticsPermissions: vi.fn(),
}))

import { revalidatePath } from 'next/cache'
import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { getLogisticsPermissions } from '../queries/logistics-permissions'
import {
  addVehicleNote,
  attachVehicleNoteDocuments,
  canAttachVehicleNoteDocuments,
  deleteVehicleNote,
  updateVehicleNote,
} from './vehicle-note-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>
type DbError = { code?: string; message: string } | null

const VEHICLE = '11111111-1111-4111-8111-111111111111'
const NOTE = '22222222-2222-4222-8222-222222222222'
const DOC_A = '33333333-3333-4333-8333-333333333333'
const DOC_B = '44444444-4444-4444-8444-444444444444'
const ME = 'user-1'

const permissions = (canWriteDocuments: boolean) =>
  ({ canWriteDocuments }) as Awaited<ReturnType<typeof getLogisticsPermissions>>

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  vi.mocked(getLogisticsPermissions).mockReset()
  vi.mocked(revalidatePath).mockReset()
})

/** Un cliente con sólo lo que la action toca; cada tabla devuelve su constructor. */
function supabaseWith(
  tables: Record<string, unknown>,
  user: { id: string } | null = { id: ME },
) {
  const from = vi.fn((table: string) => {
    if (!(table in tables)) {
      throw new Error(`La action tocó la tabla ${table}`)
    }
    return tables[table]
  })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    auth: {
      getClaims: vi.fn().mockResolvedValue({
        data: user ? { claims: { sub: user.id } } : null,
        error: null,
      }),
    },
    from,
  } as unknown as FakeSupabase)
  return from
}

/** vehicles.select('id').eq('id', …).maybeSingle() */
function vehicleLookup(found: boolean, error: DbError = null) {
  const maybeSingle = vi
    .fn()
    .mockResolvedValue({ data: found ? { id: VEHICLE } : null, error })
  const eq = vi.fn(() => ({ maybeSingle }))
  return { select: vi.fn(() => ({ eq })), eq }
}

/** vehicle_notes.insert(row).select('id').single() */
function noteInsert(result: { data?: { id: string }; error?: DbError }) {
  const single = vi.fn().mockResolvedValue({
    data: result.data ?? null,
    error: result.error ?? null,
  })
  const select = vi.fn(() => ({ single }))
  const insert = vi.fn(() => ({ select }))
  return { insert }
}

/** vehicle_notes.update(patch).eq().eq().is().select('id') */
function noteUpdate(result: { data?: { id: string }[]; error?: DbError }) {
  const select = vi.fn().mockResolvedValue({
    data: result.data ?? null,
    error: result.error ?? null,
  })
  const is = vi.fn(() => ({ select }))
  const eq2 = vi.fn(() => ({ is }))
  const eq1 = vi.fn(() => ({ eq: eq2 }))
  const update = vi.fn(() => ({ eq: eq1 }))
  return { update, eq1, eq2, is }
}

describe('addVehicleNote', () => {
  it('rechaza lo que la base rechazaría, sin tocar la base: id inválido, vacía, en blanco, de más de 2000', async () => {
    const from = supabaseWith({})
    expect(await addVehicleNote({ vehicleId: 'x', body: 'hola' })).toEqual({
      error: 'El vehículo no es válido. Recargá la página.',
    })
    expect(await addVehicleNote({ vehicleId: VEHICLE, body: '' })).toEqual({
      error: 'Escribí la nota.',
    })
    expect(
      await addVehicleNote({ vehicleId: VEHICLE, body: ' \n\t ' }),
    ).toEqual({ error: 'Escribí la nota.' })
    expect(
      await addVehicleNote({ vehicleId: VEHICLE, body: 'x'.repeat(2001) }),
    ).toEqual({ error: 'La nota admite hasta 2000 caracteres.' })
    expect(from).not.toHaveBeenCalled()
  })

  it('guarda el texto recortado y manda SÓLO vehículo y cuerpo: el autor y la fecha son de la base', async () => {
    const notes = noteInsert({ data: { id: NOTE } })
    supabaseWith({ vehicles: vehicleLookup(true), vehicle_notes: notes })

    const res = await addVehicleNote({ vehicleId: VEHICLE, body: '  Hola  ' })

    expect(res).toEqual({ ok: true, noteId: NOTE })
    expect(notes.insert).toHaveBeenCalledWith({
      vehicle_id: VEHICLE,
      body: 'Hola',
    })
    expect(revalidatePath).toHaveBeenCalledWith(
      '/logistica/vehiculo/[id]',
      'page',
    )
  })

  it('2000 caracteres justos pasan', async () => {
    const notes = noteInsert({ data: { id: NOTE } })
    supabaseWith({ vehicles: vehicleLookup(true), vehicle_notes: notes })
    const res = await addVehicleNote({
      vehicleId: VEHICLE,
      body: 'x'.repeat(2000),
    })
    expect(res.ok).toBe(true)
  })

  it('un vehículo en la papelera (la RLS de vehicles lo esconde) se dice con todas las letras y no se inserta nada', async () => {
    const notes = noteInsert({ data: { id: NOTE } })
    supabaseWith({ vehicles: vehicleLookup(false), vehicle_notes: notes })

    const res = await addVehicleNote({ vehicleId: VEHICLE, body: 'Hola' })

    expect(res).toEqual({
      error: 'El vehículo no existe o está en la papelera.',
    })
    expect(notes.insert).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('sin acceso a la logística del vehículo la RLS rechaza (42501) y el mensaje lo dice', async () => {
    supabaseWith({
      vehicles: vehicleLookup(true),
      vehicle_notes: noteInsert({
        error: {
          code: '42501',
          message:
            'new row violates row-level security policy for table "vehicle_notes"',
        },
      }),
    })
    expect(await addVehicleNote({ vehicleId: VEHICLE, body: 'Hola' })).toEqual({
      error: 'No tenés acceso a la logística de este vehículo.',
    })
  })

  it('otro error de la base llega tal cual', async () => {
    supabaseWith({
      vehicles: vehicleLookup(true),
      vehicle_notes: noteInsert({ error: { code: 'XX000', message: 'boom' } }),
    })
    expect(await addVehicleNote({ vehicleId: VEHICLE, body: 'Hola' })).toEqual({
      error: 'boom',
    })
  })
})

describe('updateVehicleNote', () => {
  it('valida antes de ir a la base', async () => {
    const from = supabaseWith({})
    expect(await updateVehicleNote({ noteId: 'x', body: 'a' })).toEqual({
      error: 'La nota no es válida. Recargá la página.',
    })
    expect(await updateVehicleNote({ noteId: NOTE, body: '  ' })).toEqual({
      error: 'Escribí la nota.',
    })
    expect(
      await updateVehicleNote({ noteId: NOTE, body: 'x'.repeat(2001) }),
    ).toEqual({ error: 'La nota admite hasta 2000 caracteres.' })
    expect(from).not.toHaveBeenCalled()
  })

  it('sin sesión no escribe', async () => {
    const notes = noteUpdate({ data: [{ id: NOTE }] })
    supabaseWith({ vehicle_notes: notes }, null)
    expect(await updateVehicleNote({ noteId: NOTE, body: 'Hola' })).toEqual({
      error: 'Tu sesión venció. Volvé a entrar.',
    })
    expect(notes.update).not.toHaveBeenCalled()
  })

  it('edita SÓLO el cuerpo, de una nota propia y no borrada', async () => {
    const notes = noteUpdate({ data: [{ id: NOTE }] })
    supabaseWith({ vehicle_notes: notes })

    const res = await updateVehicleNote({ noteId: NOTE, body: ' Nuevo ' })

    expect(res).toEqual({ ok: true })
    expect(notes.update).toHaveBeenCalledWith({ body: 'Nuevo' })
    expect(notes.eq1).toHaveBeenCalledWith('id', NOTE)
    expect(notes.eq2).toHaveBeenCalledWith('created_by', ME)
    expect(notes.is).toHaveBeenCalledWith('deleted_at', null)
    expect(revalidatePath).toHaveBeenCalled()
  })

  it('la nota de otro (o ya borrada) no se toca: cero filas y el mensaje lo dice', async () => {
    supabaseWith({ vehicle_notes: noteUpdate({ data: [] }) })
    expect(await updateVehicleNote({ noteId: NOTE, body: 'Hola' })).toEqual({
      error: 'No se guardó: la nota ya no existe o no la escribiste vos.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('si la base rechaza (el trigger de autoría, 42501), su mensaje llega entero', async () => {
    supabaseWith({
      vehicle_notes: noteUpdate({
        error: {
          code: '42501',
          message: 'Una nota sólo la modifica o la borra quien la escribió.',
        },
      }),
    })
    expect(await updateVehicleNote({ noteId: NOTE, body: 'Hola' })).toEqual({
      error: 'Una nota sólo la modifica o la borra quien la escribió.',
    })
  })
})

describe('deleteVehicleNote', () => {
  it('borra SUAVE: sólo deleted_at, de una nota propia y viva', async () => {
    const notes = noteUpdate({ data: [{ id: NOTE }] })
    supabaseWith({ vehicle_notes: notes })

    const res = await deleteVehicleNote(NOTE)

    expect(res).toEqual({ ok: true })
    expect(notes.update).toHaveBeenCalledTimes(1)
    const patch = (
      notes.update.mock.calls[0] as unknown as [Record<string, unknown>]
    )[0]
    expect(Object.keys(patch)).toEqual(['deleted_at'])
    expect(typeof patch.deleted_at).toBe('string')
    expect(notes.eq2).toHaveBeenCalledWith('created_by', ME)
    expect(notes.is).toHaveBeenCalledWith('deleted_at', null)
  })

  it('la nota de otro no se borra', async () => {
    supabaseWith({ vehicle_notes: noteUpdate({ data: [] }) })
    expect(await deleteVehicleNote(NOTE)).toEqual({
      error: 'No se borró: la nota ya no existe o no la escribiste vos.',
    })
  })

  it('id inválido y sin sesión', async () => {
    supabaseWith({}, null)
    expect(await deleteVehicleNote('x')).toEqual({
      error: 'La nota no es válida. Recargá la página.',
    })
    expect(await deleteVehicleNote(NOTE)).toEqual({
      error: 'Tu sesión venció. Volvé a entrar.',
    })
  })

  it('el error de la base llega tal cual', async () => {
    supabaseWith({
      vehicle_notes: noteUpdate({
        error: {
          code: '23514',
          message: 'La nota ya está borrada y no se modifica.',
        },
      }),
    })
    expect(await deleteVehicleNote(NOTE)).toEqual({
      error: 'La nota ya está borrada y no se modifica.',
    })
  })
})

describe('attachVehicleNoteDocuments', () => {
  function linkInsert(error: DbError = null) {
    return { insert: vi.fn().mockResolvedValue({ error }) }
  }

  it('sin logistics.document.write no se adjunta: no toca la base', async () => {
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(false))
    const links = linkInsert()
    const from = supabaseWith({ vehicle_note_documents: links })

    const res = await attachVehicleNoteDocuments({
      noteId: NOTE,
      documentIds: [DOC_A],
    })

    expect(res).toEqual({ error: 'No tenés permiso para adjuntar documentos.' })
    expect(from).not.toHaveBeenCalled()
    expect(links.insert).not.toHaveBeenCalled()
  })

  it('con la clave vincula todos los documentos en UNA sentencia, sin repetidos', async () => {
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(true))
    const links = linkInsert()
    supabaseWith({ vehicle_note_documents: links })

    const res = await attachVehicleNoteDocuments({
      noteId: NOTE,
      documentIds: [DOC_A, DOC_B, DOC_A],
    })

    expect(res).toEqual({ ok: true })
    expect(links.insert).toHaveBeenCalledTimes(1)
    expect(links.insert).toHaveBeenCalledWith([
      { note_id: NOTE, document_id: DOC_A },
      { note_id: NOTE, document_id: DOC_B },
    ])
    expect(revalidatePath).toHaveBeenCalled()
  })

  it('valida ids y cantidad antes de preguntar nada', async () => {
    const from = supabaseWith({})
    expect(
      await attachVehicleNoteDocuments({ noteId: 'x', documentIds: [DOC_A] }),
    ).toEqual({ error: 'La nota no es válida. Recargá la página.' })
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: [] }),
    ).toEqual({ error: 'No hay documentos para adjuntar.' })
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: ['nope'] }),
    ).toEqual({ error: 'Un documento no es válido. Recargá la página.' })
    const many = Array.from(
      { length: 21 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    )
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: many }),
    ).toEqual({ error: 'Se pueden adjuntar hasta 20 documentos por vez.' })
    expect(from).not.toHaveBeenCalled()
    expect(getLogisticsPermissions).not.toHaveBeenCalled()
  })

  it('traduce lo que la base rechaza: documento ya adjunto (23505) y nota de otro (42501)', async () => {
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(true))

    supabaseWith({
      vehicle_note_documents: linkInsert({ code: '23505', message: 'dup' }),
    })
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: [DOC_A] }),
    ).toEqual({
      error: 'Alguno de esos documentos ya está adjunto a una nota.',
    })

    supabaseWith({
      vehicle_note_documents: linkInsert({ code: '42501', message: 'rls' }),
    })
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: [DOC_A] }),
    ).toEqual({
      error:
        'No se pudo adjuntar: sólo quien escribió la nota puede adjuntarle documentos.',
    })
  })

  it('el documento de otro vehículo (23514 del trigger) llega con su mensaje', async () => {
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(true))
    const message =
      'El documento tiene que ser del mismo vehículo que la nota, y ninguno de los dos puede estar borrado.'
    supabaseWith({
      vehicle_note_documents: linkInsert({ code: '23514', message }),
    })
    expect(
      await attachVehicleNoteDocuments({ noteId: NOTE, documentIds: [DOC_A] }),
    ).toEqual({ error: message })
  })
})

describe('canAttachVehicleNoteDocuments', () => {
  it('es la clave logistics.document.write', async () => {
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(true))
    expect(await canAttachVehicleNoteDocuments()).toBe(true)
    vi.mocked(getLogisticsPermissions).mockResolvedValue(permissions(false))
    expect(await canAttachVehicleNoteDocuments()).toBe(false)
  })
})
