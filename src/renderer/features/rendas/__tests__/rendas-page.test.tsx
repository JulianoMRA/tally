// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RecebimentoComContexto } from '@shared/ipc/recebimento'
import { ToastProvider } from '../../../components/ui'
import RendasPage from '../RendasPage'

function recebimento(overrides: Partial<RecebimentoComContexto> = {}): RecebimentoComContexto {
  return {
    id: 1,
    rendaId: 10,
    descricao: null,
    nome: 'Bolsa PET',
    valorCentavos: 90000,
    dataEsperada: '2026-08-05',
    dataRecebida: null,
    status: 'Esperado',
    ...overrides
  } as RecebimentoComContexto
}

function instalarApiMock(recebimentos: RecebimentoComContexto[]) {
  const api = {
    // A aba de recebimentos carrega as fontes avulsas para o modal de avulso.
    renda: {
      list: vi.fn().mockResolvedValue([])
    },
    recebimento: {
      listar: vi.fn().mockResolvedValue(recebimentos),
      marcarRecebido: vi.fn(),
      criarAvulso: vi.fn(),
      excluir: vi.fn()
    },
    // A barra de progresso compara o mês com a média dos anteriores.
    relatorio: {
      evolucaoSaldo: vi.fn().mockResolvedValue([])
    }
  }
  vi.stubGlobal('window', Object.assign(window, { api }))
  return api
}

describe('RendasPage — status do recebimento', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(cleanup)

  // As duas colunas de data viraram uma frase só (ponto 15). O que estes testes
  // travam segue sendo o mesmo: a linha não pode usar rótulo divergente do
  // domínio, e recebimento que entrou tem que dizer quando.
  it('descreve recebimento não recebido como previsto, nunca como "Pendente"', async () => {
    instalarApiMock([recebimento()])

    render(
      <ToastProvider>
        <RendasPage />
      </ToastProvider>
    )

    expect(await screen.findByText('Bolsa PET')).toBeTruthy()
    // "Pendente" era o rótulo antigo: divergia de StatusRecebimento, da Visão
    // mensal e do próprio filtro desta tela.
    expect(screen.queryByText('Pendente')).toBeNull()
    expect(screen.getByText(/^previsto para 05\/08/)).toBeTruthy()
    // O filtro continua usando o vocabulário do domínio.
    expect(screen.getByRole('radio', { name: 'Esperado' })).toBeTruthy()
  })

  it('diz quando o dinheiro caiu, sem repetir a data esperada', async () => {
    instalarApiMock([recebimento({ status: 'Recebido', dataRecebida: '2026-08-06' })])

    render(
      <ToastProvider>
        <RendasPage />
      </ToastProvider>
    )

    expect(await screen.findByText('na conta em 06/08')).toBeTruthy()
    // A data esperada não aparece mais numa coluna própria.
    expect(screen.queryByText(/esperada/)).toBeNull()
  })

  it('com Caixa ativo, repassa movimentarCaixa ao marcar recebido', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 7, 15, 12))
    try {
      const api = instalarApiMock([recebimento()])
      Object.assign(api, {
        caixa: {
          obterResumo: vi.fn().mockResolvedValue({
            ativo: true,
            config: {
              id: 1,
              saldoInicialCentavos: 50_000,
              dataInicio: '2026-08-01',
              createdAt: '',
              updatedAt: ''
            }
          })
        }
      })
      api.recebimento.marcarRecebido.mockResolvedValue(
        recebimento({ status: 'Recebido', dataRecebida: '2026-08-15' })
      )

      render(
        <ToastProvider>
          <RendasPage />
        </ToastProvider>
      )
      const user = userEvent.setup({ delay: null })

      await user.click(await screen.findByRole('button', { name: 'Marcar recebido' }))
      const dialogo = screen.getByRole('dialog', { name: 'Marcar recebimento' })
      await user.click(within(dialogo).getByLabelText('Movimentar o caixa'))
      await user.click(within(dialogo).getByRole('button', { name: 'Marcar recebido' }))

      expect(api.recebimento.marcarRecebido).toHaveBeenCalledWith({
        recebimentoId: 1,
        dataRecebida: '2026-08-15',
        movimentarCaixa: false
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
