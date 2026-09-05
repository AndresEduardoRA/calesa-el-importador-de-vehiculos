import { describe, expect, it } from 'vitest'
import {
  computeMonthGrid,
  computeVisibleRange,
  computeWeekDays,
  computeWeekEventLayout,
  computeWeekPointLayout,
  computeWeekViewHourRange,
  formatClockTime,
  formatDayTitle,
  formatEventTimeMeta,
  formatMonthTitle,
  formatPeriodSubtitle,
  formatWeekTitle,
  groupByDateKey,
  inCurrentMonthDateKeys,
  isDateKey,
  shiftAnchor,
  WEEK_VIEW_START_HOUR,
} from './calendar-grid'

const TODAY = '2026-09-02' // miércoles

describe('isDateKey', () => {
  it('acepta el formato YYYY-MM-DD', () => {
    expect(isDateKey('2026-09-02')).toBe(true)
  })

  it('rechaza strings vacíos, undefined o con formato distinto', () => {
    expect(isDateKey('')).toBe(false)
    expect(isDateKey(undefined)).toBe(false)
    expect(isDateKey('02/09/2026')).toBe(false)
  })
})

describe('computeMonthGrid', () => {
  it('cambia de mes: septiembre 2026 (arranca martes) necesita 5 filas', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    expect(weeks).toHaveLength(5)
  })

  it('cambia de mes: noviembre 2026 (arranca domingo) necesita 6 filas', () => {
    const weeks = computeMonthGrid(new Date(2026, 10, 1), TODAY)
    expect(weeks).toHaveLength(6)
  })

  it('un mes de 31 días que arranca sábado también necesita 6 filas (agosto 2026)', () => {
    const weeks = computeMonthGrid(new Date(2026, 7, 1), TODAY)
    expect(weeks).toHaveLength(6)
  })

  it('un mes de 28 días que arranca justo en lunes necesita solo 4 filas, sin arrastre (febrero 2027)', () => {
    const weeks = computeMonthGrid(new Date(2027, 1, 1), TODAY)
    expect(weeks).toHaveLength(4)
    expect(weeks[0]!.cells[0]).toMatchObject({
      dateKey: '2027-02-01',
      inCurrentMonth: true,
    })
  })

  it('cambia de año: diciembre 2025 y diciembre 2026 difieren en offset pese a compartir el mes', () => {
    const dec2025 = computeMonthGrid(new Date(2025, 11, 1), TODAY)
    const dec2026 = computeMonthGrid(new Date(2026, 11, 1), TODAY)

    // Diciembre 2025 arranca lunes: sin arrastre antes del día 1.
    expect(dec2025[0]!.cells[0]).toMatchObject({
      dateKey: '2025-12-01',
      inCurrentMonth: true,
    })

    // Diciembre 2026 arranca martes: un día de arrastre de noviembre antes del día 1.
    expect(dec2026[0]!.cells[0]).toMatchObject({
      dateKey: '2026-11-30',
      inCurrentMonth: false,
    })
    expect(dec2026[0]!.cells[1]).toMatchObject({
      dateKey: '2026-12-01',
      inCurrentMonth: true,
    })
  })

  it('la primera columna de cada fila cae siempre en lunes', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    for (const week of weeks) {
      const d = new Date(`${week.cells[0]!.dateKey}T12:00:00`)
      expect(d.getDay()).toBe(1)
    }
  })

  it('marca isToday=true solo en la celda de la fecha dada, y false en el resto', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    const todayCells = weeks.flatMap((w) => w.cells).filter((c) => c.isToday)
    expect(todayCells).toHaveLength(1)
    expect(todayCells[0]!.dateKey).toBe(TODAY)
  })

  it('los días antes del día 1 pertenecen al mes anterior (inCurrentMonth=false)', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    expect(weeks[0]!.cells[0]).toMatchObject({
      dateKey: '2026-08-31',
      inCurrentMonth: false,
    })
  })

  it('los días después del último día pertenecen al mes siguiente (inCurrentMonth=false)', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    const lastWeek = weeks[weeks.length - 1]!
    const lastCell = lastWeek.cells[6]!
    expect(lastCell.inCurrentMonth).toBe(false)
    expect(lastCell.dateKey).toBe('2026-10-04')
  })
})

