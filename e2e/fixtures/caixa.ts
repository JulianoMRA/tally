import type { Page } from '@playwright/test'

/**
 * Ativa o Caixa e semeia movimentações representativas pelo IPC (saldo inicial,
 * entrada manual, saída manual, conciliação e lançamento agendado para o futuro).
 *
 * Existe pelo mesmo motivo de `levarFaturasAoFimDoCiclo` e
 * `registrarPagamentoParcialNaSemente`: o `semear` não ativa o Caixa (para não
 * alterar o comportamento dos demais specs), então sem este fixture as
 * varreduras axe e de anel de foco veriam apenas o estado inicial de ativação,
 * deixando de fora o `CaixaHero`, a faixa de agendados, o `ExtratoPanel` e os
 * badges de origem/agendamento.
 */

type ApiCaixaSeed = {
  caixa: {
    ativar: (i: { saldoInicialCentavos: number; dataInicio?: string }) => Promise<unknown>
    registrarManual: (i: {
      direcao: 'Entrada' | 'Saida'
      valorCentavos: number
      dataMovimentacao: string
      descricao: string
    }) => Promise<unknown>
    conciliar: (i: {
      saldoBancoCentavos: number
      dataMovimentacao?: string
      observacao?: string | null
    }) => Promise<unknown>
  }
}

export async function ativarCaixaNaSemente(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const api = (window as unknown as { api: ApiCaixaSeed }).api
    const hoje = new Date()
    const isoLocal = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const amanha = new Date(hoje)
    amanha.setDate(amanha.getDate() + 1)

    const dataHoje = isoLocal(hoje)
    await api.caixa.ativar({ saldoInicialCentavos: 100000, dataInicio: dataHoje })
    await api.caixa.registrarManual({
      direcao: 'Entrada',
      valorCentavos: 20000,
      dataMovimentacao: dataHoje,
      descricao: 'Depósito Seed'
    })
    await api.caixa.registrarManual({
      direcao: 'Saida',
      valorCentavos: 5000,
      dataMovimentacao: dataHoje,
      descricao: 'Reserva Seed'
    })
    await api.caixa.conciliar({
      saldoBancoCentavos: 116250,
      dataMovimentacao: dataHoje,
      observacao: 'Rendimento Seed'
    })
    await api.caixa.registrarManual({
      direcao: 'Saida',
      valorCentavos: 15000,
      dataMovimentacao: isoLocal(amanha),
      descricao: 'Transferência agendada Seed'
    })
  })

  await page.reload()
  await page.waitForLoadState('domcontentloaded')
}
