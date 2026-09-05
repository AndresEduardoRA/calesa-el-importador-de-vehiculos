import { describe, expect, it } from 'vitest'
import { describeConversationEventRule } from './conversation-rule-text'

describe('describeConversationEventRule', () => {
  it('directo: texto estático, no pasa por resolveChatEventVisibility', () => {
    expect(
      describeConversationEventRule({ kind: 'direct', is_everyone: false }, [
        'a',
      ]),
    ).toBe(
      'Chat directo: un evento o tarea que crees acá queda visible para vos y la otra persona.',
    )
  })

  it('grupo is_everyone (Equipo completo): con todos los demás marcados por default, nace public', () => {
    expect(
      describeConversationEventRule({ kind: 'group', is_everyone: true }, [
        'a',
        'b',
        'c',
      ]),
    ).toBe(
      'Va a la agenda de todo el equipo y aparece en el calendario de cada persona.',
    )
  })

  it('grupo normal (no is_everyone): con todos los demás marcados por default, nace selected — frase de "todos los miembros de este grupo"', () => {
    expect(
      describeConversationEventRule({ kind: 'group', is_everyone: false }, [
        'a',
        'b',
      ]),
    ).toBe(
      'Va a la agenda de todos los miembros de este grupo, pero no del resto del equipo.',
    )
  })

  it('grupo donde el viewer es el único miembro (degenerado): nadie para marcar, nace private', () => {
    expect(
      describeConversationEventRule({ kind: 'group', is_everyone: false }, []),
    ).toBe('Va solo a tu agenda — no compartiste este evento con nadie.')
  })
})
