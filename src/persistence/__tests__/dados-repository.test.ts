import { describe, it, expect } from 'vitest'
import { openInMemoryDatabase, type Database } from '../database'
import { runMigrations } from '../migrations/runner'
import { DadosRepository } from '../repositories/dados-repository'
import { exportPayloadSchema } from '../../shared/ipc/dados'

function novoBanco(): Database {
  const db = openInMemoryDatabase()
  runMigrations(db)
  return db
}

function seedBasico(db: Database): void {
  db.exec(
    `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (1, 'Inter', 5, 12, '#ff7a00')`
  )
  db.exec(`INSERT INTO categoria (id, nome, cor) VALUES (1, 'Mercado', '#abcdef')`)
  db.exec(
    `INSERT INTO orcamento (id, categoria_id, mes_referencia, valor_limite_centavos) VALUES (1, 1, NULL, 50000)`
  )
  db.exec(
    `INSERT INTO despesa (id, descricao, categoria_id, tipo, forma_pagamento, cartao_id, valor_centavos, total_parcelas, data_compra)
     VALUES (1, 'Compra', 1, 'Unica', 'Credito', 1, 5000, 1, '2026-06-03')`
  )
  db.exec(
    `INSERT INTO fatura (id, cartao_id, mes_referencia, data_fechamento, data_vencimento, status)
     VALUES (1, 1, '2026-06', '2026-06-05', '2026-06-12', 'Aberta')`
  )
  db.exec(
    `INSERT INTO parcela (id, despesa_id, fatura_id, numero, total, valor_centavos, data_referencia)
     VALUES (1, 1, 1, 1, 1, 5000, '2026-06-03')`
  )
  db.exec(
    `INSERT INTO renda (id, nome, tipo, valor_padrao_centavos, dia_esperado) VALUES (1, 'Bolsa', 'Recorrente', 80000, 5)`
  )
  db.exec(
    `INSERT INTO recebimento (id, renda_id, valor_centavos, data_esperada, status) VALUES (1, 1, 80000, '2026-06-05', 'Esperado')`
  )
}

function contar(db: Database, tabela: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get() as { n: number }
  return row.n
}

