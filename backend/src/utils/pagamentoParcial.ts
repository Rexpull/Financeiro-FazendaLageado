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

/**
 * One parcela paid by several debits at once (asked by the client on 30/11/2026): each debit liquidates its own part.
 * - the debits are taken from the smallest to the largest; each one but the last must fit in what is still open;
 * - the last debit takes the rest: smaller than the rest → the rest stays open (`quitar` false) or the parcela is
 *   closed with a discount (`quitar` true); equal or larger → it liquidates the rest with its own value (interest).
 * Same meaning as liquidating with one debit, where the parcela takes the value paid.
 */
export type PagamentoDebito = { valor: number; idMovimentoBancario: number };
export type DivisaoEntreDebitos =
	| { ok: true; partes: PagamentoDebito[]; restante: number | null }
	| { ok: false; erro: string };

export function dividirParcelaEntreDebitos(parcela: ParcelaParaDividir, pagamentos: PagamentoDebito[], quitar: boolean): DivisaoEntreDebitos {
	if (parcela.status === 'Liquidado') return { ok: false, erro: 'Esta parcela já está liquidada.' };
	if (parcela.idMovimentoBancario != null) return { ok: false, erro: 'Esta parcela já está vinculada a outro lançamento.' };
	if (!Array.isArray(pagamentos) || pagamentos.length === 0) return { ok: false, erro: 'Escolha os débitos que pagam a parcela.' };
	const ids = new Set<number>();
	// a debit's value is stored negative in the bank line: what counts is its size
	const itens = pagamentos.map((p) => ({ id: Number(p.idMovimentoBancario), c: Math.abs(centavos(p.valor)) }));
	for (const it of itens) {
		if (!Number.isInteger(it.id) || it.id <= 0) return { ok: false, erro: 'Lançamento bancário inválido.' };
		if (ids.has(it.id)) return { ok: false, erro: 'O mesmo débito foi escolhido duas vezes.' };
		ids.add(it.id);
		if (!Number.isFinite(it.c) || it.c <= 0) return { ok: false, erro: 'Cada débito precisa ter valor maior que zero.' };
	}
	itens.sort((a, b) => a.c - b.c);
	let aberto = centavos(parcela.valor);
	const partes: PagamentoDebito[] = [];
	for (const it of itens.slice(0, -1)) {
		if (it.c >= aberto) {
			return { ok: false, erro: 'Os débitos escolhidos somam mais que a parcela: ajuste o valor da parcela em "Editar Parcelas" ou escolha menos débitos.' };
		}
		partes.push({ valor: it.c / 100, idMovimentoBancario: it.id });
		aberto -= it.c;
	}
	const ultimo = itens[itens.length - 1];
	partes.push({ valor: ultimo.c / 100, idMovimentoBancario: ultimo.id });
	const restante = ultimo.c < aberto && !quitar ? (aberto - ultimo.c) / 100 : null;
	return { ok: true, partes, restante };
}

/** True when the value typed for a liquidation is smaller than the parcela (the screen asks "pagamento parcial?"). */
export const pagamentoMenorQueParcela = (valorParcela: number, valorPago: number) =>
	centavos(valorPago) > 0 && centavos(valorPago) < centavos(valorParcela);
