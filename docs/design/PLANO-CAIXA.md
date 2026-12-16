# Plano — Caixa (saldo real em conta) (dez/2026)

> **Status:** Requisitos alinhados em 16/12/2026 (entrevista `/grill-me`). Pronto para
> iniciar implementação em sessão dedicada, seguindo as fases F1 → F4 abaixo.

Origem: pedido de 16/12/2026, logo após a `v1.22.0`. O Tally acompanha muito bem o fluxo
mensal (faturas, gastos fora do cartão, rendas e sobra do mês — `RN-08`), mas não guarda o
**saldo real disponível na conta bancária**. Quem recebe um Pix de R$ 200 e paga parte ou o
total da fatura não consegue enxergar quanto realmente restou em conta hoje, nem conciliar
esse número com o aplicativo do banco.

---

## 1. A tese

O app hoje responde _"como foi este mês?"_ (`RN-08` — regime mensal/competência), mas não
responde _"quanto dinheiro real eu tenho na conta hoje?"_. O próprio `PRD.md` registra essa
lacuna na Simulação (`RF-SIM-03`: o modo manual _"Tenho na conta"_ existe porque o saldo
bancário não era derivável de nada no banco).

O **Caixa** introduz uma segunda grandeza — complementar à `RN-08`, nunca substituta dela:

- **Visão mensal (`RN-08`):** mede o resultado do mês (_entradas do mês − saídas do mês_),
  preservando comparativos, evolução histórica, relatórios por categoria e projeção de 12–24
  meses.
- **Caixa (`RN-11`):** mede o saldo acumulado real da conta bancária operacional, construído
  como um **livro-razão (ledger) de movimentações** ancorado num saldo inicial informado ao
  ativar o recurso.

O modelo de movimentações tipadas nasce preparado para a próxima feature planejada
(**Investimentos**), na qual aportes sairão do Caixa e resgates voltarão ao Caixa sem
contaminar gastos por categoria nem rendas.

---

## 2. Decisões

Tomadas por Juliano na entrevista de requisitos em 16/12/2026.

| #   | Decisão                              | Escolha                                                                                                                                                                                       |
| --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | Estrutura e escopo                   | **Caixa único consolidado** agora (saldo operacional da conta principal). **Investimentos** entra como feature própria na sequência, conectando-se ao mesmo ledger.                           |
| B   | Histórico anterior ao ativar         | **Começar do saldo real de agora.** O usuário informa quanto tem hoje ao ativar; eventos já pagos/recebidos antes não entram na soma.                                                         |
| C   | Gastos fora de cartão                | **Só descontam quando `Paga`.** Compra única `Pix`/`Débito` ganha checkbox _"Já pago"_ (marcado por padrão se `data_compra <= hoje`); recorrentes seguem nascendo `Pendente` até `RF-DES-21`. |
| D   | Forma de pagamento `Dinheiro`        | **Fora do Caixa.** Apenas `Pix` e `Débito` movimentam o Caixa, mantendo o saldo fiel à conta bancária.                                                                                        |
| E   | Movimentações diretas no Caixa       | **Conciliação de saldo + Movimentação avulsa neutra** (entrada/saída fora de despesas e rendas: saque, depósito, reserva/investimento).                                                       |
| F   | Exceções em recebimentos e faturas   | **Checkbox "Movimentar o caixa"** marcado por padrão nos modais (_Marcar recebido_, _Entrada avulsa_, _Pagar fatura_, _Pagamento parcial_), visível só com Caixa ativo.                       |
| G   | Datas futuras (agendamentos)         | **Saldo hoje conta só `<= hoje`.** Movimentações com `data > hoje` (ex.: fatura agendada) aparecem à parte com _"Após agendados"_ e entram no saldo quando a data chega.                      |
| H   | Relação com a Visão mensal (`RN-08`) | **`RN-08` intacta.** O Caixa vive separado e exibe, além do _Saldo hoje_, a **projeção ao fim do mês** (somando esperados e descontando faturas/Pix/Débito pendentes).                        |
| I   | Presença na interface                | Nova tela **Caixa** na Sidebar + ponto de partida **"Saldo do caixa"** na Simulação (`RF-SIM-03`) + **indicador compacto** na Visão mensal (sem badge na Sidebar).                            |
| J   | Navegação e leitura do extrato       | **Mês a mês** com `SeletorMes` (padrão do Tally), filtro por tipo, resumo do mês e **saldo corrido** linha a linha.                                                                           |
| K   | Edição/exclusão no extrato           | **Manuais só excluem** (com confirmação, como `RF-FAT-07`); **automáticos seguem a origem** (atalho na linha para a tela de origem; desfazer lá estorna no Caixa).                            |
| L   | Exportação e importação              | Entra no **Backup JSON completo** (`RF-APP-04`, com compatibilidade retroativa). **CSV/PDF** mensais ficam intocados e **Importação CSV** não altera o Caixa.                                 |

---

## 3. Vocabulário

