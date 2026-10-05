// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import { FALLBACK_QUOTE_EXCHANGE_LABELS } from '@/features/configuracion/lib/quote-settings'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const canOpen = vi.hoisted(() => ({ value: false }))
vi.mock('@/features/logistica/hooks/use-can-open-vehicle-logistics', () => ({
  useCanOpenVehicleLogistics: () => canOpen.value,
}))
vi.mock('@/features/logistica/hooks/use-vehicle-phases', () => ({
  useVehiclePhases: (ids: (string | null)[]) =>
    new Map(
      ids
        .filter((id): id is string => id != null)
        .map((id) => [
          id,
          {
            vehicleId: id,
            stateName: 'Embarcado',
            stateColor: null,
            isLogisticsPhase: true,
            daysInState: 3,
          },
        ]),
    ),
}))
vi.mock('@/hooks/use-return-to', () => ({
  useCurrentReturnTo: () => undefined,
}))

import { ResumenTab } from './resumen-tab'

/**
 * El enlace de la fase a `/logistica/vehiculo/[id]` en el drawer de una cotización sale por las
 * CLAVES de quien mira (`useCanOpenVehicleLogistics`), no por su rol: antes el drawer decidía
 * `isAdminOrOwner`, y un rol con la sección abierta por clave no lo veía.
 */

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render() {
  act(() =>
    root.render(
      <ResumenTab
        appraisal={
          {
            vehicle: { name: 'Hilux', year: 2020, lot: '1', vin: null },
            leadName: null,
            kindLabel: 'Final',
            statusLabel: 'Activa',
            officialDollar: 6.96,
            blueDollar: 9.5,
            showBob: false,
            showParticipationGuarantee: false,
            participationGuarantee: 0,
            sections: [],
          } as unknown as QuoteAppraisalData
        }
        status="active"
        reportsCount={0}
        createdAt="2026-10-01T00:00:00Z"
        showBlue={false}
        showOfficial={false}
        resolvedExchangeMode={'unified' as never}
        exchangeLabels={FALLBACK_QUOTE_EXCHANGE_LABELS}
        live={false}
        vehicleId="9c2d7a10-3b4e-4f6a-8a15-2e7d1c0b9f33"
      />,
    ),
  )
}

describe('ResumenTab · enlace a la ficha logística', () => {
  it('con la sección abierta y el vehículo a su alcance, la fase enlaza a la ficha', () => {
    canOpen.value = true
    render()
    expect(
      container
        .querySelector('a[href^="/logistica/vehiculo/"]')
        ?.getAttribute('href'),
    ).toBe('/logistica/vehiculo/9c2d7a10-3b4e-4f6a-8a15-2e7d1c0b9f33')
  })

  it('sin las claves, la fase se muestra igual pero sin enlace', () => {
    canOpen.value = false
    render()
    expect(container.textContent).toContain('Embarcado')
    expect(
      container.querySelector('a[href^="/logistica/vehiculo/"]'),
    ).toBeNull()
  })
})
