# Lessons

## PostgREST embeds: UNIQUE FK → objeto, no array
`client_addresses` tiene `UNIQUE(client_id)`. Cuando una relación embebida tiene
constraint UNIQUE en la FK, PostgREST/supabase-js la detecta como **uno-a-uno** y
la devuelve como **objeto** (`{street: ...}`), NO como array (`[{street: ...}]`).
- Síntoma: `client.client_addresses?.[0]?.street` siempre da `undefined` → guards
  de "no tiene dirección" disparan falsos positivos aunque el dato exista.
- Regla: al leer un embed, no asumir array. Normalizar:
  `const row = Array.isArray(a) ? a[0] : a`. (helper `addrStreet` en `biller/index.ts`)
- Pasó en `sync_client` Y en `emit_invoice` (este último emitía facturas con
  dirección vacía sin avisar). Revisar todos los embeds de tablas con FK única.

## Verificar antes de afirmar "no existe X" en una API externa
Caso Biller: la doc Postman es JS y WebFetch devolvía vacío → casi afirmo "no hay
endpoint de búsqueda" sin evidencia. La forma correcta: leer el JSON crudo de la
colección vía `https://documenter.gw.postman.com/api/collections/<view>/<pubid>`.
Confirmar contra la fuente antes de concluir, sobre todo si el usuario duda.

## La fuente de verdad es la DB/código, no CLAUDE.md ni los specs
Afirmé que frecuencia de plan era 1-4 (sale del data model y "Reglas de precios"
del CLAUDE.md). El usuario sabía que pueden ser 5 días. La realidad: CHECK de
client_plans permite 1-5 y plan_pricing tiene 15 combos (5 freq x 3 horarios).
CLAUDE.md y los specs pueden estar desactualizados. Para constraints/enums/valores
permitidos, verificar SIEMPRE contra el esquema vivo (CHECK constraints, tablas de
catálogo como plan_pricing) antes de documentar o decidir. Corregido CLAUDE.md
(líneas de Client, PlanPricing y Reglas de precios) para no propagar el error.

## Enum "hardcodeado" → dinámico: grepear TODAS las validaciones, no solo el CHECK
Al convertir los motivos de baja (lista fija) en gestionables por DB (tabla
`deactivation_reasons`, mig 044), dropeé el CHECK de `clients.deactivation_reason`
pero se me escapó que el RPC `deactivate_client` (mig 030) validaba el motivo
contra la MISMA lista vieja hardcodeada con `RAISE EXCEPTION 'Invalid deactivation
reason'`. Resultado: la baja con motivos nuevos fallaba con 400 en producción.
- Síntoma: error de dominio ("Invalid X") con código 400, NO el error típico de
  CHECK constraint de Postgres → señal de que hay validación en plpgsql, no en el schema.
- Regla: al migrar un enum/lista a datos dinámicos, grepear el valor en TODO
  `supabase/migrations/`: `CHECK`, `RAISE EXCEPTION`, `NOT IN (...)`, `= ANY`, y
  funciones que lo reciban como parámetro. El review de diff no lo caza si el RPC
  no está en el diff — buscar consumidores fuera del diff explícitamente.
- Fix elegante: validar contra la tabla fuente de verdad
  (`EXISTS (SELECT 1 FROM deactivation_reasons WHERE key = p_reason AND is_active)`),
  no re-hardcodear la lista.

## Al copiar el cuerpo de una función SQL, buscar si una migración POSTERIOR la reemplazó
Escribiendo la migración 084 copié `register_absence` de la 068 sin chequear que la
**069** la había reemplazado después con una guarda anti-doble-crédito (`v_has_consumed`,
"Fix (final review #3)"). El plan mandaba copiar de la 068, así que el error viajó del
plan a la implementación: habría revertido en producción un fix ya aplicado, re-otorgando
un crédito de recupero ya consumido al re-marcar una falta.
- Regla: antes de copiar el cuerpo de cualquier función, `grep -rn "<nombre>"
  supabase/migrations/*.sql` y usar la aparición de número MÁS ALTO, no la que uno
  recuerda. Lo mismo para vistas (`invoices_view`) y para RPCs que se editan por
  `CREATE OR REPLACE` en varias migraciones.
