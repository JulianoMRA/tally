// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { CaixaApi, ExtratoCaixaDetalhado, ResumoCaixa } from '@shared/ipc/caixa'
import { ToastProvider } from '../../../components/ui'
import CaixaPage from '../CaixaPage'

const RESUMO_ATIVO: Extract<ResumoCaixa, { ativo: true }> = {
  ativo: true,
  config: {
    id: 1,
    saldoInicialCentavos: 50000,
    dataInicio: '2026-12-01',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  },
  saldoHojeCentavos: 70000,
  agendadoLiquidoCentavos: 0,
  saldoAposAgendadosCentavos: 70000,
  qtdAgendadas: 0,
  projecaoMes: {
    mesReferencia: '2026-12',
    agendadoNoMesCentavos: 0,
    qtdAgendadasNoMes: 0,
    recebimentosEsperadosCentavos: 20000,
    qtdRecebimentosEsperados: 1,
    faturasPendentesCentavos: 10000,
    qtdFaturasPendentes: 1,
    saidasForaCartaoPendentesCentavos: 0,
    qtdSaidasPendentes: 0,
    aindaVaiEntrarCentavos: 20000,
    aindaFaltaPagarCentavos: 10000,
    saldoPrevistoFimDoMesCentavos: 80000
  }
}

const EXTRATO_ATIVO: ExtratoCaixaDetalhado = {
  mesReferencia: '2026-12',
  saldoAnteriorCentavos: 0,
  linhas: [
    {
      kind: 'saldo-inicial',
      dataMovimentacao: '2026-12-01',
      valorCentavos: 50000,
      saldoAposCentavos: 50000
    },
    {
      kind: 'movimentacao',
      movimentacao: {
        id: 1,
        direcao: 'Entrada',
        origem: 'Recebimento',
        valorCentavos: 20000,
        dataMovimentacao: '2026-12-10',
        descricao: null,
        recebimentoId: 5,
        faturaId: null,
        pagamentoParcialId: null,
        parcelaId: null,
        createdAt: '2026-12-10T00:00:00Z',
        updatedAt: '2026-12-10T00:00:00Z',
        descricaoResolvida: 'Pix de Maria',
        formaPagamento: null,
        cartaoNome: null,
        faturaMesReferencia: null,
        agendada: false,
        destino: { tela: 'faturas', cartaoId: 3, faturaId: 99 }
      },
      saldoAposCentavos: 70000
    },
    {
      kind: 'movimentacao',
      movimentacao: {
        id: 2,
        direcao: 'Saida',
        origem: 'Manual',
        valorCentavos: 5000,
        dataMovimentacao: '2026-12-12',
        descricao: 'Saque caixa eletrônico',
        recebimentoId: null,
        faturaId: null,
        pagamentoParcialId: null,
        parcelaId: null,
        createdAt: '2026-12-12T00:00:00Z',
        updatedAt: '2026-12-12T00:00:00Z',
        descricaoResolvida: 'Saque caixa eletrônico',
        formaPagamento: null,
        cartaoNome: null,
        faturaMesReferencia: null,
        agendada: false,
        destino: null
      },
      saldoAposCentavos: 65000
    }
  ],
  totalEntradasCentavos: 20000,
  totalSaidasCentavos: 5000,
  saldoFinalCentavos: 65000
}

function instalarApiMock(overrides: Partial<CaixaApi> = {}) {
  const caixa: CaixaApi = {
    obterResumo: vi.fn().mockResolvedValue({ ativo: false }),
    ativar: vi.fn().mockResolvedValue(RESUMO_ATIVO.config),
    listarExtrato: vi.fn().mockResolvedValue(EXTRATO_ATIVO),
    registrarManual: vi.fn().mockResolvedValue({}),
    conciliar: vi.fn().mockResolvedValue({}),
    excluirManual: vi.fn().mockResolvedValue(undefined),
    ...overrides
  }
  vi.stubGlobal('window', Object.assign(window, { api: { caixa } }))
  return caixa
}

