import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  calcularConciliacao,
  calcularProjecaoCaixaDoMes,
  calcularSaldoCaixa,
  montarExtratoDoMes
} from '../caixa'
import { diasNoMes } from '../mes-referencia'

const saldoCentavos = fc.integer({ min: -100_000_000, max: 100_000_000 })
const centavosPositivos = fc.integer({ min: 1, max: 100_000_000 })
const centavosNaoNegativos = fc.integer({ min: 0, max: 100_000_000 })
const direcaoArb = fc.constantFrom<'Entrada' | 'Saida'>('Entrada', 'Saida')

const dataIsoArb = fc
  .record({
    ano: fc.integer({ min: 2024, max: 2028 }),
    mes: fc.integer({ min: 1, max: 12 })
  })
  .chain(({ ano, mes }) =>
    fc.integer({ min: 1, max: diasNoMes(ano, mes) }).map((dia) => {
      const mm = String(mes).padStart(2, '0')
      const dd = String(dia).padStart(2, '0')
      return `${ano}-${mm}-${dd}`
    })
  )

const movSaldoArb = fc.record({
  direcao: direcaoArb,
  valorCentavos: centavosPositivos,
  dataMovimentacao: dataIsoArb
})

describe('calcularSaldoCaixa (propriedades)', () => {
  // Propriedade 1 do plano: saldoHoje + agendadoLiquido === saldoAposAgendados sempre.
  it('saldoHoje + agendadoLiquido === saldoAposAgendados e qtdAgendadas conta data > hoje', () => {
    fc.assert(
      fc.property(
        saldoCentavos,
        fc.array(movSaldoArb, { maxLength: 40 }),
        dataIsoArb,
        (inicial, movs, hoje) => {
          const saldo = calcularSaldoCaixa(inicial, movs, hoje)

          expect(saldo.saldoHojeCentavos + saldo.agendadoLiquidoCentavos).toBe(
            saldo.saldoAposAgendadosCentavos
          )
          expect(saldo.qtdAgendadas).toBe(movs.filter((m) => m.dataMovimentacao > hoje).length)
        }
      )
    )
  })

  it('a ordem das movimentações não altera nenhum total', () => {
    fc.assert(
      fc.property(
        saldoCentavos,
        fc.array(movSaldoArb, { maxLength: 30 }),
        dataIsoArb,
        (inicial, movs, hoje) => {
          const normal = calcularSaldoCaixa(inicial, movs, hoje)
          const invertida = calcularSaldoCaixa(inicial, [...movs].reverse(), hoje)

          expect(invertida).toEqual(normal)
        }
      )
    )
  })
})

describe('montarExtratoDoMes (propriedades)', () => {
  const mesArb = fc
    .record({
      ano: fc.integer({ min: 2025, max: 2027 }),
      mes: fc.integer({ min: 1, max: 12 })
    })
    .map(({ ano, mes }) => ({
      ano,
      mes,
      mesRef: `${ano}-${String(mes).padStart(2, '0')}`
    }))

  // Propriedade 2 do plano:
  // saldoFinalMes === saldoAnteriorMes + (mesContemInicio ? saldoInicial : 0) + totalEntradas - totalSaidas.
  it('conservação do saldo corrido no mês (anterior, igual ou posterior à ativação)', () => {
    fc.assert(
      fc.property(
        saldoCentavos,
        saldoCentavos,
        dataIsoArb,
        mesArb.chain(({ ano, mes, mesRef }) =>
          fc
            .array(
              fc.record({
                id: fc.integer({ min: 1, max: 10000 }),
                direcao: direcaoArb,
                valorCentavos: centavosPositivos,
                dia: fc.integer({ min: 1, max: diasNoMes(ano, mes) })
              }),
              { maxLength: 30 }
            )
            .map((itens) => ({
              mesRef,
              movimentacoes: itens.map((item) => ({
                id: item.id,
                direcao: item.direcao,
                valorCentavos: item.valorCentavos,
                dataMovimentacao: `${mesRef}-${String(item.dia).padStart(2, '0')}`
              }))
            }))
        ),
        (saldoInicial, saldoAnterior, dataInicio, { mesRef, movimentacoes }) => {
          const extrato = montarExtratoDoMes({
            saldoInicialCentavos: saldoInicial,
            dataInicio,
            mesAlvo: mesRef,
            saldoAnteriorAntesDoMesCentavos: saldoAnterior,
            movimentacoes
          })

          const mesContemInicio = dataInicio.slice(0, 7) === mesRef
          const esperado =
            extrato.saldoAnteriorCentavos +
            (mesContemInicio ? saldoInicial : 0) +
            extrato.totalEntradasCentavos -
            extrato.totalSaidasCentavos

          expect(extrato.saldoFinalCentavos).toBe(esperado)
          expect(extrato.linhas).toHaveLength(movimentacoes.length + (mesContemInicio ? 1 : 0))

          if (extrato.linhas.length > 0) {
            expect(extrato.linhas[extrato.linhas.length - 1]!.saldoAposCentavos).toBe(
              extrato.saldoFinalCentavos
            )
          }
        }
      )
    )
  })
})

describe('calcularConciliacao (propriedades)', () => {
  // Propriedade 3 do plano: aplicar(calcularConciliacao(atual, alvo)) === alvo sempre que atual !== alvo.
  it('aplicar o ajuste devolvido leva exatamente ao saldo alvo do banco', () => {
    fc.assert(
      fc.property(saldoCentavos, saldoCentavos, (atual, alvo) => {
        const resultado = calcularConciliacao(atual, alvo)

        if (atual === alvo) {
          expect(resultado.ok).toBe(false)
          if (!resultado.ok) expect(resultado.motivo).toBe('ja-conciliado')
        } else {
          expect(resultado.ok).toBe(true)
          if (resultado.ok) {
            expect(resultado.valorCentavos).toBeGreaterThan(0)
            const aplicado =
              resultado.direcao === 'Entrada'
                ? atual + resultado.valorCentavos
                : atual - resultado.valorCentavos
            expect(aplicado).toBe(alvo)
          }
        }
      })
    )
  })
})

describe('calcularProjecaoCaixaDoMes (propriedades)', () => {
  it('saldoPrevisto === saldoHoje + agendadoNoMes + aindaVaiEntrar - aindaFaltaPagar', () => {
    fc.assert(
      fc.property(
        saldoCentavos,
        saldoCentavos,
        centavosNaoNegativos,
        centavosNaoNegativos,
        centavosNaoNegativos,
        (saldoHoje, agendadoNoMes, recebimentos, faturas, foraCartao) => {
          const p = calcularProjecaoCaixaDoMes({
            saldoHojeCentavos: saldoHoje,
            agendadoNoMesCentavos: agendadoNoMes,
            recebimentosEsperadosCentavos: recebimentos,
            faturasPendentesCentavos: faturas,
            saidasForaCartaoPendentesCentavos: foraCartao
          })

          expect(p.aindaVaiEntrarCentavos).toBe(recebimentos)
          expect(p.aindaFaltaPagarCentavos).toBe(faturas + foraCartao)
          expect(p.saldoPrevistoFimDoMesCentavos).toBe(
            saldoHoje + agendadoNoMes + p.aindaVaiEntrarCentavos - p.aindaFaltaPagarCentavos
          )
        }
      )
    )
  })
})
