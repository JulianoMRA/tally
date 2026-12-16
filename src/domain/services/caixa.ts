import type { DirecaoMovimentacaoCaixa, OrigemMovimentacaoCaixa } from '../entities/caixa'
import { diasNoMes } from './mes-referencia'

export type MovimentacaoParaSaldo = {
  direcao: DirecaoMovimentacaoCaixa
  valorCentavos: number
  dataMovimentacao: string
}

export type SaldoCaixa = {
  /** saldoInicial + soma assinada das movimentações com data <= hoje. */
  saldoHojeCentavos: number
  /** Soma assinada das movimentações com data > hoje. */
  agendadoLiquidoCentavos: number
  /** saldoHojeCentavos + agendadoLiquidoCentavos. */
  saldoAposAgendadosCentavos: number
  /** Quantidade de movimentações com data > hoje. */
  qtdAgendadas: number
}

export type ResultadoConciliacao =
  | { ok: true; direcao: DirecaoMovimentacaoCaixa; valorCentavos: number }
  | { ok: false; motivo: 'ja-conciliado'; erro: string }

export type MovimentacaoParaExtrato = {
  id: number
  direcao: DirecaoMovimentacaoCaixa
  valorCentavos: number
  dataMovimentacao: string
}

export type LinhaSaldoInicialExtrato = {
  kind: 'saldo-inicial'
  dataMovimentacao: string
  valorCentavos: number
  saldoAposCentavos: number
}

export type LinhaMovimentacaoExtrato<T extends MovimentacaoParaExtrato> = {
  kind: 'movimentacao'
  movimentacao: T
  saldoAposCentavos: number
}

export type LinhaExtratoCaixa<T extends MovimentacaoParaExtrato> =
  | LinhaSaldoInicialExtrato
  | LinhaMovimentacaoExtrato<T>

export type MontarExtratoDoMesInput<T extends MovimentacaoParaExtrato> = {
  saldoInicialCentavos: number
  dataInicio: string
  mesAlvo: string
  /**
   * Soma assinada das movimentações estritamente anteriores a `mesAlvo`,
   * já incluindo `saldoInicialCentavos` quando `mes(dataInicio) < mesAlvo`.
   */
  saldoAnteriorAntesDoMesCentavos: number
  movimentacoes: readonly T[]
}

export type ExtratoCaixaDoMes<T extends MovimentacaoParaExtrato> = {
  mesReferencia: string
  saldoAnteriorCentavos: number
  linhas: LinhaExtratoCaixa<T>[]
  totalEntradasCentavos: number
  totalSaidasCentavos: number
  saldoFinalCentavos: number
}

export type ProjecaoCaixaDoMesInput = {
  saldoHojeCentavos: number
  /** Soma assinada de movimentações com `hoje < data <= fimDoMes`. */
  agendadoNoMesCentavos: number
  recebimentosEsperadosCentavos: number
  faturasPendentesCentavos: number
  saidasForaCartaoPendentesCentavos: number
}

export type ProjecaoCaixaDoMes = {
  aindaVaiEntrarCentavos: number
  aindaFaltaPagarCentavos: number
  saldoPrevistoFimDoMesCentavos: number
}

export type ExcluirMovimentacaoCaixaResult =
  | { ok: true }
  | { ok: false; motivo: 'movimentacao-automatica'; erro: string }

const DATA_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const MES_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/

function ehDataDeCalendario(data: string): boolean {
  const match = DATA_REGEX.exec(data)
  if (!match) return false
  const ano = Number(match[1])
  const mes = Number(match[2])
  const dia = Number(match[3])
  if (mes < 1 || mes > 12) return false
  return dia >= 1 && dia <= diasNoMes(ano, mes)
}

function exigirInteiro(valor: number, campo: string): void {
  if (!Number.isInteger(valor)) {
    throw new Error(`${campo} deve ser inteiro em centavos. Recebido: ${valor}.`)
  }
}

function exigirCentavosPositivos(valor: number, campo: string): void {
  if (!Number.isInteger(valor) || valor < 1) {
    throw new Error(`${campo} deve ser inteiro positivo em centavos. Recebido: ${valor}.`)
  }
}

function exigirCentavosNaoNegativos(valor: number, campo: string): void {
  if (!Number.isInteger(valor) || valor < 0) {
    throw new Error(`${campo} deve ser inteiro em centavos, sem sinal. Recebido: ${valor}.`)
  }
}

function exigirData(data: string, campo: string): void {
  if (!ehDataDeCalendario(data)) {
    throw new Error(`${campo} inválida: '${data}'. Esperado YYYY-MM-DD.`)
  }
}

