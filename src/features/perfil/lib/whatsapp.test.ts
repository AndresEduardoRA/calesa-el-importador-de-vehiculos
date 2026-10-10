import { describe, expect, it } from 'vitest'
import { whatsappFieldValue, whatsappHint, whatsappLinkValue } from './whatsapp'

describe('whatsappFieldValue', () => {
  it('muestra el público cuando lo hay', () => {
    expect(
      whatsappFieldValue({
        public_whatsapp: '+59171234567',
        social_wa: '+59170000000',
      }),
    ).toBe('+59171234567')
  })

  it('cae al social mientras el público es null', () => {
    expect(
      whatsappFieldValue({ public_whatsapp: null, social_wa: '+59170056789' }),
    ).toBe('+59170056789')
  })

  it('sin ninguno de los dos, vacío', () => {
    expect(whatsappFieldValue({ public_whatsapp: null, social_wa: null })).toBe(
      '',
    )
  })
})

describe('whatsappHint', () => {
  it('dice el formato real: país, 8 a 15 dígitos y que se limpia solo', () => {
    const hint = whatsappHint('admin')
    expect(hint).toContain('código de país')
    expect(hint).toContain('8 a 15 dígitos')
    expect(hint).toContain('espacios y guiones se limpian solos')
  })

  it('al asesor le dice que es el número que usa el sitio', () => {
    expect(whatsappHint('advisor')).toContain(
      'Es el número que usa el sitio para contactarte.',
    )
  })

  it('a los demás roles no se lo dice: el sitio no los lista', () => {
    expect(whatsappHint('admin')).not.toContain('usa el sitio')
    expect(whatsappHint('owner')).not.toContain('usa el sitio')
  })
})

describe('whatsappLinkValue', () => {
  it('deja sólo los dígitos', () => {
    expect(whatsappLinkValue('+591 7123-4567')).toBe('59171234567')
    expect(whatsappLinkValue('')).toBe('')
  })
})
