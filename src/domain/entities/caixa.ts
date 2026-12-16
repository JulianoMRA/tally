/**
 * Direção de uma movimentação do livro-razão do Caixa (RN-11).
 *
 * Toda movimentação guarda `valorCentavos >= 1`; o sinal vem sempre da direção,
 * preservando o invariante do projeto de nunca representar valor individual
 * negativo.
 */
export type DirecaoMovimentacaoCaixa = 'Entrada' | 'Saida'

/**
 * Origem de uma movimentação no Caixa (RN-11).
 *
 * - `Manual` e `Ajuste` nascem na própria tela do Caixa e podem ser excluídas lá.
 * - `Recebimento`, `Fatura`, `PagamentoParcial` e `Despesa` nascem e são
 *   estornadas automaticamente pelas telas de origem.
 */
export type OrigemMovimentacaoCaixa =
  | 'Manual'
  | 'Ajuste'
  | 'Recebimento'
  | 'Fatura'
  | 'PagamentoParcial'
  | 'Despesa'

/**
 * Marco de ativação do Caixa (RN-11).
 *
 * Singleton na tabela `caixa_config` (`id = 1`). Ausência de registro significa
 * Caixa ainda não ativado. `saldoInicialCentavos` pode ser zero ou negativo.
 */
export type CaixaConfig = {
  id: number
  saldoInicialCentavos: number
  dataInicio: string
  createdAt: string
  updatedAt: string
}

/**
 * Lançamento individual no livro-razão do Caixa (RN-11).
 */
export type MovimentacaoCaixa = {
  id: number
  direcao: DirecaoMovimentacaoCaixa
  origem: OrigemMovimentacaoCaixa
  valorCentavos: number
  dataMovimentacao: string
  descricao: string | null
  recebimentoId: number | null
  faturaId: number | null
  pagamentoParcialId: number | null
  parcelaId: number | null
  createdAt: string
  updatedAt: string
}
