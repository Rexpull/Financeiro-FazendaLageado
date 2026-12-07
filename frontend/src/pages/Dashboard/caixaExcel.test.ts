import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import type { CaixaMes } from '../../services/caixaService';
import { abasCaixaExcel, nomeArquivoCaixa, pastaCaixaExcel } from './caixaExcel';
import { FORMATO_BRL } from './planilhaDashboard';

const ponto = (valor: number, data: string) => ({ valor, data, aporteNecessario: Math.max(0, -valor), caixaNecessario: 0 });

const DADOS: CaixaMes = {
	ano: 2026,
	mes: 12,
	saldoInicial: -1500.5,
	saldoInicialAtualizadoEm: null,
	dias: [
		{ data: '2026-12-01', boletos: 1000, financiamento: 0, saldo: -2500.5, previsaoC: 5000, previsaoD: 0, previsao: 5000, saldoFinal: 2499.5 },
		{ data: '2026-12-02', boletos: 0, financiamento: 3000, saldo: -500.5, previsaoC: 0, previsaoD: 250.25, previsao: -250.25, saldoFinal: -750.75 },
	],
	totais: { boletos: 1000, financiamento: 3000, previsaoC: 5000, previsaoD: 250.25, previsao: 4749.75, saldo: -500.5, saldoFinal: -750.75 },
	minimo: { saldo: ponto(-2500.5, '2026-12-01'), saldoFinal: ponto(-750.75, '2026-12-02') },
	lancamentos: [
		{ id: 2, tipo: 'PREVISAO', natureza: 'D', data: '2026-12-02', descricao: 'Energia', valor: 250.25, criadoEm: null, atualizadoEm: null },
		{ id: 1, tipo: 'PREVISAO', natureza: 'C', data: '2026-12-01', descricao: 'Venda de leite', valor: 5000, criadoEm: null, atualizadoEm: null },
		{ id: 3, tipo: 'BOLETO', natureza: 'D', data: '2026-12-01', descricao: 'Boletos', valor: 1000, criadoEm: null, atualizadoEm: null },
	],
	parcelas: [
		{ id: 9, data: '2026-12-02', valor: 3000, status: 'Aberto', numParcela: 4, idFinanciamento: 7, contrato: 'SI-7', tomador: 'JPT', banco: 'Sicredi', modalidade: 'CUSTEIO', considerada: true, consideradaManual: false },
		{ id: 8, data: '2026-12-01', valor: 800, status: 'Liquidado', numParcela: 2, idFinanciamento: 6, contrato: 'BB-6', tomador: 'GFS', banco: 'BB', modalidade: 'INVESTIMENTO', considerada: false, consideradaManual: true },
	],
} as CaixaMes;

describe('Excel do Caixa (02/12/2026)', () => {
	it('four tabs: resumo, daily table with a total row, financing parcelas and forecast movements', () => {
		const abas = abasCaixaExcel(DADOS);
		expect(abas.map((a) => a.nome)).toEqual(['Resumo', 'Caixa diário', 'Financiamentos', 'Movimentações previstas']);

		const [resumo, dias, fin, prev] = abas;
		expect(resumo.linhas.find((l) => l.Item === 'Saldo inicial')?.Valor).toBe(-1500.5);
		expect(resumo.linhas.find((l) => l.Item === 'Dia do menor saldo')?.Valor).toBe('02/12/2026');

		expect(dias.linhas).toHaveLength(3);
		expect(dias.linhas[0]).toMatchObject({ Data: '01/12/2026', Dia: 'Ter', Boletos: 1000, 'Saldo com previsões': 2499.5 });
		expect(dias.linhas[2]).toMatchObject({ Data: 'Total', Financiamento: 3000, 'Movimentações previstas': 4749.75, 'Saldo com previsões': -750.75 });

		// by due date; whether it enters the balance is spelled out
		expect(fin.linhas.map((l) => [l.Vencimento, l.Contrato, l['Entra no saldo']])).toEqual([
			['01/12/2026', 'BB-6', 'Não'],
			['02/12/2026', 'SI-7', 'Sim'],
		]);

		// only forecasts (boletos are in the daily table), entradas positive and saídas negative
		expect(prev.linhas).toEqual([
			{ Data: '01/12/2026', Tipo: 'Entrada', Descrição: 'Venda de leite', Valor: 5000 },
			{ Data: '02/12/2026', Tipo: 'Saída', Descrição: 'Energia', Valor: -250.25 },
		]);
	});

	it('saldo inicial not informed is written as text, not as zero', () => {
		const resumo = abasCaixaExcel({ ...DADOS, saldoInicial: null })[0];
		expect(resumo.linhas.find((l) => l.Item === 'Saldo inicial')?.Valor).toBe('não informado');
	});

	it('the workbook keeps money as numbers in R$ format, and empty tabs say why', () => {
		const wb = pastaCaixaExcel({ ...DADOS, lancamentos: [], parcelas: [] });
		expect(wb.SheetNames).toEqual(['Resumo', 'Caixa diário', 'Financiamentos', 'Movimentações previstas']);
		const ws = wb.Sheets['Caixa diário'];
		const b2 = ws['C2'] as XLSX.CellObject;
		expect(b2).toMatchObject({ t: 'n', v: 1000, z: FORMATO_BRL });
		expect((wb.Sheets['Financiamentos']['A1'] as XLSX.CellObject).v).toBe('Nenhuma parcela de financiamento no mês.');
		expect((wb.Sheets['Movimentações previstas']['A1'] as XLSX.CellObject).v).toBe('Nenhuma movimentação prevista no mês.');
	});

	it('file name carries the month', () => {
		expect(nomeArquivoCaixa({ ano: 2026, mes: 3 })).toBe('caixa_2026-03.xlsx');
	});
});
