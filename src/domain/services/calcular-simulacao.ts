import type { BaseSimulacao, ItemSimulacao } from '../entities/simulacao'

export type ResultadoSimulacao = {
  baseCentavos: number
  totalEntradasCentavos: number
  totalSaidasCentavos: number
  saldoSimuladoCentavos: number
}

export type OrigemBaseResolvida = {
  baseCentavos: number
  /** True quando a simulação salva pede o Caixa, mas o Caixa não está ativo. */
  caixaIndisponivel: boolean
}

/**
 * Resolve o valor numérico do ponto de partida da simulação (RF-SIM-03, RN-09).
 *
 * Quando `modo === 'caixa'` mas o Caixa não está ativo (ex.: após restaurar um
 * backup anterior à ativação), faz fallback seguro para `0` e sinaliza
 * `caixaIndisponivel` para a tela avisar e oferecer troca de modo sem quebrar
 * nem perder as hipóteses salvas.
 */
export function resolverBaseSimulacao(
  base: BaseSimulacao,
  fontes: {
    saldoDoMesCentavos: number
    saldoCaixaHojeCentavos: number | null
  }
): OrigemBaseResolvida {
  if (base.modo === 'mes') {
    return { baseCentavos: fontes.saldoDoMesCentavos, caixaIndisponivel: false }
  }
  if (base.modo === 'caixa') {
    if (fontes.saldoCaixaHojeCentavos === null) {
      return { baseCentavos: 0, caixaIndisponivel: true }
    }
    return { baseCentavos: fontes.saldoCaixaHojeCentavos, caixaIndisponivel: false }
  }
  return { baseCentavos: base.valorManualCentavos, caixaIndisponivel: false }
}

/**
 * RN-09 — saldo simulado.
 * saldo = base + entradas hipotéticas − saídas hipotéticas
 *
 * Só itens ativos contam; desligar um item o tira dos dois totais sem apagá-lo.
 * O efeito de cada item é `valor × repeticoes`, para "100 por fim de semana"
 * caber em uma linha em vez de quatro.
 *
 * A base pode ser negativa — é resultado de cálculo (a sobra projetada do mês,
 * RN-08, o saldo real do Caixa, RN-11, ou um valor digitado) e o mês ou a conta
 * podem estar no vermelho. O valor de um item, não: valor monetário negativo
 * não é representável, e o que decide o sinal é o `tipo`. As duas guardas abaixo
 * tornam esse invariante explícito aqui, e não só nos schemas da borda.
 *
 * Função pura, sem I/O: nada nesta simulação toca despesa, parcela, fatura ou
 * recebimento.
 */
export function calcularSimulacao(
  baseCentavos: number,
  itens: readonly ItemSimulacao[]
): ResultadoSimulacao {
  let totalEntradasCentavos = 0
  let totalSaidasCentavos = 0

  for (const item of itens) {
    if (item.valorCentavos < 0) {
      throw new Error(`Item "${item.descricao}" tem valor negativo; use o tipo para o sinal.`)
    }
    if (!Number.isInteger(item.repeticoes) || item.repeticoes < 1) {
      throw new Error(`Item "${item.descricao}" tem repetições inválidas: ${item.repeticoes}.`)
    }
    if (!item.ativo) continue

    const efeito = item.valorCentavos * item.repeticoes
    if (item.tipo === 'entrada') {
      totalEntradasCentavos += efeito
    } else {
      totalSaidasCentavos += efeito
    }
  }

  return {
    baseCentavos,
    totalEntradasCentavos,
    totalSaidasCentavos,
    saldoSimuladoCentavos: baseCentavos + totalEntradasCentavos - totalSaidasCentavos
  }
}
