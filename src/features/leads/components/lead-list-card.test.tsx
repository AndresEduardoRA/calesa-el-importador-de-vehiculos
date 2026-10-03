// @vitest-environment jsdom
import { act } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toLeadCardVM } from '@/features/leads/lib/lead-card-vm'
import type { LeadSafe } from '@/types/database'
import { LeadListCard } from './lead-list-card'

// El modal real vive en un portal, pero React hace subir sus eventos por el
// árbol de componentes hasta la card: este stub reproduce eso sin el editor.
vi.mock('@/features/leads/components/lead-detail', () => ({
  AddFollowUp: () => (
    <>
      <button type="button" data-testid="inner-button">
        Registrar seguimiento
      </button>
      {createPortal(<input data-testid="modal-input" />, document.body)}
    </>
  ),
}))
vi.mock('@/features/leads/actions', () => ({ addFollowUp: vi.fn() }))
vi.mock('@/features/leads/components/lead-favorite-button', () => ({
  LeadFavoriteButton: () => null,
}))
vi.mock('@/features/leads/components/lead-stage-button', () => ({
  LeadStageButton: () => null,
}))
vi.mock('@/features/leads/components/lead-strikethrough-button', () => ({
  LeadStrikethroughButton: () => null,
}))

const lead = {
  id: 'lead-1',
  full_name: 'Juana Pérez',
  type: 'lead',
  created_by: 'advisor-1',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  is_struck_by_me: false,
  is_favorite_by_me: false,
  last_follow_up_at: null,
  last_follow_up_summary: null,
  last_follow_up_type: null,
  phone_visible: true,
  primary_phone: '70000000',
} as unknown as LeadSafe

describe('LeadListCard — teclado', () => {
  let container: HTMLDivElement
  let root: Root
  const onOpen = vi.fn()

  beforeEach(() => {
    onOpen.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const vm = toLeadCardVM(lead, {
      openOpportunities: 0,
      lastQuoteAmountUsd: null,
      creatorName: null,
      tags: [],
      isVisited: false,
      visitedAt: null,
      isLastVisited: false,
      isAdmin: true,
      currentProfileId: 'advisor-1',
      now: new Date('2026-08-28T12:00:00.000Z'),
    })
    act(() => {
      root.render(
        <LeadListCard
          vm={vm}
          onOpen={onOpen}
          onStrikeToggled={vi.fn()}
          onFollowUpAdded={vi.fn()}
        />,
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function press(el: Element, key: string) {
    act(() => {
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      )
    })
  }

  it('abre con Enter o Espacio cuando el foco está en la card', () => {
    const card = container.querySelector('[role="button"]')!
    press(card, 'Enter')
    press(card, ' ')
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('no abre ni traga el espacio al escribir en un campo del modal', () => {
    const input = document.querySelector('[data-testid="modal-input"]')!
    const ev = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      input.dispatchEvent(ev)
    })
    expect(onOpen).not.toHaveBeenCalled()
    expect(ev.defaultPrevented).toBe(false)
  })

  it('no abre con el teclado desde un botón interno', () => {
    const btn = container.querySelector('[data-testid="inner-button"]')!
    press(btn, 'Enter')
    press(btn, ' ')
    expect(onOpen).not.toHaveBeenCalled()
  })
})