function exigirMesReferencia(mes: string, campo: string): void {
  if (!MES_REGEX.test(mes)) {
    throw new Error(`${campo} inválido: '${mes}'. Esperado YYYY-MM.`)
  }
}

/**
 * RN-11 — saldo real acumulado em conta (Caixa).
 *
 * Separa movimentações realizadas (`data <= hoje`) das agendadas (`data > hoje`),
 * garantindo que pagamentos ou recebimentos com data futura não distorçam o
 * saldo disponível hoje na conta bancária.
 */
export function calcularSaldoCaixa(
  saldoInicialCentavos: number,
  movimentacoes: readonly MovimentacaoParaSaldo[],
  hoje: string
): SaldoCaixa {
  exigirInteiro(saldoInicialCentavos, 'saldoInicialCentavos')
  exigirData(hoje, 'hoje')

  let realizadosLiquido = 0
  let agendadoLiquidoCentavos = 0
  let qtdAgendadas = 0

  for (const mov of movimentacoes) {
    exigirCentavosPositivos(mov.valorCentavos, 'valorCentavos')
    exigirData(mov.dataMovimentacao, 'dataMovimentacao')

    const delta = mov.direcao === 'Entrada' ? mov.valorCentavos : -mov.valorCentavos
    if (mov.dataMovimentacao <= hoje) {
      realizadosLiquido += delta
    } else {
      agendadoLiquidoCentavos += delta
      qtdAgendadas += 1
    }
  }

  const saldoHojeCentavos = saldoInicialCentavos + realizadosLiquido
  return {
    saldoHojeCentavos,
    agendadoLiquidoCentavos,
    saldoAposAgendadosCentavos: saldoHojeCentavos + agendadoLiquidoCentavos,
    qtdAgendadas
  }
}

/**
 * RN-11 — cálculo do ajuste de conciliação entre o saldo do Tally e o saldo
 * informado no aplicativo do banco.
 *
 * Quando iguais, recusa para não criar uma linha de ajuste com zero centavos.
 */
export function calcularConciliacao(
  saldoHojeCentavos: number,
  saldoBancoCentavos: number
): ResultadoConciliacao {
  exigirInteiro(saldoHojeCentavos, 'saldoHojeCentavos')
  exigirInteiro(saldoBancoCentavos, 'saldoBancoCentavos')

  const diferenca = saldoBancoCentavos - saldoHojeCentavos
  if (diferenca > 0) {
    return { ok: true, direcao: 'Entrada', valorCentavos: diferenca }
  }
  if (diferenca < 0) {
    return { ok: true, direcao: 'Saida', valorCentavos: -diferenca }
  }
  return {
    ok: false,
    motivo: 'ja-conciliado',
    erro: 'O saldo já está conciliado.'
  }
}

/**
 * RN-11 — monta o extrato mensal com saldo corrido linha a linha.
 *
 * Quando `mes(dataInicio) === mesAlvo`, insere a linha informativa de marco
 * `saldo-inicial` em `dataInicio` antes das movimentações daquele mesmo dia.
 * `totalEntradasCentavos` e `totalSaidasCentavos` somam apenas movimentações,
 * preservando a identidade:
 *   saldoFinal = saldoAnterior + (mesContemInicio ? saldoInicial : 0) + entradas - saídas
 */
