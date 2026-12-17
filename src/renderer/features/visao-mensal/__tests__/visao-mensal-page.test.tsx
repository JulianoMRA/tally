// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import type { VisaoMensalDetalhada } from '@shared/ipc/visao-mensal'
import { ToastProvider } from '../../../components/ui'
import { mesAtualReferencia } from '../../../lib/mes-atual'
import VisaoMensalPage from '../VisaoMensalPage'

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname}</div>
}

function detalheMensal(mesReferencia = mesAtualReferencia()): VisaoMensalDetalhada {
  return {
    mesReferencia,
    faturas: [
      {
        fatura: {
          id: 1,
          cartaoId: 1,
          mesReferencia,
          dataFechamento: `${mesReferencia}-05`,
          dataVencimento: `${mesReferencia}-12`,
          status: { kind: 'Aberta' },
          createdAt: `${mesReferencia}-01`,
          updatedAt: `${mesReferencia}-01`
        },
        cartaoNome: 'Inter',
        cartaoCor: '#ff7a00',
        totalCentavos: 60000,
        pagoParcialCentavos: 0,
        restanteCentavos: 60000
      }
    ],
    gastosForaCartao: [
      {
        id: 10,
        despesaId: 100,
        descricao: 'Mercado Pix',
        categoriaId: 1,
        formaPagamento: 'Pix',
        tipo: 'Unica',
        data: `${mesReferencia}-08`,
        valorCentavos: 15000,
        numero: 1
      }
    ],
    recebimentos: [
      {
        id: 20,
        rendaId: 1,
        descricao: null,
        nome: 'Bolsa',
        valorCentavos: 100000,
        dataEsperada: `${mesReferencia}-05`,
        dataRecebida: `${mesReferencia}-05`,
        status: 'Recebido',
        createdAt: `${mesReferencia}-01T00:00:00Z`,
        updatedAt: `${mesReferencia}-05T00:00:00Z`
      }
    ],
    totais: {
      totalSaidasCentavos: 75000,
      totalEntradasRecebidasCentavos: 100000,
      totalEntradasProjetadasCentavos: 100000,
      saldoRealizadoCentavos: 25000,
      saldoProjetadoCentavos: 25000
    }
  }
}

function resumoCaixaAtivo(
  over: Partial<Extract<ResumoCaixa, { ativo: true }>> = {}
): Extract<ResumoCaixa, { ativo: true }> {
  const mesAtual = mesAtualReferencia()
  return {
    ativo: true,
    config: {
      id: 1,
      saldoInicialCentavos: 100000,
      dataInicio: `${mesAtual}-01`,
      createdAt: `${mesAtual}-01T00:00:00Z`,
      updatedAt: `${mesAtual}-01T00:00:00Z`
    },
    saldoHojeCentavos: 85000,
    agendadoLiquidoCentavos: 0,
    saldoAposAgendadosCentavos: 85000,
    qtdAgendadas: 0,
    projecaoMes: {
      mesReferencia: mesAtual,
      agendadoNoMesCentavos: 0,
      qtdAgendadasNoMes: 0,
      recebimentosEsperadosCentavos: 0,
      qtdRecebimentosEsperados: 0,
      faturasPendentesCentavos: 60000,
      qtdFaturasPendentes: 1,
      saidasForaCartaoPendentesCentavos: 0,
      qtdSaidasPendentes: 0,
      aindaVaiEntrarCentavos: 0,
      aindaFaltaPagarCentavos: 60000,
      saldoPrevistoFimDoMesCentavos: 25000
    },
    ...over
  }
}

function instalarApiMock(resumoCaixa: ResumoCaixa) {
  const api = {
    visaoMensal: {
      detalhar: vi
        .fn()
        .mockImplementation(({ mesReferencia }) => Promise.resolve(detalheMensal(mesReferencia)))
    },
    relatorios: {
      totaisPorCategoria: vi.fn().mockResolvedValue([])
    },
    orcamento: {
      listarProgresso: vi.fn().mockResolvedValue([])
    },
    caixa: {
      obterResumo: vi.fn().mockResolvedValue(resumoCaixa)
    }
  }
  vi.stubGlobal('window', Object.assign(window, { api }))
  return api
}

function renderPagina() {
  return render(
    <MemoryRouter initialEntries={['/mensal']}>
      <ToastProvider>
        <Routes>
          <Route path="/mensal" element={<VisaoMensalPage />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('VisaoMensalPage — indicador de Caixa (R15, RF-VIS-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('não renderiza nenhum indicador de Caixa quando o Caixa está inativo', async () => {
    instalarApiMock({ ativo: false })
    renderPagina()

    await screen.findByRole('heading', { name: 'Sobra projetada do mês' })
    expect(screen.queryByRole('region', { name: 'Em caixa hoje' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver extrato' })).toBeNull()
  })

  it('exibe indicador compacto com saldo hoje, previsto no mês corrente e mantém RN-08 e SaldoHero intactos', async () => {
    instalarApiMock(resumoCaixaAtivo())
    renderPagina()

    const cardCaixa = await screen.findByRole('region', { name: 'Em caixa hoje' })
    expect(within(cardCaixa).getByText(/^R\$\s*850,00$/)).toBeTruthy()
    expect(within(cardCaixa).getByText(/Previsto no fim do mês:/)).toBeTruthy()

    // RN-08 e fatias do SaldoHero seguem completamente inalteradas
    const hero = screen.getByRole('region', { name: 'Sobra projetada do mês' })
    expect(within(hero).getByText('Entrou / vai entrar')).toBeTruthy()
    expect(within(hero).getByText('Faturas')).toBeTruthy()
    expect(within(hero).getByText('Fora do cartão')).toBeTruthy()
    expect(within(hero).getByText(/^R\$\s*1\.000,00$/)).toBeTruthy()
    expect(within(hero).getByText(/^R\$\s*600,00$/)).toBeTruthy()
    expect(within(hero).getByText(/^R\$\s*150,00$/)).toBeTruthy()
    expect(within(hero).getAllByText(/^R\$\s*250,00$/).length).toBeGreaterThanOrEqual(1)
  })

  it('omite "Previsto no fim do mês" ao navegar para outro mês, mantendo "Em caixa hoje"', async () => {
    const user = userEvent.setup()
    instalarApiMock(resumoCaixaAtivo())
    renderPagina()

    await screen.findByText(/Previsto no fim do mês:/)

    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))

    await waitFor(() => {
      expect(screen.queryByText(/Previsto no fim do mês:/)).toBeNull()
    })
    expect(screen.getByRole('region', { name: 'Em caixa hoje' })).toBeTruthy()
  })

  it('não exibe o indicador de Caixa na aba Análise', async () => {
    const user = userEvent.setup()
    instalarApiMock(resumoCaixaAtivo())
    renderPagina()

    await screen.findByRole('region', { name: 'Em caixa hoje' })

    await user.click(screen.getByRole('tab', { name: 'Análise' }))

    expect(screen.queryByRole('region', { name: 'Em caixa hoje' })).toBeNull()
  })

  it('navega para /caixa ao clicar em "Ver extrato"', async () => {
    const user = userEvent.setup()
    instalarApiMock(resumoCaixaAtivo())
    renderPagina()

    await user.click(await screen.findByRole('button', { name: 'Ver extrato' }))

    expect(screen.getByTestId('location').textContent).toBe('/caixa')
  })
})
