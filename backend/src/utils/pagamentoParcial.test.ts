import { describe, it, expect } from 'vitest';
import { dividirParcela, dividirParcelaEntreDebitos, pagamentoMenorQueParcela } from './pagamentoParcial';

describe('dividirParcela', () => {
	it('splits in cents so the two parts add up to the parcela', () => {
		expect(dividirParcela({ valor: 10000.1, status: 'Aberto' }, 6000.05)).toEqual({ ok: true, pago: 6000.05, restante: 4000.05 });
		expect(dividirParcela({ valor: 0.3, status: 'Vencido' }, 0.1)).toEqual({ ok: true, pago: 0.1, restante: 0.2 });
		expect(dividirParcela({ valor: 570143.11, status: 'Aberto', idMovimentoBancario: null }, 200000)).toEqual({ ok: true, pago: 200000, restante: 370143.11 });
	});

	it('refuses a full or bigger value, zero, a paid parcela and one already linked to a debit', () => {
		expect(dividirParcela({ valor: 100, status: 'Aberto' }, 100)).toMatchObject({ ok: false });
		expect(dividirParcela({ valor: 100, status: 'Aberto' }, 150)).toMatchObject({ ok: false });
		expect(dividirParcela({ valor: 100, status: 'Aberto' }, 0)).toMatchObject({ ok: false });
		expect(dividirParcela({ valor: 100, status: 'Aberto' }, NaN)).toMatchObject({ ok: false });
		expect(dividirParcela({ valor: 100, status: 'Liquidado' }, 50)).toEqual({ ok: false, erro: 'Esta parcela já está liquidada.' });
		expect(dividirParcela({ valor: 100, status: 'Aberto', idMovimentoBancario: 9 }, 50)).toMatchObject({ ok: false });
	});
});

describe('pagamentoMenorQueParcela', () => {
	it('compares in cents', () => {
		expect(pagamentoMenorQueParcela(100, 99.99)).toBe(true);
		expect(pagamentoMenorQueParcela(100, 100)).toBe(false);
		expect(pagamentoMenorQueParcela(100.1, 100.1000001)).toBe(false);
		expect(pagamentoMenorQueParcela(100, 0)).toBe(false);
		expect(pagamentoMenorQueParcela(100, 120)).toBe(false);
	});
});

describe('dividirParcelaEntreDebitos (one parcela paid by several debits, 30/11/2026)', () => {
	const aberta = { valor: 150000, status: 'Aberto' as const };

	it('two debits that add up to the parcela: one liquidated part each, nothing left open', () => {
		const r = dividirParcelaEntreDebitos(aberta, [{ valor: 100000, idMovimentoBancario: 16310 }, { valor: 50000, idMovimentoBancario: 16311 }], false);
		expect(r).toEqual({
			ok: true,
			partes: [
				{ valor: 50000, idMovimentoBancario: 16311 },
				{ valor: 100000, idMovimentoBancario: 16310 },
			],
			restante: null,
		});
	});

	it('works in cents: three debits of 0,10 pay 0,30; values arrive positive even when sent negative', () => {
		const r = dividirParcelaEntreDebitos({ valor: 0.3, status: 'Vencido' }, [1, 2, 3].map((i) => ({ valor: -0.1, idMovimentoBancario: i })), false);
		expect(r).toMatchObject({ ok: true, restante: null });
		if (r.ok) expect(r.partes.map((p) => p.valor)).toEqual([0.1, 0.1, 0.1]);
	});

	it('less than the parcela: the rest stays open, or the parcela closes with a discount when asked', () => {
		const pg = [{ valor: 60000, idMovimentoBancario: 1 }, { valor: 40000.01, idMovimentoBancario: 2 }];
		expect(dividirParcelaEntreDebitos(aberta, pg, false)).toMatchObject({ ok: true, restante: 49999.99 });
		expect(dividirParcelaEntreDebitos(aberta, pg, true)).toMatchObject({ ok: true, restante: null });
	});

	it('more than the parcela (interest): the largest debit goes last and liquidates the rest with its own value', () => {
		const r = dividirParcelaEntreDebitos(aberta, [{ valor: 120000, idMovimentoBancario: 1 }, { valor: 31000, idMovimentoBancario: 2 }], false);
		expect(r).toEqual({ ok: true, partes: [{ valor: 31000, idMovimentoBancario: 2 }, { valor: 120000, idMovimentoBancario: 1 }], restante: null });
	});

	it('refuses: paid or linked parcela, no debit, repeated debit, zero value, and debits that overflow before the last', () => {
		const um = [{ valor: 10, idMovimentoBancario: 1 }];
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Liquidado' }, um, false)).toEqual({ ok: false, erro: 'Esta parcela já está liquidada.' });
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto', idMovimentoBancario: 5 }, um, false)).toMatchObject({ ok: false });
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto' }, [], false)).toMatchObject({ ok: false });
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto' }, [um[0], um[0]], false)).toEqual({ ok: false, erro: 'O mesmo débito foi escolhido duas vezes.' });
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto' }, [{ valor: 0, idMovimentoBancario: 1 }], false)).toMatchObject({ ok: false });
		expect(dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto' }, [{ valor: 10, idMovimentoBancario: 0 }], false)).toMatchObject({ ok: false });
		const estoura = dividirParcelaEntreDebitos({ valor: 100, status: 'Aberto' }, [{ valor: 60, idMovimentoBancario: 1 }, { valor: 60, idMovimentoBancario: 2 }, { valor: 70, idMovimentoBancario: 3 }], false);
		expect(estoura).toMatchObject({ ok: false });
	});
});
