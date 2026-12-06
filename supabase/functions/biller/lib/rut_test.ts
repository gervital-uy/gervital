// rut_test.ts
import { assertEquals } from 'jsr:@std/assert@1'
import { isValidRut, normalizeRut, parseDatosEntidad } from './rut.ts'

Deno.test('RUT reales de la doc de Biller son válidos', () => {
  for (const rut of ['210475730011', '214987440015', '211003420017', '210980330017']) {
    assertEquals(isValidRut(rut), true, rut)
  }
})

Deno.test('dígito verificador equivocado, largo o letras: inválido', () => {
  assertEquals(isValidRut('210475730012'), false)
  assertEquals(isValidRut('21047573001'), false)
  assertEquals(isValidRut('2104757300111'), false)
  assertEquals(isValidRut(''), false)
  assertEquals(isValidRut(null), false)
})

Deno.test('puntos, guiones y espacios no cuentan', () => {
  assertEquals(normalizeRut('21 047573 001-1'), '210475730011')
  assertEquals(isValidRut('21.047573.001-1'), true)
})

// Ejemplo de la doc de Biller (GET /v2/dgi/empresas/datos-entidad).
const ANCAP = {
  RUC: '210475730011',
  RazonSocial: 'ADMINISTRACION NACIONAL DE COMBUSTIBLES ALCOHOL Y PORTLAND',
  WS_DomicilioFiscalPrincipal: {
    Local_Nom_Fnt: {},
    Calle_Nom: 'LAVALLEJA AV.DEL LIBERTADOR BR',
    Dom_Pta_Nro: '0',
    Dom_Bis_Flg: {},
    Dom_Ap_Nro: '0',
    Loc_Nom: 'MONTEVIDEO',
    Dpto_Nom: 'MONTEVIDEO',
    Dom_Pst_Cod: '11100',
    Dom_Coment: {},
  },
}

Deno.test('datos de entidad de DGI: razón social y domicilio fiscal', () => {
  assertEquals(parseDatosEntidad('210475730011', ANCAP), {
    rut: '210475730011',
    razon_social: 'ADMINISTRACION NACIONAL DE COMBUSTIBLES ALCOHOL Y PORTLAND',
    direccion: 'LAVALLEJA AV.DEL LIBERTADOR BR S/N',
    ciudad: 'MONTEVIDEO',
    departamento: 'MONTEVIDEO',
  })
})

Deno.test('dirección con número, bis y apartamento', () => {
  const body = { ...ANCAP, WS_DomicilioFiscalPrincipal: { ...ANCAP.WS_DomicilioFiscalPrincipal, Calle_Nom: 'RIVERA', Dom_Pta_Nro: '2100', Dom_Bis_Flg: 'S', Dom_Ap_Nro: '501' } }
  assertEquals(parseDatosEntidad('210475730011', body)?.direccion, 'RIVERA 2100 BIS AP 501')
})

Deno.test('sin razón social o sin calle', () => {
  assertEquals(parseDatosEntidad('210475730011', {}), null)
  assertEquals(parseDatosEntidad('210475730011', null), null)
  assertEquals(parseDatosEntidad('210475730011', { RazonSocial: {} }), null)
  const sinCalle = { RazonSocial: 'X SA', WS_DomicilioFiscalPrincipal: { Calle_Nom: {}, Loc_Nom: 'MONTEVIDEO', Dpto_Nom: 'MONTEVIDEO' } }
  assertEquals(parseDatosEntidad('210475730011', sinCalle)?.direccion, '')
})

Deno.test('recorta a los largos de Biller', () => {
  const largo = { RazonSocial: 'A'.repeat(90), WS_DomicilioFiscalPrincipal: { Calle_Nom: 'B'.repeat(80), Dom_Pta_Nro: '1', Loc_Nom: 'C'.repeat(40), Dpto_Nom: 'D'.repeat(40) } }
  const e = parseDatosEntidad('210475730011', largo)!
  assertEquals(e.razon_social.length, 70)
  assertEquals(e.direccion.length, 70)
  assertEquals(e.ciudad.length, 30)
  assertEquals(e.departamento.length, 30)
})
