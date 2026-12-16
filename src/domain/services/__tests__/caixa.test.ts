import { describe, expect, it } from 'vitest'
import {
  calcularConciliacao,
  calcularProjecaoCaixaDoMes,
  calcularSaldoCaixa,
  montarExtratoDoMes,
  podeExcluirMovimentacaoCaixa,
  type MovimentacaoParaSaldo
} from '../caixa'

/**
 * RN-11 — saldo real acumulado em conta (Caixa).
 *
 * Complementa a RN-08 (resultado mensal) sem substituí-la: mede quanto
 * dinheiro real existe em conta hoje a partir de um marco inicial e das
 * movimentações registradas até a data corrente.
 */
describe('calcularSaldoCaixa', () => {
  it('sem movimentações, saldo hoje e após agendados igualam o saldo inicial', () => {
    expect(calcularSaldoCaixa(150000, [], '2026-12-16')).toEqual({
      saldoHojeCentavos: 150000,
      agendadoLiquidoCentavos: 0,
      saldoAposAgendadosCentavos: 150000,
      qtdAgendadas: 0
    })
  })

  it('aceita saldo inicial zero e negativo', () => {
    expect(calcularSaldoCaixa(0, [], '2026-12-16').saldoHojeCentavos).toBe(0)
    expect(calcularSaldoCaixa(-50000, [], '2026-12-16')).toEqual({
      saldoHojeCentavos: -50000,
      agendadoLiquidoCentavos: 0,
      saldoAposAgendadosCentavos: -50000,
      qtdAgendadas: 0
    })
  })

  it('inclui movimentações com data anterior ou igual a hoje no saldo hoje', () => {
    const movs: MovimentacaoParaSaldo[] = [
      { direcao: 'Entrada', valorCentavos: 20000, dataMovimentacao: '2026-12-15' },
      { direcao: 'Saida', valorCentavos: 7500, dataMovimentacao: '2026-12-16' }
    ]

    expect(calcularSaldoCaixa(100000, movs, '2026-12-16')).toEqual({
      saldoHojeCentavos: 112500,
      agendadoLiquidoCentavos: 0,
      saldoAposAgendadosCentavos: 112500,
      qtdAgendadas: 0
    })
  })

  // Decisão G: data > hoje (ex.: hoje + 1) fica fora do Saldo hoje e entra em Agendados.
  it('separa movimentações futuras (hoje + 1 em diante) como agendadas', () => {
    const movs: MovimentacaoParaSaldo[] = [
      { direcao: 'Entrada', valorCentavos: 50000, dataMovimentacao: '2026-12-16' },
      { direcao: 'Saida', valorCentavos: 30000, dataMovimentacao: '2026-12-17' },
      { direcao: 'Entrada', valorCentavos: 10000, dataMovimentacao: '2026-12-25' }
    ]

    expect(calcularSaldoCaixa(100000, movs, '2026-12-16')).toEqual({
      saldoHojeCentavos: 150000,
      agendadoLiquidoCentavos: -20000,
      saldoAposAgendadosCentavos: 130000,
      qtdAgendadas: 2
    })
  })

  it('conta qtdAgendadas mesmo quando entradas e saídas futuras se anulam', () => {
    const movs: MovimentacaoParaSaldo[] = [
      { direcao: 'Entrada', valorCentavos: 10000, dataMovimentacao: '2026-12-18' },
      { direcao: 'Saida', valorCentavos: 10000, dataMovimentacao: '2026-12-19' }
    ]

    expect(calcularSaldoCaixa(50000, movs, '2026-12-16')).toEqual({
      saldoHojeCentavos: 50000,
      agendadoLiquidoCentavos: 0,
      saldoAposAgendadosCentavos: 50000,
      qtdAgendadas: 2
    })
  })

  it('aceita o menor valor individual possível (1 centavo) e bordas de calendário', () => {
    const movs: MovimentacaoParaSaldo[] = [
      { direcao: 'Entrada', valorCentavos: 1, dataMovimentacao: '2028-02-29' },
      { direcao: 'Saida', valorCentavos: 1, dataMovimentacao: '2028-01-01' },
      { direcao: 'Entrada', valorCentavos: 1, dataMovimentacao: '2028-12-31' }
    ]

    expect(calcularSaldoCaixa(0, movs, '2028-04-30')).toEqual({
      saldoHojeCentavos: 0,
      agendadoLiquidoCentavos: 1,
      saldoAposAgendadosCentavos: 1,
      qtdAgendadas: 1
    })
  })

  it.each([
    ['saldo inicial fracionário', 10.5, [], '2026-12-16', /^saldoInicialCentavos/],
    ['saldo inicial NaN', Number.NaN, [], '2026-12-16', /^saldoInicialCentavos/],
    ['hoje vazia', 0, [], '', /^hoje inválida/],
    ['hoje fora do formato', 0, [], '16/12/2026', /^hoje inválida/],
    ['hoje mês zero', 0, [], '2026-00-10', /^hoje inválida/],
    ['hoje mês 13', 0, [], '2026-13-01', /^hoje inválida/],
    ['hoje dia zero', 0, [], '2026-12-00', /^hoje inválida/],
    ['hoje dia impossível (30/02)', 0, [], '2026-02-30', /^hoje inválida/],
    ['hoje 29/02 fora de bissexto', 0, [], '2027-02-29', /^hoje inválida/],
    ['hoje 31/04', 0, [], '2026-04-31', /^hoje inválida/],
    ['hoje com hora', 0, [], '2026-12-16T10:00', /^hoje inválida/],
    ['hoje com prefixo', 0, [], 'em 2026-12-16', /^hoje inválida/],
    [
      'movimentação com valor zero',
      0,
      [{ direcao: 'Entrada' as const, valorCentavos: 0, dataMovimentacao: '2026-12-16' }],
      '2026-12-16',
      /^valorCentavos/
    ],
    [
      'movimentação com valor negativo',
      0,
      [{ direcao: 'Saida' as const, valorCentavos: -100, dataMovimentacao: '2026-12-16' }],
      '2026-12-16',
      /^valorCentavos/
    ],
    [
      'movimentação com valor fracionário',
      0,
      [{ direcao: 'Entrada' as const, valorCentavos: 10.5, dataMovimentacao: '2026-12-16' }],
      '2026-12-16',
      /^valorCentavos/
    ],
    [
      'movimentação com data inválida',
      0,
      [{ direcao: 'Entrada' as const, valorCentavos: 100, dataMovimentacao: '2026-02-30' }],
      '2026-12-16',
      /^dataMovimentacao inválida/
    ]
  ])('recusa %s', (_caso, saldoInicial, movs, hoje, mensagem) => {
    expect(() => calcularSaldoCaixa(saldoInicial, movs, hoje)).toThrow(mensagem)
  })
})

