import type { Database } from '../database'
import type {
  CaixaConfig,
  DirecaoMovimentacaoCaixa,
  MovimentacaoCaixa
} from '../../domain/entities/caixa'
import type { FormaPagamento } from '../../domain/entities/despesa'
import {
  calcularConciliacao,
  calcularProjecaoCaixaDoMes,
  calcularSaldoCaixa,
  montarExtratoDoMes,
  podeExcluirMovimentacaoCaixa,
  type MovimentacaoParaSaldo
} from '../../domain/services/caixa'
import { calcularRestanteDaFatura } from '../../domain/services/pagamento-parcial'
import type {
  DestinoMovimentacaoCaixa,
  ExtratoCaixaDetalhado,
  MovimentacaoCaixaDetalhada,
  ResumoCaixa
} from '../../shared/ipc/caixa'
import { SQL_FATURA_VISIVEL } from './fatura-repository'
import {
  mapCaixaConfig,
  mapMovimentacaoCaixa,
  type CaixaConfigRow,
  type MovimentacaoCaixaRow
} from './row-mappers'
import type { Repository } from './types'

export type AtivarCaixaRepoInput = {
  saldoInicialCentavos: number
  dataInicio: string
}

export type RegistrarManualRepoInput = {
  direcao: DirecaoMovimentacaoCaixa
  valorCentavos: number
  dataMovimentacao: string
  descricao: string
}

export type ConciliarCaixaRepoInput = {
  saldoBancoCentavos: number
  dataMovimentacao: string
  observacao?: string | null
}

export type SincronizarRecebimentoCaixaInput = {
  recebimentoId: number
  valorCentavos: number
  dataMovimentacao: string
}

export type RegistrarFaturaCaixaInput = {
  faturaId: number
  valorCentavos: number
  dataMovimentacao: string
}

export type RegistrarPagamentoParcialCaixaInput = {
  pagamentoParcialId: number
  valorCentavos: number
  dataMovimentacao: string
}

export type RegistrarParcelaCaixaInput = {
  parcelaId: number
  valorCentavos: number
  dataMovimentacao: string
}

type MovimentacaoSaldoRow = {
  direcao: DirecaoMovimentacaoCaixa
  valor_centavos: number
  data_movimentacao: string
}

type MovimentacaoExtratoRow = MovimentacaoCaixaRow & {
  rec_nome: string | null
  rec_data_esperada: string | null
  fat_cartao_id: number | null
  fat_mes_referencia: string | null
  fat_cartao_nome: string | null
  pp_fatura_id: number | null
  pp_cartao_id: number | null
  pp_mes_referencia: string | null
  pp_cartao_nome: string | null
  desp_descricao: string | null
  desp_forma_pagamento: FormaPagamento | null
  parc_data_referencia: string | null
}

