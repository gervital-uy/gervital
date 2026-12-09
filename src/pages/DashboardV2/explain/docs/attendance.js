import {
  ADHERENCE_BASE_MONTHS, ADHERENCE_DROP_PP, ADHERENCE_FLOOR, ADHERENCE_MIN_TURNS, SEGMENT_MIN_TURNS
} from '../../../../services/dashboardV2/attendanceView'
import { DASH, formatDecimal, plural } from '../../format'

// Explicaciones de la pestaña Asistencia: las de la maqueta, con las frases que no
// se cumplen con los datos reales corregidas (el aviso son las justificadas, el
// motivo sale de las notas de la falta, la motivación de los informes de
// seguimiento, no hay calendario de feriados). ctx = { month, segments, adherence,
// motivation, trial, monthLabel }: month es attendanceView.month(i); segments
// { dimension, rows } del corte elegido.

const isNum = v => typeof v === 'number' && Number.isFinite(v)
const count = v => (isNum(v) ? String(v) : DASH)
const comma = (v, decimals = 0) => (isNum(v) ? formatDecimal(v, decimals) : DASH)
const pct = (part, whole, decimals = 0) => (isNum(part) && isNum(whole) && whole > 0 ? `${formatDecimal((part / whole) * 100, decimals)}%` : DASH)
const ratePct = rate => (isNum(rate) ? `${Math.round(rate * 100)}%` : DASH)
const rangeOf = values => {
  const list = values.filter(isNum)
  return list.length ? { min: Math.min(...list), max: Math.max(...list) } : null
}

const SUSPENSIONS = 'Las suspensiones pactadas son las licencias: faltas justificadas que no se cobran.'

const attendanceRate = ({ month: m = {} }) => ({
  title: 'Tasa de asistencia',
  unit: ['turnos', 'mes seleccionado'],
  what: 'Qué proporción de los turnos previstos se terminó usando, contando los recuperos como asistencia.',
  rows: [
    { label: 'Asistidos', text: count(m.attended) },
    { label: 'Recuperos', text: count(m.recoveries), op: '+' },
    { label: 'Dividido: esos dos más las ausencias', text: '', op: '÷' },
    { label: 'Faltas con aviso previo', text: count(m.justified) },
    { label: 'Faltas sin aviso', text: count(m.unjustified) }
  ],
  total: { label: 'Tasa de asistencia', text: ratePct(m.rate) },
  source: `Sale del registro diario por excepción: cada turno contratado queda marcado como asistido, falta —con su motivo, cargado en la ficha del usuario— o recuperación en otro día. Lo contratado es el plan de cada usuario activo cruzado con los días hábiles del mes, menos las suspensiones pactadas. Se cuenta en asistencias-TURNO y no en personas ni en días: una jornada completa son dos turnos del mismo día. ${SUSPENSIONS}`,
  caveat: `Tres cosas. Las recuperaciones entran en el numerador Y en el denominador: recuperar una falta no la borra, la compensa — si solo sumaran arriba, un mes podría pasar del 100%. Las suspensiones pactadas (${count(m.suspended)} turnos este mes) quedan afuera de los dos lados, porque una pausa acordada no es una falta; por eso la tasa no se desploma en los meses de vacaciones, pero tampoco dice qué parte del aforo se ocupó realmente — eso está en Comercial, en ocupación de la capacidad. Y lo que se separa arriba es el aviso: con aviso son las faltas cargadas como justificadas y sin aviso las no justificadas.`
})

const absences = ({ month: m = {} }) => ({
  title: 'Faltas del mes',
  unit: ['asistencias-turno', 'mes seleccionado'],
  what: 'Cuántos turnos contratados del mes no se asistieron. Es un conteo de turnos, no de personas ni de días: una jornada completa son dos turnos del mismo día.',
  rows: [
    { label: 'Turnos contratados del mes', text: count(m.contracted) },
    { label: 'Faltas', text: count(m.absences), op: '÷' },
    { label: 'De esas, con aviso previo', text: count(m.justified) },
    { label: 'De esas, sin aviso', text: count(m.unjustified) }
  ],
  total: { label: 'Faltas sobre lo contratado', text: pct(m.absences, m.contracted, 1) },
  source: 'Registro por excepción: el equipo carga la falta en la ficha del usuario el día que ocurre, con su motivo. Lo contratado sale del plan de cada usuario activo cruzado con los días hábiles del mes, menos las suspensiones pactadas — un acuerdo de pausa no es una falta y no entra en ninguno de los dos lados.',
  caveat: `Con aviso son las faltas cargadas como justificadas y sin aviso las no justificadas; el detalle está en el cuadrante de al lado. Y el nivel absoluto de este número depende del tamaño del padrón y de los días hábiles del mes, así que para comparar entre meses sirve el porcentaje y no el conteo: ${count(m.absences)} faltas sobre ${count(m.contracted)} turnos es ${pct(m.absences, m.contracted, 1)}, y es ese porcentaje el que está graficado en la tendencia mensual.`
})

