import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures/electron-app'
import { acionarNoMenuDaLinha } from './fixtures/acoes-de-linha'
import { ativarCaixaNaSemente } from './fixtures/caixa'
import { levarFaturasAoFimDoCiclo } from './fixtures/ciclo-de-vida'
import { registrarPagamentoParcialNaSemente } from './fixtures/pagamento-parcial'
import { semear } from './fixtures/seed'

// Varredura de acessibilidade (axe-core) nas telas principais.
// Gate: violacoes de impacto serious/critical quebram o teste; moderate/minor
// sao registradas no stdout para triagem sem bloquear o pipeline.
const PAGINAS = [
  { link: 'Visão mensal', heading: 'Visão mensal' },
  { link: 'Caixa', heading: 'Caixa' },
  { link: 'Faturas', heading: 'Faturas' },
  { link: 'Saídas', heading: 'Saídas' },
  { link: 'Busca', heading: 'Busca' },
  { link: 'Rendas', heading: 'Rendas' },
  { link: 'Simulação', heading: 'Simulação' },
  { link: 'Cartões', heading: 'Cartões' },
  { link: 'Categorias', heading: 'Categorias' },
  { link: 'Importar dados', heading: 'Importar dados' },
  { link: 'Ajustes', heading: 'Ajustes' }
] as const

/**
 * Roda o axe e falha se houver violação serious/critical. Violações leves vão
 * para o stdout, para triagem sem bloquear.
 *
 * setLegacyMode: o contexto do Electron nao suporta criar a pagina auxiliar que
 * o AxeBuilder usa por padrao; o modo legacy roda o axe direto na pagina alvo
 * (sem iframes no app, nada se perde).
 */
