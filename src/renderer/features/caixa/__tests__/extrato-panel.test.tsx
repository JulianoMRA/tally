// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExtratoCaixaDetalhado, MovimentacaoCaixaDetalhada } from '@shared/ipc/caixa'
import { ExtratoPanel } from '../ExtratoPanel'

let seqId = 1

function criarMov(overrides: Partial<MovimentacaoCaixaDetalhada> = {}): MovimentacaoCaixaDetalhada {
  const id = overrides.id ?? seqId++
  return {
    id,
    direcao: 'Entrada',
    origem: 'Manual',
    valorCentavos: 10000,
    dataMovimentacao: '2026-12-10',
    descricao: `Movimentação ${id}`,
    recebimentoId: null,
    faturaId: null,
    pagamentoParcialId: null,
    parcelaId: null,
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
    descricaoResolvida: overrides.descricao ?? `Movimentação ${id}`,
    formaPagamento: null,
    cartaoNome: null,
    faturaMesReferencia: null,
    agendada: false,
    destino: null,
    ...overrides
  }
}

function extratoCompleto(): ExtratoCaixaDetalhado {
  const rec = criarMov({
    id: 10,
    direcao: 'Entrada',
    origem: 'Recebimento',
    valorCentavos: 20000,
    dataMovimentacao: '2026-12-05',
    recebimentoId: 1,
    descricao: null,
    descricaoResolvida: 'Pix de João',
    destino: { tela: 'rendas', mesReferencia: '2026-12' }
  })
  const fat = criarMov({
    id: 11,
    direcao: 'Saida',
    origem: 'Fatura',
    valorCentavos: 15000,
    dataMovimentacao: '2026-12-20',
    faturaId: 42,
    descricao: null,
    descricaoResolvida: 'Fatura Inter (2026-12)',
    cartaoNome: 'Inter',
    faturaMesReferencia: '2026-12',
    agendada: true,
    destino: { tela: 'faturas', cartaoId: 7, faturaId: 42 }
  })
  const parc = criarMov({
    id: 12,
    direcao: 'Saida',
    origem: 'PagamentoParcial',
    valorCentavos: 5000,
    dataMovimentacao: '2026-12-08',
    pagamentoParcialId: 3,
    descricao: null,
    descricaoResolvida: 'Pagamento parcial · Nubank (2026-12)',
    cartaoNome: 'Nubank',
    faturaMesReferencia: '2026-12',
    destino: { tela: 'faturas', cartaoId: 8, faturaId: 43 }
  })
  const desp = criarMov({
    id: 13,
    direcao: 'Saida',
    origem: 'Despesa',
    valorCentavos: 3500,
    dataMovimentacao: '2026-12-09',
    parcelaId: 9,
    descricao: null,
    descricaoResolvida: 'Padaria',
    formaPagamento: 'Pix',
    destino: { tela: 'saidas', mesReferencia: '2026-12' }
  })
  const manual = criarMov({
    id: 14,
    direcao: 'Saida',
    origem: 'Manual',
    valorCentavos: 10000,
    dataMovimentacao: '2026-12-11',
    descricao: 'Reserva CDB',
    descricaoResolvida: 'Reserva CDB'
  })
  const ajuste = criarMov({
    id: 15,
    direcao: 'Entrada',
    origem: 'Ajuste',
    valorCentavos: 1250,
    dataMovimentacao: '2026-12-12',
    descricao: 'Rendimento da conta',
    descricaoResolvida: 'Rendimento da conta'
  })

  return {
    mesReferencia: '2026-12',
    saldoAnteriorCentavos: 0,
    linhas: [
      {
        kind: 'saldo-inicial',
        dataMovimentacao: '2026-12-01',
        valorCentavos: 50000,
        saldoAposCentavos: 50000
      },
      { kind: 'movimentacao', movimentacao: rec, saldoAposCentavos: 70000 },
      { kind: 'movimentacao', movimentacao: parc, saldoAposCentavos: 65000 },
      { kind: 'movimentacao', movimentacao: desp, saldoAposCentavos: 61500 },
      { kind: 'movimentacao', movimentacao: manual, saldoAposCentavos: 51500 },
      { kind: 'movimentacao', movimentacao: ajuste, saldoAposCentavos: 52750 },
      { kind: 'movimentacao', movimentacao: fat, saldoAposCentavos: 37750 }
    ],
    totalEntradasCentavos: 21250,
    totalSaidasCentavos: 33500,
    saldoFinalCentavos: 37750
  }
}

