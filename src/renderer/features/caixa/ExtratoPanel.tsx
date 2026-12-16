import { useMemo, useState } from 'react'
import { podeExcluirMovimentacaoCaixa } from '@domain/services/caixa'
import type {
  DestinoMovimentacaoCaixa,
  ExtratoCaixaDetalhado,
  MovimentacaoCaixaDetalhada
} from '@shared/ipc/caixa'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Panel,
  RowActions,
  SegmentedControl,
  SeletorMes,
  Table,
  type OpcaoSegmentada
} from '../../components/ui'
import { formatBRL } from '../../lib/format-brl'
import { formatarDataIso, formatarMesReferencia } from '../../lib/formatar-data'
import styles from './caixa.module.css'

export type FiltroExtrato = 'todas' | 'entradas' | 'saidas' | 'ajustes'

type Props = {
  mesReferencia: string
  onMesChange: (mes: string) => void
  extrato: ExtratoCaixaDetalhado | null
  onVerOrigem: (destino: DestinoMovimentacaoCaixa) => void
  onExcluirManual: (movimentacaoId: number) => Promise<void>
}

type BadgeOrigem = {
  variant: 'income' | 'expense' | 'archived' | 'closed'
  label: string
}

function badgeDaOrigem(mov: MovimentacaoCaixaDetalhada): BadgeOrigem {
  switch (mov.origem) {
    case 'Recebimento':
      return { variant: 'income', label: 'Recebimento' }
    case 'Fatura':
      return { variant: 'expense', label: 'Fatura' }
    case 'PagamentoParcial':
      return { variant: 'expense', label: 'Parcial' }
    case 'Despesa':
      return {
        variant: 'expense',
        label: mov.formaPagamento === 'Debito' ? 'Débito' : 'Pix'
      }
    case 'Manual':
      return { variant: 'archived', label: 'Manual' }
    case 'Ajuste':
      return { variant: 'closed', label: 'Ajuste' }
  }
}

/**
 * Extrato mensal com saldo corrido linha a linha (R13, RF-CAI-03, decisões J e K).
 *
 * - Manuais (`Manual` e `Ajuste`) só oferecem exclusão no menu overflow com
 *   confirmação explícita.
 * - Automáticas (`Recebimento`, `Fatura`, `PagamentoParcial`, `Despesa`)
 *   oferecem o atalho "Ver origem" e nunca oferecem exclusão aqui.
 * - No mês de ativação, exibe a linha informativa fixa "Saldo inicial".
 */
