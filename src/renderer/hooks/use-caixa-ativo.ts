import { useEffect, useRef, useState } from 'react'
import type { ResumoCaixa } from '@shared/ipc/caixa'
import { formatarDataIso } from '../lib/formatar-data'

export type CaixaAtivoInfo = {
  ativo: boolean
  dataInicio: string | null
}

const RESUMO_INATIVO: ResumoCaixa = { ativo: false }
const DATA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/

/**
 * Carrega o resumo atual do Caixa (`window.api.caixa.obterResumo`).
 *
 * Tolera `window.api?.caixa?.obterResumo` ausente (testes unitários com dublê
 * parcial de `window.api`) e qualquer falha silenciosa tratando como inativo —
 * indicadores e opções de Caixa em outras telas nunca podem derrubar os fluxos
 * existentes de Visão mensal, Simulação, Rendas, Faturas ou Saídas.
 */
export function useResumoCaixa(): { resumo: ResumoCaixa; carregando: boolean } {
  const temApi = typeof window !== 'undefined' && Boolean(window.api?.caixa?.obterResumo)
  const [resumo, setResumo] = useState<ResumoCaixa>(RESUMO_INATIVO)
  const [carregando, setCarregando] = useState<boolean>(temApi)

  useEffect(() => {
    const obterResumo = window.api?.caixa?.obterResumo
    if (!obterResumo) {
      setResumo(RESUMO_INATIVO)
      setCarregando(false)
      return
    }
    let montado = true
    setCarregando(true)
    obterResumo()
      .then((proximo) => {
        if (!montado) return
        setResumo(proximo)
      })
      .catch(() => {
        if (montado) setResumo(RESUMO_INATIVO)
      })
      .finally(() => {
        if (montado) setCarregando(false)
      })
    return () => {
      montado = false
    }
  }, [])

  return { resumo, carregando }
}

/**
 * Consulta se o Caixa está ativado e qual a sua `dataInicio` (YYYY-MM-DD).
 */
export function useCaixaAtivo(): CaixaAtivoInfo {
  const { resumo } = useResumoCaixa()
  if (resumo.ativo) {
    return { ativo: true, dataInicio: resumo.config.dataInicio }
  }
  return { ativo: false, dataInicio: null }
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