describe('computeWeekDays', () => {
  it('una semana que cruza de agosto a septiembre 2026 coloca lunes 31/ago … domingo 6/sep', () => {
    const days = computeWeekDays(new Date(2026, 8, 2), TODAY)
    expect(days.map((d) => d.dateKey)).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
      '2026-09-06',
    ])
  })

  it('siempre empieza en lunes sin importar el día ancla dado (ancla en domingo)', () => {
    const days = computeWeekDays(new Date(2026, 8, 6), TODAY)
    expect(days[0]!.dateKey).toBe('2026-08-31')
    expect(days[0]!.weekdayIndex).toBe(0)
  })

  it('marca isToday cuando la fecha dada cae en esa semana', () => {
    const days = computeWeekDays(new Date(2026, 8, 2), TODAY)
    expect(days.find((d) => d.isToday)?.dateKey).toBe(TODAY)
  })
})

describe('computeVisibleRange', () => {
  it('vista día: el rango es exactamente ese día', () => {
    expect(computeVisibleRange('dia', new Date(2026, 8, 2))).toEqual({
      startKey: '2026-09-02',
      endKeyExclusive: '2026-09-03',
    })
  })

  it('vista semana: el rango cubre lunes–domingo de esa semana', () => {
    expect(computeVisibleRange('semana', new Date(2026, 8, 2))).toEqual({
      startKey: '2026-08-31',
      endKeyExclusive: '2026-09-07',
    })
  })

  it('vista mes: el rango cubre la grilla completa (con arrastre), no solo el mes calendario', () => {
    expect(computeVisibleRange('mes', new Date(2026, 8, 1))).toEqual({
      startKey: '2026-08-31',
      endKeyExclusive: '2026-10-05',
    })
  })
})

describe('shiftAnchor', () => {
  it('vista mes: avanza al día 1 del mes siguiente', () => {
    expect(shiftAnchor('2026-09-15', 'mes', 1)).toBe('2026-10-01')
  })

  it('vista mes: retrocede al día 1 del mes anterior, incluso cruzando de enero a diciembre del año previo', () => {
    expect(shiftAnchor('2026-01-15', 'mes', -1)).toBe('2025-12-01')
  })

  it('vista semana: avanza/retrocede exactamente 7 días', () => {
    expect(shiftAnchor('2026-09-02', 'semana', 1)).toBe('2026-09-09')
    expect(shiftAnchor('2026-09-02', 'semana', -1)).toBe('2026-08-26')
  })

  it('vista día: avanza/retrocede exactamente 1 día', () => {
    expect(shiftAnchor('2026-09-02', 'dia', 1)).toBe('2026-09-03')
    expect(shiftAnchor('2026-09-02', 'dia', -1)).toBe('2026-09-01')
  })
})

describe('groupByDateKey', () => {
  it('agrupa varios items bajo la misma clave preservando el orden de entrada', () => {
    const items = [
      { id: '1', key: 'a' },
      { id: '2', key: 'b' },
      { id: '3', key: 'a' },
    ]
    const grouped = groupByDateKey(items, (item) => item.key)
    expect(grouped.get('a')?.map((i) => i.id)).toEqual(['1', '3'])
    expect(grouped.get('b')?.map((i) => i.id)).toEqual(['2'])
  })

  it('una lista vacía produce un Map vacío', () => {
    const grouped = groupByDateKey<{ key: string }>([], (item) => item.key)
    expect(grouped.size).toBe(0)
  })
})