describe('calcularConciliacao', () => {
  it('quando banco e Tally são iguais, não cria ajuste', () => {
    expect(calcularConciliacao(100000, 100000)).toEqual({
      ok: false,
      motivo: 'ja-conciliado',
      erro: 'O saldo já está conciliado.'
    })
    expect(calcularConciliacao(0, 0)).toMatchObject({ ok: false, motivo: 'ja-conciliado' })
    expect(calcularConciliacao(-25000, -25000)).toMatchObject({
      ok: false,
      motivo: 'ja-conciliado'
    })
  })

  it('quando o banco tem mais, gera ajuste de Entrada pela diferença positiva', () => {
    expect(calcularConciliacao(100000, 101250)).toEqual({
      ok: true,
      direcao: 'Entrada',
      valorCentavos: 1250
    })
    expect(calcularConciliacao(-5000, 10000)).toEqual({
      ok: true,
      direcao: 'Entrada',
      valorCentavos: 15000
    })
    expect(calcularConciliacao(-5000, -4999)).toEqual({
      ok: true,
      direcao: 'Entrada',
      valorCentavos: 1
    })
  })

  it('quando o banco tem menos, gera ajuste de Saida pela diferença positiva', () => {
    expect(calcularConciliacao(100000, 99580)).toEqual({
      ok: true,
      direcao: 'Saida',
      valorCentavos: 420
    })
    expect(calcularConciliacao(10000, -5000)).toEqual({
      ok: true,
      direcao: 'Saida',
      valorCentavos: 15000
    })
    expect(calcularConciliacao(0, -1)).toEqual({
      ok: true,
      direcao: 'Saida',
      valorCentavos: 1
    })
  })

  it.each([
    ['saldoHojeCentavos fracionário', 10.5, 100, /^saldoHojeCentavos/],
    ['saldoHojeCentavos NaN', Number.NaN, 100, /^saldoHojeCentavos/],
    ['saldoBancoCentavos fracionário', 100, 20.5, /^saldoBancoCentavos/],
    ['saldoBancoCentavos Infinity', 100, Number.POSITIVE_INFINITY, /^saldoBancoCentavos/]
  ])('recusa %s', (_caso, saldoHoje, saldoBanco, mensagem) => {
    expect(() => calcularConciliacao(saldoHoje, saldoBanco)).toThrow(mensagem)
  })
})