- La transcripción de memoria también falló: mi versión del cuerpo de `unregister_absence`
  tenía cuatro diferencias con la real (mensaje de error, condición del EXISTS/DELETE,
  `is_justified = false` en vez de `NULL`, y `reason` `'absence_undone'` en vez de
  `'reverted_justified_absence'`). Nunca transcribir SQL de memoria: abrir el archivo.

## Un tooltip con `title` nativo es casi invisible; y `display:contents` no tiene caja
Dos errores encadenados en el mismo componente:
1. Usé el atributo `title` nativo para mostrar el motivo de una falta. El usuario no lo
   vio: es gris del sistema y tarda ~1s. Si se pide "tooltip en hover", hacer uno real.
2. Al hacerlo real, el wrapper usaba `display: contents` para no romper el layout flex —
   pero un elemento con `display: contents` **no genera caja**, así que
   `getBoundingClientRect()` devuelve todo en cero y el tooltip aterrizó en la esquina
   de la pantalla. Medir `firstElementChild`, no el wrapper.
- Regla más general: un componente de posicionamiento no se da por hecho leyendo el
  código. jsdom no hace layout, así que el test tiene que mockear
  `getBoundingClientRect` POR ELEMENTO para reproducir el caso real (wrapper sin caja,
  hijo con caja). Ver `src/components/ui/Tooltip.test.js`.

## Verificar el estado de la DB antes de afirmar que algo no se escribió
Dije "sigue sin haber ninguna fila escrita" sobre el aporte de directores cuando el
usuario ya la había generado abriendo la pantalla. Lo di por sentado en vez de volver a
consultar la base después de su mensaje. Si el usuario dice que ve algo distinto de lo
que yo creo, la base gana: consultarla antes de responder.

## El grep para "¿cuál es la definición vigente?" tiene que ser exhaustivo, y la base manda
Reincidencia de la lección anterior, con un modo de fallo nuevo. Al escribir la migración
088 hice `grep -rln ... | tail -2` y leí "028" como la versión vigente de
`get_dashboard_finance_series`. El listado completo era 027, 028, 042, 048 y **052**: la
vigente era la 052. Reemplacé la función con un cuerpo derivado de la 028 y perdí en
producción el filtro `c.client_type = 'regular'` del CTE de previsto (que habían agregado
las migraciones 042 y 048). El previsto de agosto 2026 pasó de 1.633.040 a 1.663.770:
clientes de caridad y a prueba sumando al ingreso previsto.
- Lo caché sólo porque comparé los números antes y después y me llamó la atención que el
  cobrado diera EXACTAMENTE igual: ese "no cambió nada" era la pista de que la función que
  yo creía estar reemplazando no era la que estaba viva.
- Regla: antes de reemplazar cualquier función, leer la definición viva de la base:
  `SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = '<nombre>'`. Es la única
  fuente infalible — el grep sobre migraciones es un índice, no la verdad. Si igual se
  greppea, `| sort` y mirar el MAYOR; nunca `tail -N` sobre un listado sin ordenar.
- Regla 2: medir SIEMPRE una métrica de control antes y después de tocar una función de
  agregación, y del lado que se supone que NO cambia (acá: previsto), no sólo del que sí.

## Antes de pushear a master, compilar como Vercel: `CI=true`
Pusheé el dashboard v2 (fases 5-9) con los tests en verde y un `npm run build` local que
compilaba, y el deploy de Vercel falló: Vercel corre el build con `CI=true` y CRA trata
ahí cada warning de ESLint como error. Un `useLayoutEffect` sin dependencias que llamaba a
`setWidth` (`react-hooks/exhaustive-deps`) alcanzó para tirar el deploy. Los tests de jest
no corren ESLint, así que tampoco lo veían.
- Regla: antes de cualquier push a master, `CI=true npx craco build` tiene que terminar en
  "Compiled successfully". Un warning local es un deploy roto.