const unnotified = ({ month: m = {} }) => ({
  title: 'Faltas sin aviso',
  unit: ['asistencias-turno', 'mes seleccionado'],
  what: 'De las faltas del mes, cuántas quedaron cargadas como no justificadas: para el centro, una falta sin aviso es una falta no justificada.',
  rows: [
    { label: 'Faltas del mes', text: count(m.absences) },
    { label: 'Con aviso previo', text: count(m.justified), op: '−' },
    { label: 'Sin aviso', text: count(m.unjustified), op: '=' }
  ],
  total: { label: 'Sin aviso sobre el total de faltas', text: pct(m.unjustified, m.absences) },
  source: 'Sale de cómo se carga cada falta en la ficha del usuario: justificada o no justificada. Las justificadas cuentan como con aviso y las no justificadas como sin aviso. La suma de las dos es exactamente las faltas del mes, y el detalle por usuario y motivo se abre desde el botón de cada fila en la tabla por segmento.',
  caveat: 'Una falta avisada libera el lugar en el auto, permite ofrecer un recupero y ajustar la actividad del día; una sin aviso es un viaje perdido y un cupo vacío. Y la acción no recae sobre el usuario sino sobre el circuito de comunicación con las familias, que es gestionable. El color se enciende por encima del 35% porque una parte de las faltas sin aviso es inevitable —un malestar a las siete de la mañana no se puede anticipar—, así que el objetivo no es cero.'
})

const recovery = ({ month: m = {} }) => ({
  title: 'Recuperación',
  unit: ['turnos', 'mes seleccionado'],
  what: 'Qué parte de las faltas del mes se repuso en otro día. Es la palanca más directa del centro: reprogramar un turno perdido depende de la coordinación, no del usuario.',
  rows: [
    { label: 'Recuperos usados', text: count(m.recoveries) },
    { label: 'Faltas del mes', text: count(m.absences), op: '÷' }
  ],
  total: { label: 'Tasa de recuperación', text: pct(m.recoveries, m.absences) },
  source: 'Los recuperos se agendan desde el módulo de asistencia y quedan asociados a la ausencia que compensan. Cada recupero cuenta en el mes en que ocurre.',
  caveat: `Los recuperos del mes pueden compensar faltas de un mes anterior, así que este porcentaje compara lo repuesto en el mes con lo perdido en el mes, no falta por falta. Los ${count(m.suspended)} turnos de licencia que muestra el subtítulo son días no cobrables. Es plata que no entra, pero está escondida en una línea chica en vez de aparecer en la sección financiera.`
})