export function ExtratoPanel({
  mesReferencia,
  onMesChange,
  extrato,
  onVerOrigem,
  onExcluirManual
}: Props) {
  const [filtro, setFiltro] = useState<FiltroExtrato>('todas')
  const [excluindo, setExcluindo] = useState<MovimentacaoCaixaDetalhada | null>(null)

  const contagens = useMemo(() => {
    const linhas = extrato?.linhas ?? []
    let todas = 0
    let entradas = 0
    let saidas = 0
    let ajustes = 0
    for (const linha of linhas) {
      if (linha.kind !== 'movimentacao') continue
      todas += 1
      if (linha.movimentacao.direcao === 'Entrada') entradas += 1
      if (linha.movimentacao.direcao === 'Saida') saidas += 1
      if (linha.movimentacao.origem === 'Ajuste') ajustes += 1
    }
    return { todas, entradas, saidas, ajustes }
  }, [extrato])

  const opcoesFiltro: readonly OpcaoSegmentada<FiltroExtrato>[] = useMemo(
    () => [
      { valor: 'todas', rotulo: `Todas ${contagens.todas}` },
      { valor: 'entradas', rotulo: `Entradas ${contagens.entradas}` },
      { valor: 'saidas', rotulo: `Saídas ${contagens.saidas}` },
      { valor: 'ajustes', rotulo: `Ajustes ${contagens.ajustes}` }
    ],
    [contagens]
  )

  const linhasVisiveis = useMemo(() => {
    const linhas = extrato?.linhas ?? []
    if (filtro === 'todas') return linhas
    return linhas.filter((linha) => {
      if (linha.kind !== 'movimentacao') return false
      if (filtro === 'entradas') return linha.movimentacao.direcao === 'Entrada'
      if (filtro === 'saidas') return linha.movimentacao.direcao === 'Saida'
      return linha.movimentacao.origem === 'Ajuste'
    })
  }, [extrato, filtro])

  const mesTemLinhas = (extrato?.linhas.length ?? 0) > 0

  async function confirmarExclusao() {
    if (!excluindo) return
    try {
      await onExcluirManual(excluindo.id)
    } finally {
      setExcluindo(null)
    }
  }

  return (
    <>
      <Panel
        title="Extrato"
        actions={<SeletorMes valor={mesReferencia} onChange={onMesChange} label="Mês" />}
        flush
      >
        <div className={styles.extratoFiltros}>
          <SegmentedControl
            opcoes={opcoesFiltro}
            valor={filtro}
            onChange={setFiltro}
            label="Filtrar movimentações do extrato"
          />
        </div>

        {extrato && (
          <dl className={styles.resumoMes} aria-label="Resumo do mês">
            <div className={styles.resumoItem}>
              <dt className={styles.resumoRotulo}>Saldo anterior</dt>
              <dd
                className={`${styles.resumoValor} ${
                  extrato.saldoAnteriorCentavos < 0 ? styles.valorNegativo : ''
                } tnum`}
              >
                {formatBRL(extrato.saldoAnteriorCentavos)}
              </dd>
            </div>
            <div className={styles.resumoItem}>
              <dt className={styles.resumoRotulo}>Entradas</dt>
              <dd
                className={`${styles.resumoValor} ${
                  extrato.totalEntradasCentavos > 0 ? styles.valorEntrada : ''
                } tnum`}
              >
                {extrato.totalEntradasCentavos > 0
                  ? `+${formatBRL(extrato.totalEntradasCentavos)}`
                  : formatBRL(0)}
              </dd>
            </div>
            <div className={styles.resumoItem}>
              <dt className={styles.resumoRotulo}>Saídas</dt>
              <dd
                className={`${styles.resumoValor} ${
                  extrato.totalSaidasCentavos > 0 ? styles.valorSaida : ''
                } tnum`}
              >
                {extrato.totalSaidasCentavos > 0
                  ? `-${formatBRL(extrato.totalSaidasCentavos)}`
                  : formatBRL(0)}
              </dd>
            </div>
            <div className={styles.resumoItem}>
              <dt className={styles.resumoRotulo}>Saldo ao fim do mês</dt>
              <dd
                className={`${styles.resumoValor} ${styles.resumoValorDestaque} ${
                  extrato.saldoFinalCentavos < 0 ? styles.valorNegativo : ''
                } tnum`}
              >
                {formatBRL(extrato.saldoFinalCentavos)}
              </dd>
            </div>
          </dl>
        )}

        {!mesTemLinhas ? (
          <EmptyState
            title={`Nenhuma movimentação em ${formatarMesReferencia(mesReferencia)}.`}
            description="Entradas recebidas, faturas pagas, despesas em Pix ou Débito e movimentações manuais deste mês aparecem aqui."
            compacto
          />
        ) : linhasVisiveis.length === 0 ? (
          <EmptyState
            title="Nenhuma movimentação para este filtro."
            action={
              <Button variant="secondary" size="sm" onClick={() => setFiltro('todas')}>
                Limpar filtro
              </Button>
            }
            compacto
          />
        ) : (
          <Table densidade="compacta">
            <thead>
              <tr>
                <th scope="col" className={styles.colData}>
                  Data
                </th>
                <th scope="col" className={styles.colDescricao}>
                  Descrição
                </th>
                <th scope="col" className={styles.colOrigem}>
                  Origem
                </th>
                <th scope="col" className={styles.colValor}>
                  Valor
                </th>
                <th scope="col" className={styles.colSaldo}>
                  Saldo
                </th>
                <th scope="col" className={styles.colAcoes}>
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {linhasVisiveis.map((linha) => {
                if (linha.kind === 'saldo-inicial') {
                  return (
                    <tr
                      key={`saldo-inicial-${linha.dataMovimentacao}`}
                      className={styles.linhaMarco}
                    >
                      <td className={`${styles.colData} tnum`}>
                        {formatarDataIso(linha.dataMovimentacao)}
                      </td>
                      <td className={styles.colDescricao}>
                        <span className={styles.descricaoLinha}>
                          <strong>Saldo inicial</strong>
                          <span className={styles.marcoNota}>Marco de ativação</span>
                        </span>
                      </td>
                      <td className={styles.colOrigem}>
                        <Badge variant="archived" label="Início" />
                      </td>
                      <td
                        className={`${styles.colValor} ${
                          linha.valorCentavos < 0 ? styles.valorNegativo : ''
                        } tnum`}
                      >
                        {formatBRL(linha.valorCentavos)}
                      </td>
                      <td
                        className={`${styles.colSaldo} ${
                          linha.saldoAposCentavos < 0 ? styles.valorNegativo : ''
                        } tnum`}
                      >
                        {formatBRL(linha.saldoAposCentavos)}
                      </td>
                      <td className={styles.colAcoes} />
                    </tr>
                  )
                }

                const { movimentacao: mov, saldoAposCentavos } = linha
                const badge = badgeDaOrigem(mov)
                const ehManual = podeExcluirMovimentacaoCaixa(mov.origem).ok
                const sinal = mov.direcao === 'Entrada' ? '+' : '-'
                const classeValor =
                  mov.direcao === 'Entrada' ? styles.valorEntrada : styles.valorSaida

                return (
                  <tr key={mov.id}>
                    <td className={`${styles.colData} tnum`}>
                      {formatarDataIso(mov.dataMovimentacao)}
                    </td>
                    <td className={styles.colDescricao}>
                      <span className={styles.descricaoLinha}>
                        <span>{mov.descricaoResolvida}</span>
                        {mov.agendada && <Badge variant="pending" label="Agendado" />}
                      </span>
                    </td>
                    <td className={styles.colOrigem}>
                      <Badge variant={badge.variant} label={badge.label} />
                    </td>
                    <td className={`${styles.colValor} ${classeValor} tnum`}>
                      {sinal}
                      {formatBRL(mov.valorCentavos)}
                    </td>
                    <td
                      className={`${styles.colSaldo} ${
                        saldoAposCentavos < 0 ? styles.valorNegativo : ''
                      } tnum`}
                    >
                      {formatBRL(saldoAposCentavos)}
                    </td>
                    <td className={styles.colAcoes}>
                      {ehManual ? (
                        <RowActions
                          acoes={[
                            {
                              label: 'Excluir',
                              destrutiva: true,
                              onClick: () => setExcluindo(mov)
                            }
                          ]}
                          visiveis={1}
                          contexto={mov.descricaoResolvida}
                        />
                      ) : mov.destino ? (
                        <RowActions
                          acoes={[
                            {
                              label: 'Ver origem',
                              onClick: () => onVerOrigem(mov.destino!)
                            }
                          ]}
                          visiveis={1}
                          contexto={mov.descricaoResolvida}
                        />
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Panel>

      {excluindo && (
        <ConfirmDialog
          title="Excluir movimentação?"
          body={
            <>
              <strong>{excluindo.descricaoResolvida}</strong> (
              {excluindo.direcao === 'Entrada' ? '+' : '-'}
              {formatBRL(excluindo.valorCentavos)}, em {formatarDataIso(excluindo.dataMovimentacao)}
              ) será removida do extrato e o saldo do Caixa será recalculado.
            </>
          }
          confirmText="Excluir"
          confirmVariant="danger"
          onConfirm={() => {
            void confirmarExclusao()
          }}
          onCancel={() => setExcluindo(null)}
        />
      )}
    </>
  )
}
