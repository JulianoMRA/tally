import { useEffect, useRef, useState } from 'react'
import { formatarDataIso } from '../lib/formatar-data'

export type CaixaAtivoInfo = {
  ativo: boolean
  dataInicio: string | null
}

const INATIVO: CaixaAtivoInfo = { ativo: false, dataInicio: null }
const DATA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/

/**
 * Consulta se o Caixa está ativado e qual a sua `dataInicio` (YYYY-MM-DD).
 *
 * Tolera `window.api?.caixa?.obterResumo` ausente (testes unitários de telas
 * com dublê parcial de `window.api`) e qualquer falha silenciosa tratando
 * como inativo — o checkbox de movimentação é um controle adicional e nunca
 * pode derrubar os fluxos de Rendas, Faturas ou Saídas.
 */
export function useCaixaAtivo(): CaixaAtivoInfo {
  const [estado, setEstado] = useState<CaixaAtivoInfo>(INATIVO)

  useEffect(() => {
    const obterResumo = window.api?.caixa?.obterResumo
    if (!obterResumo) return
    let montado = true
    obterResumo()
      .then((resumo) => {
        if (!montado) return
        if (resumo.ativo) {
          setEstado({ ativo: true, dataInicio: resumo.config.dataInicio })
        } else {
          setEstado(INATIVO)
        }
      })
      .catch(() => {
        if (montado) setEstado(INATIVO)
      })
    return () => {
      montado = false
    }
  }, [])

  return estado
}

/**
 * Controla o checkbox "Movimentar o caixa" nos modais de Rendas e Faturas (R6/R7).
 *
 * Padrão marcado quando `data >= caixaDataInicio`. Quando o usuário informa uma
 * data anterior à ativação do Caixa, desmarca automaticamente e exibe a nota
 * explicativa, mantendo o controle marcável manualmente caso deseje incluir o
 * lançamento no saldo.
 */
export function useMovimentarCaixa(
  caixaDataInicio: string | null | undefined,
  data: string
): {
  ativo: boolean
  movimentarCaixa: boolean
  setMovimentarCaixa: (valor: boolean) => void
  notaAnterior: string | null
} {
  const ativo = Boolean(caixaDataInicio)
  const dataValida = DATA_ISO_REGEX.test(data)
  const anteriorAoInicio = Boolean(caixaDataInicio && dataValida && data < caixaDataInicio)

  const [movimentarCaixa, setMovimentarCaixa] = useState(() => !anteriorAoInicio)
  const anteriorPrevRef = useRef(anteriorAoInicio)

  useEffect(() => {
    if (anteriorPrevRef.current !== anteriorAoInicio) {
      anteriorPrevRef.current = anteriorAoInicio
      setMovimentarCaixa(!anteriorAoInicio)
    }
  }, [anteriorAoInicio])

  const notaAnterior =
    anteriorAoInicio && caixaDataInicio
      ? `Data anterior à ativação do Caixa (${formatarDataIso(caixaDataInicio)})`
      : null

  return { ativo, movimentarCaixa, setMovimentarCaixa, notaAnterior }
}
