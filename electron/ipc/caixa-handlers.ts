import type { IpcMain } from 'electron'
import type { CaixaConfig, MovimentacaoCaixa } from '../../src/domain/entities/caixa'
import type { Database } from '../../src/persistence/database'
import { CaixaRepository } from '../../src/persistence/repositories/caixa-repository'
import { hojeIsoLocal } from '../../src/shared/datas-locais'
import {
  CAIXA_IPC_CHANNELS,
  ativarCaixaInputSchema,
  conciliarCaixaInputSchema,
  excluirMovimentacaoManualInputSchema,
  listarExtratoCaixaInputSchema,
  registrarMovimentacaoManualInputSchema,
  type ExtratoCaixaDetalhado,
  type ResumoCaixa
} from '../../src/shared/ipc/caixa'

export function registerCaixaHandlers(db: Database, ipcMain: IpcMain): void {
  const caixaRepo = new CaixaRepository(db)

  ipcMain.handle(CAIXA_IPC_CHANNELS.obterResumo, (): ResumoCaixa => {
    return caixaRepo.obterResumo(hojeIsoLocal())
  })

  ipcMain.handle(CAIXA_IPC_CHANNELS.ativar, (_event, payload: unknown): CaixaConfig => {
    const input = ativarCaixaInputSchema.parse(payload)
    return caixaRepo.ativar({
      saldoInicialCentavos: input.saldoInicialCentavos,
      dataInicio: input.dataInicio ?? hojeIsoLocal()
    })
  })

  ipcMain.handle(
    CAIXA_IPC_CHANNELS.listarExtrato,
    (_event, payload: unknown): ExtratoCaixaDetalhado | null => {
      const { mesReferencia } = listarExtratoCaixaInputSchema.parse(payload)
      return caixaRepo.listarExtratoDoMes(mesReferencia, hojeIsoLocal())
    }
  )

  ipcMain.handle(
    CAIXA_IPC_CHANNELS.registrarManual,
    (_event, payload: unknown): MovimentacaoCaixa => {
      const input = registrarMovimentacaoManualInputSchema.parse(payload)
      return caixaRepo.registrarManual(input)
    }
  )

  ipcMain.handle(CAIXA_IPC_CHANNELS.conciliar, (_event, payload: unknown): MovimentacaoCaixa => {
    const input = conciliarCaixaInputSchema.parse(payload)
    return caixaRepo.conciliar({
      saldoBancoCentavos: input.saldoBancoCentavos,
      dataMovimentacao: input.dataMovimentacao ?? hojeIsoLocal(),
      observacao: input.observacao
    })
  })

  ipcMain.handle(CAIXA_IPC_CHANNELS.excluirManual, (_event, payload: unknown): void => {
    const { movimentacaoId } = excluirMovimentacaoManualInputSchema.parse(payload)
    caixaRepo.excluirManual(movimentacaoId)
  })
}
