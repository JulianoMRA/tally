import { z } from 'zod'
import { dataIsoSchema } from './date-schema'

// Validacao do arquivo de exportacao/importacao. Cada tabela tem um schema de
// linha com as colunas do schema atual (tipos, enums, faixas); colunas extras
// passam adiante (looseObject) para tolerar exports de schemas futuros — a
// insercao usa apenas as colunas reais e as constraints do SQLite fecham a
// ultima linha de defesa dentro da transacao.

const idSchema = z.number().int().positive()
const centavosSchema = z.number().int().min(0)
const flag01Schema = z.union([z.literal(0), z.literal(1)])
const diaDoMesSchema = z.number().int().min(1).max(31)
const mesReferenciaSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'mes_referencia deve ser YYYY-MM com mes 01..12')
const timestampSchema = z.string().min(1)

const cartaoRowSchema = z.looseObject({
  id: idSchema,
  nome: z.string().min(1),
  dia_fechamento: diaDoMesSchema,
  dia_vencimento: diaDoMesSchema,
  cor: z.string().min(1),
  ativo: flag01Schema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const categoriaRowSchema = z.looseObject({
  id: idSchema,
  nome: z.string().min(1),
  cor: z.string().min(1),
  ativo: flag01Schema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const orcamentoRowSchema = z.looseObject({
  id: idSchema,
  categoria_id: idSchema,
  mes_referencia: mesReferenciaSchema.nullable(),
  valor_limite_centavos: centavosSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const despesaRowSchema = z.looseObject({
  id: idSchema,
  descricao: z.string().min(1),
  categoria_id: idSchema,
  tipo: z.enum(['Unica', 'Parcelada', 'Assinatura']),
  forma_pagamento: z.enum(['Credito', 'Debito', 'Pix', 'Dinheiro']),
  cartao_id: idSchema.nullable(),
  valor_centavos: centavosSchema,
  total_parcelas: z.number().int().positive().nullable(),
  data_compra: dataIsoSchema,
  nota: z.string().nullable().optional(),
  ativa: flag01Schema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const tagRowSchema = z.looseObject({
  id: idSchema,
  nome: z.string().min(1),
  created_at: timestampSchema
})

const despesaTagRowSchema = z.looseObject({
  despesa_id: idSchema,
  tag_id: idSchema
})

const faturaRowSchema = z.looseObject({
  id: idSchema,
  cartao_id: idSchema,
  mes_referencia: mesReferenciaSchema,
  data_fechamento: dataIsoSchema,
  data_vencimento: dataIsoSchema,
  status: z.enum(['Aberta', 'Fechada', 'Paga']),
  data_pagamento: dataIsoSchema.nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const parcelaRowSchema = z.looseObject({
  id: idSchema,
  despesa_id: idSchema,
  fatura_id: idSchema.nullable(),
  numero: z.number().int().positive(),
  total: z.number().int().positive().nullable(),
  valor_centavos: centavosSchema,
  data_referencia: dataIsoSchema,
  status: z.enum(['Pendente', 'Paga']),
  data_pagamento: dataIsoSchema.nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const rendaRowSchema = z.looseObject({
  id: idSchema,
  nome: z.string().min(1),
  tipo: z.enum(['Avulsa', 'Recorrente']),
  valor_padrao_centavos: centavosSchema,
  dia_esperado: diaDoMesSchema.nullable(),
  ativa: flag01Schema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const recebimentoRowSchema = z.looseObject({
  id: idSchema,
  renda_id: idSchema.nullable(),
  valor_centavos: centavosSchema,
  data_esperada: dataIsoSchema,
  data_recebida: dataIsoSchema.nullable(),
  status: z.enum(['Esperado', 'Recebido']),
  created_at: timestampSchema,
  updated_at: timestampSchema
})

// `positive`, e não o `centavosSchema` das outras tabelas (min 0): pagamento
// parcial de zero não existe — o CHECK da 0015 é `> 0`. A data passa pelo
// `dataIsoSchema` porque o CHECK do banco confere só o formato, e 30/02
// entraria pela importação.
const pagamentoParcialRowSchema = z.looseObject({
  id: idSchema,
  fatura_id: idSchema,
  valor_centavos: z.number().int().positive(),
  data_pagamento: dataIsoSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

// Tabelas da migration 0016 (RN-11 — Caixa).
// `saldo_inicial_centavos` aceita inteiro negativo (marco de ativação em conta
// no vermelho). Já `movimentacao_caixa.valor_centavos` exige positivo (> 0),
// preservando o invariante de que o sinal vem da `direcao`.
const caixaConfigRowSchema = z.looseObject({
  id: z.literal(1),
  saldo_inicial_centavos: z.number().int(),
  data_inicio: dataIsoSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema
})

const movimentacaoCaixaRowSchema = z.looseObject({
  id: idSchema,
  direcao: z.enum(['Entrada', 'Saida']),
  origem: z.enum(['Manual', 'Ajuste', 'Recebimento', 'Fatura', 'PagamentoParcial', 'Despesa']),
  valor_centavos: z.number().int().positive(),
  data_movimentacao: dataIsoSchema,
  descricao: z.string().nullable(),
  recebimento_id: idSchema.nullable(),
  fatura_id: idSchema.nullable(),
  pagamento_parcial_id: idSchema.nullable(),
  parcela_id: idSchema.nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema
})

export const exportPayloadSchema = z.object({
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  app: z.object({
    name: z.string(),
    schemaVersion: z.string()
  }),
  tables: z.object({
    cartao: z.array(cartaoRowSchema),
    categoria: z.array(categoriaRowSchema),
    orcamento: z.array(orcamentoRowSchema),
    despesa: z.array(despesaRowSchema),
    fatura: z.array(faturaRowSchema),
    parcela: z.array(parcelaRowSchema),
    renda: z.array(rendaRowSchema),
    recebimento: z.array(recebimentoRowSchema),
    // Tabelas da fase 11. `default([])` mantém importável um export antigo que
    // não as tinha (formatVersion segue 1).
    tag: z.array(tagRowSchema).default([]),
    despesa_tag: z.array(despesaTagRowSchema).default([]),
    // Tabela da migration 0015 (RN-10). Mesmo `default([])`, pelo mesmo motivo.
    pagamento_parcial: z.array(pagamentoParcialRowSchema).default([]),
    // Tabelas da migration 0016 (RN-11). Mesmo `default([])` para compatibilidade retroativa.
    caixa_config: z.array(caixaConfigRowSchema).default([]),
    movimentacao_caixa: z.array(movimentacaoCaixaRowSchema).default([])
  })
})

export type ExportPayload = z.infer<typeof exportPayloadSchema>
