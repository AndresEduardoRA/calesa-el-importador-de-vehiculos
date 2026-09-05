import { describe, expect, it } from 'vitest'
import {
  explainChatEventVisibility,
  resolveChatEventVisibility,
} from './event-visibility'

describe('resolveChatEventVisibility', () => {
  it('Equipo completo (is_everyone) con todos los demás miembros marcados nace public', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: true,
        conversationMemberIds: ['a', 'b', 'c'],
        selectedMemberIds: ['a', 'b', 'c'],
      }),
    ).toEqual({ visibility: 'public', recipientIds: [] })
  })

  it('Logística (NO is_everyone) con todos sus miembros marcados nace selected, no public — la razón por la que is_everyone existe', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: false,
        conversationMemberIds: ['a', 'b', 'c'],
        selectedMemberIds: ['a', 'b', 'c'],
      }),
    ).toEqual({ visibility: 'selected', recipientIds: ['a', 'b', 'c'] })
  })

  it('is_everyone con selección parcial (no todos) nace selected: is_everyone solo no alcanza', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: true,
        conversationMemberIds: ['a', 'b', 'c'],
        selectedMemberIds: ['a', 'b'],
      }),
    ).toEqual({ visibility: 'selected', recipientIds: ['a', 'b'] })
  })

  it('nadie marcado en un grupo is_everyone nace private, no public', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: true,
        conversationMemberIds: ['a', 'b', 'c'],
        selectedMemberIds: [],
      }),
    ).toEqual({ visibility: 'private', recipientIds: [] })
  })

  it('nadie marcado en un grupo que no es is_everyone también nace private', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: false,
        conversationMemberIds: ['a', 'b', 'c'],
        selectedMemberIds: [],
      }),
    ).toEqual({ visibility: 'private', recipientIds: [] })
  })

  it('directo (un solo miembro posible) marcado nace selected, nunca public: is_everyone es siempre false en un directo', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: false,
        conversationMemberIds: ['a'],
        selectedMemberIds: ['a'],
      }),
    ).toEqual({ visibility: 'selected', recipientIds: ['a'] })
  })

  it('directo sin marcar nace private', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: false,
        conversationMemberIds: ['a'],
        selectedMemberIds: [],
      }),
    ).toEqual({ visibility: 'private', recipientIds: [] })
  })

  it('conversación sin otros miembros (degenerada) con is_everyone no da public por vacuidad', () => {
    expect(
      resolveChatEventVisibility({
        isEveryone: true,
        conversationMemberIds: [],
        selectedMemberIds: [],
      }),
    ).toEqual({ visibility: 'private', recipientIds: [] })
  })
})

describe('explainChatEventVisibility', () => {
  it('public: todo el equipo', () => {
    expect(
      explainChatEventVisibility({ visibility: 'public', recipientIds: [] }, 3),
    ).toBe(
      'Va a la agenda de todo el equipo y aparece en el calendario de cada persona.',
    )
  })

  it('private: nadie marcado', () => {
    expect(
      explainChatEventVisibility(
        { visibility: 'private', recipientIds: [] },
        3,
      ),
    ).toBe('Va solo a tu agenda — no compartiste este evento con nadie.')
  })

  it('selected con todos los miembros del grupo marcados (no is_everyone): frase propia, distinta de "public" — el caso que el prototipo confundía', () => {
    expect(
      explainChatEventVisibility(
        { visibility: 'selected', recipientIds: ['a', 'b'] },
        2,
      ),
    ).toBe(
      'Va a la agenda de todos los miembros de este grupo, pero no del resto del equipo.',
    )
  })

  it('selected parcial, singular', () => {
    expect(
      explainChatEventVisibility(
        { visibility: 'selected', recipientIds: ['a'] },
        3,
      ),
    ).toBe('Va a la agenda de 1 persona que marcaste, no de todo el grupo.')
  })

  it('selected parcial, plural', () => {
    expect(
      explainChatEventVisibility(
        { visibility: 'selected', recipientIds: ['a', 'b'] },
        3,
      ),
    ).toBe('Va a la agenda de 2 personas que marcaste, no de todo el grupo.')
  })
})
