import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { hojeIsoLocal } from '@shared/datas-locais'
import {
  useForm,
  type FieldErrors,
  type FieldValues,
  type Path,
  type UseFormRegister
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  despesaUnicaCreditoInputSchema,
  despesaParceladaCreditoInputSchema,
  despesaEmAndamentoInputBaseSchema,
  despesaAssinaturaCreditoInputSchema,
  despesaAssinaturaForaCartaoInputSchema,
  despesaUnicaForaCartaoInputSchema,
  parcelaAtualNaoExcedeTotal,
  type DespesaUnicaCreditoInput,
  type DespesaParceladaCreditoInput,
  type DespesaEmAndamentoInput,
  type DespesaAssinaturaCreditoInput,
  type DespesaAssinaturaForaCartaoInput,
  type DespesaUnicaForaCartaoInput,
  type NotaETags
} from '@shared/ipc/despesa'
import type { Cartao } from '@domain/entities/cartao'
import type { Categoria } from '@domain/entities/categoria'
import type { PreenchimentoDespesa } from '../saidas/montar-preenchimento'
import {
  Button,
  Field,
  Input,
  SegmentedControl,
  Select,
  type OpcaoSegmentada
} from '../../components/ui'
import {
  textoPreviaParcelamento,
  valorTotalCentavosParcelada,
  type ModoValorParcela
} from './parcela-valor'
import { PreviaDestino } from './PreviaDestino'
import { EditorNotaETags } from '../saidas/EditorNotaETags'
import { formatarDataIso } from '../../lib/formatar-data'
import { pluralizar } from '../../lib/pluralizar'
import styles from './despesas.module.css'
import { parseCentavos, valorReaisSchema } from '../../lib/dinheiro'

type TipoDespesa = 'unica' | 'parcelada' | 'em-andamento' | 'assinatura'

const MODOS_VALOR: readonly OpcaoSegmentada<ModoValorParcela>[] = [
  { valor: 'total', rotulo: 'Valor total' },
  { valor: 'parcela', rotulo: 'Valor por parcela' }
]

// ──── Única ────────────────────────────────────────────────────
type UniqueValues = Omit<DespesaUnicaCreditoInput, 'valorCentavos'> & { valorReais: string }

const uniqueSchema = despesaUnicaCreditoInputSchema
  .omit({ valorCentavos: true })
  .extend({ valorReais: valorReaisSchema })

// ──── Parcelada ─────────────────────────────────────────────────
type ParceladaValues = Omit<DespesaParceladaCreditoInput, 'valorTotalCentavos'> & {
  valorReais: string
}

const parceladaSchema = despesaParceladaCreditoInputSchema
  .omit({ valorTotalCentavos: true })
  .extend({ valorReais: valorReaisSchema })

// ──── Em andamento ──────────────────────────────────────────────
type EmAndamentoValues = Omit<DespesaEmAndamentoInput, 'valorRestanteCentavos'> & {
  valorReais: string
}

const emAndamentoSchema = despesaEmAndamentoInputBaseSchema
  .omit({ valorRestanteCentavos: true })
  .extend({ valorReais: valorReaisSchema })
  .refine(parcelaAtualNaoExcedeTotal.predicate, parcelaAtualNaoExcedeTotal.params)

// ──── Assinatura ────────────────────────────────────────────────
type AssinaturaValues = Omit<DespesaAssinaturaCreditoInput, 'valorMensalCentavos'> & {
  valorReais: string
}

const assinaturaSchema = despesaAssinaturaCreditoInputSchema
  .omit({ valorMensalCentavos: true })
  .extend({ valorReais: valorReaisSchema })

// ──── Assinatura fora de cartão (RF-DES-16) ─────────────────────
const assinaturaForaCartaoSchema = despesaAssinaturaForaCartaoInputSchema
  .omit({ valorMensalCentavos: true, formaPagamento: true, recorreAte: true })
  // `recorreAte` como string livre aqui, e não a data do contrato: o campo fica
  // vazio quando a duração é "sempre", e a obrigatoriedade no modo "até" é
  // conferida no submit, onde o modo é conhecido.
  .extend({ valorReais: valorReaisSchema, recorreAte: z.string() })

