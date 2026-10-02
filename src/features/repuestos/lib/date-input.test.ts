import { describe, expect, it } from 'vitest'
import { formatDateInput, parseDateInput } from './date-input'

describe('parseDateInput', () => {
  it('dd/mm/aaaa, con ceros o sin ellos', () => {
    expect(parseDateInput('05/10/2026')).toEqual({
      ok: true,
      iso: '2026-10-05',
    })
    expect(parseDateInput('5/1/2026')).toEqual({ ok: true, iso: '2026-01-05' })
  })

  it('acepta guion y punto, año de dos cifras (20aa) y el ISO', () => {
    expect(parseDateInput('05-10-2026')).toEqual({
      ok: true,
      iso: '2026-10-05',
    })
    expect(parseDateInput('05.10.26')).toEqual({ ok: true, iso: '2026-10-05' })
    expect(parseDateInput('2026-10-05')).toEqual({
      ok: true,
      iso: '2026-10-05',
    })
  })

  it('vacío borra el valor', () => {
    expect(parseDateInput('')).toEqual({ ok: true, iso: null })
    expect(parseDateInput('   ')).toEqual({ ok: true, iso: null })
  })

  it('rechaza lo que no existe en el calendario o no es una fecha', () => {
    for (const bad of [
      '31/02/2026',
      '32/01/2026',
      '1/13/2026',
      'hoy',
      '2026/10/05',
      '5/10',
    ]) {
      expect(parseDateInput(bad)).toMatchObject({ ok: false })
    }
  })

  it('el 29 de febrero sólo en bisiestos', () => {
    expect(parseDateInput('29/02/2028')).toEqual({
      ok: true,
      iso: '2028-02-29',
    })
    expect(parseDateInput('29/02/2027')).toMatchObject({ ok: false })
  })
})

describe('formatDateInput', () => {
  it('ida y vuelta con parseDateInput', () => {
    expect(formatDateInput('2026-10-05')).toBe('05/10/2026')
    const parsed = parseDateInput(formatDateInput('2026-10-05'))
    expect(parsed).toEqual({ ok: true, iso: '2026-10-05' })
  })

  it('lo que no es fecha queda vacío', () => {
    expect(formatDateInput(null)).toBe('')
    expect(formatDateInput('basura')).toBe('')
  })
})
