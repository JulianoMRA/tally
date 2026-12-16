// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NovaMovimentacaoModal } from '../NovaMovimentacaoModal'

describe('NovaMovimentacaoModal (R14)', () => {
  afterEach(cleanup)

  it('valida campos obrigatórios, recusa valor zero ou negativo e envia Saída/Entrada', async () => {
    const usuario = userEvent.setup()
    const onConfirmar = vi.fn().mockResolvedValue(undefined)
    const onCancelar = vi.fn()

    render(
      <NovaMovimentacaoModal hoje="2026-12-16" onConfirmar={onConfirmar} onCancelar={onCancelar} />
    )

    const botao = screen.getByRole('button', {
      name: 'Registrar movimentação'
    }) as HTMLButtonElement
    expect(botao.disabled).toBe(true)
    expect(screen.getByRole('radio', { name: 'Saída' }).getAttribute('aria-checked')).toBe('true')

    // Clicar no overlay não fecha (fecharNoOverlay={false}).
    const dialogo = screen.getByRole('dialog', { name: 'Nova movimentação' })
    await usuario.click(dialogo.parentElement!)
    expect(onCancelar).not.toHaveBeenCalled()

    await usuario.type(screen.getByLabelText(/Descrição/), '  Depósito em espécie  ')
    await usuario.type(screen.getByLabelText(/Valor \(R\$\)/), '-50,00')
    expect(screen.getByText('Valor inválido.')).toBeTruthy()
    expect(botao.disabled).toBe(true)

    await usuario.clear(screen.getByLabelText(/Valor \(R\$\)/))
    await usuario.type(screen.getByLabelText(/Valor \(R\$\)/), '0,00')
    expect(screen.getByText('Valor deve ser maior que zero.')).toBeTruthy()
    expect(botao.disabled).toBe(true)

    await usuario.clear(screen.getByLabelText(/Valor \(R\$\)/))
    await usuario.type(screen.getByLabelText(/Valor \(R\$\)/), '250,50')
    await usuario.click(screen.getByRole('radio', { name: 'Entrada' }))
    expect(botao.disabled).toBe(false)

    await usuario.click(botao)
    expect(onConfirmar).toHaveBeenCalledWith({
      direcao: 'Entrada',
      descricao: 'Depósito em espécie',
      valorCentavos: 25050,
      dataMovimentacao: '2026-12-16'
    })
  })

  it('aceita data futura informando que entra como agendada e exibe erro do main sem fechar', async () => {
    const usuario = userEvent.setup()
    const onConfirmar = vi.fn().mockRejectedValue(new Error('Falha simulada'))

    render(
      <NovaMovimentacaoModal hoje="2026-12-16" onConfirmar={onConfirmar} onCancelar={vi.fn()} />
    )

    await usuario.type(screen.getByLabelText(/Descrição/), 'Transferência agendada')
    await usuario.type(screen.getByLabelText(/Valor \(R\$\)/), '100,00')
    const campoData = screen.getByLabelText(/Data/)
    await usuario.clear(campoData)
    await usuario.type(campoData, '2026-12-25')

    expect(screen.getByText(/entra como agendada/i)).toBeTruthy()

    await usuario.click(screen.getByRole('button', { name: 'Registrar movimentação' }))
    expect(await screen.findByText('Falha simulada')).toBeTruthy()
  })
})
