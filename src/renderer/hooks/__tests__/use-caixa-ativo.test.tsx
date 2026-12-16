// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor, cleanup } from '@testing-library/react'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import { useCaixaAtivo, useResumoCaixa } from '../use-caixa-ativo'

const RESUMO_ATIVO: Extract<ResumoCaixa, { ativo: true }> = {
  ativo: true,
  config: {
    id: 1,
    saldoInicialCentavos: 50000,
    dataInicio: '2026-12-01',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  },
  saldoHojeCentavos: 75000,
  agendadoLiquidoCentavos: 0,
  saldoAposAgendadosCentavos: 75000,
  qtdAgendadas: 0,
  projecaoMes: {
    mesReferencia: '2026-12',
    agendadoNoMesCentavos: 0,
    qtdAgendadasNoMes: 0,
    recebimentosEsperadosCentavos: 0,
    qtdRecebimentosEsperados: 0,
    faturasPendentesCentavos: 0,
    qtdFaturasPendentes: 0,
    saidasForaCartaoPendentesCentavos: 0,
    qtdSaidasPendentes: 0,
    aindaVaiEntrarCentavos: 0,
    aindaFaltaPagarCentavos: 0,
    saldoPrevistoFimDoMesCentavos: 75000
  }
}

describe('useResumoCaixa e useCaixaAtivo', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('retorna resumo ativo quando window.api.caixa.obterResumo resolve ativo', async () => {
    vi.stubGlobal(
      'window',
      Object.assign(window, {
        api: { caixa: { obterResumo: vi.fn().mockResolvedValue(RESUMO_ATIVO) } }
      })
    )

    const { result } = renderHook(() => useResumoCaixa())
    expect(result.current.carregando).toBe(true)

    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(result.current.resumo).toEqual(RESUMO_ATIVO)
  })

  it('tolera falha silenciosamente devolvendo ativo: false', async () => {
    vi.stubGlobal(
      'window',
      Object.assign(window, {
        api: { caixa: { obterResumo: vi.fn().mockRejectedValue(new Error('falha')) } }
      })
    )

    const { result } = renderHook(() => useResumoCaixa())

    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(result.current.resumo).toEqual({ ativo: false })
  })

  it('tolera window.api.caixa ausente imediatamente sem travar carregando', () => {
    vi.stubGlobal('window', Object.assign(window, { api: {} }))

    const { result } = renderHook(() => useResumoCaixa())

    expect(result.current.carregando).toBe(false)
    expect(result.current.resumo).toEqual({ ativo: false })
  })

  it('useCaixaAtivo expõe ativo e dataInicio a partir do resumo', async () => {
    vi.stubGlobal(
      'window',
      Object.assign(window, {
        api: { caixa: { obterResumo: vi.fn().mockResolvedValue(RESUMO_ATIVO) } }
      })
    )

    const { result } = renderHook(() => useCaixaAtivo())

    await waitFor(() => expect(result.current.ativo).toBe(true))
    expect(result.current.dataInicio).toBe('2026-12-01')
  })
})