describe('montarExtratoDoMes', () => {
  type MovTeste = {
    id: number
    direcao: 'Entrada' | 'Saida'
    valorCentavos: number
    dataMovimentacao: string
    rotulo?: string
  }

  it('mês posterior à ativação: não insere marco e acumula saldo corrido a partir do saldo anterior', () => {
    const movs: MovTeste[] = [
      {
        id: 1,
        direcao: 'Entrada',
        valorCentavos: 50000,
        dataMovimentacao: '2027-01-05',
        rotulo: 'Bolsa'
      },
      {
        id: 2,
        direcao: 'Saida',
        valorCentavos: 12000,
        dataMovimentacao: '2027-01-10',
        rotulo: 'Pix'
      }
    ]

    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: 100000,
      dataInicio: '2026-12-16',
      mesAlvo: '2027-01',
      saldoAnteriorAntesDoMesCentavos: 120000,
      movimentacoes: movs
    })

    expect(extrato).toEqual({
      mesReferencia: '2027-01',
      saldoAnteriorCentavos: 120000,
      linhas: [
        { kind: 'movimentacao', movimentacao: movs[0], saldoAposCentavos: 170000 },
        { kind: 'movimentacao', movimentacao: movs[1], saldoAposCentavos: 158000 }
      ],
      totalEntradasCentavos: 50000,
      totalSaidasCentavos: 12000,
      saldoFinalCentavos: 158000
    })
  })

  it('mês igual à ativação sem movimentações: exibe apenas o marco Saldo inicial', () => {
    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: -30000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-12',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: []
    })

    expect(extrato).toEqual({
      mesReferencia: '2026-12',
      saldoAnteriorCentavos: 0,
      linhas: [
        {
          kind: 'saldo-inicial',
          dataMovimentacao: '2026-12-16',
          valorCentavos: -30000,
          saldoAposCentavos: -30000
        }
      ],
      totalEntradasCentavos: 0,
      totalSaidasCentavos: 0,
      saldoFinalCentavos: -30000
    })
  })

  it('mês igual à ativação: insere Saldo inicial antes das movimentações do mesmo dia', () => {
    const movs: MovTeste[] = [
      { id: 1, direcao: 'Entrada', valorCentavos: 20000, dataMovimentacao: '2026-12-16' },
      { id: 2, direcao: 'Saida', valorCentavos: 5000, dataMovimentacao: '2026-12-20' }
    ]

    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: 100000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-12',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: movs
    })

    expect(extrato.linhas).toEqual([
      {
        kind: 'saldo-inicial',
        dataMovimentacao: '2026-12-16',
        valorCentavos: 100000,
        saldoAposCentavos: 100000
      },
      { kind: 'movimentacao', movimentacao: movs[0], saldoAposCentavos: 120000 },
      { kind: 'movimentacao', movimentacao: movs[1], saldoAposCentavos: 115000 }
    ])
    expect(extrato.totalEntradasCentavos).toBe(20000)
    expect(extrato.totalSaidasCentavos).toBe(5000)
    expect(extrato.saldoFinalCentavos).toBe(115000)
  })

  it('mês igual à ativação com movimentações antes, no dia e depois de dataInicio', () => {
    const antes: MovTeste = {
      id: 1,
      direcao: 'Entrada',
      valorCentavos: 10000,
      dataMovimentacao: '2026-12-10'
    }
    const noDia: MovTeste = {
      id: 2,
      direcao: 'Saida',
      valorCentavos: 4000,
      dataMovimentacao: '2026-12-16'
    }
    const depois: MovTeste = {
      id: 3,
      direcao: 'Entrada',
      valorCentavos: 2000,
      dataMovimentacao: '2026-12-20'
    }

    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: 50000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-12',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: [antes, noDia, depois]
    })

    expect(extrato.linhas).toEqual([
      { kind: 'movimentacao', movimentacao: antes, saldoAposCentavos: 10000 },
      {
        kind: 'saldo-inicial',
        dataMovimentacao: '2026-12-16',
        valorCentavos: 50000,
        saldoAposCentavos: 60000
      },
      { kind: 'movimentacao', movimentacao: noDia, saldoAposCentavos: 56000 },
      { kind: 'movimentacao', movimentacao: depois, saldoAposCentavos: 58000 }
    ])
    expect(extrato.saldoFinalCentavos).toBe(58000)
  })

  it('mês igual à ativação com movimentações apenas anteriores a dataInicio insere o marco ao final', () => {
    const antes: MovTeste = {
      id: 1,
      direcao: 'Entrada',
      valorCentavos: 10000,
      dataMovimentacao: '2026-12-05'
    }

    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: 50000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-12',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: [antes]
    })

    expect(extrato.linhas).toEqual([
      { kind: 'movimentacao', movimentacao: antes, saldoAposCentavos: 10000 },
      {
        kind: 'saldo-inicial',
        dataMovimentacao: '2026-12-16',
        valorCentavos: 50000,
        saldoAposCentavos: 60000
      }
    ])
    expect(extrato.saldoFinalCentavos).toBe(60000)
  })

  it('mês anterior à ativação: não insere marco e preserva saldo vazio ou retroativo', () => {
    const vazio = montarExtratoDoMes({
      saldoInicialCentavos: 100000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-11',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: []
    })

    expect(vazio).toEqual({
      mesReferencia: '2026-11',
      saldoAnteriorCentavos: 0,
      linhas: [],
      totalEntradasCentavos: 0,
      totalSaidasCentavos: 0,
      saldoFinalCentavos: 0
    })

    const retroativa: MovTeste = {
      id: 5,
      direcao: 'Saida',
      valorCentavos: 3000,
      dataMovimentacao: '2026-11-20'
    }
    const comRetroativa = montarExtratoDoMes({
      saldoInicialCentavos: 100000,
      dataInicio: '2026-12-16',
      mesAlvo: '2026-11',
      saldoAnteriorAntesDoMesCentavos: 0,
      movimentacoes: [retroativa]
    })

    expect(comRetroativa.linhas).toEqual([
      { kind: 'movimentacao', movimentacao: retroativa, saldoAposCentavos: -3000 }
    ])
    expect(comRetroativa.saldoFinalCentavos).toBe(-3000)
  })

  it('ordena defensivamente por (dataMovimentacao ASC, id ASC) sem mutar a entrada', () => {
    // Data posterior com ID menor garante que a data prevalece sobre o ID.
    const m1: MovTeste = {
      id: 1,
      direcao: 'Saida',
      valorCentavos: 1000,
      dataMovimentacao: '2027-01-15'
    }
    const m2: MovTeste = {
      id: 5,
      direcao: 'Entrada',
      valorCentavos: 5000,
      dataMovimentacao: '2027-01-05'
    }
    const m3: MovTeste = {
      id: 2,
      direcao: 'Saida',
      valorCentavos: 2000,
      dataMovimentacao: '2027-01-05'
    }
    const entrada = [m1, m2, m3]

    const extrato = montarExtratoDoMes({
      saldoInicialCentavos: 0,
      dataInicio: '2026-12-01',
      mesAlvo: '2027-01',
      saldoAnteriorAntesDoMesCentavos: 10000,
      movimentacoes: entrada
    })

    // Ordem esperada: m3 (dia 05, id 2), m2 (dia 05, id 5), m1 (dia 15, id 1).
    expect(extrato.linhas).toEqual([
      { kind: 'movimentacao', movimentacao: m3, saldoAposCentavos: 8000 },
      { kind: 'movimentacao', movimentacao: m2, saldoAposCentavos: 13000 },
      { kind: 'movimentacao', movimentacao: m1, saldoAposCentavos: 12000 }
    ])
    // Não mutou o array original.
    expect(entrada.map((m) => m.id)).toEqual([1, 5, 2])
  })

  it.each([
    ['saldoInicialCentavos não inteiro', { saldoInicialCentavos: 1.5 }, /^saldoInicialCentavos/],
    [
      'saldoAnteriorAntesDoMesCentavos não inteiro',
      { saldoAnteriorAntesDoMesCentavos: Number.NaN },
      /^saldoAnteriorAntesDoMesCentavos/
    ],
    ['dataInicio inválida', { dataInicio: '2026-02-30' }, /^dataInicio inválida/],
    ['mesAlvo mês 00', { mesAlvo: '2026-00' }, /^mesAlvo inválido/],
    ['mesAlvo mês 13', { mesAlvo: '2026-13' }, /^mesAlvo inválido/],
    ['mesAlvo com dia', { mesAlvo: '2026-12-01' }, /^mesAlvo inválido/],
    ['mesAlvo com prefixo', { mesAlvo: 'em 2026-12' }, /^mesAlvo inválido/],
    ['mesAlvo com sufixo', { mesAlvo: '2026-12x' }, /^mesAlvo inválido/],
    [
      'movimentação com valor zero',
      {
        movimentacoes: [
          { id: 1, direcao: 'Entrada' as const, valorCentavos: 0, dataMovimentacao: '2026-12-16' }
        ]
      },
      /^valorCentavos/
    ],
    [
      'movimentação com data inválida',
      {
        movimentacoes: [
          { id: 1, direcao: 'Entrada' as const, valorCentavos: 100, dataMovimentacao: '2026-12-32' }
        ]
      },
      /^dataMovimentacao inválida/
    ],
    [
      'movimentação fora do mesAlvo',
      {
        movimentacoes: [
          { id: 1, direcao: 'Entrada' as const, valorCentavos: 100, dataMovimentacao: '2027-01-01' }
        ]
      },
      /não pertence ao mês '2026-12'/
    ]
  ])('recusa %s', (_caso, override, mensagem) => {
    expect(() =>
      montarExtratoDoMes({
        saldoInicialCentavos: 0,
        dataInicio: '2026-12-16',
        mesAlvo: '2026-12',
        saldoAnteriorAntesDoMesCentavos: 0,
        movimentacoes: [],
        ...override
      })
    ).toThrow(mensagem)
  })
})

