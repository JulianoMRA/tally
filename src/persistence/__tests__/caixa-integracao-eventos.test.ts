import { describe, it, expect, beforeEach } from 'vitest'
import type { Database } from '../database'
import { openInMemoryDatabase } from '../database'
import { runMigrations } from '../migrations/runner'
import { CaixaRepository } from '../repositories/caixa-repository'
import { DespesaRepository } from '../repositories/despesa-repository'
import { FaturaRepository } from '../repositories/fatura-repository'
import { PagamentoParcialRepository } from '../repositories/pagamento-parcial-repository'
import { ParcelaRepository } from '../repositories/parcela-repository'
import { RecebimentoRepository } from '../repositories/recebimento-repository'
import { RendaRepository } from '../repositories/renda-repository'
import { importarLinhas } from '../importacao'
import type { LinhaImportacao } from '../../shared/ipc/importacao'

const HOJE = '2026-12-16'
const SALDO_INICIAL = 100_000 // R$ 1.000,00

function contarMovimentacoes(db: Database): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM movimentacao_caixa').get() as { n: number }).n
}

function listarMovimentacoes(db: Database) {
  return db
    .prepare(
      `SELECT id, direcao, origem, valor_centavos, data_movimentacao,
              recebimento_id, fatura_id, pagamento_parcial_id, parcela_id
         FROM movimentacao_caixa
        ORDER BY id ASC`
    )
    .all() as {
    id: number
    direcao: string
    origem: string
    valor_centavos: number
    data_movimentacao: string
    recebimento_id: number | null
    fatura_id: number | null
    pagamento_parcial_id: number | null
    parcela_id: number | null
  }[]
}