describe('computeWeekEventLayout', () => {
  // Bolivia es UTC-4 sin horario de verano: 13:00 UTC = 09:00 Bolivia.
  const NINE_AM_BOLIVIA = '2026-09-02T13:00:00.000Z'

  it('un evento a las 09:00 hora de Bolivia se ubica en el offset correspondiente a esa hora', () => {
    const layout = computeWeekEventLayout(NINE_AM_BOLIVIA, null)
    expect(layout.topPx).toBe(112) // (9 - 7) * 56
  })

  it('un evento sin ends_at usa una duración por defecto de 30 minutos, no de 0', () => {
    const layout = computeWeekEventLayout(NINE_AM_BOLIVIA, null)
    expect(layout.timeRange).toBe('09:00–09:30')
  })

  it('un evento corto respeta la altura mínima visual (34px)', () => {
    const layout = computeWeekEventLayout(
      NINE_AM_BOLIVIA,
      '2026-09-02T13:10:00.000Z',
    )
    expect(layout.heightPx).toBe(34)
  })

  it('un evento de una hora calcula la altura a partir de la duración real', () => {
    const layout = computeWeekEventLayout(
      NINE_AM_BOLIVIA,
      '2026-09-02T14:00:00.000Z',
    )
    expect(layout.heightPx).toBe(53) // (60 / 60) * 56 - 3
  })

  it('con un riel estirado, el offset se calcula contra el startHour dado, no contra el fijo de 07:00', () => {
    const layout = computeWeekEventLayout(NINE_AM_BOLIVIA, null, 5)
    expect(layout.topPx).toBe(224) // (9 - 5) * 56
  })
})

describe('computeWeekViewHourRange', () => {
  it('una semana sin eventos da el piso 07:00–20:00 (labels 7–19)', () => {
    expect(computeWeekViewHourRange([])).toEqual({ startHour: 7, endHour: 19 })
  })

  it('eventos todos dentro de 07:00–20:00 no estiran el riel', () => {
    const range = computeWeekViewHourRange([
      { starts_at: '2026-09-02T13:00:00.000Z', ends_at: null }, // 09:00 Bolivia
    ])
    expect(range).toEqual({ startHour: 7, endHour: 19 })
  })

  it('un evento a las 05:33 (sin fin) estira el piso hacia abajo', () => {
    const range = computeWeekViewHourRange([
      { starts_at: '2026-09-02T09:33:00.000Z', ends_at: null }, // 05:33 Bolivia
    ])
    expect(range).toEqual({ startHour: 5, endHour: 19 })
  })

  it('un evento que termina a las 21:30 (mismo día) estira el techo hacia arriba', () => {
    const range = computeWeekViewHourRange([
      {
        starts_at: '2026-09-03T00:00:00.000Z', // 20:00 Bolivia
        ends_at: '2026-09-03T01:30:00.000Z', // 21:30 Bolivia
      },
    ])
    expect(range).toEqual({ startHour: 7, endHour: 21 })
  })

  it('un evento sin ends_at cuenta como una hora al estirar el techo', () => {
    const range = computeWeekViewHourRange([
      { starts_at: '2026-09-03T00:15:00.000Z', ends_at: null }, // 20:15 Bolivia
    ])
    expect(range).toEqual({ startHour: 7, endHour: 21 })
  })

  it('un evento que cruza medianoche (22:00–02:00) sigue cubriendo su hora de inicio', () => {
    const range = computeWeekViewHourRange([
      {
        starts_at: '2026-09-03T02:00:00.000Z', // 22:00 Bolivia, 2 sep
        ends_at: '2026-09-03T06:00:00.000Z', // 02:00 Bolivia, 3 sep
      },
    ])
    expect(range.startHour).toBeLessThanOrEqual(22)
    expect(range.endHour).toBeGreaterThanOrEqual(22)
  })

  it('un evento que cruza medianoche cuenta su fin como fin del día, no como el valor bajo al que envuelve', () => {
    const range = computeWeekViewHourRange([
      {
        starts_at: '2026-09-03T02:00:00.000Z', // 22:00 Bolivia, 2 sep
        ends_at: '2026-09-03T06:00:00.000Z', // 02:00 Bolivia, 3 sep
      },
    ])
    expect(range).toEqual({ startHour: 7, endHour: 23 })
  })

  it('el riel nunca supera las 24 horas, ni siquiera con un evento sin ends_at pegado a medianoche', () => {
    const range = computeWeekViewHourRange([
      { starts_at: '2026-09-02T03:59:00.000Z', ends_at: null }, // 23:59 Bolivia
    ])
    expect(range.endHour - range.startHour + 1).toBeLessThanOrEqual(24)
    expect(range.endHour).toBe(23)
  })
})

