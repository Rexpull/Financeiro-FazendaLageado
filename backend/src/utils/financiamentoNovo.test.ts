import { describe, it, expect } from 'vitest';
import { camposDoFluxo, contaComoNovoNoFluxo, ehChequeEspecial, ehRenegociacao, valorNovoNoFluxo } from './financiamentoNovo';
import { financiamentosMensaisFluxo, montarFluxoCaixaAno, type FinanciamentoFluxo } from './fluxoCaixaAno';
import { resumoMesFluxo } from './fluxoResumo';
import type { MovimentoBancario } from '../models/MovimentoBancario';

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

	it('a renegotiation with valor liberado em conta counts only that value as new credit (23/12/2026)', () => {
		expect(ehRenegociacao({ modalidade: 'RENEGOCIACAO' })).toBe(true);
		expect(ehRenegociacao({ modalidade: 'CUSTEIO', idFinanciamentoOrigem: 5 })).toBe(true);
		expect(ehRenegociacao({ modalidade: 'CUSTEIO' })).toBe(false);
		expect(contaComoNovoNoFluxo({ modalidade: 'RENEGOCIACAO', valorLiberado: 50000 })).toBe(true);
		expect(contaComoNovoNoFluxo({ modalidade: 'CUSTEIO', idFinanciamentoOrigem: 5, valorLiberado: '1000.10' })).toBe(true);
		expect(contaComoNovoNoFluxo({ modalidade: 'RENEGOCIACAO', valorLiberado: 0 })).toBe(false);
		expect(valorNovoNoFluxo({ modalidade: 'RENEGOCIACAO', valor: 630000, valorLiberado: 50000.5 }, [{ valor: 740000 }])).toBe(50000.5);
		expect(valorNovoNoFluxo({ modalidade: 'RENEGOCIACAO', valor: 630000 }, [{ valor: 740000 }])).toBe(0);
		// valor liberado means nothing outside a renegotiation
		expect(valorNovoNoFluxo({ modalidade: 'CUSTEIO', valor: 1000, valorLiberado: 10 })).toBe(1000);
		const contratos: FinanciamentoFluxo[] = [
			{ id: 137, responsavel: 'RLF', numeroContrato: 'BB 223711930', dataContrato: '2026-11-08', valor: 630000, modalidade: 'RENEGOCIACAO', valorLiberado: 40000, parcelasList: [parcela(740000, '2027-11-08')] },
		];
		expect(financiamentosMensaisFluxo('2026', contratos, [], [])[10].contratados).toEqual({ f_137: { valor: 40000, descricao: 'RLF' } });
	});

	it('camposDoFluxo saves the valor liberado only on a renegotiation and the account only on a rotativo', () => {
		expect(camposDoFluxo({ modalidade: 'RENEGOCIACAO', valorLiberado: '1500.25', idContaCorrente: 53 }, null)).toEqual({ valorLiberado: 1500.25, idContaCorrente: null });
		expect(camposDoFluxo({ modalidade: 'CUSTEIO', valorLiberado: 1500 }, 9)).toEqual({ valorLiberado: 1500, idContaCorrente: null });
		expect(camposDoFluxo({ modalidade: 'CUSTEIO', valorLiberado: 1500 }, null)).toEqual({ valorLiberado: null, idContaCorrente: null });
		expect(camposDoFluxo({ modalidade: 'RENEGOCIACAO', valorLiberado: 0 }, null)).toEqual({ valorLiberado: null, idContaCorrente: null });
		expect(camposDoFluxo({ modalidade: 'ROTATIVO', idContaCorrente: '53' }, null)).toEqual({ valorLiberado: null, idContaCorrente: 53 });
		expect(camposDoFluxo({ modalidade: 'ROTATIVO', idContaCorrente: '' }, null)).toEqual({ valorLiberado: null, idContaCorrente: null });
		expect(ehChequeEspecial({ modalidade: 'ROTATIVO', idContaCorrente: 53 })).toBe(true);
		expect(ehChequeEspecial({ modalidade: 'ROTATIVO', idContaCorrente: null })).toBe(false);
		expect(ehChequeEspecial({ modalidade: 'CUSTEIO', idContaCorrente: 53 })).toBe(false);
	});
});