describe('DadosRepository', () => {
  it('exporta todas as tabelas com a versao de schema atual', () => {
    const db = novoBanco()
    seedBasico(db)

    const payload = new DadosRepository(db).exportar()

    expect(payload.formatVersion).toBe(1)
    expect(payload.app.schemaVersion).toMatch(/^0016/)
    expect(payload.tables.cartao).toHaveLength(1)
    expect(payload.tables.orcamento).toHaveLength(1)
    expect(payload.tables.parcela).toHaveLength(1)
    expect(payload.tables.recebimento).toHaveLength(1)
    db.close()
  })

  it('faz round-trip: exporta de um banco e importa em outro identico', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    const { totalLinhas } = new DadosRepository(destino).importar(payload)

    expect(totalLinhas).toBe(8)
    expect(contar(destino, 'cartao')).toBe(1)
    expect(contar(destino, 'orcamento')).toBe(1)
    expect(contar(destino, 'despesa')).toBe(1)
    expect(contar(destino, 'parcela')).toBe(1)
    const despesa = destino.prepare('SELECT descricao FROM despesa WHERE id = 1').get() as {
      descricao: string
    }
    expect(despesa.descricao).toBe('Compra')
    origem.close()
    destino.close()
  })

  it('round-trip preserva nota, tags e seus vínculos', () => {
    const origem = novoBanco()
    seedBasico(origem)
    origem.exec(`UPDATE despesa SET nota = 'Reembolsável' WHERE id = 1`)
    origem.exec(`INSERT INTO tag (id, nome) VALUES (1, 'Viagem')`)
    origem.exec(`INSERT INTO despesa_tag (despesa_id, tag_id) VALUES (1, 1)`)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    new DadosRepository(destino).importar(payload)

    expect(destino.prepare('SELECT nota FROM despesa WHERE id = 1').get()).toEqual({
      nota: 'Reembolsável'
    })
    expect(contar(destino, 'tag')).toBe(1)
    expect(contar(destino, 'despesa_tag')).toBe(1)
    origem.close()
    destino.close()
  })

  it('substitui os dados existentes (nao acumula)', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    destino.exec(
      `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (99, 'Antigo', 1, 1, '#000000')`
    )

    new DadosRepository(destino).importar(payload)

    expect(contar(destino, 'cartao')).toBe(1)
    expect(destino.prepare('SELECT nome FROM cartao').get()).toEqual({ nome: 'Inter' })
    origem.close()
    destino.close()
  })

  it('aceita export de versao de schema anterior (backup sobrevive a migrations novas)', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    payload.app.schemaVersion = '0006_backfill_parcelas_pagas'

    const destino = novoBanco()
    const { totalLinhas } = new DadosRepository(destino).importar(payload)

    expect(totalLinhas).toBe(8)
    expect(contar(destino, 'cartao')).toBe(1)
    origem.close()
    destino.close()
  })

  it('rejeita export de versao de schema mais nova que a do app, sem alterar os dados', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    payload.app.schemaVersion = '9999_schema_do_futuro'

    const destino = novoBanco()
    destino.exec(
      `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (99, 'Antigo', 1, 1, '#000000')`
    )

    expect(() => new DadosRepository(destino).importar(payload)).toThrow(/incompativel/)
    expect(contar(destino, 'cartao')).toBe(1)
    expect(destino.prepare('SELECT nome FROM cartao').get()).toEqual({ nome: 'Antigo' })
    origem.close()
    destino.close()
  })

  it('rejeita export com versao de schema malformada', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    payload.app.schemaVersion = 'sem-prefixo-numerico'

    const destino = novoBanco()
    expect(() => new DadosRepository(destino).importar(payload)).toThrow(/incompativel/)
    origem.close()
    destino.close()
  })

  it('e atomico: falha de constraint no meio do import faz rollback completo', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    // Corrompe uma linha de forma a violar o CHECK de forma_pagamento.
    ;(payload.tables.despesa[0] as Record<string, unknown>).forma_pagamento = 'INVALIDO'

    const destino = novoBanco()
    destino.exec(
      `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (99, 'Antigo', 1, 1, '#000000')`
    )

    expect(() => new DadosRepository(destino).importar(payload)).toThrow()
    // Rollback: os dados originais do destino permanecem intactos.
    expect(contar(destino, 'cartao')).toBe(1)
    expect(destino.prepare('SELECT nome FROM cartao').get()).toEqual({ nome: 'Antigo' })
    origem.close()
    destino.close()
  })
  it('converte fonte Avulsa legada do arquivo em descricao do recebimento', () => {
    // Export gerado antes da migration 0011: o schema atual recusa
    // `tipo = 'Avulsa'` e recusa recebimento sem descricao. Sem a conversao,
    // um backup antigo deixaria de ser importavel.
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()

    payload.tables.renda.push({
      id: 900,
      nome: 'Freela legado',
      tipo: 'Avulsa',
      valor_padrao_centavos: 50000,
      dia_esperado: null,
      ativa: 1,
      created_at: '2026-06-01T00:00:00.000Z',
      updated_at: '2026-06-01T00:00:00.000Z'
    })
    payload.tables.recebimento.push({
      id: 900,
      renda_id: 900,
      valor_centavos: 50000,
      data_esperada: '2026-06-10',
      data_recebida: null,
      status: 'Esperado',
      created_at: '2026-06-01T00:00:00.000Z',
      updated_at: '2026-06-01T00:00:00.000Z'
    })

    const destino = novoBanco()
    expect(() => new DadosRepository(destino).importar(payload)).not.toThrow()

    const linha = destino
      .prepare('SELECT renda_id, descricao FROM recebimento WHERE id = 900')
      .get() as { renda_id: number | null; descricao: string | null }
    expect(linha).toEqual({ renda_id: null, descricao: 'Freela legado' })

    const fonte = destino.prepare('SELECT id FROM renda WHERE id = 900').get()
    expect(fonte).toBeUndefined()

    origem.close()
    destino.close()
  })
})

/**
 * RN-10 — a tabela `pagamento_parcial` (migration 0015) no export e no import.
 *
 * Ela referencia `fatura` com ON DELETE RESTRICT, e o import apaga tudo antes
 * de inserir. Fora da ordem certa nas duas listas, importar um backup sobre uma
 * base que já tem pagamento parcial morreria no `DELETE FROM fatura`.
 */
