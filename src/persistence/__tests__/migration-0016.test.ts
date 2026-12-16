import { describe, it, expect, beforeEach } from 'vitest'
import type { Database } from '../database'
import { openInMemoryDatabase } from '../database'
import { loadBundledMigrations, runMigrations } from '../migrations/runner'

/**
 * Migration 0016 — tabelas `caixa_config` e `movimentacao_caixa` (RN-11).
 *
 * Aditiva: cria as duas tabelas e os cinco índices sem tocar em nada existente.
 * Os testes validam cada CHECK, cada índice parcial UNIQUE, o ON DELETE RESTRICT
 * das quatro FKs e a preservação dos dados prévios no upgrade.
 */
describe('0016_caixa', () => {
  let db: Database

  beforeEach(() => {
    db = openInMemoryDatabase()
  })

  function aplicarAte0015(): void {
    runMigrations(
      db,
      loadBundledMigrations().filter((m) => m.version < '0016')
    )
  }

  function seedEntidadesPai(): {
    faturaId: number
    pagamentoParcialId: number
    parcelaId: number
    recebimentoId: number
  } {
    const cartaoId = Number(
      db
        .prepare(
          "INSERT INTO cartao (nome, dia_fechamento, dia_vencimento, cor) VALUES ('Inter', 5, 12, '#f70')"
        )
        .run().lastInsertRowid
    )
    const categoriaId = Number(
      db.prepare("INSERT INTO categoria (nome, cor) VALUES ('Mercado', '#0a0')").run()
        .lastInsertRowid
    )
    const faturaId = Number(
      db
        .prepare(
          `INSERT INTO fatura (cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
           VALUES (?, '2026-12', '2026-12-05', '2026-12-12', 'Aberta')`
        )
        .run(cartaoId).lastInsertRowid
    )
    const pagamentoParcialId = Number(
      db
        .prepare(
          `INSERT INTO pagamento_parcial (fatura_id, valor_centavos, data_pagamento)
           VALUES (?, 15000, '2026-12-03')`
        )
        .run(faturaId).lastInsertRowid
    )
    const despesaId = Number(
      db
        .prepare(
          `INSERT INTO despesa (descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
           VALUES ('Mercado', ?, 'Unica', 'Pix', NULL, 8000, 1, '2026-12-04')`
        )
        .run(categoriaId).lastInsertRowid
    )
    const parcelaId = Number(
      db
        .prepare(
          `INSERT INTO parcela (despesa_id, fatura_id, numero, total, valor_centavos, data_referencia, status, data_pagamento)
           VALUES (?, NULL, 1, 1, 8000, '2026-12-04', 'Paga', '2026-12-04')`
        )
        .run(despesaId).lastInsertRowid
    )
    const recebimentoId = Number(
      db
        .prepare(
          `INSERT INTO recebimento (renda_id, descricao, valor_centavos, data_esperada, data_recebida, status)
           VALUES (NULL, 'Freela', 50000, '2026-12-05', '2026-12-05', 'Recebido')`
        )
        .run().lastInsertRowid
    )
    return { faturaId, pagamentoParcialId, parcelaId, recebimentoId }
  }

  it('cria caixa_config e movimentacao_caixa com as colunas esperadas', () => {
    runMigrations(db)

    const colsConfig = (
      db.prepare('PRAGMA table_info(caixa_config)').all() as { name: string }[]
    ).map((c) => c.name)
    expect(colsConfig).toEqual([
      'id',
      'saldo_inicial_centavos',
      'data_inicio',
      'created_at',
      'updated_at'
    ])

    const colsMov = (
      db.prepare('PRAGMA table_info(movimentacao_caixa)').all() as { name: string }[]
    ).map((c) => c.name)
    expect(colsMov).toEqual([
      'id',
      'direcao',
      'origem',
      'valor_centavos',
      'data_movimentacao',
      'descricao',
      'recebimento_id',
      'fatura_id',
      'pagamento_parcial_id',
      'parcela_id',
      'created_at',
      'updated_at'
    ])
  })

  it('cria os cinco índices em movimentacao_caixa', () => {
    runMigrations(db)

    const indices = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'movimentacao_caixa'"
        )
        .all() as { name: string }[]
    ).map((i) => i.name)

    expect(indices).toEqual(
      expect.arrayContaining([
        'idx_mov_caixa_data',
        'idx_mov_caixa_recebimento',
        'idx_mov_caixa_fatura',
        'idx_mov_caixa_pag_parcial',
        'idx_mov_caixa_parcela'
      ])
    )
  })

  describe('constraints de caixa_config', () => {
    it('aceita saldo inicial negativo, zero e positivo em id = 1', () => {
      runMigrations(db)

      db.prepare(
        "INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (1, -50000, '2026-12-16')"
      ).run()
      const row = db.prepare('SELECT * FROM caixa_config WHERE id = 1').get() as Record<
        string,
        unknown
      >
      expect(row).toMatchObject({
        id: 1,
        saldo_inicial_centavos: -50000,
        data_inicio: '2026-12-16'
      })
      expect(row.created_at).toBeTruthy()
      expect(row.updated_at).toBeTruthy()
    })

    it('recusa segunda linha ou id diferente de 1', () => {
      runMigrations(db)
      db.prepare(
        "INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (1, 0, '2026-12-16')"
      ).run()

      expect(() =>
        db
          .prepare(
            "INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (2, 100, '2026-12-16')"
          )
          .run()
      ).toThrow(/CHECK/i)

      expect(() =>
        db
          .prepare(
            "INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (1, 100, '2026-12-16')"
          )
          .run()
      ).toThrow(/UNIQUE|PRIMARY KEY/i)
    })

    it.each([
      ['formato brasileiro', '16/12/2026'],
      ['sem o dia', '2026-12'],
      ['vazia', ''],
      ['com hora', '2026-12-16T00:00:00']
    ])('recusa data_inicio %s', (_caso, dataInicio) => {
      runMigrations(db)

      expect(() =>
        db
          .prepare(
            'INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (1, 0, ?)'
          )
          .run(dataInicio)
      ).toThrow(/CHECK/i)
    })
  })

  describe('constraints de movimentacao_caixa', () => {
    it.each([
      ['zero', 0],
      ['negativo', -100]
    ])('recusa valor_centavos %s', (_caso, valor) => {
      runMigrations(db)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
             VALUES ('Entrada', 'Manual', ?, '2026-12-16', 'Depósito')`
          )
          .run(valor)
      ).toThrow(/CHECK/i)
    })

    it.each([
      ['formato brasileiro', '16/12/2026'],
      ['sem dia', '2026-12'],
      ['vazia', ''],
      ['sem zero à esquerda', '2026-1-5'],
      ['com hora', '2026-12-16T12:00:00']
    ])('recusa data_movimentacao %s', (_caso, dataMov) => {
      runMigrations(db)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
             VALUES ('Entrada', 'Manual', 1000, ?, 'Depósito')`
          )
          .run(dataMov)
      ).toThrow(/CHECK/i)
    })

    it('recusa Manual sem descrição (nula, vazia ou só espaços) e aceita Ajuste sem descrição', () => {
      runMigrations(db)

      for (const desc of [null, '', '   ']) {
        expect(() =>
          db
            .prepare(
              `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
               VALUES ('Saida', 'Manual', 5000, '2026-12-16', ?)`
            )
            .run(desc)
        ).toThrow(/CHECK/i)
      }

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
             VALUES ('Entrada', 'Ajuste', 100, '2026-12-16', NULL)`
          )
          .run()
      ).not.toThrow()
    })

    it('recusa direcao ou origem desconhecidas', () => {
      runMigrations(db)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
             VALUES ('Transferencia', 'Manual', 1000, '2026-12-16', 'Teste')`
          )
          .run()
      ).toThrow(/CHECK/i)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
             VALUES ('Entrada', 'Investimento', 1000, '2026-12-16', 'Teste')`
          )
          .run()
      ).toThrow(/CHECK/i)
    })

    it('recusa direcao incompatível com a origem automática', () => {
      runMigrations(db)
      const pais = seedEntidadesPai()

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, recebimento_id)
             VALUES ('Saida', 'Recebimento', 50000, '2026-12-05', ?)`
          )
          .run(pais.recebimentoId)
      ).toThrow(/CHECK/i)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, fatura_id)
             VALUES ('Entrada', 'Fatura', 20000, '2026-12-12', ?)`
          )
          .run(pais.faturaId)
      ).toThrow(/CHECK/i)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, pagamento_parcial_id)
             VALUES ('Entrada', 'PagamentoParcial', 15000, '2026-12-03', ?)`
          )
          .run(pais.pagamentoParcialId)
      ).toThrow(/CHECK/i)

      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, parcela_id)
             VALUES ('Entrada', 'Despesa', 8000, '2026-12-04', ?)`
          )
          .run(pais.parcelaId)
      ).toThrow(/CHECK/i)
    })

    it('recusa combinações inválidas de FKs para cada origem', () => {
      runMigrations(db)
      const pais = seedEntidadesPai()

      // Manual com FK preenchida
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao, fatura_id)
             VALUES ('Saida', 'Manual', 1000, '2026-12-16', 'Manual com FK', ?)`
          )
          .run(pais.faturaId)
      ).toThrow(/CHECK/i)

      // Recebimento sem recebimento_id
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao)
             VALUES ('Entrada', 'Recebimento', 50000, '2026-12-05')`
          )
          .run()
      ).toThrow(/CHECK/i)

      // Recebimento com duas FKs
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, recebimento_id, fatura_id)
             VALUES ('Entrada', 'Recebimento', 50000, '2026-12-05', ?, ?)`
          )
          .run(pais.recebimentoId, pais.faturaId)
      ).toThrow(/CHECK/i)

      // Fatura sem fatura_id
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao)
             VALUES ('Saida', 'Fatura', 10000, '2026-12-12')`
          )
          .run()
      ).toThrow(/CHECK/i)

      // PagamentoParcial sem pagamento_parcial_id
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao)
             VALUES ('Saida', 'PagamentoParcial', 15000, '2026-12-03')`
          )
          .run()
      ).toThrow(/CHECK/i)

      // Despesa sem parcela_id
      expect(() =>
        db
          .prepare(
            `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao)
             VALUES ('Saida', 'Despesa', 8000, '2026-12-04')`
          )
          .run()
      ).toThrow(/CHECK/i)
    })

    it('impede duplicidade por origem via índices parciais UNIQUE', () => {
      runMigrations(db)
      const pais = seedEntidadesPai()

      const insRec = db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, recebimento_id)
         VALUES ('Entrada', 'Recebimento', 50000, '2026-12-05', ?)`
      )
      insRec.run(pais.recebimentoId)
      expect(() => insRec.run(pais.recebimentoId)).toThrow(/UNIQUE/i)

      const insFat = db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, fatura_id)
         VALUES ('Saida', 'Fatura', 20000, '2026-12-12', ?)`
      )
      insFat.run(pais.faturaId)
      expect(() => insFat.run(pais.faturaId)).toThrow(/UNIQUE/i)

      const insPp = db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, pagamento_parcial_id)
         VALUES ('Saida', 'PagamentoParcial', 15000, '2026-12-03', ?)`
      )
      insPp.run(pais.pagamentoParcialId)
      expect(() => insPp.run(pais.pagamentoParcialId)).toThrow(/UNIQUE/i)

      const insParc = db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, parcela_id)
         VALUES ('Saida', 'Despesa', 8000, '2026-12-04', ?)`
      )
      insParc.run(pais.parcelaId)
      expect(() => insParc.run(pais.parcelaId)).toThrow(/UNIQUE/i)
    })

    it('ON DELETE RESTRICT bloqueia apagar qualquer pai ainda referenciado no Caixa', () => {
      runMigrations(db)
      const pais = seedEntidadesPai()

      db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, recebimento_id)
         VALUES ('Entrada', 'Recebimento', 50000, '2026-12-05', ?)`
      ).run(pais.recebimentoId)
      db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, fatura_id)
         VALUES ('Saida', 'Fatura', 20000, '2026-12-12', ?)`
      ).run(pais.faturaId)
      db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, pagamento_parcial_id)
         VALUES ('Saida', 'PagamentoParcial', 15000, '2026-12-03', ?)`
      ).run(pais.pagamentoParcialId)
      db.prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, parcela_id)
         VALUES ('Saida', 'Despesa', 8000, '2026-12-04', ?)`
      ).run(pais.parcelaId)

      expect(() =>
        db.prepare('DELETE FROM recebimento WHERE id = ?').run(pais.recebimentoId)
      ).toThrow(/FOREIGN KEY/i)
      expect(() => db.prepare('DELETE FROM fatura WHERE id = ?').run(pais.faturaId)).toThrow(
        /FOREIGN KEY/i
      )
      expect(() =>
        db.prepare('DELETE FROM pagamento_parcial WHERE id = ?').run(pais.pagamentoParcialId)
      ).toThrow(/FOREIGN KEY/i)
      expect(() => db.prepare('DELETE FROM parcela WHERE id = ?').run(pais.parcelaId)).toThrow(
        /FOREIGN KEY/i
      )
    })
  })

  it('preserva dados prévios no upgrade a partir da 0015 e não ativa o Caixa automaticamente', () => {
    aplicarAte0015()
    const pais = seedEntidadesPai()

    const resultado = runMigrations(db)

    expect(resultado.applied).toEqual(['0016_caixa'])
    expect(db.prepare('SELECT COUNT(*) AS n FROM caixa_config').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM movimentacao_caixa').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT id FROM fatura WHERE id = ?').get(pais.faturaId)).toEqual({
      id: pais.faturaId
    })
    expect(db.prepare('SELECT id FROM recebimento WHERE id = ?').get(pais.recebimentoId)).toEqual({
      id: pais.recebimentoId
    })
  })

  it('é idempotente e mantém foreign_keys ligadas', () => {
    runMigrations(db)
    const segunda = runMigrations(db)

    expect(segunda.applied).toEqual([])
    expect(segunda.skipped).toContain('0016_caixa')

    const [{ foreign_keys: ligadas }] = db.prepare('PRAGMA foreign_keys').all() as {
      foreign_keys: number
    }[]
    expect(ligadas).toBe(1)
  })
})
