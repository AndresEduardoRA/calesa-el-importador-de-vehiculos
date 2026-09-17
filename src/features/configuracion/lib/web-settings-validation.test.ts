import { describe, expect, it } from 'vitest'
import {
  validateWebSettingsInput,
  type WebSettingsInput,
} from '@/features/configuracion/lib/web-settings-validation'

function makeInput(
  overrides: Partial<WebSettingsInput> = {},
): WebSettingsInput {
  return {
    site_name: 'El Importador de Vehículos',
    whatsapp_fallback: '',
    office_address: '',
    office_city: '',
    office_hours: '',
    facebook_url: '',
    tiktok_url: '',
    legal_business_name: '',
    tax_id: '',
    // Mismo default que la base: `NOT NULL DEFAULT true` en las 4 columnas.
    show_usa: true,
    show_china: true,
    show_office: true,
    show_prices_bob: true,
    // Mismo default que la base: `NOT NULL DEFAULT false` (docs/precio-publico.md §7).
    show_price_ranges: false,
    // Mismo default que la base: `NOT NULL DEFAULT 0.15` en las 3 columnas.
    price_range_slack_usa: 0.15,
    price_range_slack_china: 0.15,
    price_range_slack_office: 0.15,
    ...overrides,
  }
}

describe('validateWebSettingsInput', () => {
  it('convierte los campos opcionales vacíos o con sólo espacios a null', () => {
    const result = validateWebSettingsInput(
      makeInput({ office_address: '   ', office_city: '', office_hours: '  ' }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.office_address).toBeNull()
      expect(result.data.office_city).toBeNull()
      expect(result.data.office_hours).toBeNull()
    }
  })

  it('rechaza un site_name vacío', () => {
    const result = validateWebSettingsInput(
      makeInput({ site_name: '   ' }),
      null,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/nombre del sitio/)
    }
  })

  it('rechaza un WhatsApp sin "+"', () => {
    const result = validateWebSettingsInput(
      makeInput({ whatsapp_fallback: '59171234567' }),
      null,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/WhatsApp/)
    }
  })

  it('normaliza un WhatsApp con espacios y guiones en vez de rechazarlo', () => {
    const result = validateWebSettingsInput(
      makeInput({ whatsapp_fallback: '+591 7123-4567' }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.whatsapp_fallback).toBe('+59171234567')
    }
  })

  it('rechaza vaciar un WhatsApp ya cargado', () => {
    const result = validateWebSettingsInput(
      makeInput({ whatsapp_fallback: '' }),
      '+59170000000',
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/no vaciar/)
    }
  })

  it('acepta cambiar un WhatsApp ya cargado por uno nuevo válido', () => {
    const result = validateWebSettingsInput(
      makeInput({ whatsapp_fallback: '+59171234567' }),
      '+59170000000',
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.whatsapp_fallback).toBe('+59171234567')
    }
  })

  it('rechaza una URL de Facebook de otro dominio', () => {
    const result = validateWebSettingsInput(
      makeInput({ facebook_url: 'https://example.com/elimportador' }),
      null,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/Facebook/)
    }
  })

  it('acepta una URL de Facebook válida y la deja pasar tal cual', () => {
    const result = validateWebSettingsInput(
      makeInput({
        facebook_url: 'https://www.facebook.com/elimportadordevehiculos',
      }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.facebook_url).toBe(
        'https://www.facebook.com/elimportadordevehiculos',
      )
    }
  })

  it('valida el caso completo de éxito con todos los campos cargados', () => {
    const result = validateWebSettingsInput(
      makeInput({
        whatsapp_fallback: '+59171234567',
        office_address: 'Av. Banzer 3er anillo #450',
        office_city: 'Santa Cruz de la Sierra',
        office_hours: 'Lunes a sábado, 8:30 a 18:30',
        facebook_url: 'https://www.facebook.com/elimportadordevehiculos',
        tiktok_url: 'https://www.tiktok.com/@elimportadorvehiculosbo',
        legal_business_name: 'Importadora de Vehículos S.R.L.',
        tax_id: '1234567890',
      }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toEqual({
        site_name: 'El Importador de Vehículos',
        whatsapp_fallback: '+59171234567',
        office_address: 'Av. Banzer 3er anillo #450',
        office_city: 'Santa Cruz de la Sierra',
        office_hours: 'Lunes a sábado, 8:30 a 18:30',
        facebook_url: 'https://www.facebook.com/elimportadordevehiculos',
        tiktok_url: 'https://www.tiktok.com/@elimportadorvehiculosbo',
        legal_business_name: 'Importadora de Vehículos S.R.L.',
        tax_id: '1234567890',
        show_usa: true,
        show_china: true,
        show_office: true,
        show_prices_bob: true,
        show_price_ranges: false,
        price_range_slack_usa: 0.15,
        price_range_slack_china: 0.15,
        price_range_slack_office: 0.15,
      })
    }
  })

  it('deja pasar los 4 interruptores de vitrina prendidos', () => {
    const result = validateWebSettingsInput(makeInput(), null)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.show_usa).toBe(true)
      expect(result.data.show_china).toBe(true)
      expect(result.data.show_office).toBe(true)
      expect(result.data.show_prices_bob).toBe(true)
    }
  })

  it('deja pasar los 4 interruptores de vitrina apagados: no hay regla que los rechace', () => {
    const result = validateWebSettingsInput(
      makeInput({
        show_usa: false,
        show_china: false,
        show_office: false,
        show_prices_bob: false,
      }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.show_usa).toBe(false)
      expect(result.data.show_china).toBe(false)
      expect(result.data.show_office).toBe(false)
      expect(result.data.show_prices_bob).toBe(false)
    }
  })

  it('acepta los bordes 0 y 1 de la holgura', () => {
    const result = validateWebSettingsInput(
      makeInput({
        price_range_slack_usa: 0,
        price_range_slack_china: 1,
        price_range_slack_office: 0.5,
      }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.price_range_slack_usa).toBe(0)
      expect(result.data.price_range_slack_china).toBe(1)
      expect(result.data.price_range_slack_office).toBe(0.5)
    }
  })

  it('rechaza una holgura fuera de [0, 1], por origen', () => {
    const result = validateWebSettingsInput(
      makeInput({ price_range_slack_usa: 1.5, price_range_slack_china: -0.1 }),
      null,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/holgura de USA/)
      expect(result.errors.join(' ')).toMatch(/holgura de China/)
    }
  })

  it('rechaza una holgura no numérica', () => {
    const result = validateWebSettingsInput(
      makeInput({ price_range_slack_office: NaN }),
      null,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/holgura de Oficina/)
    }
  })

  it('preserva campo por campo una mezcla de interruptores de vitrina', () => {
    const result = validateWebSettingsInput(
      makeInput({ show_usa: true, show_china: false, show_office: false }),
      null,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.show_usa).toBe(true)
      expect(result.data.show_china).toBe(false)
      expect(result.data.show_office).toBe(false)
      expect(result.data.show_prices_bob).toBe(true)
    }
  })
})
