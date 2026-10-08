/**
 * Analizador estático de migraciones para la red «anon cerrado»
 * (`anon-grants.test.ts`). Lee SQL, no la base: no depende del entorno que
 * levantó el stack local ni de lo que Supabase alojado conceda por defecto.
 *
 * Regla de diseño: **no puede dar falsos verdes.** Lo que no sabe decidir
 * (un bloque `DO` que arma DDL o permisos, un `REVOKE` parcial, una sobrecarga
 * ambigua, una comilla sin cerrar) se devuelve como violación con su motivo, no
 * se ignora. Un falso rojo se arregla leyendo el motivo; un falso verde es la
 * red apagada.
 *
 * Qué exige, por archivo:
 *  - cada `CREATE TABLE` de `public`: un `REVOKE ALL … FROM anon` posterior;
 *  - cada `CREATE FUNCTION/PROCEDURE` de `public` salvo las que devuelven
 *    `trigger`: ídem (`ALL` o `EXECUTE`), con la misma firma (nombre + aridad);
 *  - cada `CREATE POLICY`: `TO` explícito, sin `public` ni `anon` (salvo las
 *    `RESTRICTIVE` de `RESTRICTIVE_PUBLIC_EXCEPTIONS`, por nombre exacto).
 *
 * Un `CREATE OR REPLACE` cuenta como `CREATE`: repite su REVOKE (las ACL se
 * conservan al reemplazar, pero esta red no ve la migración original). Y no
 * hay REVOKE por `DO` dinámico: es indecidible y por lo tanto falla.
 *
 * «Alcanza a anon» = `anon` nombrado en el `FROM`. `FROM PUBLIC` solo NO vale:
 * en Supabase alojado `anon` recibe sus privilegios por `ALTER DEFAULT
 * PRIVILEGES`, como rol, y un `REVOKE … FROM PUBLIC` no los toca.
 * Un `GRANT … TO anon|PUBLIC` posterior sobre el mismo objeto reabre el hueco y
 * también es violación.
 */

export interface AnonViolation {
  file: string
  /** Línea (1-based) donde empieza la sentencia. */
  line: number
  kind:
    | 'table-sin-revoke'
    | 'function-sin-revoke'
    | 'policy-sin-to'
    | 'policy-abierta'
    | 'reabre-anon'
    | 'indecidible'
  statement: string
  reason: string
  /**
   * El objeto en falta, en la forma de `objectKey`: `public.tabla`,
   * `public.funcion/aridad` o `schema.tabla: política`. Vacío en lo indecidible.
   */
  object?: string
  /** En `reabre-anon`: la sentencia que vuelve a abrirlo. */
  reopenedBy?: string
}

interface Statement {
  /** Texto con comentarios fuera, literales en `''` y cuerpos `$$` vacíos. */
  masked: string
  /** Cuerpos entre `$tag$…$tag$` y literales, para detectar DDL dinámico. */
  inner: string
  line: number
}

// ───────────────────────── tokenizador ─────────────────────────

