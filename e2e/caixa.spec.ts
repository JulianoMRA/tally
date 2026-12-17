import type { Page } from '@playwright/test'
import { test, expect } from './fixtures/electron-app'
import { acionarNoMenuDaLinha } from './fixtures/acoes-de-linha'
import {
  abrirCadastroDeSaida,
  criarCartao,
  criarCategoria,
  focarCartao,
  irPara
} from './fixtures/navegacao'

// Requires a prior `npm run build` to generate out/main/index.cjs

function formatarIsoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Dia 3 de dois meses atrás: cai numa fatura sempre já fechada em qualquer dia do ano. */
function dataCompraFaturaFechada(): string {
  const hoje = new Date()
  const alvo = new Date(hoje.getFullYear(), hoje.getMonth() - 2, 3)
  return formatarIsoLocal(alvo)
}

function dataAmanhaLocal(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return formatarIsoLocal(d)
}

function saldoHoje(page: Page) {
  return page.locator('[data-saldo-hoje]')
}

test.describe('Caixa (RF-CAI-01..05, RF-VIS-02, RF-SIM-03, RN-11)', () => {
  test('ativa com saldo inicial, integra Pix/fatura/parcial, confere saldo corrido, lança manual, concilia, exclui manual e estorna ao reabrir fatura', async ({
    app
  }) => {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')

    // --- 1. Ativar Caixa com saldo inicial de R$ 1.000,00 ---
    await irPara(page, 'Caixa')
    await expect(page.getByText(/Hoje, \d{2}\/\d{2}\/\d{4}/)).toBeVisible()
    await page.getByLabel(/Saldo atual da conta/).fill('1000,00')
    await page.getByRole('button', { name: 'Ativar Caixa' }).click()

    await expect(page.getByText('Caixa ativado.')).toBeVisible()
    await expect(saldoHoje(page)).toHaveText(/R\$\s*1\.000,00/)
    const linhaInicio = page.getByRole('row').filter({ hasText: 'Saldo inicial' })
    await expect(linhaInicio).toContainText(/R\$\s*1\.000,00/)

    // --- 2. Criar cartão + categoria + compra em fatura fechada de R$ 300,00 ---
    await criarCartao(page, 'Inter Caixa E2E', '5', '12')
    await criarCategoria(page, 'Mercado Caixa E2E')

    await irPara(page, 'Saídas')
    await abrirCadastroDeSaida(page)
    await page.getByLabel('Descrição').fill('Compra Fatura Caixa E2E')
    await page.getByLabel(/^Categoria/).selectOption({ label: 'Mercado Caixa E2E' })
    await page.getByLabel('Cartão').selectOption({ label: 'Inter Caixa E2E' })
    await page.getByLabel('Valor (R$)').fill('300,00')
    await page.getByLabel('Data da compra').fill(dataCompraFaturaFechada())
    await page.getByRole('button', { name: 'Registrar despesa' }).click()
    await expect(page.getByRole('dialog', { name: 'Nova saída' })).toHaveCount(0)

    // --- 3. Receber Pix de R$ 200,00 em Rendas (entrada avulsa já recebida hoje) ---
    await irPara(page, 'Rendas')
    await page.getByRole('button', { name: '+ Novo avulso' }).click()
    const painelAvulso = page.getByRole('dialog', { name: 'Nova entrada avulsa' })
    await expect(painelAvulso).toBeVisible()
    await painelAvulso.getByLabel('Descrição').fill('Pix recebido E2E')
    await painelAvulso.getByLabel('Valor (R$)').fill('200,00')
    await expect(painelAvulso.getByLabel('Movimentar o caixa')).toBeChecked()
    await painelAvulso.getByRole('button', { name: 'Registrar' }).click()
    await expect(painelAvulso).toHaveCount(0)

    // --- 4. Pagar parcialmente R$ 100,00 e quitar o restante R$ 200,00 da fatura ---
    await irPara(page, 'Faturas')
    await focarCartao(page, 'Inter Caixa E2E')
    await expect(page.getByRole('button', { name: 'Marcar como paga' })).toBeVisible()

    await page.getByRole('button', { name: 'Registrar pagamento parcial' }).click()
    const modalParcial = page.getByRole('dialog', { name: 'Registrar pagamento parcial' })
    await expect(modalParcial).toBeVisible()
    await modalParcial.getByLabel('Valor (R$)').fill('100,00')
    await expect(modalParcial.getByLabel('Movimentar o caixa')).toBeChecked()
    await modalParcial.getByRole('button', { name: 'Registrar pagamento' }).click()
    await expect(modalParcial).toHaveCount(0)

    await page.getByRole('button', { name: 'Marcar como paga' }).click()
    const modalPagar = page.getByRole('dialog', { name: 'Marcar fatura como paga' })
    await expect(modalPagar).toBeVisible()
    await expect(modalPagar.getByLabel('Movimentar o caixa')).toBeChecked()
    await modalPagar.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(modalPagar).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Reabrir fatura' })).toBeVisible()

    // --- 5. Conferir Saldo hoje (R$ 900,00) e saldo corrido linha a linha no extrato ---
    await irPara(page, 'Caixa')
    await expect(saldoHoje(page)).toHaveText(/R\$\s*900,00/)

    const linhaPix = page.getByRole('row').filter({ hasText: 'Pix recebido E2E' })
    await expect(linhaPix).toContainText(/\+R\$\s*200,00/)
    await expect(linhaPix).toContainText(/R\$\s*1\.200,00/)

    const linhaParcial = page
      .getByRole('row')
      .filter({ hasText: /Pagamento parcial · Inter Caixa E2E/ })
    await expect(linhaParcial).toContainText(/-R\$\s*100,00/)
    await expect(linhaParcial).toContainText(/R\$\s*1\.100,00/)

    const linhaFatura = page.getByRole('row').filter({ hasText: /^.*Fatura Inter Caixa E2E/ })
    await expect(linhaFatura).toContainText(/-R\$\s*200,00/)
    await expect(linhaFatura).toContainText(/R\$\s*900,00/)

    // --- 6. Lançar movimentação manual (saída de R$ 50,00 -> R$ 850,00) ---
    await page.getByRole('button', { name: 'Nova movimentação' }).click()
    const modalManual = page.getByRole('dialog', { name: 'Nova movimentação' })
    await expect(modalManual).toBeVisible()
    await modalManual.getByLabel(/Descrição/).fill('Saque caixa E2E')
    await modalManual.getByLabel(/Valor \(R\$\)/).fill('50,00')
    await modalManual.getByRole('button', { name: 'Registrar movimentação' }).click()
    await expect(modalManual).toHaveCount(0)

    await expect(saldoHoje(page)).toHaveText(/R\$\s*850,00/)
    const linhaManual = page.getByRole('row').filter({ hasText: 'Saque caixa E2E' })
    await expect(linhaManual).toContainText(/-R\$\s*50,00/)
    await expect(linhaManual).toContainText(/R\$\s*850,00/)

    // --- 7. Conciliar saldo (recusa diferença = 0; concilia para R$ 862,50 -> +R$ 12,50) ---
    await page.getByRole('button', { name: 'Conciliar saldo' }).click()
    const modalConciliar = page.getByRole('dialog', { name: 'Conciliar saldo' })
    await expect(modalConciliar).toBeVisible()

    await modalConciliar.getByLabel(/Saldo atual no banco/).fill('850,00')
    await expect(modalConciliar.getByText(/O saldo já está conciliado/i)).toBeVisible()
    await expect(
      modalConciliar.getByRole('button', { name: 'Confirmar conciliação' })
    ).toBeDisabled()

    await modalConciliar.getByLabel(/Saldo atual no banco/).fill('862,50')
    await expect(
      modalConciliar.getByText(/Será registrado um ajuste de \+R\$\s*12,50/)
    ).toBeVisible()
    await modalConciliar.getByLabel(/Observação/).fill('Rendimento E2E')
    await modalConciliar.getByRole('button', { name: 'Confirmar conciliação' }).click()
    await expect(modalConciliar).toHaveCount(0)

    await expect(saldoHoje(page)).toHaveText(/R\$\s*862,50/)
    await expect(page.getByRole('row').filter({ hasText: 'Rendimento E2E' })).toContainText(
      /\+R\$\s*12,50/
    )

    // Filtro Ajustes isola apenas a conciliação; voltar para Todas restaura tudo.
    await page.getByRole('radio', { name: 'Ajustes 1' }).click()
    await expect(page.getByRole('row').filter({ hasText: 'Rendimento E2E' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'Saque caixa E2E' })).toHaveCount(0)
    await page.getByRole('radio', { name: /^Todas / }).click()

    // --- 8. Excluir movimentação manual pelo menu overflow + ConfirmDialog (-> R$ 912,50) ---
    await acionarNoMenuDaLinha(page, linhaManual, 'Excluir')
    const confirmarExclusao = page.getByRole('dialog', { name: 'Excluir movimentação?' })
    await expect(confirmarExclusao).toContainText('Saque caixa E2E')
    await expect(confirmarExclusao).toContainText(/-R\$\s*50,00/)
    await confirmarExclusao.getByRole('button', { name: 'Excluir', exact: true }).click()

    await expect(page.getByText('Movimentação excluída.')).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'Saque caixa E2E' })).toHaveCount(0)
    await expect(saldoHoje(page)).toHaveText(/R\$\s*912,50/)

    // --- 9. Usar "Ver origem" na fatura, reabrir a fatura e conferir o estorno (+R$ 200 -> R$ 1.112,50) ---
    await linhaFatura.getByRole('button', { name: 'Ver origem' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Faturas')
    await expect(page.getByRole('button', { name: 'Reabrir fatura' })).toBeVisible()

    await page.getByRole('button', { name: 'Reabrir fatura' }).click()
    const dialogoReabrir = page.getByRole('dialog', { name: 'Reabrir fatura?' })
    await dialogoReabrir.getByRole('button', { name: 'Reabrir', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Marcar como paga' })).toBeVisible()

    // Volta ao Caixa: quitação estornada (+R$ 200), parcial preservado (-R$ 100).
    await irPara(page, 'Caixa')
    await expect(saldoHoje(page)).toHaveText(/R\$\s*1\.112,50/)
    await expect(
      page.getByRole('row').filter({ hasText: /^.*Fatura Inter Caixa E2E/ })
    ).toHaveCount(0)
    await expect(
      page.getByRole('row').filter({ hasText: /Pagamento parcial · Inter Caixa E2E/ })
    ).toBeVisible()
  })

  test('movimentação manual com data futura aparece na faixa de agendados sem alterar Saldo hoje', async ({
    app
  }) => {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')

    await irPara(page, 'Caixa')
    await page.getByLabel(/Saldo atual da conta/).fill('500,00')
    await page.getByRole('button', { name: 'Ativar Caixa' }).click()
    await expect(saldoHoje(page)).toHaveText(/R\$\s*500,00/)
    await expect(page.locator('[data-agendados]')).toHaveCount(0)

    const amanha = dataAmanhaLocal()
    const hoje = formatarIsoLocal(new Date())

    await page.getByRole('button', { name: 'Nova movimentação' }).click()
    const modal = page.getByRole('dialog', { name: 'Nova movimentação' })
    await modal.getByLabel(/Descrição/).fill('Transferência agendada E2E')
    await modal.getByLabel(/Valor \(R\$\)/).fill('120,00')
    await modal.getByLabel(/^Data/).fill(amanha)
    await expect(modal.getByText(/entra como agendada/i)).toBeVisible()
    await modal.getByRole('button', { name: 'Registrar movimentação' }).click()
    await expect(modal).toHaveCount(0)

    // Saldo hoje segue intacto; faixa de agendados mostra -R$ 120,00 e após agendados R$ 380,00.
    await expect(saldoHoje(page)).toHaveText(/R\$\s*500,00/)
    const faixaAgendados = page.locator('[data-agendados]')
    await expect(faixaAgendados).toContainText(/-R\$\s*120,00.*\(1\)/)
    await expect(faixaAgendados).toContainText(/R\$\s*380,00/)

    // Se amanhã cair no mês seguinte (virada do mês), navega até ele para conferir o badge.
    if (amanha.slice(0, 7) !== hoje.slice(0, 7)) {
      await page.getByLabel('Mês', { exact: true }).fill(amanha.slice(0, 7))
    }
    const linhaAgendada = page.getByRole('row').filter({ hasText: 'Transferência agendada E2E' })
    await expect(linhaAgendada).toContainText('Agendado')
  })

  test('exibe indicador compacto na Visão mensal, navega via "Ver extrato" e oferece "Saldo do caixa" na Simulação', async ({
    app
  }) => {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')

    // --- 1. Antes da ativação: zero ruído na Visão mensal e na Simulação ---
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Visão mensal')
    await expect(page.getByRole('region', { name: 'Em caixa hoje' })).toHaveCount(0)

    await irPara(page, 'Simulação')
    await expect(page.getByRole('radio', { name: 'Saldo do caixa' })).toHaveCount(0)

    // --- 2. Ativa o Caixa com R$ 1.000,00 e lança entrada manual de R$ 250,00 (-> R$ 1.250,00) ---
    await irPara(page, 'Caixa')
    await page.getByLabel(/Saldo atual da conta/).fill('1000,00')
    await page.getByRole('button', { name: 'Ativar Caixa' }).click()
    await expect(saldoHoje(page)).toHaveText(/R\$\s*1\.000,00/)

    await page.getByRole('button', { name: 'Nova movimentação' }).click()
    const modal = page.getByRole('dialog', { name: 'Nova movimentação' })
    await modal.getByRole('radio', { name: 'Entrada' }).click()
    await modal.getByLabel(/Descrição/).fill('Depósito F4 E2E')
    await modal.getByLabel(/Valor \(R\$\)/).fill('250,00')
    await modal.getByRole('button', { name: 'Registrar movimentação' }).click()
    await expect(modal).toHaveCount(0)
    await expect(saldoHoje(page)).toHaveText(/R\$\s*1\.250,00/)

    // --- 3. Visão mensal: indicador compacto no mês corrente, sem previsão em outro mês e navegação via "Ver extrato" ---
    await irPara(page, 'Visão mensal')
    const indicador = page.getByRole('region', { name: 'Em caixa hoje' })
    await expect(indicador).toBeVisible()
    await expect(indicador.locator('[data-caixa-resumo-saldo]')).toHaveText(/R\$\s*1\.250,00/)
    await expect(indicador.getByText(/Previsto no fim do mês:/)).toBeVisible()

    // Outro mês mantém "Em caixa hoje", mas omite a previsão do mês corrente
    await page.getByRole('button', { name: 'Próximo mês' }).click()
    await expect(indicador).toBeVisible()
    await expect(indicador.getByText(/Previsto no fim do mês:/)).toHaveCount(0)

    await page.getByRole('button', { name: 'Mês anterior' }).click()
    await expect(indicador.getByText(/Previsto no fim do mês:/)).toBeVisible()

    await indicador.getByRole('button', { name: 'Ver extrato' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Caixa')
    await expect(saldoHoje(page)).toHaveText(/R\$\s*1\.250,00/)

    // --- 4. Simulação: ponto de partida "Saldo do caixa" com 3 modos e preservação do valor manual ---
    await irPara(page, 'Simulação')
    const saldoSimulado = page.locator('[data-saldo-simulado]')
    await expect(page.getByRole('radio', { name: 'Saldo do mês' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Saldo do caixa' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Valor que eu digito' })).toBeVisible()

    await page.getByRole('radio', { name: 'Saldo do caixa' }).click()
    await expect(saldoSimulado).toHaveText(/R\$\s*1\.250,00/)
    await expect(page.getByText('saldo em conta hoje (Caixa)')).toBeVisible()

    const form = page.getByRole('form', { name: 'Nova hipótese' })
    await form.getByLabel('Descrição').fill('Viagem F4 E2E')
    await form.getByLabel('Valor').fill('250,00')
    await form.getByRole('button', { name: 'Adicionar' }).click()
    await expect(saldoSimulado).toHaveText(/R\$\s*1\.000,00/)

    // Alternar para manual, digitar 500,00, voltar para caixa e conferir preservação
    await page.getByRole('radio', { name: 'Valor que eu digito' }).click()
    await page.getByLabel('Tenho na conta').fill('500,00')
    await expect(saldoSimulado).toHaveText(/R\$\s*250,00/)

    await page.getByRole('radio', { name: 'Saldo do caixa' }).click()
    await expect(saldoSimulado).toHaveText(/R\$\s*1\.000,00/)

    await page.getByRole('radio', { name: 'Valor que eu digito' }).click()
    await expect(page.getByLabel('Tenho na conta')).toHaveValue('500,00')

    // Volta para "Saldo do caixa", sai da tela e volta para confirmar persistência em simulacoes.json
    await page.getByRole('radio', { name: 'Saldo do caixa' }).click()
    await expect(saldoSimulado).toHaveText(/R\$\s*1\.000,00/)

    await irPara(page, 'Visão mensal')
    await irPara(page, 'Simulação')
    await expect(page.getByRole('radio', { name: 'Saldo do caixa' })).toBeChecked()
    await expect(saldoSimulado).toHaveText(/R\$\s*1\.000,00/)
  })
})
