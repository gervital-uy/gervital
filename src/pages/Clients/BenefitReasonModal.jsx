import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import BenefitReasonField, { reasonOrNull } from './BenefitReasonField'

// Editar el motivo de un descuento suelto o de una promo ya creados (mig 096). El
// motivo no mueve plata: no cambia montos y se puede editar aunque los meses estén
// cobrados o facturados.
//   · summary: qué se edita (p. ej. "10% · ene 2027 – mar 2027 · 3 meses").
//   · hint: la línea de ayuda debajo (a qué meses aplica; que no cambia montos).
//   · onSave(reason): recibe el motivo recortado, o null si quedó vacío. Si rechaza,
//     el error se muestra y el modal queda abierto.
export default function BenefitReasonModal({ isOpen, onClose, title, summary, hint = 'No cambia montos.', initialReason, onSave }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!isOpen) return
    setText(initialReason || '')
    setError(null)
  }, [isOpen, initialReason])

  const unchanged = reasonOrNull(text) === reasonOrNull(initialReason)

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      await onSave(reasonOrNull(text))
      onClose()
    } catch (err) {
      setError(err?.message || 'Error al guardar el motivo')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <div className="space-y-4">
        <div>
          {summary && <p className="text-sm font-medium text-gray-700">{summary}</p>}
          {hint && <p className="mt-0.5 text-xs text-gray-400">{hint}</p>}
        </div>

        <BenefitReasonField value={text} onChange={setText} />

        {error && (
          <div className="p-2.5 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={handleSave} loading={saving} disabled={unchanged}>Guardar</Button>
        </div>
      </div>
    </Modal>
  )
}