/** Parte el SQL en sentencias respetando comentarios, literales y `$$`. */
export function splitStatements(sql: string): {
  statements: Statement[]
  error: { line: number; reason: string } | null
} {
  const statements: Statement[] = []
  let masked = ''
  let inner = ''
  let line = 1
  let stmtLine = 1
  let i = 0
  const n = sql.length

  const flush = (): void => {
    if (masked.trim() !== '') {
      statements.push({ masked: masked.trim(), inner, line: stmtLine })
    }
    masked = ''
    inner = ''
  }
  const bump = (text: string): void => {
    for (const ch of text) {
      if (ch === '\n') {
        line++
      }
    }
  }
  const begin = (): void => {
    if (masked.trim() === '') {
      stmtLine = line
    }
  }

  while (i < n) {
    const c = sql[i] as string
    const two = sql.slice(i, i + 2)

    if (two === '--') {
      const end = sql.indexOf('\n', i)
      i = end === -1 ? n : end
      masked += ' '
      continue
    }
    if (two === '/*') {
      let depth = 1
      let j = i + 2
      while (j < n && depth > 0) {
        if (sql.slice(j, j + 2) === '/*') {
          depth++
          j += 2
        } else if (sql.slice(j, j + 2) === '*/') {
          depth--
          j += 2
        } else {
          j++
        }
      }
      if (depth > 0) {
        return {
          statements,
          error: { line, reason: 'comentario /* … */ sin cerrar' },
        }
      }
      bump(sql.slice(i, j))
      i = j
      masked += ' '
      continue
    }
    if (c === "'") {
      begin()
      const escaped = /[eE]$/.test(masked) && !/\w[eE]$/.test(masked)
      let j = i + 1
      let closed = false
      while (j < n) {
        if (escaped && sql[j] === '\\') {
          j += 2
          continue
        }
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            j += 2
            continue
          }
          closed = true
          break
        }
        j++
      }
      if (!closed) {
        return {
          statements,
          error: { line, reason: "literal ' sin cerrar" },
        }
      }
      inner += ` ${sql.slice(i + 1, j)} `
      bump(sql.slice(i, j + 1))
      i = j + 1
      masked += "''"
      continue
    }
    if (c === '"') {
      begin()
      const end = sql.indexOf('"', i + 1)
      if (end === -1) {
        return {
          statements,
          error: { line, reason: 'identificador " sin cerrar' },
        }
      }
      masked += sql.slice(i, end + 1)
      i = end + 1
      continue
    }
    if (c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i))
      if (m) {
        begin()
        const tag = m[0]
        const end = sql.indexOf(tag, i + tag.length)
        if (end === -1) {
          return {
            statements,
            error: { line, reason: `cuerpo ${tag} sin cerrar` },
          }
        }
        inner += ` ${sql.slice(i + tag.length, end)} `
        bump(sql.slice(i, end + tag.length))
        i = end + tag.length
        masked += '$$'
        continue
      }
    }
    if (c === ';') {
      flush()
      i++
      continue
    }
    begin()
    if (c === '\n') {
      line++
    }
    masked += c
    i++
  }
  flush()
  return { statements, error: null }
}

// ───────────────────────── identificadores ─────────────────────────

interface QName {
  schema: string | null
  name: string
}

/** `a`, `"A"`, `s.a`, `"s"."a"` → partes normalizadas (sin comillas, minúsculas si no iban entre comillas). */
function parseQName(text: string): { q: QName; rest: string } | null {
  const re = /^\s*(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_$]*))/
  const parts: string[] = []
  let rest = text
  for (;;) {
    const m = re.exec(rest)
    if (!m) {
      return null
    }
    parts.push(m[1] ?? (m[2] as string).toLowerCase())
    rest = rest.slice(m[0].length)
    const dot = /^\s*\./.exec(rest)
    if (!dot) {
      break
    }
    rest = rest.slice(dot[0].length)
  }
  if (parts.length > 3) {
    return null
  }
  const name = parts[parts.length - 1] as string
  const schema = parts.length >= 2 ? (parts[parts.length - 2] as string) : null
  return { q: { schema, name }, rest }
}

const isPublic = (q: QName): boolean =>
  q.schema === null || q.schema === 'public'

/** Parte por comas de primer nivel (paréntesis y corchetes anidados no cuentan). */
function splitTopLevel(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of text) {
    if (ch === '(' || ch === '[') {
      depth++
    } else if (ch === ')' || ch === ']') {
      depth--
    }
    if (ch === ',' && depth === 0) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter((s) => s !== '')
}

/** Contenido del primer paréntesis balanceado, y lo que queda tras él. */
function takeParens(text: string): { inside: string; rest: string } | null {
  const start = text.indexOf('(')
  if (start === -1) {
    return null
  }
  let depth = 0
  for (let k = start; k < text.length; k++) {
    if (text[k] === '(') {
      depth++
    } else if (text[k] === ')') {
      depth--
      if (depth === 0) {
        return {
          inside: text.slice(start + 1, k),
          rest: text.slice(k + 1),
        }
      }
    }
  }
  return null
}

// ───────────────────────── objetos creados ─────────────────────────

interface TableObj {
  kind: 'table'
  q: QName
  line: number
  text: string
}
interface FuncObj {
  kind: 'function'
  q: QName
  arity: number
  /** Firma normalizada de tipos, para detectar sobrecargas ambiguas. */
  sig: string
  line: number
  text: string
}
type Obj = TableObj | FuncObj

