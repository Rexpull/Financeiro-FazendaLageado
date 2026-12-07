import { describe, it, expect } from 'vitest';
import { margemTxt, mesInicialEvolucao, montarResumoFluxo } from './fluxoResumoTela';
import type { SaldoMes } from '../../../../../backend/src/utils/fluxoResumo';

const vazio = {};
const NOV = {
	receitas: { 60: 5000 },
	despesas: { '1000': { filhos: { 42: 3000 } }, '2000': { filhos: { 50: 800 } } },
	financiamentos: { contratados: { b_1: { valor: 900 } }, pagosBanco: 1500 },
};
const DEZ = { receitas: { 60: 4000 }, despesas: { '1000': { filhos: { 42: 2800 } }, '2000': { filhos: { 50: 400 } } }, financiamentos: { contratados: { b_1: { valor: 200 } }, pagosBanco: 700 } };
const MESES = [...Array(10).fill(vazio), NOV, DEZ];
const saldo = (mes: number, saldoInicial: number | null, saldoFinal: number | null, informado = false): SaldoMes => ({ mes: `2026-${String(mes).padStart(2, '0')}`, saldoInicial, saldoFinal, informado });
const SALDOS = [...Array.from({ length: 9 }, (_, i) => saldo(i + 1, null, null)), saldo(10, 500, 500, true), saldo(11, 500, 1100), saldo(12, 1100, 1400)];

describe('linhas do novo Fluxo de Caixa', () => {
	it("months before the início are blank; Nov/Dez follow the client's example", () => {
		const { linhas } = montarResumoFluxo(MESES, 2026, SALDOS, new Date(2026, 11, 7));
		expect(linhas.slice(0, 9).every((l) => l.foraDoControle && l.saldoInicial === null)).toBe(true);
		expect(linhas[9]).toMatchObject({ foraDoControle: false, semMovimento: true, saldoInicial: 500, saldoInformado: true });
		expect(linhas[10]).toMatchObject({ receitas: 5000, saldoOperacional: 2000, margemOperacional: 0.4, geracao: 600, saldoInicial: 500, saldoFinal: 1100 });
		expect(linhas[11]).toMatchObject({ geracao: 300, saldoInicial: 1100, saldoFinal: 1400, saldoInformado: false });
	});

	it('yearly row: sums, margins over the year revenue, saldo inicial of the first month and saldo final of the last', () => {
		const { total } = montarResumoFluxo(MESES, 2026, SALDOS, new Date(2026, 11, 7));
		expect(total).toMatchObject({ receitas: 9000, pagos: 2200, novos: 1100, geracao: 900, margemFinanciamentos: 0.1, saldoInicial: 500, saldoFinal: 1400, ultimoMes: 11 });
	});

	it('without saldos (some accounts only): values stay, saldos are empty', () => {
		const { linhas, total } = montarResumoFluxo(MESES, 2026, null, new Date(2026, 11, 7));
		expect(linhas[10]).toMatchObject({ geracao: 600, saldoInicial: null, saldoFinal: null });
		expect(total).toMatchObject({ saldoInicial: null, saldoFinal: null });
	});

	it('the year stops at the current month: future months do not set the yearly saldo final', () => {
		const { total, linhas } = montarResumoFluxo([...Array(10).fill(vazio), NOV, vazio], 2026, SALDOS, new Date(2026, 10, 20));
		expect(total).toMatchObject({ ultimoMes: 10, saldoFinal: 1100 });
		expect(mesInicialEvolucao(linhas, total)).toBe(10);
	});

	it('a future year with nothing yet: no last month, evolution opens on the first month in the control', () => {
		const { total, linhas } = montarResumoFluxo(Array(12).fill(vazio), 2028, null, new Date(2026, 11, 7));
		expect(total.ultimoMes).toBeNull();
		expect(mesInicialEvolucao(linhas, total)).toBe(0);
	});

	it('margin text', () => {
		expect(margemTxt(0.24)).toBe('24,0%');
		expect(margemTxt(-0.075)).toBe('-7,5%');
		expect(margemTxt(null)).toBe('—');
	});
});
