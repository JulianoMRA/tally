-- Caixa — saldo real acumulado em conta (dez/2026) — RN-11.
--
-- O app já mede o resultado do mês (RN-08 — regime mensal), mas não guardava o
-- saldo real disponível em conta bancária. Estas duas tabelas introduzem um
-- livro-razão (ledger) opcional, ancorado num marco inicial informado ao ativar
-- o recurso (`caixa_config`, singleton `id = 1`).
--
-- `movimentacao_caixa` usa 4 FKs explícitas com ON DELETE RESTRICT e índices
-- parciais UNIQUE em vez de um par polimórfico `(origem_tipo, origem_id)`:
--   1. Impede movimentações órfãs (o SQLite trava se algum caminho apagar um
--      pai sem estornar o Caixa na mesma transação).
--   2. Impede duplicidade para o mesmo evento no nível do banco.
--   3. Mantém rótulos automáticos sempre atualizados na leitura via LEFT JOIN
--      (mesmo padrão da 0011 em `recebimento`).
--
-- Aditiva: apenas CREATE TABLE e CREATE INDEX, dentro da transação padrão do
-- runner. Nenhuma tabela ou linha existente é tocada.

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