const short = (s: string): string => s.replace(/\s+/g, ' ').slice(0, 110)
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** `public.tabla`, `public.funcion/aridad` o `schema.tabla: política`. */
export function objectKey(
  o:
    | { kind: 'table'; q: QName }
    | { kind: 'function'; q: QName; arity: number }
    | { kind: 'policy'; table: QName; name: string },
): string {
  if (o.kind === 'policy') {
    return `${o.table.schema ?? 'public'}.${o.table.name}: ${o.name}`
  }
  const base = `${o.q.schema ?? 'public'}.${o.q.name}`
  return o.kind === 'function' ? `${base}/${o.arity}` : base
}

// ───────────────────────── GRANT / REVOKE ─────────────────────────

interface AclTarget {
  /** `all-in-schema`: `ON ALL TABLES|FUNCTIONS IN SCHEMA public`. */
  kind: 'table' | 'function' | 'other'
  allInSchema: boolean
  schemaWide?: string
  names: { q: QName; arity: number | null }[]
}

interface Acl {
  verb: 'grant' | 'revoke'
  privs: string
  target: AclTarget
  grantees: string[]
  /** `REVOKE GRANT OPTION FOR …` no quita el privilegio, solo la opción. */
  grantOptionOnly: boolean
}

function parseGranteeList(text: string): string[] {
  return splitTopLevel(text).map((g) => {
    const cleaned = g.replace(/^GROUP\s+/i, '').trim()
    const m = /^(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_$]*))/.exec(cleaned)
    return m ? (m[1] ?? (m[2] as string).toLowerCase()) : cleaned
  })
}

function parseAcl(masked: string): Acl | 'unparsed' | null {
  const head = /^(GRANT|REVOKE)\b/i.exec(masked)
  if (!head) {
    return null
  }
  const verb = head[1]?.toLowerCase() as 'grant' | 'revoke'
  let body = masked.slice(head[0].length)
  let grantOptionOnly = false
  const go = /^\s*GRANT\s+OPTION\s+FOR\b/i.exec(body)
  if (go) {
    grantOptionOnly = true
    body = body.slice(go[0].length)
  }
  // Privilegios hasta ON (los de columna `SELECT (a, b)` llevan paréntesis).
  const onIdx = body.search(/\bON\b/i)
  if (onIdx === -1) {
    return 'unparsed'
  }
  const privs = body.slice(0, onIdx).trim().replace(/\s+/g, ' ').toUpperCase()
  let rest = body.slice(onIdx + 2)
  const sep = verb === 'grant' ? /\bTO\b/i : /\bFROM\b/i
  // El separador es el último TO/FROM de primer nivel: los argumentos de una
  // función no contienen TO/FROM salvo un tipo raro; se busca fuera de parens.
  let depth = 0
  let sepAt = -1
  for (let k = 0; k < rest.length; k++) {
    const ch = rest[k]
    if (ch === '(') {
      depth++
    } else if (ch === ')') {
      depth--
    } else if (depth === 0 && /\s/.test(ch as string)) {
      const m = sep.exec(rest.slice(k))
      if (m && m.index === 1) {
        sepAt = k + 1
        break
      }
    }
  }
  if (sepAt === -1) {
    return 'unparsed'
  }
  const targetText = rest.slice(0, sepAt).trim()
  const granteeText = rest
    .slice(sepAt)
    .replace(/^(?:TO|FROM)\b/i, '')
    .replace(
      /\b(?:WITH\s+GRANT\s+OPTION|CASCADE|RESTRICT|GRANTED\s+BY\s+\S+)\s*$/i,
      '',
    )
    .trim()
  rest = targetText

  const all =
    /^ALL\s+(TABLES|FUNCTIONS|PROCEDURES|ROUTINES|SEQUENCES)\s+IN\s+SCHEMA\s+(.+)$/i.exec(
      rest,
    )
  let target: AclTarget
  if (all) {
    const what = (all[1] as string).toUpperCase()
    const schemas = splitTopLevel(all[2] as string).map(
      (s) => parseQName(s)?.q.name ?? s,
    )
    target = {
      kind:
        what === 'TABLES'
          ? 'table'
          : what === 'SEQUENCES'
            ? 'other'
            : 'function',
      allInSchema: true,
      schemaWide: schemas.join(','),
      names: schemas.map((s) => ({ q: { schema: s, name: '*' }, arity: null })),
    }
  } else {
    const obj =
      /^(TABLE|FUNCTION|PROCEDURE|ROUTINE|SEQUENCE|SCHEMA|DATABASE|DOMAIN|LANGUAGE|TYPE|FOREIGN\s+(?:DATA\s+WRAPPER|SERVER)|LARGE\s+OBJECT|PARAMETER|TABLESPACE)\b\s*([\s\S]*)$/i.exec(
        rest,
      )
    const kindWord = obj ? (obj[1] as string).toUpperCase() : 'TABLE'
    const list = obj ? (obj[2] as string) : rest
    const kind: AclTarget['kind'] =
      kindWord === 'TABLE'
        ? 'table'
        : kindWord === 'FUNCTION' ||
            kindWord === 'PROCEDURE' ||
            kindWord === 'ROUTINE'
          ? 'function'
          : 'other'
    const names: AclTarget['names'] = []
    for (const item of splitTopLevel(list)) {
      const qn = parseQName(item)
      if (!qn) {
        return 'unparsed'
      }
      let arity: number | null = null
      if (kind === 'function') {
        const p = takeParens(qn.rest)
        if (p) {
          arity = p.inside.trim() === '' ? 0 : splitTopLevel(p.inside).length
        }
      }
      names.push({ q: qn.q, arity })
    }
    target = { kind, allInSchema: false, names }
  }
  return {
    verb,
    privs,
    target,
    grantees: parseGranteeList(granteeText),
    grantOptionOnly,
  }
}