| Termo                      | Significado                                                                                                                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Caixa**                  | Saldo real acumulado da conta bancária operacional. Ativado sob demanda pelo usuário.                                                                                                                    |
| **Saldo inicial**          | Marco único gravado na ativação do Caixa (`valor` + `data_inicio`). Pode ser zero ou negativo.                                                                                                           |
| **Saldo hoje**             | `saldo inicial + soma assinada(movimentações com data <= hoje)`. É o número que deve bater com o extrato do banco hoje e a base da conciliação.                                                          |
| **Agendado**               | Movimentação já registrada no Caixa com `data > hoje` (ex.: pagamento de fatura agendado). Fica fora do _Saldo hoje_ e compõe o _"Após agendados"_.                                                      |
| **Previsto ao fim do mês** | Projeção do saldo em conta ao término do mês corrente: _Saldo hoje_ + agendados do mês + recebimentos `Esperado` do mês − faturas não pagas que vencem no mês (restante) − Pix/Débito `Pendente` do mês. |
| **Movimentação avulsa**    | Entrada ou saída neutra registrada direto no Caixa (saque, depósito em espécie, valor separado para investimento). Não entra em despesas nem rendas.                                                     |
| **Conciliação (Ajuste)**   | Movimentação gerada pela diferença entre o saldo informado pelo banco hoje e o _Saldo hoje_ calculado pelo Tally.                                                                                        |
| **Saldo corrido**          | Saldo resultante exibido ao lado de cada linha do extrato após aplicar aquela movimentação em ordem cronológica.                                                                                         |

---

## 4. Requisitos

Cada requisito cita o RF/RN que cria ou altera e o critério de aceite. Toda regra de negócio
no `domain` começa por teste falhando (`CLAUDE.md`, regra 1).

### F1 — Regra, dados, backup e contrato IPC

Sem mudança visível na interface: cria toda a fundação pura, persistência e ponte IPC.

**R1 — Regras puras do Caixa (`RN-11`, nova).** Em `src/domain/entities/caixa.ts` e
`src/domain/services/caixa.ts` (zero dependência de I/O, SQLite ou Electron):

- **Sinal e validação:** toda movimentação carrega `valorCentavos` inteiro `>= 1` e
  `direcao: 'Entrada' | 'Saida'` — respeitando o invariante do projeto de nunca representar
  valor individual negativo. Apenas `saldoInicialCentavos` e saldos calculados podem ser
  zero ou negativos.
- **`calcularSaldoCaixa(saldoInicialCentavos, movimentacoes, hoje)`:** devolve:
  - `saldoHojeCentavos`: `saldoInicial + somaAssinada(movs com data <= hoje)`;
  - `agendadoLiquidoCentavos`: `somaAssinada(movs com data > hoje)`;
  - `saldoAposAgendadosCentavos`: `saldoHoje + agendadoLiquido`;
  - `qtdAgendadas`: contagem de movimentações com `data > hoje`.
- **`calcularConciliacao(saldoHojeCentavos, saldoBancoCentavos)`:** se iguais, retorna
  `{ ok: false, motivo: 'ja-conciliado' }` (não cria ajuste de zero centavos); caso
  contrário retorna `{ ok: true, direcao, valorCentavos }`.
- **`montarExtratoDoMes(input)`:** recebe `saldoInicialCentavos`, `dataInicio`, `mesAlvo`,
  `saldoAnteriorAntesDoMes` (soma assinada das movimentações estritamente anteriores ao mês
  alvo, já incluindo `saldoInicial` se `mes(dataInicio) < mesAlvo`) e as movimentações do
  mês ordenadas por `(dataMovimentacao ASC, id ASC)`. Produz:
  - `saldoAnteriorCentavos`;
  - `linhas` enriquecidas com `saldoAposCentavos` (e a linha informativa de marco
    `Saldo inicial` inserida na data `dataInicio` antes das movimentações daquele dia quando
    `mes(dataInicio) === mesAlvo`);
  - `totalEntradasCentavos`, `totalSaidasCentavos` e `saldoFinalCentavos`.
- **`calcularProjecaoCaixaDoMes(input)`:** calcula `saldoPrevistoFimDoMesCentavos`:
  ```
  saldoPrevisto = saldoHoje
                + agendadoNoMes
                + recebimentosEsperadosDoMes
                - faturasPendentesQueVencemNoMes
                - saidasPixDebitoPendentesDoMes
  ```
- **Aceite (TDD + `fast-check`):**
  - Testes unitários de cada função (incluindo saldo inicial negativo, data futura hoje+1,
    conciliação positiva/negativa/zero, mês anterior/igual/posterior à ativação, projeção
    com pagamento parcial agendado sem dupla contagem).
  - Propriedades (`fast-check`):
    1. `saldoHoje + agendadoLiquido === saldoAposAgendados` para qualquer conjunto de
       movimentações.
    2. `saldoFinalMes === saldoAnteriorMes + (mesContemInicio ? saldoInicial : 0) + totalEntradas - totalSaidas`.
    3. `aplicar(calcularConciliacao(atual, alvo)) === alvo` sempre que `atual !== alvo`.
  - Mutation testing com Stryker no serviço novo (`src/domain/services/caixa.ts`).

**R2 — Modelo de dados (Migration `0016_caixa.sql`).** Aditiva, dentro da transação padrão
do runner. Nenhuma tabela ou linha existente é tocada.

