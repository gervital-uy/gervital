// rut.ts
// RUT uruguayo: 12 dígitos, el último es el verificador (módulo 11 con pesos
// 4,3,2,9,8,7,6,5,4,3,2; si da 10 el RUT no es válido). DGI no publica el
// algoritmo: coincide con los RUT reales de la documentación de Biller.
// Espejo de src/services/billing/rut.js (Deno no puede importar de src/).

const WEIGHTS = [4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

export function normalizeRut(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '')
}

export function isValidRut(value: unknown): boolean {
  const rut = normalizeRut(value)
  if (!/^\d{12}$/.test(rut)) return false
  const sum = WEIGHTS.reduce((acc, w, i) => acc + w * Number(rut[i]), 0)
  const check = (11 - (sum % 11)) % 11
  return check < 10 && check === Number(rut[11])
}

// Lo que va al receptor de la e-Factura, con los largos que acepta Biller.
export interface RutEntity {
  rut: string
  razon_social: string
  direccion: string
  ciudad: string
  departamento: string
}

// DGI responde XML pasado a JSON: un campo vacío llega como {} y no como ''.
function text(v: unknown): string {
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
}

// Respuesta de GET /dgi/empresas/datos-entidad?rut= (Biller consulta a DGI). Sin
// razón social, DGI no tiene ese RUT: devuelve null.
// deno-lint-ignore no-explicit-any
export function parseDatosEntidad(rut: string, body: any): RutEntity | null {
  const razonSocial = text(body?.RazonSocial)
  if (!razonSocial) return null
  const dom = body?.WS_DomicilioFiscalPrincipal ?? {}
  const calle = text(dom.Calle_Nom)
  const puerta = text(dom.Dom_Pta_Nro)
  const apto = text(dom.Dom_Ap_Nro)
  const direccion = !calle ? '' : [
    calle,
    puerta && puerta !== '0' ? puerta : 'S/N',
    text(dom.Dom_Bis_Flg) === 'S' ? 'BIS' : '',
    apto && apto !== '0' ? `AP ${apto}` : '',
  ].filter(Boolean).join(' ')
  return {
    rut,
    razon_social: razonSocial.slice(0, 70),
    direccion: direccion.slice(0, 70),
    ciudad: text(dom.Loc_Nom).slice(0, 30),
    departamento: text(dom.Dpto_Nom).slice(0, 30),
  }
}
