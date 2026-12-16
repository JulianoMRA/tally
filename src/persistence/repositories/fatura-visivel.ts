/**
 * Predicado de fatura visível, para queries que partem da FATURA (e não do
 * cartão). Espera os aliases `f` (fatura) e `c` (cartao).
 *
 * A RF-CAR-02 mantém o histórico do cartão arquivado visível — mas fatura sem
 * nenhuma parcela não é histórico, é resíduo: a fatura nasce no upsert da
 * compra e sobrevive à exclusão da despesa. Sem esse filtro, um cartão criado
 * por engano continuava aparecendo na visão mensal e nas notificações depois
 * de arquivado.
 *
 * Vive em módulo próprio para que `CaixaRepository` e `FaturaRepository`
 * compartilhem o predicado sem dependência circular entre si.
 */
export const SQL_FATURA_VISIVEL = `(
    c.ativo = 1 OR EXISTS (SELECT 1 FROM parcela px WHERE px.fatura_id = f.id)
  )`
