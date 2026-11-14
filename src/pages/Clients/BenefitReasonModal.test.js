import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BenefitReasonModal from './BenefitReasonModal'

const setup = (props = {}) => {
  const onClose = jest.fn()
  const onSave = jest.fn(() => Promise.resolve())
  const all = {
    isOpen: true,
    onClose,
    onSave,
    title: 'Motivo del descuento',
    summary: '10% · ene 2027 – mar 2027 · 3 meses',
    hint: 'Se cambia en los 3 meses del tramo. No cambia montos.',
    initialReason: 'Convenio',
    ...props
  }
  const utils = render(<BenefitReasonModal {...all} />)
  return { ...utils, onClose: all.onClose, onSave: all.onSave, props: all }
}

const box = () => screen.getByRole('textbox', { name: /Motivo/ })
const save = () => screen.getByRole('button', { name: 'Guardar' })
const type = value => fireEvent.change(box(), { target: { value } })

describe('BenefitReasonModal', () => {
  test('arranca con el motivo actual, el resumen y la ayuda', () => {
    setup()
    expect(screen.getByText('Motivo del descuento')).toBeInTheDocument()
    expect(screen.getByText('10% · ene 2027 – mar 2027 · 3 meses')).toBeInTheDocument()
    expect(screen.getByText(/No cambia montos/)).toBeInTheDocument()
    expect(box()).toHaveValue('Convenio')
  })

  test('sin motivo previo arranca vacío', () => {
    setup({ initialReason: null })
    expect(box()).toHaveValue('')
  })

  test('Guardar está deshabilitado mientras el motivo no cambie (recortado)', () => {
    setup()
    expect(save()).toBeDisabled()
    type('  Convenio  ')
    expect(save()).toBeDisabled()
    type('Reclamo')
    expect(save()).toBeEnabled()
  })

  test('guarda el motivo recortado y cierra', async () => {
    const { onSave, onClose } = setup()
    type('  Reclamo  ')
    fireEvent.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSave).toHaveBeenCalledWith('Reclamo')
  })

  test('vaciarlo guarda null', async () => {
    const { onSave, onClose } = setup()
    type('   ')
    fireEvent.click(save())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSave).toHaveBeenCalledWith(null)
  })

  test('si falla, muestra el error y queda abierto', async () => {
    const onSave = jest.fn(() => Promise.reject(new Error('No autorizado')))
    const { onClose } = setup({ onSave })
    type('Reclamo')
    fireEvent.click(save())
    expect(await screen.findByText('No autorizado')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(box()).toHaveValue('Reclamo')
    expect(save()).toBeEnabled()
  })

  test('al reabrirlo vuelve al motivo actual', () => {
    const { rerender, props } = setup()
    type('Otro')
    rerender(<BenefitReasonModal {...props} isOpen={false} />)
    rerender(<BenefitReasonModal {...props} isOpen />)
    expect(box()).toHaveValue('Convenio')
  })
})
