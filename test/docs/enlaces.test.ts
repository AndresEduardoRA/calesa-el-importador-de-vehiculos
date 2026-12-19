import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * Ningún doc ni comentario manda a leer algo que no existe: enlaces y rutas de los `.md`, docs citados
 * en comentarios de código, y las fechas y secciones de `docs/DECISIONES.md` que se citan.
 *
 * Las cadenas de texto que se ejecutan no se miran. Un doc borrado se cita con la etiqueta delante
 * (`docs-hasta-2026-12:docs/<archivo>`).
 */

const ROOT = path.resolve(import.meta.dirname, '../..')
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8')

const tracked = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 },
)
  .split('\0')
  .filter((f) => f !== '' && existsSync(path.join(ROOT, f)))

/**
 * Lo que no se revisa: lo que no se edita (migraciones e historial: su sha256 está congelado), lo que
 * conserva su texto a propósito (la guía de despliegue), lo generado (`schema-snapshot`, `baseline` de
 * rbac) y lo que es del kit y cita docs del kit o de juguete.
 */
const EXCLUDED = [
  /^supabase\/migrations\//,
  /^test\/sql-parity\/historial-migraciones\//,
  /^test\/sql-parity\/schema-snapshot\.json$/,
  /^docs\/despliegue-repuestos\.md$/,
  /^scripts\/(kit|orquestador|guardas)\//,
  /^scripts\/flujo\/cierre/,
  /^\.claude\/hooks\//,
  /^docs\/rbac\/baseline/,
  /^test\/docs\/enlaces\.test\.ts$/,
]
const files = tracked.filter((f) => !EXCLUDED.some((re) => re.test(f)))

/** Nombres que no son docs de este repo: del sitio público (`elimportador-web`), de una librería o de Playwright. */
const EXTERNAL = new Set([
  'portal.md',
  'LEGALES-BRIEF.md',
  'PENDIENTES-CRM.md',
  'SUPERFICIE-PUBLICA.md',
  'lockless-coordination.md',
  'error-context.md',
  'archivo.md',
])

/** Se genera y no se versiona (`scripts/mapa.sh`). */
const GENERATED = ['docs/MAPA.md']

const exists = (rel: string) =>
  GENERATED.includes(rel) || existsSync(path.join(ROOT, rel))
const mdNames = new Set(
  [...tracked, ...GENERATED]
    .filter((f) => f.endsWith('.md'))
    .map((f) => path.basename(f)),
)

/** Lo que precede a un doc que sólo se lee en la etiqueta previa a la poda. */
const TAG = 'docs-hasta-2026-12:'

const decisiones = read('docs/DECISIONES.md')
const decisionDates = new Set(decisiones.match(/\b20\d\d-\d\d-\d\d\b/g))
const decisionSections = new Set(
  [...decisiones.matchAll(/^## (.+)$/gm)].map((m) => (m[1] ?? '').trim()),
)

/** El ancla que GitHub le pone a un encabezado. */
function slug(heading: string): string {
  return heading
    .replace(/`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
    .replace(/ /g, '-')
}

function anchors(rel: string): Set<string> {
  const out = new Set<string>()
  const seen = new Map<string, number>()
  const text = read(rel).replace(/```[\s\S]*?```/g, '')
  for (const m of text.matchAll(/^#{1,6} (.+)$/gm)) {
    const base = slug(m[1] ?? '')
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    out.add(n === 0 ? base : `${base}-${n}`)
  }
  return out
}

/** Citas rotas de un texto en prosa (un `.md` entero o un bloque de comentarios). */
function brokenMentions(rel: string, text: string): string[] {
  const out: string[] = []
  const dir = path.posix.dirname(rel)

  // Se toman las palabras con forma de ruta y se miran las que acaban en un archivo: una sola pasada.
  for (const m of text.matchAll(/[\w./:-]+/g)) {
    const word = m[0]
    if (
      word.includes(TAG) ||
      word.includes('://') ||
      word.includes('elimportador-web/')
    ) {
      continue
    }
    const cited = /^(.*?\.(?:md|html|csv|sql))(?![\w-])/.exec(word)?.[1]
    if (cited === undefined || EXTERNAL.has(cited)) {
      continue
    }
    const isMd = cited.endsWith('.md')
    if (!isMd && !cited.startsWith('docs/')) {
      continue
    }
    if (isMd && !cited.includes('/')) {
      if (!mdNames.has(cited) && cited !== '.md') {
        out.push(`${rel}: cita ${cited}, que no existe`)
      }
      continue
    }
    const found =
      exists(path.posix.normalize(cited)) ||
      exists(path.posix.join(dir, cited)) ||
      tracked.some((f) => f.endsWith(`/${cited}`))
    if (!found) {
      out.push(`${rel}: cita ${cited}, que no existe`)
    }
  }

  for (const m of text.matchAll(/DECISIONES(?:\.md)?/g)) {
    const around = text.slice(Math.max(0, m.index - 30), m.index + 90)
    for (const date of around.match(/\b20\d\d-\d\d-\d\d\b/g) ?? []) {
      if (!decisionDates.has(date)) {
        out.push(`${rel}: cita DECISIONES del ${date}, que no está`)
      }
    }
  }

  for (const m of text.matchAll(/DECISIONES(?:\.md)?`?\s*›\s*«([^»]+)»/g)) {
    const section = (m[1] ?? '').replace(/\s+/g, ' ')
    if (!decisionSections.has(section)) {
      out.push(
        `${rel}: cita la sección «${section}» de DECISIONES, que no está`,
      )
    }
  }

  return out
}

/** Rangos `[inicio, fin]` de los comentarios de un archivo TypeScript o JavaScript. */
function scriptComments(rel: string, text: string): [number, number][] {
  const kind = /\.[jt]sx$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(
    rel,
    text,
    ts.ScriptTarget.Latest,
    true,
    kind,
  )
  const ranges = new Map<number, number>()
  const add = (found: readonly ts.CommentRange[] | undefined) => {
    for (const r of found ?? []) {
      ranges.set(r.pos, r.end)
    }
  }
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.JSDoc) {
      return
    }
    const children = node.getChildren(source)
    if (children.length === 0 && node.kind !== ts.SyntaxKind.JsxText) {
      add(ts.getLeadingCommentRanges(text, node.pos))
      add(ts.getTrailingCommentRanges(text, node.end))
    }
    children.forEach(visit)
  }
  visit(source)
  return [...ranges].sort((a, b) => a[0] - b[0])
}