type AssinaturaForaCartaoValues = z.infer<typeof assinaturaForaCartaoSchema>

// ──── Única fora de cartão ──────────────────────────────────────
type UnicaForaCartaoValues = Omit<DespesaUnicaForaCartaoInput, 'valorCentavos'> & {
  valorReais: string
}

const unicaForaCartaoSchema = despesaUnicaForaCartaoInputSchema
  .omit({ valorCentavos: true })
  .extend({ valorReais: valorReaisSchema })

type Props = {
  cartoes: Cartao[]
  categorias: Categoria[]
  preenchimento?: PreenchimentoDespesa
  /** Quando true, exibe as dicas curtas de impacto no Caixa nas despesas fora de cartão. */
  caixaAtivo?: boolean
  // O segundo argumento carrega a nota e as tags digitadas no bloco colapsado,
  // que o DespesaForm injeta: os subformularios nao as conhecem.
  onSalvarUnica: (input: DespesaUnicaCreditoInput, meta: NotaETags) => Promise<void>
  onSalvarUnicaForaCartao: (input: DespesaUnicaForaCartaoInput, meta: NotaETags) => Promise<void>
  onSalvarParcelada: (input: DespesaParceladaCreditoInput, meta: NotaETags) => Promise<void>
  onSalvarEmAndamento: (input: DespesaEmAndamentoInput, meta: NotaETags) => Promise<void>
  onSalvarAssinatura: (input: DespesaAssinaturaCreditoInput, meta: NotaETags) => Promise<void>
  onSalvarAssinaturaForaCartao: (
    input: DespesaAssinaturaForaCartaoInput,
    meta: NotaETags
  ) => Promise<void>
}

type FormaPagamento = 'Credito' | 'Pix' | 'Debito' | 'Dinheiro'

/**
 * A assinatura que os subformularios enxergam: sem o segundo argumento.
 *
 * Quem injeta nota e tags e o `DespesaForm`, via `comNotaETags`. Derivar daqui
 * em vez de repetir o tipo de entrada mantem uma fonte so — mudar o contrato de
 * criacao continua propagando sozinho para os seis.
 */
type SemMeta<F> = F extends (input: infer I, meta: NotaETags) => Promise<void>
  ? (input: I) => Promise<void>
  : never

/**
 * Nota e tags no cadastro (RF-DES-13).
 *
 * Vive em contexto, e não em prop, por causa da forma desta tela: são seis
 * subformulários irmãos, cada um com o seu `<form>` e o seu botão, e o bloco
 * precisa aparecer DENTRO de cada um — logo acima do botão — para não ficar
 * depois dele no documento. Passar `nota`/`tags`/`onChange` por prop custaria
 * quatro entradas a mais em seis listas de props que já são longas.
 *
 * O estado ser único, e não por aba, é decisão: trocar de aba não descarta o
 * que já foi digitado aqui. E o `key={dupSeq}` do chamador remonta o formulário
 * a cada abertura do painel, então não sobra resíduo entre um cadastro e outro.
 */
type ContextoNotaETags = {
  nota: string
  tags: string[]
  setNota: (v: string) => void
  setTags: (v: string[]) => void
}

const NotaETagsContext = createContext<ContextoNotaETags | null>(null)

/**
 * Colapsado por padrão. Nota e tags são metadados opcionais que a maioria dos
 * lançamentos não usa, e abrir os dois campos em todo cadastro cobraria altura
 * de quem só quer registrar a compra. O resumo no rótulo evita ter de expandir
 * para lembrar o que já foi preenchido.
 */