function enriquecerMovimentacao(
  row: MovimentacaoExtratoRow,
  hoje: string
): MovimentacaoCaixaDetalhada {
  const base = mapMovimentacaoCaixa(row)
  let descricaoResolvida: string
  let formaPagamento: FormaPagamento | null = null
  let cartaoNome: string | null = null
  let faturaMesReferencia: string | null = null
  let destino: DestinoMovimentacaoCaixa | null = null

  switch (base.origem) {
    case 'Manual':
      descricaoResolvida = base.descricao ?? 'Movimentação manual'
      break
    case 'Ajuste':
      descricaoResolvida = base.descricao ?? 'Conciliação de saldo'
      break
    case 'Recebimento':
      descricaoResolvida = row.rec_nome ?? base.descricao ?? 'Recebimento'
      if (row.rec_data_esperada) {
        destino = { tela: 'rendas', mesReferencia: row.rec_data_esperada.slice(0, 7) }
      }
      break
    case 'Fatura':
      cartaoNome = row.fat_cartao_nome
      faturaMesReferencia = row.fat_mes_referencia
      descricaoResolvida =
        cartaoNome && faturaMesReferencia
          ? `Fatura ${cartaoNome} (${faturaMesReferencia})`
          : (base.descricao ?? 'Pagamento de fatura')
      if (row.fat_cartao_id !== null && base.faturaId !== null) {
        destino = { tela: 'faturas', cartaoId: row.fat_cartao_id, faturaId: base.faturaId }
      }
      break
    case 'PagamentoParcial':
      cartaoNome = row.pp_cartao_nome
      faturaMesReferencia = row.pp_mes_referencia
      descricaoResolvida =
        cartaoNome && faturaMesReferencia
          ? `Pagamento parcial · ${cartaoNome} (${faturaMesReferencia})`
          : (base.descricao ?? 'Pagamento parcial de fatura')
      if (row.pp_cartao_id !== null && row.pp_fatura_id !== null) {
        destino = { tela: 'faturas', cartaoId: row.pp_cartao_id, faturaId: row.pp_fatura_id }
      }
      break
    case 'Despesa':
      descricaoResolvida = row.desp_descricao ?? base.descricao ?? 'Despesa'
      formaPagamento = row.desp_forma_pagamento
      if (row.parc_data_referencia) {
        destino = { tela: 'saidas', mesReferencia: row.parc_data_referencia.slice(0, 7) }
      }
      break
  }

  return {
    ...base,
    descricaoResolvida,
    formaPagamento,
    cartaoNome,
    faturaMesReferencia,
    agendada: base.dataMovimentacao > hoje,
    destino
  }
}

export class CaixaRepository implements Repository {
  constructor(public readonly db: Database) {}

  private buscarMovimentacaoOuFalhar(id: number): MovimentacaoCaixa {
    const row = this.db.prepare('SELECT * FROM movimentacao_caixa WHERE id = ?').get(id) as
      | MovimentacaoCaixaRow
      | undefined
    if (!row) throw new Error(`Movimentação de caixa #${id} não encontrada`)
    return mapMovimentacaoCaixa(row)
  }

  private exigirConfig(): CaixaConfig {
    const config = this.obterConfig()
    if (!config) {
      throw new Error('O Caixa ainda não foi ativado.')
    }
    return config
  }

  private lerMovimentacoesParaSaldo(): MovimentacaoParaSaldo[] {
    const rows = this.db
      .prepare('SELECT direcao, valor_centavos, data_movimentacao FROM movimentacao_caixa')
      .all() as MovimentacaoSaldoRow[]
    return rows.map((r) => ({
      direcao: r.direcao,
      valorCentavos: Number(r.valor_centavos),
      dataMovimentacao: r.data_movimentacao
    }))
  }

  obterConfig(): CaixaConfig | null {
    const row = this.db.prepare('SELECT * FROM caixa_config WHERE id = 1').get() as
      | CaixaConfigRow
      | undefined
    return row ? mapCaixaConfig(row) : null
  }

  ativar(input: AtivarCaixaRepoInput): CaixaConfig {
    if (!Number.isInteger(input.saldoInicialCentavos)) {
      throw new Error(
        `saldoInicialCentavos deve ser inteiro em centavos. Recebido: ${input.saldoInicialCentavos}.`
      )
    }
    if (this.obterConfig()) {
      throw new Error('O Caixa já está ativado.')
    }

    this.db
      .prepare(
        'INSERT INTO caixa_config (id, saldo_inicial_centavos, data_inicio) VALUES (1, ?, ?)'
      )
      .run(input.saldoInicialCentavos, input.dataInicio)

    return this.exigirConfig()
  }