const LINE_COMMENT: [RegExp, RegExp][] = [
  [/\.sql$/, /^\s*--\s?/],
  [/\.(sh|ya?ml|toml)$/, /^\s*#\s?/],
]

/** Los comentarios de un archivo, con los de líneas seguidas unidos en un bloque. */
function commentBlocks(rel: string): string[] {
  const text = read(rel)
  if (/\.(ts|tsx|mts|js|mjs)$/.test(rel)) {
    const blocks: string[] = []
    let lastEnd = -1
    for (const [pos, end] of scriptComments(rel, text)) {
      const body = text
        .slice(pos, end)
        .replace(/^\s*(\/\/|\/\*+|\*+\/|\*)[ \t]?/gm, '')
      if (lastEnd >= 0 && /^[ \t]*\n[ \t]*$/.test(text.slice(lastEnd, pos))) {
        blocks[blocks.length - 1] += ` ${body}`
      } else {
        blocks.push(body)
      }
      lastEnd = end
    }
    return blocks
  }
  if (rel.endsWith('.css')) {
    return (text.match(/\/\*[\s\S]*?\*\//g) ?? []).map((c) =>
      c.replace(/^\s*(\/\*+|\*+\/|\*)[ \t]?/gm, ''),
    )
  }
  const marker = LINE_COMMENT.find(([ext]) => ext.test(rel))?.[1]
  if (!marker) {
    return []
  }
  const blocks: string[] = []
  let open = false
  for (const line of text.split('\n')) {
    if (marker.test(line)) {
      const body = line.replace(marker, '')
      if (open) {
        blocks[blocks.length - 1] += ` ${body}`
      } else {
        blocks.push(body)
      }
      open = true
    } else {
      open = false
    }
  }
  return blocks
}

const markdown = files.filter((f) => f.endsWith('.md'))
const code = files.filter((f) =>
  /\.(ts|tsx|mts|js|mjs|css|sql|sh|ya?ml|toml)$/.test(f),
)

// Lee todos los archivos del repo: con la suite entera en paralelo pasa de los 5 s por defecto.
describe('los docs no citan lo que no existe', { timeout: 60_000 }, () => {
  it('ningún enlace relativo está roto, ni su ancla', () => {
    const broken: string[] = []
    for (const rel of markdown) {
      const text = read(rel)
        .replace(/```[\s\S]*?```/g, '')
        .replace(/`[^`\n]*`/g, '')
      for (const m of text.matchAll(
        /\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)/g,
      )) {
        const target = m[1] ?? ''
        if (/^[a-z]+:/i.test(target) || target.startsWith('<')) {
          continue
        }
        const [file = '', anchor] = target.split('#')
        const dest =
          file === ''
            ? rel
            : path.posix.join(path.posix.dirname(rel), decodeURI(file))
        if (!exists(dest.replace(/\/$/, ''))) {
          broken.push(`${rel}: enlace roto a ${target}`)
        } else if (
          anchor !== undefined &&
          dest.endsWith('.md') &&
          !GENERATED.includes(dest) &&
          !anchors(dest).has(decodeURIComponent(anchor))
        ) {
          broken.push(`${rel}: el ancla de ${target} no existe`)
        }
      }
    }
    expect(broken).toEqual([])
  })

  it('ninguna mención de un doc en un .md apunta a la nada', () => {
    const broken = markdown.flatMap((rel) => brokenMentions(rel, read(rel)))
    expect(broken).toEqual([])
  })

  it('ningún comentario de código cita un doc, una fecha o una sección que no existe', () => {
    const broken = code.flatMap((rel) =>
      commentBlocks(rel).flatMap((block) => brokenMentions(rel, block)),
    )
    expect(broken).toEqual([])
  })
})