export function montarExtratoDoMes<T extends MovimentacaoParaExtrato>(
  input: MontarExtratoDoMesInput<T>
): ExtratoCaixaDoMes<T> {
  exigirInteiro(input.saldoInicialCentavos, 'saldoInicialCentavos')
  exigirData(input.dataInicio, 'dataInicio')
  exigirMesReferencia(input.mesAlvo, 'mesAlvo')
  exigirInteiro(input.saldoAnteriorAntesDoMesCentavos, 'saldoAnteriorAntesDoMesCentavos')

  for (const mov of input.movimentacoes) {
    exigirCentavosPositivos(mov.valorCentavos, 'valorCentavos')
    exigirData(mov.dataMovimentacao, 'dataMovimentacao')
    if (mov.dataMovimentacao.slice(0, 7) !== input.mesAlvo) {
      throw new Error(
        `Movimentação #${mov.id} (${mov.dataMovimentacao}) não pertence ao mês '${input.mesAlvo}'.`
      )
    }
  }

  const ordenadas = [...input.movimentacoes].sort((a, b) => {
    if (a.dataMovimentacao < b.dataMovimentacao) return -1
    if (a.dataMovimentacao > b.dataMovimentacao) return 1
    return a.id - b.id
  })

  const mesContemInicio = input.dataInicio.slice(0, 7) === input.mesAlvo
  let marcoInserido = !mesContemInicio
  let saldoAtual = input.saldoAnteriorAntesDoMesCentavos
  let totalEntradasCentavos = 0
  let totalSaidasCentavos = 0
  const linhas: LinhaExtratoCaixa<T>[] = []

  const inserirMarcoInicial = (): void => {
    saldoAtual += input.saldoInicialCentavos
    linhas.push({
      kind: 'saldo-inicial',
      dataMovimentacao: input.dataInicio,
      valorCentavos: input.saldoInicialCentavos,
      saldoAposCentavos: saldoAtual
    })
    marcoInserido = true
  }

  for (const mov of ordenadas) {
    if (!marcoInserido && mov.dataMovimentacao >= input.dataInicio) {
      inserirMarcoInicial()
    }

    if (mov.direcao === 'Entrada') {
      totalEntradasCentavos += mov.valorCentavos
      saldoAtual += mov.valorCentavos
    } else {
      totalSaidasCentavos += mov.valorCentavos
      saldoAtual -= mov.valorCentavos
    }

    linhas.push({
      kind: 'movimentacao',
      movimentacao: mov,
      saldoAposCentavos: saldoAtual
    })
  }

  if (!marcoInserido) {
    inserirMarcoInicial()
  }

  return {
    mesReferencia: input.mesAlvo,
    saldoAnteriorCentavos: input.saldoAnteriorAntesDoMesCentavos,
    linhas,
    totalEntradasCentavos,
    totalSaidasCentavos,
    saldoFinalCentavos: saldoAtual
  }
}

/**
 * RN-11 — projeção do saldo do Caixa ao fim do mês corrente.
 *
 *   saldoPrevisto = saldoHoje
 *                 + agendadoNoMes
 *                 + recebimentosEsperadosDoMes
 *                 - faturasPendentesQueVencemNoMes
 *                 - saidasPixDebitoPendentesDoMes
 *
 * Faturas pendentes entram pelo restante (RN-10), evitando dupla contagem com
 * pagamentos parciais já agendados no Caixa dentro do mesmo mês.
 */
export function calcularProjecaoCaixaDoMes(input: ProjecaoCaixaDoMesInput): ProjecaoCaixaDoMes {
  exigirInteiro(input.saldoHojeCentavos, 'saldoHojeCentavos')
  exigirInteiro(input.agendadoNoMesCentavos, 'agendadoNoMesCentavos')
  exigirCentavosNaoNegativos(input.recebimentosEsperadosCentavos, 'recebimentosEsperadosCentavos')
  exigirCentavosNaoNegativos(input.faturasPendentesCentavos, 'faturasPendentesCentavos')
  exigirCentavosNaoNegativos(
    input.saidasForaCartaoPendentesCentavos,
    'saidasForaCartaoPendentesCentavos'
  )

  const aindaVaiEntrarCentavos = input.recebimentosEsperadosCentavos
  const aindaFaltaPagarCentavos =
    input.faturasPendentesCentavos + input.saidasForaCartaoPendentesCentavos
  const saldoPrevistoFimDoMesCentavos =
    input.saldoHojeCentavos +
    input.agendadoNoMesCentavos +
    aindaVaiEntrarCentavos -
    aindaFaltaPagarCentavos

  return {
    aindaVaiEntrarCentavos,
    aindaFaltaPagarCentavos,
    saldoPrevistoFimDoMesCentavos
  }
}

/**
 * RN-11 — apenas movimentações diretas do Caixa (`Manual` e `Ajuste`) podem
 * ser excluídas pelo extrato; as automáticas seguem o ciclo da tela de origem.
 */
export function podeExcluirMovimentacaoCaixa(
  origem: OrigemMovimentacaoCaixa
): ExcluirMovimentacaoCaixaResult {
  switch (origem) {
    case 'Manual':
    case 'Ajuste':
      return { ok: true }
    case 'Recebimento':
      return {
        ok: false,
        motivo: 'movimentacao-automatica',
        erro: 'Movimentação vinculada a um recebimento. Altere ou exclua na tela de Rendas.'
      }
    case 'Fatura':
      return {
        ok: false,
        motivo: 'movimentacao-automatica',
        erro: 'Movimentação vinculada a uma fatura paga. Reabra a fatura na tela de Faturas para estornar.'
      }
    case 'PagamentoParcial':
      return {
        ok: false,
        motivo: 'movimentacao-automatica',
        erro: 'Movimentação vinculada a um pagamento parcial. Exclua o pagamento na tela de Faturas.'
      }
    case 'Despesa':
      return {
        ok: false,
        motivo: 'movimentacao-automatica',
        erro: 'Movimentação vinculada a uma despesa paga. Desmarque como paga na tela de Saídas.'
      }
  }
}
