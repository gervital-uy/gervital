// RUT uruguayo: 12 dígitos, el último es el verificador (módulo 11 con pesos
// 4,3,2,9,8,7,6,5,4,3,2; si da 10 el RUT no es válido). DGI no publica el
// algoritmo: coincide con los RUT reales de la documentación de Biller.
// Espejo de supabase/functions/biller/lib/rut.ts (la edge function no importa de src/).

const WEIGHTS = [4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

export function normalizeRut(value) {
  return String(value ?? '').replace(/\D/g, '')
}

export function isValidRut(value) {
  const rut = normalizeRut(value)
  if (!/^\d{12}$/.test(rut)) return false
  const sum = WEIGHTS.reduce((acc, w, i) => acc + w * Number(rut[i]), 0)
  const check = (11 - (sum % 11)) % 11
  return check < 10 && check === Number(rut[11])
}

// Error a mostrar mientras se tipea: nada hasta completar los 12 dígitos.
export function rutError(value) {
  const rut = normalizeRut(value)
  if (rut.length < 12) return null
  if (rut.length > 12) return 'El RUT tiene 12 dígitos'
  return isValidRut(rut) ? null : 'El dígito verificador no coincide: revisá el número'
}
