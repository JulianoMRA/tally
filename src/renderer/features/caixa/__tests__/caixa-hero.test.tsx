// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import { CaixaHero } from '../CaixaHero'

type ResumoAtivo = Extract<ResumoCaixa, { ativo: true }>

function resumoBase(overrides: Partial<ResumoAtivo> = {}): ResumoAtivo {
  const projecaoOverrides = overrides.projecaoMes
  return {
    ativo: true,
    config: {
      id: 1,
      saldoInicialCentavos: 100000,
      dataInicio: '2026-12-01',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z'
    },
    saldoHojeCentavos: 124050,
    agendadoLiquidoCentavos: 0,
    saldoAposAgendadosCentavos: 124050,
    qtdAgendadas: 0,
    ...overrides,
    projecaoMes: {
      mesReferencia: '2026-12',
      agendadoNoMesCentavos: 0,
      qtdAgendadasNoMes: 0,
      recebimentosEsperadosCentavos: 90000,
      qtdRecebimentosEsperados: 2,
      faturasPendentesCentavos: 50000,
      qtdFaturasPendentes: 1,
      saidasForaCartaoPendentesCentavos: 15000,
      qtdSaidasPendentes: 2,
      aindaVaiEntrarCentavos: 90000,
      aindaFaltaPagarCentavos: 65000,
      saldoPrevistoFimDoMesCentavos: 149050,
      ...projecaoOverrides
    }
  }
}

describe('CaixaHero (R12)', () => {
  afterEach(cleanup)

  it('exibe Saldo hoje, nota explicativa e as 3 fatias da projeção do mês sem faixa de agendados', () => {
    render(<CaixaHero resumo={resumoBase()} />)

    const secao = screen.getByRole('region', { name: 'Saldo hoje' })
    expect(secao).toBeTruthy()
    expect(document.querySelector('[data-saldo-hoje]')?.textContent).toMatch(/R\$\s*1\.240,50/)
    expect(screen.getByText(/saldo real considerando movimentações até hoje/i)).toBeTruthy()

    // Sem agendados, a faixa condicional não renderiza.
    expect(document.querySelector('[data-agendados]')).toBeNull()
    expect(screen.queryByText(/Após agendados/i)).toBeNull()

    // 3 fatias da projeção do mês corrente.
    expect(screen.getByText('Ainda vai entrar')).toBeTruthy()
    expect(screen.getByText(/\+R\$\s*900,00/)).toBeTruthy()
    expect(screen.getByText('2 recebimentos esperados')).toBeTruthy()

    expect(screen.getByText('Ainda falta pagar')).toBeTruthy()
    expect(screen.getByText(/-R\$\s*650,00/)).toBeTruthy()
    expect(screen.getByText('1 fatura · 2 fora do cartão')).toBeTruthy()

    expect(screen.getByText('Previsto ao fim do mês')).toBeTruthy()
    expect(document.querySelector('[data-saldo-previsto]')?.textContent).toMatch(/R\$\s*1\.490,50/)
  })

  it('exibe faixa condicional de agendados e nota na projeção quando há agendadas', () => {
    render(
      <CaixaHero
        resumo={resumoBase({
          saldoHojeCentavos: 124050,
          agendadoLiquidoCentavos: -30000,
          saldoAposAgendadosCentavos: 94050,
          qtdAgendadas: 1,
          projecaoMes: {
            mesReferencia: '2026-12',
            agendadoNoMesCentavos: -30000,
            qtdAgendadasNoMes: 1,
            recebimentosEsperadosCentavos: 0,
            qtdRecebimentosEsperados: 0,
            faturasPendentesCentavos: 0,
            qtdFaturasPendentes: 0,
            saidasForaCartaoPendentesCentavos: 0,
            qtdSaidasPendentes: 0,
            aindaVaiEntrarCentavos: 0,
            aindaFaltaPagarCentavos: 0,
            saldoPrevistoFimDoMesCentavos: 94050
          }
        })}
      />
    )

    const faixa = document.querySelector('[data-agendados]')
    expect(faixa).not.toBeNull()
    expect(faixa?.textContent).toMatch(/Agendado:.*-R\$\s*300,00.*\(1\)/)
    expect(faixa?.textContent).toMatch(/Após agendados:.*R\$\s*940,50/)
    expect(screen.getByText(/já inclui -R\$\s*300,00 agendados/i)).toBeTruthy()
  })

  it('destaca saldo hoje e saldo previsto negativos', () => {
    render(
      <CaixaHero
        resumo={resumoBase({
          saldoHojeCentavos: -25000,
          saldoAposAgendadosCentavos: -25000,
          projecaoMes: {
            mesReferencia: '2026-12',
            agendadoNoMesCentavos: 0,
            qtdAgendadasNoMes: 0,
            recebimentosEsperadosCentavos: 10000,
            qtdRecebimentosEsperados: 1,
            faturasPendentesCentavos: 40000,
            qtdFaturasPendentes: 2,
            saidasForaCartaoPendentesCentavos: 0,
            qtdSaidasPendentes: 0,
            aindaVaiEntrarCentavos: 10000,
            aindaFaltaPagarCentavos: 40000,
            saldoPrevistoFimDoMesCentavos: -55000
          }
        })}
      />
    )

    const saldoHoje = document.querySelector('[data-saldo-hoje]')
    const saldoPrevisto = document.querySelector('[data-saldo-previsto]')
    expect(saldoHoje?.textContent).toMatch(/-R\$\s*250,00/)
    expect(saldoHoje?.getAttribute('data-negativo')).toBe('true')
    expect(saldoPrevisto?.textContent).toMatch(/-R\$\s*550,00/)
    expect(saldoPrevisto?.getAttribute('data-negativo')).toBe('true')
    expect(screen.getByText('1 recebimento esperado')).toBeTruthy()
    expect(screen.getByText('2 faturas · 0 fora do cartão')).toBeTruthy()
  })
})
