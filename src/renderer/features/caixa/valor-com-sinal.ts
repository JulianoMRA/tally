import { ehValorValido, parseCentavos } from '../../lib/dinheiro'
import { formatBRL } from '../../lib/format-brl'

/**
 * Interpreta um valor monetário em reais que aceita zero e sinal negativo
 * (`AtivarCaixaCard` e `ConciliarSaldoModal`). Delega a parte numérica ao
 * `parseCentavos` compartilhado sem afrouxar o parser de despesas e rendas.
 */
export function parseCentavosComSinal(texto: string): number | null {
  const aparado = texto.trim()
  if (aparado.length === 0) return null

  let negativo = false
  let semSinal = aparado

  if (aparado.startsWith('-') || aparado.startsWith('−')) {
    negativo = true
    semSinal = aparado.slice(1).trim()
  } else if (aparado.startsWith('+')) {
    semSinal = aparado.slice(1).trim()
  }

  if (semSinal.length === 0 || !ehValorValido(semSinal)) return null
  const absoluto = parseCentavos(semSinal)
  if (absoluto === 0) return 0
  return negativo ? -absoluto : absoluto
}

export function ehValorComSinalValido(texto: string): boolean {
  return parseCentavosComSinal(texto) !== null
}

/**
 * Formata uma variação assinada em BRL: `+R$ 100,00`, `-R$ 100,00` ou `R$ 0,00`.
 */
export function formatBRLComSinal(centavos: number): string {
  if (centavos > 0) return `+${formatBRL(centavos)}`
  return formatBRL(centavos)
}
