import { useState, useEffect, useRef } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import Input, { Checkbox } from '../../components/ui/Input'
import { lookupRut, saveBillingRut } from '../../services/biller/billerService'
import { EMAIL_PATTERN, isValidRut, normalizeRut, rutError } from '../../services/billing/rut'

const entityOf = b => b ? { rut: b.rut, razonSocial: b.razonSocial, direccion: b.direccion, ciudad: b.ciudad, departamento: b.departamento } : null

// Datos de la empresa a la que se le factura al cliente. La razón social y el domicilio
// fiscal no se tipean: salen de DGI al verificar el RUT. "Facturar con RUT" se habilita
// sólo con el RUT verificado; la edge function lo vuelve a verificar al guardar.
export default function BillingRutModal({ isOpen, onClose, client, billingRut, onSaved }) {
  const [rutInput, setRutInput] = useState('')
  const [email, setEmail] = useState('')
  const [billWithRut, setBillWithRut] = useState(false)
  const [verified, setVerified] = useState(null)
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupError, setLookupError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const lookupSeq = useRef(0)

  useEffect(() => {
    if (!isOpen) return
    setRutInput(billingRut?.rut || '')
    setEmail(billingRut?.email || '')
    setBillWithRut(!!billingRut?.billWithRut)
    setVerified(entityOf(billingRut))
    setLookupError(null)
    setError(null)
  }, [isOpen, billingRut])

  const rut = normalizeRut(rutInput)
  const isVerified = !!verified && verified.rut === rut
  const formatError = rutError(rutInput)
  const emailTrim = email.trim()
  const emailError = emailTrim && !EMAIL_PATTERN.test(emailTrim) ? 'El correo no es válido' : null
  const checked = billWithRut && isVerified

  const runLookup = async (value) => {
    const seq = ++lookupSeq.current
    setLookingUp(true)
    setLookupError(null)
    try {
      const entity = await lookupRut(value)
      if (seq === lookupSeq.current) setVerified(entity)
    } catch (e) {
      if (seq === lookupSeq.current) setLookupError(e.message)
    } finally {
      if (seq === lookupSeq.current) setLookingUp(false)
    }
  }

  // Con 12 dígitos válidos y sin verificar, consulta a DGI.
  useEffect(() => {
    if (!isOpen || isVerified || !isValidRut(rut)) {
      lookupSeq.current++
      setLookingUp(false)
      return
    }
    runLookup(rut)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, rut, isVerified])

  const unchanged = !!billingRut && billingRut.rut === rut && (billingRut.email || '') === emailTrim && billingRut.billWithRut === checked
  const canSave = isVerified && !emailError && !unchanged && !saving

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await saveBillingRut(client.id, { rut, email: emailTrim || null, billWithRut: checked })
      onSaved(saved)
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!saving) onClose() }} title="Facturación con RUT" size="md">
      <div className="space-y-4">
        <p className="text-sm text-gray-500">
          La empresa a la que se le factura a este cliente. Con RUT la factura sale como e-Factura, con el mismo concepto y los mismos montos.
        </p>

        <div>
          <Input
            label="RUT"
            value={rutInput}
            onChange={e => setRutInput(e.target.value)}
            placeholder="12 dígitos, sin puntos ni guiones"
            inputMode="numeric"
            error={formatError}
            disabled={saving}
          />
          {!formatError && lookingUp && <p className="mt-1 text-sm text-gray-500">Consultando DGI…</p>}
          {!formatError && !lookingUp && lookupError && (
            <p className="mt-1 text-sm text-red-600">
              {lookupError}{' '}
              <button type="button" onClick={() => runLookup(rut)} className="text-indigo-600 hover:underline">Reintentar</button>
            </p>
          )}
        </div>

        {isVerified && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 space-y-2">
            <p className="text-xs font-medium text-green-700">Verificado en DGI</p>
            <div>
              <p className="text-xs text-gray-500">Razón social</p>
              <p className="text-sm font-medium text-gray-900">{verified.razonSocial}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Domicilio fiscal</p>
              <p className="text-sm font-medium text-gray-900">{verified.direccion} · {verified.ciudad}, {verified.departamento}</p>
            </div>
          </div>
        )}

        <Input
          label="Correo para facturas (opcional)"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder={client?.email ? `Si queda vacío, va a ${client.email}` : 'Si queda vacío, va al correo del cliente'}
          error={emailError}
          disabled={saving}
        />

        <div>
          <Checkbox
            label="Facturar con RUT"
            checked={checked}
            disabled={!isVerified || saving}
            onChange={e => setBillWithRut(e.target.checked)}
          />
          <p className="mt-1 ml-6 text-xs text-gray-400">
            {!isVerified
              ? 'Se habilita cuando DGI confirma el RUT.'
              : checked
                ? `Las próximas facturas salen como e-Factura a ${verified.razonSocial}. Las ya emitidas no cambian.`
                : 'Las facturas salen como e-Ticket a la cédula del cliente.'}
          </p>
        </div>

        {error && (
          <div className="p-2.5 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving} disabled={!canSave}>Guardar</Button>
        </div>
      </div>
    </Modal>
  )
}
