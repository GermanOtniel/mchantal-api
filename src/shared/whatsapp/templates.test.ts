import { describe, it, expect } from 'vitest'
import { bodyPlaceholders, substituteBodyParameters } from './templates'

describe('bodyPlaceholders', () => {
  it('posicional: tokens únicos en orden de aparición (repetidos no duplican)', () => {
    expect(bodyPlaceholders('Hola {{1}}, cita el {{2}} con {{1}}.')).toEqual(['1', '2'])
  })

  it('NAMED: nombres con espacios y guiones', () => {
    expect(bodyPlaceholders('Hola {{first_name}}, por tu {{ appointment }}')).toEqual(['first_name', 'appointment'])
  })

  it('null/vacío → sin placeholders', () => {
    expect(bodyPlaceholders(null)).toEqual([])
    expect(bodyPlaceholders('sin variables')).toEqual([])
  })
})

describe('substituteBodyParameters', () => {
  it('POSITIONAL: reemplaza por posición', () => {
    expect(
      substituteBodyParameters('Hola {{1}}, tu pedido {{2}} llega el {{2}}.', 'POSITIONAL', ['Ana', 'MC-99'])
    ).toBe('Hola Ana, tu pedido MC-99 llega el MC-99.')
  })

  it('NAMED: reemplaza por nombre', () => {
    expect(
      substituteBodyParameters('Hola {{first_name}}, {{producto}} listo.', 'NAMED', { first_name: 'Ana', producto: 'Su pedido' })
    ).toBe('Hola Ana, Su pedido listo.')
  })

  it('falta una variable → null (el service responde 400)', () => {
    expect(substituteBodyParameters('Hola {{1}} y {{2}}', 'POSITIONAL', ['Ana'])).toBeNull()
    expect(substituteBodyParameters('Hola {{nombre}}', 'NAMED', {})).toBeNull()
  })

  it('regex-escapes en tokens NAMED con caracteres especiales', () => {
    expect(substituteBodyParameters('Hola {{a.b}}', 'NAMED', { 'a.b': 'x' })).toBe('Hola x')
  })
})
