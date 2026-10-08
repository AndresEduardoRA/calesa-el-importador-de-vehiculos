import { describe, expect, it } from 'vitest'
import { ddmmyyyy, realArrivalDatesError } from './transport-real-dates'

const TODAY = '2026-10-08'
const none = {
  departedAt: null,
  chileArrivedAt: null,
  workshopArrivedAt: null,
}

describe('realArrivalDatesError (espejo de vehicle_transport_real_dates_guard)', () => {
  it('ddmmyyyy da el formato de los mensajes de la base', () => {
    expect(ddmmyyyy('2026-10-05')).toBe('05/10/2026')
  })

  it('sin llegadas no hay nada que validar', () => {
    expect(
      realArrivalDatesError({ ...none, departedAt: '2026-12-01' }, TODAY),
    ).toBeNull()
  })

  it('llegada a Chile anterior a la salida: nombra las dos fechas', () => {
    expect(
      realArrivalDatesError(
        {
          departedAt: '2026-10-05',
          chileArrivedAt: '2026-10-03',
          workshopArrivedAt: null,
        },
        TODAY,
      ),
    ).toBe(
      'La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026). Corregí la que esté mal.',
    )
  })

  it('llegada a Chile el mismo día de la salida: se permite', () => {
    expect(
      realArrivalDatesError(
        {
          departedAt: '2026-10-05',
          chileArrivedAt: '2026-10-05',
          workshopArrivedAt: null,
        },
        TODAY,
      ),
    ).toBeNull()
  })

  it('llegada a Chile con la salida vacía: se permite', () => {
    expect(
      realArrivalDatesError({ ...none, chileArrivedAt: '2026-10-03' }, TODAY),
    ).toBeNull()
  })

  it('llegada al chapista anterior a la de Chile', () => {
    expect(
      realArrivalDatesError(
        {
          departedAt: null,
          chileArrivedAt: '2026-10-05',
          workshopArrivedAt: '2026-10-04',
        },
        TODAY,
      ),
    ).toBe(
      'La llegada al chapista (04/10/2026) no puede ser anterior a la llegada a Chile (05/10/2026). Corregí la que esté mal.',
    )
  })

  it('llegada al chapista sin llegada a Chile cargada: sólo cuenta contra hoy', () => {
    expect(
      realArrivalDatesError(
        { ...none, workshopArrivedAt: '2026-10-04' },
        TODAY,
      ),
    ).toBeNull()
  })

  it('el borde de hoy: hoy sí, mañana no (las dos llegadas)', () => {
    expect(
      realArrivalDatesError({ ...none, chileArrivedAt: TODAY }, TODAY),
    ).toBeNull()
    expect(
      realArrivalDatesError({ ...none, workshopArrivedAt: TODAY }, TODAY),
    ).toBeNull()
    expect(
      realArrivalDatesError({ ...none, chileArrivedAt: '2026-10-09' }, TODAY),
    ).toMatch(
      /La llegada a Chile \(09\/10\/2026\) no puede ser posterior a hoy/,
    )
    expect(
      realArrivalDatesError(
        { ...none, workshopArrivedAt: '2026-10-09' },
        TODAY,
      ),
    ).toMatch(
      /La llegada al chapista \(09\/10\/2026\) no puede ser posterior a hoy/,
    )
  })
})