describe('formatMonthTitle / formatWeekTitle / formatDayTitle', () => {
  it('formatMonthTitle da "Septiembre 2026"', () => {
    expect(formatMonthTitle(new Date(2026, 8, 1))).toBe('Septiembre 2026')
  })

  it('formatWeekTitle da un rango dentro del mismo mes', () => {
    const days = computeWeekDays(new Date(2026, 8, 15), TODAY)
    expect(formatWeekTitle(days)).toContain('sep 2026')
  })

  it('formatWeekTitle da un rango que cruza de mes (semana del 31/ago–6/sep 2026)', () => {
    const days = computeWeekDays(new Date(2026, 8, 2), TODAY)
    const title = formatWeekTitle(days)
    expect(title).toContain('ago')
    expect(title).toContain('sep 2026')
  })

  it('formatDayTitle da el nombre del día en español para 2026-09-02 (miércoles), sin poner en mayúscula los conectores', () => {
    expect(formatDayTitle('2026-09-02')).toBe(
      'Miércoles 2 de septiembre de 2026',
    )
  })
})

describe('inCurrentMonthDateKeys', () => {
  it('excluye el arrastre de los meses vecinos en septiembre 2026 (arranca martes)', () => {
    const weeks = computeMonthGrid(new Date(2026, 8, 1), TODAY)
    const keys = inCurrentMonthDateKeys(weeks)
    expect(keys.has('2026-08-31')).toBe(false) // arrastre de agosto
    expect(keys.has('2026-09-01')).toBe(true)
    expect(keys.has('2026-09-30')).toBe(true)
    expect(keys.has('2026-10-01')).toBe(false) // arrastre de octubre
  })
})

describe('formatPeriodSubtitle', () => {
  it('mes: 0 eventos da el texto vacío, no "0 eventos"', () => {
    expect(formatPeriodSubtitle('mes', 0)).toBe('Sin eventos este mes')
  })

  it('mes: singular y plural', () => {
    expect(formatPeriodSubtitle('mes', 1)).toBe('1 evento en el mes')
    expect(formatPeriodSubtitle('mes', 14)).toBe('14 eventos en el mes')
  })

  it('semana: 0 eventos da el texto vacío, no "0 eventos"', () => {
    expect(formatPeriodSubtitle('semana', 0)).toBe('Sin eventos esta semana')
  })

  it('semana: singular y plural', () => {
    expect(formatPeriodSubtitle('semana', 1)).toBe('1 evento esta semana')
    expect(formatPeriodSubtitle('semana', 3)).toBe('3 eventos esta semana')
  })

  it('día: sin texto vacío especial, incluido 0', () => {
    expect(formatPeriodSubtitle('dia', 0)).toBe('0 eventos')
    expect(formatPeriodSubtitle('dia', 1)).toBe('1 evento')
    expect(formatPeriodSubtitle('dia', 2)).toBe('2 eventos')
  })
})

describe('formatClockTime', () => {
  // Bolivia es UTC-4 sin horario de verano: 13:00 UTC = 09:00 Bolivia.
  it('da la hora de pared en Bolivia, no la del instante UTC crudo', () => {
    expect(formatClockTime('2026-09-02T13:00:00.000Z')).toBe('09:00')
  })

  it('string vacío si el instante no se puede parsear', () => {
    expect(formatClockTime('no-es-una-fecha')).toBe('')
  })
})

