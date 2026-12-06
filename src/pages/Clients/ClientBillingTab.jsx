import { useState } from 'react'
import { format } from 'date-fns'
import Button from '../../components/ui/Button'
import BillingRutModal from './BillingRutModal'
import { documentTypeLabel, formatDocumentNumber } from '../../services/clients/medicalConstants'

function Field({ label, children }) {
  return (
    <div>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="font-medium text-gray-900">{children || '-'}</p>
    </div>
  )
}

// Pestaña "Facturación" de la ficha (feature billing): a quién se le emite la factura.
// Sin "Facturar con RUT", e-Ticket a la persona; con, e-Factura a la empresa.
export default function ClientBillingTab({ client, billingRut, onChange }) {
  const [modalOpen, setModalOpen] = useState(false)
  const withRut = !!billingRut?.billWithRut
  const personDoc = client.documentNumber
    ? `${documentTypeLabel(client.documentType)} ${formatDocumentNumber(client.documentNumber, client.documentType)}`
    : 'sin documento'

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-gray-200 px-4 py-3">
        <p className="text-sm text-gray-500">Se factura a</p>
        {withRut ? (
          <p className="font-medium text-gray-900">
            {billingRut.razonSocial} · <span className="font-normal text-gray-600">e-Factura, RUT {billingRut.rut}</span>
          </p>
        ) : (
          <p className="font-medium text-gray-900">
            {client.firstName} {client.lastName} · <span className="font-normal text-gray-600">e-Ticket, {personDoc}</span>
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-medium text-gray-900">Empresa (RUT)</h4>
          <Button size="sm" variant="secondary" onClick={() => setModalOpen(true)}>
            {billingRut ? 'Editar' : 'Cargar RUT'}
          </Button>
        </div>
        {billingRut ? (
          <div className="grid grid-cols-2 gap-6">
            <Field label="RUT">{billingRut.rut}</Field>
            <Field label="Razón social">{billingRut.razonSocial}</Field>
            <Field label="Domicilio fiscal">{billingRut.direccion}</Field>
            <Field label="Ciudad y departamento">{billingRut.ciudad}, {billingRut.departamento}</Field>
            <Field label="Correo para facturas">{billingRut.email || `El del cliente${client.email ? ` (${client.email})` : ''}`}</Field>
            <Field label="Verificado en DGI">{billingRut.dgiVerifiedAt ? format(new Date(billingRut.dgiVerifiedAt), 'd/M/yyyy') : null}</Field>
          </div>
        ) : (
          <p className="text-sm text-gray-500">Sin RUT cargado. Si a este cliente se le factura a una empresa, cargá su RUT.</p>
        )}
      </div>

      <BillingRutModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        client={client}
        billingRut={billingRut}
        onSaved={onChange}
      />
    </div>
  )
}
