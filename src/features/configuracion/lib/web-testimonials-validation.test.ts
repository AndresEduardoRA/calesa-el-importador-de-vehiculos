import { describe, expect, it } from 'vitest'
import {
  canPublishWebTestimonial,
  isWebTestimonialConsentChannel,
  validateConsentChannel,
  validateConsentFields,
  validateConsentGivenAt,
  validatePhotoRequiresScope,
  validateScopeTransition,
  validateWebTestimonialContent,
  type WebTestimonialConsentInput,
  type WebTestimonialConsentScope,
  type WebTestimonialConsentState,
  type WebTestimonialContentInput,
} from './web-testimonials-validation'

const NOW = new Date('2026-09-11T12:00:00Z')

function content(
  overrides: Partial<WebTestimonialContentInput> = {},
): WebTestimonialContentInput {
  return {
    clientName: 'María Fernández',
    city: 'La Paz',
    quote: 'Excelente servicio, todo tal cual prometido.',
    vehicleLabel: 'Toyota Hilux 2020',
    ...overrides,
  }
}

function consent(
  overrides: Partial<WebTestimonialConsentInput> = {},
): WebTestimonialConsentInput {
  return {
    givenBy: 'María Fernández',
    givenAt: '2026-09-10',
    channel: 'whatsapp',
    ...overrides,
  }
}

function scope(
  overrides: Partial<WebTestimonialConsentScope> = {},
): WebTestimonialConsentScope {
  return { city: false, photo: false, vehicle: false, ...overrides }
}

describe('validateWebTestimonialContent', () => {
  it('rechaza el nombre del cliente en blanco', () => {
    const result = validateWebTestimonialContent(content({ clientName: '' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain(
        'El nombre del cliente no puede quedar vacío',
      )
    }
  })

  it('rechaza el texto en blanco', () => {
    const result = validateWebTestimonialContent(content({ quote: '   ' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('El texto no puede quedar vacío')
    }
  })

  it('normaliza ciudad/vehículo vacíos a null y conserva contenido con espacios recortados', () => {
    const result = validateWebTestimonialContent(
      content({ city: '  ', vehicleLabel: '  Toyota Hilux  ' }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.city).toBeNull()
      expect(result.data.vehicle_label).toBe('Toyota Hilux')
    }
  })
})

describe('validateConsentGivenAt (fecha futura)', () => {
  it('rechaza una fecha futura respecto a `now`', () => {
    expect(validateConsentGivenAt('2026-09-12', NOW)).toBe(
      'La fecha del consentimiento no puede ser futura',
    )
  })

  it('acepta una fecha pasada o de hoy', () => {
    expect(validateConsentGivenAt('2026-09-10', NOW)).toBeNull()
  })

  it('rechaza una fecha vacía o inválida', () => {
    expect(validateConsentGivenAt('', NOW)).not.toBeNull()
    expect(validateConsentGivenAt('no-es-una-fecha', NOW)).toBe(
      'La fecha del consentimiento no es válida',
    )
  })
})

describe('validateConsentChannel / isWebTestimonialConsentChannel (canal ajeno)', () => {
  it('rechaza un canal que no está en web_testimonials_consent_channel_chk', () => {
    expect(isWebTestimonialConsentChannel('telepatia')).toBe(false)
    expect(validateConsentChannel('telepatia')).toBe(
      'El canal no es uno de los permitidos',
    )
  })

  it('acepta los seis canales permitidos', () => {
    for (const c of [
      'whatsapp',
      'llamada',
      'presencial',
      'email',
      'formulario',
      'otro',
    ]) {
      expect(isWebTestimonialConsentChannel(c)).toBe(true)
      expect(validateConsentChannel(c)).toBeNull()
    }
  })
})

describe('validateConsentFields', () => {
  it('rechaza quién autorizó en blanco', () => {
    const result = validateConsentFields(consent({ givenBy: '  ' }), NOW)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('Falta quién autorizó el testimonio')
    }
  })

  it('acumula los tres errores si los tres campos son inválidos', () => {
    const result = validateConsentFields(
      { givenBy: '', givenAt: '2026-09-12', channel: 'telepatia' },
      NOW,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toHaveLength(3)
    }
  })

  it('acepta el trío válido', () => {
    const result = validateConsentFields(consent(), NOW)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.consent_given_by).toBe('María Fernández')
      expect(result.data.consent_channel).toBe('whatsapp')
    }
  })
})

describe('validateScopeTransition (prender una casilla después de guardar)', () => {
  it('rechaza prender una casilla que estaba apagada', () => {
    const errors = validateScopeTransition(
      scope({ photo: false }),
      scope({ photo: true }),
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatch(/foto/)
  })

  it('acepta apagar una casilla que estaba prendida', () => {
    const errors = validateScopeTransition(
      scope({ photo: true }),
      scope({ photo: false }),
    )
    expect(errors).toHaveLength(0)
  })

  it('acepta dejar todo igual', () => {
    const current = scope({ city: true, vehicle: true })
    expect(validateScopeTransition(current, current)).toHaveLength(0)
  })

  it('reporta una casilla por cada intento de prender', () => {
    const errors = validateScopeTransition(
      scope(),
      scope({ city: true, photo: true, vehicle: true }),
    )
    expect(errors).toHaveLength(3)
  })
})

describe('validatePhotoRequiresScope', () => {
  it('rechaza una foto sin el alcance prendido', () => {
    expect(
      validatePhotoRequiresScope(false, 'https://x/foto.webp'),
    ).not.toBeNull()
  })

  it('acepta sin foto aunque el alcance esté apagado', () => {
    expect(validatePhotoRequiresScope(false, null)).toBeNull()
  })

  it('acepta una foto con el alcance prendido', () => {
    expect(validatePhotoRequiresScope(true, 'https://x/foto.webp')).toBeNull()
  })
})

function consentState(
  overrides: Partial<WebTestimonialConsentState> = {},
): WebTestimonialConsentState {
  return {
    consent_given_by: 'María Fernández',
    consent_given_at: '2026-09-10T12:00:00Z',
    consent_channel: 'whatsapp',
    consent_withdrawn_at: null,
    ...overrides,
  }
}

describe('canPublishWebTestimonial', () => {
  it('rechaza publicar sin consentimiento completo', () => {
    const result = canPublishWebTestimonial(
      consentState({ consent_given_by: null }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/consentimiento completo/)
    }
  })

  it('rechaza publicar sin consentimiento en absoluto', () => {
    const result = canPublishWebTestimonial(
      consentState({
        consent_given_by: null,
        consent_given_at: null,
        consent_channel: null,
      }),
    )
    expect(result.ok).toBe(false)
  })

  it('rechaza publicar un testimonio con el consentimiento retirado', () => {
    const result = canPublishWebTestimonial(
      consentState({ consent_withdrawn_at: '2026-09-11T00:00:00Z' }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/retiró su consentimiento/)
    }
  })

  it('acepta publicar con consentimiento completo y vigente', () => {
    expect(canPublishWebTestimonial(consentState())).toEqual({ ok: true })
  })
})