```sql
CREATE TABLE caixa_config (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  saldo_inicial_centavos INTEGER NOT NULL,
  data_inicio            TEXT NOT NULL CHECK (
    data_inicio GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
  ),
  created_at             TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE movimentacao_caixa (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  direcao              TEXT NOT NULL CHECK (direcao IN ('Entrada', 'Saida')),
  origem               TEXT NOT NULL CHECK (
    origem IN ('Manual', 'Ajuste', 'Recebimento', 'Fatura', 'PagamentoParcial', 'Despesa')
  ),
  valor_centavos       INTEGER NOT NULL CHECK (valor_centavos > 0),
  data_movimentacao    TEXT NOT NULL CHECK (
    data_movimentacao GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
  ),
  descricao            TEXT,
  recebimento_id       INTEGER REFERENCES recebimento(id) ON DELETE RESTRICT,
  fatura_id            INTEGER REFERENCES fatura(id) ON DELETE RESTRICT,
  pagamento_parcial_id INTEGER REFERENCES pagamento_parcial(id) ON DELETE RESTRICT,
  parcela_id           INTEGER REFERENCES parcela(id) ON DELETE RESTRICT,
  created_at           TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (origem IN ('Manual', 'Ajuste')
      AND recebimento_id IS NULL AND fatura_id IS NULL
      AND pagamento_parcial_id IS NULL AND parcela_id IS NULL)
    OR (origem = 'Recebimento' AND direcao = 'Entrada'
      AND recebimento_id IS NOT NULL AND fatura_id IS NULL
      AND pagamento_parcial_id IS NULL AND parcela_id IS NULL)
    OR (origem = 'Fatura' AND direcao = 'Saida'
      AND fatura_id IS NOT NULL AND recebimento_id IS NULL
      AND pagamento_parcial_id IS NULL AND parcela_id IS NULL)
    OR (origem = 'PagamentoParcial' AND direcao = 'Saida'
      AND pagamento_parcial_id IS NOT NULL AND recebimento_id IS NULL
      AND fatura_id IS NULL AND parcela_id IS NULL)
    OR (origem = 'Despesa' AND direcao = 'Saida'
      AND parcela_id IS NOT NULL AND recebimento_id IS NULL
      AND fatura_id IS NULL AND pagamento_parcial_id IS NULL)
  ),
  CHECK (origem != 'Manual' OR (descricao IS NOT NULL AND length(trim(descricao)) > 0))
);

CREATE INDEX idx_mov_caixa_data
  ON movimentacao_caixa (data_movimentacao, id);
CREATE UNIQUE INDEX idx_mov_caixa_recebimento
  ON movimentacao_caixa (recebimento_id) WHERE recebimento_id IS NOT NULL;
CREATE UNIQUE INDEX idx_mov_caixa_fatura
  ON movimentacao_caixa (fatura_id) WHERE fatura_id IS NOT NULL;
CREATE UNIQUE INDEX idx_mov_caixa_pag_parcial
  ON movimentacao_caixa (pagamento_parcial_id) WHERE pagamento_parcial_id IS NOT NULL;
CREATE UNIQUE INDEX idx_mov_caixa_parcela
  ON movimentacao_caixa (parcela_id) WHERE parcela_id IS NOT NULL;
```

- **Por que 4 FKs explícitas com `ON DELETE RESTRICT` e índices parciais `UNIQUE`:**
  1. Impede movimentações órfãs (o SQLite trava se algum caminho apagar um pai sem estornar
     o Caixa na mesma transação).
  2. Impede duplicidade para o mesmo evento no nível do banco.
  3. Mantém o nome/descrição de linhas automáticas sempre atualizado na leitura via `LEFT
JOIN` (mesmo padrão da migration `0011` em `recebimento`), evitando rótulos obsoletos ao
     renomear cartão ou fonte de renda.
- **Aceite:** `migration-0016.test.ts` validando tabelas, cada `CHECK` (valor `<= 0`,
  data malformada, `Manual` sem descrição, `Recebimento` como `Saida`, combinação inválida
  de FKs, segunda linha em `caixa_config`), unicidade por origem, idempotência e dados
  prévios intactos. Atualizar contagem/lista de migrations em `initial-schema.test.ts`,
  `migration-0003.test.ts`, `migration-0004.test.ts` e `dados-repository.test.ts`.

**R3 — `CaixaRepository`.** Em `src/persistence/repositories/caixa-repository.ts`:

- `obterConfig()` → `CaixaConfig | null` (nulo = não ativado).
- `ativar({ saldoInicialCentavos, dataInicio })` → grava `id = 1`; falha se já estiver ativo.
- `obterResumo(hoje)` → se não ativo, retorna `{ ativo: false }`; se ativo, retorna
  `{ ativo: true, config, saldoHojeCentavos, agendadoLiquidoCentavos, saldoAposAgendadosCentavos, qtdAgendadas, projecaoMes }`.
  - Na `projecaoMes` (referente ao mês calendário de `hoje`):
    - `agendadoNoMesCentavos`: soma assinada de `movimentacao_caixa` com `hoje < data <= fimDoMes`;
    - `recebimentosEsperadosCentavos` + `qtdRecebimentosEsperados`: `recebimento` `status = 'Esperado'` no mês;
    - `faturasPendentesCentavos` + `qtdFaturasPendentes`: faturas visíveis (`SQL_FATURA_VISIVEL`) com `status != 'Paga'` e `substr(data_vencimento, 1, 7) = mesAtual`, somando `restanteCentavos` (`calcularRestanteDaFatura`, RN-10) — faturas com `restanteCentavos === 0` não contam em `qtdFaturasPendentes`;
    - `saidasForaCartaoPendentesCentavos` + `qtdSaidasPendentes`: `parcela` sem fatura, `status = 'Pendente'`, `despesa.forma_pagamento IN ('Pix', 'Debito')`, `substr(data_referencia, 1, 7) = mesAtual`;
    - chama `calcularProjecaoCaixaDoMes`.