function BlocoNotaETags() {
  const ctx = useContext(NotaETagsContext)
  const [aberto, setAberto] = useState(false)
  if (!ctx) return null

  const preenchidos: string[] = []
  if (ctx.nota.trim().length > 0) preenchidos.push('nota')
  if (ctx.tags.length > 0) {
    preenchidos.push(`${ctx.tags.length} ${pluralizar('tag', ctx.tags.length)}`)
  }
  const resumo = preenchidos.length > 0 ? ` · ${preenchidos.join(', ')}` : ''

  return (
    <div className={styles.notaETagsBloco}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        {aberto ? 'Ocultar' : 'Adicionar'} nota e tags{resumo}
      </Button>

      {aberto && (
        <EditorNotaETags
          nota={ctx.nota}
          tags={ctx.tags}
          onNotaChange={ctx.setNota}
          onTagsChange={ctx.setTags}
          idPrefixo="cadastro-despesa"
        />
      )}
    </div>
  )
}

function CamposComuns<T extends FieldValues>({
  register,
  errors,
  cartoes,
  categorias,
  mostrarCartao = true
}: {
  register: UseFormRegister<T>
  errors: FieldErrors<T>
  cartoes: Cartao[]
  categorias: Categoria[]
  mostrarCartao?: boolean
}) {
  const descricao = 'descricao' as Path<T>
  const categoriaId = 'categoriaId' as Path<T>
  const cartaoId = 'cartaoId' as Path<T>
  const errDescricao = errors.descricao as { message?: string } | undefined
  const errCategoria = errors.categoriaId as { message?: string } | undefined
  const errCartao = errors.cartaoId as { message?: string } | undefined
  return (
    <>
      <Field label="Descrição" error={errDescricao?.message} required>
        <Input
          type="text"
          {...register(descricao)}
          placeholder="Ex: Notebook"
          error={!!errDescricao}
        />
      </Field>

      <div className={styles.fieldRow}>
        <Field label="Categoria" error={errCategoria?.message} required>
          <Select {...register(categoriaId, { valueAsNumber: true })} error={!!errCategoria}>
            <option value="">Selecione…</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        </Field>

        {mostrarCartao && (
          <Field label="Cartão" error={errCartao?.message} required>
            <Select {...register(cartaoId, { valueAsNumber: true })} error={!!errCartao}>
              <option value="">Selecione…</option>
              {cartoes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </>
  )
}

function FormUnicaCredito({
  cartoes,
  categorias,
  onSalvar,
  defaultValues
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  onSalvar: SemMeta<Props['onSalvarUnica']>
  defaultValues?: Partial<UniqueValues>
}) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<UniqueValues>({ resolver: zodResolver(uniqueSchema), defaultValues })

  async function onSubmit(values: UniqueValues) {
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      cartaoId: Number(values.cartaoId),
      valorCentavos: parseCentavos(values.valorReais),
      dataCompra: values.dataCompra
    })
    reset()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns register={register} errors={errors} cartoes={cartoes} categorias={categorias} />

      <div className={styles.fieldRow}>
        <Field label="Valor (R$)" error={errors.valorReais?.message} required>
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Data da compra" error={errors.dataCompra?.message} required>
          <Input type="date" {...register('dataCompra')} error={!!errors.dataCompra} />
        </Field>
      </div>

      <PreviaDestino
        cartoes={cartoes}
        cartaoId={watch('cartaoId')}
        dataCompra={watch('dataCompra')}
      />

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar despesa'}
        </Button>
      </div>
    </form>
  )
}

