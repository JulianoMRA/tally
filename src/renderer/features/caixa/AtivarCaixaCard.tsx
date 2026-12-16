import { useState } from 'react'
import { hojeIsoLocal } from '@shared/datas-locais'
import { Button, Card, Field, Input } from '../../components/ui'
import { formatarDataIso } from '../../lib/formatar-data'
import { mensagemErro } from '../../lib/mensagem-erro'
import { parseCentavosComSinal } from './valor-com-sinal'
import styles from './caixa.module.css'

type Props = {
  /** Data de início informativa (YYYY-MM-DD); padrão hoje local. */
  hoje?: string
  onAtivar: (input: { saldoInicialCentavos: number; dataInicio: string }) => Promise<void>
}

/**
 * Estado inicial do Caixa antes da ativação (R11, RF-CAI-01, decisão B).
 *
 * O usuário informa quanto tem na conta hoje (aceitando zero e negativo);
 * eventos pagos ou recebidos antes da ativação ficam de fora da soma.
 */
export function AtivarCaixaCard({ hoje, onAtivar }: Props) {
  const dataInicio = hoje ?? hojeIsoLocal()
  const [saldoReais, setSaldoReais] = useState('')
  const [loading, setLoading] = useState(false)
  const [erroSubmit, setErroSubmit] = useState<string | null>(null)

  const saldoCentavos = parseCentavosComSinal(saldoReais)
  const erroCampo =
    saldoReais.trim().length > 0 && saldoCentavos === null ? 'Valor inválido.' : undefined
  const podeAtivar = saldoCentavos !== null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (saldoCentavos === null) return

    setErroSubmit(null)
    setLoading(true)
    try {
      await onAtivar({ saldoInicialCentavos: saldoCentavos, dataInicio })
    } catch (err) {
      setErroSubmit(mensagemErro(err, 'Erro ao ativar o Caixa.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card padding="md" className={styles.ativarCard}>
      <h2 className={styles.ativarTitulo}>Acompanhe o saldo real em conta</h2>
      <p className={styles.ativarTexto}>
        O Caixa registra o saldo disponível da sua conta bancária a partir de hoje, somando entradas
        recebidas e descontando faturas e pagamentos em Pix ou Débito. O histórico anterior à
        ativação não é alterado e não entra na soma.
      </p>

      <form className={styles.ativarForm} onSubmit={handleSubmit}>
        <Field
          label="Saldo atual da conta (R$)"
          hint="Aceita 0,00 e valores negativos (use o sinal -)."
          error={erroCampo}
          required
        >
          <Input
            type="text"
            inputMode="decimal"
            value={saldoReais}
            onChange={(e) => setSaldoReais(e.target.value)}
            placeholder="0,00"
            error={Boolean(erroCampo)}
            autoFocus
          />
        </Field>

        <div className={styles.ativarMeta}>
          <span className={styles.ativarMetaRotulo}>Data de início</span>
          <span className={`${styles.ativarMetaValor} tnum`}>
            Hoje, {formatarDataIso(dataInicio)}
          </span>
        </div>

        {erroSubmit && <p className={styles.erroAcao}>{erroSubmit}</p>}

        <div className={styles.ativarAcoes}>
          <Button type="submit" variant="primary" disabled={loading || !podeAtivar}>
            {loading ? 'Ativando…' : 'Ativar Caixa'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