const reachesAnon = (grantees: string[]): boolean => grantees.includes('anon')
const opensAnon = (grantees: string[]): boolean =>
  grantees.includes('anon') || grantees.includes('public')

function aclMatches(acl: Acl, obj: Obj): boolean {
  if (acl.target.kind !== (obj.kind === 'table' ? 'table' : 'function')) {
    return false
  }
  if (acl.target.allInSchema) {
    return (acl.target.schemaWide ?? '').split(',').includes('public')
  }
  return acl.target.names.some(({ q, arity }) => {
    if (q.name !== obj.q.name || !isPublic(q)) {
      return false
    }
    return obj.kind === 'table' || arity === obj.arity
  })
}

// ───────────────────────── CREATE POLICY ─────────────────────────

/**
 * Políticas que SÍ pueden decir `TO PUBLIC`: se aceptan por nombre exacto, en
 * esa tabla y sólo si son `RESTRICTIVE`. Nunca un patrón: cada una es una
 * decisión escrita. Una `RESTRICTIVE` no concede nada, sólo resta filas a todos
 * los roles —`anon` incluido—, y `TO PUBLIC` es justo lo correcto ahí;
 * `trash-policies.sql-parity.test.ts` fija su texto exacto.
 */
export interface RestrictivePublicException {
  policy: string
  table: string
  motivo: string
}

export const RESTRICTIVE_PUBLIC_EXCEPTIONS: readonly RestrictivePublicException[] =
  [
    {
      policy: 'vehicle_transport: vehículo fuera de la papelera',
      table: 'vehicle_transport',
      motivo:
        'hijo RESTRICTIVE de vehicles (papelera §2.2): restringe a todos, anon incluido; el texto exacto lo fija trash-policies.sql-parity',
    },
    {
      policy: 'vehicle_notes: vehículo fuera de la papelera',
      table: 'vehicle_notes',
      motivo:
        'hijo RESTRICTIVE de vehicles (papelera §2.2): restringe a todos, anon incluido; el texto exacto lo fija trash-policies.sql-parity',
    },
    {
      policy: 'vehicle_bodywork: vehículo fuera de la papelera',
      table: 'vehicle_bodywork',
      motivo:
        'hijo RESTRICTIVE de vehicles (papelera §2.2): restringe a todos, anon incluido; el texto exacto lo fija trash-policies.sql-parity',
    },
  ]

