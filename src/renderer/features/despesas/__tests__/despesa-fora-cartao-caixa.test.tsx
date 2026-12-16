// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Cartao } from '@domain/entities/cartao'
import type { Categoria } from '@domain/entities/categoria'
import { ToastProvider } from '../../../components/ui'
import { cartao, categoria } from '../../../__tests__/__fixtures__/builders'
import { DespesaForm } from '../DespesaForm'
import SaidasPage from '../../saidas/SaidasPage'

const CARTOES = [
  { id: 1, nome: 'Inter', diaFechamento: 5, diaVencimento: 12, cor: '#a88454', ativo: true }
] as unknown as Cartao[]

const CATEGORIAS = [{ id: 7, nome: 'Casa', cor: '#3f6e47', ativo: true }] as unknown as Categoria[]

function montar(overrides: Partial<Parameters<typeof DespesaForm>[0]> = {}) {
  const onSalvarUnicaForaCartao = vi.fn().mockResolvedValue(undefined)
  render(
    <DespesaForm
      cartoes={CARTOES}
      categorias={CATEGORIAS}
      onSalvarUnica={vi.fn()}
      onSalvarUnicaForaCartao={onSalvarUnicaForaCartao}
      onSalvarParcelada={vi.fn()}
      onSalvarEmAndamento={vi.fn()}
      onSalvarAssinatura={vi.fn()}
      onSalvarAssinaturaForaCartao={vi.fn()}
      {...overrides}
    />
  )
  return { onSalvarUnicaForaCartao }
}

describe('DespesaForm — compra única fora de cartão "Já pago" e dicas do Caixa (R8)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 29, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
    cleanup()
  })

  it('Pix e Débito exibem checkbox "Já pago" marcado por padrão quando dataCompra <= hoje', async () => {
    const user = userEvent.setup({ delay: null })
    const { onSalvarUnicaForaCartao } = montar()

    await user.click(screen.getByRole('radio', { name: 'Pix' }))
    const checkbox = screen.getByLabelText('Já pago') as HTMLInputElement
    expect(checkbox.checked).toBe(true)

    await user.type(screen.getByLabelText(/Descrição/), 'Padaria')
    await user.selectOptions(screen.getByLabelText(/Categoria/), '7')
    await user.type(screen.getByLabelText(/Valor/), '35,00')
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-09-29' } })
    expect(checkbox.checked).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Registrar pix' }))

    expect(onSalvarUnicaForaCartao).toHaveBeenCalledWith(
      expect.objectContaining({ formaPagamento: 'Pix', jaPago: true }),
      expect.anything()
    )
  })

  it('data futura desmarca "Já pago" automaticamente e envia jaPago: false', async () => {
    const user = userEvent.setup({ delay: null })
    const { onSalvarUnicaForaCartao } = montar()

    await user.click(screen.getByRole('radio', { name: 'Débito' }))
    await user.type(screen.getByLabelText(/Descrição/), 'Consulta agendada')
    await user.selectOptions(screen.getByLabelText(/Categoria/), '7')
    await user.type(screen.getByLabelText(/Valor/), '150,00')
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-10-05' } })

    const checkbox = screen.getByLabelText('Já pago') as HTMLInputElement
    expect(checkbox.checked).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Registrar debito' }))

    expect(onSalvarUnicaForaCartao).toHaveBeenCalledWith(
      expect.objectContaining({ formaPagamento: 'Debito', jaPago: false }),
      expect.anything()
    )
  })

  it('com Caixa ativo e Pix/Débito marcado, exibe dica "Desconta do Caixa em DD/MM/AAAA"', async () => {
    const user = userEvent.setup({ delay: null })
    montar({ caixaAtivo: true })

    await user.click(screen.getByRole('radio', { name: 'Pix' }))
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-09-25' } })

    expect(screen.getByText('Desconta do Caixa em 25/09/2026')).toBeTruthy()

    await user.click(screen.getByLabelText('Já pago'))
    expect(screen.queryByText(/Desconta do Caixa/)).toBeNull()
  })

  it('em Dinheiro, mantém "Já pago" e mostra "Dinheiro não movimenta o Caixa" quando Caixa está ativo', async () => {
    const user = userEvent.setup({ delay: null })
    montar({ caixaAtivo: true })

    await user.click(screen.getByRole('radio', { name: 'Dinheiro' }))

    expect(screen.getByLabelText('Já pago')).toBeTruthy()
    expect(screen.getByText('Dinheiro não movimenta o Caixa')).toBeTruthy()
    expect(screen.queryByText(/Desconta do Caixa/)).toBeNull()
  })

  it('sem Caixa ativo, não mostra dicas do Caixa em Pix nem em Dinheiro', async () => {
    const user = userEvent.setup({ delay: null })
    montar({ caixaAtivo: false })

    await user.click(screen.getByRole('radio', { name: 'Pix' }))
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-09-25' } })
    expect(screen.queryByText(/Desconta do Caixa/)).toBeNull()

    await user.click(screen.getByRole('radio', { name: 'Dinheiro' }))
    expect(screen.queryByText(/Dinheiro não movimenta o Caixa/)).toBeNull()
  })
})

describe('SaidasPage — propaga estado do Caixa para o formulário de nova saída (R8)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    cleanup()
  })

  it('quando window.api.caixa.obterResumo retorna ativo, exibe a dica do Caixa no formulário Pix', async () => {
    vi.stubGlobal(
      'window',
      Object.assign(window, {
        api: {
          cartao: { list: vi.fn().mockResolvedValue([cartao({ id: 1, nome: 'Inter' })]) },
          categoria: { list: vi.fn().mockResolvedValue([categoria({ id: 1, nome: 'Mercado' })]) },
          despesa: {
            listarOcorrenciasDoMes: vi.fn().mockResolvedValue([]),
            listarComTags: vi.fn().mockResolvedValue([])
          },
          caixa: {
            obterResumo: vi.fn().mockResolvedValue({
              ativo: true,
              config: {
                id: 1,
                saldoInicialCentavos: 100_000,
                dataInicio: '2026-09-01',
                createdAt: '',
                updatedAt: ''
              }
            })
          }
        }
      })
    )

    render(
      <MemoryRouter>
        <ToastProvider>
          <SaidasPage />
        </ToastProvider>
      </MemoryRouter>
    )
    const user = userEvent.setup({ delay: null })

    await user.click(await screen.findByRole('button', { name: '+ Nova saída' }))
    const painel = screen.getByRole('dialog', { name: 'Nova saída' })
    await user.click(within(painel).getByRole('radio', { name: 'Pix' }))
    fireEvent.change(within(painel).getByLabelText(/Data da compra/), {
      target: { value: '2026-09-20' }
    })

    expect(await within(painel).findByText('Desconta do Caixa em 20/09/2026')).toBeTruthy()
  })
})
