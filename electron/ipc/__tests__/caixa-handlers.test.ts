import { describe, it, expect, beforeEach } from 'vitest'
import type { IpcMain } from 'electron'
import type { CaixaConfig, MovimentacaoCaixa } from '../../../src/domain/entities/caixa'
import type { Database } from '../../../src/persistence/database'
import { openInMemoryDatabase } from '../../../src/persistence/database'
import { runMigrations } from '../../../src/persistence/migrations/runner'
import { CaixaRepository } from '../../../src/persistence/repositories/caixa-repository'
import { hojeIsoLocal } from '../../../src/shared/datas-locais'
import {
  CAIXA_IPC_CHANNELS,
  type ExtratoCaixaDetalhado,
  type ResumoCaixa
} from '../../../src/shared/ipc/caixa'
import { registerCaixaHandlers } from '../caixa-handlers'

type Handler = (evento: unknown, payload: unknown) => unknown

function ipcMainFalso(): {
  ipcMain: IpcMain
  invocar: (canal: string, payload?: unknown) => unknown
} {
  const handlers = new Map<string, Handler>()
  const ipcMain = {
    handle: (canal: string, handler: Handler) => handlers.set(canal, handler)
  } as unknown as IpcMain

  return {
    ipcMain,
    invocar: (canal, payload) => {
      const handler = handlers.get(canal)
      if (!handler) throw new Error(`Canal não registrado: ${canal}`)
      return handler({}, payload)
    }
  }
}

function erroDe(acao: () => unknown): Error {
  try {
    acao()
  } catch (e) {
    return e as Error
  }
  throw new Error('a ação não lançou')
}

describe('caixa-handlers (IPC)', () => {
  let db: Database
  let ipc: ReturnType<typeof ipcMainFalso>

  beforeEach(() => {
    db = openInMemoryDatabase()
    runMigrations(db)
    ipc = ipcMainFalso()
    registerCaixaHandlers(db, ipc.ipcMain)
  })

  it('obterResumo inicia inativo e ativa com data padrão de hoje quando dataInicio é omitida', () => {
    expect(ipc.invocar(CAIXA_IPC_CHANNELS.obterResumo)).toEqual({ ativo: false })

    const config = ipc.invocar(CAIXA_IPC_CHANNELS.ativar, {
      saldoInicialCentavos: 120000
    }) as CaixaConfig

    expect(config).toMatchObject({
      id: 1,
      saldoInicialCentavos: 120000,
      dataInicio: hojeIsoLocal()
    })

    const resumo = ipc.invocar(CAIXA_IPC_CHANNELS.obterResumo) as ResumoCaixa
    expect(resumo).toMatchObject({
      ativo: true,
      saldoHojeCentavos: 120000,
      agendadoLiquidoCentavos: 0,
      saldoAposAgendadosCentavos: 120000,
      qtdAgendadas: 0
    })
  })

  it('fluxo completo: ativar, registrar manual, conciliar, listar extrato e excluir manual', () => {
    const hoje = hojeIsoLocal()
    const mesAtual = hoje.slice(0, 7)

    ipc.invocar(CAIXA_IPC_CHANNELS.ativar, {
      saldoInicialCentavos: 100000,
      dataInicio: hoje
    })

    const manual = ipc.invocar(CAIXA_IPC_CHANNELS.registrarManual, {
      direcao: 'Saida',
      valorCentavos: 25000,
      dataMovimentacao: hoje,
      descricao: 'Saque'
    }) as MovimentacaoCaixa
    expect(manual).toMatchObject({
      direcao: 'Saida',
      origem: 'Manual',
      valorCentavos: 25000,
      descricao: 'Saque'
    })

    const ajuste = ipc.invocar(CAIXA_IPC_CHANNELS.conciliar, {
      saldoBancoCentavos: 80000,
      observacao: 'Rendimento'
    }) as MovimentacaoCaixa
    expect(ajuste).toMatchObject({
      direcao: 'Entrada',
      origem: 'Ajuste',
      valorCentavos: 5000,
      dataMovimentacao: hoje,
      descricao: 'Rendimento'
    })

    const extrato = ipc.invocar(CAIXA_IPC_CHANNELS.listarExtrato, {
      mesReferencia: mesAtual
    }) as ExtratoCaixaDetalhado
    expect(extrato.saldoFinalCentavos).toBe(80000)
    expect(extrato.linhas).toHaveLength(3)

    ipc.invocar(CAIXA_IPC_CHANNELS.excluirManual, { movimentacaoId: manual.id })
    const resumo = ipc.invocar(CAIXA_IPC_CHANNELS.obterResumo) as ResumoCaixa
    expect(resumo.ativo && resumo.saldoHojeCentavos).toBe(105000)
  })

  it('listarExtrato retorna null quando Caixa não está ativo', () => {
    const extrato = ipc.invocar(CAIXA_IPC_CHANNELS.listarExtrato, {
      mesReferencia: '2026-12'
    })
    expect(extrato).toBeNull()
  })

  it('valida payload com Zod antes de chegar ao repositório', () => {
    expect(
      erroDe(() => ipc.invocar(CAIXA_IPC_CHANNELS.ativar, { saldoInicialCentavos: '100' })).name
    ).toBe('ZodError')

    expect(
      erroDe(() => ipc.invocar(CAIXA_IPC_CHANNELS.listarExtrato, { mesReferencia: '2026-99' })).name
    ).toBe('ZodError')

    expect(
      erroDe(() =>
        ipc.invocar(CAIXA_IPC_CHANNELS.registrarManual, {
          direcao: 'Entrada',
          valorCentavos: 0,
          dataMovimentacao: '2026-12-16',
          descricao: 'Teste'
        })
      ).name
    ).toBe('ZodError')

    expect(
      erroDe(() => ipc.invocar(CAIXA_IPC_CHANNELS.conciliar, { saldoBancoCentavos: 10.5 })).name
    ).toBe('ZodError')

    expect(
      erroDe(() => ipc.invocar(CAIXA_IPC_CHANNELS.excluirManual, { movimentacaoId: 0 })).name
    ).toBe('ZodError')
  })

  it('propaga erros de domínio legíveis na conciliação já conciliada e exclusão de automática', () => {
    const hoje = hojeIsoLocal()
    ipc.invocar(CAIXA_IPC_CHANNELS.ativar, {
      saldoInicialCentavos: 50000,
      dataInicio: hoje
    })

    expect(() => ipc.invocar(CAIXA_IPC_CHANNELS.conciliar, { saldoBancoCentavos: 50000 })).toThrow(
      'O saldo já está conciliado.'
    )

    const recId = Number(
      db
        .prepare(
          `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, data_recebida, status)
           VALUES (NULL, 'Freela', 20000, ?, ?, 'Recebido')`
        )
        .run(hoje, hoje).lastInsertRowid
    )
    const movAuto = new CaixaRepository(db).sincronizarRecebimento({
      recebimentoId: recId,
      valorCentavos: 20000,
      dataMovimentacao: hoje
    })!

    expect(() =>
      ipc.invocar(CAIXA_IPC_CHANNELS.excluirManual, { movimentacaoId: movAuto.id })
    ).toThrow(/Rendas/)
  })
})