- `listarExtratoDoMes(mesReferencia, hoje)` → calcula `saldoAnterior` via `SUM` SQL até o
  dia anterior ao mês, lê movimentações do mês enriquecidas com `LEFT JOIN` (nome do cartão,
  mês da fatura, nome da fonte/recebimento, descrição/forma da despesa e metadados de
  navegação `destino`) e delega o saldo corrido para `montarExtratoDoMes`.
- `registrarManual({ direcao, valorCentavos, dataMovimentacao, descricao })` → exige Caixa ativo.
- `conciliar({ saldoBancoCentavos, dataMovimentacao, observacao? })` → dentro de transação,
  calcula `saldoHoje` atual, chama `calcularConciliacao`, grava linha `origem = 'Ajuste'`.
- `excluirManual(id)` → permite excluir apenas `origem IN ('Manual', 'Ajuste')`; recusa
  automáticas com mensagem clara apontando para a origem.
- Métodos internos de sincronização (chamados dentro das transações dos outros repositórios
  na F2): `sincronizarRecebimento`, `removerPorRecebimento`, `registrarFatura`,
  `removerPorFatura`, `registrarPagamentoParcial`, `removerPorPagamentoParcial`,
  `registrarParcela`, `removerPorParcela`. Todos viram **no-op seguro** quando `caixa_config`
  ainda não existe.

**R4 — Backup JSON completo (`RF-APP-04`).**

- `src/shared/ipc/dados.ts`: adicionar `caixa_config` e `movimentacao_caixa` ao
  `exportPayloadSchema` com `.default([])` (mantém `formatVersion: 1` e compatibilidade
  total com exports antigos). `caixa_config.saldo_inicial_centavos` aceita inteiro negativo;
  `movimentacao_caixa.valor_centavos` exige `int().positive()`; datas passam por
  `dataIsoSchema`.
- `src/persistence/repositories/dados-repository.ts`:
  - `ORDEM_DELETE`: `movimentacao_caixa` **primeiro** (antes de todos os pais que ela
    referencia com `RESTRICT`), e `caixa_config` na lista.
  - `ORDEM_INSERT`: `caixa_config` no início e `movimentacao_caixa` **por último** (após
    `fatura`, `parcela`, `pagamento_parcial` e `recebimento`).
- **Aceite:** testes em `dados-repository.test.ts` e `shared/ipc/__tests__/dados.test.ts`
  provando round-trip com Caixa ativo + movimentações automáticas e manuais; import de
  arquivo sem as chaves novas; import sobre base que já tem movimentações sem quebrar FK;
  movimentação apontando para pai inexistente revertendo a importação inteira.

**R5 — Contrato IPC (`CLAUDE.md`, regra 5).**

- `src/shared/ipc/channels.ts` (zero-zod para `sandbox: true` no preload):
  ```ts
  export const CAIXA_IPC_CHANNELS = {
    obterResumo: 'caixa:obter-resumo',
    ativar: 'caixa:ativar',
    listarExtrato: 'caixa:listar-extrato',
    registrarManual: 'caixa:registrar-manual',
    conciliar: 'caixa:conciliar',
    excluirManual: 'caixa:excluir-manual'
  } as const
  ```
- `src/shared/ipc/caixa.ts`: schemas Zod e `CaixaApi`.
- `electron/ipc/caixa-handlers.ts`: validação Zod + chamada ao `CaixaRepository`.
- `electron/main.ts`: adicionar `CAIXA_IPC_CHANNELS` ao array `grupos` **e**
  `registerCaixaHandlers(database, ipcMain)` em `reregistrarHandlersDeDados` (ambas as
  listas precisam concordar para a restauração de backup não deixar handlers órfãos).
- `electron/preload.ts` e `src/shared/ipc/index.ts`: expor `window.api.caixa`.

---

### F2 — Integração transacional com Rendas, Faturas e Saídas

Conecta os fluxos existentes do Tally ao ledger do Caixa com atomicidade e opção de exceção.

**R6 — Rendas e Recebimentos (`RF-REN-03`, `RF-REN-04`, decisões B, F).**

- `marcarRecebidoInputSchema`, `criarRecebimentoAvulsoInputSchema` e
  `atualizarRecebimentoInputSchema` ganham `movimentarCaixa: z.boolean().optional()`.
- `RecebimentoRepository`:
  - `marcarRecebido`: transação — atualiza `recebimento` e, se Caixa ativo e
    `movimentarCaixa !== false`, registra entrada em `movimentacao_caixa`.
  - `criarAvulso`: se `dataRecebida` preenchida, Caixa ativo e `movimentarCaixa !== false`,
    registra entrada na mesma transação.
  - `atualizar` (entrada avulsa): dentro de transação, sincroniza o Caixa:
    - virou `Esperado` (`dataRecebida` limpa) → remove movimentação vinculada;
    - continuou `Recebido` com `movimentarCaixa !== false` → atualiza (ou cria se não existia)
      com novo `valorCentavos` e `dataRecebida`;
    - `movimentarCaixa === false` → remove movimentação se existia.
  - `excluir`: transação — remove movimentação vinculada **antes** do `DELETE FROM recebimento`.
