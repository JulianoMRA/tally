// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConciliarSaldoModal } from '../ConciliarSaldoModal'

describe('ConciliarSaldoModal (R14)', () => {
  afterEach(cleanup)

  it('mostra Saldo hoje no Tally, prévia ao vivo positiva/negativa e recusa diferença zero', async () => {
    const usuario = userEvent.setup()
    const onConfirmar = vi.fn().mockResolvedValue(undefined)

    render(
      <ConciliarSaldoModal
        saldoHojeCentavos={100000}
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )

    expect(screen.getByText('Saldo hoje no Tally')).toBeTruthy()
    expect(screen.getByText(/R\$\s*1\.000,00/)).toBeTruthy()

    const campoBanco = screen.getByLabelText(/Saldo atual no banco \(R\$\)/)
    const confirmar = screen.getByRole('button', {
      name: 'Confirmar conciliação'
    }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)

    // Diferença = 0 -> desabilita confirmar e avisa.
    await usuario.type(campoBanco, '1000,00')
    expect(screen.getByText(/O saldo já está conciliado/i)).toBeTruthy()
    expect(confirmar.disabled).toBe(true)

    // Diferença positiva (+R$ 12,50).
    await usuario.clear(campoBanco)
    await usuario.type(campoBanco, '1012,50')
    expect(screen.getByText(/Será registrado um ajuste de \+R\$\s*12,50/)).toBeTruthy()
    expect(confirmar.disabled).toBe(false)

    // Diferença negativa (-R$ 4,20).
    await usuario.clear(campoBanco)
    await usuario.type(campoBanco, '995,80')
    expect(screen.getByText(/Será registrado um ajuste de -R\$\s*4,20/)).toBeTruthy()
    expect(confirmar.disabled).toBe(false)

    // Saldo negativo no banco (-R$ 50,00 -> ajuste de -R$ 1.050,00).
    await usuario.clear(campoBanco)
    await usuario.type(campoBanco, '-50,00')
    expect(screen.getByText(/Será registrado um ajuste de -R\$\s*1\.050,00/)).toBeTruthy()

    await usuario.type(screen.getByLabelText(/Observação/), '  Tarifa bancária  ')
    await usuario.click(confirmar)

    expect(onConfirmar).toHaveBeenCalledWith({
      saldoBancoCentavos: -5000,
      observacao: 'Tarifa bancária'
    })
  })

  it('exibe erro quando valor é inválido ou quando o main recusa', async () => {
    const usuario = userEvent.setup()
    const onConfirmar = vi.fn().mockRejectedValue(new Error('Erro ao conciliar'))

    render(
      <ConciliarSaldoModal
        saldoHojeCentavos={50000}
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    )

    const campoBanco = screen.getByLabelText(/Saldo atual no banco \(R\$\)/)
    await usuario.type(campoBanco, 'abc')
    expect(screen.getByText('Valor inválido.')).toBeTruthy()

    await usuario.clear(campoBanco)
    await usuario.type(campoBanco, '0,00')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar conciliação' }))
    expect(await screen.findByText('Erro ao conciliar')).toBeTruthy()
  })
})
