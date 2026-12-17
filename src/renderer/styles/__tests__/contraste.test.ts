import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CORES_DE_CATEGORIA } from '../../features/categorias/cores-de-categoria'

/**
 * Guard de contraste: todo par texto/superfície que o axe mede precisa passar
 * no WCAG AA, em TODOS os temas definidos em tokens.css.
 *
 * Existe porque o axe só enxerga o que está na tela. Três defeitos de contraste
 * já passaram batido pelo mesmo buraco — `--ink-3`, `--pending` e `--paid` —, e
 * o último ficou escondido por mais tempo que os outros: o badge "Paga" exige
 * uma fatura fechada E paga, e o seed do E2E nunca criava nenhuma. Aqui os
 * pares são conferidos por cálculo, sem depender de a tela ter o dado.
 *
 * Não substitui o axe: ele pega o que está montado de verdade, inclusive
 * combinações que ninguém listou aqui. Os dois se cobrem em buracos diferentes.
 */

const AQUI = dirname(fileURLToPath(import.meta.url))
const TOKENS_CSS = join(AQUI, '..', 'tokens.css')

/** Luminância relativa (WCAG 2.x). */
function luminancia(hex: string): number {
  const s = hex.replace('#', '')
  const canais = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)
  const linear = canais.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

export function razaoDeContraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (escuro + 0.05)
}

const SEM_COMENTARIOS = /\/\*[\s\S]*?\*\//g
const HEX_PURO = /^#[0-9a-fA-F]{6}$/

/**
 * Lê as custom properties de um bloco. O fecha-chaves é procurado no início de
 * linha porque é assim que o arquivo é formatado pelo Prettier, e comentários
 * saem antes para não doarem falsos positivos ao regex de propriedade.
 */
function lerBloco(css: string, seletor: RegExp): Map<string, string> {
  const limpo = css.replace(SEM_COMENTARIOS, '')
  const achado = limpo.match(seletor)
  if (achado?.index === undefined) return new Map()
  const abre = limpo.indexOf('{', achado.index)
  const fecha = limpo.indexOf('\n}', abre)
  const corpo = limpo.slice(abre + 1, fecha)

  const tokens = new Map<string, string>()
  for (const m of corpo.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(m[1], m[2].trim())
  }
  return tokens
}

/**
 * Aspas simples, duplas ou nenhuma. O Prettier hoje deixa simples, mas casar o
 * seletor por string literal transformaria uma reformatação em guard que passa
 * sem conferir nada — modo de falha pior que não ter guard.
 */