describe('Integração transacional do Caixa (F2 — R6 a R9)', () => {
  let db: Database
  let caixaRepo: CaixaRepository
  let rendaRepo: RendaRepository
  let recebimentoRepo: RecebimentoRepository
  let despesaRepo: DespesaRepository
  let faturaRepo: FaturaRepository
  let parcialRepo: PagamentoParcialRepository
  let parcelaRepo: ParcelaRepository
  let cartaoId: number
  let categoriaId: number

  beforeEach(() => {
    db = openInMemoryDatabase()
    runMigrations(db)
    caixaRepo = new CaixaRepository(db)
    rendaRepo = new RendaRepository(db)
    recebimentoRepo = new RecebimentoRepository(db)
    despesaRepo = new DespesaRepository(db)
    faturaRepo = new FaturaRepository(db)
    parcialRepo = new PagamentoParcialRepository(db)
    parcelaRepo = new ParcelaRepository(db)

    cartaoId = Number(
      db
        .prepare(
          "INSERT INTO cartao (nome, dia_fechamento, dia_vencimento, cor) VALUES ('Inter', 5, 12, '#f70')"
        )
        .run().lastInsertRowid
    )
    categoriaId = Number(
      db.prepare("INSERT INTO categoria (nome, cor) VALUES ('Mercado', '#3f6e47')").run()
        .lastInsertRowid
    )
  })

  function ativarCaixa(saldoInicialCentavos = SALDO_INICIAL, dataInicio = '2026-12-01') {
    return caixaRepo.ativar({ saldoInicialCentavos, dataInicio })
  }

  function saldoHoje(hoje = HOJE): number {
    const resumo = caixaRepo.obterResumo(hoje)
    if (!resumo.ativo) throw new Error('Caixa deveria estar ativo')
    return resumo.saldoHojeCentavos
  }

  function comprarNoCredito(valorCentavos: number, dataCompra = '2026-12-02') {
    return despesaRepo.criarUnicaCredito({
      descricao: `Compra ${valorCentavos}`,
      categoriaId,
      cartaoId,
      valorCentavos,
      dataCompra
    })
  }

  // ── R6 — Rendas e Recebimentos ─────────────────────────────────────────────

  describe('R6 — RecebimentoRepository', () => {
    it('marcarRecebido de renda recorrente registra entrada no Caixa e soma ao saldo', () => {
      ativarCaixa()
      const { recebimentos } = rendaRepo.criarRecorrente({
        nome: 'Bolsa PET',
        valorPadraoCentavos: 70_000,
        diaEsperado: 5,
        dataInicio: '2026-12-01'
      })
      const dez = recebimentos[0]!

      recebimentoRepo.marcarRecebido(dez.id, '2026-12-06')

      expect(saldoHoje()).toBe(SALDO_INICIAL + 70_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          direcao: 'Entrada',
          origem: 'Recebimento',
          valor_centavos: 70_000,
          data_movimentacao: '2026-12-06',
          recebimento_id: dez.id
        })
      ])
    })

    it('marcarRecebido com movimentarCaixa: false marca recebido sem mover o Caixa', () => {
      ativarCaixa()
      const { recebimentos } = rendaRepo.criarRecorrente({
        nome: 'Bolsa PET',
        valorPadraoCentavos: 70_000,
        diaEsperado: 5,
        dataInicio: '2026-12-01'
      })

      const atualizado = recebimentoRepo.marcarRecebido(recebimentos[0]!.id, '2026-12-06', false)

      expect(atualizado.status).toBe('Recebido')
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('criarAvulso já recebido registra entrada no Caixa; sem dataRecebida (Esperado) não movimenta', () => {
      ativarCaixa()

      const esperado = recebimentoRepo.criarAvulso({
        descricao: 'Freela futuro',
        valorCentavos: 30_000,
        dataEsperada: '2026-12-20'
      })
      expect(esperado.status).toBe('Esperado')
      expect(contarMovimentacoes(db)).toBe(0)

      const recebido = recebimentoRepo.criarAvulso({
        descricao: 'Pix do irmão',
        valorCentavos: 20_000,
        dataEsperada: '2026-12-10',
        dataRecebida: '2026-12-10'
      })
      expect(recebido.status).toBe('Recebido')
      expect(saldoHoje()).toBe(SALDO_INICIAL + 20_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          direcao: 'Entrada',
          origem: 'Recebimento',
          valor_centavos: 20_000,
          data_movimentacao: '2026-12-10',
          recebimento_id: recebido.id
        })
      ])
    })

    it('criarAvulso já recebido com movimentarCaixa: false não movimenta o Caixa', () => {
      ativarCaixa()

      const r = recebimentoRepo.criarAvulso({
        descricao: 'Reembolso antigo',
        valorCentavos: 15_000,
        dataEsperada: '2026-11-20',
        dataRecebida: '2026-11-20',
        movimentarCaixa: false
      })

      expect(r.status).toBe('Recebido')
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('atualizar entrada avulsa sincroniza valor e data, remove ao virar Esperado e respeita movimentarCaixa', () => {
      ativarCaixa()
      const avulso = recebimentoRepo.criarAvulso({
        descricao: 'Freela',
        valorCentavos: 25_000,
        dataEsperada: '2026-12-08',
        dataRecebida: '2026-12-08'
      })
      expect(saldoHoje()).toBe(SALDO_INICIAL + 25_000)

      // 1) Continua Recebido com novo valor e nova data → atualiza movimentação sem duplicar
      recebimentoRepo.atualizar({
        recebimentoId: avulso.id,
        descricao: 'Freela revisado',
        valorCentavos: 40_000,
        dataEsperada: '2026-12-08',
        dataRecebida: '2026-12-09'
      })
      expect(contarMovimentacoes(db)).toBe(1)
      expect(saldoHoje()).toBe(SALDO_INICIAL + 40_000)
      expect(listarMovimentacoes(db)[0]).toMatchObject({
        valor_centavos: 40_000,
        data_movimentacao: '2026-12-09'
      })

      // 2) Virou Esperado (dataRecebida limpa) → estorna no Caixa
      recebimentoRepo.atualizar({
        recebimentoId: avulso.id,
        descricao: 'Freela revisado',
        valorCentavos: 40_000,
        dataEsperada: '2026-12-08',
        dataRecebida: null
      })
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)

      // 3) Volta para Recebido → cria movimentação novamente
      recebimentoRepo.atualizar({
        recebimentoId: avulso.id,
        descricao: 'Freela revisado',
        valorCentavos: 40_000,
        dataEsperada: '2026-12-08',
        dataRecebida: '2026-12-10',
        movimentarCaixa: true
      })
      expect(contarMovimentacoes(db)).toBe(1)
      expect(saldoHoje()).toBe(SALDO_INICIAL + 40_000)

      // 4) Continua Recebido mas movimentarCaixa: false → remove movimentação existente
      recebimentoRepo.atualizar({
        recebimentoId: avulso.id,
        descricao: 'Freela revisado',
        valorCentavos: 40_000,
        dataEsperada: '2026-12-08',
        dataRecebida: '2026-12-10',
        movimentarCaixa: false
      })
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('excluir recebimento (avulso e recorrente) estorna do Caixa antes do DELETE sem violar RESTRICT', () => {
      ativarCaixa()
      const avulso = recebimentoRepo.criarAvulso({
        descricao: 'Venda',
        valorCentavos: 30_000,
        dataEsperada: '2026-12-10',
        dataRecebida: '2026-12-10'
      })
      const { recebimentos } = rendaRepo.criarRecorrente({
        nome: 'Mesada',
        valorPadraoCentavos: 50_000,
        diaEsperado: 5,
        dataInicio: '2026-12-01'
      })
      recebimentoRepo.marcarRecebido(recebimentos[0]!.id, '2026-12-05')
      expect(saldoHoje()).toBe(SALDO_INICIAL + 80_000)

      recebimentoRepo.excluir(avulso.id)
      expect(recebimentoRepo.findById(avulso.id)).toBeNull()
      expect(saldoHoje()).toBe(SALDO_INICIAL + 50_000)

      recebimentoRepo.excluir(recebimentos[0]!.id)
      expect(recebimentoRepo.findById(recebimentos[0]!.id)).toBeNull()
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('com Caixa inativo, todas as operações de recebimento são no-op no Caixa', () => {
      const avulso = recebimentoRepo.criarAvulso({
        descricao: 'Freela',
        valorCentavos: 20_000,
        dataEsperada: '2026-12-10',
        dataRecebida: '2026-12-10'
      })
      recebimentoRepo.atualizar({
        recebimentoId: avulso.id,
        descricao: 'Freela 2',
        valorCentavos: 25_000,
        dataEsperada: '2026-12-10',
        dataRecebida: '2026-12-11'
      })
      const { recebimentos } = rendaRepo.criarRecorrente({
        nome: 'Bolsa',
        valorPadraoCentavos: 70_000,
        diaEsperado: 5,
        dataInicio: '2026-12-01'
      })
      recebimentoRepo.marcarRecebido(recebimentos[0]!.id, '2026-12-05')
      recebimentoRepo.excluir(avulso.id)

      expect(contarMovimentacoes(db)).toBe(0)
      expect(caixaRepo.obterResumo(HOJE)).toEqual({ ativo: false })
    })
  })

  // ── R7 — Faturas e Pagamentos Parciais ─────────────────────────────────────

  describe('R7 — PagamentoParcialRepository e FaturaRepository', () => {
    it('registrar e excluir pagamento parcial descontam e estornam no Caixa respeitando RESTRICT', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(80_000)

      const parcial = parcialRepo.registrar({
        faturaId: fatura.id,
        valorCentavos: 25_000,
        dataPagamento: '2026-12-08'
      })
      expect(saldoHoje()).toBe(SALDO_INICIAL - 25_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          direcao: 'Saida',
          origem: 'PagamentoParcial',
          valor_centavos: 25_000,
          data_movimentacao: '2026-12-08',
          pagamento_parcial_id: parcial.id
        })
      ])

      parcialRepo.excluir(parcial.id)
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('registrar pagamento parcial com movimentarCaixa: false não movimenta o Caixa', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(80_000)

      const parcial = parcialRepo.registrar({
        faturaId: fatura.id,
        valorCentavos: 25_000,
        dataPagamento: '2026-12-08',
        movimentarCaixa: false
      })

      expect(parcial.valorCentavos).toBe(25_000)
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('pagar e reabrir fatura SEM parciais desconta o total e estorna ao reabrir', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(60_000)
      faturaRepo.fechar(fatura.id)

      faturaRepo.pagar(fatura.id, '2026-12-12')
      expect(saldoHoje()).toBe(SALDO_INICIAL - 60_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          direcao: 'Saida',
          origem: 'Fatura',
          valor_centavos: 60_000,
          data_movimentacao: '2026-12-12',
          fatura_id: fatura.id
        })
      ])

      faturaRepo.reabrir(fatura.id, 'Fechada')
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('pagar fatura COM parciais desconta apenas o restanteCentavos e reabrir preserva os parciais', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(80_000)
      const parcial = parcialRepo.registrar({
        faturaId: fatura.id,
        valorCentavos: 30_000,
        dataPagamento: '2026-12-06'
      })
      faturaRepo.fechar(fatura.id)

      // Quita a fatura: só os R$ 500,00 restantes saem nesta movimentação
      faturaRepo.pagar(fatura.id, '2026-12-12')
      expect(saldoHoje()).toBe(SALDO_INICIAL - 80_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          origem: 'PagamentoParcial',
          valor_centavos: 30_000,
          pagamento_parcial_id: parcial.id
        }),
        expect.objectContaining({
          origem: 'Fatura',
          valor_centavos: 50_000,
          fatura_id: fatura.id
        })
      ])

      // Reabrir desfaz apenas a quitação (origem = 'Fatura'); o parcial e sua saída permanecem
      faturaRepo.reabrir(fatura.id, 'Fechada')
      expect(saldoHoje()).toBe(SALDO_INICIAL - 30_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          origem: 'PagamentoParcial',
          valor_centavos: 30_000,
          pagamento_parcial_id: parcial.id
        })
      ])
    })

    it('pagar fatura com restanteCentavos === 0 (coberta por parciais) não cria linha zerada no Caixa', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(50_000)
      // Na fatura Aberta o parcial igual ao total é permitido (RN-10)
      parcialRepo.registrar({
        faturaId: fatura.id,
        valorCentavos: 50_000,
        dataPagamento: '2026-12-04'
      })
      faturaRepo.fechar(fatura.id)

      faturaRepo.pagar(fatura.id, '2026-12-12')

      expect(saldoHoje()).toBe(SALDO_INICIAL - 50_000)
      expect(listarMovimentacoes(db)).toHaveLength(1)
      expect(listarMovimentacoes(db)[0]?.origem).toBe('PagamentoParcial')
    })

    it('pagar fatura com movimentarCaixa: false não cria saída no Caixa', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(40_000)
      faturaRepo.fechar(fatura.id)

      const paga = faturaRepo.pagar(fatura.id, '2026-12-12', false)

      expect(paga.status).toEqual({ kind: 'Paga', pagaEm: '2026-12-12' })
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('pagar fatura com data futura entra como agendado fora do saldoHoje', () => {
      ativarCaixa()
      const { fatura } = comprarNoCredito(35_000)
      faturaRepo.fechar(fatura.id)

      faturaRepo.pagar(fatura.id, '2026-12-20')

      const resumo = caixaRepo.obterResumo(HOJE)
      expect(resumo.ativo).toBe(true)
      if (resumo.ativo) {
        expect(resumo.saldoHojeCentavos).toBe(SALDO_INICIAL)
        expect(resumo.agendadoLiquidoCentavos).toBe(-35_000)
        expect(resumo.saldoAposAgendadosCentavos).toBe(SALDO_INICIAL - 35_000)
        expect(resumo.qtdAgendadas).toBe(1)
      }
    })

    it('com Caixa inativo, pagar/reabrir fatura e registrar/excluir parcial são no-op no Caixa', () => {
      const { fatura } = comprarNoCredito(80_000)
      const parcial = parcialRepo.registrar({
        faturaId: fatura.id,
        valorCentavos: 20_000,
        dataPagamento: '2026-12-06'
      })
      faturaRepo.fechar(fatura.id)
      faturaRepo.pagar(fatura.id, '2026-12-12')
      faturaRepo.reabrir(fatura.id, 'Fechada')
      parcialRepo.excluir(parcial.id)

      expect(contarMovimentacoes(db)).toBe(0)
    })
  })

  // ── R8 — Gastos fora de cartão ─────────────────────────────────────────────

  describe('R8 — DespesaRepository e ParcelaRepository (Pix, Débito, Dinheiro)', () => {
    it.each(['Pix', 'Debito'] as const)(
      'criarUnicaForaCartao (%s) com jaPago: true nasce Paga e desconta do Caixa na dataCompra',
      (formaPagamento) => {
        ativarCaixa()

        const { parcela } = despesaRepo.criarUnicaForaCartao({
          descricao: `Padaria ${formaPagamento}`,
          categoriaId,
          formaPagamento,
          valorCentavos: 4_500,
          dataCompra: '2026-12-10',
          jaPago: true
        })

        expect(parcela.status).toBe('Paga')
        expect(parcela.dataPagamento).toBe('2026-12-10')
        expect(saldoHoje()).toBe(SALDO_INICIAL - 4_500)
        expect(listarMovimentacoes(db)).toEqual([
          expect.objectContaining({
            direcao: 'Saida',
            origem: 'Despesa',
            valor_centavos: 4_500,
            data_movimentacao: '2026-12-10',
            parcela_id: parcela.id
          })
        ])
      }
    )

    it('criarUnicaForaCartao com jaPago omitido ou false nasce Pendente e não movimenta o Caixa', () => {
      ativarCaixa()

      const omitido = despesaRepo.criarUnicaForaCartao({
        descricao: 'Pix pendente',
        categoriaId,
        formaPagamento: 'Pix',
        valorCentavos: 5_000,
        dataCompra: '2026-12-10'
      })
      const falso = despesaRepo.criarUnicaForaCartao({
        descricao: 'Débito pendente',
        categoriaId,
        formaPagamento: 'Debito',
        valorCentavos: 6_000,
        dataCompra: '2026-12-10',
        jaPago: false
      })

      expect(omitido.parcela.status).toBe('Pendente')
      expect(omitido.parcela.dataPagamento).toBeNull()
      expect(falso.parcela.status).toBe('Pendente')
      expect(falso.parcela.dataPagamento).toBeNull()
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('Dinheiro com jaPago: true nasce Paga, mas nunca movimenta o Caixa', () => {
      ativarCaixa()

      const { parcela } = despesaRepo.criarUnicaForaCartao({
        descricao: 'Feira em espécie',
        categoriaId,
        formaPagamento: 'Dinheiro',
        valorCentavos: 3_000,
        dataCompra: '2026-12-10',
        jaPago: true
      })

      expect(parcela.status).toBe('Paga')
      expect(parcela.dataPagamento).toBe('2026-12-10')
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)
    })

    it('marcarPaga e desmarcarPaga em ocorrência Pix/Débito descontam, estornam e liberam exclusão', () => {
      ativarCaixa()
      const { despesa, parcelas } = despesaRepo.criarAssinaturaForaCartao({
        descricao: 'Aluguel',
        categoriaId,
        formaPagamento: 'Pix',
        valorMensalCentavos: 60_000,
        mesInicial: '2026-12',
        diaCobranca: 10,
        recorreAte: '2027-01-31'
      })
      const dez = parcelas[0]!

      parcelaRepo.marcarPaga(dez.id, '2026-12-11')
      expect(saldoHoje()).toBe(SALDO_INICIAL - 60_000)
      expect(listarMovimentacoes(db)).toEqual([
        expect.objectContaining({
          direcao: 'Saida',
          origem: 'Despesa',
          valor_centavos: 60_000,
          data_movimentacao: '2026-12-11',
          parcela_id: dez.id
        })
      ])

      // Desmarcar estorna a saída do Caixa e libera a exclusão da despesa sem violar RESTRICT
      const desmarcada = parcelaRepo.desmarcarPaga(dez.id)
      expect(desmarcada.status).toBe('Pendente')
      expect(desmarcada.dataPagamento).toBeNull()
      expect(contarMovimentacoes(db)).toBe(0)
      expect(saldoHoje()).toBe(SALDO_INICIAL)

      expect(() => despesaRepo.excluir(despesa.id)).not.toThrow()
    })

    it('marcarPaga em ocorrência Débito desconta do Caixa; Dinheiro é ignorado', () => {
      ativarCaixa()
      const debito = despesaRepo.criarUnicaForaCartao({
        descricao: 'Farmácia',
        categoriaId,
        formaPagamento: 'Debito',
        valorCentavos: 8_000,
        dataCompra: '2026-12-10',
        jaPago: false
      })
      const dinheiro = despesaRepo.criarUnicaForaCartao({
        descricao: 'Café',
        categoriaId,
        formaPagamento: 'Dinheiro',
        valorCentavos: 1_500,
        dataCompra: '2026-12-10',
        jaPago: false
      })

      parcelaRepo.marcarPaga(debito.parcela.id, '2026-12-12')
      parcelaRepo.marcarPaga(dinheiro.parcela.id, '2026-12-12')

      expect(saldoHoje()).toBe(SALDO_INICIAL - 8_000)
      expect(listarMovimentacoes(db)).toHaveLength(1)
      expect(listarMovimentacoes(db)[0]?.parcela_id).toBe(debito.parcela.id)

      parcelaRepo.desmarcarPaga(dinheiro.parcela.id)
      expect(saldoHoje()).toBe(SALDO_INICIAL - 8_000)
    })

    it('com Caixa inativo, jaPago e marcarPaga/desmarcarPaga funcionam como no-op no Caixa', () => {
      const { parcela } = despesaRepo.criarUnicaForaCartao({
        descricao: 'Pix sem caixa',
        categoriaId,
        formaPagamento: 'Pix',
        valorCentavos: 4_000,
        dataCompra: '2026-12-10',
        jaPago: true
      })
      expect(parcela.status).toBe('Paga')
      parcelaRepo.desmarcarPaga(parcela.id)
      parcelaRepo.marcarPaga(parcela.id, '2026-12-12')

      expect(contarMovimentacoes(db)).toBe(0)
    })
  })

  // ── R9 — Importação CSV isolada ────────────────────────────────────────────

  describe('R9 — Importação CSV não altera o Caixa', () => {
    it('com Caixa ativo, importar recebimentos já recebidos e gastos Pix/Débito mantém saldo intacto', () => {
      ativarCaixa(SALDO_INICIAL, '2026-12-01')

      const linhas: LinhaImportacao[] = [
        {
          tipo: 'recebimentoAvulso',
          nome: 'Freela importado já pago',
          valorCentavos: 45_000,
          dataEsperada: '2026-12-05',
          dataRecebida: '2026-12-05'
        },
        {
          tipo: 'gastoForaCartao',
          descricao: 'Mercado Pix importado',
          categoriaNome: 'Mercado',
          formaPagamento: 'Pix',
          valorCentavos: 12_000,
          data: '2026-12-06'
        },
        {
          tipo: 'gastoForaCartao',
          descricao: 'Farmácia Débito importada',
          categoriaNome: 'Mercado',
          formaPagamento: 'Debito',
          valorCentavos: 8_000,
          data: '2026-12-07'
        },
        {
          tipo: 'gastoForaCartao',
          descricao: 'Feira Dinheiro importada',
          categoriaNome: 'Mercado',
          formaPagamento: 'Dinheiro',
          valorCentavos: 3_000,
          data: '2026-12-08'
        }
      ]

      const res = importarLinhas(db, linhas)

      expect(res.inseridos).toBe(4)
      expect(contarMovimentacoes(db)).toBe(0)

      // Gastos importados nascem Pendentes (jaPago: false)
      const parcelas = db.prepare('SELECT status FROM parcela').all() as { status: string }[]
      expect(parcelas).toHaveLength(3)
      expect(parcelas.every((p) => p.status === 'Pendente')).toBe(true)

      const resumo = caixaRepo.obterResumo(HOJE)
      expect(resumo.ativo).toBe(true)
      if (resumo.ativo) {
        expect(resumo.saldoHojeCentavos).toBe(SALDO_INICIAL)
        expect(resumo.saldoAposAgendadosCentavos).toBe(SALDO_INICIAL)
      }
    })
  })
})
