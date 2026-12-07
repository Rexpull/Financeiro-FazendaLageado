import * as XLSX from 'xlsx';
import type { CaixaMes } from '../../services/caixaService';
import { FORMATO_BRL, planilhaComFormatos } from './planilhaDashboard';
import { MESES_CAIXA } from './caixaRegras';

/**
 * Excel of the Dashboard "Caixa" month (asked by the client on 02/12/2026): the daily table plus the financing
 * parcelas and the forecast movements behind it. Money cells stay numbers, shown as R$ in Excel.
 */

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const diaSemana = (iso: string) => DIAS_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export type AbaCaixa = { nome: string; linhas: Array<Record<string, string | number>>; formatos: Record<string, string>; larguras: Record<string, number> };

export function abasCaixaExcel(dados: CaixaMes): AbaCaixa[] {
	const mesTxt = `${MESES_CAIXA[dados.mes - 1]}/${dados.ano}`;

	const resumo: AbaCaixa = {
		nome: 'Resumo',
		linhas: [
			{ Item: 'Mês', Valor: mesTxt },
			{ Item: 'Saldo inicial', Valor: dados.saldoInicial ?? 'não informado' },
			{ Item: 'Boletos', Valor: dados.totais.boletos },
			{ Item: 'Financiamentos', Valor: dados.totais.financiamento },
			{ Item: 'Entradas previstas', Valor: dados.totais.previsaoC },
			{ Item: 'Saídas previstas', Valor: dados.totais.previsaoD },
			{ Item: 'Saldo sem previsões no fim do mês', Valor: dados.totais.saldo },
			{ Item: 'Saldo com previsões no fim do mês', Valor: dados.totais.saldoFinal },
			{ Item: 'Menor saldo com previsões', Valor: dados.minimo.saldoFinal.valor },
			{ Item: 'Dia do menor saldo', Valor: dataBR(dados.minimo.saldoFinal.data) },
			{ Item: 'Aporte necessário', Valor: dados.minimo.saldoFinal.aporteNecessario },
		],
		formatos: { Valor: FORMATO_BRL },
		larguras: { Item: 36, Valor: 20 },
	};

	const dias: AbaCaixa = {
		nome: 'Caixa diário',
		linhas: [
			...dados.dias.map((d) => ({
				Data: dataBR(d.data),
				Dia: diaSemana(d.data),
				Boletos: d.boletos,
				Financiamento: d.financiamento,
				'Saldo sem previsões': d.saldo,
				'Entradas previstas': d.previsaoC,
				'Saídas previstas': d.previsaoD,
				'Movimentações previstas': d.previsao,
				'Saldo com previsões': d.saldoFinal,
			})),
			{
				Data: 'Total',
				Dia: '',
				Boletos: dados.totais.boletos,
				Financiamento: dados.totais.financiamento,
				'Saldo sem previsões': dados.totais.saldo,
				'Entradas previstas': dados.totais.previsaoC,
				'Saídas previstas': dados.totais.previsaoD,
				'Movimentações previstas': dados.totais.previsao,
				'Saldo com previsões': dados.totais.saldoFinal,
			},
		],
		formatos: Object.fromEntries(
			['Boletos', 'Financiamento', 'Saldo sem previsões', 'Entradas previstas', 'Saídas previstas', 'Movimentações previstas', 'Saldo com previsões'].map((c) => [c, FORMATO_BRL]),
		),
		larguras: { Data: 12, Dia: 6, 'Saldo sem previsões': 20, 'Movimentações previstas': 24, 'Saldo com previsões': 20, 'Entradas previstas': 18, 'Saídas previstas': 18, Boletos: 16, Financiamento: 16 },
	};

	const parcelas = [...dados.parcelas].sort((a, b) => a.data.localeCompare(b.data) || String(a.contrato).localeCompare(String(b.contrato)));
	const financiamentos: AbaCaixa = {
		nome: 'Financiamentos',
		linhas: parcelas.map((p) => ({
			Vencimento: dataBR(p.data),
			Contrato: p.contrato ?? '',
			Tomador: p.tomador ?? '',
			'Banco / credor': p.banco ?? '',
			Modalidade: p.modalidade ?? '',
			Parcela: p.numParcela,
			Status: p.status,
			Valor: p.valor,
			'Entra no saldo': p.considerada ? 'Sim' : 'Não',
		})),
		formatos: { Valor: FORMATO_BRL },
		larguras: { Vencimento: 12, Contrato: 24, Tomador: 12, 'Banco / credor': 22, Modalidade: 14, Parcela: 8, Status: 11, Valor: 16, 'Entra no saldo': 14 },
	};

	const previstas = dados.lancamentos
		.filter((l) => l.tipo === 'PREVISAO')
		.sort((a, b) => a.data.localeCompare(b.data) || (a.natureza === b.natureza ? 0 : a.natureza === 'C' ? -1 : 1));
	const movimentacoes: AbaCaixa = {
		nome: 'Movimentações previstas',
		linhas: previstas.map((l) => ({
			Data: dataBR(l.data),
			Tipo: l.natureza === 'C' ? 'Entrada' : 'Saída',
			Descrição: l.descricao,
			// saídas negative, so a sum of the column gives the net forecast
			Valor: l.natureza === 'C' ? l.valor : -l.valor,
		})),
		formatos: { Valor: FORMATO_BRL },
		larguras: { Data: 12, Tipo: 9, Descrição: 40, Valor: 16 },
	};

	return [resumo, dias, financiamentos, movimentacoes];
}

/** Workbook ready to save; an empty tab gets a one-line note so Excel does not open a blank sheet. */
export function pastaCaixaExcel(dados: CaixaMes): XLSX.WorkBook {
	const wb = XLSX.utils.book_new();
	for (const aba of abasCaixaExcel(dados)) {
		const ws = aba.linhas.length
			? planilhaComFormatos(aba.linhas, aba.formatos, aba.larguras)
			: XLSX.utils.aoa_to_sheet([[aba.nome === 'Financiamentos' ? 'Nenhuma parcela de financiamento no mês.' : 'Nenhuma movimentação prevista no mês.']]);
		XLSX.utils.book_append_sheet(wb, ws, aba.nome);
	}
	return wb;
}

export const nomeArquivoCaixa = (dados: Pick<CaixaMes, 'ano' | 'mes'>) => `caixa_${dados.ano}-${String(dados.mes).padStart(2, '0')}.xlsx`;
