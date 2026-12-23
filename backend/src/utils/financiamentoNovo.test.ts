import { describe, it, expect } from 'vitest';
import { contaComoNovoNoFluxo, valorNovoNoFluxo } from './financiamentoNovo';
import { financiamentosMensaisFluxo, type FinanciamentoFluxo } from './fluxoCaixaAno';

const parcela = (valor: number, dt_vencimento: string) => ({ valor, status: 'Aberto' as const, dt_vencimento, dt_liquidacao: null });

describe('financiamentos novos no Fluxo (pedidos de 18 e 19/12/2026)', () => {
	it('a renegotiation is not new credit, by origin or by modalidade', () => {
		expect(contaComoNovoNoFluxo({ modalidade: 'CUSTEIO' })).toBe(true);
		expect(contaComoNovoNoFluxo({ modalidade: null })).toBe(true);
		expect(contaComoNovoNoFluxo({ modalidade: 'ROTATIVO' })).toBe(true);
		expect(contaComoNovoNoFluxo({ modalidade: 'RENEGOCIACAO' })).toBe(false);
		expect(contaComoNovoNoFluxo({ modalidade: 'CUSTEIO', idFinanciamentoOrigem: 5 })).toBe(false);
	});

	it('the value is the valor do contrato (principal); the parcelas only when the contract has no valor', () => {
		const parcelas = [{ valor: 285135.64 }];
		expect(valorNovoNoFluxo({ valor: 250056.21 }, parcelas)).toBe(250056.21);
		expect(valorNovoNoFluxo({ valor: '520000' }, [{ valor: 585000 }])).toBe(520000);
		expect(valorNovoNoFluxo({ valor: 0 }, [{ valor: 400 }, { valor: 400.5 }])).toBe(800.5);
		expect(valorNovoNoFluxo({ valor: null })).toBe(0);
	});

	it('November 2026: the BB renegotiations leave the cell and each new contract counts its valor do contrato', () => {
		const contratos: FinanciamentoFluxo[] = [
			{ id: 137, responsavel: 'RLF', numeroContrato: 'BB 223711930', dataContrato: '2026-11-08', valor: 6300, modalidade: 'RENEGOCIACAO', parcelasList: [parcela(740000, '2027-11-08')] },
			{ id: 138, responsavel: 'RLF', numeroContrato: 'BB 930600044', dataContrato: '2026-11-17', valor: 659649.21, modalidade: 'RENEGOCIACAO', parcelasList: [parcela(458000, '2027-11-09'), parcela(419000, '2028-11-09')] },
			{ id: 140, idPessoa: 3, responsavel: 'RLF', numeroContrato: 'NADIR', dataContrato: '2026-11-09', valor: 375000, modalidade: 'PARTICULAR', parcelasList: [parcela(452559.39, '2027-11-09')] },
			{ id: 141, responsavel: 'RLF', numeroContrato: 'SI C61231934', dataContrato: '2026-11-10', valor: 97500, modalidade: 'ROTATIVO', parcelasList: [parcela(97500, '2026-11-20')] },
		];
		const nov = financiamentosMensaisFluxo('2026', contratos, [{ id: 3, nome: 'Nadir' }], [])[10].contratados;
		expect(nov).toEqual({ p_3: { valor: 375000, descricao: 'Nadir' }, f_141: { valor: 97500, descricao: 'RLF' } });
	});
});