describe('calcularProjecaoCaixaDoMes', () => {
  it('calcula previsto ao fim do mês somando esperados e agendados e descontando pendentes', () => {
    expect(
      calcularProjecaoCaixaDoMes({
        saldoHojeCentavos: 120000,
        agendadoNoMesCentavos: -10000,
        recebimentosEsperadosCentavos: 80000,
        faturasPendentesCentavos: 50000,
        saidasForaCartaoPendentesCentavos: 15000
      })
    ).toEqual({
      aindaVaiEntrarCentavos: 80000,
      aindaFaltaPagarCentavos: 65000,
      saldoPrevistoFimDoMesCentavos: 125000
    })
  })

  // Fatura de R$ 800 com pagamento parcial de R$ 300 agendado para depois de hoje no mesmo mês:
  // agendadoNoMes = -30000 e faturasPendentes = 50000 (restante RN-10). Total descontado = 80000, sem dupla contagem.
  it('pagamento parcial agendado no mês não sofre dupla contagem com o restante da fatura', () => {
    const resultado = calcularProjecaoCaixaDoMes({
      saldoHojeCentavos: 100000,
      agendadoNoMesCentavos: -30000,
      recebimentosEsperadosCentavos: 0,
      faturasPendentesCentavos: 50000,
      saidasForaCartaoPendentesCentavos: 0
    })

    expect(resultado).toEqual({
      aindaVaiEntrarCentavos: 0,
      aindaFaltaPagarCentavos: 50000,
      saldoPrevistoFimDoMesCentavos: 20000
    })
  })

  it('aceita saldo hoje negativo, agendado positivo e previsto negativo', () => {
    expect(
      calcularProjecaoCaixaDoMes({
        saldoHojeCentavos: -20000,
        agendadoNoMesCentavos: 5000,
        recebimentosEsperadosCentavos: 10000,
        faturasPendentesCentavos: 30000,
        saidasForaCartaoPendentesCentavos: 10000
      })
    ).toEqual({
      aindaVaiEntrarCentavos: 10000,
      aindaFaltaPagarCentavos: 40000,
      saldoPrevistoFimDoMesCentavos: -45000
    })
  })

  it('tudo zerado retorna tudo zero', () => {
    expect(
      calcularProjecaoCaixaDoMes({
        saldoHojeCentavos: 0,
        agendadoNoMesCentavos: 0,
        recebimentosEsperadosCentavos: 0,
        faturasPendentesCentavos: 0,
        saidasForaCartaoPendentesCentavos: 0
      })
    ).toEqual({
      aindaVaiEntrarCentavos: 0,
      aindaFaltaPagarCentavos: 0,
      saldoPrevistoFimDoMesCentavos: 0
    })
  })

  it.each([
    ['saldoHojeCentavos fracionário', { saldoHojeCentavos: 1.5 }, /^saldoHojeCentavos/],
    ['agendadoNoMesCentavos NaN', { agendadoNoMesCentavos: Number.NaN }, /^agendadoNoMesCentavos/],
    [
      'recebimentosEsperadosCentavos negativo',
      { recebimentosEsperadosCentavos: -1 },
      /^recebimentosEsperadosCentavos/
    ],
    [
      'recebimentosEsperadosCentavos fracionário',
      { recebimentosEsperadosCentavos: 0.5 },
      /^recebimentosEsperadosCentavos/
    ],
    [
      'faturasPendentesCentavos negativo',
      { faturasPendentesCentavos: -1 },
      /^faturasPendentesCentavos/
    ],
    [
      'saidasForaCartaoPendentesCentavos negativo',
      { saidasForaCartaoPendentesCentavos: -1 },
      /^saidasForaCartaoPendentesCentavos/
    ]
  ])('recusa %s', (_caso, override, mensagem) => {
    expect(() =>
      calcularProjecaoCaixaDoMes({
        saldoHojeCentavos: 0,
        agendadoNoMesCentavos: 0,
        recebimentosEsperadosCentavos: 0,
        faturasPendentesCentavos: 0,
        saidasForaCartaoPendentesCentavos: 0,
        ...override
      })
    ).toThrow(mensagem)
  })
})

describe('podeExcluirMovimentacaoCaixa', () => {
  it.each(['Manual', 'Ajuste'] as const)('permite excluir movimentação de origem %s', (origem) => {
    expect(podeExcluirMovimentacaoCaixa(origem)).toEqual({ ok: true })
  })

  it.each([
    ['Recebimento', /Rendas/],
    ['Fatura', /Reabra a fatura na tela de Faturas/],
    ['PagamentoParcial', /Exclua o pagamento na tela de Faturas/],
    ['Despesa', /Saídas/]
  ] as const)('recusa movimentação automática %s apontando a tela de origem', (origem, tela) => {
    const resultado = podeExcluirMovimentacaoCaixa(origem)

    expect(resultado).toMatchObject({ ok: false, motivo: 'movimentacao-automatica' })
    expect(resultado.ok === false && resultado.erro).toMatch(tela)
  })
})
