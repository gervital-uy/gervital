import { JUSTIFIED_ABSENCE_REASONS } from '../../../../services/attendance/absenceModel'
import { REASON_NONE, REASON_OTHER } from '../../../../services/dashboardV2/attendanceView'
import { MONTH_SHORT, formatDecimal } from '../../format'

// Rótulos, colores y textos chicos de la pestaña Asistencia (los de la maqueta).

export const CARD = 'rounded-2xl border-gray-100 shadow-[0_1px_2px_rgba(16,24,40,0.04)]'

export const SEGMENT_TABS = [
  { value: 'frequency', label: 'Por plan' },
  { value: 'schedule', label: 'Por horario' },
  { value: 'cognitiveLevel', label: 'Por tier' }
]

export const MOTIVATION_TABS = [
  { value: 'cognitiveLevel', label: 'Tier' },
  { value: 'frequency', label: 'Plan' },
  { value: 'schedule', label: 'Horario' },
  { value: 'age', label: 'Edad' }
]

export const SCHEDULE_SHORT = { morning: 'Mañana', afternoon: 'Tarde', full_day: 'Día completo' }
export const BAND_LABELS = { '0_to_2km': '0 a 2 km', '2_to_5km': '2 a 5 km', '5_to_10km': '5 a 10 km' }

// Contratadas en índigo y reales en verde: se separan también con visión de color atípica
export const DAY_COLORS = { contracted: '#4e54af', actual: '#0d9488' }
// Rosa la pérdida, verde la palanca
export const TREND_COLORS = { absences: '#be123c', recovery: '#0d9488' }
export const SEGMENT_COLORS = { positive: '#0d9488', negative: '#be123c' }

// Niveles de motivación, en orden de lectura (de lo bajo a lo alto, como las barras).
// "Sin dato": quien no tiene ningún informe de seguimiento con nivel.
export const MOTIVATION_META = {
  baja: { label: 'Baja', color: '#e11d48' },
  media: { label: 'Media', color: '#f59e0b' },
  alta: { label: 'Alta', color: '#0d9488' },
  unknown: { label: 'Sin dato', color: '#cbd5e1' }
}
export const MOTIVATION_TILES = ['baja', 'media', 'alta']

// Motivos de falta: los rápidos del modal con su texto, "otro motivo" y "no cargado"
const PRESET_COLORS = ['#2563eb', '#0891b2', '#7c3aed', '#059669']
export const REASON_META = {
  ...Object.fromEntries(JUSTIFIED_ABSENCE_REASONS.map((label, i) => [label, { label, color: PRESET_COLORS[i % PRESET_COLORS.length] }])),
  [REASON_OTHER]: { label: 'Otro motivo', color: '#d97706' },
  [REASON_NONE]: { label: 'Motivo no cargado', color: '#9ca3af' }
}
export const reasonMeta = key => REASON_META[key] || REASON_META[REASON_OTHER]

export const comma = (v, decimals = 0) => formatDecimal(v, decimals)

// "sep 26"; un rango del mismo año, "jun – dic 26"; de años distintos, "nov 26 – ene 27".
const shortOf = ({ year, month }) => `${MONTH_SHORT[month]} ${String(year).slice(2)}`
export function monthRangeLabel(months) {
  if (!months?.length) return ''
  const a = months[0]
  const b = months[months.length - 1]
  if (months.length === 1) return shortOf(a)
  return a.year === b.year ? `${MONTH_SHORT[a.month]} – ${MONTH_SHORT[b.month]} ${String(b.year).slice(2)}` : `${shortOf(a)} – ${shortOf(b)}`
}

// Cuántos de los meses pedidos existen: "7 con datos". null con el rango completo.
export const coverage = (actual, requested) => (actual >= requested ? null : `${actual} con ${actual === 1 ? 'dato' : 'datos'}`)
