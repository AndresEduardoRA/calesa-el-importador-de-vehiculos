import { describe, expect, it } from 'vitest'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'
import { DEALER_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/dealer'
import { CHINA_CARD_TEMPLATE_V1 } from './china'
import { USA_CARD_TEMPLATE_V1 } from './usa'
import { OFFICE_CARD_TEMPLATE_V1 } from './office'
import { DEALER_CARD_TEMPLATE_V1, DEALER_CARD_TEMPLATE_V2 } from './dealer'

/**
 * El hueco de verificación de la etapa 4-5: nada corría `validateCardDefinition`
 * contra las cuatro semillas reales. Es exactamente el test que habría atrapado
 * el bug de doble validación de las filas de totales (ver el comentario de
 * `checkFixedRowCells`/`checkFixedRow` en `card-template-validate.ts`) —
 * `resolveCardTemplate` sólo corre el validador en tiempo de lectura y
 * devuelve `null` si falla (hoy: `CardTemplateUnavailable`, visible; antes
 * de la etapa 6, el componente legado, en silencio), así que un error acá
 * podía pasar desapercibido hasta producción.
 */
describe('validateCardDefinition contra las cuatro semillas v1', () => {
  it('china', () => {
    const { errors } = validateCardDefinition(
      CHINA_CARD_TEMPLATE_V1,
      Object.keys(CHINA_CARD_VARIABLES),
      'china',
    )
    expect(errors).toEqual([])
  })

  it('usa', () => {
    const { errors } = validateCardDefinition(
      USA_CARD_TEMPLATE_V1,
      Object.keys(USA_CARD_VARIABLES),
      'usa',
    )
    expect(errors).toEqual([])
  })

  it('office', () => {
    const { errors } = validateCardDefinition(
      OFFICE_CARD_TEMPLATE_V1,
      Object.keys(OFFICE_CARD_VARIABLES),
      'office',
    )
    expect(errors).toEqual([])
  })

  it.each([
    ['dealer v1', DEALER_CARD_TEMPLATE_V1],
    ['dealer v2', DEALER_CARD_TEMPLATE_V2],
  ])('%s', (_label, definition) => {
    const { errors } = validateCardDefinition(
      definition,
      Object.keys(DEALER_CARD_VARIABLES),
      'dealer',
    )
    expect(errors).toEqual([])
  })
})