function FormUnicaForaCartao({
  categorias,
  formaPagamento,
  caixaAtivo = false,
  onSalvar,
  defaultValues
}: {
  categorias: Categoria[]
  formaPagamento: 'Pix' | 'Debito' | 'Dinheiro'
  caixaAtivo?: boolean
  onSalvar: SemMeta<Props['onSalvarUnicaForaCartao']>
  defaultValues?: Partial<UnicaForaCartaoValues>
}) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<UnicaForaCartaoValues>({
    resolver: zodResolver(unicaForaCartaoSchema),
    // categoriaId fica undefined ate o usuario selecionar; zod cobra > 0 no submit
    defaultValues: {
      formaPagamento,
      descricao: '',
      valorReais: '',
      dataCompra: '',
      ...defaultValues
    }
  })

  const dataCompra = watch('dataCompra') ?? ''
  const dataCompraValida = /^\d{4}-\d{2}-\d{2}$/.test(dataCompra)
  const dataFutura = dataCompraValida && dataCompra > hojeIsoLocal()
  const [jaPago, setJaPago] = useState(() => !dataFutura)
  const dataFuturaPrevRef = useRef(dataFutura)

  useEffect(() => {
    if (dataFuturaPrevRef.current !== dataFutura) {
      dataFuturaPrevRef.current = dataFutura
      setJaPago(!dataFutura)
    }
  }, [dataFutura])

  async function onSubmit(values: UnicaForaCartaoValues) {
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      formaPagamento,
      valorCentavos: parseCentavos(values.valorReais),
      dataCompra: values.dataCompra,
      jaPago
    })
    reset()
    dataFuturaPrevRef.current = false
    setJaPago(true)
  }

  const dicaCaixa = !caixaAtivo
    ? null
    : formaPagamento === 'Dinheiro'
      ? 'Dinheiro não movimenta o Caixa'
      : jaPago
        ? dataCompraValida
          ? `Desconta do Caixa em ${formatarDataIso(dataCompra)}`
          : 'Desconta do Caixa na data da compra'
        : null

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns
        register={register}
        errors={errors}
        cartoes={[]}
        categorias={categorias}
        mostrarCartao={false}
      />

      <div className={styles.fieldRow}>
        <Field label="Valor (R$)" error={errors.valorReais?.message} required>
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Data da compra" error={errors.dataCompra?.message} required>
          <Input type="date" {...register('dataCompra')} error={!!errors.dataCompra} />
        </Field>
      </div>

      <div className={styles.caixaOpcao}>
        <label className={styles.checkboxLabel}>
          <input type="checkbox" checked={jaPago} onChange={(e) => setJaPago(e.target.checked)} />
          Já pago
        </label>
        {dicaCaixa && <p className={styles.caixaNota}>{dicaCaixa}</p>}
      </div>

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : `Registrar ${formaPagamento.toLowerCase()}`}
        </Button>
      </div>
    </form>
  )
}

function FormUnica({
  cartoes,
  categorias,
  caixaAtivo,
  onSalvarCredito,
  onSalvarForaCartao,
  formaInicial = 'Credito',
  defaultsCredito,
  defaultsForaCartao
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  caixaAtivo?: boolean
  onSalvarCredito: SemMeta<Props['onSalvarUnica']>
  onSalvarForaCartao: SemMeta<Props['onSalvarUnicaForaCartao']>
  formaInicial?: FormaPagamento
  defaultsCredito?: Partial<UniqueValues>
  defaultsForaCartao?: Partial<UnicaForaCartaoValues>
}) {
  const [forma, setForma] = useState<FormaPagamento>(formaInicial)

  const formaLabels: readonly OpcaoSegmentada<FormaPagamento>[] = [
    { valor: 'Credito', rotulo: 'Crédito' },
    { valor: 'Pix', rotulo: 'Pix' },
    { valor: 'Debito', rotulo: 'Débito' },
    { valor: 'Dinheiro', rotulo: 'Dinheiro' }
  ]

  return (
    <div className={styles.formInner}>
      {/* Cartões, não pílula: a forma de pagamento decide QUAIS CAMPOS existem
          (crédito pede cartão, o resto não), e a pílula compacta escondia isso
          atrás de um controle que parecia um filtro. Ponto 09 do diagnóstico. */}
      <SegmentedControl
        opcoes={formaLabels}
        valor={forma}
        onChange={setForma}
        label="Forma de pagamento"
        variante="cartoes"
      />

      {forma === 'Credito' ? (
        <FormUnicaCredito
          cartoes={cartoes}
          categorias={categorias}
          onSalvar={onSalvarCredito}
          defaultValues={defaultsCredito}
        />
      ) : (
        <FormUnicaForaCartao
          categorias={categorias}
          formaPagamento={forma}
          caixaAtivo={caixaAtivo}
          onSalvar={onSalvarForaCartao}
          defaultValues={defaultsForaCartao}
        />
      )}
    </div>
  )
}

