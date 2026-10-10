import { describe, expect, it } from 'vitest'

import {
  normalizePublicWhatsapp,
  PUBLIC_WHATSAPP_RE,
} from '@/features/configuracion/lib/public-profile'
import { readMigration } from './catalog'

/**
 * 20261010120000: un solo WhatsApp por persona. La migración copia `social_wa` normalizado a
 * `public_whatsapp` donde este es null (docs/DECISIONES.md, 2026-10-10).
 *
 * La normalización y el formato de la migración se escriben en SQL y en TypeScript
 * (`normalizePublicWhatsapp`, `PUBLIC_WHATSAPP_RE`): lo que se fija acá es que sigan siendo los mismos,
 * y que la migración no toque lo que dice no tocar. El comportamiento sobre filas lo probó la
 * corrida contra la base local (ver el reporte del cambio).
 *
 * Texto de la migración, no catálogo: no necesita la base levantada.
 */

const FILE = '20261010120000_whatsapp_unificado.sql'
const migration = readMigration(FILE)
const code = migration
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')

/** La clase de caracteres que quita la migración, tal cual está escrita en el SQL. */
const SQL_CLASS = /regexp_replace\(\s*social_wa,\s*'(\[[^']+\])'/.exec(
  code,
)?.[1]

describe('la migración', () => {
  it('es un solo BEGIN … COMMIT, un solo UPDATE sobre profiles, sin EXECUTE format', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code.match(/\bUPDATE\b/g)).toHaveLength(1)
    expect(code).toMatch(/UPDATE public\.profiles\b/)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('sólo escribe public_whatsapp y sólo donde es null: no pisa un valor ni toca social_wa', () => {
    const set = /\bSET\b([\s\S]*?)\bWHERE\b/.exec(code)?.[1] ?? ''
    expect(set).toMatch(/^\s*public_whatsapp\s*=/)
    expect(set.match(/\w+\s*=/g)).toHaveLength(1)
    expect(code).toMatch(/\bWHERE\s+public_whatsapp IS NULL\b/)
    expect(code).toMatch(/\bAND\s+social_wa IS NOT NULL\b/)
  })

  it('exige el mismo formato que profiles_public_whatsapp_chk', () => {
    expect(code).toContain(`~ '${PUBLIC_WHATSAPP_RE.source}'`)
  })

  it('quita los mismos caracteres que normalizePublicWhatsapp', () => {
    expect(SQL_CLASS).toBeDefined()
    // La clase de Postgres usa \uXXXX y \s, igual que una RegExp de JS con el flag `u`
    // (salvo `\s`, que acá es el de JS: es lo que se compara).
    const sql = new RegExp(
      SQL_CLASS!.replace(/\\u([0-9a-f]{4})/gi, '\\u$1'),
      'u',
    )
    const probes = [
      ' ',
      '\t',
      '\n',
      ' ',
      ' ',
      ' ',
      '　',
      '﻿',
      '-',
      '‐',
      '‒',
      '–',
      '—',
      '―',
      '(',
      ')',
      '+',
      '.',
      'a',
      '5',
      '‖',
      ' ',
    ]
    for (const ch of probes) {
      expect(sql.test(ch), `U+${ch.codePointAt(0)!.toString(16)}`).toBe(
        normalizePublicWhatsapp(ch) === '',
      )
    }
  })
})