const attendanceByDay = ({ month: m = {} }) => ({
  title: 'Asistencia real vs. contratada por día',
  unit: ['asistencias-turno', 'promedio por fecha', 'mes seleccionado'],
  what: 'Lo que cada día de la semana tenía pactado contra lo que efectivamente pasó, promediado sobre las fechas de ese día en el mes. La unidad es la asistencia-turno: un usuario en un turno de un día, así que un día completo cuenta dos. Se promedia a propósito —y no se suma— para que un mes con cinco lunes no parezca mejor que uno con cuatro. La brecha entre las dos barras es servicio facturado y no consumido: no afecta el ingreso del mes, pero es la señal operativa más temprana que tiene el centro.',
  rows: [
    { label: 'Contratadas del mes', text: count(m.contracted) },
    { label: 'Faltas registradas', text: isNum(m.absences) ? `−${m.absences}` : DASH },
    { label: 'Recuperaciones registradas', text: isNum(m.recoveries) ? `+${m.recoveries}` : DASH },
    { label: 'Asistencias reales', text: isNum(m.contracted) && isNum(m.absences) && isNum(m.recoveries) ? String(m.contracted - m.absences + m.recoveries) : DASH },
    { label: 'Suspensiones pactadas (fuera del cálculo)', text: count(m.suspended) }
  ],
  total: { label: 'Tasa de asistencia', text: ratePct(m.rate) },
  source: `El registro es POR EXCEPCIÓN: en Gervital no hay marcado positivo de llegada. Solo se registran dos eventos —la falta, con fecha y motivo, y la recuperación, con fecha—, y si un usuario no tiene ninguno de los dos, el sistema asume que asistió en su modalidad normal. De ahí salen las dos barras. Las contratadas no se registran: se expanden del plan vigente de cada usuario sobre el calendario del mes, día por día, y por eso la suma de las cinco barras es el padrón del mes y no un número aparte. Las reales tampoco se registran: son contratadas − faltas + recuperaciones de cada fecha. Quedan fuera de las contratadas las suspensiones pactadas: una suspensión no es falta, es contrato en pausa. ${SUSPENSIONS}`,
  caveat: `Tres cosas al leerla. La recuperación suma en el día en que ocurre y no en el que se faltó, así que un día puntual puede tener más reales que contratadas: es correcto y el gráfico lo permite. La tasa de recuperación es la que define si la brecha es pérdida o diferimiento —una falta recuperada no es ingreso perdido ni señal de riesgo; una falta que nunca se recupera, sí—, y este mes está en ${pct(m.recoveries, m.absences)}. Y lo más importante: para las alertas operativas toda falta cuenta, con aviso o sin aviso. El aviso cambia qué se puede hacer con la falta, no si la persona vino. Las dos reglas que esta vista debería disparar son dos faltas consecutivas sin recuperación agendada —contacto con la familia dentro de las 24 horas— y una caída de asistencia de más del 25% en cuatro semanas, que pone al usuario en la lista de riesgo. Pendiente de definir con el centro: el calendario de feriados y días de cierre, que hoy no está cargado y por eso ningún día del mes se excluye.`
})

const motivation = ({ motivation: mot = {} }) => {
  const levels = mot.byLevel || {}
  const att = mot.attendance || {}
  const share = l => (isNum(att[l]) ? `${formatDecimal(att[l] * 100, 0)}%` : DASH)
  return {
    title: 'Motivación con Gervital',
    unit: ['usuarios', 'mes seleccionado'],
    what: 'Cómo está repartida la cartera activa entre los tres niveles de motivación que el equipo técnico carga en los informes de seguimiento, y cómo cambia ese reparto según el perfil del usuario. El eje vertical de las barras no está en el medio: está en el borde entre "baja" y el resto, porque la pregunta operativa es cuánta gente está baja. Así todas las franjas miden ese tramo contra la misma línea.',
    rows: [
      { label: `Motivación baja (asisten el ${share('baja')} de lo pactado)`, text: count(levels.baja) },
      { label: `Motivación media (${share('media')})`, text: count(levels.media) },
      { label: `Motivación alta (${share('alta')})`, text: count(levels.alta) },
      { label: `Sin dato (${share('unknown')})`, text: count(levels.unknown) }
    ],
    total: { label: 'Usuarios activos', text: count(mot.total) },
    source: 'El nivel sale del último informe de seguimiento con nivel de motivación de cada cliente, hasta el cierre del mes; quien no tiene ninguno queda en "Sin dato". La apertura no agrega ninguna fuente nueva: cruza ese nivel con el tier, el plan, el horario y la edad del mismo padrón que la asistencia, así que la suma de cualquier corte es siempre la cartera activa del mes. La asistencia de cada nivel no es un dato aparte: reparte las ausencias reales del mes entre los niveles, de manera que el promedio ponderado da exactamente la tasa de asistencia que muestra el encabezado de la pestaña. Las revisiones del mes comparan solo a quien ya estaba el mes anterior y tenía nivel cargado en los dos meses, porque un alta nueva no subió ni bajó de nivel: entró con el que le cargaron.',
    caveat: 'Es un juicio del equipo, no una medición, y eso define cómo hay que leerlo. Primero: el nivel depende de quién lo carga, así que lo comparable es la evolución de un mismo usuario, no el puntaje de dos usuarios distintos. Segundo, y más importante: en una cartera con deterioro cognitivo el techo de motivación no es el mismo para todos. Un nivel bajo en un perfil avanzado no es una falla de atención —es el cuadro—, mientras que un nivel bajo en un perfil preservado sí es una señal, y por eso la vista arranca abierta por tier y no por el total. Lo accionable no es el porcentaje global sino dos cosas puntuales: quién bajó de nivel este mes, y quién está bajo dentro de los tiers A y B. Y la línea de las bajas del último año muestra una correlación, no una causa: puede que la motivación haya caído porque el deterioro avanzó, y que lo mismo haya provocado la baja.'
  }
}

