// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import { CaixaResumoCard } from '../CaixaResumoCard'

type ResumoAtivo = Extract<ResumoCaixa, { ativo: true }>

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname}</div>
}

function resumoAtivo(over: Partial<ResumoAtivo> = {}): ResumoAtivo {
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
    projecaoMes: {
      mesReferencia: '2026-12',
      agendadoNoMesCentavos: 0,
      qtdAgendadasNoMes: 0,
      recebimentosEsperadosCentavos: 20000,
      qtdRecebimentosEsperados: 1,
      faturasPendentesCentavos: 50000,
      qtdFaturasPendentes: 1,
      saidasForaCartaoPendentesCentavos: 0,
      qtdSaidasPendentes: 0,
      aindaVaiEntrarCentavos: 20000,
      aindaFaltaPagarCentavos: 50000,
      saldoPrevistoFimDoMesCentavos: 94050
    },
    ...over
  }
}

function renderCard(props: { resumo?: ResumoAtivo; ehMesCorrente?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={['/mensal']}>
      <CaixaResumoCard
        resumo={props.resumo ?? resumoAtivo()}
        ehMesCorrente={props.ehMesCorrente ?? true}
      />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('CaixaResumoCard (R15, RF-VIS-02)', () => {
  afterEach(cleanup)

  it('exibe "Em caixa hoje" em tnum e a nota "Previsto no fim do mês" no mês corrente', () => {
    renderCard({ ehMesCorrente: true })

    expect(screen.getByRole('region', { name: 'Em caixa hoje' })).toBeTruthy()
    const saldo = document.querySelector('[data-caixa-resumo-saldo]')
    expect(saldo?.textContent).toMatch(/^R\$\s*1\.240,50$/)
    expect(saldo?.className).toContain('tnum')
    expect(saldo?.getAttribute('data-negativo')).toBeNull()

    expect(screen.getByText(/Previsto no fim do mês:/)).toBeTruthy()
    const previsto = document.querySelector('[data-caixa-resumo-previsto]')
    expect(previsto?.textContent).toMatch(/^R\$\s*940,50$/)
    expect(previsto?.className).toContain('tnum')
  })

  it('destaca saldo hoje negativo e previsto negativo em tom de despesa', () => {
    const base = resumoAtivo()
    renderCard({
      resumo: {
        ...base,
        saldoHojeCentavos: -18500,
        projecaoMes: {
          ...base.projecaoMes,
          saldoPrevistoFimDoMesCentavos: -42000
        }
      },
      ehMesCorrente: true
    })

    const saldo = document.querySelector('[data-caixa-resumo-saldo]')
    expect(saldo?.textContent).toMatch(/^-R\$\s*185,00$/)
    expect(saldo?.getAttribute('data-negativo')).toBe('true')
    expect(saldo?.className).toContain('caixaResumoValorNegativo')

    const previsto = document.querySelector('[data-caixa-resumo-previsto]')
    expect(previsto?.textContent).toMatch(/^-R\$\s*420,00$/)
    expect(previsto?.getAttribute('data-negativo')).toBe('true')
    expect(previsto?.className).toContain('caixaResumoValorNegativo')
  })

  it('omite "Previsto no fim do mês" quando não está olhando o mês corrente', () => {
    renderCard({ ehMesCorrente: false })

    expect(screen.getByRole('region', { name: 'Em caixa hoje' })).toBeTruthy()
    expect(document.querySelector('[data-caixa-resumo-saldo]')?.textContent).toMatch(
      /^R\$\s*1\.240,50$/
    )
    expect(screen.queryByText(/Previsto no fim do mês:/)).toBeNull()
  })

  it('navega para /caixa ao clicar em "Ver extrato"', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: 'Ver extrato' }))

    expect(screen.getByTestId('location').textContent).toBe('/caixa')
  })
})
