import { isValidRut, normalizeRut, rutError } from './rut'

describe('isValidRut', () => {
  test('RUT reales de la doc de Biller', () => {
    for (const rut of ['210475730011', '214987440015', '211003420017', '210980330017']) {
      expect(isValidRut(rut)).toBe(true)
    }
  })

  test('dígito verificador equivocado, largo o vacío', () => {
    expect(isValidRut('210475730012')).toBe(false)
    expect(isValidRut('21047573001')).toBe(false)
    expect(isValidRut('2104757300111')).toBe(false)
    expect(isValidRut('')).toBe(false)
    expect(isValidRut(null)).toBe(false)
  })

  test('puntos, guiones y espacios no cuentan', () => {
    expect(normalizeRut('21 047573 001-1')).toBe('210475730011')
    expect(isValidRut('21.047573.001-1')).toBe(true)
  })
})

describe('rutError', () => {
  test('nada mientras se tipea', () => {
    expect(rutError('')).toBeNull()
    expect(rutError('2104757')).toBeNull()
  })

  test('12 dígitos: avisa si el verificador no coincide', () => {
    expect(rutError('210475730011')).toBeNull()
    expect(rutError('210475730012')).toMatch(/verificador/)
  })

  test('más de 12 dígitos', () => {
    expect(rutError('2104757300111')).toMatch(/12 dígitos/)
  })
})