const SELETOR_ESCURO = /\[data-theme\s*=\s*['"]?escuro['"]?\s*\]/

/**
 * Temas encontrados no arquivo. O escuro só redefine valores, então herda o
 * claro por baixo — e é justamente por herdar que um token esquecido lá vira
 * uma cor clara sobre fundo escuro em vez de sumir sem deixar rastro.
 */
function lerTemas(): Map<string, Map<string, string>> {
  const css = readFileSync(TOKENS_CSS, 'utf8')
  const claro = lerBloco(css, /:root/)
  const escuro = lerBloco(css, SELETOR_ESCURO)

  return new Map([
    ['claro', claro],
    ['escuro', new Map([...claro, ...escuro])]
  ])
}

/** [texto, superfície, mínimo, o que é na tela] */
const PARES: ReadonlyArray<readonly [string, string, number, string]> = [
  ['--ink', '--bg', 4.5, 'corpo sobre o fundo da página'],
  ['--ink', '--bg-elev', 4.5, 'corpo sobre card'],
  ['--ink-2', '--bg', 4.5, 'texto secundário'],
  // Categoria, origem e data nas linhas de Saídas: o tom secundário passou a
  // ser o de quase toda célula de tabela, e o par não era conferido.
  ['--ink-2', '--bg-elev', 4.5, 'texto secundário sobre card'],
  ['--ink-3', '--bg', 4.5, 'texto terciário sobre o fundo'],
  ['--ink-3', '--bg-elev', 4.5, 'texto terciário sobre card'],
  ['--ink-3', '--bg-sunk', 4.5, 'texto terciário na sidebar e no thead'],
  ['--on-brand', '--brand', 4.5, 'rótulo do botão primário e do item ativo'],
  ['--on-forest', '--forest', 4.5, 'número do hero'],
  ['--on-forest-2', '--forest', 4.5, 'apoio do hero'],
  ['--fatia-faturas', '--forest', 4.5, 'valor negativo em destaque no hero'],
  ['--income', '--income-bg', 4.5, 'badge de entrada'],
  ['--paid', '--income-bg', 4.5, 'badge "Paga"'],
  ['--pending', '--pending-bg', 4.5, 'badge "Aberta"'],
  ['--expense', '--expense-bg', 4.5, 'badge de saída'],
  ['--closed', '--closed-bg', 4.5, 'badge "Fechada" e "Projeção"'],
  ['--ink-3', '--bg-sunk', 4.5, 'badge "Arquivada"'],
  ['--income', '--bg', 4.5, 'valor de entrada sobre o fundo'],
  ['--expense', '--bg', 4.5, 'valor de saída sobre o fundo'],
  ['--income', '--bg-elev', 4.5, 'valor de entrada sobre card'],
  ['--expense', '--bg-elev', 4.5, 'valor de saída sobre card'],
  // "fecha em N dias" e "vence em N dias" já usavam este par, e o axe os vê
  // quando o prazo está perto. O aviso de pago a mais (RN-10) usa o mesmo tom e
  // só existe quando uma despesa é excluída depois do pagamento: a varredura
  // nunca o encontra, então o par é conferido aqui.
  ['--pending', '--bg-elev', 4.5, 'aviso de prazo próximo e de pago a mais sobre card'],
  ['--ink', '--pending-bg', 4.5, 'texto principal em banner de atenção'],
  ['--ink-2', '--pending-bg', 4.5, 'texto secundário e ação em banner de atenção'],
  // Fatias são superfície, não texto: o mínimo de componente gráfico é 3:1.
  ['--fatia-entradas', '--forest', 3, 'fatia de entradas na barra do hero'],
  ['--fatia-faturas', '--forest', 3, 'fatia de faturas na barra do hero'],
  ['--fatia-fora-cartao', '--forest', 3, 'fatia de fora do cartão na barra do hero'],
  ['--fatia-outros', '--bg-elev', 3, 'fatia "Outros" da pizza de categorias sobre card']
]

/** Um token "carrega cor" se o valor tem hex ou rgb()/rgba() literal. */
const CARREGA_COR = /#[0-9a-fA-F]{3,8}\b|rgba?\(/

/**
 * Tokens que herdam do claro DE PROPÓSITO, com o motivo. Qualquer outro token
 * de cor precisa de contraparte no escuro — herdar por esquecimento é como um
 * badge acaba com tinta clara sobre superfície clara.
 */
const HERANCA_DELIBERADA = new Map([
  ['--fatia-entradas', 'calibrada para fundo escuro; o hero é escuro nos dois temas'],
  ['--fatia-faturas', 'idem'],
  ['--fatia-fora-cartao', 'idem']
])

describe('paridade entre os temas', () => {
  it('todo token de cor do tema claro tem contraparte no escuro', () => {
    const css = readFileSync(TOKENS_CSS, 'utf8')
    const claro = lerBloco(css, /:root/)
    const escuro = lerBloco(css, SELETOR_ESCURO)

    expect(
      escuro.size,
      'O bloco [data-theme="escuro"] sumiu de tokens.css, ou o seletor mudou de ' +
        'forma que o guard não reconhece. Sem ele, o teste de contraste do tema ' +
        'escuro estaria conferindo a paleta clara e passando à toa.'
    ).toBeGreaterThan(0)

    const semContraparte: string[] = []
    for (const [token, valor] of claro) {
      if (!CARREGA_COR.test(valor)) continue
      if (HERANCA_DELIBERADA.has(token)) continue
      if (!escuro.has(token)) semContraparte.push(`${token}: ${valor}`)
    }

    expect(
      semContraparte,
      'Tokens de cor sem valor no tema escuro. Defina em [data-theme="escuro"], ' +
        'ou registre em HERANCA_DELIBERADA com o motivo:\n' +
        semContraparte.join('\n')
    ).toEqual([])
  })

  it('não define no escuro token que o claro não tem', () => {
    const css = readFileSync(TOKENS_CSS, 'utf8')
    const claro = lerBloco(css, /:root/)
    const escuro = lerBloco(css, SELETOR_ESCURO)

    // color-scheme não é custom property e não entra na varredura.
    const orfaos = [...escuro.keys()].filter((t) => !claro.has(t))

    expect(
      orfaos,
      `Token que só existe no tema escuro:\n${orfaos.join('\n')}\n` +
        'O :root é a definição da paleta — cor cuja única definição estivesse ' +
        'atrás de [data-theme] simplesmente não existiria no tema claro.'
    ).toEqual([])
  })
})

describe('contraste da paleta', () => {
  const temas = lerTemas()

  for (const [nomeDoTema, tokens] of temas) {
    describe(`tema ${nomeDoTema}`, () => {
      it('todo par de texto e superfície passa no WCAG AA', () => {
        const reprovados: string[] = []

        for (const [textoToken, fundoToken, minimo, oQueE] of PARES) {
          const texto = tokens.get(textoToken)
          const fundo = tokens.get(fundoToken)

          expect(texto, `${textoToken} não está definido no tema ${nomeDoTema}`).toBeDefined()
          expect(fundo, `${fundoToken} não está definido no tema ${nomeDoTema}`).toBeDefined()
          if (!HEX_PURO.test(texto!) || !HEX_PURO.test(fundo!)) continue

          const razao = razaoDeContraste(texto!, fundo!)
          if (razao < minimo) {
            reprovados.push(
              `${oQueE}: ${razao.toFixed(2)}:1 (mínimo ${minimo}) ` +
                `— ${textoToken} ${texto} sobre ${fundoToken} ${fundo}`
            )
          }
        }

        expect(
          reprovados,
          `Contraste abaixo do WCAG AA no tema ${nomeDoTema}:\n${reprovados.join('\n')}`
        ).toEqual([])
      })
    })
  }
})

/**
 * Croma em OKLCH. Abaixo de 0,10 a cor se lê como cinza: deixa de identificar a
 * categoria e se confunde com a fatia "Outros" da pizza, que é cinza de propósito.
 */
function croma(hex: string): number {
  const s = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(s.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const k = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * k
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * k
  return Math.hypot(a, bb)
}

/**
 * A categoria guarda UMA cor para os dois temas, e ela vira fatia da pizza,
 * barra do ranking e bolinha nas listas — sempre sobre card. Até nov/2026 a
 * sugestão padrão era `#0f1a14`, a própria tinta do texto, que no tema escuro
 * fazia 1,06:1 contra o card e sumia.
 */
describe('sugestões de cor de categoria', () => {
  for (const [nomeDoTema, tokens] of lerTemas()) {
    it(`toda sugestão passa 3:1 sobre o card no tema ${nomeDoTema}`, () => {
      const card = tokens.get('--bg-elev')
      expect(card, `--bg-elev não está definido no tema ${nomeDoTema}`).toMatch(HEX_PURO)

      const reprovadas = CORES_DE_CATEGORIA.map((cor) => ({
        ...cor,
        razao: razaoDeContraste(cor.hex, card!)
      }))
        .filter((cor) => cor.razao < 3)
        .map((cor) => `${cor.nome} ${cor.hex}: ${cor.razao.toFixed(2)}:1`)

      expect(
        reprovadas,
        `Sugestões abaixo de 3:1 sobre o card ${card} no tema ${nomeDoTema}:\n` +
          reprovadas.join('\n')
      ).toEqual([])
    })
  }

  it('nenhuma sugestão se lê como cinza', () => {
    const cinzas = CORES_DE_CATEGORIA.filter((cor) => croma(cor.hex) < 0.1).map(
      (cor) => `${cor.nome} ${cor.hex}: croma ${croma(cor.hex).toFixed(3)}`
    )

    expect(cinzas, `Sugestões com croma abaixo de 0,10:\n${cinzas.join('\n')}`).toEqual([])
  })

  it('não repete cor', () => {
    const hexes = CORES_DE_CATEGORIA.map((cor) => cor.hex.toLowerCase())

    expect(new Set(hexes).size).toBe(hexes.length)
  })
})
