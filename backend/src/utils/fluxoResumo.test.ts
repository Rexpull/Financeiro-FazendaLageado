import { describe, it, expect } from 'vitest';
import { INICIO_FLUXO_SALDO, resumoMesFluxo, saldosDoAno, somarResumos } from './fluxoResumo';
import { INICIO_FLUXO } from '../../../frontend/src/pages/Financeiro/FluxoDeCaixa/fluxoMensalRegras';

// The client's example (photo of 30/11/2026), in R$ mil: Nov 5.000 / 3.000 / 800 / pagos 1.500 / novos 900
const NOV = {
	receitas: { 60: 4000, 61: 1000 },
	despesas: { '1000': { filhos: { 42: 3000 } }, '2000': { filhos: { 50: 800 } } },
	financiamentos: { contratados: { b_1: { valor: 900 } }, pagosBanco: 1500, pagos: { b_1: { valor: 999 } } },
};
const DEZ = {
	receitas: { 60: 4000 },
	despesas: { '1000': { filhos: { 42: 2800 } }, '2000': { filhos: { 50: 400 } } },
	financiamentos: { contratados: { b_1: { valor: 200 } }, pagosBanco: 700 },
};

describe('novo visual do Fluxo de Caixa (02/12/2026)', () => {
	it("the client's example: three blocks and the three margins over revenue", () => {
		expect(resumoMesFluxo(NOV)).toEqual({
			receitas: 5000,
			custeio: 3000,
			saldoOperacional: 2000,
			margemOperacional: 0.4,
			investimentos: 800,
			saldoAposInvestimentos: 1200,
			margemInvestimentos: 0.24,
			pagos: 1500, // what left the bank, not the parcelas liquidated (999)
			novos: 900,
			saldoFinanciamentos: 600, // pagos − novos
			geracao: 600,
		});
		expect(resumoMesFluxo(NOV)).not.toHaveProperty('margemFinanciamentos');
		expect(resumoMesFluxo(DEZ)).toMatchObject({ saldoOperacional: 1200, margemOperacional: 0.3, saldoAposInvestimentos: 800, margemInvestimentos: 0.2, saldoFinanciamentos: 500, geracao: 300 });
	});

	it('empty month (or before the início): zeros and no margin', () => {
		expect(resumoMesFluxo({})).toMatchObject({ receitas: 0, saldoFinanciamentos: 0, geracao: 0, margemOperacional: null });
	});

	it('cents: rateio values with many decimals add up exactly', () => {
		const r = resumoMesFluxo({ receitas: { 1: 0.1, 2: 0.2 }, despesas: { '1000': { filhos: { 3: 0.3 } } } });
		expect(r.saldoOperacional).toBe(0);
	});

	it("video 11/12/2026: financing saldo is pagos − novos on its own (Oct: 1.651.888 − 720.143), the saldo final still takes it", () => {
		const out = resumoMesFluxo({ receitas: { 1: 4_000_000 }, despesas: { '1000': { filhos: { 2: 3_000_000 } } }, financiamentos: { pagosBanco: 1_651_888, contratados: { a: { valor: 720_143 } } } });
		expect(out.saldoFinanciamentos).toBe(931_745);
		expect(out.geracao).toBe(1_000_000 - 931_745);
		// contracted more than paid: negative saldo, the cash goes up
		const credito = resumoMesFluxo({ financiamentos: { pagosBanco: 100, contratados: { a: { valor: 400 } } } });
		expect(credito).toMatchObject({ saldoFinanciamentos: -300, geracao: 300 });
	});

	it('yearly sum recomputes the margins over the summed revenue', () => {
		const total = somarResumos([resumoMesFluxo(NOV), resumoMesFluxo(DEZ)]);
		expect(total).toMatchObject({ receitas: 9000, custeio: 5800, investimentos: 1200, pagos: 2200, novos: 1100, saldoFinanciamentos: 1100, geracao: 900 });
	});

	it("saldos follow the client's rule: Dez starts with Nov's saldo final (500 + 600 = 1.100 → 1.400)", () => {
		const geracao = { '2026-10': 0, '2026-11': 600, '2026-12': 300 };
		const saldos = saldosDoAno(2026, geracao, { '2026-11': 500 });
		expect(saldos).toHaveLength(12);
		expect(saldos.slice(0, 10).every((s) => s.saldoInicial === null && s.saldoFinal === null)).toBe(true);
		expect(saldos[10]).toEqual({ mes: '2026-11', saldoInicial: 500, saldoFinal: 1100, informado: true });
		expect(saldos[11]).toEqual({ mes: '2026-12', saldoInicial: 1100, saldoFinal: 1400, informado: false });
	});

	it('an informed saldo overrides the carried one (editing for an "eventualidade"), and carries across years', () => {
		const geracao = { '2026-10': 100, '2026-11': -50.5, '2026-12': 10, '2027-01': 1, '2027-02': 2 };
		const s2027 = saldosDoAno(2027, geracao, { '2026-10': 1000, '2027-02': 5000 });
		expect(s2027[0]).toEqual({ mes: '2027-01', saldoInicial: 1059.5, saldoFinal: 1060.5, informado: false });
		expect(s2027[1]).toEqual({ mes: '2027-02', saldoInicial: 5000, saldoFinal: 5002, informado: true });
		expect(s2027[2]).toMatchObject({ saldoInicial: 5002 });
	});

	it('negative saldo inicial works; nothing informed = no saldo; a year before the início = no saldo', () => {
		expect(saldosDoAno(2026, { '2026-10': 10 }, { '2026-10': -300 })[9]).toMatchObject({ saldoInicial: -300, saldoFinal: -290 });
		expect(saldosDoAno(2026, { '2026-11': 600 }, {}).every((s) => s.saldoInicial === null)).toBe(true);
		const antes = saldosDoAno(2025, {}, { '2025-05': 10 });
		expect(antes).toHaveLength(12);
		expect(antes.every((s) => s.saldoInicial === null)).toBe(true);
		// months before the início do controle are never counted, even if informed
		expect(saldosDoAno(2026, {}, { '2026-05': 99 })[4]).toMatchObject({ saldoInicial: null, informado: false });
	});

	it('same início do controle as the Fluxo screen', () => {
		expect(INICIO_FLUXO_SALDO).toEqual(INICIO_FLUXO);
	});
});