- UI (`MarcarRecebidoModal`, `AvulsoPanel`): quando o Caixa estiver ativo, exibem checkbox
  _"Movimentar o caixa"_ (em `AvulsoPanel`, aparece somente quando _"Já recebido"_ / data de
  recebimento está preenchida). Padrão marcado quando `dataRecebida >= caixa.dataInicio`; se
  o usuário informar data anterior à ativação do Caixa, desmarca automaticamente com nota
  _"Data anterior à ativação do Caixa (DD/MM/AAAA)"_ (ainda marcável à mão).

**R7 — Faturas e Pagamentos parciais (`RF-FAT-04`, `RF-FAT-05`, `RF-FAT-07`, decisões B, F).**

- `pagarFaturaInputSchema` e `registrarPagamentoParcialInputSchema` ganham
  `movimentarCaixa: z.boolean().optional()`. Em `FaturaApi.pagar(faturaId, dataPagamento,
movimentarCaixa?)`, o 3º parâmetro opcional preserva compatibilidade com todas as chamadas
  existentes.
- `PagamentoParcialRepository`:
  - `registrar`: transação — grava `pagamento_parcial` e, se Caixa ativo e
    `movimentarCaixa !== false`, grava saída no Caixa (`origem = 'PagamentoParcial'`,
    `valorCentavos`, `dataPagamento`).
  - `excluir`: transação — remove movimentação do Caixa vinculada antes de apagar o parcial.
- `FaturaRepository`:
  - `pagar`: transação — calcula o `restanteCentavos` (`calcularRestanteDaFatura`, RN-10)
    com base nas parcelas e parciais gravados; marca fatura e parcelas como `Paga`; se Caixa
    ativo, `movimentarCaixa !== false` e `restanteCentavos > 0`, grava saída no Caixa
    (`origem = 'Fatura'`, `valorCentavos = restanteCentavos`, `dataPagamento`). Se
    `restanteCentavos === 0`, não cria linha zerada.
  - `reabrir`: transação — remove apenas a movimentação `origem = 'Fatura'` daquela
    `fatura_id` (preservando os parciais e suas movimentações), e reverte fatura/parcelas.
- UI (`PagarFaturaModal`, `RegistrarPagamentoParcialModal`): quando o Caixa estiver ativo,
  exibem checkbox _"Movimentar o caixa"_ com a mesma regra inteligente para datas anteriores
  a `caixa.dataInicio`. Em `PagarFaturaModal`, quando `restanteCentavos === 0`, o checkbox
  não aparece (nada sai do Caixa).

**R8 — Gastos fora de cartão (`RF-DES-01`, `RF-DES-21`, decisões C, D).**

- `despesaUnicaForaCartaoInputSchema` ganha `jaPago: z.boolean().optional()` (default `false`
  no schema/repositório para não alterar comportamento da importação CSV nem de testes
  legados).
- `DespesaRepository.criarUnicaForaCartao`: dentro da transação, se `jaPago === true`, cria a
  parcela já com `status = 'Paga'` e `data_pagamento = dataCompra`; se `formaPagamento !==
'Dinheiro'` e Caixa ativo, grava saída no Caixa (`origem = 'Despesa'`, `parcela_id`,
  `valorCentavos`, `dataMovimentacao = dataCompra`).
- `ParcelaRepository.marcarPaga`: dentro de transação, marca a parcela como `Paga` e lê
  `despesa.forma_pagamento`; se `forma_pagamento IN ('Pix', 'Debito')` e Caixa ativo, grava
  saída no Caixa (`origem = 'Despesa'`, `dataMovimentacao = dataPagamento`). Se `Dinheiro`,
  não toca no Caixa.
- `ParcelaRepository.desmarcarPaga`: dentro de transação, remove a movimentação do Caixa
  vinculada à `parcela_id` (se houver) antes de voltar a parcela para `Pendente`.
- UI (`SaidasPage` — aba de compra única fora de cartão): para `Pix` e `Débito`, exibe
  checkbox **"Já pago"** (marcado por padrão quando `dataCompra <= hoje`; desmarca
  automaticamente se o usuário escolhe data futura). Quando o Caixa está ativo e o checkbox
  está marcado, mostra dica curta _"Desconta do Caixa em DD/MM/AAAA"_. Para `Dinheiro`, o
  checkbox _"Já pago"_ continua disponível se quiser marcar pago, mas com dica _"Dinheiro não
  movimenta o Caixa"_ quando o Caixa estiver ativo.

**R9 — Importação CSV isolada (`RF-IMP`, decisão L).**

- `src/persistence/importacao.ts` passa explicitamente `movimentarCaixa: false` em
  `criarAvulso` e `jaPago: false` em `criarUnicaForaCartao`.
- **Aceite:** teste de integração com Caixa ativo importando CSV de recebimentos já
  recebidos e gastos Pix/Débito comprovando que `obterResumo` retorna o saldo intacto.

---

### F3 — A tela de Caixa

Entrega a nova rota `/caixa` e todo o fluxo de ativação, consulta do extrato, movimentação
manual e conciliação.

