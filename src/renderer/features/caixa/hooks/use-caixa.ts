import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExtratoCaixaDetalhado, ResumoCaixa } from '@shared/ipc/caixa'
import { mensagemErro } from '../../../lib/mensagem-erro'

/**
 * Carrega o estado do Caixa (resumo de hoje + extrato do mês exibido).
 *
 * O resumo representa sempre o estado de **hoje** (R12): trocar o mês no
 * extrato refaz apenas `listarExtrato`, mantendo o hero estável. Ações de
 * escrita (ativar, lançar manual, conciliar, excluir) chamam `recarregar()`,
 * atualizando resumo e extrato no lugar sem desmontar a tela.
 */
export function useCaixa(mesReferencia: string) {
  const [resumo, setResumo] = useState<ResumoCaixa | null>(null)
  const [extrato, setExtrato] = useState<ExtratoCaixaDetalhado | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const mesRef = useRef(mesReferencia)
  mesRef.current = mesReferencia
  const ultimoMesCarregadoRef = useRef<string | null>(null)
  const seqResumoRef = useRef(0)
  const seqExtratoRef = useRef(0)

  const recarregar = useCallback(async () => {
    const seq = ++seqResumoRef.current
    const mesAlvo = mesRef.current
    setErro(null)
    try {
      const proximoResumo = await window.api.caixa.obterResumo()
      if (seq !== seqResumoRef.current) return

      if (!proximoResumo.ativo) {
        setResumo(proximoResumo)
        setExtrato(null)
        ultimoMesCarregadoRef.current = null
        return
      }

      const proximoExtrato = await window.api.caixa.listarExtrato({ mesReferencia: mesAlvo })
      if (seq !== seqResumoRef.current) return

      setResumo(proximoResumo)
      setExtrato(proximoExtrato)
      ultimoMesCarregadoRef.current = mesAlvo
    } catch (e) {
      if (seq !== seqResumoRef.current) return
      setErro(mensagemErro(e, 'Erro ao carregar o Caixa.'))
    } finally {
      if (seq === seqResumoRef.current) {
        setCarregando(false)
      }
    }
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  const ativo = resumo?.ativo === true

  useEffect(() => {
    if (!ativo) return
    if (ultimoMesCarregadoRef.current === mesReferencia) return

    const seq = ++seqExtratoRef.current
    window.api.caixa
      .listarExtrato({ mesReferencia })
      .then((proximoExtrato) => {
        if (seq !== seqExtratoRef.current) return
        setExtrato(proximoExtrato)
        ultimoMesCarregadoRef.current = mesReferencia
        setErro(null)
      })
      .catch((e) => {
        if (seq !== seqExtratoRef.current) return
        setErro(mensagemErro(e, 'Erro ao carregar o extrato do mês.'))
      })
  }, [ativo, mesReferencia])

  return { resumo, extrato, carregando, erro, recarregar }
}
