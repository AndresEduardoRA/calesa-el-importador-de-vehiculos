import { NextRequest, NextResponse } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'

export const dynamic = 'force-dynamic'

/** Topes de entrada: sin ellos la ruta es un LLM de propósito general gratis. */
const MAX_TEXT = 8000
const MAX_INSTRUCTION = 500

/**
 * POST /api/share/rewrite
 *
 * Reescribe un texto de cotización según una instrucción en lenguaje natural,
 * usando DeepSeek (API compatible con OpenAI). La key vive en el servidor.
 *
 *   Request:  { text: string, instruction: string }
 *   Response: { text: string }   |   { error: string }
 */
export async function POST(req: NextRequest) {
  // Auth primero: la key de DeepSeek la paga la empresa, no internet.
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }

  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'El asistente no está configurado (falta DEEPSEEK_API_KEY).' },
      { status: 500 },
    )
  }

  let body: { text?: unknown; instruction?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }

  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const instruction =
    typeof body.instruction === 'string' ? body.instruction.trim() : ''

  if (!text) {
    return NextResponse.json(
      { error: 'Falta el texto a reescribir.' },
      { status: 400 },
    )
  }
  if (!instruction) {
    return NextResponse.json(
      { error: 'Falta la instrucción.' },
      { status: 400 },
    )
  }
  if (text.length > MAX_TEXT || instruction.length > MAX_INSTRUCTION) {
    return NextResponse.json(
      { error: 'El texto es demasiado largo.' },
      {
        status: 413,
      },
    )
  }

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
        temperature: 1.3,
        max_tokens: 700,
        messages: [
          {
            role: 'system',
            content:
              'Reescribes mensajes de una importadora de autos en Bolivia. ' +
              'Aplica la instrucción y devuelve solo el texto reescrito (sin comillas ni markdown). ' +
              'Conserva intactos precios, lote, año y URLs.',
          },
          {
            role: 'user',
            content: `Instrucción: ${instruction}\n\nTexto:\n${text}`,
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

    return NextResponse.json({ text: out })
  } catch {
    return NextResponse.json(
      { error: 'No se pudo conectar con el asistente.' },
      { status: 502 },
    )
  }
}