  obterResumo(hoje: string): ResumoCaixa {
    const config = this.obterConfig()
    if (!config) return { ativo: false }

    const movs = this.lerMovimentacoesParaSaldo()
    const saldo = calcularSaldoCaixa(config.saldoInicialCentavos, movs, hoje)

    const mesAtual = hoje.slice(0, 7)

    let agendadoNoMesCentavos = 0
    let qtdAgendadasNoMes = 0
    for (const m of movs) {
      if (m.dataMovimentacao > hoje && m.dataMovimentacao.slice(0, 7) === mesAtual) {
        agendadoNoMesCentavos += m.direcao === 'Entrada' ? m.valorCentavos : -m.valorCentavos
        qtdAgendadasNoMes += 1
      }
    }

    const recRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(valor_centavos), 0) AS total, COUNT(*) AS qtd
           FROM recebimento
          WHERE status = 'Esperado'
            AND substr(data_esperada, 1, 7) = ?`
      )
      .get(mesAtual) as { total: number; qtd: number }

    // Faturas visíveis não pagas que vencem no mês corrente entram pelo
    // restante (RN-10). Subconsultas separadas evitam produto cartesiano entre
    // `parcela` e `pagamento_parcial`.
    const faturaRows = this.db
      .prepare(
        `SELECT f.id,
                COALESCE(
                  (SELECT SUM(p.valor_centavos) FROM parcela p WHERE p.fatura_id = f.id), 0
                ) AS total_centavos,
                COALESCE(
                  (SELECT SUM(pp.valor_centavos) FROM pagamento_parcial pp WHERE pp.fatura_id = f.id), 0
                ) AS pago_parcial_centavos
           FROM fatura f
          INNER JOIN cartao c ON c.id = f.cartao_id
          WHERE f.status != 'Paga'
            AND substr(f.data_vencimento, 1, 7) = ?
            AND ${SQL_FATURA_VISIVEL}`
      )
      .all(mesAtual) as { id: number; total_centavos: number; pago_parcial_centavos: number }[]

    let faturasPendentesCentavos = 0
    let qtdFaturasPendentes = 0
    for (const f of faturaRows) {
      const { restanteCentavos } = calcularRestanteDaFatura(
        Number(f.total_centavos),
        Number(f.pago_parcial_centavos)
      )
      if (restanteCentavos > 0) {
        faturasPendentesCentavos += restanteCentavos
        qtdFaturasPendentes += 1
      }
    }

    const saidasRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(p.valor_centavos), 0) AS total, COUNT(*) AS qtd
           FROM parcela p
          INNER JOIN despesa d ON d.id = p.despesa_id
          WHERE p.fatura_id IS NULL
            AND p.status = 'Pendente'
            AND d.forma_pagamento IN ('Pix', 'Debito')
            AND substr(p.data_referencia, 1, 7) = ?`
      )
      .get(mesAtual) as { total: number; qtd: number }

    const recebimentosEsperadosCentavos = Number(recRow.total)
    const qtdRecebimentosEsperados = Number(recRow.qtd)
    const saidasForaCartaoPendentesCentavos = Number(saidasRow.total)
    const qtdSaidasPendentes = Number(saidasRow.qtd)

    const projecao = calcularProjecaoCaixaDoMes({
      saldoHojeCentavos: saldo.saldoHojeCentavos,
      agendadoNoMesCentavos,
      recebimentosEsperadosCentavos,
      faturasPendentesCentavos,
      saidasForaCartaoPendentesCentavos
    })

    return {
      ativo: true,
      config,
      saldoHojeCentavos: saldo.saldoHojeCentavos,
      agendadoLiquidoCentavos: saldo.agendadoLiquidoCentavos,
      saldoAposAgendadosCentavos: saldo.saldoAposAgendadosCentavos,
      qtdAgendadas: saldo.qtdAgendadas,
      projecaoMes: {
        mesReferencia: mesAtual,
        agendadoNoMesCentavos,
        qtdAgendadasNoMes,
        recebimentosEsperadosCentavos,
        qtdRecebimentosEsperados,
        faturasPendentesCentavos,
        qtdFaturasPendentes,
        saidasForaCartaoPendentesCentavos,
        qtdSaidasPendentes,
        ...projecao
      }
    }
  }

  listarExtratoDoMes(mesReferencia: string, hoje: string): ExtratoCaixaDetalhado | null {
    const config = this.obterConfig()
    if (!config) return null

    const primeiroDiaDoMes = `${mesReferencia}-01`
    const anteriorRow = this.db
      .prepare(
        `SELECT COALESCE(
                  SUM(CASE WHEN direcao = 'Entrada' THEN valor_centavos ELSE -valor_centavos END),
                  0
                ) AS saldo
           FROM movimentacao_caixa
          WHERE data_movimentacao < ?`
      )
      .get(primeiroDiaDoMes) as { saldo: number }

    const mesInicio = config.dataInicio.slice(0, 7)
    const saldoAnteriorAntesDoMesCentavos =
      Number(anteriorRow.saldo) + (mesInicio < mesReferencia ? config.saldoInicialCentavos : 0)

    const rows = this.db
      .prepare(
        `SELECT m.*,
                COALESCE(rd.nome, r.descricao) AS rec_nome,
                r.data_esperada                AS rec_data_esperada,
                f.cartao_id                    AS fat_cartao_id,
                f.mes_referencia               AS fat_mes_referencia,
                cf.nome                        AS fat_cartao_nome,
                pp.fatura_id                   AS pp_fatura_id,
                fp.cartao_id                   AS pp_cartao_id,
                fp.mes_referencia              AS pp_mes_referencia,
                cp.nome                        AS pp_cartao_nome,
                d.descricao                    AS desp_descricao,
                d.forma_pagamento              AS desp_forma_pagamento,
                p.data_referencia              AS parc_data_referencia
           FROM movimentacao_caixa m
           LEFT JOIN recebimento r        ON r.id = m.recebimento_id
           LEFT JOIN renda rd             ON rd.id = r.renda_id
           LEFT JOIN fatura f             ON f.id = m.fatura_id
           LEFT JOIN cartao cf            ON cf.id = f.cartao_id
           LEFT JOIN pagamento_parcial pp ON pp.id = m.pagamento_parcial_id
           LEFT JOIN fatura fp            ON fp.id = pp.fatura_id
           LEFT JOIN cartao cp            ON cp.id = fp.cartao_id
           LEFT JOIN parcela p            ON p.id = m.parcela_id
           LEFT JOIN despesa d            ON d.id = p.despesa_id
          WHERE substr(m.data_movimentacao, 1, 7) = ?
          ORDER BY m.data_movimentacao ASC, m.id ASC`
      )
      .all(mesReferencia) as MovimentacaoExtratoRow[]

    const movimentacoes = rows.map((row) => enriquecerMovimentacao(row, hoje))

    return montarExtratoDoMes({
      saldoInicialCentavos: config.saldoInicialCentavos,
      dataInicio: config.dataInicio,
      mesAlvo: mesReferencia,
      saldoAnteriorAntesDoMesCentavos,
      movimentacoes
    })
  }

  registrarManual(input: RegistrarManualRepoInput): MovimentacaoCaixa {
    this.exigirConfig()
    const descricao = input.descricao.trim()
    if (descricao.length === 0) {
      throw new Error('Descrição é obrigatória para movimentação manual.')
    }
    if (!Number.isInteger(input.valorCentavos) || input.valorCentavos < 1) {
      throw new Error(`valorCentavos deve ser inteiro > 0, recebido: ${input.valorCentavos}`)
    }

    const info = this.db
      .prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
         VALUES (?, 'Manual', ?, ?, ?)`
      )
      .run(input.direcao, input.valorCentavos, input.dataMovimentacao, descricao)

    return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
  }

  conciliar(input: ConciliarCaixaRepoInput): MovimentacaoCaixa {
    return this.db.transaction(() => {
      const config = this.exigirConfig()
      const movs = this.lerMovimentacoesParaSaldo()
      const { saldoHojeCentavos } = calcularSaldoCaixa(
        config.saldoInicialCentavos,
        movs,
        input.dataMovimentacao
      )

      const resultado = calcularConciliacao(saldoHojeCentavos, input.saldoBancoCentavos)
      if (!resultado.ok) {
        throw new Error(resultado.erro)
      }

      const observacao = input.observacao?.trim()
      const descricao = observacao && observacao.length > 0 ? observacao : null

      const info = this.db
        .prepare(
          `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, descricao)
           VALUES (?, 'Ajuste', ?, ?, ?)`
        )
        .run(resultado.direcao, resultado.valorCentavos, input.dataMovimentacao, descricao)

      return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
    })()
  }

  excluirManual(id: number): void {
    const mov = this.buscarMovimentacaoOuFalhar(id)
    const permitido = podeExcluirMovimentacaoCaixa(mov.origem)
    if (!permitido.ok) {
      throw new Error(permitido.erro)
    }
    this.db.prepare('DELETE FROM movimentacao_caixa WHERE id = ?').run(id)
  }

  // ── Métodos internos de sincronização (chamados dentro das transações da F2) ──
  // Todos viram no-op seguro quando `caixa_config` ainda não existe.

  sincronizarRecebimento(input: SincronizarRecebimentoCaixaInput): MovimentacaoCaixa | null {
    if (!this.obterConfig()) return null

    const existente = this.db
      .prepare('SELECT id FROM movimentacao_caixa WHERE recebimento_id = ?')
      .get(input.recebimentoId) as { id: number } | undefined

    if (existente) {
      this.db
        .prepare(
          `UPDATE movimentacao_caixa
              SET valor_centavos = ?, data_movimentacao = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?`
        )
        .run(input.valorCentavos, input.dataMovimentacao, existente.id)
      return this.buscarMovimentacaoOuFalhar(existente.id)
    }

    const info = this.db
      .prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, recebimento_id)
         VALUES ('Entrada', 'Recebimento', ?, ?, ?)`
      )
      .run(input.valorCentavos, input.dataMovimentacao, input.recebimentoId)

    return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
  }

  removerPorRecebimento(recebimentoId: number): boolean {
    const info = this.db
      .prepare('DELETE FROM movimentacao_caixa WHERE recebimento_id = ?')
      .run(recebimentoId)
    return info.changes > 0
  }

  registrarFatura(input: RegistrarFaturaCaixaInput): MovimentacaoCaixa | null {
    if (!this.obterConfig()) return null
    if (input.valorCentavos === 0) return null

    const info = this.db
      .prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, fatura_id)
         VALUES ('Saida', 'Fatura', ?, ?, ?)`
      )
      .run(input.valorCentavos, input.dataMovimentacao, input.faturaId)

    return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
  }

  removerPorFatura(faturaId: number): boolean {
    const info = this.db.prepare('DELETE FROM movimentacao_caixa WHERE fatura_id = ?').run(faturaId)
    return info.changes > 0
  }

  registrarPagamentoParcial(input: RegistrarPagamentoParcialCaixaInput): MovimentacaoCaixa | null {
    if (!this.obterConfig()) return null

    const info = this.db
      .prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, pagamento_parcial_id)
         VALUES ('Saida', 'PagamentoParcial', ?, ?, ?)`
      )
      .run(input.valorCentavos, input.dataMovimentacao, input.pagamentoParcialId)

    return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
  }

  removerPorPagamentoParcial(pagamentoParcialId: number): boolean {
    const info = this.db
      .prepare('DELETE FROM movimentacao_caixa WHERE pagamento_parcial_id = ?')
      .run(pagamentoParcialId)
    return info.changes > 0
  }

  registrarParcela(input: RegistrarParcelaCaixaInput): MovimentacaoCaixa | null {
    if (!this.obterConfig()) return null

    const info = this.db
      .prepare(
        `INSERT INTO movimentacao_caixa (direcao, origem, valor_centavos, data_movimentacao, parcela_id)
         VALUES ('Saida', 'Despesa', ?, ?, ?)`
      )
      .run(input.valorCentavos, input.dataMovimentacao, input.parcelaId)

    return this.buscarMovimentacaoOuFalhar(Number(info.lastInsertRowid))
  }

  removerPorParcela(parcelaId: number): boolean {
    const info = this.db
      .prepare('DELETE FROM movimentacao_caixa WHERE parcela_id = ?')
      .run(parcelaId)
    return info.changes > 0
  }
}