const attendanceBySegment = ({ month: m = {}, segments = {} }) => {
  const range = rangeOf((segments.rows || []).map(r => r.rate))
  const spread = range ? `entre ${comma(range.min)}% y ${comma(range.max)}%` : 'en pocos puntos'
  return {
    title: 'Tasa de asistencia por segmento',
    unit: ['% de turnos contratados', 'mes seleccionado'],
    what: 'La misma tasa de asistencia del cuadrante de arriba, abierta por el corte que elijas: plan contratado, horario o tier de dependencia. Responde si hay un grupo que falta sistemáticamente más que el resto.',
    rows: [
      { label: 'Turnos contratados del mes', text: count(m.contracted) },
      { label: 'Menos faltas', text: count(m.absences), op: '−' },
      { label: 'Más recuperaciones', text: count(m.recoveries), op: '+' },
      { label: 'Denominador: contratados + recuperaciones', text: isNum(m.contracted) && isNum(m.recoveries) ? String(m.contracted + m.recoveries) : DASH, op: '÷' }
    ],
    total: { label: 'Tasa del centro', text: ratePct(m.rate) },
    source: 'El porcentaje es turnos asistidos más recuperaciones, sobre turnos contratados más recuperaciones — exactamente la misma fórmula que la tasa del centro, aplicada a los turnos de cada segmento. Una jornada completa cuenta como dos turnos y las suspensiones pactadas ya salieron de lo contratado. Cada corte reparte el mismo total, así que el promedio ponderado de los segmentos da la tasa del centro: eso lo verifican los tests del tablero, no se asume. Un usuario aparece en un solo segmento de cada corte, nunca en dos. El tier es el de la ficha hoy: no tiene historial.',
    caveat: `Lo que la barra mide es el DESVÍO contra la tasa del centro, no la tasa. Es deliberado: este mes los segmentos caen ${spread}, así que una barra de 0 a 100 los dibujaría casi del mismo largo y la gráfica no diría nada. La tasa absoluta sigue en su columna porque es el número que uno quiere leer; la barra sirve para ver quién se despega. La advertencia que de verdad importa es el tamaño: la columna "turnos" está ahí porque un porcentaje sobre trece turnos y otro sobre doscientos cuarenta no tienen la misma precisión, y dibujados igual se leen igual. Los segmentos con menos de ${SEGMENT_MIN_TURNS} turnos contratados van marcados como "pocos datos" y con la barra atenuada: con cuarenta turnos una sola falta mueve 2,5 puntos, así que por debajo de eso el número habla más del azar que del segmento. Y una lectura que conviene no hacer: un tier con más faltas no es un tier mal atendido. El deterioro avanzado falta más, y eso es el cuadro. Para saber si alguien se está despegando de lo suyo está la tarjeta de adherencia al plan, que compara a cada persona contra su propio patrón. Por último, el botón al final de cada fila abre quiénes fueron esas faltas y con qué motivo quedaron cargadas en la ficha de cada usuario, con el resumen por motivo arriba: la suma de ese panel es exactamente la columna "faltas" de la fila que lo abrió. El motivo sale de las notas de la falta: los motivos rápidos del modal (Vacaciones, Enfermo/a, Invierno, Cita médica) van con su nombre, cualquier otro texto es "Otro motivo" y una falta sin nota es "Motivo no cargado". Esa categoría es el indicador de si el dato sirve: si crece, el resto del panel deja de poder leerse.`
  }
}

