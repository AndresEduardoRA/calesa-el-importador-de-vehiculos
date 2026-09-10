import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseDateOnly } from '@/lib/dates'
import { DateTimePicker } from './date-time-picker'

/**
 * Modo no controlado (`name` + `defaultValue`, sin `value`/`onChange`): el
 * hidden que emite es lo único que llega a `new FormData(form)`. Renderiza a
 * HTML estático (sin DOM real) porque acá sólo importa el HTML inicial —
 * cubre exactamente el caso "formulario enviado sin abrir nunca el picker".
 * La interacción con el calendario se prueba a mano en el navegador.
 */
describe('DateTimePicker (no controlado)', () => {
  it('siembra el hidden con defaultValue, serializado como "YYYY-MM-DD"', () => {
    const html = renderToStaticMarkup(
      <DateTimePicker
        mode="date"
        name="expense_date"
        defaultValue={parseDateOnly('2026-03-15')}
      />,
    )

    expect(html).toContain('name="expense_date"')
    expect(html).toContain('value="2026-03-15"')
  })

  it('sin defaultValue, el hidden queda vacío', () => {
    const html = renderToStaticMarkup(
      <DateTimePicker mode="date" name="payment_date" />,
    )

    expect(html).toContain('name="payment_date"')
    expect(html).toContain('value=""')
  })

  it('sin `name`, no emite ningún hidden', () => {
    const html = renderToStaticMarkup(
      <DateTimePicker mode="date" defaultValue={parseDateOnly('2026-03-15')} />,
    )

    expect(html).not.toContain('type="hidden"')
  })
})
