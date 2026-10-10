import { describe, expect, it } from 'vitest'
import { setPersonalFormFields } from './personal-form-data'

/** El FormData tal como sale del `<form>`: los inputs con `name`, nada más. */
function formData() {
  const fd = new FormData()
  fd.set('full_name', 'Miguel Torrez')
  fd.set('handle', 'miguel-torrez')
  fd.set('address', 'La Paz')
  fd.set('bio', '')
  return fd
}

const PHONE = { dialCode: '+591', phoneLocal: '70034567' }

describe('setPersonalFormFields — avatar_url', () => {
  it('sin cambio de foto no manda avatar_url', () => {
    const fd = formData()
    setPersonalFormFields(fd, { avatar: { kind: 'keep' }, ...PHONE })
    expect(fd.has('avatar_url')).toBe(false)
  })

  it('sin cambio de foto saca un avatar_url que ya viniera en el FormData', () => {
    const fd = formData()
    fd.set('avatar_url', 'https://picsum.photos/seed/miguel/200/200')
    setPersonalFormFields(fd, { avatar: { kind: 'keep' }, ...PHONE })
    expect(fd.has('avatar_url')).toBe(false)
  })

  it('con foto nueva manda la URL recién subida', () => {
    const fd = formData()
    const url =
      'http://127.0.0.1:54341/storage/v1/object/public/avatars/u1/avatar?v=1'
    setPersonalFormFields(fd, { avatar: { kind: 'replace', url }, ...PHONE })
    expect(fd.get('avatar_url')).toBe(url)
  })

  it('al quitar la foto manda avatar_url vacío', () => {
    const fd = formData()
    setPersonalFormFields(fd, { avatar: { kind: 'remove' }, ...PHONE })
    expect(fd.has('avatar_url')).toBe(true)
    expect(fd.get('avatar_url')).toBe('')
  })

  it('no toca los campos que ya traía el form', () => {
    const fd = formData()
    setPersonalFormFields(fd, { avatar: { kind: 'keep' }, ...PHONE })
    expect(fd.get('full_name')).toBe('Miguel Torrez')
    expect(fd.get('handle')).toBe('miguel-torrez')
    expect(fd.get('address')).toBe('La Paz')
    expect(fd.get('bio')).toBe('')
  })
})

describe('setPersonalFormFields — phone', () => {
  it('une el código de país con el número', () => {
    const fd = formData()
    setPersonalFormFields(fd, { avatar: { kind: 'keep' }, ...PHONE })
    expect(fd.get('phone')).toBe('+59170034567')
  })

  it('recorta los espacios del número', () => {
    const fd = formData()
    setPersonalFormFields(fd, {
      avatar: { kind: 'keep' },
      dialCode: '+591',
      phoneLocal: '  70034567 ',
    })
    expect(fd.get('phone')).toBe('+59170034567')
  })

  it('sin número manda vacío, no el código de país solo', () => {
    const fd = formData()
    setPersonalFormFields(fd, {
      avatar: { kind: 'keep' },
      dialCode: '+591',
      phoneLocal: '   ',
    })
    expect(fd.get('phone')).toBe('')
  })
})
