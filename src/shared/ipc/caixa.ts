import { z } from 'zod'
import type { CaixaConfig, MovimentacaoCaixa } from '../../domain/entities/caixa'
import type { FormaPagamento } from '../../domain/entities/despesa'
import type { ExtratoCaixaDoMes } from '../../domain/services/caixa'
import { dataIsoSchema } from './date-schema'

export const MAX_DESCRICAO_MOVIMENTACAO_CAIXA = 120

const mesReferenciaSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês de referência deve ser YYYY-MM')

export const ativarCaixaInputSchema = z.object({
  saldoInicialCentavos: z.number({ message: 'Saldo inicial é obrigatório' }).int(),
  dataInicio: dataIsoSchema.optional()
})

export type AtivarCaixaInput = z.infer<typeof ativarCaixaInputSchema>

export const listarExtratoCaixaInputSchema = z.object({
  mesReferencia: mesReferenciaSchema
})

export type ListarExtratoCaixaInput = z.infer<typeof listarExtratoCaixaInputSchema>

export const registrarMovimentacaoManualInputSchema = z.object({
  direcao: z.enum(['Entrada', 'Saida']),
  valorCentavos: z
    .number({ message: 'Valor é obrigatório' })
    .int()
    .min(1, 'Valor deve ser maior que zero'),
  dataMovimentacao: dataIsoSchema,
  descricao: z
    .string()
    .trim()
    .min(1, 'Descrição é obrigatória')
    .max(
      MAX_DESCRICAO_MOVIMENTACAO_CAIXA,
      `Descrição deve ter no máximo ${MAX_DESCRICAO_MOVIMENTACAO_CAIXA} caracteres`
    )
})

export type RegistrarMovimentacaoManualInput = z.infer<
  typeof registrarMovimentacaoManualInputSchema
>

export const conciliarCaixaInputSchema = z.object({
  saldoBancoCentavos: z.number({ message: 'Saldo no banco é obrigatório' }).int(),
  dataMovimentacao: dataIsoSchema.optional(),
  observacao: z
    .string()
    .trim()
    .max(
      MAX_DESCRICAO_MOVIMENTACAO_CAIXA,
      `Observação deve ter no máximo ${MAX_DESCRICAO_MOVIMENTACAO_CAIXA} caracteres`
    )
    .nullable()
    .optional()
})

export type ConciliarCaixaInput = z.infer<typeof conciliarCaixaInputSchema>

export const excluirMovimentacaoManualInputSchema = z.object({
  movimentacaoId: z.number().int().positive()
})

export type ExcluirMovimentacaoManualInput = z.infer<typeof excluirMovimentacaoManualInputSchema>

export type ProjecaoMesResumoCaixa = {
  mesReferencia: string
  agendadoNoMesCentavos: number
  qtdAgendadasNoMes: number
  recebimentosEsperadosCentavos: number
  qtdRecebimentosEsperados: number
  faturasPendentesCentavos: number
  qtdFaturasPendentes: number
  saidasForaCartaoPendentesCentavos: number
  qtdSaidasPendentes: number
  aindaVaiEntrarCentavos: number
  aindaFaltaPagarCentavos: number
  saldoPrevistoFimDoMesCentavos: number
}

export type ResumoCaixa =
  | { ativo: false }
  | {
      ativo: true
      config: CaixaConfig
      saldoHojeCentavos: number
      agendadoLiquidoCentavos: number
      saldoAposAgendadosCentavos: number
      qtdAgendadas: number
      projecaoMes: ProjecaoMesResumoCaixa
    }

export type DestinoMovimentacaoCaixa =
  | { tela: 'faturas'; cartaoId: number; faturaId: number }
  | { tela: 'rendas'; mesReferencia: string }
  | { tela: 'saidas'; mesReferencia: string }

export type MovimentacaoCaixaDetalhada = MovimentacaoCaixa & {
  /** Rótulo pronto para exibição, sempre atualizado via LEFT JOIN nas origens. */
  descricaoResolvida: string
  /** Forma de pagamento da despesa (Pix/Débito) quando origem === 'Despesa'. */
  formaPagamento: FormaPagamento | null
  /** Nome do cartão quando origem === 'Fatura' ou 'PagamentoParcial'. */
  cartaoNome: string | null
  /** Mês de referência da fatura quando origem === 'Fatura' ou 'PagamentoParcial'. */
  faturaMesReferencia: string | null
  /** True quando `dataMovimentacao > hoje`. */
  agendada: boolean
  /** Metadados para o atalho "Ver origem" em movimentações automáticas. */
  destino: DestinoMovimentacaoCaixa | null
}

export type ExtratoCaixaDetalhado = ExtratoCaixaDoMes<MovimentacaoCaixaDetalhada>

export type CaixaApi = {
  obterResumo: () => Promise<ResumoCaixa>
  ativar: (input: AtivarCaixaInput) => Promise<CaixaConfig>
  listarExtrato: (input: ListarExtratoCaixaInput) => Promise<ExtratoCaixaDetalhado | null>
  registrarManual: (input: RegistrarMovimentacaoManualInput) => Promise<MovimentacaoCaixa>
  conciliar: (input: ConciliarCaixaInput) => Promise<MovimentacaoCaixa>
  excluirManual: (input: ExcluirMovimentacaoManualInput) => Promise<void>
}

export { CAIXA_IPC_CHANNELS } from './channels'
