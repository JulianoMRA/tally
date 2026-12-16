import { useState } from 'react'
import { calcularConciliacao } from '@domain/services/caixa'
import { MAX_DESCRICAO_MOVIMENTACAO_CAIXA } from '@shared/ipc/caixa'
import { Button, Field, Input, Modal } from '../../components/ui'
import { formatBRL } from '../../lib/format-brl'
import { mensagemErro } from '../../lib/mensagem-erro'
import { parseCentavosComSinal } from './valor-com-sinal'
import styles from './caixa.module.css'

type Props = {
  saldoHojeCentavos: number
  onConfirmar: (input: { saldoBancoCentavos: number; observacao?: string | null }) => Promise<void>
  onCancelar: () => void
}

/**
 * Modal de conciliação de saldo (R14, RF-CAI-05, decisão E).
 *
 * Usa a mesma regra do domínio (`calcularConciliacao`) para prévia ao vivo da
 * diferença entre o saldo hoje no Tally e o saldo real no banco, desabilitando
 * a confirmação quando a diferença é zero.
 */
export function ConciliarSaldoModal({ saldoHojeCentavos, onConfirmar, onCancelar }: Props) {
  const [saldoBancoReais, setSaldoBancoReais] = useState('')
  const [observacao, setObservacao] = useState('')
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const saldoBancoCentavos = parseCentavosComSinal(saldoBancoReais)
  const erroValor =
    saldoBancoReais.trim().length > 0 && saldoBancoCentavos === null ? 'Valor inválido.' : undefined

  const conciliacao =
    saldoBancoCentavos !== null ? calcularConciliacao(saldoHojeCentavos, saldoBancoCentavos) : null

  const podeConfirmar = saldoBancoCentavos !== null && conciliacao?.ok === true

  async function handleConfirmar() {
    if (saldoBancoCentavos === null || !conciliacao?.ok) return
    setErro(null)
    setLoading(true)
    try {
      const obsLimpa = observacao.trim()
      await onConfirmar({
        saldoBancoCentavos,
        observacao: obsLimpa.length > 0 ? obsLimpa : null
      })
    } catch (e) {
      setErro(mensagemErro(e, 'Erro ao conciliar o saldo.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      titulo="Conciliar saldo"
      descricao="Ajuste o Caixa para bater com o saldo disponível hoje no aplicativo do banco."
      onFechar={onCancelar}
      fecharNoOverlay={false}
      rodape={
        <>
          <Button variant="ghost" size="sm" onClick={onCancelar} disabled={loading}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleConfirmar}
            disabled={loading || !podeConfirmar}
          >
            {loading ? 'Conciliando…' : 'Confirmar conciliação'}
          </Button>
        </>
      }
    >
      <div className={styles.modalFields}>
        <div className={styles.saldoTallyBox}>
          <span className={styles.saldoTallyRotulo}>Saldo hoje no Tally</span>
          <strong
            className={`${styles.saldoTallyValor} ${
              saldoHojeCentavos < 0 ? styles.valorNegativo : ''
            } tnum`}
          >
            {formatBRL(saldoHojeCentavos)}
          </strong>
        </div>

        <Field
          label="Saldo atual no banco (R$)"
          hint="Aceita 0,00 e valores negativos (use o sinal -)."
          error={erroValor}
          required
        >
          <Input
            type="text"
            inputMode="decimal"
            value={saldoBancoReais}
            onChange={(e) => setSaldoBancoReais(e.target.value)}
            placeholder="0,00"
            error={Boolean(erroValor)}
            autoFocus
          />
        </Field>

        {conciliacao && (
          <p
            aria-live="polite"
            className={
              !conciliacao.ok
                ? styles.previaConciliado
                : conciliacao.direcao === 'Entrada'
                  ? styles.previaEntrada
                  : styles.previaSaida
            }
          >
            {!conciliacao.ok
              ? conciliacao.erro
              : `Será registrado um ajuste de ${
                  conciliacao.direcao === 'Entrada' ? '+' : '-'
                }${formatBRL(conciliacao.valorCentavos)}`}
          </p>
        )}

        <Field label="Observação (opcional)">
          <Input
            type="text"
            value={observacao}
            maxLength={MAX_DESCRICAO_MOVIMENTACAO_CAIXA}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Ex.: Rendimento da conta, tarifa"
          />
        </Field>
      </div>

      {erro && <p className={styles.erroAcao}>{erro}</p>}
    </Modal>
  )
}
