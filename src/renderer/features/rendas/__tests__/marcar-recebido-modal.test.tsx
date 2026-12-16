// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MarcarRecebidoModal } from '../MarcarRecebidoModal'

describe('MarcarRecebidoModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 29, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
    cleanup()
  })

  it('sem Caixa ativo, não exibe checkbox "Movimentar o caixa" e envia apenas data', async () => {
    const onConfirmar = vi.fn().mockResolvedValue(undefined)
    render(
      <MarcarRecebidoModal
        descricao="Bolsa PET"
        valorReais="R$ 700,00"
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )
    const user = userEvent.setup({ delay: null })

    expect(screen.queryByLabelText('Movimentar o caixa')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Marcar recebido' }))

    expect(onConfirmar).toHaveBeenCalledWith('2026-09-29')
  })

  it('com Caixa ativo, exibe checkbox marcado por padrão para data >= dataInicio', async () => {
    const onConfirmar = vi.fn().mockResolvedValue(undefined)
    render(
      <MarcarRecebidoModal
        descricao="Bolsa PET"
        valorReais="R$ 700,00"
        caixaDataInicio="2026-09-10"
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )
    const user = userEvent.setup({ delay: null })

    const checkbox = screen.getByLabelText('Movimentar o caixa') as HTMLInputElement
    expect(checkbox.checked).toBe(true)
    expect(screen.queryByText(/Data anterior à ativação do Caixa/)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Marcar recebido' }))
    expect(onConfirmar).toHaveBeenCalledWith('2026-09-29', true)
  })

  it('permite desmarcar "Movimentar o caixa" manualmente', async () => {
    const onConfirmar = vi.fn().mockResolvedValue(undefined)
    render(
      <MarcarRecebidoModal
        descricao="Bolsa PET"
        valorReais="R$ 700,00"
        caixaDataInicio="2026-09-10"
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )
    const user = userEvent.setup({ delay: null })

    await user.click(screen.getByLabelText('Movimentar o caixa'))
    await user.click(screen.getByRole('button', { name: 'Marcar recebido' }))

    expect(onConfirmar).toHaveBeenCalledWith('2026-09-29', false)
  })

  it('data anterior à ativação do Caixa desmarca automaticamente com nota, ainda marcável à mão', async () => {
    const onConfirmar = vi.fn().mockResolvedValue(undefined)
    render(
      <MarcarRecebidoModal
        descricao="Bolsa PET"
        valorReais="R$ 700,00"
        caixaDataInicio="2026-09-10"
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )
    const user = userEvent.setup({ delay: null })
    const inputData = screen.getByLabelText('Data de recebimento') as HTMLInputElement
    const checkbox = screen.getByLabelText('Movimentar o caixa') as HTMLInputElement

    fireEvent.change(inputData, { target: { value: '2026-09-05' } })

    expect(checkbox.checked).toBe(false)
    expect(screen.getByText('Data anterior à ativação do Caixa (10/09/2026)')).toBeTruthy()

    // Ainda marcável à mão
    await user.click(checkbox)
    expect(checkbox.checked).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Marcar recebido' }))
    expect(onConfirmar).toHaveBeenCalledWith('2026-09-05', true)
  })

  it('voltar a data para >= ativação re-marca automaticamente e oculta a nota', () => {
    render(
      <MarcarRecebidoModal
        descricao="Bolsa PET"
        valorReais="R$ 700,00"
        caixaDataInicio="2026-09-10"
        onConfirmar={vi.fn()}
        onCancelar={vi.fn()}
      />
    )
    const inputData = screen.getByLabelText('Data de recebimento') as HTMLInputElement
    const checkbox = screen.getByLabelText('Movimentar o caixa') as HTMLInputElement

    fireEvent.change(inputData, { target: { value: '2026-09-05' } })
    expect(checkbox.checked).toBe(false)

    fireEvent.change(inputData, { target: { value: '2026-09-12' } })
    expect(checkbox.checked).toBe(true)
    expect(screen.queryByText(/Data anterior à ativação do Caixa/)).toBeNull()
  })
})