describe('cheque especial no Fluxo (ST ROTATIVO 30 OUT 26, 23/12/2026)', () => {
	const SANTANDER = 53;
	const BB = 24;
	const SICREDI = 48;
	const mov = (id: number, dt: string, valor: number, conta: number, extra: Partial<MovimentoBancario> = {}): MovimentoBancario =>
		({
			id,
			dtMovimento: `${dt}T00:00:00.000Z`,
			valor,
			tipoMovimento: valor < 0 ? 'D' : 'C',
			idContaCorrente: conta,
			modalidadeMovimento: 'financiamento',
			historico: 'PIX',
			...extra,
		}) as MovimentoBancario;
	const financiamentos: FinanciamentoFluxo[] = [
		{
			id: 206, idBanco: 74, responsavel: 'RLF', numeroContrato: 'ST ROTATIVO 30 OUT 26', dataContrato: '2026-10-30', valor: 150000,
			modalidade: 'ROTATIVO', idContaCorrente: SANTANDER,
			parcelasList: [{ valor: 150000, status: 'Liquidado', dt_vencimento: '2026-11-10', dt_liquidacao: '2026-11-03' }],
		},
		{
			// Sicredi rotativo without account: credited and paid by bank lines, like any contract
			id: 204, idBanco: 80, responsavel: 'RLF', numeroContrato: 'SI C61231934', dataContrato: '2026-11-10', valor: 97500, modalidade: 'ROTATIVO',
			parcelasList: [{ valor: 97500, status: 'Liquidado', dt_vencimento: '2026-12-31', dt_liquidacao: '2026-11-13' }],
		},
	];
	const movimentos = [
		mov(16310, '2026-10-30', -100000, SANTANDER, { idFinanciamento: 206 }),
		mov(16311, '2026-10-30', -50000, SANTANDER, { idFinanciamento: 206 }),
		mov(16240, '2026-10-30', 100000, BB, { modalidadeMovimento: 'transferencia' }),
		mov(16241, '2026-10-30', 50000, BB, { modalidadeMovimento: 'transferencia' }),
		mov(16458, '2026-11-03', -145000, BB, { modalidadeMovimento: 'transferencia' }),
		mov(16491, '2026-11-03', 145000, SANTANDER, { idFinanciamento: 206 }),
		mov(20000, '2026-11-10', 97500, SICREDI, { idFinanciamento: 204 }),
		mov(20001, '2026-11-13', -97000, SICREDI, { idFinanciamento: 204 }),
		mov(20002, '2026-11-13', -787.98, SICREDI, { idFinanciamento: 204 }),
	];
	const fluxo = (contas: number[]) =>
		montarFluxoCaixaAno({
			ano: '2026', contas, tipoAgrupamento: 'centros', movimentos, planos: [], centrosCustos: [], financiamentos,
			parcelasDoAno: [], pessoas: [], bancos: [{ id: 74, nome: 'SANTANDER' }, { id: 80, nome: 'SICREDI' }],
			planosFinanciamento: {} as never,
		}).dadosMensais.map((m) => resumoMesFluxo(m));

	it('all accounts: novo in October, paid on 03/11 (not on 30/10); the Sicredi debits are one payment in November', () => {
		const [out, nov] = fluxo([SANTANDER, BB, SICREDI]).slice(9, 11);
		expect(out).toMatchObject({ pagos: 0, novos: 150000, saldoFinanciamentos: -150000 });
		expect(nov).toMatchObject({ pagos: 247787.98, novos: 97500 });
	});

	it('only the account of the limit: the payoff is in it; another account does not see it', () => {
		expect(fluxo([SANTANDER])[10].pagos).toBe(150000);
		expect(fluxo([SANTANDER])[9].pagos).toBe(0);
		expect(fluxo([BB])[10].pagos).toBe(0);
		expect(fluxo([SICREDI])[10].pagos).toBe(97787.98);
	});
});
