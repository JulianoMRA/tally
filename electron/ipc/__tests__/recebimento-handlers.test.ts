import { describe, it, expect, beforeEach } from 'vitest'
import type { IpcMain } from 'electron'
import type { Database } from '../../../src/persistence/database'
import { openInMemoryDatabase } from '../../../src/persistence/database'
import { runMigrations } from '../../../src/persistence/migrations/runner'
import { CaixaRepository } from '../../../src/persistence/repositories/caixa-repository'
import { RendaRepository } from '../../../src/persistence/repositories/renda-repository'
import { RECEBIMENTO_IPC_CHANNELS } from '../../../src/shared/ipc/recebimento'
import { registerRecebimentoHandlers } from '../recebimento-handlers'

type Handler = (evento: unknown, ...args: unknown[]) => unknown

function ipcMainFalso() {
  const handlers = new Map<string, Handler>()
  const ipcMain = {
    handle: (canal: string, handler: Handler) => handlers.set(canal, handler)
  } as unknown as IpcMain

  return {
    ipcMain,
    invocar: (canal: string, ...args: unknown[]) => {
      const handler = handlers.get(canal)
      if (!handler) throw new Error(`Canal nao registrado: ${canal}`)
      return handler({}, ...args)
    }
  }
}

describe('recebimento-handlers — integração com o Caixa (R6)', () => {
  let db: Database
  let ipc: ReturnType<typeof ipcMainFalso>
  let caixaRepo: CaixaRepository

  beforeEach(() => {
    db = openInMemoryDatabase()
    runMigrations(db)
    ipc = ipcMainFalso()
    registerRecebimentoHandlers(db, ipc.ipcMain)
    caixaRepo = new CaixaRepository(db)
    caixaRepo.ativar({ saldoInicialCentavos: 100_000, dataInicio: '2026-12-01' })
  })

  it('criarAvulso repassa movimentarCaixa (true por omissão, false desliga)', () => {
    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.criarAvulso, {
      descricao: 'Freela com caixa',
      valorCentavos: 20_000,
      dataEsperada: '2026-12-10',
      dataRecebida: '2026-12-10'
    })
    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.criarAvulso, {
      descricao: 'Freela sem caixa',
      valorCentavos: 15_000,
      dataEsperada: '2026-12-10',
      dataRecebida: '2026-12-10',
      movimentarCaixa: false
    })

    const resumo = caixaRepo.obterResumo('2026-12-16')
    expect(resumo.ativo && resumo.saldoHojeCentavos).toBe(120_000)
  })

  it('marcarRecebido repassa movimentarCaixa pelo contrato IPC', () => {
    const { recebimentos } = new RendaRepository(db).criarRecorrente({
      nome: 'Bolsa',
      valorPadraoCentavos: 50_000,
      diaEsperado: 5,
      dataInicio: '2026-12-01'
    })

    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.marcarRecebido, {
      recebimentoId: recebimentos[0]!.id,
      dataRecebida: '2026-12-05',
      movimentarCaixa: false
    })
    expect(caixaRepo.obterResumo('2026-12-16')).toMatchObject({
      ativo: true,
      saldoHojeCentavos: 100_000
    })

    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.marcarRecebido, {
      recebimentoId: recebimentos[1]!.id,
      dataRecebida: '2026-12-10',
      movimentarCaixa: true
    })
    expect(caixaRepo.obterResumo('2026-12-16')).toMatchObject({
      ativo: true,
      saldoHojeCentavos: 150_000
    })
  })

  it('atualizar e excluir repassam a sincronização para o Caixa', () => {
    const { recebimento } = ipc.invocar(RECEBIMENTO_IPC_CHANNELS.criarAvulso, {
      descricao: 'Venda',
      valorCentavos: 30_000,
      dataEsperada: '2026-12-10',
      dataRecebida: '2026-12-10'
    }) as { recebimento: { id: number } }

    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.atualizar, {
      recebimentoId: recebimento.id,
      descricao: 'Venda ajustada',
      valorCentavos: 35_000,
      dataEsperada: '2026-12-10',
      dataRecebida: '2026-12-11',
      movimentarCaixa: true
    })
    expect(caixaRepo.obterResumo('2026-12-16')).toMatchObject({
      ativo: true,
      saldoHojeCentavos: 135_000
    })

    ipc.invocar(RECEBIMENTO_IPC_CHANNELS.excluir, { recebimentoId: recebimento.id })
    expect(caixaRepo.obterResumo('2026-12-16')).toMatchObject({
      ativo: true,
      saldoHojeCentavos: 100_000
    })
  })

  it('rejeita movimentarCaixa não booleano no schema Zod', () => {
    expect(() =>
      ipc.invocar(RECEBIMENTO_IPC_CHANNELS.criarAvulso, {
        descricao: 'X',
        valorCentavos: 1_000,
        dataEsperada: '2026-12-10',
        dataRecebida: '2026-12-10',
        movimentarCaixa: 'sim'
      })
    ).toThrow()
  })
})