**R10 — Navegação e título (`RF-APP-02`, decisão I).**

- `src/renderer/router.tsx`: rota `{ path: 'caixa', element: <CaixaPage />, handle: { titulo: 'Caixa' } }` (lazy-loaded).
- `src/renderer/components/layout/Sidebar.tsx`: novo item `{ to: '/caixa', label: 'Caixa', icon }` no grupo `Finanças`, logo abaixo de `Visão mensal`.
- `src/renderer/__tests__/titulos-de-rota.test.ts`: atualizar lista de 10 para 11 rotas
  incluindo `'caixa'`.

**R11 — Estado não ativado (`RF-CAI-01`, decisão B).**

- Ao abrir `/caixa` sem `caixa_config`, exibe estado inicial limpo dentro de `PageContainer`:
  explicação objetiva em 2 frases (acompanha o saldo real da conta a partir de agora, sem
  alterar o histórico anterior) e formulário direto de ativação:
  - Campo **Saldo atual da conta (R$)** (aceita `0,00` e valor negativo — ex.: com sinal `-`
    ou toggle positivo/negativo para manter compatível com `parseCentavos`).
  - Data de início informativa (_Hoje, DD/MM/AAAA_).
  - Botão primário **"Ativar Caixa"**.
- Ativar recarrega o estado no lugar e já exibe o hero + extrato do mês corrente.

**R12 — Hero do Caixa (`RF-CAI-02`, decisões G, H).**

- Segue a mesma gramática visual do `SaldoHero` e do `SaldoSimuladoHero` (bloco `--forest`
  com texto `--on-forest`, valor display `tnum`, negativo em destaque):
  - **Destaque principal:** **Saldo hoje** (ex.: `R$ 1.240,50`), com nota _"saldo real
    considerando movimentações até hoje"_.
  - **Faixa condicional de Agendados:** aparece apenas quando `qtdAgendadas > 0`
    (_"Agendado: −R$ 300,00 (1) · Após agendados: R$ 940,50"_).
  - **Composição da projeção do mês corrente** (3 fatias na base do hero, espelhando o
    `SaldoHero`):
    1. _Ainda vai entrar_ (`+R$ X`, `"N recebimentos esperados"`),
    2. _Ainda falta pagar_ (`−R$ Y`, `"N faturas · M fora do cartão"`),
    3. _Previsto ao fim do mês_ (`R$ Z`, destacando negativo se `< 0`; quando houver
       agendados no mês, a nota menciona _"já inclui R$ W agendados"_).
- Ações no `PageHead`: **"Conciliar saldo"** (secondary) e **"Nova movimentação"** (primary).
- O hero representa sempre o estado **de hoje** (não muda ao navegar para meses passados no
  extrato, mesma convenção do trilho em `RF-FAT-06`).

**R13 — Extrato mensal com saldo corrido (`RF-CAI-03`, decisões J, K).**

- Painel `Extrato` com `SeletorMes` (abre no mês corrente) e `SegmentedControl` de filtro:
  `Todas` | `Entradas` | `Saídas` | `Ajustes` (com contagem respeitando o mês).
- Faixa de resumo do mês acima da tabela (4 números em `tnum`):
  _Saldo anterior_ · _Entradas_ · _Saídas_ · _Saldo ao fim do mês_.
- Tabela `Table` (`densidade="compacta"`):
  - Colunas: **Data**, **Descrição**, **Origem**, **Valor** (alinhada à direita, cor semântica
    `--income` / `--expense`), **Saldo** (saldo corrido após a linha, `tnum`, alinhada à
    direita) e **Ações**.
  - Linhas futuras (`data > hoje`) trazem badge `"Agendado"`.
  - No mês de ativação, linha informativa fixa _"Saldo inicial"_ na data `data_inicio` (sem
    botão de excluir).
  - Origem com `Badge` semântico (`Recebimento`, `Fatura`, `Parcial`, `Pix` / `Débito`,
    `Manual`, `Ajuste`).
  - **Ações na linha (`RowActions`):**
    - Para **automáticas:** ação _"Ver origem"_ (navega para `/faturas?cartaoId=&faturaId=`,
      `/rendas` ou `/saidas`). Não oferece Excluir.
    - Para **manuais (`Manual` / `Ajuste`):** ação destrutiva _"Excluir"_ (sempre no menu
      overflow, nunca solta na linha — regra do `RowActions`), com `ConfirmDialog` repetindo
      descrição, valor e data.
- Dois estados vazios distintos: mês sem nenhuma movimentação vs. filtro sem resultados (com
  botão _"Limpar filtro"_).

**R14 — Modais de movimentação manual e conciliação (`RF-CAI-04`, `RF-CAI-05`, decisão E).**