const attendanceTrend = ({ month: m = {} }) => {
  const rows = m.trend || []
  const rates = rangeOf(rows.map(r => (r.contracted + r.recoveries > 0 ? ((r.contracted - r.absences + r.recoveries) / (r.contracted + r.recoveries)) * 100 : null)))
  const recoveries = rangeOf(rows.map(r => (r.absences > 0 ? (r.recoveries / r.absences) * 100 : null)))
  const totalContracted = rows.reduce((t, r) => t + (r.contracted || 0), 0)
  const totalAbsences = rows.reduce((t, r) => t + (r.absences || 0), 0)
  const totalRecoveries = rows.reduce((t, r) => t + (r.recoveries || 0), 0)
  return {
    title: 'Tendencia mensual',
    unit: ['% de lo contratado', 'ventana de hasta 12 meses'],
    what: 'Las dos piezas que forman la tasa de asistencia, separadas a propósito porque una se gestiona y la otra no: cuántos de los turnos contratados se perdieron, y qué parte de esas pérdidas se reprogramó.',
    rows: [
      { label: 'Turnos contratados del mes', text: count(m.contracted) },
      { label: 'Faltas', text: `${count(m.absences)} · ${pct(m.absences, m.contracted, 1)} de lo contratado` },
      { label: 'Recuperadas', text: `${count(m.recoveries)} · ${pct(m.recoveries, m.absences)} de las faltas` },
      { label: 'Pérdida neta del mes', text: `${isNum(m.absences) && isNum(m.recoveries) ? pct(m.absences - m.recoveries, m.contracted, 1) : DASH} de lo contratado` }
    ],
    total: { label: 'Tasa de asistencia', text: ratePct(m.rate) },
    source: 'Los tres números salen del registro diario por excepción, el mismo del que sale la tasa de arriba y el gráfico por día: turnos contratados del padrón menos las suspensiones pactadas, faltas cargadas una por una, y recuperaciones con la fecha en que efectivamente ocurrieron. El promedio punteado de cada panel se arma acumulando numeradores y denominadores del período y dividiendo al final, no promediando los porcentajes mensuales: así un mes con menos días hábiles no pesa igual que uno completo.',
    caveat: `La tasa es un cociente dominado por la misma base mes a mes y pertenece a un número, no a una serie: en este período se mueve ${rates ? `entre ${comma(rates.min, 1)}% y ${comma(rates.max, 1)}%` : DASH}. Lo que de verdad se mueve son sus componentes. De los dos paneles, el accionable es el de la derecha: las faltas dependen de la salud de la cartera y de la estación, mientras que reprogramar un turno perdido depende de la coordinación del centro${recoveries ? `, y ahí el rango del período va de ${comma(recoveries.min)}% a ${comma(recoveries.max)}%` : ''}. Dos advertencias de lectura. Los dos paneles son porcentajes pero NO comparten escala —viven en niveles distintos, ${pct(totalAbsences, totalContracted)} y ${pct(totalRecoveries, totalAbsences)} en promedio—, así que la altura de una barra de un panel no se compara con la del otro; están separados justamente para no sugerir esa comparación. Y la pérdida neta del pie no es lo mismo que el complemento de la tasa: la tasa cuenta las recuperaciones en el numerador y en el denominador, así que recuperar una falta no la borra, la compensa parcialmente.`
  }
}

