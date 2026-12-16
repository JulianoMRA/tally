import { useState } from 'react'
import { hojeIsoLocal } from '@shared/datas-locais'
import { Button, Field, Input, Modal } from '../../components/ui'
import { useMovimentarCaixa } from '../../hooks/use-caixa-ativo'
import styles from './rendas.module.css'

type Props = {
  descricao: string
  valorReais: string
  /** Data de ativação do Caixa (YYYY-MM-DD); ausente/nulo quando o Caixa está inativo. */
  caixaDataInicio?: string | null
  onConfirmar: (dataRecebida: string, movimentarCaixa?: boolean) => Promise<void>
  onCancelar: () => void
}

export function MarcarRecebidoModal({
  descricao,
  valorReais,
  caixaDataInicio,
  onConfirmar,
  onCancelar
}: Props) {
  const [data, setData] = useState(hojeIsoLocal)
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const caixa = useMovimentarCaixa(caixaDataInicio, data)

  async function handleConfirmar() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      setErro('Data inválida.')
      return
    }
    setErro(null)
    setLoading(true)
    try {
      if (caixa.ativo) {
        await onConfirmar(data, caixa.movimentarCaixa)
      } else {
        await onConfirmar(data)
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao marcar como recebido.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      titulo="Marcar recebimento"
      descricao={
        <>
          <strong>{descricao}</strong> — {valorReais}
        </>
      }
      onFechar={onCancelar}
      rodape={
        <>
          <Button variant="ghost" size="sm" onClick={onCancelar} disabled={loading}>
            Cancelar
          </Button>
          <Button variant="primary" size="sm" onClick={handleConfirmar} disabled={loading}>
            {loading ? 'Confirmando…' : 'Marcar recebido'}
          </Button>
        </>
      }
    >
      <Field label="Data de recebimento">
        <Input type="date" value={data} onChange={(e) => setData(e.target.value)} autoFocus />
      </Field>

      {caixa.ativo && (
        <div className={styles.caixaOpcao}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={caixa.movimentarCaixa}
              onChange={(e) => caixa.setMovimentarCaixa(e.target.checked)}
            />
            Movimentar o caixa
          </label>
          {caixa.notaAnterior && <p className={styles.caixaNota}>{caixa.notaAnterior}</p>}
        </div>
      )}

      {erro && <p className={styles.erro}>{erro}</p>}
    </Modal>
  )
}
