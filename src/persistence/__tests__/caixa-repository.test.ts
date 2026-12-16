import { describe, it, expect, beforeEach } from 'vitest'
import type { Database } from '../database'
import { openInMemoryDatabase } from '../database'
import { runMigrations } from '../migrations/runner'
import { CaixaRepository } from '../repositories/caixa-repository'

describe('CaixaRepository', () => {
  let db: Database
  let repo: CaixaRepository

  beforeEach(() => {
    db = openInMemoryDatabase()
    runMigrations(db)
    repo = new CaixaRepository(db)
  })

  function seedEntidades() {
    const cartaoId = Number(
      db
        .prepare(
          "INSERT INTO cartao (nome, dia_fechamento, dia_vencimento, cor) VALUES ('Inter', 5, 12, '#f70')"
        )
        .run().lastInsertRowid
    )
    const categoriaId = Number(
      db.prepare("INSERT INTO categoria (nome, cor) VALUES ('Casa', '#09f')").run().lastInsertRowid
    )
    const rendaId = Number(
      db
        .prepare(
          "INSERT INTO renda (nome, tipo, valor_padrao_centavos, dia_esperado) VALUES ('Bolsa PET', 'Recorrente', 70000, 5)"
        )
        .run().lastInsertRowid
    )
    const recebimentoRecId = Number(
      db
        .prepare(
          `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, data_recebida, status)
           VALUES (?, NULL, 70000, '2026-12-05', '2026-12-05', 'Recebido')`
        )
        .run(rendaId).lastInsertRowid
    )
    const recebimentoAvulsoId = Number(
      db
        .prepare(
          `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, data_recebida, status)
           VALUES (NULL, 'Freela site', 30000, '2026-12-10', '2026-12-10', 'Recebido')`
        )
        .run().lastInsertRowid
    )
    const faturaId = Number(
      db
        .prepare(
          `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
           VALUES (?, '2026-12', '2026-12-05', '2026-12-12', 'Fechada')`
        )
        .run(cartaoId).lastInsertRowid
    )
    const pagamentoParcialId = Number(
      db
        .prepare(
          `INSERT INTO pagamento_parcial (fatura_id, valor_centavos, data_pagamento)
           VALUES (?, 20000, '2026-12-08')`
        )
        .run(faturaId).lastInsertRowid
    )
    const despesaPixId = Number(
      db
        .prepare(
          `INSERT INTO despesa (descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
           VALUES ('Aluguel', ?, 'Unica', 'Pix', NULL, 90000, 1, '2026-12-06')`
        )
        .run(categoriaId).lastInsertRowid
    )
    const parcelaPixId = Number(
      db
        .prepare(
          `INSERT INTO parcela (despesa_id, fatura_id, numero, total, valor_centavos, data_referencia, status, data_pagamento)
           VALUES (?, NULL, 1, 1, 90000, '2026-12-06', 'Paga', '2026-12-06')`
        )
        .run(despesaPixId).lastInsertRowid
    )
    return {
      cartaoId,
      categoriaId,
      rendaId,
      recebimentoRecId,
      recebimentoAvulsoId,
      faturaId,
      pagamentoParcialId,
      despesaPixId,
      parcelaPixId
    }
  }

  describe('estado inicial e ativação', () => {
    it('inicia inativo: obterConfig null, obterResumo ativo=false e listarExtratoDoMes null', () => {
      expect(repo.obterConfig()).toBeNull()
      expect(repo.obterResumo('2026-12-16')).toEqual({ ativo: false })
      expect(repo.listarExtratoDoMes('2026-12', '2026-12-16')).toBeNull()
    })

    it('ativa com saldo inicial positivo, zero ou negativo e impede segunda ativação', () => {
      const config = repo.ativar({ saldoInicialCentavos: -12500, dataInicio: '2026-12-16' })

      expect(config).toMatchObject({
        id: 1,
        saldoInicialCentavos: -12500,
        dataInicio: '2026-12-16'
      })
      expect(repo.obterConfig()).toEqual(config)

      expect(() => repo.ativar({ saldoInicialCentavos: 0, dataInicio: '2026-12-17' })).toThrow(
        /já está ativado/i
      )
    })

    it('recusa saldoInicialCentavos não inteiro na ativação', () => {
      expect(() => repo.ativar({ saldoInicialCentavos: 10.5, dataInicio: '2026-12-16' })).toThrow(
        /saldoInicialCentavos/
      )
    })
  })

  describe('obterResumo e projeção do mês', () => {
    it('calcula saldoHoje, agendados e projeção do mês com todos os componentes (sem dupla contagem)', () => {
      repo.ativar({ saldoInicialCentavos: 100000, dataInicio: '2026-12-01' })

      // Movimentação realizada hoje
      repo.registrarManual({
        direcao: 'Entrada',
        valorCentavos: 50000,
        dataMovimentacao: '2026-12-16',
        descricao: 'Depósito em espécie'
      })
      // Agendada em outro mês (entra em agendadoLiquido, NÃO em agendadoNoMes)
      repo.registrarManual({
        direcao: 'Saida',
        valorCentavos: 10000,
        dataMovimentacao: '2027-01-05',
        descricao: 'Reserva janeiro'
      })

      // Cartão ativo: fatura de novembro vencendo em dezembro (fecha 24, vence 01 -> cai na projeção de dez!)
      const cartao1 = Number(
        db
          .prepare(
            "INSERT INTO cartao (nome, dia_fechamento, dia_vencimento, cor) VALUES ('Nubank', 24, 1, '#820ad1')"
          )
          .run().lastInsertRowid
      )
      const catId = Number(
        db.prepare("INSERT INTO categoria (nome, cor) VALUES ('Geral', '#09f')").run()
          .lastInsertRowid
      )
      const faturaComParcial = Number(
        db
          .prepare(
            `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
             VALUES (?, '2026-11', '2026-11-24', '2026-12-20', 'Fechada')`
          )
          .run(cartao1).lastInsertRowid
      )
      const despCred = Number(
        db
          .prepare(
            `INSERT INTO despesa (descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
             VALUES ('Compra', ?, 'Unica', 'Credito', ?, 80000, 1, '2026-11-10')`
          )
          .run(catId, cartao1).lastInsertRowid
      )
      db.prepare(
        `INSERT INTO parcela (despesa_id, fatura_id, numero, total, valor_centavos, data_referencia)
         VALUES (?, ?, 1, 1, 80000, '2026-11-01')`
      ).run(despCred, faturaComParcial)
      // Pagamento parcial de 300 agendado para 18/12 (dentro do mês): restante RN-10 = 50000, agendadoNoMes = -30000.
      const ppId = Number(
        db
          .prepare(
            `INSERT INTO pagamento_parcial (fatura_id, valor_centavos, data_pagamento)
             VALUES (?, 30000, '2026-12-18')`
          )
          .run(faturaComParcial).lastInsertRowid
      )
      repo.registrarPagamentoParcial({
        pagamentoParcialId: ppId,
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-18'
      })

      // Fatura com restante === 0 (total 0) NÃO conta em qtdFaturasPendentes
      db.prepare(
        `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
         VALUES (?, '2026-12', '2026-12-24', '2026-12-28', 'Aberta')`
      ).run(cartao1)

      // Fatura já Paga vencendo no mês NÃO conta
      const faturaPaga = Number(
        db
          .prepare(
            `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status, data_pagamento)
             VALUES (?, '2026-10', '2026-10-24', '2026-12-02', 'Paga', '2026-12-02')`
          )
          .run(cartao1).lastInsertRowid
      )
      const despCredPaga = Number(
        db
          .prepare(
            `INSERT INTO despesa (descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
             VALUES ('Compra paga', ?, 'Unica', 'Credito', ?, 40000, 1, '2026-10-10')`
          )
          .run(catId, cartao1).lastInsertRowid
      )
      db.prepare(
        `INSERT INTO parcela (despesa_id, fatura_id, numero, total, valor_centavos, data_referencia, status, data_pagamento)
         VALUES (?, ?, 1, 1, 40000, '2026-10-01', 'Paga', '2026-12-02')`
      ).run(despCredPaga, faturaPaga)

      // Cartão arquivado com fatura vazia (invisível por SQL_FATURA_VISIVEL)
      const cartaoArq = Number(
        db
          .prepare(
            "INSERT INTO cartao (nome, dia_fechamento, dia_vencimento, cor, ativo) VALUES ('Velho', 5, 12, '#999', 0)"
          )
          .run().lastInsertRowid
      )
      db.prepare(
        `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
         VALUES (?, '2026-12', '2026-12-05', '2026-12-12', 'Fechada')`
      ).run(cartaoArq)

      // Recebimentos: 1 Esperado em dez (40000), 1 Recebido em dez (ignorado), 1 Esperado em jan (ignorado)
      db.prepare(
        `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, status)
         VALUES (NULL, 'Freela pendente', 40000, '2026-12-22', 'Esperado')`
      ).run()
      db.prepare(
        `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, data_recebida, status)
         VALUES (NULL, 'Já caiu', 20000, '2026-12-10', '2026-12-10', 'Recebido')`
      ).run()
      db.prepare(
        `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, status)
         VALUES (NULL, 'Janeiro', 90000, '2027-01-05', 'Esperado')`
      ).run()

      // Saídas fora de cartão: Pix Pendente (15000) e Débito Pendente (5000) contam;
      // Dinheiro Pendente (7000) e Pix Paga (12000) NÃO contam.
      const inserirFora = (
        forma: 'Pix' | 'Debito' | 'Dinheiro',
        valor: number,
        status: 'Pendente' | 'Paga',
        data: string
      ) => {
        const dId = Number(
          db
            .prepare(
              `INSERT INTO despesa (descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
               VALUES (?, ?, 'Unica', ?, NULL, ?, 1, ?)`
            )
            .run(`Gasto ${forma}`, catId, forma, valor, data).lastInsertRowid
        )
        db.prepare(
          `INSERT INTO parcela (despesa_id, fatura_id, numero, total, valor_centavos, data_referencia, status, data_pagamento)
           VALUES (?, NULL, 1, 1, ?, ?, ?, ?)`
        ).run(dId, valor, data, status, status === 'Paga' ? data : null)
      }
      inserirFora('Pix', 15000, 'Pendente', '2026-12-20')
      inserirFora('Debito', 5000, 'Pendente', '2026-12-25')
      inserirFora('Dinheiro', 7000, 'Pendente', '2026-12-26')
      inserirFora('Pix', 12000, 'Paga', '2026-12-05')
      inserirFora('Pix', 99000, 'Pendente', '2027-01-05')

      const resumo = repo.obterResumo('2026-12-16')

      expect(resumo.ativo).toBe(true)
      if (!resumo.ativo) return

      // Saldo hoje = 100000 + 50000 = 150000
      // Agendados totais = -30000 (18/12) - 10000 (05/01) = -40000 (2 movimentações)
      expect(resumo.saldoHojeCentavos).toBe(150000)
      expect(resumo.agendadoLiquidoCentavos).toBe(-40000)
      expect(resumo.saldoAposAgendadosCentavos).toBe(110000)
      expect(resumo.qtdAgendadas).toBe(2)

      // Projeção dez/2026:
      // saldoHoje (150000) + agendadoNoMes (-30000) + recebimentos (40000)
      // - faturasPendentes (50000) - saidasForaCartao (20000) = 90000
      expect(resumo.projecaoMes).toEqual({
        mesReferencia: '2026-12',
        agendadoNoMesCentavos: -30000,
        qtdAgendadasNoMes: 1,
        recebimentosEsperadosCentavos: 40000,
        qtdRecebimentosEsperados: 1,
        faturasPendentesCentavos: 50000,
        qtdFaturasPendentes: 1,
        saidasForaCartaoPendentesCentavos: 20000,
        qtdSaidasPendentes: 2,
        aindaVaiEntrarCentavos: 40000,
        aindaFaltaPagarCentavos: 70000,
        saldoPrevistoFimDoMesCentavos: 90000
      })
    })
  })

  describe('listarExtratoDoMes', () => {
    it('enriquece todas as origens via LEFT JOIN, atualiza nomes renomeados e preserva continuidade entre meses', () => {
      repo.ativar({ saldoInicialCentavos: 100000, dataInicio: '2026-12-01' })
      const e = seedEntidades()

      repo.sincronizarRecebimento({
        recebimentoId: e.recebimentoRecId,
        valorCentavos: 70000,
        dataMovimentacao: '2026-12-05'
      })
      repo.sincronizarRecebimento({
        recebimentoId: e.recebimentoAvulsoId,
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-10'
      })
      repo.registrarParcela({
        parcelaId: e.parcelaPixId,
        valorCentavos: 90000,
        dataMovimentacao: '2026-12-06'
      })
      repo.registrarPagamentoParcial({
        pagamentoParcialId: e.pagamentoParcialId,
        valorCentavos: 20000,
        dataMovimentacao: '2026-12-08'
      })
      repo.registrarFatura({
        faturaId: e.faturaId,
        valorCentavos: 15000,
        dataMovimentacao: '2026-12-12'
      })
      repo.registrarManual({
        direcao: 'Saida',
        valorCentavos: 5000,
        dataMovimentacao: '2026-12-20',
        descricao: 'Saque caixa eletrônico'
      })
      repo.conciliar({
        saldoBancoCentavos: 71000,
        dataMovimentacao: '2026-12-16'
      })

      // Renomeia cartão e fonte de renda: leitura via LEFT JOIN deve refletir imediatamente.
      db.prepare("UPDATE cartao SET nome = 'Banco Inter' WHERE id = ?").run(e.cartaoId)
      db.prepare("UPDATE renda SET nome = 'Bolsa Pesquisa' WHERE id = ?").run(e.rendaId)

      const extratoDez = repo.listarExtratoDoMes('2026-12', '2026-12-16')
      expect(extratoDez).not.toBeNull()
      if (!extratoDez) return

      expect(extratoDez.saldoAnteriorCentavos).toBe(0)
      expect(extratoDez.linhas[0]).toEqual({
        kind: 'saldo-inicial',
        dataMovimentacao: '2026-12-01',
        valorCentavos: 100000,
        saldoAposCentavos: 100000
      })

      const movs = extratoDez.linhas
        .filter((l) => l.kind === 'movimentacao')
        .map((l) => l.movimentacao)

      const recRec = movs.find((m) => m.recebimentoId === e.recebimentoRecId)
      expect(recRec).toMatchObject({
        descricaoResolvida: 'Bolsa Pesquisa',
        destino: { tela: 'rendas', mesReferencia: '2026-12' },
        agendada: false
      })

      const recAvulso = movs.find((m) => m.recebimentoId === e.recebimentoAvulsoId)
      expect(recAvulso).toMatchObject({
        descricaoResolvida: 'Freela site',
        destino: { tela: 'rendas', mesReferencia: '2026-12' }
      })

      const desp = movs.find((m) => m.parcelaId === e.parcelaPixId)
      expect(desp).toMatchObject({
        descricaoResolvida: 'Aluguel',
        formaPagamento: 'Pix',
        destino: { tela: 'saidas', mesReferencia: '2026-12' }
      })

      const pp = movs.find((m) => m.pagamentoParcialId === e.pagamentoParcialId)
      expect(pp).toMatchObject({
        descricaoResolvida: 'Pagamento parcial · Banco Inter (2026-12)',
        cartaoNome: 'Banco Inter',
        faturaMesReferencia: '2026-12',
        destino: { tela: 'faturas', cartaoId: e.cartaoId, faturaId: e.faturaId }
      })

      const fat = movs.find((m) => m.faturaId === e.faturaId)
      expect(fat).toMatchObject({
        descricaoResolvida: 'Fatura Banco Inter (2026-12)',
        cartaoNome: 'Banco Inter',
        faturaMesReferencia: '2026-12',
        destino: { tela: 'faturas', cartaoId: e.cartaoId, faturaId: e.faturaId }
      })

      const ajuste = movs.find((m) => m.origem === 'Ajuste')
      expect(ajuste).toMatchObject({
        descricaoResolvida: 'Conciliação de saldo',
        destino: null,
        agendada: false
      })

      const manualFutura = movs.find((m) => m.origem === 'Manual')
      expect(manualFutura).toMatchObject({
        descricaoResolvida: 'Saque caixa eletrônico',
        destino: null,
        agendada: true
      })

      // Continuidade com mês anterior e mês posterior
      const extratoNov = repo.listarExtratoDoMes('2026-11', '2026-12-16')
      expect(extratoNov).toEqual({
        mesReferencia: '2026-11',
        saldoAnteriorCentavos: 0,
        linhas: [],
        totalEntradasCentavos: 0,
        totalSaidasCentavos: 0,
        saldoFinalCentavos: 0
      })

      const extratoJan = repo.listarExtratoDoMes('2027-01', '2026-12-16')
      expect(extratoJan?.saldoAnteriorCentavos).toBe(extratoDez.saldoFinalCentavos)
      expect(extratoJan?.saldoFinalCentavos).toBe(extratoDez.saldoFinalCentavos)
      expect(extratoJan?.linhas).toEqual([])
    })
  })

  describe('registrarManual, conciliar e excluirManual', () => {
    it('exigem Caixa ativo', () => {
      expect(() =>
        repo.registrarManual({
          direcao: 'Entrada',
          valorCentavos: 1000,
          dataMovimentacao: '2026-12-16',
          descricao: 'Teste'
        })
      ).toThrow(/não foi ativado/i)

      expect(() =>
        repo.conciliar({
          saldoBancoCentavos: 1000,
          dataMovimentacao: '2026-12-16'
        })
      ).toThrow(/não foi ativado/i)
    })

    it('registrarManual valida descrição e valor e faz trim da descrição', () => {
      repo.ativar({ saldoInicialCentavos: 0, dataInicio: '2026-12-16' })

      expect(() =>
        repo.registrarManual({
          direcao: 'Saida',
          valorCentavos: 1000,
          dataMovimentacao: '2026-12-16',
          descricao: '   '
        })
      ).toThrow(/Descrição é obrigatória/)

      expect(() =>
        repo.registrarManual({
          direcao: 'Saida',
          valorCentavos: 0,
          dataMovimentacao: '2026-12-16',
          descricao: 'Saque'
        })
      ).toThrow(/valorCentavos/)

      const mov = repo.registrarManual({
        direcao: 'Saida',
        valorCentavos: 15000,
        dataMovimentacao: '2026-12-16',
        descricao: '  Reserva CDB  '
      })
      expect(mov).toMatchObject({
        direcao: 'Saida',
        origem: 'Manual',
        valorCentavos: 15000,
        descricao: 'Reserva CDB'
      })
    })

    it('conciliar ignora agendados futuros, grava observação e recusa quando já conciliado', () => {
      repo.ativar({ saldoInicialCentavos: 100000, dataInicio: '2026-12-01' })
      // Movimento futuro não afeta saldo hoje usado na conciliação
      repo.registrarManual({
        direcao: 'Saida',
        valorCentavos: 40000,
        dataMovimentacao: '2026-12-25',
        descricao: 'Futuro'
      })

      expect(() =>
        repo.conciliar({ saldoBancoCentavos: 100000, dataMovimentacao: '2026-12-16' })
      ).toThrow('O saldo já está conciliado.')

      const ajustePos = repo.conciliar({
        saldoBancoCentavos: 101250,
        dataMovimentacao: '2026-12-16',
        observacao: '  Rendimento da conta  '
      })
      expect(ajustePos).toMatchObject({
        direcao: 'Entrada',
        origem: 'Ajuste',
        valorCentavos: 1250,
        descricao: 'Rendimento da conta'
      })

      const resumoApos = repo.obterResumo('2026-12-16')
      expect(resumoApos.ativo && resumoApos.saldoHojeCentavos).toBe(101250)

      const ajusteNeg = repo.conciliar({
        saldoBancoCentavos: 99000,
        dataMovimentacao: '2026-12-16',
        observacao: '   '
      })
      expect(ajusteNeg).toMatchObject({
        direcao: 'Saida',
        origem: 'Ajuste',
        valorCentavos: 2250,
        descricao: null
      })
    })

    it('excluirManual remove Manual e Ajuste, e recusa automáticas e inexistentes', () => {
      repo.ativar({ saldoInicialCentavos: 100000, dataInicio: '2026-12-01' })
      const e = seedEntidades()

      const manual = repo.registrarManual({
        direcao: 'Saida',
        valorCentavos: 5000,
        dataMovimentacao: '2026-12-16',
        descricao: 'Saque'
      })
      const ajuste = repo.conciliar({
        saldoBancoCentavos: 96000,
        dataMovimentacao: '2026-12-16'
      })

      repo.excluirManual(manual.id)
      repo.excluirManual(ajuste.id)

      expect(() => repo.excluirManual(9999)).toThrow(/não encontrada/)

      const movRec = repo.sincronizarRecebimento({
        recebimentoId: e.recebimentoRecId,
        valorCentavos: 70000,
        dataMovimentacao: '2026-12-05'
      })!
      const movFat = repo.registrarFatura({
        faturaId: e.faturaId,
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-12'
      })!
      const movPp = repo.registrarPagamentoParcial({
        pagamentoParcialId: e.pagamentoParcialId,
        valorCentavos: 20000,
        dataMovimentacao: '2026-12-08'
      })!
      const movParc = repo.registrarParcela({
        parcelaId: e.parcelaPixId,
        valorCentavos: 90000,
        dataMovimentacao: '2026-12-06'
      })!

      expect(() => repo.excluirManual(movRec.id)).toThrow(/Rendas/)
      expect(() => repo.excluirManual(movFat.id)).toThrow(/Faturas/)
      expect(() => repo.excluirManual(movPp.id)).toThrow(/Faturas/)
      expect(() => repo.excluirManual(movParc.id)).toThrow(/Saídas/)
    })
  })

  describe('métodos internos de sincronização (F2)', () => {
    it('todos são no-op seguro quando o Caixa não está ativo', () => {
      const e = seedEntidades()

      expect(
        repo.sincronizarRecebimento({
          recebimentoId: e.recebimentoRecId,
          valorCentavos: 70000,
          dataMovimentacao: '2026-12-05'
        })
      ).toBeNull()
      expect(repo.removerPorRecebimento(e.recebimentoRecId)).toBe(false)

      expect(
        repo.registrarFatura({
          faturaId: e.faturaId,
          valorCentavos: 30000,
          dataMovimentacao: '2026-12-12'
        })
      ).toBeNull()
      expect(repo.removerPorFatura(e.faturaId)).toBe(false)

      expect(
        repo.registrarPagamentoParcial({
          pagamentoParcialId: e.pagamentoParcialId,
          valorCentavos: 20000,
          dataMovimentacao: '2026-12-08'
        })
      ).toBeNull()
      expect(repo.removerPorPagamentoParcial(e.pagamentoParcialId)).toBe(false)

      expect(
        repo.registrarParcela({
          parcelaId: e.parcelaPixId,
          valorCentavos: 90000,
          dataMovimentacao: '2026-12-06'
        })
      ).toBeNull()
      expect(repo.removerPorParcela(e.parcelaPixId)).toBe(false)

      expect(db.prepare('SELECT COUNT(*) AS n FROM movimentacao_caixa').get()).toEqual({ n: 0 })
    })

    it('sincronizarRecebimento faz upsert e removerPorRecebimento estorna', () => {
      repo.ativar({ saldoInicialCentavos: 0, dataInicio: '2026-12-01' })
      const e = seedEntidades()

      const criado = repo.sincronizarRecebimento({
        recebimentoId: e.recebimentoAvulsoId,
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-10'
      })
      expect(criado).toMatchObject({
        direcao: 'Entrada',
        origem: 'Recebimento',
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-10',
        recebimentoId: e.recebimentoAvulsoId
      })

      const atualizado = repo.sincronizarRecebimento({
        recebimentoId: e.recebimentoAvulsoId,
        valorCentavos: 35000,
        dataMovimentacao: '2026-12-11'
      })
      expect(atualizado?.id).toBe(criado?.id)
      expect(atualizado).toMatchObject({
        valorCentavos: 35000,
        dataMovimentacao: '2026-12-11'
      })

      expect(repo.removerPorRecebimento(e.recebimentoAvulsoId)).toBe(true)
      expect(repo.removerPorRecebimento(e.recebimentoAvulsoId)).toBe(false)
    })

    it('registrarFatura ignora restante zero e removerPorFatura preserva pagamentos parciais', () => {
      repo.ativar({ saldoInicialCentavos: 0, dataInicio: '2026-12-01' })
      const e = seedEntidades()

      expect(
        repo.registrarFatura({
          faturaId: e.faturaId,
          valorCentavos: 0,
          dataMovimentacao: '2026-12-12'
        })
      ).toBeNull()

      const pp = repo.registrarPagamentoParcial({
        pagamentoParcialId: e.pagamentoParcialId,
        valorCentavos: 20000,
        dataMovimentacao: '2026-12-08'
      })
      const fat = repo.registrarFatura({
        faturaId: e.faturaId,
        valorCentavos: 30000,
        dataMovimentacao: '2026-12-12'
      })
      expect(pp).not.toBeNull()
      expect(fat).not.toBeNull()

      expect(repo.removerPorFatura(e.faturaId)).toBe(true)
      // Pagamento parcial da mesma fatura continua intacto no Caixa
      expect(db.prepare('SELECT COUNT(*) AS n FROM movimentacao_caixa').get()).toEqual({ n: 1 })
      expect(repo.removerPorPagamentoParcial(e.pagamentoParcialId)).toBe(true)
      expect(db.prepare('SELECT COUNT(*) AS n FROM movimentacao_caixa').get()).toEqual({ n: 0 })
    })

    it('registrarParcela e removerPorParcela gerenciam saída de despesa fora de cartão', () => {
      repo.ativar({ saldoInicialCentavos: 0, dataInicio: '2026-12-01' })
      const e = seedEntidades()

      const mov = repo.registrarParcela({
        parcelaId: e.parcelaPixId,
        valorCentavos: 90000,
        dataMovimentacao: '2026-12-06'
      })
      expect(mov).toMatchObject({
        direcao: 'Saida',
        origem: 'Despesa',
        valorCentavos: 90000,
        parcelaId: e.parcelaPixId
      })

      expect(repo.removerPorParcela(e.parcelaPixId)).toBe(true)
      expect(repo.removerPorParcela(e.parcelaPixId)).toBe(false)
    })
  })
})