function FormParcelada({
  cartoes,
  categorias,
  onSalvar,
  defaultValues
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  onSalvar: SemMeta<Props['onSalvarParcelada']>
  defaultValues?: Partial<ParceladaValues>
}) {
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<ParceladaValues>({ resolver: zodResolver(parceladaSchema), defaultValues })

  const [modoValor, setModoValor] = useState<ModoValorParcela>('total')
  const valorReais = watch('valorReais') ?? ''
  const totalParcelas = watch('totalParcelas')
  const previewTexto = textoPreviaParcelamento(modoValor, valorReais, Number(totalParcelas))

  async function onSubmit(values: ParceladaValues) {
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      cartaoId: Number(values.cartaoId),
      totalParcelas: Number(values.totalParcelas),
      valorTotalCentavos: valorTotalCentavosParcelada(
        modoValor,
        values.valorReais,
        Number(values.totalParcelas)
      ),
      dataCompra: values.dataCompra
    })
    reset()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns register={register} errors={errors} cartoes={cartoes} categorias={categorias} />

      <SegmentedControl
        opcoes={MODOS_VALOR}
        valor={modoValor}
        onChange={setModoValor}
        label="Como informar o valor"
      />

      <div className={styles.fieldRow}>
        <Field
          label={modoValor === 'total' ? 'Valor total (R$)' : 'Valor por parcela (R$)'}
          error={errors.valorReais?.message}
          required
        >
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Total de parcelas" error={errors.totalParcelas?.message} required>
          <Input
            type="number"
            min={2}
            max={360}
            {...register('totalParcelas', { valueAsNumber: true })}
            placeholder="12"
            error={!!errors.totalParcelas}
          />
        </Field>
      </div>

      {previewTexto && <p className={styles.valorParcela}>{previewTexto}</p>}

      <Field label="Data da compra" error={errors.dataCompra?.message} required>
        <Input type="date" {...register('dataCompra')} error={!!errors.dataCompra} />
      </Field>

      <PreviaDestino
        cartoes={cartoes}
        cartaoId={watch('cartaoId')}
        dataCompra={watch('dataCompra')}
        sujeito="A 1ª parcela"
      />

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar parcelada'}
        </Button>
      </div>
    </form>
  )
}

function FormEmAndamento({
  cartoes,
  categorias,
  onSalvar
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  onSalvar: SemMeta<Props['onSalvarEmAndamento']>
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<EmAndamentoValues>({ resolver: zodResolver(emAndamentoSchema) })

  async function onSubmit(values: EmAndamentoValues) {
    const total = Number(values.totalParcelas)
    const atual = Number(values.parcelaAtual)
    const parcelasRestantes = Math.max(1, total - atual + 1)
    const valorParcelaCentavos = parseCentavos(values.valorReais)
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      cartaoId: Number(values.cartaoId),
      totalParcelas: total,
      parcelaAtual: atual,
      valorRestanteCentavos: valorParcelaCentavos * parcelasRestantes,
      dataCompra: values.dataCompra
    })
    reset()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns register={register} errors={errors} cartoes={cartoes} categorias={categorias} />

      <div className={styles.fieldRow}>
        <Field label="Parcela atual" error={errors.parcelaAtual?.message} required>
          <Input
            type="number"
            min={1}
            {...register('parcelaAtual', { valueAsNumber: true })}
            placeholder="7"
            error={!!errors.parcelaAtual}
          />
        </Field>
        <Field label="Total de parcelas" error={errors.totalParcelas?.message} required>
          <Input
            type="number"
            min={2}
            max={360}
            {...register('totalParcelas', { valueAsNumber: true })}
            placeholder="12"
            error={!!errors.totalParcelas}
          />
        </Field>
      </div>

      <div className={styles.fieldRow}>
        <Field label="Valor da parcela (R$)" error={errors.valorReais?.message} required>
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Data da 1ª parcela restante" error={errors.dataCompra?.message} required>
          <Input type="date" {...register('dataCompra')} error={!!errors.dataCompra} />
        </Field>
      </div>

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar em andamento'}
        </Button>
      </div>
    </form>
  )
}

