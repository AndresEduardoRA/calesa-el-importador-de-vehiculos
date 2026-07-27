import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/share/image?url=...
 *
 * Proxy same-origin para imágenes remotas (Copart/IAAI/Supabase). Permite que el
 * cliente las haga `fetch` y las copie al portapapeles sin chocar con CORS ni
 * "tainted canvas". Sólo reenvía imágenes por http(s).
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url')
  if (!raw) {
    return NextResponse.json(
      { error: 'Falta el parámetro url.' },
      { status: 400 },
    )
  }

  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return NextResponse.json({ error: 'URL inválida.' }, { status: 400 })
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return NextResponse.json(
      { error: 'Protocolo no permitido.' },
      { status: 400 },
    )
  }

  try {
    const upstream = await fetch(target.toString(), {
      headers: { Accept: 'image/*' },
    })
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `No se pudo obtener la imagen (${upstream.status}).` },
        { status: 502 },
      )
    }

    const contentType = upstream.headers.get('content-type') ?? ''
    if (!contentType.startsWith('image/')) {
      return NextResponse.json(
        { error: 'El recurso no es una imagen.' },
        { status: 415 },
      )
    }

    const body = await upstream.arrayBuffer()
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'No se pudo conectar con la imagen.' },
      { status: 502 },
    )
  }
}
