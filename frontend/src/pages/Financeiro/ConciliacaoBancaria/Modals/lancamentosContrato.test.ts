import { describe, it, expect } from 'vitest';
import type { MovimentoBancario } from '../../../../../../backend/src/models/MovimentoBancario';
import { debitosDe, janelaDeBusca, juntarLancamentos, pagamentosDosDebitos, situacaoDoLancamento, somaDebitos } from './lancamentosContrato';

const mov = (id: number, valor: number, extra: Partial<MovimentoBancario> = {}) =>
	({ id, valor, tipoMovimento: valor < 0 ? 'D' : 'C', dtMovimento: '2026-10-30T00:00:00.000Z', historico: `L${id}`, ...extra }) as MovimentoBancario;

describe('lançamentos de um contrato (30/11/2026)', () => {
	it('the line itself goes first and no line is added twice', () => {
		const principal = mov(1, -100000);
		expect(juntarLancamentos(principal, [mov(2, -50000), mov(1, -100000), mov(2, -50000), mov(3, 145000)]).map((m) => m.id)).toEqual([1, 2, 3]);
		expect(juntarLancamentos(principal, []).map((m) => m.id)).toEqual([1]);
	});

	it('debits only, summed exactly to the cent and sent positive', () => {
		const lista = [mov(1, -100000), mov(2, -50000.1), mov(3, 145000), mov(4, -0.2)];
		const debitos = debitosDe(lista);
		expect(debitos.map((m) => m.id)).toEqual([1, 2, 4]);
		expect(somaDebitos(debitos)).toBe(150000.3);
		expect(pagamentosDosDebitos(debitos)).toEqual([
			{ valor: 100000, idMovimentoBancario: 1 },
			{ valor: 50000.1, idMovimentoBancario: 2 },
			{ valor: 0.2, idMovimentoBancario: 4 },
		]);
	});

	it('search window: 60 days around the line (month and year boundaries included)', () => {
		expect(janelaDeBusca('2026-10-30T00:00:00.000Z')).toEqual({ inicio: '2026-08-31', fim: '2026-12-29' });
		expect(janelaDeBusca('2026-01-15', 30)).toEqual({ inicio: '2025-12-16', fim: '2026-02-14' });
		const semData = janelaDeBusca(undefined);
		expect(semData.inicio < semData.fim).toBe(true);
	});

	it('tells what a found line is today', () => {
		const nome = (id: number) => (id === 206 ? 'ST ROTATIVO 30 OUT 26' : undefined);
		expect(situacaoDoLancamento({ modalidadeMovimento: 'financiamento', idFinanciamento: 206 }, 206, nome)).toEqual({ texto: 'Já está neste contrato', tipo: 'neste' });
		expect(situacaoDoLancamento({ modalidadeMovimento: 'financiamento', idFinanciamento: 206 }, 9, nome)).toEqual({ texto: 'Financiamento: ST ROTATIVO 30 OUT 26', tipo: 'outro' });
		expect(situacaoDoLancamento({ modalidadeMovimento: 'financiamento', idFinanciamento: 7 }, null, nome).texto).toBe('Financiamento: contrato 7');
		expect(situacaoDoLancamento({ modalidadeMovimento: 'transferencia', idPlanoContas: 171 }, 206, nome).texto).toBe('Movimentação sem efeito');
		expect(situacaoDoLancamento({ modalidadeMovimento: 'padrao', idPlanoContas: 5 }, 206, nome).texto).toBe('Receita/Despesa');
		expect(situacaoDoLancamento({ modalidadeMovimento: 'padrao', resultadoList: [{} as never] }, 206, nome).texto).toBe('Receita/Despesa');
		expect(situacaoDoLancamento({ modalidadeMovimento: 'padrao', idPlanoContas: null }, 206, nome)).toEqual({ texto: 'Pendente', tipo: 'pendente' });
	});
});