function FormAssinatura({
  cartoes,
  categorias,
  onSalvar,
  defaultValues
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  onSalvar: SemMeta<Props['onSalvarAssinatura']>
  defaultValues?: Partial<AssinaturaValues>
}) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<AssinaturaValues>({ resolver: zodResolver(assinaturaSchema), defaultValues })

  async function onSubmit(values: AssinaturaValues) {
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      cartaoId: Number(values.cartaoId),
      valorMensalCentavos: parseCentavos(values.valorReais),
      dataInicio: values.dataInicio
    })
    reset()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns register={register} errors={errors} cartoes={cartoes} categorias={categorias} />

      <div className={styles.fieldRow}>
        <Field label="Valor mensal (R$)" error={errors.valorReais?.message} required>
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Data de início" error={errors.dataInicio?.message} required>
          <Input type="date" {...register('dataInicio')} error={!!errors.dataInicio} />
        </Field>
      </div>

      <p className={styles.valorParcela}>
        Serão geradas 12 ocorrências a partir da data de início.
      </p>

      <PreviaDestino
        cartoes={cartoes}
        cartaoId={watch('cartaoId')}
        dataCompra={watch('dataInicio')}
        sujeito="A 1ª mensalidade"
      />

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar assinatura'}
        </Button>
      </div>
    </form>
  )
}

const DURACOES: readonly OpcaoSegmentada<'sempre' | 'ate'>[] = [
  { valor: 'sempre', rotulo: 'Sempre' },
  { valor: 'ate', rotulo: 'Até uma data' }
]

/**
 * RF-DES-16 — recorrente sem cartão.
 *
 * Pede **mês da primeira cobrança** e **dia**, e não uma data de compra: uma
 * recorrente não tem data de compra, tem um dia em que acontece. O dia vai para
 * coluna própria justamente para sobreviver ao clamp de mês curto — "todo dia
 * 31" precisa voltar a ser 31 em março depois de ter sido 28 em fevereiro.
 */
function FormAssinaturaForaCartao({
  categorias,
  formaPagamento,
  onSalvar
}: {
  categorias: Categoria[]
  formaPagamento: 'Pix' | 'Debito' | 'Dinheiro'
  onSalvar: SemMeta<Props['onSalvarAssinaturaForaCartao']>
}) {
  const [duracao, setDuracao] = useState<'sempre' | 'ate'>('sempre')
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<AssinaturaForaCartaoValues>({
    resolver: zodResolver(assinaturaForaCartaoSchema),
    defaultValues: { diaCobranca: 1, recorreAte: '' }
  })

  async function onSubmit(values: AssinaturaForaCartaoValues) {
    if (duracao === 'ate' && !values.recorreAte) {
      setError('recorreAte', { message: 'Informe a data limite' })
      return
    }
    await onSalvar({
      descricao: values.descricao,
      categoriaId: Number(values.categoriaId),
      formaPagamento,
      valorMensalCentavos: parseCentavos(values.valorReais),
      mesInicial: values.mesInicial,
      diaCobranca: Number(values.diaCobranca),
      recorreAte: duracao === 'ate' ? values.recorreAte : null
    })
    reset()
    setDuracao('sempre')
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={styles.formInner}>
      <CamposComuns
        register={register}
        errors={errors}
        cartoes={[]}
        categorias={categorias}
        mostrarCartao={false}
      />

      <div className={styles.fieldRow}>
        <Field label="Valor mensal (R$)" error={errors.valorReais?.message} required>
          <Input
            type="text"
            inputMode="decimal"
            {...register('valorReais')}
            placeholder="0,00"
            error={!!errors.valorReais}
            className={styles.valorDestaque}
          />
        </Field>
        <Field label="Primeira cobrança" error={errors.mesInicial?.message} required>
          <Input type="month" {...register('mesInicial')} error={!!errors.mesInicial} />
        </Field>
        <Field label="Todo dia" error={errors.diaCobranca?.message} required>
          <Input
            type="number"
            min={1}
            max={31}
            {...register('diaCobranca', { valueAsNumber: true })}
            error={!!errors.diaCobranca}
          />
        </Field>
      </div>

      <SegmentedControl
        opcoes={DURACOES}
        valor={duracao}
        onChange={setDuracao}
        label="Duração da recorrência"
      />

      {duracao === 'ate' && (
        <Field label="Recorrente até" error={errors.recorreAte?.message} required>
          <Input type="date" {...register('recorreAte')} error={!!errors.recorreAte} />
        </Field>
      )}

      <p className={styles.valorParcela}>
        {duracao === 'sempre'
          ? 'Serão geradas 12 ocorrências, e o horizonte segue crescendo até você cancelar.'
          : 'A última ocorrência é a que cair até a data limite, inclusive.'}
      </p>

      <BlocoNotaETags />

      <div className={styles.formActions}>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar recorrente'}
        </Button>
      </div>
    </form>
  )
}

