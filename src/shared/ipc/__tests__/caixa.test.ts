import { describe, expect, it } from 'vitest'
import {
  MAX_DESCRICAO_MOVIMENTACAO_CAIXA,
  ativarCaixaInputSchema,
  conciliarCaixaInputSchema,
  excluirMovimentacaoManualInputSchema,
  listarExtratoCaixaInputSchema,
  registrarMovimentacaoManualInputSchema
} from '../caixa'

describe('schemas IPC de Caixa', () => {
  describe('ativarCaixaInputSchema', () => {
    it('aceita saldo inicial negativo, zero ou positivo com ou sem dataInicio', () => {
      expect(ativarCaixaInputSchema.parse({ saldoInicialCentavos: -5000 })).toEqual({
        saldoInicialCentavos: -5000
      })
      expect(
        ativarCaixaInputSchema.parse({ saldoInicialCentavos: 0, dataInicio: '2026-12-16' })
      ).toEqual({
        saldoInicialCentavos: 0,
        dataInicio: '2026-12-16'
      })
    })

    it('rejeita saldo não inteiro ou dataInicio inválida', () => {
      expect(() => ativarCaixaInputSchema.parse({ saldoInicialCentavos: 10.5 })).toThrow()
      expect(() =>
        ativarCaixaInputSchema.parse({ saldoInicialCentavos: 0, dataInicio: '2026-02-30' })
      ).toThrow()
    })
  })

  describe('listarExtratoCaixaInputSchema', () => {
    it('aceita YYYY-MM válido e rejeita meses impossíveis', () => {
      expect(listarExtratoCaixaInputSchema.parse({ mesReferencia: '2026-12' })).toEqual({
        mesReferencia: '2026-12'
      })
      expect(() => listarExtratoCaixaInputSchema.parse({ mesReferencia: '2026-00' })).toThrow()
      expect(() => listarExtratoCaixaInputSchema.parse({ mesReferencia: '2026-13' })).toThrow()
      expect(() => listarExtratoCaixaInputSchema.parse({ mesReferencia: '2026-12-01' })).toThrow()
    })
  })

  describe('registrarMovimentacaoManualInputSchema', () => {
    it('aceita Entrada e Saida válidas e faz trim na descrição', () => {
      const parsed = registrarMovimentacaoManualInputSchema.parse({
        direcao: 'Saida',
        valorCentavos: 15000,
        dataMovimentacao: '2026-12-16',
        descricao: '  Saque no banco  '
      })
      expect(parsed.descricao).toBe('Saque no banco')
    })

    it.each([
      ['valor zero', { valorCentavos: 0 }],
      ['valor negativo', { valorCentavos: -100 }],
      ['valor fracionário', { valorCentavos: 10.5 }],
      ['direção inválida', { direcao: 'Neutra' }],
      ['data impossível', { dataMovimentacao: '2026-02-30' }],
      ['descrição vazia', { descricao: '   ' }],
      ['descrição acima do limite', { descricao: 'a'.repeat(MAX_DESCRICAO_MOVIMENTACAO_CAIXA + 1) }]
    ])('rejeita %s', (_caso, campo) => {
      expect(() =>
        registrarMovimentacaoManualInputSchema.parse({
          direcao: 'Entrada',
          valorCentavos: 1000,
          dataMovimentacao: '2026-12-16',
          descricao: 'Depósito',
          ...campo
        })
      ).toThrow()
    })
  })

  describe('conciliarCaixaInputSchema', () => {
    it('aceita saldo negativo, observação opcional ou nula', () => {
      expect(conciliarCaixaInputSchema.parse({ saldoBancoCentavos: -100 })).toEqual({
        saldoBancoCentavos: -100
      })
      expect(
        conciliarCaixaInputSchema.parse({
          saldoBancoCentavos: 5000,
          dataMovimentacao: '2026-12-16',
          observacao: '  Rendimento  '
        })
      ).toEqual({
        saldoBancoCentavos: 5000,
        dataMovimentacao: '2026-12-16',
        observacao: 'Rendimento'
      })
      expect(conciliarCaixaInputSchema.parse({ saldoBancoCentavos: 0, observacao: null })).toEqual({
        saldoBancoCentavos: 0,
        observacao: null
      })
    })

    it('rejeita saldo não inteiro, data inválida ou observação acima do limite', () => {
      expect(() => conciliarCaixaInputSchema.parse({ saldoBancoCentavos: 1.5 })).toThrow()
      expect(() =>
        conciliarCaixaInputSchema.parse({ saldoBancoCentavos: 0, dataMovimentacao: '2026-02-30' })
      ).toThrow()
      expect(() =>
        conciliarCaixaInputSchema.parse({
          saldoBancoCentavos: 0,
          observacao: 'x'.repeat(MAX_DESCRICAO_MOVIMENTACAO_CAIXA + 1)
        })
      ).toThrow()
    })
  })

  describe('excluirMovimentacaoManualInputSchema', () => {
    it('aceita ID inteiro positivo e rejeita zero/negativo/texto', () => {
      expect(excluirMovimentacaoManualInputSchema.parse({ movimentacaoId: 1 })).toEqual({
        movimentacaoId: 1
      })
      expect(() => excluirMovimentacaoManualInputSchema.parse({ movimentacaoId: 0 })).toThrow()
      expect(() => excluirMovimentacaoManualInputSchema.parse({ movimentacaoId: -1 })).toThrow()
      expect(() => excluirMovimentacaoManualInputSchema.parse({ movimentacaoId: '1' })).toThrow()
    })
  })
})
