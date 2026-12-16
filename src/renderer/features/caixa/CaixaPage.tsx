import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { DestinoMovimentacaoCaixa } from '@shared/ipc/caixa'
import { PageContainer } from '../../components/layout/PageContainer'
import { PageHead } from '../../components/layout/PageHead'
import { Button, EmptyState, useToast } from '../../components/ui'
import { mensagemErro } from '../../lib/mensagem-erro'
import { mesAtualReferencia } from '../../lib/mes-atual'
import { buildFaturasSearch } from '../faturas/faturas-search'
import { AtivarCaixaCard } from './AtivarCaixaCard'
import { CaixaHero } from './CaixaHero'
import { ConciliarSaldoModal } from './ConciliarSaldoModal'
import { ExtratoPanel } from './ExtratoPanel'
import { NovaMovimentacaoModal } from './NovaMovimentacaoModal'
import { useCaixa } from './hooks/use-caixa'
import styles from './caixa.module.css'

/**
 * Caixa (RF-CAI-01..05, RN-11).
 *
 * Livro-razão do saldo real disponível na conta bancária operacional:
 * - Antes da ativação: exibe o formulário direto de saldo inicial (`AtivarCaixaCard`).
 * - Ativo: exibe `CaixaHero` (sempre representando hoje + projeção do mês corrente)
 *   e `ExtratoPanel` (navegação mês a mês com saldo corrido, filtro e ações).
 */
export default function CaixaPage() {
  const [mes, setMes] = useState(mesAtualReferencia)
  const { resumo, extrato, carregando, erro, recarregar } = useCaixa(mes)
  const [novaMovAberto, setNovaMovAberto] = useState(false)
  const [conciliarAberto, setConciliarAberto] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()

  const ativo = resumo?.ativo === true

  async function handleAtivar(input: { saldoInicialCentavos: number; dataInicio: string }) {
    await window.api.caixa.ativar(input)
    toast.show('Caixa ativado.', 'success')
    await recarregar()
  }

  async function handleRegistrarManual(input: {
    direcao: 'Entrada' | 'Saida'
    descricao: string
    valorCentavos: number
    dataMovimentacao: string
  }) {
    await window.api.caixa.registrarManual(input)
    toast.show('Movimentação registrada.', 'success')
    setNovaMovAberto(false)
    await recarregar()
  }

  async function handleConciliar(input: {
    saldoBancoCentavos: number
    observacao?: string | null
  }) {
    await window.api.caixa.conciliar(input)
    toast.show('Saldo conciliado.', 'success')
    setConciliarAberto(false)
    await recarregar()
  }

  async function handleExcluirManual(movimentacaoId: number) {
    try {
      await window.api.caixa.excluirManual({ movimentacaoId })
      toast.show('Movimentação excluída.', 'success')
      await recarregar()
    } catch (e) {
      toast.show(mensagemErro(e, 'Erro ao excluir movimentação.'), 'error')
    }
  }

  function handleVerOrigem(destino: DestinoMovimentacaoCaixa) {
    switch (destino.tela) {
      case 'faturas':
        navigate(`/faturas?${buildFaturasSearch(destino.cartaoId, destino.faturaId)}`)
        break
      case 'rendas':
        navigate('/rendas')
        break
      case 'saidas':
        navigate('/saidas')
        break
    }
  }

  return (
    <PageContainer>
      <PageHead
        title="Caixa"
        subtitle="Saldo real da conta bancária e extrato mensal."
        actions={
          ativo ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setConciliarAberto(true)}>
                Conciliar saldo
              </Button>
              <Button variant="primary" size="sm" onClick={() => setNovaMovAberto(true)}>
                Nova movimentação
              </Button>
            </>
          ) : undefined
        }
      />

      {carregando ? (
        <EmptyState title="Carregando…" />
      ) : erro && !resumo ? (
        <EmptyState
          title="Não foi possível carregar o Caixa"
          description={erro}
          action={
            <Button variant="secondary" size="sm" onClick={() => void recarregar()}>
              Tentar de novo
            </Button>
          }
        />
      ) : !resumo || !resumo.ativo ? (
        <AtivarCaixaCard onAtivar={handleAtivar} />
      ) : (
        <div className={styles.layout}>
          {erro && <p className={styles.erroBanner}>{erro}</p>}

          <CaixaHero resumo={resumo} />

          <ExtratoPanel
            mesReferencia={mes}
            onMesChange={setMes}
            extrato={extrato}
            onVerOrigem={handleVerOrigem}
            onExcluirManual={handleExcluirManual}
          />
        </div>
      )}

      {novaMovAberto && (
        <NovaMovimentacaoModal
          onConfirmar={handleRegistrarManual}
          onCancelar={() => setNovaMovAberto(false)}
        />
      )}

      {conciliarAberto && resumo?.ativo && (
        <ConciliarSaldoModal
          saldoHojeCentavos={resumo.saldoHojeCentavos}
          onConfirmar={handleConciliar}
          onCancelar={() => setConciliarAberto(false)}
        />
      )}
    </PageContainer>
  )
}