describe('DadosRepository — pagamento parcial', () => {
  function seedComPagamento(db: Database): void {
    seedBasico(db)
    db.exec(
      `INSERT INTO pagamento_parcial (id, fatura_id, valor_centavos, data_pagamento)
       VALUES (1, 1, 2000, '2026-06-04')`
    )
  }

  it('exporta os pagamentos parciais', () => {
    const db = novoBanco()
    seedComPagamento(db)

    const payload = new DadosRepository(db).exportar()

    expect(payload.tables.pagamento_parcial).toHaveLength(1)
    expect(payload.tables.pagamento_parcial[0]).toMatchObject({
      fatura_id: 1,
      valor_centavos: 2000,
      data_pagamento: '2026-06-04'
    })
    db.close()
  })

  it('ida e volta preserva o pagamento e o vínculo com a fatura', () => {
    const origem = novoBanco()
    seedComPagamento(origem)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    const { totalLinhas } = new DadosRepository(destino).importar(payload)

    // As 8 linhas do seed básico mais o pagamento.
    expect(totalLinhas).toBe(9)
    const linha = destino
      .prepare(
        `SELECT pp.valor_centavos, pp.data_pagamento, f.mes_referencia
           FROM pagamento_parcial pp JOIN fatura f ON f.id = pp.fatura_id`
      )
      .get()
    expect(linha).toEqual({
      valor_centavos: 2000,
      data_pagamento: '2026-06-04',
      mes_referencia: '2026-06'
    })
    origem.close()
    destino.close()
  })

  // O caso que a ordem de DELETE existe para resolver.
  it('importa sobre uma base que já tem pagamento parcial, substituindo-o', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    seedComPagamento(destino)

    expect(() => new DadosRepository(destino).importar(payload)).not.toThrow()
    expect(contar(destino, 'pagamento_parcial')).toBe(0)
    expect(contar(destino, 'fatura')).toBe(1)
    origem.close()
    destino.close()
  })

  it('export anterior à tabela, sem a chave, continua importável', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    const tabelasAntigas: Record<string, unknown> = { ...payload.tables }
    delete tabelasAntigas.pagamento_parcial
    payload.app.schemaVersion = '0014_categoria_sem_tipo'

    const destino = novoBanco()
    const antigo = exportPayloadSchema.parse({ ...payload, tables: tabelasAntigas })
    const { totalLinhas } = new DadosRepository(destino).importar(antigo)

    expect(totalLinhas).toBe(8)
    expect(contar(destino, 'pagamento_parcial')).toBe(0)
    origem.close()
    destino.close()
  })

  it('pagamento apontando para fatura inexistente reverte a importação inteira', () => {
    const origem = novoBanco()
    seedComPagamento(origem)
    const payload = new DadosRepository(origem).exportar()
    ;(payload.tables.pagamento_parcial[0] as Record<string, unknown>).fatura_id = 999

    const destino = novoBanco()
    destino.exec(
      `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (99, 'Antigo', 1, 1, '#000000')`
    )

    expect(() => new DadosRepository(destino).importar(payload)).toThrow(/FOREIGN KEY/i)
    expect(destino.prepare('SELECT nome FROM cartao').get()).toEqual({ nome: 'Antigo' })
    expect(contar(destino, 'pagamento_parcial')).toBe(0)
    origem.close()
    destino.close()
  })
})

/**
 * RN-11 — as tabelas `caixa_config` e `movimentacao_caixa` (migration 0016) no
 * export e no import JSON.
 *
 * `movimentacao_caixa` referencia `recebimento`, `fatura`, `pagamento_parcial`
 * e `parcela` com ON DELETE RESTRICT: precisa vir primeiro no DELETE e por
 * último no INSERT.
 */
