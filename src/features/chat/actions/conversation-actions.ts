'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner, getCurrentProfile } from '@/features/auth/lib/auth'
import type {
  ActionResult,
  CreateConversationInput,
  CreateConversationResult,
} from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'
const EVERYONE_PERMISSION_MESSAGE =
  'Solo un admin o dueño puede crear la conversación de Equipo completo.'

/**
 * Envuelve `create_chat_conversation` (20260904030000) — no reimplementa los
 * dos INSERT. Si el directo ya existe, la RPC devuelve esa conversación en
 * vez de fallar; el llamante recibe su id igual que si fuera nueva, no hace
 * falta distinguir los dos casos.
 */
export async function createConversation(
  input: CreateConversationInput,
): Promise<CreateConversationResult> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_chat_conversation', {
    p_kind: input.kind,
    // El tipo generado dice `string` (los args de función no cargan
    // nullability), pero `p_name text` sin NOT NULL acepta NULL en runtime
    // — y lo necesita para 'direct' (el CHECK de la tabla exige name NULL).
    p_name: (input.name ?? null) as string,
    p_member_ids: input.memberIds,
    p_is_everyone: input.isEveryone ?? false,
  })

  if (error) {
    // 42501 tiene DOS orígenes posibles adentro de la RPC, no uno solo —
    // encontrado creando un grupo común con un usuario bloqueado a mitad de
    // sesión (caso de verificación de esta ronda): `assert_not_blocked()`
    // (el primer chequeo que corre la función) también lanza 42501, con el
    // mismo código que el WITH CHECK de "chat_conversations: insertar"
    // cuando falla el gate de rol de is_everyone (20260904020000). Un
    // comentario anterior acá asumía que el gate de rol era la única fuente
    // posible — la RPC llama a `assert_not_blocked()` en su primera línea,
    // así que no lo es. Distinguir por el TEXTO del mensaje (estable, lo fija
    // la propia función): si es el de bloqueado, se devuelve tal cual; si
    // no, es el gate de rol.
    if (error.code === '42501') {
      if (error.message === BLOCKED_MESSAGE) {
        return { error: BLOCKED_MESSAGE }
      }
      return { error: EVERYONE_PERMISSION_MESSAGE }
    }
    if (error.code === '23503') {
      return { error: 'Uno de los usuarios seleccionados no existe.' }
    }
    return { error: error.message }
  }

  revalidatePath('/chat')
  return { ok: true, conversationId: data ?? undefined }
}

/**
 * "Equipo completo" — el cabo suelto que `20260904020000` dejó anotado
 * ("la crea una acción futura, admin/owner-only"). Compone
 * `createConversation` en vez de reimplementarla: solo resuelve quiénes son
 * "todos los perfiles" y arma el input.
 *
 * `checkAdminOrOwner()` devuelve `'No autenticado' | 'Sin permisos' | null`
 * — las tres ramas importan, no un binario "es 'Sin permisos' o seguimos":
 * dejar pasar `'No autenticado'` haría gastar una lectura de `profiles` y un
 * viaje a la RPC para un caller que ni siquiera tiene sesión, exactamente lo
 * que este chequeo previo existe para evitar.
 *
 * Sin filtrar `is_active`/`is_blocked` al traer "todos los perfiles" — a
 * diferencia de `getChatConversationCandidates`. El propio seed de "Equipo
 * completo" (`supabase/seed/09_chat.sql`) incluye tanto a un miembro
 * bloqueado como a uno dado de baja en su membresía real: el fixture que
 * este mismo repo diseñó para "todo el equipo" ya dice que eso incluye a
 * los dos, así que filtrar cualquiera acá sería adivinar en contra de ese
 * precedente.
 */
export async function createEveryoneConversation(): Promise<CreateConversationResult> {
  const denied = await checkAdminOrOwner()
  if (denied === 'Sin permisos') {
    return { error: EVERYONE_PERMISSION_MESSAGE }
  }
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { data } = await supabase.from('profiles').select('id')
  const memberIds = (data ?? []).map((p) => p.id)

  return createConversation({
    kind: 'group',
    name: 'Equipo completo',
    memberIds,
    isEveryone: true,
  })
}

export async function markConversationRead(
  conversationId: string,
): Promise<ActionResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_conversation_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('member_id', profile.id)
    .select('conversation_id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  // Un no-miembro no rompe RLS acá: el UPDATE simplemente no matchea
  // ninguna fila bajo "chat_conversation_members: editar" (USING member_id
  // = auth.uid()), así que Supabase no lo reporta como error por sí solo.
  if (!data) {
    return { error: 'No sos miembro de esta conversación.' }
  }

  revalidatePath('/chat')
  return { ok: true }
}

/**
 * Renombrar un grupo — no está en el prototipo, se agrega igual. Reglas:
 * solo el creador (`created_by = auth.uid()`, sin rama admin/owner — mismo
 * criterio que ya rige el resto de "chat_conversations: editar"), nunca
 * "Equipo completo" (`is_everyone`, cerrado en `20260905030000` a nivel de
 * policy — no solo acá) y nunca un directo (`chat_conversations_name_chk`
 * exige `name IS NULL` para `kind = 'direct'`, así que ni siquiera hace
 * falta chequear `kind` acá: el intento revienta con 23514 si la UI alguna
 * vez lo permitiera).
 *
 * `.eq('created_by', profile.id).eq('is_everyone', false)` son cinturón y
 * tirantes sobre lo que ya hace RLS — mismo estilo que `editMessage` filtra
 * por `sender_id` además de que la policy también lo exija.
 */
export async function renameConversation(
  conversationId: string,
  name: string,
): Promise<ActionResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const trimmed = name.trim()
  if (!trimmed) {
    return { error: 'El nombre no puede estar vacío.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_conversations')
    .update({ name: trimmed })
    .eq('id', conversationId)
    .eq('created_by', profile.id)
    .eq('is_everyone', false)
    .select('id')
    .maybeSingle()

  if (error) {
    // chat_conversations_name_chk exige name NULL para kind = 'direct' —
    // solo llega hasta acá si la UI alguna vez ofreciera renombrar un
    // directo, lo cual no debería pasar.
    if (error.code === '23514') {
      return { error: 'No se puede renombrar una conversación directa.' }
    }
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No podés renombrar esta conversación.' }
  }

  revalidatePath('/chat')
  return { ok: true }
}
