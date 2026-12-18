import type { Cartao } from '../entities/cartao'
import {
  calcularReferenciaFaturaDaCompra,
  formatarMesReferencia,
  type FaturaExistenteParaCalculo
} from './calcular-fatura-da-compra'
import { mesReferenciaParaData, proxMesReferencia } from './mes-referencia'

export type ParcelaPlanejada = {
  numero: number
  total: number
  dataReferencia: string
  valorCentavos: number
}

export type GerarParcelasInput = {
  cartao: Cartao
  dataCompra: string
  totalParcelas: number
  parcelaInicial?: number
  valorTotalCentavos: number
  faturasExistentes?: readonly FaturaExistenteParaCalculo[]
}

function distribuirCentavos(total: number, n: number): number[] {
  const base = Math.floor(total / n)
  const resto = total - base * n
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? base : base + resto))
}

export function gerarParcelas(input: GerarParcelasInput): ParcelaPlanejada[] {
  const {
    cartao,
    dataCompra,
    totalParcelas,
    parcelaInicial = 1,
    valorTotalCentavos,
    faturasExistentes
  } = input

  if (!Number.isInteger(totalParcelas) || totalParcelas < 1) {
    throw new Error(`totalParcelas deve ser >= 1, recebido: ${totalParcelas}`)
  }
  if (!Number.isInteger(parcelaInicial) || parcelaInicial < 1) {
    throw new Error(`parcelaInicial deve ser >= 1, recebido: ${parcelaInicial}`)
  }
  if (parcelaInicial > totalParcelas) {
    throw new Error(
      `parcelaInicial (${parcelaInicial}) não pode ser maior que totalParcelas (${totalParcelas})`
    )
  }
  if (valorTotalCentavos <= 0) {
    throw new Error(`valorTotalCentavos deve ser > 0, recebido: ${valorTotalCentavos}`)
  }

  const quantidade = totalParcelas - parcelaInicial + 1
  const valores = distribuirCentavos(valorTotalCentavos, quantidade)

  const primeiraRef = formatarMesReferencia(
    calcularReferenciaFaturaDaCompra(dataCompra, cartao.diaFechamento, faturasExistentes)
  )

  const parcelas: ParcelaPlanejada[] = []
  let mesRef = primeiraRef

  for (let i = 0; i < quantidade; i++) {
    parcelas.push({
      numero: parcelaInicial + i,
      total: totalParcelas,
      dataReferencia: mesReferenciaParaData(mesRef),
      valorCentavos: valores[i]
    })
    mesRef = proxMesReferencia(mesRef)
  }

  return parcelas
}
