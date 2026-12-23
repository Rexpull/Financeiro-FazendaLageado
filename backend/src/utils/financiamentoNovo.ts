/**
 * "Novos" financiamentos of the Fluxo de Caixa (cash basis, asked by the client on 18 and 19/12/2026):
 * - a renegotiation only replaces or extends an existing debt and brings no money into the bank, so it is
 *   not new credit: neither a contract born from the renegotiation screen (idFinanciamentoOrigem) nor one
 *   registered by hand with modalidade RENEGOCIACAO;
 * - the value that came into the account is the principal (valor do contrato), not the sum of the parcelas
 *   (principal + juros). A contract without valor falls back to its parcelas.
 * Shared by the Fluxo cell, its detail (GET /api/fluxoCaixa/detalhar) and the detail modal.
 */
export type ContratoNovo = {
	valor?: number | string | null;
	modalidade?: string | null;
	idFinanciamentoOrigem?: number | null;
};

export function contaComoNovoNoFluxo(f: ContratoNovo): boolean {
	return f.idFinanciamentoOrigem == null && f.modalidade !== 'RENEGOCIACAO';
}

/** Value (in reais) that the contract brought into the bank: valor do contrato, or its parcelas when there is none. */
export function valorNovoNoFluxo(f: Pick<ContratoNovo, 'valor'>, parcelas: Array<{ valor?: number | string | null }> = []): number {
	const centavos = (v: unknown) => Math.round((Number(v) || 0) * 100);
	const contrato = centavos(f.valor);
	return (contrato > 0 ? contrato : parcelas.reduce((s, p) => s + centavos(p.valor), 0)) / 100;
}
