import { useEffect, useState } from 'react'
import type { Cartao } from '@domain/entities/cartao'
import type { Fatura } from '@domain/entities/fatura'
import {
  calcularReferenciaFaturaDaCompra,
  formatarMesReferencia as formatarRefFatura
} from '@domain/services/calcular-fatura-da-compra'
import { formatarMesReferencia } from '../../lib/formatar-data'
import styles from './despesas.module.css'

type Props = {
  cartoes: Cartao[]
  cartaoId: string | number | undefined
  dataCompra: string | undefined
  /** Rótulo do que vai cair: "Esta compra", "A 1ª parcela", "A mensalidade". */
  sujeito?: string
}

/**
 * Mostra em qual fatura o lançamento vai cair, antes de salvar.
 *
 * Aplica o RN-01 na hora da digitação, considerando também faturas já
 * encerradas do cartão quando o dia de fechamento foi alterado.
 */
export function PreviaDestino({ cartoes, cartaoId, dataCompra, sujeito = 'Esta compra' }: Props) {
  const id = Number(cartaoId)
  const cartao = Number.isFinite(id) ? cartoes.find((c) => c.id === id) : undefined
  const [cacheFaturas, setCacheFaturas] = useState<{
    cartaoId: number
    faturas: Fatura[]
  } | null>(null)

  const cartaoIdResolvido = cartao?.id

  useEffect(() => {
    if (cartaoIdResolvido === undefined) return
    const listarPorCartao =
      typeof window !== 'undefined' ? window.api?.fatura?.listarPorCartao : undefined
    if (!listarPorCartao) return

    let montado = true
    listarPorCartao(cartaoIdResolvido)
      .then((faturas) => {
        if (montado) setCacheFaturas({ cartaoId: cartaoIdResolvido, faturas })
      })
      .catch(() => {
        // Falha silenciosa: a prévia segue pela regra estática do cartão sem derrubar o formulário.
      })
    return () => {
      montado = false
    }
  }, [cartaoIdResolvido])

  if (!cartao || !dataCompra) return null

  const faturasExistentes = cacheFaturas?.cartaoId === cartao.id ? cacheFaturas.faturas : undefined

  let mesReferencia: string
  try {
    mesReferencia = formatarRefFatura(
      calcularReferenciaFaturaDaCompra(dataCompra, cartao.diaFechamento, faturasExistentes)
    )
  } catch {
    // Data ainda incompleta enquanto se digita: some em vez de piscar erro.
    return null
  }

  return (
    <p className={styles.previaDestino}>
      <span className={styles.previaRotulo}>Vai cair em</span>
      {sujeito} entra na fatura de <strong>{formatarMesReferencia(mesReferencia)}</strong> do{' '}
      <strong>{cartao.nome}</strong>, que fecha dia {cartao.diaFechamento} e vence dia{' '}
      {cartao.diaVencimento}.
    </p>
  )
}
