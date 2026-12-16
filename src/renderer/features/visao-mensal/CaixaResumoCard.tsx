import { useNavigate } from 'react-router-dom'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import { Button } from '../../components/ui'
import { formatBRL } from '../../lib/format-brl'
import styles from './visao-mensal.module.css'

type ResumoAtivo = Extract<ResumoCaixa, { ativo: true }>

type Props = {
  resumo: ResumoAtivo
  /** A nota de previsão do fim do mês só faz sentido quando o mês exibido é o corrente. */
  ehMesCorrente: boolean
}

/**
 * Indicador compacto do Caixa na aba Mês da Visão mensal (R15, RF-VIS-02).
 *
 * Vive separado do `SaldoHero` de propósito: o Caixa mede o saldo acumulado em
 * conta (RN-11) e nunca altera a sobra mensal (RN-08) nem as fatias do hero.
 * Quando o Caixa não está ativo, este componente nem é renderizado.
 */
export function CaixaResumoCard({ resumo, ehMesCorrente }: Props) {
  const navigate = useNavigate()
  const saldoNegativo = resumo.saldoHojeCentavos < 0
  const previstoCentavos = resumo.projecaoMes.saldoPrevistoFimDoMesCentavos
  const previstoNegativo = previstoCentavos < 0

  return (
    <section className={styles.caixaResumo} aria-labelledby="caixaResumoLabel">
      <div className={styles.caixaResumoPrincipal}>
        <h2 id="caixaResumoLabel" className={styles.caixaResumoRotulo}>
          Em caixa hoje
        </h2>
        <strong
          className={`${styles.caixaResumoValor} ${
            saldoNegativo ? styles.caixaResumoValorNegativo : ''
          } tnum`}
          data-caixa-resumo-saldo=""
          data-negativo={saldoNegativo ? 'true' : undefined}
        >
          {formatBRL(resumo.saldoHojeCentavos)}
        </strong>
      </div>

      {ehMesCorrente && (
        <p className={styles.caixaResumoNota}>
          Previsto no fim do mês:{' '}
          <strong
            className={`${styles.caixaResumoNotaValor} ${
              previstoNegativo ? styles.caixaResumoValorNegativo : ''
            } tnum`}
            data-caixa-resumo-previsto=""
            data-negativo={previstoNegativo ? 'true' : undefined}
          >
            {formatBRL(previstoCentavos)}
          </strong>
        </p>
      )}

      <div className={styles.caixaResumoAcao}>
        {/* Botão (e não link) para manter consistência com o design system e
            evitar colisão com os links da sidebar. */}
        <Button variant="secondary" size="sm" onClick={() => navigate('/caixa')}>
          Ver extrato
        </Button>
      </div>
    </section>
  )
}
