/**
 * Financiamentos in the Fluxo de Caixa (cash basis, asked by the client on 18, 19 and 23/12/2026).
 *
 * "Novos":
 * - a renegotiation only replaces or extends an existing debt, so it is new credit only for the money it put in the
 *   account: the "valor do crédito novo liberado em conta" (Financiamento.valorLiberado). Without it, a renegotiation
 *   (born from the renegotiation screen, idFinanciamentoOrigem, or registered by hand with modalidade RENEGOCIACAO)
 *   is not new credit at all;
 * - any other contract counts its principal (valor do contrato), not the sum of the parcelas (principal + juros).
 *   A contract without valor falls back to its parcelas.
 *
 * Cheque especial (modalidade ROTATIVO with the account of the limit, Financiamento.idContaCorrente):
 * - the limit is used and covered inside the account, with no bank line of its own: the lines linked to it in the
 *   conciliação are the use of the limit (e.g. a PIX paid with it) and the deposits that covered it, not a payment;
 * - it is paid on the liquidation date of its parcela, in its account (23/12/2026: ST ROTATIVO 30 OUT 26 was
 *   used on 30/10 and paid on 03/11 in SANTANDER RLF).
 * A rotativo without account (e.g. a working-capital line credited and paid by bank lines) follows the bank lines
 * like any other contract.
 *
 * Shared by the Fluxo cell, its details (GET /api/fluxoCaixa/detalhar) and the detail modal.
 */
export type ContratoNovo = {
	valor?: number | string | null;
	modalidade?: string | null;
	idFinanciamentoOrigem?: number | null;
	valorLiberado?: number | string | null;
};

const centavos = (v: unknown) => Math.round((Number(v) || 0) * 100);

/** Born from a renegotiation (renegotiation screen or modalidade RENEGOCIACAO). */
export function ehRenegociacao(f: Pick<ContratoNovo, 'modalidade' | 'idFinanciamentoOrigem'>): boolean {
	return f.idFinanciamentoOrigem != null || f.modalidade === 'RENEGOCIACAO';
}

export function contaComoNovoNoFluxo(f: ContratoNovo): boolean {
	return !ehRenegociacao(f) || centavos(f.valorLiberado) > 0;
}

/**
 * Value (in reais) that the contract brought into the bank: for a renegotiation, the valor liberado em conta (0 when
 * none); otherwise the valor do contrato, or its parcelas when there is none.
 */
export function valorNovoNoFluxo(f: ContratoNovo, parcelas: Array<{ valor?: number | string | null }> = []): number {
	if (ehRenegociacao(f)) return Math.max(0, centavos(f.valorLiberado)) / 100;
	const contrato = centavos(f.valor);
	return (contrato > 0 ? contrato : parcelas.reduce((s, p) => s + centavos(p.valor), 0)) / 100;
}

export type ContratoChequeEspecial = { modalidade?: string | null; idContaCorrente?: number | string | null };

/**
 * What gets saved in valorLiberado / idContaCorrente: the valor liberado only for a renegotiation (and only when > 0),
 * the account only for a rotativo. `origem` = idFinanciamentoOrigem already saved (an edit never sends it).
 */
export function camposDoFluxo(
	f: { modalidade?: string | null; valorLiberado?: unknown; idContaCorrente?: unknown; idFinanciamentoOrigem?: number | null },
	origem: number | null,
): { valorLiberado: number | null; idContaCorrente: number | null } {
	const liberado = centavos(f.valorLiberado);
	const renegociacao = ehRenegociacao({ modalidade: f.modalidade, idFinanciamentoOrigem: f.idFinanciamentoOrigem ?? origem });
	const conta = Number(f.idContaCorrente);
	return {
		valorLiberado: renegociacao && liberado > 0 ? liberado / 100 : null,
		idContaCorrente: f.modalidade === 'ROTATIVO' && Number.isInteger(conta) && conta > 0 ? conta : null,
	};
}

/** Rotativo tied to an account (cheque especial): paid by its parcela, not by the bank lines linked to it. */
export function ehChequeEspecial(f: ContratoChequeEspecial): boolean {
	return f.modalidade === 'ROTATIVO' && Number(f.idContaCorrente) > 0;
}
