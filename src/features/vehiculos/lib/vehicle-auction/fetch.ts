import 'server-only'

/**
 * Transporte del scraping de Copart: llamada al proxy Decodo y extracción del
 * payload JSON de la respuesta. Único punto a tocar si cambia Decodo o el sobre
 * de su respuesta. El parsing del contenido de Copart vive en `parse.ts`.
 */

/** Descarga una URL de Copart vía Decodo y devuelve el payload JSON útil o null. */
export async function decodoFetchJson(
  url: string,
  auth: string,
): Promise<Record<string, unknown> | null> {
  const raw = await decodoFetch(url, auth)
  const payload = raw ? extractJsonPayload(raw) : null
  return isGoodPayload(payload) ? payload : null
}

function isGoodPayload(
  p: Record<string, unknown> | null,
): p is Record<string, unknown> {
  if (!p) {
    return false
  }
  return p.returnCode === 1 || p.data != null
}

// ──────────────────────────────────────────────────────────────────────────────
// LLAMADA A DECODO
// ──────────────────────────────────────────────────────────────────────────────

async function decodoFetch(
  targetUrl: string,
  auth: string,
): Promise<unknown | null> {
  const body = {
    url: targetUrl,
    proxy_pool: 'premium',
    geo: 'United States',
    locale: 'en-us',
  }

  let res: Response
  try {
    res = await fetch('https://scraper-api.decodo.com/v2/scrape', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    })
  } catch {
    return null
  }

  if (!res.ok) {
    return null
  }
  return res.json().catch(() => null)
}

// ──────────────────────────────────────────────────────────────────────────────
// EXTRACCIÓN DEL BODY DE DECODO
// ──────────────────────────────────────────────────────────────────────────────

function extractDecodoBody(raw: unknown): string {
  if (!raw || typeof raw !== 'object') {
    return ''
  }
  const r = raw as Record<string, unknown>

  if (Array.isArray(r.results) && r.results.length > 0) {
    const first = r.results[0] as Record<string, unknown>
    const content = first.content
    if (typeof content === 'string') {
      return content
    }
    if (content && typeof content === 'object') {
      const c = content as Record<string, unknown>
      if (typeof c.body === 'string') {
        return c.body
      }
      return JSON.stringify(content)
    }
    if (typeof first.body === 'string') {
      return first.body
    }
  }
  if (typeof r.body === 'string') {
    return r.body
  }
  if (typeof r.content === 'string') {
    return r.content
  }
  return ''
}

function extractJsonPayload(raw: unknown): Record<string, unknown> | null {
  const body = extractDecodoBody(raw)
  if (!body) {
    return null
  }

  const jsonStr = extractJsonString(body)
  try {
    const parsed = JSON.parse(jsonStr)
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function extractJsonString(s: string): string {
  const trimmed = s.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return trimmed
  }

  const pre = trimmed.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i)
  if (pre) {
    return decodeEntities(pre[1]!).trim()
  }

  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1)
  }
  return trimmed
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}