const adherence = ({ adherence: ad = {} }) => ({
  title: 'Adherencia al plan',
  unit: ['usuarios', 'mes seleccionado'],
  what: 'Qué parte de sus turnos contratados asistió cada usuario, y quién se está despegando de su propio patrón. El titular no es un porcentaje sino cuántas personas ameritan una llamada este mes: con una cartera de cuarenta y pico, un indicador accionable es una lista de nombres, no una tasa.',
  rows: [
    { label: 'Usuarios con asistencia suficiente para medir', text: count(ad.measurable) },
    { label: 'De esos, con base propia de meses anteriores', text: count(ad.withBase) },
    { label: 'Caída contra su base que dispara la alerta', text: `${ADHERENCE_DROP_PP} pp` },
    { label: 'Piso absoluto que dispara la alerta', text: `${ADHERENCE_FLOOR}%` },
    { label: 'Para llamar este mes', text: count(ad.alerts?.length) }
  ],
  total: { label: 'Adherencia del centro', text: isNum(ad.center) ? `${ad.center.toFixed(0)}%` : DASH },
  source: `Fórmula por usuario, idéntica a la de la tasa de asistencia de arriba: turnos asistidos más recuperaciones, sobre turnos contratados más recuperaciones. Las suspensiones pactadas salen del denominador —un acuerdo no es una falta—, y por eso la adherencia del centro que figura acá es exactamente la tasa del cuadrante de arriba, no un número paralelo. La base de cada persona se arma acumulando numeradores y denominadores de hasta ${ADHERENCE_BASE_MONTHS === 3 ? 'tres' : ADHERENCE_BASE_MONTHS} meses previos y dividiendo al final: promediar porcentajes mensuales le daría el mismo peso a un mes de tres turnos que a uno completo. Un usuario con menos de ${ADHERENCE_MIN_TURNS === 6 ? 'seis' : ADHERENCE_MIN_TURNS} turnos contratados en el mes no entra, porque ahí una falta vale dieciséis puntos y el porcentaje deja de significar algo. Toda falta cuenta como inasistencia, con aviso o sin aviso: el aviso cambia qué se puede hacer con ella, no si la persona vino. El desglose por aviso está en los cuadrantes de arriba, donde corresponde.`,
  caveat: 'Lo que este indicador no es, y conviene saberlo antes de usarlo. No es un estándar: busqué un KPI de asistencia reconocido en NADSA, en CARF y en el HCBS Quality Measure Set de CMS, y no existe — NADSA exige registrar la asistencia y revisar los días pactados al actualizar el plan de cuidados, pero su propia lista de indicadores de calidad no la incluye, y los "Average Daily Attendance" que circulan vienen de proveedores de software, no de literatura. El único precedente normativo con fórmula dura es de elegibilidad, no de calidad: Louisiana exige a los participantes de centros de día un mínimo de 36 días por trimestre y habilita el egreso del programa por inasistencia. Tampoco promete lo que suele prometerse: la evidencia de que asistir más retrase el ingreso a una residencia está DIVIDIDA — Kelly, Puurveen y Gill (2016) encuentran que más dosis de centro de día lo retrasa, y McCann y colegas (2005) encuentran lo contrario, más días de asistencia y MÁS riesgo de ingreso, y lo atribuyen a una propensión familiar a institucionalizar que ninguno de los dos pudo medir; el estudio que va a dirimirlo todavía está corriendo. Así que subirle la asistencia a alguien no es una intervención con efecto probado. Lo que sí sostiene esta tarjeta: una caída sostenida contra el propio patrón es la señal que los reguladores usan como gatillo para revisar el plan de cuidados, y es un dato que el centro ya tiene todos los días y que a la investigación suele faltarle. Dos límites más. El umbral es relativo a propósito: un tier D con deterioro avanzado falta más que un perfil preservado y eso es el cuadro, no una falla de atención — lo que se mira es el desvío contra uno mismo, y por eso la columna "su base" es la que decide. Y el corte por banda de traslado va con el número de usuarios al lado porque con dos personas en una banda el porcentaje es una anécdota: la accesibilidad sí es una barrera de uso documentada en centros de día, pero para afirmarlo en este centro hace falta mirar varios meses, no una celda.'
})

const trial = ({ trial: t = {} }) => ({
  title: 'Período de prueba',
  unit: ['usuarios', 'mes seleccionado'],
  what: `Cuántos usuarios probaron el centro en los últimos doce meses${isNum(t.months) && t.months < 12 ? ` —hoy ${t.months}, los que la plataforma lleva operando—` : ''} y cuántos se quedaron. Las pruebas se cuentan por el mes en que empezaron, no por el mes en que se resolvieron.`,
  rows: [
    { label: 'Pruebas iniciadas', text: count(t.started) },
    { label: 'Se quedaron', text: count(t.converted) },
    { label: 'No se quedaron', text: count(t.churned) },
    { label: 'En curso, sin resolver', text: isNum(t.started) && isNum(t.resolved) ? String(t.started - t.resolved) : DASH },
    { label: 'Pruebas cerradas', text: count(t.resolved), op: '÷' }
  ],
  total: { label: 'Conversión', text: isNum(t.conversionRate) ? `${t.conversionRate.toFixed(0)}%` : DASH },
  source: `Clientes con fecha de inicio de prueba, con el desenlace de cada uno hoy: se quedó si pasó a cliente antes de darse de baja, y no se quedó si se dio de baja sin pasar a cliente (la misma regla que /bajas). El motivo de los que no se quedaron es el de su baja. No toda alta viene de una prueba, así que "se quedaron" no tiene por qué coincidir con las altas de Comercial.${isNum(t.started) ? ` En la ventana: ${plural(t.started, 'prueba', 'pruebas')}.` : ''}`,
  caveat: 'La conversión se calcula solo sobre las pruebas cerradas: las que siguen abiertas quedan afuera del numerador y del denominador. Es a propósito —contar una prueba en curso como fracaso castigaría al mes por no haber terminado todavía— pero tiene una consecuencia: el porcentaje se mueve solo a medida que se resuelven, sin que haya pasado nada nuevo. En el mes en curso, con varias pruebas abiertas, el dato es provisorio.'
})

const attendanceDocs = {
  attendanceRate,
  absences,
  unnotified,
  recovery,
  attendanceByDay,
  motivation,
  attendanceBySegment,
  attendanceTrend,
  adherence,
  trial
}

export default attendanceDocs
