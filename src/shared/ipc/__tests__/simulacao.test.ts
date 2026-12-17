import { describe, expect, it } from 'vitest'
import {
  MAX_DESCRICAO_SIMULACAO,
  MAX_ITENS_SIMULACAO,
  MAX_REPETICOES_SIMULACAO,
  SIMULACAO_VAZIA,
  baseSimulacaoSchema,
  itemSimulacaoSchema,
  obterSimulacaoInputSchema,
  salvarSimulacaoInputSchema,
  simulacaoDoMesSchema
} from '../simulacao'

describe('schemas IPC de Simulação (RF-SIM)', () => {
  describe('baseSimulacaoSchema', () => {
    it.each(['mes', 'caixa', 'manual'] as const)('aceita modo "%s"', (modo) => {
      expect(baseSimulacaoSchema.parse({ modo, valorManualCentavos: 15000 })).toEqual({
        modo,
        valorManualCentavos: 15000
      })
    })

    it('aceita valorManualCentavos zero', () => {
      expect(baseSimulacaoSchema.parse({ modo: 'caixa', valorManualCentavos: 0 })).toEqual({
        modo: 'caixa',
        valorManualCentavos: 0
      })
    })

    it.each([
      ['modo desconhecido', { modo: 'investimentos', valorManualCentavos: 0 }],
      ['valor manual negativo', { modo: 'manual', valorManualCentavos: -1 }],
      ['valor manual fracionário', { modo: 'manual', valorManualCentavos: 12.5 }],
      ['valor manual ausente', { modo: 'caixa' }]
    ])('rejeita %s', (_caso, entrada) => {
      expect(() => baseSimulacaoSchema.parse(entrada)).toThrow()
    })
  })

  describe('itemSimulacaoSchema', () => {
    const valido = {
      id: 'h1',
      descricao: '  Fim de semana  ',
      valorCentavos: 10000,
      repeticoes: 4,
      tipo: 'saida' as const,
      ativo: true
    }

    it('aceita entrada e saída válidas e faz trim na descrição', () => {
      expect(itemSimulacaoSchema.parse(valido).descricao).toBe('Fim de semana')
      expect(
        itemSimulacaoSchema.parse({ ...valido, tipo: 'entrada', valorCentavos: 0 }).valorCentavos
      ).toBe(0)
    })

    it.each([
      ['descrição vazia', { descricao: '   ' }],
      ['descrição acima do limite', { descricao: 'a'.repeat(MAX_DESCRICAO_SIMULACAO + 1) }],
      ['valor negativo', { valorCentavos: -100 }],
      ['repetições menor que 1', { repeticoes: 0 }],
      ['repetições acima do limite', { repeticoes: MAX_REPETICOES_SIMULACAO + 1 }],
      ['tipo inválido', { tipo: 'neutro' }]
    ])('rejeita %s', (_caso, parcial) => {
      expect(() => itemSimulacaoSchema.parse({ ...valido, ...parcial })).toThrow()
    })
  })

  describe('simulacaoDoMesSchema e canais obter/salvar', () => {
    it('aceita simulação com modo "caixa" preservando valorManualCentavos e hipóteses', () => {
      const payload = {
        mesReferencia: '2026-12',
        simulacao: {
          base: { modo: 'caixa' as const, valorManualCentavos: 35000 },
          itens: [
            {
              id: 'i1',
              descricao: 'Viagem',
              valorCentavos: 20000,
              repeticoes: 1,
              tipo: 'saida' as const,
              ativo: true
            }
          ]
        }
      }

      expect(salvarSimulacaoInputSchema.parse(payload)).toEqual(payload)
      expect(obterSimulacaoInputSchema.parse({ mesReferencia: '2026-12' })).toEqual({
        mesReferencia: '2026-12'
      })
    })

    it('rejeita mês inválido e excesso de hipóteses', () => {
      expect(() => obterSimulacaoInputSchema.parse({ mesReferencia: '2026-13' })).toThrow()
      const itens = Array.from({ length: MAX_ITENS_SIMULACAO + 1 }, (_, i) => ({
        id: `i${i}`,
        descricao: `Item ${i}`,
        valorCentavos: 100,
        repeticoes: 1,
        tipo: 'saida' as const,
        ativo: true
      }))
      expect(() => simulacaoDoMesSchema.parse({ base: SIMULACAO_VAZIA.base, itens })).toThrow(
        /Limite/
      )
    })
  })
})
