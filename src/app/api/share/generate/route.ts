import { NextRequest, NextResponse } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * POST /api/share/generate
 *
 * Genera el copy de marketing para una red social usando DeepSeek. Toda la
 * redacción la hace la IA (no plantillas). Los datos del asesor salen del perfil
 * autenticado en el servidor — nunca llegan desde el cliente ni hardcodeados.
 *
 *   Request:  { network, vehicle?, referenceUrl? }
 *   Response: { text: string }   |   { error: string }
 */

type Network = 'whatsapp' | 'wa_status' | 'facebook' | 'tiktok'

// Ubicación física de la importadora (siempre se incluye en el copy).
const LOCATION_URL = 'https://maps.app.goo.gl/K2Zb1uym7n2Pu9KY9'

/** Tope del bloque de vehículo que se manda al modelo. */
const MAX_VEHICLE = 8000

// Estilo + presupuesto de tokens por red. max_tokens acotado = menos gasto.
const NETWORK_SPEC: Record<
  Network,
  { label: string; maxTokens: number; style: string }
> = {
  whatsapp: {
    label: 'WhatsApp',
    maxTokens: 260,
    style:
      'Mensaje en 1ª persona para iniciar chat con un cliente. No es anuncio: cercano y breve. Cierra invitando a responder y firma con tu nombre.',
  },
  wa_status: {
    label: 'Estado de WhatsApp',
    maxTokens: 110,
    style:
      'Estado: máx 40 palabras, muy llamativo, con emojis. Una idea de impacto + CTA corto.',
  },
  facebook: {
    label: 'Facebook',
    maxTokens: 650,
    style:
      'Anuncio largo, emocional, premium. Gancho fuerte, beneficios en viñetas con emojis, fecha de subasta si existe, CTA y datos del asesor.',
  },
  tiktok: {
    label: 'TikTok',
    maxTokens: 220,
    style:
      'Gancho fuerte, texto corto y dinámico. Cierra con 4-6 hashtags del vehículo e importación de autos en Bolivia.',
  },
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'El asistente no está configurado (falta DEEPSEEK_API_KEY).' },
      { status: 500 },
    )
  }

  // ── Datos reales del asesor (perfil autenticado) ─────────────────────────
  // Va antes del parse: un anónimo no debe hacernos gastar ni un ciclo.
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }

  let body: {
    network?: unknown
    vehicle?: unknown
    referenceUrl?: unknown
  }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }

  const network = body.network as Network
  const spec = NETWORK_SPEC[network]
  if (!spec) {
    return NextResponse.json({ error: 'Red no válida.' }, { status: 400 })
  }

  const vehicleRaw = typeof body.vehicle === 'string' ? body.vehicle.trim() : ''
  const referenceUrl =
    typeof body.referenceUrl === 'string' ? body.referenceUrl.trim() : ''
  const hasVehicle = vehicleRaw !== '' && vehicleRaw !== 'Sin vehículo'

  // `max_tokens` acota la salida, no la entrada: sin este tope el prompt puede
  // crecer sin límite y el coste con él.
  if (vehicleRaw.length > MAX_VEHICLE) {
    return NextResponse.json(
      { error: 'Los datos del vehículo son demasiado largos.' },
      { status: 413 },
    )
  }

  // El número de lote SOLO va en el mensaje directo de WhatsApp; en Facebook,
  // TikTok y Estado de WhatsApp no debe aparecer.
  const includeLot = network === 'whatsapp'

  // Contexto del vehículo para la IA. Si la red no lleva lote, quitamos las
  // líneas que lo revelan (Lote y URL de Copart) antes de enviarlo al modelo.
  const vehicleForAi =
    hasVehicle && !includeLot
      ? vehicleRaw
          .split('\n')
          .filter((l) => {
            const t = l.trim()
            return !/^lote:/i.test(t) && !/^url:/i.test(t)
          })
          .join('\n')
      : vehicleRaw

  // Etiqueta corta del vehículo (1ª línea = título o nombre) para el link de WA.
  const vehicleLabel = hasVehicle
    ? (vehicleRaw.split('\n')[0] ?? '').trim()
    : ''

  const firstName = profile.full_name.split(' ')[0] || profile.full_name

  // Solo enviamos al modelo lo que cada red necesita (menos tokens):
  // Facebook usa todos los datos del asesor; WhatsApp solo la firma; el Estado
  // y TikTok no necesitan datos de contacto (van en el footer / hashtags).
  let advisorBlock = ''
  if (network === 'facebook') {
    const a = [`Nombre: ${profile.full_name}`]
    if (profile.phone) {
      a.push(`Tel: ${profile.phone}`)
    }
    if (profile.social_wa) {
      a.push(`WhatsApp: ${profile.social_wa}`)
    }
    if (profile.address) {
      a.push(`Dirección: ${profile.address}`)
    }
    if (profile.website) {
      a.push(`Web: ${profile.website}`)
    }
    if (profile.social_fb) {
      a.push(`FB: ${profile.social_fb}`)
    }
    if (profile.social_ig) {
      a.push(`IG: ${profile.social_ig}`)
    }
    advisorBlock = `Asesor:\n${a.join('\n')}`
  } else if (network === 'whatsapp') {
    advisorBlock = `Firma con tu nombre: ${firstName}`
  }

  // ── Link de contacto WhatsApp (click-to-chat) ──
  // En el mensaje DIRECTO de WhatsApp es redundante (ya es un chat con el
  // asesor), así que solo se añade en Estado, Facebook y TikTok.
  const waNumber = profile.social_wa?.replace(/\D/g, '') ?? ''
  let contactLink = ''
  if (waNumber && network !== 'whatsapp') {
    const msg = hasVehicle
      ? `Hola ${firstName}, quiero más información sobre el ${vehicleLabel || 'vehículo'}.`
      : `Hola ${firstName}, quiero más información sobre el servicio de importación de vehículos.`
    contactLink = `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`
  }

  // Footer determinista que se añade al copy de la IA (no lo redacta el modelo).
  const footer = [
    `📍 Ubicación: ${LOCATION_URL}`,
    contactLink ? `💬 Escríbeme por WhatsApp: ${contactLink}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const vehicleBlock = hasVehicle
    ? `Vehículo:\n${vehicleForAi}${referenceUrl && includeLot ? `\nURL: ${referenceUrl}` : ''}`
    : 'Vehículo: NINGUNO. Promociona el SERVICIO de importación (subastas EE.UU. y China → Bolivia: asesoría, transparencia, entrega en Bolivia). No inventes un vehículo.'

  // Prompt de usuario: solo las líneas necesarias (menos tokens).
  const parts = [`Red: ${spec.label}`, `Estilo: ${spec.style}`]
  if (!includeLot) {
    parts.push('No menciones el lote.')
  }
  if (advisorBlock) {
    parts.push(advisorBlock)
  }
  parts.push(vehicleBlock)
  const userContent = parts.join('\n\n')

  try {
    const resp = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        stream: false,
        temperature: 1.1,
        max_tokens: spec.maxTokens,
        messages: [
          {
            role: 'system',
            content:
              'Redactor de marketing de una importadora de autos en Bolivia (subastas de EE.UU. y China). ' +
              'Español boliviano, persuasivo. Usa solo los datos del asesor dados; no inventes datos. ' +
              'No agregues enlaces ni ubicación (se añaden aparte). ' +
              'Devuelve solo el texto final, sin comillas ni markdown.',
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
      }),
    })

    if (!resp.ok) {
      return NextResponse.json(
        { error: `El asistente respondió con un error (${resp.status}).` },
        { status: 502 },
      )
    }

    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const out = data.choices?.[0]?.message?.content?.trim()
    if (!out) {
      return NextResponse.json(
        { error: 'El asistente no devolvió texto.' },
        { status: 502 },
      )
    }

    const text = footer ? `${out}\n\n${footer}` : out
    return NextResponse.json({ text })
  } catch {
    return NextResponse.json(
      { error: 'No se pudo conectar con el asistente.' },
      { status: 502 },
    )
  }
}
