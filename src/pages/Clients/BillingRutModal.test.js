import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BillingRutModal from './BillingRutModal'
import { lookupRut, saveBillingRut } from '../../services/biller/billerService'

jest.mock('../../services/biller/billerService', () => ({ lookupRut: jest.fn(), saveBillingRut: jest.fn() }))

const client = { id: 'c1', firstName: 'Ana', lastName: 'Pérez', email: 'ana@gmail.com' }
const ARCOS = { rut: '214987440015', razonSocial: 'ARCOS PLATEADOS SRL', direccion: 'AMEZAGA 2100', ciudad: 'MONTEVIDEO', departamento: 'MONTEVIDEO' }

const setup = (props = {}) => {
  const onSaved = jest.fn()
  const onClose = jest.fn()
  render(<BillingRutModal isOpen client={client} billingRut={null} onSaved={onSaved} onClose={onClose} {...props} />)
  return { onSaved, onClose, rutInput: screen.getByPlaceholderText(/12 dígitos/), checkbox: screen.getByRole('checkbox', { name: 'Facturar con RUT' }) }
}

beforeEach(() => jest.resetAllMocks())

test('el checkbox arranca deshabilitado y un dígito verificador malo no consulta a DGI', () => {
  const { rutInput, checkbox } = setup()
  expect(checkbox).toBeDisabled()
  fireEvent.change(rutInput, { target: { value: '214987440016' } })
  expect(screen.getByText(/dígito verificador no coincide/)).toBeInTheDocument()
  expect(lookupRut).not.toHaveBeenCalled()
  expect(checkbox).toBeDisabled()
})

test('con el RUT verificado en DGI se habilita el checkbox y guarda', async () => {
  lookupRut.mockResolvedValue(ARCOS)
  saveBillingRut.mockResolvedValue({ ...ARCOS, email: null, billWithRut: true })
  const { rutInput, checkbox, onSaved } = setup()
  fireEvent.change(rutInput, { target: { value: '21 498744 0015' } })
  expect(lookupRut).toHaveBeenCalledWith('214987440015')
  expect(await screen.findByText('ARCOS PLATEADOS SRL')).toBeInTheDocument()
  expect(checkbox).toBeEnabled()
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(saveBillingRut).toHaveBeenCalledWith('c1', { rut: '214987440015', email: null, billWithRut: true })
})

test('si DGI no tiene el RUT, el checkbox sigue deshabilitado', async () => {
  lookupRut.mockRejectedValue(new Error('DGI no tiene registrado ese RUT'))
  const { rutInput, checkbox } = setup()
  fireEvent.change(rutInput, { target: { value: '214987440015' } })
  expect(await screen.findByText(/DGI no tiene registrado ese RUT/)).toBeInTheDocument()
  expect(checkbox).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
})

test('cambiar el RUT de uno ya guardado lo desverifica y destilda el checkbox', () => {
  lookupRut.mockReturnValue(new Promise(() => {}))
  const { rutInput, checkbox } = setup({ billingRut: { ...ARCOS, email: null, billWithRut: true } })
  expect(checkbox).toBeChecked()
  fireEvent.change(rutInput, { target: { value: '21047573001' } })
  expect(checkbox).not.toBeChecked()
  expect(checkbox).toBeDisabled()
})

test('correo inválido no deja guardar', async () => {
  const { checkbox } = setup({ billingRut: { ...ARCOS, email: null, billWithRut: false } })
  fireEvent.click(checkbox)
  fireEvent.change(screen.getByPlaceholderText(/Si queda vacío/), { target: { value: 'admin@arcos' } })
  expect(screen.getByText('El correo no es válido')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
})