async function varrer(page: Page, contexto: string): Promise<void> {
  const resultado = await new AxeBuilder({ page }).setLegacyMode(true).analyze()

  const graves = resultado.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical'
  )
  const leves = resultado.violations.filter(
    (v) => v.impact !== 'serious' && v.impact !== 'critical'
  )
  if (leves.length > 0) {
    console.log(
      `[a11y] ${contexto}: ${leves.length} violação(ões) leve(s):`,
      leves.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}`).join(', ')
    )
  }

  expect(
    graves.map((v) => ({
      id: v.id,
      impact: v.impact,
      descricao: v.description,
      alvos: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
      // O HTML do nó economiza uma rodada de investigação: o seletor gerado
      // usa hashes de CSS Module e sozinho não diz qual elemento é.
      html: v.nodes.slice(0, 2).map((n) => n.html.slice(0, 200))
    })),
    `violações graves em ${contexto}`
  ).toEqual([])
}

test.describe('Acessibilidade (axe-core)', () => {
  for (const pagina of PAGINAS) {
    test(`${pagina.link}: sem violações serious ou critical`, async ({ app }) => {
      const page = await app.firstWindow()
      await page.waitForLoadState('domcontentloaded')

      await page.getByRole('link', { name: pagina.link }).click()
      await expect(page.getByRole('heading', { name: pagina.heading, exact: true })).toBeVisible()

      await varrer(page, `${pagina.link} (base vazia)`)
    })
  }
})

/**
 * A varredura acima roda com a base VAZIA — foi assim que o `ConfirmDialog` sem
 * focus trap e os `<th onClick>` sem teclado passaram batido por tanto tempo.
 * Tabela, gráfico, badge de status e barra de orçamento só existem com dados,
 * e modal nenhum abre sozinho.
 */
test.describe('Acessibilidade (axe-core) — com dados', () => {
  for (const pagina of PAGINAS) {
    test(`${pagina.link}: sem violações serious ou critical`, async ({ app }) => {
      const { page } = await semear(app)

      await page.getByRole('link', { name: pagina.link }).click()
      await expect(page.getByRole('heading', { name: pagina.heading, exact: true })).toBeVisible()

      await varrer(page, `${pagina.link} (com dados)`)
    })
  }
})

test.describe('Acessibilidade (axe-core) — modais abertos', () => {
  test('ConfirmDialog de exclusão', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Saídas' }).click()

    const linha = page.getByRole('row').filter({ hasText: 'Feira no Pix' })
    await acionarNoMenuDaLinha(page, linha, 'Excluir')
    await expect(page.getByRole('dialog')).toBeVisible()

    await varrer(page, 'ConfirmDialog')
  })

  test('modal de nota e tags', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Saídas' }).click()

    const linha = page.getByRole('row').filter({ hasText: 'Feira no Pix' })
    await acionarNoMenuDaLinha(page, linha, 'Nota/Tags')
    await expect(page.getByRole('dialog', { name: 'Nota e tags' })).toBeVisible()

    await varrer(page, 'NotaETagsModal')
  })

  test('modal de edição de despesa', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Saídas' }).click()

    const linha = page.getByRole('row').filter({ hasText: 'Feira no Pix' })
    await linha.getByRole('button', { name: 'Editar', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Editar despesa' })).toBeVisible()

    await varrer(page, 'EditarDespesaModal')
  })

  test('modal de marcar recebido', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Rendas' }).click()

    await page.getByRole('button', { name: 'Marcar recebido' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Marcar recebimento' })).toBeVisible()

    await varrer(page, 'MarcarRecebidoModal')
  })

  test('menu de ações da linha aberto', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Saídas' }).click()

    const linha = page.getByRole('row').filter({ hasText: 'Feira no Pix' })
    await linha.getByRole('button', { name: /^Mais ações/ }).click()
    await expect(page.getByRole('menu')).toBeVisible()

    await varrer(page, 'RowActions (menu aberto)')
  })
})

/**
 * Os estados finais do ciclo de vida da fatura — Fechada e Paga — nunca tinham
 * sido varridos. O `semear` cria faturas mas não fecha nem paga nenhuma, então
 * os badges desses dois estados (e o de Projeção, que depende de fatura
 * fechada) não existiam na tela durante o gate.
 *
 * Foi o que escondeu o contraste de 4,28:1 do badge "Paga" — `--paid` sobre
 * `--income-bg`, abaixo dos 4,5 do WCAG AA para texto pequeno. Mesma mecânica
 * do `--pending`, que só apareceu quando a varredura passou a rodar com dados.
 *
 * Só as duas telas onde os badges de fatura aparecem: Faturas, que lista o
 * ciclo por cartão, e Visão mensal, que resume as faturas do mês.
 */
test.describe('Acessibilidade (axe-core) — ciclo de vida da fatura', () => {
  for (const pagina of [
    { link: 'Faturas', heading: 'Faturas' },
    { link: 'Visão mensal', heading: 'Visão mensal' }
  ] as const) {
    test(`${pagina.link}: badges Fechada e Paga sem violações`, async ({ app }) => {
      const { page } = await semear(app)
      await levarFaturasAoFimDoCiclo(page)

      await page.getByRole('link', { name: pagina.link }).click()
      await expect(page.getByRole('heading', { name: pagina.heading, exact: true })).toBeVisible()

      await varrer(page, `${pagina.link} (ciclo de vida)`)
    })
  }
})

/**
 * Pagamento parcial (RF-FAT-07). A faixa com "Falta pagar", a lista de
 * pagamentos, a linha de contexto do trilho e o diálogo de registro só existem
 * com um dado que o `semear` não cria — a mesma mecânica que escondeu os três
 * defeitos de contraste anteriores.
 */
test.describe('Acessibilidade (axe-core) — pagamento parcial', () => {
  test('Faturas com pagamento parcial: sem violações serious ou critical', async ({ app }) => {
    const { page } = await semear(app)
    await registrarPagamentoParcialNaSemente(page)

    await page.getByRole('link', { name: 'Faturas' }).click()
    await expect(page.getByRole('region', { name: 'Pagamentos parciais' })).toBeVisible()

    await varrer(page, 'Faturas (pagamento parcial)')
  })

  test('diálogo de pagamento parcial', async ({ app }) => {
    const { page } = await semear(app)
    await page.getByRole('link', { name: 'Faturas' }).click()

    await page.getByRole('button', { name: 'Registrar pagamento parcial' }).click()
    await expect(page.getByRole('dialog', { name: 'Registrar pagamento parcial' })).toBeVisible()

    await varrer(page, 'RegistrarPagamentoParcialModal')
  })

  // A nota "já pagos" do hero, o "de R$ total" do card e o "a pagar" da agenda
  // só existem no mês de uma fatura com pagamento parcial.
  test('Visão mensal com pagamento parcial: sem violações serious ou critical', async ({ app }) => {
    const { page } = await semear(app)
    const mes = await registrarPagamentoParcialNaSemente(page)

    await page.getByRole('link', { name: 'Visão mensal' }).click()
    await page.getByLabel('Mês', { exact: true }).fill(mes)
    // `\s`: a nota usa espaço não-quebrável entre "já" e "pagos".
    await expect(page.getByText(/já\spagos/)).toBeVisible()

    await varrer(page, 'Visão mensal (pagamento parcial)')
  })
})

test.describe('Acessibilidade (axe-core) — Caixa ativo', () => {
  test('Caixa com hero, agendados e extrato: sem violações serious ou critical', async ({
    app
  }) => {
    const { page } = await semear(app)
    await ativarCaixaNaSemente(page)

    await page.getByRole('link', { name: 'Caixa' }).click()
    await expect(page.getByRole('region', { name: 'Saldo hoje' })).toBeVisible()

    await varrer(page, 'Caixa (ativo)')
  })

  test('modal de nova movimentação do Caixa', async ({ app }) => {
    const { page } = await semear(app)
    await ativarCaixaNaSemente(page)

    await page.getByRole('link', { name: 'Caixa' }).click()
    await page.getByRole('button', { name: 'Nova movimentação' }).click()
    await expect(page.getByRole('dialog', { name: 'Nova movimentação' })).toBeVisible()

    await varrer(page, 'NovaMovimentacaoModal')
  })

  test('modal de conciliação de saldo do Caixa', async ({ app }) => {
    const { page } = await semear(app)
    await ativarCaixaNaSemente(page)

    await page.getByRole('link', { name: 'Caixa' }).click()
    await page.getByRole('button', { name: 'Conciliar saldo' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Conciliar saldo' })
    await expect(dialogo).toBeVisible()
    await dialogo.getByLabel(/Saldo atual no banco/).fill('1200,00')

    await varrer(page, 'ConciliarSaldoModal')
  })

  test('Visão mensal com indicador de Caixa ativo: sem violações serious ou critical', async ({
    app
  }) => {
    const { page } = await semear(app)
    await ativarCaixaNaSemente(page)

    await page.getByRole('link', { name: 'Visão mensal' }).click()
    await expect(page.getByRole('region', { name: 'Em caixa hoje' })).toBeVisible()

    await varrer(page, 'Visão mensal (Caixa ativo)')
  })

  test('Simulação com Caixa ativo (modo Saldo do caixa): sem violações serious ou critical', async ({
    app
  }) => {
    const { page } = await semear(app)
    await ativarCaixaNaSemente(page)

    await page.getByRole('link', { name: 'Simulação' }).click()
    await page.getByRole('radio', { name: 'Saldo do caixa' }).click()
    await expect(page.getByText('saldo em conta hoje (Caixa)')).toBeVisible()

    await varrer(page, 'Simulação (Caixa ativo)')
  })
})
