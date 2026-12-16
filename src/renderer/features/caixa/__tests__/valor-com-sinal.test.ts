import { describe, it, expect } from 'vitest'
import { ehValorValido, parseCentavos } from '../../../lib/dinheiro'
import { ehValorComSinalValido, parseCentavosComSinal } from '../valor-com-sinal'

describe('valor-com-sinal (Caixa)', () => {
  it('interpreta zero, positivos e negativos com vírgula ou ponto', () => {
    expect(parseCentavosComSinal('0')).toBe(0)
    expect(parseCentavosComSinal('0,00')).toBe(0)
    expect(parseCentavosComSinal('-0,00')).toBe(0)
    expect(Object.is(parseCentavosComSinal('-0,00'), -0)).toBe(false)
    expect(parseCentavosComSinal('1200,50')).toBe(120050)
    expect(parseCentavosComSinal('1.200,50')).toBe(120050)
    expect(parseCentavosComSinal('+250,00')).toBe(25000)
    expect(parseCentavosComSinal('-150,25')).toBe(-15025)
    expect(parseCentavosComSinal('−1.500,00')).toBe(-150000)
    expect(parseCentavosComSinal(' - 80 ')).toBe(-8000)
  })

  it('recusa textos vazios, sinais isolados ou formatos inválidos', () => {
    for (const invalido of ['', '   ', '-', '−', '+', '--10', '-abc', '12,345', '10-']) {
      expect(ehValorComSinalValido(invalido), invalido).toBe(false)
      expect(parseCentavosComSinal(invalido), invalido).toBeNull()
    }
  })

  it('mantém o parseCentavos compartilhado recusando sinal negativo', () => {
    expect(ehValorValido('-10,00')).toBe(false)
    expect(() => parseCentavos('-10,00')).toThrow()
  })
})