function checkPolicy(
  st: Statement,
  file: string,
  exceptions: readonly RestrictivePublicException[],
): AnonViolation[] {
  const v = (
    kind: AnonViolation['kind'],
    reason: string,
    object?: string,
  ): AnonViolation[] => [
    {
      file,
      line: st.line,
      kind,
      statement: short(st.masked),
      reason,
      ...(object != null ? { object } : {}),
    },
  ]
  let rest = st.masked.replace(/^CREATE\s+POLICY\s+/i, '')
  const polName = parseQName(rest)
  if (!polName || !/^\s*ON\b/i.test(polName.rest)) {
    return v('indecidible', 'no se pudo leer «CREATE POLICY nombre ON tabla»')
  }
  rest = polName.rest.replace(/^\s*ON\s+/i, '')
  const tbl = parseQName(rest)
  if (!tbl) {
    return v('indecidible', 'no se pudo leer la tabla de la política')
  }
  const object = objectKey({
    kind: 'policy',
    table: tbl.q,
    name: polName.q.name,
  })
  // Se quitan USING (…) y WITH CHECK (…) para que su contenido no cuente.
  let flat = ''
  let depth = 0
  for (const ch of tbl.rest) {
    if (ch === '(') {
      depth++
    } else if (ch === ')') {
      depth--
    } else if (depth === 0) {
      flat += ch
    }
  }
  if (depth !== 0) {
    return v('indecidible', 'paréntesis desbalanceados en la política')
  }
  const to = /\bTO\b\s+([\s\S]+?)(?=\s+(?:USING|WITH)\b|$)/i.exec(flat)
  if (!to) {
    return v(
      'policy-sin-to',
      'CREATE POLICY sin TO: sin TO vale PUBLIC, o sea también anon',
      object,
    )
  }
  const roles = parseGranteeList(to[1] as string)
  const bad = roles.filter((r) => r === 'public' || r === 'anon')
  const restrictive = /^\s*AS\s+RESTRICTIVE\b/i.test(tbl.rest)
  const excepted =
    restrictive &&
    roles.length === 1 &&
    roles[0] === 'public' &&
    isPublic(tbl.q) &&
    exceptions.some(
      (e) => e.policy === polName.q.name && e.table === tbl.q.name,
    )
  if (bad.length > 0 && !excepted) {
    return v(
      'policy-abierta',
      `TO ${bad.join(', ')}: la política deja pasar a anon`,
      object,
    )
  }
  return []
}

// ───────────────────────── CREATE TABLE / FUNCTION ─────────────────────────

