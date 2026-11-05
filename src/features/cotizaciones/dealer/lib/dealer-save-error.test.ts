import { describe, expect, it } from 'vitest'
import { dealerSaveErrorMessage } from './dealer-save-error'

describe('dealerSaveErrorMessage', () => {
  it('traduce la FK de la ficha a un mensaje que se entiende', () => {
    const msg = dealerSaveErrorMessage({
      code: '23503',
      message:
        'insert or update on table "quotes" violates foreign key constraint "quotes_dealer_vehicle_fkey"',
    })
    expect(msg).toMatch(/ficha del catálogo dealer ya no existe/)
    expect(msg).not.toMatch(/constraint/)
  })

  it('no toca una FK de otra columna ni otros códigos', () => {
    const other = {
      code: '23503',
      message: 'violates foreign key constraint "quotes_lead_id_fkey"',
    }
    expect(dealerSaveErrorMessage(other)).toBe(other.message)
    expect(dealerSaveErrorMessage({ code: '23514', message: 'boom' })).toBe(
      'boom',
    )
    expect(dealerSaveErrorMessage({ message: 'sin código' })).toBe('sin código')
  })
})