describe('DadosRepository — Caixa', () => {
  function seedComCaixa(db: Database): void {
    seedBasico(db)
    db.exec(
      `INSERT INTO pagamento_parcial (id, fatura_id, valor_centavos, data_pagamento)
       VALUES (1, 1, 2000, '2026-06-04')`
    )
    db.exec(
      `INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio)
       VALUES (1, -15000, '2026-06-01')`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, descricao)
       VALUES (1, 'Entrada', 'Manual', 50000, '2026-06-02', 'Depósito inicial')`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, descricao)
       VALUES (2, 'Saida', 'Ajuste', 500, '2026-06-03', 'Tarifa')`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, recebimento_id)
       VALUES (3, 'Entrada', 'Recebimento', 80000, '2026-06-05', 1)`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, pagamento_parcial_id)
       VALUES (4, 'Saida', 'PagamentoParcial', 2000, '2026-06-04', 1)`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, fatura_id)
       VALUES (5, 'Saida', 'Fatura', 3000, '2026-06-12', 1)`
    )
    db.exec(
      `INSERT INTO movimentacao_caixa (id, direcao, origem, valor_centavos, data_movimentacao, parcela_id)
       VALUES (6, 'Saida', 'Despesa', 5000, '2026-06-03', 1)`
    )
  }

  it('round-trip preserva caixa_config (inclusive saldo negativo) e movimentações manuais e automáticas', () => {
    const origem = novoBanco()
    seedComCaixa(origem)
    const payload = new DadosRepository(origem).exportar()

    expect(payload.tables.caixa_config).toHaveLength(1)
    expect(payload.tables.movimentacao_caixa).toHaveLength(6)

    const destino = novoBanco()
    const { totalLinhas } = new DadosRepository(destino).importar(payload)

    // 8 básicas + 1 pagamento_parcial + 1 caixa_config + 6 movimentacao_caixa
    expect(totalLinhas).toBe(16)
    expect(
      destino.prepare('SELECT saldo_inicial_centavos, data_inicio FROM caixa_config').get()
    ).toEqual({
      saldo_inicial_centavos: -15000,
      data_inicio: '2026-06-01'
    })
    expect(contar(destino, 'movimentacao_caixa')).toBe(6)
    origem.close()
    destino.close()
  })

  it('export anterior à 0016, sem as chaves do Caixa, continua importável', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()
    const tabelasAntigas: Record<string, unknown> = { ...payload.tables }
    delete tabelasAntigas.caixa_config
    delete tabelasAntigas.movimentacao_caixa
    payload.app.schemaVersion = '0015_pagamento_parcial'

    const destino = novoBanco()
    const antigo = exportPayloadSchema.parse({ ...payload, tables: tabelasAntigas })
    const { totalLinhas } = new DadosRepository(destino).importar(antigo)

    expect(totalLinhas).toBe(8)
    expect(contar(destino, 'caixa_config')).toBe(0)
    expect(contar(destino, 'movimentacao_caixa')).toBe(0)
    origem.close()
    destino.close()
  })

  it('importa sobre uma base que já tem movimentações no Caixa sem quebrar FK RESTRICT', () => {
    const origem = novoBanco()
    seedBasico(origem)
    const payload = new DadosRepository(origem).exportar()

    const destino = novoBanco()
    seedComCaixa(destino)

    expect(() => new DadosRepository(destino).importar(payload)).not.toThrow()
    expect(contar(destino, 'caixa_config')).toBe(0)
    expect(contar(destino, 'movimentacao_caixa')).toBe(0)
    expect(contar(destino, 'fatura')).toBe(1)
    origem.close()
    destino.close()
  })

  it('movimentação apontando para pai inexistente reverte a importação inteira', () => {
    const origem = novoBanco()
    seedComCaixa(origem)
    const payload = new DadosRepository(origem).exportar()
    const movRec = payload.tables.movimentacao_caixa.find((m) => m.origem === 'Recebimento')
    ;(movRec as Record<string, unknown>).recebimento_id = 999

    const destino = novoBanco()
    destino.exec(
      `INSERT INTO cartao (id, nome, dia_fechamento, dia_vencimento, cor) VALUES (99, 'Antigo', 1, 1, '#000000')`
    )

    expect(() => new DadosRepository(destino).importar(payload)).toThrow(/FOREIGN KEY/i)
    expect(destino.prepare('SELECT nome FROM cartao').get()).toEqual({ nome: 'Antigo' })
    expect(contar(destino, 'caixa_config')).toBe(0)
    expect(contar(destino, 'movimentacao_caixa')).toBe(0)
    origem.close()
    destino.close()
  })
})
