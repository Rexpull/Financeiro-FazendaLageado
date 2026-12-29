import { describe, it, expect } from 'vitest';
import type { FinanciamentoDetalhadoDTO } from '../../../../../backend/src/models/FinanciamentoDetalhadoDTO';
import { abasDeConta, contaDoNovo, novoDeRenegociacao, SEM_CONTA, somarNovos, valorDoNovo } from './detalheNovosRegras';

const fin = (id: number, extra: Partial<FinanciamentoDetalhadoDTO> = {}): FinanciamentoDetalhadoDTO => ({
	id,
	numeroContrato: `C-${id}`,
	valorTotal: 1000,
	credor: 'BB',
	dataContrato: '2026-11-10',
	contas: [],
	parcelas: [{ id: id * 10, numParcela: 1, valor: 1100, dt_vencimento: '2027-11-10', status: 'Aberto' }],
	...extra,
});

describe('detalhe dos Novos por conta (23/12/2026)', () => {
	it('each contract goes to the tab of its account; none linked goes last', () => {
		const lista = [fin(1, { contas: ['SICREDI - DCC'] }), fin(2), fin(3, { contas: ['BB GFS', 'SANTANDER RLF'] }), fin(4, { contas: ['SANTANDER RLF'] })];
		expect(lista.map(contaDoNovo)).toEqual(['SICREDI - DCC', SEM_CONTA, 'BB GFS', 'SANTANDER RLF']);
		expect(abasDeConta(lista)).toEqual(['BB GFS', 'SANTANDER RLF', 'SICREDI - DCC', SEM_CONTA]);
		expect(abasDeConta([fin(5, { contas: ['BB GFS'] })])).toEqual(['BB GFS']);
	});

	it('a renegotiation counts only its valor liberado; others the valor do contrato; totals in cents', () => {
		const reneg = fin(6, { modalidade: 'RENEGOCIACAO', valorTotal: 630000, valorLiberado: 40000.1 });
		expect(novoDeRenegociacao(reneg)).toBe(true);
		expect(valorDoNovo(reneg)).toBe(40000.1);
		expect(valorDoNovo(fin(7, { idFinanciamentoOrigem: 3, valorLiberado: 0.2 }))).toBe(0.2);
		expect(valorDoNovo(fin(8, { valorTotal: 0.1 }))).toBe(0.1);
		expect(novoDeRenegociacao(fin(8))).toBe(false);
		expect(somarNovos([reneg, fin(7, { idFinanciamentoOrigem: 3, valorLiberado: 0.2 }), fin(8, { valorTotal: 0.1 })])).toBe(40000.4);
	});
});
