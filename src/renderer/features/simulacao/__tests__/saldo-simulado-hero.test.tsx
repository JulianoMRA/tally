// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { SaldoSimuladoHero } from '../SaldoSimuladoHero'

describe('SaldoSimuladoHero (R16, RF-SIM-05)', () => {
  afterEach(cleanup)

  it('exibe o rótulo "Saldo simulado" e a origem da base nos modos mes, caixa e manual', () => {
    const { rerender } = render(
      <SaldoSimuladoHero
        resultado={{
          baseCentavos: 20000,
          totalEntradasCentavos: 5000,
          totalSaidasCentavos: 3000,
          saldoSimuladoCentavos: 22000
        }}
        qtdItensAtivos={2}
        qtdItensDesligados={0}
        origemBase="sobra projetada de dez/2026"
      />
    )

    expect(screen.getByRole('region', { name: 'Saldo simulado' })).toBeTruthy()
    expect(screen.getByText('sobra projetada de dez/2026')).toBeTruthy()

    rerender(
      <SaldoSimuladoHero
        resultado={{
          baseCentavos: 124050,
          totalEntradasCentavos: 0,
          totalSaidasCentavos: 24050,
          saldoSimuladoCentavos: 100000
        }}
        qtdItensAtivos={1}
        qtdItensDesligados={1}
        origemBase="saldo em conta hoje (Caixa)"
      />
    )

    expect(screen.getByText('saldo em conta hoje (Caixa)')).toBeTruthy()
    expect(screen.getByText(/1 hipótese na conta · 1 desligada fora da conta/)).toBeTruthy()
    expect(document.querySelector('[data-saldo-simulado]')?.textContent).toMatch(
      /^R\$\s*1\.000,00$/
    )

    rerender(
      <SaldoSimuladoHero
        resultado={{
          baseCentavos: 50000,
          totalEntradasCentavos: 0,
          totalSaidasCentavos: 0,
          saldoSimuladoCentavos: 50000
        }}
        qtdItensAtivos={0}
        qtdItensDesligados={0}
        origemBase="valor informado por você"
      />
    )

    expect(screen.getByText('valor informado por você')).toBeTruthy()
  })

  it('destaca saldo simulado e ponto de partida negativos quando a base do Caixa está negativa', () => {
    render(
      <SaldoSimuladoHero
        resultado={{
          baseCentavos: -15000,
          totalEntradasCentavos: 5000,
          totalSaidasCentavos: 10000,
          saldoSimuladoCentavos: -20000
        }}
        qtdItensAtivos={2}
        qtdItensDesligados={0}
        origemBase="saldo em conta hoje (Caixa)"
      />
    )

    const principal = document.querySelector('[data-saldo-simulado]')
    expect(principal?.textContent).toMatch(/^-R\$\s*200,00$/)
    expect(principal?.className).toContain('heroNumeroNegativo')

    const base = document.querySelector('[data-base-simulada]')
    expect(base?.textContent).toMatch(/^-R\$\s*150,00$/)
    expect(base?.getAttribute('data-negativo')).toBe('true')
    expect(base?.className).toContain('heroFatiaValorNegativo')
  })
})