function parseTable(st: Statement): TableObj | 'unparsed' | 'skip' {
  const m =
    /^CREATE\s+(?:(GLOBAL\s+|LOCAL\s+)?(TEMPORARY|TEMP)\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?/i.exec(
      st.masked,
    )
  if (!m) {
    return 'unparsed'
  }
  if (m[2]) {
    return 'skip' // temporal: vive en pg_temp, no en public
  }
  const qn = parseQName(st.masked.slice(m[0].length))
  if (!qn) {
    return 'unparsed'
  }
  if (!isPublic(qn.q)) {
    return 'skip'
  }
  return { kind: 'table', q: qn.q, line: st.line, text: st.masked }
}

function parseFunction(st: Statement): FuncObj | 'unparsed' | 'skip' {
  const m = /^CREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s+/i.exec(
    st.masked,
  )
  if (!m) {
    return 'unparsed'
  }
  const qn = parseQName(st.masked.slice(m[0].length))
  if (!qn) {
    return 'unparsed'
  }
  const p = takeParens(qn.rest)
  if (!p) {
    return 'unparsed'
  }
  if (!isPublic(qn.q)) {
    return 'skip'
  }
  if (
    /\bRETURNS\s+(?:"?pg_catalog"?\s*\.\s*)?"?(?:event_)?trigger"?(?=\s|$)/i.test(
      p.rest,
    )
  ) {
    return 'skip'
  }
  const args = p.inside.trim() === '' ? [] : splitTopLevel(p.inside)
  let arity = 0
  const types: string[] = []
  for (const a of args) {
    if (/^OUT\b/i.test(a)) {
      continue // OUT no entra en la identidad de la función
    }
    arity++
    types.push(
      a
        .replace(/\s+(?:DEFAULT\b|=)[\s\S]*$/i, '')
        .replace(/^(?:IN|INOUT|VARIADIC)\s+/i, '')
        .replace(/"/g, '')
        .replace(/\s+/g, ' ')
        .toLowerCase(),
    )
  }
  return {
    kind: 'function',
    q: qn.q,
    arity,
    sig: types.join(','),
    line: st.line,
    text: st.masked,
  }
}

// ───────────────────────── análisis de un archivo ─────────────────────────

const DDL_IN_STRING =
  /\b(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:UNLOGGED\s+)?(?:TABLE|FUNCTION|PROCEDURE|POLICY)|GRANT|REVOKE|ALTER\s+DEFAULT\s+PRIVILEGES)\b/i

export function checkMigrationSql(
  sql: string,
  file: string,
  exceptions: readonly RestrictivePublicException[] = RESTRICTIVE_PUBLIC_EXCEPTIONS,
): AnonViolation[] {
  const out: AnonViolation[] = []
  const { statements, error } = splitStatements(sql)
  if (error) {
    out.push({
      file,
      line: error.line,
      kind: 'indecidible',
      statement: '',
      reason: `no se pudo tokenizar: ${error.reason}`,
    })
    return out
  }

  const objs: {
    obj: Obj
    revoked: boolean
    reopenedBy?: string
    reopenedByFull?: string
  }[] = []

  for (const st of statements) {
    const t = st.masked
    const note = (
      kind: AnonViolation['kind'],
      reason: string,
      line = st.line,
    ): void => {
      out.push({ file, line, kind, statement: short(t), reason })
    }

    if (/^CREATE\s+POLICY\b/i.test(t)) {
      out.push(...checkPolicy(st, file, exceptions))
    } else if (
      /^CREATE\s+(?:(?:GLOBAL\s+|LOCAL\s+)?(?:TEMP|TEMPORARY)\s+|UNLOGGED\s+)?TABLE\b/i.test(
        t,
      )
    ) {
      const r = parseTable(st)
      if (r === 'unparsed') {
        note('indecidible', 'no se pudo leer el nombre de la tabla')
      } else if (r !== 'skip') {
        objs.push({ obj: r, revoked: false })
      }
    } else if (
      /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\b/i.test(t)
    ) {
      const r = parseFunction(st)
      if (r === 'unparsed') {
        note(
          'indecidible',
          'no se pudo leer nombre/argumentos/RETURNS de la función',
        )
      } else if (r !== 'skip') {
        const twin = objs.find(
          (o) =>
            o.obj.kind === 'function' &&
            o.obj.q.name === r.q.name &&
            o.obj.arity === r.arity &&
            o.obj.sig !== r.sig,
        )
        if (twin) {
          note(
            'indecidible',
            `sobrecarga ambigua: «${r.q.name}» con la misma aridad y tipos distintos en el mismo archivo; el REVOKE no se puede atribuir por aridad`,
          )
        }
        objs.push({ obj: r, revoked: false })
      }
    } else if (/^(?:GRANT|REVOKE)\b/i.test(t)) {
      const acl = parseAcl(t)
      if (acl === 'unparsed') {
        if (/\banon\b|\bpublic\b/i.test(t)) {
          note(
            'indecidible',
            'GRANT/REVOKE que nombra anon/public y no se pudo leer',
          )
        }
      } else if (acl) {
        for (const o of objs) {
          if (!aclMatches(acl, o.obj)) {
            continue
          }
          if (acl.verb === 'revoke' && reachesAnon(acl.grantees)) {
            const full =
              acl.privs === 'ALL' ||
              acl.privs === 'ALL PRIVILEGES' ||
              (o.obj.kind === 'function' && acl.privs === 'EXECUTE')
            if (acl.grantOptionOnly) {
              note(
                'indecidible',
                'REVOKE GRANT OPTION FOR no quita el privilegio',
              )
            } else if (!full) {
              note(
                'indecidible',
                `REVOKE parcial («${acl.privs}») sobre «${o.obj.q.name}»: no se puede garantizar que no quede otro privilegio; usar REVOKE ALL`,
              )
            } else {
              o.revoked = true
              delete o.reopenedBy
              delete o.reopenedByFull
            }
          } else if (acl.verb === 'grant' && opensAnon(acl.grantees)) {
            o.revoked = false
            o.reopenedBy = short(t)
            o.reopenedByFull = oneLine(t)
          }
        }
      }
    } else if (/^DO\b/i.test(t)) {
      if (DDL_IN_STRING.test(st.inner)) {
        note(
          'indecidible',
          'bloque DO con CREATE/GRANT/REVOKE dentro: DDL dinámico que este análisis no puede seguir',
        )
      }
    } else if (
      /^CREATE\s+SCHEMA\b/i.test(t) &&
      /\bCREATE\s+(?:TABLE|VIEW)\b/i.test(t)
    ) {
      note('indecidible', 'CREATE SCHEMA con objetos anidados')
    } else if (/^EXECUTE\b/i.test(t)) {
      note('indecidible', 'EXECUTE suelto')
    }
  }

  for (const { obj, revoked, reopenedBy, reopenedByFull } of objs) {
    if (revoked) {
      continue
    }
    const what = obj.kind === 'table' ? 'tabla' : 'función'
    const object = objectKey(obj)
    if (reopenedBy) {
      out.push({
        file,
        line: obj.line,
        kind: 'reabre-anon',
        statement: short(obj.text),
        reason: `${what} «${obj.q.name}»: un GRANT posterior vuelve a abrirla a anon/public (${reopenedBy})`,
        object,
        ...(reopenedByFull != null ? { reopenedBy: reopenedByFull } : {}),
      })
      continue
    }
    out.push({
      file,
      line: obj.line,
      kind: obj.kind === 'table' ? 'table-sin-revoke' : 'function-sin-revoke',
      statement: short(obj.text),
      object,
      reason:
        obj.kind === 'table'
          ? `tabla «${obj.q.name}» sin «REVOKE ALL ON TABLE … FROM anon» posterior en el mismo archivo`
          : `función «${obj.q.name}»/${obj.arity} sin «REVOKE ALL ON FUNCTION … FROM anon» posterior en el mismo archivo`,
    })
  }
  return out.sort((a, b) => a.line - b.line)
}

export const formatViolation = (v: AnonViolation): string =>
  `${v.file}:${v.line} [${v.kind}] ${v.reason}\n    ${v.statement}`

/**
 * Lo que un archivo CREA y esta red le exige —tablas y funciones de `public`
 * (salvo las de trigger) y políticas—, en la forma de `objectKey`. Sirve para
 * saber qué cubría la red sobre un archivo del historial.
 */
export function createdObjects(sql: string): string[] {
  const { statements, error } = splitStatements(sql)
  if (error) {
    throw new Error(`no se pudo tokenizar: ${error.reason}`)
  }
  const out: string[] = []
  for (const st of statements) {
    const t = st.masked
    if (/^CREATE\s+POLICY\b/i.test(t)) {
      const pol = parseQName(t.replace(/^CREATE\s+POLICY\s+/i, ''))
      const tbl = pol && parseQName(pol.rest.replace(/^\s*ON\s+/i, ''))
      if (!pol || !tbl) {
        throw new Error(`política ilegible: ${short(t)}`)
      }
      out.push(objectKey({ kind: 'policy', table: tbl.q, name: pol.q.name }))
    } else if (
      /^CREATE\s+(?:(?:GLOBAL\s+|LOCAL\s+)?(?:TEMP|TEMPORARY)\s+|UNLOGGED\s+)?TABLE\b/i.test(
        t,
      )
    ) {
      const r = parseTable(st)
      if (r === 'unparsed') {
        throw new Error(`tabla ilegible: ${short(t)}`)
      }
      if (r !== 'skip') {
        out.push(objectKey(r))
      }
    } else if (
      /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\b/i.test(t)
    ) {
      const r = parseFunction(st)
      if (r === 'unparsed') {
        throw new Error(`función ilegible: ${short(t)}`)
      }
      if (r !== 'skip') {
        out.push(objectKey(r))
      }
    }
  }
  return out
}