describe('ExtratoPanel (R13)', () => {
  afterEach(cleanup)

  it('exibe resumo do mês, marco Saldo inicial sem excluir, badges semânticos, Agendado e saldo corrido', () => {
    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={extratoCompleto()}
        onVerOrigem={vi.fn()}
        onExcluirManual={vi.fn()}
      />
    )

    // Resumo do mês (4 números).
    const resumo = screen.getByLabelText('Resumo do mês')
    expect(within(resumo).getByText('Saldo anterior')).toBeTruthy()
    expect(within(resumo).getByText('Entradas')).toBeTruthy()
    expect(within(resumo).getByText('Saídas')).toBeTruthy()
    expect(within(resumo).getByText('Saldo ao fim do mês')).toBeTruthy()
    expect(resumo.textContent).toMatch(/\+R\$\s*212,50/)
    expect(resumo.textContent).toMatch(/-R\$\s*335,00/)
    expect(resumo.textContent).toMatch(/R\$\s*377,50/)

    // Marco fixo Saldo inicial sem botão de excluir nem menu.
    const linhaInicio = screen.getByText('Saldo inicial').closest('tr')!
    expect(linhaInicio.textContent).toContain('01/12/2026')
    expect(linhaInicio.textContent).toMatch(/R\$\s*500,00/)
    expect(within(linhaInicio).queryByRole('button')).toBeNull()

    // Badges semânticos e badge "Agendado" na fatura futura.
    const linhaFatura = screen.getByText('Fatura Inter (2026-12)').closest('tr')!
    expect(within(linhaFatura).getByText('Agendado')).toBeTruthy()
    expect(within(linhaFatura).getByText('Fatura')).toBeTruthy()
    expect(linhaFatura.textContent).toMatch(/-R\$\s*150,00/)
    expect(linhaFatura.textContent).toMatch(/R\$\s*377,50/)

    expect(screen.getByText('Recebimento')).toBeTruthy()
    expect(screen.getByText('Parcial')).toBeTruthy()
    expect(screen.getByText('Pix')).toBeTruthy()
    expect(screen.getByText('Manual')).toBeTruthy()
    expect(screen.getByText('Ajuste')).toBeTruthy()
  })

  it('filtra entre Todas, Entradas, Saídas e Ajustes com contagem do mês', async () => {
    const usuario = userEvent.setup()
    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={extratoCompleto()}
        onVerOrigem={vi.fn()}
        onExcluirManual={vi.fn()}
      />
    )

    expect(screen.getByRole('radio', { name: 'Todas 6' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Entradas 2' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Saídas 4' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Ajustes 1' })).toBeTruthy()

    await usuario.click(screen.getByRole('radio', { name: 'Ajustes 1' }))
    expect(screen.getByText('Rendimento da conta')).toBeTruthy()
    expect(screen.queryByText('Reserva CDB')).toBeNull()
    expect(screen.queryByText('Saldo inicial')).toBeNull()

    await usuario.click(screen.getByRole('radio', { name: 'Entradas 2' }))
    expect(screen.getByText('Pix de João')).toBeTruthy()
    expect(screen.getByText('Rendimento da conta')).toBeTruthy()
    expect(screen.queryByText('Padaria')).toBeNull()

    await usuario.click(screen.getByRole('radio', { name: 'Saídas 4' }))
    expect(screen.getByText('Padaria')).toBeTruthy()
    expect(screen.getByText('Reserva CDB')).toBeTruthy()
    expect(screen.queryByText('Pix de João')).toBeNull()
  })

  it('oferece "Ver origem" em automáticas (sem Excluir) e aciona navegação com o destino', async () => {
    const usuario = userEvent.setup()
    const onVerOrigem = vi.fn()

    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={extratoCompleto()}
        onVerOrigem={onVerOrigem}
        onExcluirManual={vi.fn()}
      />
    )

    const linhaFatura = screen.getByText('Fatura Inter (2026-12)').closest('tr')!
    expect(within(linhaFatura).queryByRole('button', { name: /Mais ações/ })).toBeNull()
    await usuario.click(within(linhaFatura).getByRole('button', { name: 'Ver origem' }))
    expect(onVerOrigem).toHaveBeenCalledWith({ tela: 'faturas', cartaoId: 7, faturaId: 42 })

    const linhaRec = screen.getByText('Pix de João').closest('tr')!
    await usuario.click(within(linhaRec).getByRole('button', { name: 'Ver origem' }))
    expect(onVerOrigem).toHaveBeenCalledWith({ tela: 'rendas', mesReferencia: '2026-12' })

    const linhaDesp = screen.getByText('Padaria').closest('tr')!
    await usuario.click(within(linhaDesp).getByRole('button', { name: 'Ver origem' }))
    expect(onVerOrigem).toHaveBeenCalledWith({ tela: 'saidas', mesReferencia: '2026-12' })
  })

  it('coloca Excluir apenas no menu overflow de manuais/ajustes e pede ConfirmDialog com descrição, valor e data', async () => {
    const usuario = userEvent.setup()
    const onExcluirManual = vi.fn().mockResolvedValue(undefined)

    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={extratoCompleto()}
        onVerOrigem={vi.fn()}
        onExcluirManual={onExcluirManual}
      />
    )

    const linhaManual = screen.getByText('Reserva CDB').closest('tr')!
    // Excluir nunca fica como botão solto na linha.
    expect(within(linhaManual).queryByRole('button', { name: 'Excluir' })).toBeNull()

    await usuario.click(within(linhaManual).getByRole('button', { name: 'Mais ações' }))
    const menu = screen.getByRole('menu', { name: 'Ações de Reserva CDB' })
    await usuario.click(within(menu).getByRole('menuitem', { name: 'Excluir' }))

    const dialogo = screen.getByRole('dialog', { name: 'Excluir movimentação?' })
    expect(dialogo.textContent).toContain('Reserva CDB')
    expect(dialogo.textContent).toMatch(/-R\$\s*100,00/)
    expect(dialogo.textContent).toContain('11/12/2026')

    await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }))
    expect(onExcluirManual).toHaveBeenCalledWith(14)
  })

  it('distingue os dois estados vazios: mês sem movimentações vs filtro sem resultados com Limpar filtro', async () => {
    const usuario = userEvent.setup()
    const extratoVazio: ExtratoCaixaDetalhado = {
      mesReferencia: '2026-11',
      saldoAnteriorCentavos: 0,
      linhas: [],
      totalEntradasCentavos: 0,
      totalSaidasCentavos: 0,
      saldoFinalCentavos: 0
    }

    const { rerender } = render(
      <ExtratoPanel
        mesReferencia="2026-11"
        onMesChange={vi.fn()}
        extrato={extratoVazio}
        onVerOrigem={vi.fn()}
        onExcluirManual={vi.fn()}
      />
    )

    expect(screen.getByText('Nenhuma movimentação em novembro de 2026.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Limpar filtro' })).toBeNull()

    // Mês com apenas uma entrada: ao filtrar por Ajustes, mostra o estado vazio do filtro.
    const entradaUnica = criarMov({
      id: 99,
      direcao: 'Entrada',
      origem: 'Manual',
      valorCentavos: 5000,
      dataMovimentacao: '2026-12-03',
      descricao: 'Depósito',
      descricaoResolvida: 'Depósito'
    })
    rerender(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={{
          mesReferencia: '2026-12',
          saldoAnteriorCentavos: 0,
          linhas: [{ kind: 'movimentacao', movimentacao: entradaUnica, saldoAposCentavos: 5000 }],
          totalEntradasCentavos: 5000,
          totalSaidasCentavos: 0,
          saldoFinalCentavos: 5000
        }}
        onVerOrigem={vi.fn()}
        onExcluirManual={vi.fn()}
      />
    )

    await usuario.click(screen.getByRole('radio', { name: 'Ajustes 0' }))
    expect(screen.getByText('Nenhuma movimentação para este filtro.')).toBeTruthy()

    await usuario.click(screen.getByRole('button', { name: 'Limpar filtro' }))
    expect(screen.getByText('Depósito')).toBeTruthy()
  })

  it('exibe badge Débito em despesa no débito e permite excluir Ajuste pelo menu overflow', async () => {
    const usuario = userEvent.setup()
    const onExcluirManual = vi.fn().mockResolvedValue(undefined)
    const debito = criarMov({
      id: 21,
      direcao: 'Saida',
      origem: 'Despesa',
      valorCentavos: 2500,
      dataMovimentacao: '2026-12-06',
      parcelaId: 55,
      descricao: null,
      descricaoResolvida: 'Farmácia',
      formaPagamento: 'Debito',
      destino: { tela: 'saidas', mesReferencia: '2026-12' }
    })
    const ajuste = criarMov({
      id: 22,
      direcao: 'Saida',
      origem: 'Ajuste',
      valorCentavos: 420,
      dataMovimentacao: '2026-12-07',
      descricao: 'Tarifa',
      descricaoResolvida: 'Tarifa'
    })

    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={vi.fn()}
        extrato={{
          mesReferencia: '2026-12',
          saldoAnteriorCentavos: -10000,
          linhas: [
            {
              kind: 'saldo-inicial',
              dataMovimentacao: '2026-12-01',
              valorCentavos: -10000,
              saldoAposCentavos: -20000
            },
            { kind: 'movimentacao', movimentacao: debito, saldoAposCentavos: -22500 },
            { kind: 'movimentacao', movimentacao: ajuste, saldoAposCentavos: -22920 }
          ],
          totalEntradasCentavos: 0,
          totalSaidasCentavos: 2920,
          saldoFinalCentavos: -22920
        }}
        onVerOrigem={vi.fn()}
        onExcluirManual={onExcluirManual}
      />
    )

    expect(screen.getByText('Débito')).toBeTruthy()
    const linhaAjuste = screen.getByText('Tarifa').closest('tr')!
    expect(within(linhaAjuste).queryByRole('button', { name: 'Excluir' })).toBeNull()

    await usuario.click(within(linhaAjuste).getByRole('button', { name: 'Mais ações' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Excluir' }))
    const dialogo = screen.getByRole('dialog', { name: 'Excluir movimentação?' })
    await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }))
    expect(onExcluirManual).toHaveBeenCalledWith(22)
  })

  it('propaga troca de mês pelo SeletorMes', async () => {
    const usuario = userEvent.setup()
    const onMesChange = vi.fn()

    render(
      <ExtratoPanel
        mesReferencia="2026-12"
        onMesChange={onMesChange}
        extrato={extratoCompleto()}
        onVerOrigem={vi.fn()}
        onExcluirManual={vi.fn()}
      />
    )

    await usuario.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(onMesChange).toHaveBeenCalledWith('2026-11')
  })
})
