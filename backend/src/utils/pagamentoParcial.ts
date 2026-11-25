/**
 * Parcela paid with two or more bank debits (asked by the client on 25/11/2026): when a debit is smaller
 * than the parcela, the parcela is split in two — the part paid now (liquidated by this debit) and the rest,
 * still open on the same due date and with the same number, for the next debit to liquidate.
 * Values in cents so the two parts always add up to the original parcela.
 */
export type ParcelaParaDividir = { valor: number; status: string; idMovimentoBancario?: number | null };

export type DivisaoParcela = { ok: true; pago: number; restante: number } | { ok: false; erro: string };

const centavos = (v: number) => Math.round(Number(v) * 100);

export function dividirParcela(parcela: ParcelaParaDividir, valorPago: number): DivisaoParcela {
	if (parcela.status === 'Liquidado') return { ok: false, erro: 'Esta parcela já está liquidada.' };
	if (parcela.idMovimentoBancario != null) return { ok: false, erro: 'Esta parcela já está vinculada a outro lançamento.' };
	const total = centavos(parcela.valor);
	const pago = centavos(valorPago);
	if (!Number.isFinite(pago) || pago <= 0) return { ok: false, erro: 'Informe o valor pago (maior que zero).' };
	if (pago >= total) return { ok: false, erro: 'O valor pago não é menor que a parcela: liquide a parcela inteira.' };
	return { ok: true, pago: pago / 100, restante: (total - pago) / 100 };
}

/** True when the value typed for a liquidation is smaller than the parcela (the screen asks "pagamento parcial?"). */
export const pagamentoMenorQueParcela = (valorParcela: number, valorPago: number) =>
	centavos(valorPago) > 0 && centavos(valorPago) < centavos(valorParcela);