function renderCaixa() {
  return render(
    <MemoryRouter initialEntries={['/caixa']}>
      <ToastProvider>
        <Routes>
          <Route path="/caixa" element={<CaixaPage />} />
          <Route path="/faturas" element={<div data-destino="faturas">Destino Faturas</div>} />
          <Route path="/rendas" element={<div data-destino="rendas">Destino Rendas</div>} />
          <Route path="/saidas" element={<div data-destino="saidas">Destino Saídas</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('CaixaPage (R11-R14)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('mostra o estado não ativado e ativa o Caixa (inclusive com saldo negativo) recarregando no lugar', async () => {
    const usuario = userEvent.setup()
    const api = instalarApiMock()
    vi.mocked(api.obterResumo)
      .mockResolvedValueOnce({ ativo: false })
      .mockResolvedValueOnce(RESUMO_ATIVO)

    renderCaixa()

    const campoSaldo = await screen.findByLabelText(/Saldo atual da conta \(R\$\)/)
    expect(screen.getByText(/Hoje, \d{2}\/\d{2}\/\d{4}/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conciliar saldo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova movimentação' })).toBeNull()

    await usuario.type(campoSaldo, '-120,50')
    await usuario.click(screen.getByRole('button', { name: 'Ativar Caixa' }))

    await waitFor(() =>
      expect(api.ativar).toHaveBeenCalledWith(
        expect.objectContaining({ saldoInicialCentavos: -12050 })
      )
    )

    // Após ativar, exibe o hero, o extrato e os botões de ação no lugar.
    expect(await screen.findByRole('region', { name: 'Saldo hoje' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Conciliar saldo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nova movimentação' })).toBeTruthy()
    expect(screen.getByText('Saldo inicial')).toBeTruthy()
  })

  it('registra movimentação manual, concilia saldo e exclui movimentação manual recarregando resumo e extrato', async () => {
    const usuario = userEvent.setup()
    const api = instalarApiMock({
      obterResumo: vi.fn().mockResolvedValue(RESUMO_ATIVO)
    })

    renderCaixa()
    await screen.findByRole('region', { name: 'Saldo hoje' })

    // 1) Nova movimentação manual.
    await usuario.click(screen.getByRole('button', { name: 'Nova movimentação' }))
    const modalNova = screen.getByRole('dialog', { name: 'Nova movimentação' })
    await usuario.type(within(modalNova).getByLabelText(/Descrição/), 'Reserva mensal')
    await usuario.type(within(modalNova).getByLabelText(/Valor \(R\$\)/), '150,00')
    await usuario.click(within(modalNova).getByRole('button', { name: 'Registrar movimentação' }))

    await waitFor(() =>
      expect(api.registrarManual).toHaveBeenCalledWith(
        expect.objectContaining({
          direcao: 'Saida',
          descricao: 'Reserva mensal',
          valorCentavos: 15000
        })
      )
    )
    expect(screen.queryByRole('dialog', { name: 'Nova movimentação' })).toBeNull()

    // 2) Conciliar saldo.
    await usuario.click(screen.getByRole('button', { name: 'Conciliar saldo' }))
    const modalConciliar = screen.getByRole('dialog', { name: 'Conciliar saldo' })
    await usuario.type(within(modalConciliar).getByLabelText(/Saldo atual no banco/), '712,50')
    await usuario.click(
      within(modalConciliar).getByRole('button', { name: 'Confirmar conciliação' })
    )

    await waitFor(() =>
      expect(api.conciliar).toHaveBeenCalledWith({
        saldoBancoCentavos: 71250,
        observacao: null
      })
    )
    expect(screen.queryByRole('dialog', { name: 'Conciliar saldo' })).toBeNull()

    // 3) Excluir manual pelo menu overflow + ConfirmDialog.
    const linhaManual = screen.getByText('Saque caixa eletrônico').closest('tr')!
    await usuario.click(within(linhaManual).getByRole('button', { name: 'Mais ações' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Excluir' }))
    const confirmar = screen.getByRole('dialog', { name: 'Excluir movimentação?' })
    await usuario.click(within(confirmar).getByRole('button', { name: 'Excluir' }))

    await waitFor(() => expect(api.excluirManual).toHaveBeenCalledWith({ movimentacaoId: 2 }))
  })

  it('navegar entre meses no extrato não recarrega o hero e atalho Ver origem navega para a tela correta', async () => {
    const usuario = userEvent.setup()
    const api = instalarApiMock({
      obterResumo: vi.fn().mockResolvedValue(RESUMO_ATIVO)
    })

    renderCaixa()
    await screen.findByText('Pix de Maria')
    expect(api.obterResumo).toHaveBeenCalledTimes(1)

    await usuario.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await waitFor(() => expect(api.listarExtrato).toHaveBeenCalledTimes(2))
    // Hero representa sempre hoje: trocar mês do extrato não refaz obterResumo.
    expect(api.obterResumo).toHaveBeenCalledTimes(1)

    const linhaAuto = screen.getByText('Pix de Maria').closest('tr')!
    await usuario.click(within(linhaAuto).getByRole('button', { name: 'Ver origem' }))
    expect(await screen.findByText('Destino Faturas')).toBeTruthy()
  })

  it('valida valor inválido e exibe erro do main no AtivarCaixaCard sem desmontar o formulário', async () => {
    const usuario = userEvent.setup()
    const api = instalarApiMock({
      obterResumo: vi.fn().mockResolvedValue({ ativo: false }),
      ativar: vi.fn().mockRejectedValue(new Error('O Caixa já está ativado.'))
    })

    renderCaixa()
    const campoSaldo = await screen.findByLabelText(/Saldo atual da conta \(R\$\)/)
    const botao = screen.getByRole('button', { name: 'Ativar Caixa' }) as HTMLButtonElement
    expect(botao.disabled).toBe(true)

    await usuario.type(campoSaldo, 'xyz')
    expect(screen.getByText('Valor inválido.')).toBeTruthy()
    expect(botao.disabled).toBe(true)

    await usuario.clear(campoSaldo)
    await usuario.type(campoSaldo, '0,00')
    expect(botao.disabled).toBe(false)
    await usuario.click(botao)

    expect(api.ativar).toHaveBeenCalledWith(expect.objectContaining({ saldoInicialCentavos: 0 }))
    expect(await screen.findByText('O Caixa já está ativado.')).toBeTruthy()
  })

  it('navega via Ver origem para Rendas e Saídas e exibe toast se exclusão manual falhar', async () => {
    const usuario = userEvent.setup()
    const extratoVariado: ExtratoCaixaDetalhado = {
      ...EXTRATO_ATIVO,
      linhas: [
        {
          kind: 'movimentacao',
          movimentacao: {
            ...(EXTRATO_ATIVO.linhas[1].kind === 'movimentacao'
              ? EXTRATO_ATIVO.linhas[1].movimentacao
              : (null as never)),
            id: 31,
            descricaoResolvida: 'Bolsa mensal',
            destino: { tela: 'rendas', mesReferencia: '2026-12' }
          },
          saldoAposCentavos: 20000
        },
        {
          kind: 'movimentacao',
          movimentacao: {
            ...(EXTRATO_ATIVO.linhas[1].kind === 'movimentacao'
              ? EXTRATO_ATIVO.linhas[1].movimentacao
              : (null as never)),
            id: 32,
            direcao: 'Saida',
            origem: 'Despesa',
            descricaoResolvida: 'Padaria Pix',
            formaPagamento: 'Pix',
            destino: { tela: 'saidas', mesReferencia: '2026-12' }
          },
          saldoAposCentavos: 15000
        },
        EXTRATO_ATIVO.linhas[2]
      ]
    }
    instalarApiMock({
      obterResumo: vi.fn().mockResolvedValue(RESUMO_ATIVO),
      listarExtrato: vi.fn().mockResolvedValue(extratoVariado),
      excluirManual: vi.fn().mockRejectedValue(new Error('Falha ao excluir'))
    })

    const { unmount } = renderCaixa()
    await screen.findByText('Bolsa mensal')

    // Erro na exclusão manual mostra toast sem quebrar a tela.
    const linhaManual = screen.getByText('Saque caixa eletrônico').closest('tr')!
    await usuario.click(within(linhaManual).getByRole('button', { name: 'Mais ações' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Excluir' }))
    const confirmar = screen.getByRole('dialog', { name: 'Excluir movimentação?' })
    await usuario.click(within(confirmar).getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Falha ao excluir')).toBeTruthy()

    // Ver origem -> Rendas.
    const linhaRenda = screen.getByText('Bolsa mensal').closest('tr')!
    await usuario.click(within(linhaRenda).getByRole('button', { name: 'Ver origem' }))
    expect(await screen.findByText('Destino Rendas')).toBeTruthy()
    unmount()

    // Ver origem -> Saídas.
    renderCaixa()
    await screen.findByText('Padaria Pix')
    const linhaSaida = screen.getByText('Padaria Pix').closest('tr')!
    await usuario.click(within(linhaSaida).getByRole('button', { name: 'Ver origem' }))
    expect(await screen.findByText('Destino Saídas')).toBeTruthy()
  })

  it('exibe erro e permite tentar de novo quando o carregamento falha', async () => {
    const usuario = userEvent.setup()
    const api = instalarApiMock()
    vi.mocked(api.obterResumo)
      .mockRejectedValueOnce(new Error('Banco indisponível'))
      .mockResolvedValueOnce({ ativo: false })

    renderCaixa()

    expect(await screen.findByText('Banco indisponível')).toBeTruthy()
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByLabelText(/Saldo atual da conta \(R\$\)/)).toBeTruthy()
  })
})