/**
 * A aba Assinatura ganha o mesmo seletor de forma de pagamento que a aba Única
 * já tinha: a forma decide QUAIS CAMPOS existem — crédito pede cartão e data de
 * início, o resto pede mês e dia de cobrança.
 */
function AbaAssinatura({
  cartoes,
  categorias,
  onSalvarCredito,
  onSalvarForaCartao,
  defaultsCredito
}: {
  cartoes: Cartao[]
  categorias: Categoria[]
  onSalvarCredito: SemMeta<Props['onSalvarAssinatura']>
  onSalvarForaCartao: SemMeta<Props['onSalvarAssinaturaForaCartao']>
  defaultsCredito?: Partial<AssinaturaValues>
}) {
  const [forma, setForma] = useState<FormaPagamento>('Credito')

  const formaLabels: readonly OpcaoSegmentada<FormaPagamento>[] = [
    { valor: 'Credito', rotulo: 'Crédito' },
    { valor: 'Pix', rotulo: 'Pix' },
    { valor: 'Debito', rotulo: 'Débito' },
    { valor: 'Dinheiro', rotulo: 'Dinheiro' }
  ]

  return (
    <div className={styles.formInner}>
      <SegmentedControl
        opcoes={formaLabels}
        valor={forma}
        onChange={setForma}
        label="Forma de pagamento"
        variante="cartoes"
      />

      {forma === 'Credito' ? (
        <FormAssinatura
          cartoes={cartoes}
          categorias={categorias}
          onSalvar={onSalvarCredito}
          defaultValues={defaultsCredito}
        />
      ) : (
        <FormAssinaturaForaCartao
          categorias={categorias}
          formaPagamento={forma}
          onSalvar={onSalvarForaCartao}
        />
      )}
    </div>
  )
}

function cartaoIdDefault(cartaoId: number | null): number | undefined {
  return cartaoId ?? undefined
}