- **`NovaMovimentacaoModal`** (sobre `Modal` do design system, `fecharNoOverlay={false}`):
  - `SegmentedControl`: **Saída** | **Entrada**.
  - **Descrição** (obrigatória, até 120 chars; placeholder com exemplos: _"Ex.: Saque, reserva
    para investimento, depósito"_).
  - **Valor (R$)** (`> 0`, validado com `parseCentavos`).
  - **Data** (padrão hoje; aceita data futura, entrando como agendada se `> hoje`).
- **`ConciliarSaldoModal`** (sobre `Modal`):
  - Mostra o _Saldo hoje no Tally_ em destaque.
  - Campo **Saldo atual no banco (R$)** (aceita `0,00` e negativo).
  - Prévia ao vivo da diferença: _"Será registrado um ajuste de +R$ 12,50"_ ou _"−R$ 4,20"_,
    ou _"O saldo já está conciliado"_ (desabilitando confirmar quando diferença = 0).
  - **Observação** opcional (até 120 chars; placeholder _"Ex.: Rendimento da conta, tarifa"_).

---

### F4 — Visão mensal, Simulação e documentação

Fecha a integração com as telas existentes e atualiza PRD/glossário.

**R15 — Indicador compacto na Visão mensal (`RF-VIS-02`, decisões H, I).**

- Quando o Caixa estiver ativo, exibe uma faixa/card compacto na aba **Mês** da
  `VisaoMensalPage` (acima ou logo abaixo do `SaldoHero`, sem alterar a `RN-08` nem as
  fatias do hero):
  - Rótulo _"Em caixa hoje"_, valor em `tnum` (negativo em tom de despesa), nota secundária
    com _"Previsto no fim do mês: R$ Z"_ (quando estiver olhando o mês corrente) e botão/link
    _"Ver extrato"_ levando para `/caixa`.
- Quando o Caixa **não** estiver ativo, nada é renderizado na Visão mensal (zero ruído para
  quem não ativou).
- `PrintMensalPage` (PDF) e `exportacao.ts` (CSV) permanecem inalterados (decisão L).

**R16 — Ponto de partida "Saldo do caixa" na Simulação (`RF-SIM-03`, decisão I).**

- `src/domain/entities/simulacao.ts`: `ModoBaseSimulacao = 'mes' | 'caixa' | 'manual'`.
- `src/shared/ipc/simulacao.ts`: `baseSimulacaoSchema` passa a aceitar `z.enum(['mes', 'caixa', 'manual'])`.
- `src/renderer/features/simulacao/SimulacaoPage.tsx`:
  - Consulta `window.api.caixa.obterResumo()` na abertura.
  - Quando o Caixa está ativo, `MODOS` oferece 3 opções no `SegmentedControl`:
    `Saldo do mês` | `Saldo do caixa` | `Valor que eu digito`.
  - No modo `caixa`, a base da `RN-09` é `resumoCaixa.saldoHojeCentavos`, com nota de apoio
    deixando claro que parte do saldo em conta hoje (e preservação do `valorManualCentavos` ao
    alternar entre os três modos).
  - Se um `simulacoes.json` já salvo tiver `modo: 'caixa'` mas o Caixa não estiver ativo
    (ex.: após restaurar um backup antigo), a tela exibe fallback seguro (`0`, aviso curto com
    link para `/caixa` e opção de trocar o modo) sem quebrar nem perder as hipóteses.

---

## 5. Fases

Uma PR por fase, mergeada na `main` antes da seguinte. Em cada PR: pipeline local verde
(`npm run lint`, `npm run typecheck`, `npx tsc -p tsconfig.e2e.json --noEmit`,
`npm run test:coverage`, `npm run build`) e o E2E **proposto** ao usuário antes de rodar
(`CLAUDE.md`, regra 10). A release só sai depois da F4.

### F1 — `feat/caixa-base` — R1 a R5

- **Testes antes:** domínio (`calcularSaldoCaixa`, `calcularConciliacao`,
  `montarExtratoDoMes`, `calcularProjecaoCaixaDoMes`, com testes de propriedade
  `fast-check`); migration `0016`; `CaixaRepository`; round-trip JSON em
  `dados-repository.test.ts` e `shared/ipc/__tests__/dados.test.ts`; `caixa-handlers.test.ts`.
- **Arquivos novos:** `src/domain/entities/caixa.ts`, `src/domain/services/caixa.ts`,
  `src/persistence/migrations/sql/0016_caixa.sql`,
  `src/persistence/repositories/caixa-repository.ts`, `src/shared/ipc/caixa.ts`,
  `electron/ipc/caixa-handlers.ts` e respectivos testes.
- **Arquivos alterados:** `src/persistence/repositories/row-mappers.ts`,
  `src/persistence/repositories/dados-repository.ts`, `src/shared/ipc/channels.ts`,
  `src/shared/ipc/dados.ts`, `src/shared/ipc/index.ts`, `electron/main.ts` (ambas as listas
  em `reregistrarHandlersDeDados`), `electron/preload.ts`, e testes que verificam a lista de
  migrations (`initial-schema.test.ts`, `migration-0003.test.ts`, `migration-0004.test.ts`,
  `dados-repository.test.ts`).
- **Mutation testing:** Stryker em `src/domain/services/caixa.ts`, score registrado no PR.
- **E2E:** sem spec novo; propor a suíte existente (entra migration nova no boot + novo
  canal no preload).
- **PRD:** `RN-11` (nova), modelo de dados (seção 6) e seção 8.
- **Sem dependência nova.**

### F2 — `feat/caixa-integracao-eventos` — R6 a R9

- **Testes antes:** integração em SQLite em memória cobrindo todos os gatilhos e estornos
  (recebimento recorrente/avulso/edição/exclusão, fatura pagar/reabrir com e sem parciais,
  pagamento parcial registrar/excluir, compra única Pix/Débito `jaPago`, marcar/desmarcar
  ocorrência Pix/Débito, `Dinheiro` ignorado, `movimentarCaixa: false`, Caixa inativo como
  no-op, importação CSV sem mover Caixa); testes dos modais com checkbox _"Movimentar o
  caixa"_ / _"Já pago"_ (incluindo comportamento com data anterior à ativação).
- **Arquivos alterados:** `recebimento-repository.ts`, `fatura-repository.ts`,
  `pagamento-parcial-repository.ts`, `despesa-repository.ts`, `parcela-repository.ts`,
  `importacao.ts`, schemas/handlers de `recebimento`, `fatura` e `despesa`, `preload.ts`,
  `MarcarRecebidoModal.tsx`, `AvulsoPanel.tsx`, `PagarFaturaModal.tsx`,
  `RegistrarPagamentoParcialModal.tsx`, `SaidasPage.tsx`.
- **E2E:** propor suíte existente para garantir zero regressão nos fluxos de Rendas,
  Faturas e Saídas.
- **PRD:** notas de integração com Caixa em `RF-REN-03`, `RF-REN-04`, `RF-FAT-04`,
  `RF-FAT-05`, `RF-FAT-07`, `RF-DES-01` e `RF-DES-21`.

### F3 — `feat/caixa-tela` — R10 a R14

- **Testes antes:** `CaixaPage` (não ativado → ativação; hero com saldo hoje, agendados e
  projeção; extrato mês a mês com saldo corrido, filtros, estados vazios, atalho de origem,
  excluir manual); `NovaMovimentacaoModal`; `ConciliarSaldoModal`; atualização de
  `titulos-de-rota.test.ts`; guards de CSS (`tokens-definidos`, `cores-tokenizadas`,
  `tipo-tokenizado`, `contraste`).
- **Arquivos novos:** `src/renderer/features/caixa/` (`CaixaPage.tsx`, `CaixaHero.tsx`,
  `AtivarCaixaCard.tsx`, `ExtratoPanel.tsx`, `NovaMovimentacaoModal.tsx`,
  `ConciliarSaldoModal.tsx`, `hooks/use-caixa.ts`, `caixa.module.css` e testes).
- **Arquivos alterados:** `src/renderer/router.tsx`,
  `src/renderer/components/layout/Sidebar.tsx`,
  `src/renderer/__tests__/titulos-de-rota.test.ts`, fixtures de `window.api` em testes do
  renderer.
- **E2E:** novo spec `e2e/caixa.spec.ts` (ativar com saldo inicial, receber Pix de R$ 200,
  pagar fatura/parcial, conferir saldo hoje e saldo corrido no extrato, lançar movimentação
  manual, conciliar, excluir manual, reabrir fatura e conferir estorno) + incluir `/caixa` na
  varredura axe-core (nos dois temas), `alinhamento-paginas` e `anel-de-foco`. Propor antes
  de rodar (regra 10).
- **PRD:** seção `RF-CAI` (`RF-CAI-01` a `RF-CAI-05`).

### F4 — `feat/caixa-visao-e-simulacao` — R15 e R16

- **Testes antes:** `VisaoMensalPage` com Caixa ativo e inativo (sem alterar `RN-08`);
  `SimulacaoPage` nos três modos (`mes`, `caixa`, `manual`) e fallback com Caixa inativo;
  schema `simulacao.test.ts`.
- **Arquivos alterados:** `VisaoMensalPage.tsx` (e componente `CaixaResumoCard.tsx`),
  `src/domain/entities/simulacao.ts`, `src/shared/ipc/simulacao.ts`, `SimulacaoPage.tsx`,
  `SaldoSimuladoHero.tsx`.
- **E2E:** estender `e2e/caixa.spec.ts` verificando o indicador na Visão mensal e o modo
  _"Saldo do caixa"_ na Simulação. Propor suíte completa antes de rodar.
- **PRD & Docs:** atualizar `RF-VIS-02`, `RF-SIM-03` no `PRD.md` e incluir termos de Caixa
  no glossário do `CLAUDE.md`.

### Release

Após a F4: `v1.23.0` (`npm version minor`), `CHANGELOG.md` e `README.md` em PR de docs, e
publicação manual no GitHub somente após confirmação explícita (`CLAUDE.md` §7.5), subindo
os instaladores junto com o `latest.yml`.

A migration `0016_caixa.sql` é puramente aditiva (`CREATE TABLE` / `CREATE INDEX`), e o boot
já cria backup automático antes de migrar.

---

## 6. Fora do ciclo, anotado

- **Investimentos / Reservas** (próxima feature dedicada): cadastro de aplicações/caixinhas,
  aportes saindo do Caixa, resgates voltando ao Caixa e acompanhamento de rendimento/saldo
  investido. Enquanto isso, aportes podem ser registrados como saída manual neutra no Caixa.
- **Múltiplas contas bancárias / transferências entre contas** (decisão A).
- **Edição de movimentação manual no extrato** — corrige-se excluindo e lançando de novo
  (decisão K).
- **Desativar / zerar o Caixa** — ajustes de saldo são resolvidos via Conciliação.
- **Exportação CSV/PDF do extrato do Caixa** e inclusão do Caixa no relatório mensal
  (decisão L).
- **Mini-saldo fixo na Sidebar** (decisão I).
- **Recorte retroativo configurável** no momento da ativação (decisão B).