## Portar una maqueta es portar también sus textos
En el dashboard v2 cambié muchos títulos y subtítulos de la maqueta ("cupo" → "lugar",
"Ingresos, gastos y margen" → "Mes a mes, en pesos", "usuarios" → "clientes", etc.) sin
avisarle a nadie, y el cliente no reconocía su propio dashboard. Solo uno de esos cambios
estaba acordado (decisión 4 del plan). Los demás entraron al implementar y nadie los revisó
como lista.
- Regla: el texto visible de una maqueta es parte del diseño. Se copia literal.
- Si un texto de la maqueta describe mal el dato real, no se reescribe por cuenta propia:
  se anota en una lista "textos que cambiarían" con maqueta / propuesta / por qué, y se
  pregunta antes de cambiarlo.
- Al cerrar cada fase, comparar las etiquetas de la UI contra la maqueta (script de
  extracción de títulos, subtítulos y props `label`/`hint`/`title`) y mostrar las
  diferencias.

## El IVA sale de lo facturado, nunca de lo cobrado
Propuse descontar el IVA del servicio del mes (lo devengado) como si fuera lo que se
factura, y antes el v2 lo descontaba de lo cobrado (bruto / 1,22 fila por fila). Las dos
están mal: la boleta de IVA se paga según los CFE emitidos en el mes. Lo facturado puede
diferir del servicio (sub-facturación, override del modal de Biller) y del cobro (una promo
cobra el paquete en el ancla pero factura mes a mes).
- Regla: el IVA del mes = Σ (gross − net) por línea de los CFE con `invoice_date` en el mes,
  tomado del snapshot que guarda `mark_invoice_emitted` en `monthly_invoices`.
- Lo único que se estima es el mes en curso y el anterior (que a veces se factura con días de
  atraso), para las filas todavía sin emitir, con la misma regla de default que la edge
  function `biller`. Se marca como estimado. En un mes más viejo, lo no facturado no paga IVA.

## No sacar una opción que la versión anterior daba
El v2 dejó la fecha de emisión fija en el último día hábil del mes ("No se edita") y
bloqueó emitir antes de esa fecha. El dashboard anterior dejaba elegir emisión y
vencimiento, y el usuario lo necesitaba ("por lo que sea, debería poder emitir con la
fecha que yo quiera").
- Regla: al portar un flujo, lo que el flujo viejo dejaba editar sigue siendo editable. Un
  buen default (el último día hábil) va como valor inicial, no como candado.
- Si un candado parece necesario, se propone y lo confirma el usuario antes de
  implementarlo; una fecha rara se avisa, no se bloquea.

## Un servidor de preview viejo muestra un bug ya arreglado
Después de mergear el fix de la fecha de emisión, el usuario volvió a ver el candado. En
master y en producción ya no estaba: los dev servers locales (3010, 3011) seguían corriendo
desde worktrees de ramas anteriores al fix.
- Regla: ante "sigue pasando" después de un fix mergeado, antes de tocar código fijarse qué
  está sirviendo lo que mira el usuario: el bundle de producción (`gervital.vercel.app`) y
  el `cwd` de cada dev server (`lsof -a -p <pid> -d cwd`).
- Al mergear una rama, el preview que se levantó desde su worktree se reinicia desde master
  o se apaga.

## El checkout principal es compartido: nunca `git switch` ahí sin mirar
Para la periodicidad libre de gastos fijos hice `git switch -c` en el checkout principal.
Otra sesión estaba trabajando ahí mismo (dashboard v2 asistencia, en `feat/dv2-attendance`,
con cambios sin commitear): el switch le movió la rama y su próximo commit habría caído en
la mía. Al deshacerlo, un `$VAR` con varios paths en zsh (que no separa palabras) dejó un
patch vacío y el `git checkout --` borró mis cambios: los tuve que rehacer.
- Regla: antes de crear una rama, `git status` + `git worktree list` + `git reflog -3`. Si
  hay cambios que no son míos o un checkout reciente que no hice, trabajar en un worktree
  nuevo (`.claude/worktrees/<nombre>`) y no tocar el principal.
- Regla: en zsh, nunca pasar una lista de paths en un `$VAR`; escribirlos explícitos (o
  usar un array). Y antes de un `checkout --` que descarta cambios, comprobar que el
  respaldo no está vacío (`wc -l` del patch).
