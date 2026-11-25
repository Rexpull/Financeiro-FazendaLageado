import { describe, it, expect } from 'vitest';
import { dividirParcela, pagamentoMenorQueParcela } from './pagamentoParcial';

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
