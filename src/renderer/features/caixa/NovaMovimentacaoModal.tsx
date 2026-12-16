import { useState } from 'react'
import type { DirecaoMovimentacaoCaixa } from '@domain/entities/caixa'
import { hojeIsoLocal } from '@shared/datas-locais'
import { MAX_DESCRICAO_MOVIMENTACAO_CAIXA } from '@shared/ipc/caixa'
import { dataIsoSchema } from '@shared/ipc/date-schema'
import {
  Button,
  Field,
  Input,
  Modal,
  SegmentedControl,
  type OpcaoSegmentada
} from '../../components/ui'
import { ehValorValido, parseCentavos } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/mensagem-erro'
import styles from './caixa.module.css'

const DIRECOES: readonly OpcaoSegmentada<DirecaoMovimentacaoCaixa>[] = [
  { valor: 'Saida', rotulo: 'Saída' },
  { valor: 'Entrada', rotulo: 'Entrada' }
]

type Props = {
  /** Data de referência local (YYYY-MM-DD); padrão hoje local. */
  hoje?: string
  onConfirmar: (input: {
    direcao: DirecaoMovimentacaoCaixa
    descricao: string
    valorCentavos: number
    dataMovimentacao: string
  }) => Promise<void>
  onCancelar: () => void
}

function motivoDoValor(texto: string): string | null {
  if (texto === '') return null
  if (!ehValorValido(texto)) return 'Valor inválido.'
  if (parseCentavos(texto) <= 0) return 'Valor deve ser maior que zero.'
  return null
}

/**
 * Modal de movimentação manual neutra no Caixa (R14, RF-CAI-04, decisão E).
 *
 * Cobre saques, depósitos em espécie e reservas/investimentos sem contaminar
 * despesas por categoria nem rendas. Aceita data futura, entrando como
 * agendada quando `data > hoje`.
 */
export function NovaMovimentacaoModal({ hoje, onConfirmar, onCancelar }: Props) {
  const dataHoje = hoje ?? hojeIsoLocal()
  const [direcao, setDirecao] = useState<DirecaoMovimentacaoCaixa>('Saida')
  const [descricao, setDescricao] = useState('')
  const [valorReais, setValorReais] = useState('')
  const [dataMovimentacao, setDataMovimentacao] = useState(dataHoje)
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const descricaoValida = descricao.trim().length > 0
  const erroValor = motivoDoValor(valorReais)
  const valorValido = valorReais !== '' && erroValor === null
  const dataValida = dataIsoSchema.safeParse(dataMovimentacao).success
  const ehFutura = dataValida && dataMovimentacao > dataHoje
  const podeRegistrar = descricaoValida && valorValido && dataValida

  async function handleConfirmar() {
    if (!podeRegistrar) return
    setErro(null)
    setLoading(true)
    try {
      await onConfirmar({
        direcao,
        descricao: descricao.trim(),
        valorCentavos: parseCentavos(valorReais),
        dataMovimentacao
      })
    } catch (e) {
      setErro(mensagemErro(e, 'Erro ao registrar a movimentação.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      titulo="Nova movimentação"
      descricao="Registre uma entrada ou saída neutra direto no Caixa — não entra em despesas nem rendas."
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
            disabled={loading || !podeRegistrar}
          >
            {loading ? 'Registrando…' : 'Registrar movimentação'}
          </Button>
        </>
      }
    >
      <div className={styles.modalFields}>
        <SegmentedControl
          opcoes={DIRECOES}
          valor={direcao}
          onChange={setDirecao}
          label="Tipo de movimentação"
        />

        <Field label="Descrição" required>
          <Input
            type="text"
            value={descricao}
            maxLength={MAX_DESCRICAO_MOVIMENTACAO_CAIXA}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: Saque, reserva para investimento, depósito"
            autoFocus
          />
        </Field>

        <Field label="Valor (R$)" error={erroValor ?? undefined} required>
          <Input
            type="text"
            inputMode="decimal"
            value={valorReais}
            onChange={(e) => setValorReais(e.target.value)}
            placeholder="0,00"
            error={erroValor !== null}
          />
        </Field>

        <Field
          label="Data"
          error={dataValida ? undefined : 'Data inválida.'}
          hint={
            ehFutura
              ? 'Data futura: entra como agendada e só afeta o Saldo hoje quando a data chegar.'
              : undefined
          }
          required
        >
          <Input
            type="date"
            value={dataMovimentacao}
            onChange={(e) => setDataMovimentacao(e.target.value)}
            error={!dataValida}
          />
        </Field>
      </div>

      {erro && <p className={styles.erroAcao}>{erro}</p>}
    </Modal>
  )
}