export function DespesaForm({
  cartoes,
  categorias,
  preenchimento,
  caixaAtivo,
  onSalvarUnica,
  onSalvarUnicaForaCartao,
  onSalvarParcelada,
  onSalvarEmAndamento,
  onSalvarAssinatura,
  onSalvarAssinaturaForaCartao
}: Props) {
  const [tipo, setTipo] = useState<TipoDespesa>(preenchimento?.tipo ?? 'unica')
  const [nota, setNota] = useState('')
  // Duplicar traz as tags da origem (RF-DES-11); a nota nao vem junto.
  const [tags, setTags] = useState<string[]>(preenchimento?.tags ?? [])

  /**
   * Fecha sobre a nota e as tags atuais e injeta como segundo argumento.
   *
   * Os seis subformulários chamam `onSalvar(input)` e não conhecem os
   * metadados — quem os conhece é este componente, que hospeda o estado. A
   * nota vira `null` quando é só espaço em branco, que é o mesmo tratamento do
   * modal de edição.
   */
  function comNotaETags<I>(salvar: (input: I, meta: NotaETags) => Promise<void>) {
    return (input: I) => salvar(input, { nota: nota.trim().length > 0 ? nota : null, tags })
  }

  const tipoLabels: readonly OpcaoSegmentada<TipoDespesa>[] = [
    { valor: 'unica', rotulo: 'Única' },
    { valor: 'parcelada', rotulo: 'Parcelada' },
    { valor: 'em-andamento', rotulo: 'Em andamento' },
    { valor: 'assinatura', rotulo: 'Assinatura' }
  ]

  const preUnica = preenchimento?.tipo === 'unica' ? preenchimento : undefined
  const preParcelada = preenchimento?.tipo === 'parcelada' ? preenchimento : undefined
  const preAssinatura = preenchimento?.tipo === 'assinatura' ? preenchimento : undefined

  return (
    <NotaETagsContext.Provider value={{ nota, tags, setNota, setTags }}>
      <div className={styles.form}>
        <SegmentedControl
          opcoes={tipoLabels}
          valor={tipo}
          onChange={setTipo}
          label="Tipo de despesa"
          size="md"
        />

        {tipo === 'unica' && (
          <FormUnica
            cartoes={cartoes}
            categorias={categorias}
            caixaAtivo={caixaAtivo}
            onSalvarCredito={comNotaETags(onSalvarUnica)}
            onSalvarForaCartao={comNotaETags(onSalvarUnicaForaCartao)}
            formaInicial={preUnica?.forma ?? 'Credito'}
            defaultsCredito={
              preUnica && preUnica.forma === 'Credito'
                ? {
                    descricao: preUnica.descricao,
                    categoriaId: preUnica.categoriaId,
                    cartaoId: cartaoIdDefault(preUnica.cartaoId),
                    valorReais: preUnica.valorReais
                  }
                : undefined
            }
            defaultsForaCartao={
              preUnica && preUnica.forma !== 'Credito'
                ? {
                    descricao: preUnica.descricao,
                    categoriaId: preUnica.categoriaId,
                    valorReais: preUnica.valorReais
                  }
                : undefined
            }
          />
        )}
        {tipo === 'parcelada' && (
          <FormParcelada
            cartoes={cartoes}
            categorias={categorias}
            onSalvar={comNotaETags(onSalvarParcelada)}
            defaultValues={
              preParcelada
                ? {
                    descricao: preParcelada.descricao,
                    categoriaId: preParcelada.categoriaId,
                    cartaoId: cartaoIdDefault(preParcelada.cartaoId),
                    valorReais: preParcelada.valorReais,
                    totalParcelas: preParcelada.totalParcelas ?? undefined
                  }
                : undefined
            }
          />
        )}
        {tipo === 'em-andamento' && (
          <FormEmAndamento
            cartoes={cartoes}
            categorias={categorias}
            onSalvar={comNotaETags(onSalvarEmAndamento)}
          />
        )}
        {tipo === 'assinatura' && (
          <AbaAssinatura
            cartoes={cartoes}
            categorias={categorias}
            onSalvarCredito={comNotaETags(onSalvarAssinatura)}
            onSalvarForaCartao={comNotaETags(onSalvarAssinaturaForaCartao)}
            defaultsCredito={
              preAssinatura
                ? {
                    descricao: preAssinatura.descricao,
                    categoriaId: preAssinatura.categoriaId,
                    cartaoId: cartaoIdDefault(preAssinatura.cartaoId),
                    valorReais: preAssinatura.valorReais
                  }
                : undefined
            }
          />
        )}
      </div>
    </NotaETagsContext.Provider>
  )
}