describe('computeWeekPointLayout', () => {
  // Bolivia es UTC-4 sin horario de verano: 13:00 UTC = 09:00 Bolivia.
  const NINE_AM_BOLIVIA = '2026-09-02T13:00:00.000Z'

  it('el topPx coincide con el que calcula computeWeekEventLayout para el mismo instante — no se desalinean en el mismo riel', () => {
    const eventLayout = computeWeekEventLayout(NINE_AM_BOLIVIA, null)
    const pointLayout = computeWeekPointLayout(NINE_AM_BOLIVIA)
    expect(pointLayout.topPx).toBe(eventLayout.topPx)
  })

  it('timeLabel es solo la hora, nunca un rango fabricado', () => {
    expect(computeWeekPointLayout(NINE_AM_BOLIVIA).timeLabel).toBe('09:00')
  })

  it('con un riel estirado, el offset se calcula contra el startHour dado, no contra el fijo de 07:00', () => {
    expect(computeWeekPointLayout(NINE_AM_BOLIVIA, 5).topPx).toBe(224) // (9 - 5) * 56
  })

  it('con el startHour por defecto explícito da lo mismo que sin pasarlo', () => {
    expect(
      computeWeekPointLayout(NINE_AM_BOLIVIA, WEEK_VIEW_START_HOUR),
    ).toEqual(computeWeekPointLayout(NINE_AM_BOLIVIA))
  })

  it('instante no parseable da topPx 0 y timeLabel vacío', () => {
    expect(computeWeekPointLayout('no-es-una-fecha')).toEqual({
      topPx: 0,
      timeLabel: '',
    })
  })
})

describe('computeWeekViewHourRange con pointInstants (tareas)', () => {
  it('una tarea (punto) a las 20:15 estira el techo SIN el padding de +60min que sí lleva un evento sin ends_at a la misma hora', () => {
    const withEvent = computeWeekViewHourRange([
      { starts_at: '2026-09-03T00:15:00.000Z', ends_at: null }, // 20:15 Bolivia
    ])
    const withTask = computeWeekViewHourRange([], ['2026-09-03T00:15:00.000Z'])
    expect(withEvent.endHour).toBe(21) // padding de +60min de un evento sin fin
    expect(withTask.endHour).toBe(20) // sin padding: solo cubre su propia hora
  })

  it('una tarea fuera del piso 07:00 estira el riel igual que lo haría un evento', () => {
    const range = computeWeekViewHourRange([], ['2026-09-02T09:33:00.000Z']) // 05:33 Bolivia
    expect(range.startHour).toBe(5)
  })

  it('sin eventos ni tareas, el piso no cambia', () => {
    expect(computeWeekViewHourRange([], [])).toEqual({
      startHour: 7,
      endHour: 19,
    })
  })
})

describe('formatEventTimeMeta', () => {
  const NINE_AM_BOLIVIA = '2026-09-02T13:00:00.000Z'
  const ONE_PM_BOLIVIA = '2026-09-02T17:00:00.000Z'

  it('sin ends_at: "hora puntual", no inventa una duración', () => {
    expect(formatEventTimeMeta(NINE_AM_BOLIVIA, null)).toBe('AM · hora puntual')
  })

  it('AM antes del mediodía, PM desde las 12:00 (hora de Bolivia)', () => {
    expect(formatEventTimeMeta(NINE_AM_BOLIVIA, null)).toContain('AM')
    expect(formatEventTimeMeta(ONE_PM_BOLIVIA, null)).toContain('PM')
  })

  it('duración de solo minutos', () => {
    expect(
      formatEventTimeMeta(NINE_AM_BOLIVIA, '2026-09-02T13:10:00.000Z'),
    ).toBe('AM · 10 min')
  })

  it('duración de solo horas', () => {
    expect(
      formatEventTimeMeta(NINE_AM_BOLIVIA, '2026-09-02T15:00:00.000Z'),
    ).toBe('AM · 2 h')
  })

  it('duración de horas y minutos combinados', () => {
    expect(
      formatEventTimeMeta(NINE_AM_BOLIVIA, '2026-09-02T14:30:00.000Z'),
    ).toBe('AM · 1 h 30 min')
  })
})
