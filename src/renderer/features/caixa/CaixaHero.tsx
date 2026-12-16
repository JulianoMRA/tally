import type { ResumoCaixa } from '@shared/ipc/caixa'
import { formatBRL } from '../../lib/format-brl'
import { formatarDataIso, formatarMesReferencia } from '../../lib/formatar-data'
import { pluralizar } from '../../lib/pluralizar'
import { formatBRLComSinal } from './valor-com-sinal'
import styles from './caixa.module.css'

type ResumoAtivo = Extract<ResumoCaixa, { ativo: true }>

type Props = {
  resumo: ResumoAtivo
}

/**
 * Hero do Caixa (R12, RF-CAI-02).
 *
 * Espelha a gramática visual do `SaldoHero` e do `SaldoSimuladoHero` (`--forest`
 * / `--on-forest`, valor display `tnum`, negativo em destaque). Representa
 * sempre o estado de **hoje** — não muda ao navegar por outros meses no extrato.
 */
export function CaixaHero({ resumo }: Props) {
  const { projecaoMes } = resumo
  const saldoHojeNegativo = resumo.saldoHojeCentavos < 0
  const previstoNegativo = projecaoMes.saldoPrevistoFimDoMesCentavos < 0

  const textoEntrar =
    projecaoMes.aindaVaiEntrarCentavos > 0
      ? `+${formatBRL(projecaoMes.aindaVaiEntrarCentavos)}`
      : formatBRL(0)
  const textoPagar =
    projecaoMes.aindaFaltaPagarCentavos > 0
      ? `-${formatBRL(projecaoMes.aindaFaltaPagarCentavos)}`
      : formatBRL(0)

  const notaEntrar = `${projecaoMes.qtdRecebimentosEsperados} ${pluralizar(
    'recebimento',
    projecaoMes.qtdRecebimentosEsperados
  )} ${pluralizar('esperado', projecaoMes.qtdRecebimentosEsperados)}`

  const notaPagar = `${projecaoMes.qtdFaturasPendentes} ${pluralizar(
    'fatura',
    projecaoMes.qtdFaturasPendentes
  )} · ${projecaoMes.qtdSaidasPendentes} fora do cartão`

  const notaPrevisto =
    projecaoMes.qtdAgendadasNoMes > 0
      ? `já inclui ${formatBRLComSinal(projecaoMes.agendadoNoMesCentavos)} agendados`
      : `projeção para ${formatarMesReferencia(projecaoMes.mesReferencia)}`

  return (
    <section className={styles.hero} aria-labelledby="caixaHeroLabel">
      <div className={styles.heroTopo}>
        <h2 id="caixaHeroLabel" className={styles.heroLabel}>
          Saldo hoje
        </h2>
        <p className={styles.heroApoio}>
          Desde{' '}
          <strong className={styles.heroApoioValor}>
            {formatarDataIso(resumo.config.dataInicio)}
          </strong>
        </p>
      </div>

      <div className={styles.heroNumeroLinha}>
        <strong
          className={`${styles.heroNumero} ${saldoHojeNegativo ? styles.heroNumeroNegativo : ''}`}
          data-saldo-hoje=""
          data-negativo={saldoHojeNegativo ? 'true' : undefined}
        >
          {formatBRL(resumo.saldoHojeCentavos)}
        </strong>
        <span className={styles.heroNota}>saldo real considerando movimentações até hoje</span>
      </div>

      {resumo.qtdAgendadas > 0 && (
        <div className={styles.heroAgendados} data-agendados="">
          <span>
            Agendado:{' '}
            <strong className={`${styles.heroAgendadosValor} tnum`}>
              {formatBRLComSinal(resumo.agendadoLiquidoCentavos)}
            </strong>{' '}
            ({resumo.qtdAgendadas})
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Após agendados:{' '}
            <strong className={`${styles.heroAgendadosValor} tnum`}>
              {formatBRL(resumo.saldoAposAgendadosCentavos)}
            </strong>
          </span>
        </div>
      )}

      <dl className={styles.heroComposicao}>
        <div className={`${styles.heroFatia} ${styles.bordaEntradas}`}>
          <dt className={styles.heroFatiaRotulo}>Ainda vai entrar</dt>
          <dd className={`${styles.heroFatiaValor} tnum`}>{textoEntrar}</dd>
          <dd className={styles.heroFatiaNota}>{notaEntrar}</dd>
        </div>

        <div className={`${styles.heroFatia} ${styles.bordaSaidas}`}>
          <dt className={styles.heroFatiaRotulo}>Ainda falta pagar</dt>
          <dd className={`${styles.heroFatiaValor} tnum`}>{textoPagar}</dd>
          <dd className={styles.heroFatiaNota}>{notaPagar}</dd>
        </div>

        <div className={`${styles.heroFatia} ${styles.bordaProjecao}`}>
          <dt className={styles.heroFatiaRotulo}>Previsto ao fim do mês</dt>
          <dd
            className={`${styles.heroFatiaValor} ${
              previstoNegativo ? styles.heroFatiaValorNegativo : ''
            } tnum`}
            data-saldo-previsto=""
            data-negativo={previstoNegativo ? 'true' : undefined}
          >
            {formatBRL(projecaoMes.saldoPrevistoFimDoMesCentavos)}
          </dd>
          <dd className={styles.heroFatiaNota}>{notaPrevisto}</dd>
        </div>
      </dl>
    </section>
  )
}
